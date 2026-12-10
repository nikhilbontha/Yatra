'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Cloud,
  CloudOff,
  Download,
  FolderOpen,
  HardDrive,
  Lock,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Settings,
  ShieldCheck,
  UploadCloud,
  AlertTriangle,
} from 'lucide-react';
import { Trip, TripNote } from '@/types/trip';
import { compressMediaFile, formatBytes } from '@/lib/media-compress';
import {
  buildCompressionReport,
  buildDriveAuthHeaders,
  disconnectGoogleDrive,
  downloadDriveBackupFile,
  DriveBackupFileEntry,
  DriveBackupSettings,
  DriveConnectionStatus,
  getDriveConnectionStatus,
  listDriveBackups,
  loadDriveBackupSettings,
  MigrationQueueItem,
  packVersionedEncryptedVault,
  resolveDriveApiUrl,
  runIdempotentDriveMigration,
  saveDriveBackupSettings,
  startDriveOAuthConnect,
  TripVaultBundle,
  unpackVersionedEncryptedVault,
  uploadBlobToNikdharaDrive,
  writeCachedDriveStatusHint,
} from '@/lib/gdrive-vault';
import { getSupabaseClient } from '@/lib/supabase';
import { downloadOrShareFile } from '@/lib/budget-export';
import { getActiveUserId } from '@/lib/user-isolation';
import { safeParseJson } from '@/lib/safe-json';
import { isCapacitorNative, registerCapacitorDriveDeepLink } from '@/lib/capacitor-native';

interface VaultInventoryResponse {
  totalFiles: number;
  totalBytes: number;
  duplicateCount: number;
  items: Array<{
    filename: string;
    sizeBytes: number;
    mimeType: string;
    sha256: string;
    isDuplicate: boolean;
    duplicateOf?: string;
    modifiedAt: string;
  }>;
}

interface DriveStorageDashboardProps {
  trip: Trip;
  notes: TripNote[];
}

export function DriveStorageDashboard({ trip, notes }: DriveStorageDashboardProps) {
  const [status, setStatus] = useState<DriveConnectionStatus | null>(null);
  const [inventory, setInventory] = useState<VaultInventoryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [migrating, setMigrating] = useState(false);
  const [migrationStartedAt, setMigrationStartedAt] = useState<number | null>(null);
  const [migrationFinishedAt, setMigrationFinishedAt] = useState<number | null>(null);
  const [queue, setQueue] = useState<MigrationQueueItem[]>([]);
  const [passphrase, setPassphrase] = useState('');
  const [backupMsg, setBackupMsg] = useState<string | null>(null);
  const [warningMsg, setWarningMsg] = useState<string | null>(null);
  const [actionErr, setActionErr] = useState<string | null>(null);
  const [showDuplicates, setShowDuplicates] = useState(false);
  const pauseMigrationRef = useRef(false);
  const [isPaused, setIsPaused] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [backupSettings, setBackupSettings] = useState<DriveBackupSettings>(() =>
    loadDriveBackupSettings(getActiveUserId())
  );
  const [showRestorePanel, setShowRestorePanel] = useState(false);
  const [driveFiles, setDriveFiles] = useState<DriveBackupFileEntry[]>([]);
  const [loadingBackups, setLoadingBackups] = useState(false);
  const [restorePassword, setRestorePassword] = useState('');
  const [restoredPreview, setRestoredPreview] = useState<TripVaultBundle | null>(null);

  const onDeviceMediaSummary = useMemo(() => {
    const mediaNotes = notes.filter((n) => Boolean(n.mediaDataUrl || n.originalMediaUrl));
    const bytes = mediaNotes.reduce(
      (sum, n) => sum + (n.mediaDataUrl?.length || 0),
      0
    );
    return { count: mediaNotes.length, bytes };
  }, [notes]);

  const uploadedStorageKey = 'nikdhara_gdrive_uploaded_ids';
  const readSavedMediaIds = (): Set<string> => {
    try {
      const raw = localStorage.getItem(uploadedStorageKey);
      return raw ? new Set(JSON.parse(raw) as string[]) : new Set();
    } catch {
      return new Set();
    }
  };
  const persistSavedMediaIds = (items: MigrationQueueItem[]) => {
    try {
      const existing = readSavedMediaIds();
      for (const item of items) {
        if (item.status === 'uploaded') {
          existing.add(item.filename.replace(/\.[^.]+$/, ''));
        }
      }
      localStorage.setItem(uploadedStorageKey, JSON.stringify([...existing]));
    } catch {
      // ignore storage errors
    }
  };

  const mediaDayMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const note of notes) {
      const label = note.dayNumber
        ? `Day ${note.dayNumber}`
        : note.date || 'General';
      for (const rawUrl of [note.originalMediaUrl, note.mediaDataUrl]) {
        if (!rawUrl) continue;
        const match = rawUrl.match(/[?&]id=([^&]+)/);
        if (match && match[1]) {
          map.set(decodeURIComponent(match[1]), label);
        }
      }
      if (note.id) {
        map.set(note.id, label);
      }
    }
    return map;
  }, [notes]);

  const queueStatusByMediaId = useMemo(() => {
    const map = new Map<string, MigrationQueueItem['status']>();
    const savedIds = readSavedMediaIds();
    for (const id of savedIds) {
      map.set(id, 'uploaded');
    }
    const uploadedHashes = new Set(
      queue.filter((q) => q.status === 'uploaded').map((q) => q.sha256)
    );
    for (const q of queue) {
      const mediaId = q.filename.replace(/\.[^.]+$/, '');
      if (q.status === 'uploaded' || (q.isDuplicate && uploadedHashes.has(q.sha256))) {
        map.set(mediaId, 'uploaded');
      } else if (!map.has(mediaId)) {
        map.set(mediaId, q.status);
      }
    }
    return map;
  }, [queue]);

  const compressionRows = useMemo(() => {
    const base = buildCompressionReport(notes);
    const noteById = new Map(notes.map((n) => [n.id, n]));
    return base.map((row) => {
      const note = noteById.get(row.noteId);
      let resolvedStatus: 'pending' | 'uploaded' | 'skipped_duplicate' | 'failed' =
        row.status;
      if (note) {
        for (const rawUrl of [note.originalMediaUrl, note.mediaDataUrl]) {
          const match = rawUrl?.match(/[?&]id=([^&]+)/);
          if (match?.[1]) {
            const st = queueStatusByMediaId.get(decodeURIComponent(match[1]));
            if (st) {
              resolvedStatus = st === 'uploading' ? 'pending' : st;
              break;
            }
          }
        }
        if (resolvedStatus === 'pending' && queueStatusByMediaId.has(note.id)) {
          const st = queueStatusByMediaId.get(note.id)!;
          resolvedStatus = st === 'uploading' ? 'pending' : st;
        }
      }
      return { ...row, status: resolvedStatus };
    });
  }, [notes, queueStatusByMediaId]);
  const totalOriginalBytes = useMemo(
    () => compressionRows.reduce((s, r) => s + r.originalBytes, 0),
    [compressionRows]
  );
  const totalCompressedBytes = useMemo(
    () => compressionRows.reduce((s, r) => s + r.compressedBytes, 0),
    [compressionRows]
  );

  const refreshAll = useCallback(async () => {
    setLoading(true);
    setActionErr(null);
    try {
      const authHeaders = await buildDriveAuthHeaders();
      const invEndpoint = resolveDriveApiUrl('/api/gdrive/inventory');
      const [driveStatus, invRes] = await Promise.all([
        getDriveConnectionStatus(),
        invEndpoint
          ? fetch(invEndpoint, {
              cache: 'no-store',
              headers: authHeaders,
            })
              .then((r) => safeParseJson<VaultInventoryResponse>(r))
              .catch(() => null)
          : Promise.resolve(null),
      ]);
      setStatus(driveStatus);
      setInventory(invRes);
      setQueue((prev) => {
        if (prev.length > 0) return prev;
        const savedIds = readSavedMediaIds();
        if (invRes?.items && invRes.items.length > 0) {
          return invRes.items.map((item: VaultInventoryResponse['items'][number]) => {
            const mediaId = item.filename.replace(/\.[^.]+$/, '');
            const alreadySaved = savedIds.has(mediaId);
            return {
              id: item.filename,
              filename: item.filename,
              sizeBytes: item.sizeBytes,
              mimeType: item.mimeType,
              sha256: item.sha256,
              isDuplicate: item.isDuplicate,
              duplicateOf: item.duplicateOf,
              attempts: 0,
              status: alreadySaved
                ? 'uploaded'
                : item.isDuplicate
                  ? 'skipped_duplicate'
                  : 'pending',
            };
          });
        }
        // Standalone APK / on-device media queue from trip notes
        return notes
          .filter((n) => Boolean(n.mediaDataUrl && n.mediaDataUrl.startsWith('data:')))
          .map((n) => {
            const mimeMatch = n.mediaDataUrl?.match(/^data:([^;]+);/);
            const mimeType = mimeMatch?.[1] || 'image/jpeg';
            const ext = mimeType.includes('video') ? 'mp4' : 'jpg';
            const filename = `${(n.title || n.id).replace(/[^a-zA-Z0-9_-]+/g, '_')}.${ext}`;
            const alreadySaved = savedIds.has(n.id) || savedIds.has(filename);
            return {
              id: n.id,
              filename,
              sizeBytes: n.originalSizeBytes || n.mediaDataUrl?.length || 0,
              mimeType,
              sha256: n.id,
              isDuplicate: false,
              attempts: 0,
              status: alreadySaved ? 'uploaded' : 'pending',
            };
          });
      });
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : 'Failed to load Drive dashboard');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshAll();
    if (typeof window !== 'undefined') {
      const sp = new URLSearchParams(window.location.search);
      if (sp.get('gdrive_connected') === '1') {
        const email = sp.get('gdrive_email');
        if (email) {
          writeCachedDriveStatusHint({
            configured: true,
            connected: true,
            missingKeys: [],
            redirectUri: '',
            email,
            connectedAt: new Date().toISOString(),
            quota: null,
          });
        }
        setBackupMsg(email ? `Connected to Google Drive as ${email}` : 'Connected to Google Drive.');
      } else if (sp.get('gdrive_error')) {
        setActionErr(`Google Drive OAuth error: ${sp.get('gdrive_error')}`);
      }
    }
    const sb = getSupabaseClient();
    const authSub = sb?.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'INITIAL_SESSION') {
        refreshAll();
      }
    });
    const unreg = registerCapacitorDriveDeepLink((res) => {
      if (res.connected) {
        if (res.email) {
          writeCachedDriveStatusHint({
            configured: true,
            connected: true,
            missingKeys: [],
            redirectUri: '',
            email: res.email,
            connectedAt: new Date().toISOString(),
            quota: null,
          });
        }
        setBackupMsg(res.email ? `Connected to Google Drive as ${res.email}` : 'Connected to Google Drive.');
        refreshAll();
      } else if (res.error) {
        setActionErr(`Google Drive OAuth error: ${res.error}`);
      }
    });
    return () => {
      authSub?.data?.subscription?.unsubscribe();
      unreg();
    };
  }, [refreshAll]);

  const handleToggleSetting = (key: keyof DriveBackupSettings) => {
    setBackupSettings((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      saveDriveBackupSettings(getActiveUserId(), next);
      return next;
    });
  };

  const handleBrowseDriveBackups = async () => {
    setShowRestorePanel(true);
    setLoadingBackups(true);
    setActionErr(null);
    try {
      const files = await listDriveBackups();
      setDriveFiles(files);
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : 'Failed to list Google Drive backups');
    } finally {
      setLoadingBackups(false);
    }
  };

  const handleDownloadAndRestoreFile = async (entry: DriveBackupFileEntry) => {
    setActionErr(null);
    setBackupMsg(null);
    try {
      const { blob, filename, sha256 } = await downloadDriveBackupFile(entry.id);
      if (filename.endsWith('.nikdhara.json') || filename.endsWith('.nikdhara.enc')) {
        if (!restorePassword.trim()) {
          setActionErr('Enter your vault decryption password in Restore section before decrypting this vault.');
          return;
        }
        const text = await blob.text();
        const rawObj = JSON.parse(text);
        const decoded = await unpackVersionedEncryptedVault(rawObj, restorePassword.trim(), getActiveUserId());
        setRestoredPreview(decoded);
        setBackupMsg(`Decrypted "${filename}" (${decoded.trip.title}, ${decoded.notes.length} notes). Review preview below.`);
        return;
      }
      const savedTarget = await downloadOrShareFile(blob, filename, entry.mimeType || 'application/octet-stream');
      setBackupMsg(
        `Verified${sha256 ? ` (SHA-256 ${sha256.slice(0, 12)}...)` : ''} and restored ${filename}${savedTarget ? ` -> ${savedTarget}` : ''}`
      );
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : 'Restore failed');
    }
  };

  const handleRestoreLocalVaultFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setActionErr(null);
    setBackupMsg(null);
    if (!restorePassword.trim()) {
      setActionErr('Enter your vault password before selecting a .nikdhara.json vault file.');
      e.target.value = '';
      return;
    }
    try {
      const text = await file.text();
      const rawObj = JSON.parse(text);
      const decoded = await unpackVersionedEncryptedVault(rawObj, restorePassword.trim(), getActiveUserId());
      setRestoredPreview(decoded);
      setBackupMsg(`Verified & decrypted "${file.name}" (${decoded.trip.title}).`);
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : 'Incorrect password or invalid encrypted vault file.');
    } finally {
      e.target.value = '';
    }
  };

  const handleConnect = async (switchAccount = false) => {
    setActionErr(null);
    setBackupMsg(null);
    try {
      const res = await startDriveOAuthConnect({ switchAccount });
      if (res.authUrl) {
        if (isCapacitorNative()) {
          const nativeBridge = (window as unknown as {
            NikdharaNativeDownloader?: { openExternalBrowser?: (u: string) => boolean };
          })?.NikdharaNativeDownloader;
          if (nativeBridge?.openExternalBrowser?.(res.authUrl)) {
            setBackupMsg('Opening Google Sign-In in your browser. Complete authorization to return to NIKDHARA.');
            return;
          }
        }
        window.location.href = res.authUrl;
      } else {
        setActionErr(
          res.error ||
            'Google Drive connection is temporarily unavailable. NIKDHARA is completing its Google integration setup. Your local memories remain safe.'
        );
      }
    } catch (err) {
      setActionErr(
        err instanceof Error
          ? err.message
          : 'Google Drive connection is temporarily unavailable. NIKDHARA is completing its Google integration setup. Your local memories remain safe.'
      );
    }
  };

  const handleDisconnect = async () => {
    await disconnectGoogleDrive();
    await refreshAll();
  };

  const handleMigrateVault = async () => {
    setWarningMsg(null);
    if (!status?.connected) {
      setActionErr('Connect your Google Drive account first.');
      return;
    }
    const toUploadCount = queue.filter(
      (q) => q.status === 'pending' || q.status === 'failed'
    ).length;
    if (toUploadCount === 0) {
      setWarningMsg(
        'All photos and videos are already saved / backed up to Google Drive. Duplicate upload skipped.'
      );
      return;
    }
    pauseMigrationRef.current = false;
    setIsPaused(false);
    setMigrating(true);
    setMigrationStartedAt(Date.now());
    setMigrationFinishedAt(null);
    setActionErr(null);
    let skippedExistingCount = 0;
    try {
      const updated = await runIdempotentDriveMigration({
        items: queue,
        tripName: trip.title || 'NIKDHARA_Trip',
        dayLabel: 'Memories',
        maxRetries: 2,
        concurrency: 6,
        shouldPause: () => pauseMigrationRef.current,
        onProgress: (updatedItems) => {
          persistSavedMediaIds(updatedItems);
          setQueue(updatedItems);
        },
        uploader: async (item) => {
          const mediaId = item.filename.replace(/\.[^.]+$/, '');
          const matchingNote = notes.find((n) => n.id === item.id);
          let rawBlob: Blob;
          if (matchingNote?.mediaDataUrl?.startsWith('data:')) {
            rawBlob = await fetch(matchingNote.mediaDataUrl).then((r) => r.blob());
          } else {
            const mediaRes = await fetch(
              resolveDriveApiUrl(`/api/media?id=${encodeURIComponent(mediaId)}`),
              { headers: await buildDriveAuthHeaders() }
            );
            if (!mediaRes.ok) {
              throw new Error(`Could not read local file (${mediaRes.status})`);
            }
            rawBlob = await mediaRes.blob();
          }
          let uploadBlob: Blob = rawBlob;
          let uploadName = item.filename;

          if (item.mimeType.startsWith('image/') && rawBlob.size > 350 * 1024) {
            try {
              const fileObj = new File([rawBlob], item.filename, {
                type: item.mimeType || 'image/jpeg',
              });
              const compressed = await compressMediaFile(fileObj, 'balanced');
              if (compressed.optimizedDataUrl) {
                const compBlob = await fetch(compressed.optimizedDataUrl).then((r) =>
                  r.blob()
                );
                if (compBlob.size > 0 && compBlob.size < rawBlob.size) {
                  uploadBlob = compBlob;
                  uploadName = item.filename.replace(/\.[^.]+$/, '.jpg');
                }
              }
            } catch {
              // Fallback to raw blob if browser canvas compression fails
            }
          }

          const isVideo = item.mimeType.startsWith('video/');
          const dayLabel = mediaDayMap.get(mediaId) || 'General';
          const uploaded = await uploadBlobToNikdharaDrive({
            blob: uploadBlob,
            fileName: uploadName,
            tripName: trip.title || 'NIKDHARA_Trip',
            dayLabel,
            variant: isVideo ? 'Videos' : 'Images',
          });
          if (uploaded.alreadyExists) {
            skippedExistingCount += 1;
          }
          return {
            id: uploaded.id,
            folderPath: uploaded.folderPath,
            uploadedBytes: uploadBlob.size,
          };
        },
      });
      persistSavedMediaIds(updated);
      setQueue(updated);
      setMigrationFinishedAt(Date.now());
      if (skippedExistingCount > 0) {
        setWarningMsg(
          `${skippedExistingCount} file(s) were already saved/backed up in Google Drive — duplicates skipped.`
        );
      }
      const firstFail = updated.find((u) => u.status === 'failed' && u.error);
      if (firstFail?.error) {
        setActionErr(`Some files could not be saved: ${firstFail.error}`);
      }
      await refreshAll();
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : 'Migration failed');
    } finally {
      setMigrating(false);
    }
  };

  const handleLocalEncryptedDownload = async () => {
    setBackupMsg(null);
    setActionErr(null);
    if (passphrase.trim().length < 6) {
      setActionErr('Enter a vault passphrase of at least 6 characters.');
      return;
    }
    try {
      const userId = getActiveUserId();
      const envelope = await packVersionedEncryptedVault(
        {
          schemaVersion: 2,
          userId,
          vaultGmail: status?.email || undefined,
          exportedAt: new Date().toISOString(),
          trip,
          days: [],
          expenses: [],
          notes,
        },
        passphrase.trim()
      );
      const blob = new Blob([JSON.stringify(envelope, null, 2)], {
        type: 'application/json',
      });
      const safeTitle = (trip.title || 'nikdhara_trip').replace(/[^a-zA-Z0-9_-]+/g, '_');
      const savedTarget = await downloadOrShareFile(
        blob,
        `${safeTitle}_vault_${Date.now()}.nikdhara.json`,
        'application/json'
      );
      setBackupMsg(
        savedTarget
          ? `AES-256-GCM vault saved on device (${savedTarget})`
          : 'AES-256-GCM encrypted vault downloaded to device.'
      );
      setPassphrase('');
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : 'Offline encrypted vault export failed');
    }
  };

  const handleEncryptedBackup = async () => {
    setBackupMsg(null);
    setActionErr(null);
    if (!status?.connected) {
      setActionErr('Connect your Google Drive account before uploading an encrypted backup.');
      return;
    }
    if (passphrase.trim().length < 6) {
      setActionErr('Enter a vault passphrase of at least 6 characters.');
      return;
    }
    try {
      const userId = getActiveUserId();
      const envelope = await packVersionedEncryptedVault(
        {
          schemaVersion: 2,
          userId,
          vaultGmail: status.email || undefined,
          exportedAt: new Date().toISOString(),
          trip,
          days: [],
          expenses: [],
          notes,
        },
        passphrase.trim()
      );
      const blob = new Blob([JSON.stringify(envelope)], {
        type: 'application/json',
      });
      const uploaded = await uploadBlobToNikdharaDrive({
        blob,
        fileName: `${trip.title || 'trip'}_${Date.now()}.nikdhara.json`,
        tripName: trip.title || 'NIKDHARA_Trip',
        dayLabel: 'Encrypted_Backups',
        variant: 'Encrypted_Backups',
      });
      setBackupMsg(`Encrypted vault verified in Drive: ${uploaded.folderPath}/${uploaded.name}`);
      setPassphrase('');
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : 'Encrypted backup failed');
    }
  };

  const uploadedItems = queue.filter((q) => q.status === 'uploaded');
  const uploadedCount = uploadedItems.length;
  const failedCount = queue.filter((q) => q.status === 'failed').length;
  const pendingCount = queue.filter(
    (q) => q.status === 'pending' || q.status === 'uploading'
  ).length;
  const uniqueItems = queue.filter((q) => q.status !== 'skipped_duplicate');
  const totalUniqueBytes = uniqueItems.reduce((s, q) => s + q.sizeBytes, 0);
  const origDoneBytes = uploadedItems.reduce((s, q) => s + q.sizeBytes, 0);
  const compDoneBytes = uploadedItems.reduce(
    (s, q) => s + (q.uploadedBytes ?? q.sizeBytes),
    0
  );
  const savedPercentLive =
    origDoneBytes > 0
      ? Math.max(0, Math.round(((origDoneBytes - compDoneBytes) / origDoneBytes) * 100))
      : 0;
  const elapsedSec = migrationStartedAt
    ? Math.max(1, Math.round(((migrationFinishedAt || Date.now()) - migrationStartedAt) / 1000))
    : 0;
  const etaSec =
    migrating && origDoneBytes > 0 && totalUniqueBytes > origDoneBytes
      ? Math.max(
          1,
          Math.round((totalUniqueBytes - origDoneBytes) / (origDoneBytes / elapsedSec))
        )
      : 0;
  const formatDuration = (sec: number) => {
    if (sec < 60) return `${sec}s`;
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}m ${s}s`;
  };
  const progressPct =
    uniqueItems.length > 0
      ? Math.round((uploadedCount / uniqueItems.length) * 100)
      : 0;

  return (
    <div className="space-y-3.5">
      {/* 1. Connection Status Hero Card */}
      <div className="bg-white rounded-3xl p-4 sm:p-5 border border-[#E6D9C2] shadow-xs space-y-3.5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-[#0B3528] text-[#D4AF37] flex items-center justify-center shrink-0 shadow-xs">
              <Cloud className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm font-black text-[#0B3528]">
                  Google Drive Backup
                </h3>
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                    status?.connected
                      ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                      : 'bg-[#FAF6ED] text-[#556960] border border-[#E6D9C2]'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      status?.connected ? 'bg-emerald-600' : 'bg-amber-500'
                    }`}
                  />
                  {status?.connected ? 'Connected' : 'Not Connected'}
                </span>
              </div>
              <p className="text-[11px] text-[#0F5B44]/80 mt-0.5 truncate">
                {status?.connected && status.email
                  ? status.email
                  : 'Save your trip photos and videos safely to your Google Drive'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={refreshAll}
            disabled={loading}
            aria-label="Refresh Drive status"
            className="px-2.5 py-1.5 rounded-xl border border-[#E6D9C2] bg-[#FAF6ED]/60 text-[11px] font-bold text-[#0B3528] hover:bg-[#FAF6ED] flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Refresh</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {status?.connected ? (
            <>
              <button
                type="button"
                onClick={() => handleConnect(true)}
                className="flex-1 sm:flex-none px-3.5 py-2 rounded-xl border border-[#E6D9C2] bg-[#FAF6ED] text-xs font-bold text-[#0B3528] hover:bg-[#F3EAD8] cursor-pointer text-center"
              >
                Switch Account
              </button>
              <button
                type="button"
                onClick={handleDisconnect}
                className="flex-1 sm:flex-none px-3.5 py-2 rounded-xl bg-red-50 border border-red-200 text-xs font-bold text-red-700 hover:bg-red-100 cursor-pointer text-center"
              >
                Disconnect Drive
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => handleConnect(false)}
              disabled={loading}
              className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-[#0B3528] text-[#FAF6ED] text-xs font-bold hover:bg-[#0F5B44] disabled:opacity-50 cursor-pointer flex items-center justify-center gap-2"
            >
              <Cloud className="w-4 h-4 text-[#D4AF37]" />
              Connect to Drive
            </button>
          )}
        </div>

        {actionErr && (
          <div className="p-3 rounded-2xl bg-red-50 border border-red-200 text-xs text-red-800 font-medium">
            {actionErr}
          </div>
        )}

        {status && (status.offlineMode || !status.configured) && !status.connected && (
          <div className="p-3.5 rounded-2xl bg-[#FAF6ED] border border-[#E6D9C2] text-xs text-[#0B3528] space-y-1">
            <div className="font-bold flex items-center gap-1.5 text-[#0F5B44]">
              <HardDrive className="w-4 h-4 shrink-0" />
              <span>Google Drive Temporarily Unavailable</span>
            </div>
            <p className="text-[11px] text-[#3b4d45] leading-relaxed">
              Google Drive connection is temporarily unavailable. NIKDHARA is completing its Google integration setup. Your local memories remain safe — you can still download or restore an AES-256 encrypted backup file (<code>.nikdhara.json</code>) below.
            </p>
          </div>
        )}

        {backupMsg && (
          <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 font-medium flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>{backupMsg}</span>
          </div>
        )}

        {warningMsg && (
          <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-900 font-semibold flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>{warningMsg}</span>
          </div>
        )}
      </div>

      {/* 2. Summary Metrics Grid */}
      <div className="grid grid-cols-2 gap-2.5">
        <div className="p-3.5 rounded-2xl bg-white border border-[#E6D9C2] shadow-xs">
          <div className="text-[11px] font-bold text-[#0F5B44] flex items-center gap-1.5">
            {status?.connected ? (
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
            ) : (
              <CloudOff className="w-3.5 h-3.5 text-amber-600 shrink-0" />
            )}
            <span>Drive Account</span>
          </div>
          <div className="mt-1.5 text-xs font-black text-[#0B3528] truncate">
            {status?.connected ? status.email : 'Not Connected'}
          </div>
          <div className="text-[10px] text-[#556960] mt-0.5 truncate">
            {status?.quota
              ? `${formatBytes(status.quota.usage)} / ${formatBytes(status.quota.limit)} used`
              : status?.connected
                ? 'Active Google Drive link'
                : 'Tap Connect to Drive above'}
          </div>
        </div>

        <div className="p-3.5 rounded-2xl bg-white border border-[#E6D9C2] shadow-xs">
          <div className="text-[11px] font-bold text-[#0F5B44] flex items-center gap-1.5">
            <HardDrive className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{inventory ? 'Local Server Media Vault' : 'On-Device Media Vault'}</span>
          </div>
          <div className="mt-1.5 text-xs font-black text-[#0B3528]">
            {inventory
              ? `${inventory.totalFiles} files (${formatBytes(inventory.totalBytes)})`
              : loading
                ? 'Checking...'
                : `${onDeviceMediaSummary.count} items (${formatBytes(onDeviceMediaSummary.bytes)})`}
          </div>
          <div className="text-[10px] text-[#556960] mt-0.5">
            {inventory ? 'Scope: Local disk vault' : 'Stored locally on this device'}
          </div>
          {inventory && inventory.duplicateCount > 0 && (
            <button
              type="button"
              onClick={() => setShowDuplicates((p) => !p)}
              className="mt-1 text-[10px] text-amber-800 font-bold underline cursor-pointer text-left"
            >
              {inventory.duplicateCount} local duplicates • {showDuplicates ? 'Hide' : 'Inspect'}
            </button>
          )}
        </div>

        <div className="p-3.5 rounded-2xl bg-white border border-[#E6D9C2] shadow-xs">
          <div className="text-[11px] font-bold text-[#0F5B44] flex items-center gap-1.5">
            <UploadCloud className="w-3.5 h-3.5 shrink-0" />
            <span>Drive Backup Status</span>
          </div>
          <div className="mt-1.5 text-xs font-black text-[#0B3528]">
            {uploadedCount} saved · {pendingCount} waiting
          </div>
          <div className="text-[10px] text-[#556960] mt-0.5">
            {failedCount > 0 ? `${failedCount} failed (retryable)` : 'No failed uploads'}
          </div>
        </div>

        <div className="p-3.5 rounded-2xl bg-white border border-[#E6D9C2] shadow-xs">
          <div className="text-[11px] font-bold text-[#0F5B44] flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
            <span>Space Saved</span>
          </div>
          <div className="mt-1.5 text-xs font-black text-[#0B3528]">
            {formatBytes(totalCompressedBytes)} / {formatBytes(totalOriginalBytes)}
          </div>
          <div className="text-[10px] text-[#556960] mt-0.5">
            {totalOriginalBytes > 0
              ? `${Math.max(0, Math.round((1 - totalCompressedBytes / totalOriginalBytes) * 100))}% smaller via compression`
              : 'Auto-compressed before upload'}
          </div>
        </div>
      </div>

      {showDuplicates && inventory && inventory.duplicateCount > 0 && (
        <div className="p-3.5 rounded-2xl bg-amber-50/80 border border-amber-200 space-y-2 text-[11px]">
          <div className="flex items-center justify-between gap-2">
            <span className="font-black text-[#0B3528]">
              Local Vault Duplicate Report ({inventory.duplicateCount} redundant copies by SHA-256)
            </span>
            <span className="text-[10px] font-bold text-amber-800 shrink-0">
              Read-only audit
            </span>
          </div>
          <div className="max-h-40 overflow-y-auto space-y-1.5 pr-1">
            {inventory.items
              .filter((i) => i.isDuplicate)
              .slice(0, 50)
              .map((item) => (
                <div
                  key={item.filename}
                  className="p-2 rounded-xl bg-white border border-amber-200/70 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="font-bold text-[#0B3528] truncate">{item.filename}</p>
                    <p className="text-[10px] text-[#556960] truncate">
                      Matches: {item.duplicateOf || 'original'} • SHA-256: {item.sha256.slice(0, 12)}…
                    </p>
                  </div>
                  <span className="text-[10px] font-bold text-[#0F5B44] shrink-0">
                    {formatBytes(item.sizeBytes)}
                  </span>
                </div>
              ))}
          </div>
        </div>
      )}

      {/* 3. Sync & Backup Controls Card */}
      <div className="bg-white rounded-3xl p-4 sm:p-5 border border-[#E6D9C2] shadow-xs space-y-3.5">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleMigrateVault}
            disabled={migrating || !status?.connected}
            className="flex-1 sm:flex-none px-4 py-2.5 rounded-xl bg-[#0F5B44] text-white text-xs font-bold hover:bg-[#0B3528] disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
          >
            <UploadCloud className="w-4 h-4" />
            {migrating ? 'Backing up to Drive...' : isPaused ? 'Resume Backup' : 'Back Up Now'}
          </button>

          {migrating && (
            <button
              type="button"
              onClick={() => {
                pauseMigrationRef.current = true;
                setIsPaused(true);
              }}
              className="px-3.5 py-2.5 rounded-xl border border-[#E6D9C2] bg-[#FAF6ED] text-[#0B3528] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Pause className="w-3.5 h-3.5" />
              Pause
            </button>
          )}

          <button
            type="button"
            onClick={handleBrowseDriveBackups}
            disabled={!status?.connected}
            className="px-3.5 py-2.5 rounded-xl border border-[#E6D9C2] bg-white text-[#0B3528] text-xs font-bold hover:bg-[#FAF6ED] disabled:opacity-50 flex items-center gap-1.5 cursor-pointer"
          >
            <FolderOpen className="w-3.5 h-3.5 text-[#0F5B44]" />
            Browse &amp; Restore
          </button>

          <button
            type="button"
            onClick={() => setShowSettings((v) => !v)}
            className={`px-3.5 py-2.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
              showSettings
                ? 'border-[#0F5B44] bg-[#FAF6ED] text-[#0B3528]'
                : 'border-[#E6D9C2] bg-white text-[#0B3528] hover:bg-[#FAF6ED]'
            }`}
          >
            <Settings className="w-3.5 h-3.5 text-[#0F5B44]" />
            Settings
          </button>
        </div>

        {(migrating || uploadedCount > 0 || uniqueItems.length > 0) && (
          <div className="p-3 rounded-2xl bg-[#FAF6ED] border border-[#E6D9C2] text-[11px] text-[#0B3528] space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 font-semibold">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
                <span>
                  Original: <strong>{formatBytes(origDoneBytes)}</strong> / {formatBytes(totalUniqueBytes)}
                </span>
                <span>
                  Compressed: <strong className="text-emerald-700">{formatBytes(compDoneBytes)}</strong>
                  {origDoneBytes > 0 && ` (${savedPercentLive}% saved)`}
                </span>
              </div>
              <span className="text-[#0F5B44] font-bold">
                {migrating
                  ? etaSec > 0
                    ? `Time left: ~${formatDuration(etaSec)}`
                    : `Elapsed: ${formatDuration(elapsedSec)}`
                  : migrationFinishedAt
                    ? `Saved in ${formatDuration(elapsedSec)}`
                    : `${uniqueItems.length} files ready`}
              </span>
            </div>
            <div className="w-full h-2 rounded-full bg-[#E6D9C2] overflow-hidden">
              <div
                className="h-full bg-[#0F5B44] rounded-full transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        )}

        {showSettings && (
          <div className="p-3.5 rounded-2xl bg-[#FAF6ED]/80 border border-[#E6D9C2] space-y-2.5 text-xs">
            <div className="font-black text-[#0B3528] flex items-center gap-1.5">
              <Settings className="w-3.5 h-3.5 text-[#0F5B44]" />
              <span>Backup Preferences</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {([
                ['autoBackup', 'Auto Backup'],
                ['wifiOnly', 'Wi-Fi Only'],
                ['allowMobileData', 'Allow Mobile Data'],
                ['includePhotos', 'Photos'],
                ['includeVideos', 'Videos'],
                ['includeDocuments', 'Documents'],
              ] as Array<[keyof DriveBackupSettings, string]>).map(([k, label]) => (
                <label key={k} className="flex items-center gap-2 p-2.5 rounded-xl bg-white border border-[#E6D9C2] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={backupSettings[k]}
                    onChange={() => handleToggleSetting(k)}
                    className="accent-[#0F5B44]"
                  />
                  <span className="font-semibold text-[#0B3528]">{label}</span>
                </label>
              ))}
            </div>
            <p className="text-[10px] text-[#556960]">
              Note: Browser and Android OS power policies restrict background uploads when the app is closed; pending items resume automatically when reopened.
            </p>
          </div>
        )}
      </div>

      {/* 4. Encrypted Vault & Recovery Card */}
      <div className="bg-white rounded-3xl p-4 sm:p-5 border border-[#E6D9C2] shadow-xs space-y-4">
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Lock className="w-4 h-4 text-[#0F5B44]" />
              <h4 className="text-xs font-black text-[#0B3528] uppercase tracking-wider">
                Encrypted Vault Backup
              </h4>
            </div>
            <span className="text-[10px] font-bold text-[#0F5B44] bg-[#FAF6ED] px-2 py-0.5 rounded-full border border-[#E6D9C2]">
              AES-256-GCM
            </span>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <div className="relative flex-1">
              <Lock className="w-3.5 h-3.5 text-[#0F5B44] absolute left-3 top-2.5" />
              <input
                type="password"
                value={passphrase}
                onChange={(e) => setPassphrase(e.target.value)}
                placeholder="Backup password (6+ chars)"
                className="w-full pl-8 pr-3 py-2 rounded-xl border border-[#E6D9C2] text-xs bg-[#FAF6ED]/60 text-[#0B3528]"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleEncryptedBackup}
                disabled={!status?.connected}
                className="flex-1 sm:flex-none px-3.5 py-2 rounded-xl bg-[#D4AF37] text-[#0B3528] text-xs font-black hover:brightness-95 disabled:opacity-50 flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                Encrypt &amp; Save to Drive
              </button>
              <button
                type="button"
                onClick={handleLocalEncryptedDownload}
                className="flex-1 sm:flex-none px-3.5 py-2 rounded-xl bg-[#0F5B44] text-white text-xs font-black hover:bg-[#0B3528] flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Download Encrypted Vault
              </button>
            </div>
          </div>

          <p className="text-[10px] text-amber-800 font-medium">
            Encrypted vaults use client-side AES-256-GCM + unique PBKDF2 salt. Losing your backup password makes the encrypted file unrecoverable.
          </p>
        </div>

        <div className="border-t border-[#E6D9C2]/70 pt-3.5 space-y-2.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-black text-[#0B3528] flex items-center gap-1.5">
              <RotateCcw className="w-3.5 h-3.5 text-[#0F5B44]" />
              <span>Restore &amp; Recovery</span>
            </div>
            <label className="px-3 py-1.5 rounded-xl bg-[#FAF6ED] border border-[#E6D9C2] text-[11px] font-bold text-[#0B3528] hover:bg-[#F3EAD8] cursor-pointer">
              Restore Local .nikdhara.json
              <input
                type="file"
                accept=".json,.enc"
                onChange={handleRestoreLocalVaultFile}
                className="hidden"
              />
            </label>
          </div>

          <input
            type="password"
            value={restorePassword}
            onChange={(e) => setRestorePassword(e.target.value)}
            placeholder="Vault password (for encrypted restore)"
            className="w-full px-3 py-2 rounded-xl border border-[#E6D9C2] bg-[#FAF6ED]/50 text-xs text-[#0B3528]"
          />

          {showRestorePanel && (
            <div className="space-y-1.5 pt-1">
              {loadingBackups ? (
                <p className="text-[11px] text-[#556960]">Loading Google Drive backups...</p>
              ) : driveFiles.length === 0 ? (
                <p className="text-[11px] text-[#556960]">No NIKDHARA backup files found in your Google Drive yet.</p>
              ) : (
                <div className="max-h-48 overflow-y-auto space-y-1.5">
                  {driveFiles.map((f) => (
                    <div
                      key={f.id}
                      className="flex items-center justify-between gap-2 p-2 rounded-xl bg-white border border-[#E6D9C2]"
                    >
                      <div className="min-w-0">
                        <p className="font-bold text-[#0B3528] truncate">{f.name}</p>
                        <p className="text-[10px] text-[#556960]">
                          {formatBytes(f.size)} {f.modifiedTime ? `• ${f.modifiedTime.slice(0, 10)}` : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDownloadAndRestoreFile(f)}
                        className="px-2.5 py-1 rounded-lg bg-[#0F5B44] text-white text-[10px] font-bold hover:bg-[#0B3528] shrink-0 cursor-pointer"
                      >
                        Verify &amp; Restore
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {restoredPreview && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-950 space-y-1">
              <div className="font-black text-xs">Recovery Preview: {restoredPreview.trip.title}</div>
              <div className="text-[11px]">
                Route: {restoredPreview.trip.origin || '-'} → {restoredPreview.trip.destination || '-'} • Notes: {restoredPreview.notes.length} • Exported: {restoredPreview.exportedAt.slice(0, 10)}
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="bg-white rounded-3xl p-4 sm:p-5 border border-[#E6D9C2] shadow-xs space-y-3">
        <h4 className="text-xs font-black text-[#0B3528] uppercase tracking-wider">
          Photo & Video Compression ({compressionRows.length} items)
        </h4>
        {compressionRows.length === 0 ? (
          <p className="text-xs text-gray-500 py-4">
            No memory compression metadata recorded on current trip notes yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E6D9C2] text-[#0F5B44]">
                  <th className="py-2 pr-3">Memory</th>
                  <th className="py-2 pr-3">Original</th>
                  <th className="py-2 pr-3">Compressed</th>
                  <th className="py-2 pr-3">Saved</th>
                  <th className="py-2">Status</th>
                </tr>
              </thead>
              <tbody>
                {compressionRows.slice(0, 25).map((row) => (
                  <tr key={row.noteId} className="border-b border-[#FAF6ED]">
                    <td className="py-2 pr-3 font-semibold text-[#0B3528]">{row.fileName}</td>
                    <td className="py-2 pr-3">{formatBytes(row.originalBytes)}</td>
                    <td className="py-2 pr-3">{formatBytes(row.compressedBytes)}</td>
                    <td className="py-2 pr-3 font-bold text-emerald-700">{row.savedPercent}%</td>
                    <td className="py-2">
                      {row.status === 'uploaded' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                          Saved in Drive
                        </span>
                      ) : row.status === 'failed' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-100 text-red-700 text-[10px] font-bold">
                          Failed
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 text-[10px] font-semibold">
                          Waiting
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
