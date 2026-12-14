'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowLeftRight,
  BookOpen,
  Briefcase,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  Cloud,
  Database,
  Download,
  ExternalLink,
  Eye,
  FileArchive,
  FileText,
  Film,
  HardDrive,
  Home,
  Image as ImageIcon,
  Layers,
  LogIn,
  LogOut,
  Map as MapIcon,
  MapPin,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Settings,
  Trash2,
  User,
  Wifi,
  WifiOff,
  XCircle,
} from 'lucide-react';
import { Capacitor } from '@capacitor/core';
import { SyncTableDetail } from '@/lib/sync';
import { getOrCreateInstallationDeviceId } from '@/lib/device-sessions';
import { RealtimeConnectionStatus, subscribeRealtimeStatus } from '@/lib/realtime';
import { db } from '@/lib/db';
import {
  buildDriveAuthHeaders,
  getDriveConnectionStatus,
  openDriveOAuthUrl,
  resolveDriveApiUrl,
  startDriveOAuthConnect,
} from '@/lib/gdrive-vault';
import { registerCapacitorDriveDeepLink } from '@/lib/capacitor-native';
import { downloadBlobCrossPlatform } from '@/lib/budget-export';
import {
  computePendingByCategory,
  computeRealStorageBreakdown,
  formatStorageBytes,
  RealStorageBreakdown,
  StorageCategoryId,
} from '@/lib/sync-storage-metrics';
import {
  createCompletedTripArchive,
  downloadArchiveZipBlob,
  listTripArchives,
  previewTripArchiveRestore,
  restoreTripFromArchive,
  TripArchiveManifest,
  TripArchiveRecord,
} from '@/lib/trip-archive';
import { MediaMigrationPanel } from './MediaMigrationPanel';
import { TripArchiverPanel } from './TripArchiverPanel';
import { getSupabaseClient } from '@/lib/supabase';

export interface PendingQueueItemDetail {
  id: string;
  entity: string;
  action: 'insert' | 'update' | 'delete' | string;
  recordId: string;
  timestamp: string;
  title?: string;
  error?: string;
}

type SyncDashboardTab = 'overview' | 'queue' | 'backup' | 'storage';

interface SyncInspectorModalProps {
  isOpen: boolean;
  initialTab?: SyncDashboardTab;
  isSyncing: boolean;
  syncStatus: 'idle' | 'syncing' | 'synced' | 'failed' | 'offline' | 'signed_out';
  syncMessage: string;
  pendingCount: number;
  lastSyncedAt?: string | null;
  tableDetails?: SyncTableDetail[];
  pendingItems?: PendingQueueItemDetail[];
  cloudUser?: any;
  tripId?: string;
  tripTitle?: string;
  onTripRestored?: (tripId: string) => Promise<void> | void;
  onSyncNow: () => Promise<void> | void;
  onConnectCloud?: (
    url: string,
    key: string,
    email: string,
    password: string,
    mode: 'sign_in' | 'sign_up'
  ) => Promise<void>;
  onSignOutCloud?: () => Promise<void>;
  onDeleteQueueItem?: (queueId: string) => Promise<void> | void;
  onClose: () => void;
  localCounts?: {
    itineraryDays: number;
    transportLegs: number;
    accommodations: number;
    documents: number;
    expenses: number;
    checklistsNotes: number;
  };
}

export const SyncInspectorModal: React.FC<SyncInspectorModalProps> = ({
  isOpen,
  initialTab = 'overview',
  isSyncing,
  syncStatus,
  syncMessage,
  pendingCount,
  lastSyncedAt,
  tableDetails = [],
  pendingItems = [],
  cloudUser,
  tripId,
  tripTitle,
  onTripRestored,
  onSyncNow,
  onConnectCloud,
  onSignOutCloud,
  onDeleteQueueItem,
  onClose,
  localCounts = {
    itineraryDays: 0,
    transportLegs: 0,
    accommodations: 0,
    documents: 0,
    expenses: 0,
    checklistsNotes: 0,
  },
}) => {
  const [activeTab, setActiveTab] = useState<SyncDashboardTab>(initialTab);
  const [supabaseUrl, setSupabaseUrl] = useState(
    () => process.env.NEXT_PUBLIC_SUPABASE_URL || ''
  );
  const [supabaseKey, setSupabaseKey] = useState(
    () =>
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
      ''
  );
  const [showAdvancedSupabase, setShowAdvancedSupabase] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authMode, setAuthMode] = useState<'sign_in' | 'sign_up'>('sign_in');
  const [isAuthSubmitting, setIsAuthSubmitting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [showSettingsPanel, setShowSettingsPanel] = useState(false);
  const [showWorkflowInfo, setShowWorkflowInfo] = useState(false);
  const [storageOverviewMode, setStorageOverviewMode] = useState<'storage' | 'datatype'>('storage');
  const [storageSortMode, setStorageSortMode] = useState<'size' | 'items'>('size');
  const [isPaused, setIsPaused] = useState(false);
  const [realtimeStatus, setRealtimeStatus] = useState<RealtimeConnectionStatus>('disconnected');
  const [lastAttemptedSyncAt, setLastAttemptedSyncAt] = useState<string | null>(null);
  const [deviceId, setDeviceId] = useState<string>('unknown');

  const [driveActionMsg, setDriveActionMsg] = useState<string | null>(null);

  useEffect(() => {
    const unsub = subscribeRealtimeStatus((s) => setRealtimeStatus(s));
    try {
      setDeviceId(getOrCreateInstallationDeviceId());
    } catch { }
    db.meta
      .get('lastAttemptedSyncAt')
      .then((rec) => {
        if (rec?.value) setLastAttemptedSyncAt(String(rec.value));
      })
      .catch(() => { });
    return () => unsub();
  }, [isOpen, lastSyncedAt, syncStatus]);

  useEffect(() => {
    if (!isOpen) return;
    const refreshDriveStatus = () => {
      getDriveConnectionStatus()
        .then((status) => {
          setDriveConnected(Boolean(status.connected));
          setDriveEmail(status.email || null);
          if (status.quota) {
            const totalBytes = Number(status.quota.limit || 0);
            const usedBytes = Number(status.quota.usage || 0);
            setDriveQuota({
              totalBytes,
              usedBytes,
              availableBytes: Math.max(0, totalBytes - usedBytes),
              percentUsed: totalBytes > 0 ? Math.min(100, Math.round((usedBytes / totalBytes) * 100)) : 0,
            });
          }
        })
        .catch(() => { });
    };
    const unregDeep = registerCapacitorDriveDeepLink((res) => {
      if (res.connected) {
        setDriveActionMsg(res.email ? `Connected Google Drive: ${res.email}` : 'Google Drive connected.');
      } else if (res.error) {
        setDriveActionMsg(res.error);
      }
      refreshDriveStatus();
    });
    const onVis = () => {
      if (document.visibilityState === 'visible') {
        refreshDriveStatus();
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      unregDeep();
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [isOpen]);

  // Real device/IndexedDB & Cloud Drive metrics
  const [storageBreakdown, setStorageBreakdown] = useState<RealStorageBreakdown | null>(null);
  const [notesMediaTypeMap, setNotesMediaTypeMap] = useState<Map<string, { mediaType?: string }>>(
    () => new Map()
  );
  const [driveQuota, setDriveQuota] = useState<{
    totalBytes: number;
    usedBytes: number;
    availableBytes: number;
    percentUsed: number;
  } | null>(null);
  const [driveBreakdown, setDriveBreakdown] = useState<{
    photosBytes: number;
    photosCount: number;
    videosBytes: number;
    videosCount: number;
    archivesBytes: number;
    archivesCount: number;
    otherNikdharaBytes: number;
    otherNikdharaCount: number;
    totalNikdharaBytes: number;
  } | null>(null);
  const [supabaseStorageStatus, setSupabaseStorageStatus] = useState<{
    totalRecords: number;
    totalBytes: number;
    categories: {
      tripData: { count: number; bytes: number };
      documents: { count: number; bytes: number };
      notes: { count: number; bytes: number };
      places: { count: number; bytes: number };
      archives: { count: number; bytes: number };
      legacyMedia: { count: number; bytes: number };
    };
  } | null>(null);
  const [supabaseStatusError, setSupabaseStatusError] = useState<string | null>(null);
  const [driveConnected, setDriveConnected] = useState(false);
  const [driveEmail, setDriveEmail] = useState<string | null>(null);

  // Trip Archives & Restore state
  const [archives, setArchives] = useState<TripArchiveRecord[]>([]);
  const [archivesLoading, setArchivesLoading] = useState(false);
  const [archiveBusyMsg, setArchiveBusyMsg] = useState<string | null>(null);
  const [archiveError, setArchiveError] = useState<string | null>(null);
  const [selectedArchiveDetails, setSelectedArchiveDetails] = useState<TripArchiveRecord | null>(null);
  const [restorePreview, setRestorePreview] = useState<{
    archive: TripArchiveRecord;
    manifest: TripArchiveManifest;
    files: Map<string, Uint8Array>;
    hasExistingTrip: boolean;
  } | null>(null);
  const [restoreReport, setRestoreReport] = useState<{
    tripName: string;
    mode: 'new' | 'merge';
    restoredCounts: Record<string, number>;
  } | null>(null);

  // Toggles
  const [autoSyncEnabled, setAutoSyncEnabled] = useState<boolean>(() => {
    if (typeof localStorage === 'undefined') return true;
    return localStorage.getItem('yatra_auto_sync') !== 'false';
  });
  const [autoTripBackupEnabled, setAutoTripBackupEnabled] = useState<boolean>(() => {
    if (typeof localStorage === 'undefined') return true;
    return localStorage.getItem('yatra_auto_trip_backup') !== 'false';
  });
  const [offlineAccessEnabled, setOfflineAccessEnabled] = useState<boolean>(() => {
    if (typeof localStorage === 'undefined') return true;
    return localStorage.getItem('yatra_offline_access') !== 'false';
  });

  // Live sync progress & timing metrics
  const [syncStartMs, setSyncStartMs] = useState<number | null>(null);
  const [elapsedSec, setElapsedSec] = useState<number>(0);
  const [lastRunDurationSec, setLastRunDurationSec] = useState<number | null>(null);
  const [lastRunSyncedCount, setLastRunSyncedCount] = useState<number>(0);
  const [sessionTotalCount, setSessionTotalCount] = useState<number>(0);
  const wasSyncingRef = useRef<boolean>(false);

  const isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;

  // Escape key closes modal
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const refreshArchives = async () => {
    setArchivesLoading(true);
    try {
      const list = await listTripArchives();
      setArchives(list);
    } catch {
      // Ignore
    } finally {
      setArchivesLoading(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    let active = true;

    const refreshStorageAndDrive = () => {
      computeRealStorageBreakdown()
        .then((res) => {
          if (active) setStorageBreakdown(res);
        })
        .catch(() => { });

      db.notes
        .toArray()
        .then((rows) => {
          if (!active) return;
          const map = new Map<string, { mediaType?: string }>();
          for (const r of rows) {
            map.set(r.id, { mediaType: r.mediaType });
          }
          setNotesMediaTypeMap(map);
        })
        .catch(() => { });
      getDriveConnectionStatus()
        .then((status) => {
          if (!active) return;
          setDriveConnected(Boolean(status.connected));
          setDriveEmail(status.email || null);
          setDriveBreakdown(status.breakdown || null);
          if (status.quota && status.quota.limit > 0) {
            const totalBytes = status.quota.limit;
            const usedBytes = Math.max(0, status.quota.usage);
            const availableBytes = Math.max(0, totalBytes - usedBytes);
            const percentUsed = (usedBytes / totalBytes) * 100;
            setDriveQuota({ totalBytes, usedBytes, availableBytes, percentUsed });
          } else {
            setDriveQuota(null);
          }
        })
        .catch(() => { });

      buildDriveAuthHeaders()
        .then((headers) =>
          fetch(resolveDriveApiUrl('/api/supabase/storage-status'), {
            headers,
            credentials: headers.Authorization ? 'omit' : 'include',
          })
        )
        .then(async (res) => {
          if (!res.ok) {
            return { ok: false, error: `Unavailable (HTTP ${res.status})` };
          }
          return res.json();
        })
        .then(async (data) => {
          if (!active) return;
          if (data?.ok && data?.categories) {
            setSupabaseStatusError(null);
            setSupabaseStorageStatus({
              totalRecords: Number(data.totalRecords || 0),
              totalBytes: Number(data.totalBytes || 0),
              categories: data.categories,
            });
            return;
          }
          // Fallback: query Supabase directly from the authenticated client (avoids localhost HTTP 431 on oversized JWTs)
          const sb = getSupabaseClient();
          const uid = cloudUser?.id;
          if (sb && uid) {
            try {
              const { data: trips, error: tripsErr } = await sb.from('trips').select('*').eq('user_id', uid);
              if (!tripsErr && Array.isArray(trips)) {
                const tripIds = trips.map((t: any) => t.id);
                const jsonLen = (rows: any[] | null | undefined) =>
                  rows && rows.length ? new TextEncoder().encode(JSON.stringify(rows)).length : 0;
                let tripDataCount = trips.length;
                let tripDataBytes = jsonLen(trips);
                let notesCount = 0;
                let notesBytes = 0;
                let placesCount = 0;
                let placesBytes = 0;
                let docsCount = 0;
                let docsBytes = 0;
                if (tripIds.length > 0) {
                  const [dRes, iRes, tRes, sRes, eRes, bRes, cRes, bkRes, nRes, pRes, docRes] = await Promise.all([
                    sb.from('itinerary_days').select('*').in('trip_id', tripIds),
                    sb.from('itinerary_items').select('*').in('trip_id', tripIds),
                    sb.from('transport_legs').select('*').in('trip_id', tripIds),
                    sb.from('accommodation_stays').select('*').in('trip_id', tripIds),
                    sb.from('expenses').select('*').in('trip_id', tripIds),
                    sb.from('budget_categories').select('*').in('trip_id', tripIds),
                    sb.from('checklist_items').select('*').in('trip_id', tripIds),
                    sb.from('bookings').select('*').in('trip_id', tripIds),
                    sb.from('trip_notes').select('*').in('trip_id', tripIds),
                    sb.from('places').select('*').in('trip_id', tripIds),
                    sb.from('booking_documents').select('*').in('trip_id', tripIds),
                  ]);
                  for (const r of [dRes, iRes, tRes, sRes, eRes, bRes, cRes, bkRes]) {
                    if (Array.isArray(r.data)) {
                      tripDataCount += r.data.length;
                      tripDataBytes += jsonLen(r.data);
                    }
                  }
                  if (Array.isArray(nRes.data)) {
                    notesCount = nRes.data.length;
                    notesBytes = jsonLen(nRes.data);
                  }
                  if (Array.isArray(pRes.data)) {
                    placesCount = pRes.data.length;
                    placesBytes = jsonLen(pRes.data);
                  }
                  if (Array.isArray(docRes.data)) {
                    docsCount = docRes.data.length;
                    docsBytes = jsonLen(docRes.data);
                  }
                }
                const totalRecords = tripDataCount + notesCount + placesCount + docsCount;
                const totalBytes = tripDataBytes + notesBytes + placesBytes + docsBytes;
                if (active) {
                  setSupabaseStatusError(null);
                  setSupabaseStorageStatus({
                    totalRecords,
                    totalBytes,
                    categories: {
                      tripData: { count: tripDataCount, bytes: tripDataBytes },
                      documents: { count: docsCount, bytes: docsBytes },
                      notes: { count: notesCount, bytes: notesBytes },
                      places: { count: placesCount, bytes: placesBytes },
                      archives: { count: 0, bytes: 0 },
                      legacyMedia: { count: 0, bytes: 0 },
                    },
                  });
                }
                return;
              }
            } catch {
              // Fall through to honest Unavailable error
            }
          }
          if (active && data?.error) {
            setSupabaseStatusError(String(data.error));
          }
        })
        .catch((err: any) => {
          if (active) setSupabaseStatusError(err?.message || 'Unavailable');
        });
    };

    refreshStorageAndDrive();
    window.addEventListener('yatra_storage_updated', refreshStorageAndDrive);

    refreshArchives();

    return () => {
      active = false;
      window.removeEventListener('yatra_storage_updated', refreshStorageAndDrive);
    };
  }, [isOpen, lastSyncedAt]);

  useEffect(() => {
    if (isSyncing && !wasSyncingRef.current) {
      const start = Date.now();
      setSyncStartMs(start);
      setElapsedSec(0);
      setLastRunDurationSec(null);
      setSessionTotalCount(Math.max(pendingCount, pendingItems.length, 0));
      wasSyncingRef.current = true;
    } else if (isSyncing && wasSyncingRef.current) {
      setSessionTotalCount((prev) => Math.max(prev, pendingCount, pendingItems.length));
    } else if (!isSyncing && wasSyncingRef.current) {
      wasSyncingRef.current = false;
      if (syncStartMs !== null) {
        const finalSec = Math.max(1, Math.round((Date.now() - syncStartMs) / 1000));
        setLastRunDurationSec(finalSec);
        setElapsedSec(finalSec);
      }
      setLastRunSyncedCount((prev) =>
        Math.max(prev, Math.max(0, sessionTotalCount - pendingCount))
      );
    }
  }, [isSyncing, pendingCount, pendingItems.length, syncStartMs, sessionTotalCount]);

  useEffect(() => {
    if (!isSyncing || syncStartMs === null) return;
    const id = window.setInterval(() => {
      setElapsedSec(Math.max(0, Math.floor((Date.now() - syncStartMs) / 1000)));
    }, 1000);
    return () => window.clearInterval(id);
  }, [isSyncing, syncStartMs]);

  const formatDuration = (sec: number): string => {
    const safe = Math.max(0, Math.round(sec));
    if (safe < 60) return `${safe}s`;
    const mins = Math.floor(safe / 60);
    const rem = safe % 60;
    return rem > 0 ? `${mins}m ${rem}s` : `${mins}m`;
  };

  const formatSyncTime = (iso?: string | null) => {
    if (!iso) return 'Not synced yet';
    try {
      const d = new Date(iso);
      const now = new Date();
      const sameDay =
        d.getDate() === now.getDate() &&
        d.getMonth() === now.getMonth() &&
        d.getFullYear() === now.getFullYear();
      const timeStr = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      return sameDay
        ? `Today, ${timeStr}`
        : `${d.toLocaleDateString([], { month: 'short', day: 'numeric' })}, ${timeStr}`;
    } catch {
      return 'Recently';
    }
  };

  const pendingBreakdown = useMemo(
    () => computePendingByCategory(pendingItems, notesMediaTypeMap),
    [pendingItems, notesMediaTypeMap]
  );

  const failedItems = useMemo(
    () => pendingItems.filter((item) => Boolean(item.error)),
    [pendingItems]
  );

  const handleToggleAutoSync = () => {
    const next = !autoSyncEnabled;
    setAutoSyncEnabled(next);
    setIsPaused(!next);
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem('yatra_auto_sync', String(next));
        window.dispatchEvent(new Event('yatra_app_settings_updated'));
      } catch { }
    }
  };

  const handleToggleAutoTripBackup = () => {
    const next = !autoTripBackupEnabled;
    setAutoTripBackupEnabled(next);
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem('yatra_auto_trip_backup', String(next));
      } catch { }
    }
  };

  const handleToggleOfflineAccess = () => {
    const next = !offlineAccessEnabled;
    setOfflineAccessEnabled(next);
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem('yatra_offline_access', String(next));
        window.dispatchEvent(new Event('yatra_app_settings_updated'));
      } catch { }
    }
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onConnectCloud) return;
    setAuthError(null);
    setIsAuthSubmitting(true);
    try {
      await onConnectCloud(supabaseUrl, supabaseKey, email, password, authMode);
      setShowSettingsPanel(false);
    } catch (err: any) {
      setAuthError(err?.message || 'Authentication failed');
    } finally {
      setIsAuthSubmitting(false);
    }
  };

  const handleCreateOrRetryArchive = async (targetTripId?: string, forceNewVersion = false) => {
    const id = targetTripId || tripId;
    if (!id) {
      setArchiveError('No active trip selected to archive.');
      return;
    }
    setArchiveError(null);
    setArchiveBusyMsg('Preparing trip ZIP archive...');
    try {
      const res = await createCompletedTripArchive({
        tripId: id,
        forceNewVersion,
        onStage: (_st, detail) => {
          if (detail) setArchiveBusyMsg(detail);
        },
      });
      await refreshArchives();
      if (res.status === 'failed' && res.lastError) {
        setArchiveError(res.lastError);
      }
    } catch (err: any) {
      setArchiveError(err?.message || 'Failed to generate trip archive.');
    } finally {
      setArchiveBusyMsg(null);
    }
  };

  const handleDownloadArchiveZip = async (archive: TripArchiveRecord) => {
    if (!archive.driveFileId && !archive.supabaseStoragePath) {
      setArchiveError('Archive ZIP is not yet uploaded to Google Drive or Supabase Storage.');
      return;
    }
    setArchiveError(null);
    setArchiveBusyMsg(`Downloading ${archive.archiveFilename}...`);
    try {
      const blob = await downloadArchiveZipBlob(archive);
      await downloadBlobCrossPlatform(blob, archive.archiveFilename, 'application/zip');
    } catch (err: any) {
      setArchiveError(err?.message || 'Could not download archive ZIP.');
    } finally {
      setArchiveBusyMsg(null);
    }
  };

  const handleStartRestorePreview = async (archive: TripArchiveRecord) => {
    setArchiveError(null);
    setRestoreReport(null);
    setArchiveBusyMsg(`Verifying ${archive.archiveFilename}...`);
    try {
      const preview = await previewTripArchiveRestore(archive);
      setRestorePreview({ archive, ...preview });
    } catch (err: any) {
      setArchiveError(err?.message || 'Failed to extract or verify archive ZIP.');
    } finally {
      setArchiveBusyMsg(null);
    }
  };

  const handleConfirmRestore = async (mode: 'new' | 'merge') => {
    if (!restorePreview) return;
    setArchiveError(null);
    setArchiveBusyMsg('Restoring trip data & media references...');
    try {
      const report = await restoreTripFromArchive({
        archive: restorePreview.archive,
        mode,
        extracted: {
          manifest: restorePreview.manifest,
          files: restorePreview.files,
        },
      });
      setRestoreReport(report);
      setRestorePreview(null);
      await refreshArchives();
      await onTripRestored?.(report.tripId);
    } catch (err: any) {
      setArchiveError(err?.message || 'Restore failed.');
    } finally {
      setArchiveBusyMsg(null);
    }
  };

  const defaultDetails: SyncTableDetail[] =
    tableDetails.length > 0
      ? tableDetails
      : [
        {
          name: 'Itinerary Days',
          synced: cloudUser ? localCounts.itineraryDays : 0,
          pending: pendingItems.filter(
            (q) => q.entity === 'itineraryDays' || q.entity === 'itineraryItems'
          ).length,
          status: 'synced',
        },
        {
          name: 'Transport',
          synced: cloudUser ? localCounts.transportLegs : 0,
          pending: pendingItems.filter((q) => q.entity === 'transportLegs').length,
          status: 'synced',
        },
        {
          name: 'Stays',
          synced: cloudUser ? localCounts.accommodations : 0,
          pending: pendingItems.filter((q) => q.entity === 'accommodations').length,
          status: 'synced',
        },
        {
          name: 'Documents',
          synced: cloudUser ? localCounts.documents : 0,
          pending: pendingItems.filter((q) => q.entity === 'documents').length,
          status: 'synced',
        },
        {
          name: 'Expenses',
          synced: cloudUser ? localCounts.expenses : 0,
          pending: pendingItems.filter((q) => q.entity === 'expenses').length,
          status: 'synced',
        },
        {
          name: 'Notes & Memories',
          synced: cloudUser ? localCounts.checklistsNotes : 0,
          pending: pendingItems.filter(
            (q) => q.entity === 'checklists' || q.entity === 'notes'
          ).length,
          status: 'synced',
        },
      ];

  const activeTripSyncedCount = defaultDetails.reduce((acc, d) => acc + (d.synced || 0), 0);
  const syncedItemsCount =
    cloudUser && supabaseStorageStatus && supabaseStorageStatus.totalRecords > 0
      ? Math.max(activeTripSyncedCount, supabaseStorageStatus.totalRecords)
      : activeTripSyncedCount;
  const actualPending = Math.max(pendingCount, pendingItems.length);
  const totalItemsDisplay = syncedItemsCount + actualPending + failedItems.length;
  const completedPctRaw =
    totalItemsDisplay > 0
      ? (() => {
        const raw = Math.min(100, Math.max(0, Number(((syncedItemsCount / totalItemsDisplay) * 100).toFixed(1))));
        return (actualPending > 0 || failedItems.length > 0) && raw >= 100 ? 99.9 : raw;
      })()
      : actualPending === 0 && cloudUser && failedItems.length === 0
        ? 100
        : 0;

  const diagnosticPlatform =
    typeof window !== 'undefined' && Capacitor.isNativePlatform()
      ? `Android APK (${Capacitor.getPlatform()})`
      : 'Web Browser';
  const diagnosticApiBase =
    process.env.NEXT_PUBLIC_API_BASE_URL ||
    (typeof window !== 'undefined' ? window.location.origin : 'Unknown');
  const diagnosticSupabaseRef = (() => {
    const rawUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
    try {
      return new URL(rawUrl).hostname.split('.')[0] || rawUrl || 'Unconfigured';
    } catch {
      return rawUrl || 'Unconfigured';
    }
  })();
  const diagnosticUserId = cloudUser?.id
    ? `${String(cloudUser.id).slice(0, 8)}…${String(cloudUser.id).slice(-4)}`
    : 'Not signed in';
  const diagnosticAppVersion = process.env.NEXT_PUBLIC_APP_VERSION || '0.1.0';
  const diagnosticLastError =
    (syncStatus === 'failed' && syncMessage ? syncMessage : null) || failedItems[0]?.error || 'None';

  const effectiveSessionTotal = Math.max(sessionTotalCount, actualPending);
  const succeededInSession =
    isSyncing || lastRunDurationSec !== null
      ? Math.max(0, effectiveSessionTotal - actualPending)
      : lastRunSyncedCount;
  const sessionProgressPct = isSyncing
    ? effectiveSessionTotal > 0
      ? Math.min(99, Math.max(8, Math.round((succeededInSession / effectiveSessionTotal) * 100)))
      : Math.min(90, Math.max(15, 15 + Math.min(75, elapsedSec * 12)))
    : completedPctRaw;
  const completedPct = isSyncing ? Math.min(99, Math.round(sessionProgressPct)) : completedPctRaw;

  const etaSeconds =
    isSyncing && succeededInSession > 0 && actualPending > 0 && elapsedSec > 0
      ? Math.max(1, Math.ceil((elapsedSec / succeededInSession) * actualPending))
      : null;

  const pendingBytes = useMemo(() => {
    if (!storageBreakdown || totalItemsDisplay <= 0 || actualPending <= 0) return 0;
    const avg = storageBreakdown.totalLocalBytes / Math.max(1, totalItemsDisplay);
    return Math.round(avg * actualPending);
  }, [storageBreakdown, totalItemsDisplay, actualPending]);

  const sortedCategories = useMemo(() => {
    const list = [...(storageBreakdown?.categories || [])];
    if (storageSortMode === 'items') {
      return list.sort((a, b) => b.items - a.items);
    }
    return list.sort((a, b) => b.bytes - a.bytes);
  }, [storageBreakdown, storageSortMode]);

  const categoryById = useMemo(() => {
    const map = new Map<StorageCategoryId, { bytes: number; items: number; percent: number }>();
    for (const c of storageBreakdown?.categories || []) {
      map.set(c.id, { bytes: c.bytes, items: c.items, percent: c.percent });
    }
    return map;
  }, [storageBreakdown]);

  const latestArchive = archives[0] || null;
  const archivesTotalBytes = useMemo(
    () => archives.reduce((sum, a) => sum + (a.archiveSize || 0), 0),
    [archives]
  );

  const supabaseMetrics = useMemo(() => {
    const cats = supabaseStorageStatus?.categories;
    const tripDataBytes = cats?.tripData.bytes ?? 0;
    const notesBytes = cats?.notes.bytes ?? 0;
    const placesBytes = cats?.places.bytes ?? 0;
    const docsBytes = cats?.documents.bytes ?? 0;
    const structuredBytes = tripDataBytes + notesBytes + placesBytes;
    const supabaseArchiveBytes = cats?.archives.bytes ?? 0;
    const totalMeasuredBytes =
      supabaseStorageStatus?.totalBytes ??
      structuredBytes + docsBytes + supabaseArchiveBytes;
    const pct = (val: number) =>
      totalMeasuredBytes > 0 ? Math.round((val / totalMeasuredBytes) * 1000) / 10 : 0;
    return {
      totalRecords: supabaseStorageStatus?.totalRecords ?? 0,
      tripDataBytes,
      tripDataCount: cats?.tripData.count ?? 0,
      notesBytes,
      notesCount: cats?.notes.count ?? 0,
      placesBytes,
      placesCount: cats?.places.count ?? 0,
      structuredBytes,
      docsBytes,
      docsItems: cats?.documents.count ?? 0,
      supabaseArchiveCount: cats?.archives.count ?? 0,
      supabaseArchiveBytes,
      totalMeasuredBytes,
      tripDataPct: pct(tripDataBytes),
      docsPct: pct(docsBytes),
      notesPct: pct(notesBytes),
      placesPct: pct(placesBytes),
      archivesPct: pct(supabaseArchiveBytes),
    };
  }, [supabaseStorageStatus]);

  const driveMetrics = useMemo(() => {
    const photosBytes = driveBreakdown?.photosBytes ?? 0;
    const videosBytes = driveBreakdown?.videosBytes ?? 0;
    const driveArchiveBytes = driveBreakdown?.archivesBytes ?? 0;
    const nikdharaTotal = photosBytes + videosBytes + driveArchiveBytes;
    const otherDriveBytes = driveQuota
      ? Math.max(0, driveQuota.usedBytes - nikdharaTotal)
      : driveBreakdown?.otherNikdharaBytes ?? 0;
    const totalUsed = driveQuota ? driveQuota.usedBytes : nikdharaTotal + otherDriveBytes;
    const shareOf = (val: number) => {
      if (driveQuota && driveQuota.totalBytes > 0) {
        return Math.round((val / driveQuota.totalBytes) * 1000) / 10;
      }
      return totalUsed > 0 ? Math.round((val / totalUsed) * 1000) / 10 : 0;
    };
    const barDenom = Math.max(1, nikdharaTotal + otherDriveBytes);
    const barShareOf = (val: number) => (val / barDenom) * 100;
    return {
      photosBytes,
      photosCount: driveBreakdown?.photosCount ?? 0,
      videosBytes,
      videosCount: driveBreakdown?.videosCount ?? 0,
      driveArchiveBytes,
      driveArchiveCount: driveBreakdown?.archivesCount ?? 0,
      otherDriveBytes,
      totalNikdharaDriveBytes: nikdharaTotal,
      photosPct: shareOf(photosBytes),
      videosPct: shareOf(videosBytes),
      archivesPct: shareOf(driveArchiveBytes),
      otherPct: shareOf(otherDriveBytes),
      photosBarPct: barShareOf(photosBytes),
      videosBarPct: barShareOf(videosBytes),
      archivesBarPct: barShareOf(driveArchiveBytes),
      otherBarPct: barShareOf(otherDriveBytes),
    };
  }, [driveBreakdown, driveQuota]);

  if (!isOpen) return null;

  const getCategoryVisual = (id: StorageCategoryId) => {
    switch (id) {
      case 'photos':
        return { icon: <ImageIcon className="w-4 h-4 text-purple-600" />, bg: 'bg-purple-50 border-purple-100' };
      case 'videos':
        return { icon: <Film className="w-4 h-4 text-sky-600" />, bg: 'bg-sky-50 border-sky-100' };
      case 'tripData':
        return { icon: <MapIcon className="w-4 h-4 text-emerald-700" />, bg: 'bg-emerald-50 border-emerald-100' };
      case 'documents':
        return { icon: <FileText className="w-4 h-4 text-teal-700" />, bg: 'bg-teal-50 border-teal-100' };
      case 'notes':
        return { icon: <BookOpen className="w-4 h-4 text-amber-600" />, bg: 'bg-amber-50 border-amber-100' };
      case 'places':
        return { icon: <MapPin className="w-4 h-4 text-rose-600" />, bg: 'bg-rose-50 border-rose-100' };
      case 'resources':
      default:
        return { icon: <Briefcase className="w-4 h-4 text-indigo-600" />, bg: 'bg-indigo-50 border-indigo-100' };
    }
  };

  const cloudPercentUsed = driveQuota
    ? Math.min(100, Math.max(0, Math.round(driveQuota.percentUsed)))
    : 0;
  const donutRadius = 34;
  const donutCircumference = 2 * Math.PI * donutRadius;
  const donutOffset = donutCircumference - (cloudPercentUsed / 100) * donutCircumference;

  const statusLabel = !isOnline
    ? 'Offline Mode'
    : isSyncing
      ? 'Connected & Syncing'
      : syncStatus === 'failed' || failedItems.length > 0
        ? 'Sync Attention Needed'
        : syncStatus === 'signed_out' || !cloudUser
          ? 'Cloud Sign-In Required'
          : actualPending > 0
            ? 'Connected • Pending Upload'
            : 'Connected & Synced';

  const renderArchiveStatusPill = (status: TripArchiveRecord['status']) => {
    if (status === 'completed' || status === 'restored') {
      return (
        <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-[#0F5B44] border border-emerald-200 text-[10px] font-black inline-flex items-center gap-1">
          <CheckCircle2 className="w-3 h-3" />
          <span>{status === 'restored' ? 'Restored' : 'Ready'}</span>
        </span>
      );
    }
    if (status === 'partial') {
      return (
        <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-black inline-flex items-center gap-1">
          <AlertCircle className="w-3 h-3" />
          <span>Partial</span>
        </span>
      );
    }
    if (status === 'failed') {
      return (
        <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 text-[10px] font-black inline-flex items-center gap-1">
          <XCircle className="w-3 h-3" />
          <span>Failed</span>
        </span>
      );
    }
    return (
      <span className="px-2 py-0.5 rounded-full bg-sky-50 text-sky-700 border border-sky-200 text-[10px] font-black inline-flex items-center gap-1">
        <RefreshCw className="w-3 h-3 animate-spin" />
        <span className="capitalize">{status.replace(/_/g, ' ')}</span>
      </span>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#061812]/75 backdrop-blur-xl flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-200"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Sync and Storage"
    >
      <div className="relative bg-[#F5F4EC] w-full max-w-lg md:max-w-3xl max-h-[94vh] sm:max-h-[88vh] overflow-y-auto rounded-t-[28px] sm:rounded-[28px] shadow-2xl border border-white/80 flex flex-col safe-bottom touch-scroll">
        {/* 1. HERO HEADER */}
        <div className="relative bg-gradient-to-br from-[#062E22] via-[#0B3D2E] to-[#125B43] text-white px-4 pt-4 pb-4 overflow-hidden shrink-0">
          <div className="absolute -right-10 -top-10 w-44 h-44 rounded-full bg-amber-300/10 blur-2xl pointer-events-none" />
          <div className="relative flex items-center justify-between">
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Sync and Storage"
              className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 backdrop-blur-xs flex items-center justify-center transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-1.5">
              <span className="w-6 h-6 rounded-lg bg-emerald-500/30 border border-emerald-300/30 flex items-center justify-center">
                <Cloud className="w-3.5 h-3.5 text-amber-300" />
              </span>
              <span className="text-xs font-black tracking-[0.18em] uppercase text-white/95">
                NIKDHARA
              </span>
            </div>

            <button
              type="button"
              onClick={() => setShowSettingsPanel((prev) => !prev)}
              aria-label="Cloud Account & Settings"
              className={`w-9 h-9 rounded-full backdrop-blur-xs flex items-center justify-center transition-colors cursor-pointer ${showSettingsPanel ? 'bg-amber-400 text-[#062E22]' : 'bg-white/15 hover:bg-white/25 text-white'
                }`}
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>

          <div className="relative text-center mt-2 space-y-0.5">
            <h2 className="text-lg sm:text-xl font-serif font-black tracking-tight flex items-center justify-center gap-2">
              <Cloud className="w-5 h-5 text-emerald-300" />
              <span>Sync, Backup &amp; Storage</span>
            </h2>
            <p className="text-[10.5px] text-emerald-100/85 font-medium max-w-xs mx-auto">
              Keep your trips, data and memories safe, organized and always in sync.
            </p>
          </div>
        </div>

        {/* 2. FOUR-TAB NAVIGATION BAR (FITS 320px+ WITHOUT CLIPPING) */}
        <div className="bg-white border-b border-[#E6E2D6] px-2.5 py-2 grid grid-cols-4 gap-1 shrink-0">
          {[
            { id: 'overview' as const, label: 'Overview', icon: <Home className="w-3.5 h-3.5 shrink-0" /> },
            {
              id: 'queue' as const,
              label: actualPending > 0 ? `Queue (${actualPending})` : 'Queue',
              icon: <RefreshCw className="w-3.5 h-3.5 shrink-0" />,
            },
            { id: 'backup' as const, label: 'Backup', icon: <FileArchive className="w-3.5 h-3.5 shrink-0" /> },
            { id: 'storage' as const, label: 'Storage', icon: <HardDrive className="w-3.5 h-3.5 shrink-0" /> },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-1.5 py-1.5 rounded-xl text-[10.5px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer transition-colors truncate ${activeTab === tab.id
                ? 'bg-[#0F5B44] text-white shadow-xs'
                : 'text-gray-600 hover:bg-[#F5F4EC]'
                }`}
            >
              {tab.icon}
              <span className="truncate">{tab.label}</span>
            </button>
          ))}
        </div>

        {/* BODY */}
        <div className="p-3.5 space-y-3">
          {/* ERROR BANNER */}
          {(syncStatus === 'failed' || failedItems.length > 0 || archiveError) && (
            <div className="rounded-2xl bg-rose-50 border border-rose-200 p-3 flex items-start justify-between gap-2.5 shadow-xs">
              <div className="flex items-start gap-2 min-w-0">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <p className="text-xs font-black text-rose-900">
                    {archiveError
                      ? 'Backup / Restore Notice'
                      : failedItems.length > 0
                        ? `${failedItems.length} item${failedItems.length === 1 ? '' : 's'} failed to sync`
                        : 'Cloud Sync Error'}
                  </p>
                  <p className="text-[11px] text-rose-700 break-words mt-0.5">
                    {archiveError || failedItems[0]?.error || syncMessage}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={archiveError ? () => setArchiveError(null) : onSyncNow}
                className="px-3 py-1 rounded-full bg-rose-600 text-white text-[10.5px] font-bold shrink-0 cursor-pointer"
              >
                {archiveError ? 'Dismiss' : 'Retry'}
              </button>
            </div>
          )}

          {/* LIVE SYNC PROGRESS CARD WITH 1-TAP SYNC NOW */}
          <div className="bg-white rounded-2xl p-3.5 border border-[#E6E2D6] shadow-xs flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-gradient-to-br from-emerald-500 to-[#0F5B44] text-white flex items-center justify-center shrink-0 shadow-sm ring-4 ring-emerald-50">
              <Cloud className={`w-4.5 h-4.5 ${isSyncing ? 'animate-pulse' : ''}`} />
            </div>
            <div className="flex-1 min-w-0 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="text-xs sm:text-sm font-black text-[#0B3528] truncate">
                    {isSyncing ? 'Syncing Your Data...' : statusLabel}
                  </h3>
                  <p className="text-[10px] text-gray-500 truncate">
                    {isSyncing
                      ? 'Uploading media to Drive and data to Supabase...'
                      : syncMessage || 'Media in Google Drive • Data in Supabase'}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="px-2 py-0.5 rounded-md bg-emerald-100 text-[#0F5B44] text-[10.5px] font-black">
                    {Math.round(sessionProgressPct)}%
                  </span>
                  <button
                    type="button"
                    onClick={onSyncNow}
                    disabled={!isOnline || isSyncing}
                    className="px-2.5 py-1 rounded-full bg-[#0F5B44] hover:bg-[#0B3528] disabled:opacity-50 text-white text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <RefreshCw className={`w-3 h-3 ${isSyncing ? 'animate-spin' : ''}`} />
                    <span>{isSyncing ? 'Syncing' : 'Sync'}</span>
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <div className="flex-1 h-2 bg-gray-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-emerald-500 to-[#0F5B44] rounded-full transition-all duration-500"
                    style={{ width: `${Math.min(100, Math.max(4, sessionProgressPct))}%` }}
                  />
                </div>
                <button
                  type="button"
                  onClick={handleToggleAutoSync}
                  aria-label={isPaused ? 'Resume auto sync' : 'Pause auto sync'}
                  className="w-6 h-6 rounded-full border border-[#E6E2D6] bg-[#FAF8F2] flex items-center justify-center text-[#0F5B44] shrink-0 cursor-pointer"
                >
                  {isPaused || !autoSyncEnabled ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
                </button>
              </div>

              <div className="flex items-center justify-between text-[10px] font-semibold text-gray-500">
                <span>
                  {storageBreakdown
                    ? `${formatStorageBytes(storageBreakdown.totalLocalBytes)} local`
                    : 'Measuring...'}
                  {pendingBytes > 0 ? ` • ${formatStorageBytes(pendingBytes)} pending` : ''}
                </span>
                <span>
                  {isSyncing
                    ? etaSeconds !== null
                      ? `~ ${formatDuration(etaSeconds)} remaining`
                      : `Elapsed ${formatDuration(elapsedSec)}`
                    : `Last Sync: ${formatSyncTime(lastSyncedAt)}`}
                </span>
              </div>
            </div>
          </div>

          {/* 5-TILE KPI ROW */}
          <div className="grid grid-cols-5 gap-1.5">
            {[
              { label: 'Total Items', value: totalItemsDisplay.toLocaleString(), color: 'text-[#0B3528]' },
              { label: 'Synced', value: syncedItemsCount.toLocaleString(), color: 'text-emerald-700' },
              { label: 'Pending', value: actualPending.toLocaleString(), color: 'text-amber-600' },
              { label: 'Failed', value: failedItems.length.toLocaleString(), color: 'text-rose-600' },
              { label: 'Completed', value: `${completedPct}%`, color: 'text-[#0F5B44]' },
            ].map((kpi) => (
              <div
                key={kpi.label}
                className="bg-white rounded-xl p-2 border border-[#E6E2D6] shadow-xs text-center"
              >
                <p className="text-[9px] font-bold text-gray-500 truncate">{kpi.label}</p>
                <p className={`text-xs sm:text-sm font-black mt-0.5 tabular-nums ${kpi.color}`}>
                  {kpi.value}
                </p>
              </div>
            ))}
          </div>

          {/* =============================================================== */}
          {/* TAB 1: OVERVIEW                                                 */}
          {/* =============================================================== */}
          {activeTab === 'overview' && (
            <>
              {/* COLLAPSIBLE DATA STORAGE WORKFLOW (NIKDHARA) */}
              <div className="bg-white rounded-2xl px-3.5 py-2.5 border border-[#E6E2D6] shadow-xs">
                <button
                  type="button"
                  onClick={() => setShowWorkflowInfo((p) => !p)}
                  className="w-full flex items-center justify-between gap-2 cursor-pointer text-left"
                >
                  <div className="flex items-center gap-1.5">
                    <Layers className="w-4 h-4 text-[#0F5B44]" />
                    <span className="text-xs font-black text-[#0B3528]">How NIKDHARA Stores Data</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-[#0F5B44] text-[9px] font-bold">
                      Supabase + Drive
                    </span>
                    <ChevronRight
                      className={`w-4 h-4 text-gray-400 transition-transform ${showWorkflowInfo ? 'rotate-90' : ''
                        }`}
                    />
                  </div>
                </button>

                {showWorkflowInfo && (
                  <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 pt-2.5 mt-2 border-t border-gray-100">
                    <div className="rounded-xl bg-[#F5FAF7] border border-emerald-200/80 p-2.5 space-y-1">
                      <div className="flex items-center gap-1.5">
                        <Database className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                        <span className="text-[11px] font-black text-[#0B3528]">Supabase</span>
                      </div>
                      <span className="inline-block px-1.5 py-0.5 rounded bg-emerald-700 text-white text-[8.5px] font-bold">
                        Structured Data &amp; Docs
                      </span>
                      <ul className="text-[9.5px] text-gray-600 space-y-0.5 pt-0.5">
                        <li>✓ Itineraries &amp; Trip Details</li>
                        <li>✓ Transport &amp; Stays</li>
                        <li>✓ Expenses &amp; Checklists</li>
                        <li>✓ Documents (PDFs) &amp; Notes</li>
                      </ul>
                    </div>

                    <ArrowLeftRight className="w-4 h-4 text-emerald-600 shrink-0" />

                    <div className="rounded-xl bg-[#FAF8F2] border border-amber-200/80 p-2.5 space-y-1">
                      <div className="flex items-center gap-1.5">
                        <Cloud className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                        <span className="text-[11px] font-black text-[#0B3528]">Drive</span>
                      </div>
                      <span className="inline-block px-1.5 py-0.5 rounded bg-[#0F5B44] text-white text-[8.5px] font-bold">
                        Media &amp; Archives
                      </span>
                      <ul className="text-[9.5px] text-gray-600 space-y-0.5 pt-0.5">
                        <li>✓ Original Photos</li>
                        <li>✓ Original Videos</li>
                        <li>✓ Trip Archive (ZIP)</li>
                        <li>✓ Recovery Backups</li>
                      </ul>
                    </div>
                  </div>
                )}
              </div>

              {/* STORAGE OVERVIEW (SEPARATE SUPABASE & DRIVE) */}
              <div className="bg-white rounded-2xl p-3.5 border border-[#E6E2D6] shadow-xs space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <Database className="w-4 h-4 text-[#0F5B44]" />
                    <h3 className="text-xs font-black text-[#0B3528]">Storage Overview</h3>
                  </div>
                  <div className="inline-flex rounded-lg bg-[#F5F4EC] p-0.5 border border-[#E6E2D6]">
                    <button
                      type="button"
                      onClick={() => setStorageOverviewMode('storage')}
                      className={`px-2 py-0.5 rounded-md text-[9.5px] font-bold cursor-pointer ${storageOverviewMode === 'storage' ? 'bg-[#0F5B44] text-white' : 'text-gray-600'
                        }`}
                    >
                      By Storage
                    </button>
                    <button
                      type="button"
                      onClick={() => setStorageOverviewMode('datatype')}
                      className={`px-2 py-0.5 rounded-md text-[9.5px] font-bold cursor-pointer ${storageOverviewMode === 'datatype' ? 'bg-[#0F5B44] text-white' : 'text-gray-600'
                        }`}
                    >
                      By Data Type
                    </button>
                  </div>
                </div>

                {storageOverviewMode === 'storage' ? (
                  <div className="space-y-2.5">
                    {/* SUPABASE COLOR-CODED CARD */}
                    <div className="rounded-xl bg-[#FAF8F2] border border-[#E6E2D6] p-3 space-y-2">
                      <div className="flex items-center justify-between text-[11px] gap-2">
                        <span className="font-black text-[#0B3528] flex items-center gap-1.5">
                          <Database className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          <span>Supabase (Database &amp; Storage)</span>
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 font-black text-[#0B3528] text-[10px] tabular-nums shrink-0">
                          {supabaseStatusError && !supabaseStorageStatus
                            ? supabaseStatusError
                            : `${formatStorageBytes(supabaseMetrics.totalMeasuredBytes)} • ${supabaseMetrics.totalRecords} records`}
                        </span>
                      </div>
                      <div className="w-full h-2.5 bg-gray-200 rounded-full overflow-hidden flex">
                        {supabaseMetrics.tripDataPct > 0 && (
                          <div
                            className="h-full bg-emerald-600"
                            style={{ width: `${Math.max(2, supabaseMetrics.tripDataPct)}%` }}
                            title="Trip Data (DB)"
                          />
                        )}
                        {supabaseMetrics.docsPct > 0 && (
                          <div
                            className="h-full bg-purple-600"
                            style={{ width: `${Math.max(2, supabaseMetrics.docsPct)}%` }}
                            title="Documents"
                          />
                        )}
                        {supabaseMetrics.notesPct > 0 && (
                          <div
                            className="h-full bg-orange-500"
                            style={{ width: `${Math.max(2, supabaseMetrics.notesPct)}%` }}
                            title="Notes & Journal"
                          />
                        )}
                        {supabaseMetrics.placesPct > 0 && (
                          <div
                            className="h-full bg-pink-500"
                            style={{ width: `${Math.max(2, supabaseMetrics.placesPct)}%` }}
                            title="Places & Bookmarks"
                          />
                        )}
                        {supabaseMetrics.archivesPct > 0 && (
                          <div
                            className="h-full bg-teal-500"
                            style={{ width: `${Math.max(2, supabaseMetrics.archivesPct)}%` }}
                            title="ZIP Archives"
                          />
                        )}
                      </div>
                      <div className="flex flex-wrap items-center justify-between text-[10px] text-gray-600 gap-x-2">
                        <span className="font-bold text-[#0B3528]">
                          Used: {formatStorageBytes(supabaseMetrics.totalMeasuredBytes)}
                        </span>
                        <span className="text-gray-500">Plan quota: Unavailable via client API</span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 pt-1 border-t border-[#E6E2D6]/70 text-[10px]">
                        <div className="flex items-center justify-between gap-2">
                          <span className="flex items-center gap-1.5 text-[#0B3528] font-semibold">
                            <span className="w-2 h-2 rounded-full bg-emerald-600 shrink-0" />
                            <span>Trip Data (DB)</span>
                          </span>
                          <span className="font-bold text-gray-700 tabular-nums">
                            {formatStorageBytes(supabaseMetrics.tripDataBytes)} ({supabaseMetrics.tripDataPct}%)
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="flex items-center gap-1.5 text-[#0B3528] font-semibold">
                            <span className="w-2 h-2 rounded-full bg-purple-600 shrink-0" />
                            <span>Documents</span>
                          </span>
                          <span className="font-bold text-gray-700 tabular-nums">
                            {formatStorageBytes(supabaseMetrics.docsBytes)} ({supabaseMetrics.docsPct}%)
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="flex items-center gap-1.5 text-[#0B3528] font-semibold">
                            <span className="w-2 h-2 rounded-full bg-orange-500 shrink-0" />
                            <span>Notes &amp; Journal</span>
                          </span>
                          <span className="font-bold text-gray-700 tabular-nums">
                            {formatStorageBytes(supabaseMetrics.notesBytes)} ({supabaseMetrics.notesPct}%)
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="flex items-center gap-1.5 text-[#0B3528] font-semibold">
                            <span className="w-2 h-2 rounded-full bg-pink-500 shrink-0" />
                            <span>Places &amp; Bookmarks</span>
                          </span>
                          <span className="font-bold text-gray-700 tabular-nums">
                            {formatStorageBytes(supabaseMetrics.placesBytes)} ({supabaseMetrics.placesPct}%)
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="flex items-center gap-1.5 text-[#0B3528] font-semibold">
                            <span className="w-2 h-2 rounded-full bg-teal-500 shrink-0" />
                            <span>ZIP Archives</span>
                          </span>
                          <span className="font-bold text-gray-700 tabular-nums">
                            {formatStorageBytes(supabaseMetrics.supabaseArchiveBytes)} ({supabaseMetrics.archivesPct}%)
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* GOOGLE DRIVE COLOR-CODED CARD */}
                    <div className="rounded-xl bg-[#FAF8F2] border border-[#E6E2D6] p-3 space-y-2">
                      <div className="flex items-center justify-between text-[11px] gap-2">
                        <span className="font-black text-[#0B3528] flex items-center gap-1.5">
                          <Cloud className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                          <span>Drive (Media &amp; Backup)</span>
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 font-black text-[#0B3528] text-[10px] tabular-nums shrink-0">
                          {driveQuota
                            ? `${formatStorageBytes(driveQuota.usedBytes)} / ${formatStorageBytes(driveQuota.totalBytes)}`
                            : driveConnected
                              ? 'Fetching quota...'
                              : 'Not connected'}
                        </span>
                      </div>
                      <div className="w-full h-2.5 bg-gray-200 rounded-full overflow-hidden">
                        <div
                          className="h-full flex overflow-hidden rounded-full"
                          style={{
                            width: `${driveQuota
                              ? Math.max(cloudPercentUsed > 0 ? 3 : 0, cloudPercentUsed)
                              : driveMetrics.totalNikdharaDriveBytes > 0
                                ? 100
                                : 0
                              }%`,
                          }}
                        >
                          {driveMetrics.totalNikdharaDriveBytes + driveMetrics.otherDriveBytes > 0 ? (
                            <>
                              {driveMetrics.photosBarPct > 0 && (
                                <div
                                  className="h-full bg-sky-500"
                                  style={{ width: `${driveMetrics.photosBarPct}%` }}
                                  title="Photos & Images"
                                />
                              )}
                              {driveMetrics.videosBarPct > 0 && (
                                <div
                                  className="h-full bg-purple-600"
                                  style={{ width: `${driveMetrics.videosBarPct}%` }}
                                  title="Videos"
                                />
                              )}
                              {driveMetrics.archivesBarPct > 0 && (
                                <div
                                  className="h-full bg-teal-500"
                                  style={{ width: `${driveMetrics.archivesBarPct}%` }}
                                  title="Trip ZIP Archives"
                                />
                              )}
                              {driveMetrics.otherBarPct > 0 && (
                                <div
                                  className="h-full bg-orange-400"
                                  style={{ width: `${driveMetrics.otherBarPct}%` }}
                                  title="Other Drive Files"
                                />
                              )}
                            </>
                          ) : (
                            <div className="h-full w-full bg-sky-500" />
                          )}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center justify-between text-[10px] text-gray-600 gap-x-2">
                        <span className="font-bold text-[#0B3528]">
                          {driveQuota
                            ? `Used: ${formatStorageBytes(driveQuota.usedBytes)} (${cloudPercentUsed}%)`
                            : 'Drive not connected'}
                        </span>
                        <span>
                          {driveQuota
                            ? `Available: ${formatStorageBytes(driveQuota.availableBytes)} (${100 - cloudPercentUsed}%)`
                            : 'Connect Drive for quota'}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 pt-0.5">
                        <div className="rounded-lg bg-sky-50/80 border border-sky-200/80 p-2">
                          <div className="flex items-center gap-1 text-[9.5px] font-bold text-[#0B3528]">
                            <span className="w-2 h-2 rounded-full bg-sky-500 shrink-0" />
                            <span className="truncate">Photos ({driveMetrics.photosCount})</span>
                          </div>
                          <p className="text-[11px] font-black text-[#0B3528] tabular-nums mt-0.5">
                            {formatStorageBytes(driveMetrics.photosBytes)}
                          </p>
                          <p className="text-[9px] text-gray-500 tabular-nums">({driveMetrics.photosPct}%)</p>
                        </div>
                        <div className="rounded-lg bg-purple-50/80 border border-purple-200/80 p-2">
                          <div className="flex items-center gap-1 text-[9.5px] font-bold text-[#0B3528]">
                            <span className="w-2 h-2 rounded-full bg-purple-600 shrink-0" />
                            <span className="truncate">Videos ({driveMetrics.videosCount})</span>
                          </div>
                          <p className="text-[11px] font-black text-[#0B3528] tabular-nums mt-0.5">
                            {formatStorageBytes(driveMetrics.videosBytes)}
                          </p>
                          <p className="text-[9px] text-gray-500 tabular-nums">({driveMetrics.videosPct}%)</p>
                        </div>
                        <div className="rounded-lg bg-teal-50/80 border border-teal-200/80 p-2">
                          <div className="flex items-center gap-1 text-[9.5px] font-bold text-[#0B3528]">
                            <span className="w-2 h-2 rounded-full bg-teal-500 shrink-0" />
                            <span className="truncate">ZIPs ({driveMetrics.driveArchiveCount})</span>
                          </div>
                          <p className="text-[11px] font-black text-[#0B3528] tabular-nums mt-0.5">
                            {formatStorageBytes(driveMetrics.driveArchiveBytes)}
                          </p>
                          <p className="text-[9px] text-gray-500 tabular-nums">({driveMetrics.archivesPct}%)</p>
                        </div>
                        <div className="rounded-lg bg-orange-50/80 border border-orange-200/80 p-2">
                          <div className="flex items-center gap-1 text-[9.5px] font-bold text-[#0B3528]">
                            <span className="w-2 h-2 rounded-full bg-orange-400 shrink-0" />
                            <span className="truncate">Other Drive</span>
                          </div>
                          <p className="text-[11px] font-black text-[#0B3528] tabular-nums mt-0.5">
                            {formatStorageBytes(driveMetrics.otherDriveBytes)}
                          </p>
                          <p className="text-[9px] text-gray-500 tabular-nums">({driveMetrics.otherPct}%)</p>
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {sortedCategories.slice(0, 5).map((cat) => (
                      <div key={cat.id} className="flex items-center justify-between text-[11px]">
                        <span className="font-bold text-[#0B3528]">{cat.label}</span>
                        <span className="text-gray-600 font-semibold tabular-nums">
                          {cat.items} items • {formatStorageBytes(cat.bytes)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* SYNC BY DATA TYPE */}
              <div className="bg-white rounded-2xl p-3.5 border border-[#E6E2D6] shadow-xs space-y-2">
                <div className="flex items-center gap-1.5">
                  <RefreshCw className="w-4 h-4 text-[#0F5B44]" />
                  <h3 className="text-xs font-black text-[#0B3528]">Sync by Data Type</h3>
                </div>
                <div className="divide-y divide-gray-100">
                  {[
                    {
                      id: 'photos' as const,
                      label: 'Photos & Images',
                      dest: 'Drive',
                      pending: pendingBreakdown.photos,
                      driveCount: driveMetrics.photosCount,
                      driveBytes: driveMetrics.photosBytes,
                    },
                    {
                      id: 'videos' as const,
                      label: 'Videos',
                      dest: 'Drive',
                      pending: pendingBreakdown.videos,
                      driveCount: driveMetrics.videosCount,
                      driveBytes: driveMetrics.videosBytes,
                    },
                    {
                      id: 'tripData' as const,
                      label: 'Trip Data',
                      dest: 'Supabase',
                      pending: pendingBreakdown.others,
                      cloudCount: supabaseMetrics.tripDataCount,
                      cloudBytes: supabaseMetrics.tripDataBytes,
                    },
                    {
                      id: 'documents' as const,
                      label: 'Documents',
                      dest: 'Supabase',
                      pending: pendingBreakdown.documents,
                      cloudCount: supabaseMetrics.docsItems,
                      cloudBytes: supabaseMetrics.docsBytes,
                    },
                    {
                      id: 'notes' as const,
                      label: 'Notes & Journal',
                      dest: 'Supabase',
                      pending: pendingBreakdown.notes,
                      cloudCount: supabaseMetrics.notesCount,
                      cloudBytes: supabaseMetrics.notesBytes,
                    },
                    {
                      id: 'places' as const,
                      label: 'Places & Bookmarks',
                      dest: 'Supabase',
                      pending: pendingBreakdown.places,
                      cloudCount: supabaseMetrics.placesCount,
                      cloudBytes: supabaseMetrics.placesBytes,
                    },
                  ].map((row) => {
                    const stat = categoryById.get(row.id) || { bytes: 0, items: 0, percent: 0 };
                    const vis = getCategoryVisual(row.id);
                    const isDriveMedia = row.dest === 'Drive';
                    const displayCount = isDriveMedia
                      ? (row.driveCount ?? 0)
                      : supabaseStorageStatus
                        ? (row.cloudCount ?? 0)
                        : stat.items;
                    const displayBytes = isDriveMedia
                      ? (row.driveBytes ?? 0)
                      : supabaseStorageStatus
                        ? (row.cloudBytes ?? 0)
                        : stat.bytes;
                    const pct = isDriveMedia
                      ? !driveConnected
                        ? 0
                        : stat.items > 0
                          ? Math.min(100, Math.round(((row.driveCount ?? 0) / stat.items) * 100))
                          : 100
                      : stat.items > 0
                        ? Math.max(0, Math.round(((stat.items - Math.min(stat.items, row.pending)) / stat.items) * 100))
                        : 100;
                    return (
                      <div key={row.id} className="py-2 flex items-center gap-2 text-[10.5px]">
                        <div
                          className={`w-6 h-6 rounded-lg border flex items-center justify-center shrink-0 ${vis.bg}`}
                        >
                          {vis.icon}
                        </div>
                        <span className="font-bold text-[#0B3528] truncate flex-1">{row.label}</span>
                        <span className="px-1.5 py-0.5 rounded bg-[#FAF8F2] border border-[#E6E2D6] text-[9px] font-bold text-gray-700 shrink-0">
                          {row.dest}
                        </span>
                        <span className="text-gray-600 font-semibold tabular-nums shrink-0">
                          {displayCount} • {formatStorageBytes(displayBytes)}
                        </span>
                        <span className="w-8 text-right font-black text-[#0F5B44] tabular-nums shrink-0">
                          {pct}%
                        </span>
                        {row.pending === 0 ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        ) : (
                          <RefreshCw className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* BOTTOM ROW: LAST COMPLETED SYNC + AUTO SYNC + AUTO TRIP BACKUP */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div className="bg-white rounded-2xl p-3 border border-[#E6E2D6] shadow-xs flex items-center gap-2">
                  <span className="w-7 h-7 rounded-full bg-emerald-500 text-white flex items-center justify-center shrink-0">
                    <Check className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[11px] font-black text-[#0B3528]">Last Completed Sync</p>
                    <p className="text-[9.5px] text-gray-500 truncate">
                      {syncedItemsCount} synced • {formatSyncTime(lastSyncedAt)}
                    </p>
                  </div>
                </div>

                <div className="bg-white rounded-2xl p-3 border border-[#E6E2D6] shadow-xs flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[11px] font-black text-[#0B3528]">Auto Sync</p>
                    <p className="text-[9.5px] text-gray-500 leading-tight">
                      Sync in background
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={autoSyncEnabled}
                    aria-label="Toggle Auto Sync"
                    onClick={handleToggleAutoSync}
                    className={`w-10 h-5 rounded-full transition-colors p-0.5 shrink-0 cursor-pointer ${autoSyncEnabled ? 'bg-[#0F5B44]' : 'bg-gray-300'
                      }`}
                  >
                    <span
                      className={`block w-4 h-4 rounded-full bg-white shadow-xs transition-transform ${autoSyncEnabled ? 'translate-x-5' : 'translate-x-0'
                        }`}
                    />
                  </button>
                </div>

                <div className="bg-white rounded-2xl p-3 border border-[#E6E2D6] shadow-xs flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[11px] font-black text-[#0B3528]">Auto Trip Backup</p>
                    <p className="text-[9.5px] text-gray-500 leading-tight">
                      ZIP on completion
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={autoTripBackupEnabled}
                    aria-label="Toggle Auto Trip Backup"
                    onClick={handleToggleAutoTripBackup}
                    className={`w-10 h-5 rounded-full transition-colors p-0.5 shrink-0 cursor-pointer ${autoTripBackupEnabled ? 'bg-[#0F5B44]' : 'bg-gray-300'
                      }`}
                  >
                    <span
                      className={`block w-4 h-4 rounded-full bg-white shadow-xs transition-transform ${autoTripBackupEnabled ? 'translate-x-5' : 'translate-x-0'
                        }`}
                    />
                  </button>
                </div>
              </div>
            </>
          )}

          {/* =============================================================== */}
          {/* TAB 2: SYNC QUEUE                                               */}
          {/* =============================================================== */}
          {activeTab === 'queue' && (
            <div className="bg-white rounded-2xl p-3.5 border border-[#E6E2D6] shadow-xs space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-7 h-7 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                    <Clock className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <h3 className="text-xs font-black text-[#0B3528]">
                      Pending Operations ({actualPending})
                    </h3>
                    <p className="text-[10px] text-gray-500 truncate">
                      {actualPending > 0
                        ? 'Queued locally until synced to Supabase.'
                        : 'All local changes are synced.'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onSyncNow}
                  disabled={isSyncing || !isOnline}
                  className="px-3.5 py-1.5 rounded-full bg-[#0F5B44] text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                  <span>{isSyncing ? 'Syncing...' : 'Sync Now'}</span>
                </button>
              </div>

              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                {[
                  { label: 'Photos', count: pendingBreakdown.photos, icon: <ImageIcon className="w-3.5 h-3.5 text-emerald-700" /> },
                  { label: 'Videos', count: pendingBreakdown.videos, icon: <Film className="w-3.5 h-3.5 text-rose-600" /> },
                  { label: 'Documents', count: pendingBreakdown.documents, icon: <FileText className="w-3.5 h-3.5 text-indigo-600" /> },
                  { label: 'Notes', count: pendingBreakdown.notes, icon: <BookOpen className="w-3.5 h-3.5 text-amber-600" /> },
                  { label: 'Places', count: pendingBreakdown.places, icon: <MapPin className="w-3.5 h-3.5 text-emerald-600" /> },
                  { label: 'Others', count: pendingBreakdown.others, icon: <Layers className="w-3.5 h-3.5 text-purple-600" /> },
                ].map((tile) => (
                  <div
                    key={tile.label}
                    className="rounded-xl bg-[#FAF8F2] border border-[#E6E2D6] p-2 text-center"
                  >
                    <div className="flex items-center justify-center gap-1 text-[10px] font-bold text-gray-600">
                      {tile.icon}
                      <span>{tile.label}</span>
                    </div>
                    <p className="text-sm font-black text-[#0B3528] mt-0.5 tabular-nums">
                      {tile.count}
                    </p>
                  </div>
                ))}
              </div>

              {pendingItems.length > 0 && (
                <div className="pt-2 border-t border-gray-100 space-y-1.5 max-h-60 overflow-y-auto">
                  {pendingItems.map((item) => (
                    <div
                      key={item.id}
                      className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl border text-[10.5px] ${item.error ? 'bg-rose-50/70 border-rose-200' : 'bg-[#FAF8F2] border-[#E6E2D6]'
                        }`}
                    >
                      <div className="min-w-0">
                        <p className="font-bold text-[#0B3528] truncate">
                          {item.title || `${item.entity} (${item.action})`}
                        </p>
                        {item.error && (
                          <p className="text-[9.5px] text-rose-700 font-semibold truncate">
                            {item.error}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {item.error && (
                          <button
                            type="button"
                            onClick={onSyncNow}
                            disabled={isSyncing || !isOnline}
                            className="px-2 py-0.5 rounded-md bg-rose-600 text-white text-[9.5px] font-bold cursor-pointer"
                          >
                            Retry
                          </button>
                        )}
                        {onDeleteQueueItem && (
                          <button
                            type="button"
                            onClick={() => onDeleteQueueItem(item.id)}
                            aria-label="Remove queued item"
                            title="Discard this queued operation"
                            className="p-1 rounded-md text-gray-400 hover:text-rose-600 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}

            </div>
          )}

          {/* =============================================================== */}
          {/* TAB 3: BACKUP & RESTORE                                         */}
          {/* =============================================================== */}
          {activeTab === 'backup' && (
            <div className="space-y-3">
              <TripArchiverPanel
                activeTripId={tripId || ''}
                archives={archives}
                driveConnected={driveConnected}
                onRefreshArchives={refreshArchives}
              />

              <MediaMigrationPanel
                driveConnected={driveConnected}
                cloudUserEmail={cloudUser?.email}
              />
            </div>
          )}

          {/* =============================================================== */}
          {/* TAB 4: STORAGE (DRIVE, SUPABASE, DEVICE)                        */}
          {/* =============================================================== */}
          {activeTab === 'storage' && (
            <div className="space-y-3">
              {/* CLOUD STORAGE OVERVIEW */}
              <div className="bg-white rounded-2xl p-3.5 border border-[#E6E2D6] shadow-xs space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Cloud className="w-4 h-4 text-[#0F5B44]" />
                    <h3 className="text-xs font-black text-[#0B3528]">Cloud Storage Overview</h3>
                  </div>
                  {driveConnected ? (
                    <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-[#0F5B44] text-[10px] font-black">
                      Google Drive
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={async () => {
                        setDriveActionMsg(null);
                        const res = await startDriveOAuthConnect();
                        if (res.authUrl) {
                          const { openedExternally } = openDriveOAuthUrl(res.authUrl);
                          if (openedExternally) {
                            setDriveActionMsg('Opening Google Sign-In in your browser. Return to NIKDHARA after authorizing.');
                          }
                        } else {
                          setDriveActionMsg(res.error || 'Could not start Google Drive connection.');
                        }
                      }}
                      className="px-2.5 py-1 rounded-full bg-[#0F5B44] text-white text-[10px] font-black cursor-pointer"
                    >
                      Connect Drive
                    </button>
                  )}
                </div>
                {driveActionMsg && (
                  <p className="text-[11px] font-medium text-[#0F5B44] bg-emerald-50 border border-emerald-200 rounded-xl px-2.5 py-1.5">
                    {driveActionMsg}
                  </p>
                )}

                <div className="flex items-center gap-4">
                  <div className="relative w-20 h-20 shrink-0 flex items-center justify-center">
                    <svg className="w-20 h-20 -rotate-90" viewBox="0 0 80 80">
                      <circle cx="40" cy="40" r={donutRadius} fill="none" stroke="#E8EDE9" strokeWidth="8" />
                      <circle
                        cx="40"
                        cy="40"
                        r={donutRadius}
                        fill="none"
                        stroke="#0F5B44"
                        strokeWidth="8"
                        strokeLinecap="round"
                        strokeDasharray={donutCircumference}
                        strokeDashoffset={donutOffset}
                      />
                    </svg>
                    <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                      <span className="text-sm font-black text-[#0B3528] leading-none">
                        {driveQuota ? `${cloudPercentUsed}%` : '—'}
                      </span>
                      <span className="text-[9px] font-bold text-gray-500 mt-0.5">Used</span>
                    </div>
                  </div>

                  <div className="flex-1 min-w-0 space-y-1 text-[11px]">
                    <div className="flex items-center justify-between">
                      <span className="text-gray-600 font-semibold">Drive Total Quota</span>
                      <span className="font-black text-[#0B3528]">
                        {driveQuota ? formatStorageBytes(driveQuota.totalBytes) : 'Unavailable'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-gray-600 font-semibold">Used in Drive</span>
                      <span className="font-black text-[#0B3528]">
                        {driveQuota ? formatStorageBytes(driveQuota.usedBytes) : 'Unavailable'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-gray-600 font-semibold">Available in Drive</span>
                      <span className="font-black text-emerald-700">
                        {driveQuota ? formatStorageBytes(driveQuota.availableBytes) : 'Unavailable'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-gray-600 font-semibold">Trip ZIP Archives</span>
                      <span className="font-black text-[#0B3528]">
                        {archives.length} ({formatStorageBytes(archivesTotalBytes)})
                      </span>
                    </div>
                  </div>
                </div>

                {/* SUPABASE MEASURED STORAGE BREAKDOWN */}
                <div className="rounded-xl bg-[#FAF8F2] border border-[#E6E2D6] p-2.5 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-black text-[#0B3528] flex items-center gap-1.5">
                      <Database className="w-3.5 h-3.5 text-emerald-700" />
                      Supabase (Database &amp; Private Storage)
                    </span>
                    <span className="font-black text-[#0B3528] tabular-nums">
                      {formatStorageBytes(supabaseMetrics.totalMeasuredBytes)}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[10px]">
                    <div className="flex items-center justify-between">
                      <span className="text-gray-600">
                        Structured Data (
                        {supabaseMetrics.tripDataCount +
                          supabaseMetrics.notesCount +
                          supabaseMetrics.placesCount}
                        )
                      </span>
                      <span className="font-bold text-[#0B3528] tabular-nums">
                        {formatStorageBytes(supabaseMetrics.structuredBytes)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-gray-600">Documents ({supabaseMetrics.docsItems})</span>
                      <span className="font-bold text-[#0B3528] tabular-nums">
                        {formatStorageBytes(supabaseMetrics.docsBytes)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-gray-600">Trip ZIPs ({supabaseMetrics.supabaseArchiveCount})</span>
                      <span className="font-bold text-[#0B3528] tabular-nums">
                        {formatStorageBytes(supabaseMetrics.supabaseArchiveBytes)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-gray-600">Server Plan Quota</span>
                      <span className="font-semibold text-gray-500">Unavailable</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* STORAGE BY DATA TYPE */}
              <div className="bg-white rounded-2xl p-3.5 border border-[#E6E2D6] shadow-xs space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <HardDrive className="w-4 h-4 text-[#0F5B44]" />
                    <h3 className="text-xs font-black text-[#0B3528]">Local Device Storage by Data Type</h3>
                  </div>
                  <div className="inline-flex rounded-lg bg-[#F5F4EC] p-0.5 border border-[#E6E2D6]">
                    <button
                      type="button"
                      onClick={() => setStorageSortMode('size')}
                      className={`px-2.5 py-0.5 rounded-md text-[10px] font-bold cursor-pointer ${storageSortMode === 'size' ? 'bg-[#0F5B44] text-white' : 'text-gray-600'
                        }`}
                    >
                      By Size
                    </button>
                    <button
                      type="button"
                      onClick={() => setStorageSortMode('items')}
                      className={`px-2.5 py-0.5 rounded-md text-[10px] font-bold cursor-pointer ${storageSortMode === 'items' ? 'bg-[#0F5B44] text-white' : 'text-gray-600'
                        }`}
                    >
                      By Items
                    </button>
                  </div>
                </div>

                <div className="divide-y divide-gray-100">
                  {sortedCategories.map((cat) => {
                    const vis = getCategoryVisual(cat.id);
                    const maxVal =
                      storageSortMode === 'items'
                        ? Math.max(1, ...sortedCategories.map((c) => c.items))
                        : Math.max(1, ...sortedCategories.map((c) => c.bytes));
                    const barWidth =
                      storageSortMode === 'items'
                        ? Math.round((cat.items / maxVal) * 100)
                        : Math.round((cat.bytes / maxVal) * 100);
                    return (
                      <div key={cat.id} className="py-2 flex items-center gap-2 text-[11px]">
                        <div className={`w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 ${vis.bg}`}>
                          {vis.icon}
                        </div>
                        <div className="w-32 min-w-0">
                          <p className="font-bold text-[#0B3528] truncate">{cat.label}</p>
                          {cat.subtitle && <p className="text-[9.5px] text-gray-500 truncate">{cat.subtitle}</p>}
                        </div>
                        <span className="w-14 text-right font-black text-[#0B3528] tabular-nums shrink-0">
                          {formatStorageBytes(cat.bytes)}
                        </span>
                        <div className="flex-1 min-w-[36px] h-2 bg-gray-100 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-[#0F5B44] rounded-full"
                            style={{ width: `${cat.bytes > 0 || cat.items > 0 ? Math.max(4, barWidth) : 0}%` }}
                          />
                        </div>
                        <span className="w-12 text-right font-semibold text-gray-600 tabular-nums shrink-0 flex items-center justify-end gap-0.5">
                          <span>{cat.items}</span>
                          <ChevronRight className="w-3 h-3 text-gray-400" />
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* LOCAL DEVICE STORAGE + OFFLINE ACCESS TOGGLE */}
              <div className="bg-white rounded-2xl p-3.5 border border-[#E6E2D6] shadow-xs space-y-2.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-black text-[#0B3528]">Local Device Storage (IndexedDB + Cache)</span>
                  <span className="font-black text-[#0B3528] tabular-nums">
                    {storageBreakdown
                      ? `${formatStorageBytes(storageBreakdown.totalLocalBytes)}${storageBreakdown.deviceQuotaBytes
                        ? ` / ${formatStorageBytes(storageBreakdown.deviceQuotaBytes)}`
                        : ''
                      }`
                      : 'Unavailable'}
                  </span>
                </div>
                <div className="pt-2 border-t border-gray-100 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Download className="w-4 h-4 text-[#0F5B44]" />
                    <div>
                      <p className="text-xs font-black text-[#0B3528]">Offline Access</p>
                      <p className="text-[10px] text-gray-500">Use your saved data even without internet</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={offlineAccessEnabled}
                    aria-label="Toggle Offline Access"
                    onClick={handleToggleOfflineAccess}
                    className={`w-11 h-6 rounded-full transition-colors p-0.5 shrink-0 cursor-pointer ${offlineAccessEnabled ? 'bg-[#0F5B44]' : 'bg-gray-300'
                      }`}
                  >
                    <span
                      className={`block w-5 h-5 rounded-full bg-white shadow-xs transition-transform ${offlineAccessEnabled ? 'translate-x-5' : 'translate-x-0'
                        }`}
                    />
                  </button>
                </div>
              </div>

              {/* Truthful Backend & Sync Diagnostics */}
              <div className="bg-white rounded-2xl p-4 border border-[#E6E2D6] shadow-xs space-y-2.5">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-black text-[#0B3528]">Backend &amp; Sync Diagnostics</h4>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#F5F4EC] text-[#0F5B44] border border-[#E6E2D6]">
                    {diagnosticPlatform} • v{diagnosticAppVersion}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2 text-[11px]">
                  <div className="bg-[#FAF8F2] rounded-xl p-2 border border-[#ECE8DC]">
                    <p className="text-[9px] font-bold uppercase text-gray-500">Backend API</p>
                    <p className="font-bold text-[#0B3528] truncate" title={diagnosticApiBase}>
                      {diagnosticApiBase}
                    </p>
                  </div>
                  <div className="bg-[#FAF8F2] rounded-xl p-2 border border-[#ECE8DC]">
                    <p className="text-[9px] font-bold uppercase text-gray-500">Supabase Project</p>
                    <p className="font-bold text-[#0B3528] truncate">{diagnosticSupabaseRef}</p>
                  </div>
                  <div className="bg-[#FAF8F2] rounded-xl p-2 border border-[#ECE8DC]">
                    <p className="text-[9px] font-bold uppercase text-gray-500">Auth User ID</p>
                    <p className="font-mono font-bold text-[#0B3528] truncate">{diagnosticUserId}</p>
                  </div>
                  <div className="bg-[#FAF8F2] rounded-xl p-2 border border-[#ECE8DC]">
                    <p className="text-[9px] font-bold uppercase text-gray-500">Device ID</p>
                    <p className="font-mono font-bold text-[#0B3528] truncate" title={deviceId}>
                      {deviceId}
                    </p>
                  </div>
                  <div className="bg-[#FAF8F2] rounded-xl p-2 border border-[#ECE8DC]">
                    <p className="text-[9px] font-bold uppercase text-gray-500">Realtime</p>
                    <p className="font-bold text-[#0B3528] capitalize">{realtimeStatus}</p>
                  </div>
                  <div className="bg-[#FAF8F2] rounded-xl p-2 border border-[#ECE8DC]">
                    <p className="text-[9px] font-bold uppercase text-gray-500">Queue / Failed</p>
                    <p className="font-bold text-[#0B3528]">
                      {actualPending} pending • {failedItems.length} failed
                    </p>
                  </div>
                  <div className="bg-[#FAF8F2] rounded-xl p-2 border border-[#ECE8DC]">
                    <p className="text-[9px] font-bold uppercase text-gray-500">Last Attempted</p>
                    <p className="font-bold text-[#0B3528] truncate">
                      {lastAttemptedSyncAt ? new Date(lastAttemptedSyncAt).toLocaleString('en-IN') : 'Never'}
                    </p>
                  </div>
                  <div className="bg-[#FAF8F2] rounded-xl p-2 border border-[#ECE8DC]">
                    <p className="text-[9px] font-bold uppercase text-gray-500">Last Successful</p>
                    <p className="font-bold text-[#0B3528] truncate">
                      {lastSyncedAt ? new Date(lastSyncedAt).toLocaleString('en-IN') : 'Never'}
                    </p>
                  </div>
                </div>
                <div className="bg-[#FAF8F2] rounded-xl p-2 border border-[#ECE8DC]">
                  <p className="text-[9px] font-bold uppercase text-gray-500">Last Sync Error</p>
                  <p
                    className={`text-[11px] font-medium break-words ${diagnosticLastError === 'None' ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                  >
                    {diagnosticLastError}
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* CLOUD ACCOUNT SETTINGS (Gear icon or Signed Out) */}
          {(showSettingsPanel || !cloudUser) && (
            <div className="bg-white rounded-2xl p-3.5 border border-[#E6E2D6] shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <User className="w-4 h-4 text-[#0F5B44]" />
                  <div>
                    <h4 className="text-xs font-black text-[#0B3528]">NIKDHARA Cloud Account</h4>
                    <p className="text-[10px] text-gray-500">
                      {cloudUser?.email ? `Signed in as ${cloudUser.email}` : 'Sign in to sync across devices'}
                      {driveConnected && driveEmail ? ` • Drive: ${driveEmail}` : ''}
                    </p>
                  </div>
                </div>
                {cloudUser && onSignOutCloud && (
                  <button
                    type="button"
                    onClick={onSignOutCloud}
                    className="px-2.5 py-1 rounded-full bg-rose-50 text-rose-700 border border-rose-200 text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <LogOut className="w-3 h-3" />
                    <span>Sign Out</span>
                  </button>
                )}
              </div>

              {!cloudUser && onConnectCloud && (
                <form onSubmit={handleAuthSubmit} className="space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="inline-flex rounded-lg bg-[#F5F4EC] p-0.5 border border-[#E6E2D6]">
                      <button
                        type="button"
                        onClick={() => setAuthMode('sign_in')}
                        className={`px-2.5 py-1 rounded-md text-[10px] font-bold cursor-pointer ${authMode === 'sign_in' ? 'bg-[#0F5B44] text-white' : 'text-gray-600'
                          }`}
                      >
                        Sign In
                      </button>
                      <button
                        type="button"
                        onClick={() => setAuthMode('sign_up')}
                        className={`px-2.5 py-1 rounded-md text-[10px] font-bold cursor-pointer ${authMode === 'sign_up' ? 'bg-[#0F5B44] text-white' : 'text-gray-600'
                          }`}
                      >
                        Create Account
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowAdvancedSupabase((p) => !p)}
                      className="text-[10px] font-bold text-gray-500 underline cursor-pointer"
                    >
                      {showAdvancedSupabase ? 'Hide Server' : 'Custom Server'}
                    </button>
                  </div>

                  {showAdvancedSupabase && (
                    <div className="space-y-1.5">
                      <input
                        type="url"
                        placeholder="https://your-project.supabase.co"
                        value={supabaseUrl}
                        onChange={(e) => setSupabaseUrl(e.target.value)}
                        className="w-full px-3 py-2 bg-gray-50 rounded-xl border border-gray-200 text-xs text-gray-900"
                      />
                      <input
                        type="password"
                        placeholder="Supabase Anon Public Key"
                        value={supabaseKey}
                        onChange={(e) => setSupabaseKey(e.target.value)}
                        className="w-full px-3 py-2 bg-gray-50 rounded-xl border border-gray-200 text-xs text-gray-900"
                      />
                    </div>
                  )}

                  <input
                    type="email"
                    required
                    placeholder="Email address"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full px-3 py-2 bg-gray-50 rounded-xl border border-gray-200 text-xs text-gray-900"
                  />
                  <input
                    type="password"
                    required
                    placeholder="Password (min 6 characters)"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full px-3 py-2 bg-gray-50 rounded-xl border border-gray-200 text-xs text-gray-900"
                  />

                  {authError && (
                    <p className="text-[10px] text-rose-600 font-bold bg-rose-50 p-2 rounded-xl border border-rose-200">
                      {authError}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={isAuthSubmitting}
                    className="w-full py-2.5 rounded-xl bg-[#0F5B44] text-white text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    {isAuthSubmitting ? (
                      <>
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        <span>Connecting...</span>
                      </>
                    ) : (
                      <>
                        <LogIn className="w-3.5 h-3.5" />
                        <span>{authMode === 'sign_in' ? 'Sign In & Sync' : 'Register & Sync'}</span>
                      </>
                    )}
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
