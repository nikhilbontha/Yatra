'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cloud,
  Database,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { buildDriveAuthHeaders, resolveDriveApiUrl } from '@/lib/gdrive-vault';
import { formatStorageBytes } from '@/lib/sync-storage-metrics';
import { db } from '@/lib/db';
import { parseMemoryMeta } from '@/lib/memories-helpers';

interface MigrationItemView {
  id: string;
  trip_id: string | null;
  filename: string;
  media_type: 'image' | 'video';
  file_size: number;
  status: string;
  verification_status: string;
  drive_file_id: string | null;
  supabase_bytes_freed: number;
  last_error: string | null;
  updated_at: string;
}

interface MigrationLogView {
  id: string;
  stage: string;
  level: string;
  message: string;
  created_at: string;
}

interface MigrationSummaryView {
  totalFiles: number;
  totalImages: number;
  totalVideos: number;
  totalOriginalBytes: number;
  alreadyInDrive: number;
  newlyUploadedAndVerified: number;
  pending: number;
  uploading: number;
  waitingVerification: number;
  verifiedReadyToDelete: number;
  deletedFromSupabase: number;
  failedOrAttention: number;
  supabaseBytesFreed: number;
  items: MigrationItemView[];
  logs: MigrationLogView[];
  migrationTableMissing?: boolean;
}

interface MediaMigrationPanelProps {
  driveConnected: boolean;
  cloudUserEmail?: string | null;
}

const STATUS_LABEL: Record<string, { label: string; cls: string }> = {
  already_in_drive: { label: 'Already backed up — upload skipped', cls: 'bg-sky-50 text-sky-800 border-sky-200' },
  verified: { label: 'Verified in Google Drive', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  completed: { label: 'Supabase copy safely deleted', cls: 'bg-teal-50 text-teal-800 border-teal-200' },
  uploaded: { label: 'Waiting for verification', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  verifying: { label: 'Waiting for verification', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  uploading: { label: 'Uploading to Drive...', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  checking_drive: { label: 'Checking Drive checksum...', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  failed: { label: 'Migration failed — original retained', cls: 'bg-rose-50 text-rose-800 border-rose-200' },
  needs_attention: { label: 'Needs attention — original retained', cls: 'bg-rose-50 text-rose-800 border-rose-200' },
  pending: { label: 'Pending migration', cls: 'bg-gray-50 text-gray-700 border-gray-200' },
};

type PurgeCategory =
  | 'media'
  | 'videos'
  | 'photos'
  | 'documents'
  | 'tickets'
  | 'stays'
  | 'transport'
  | 'expenses'
  | 'checklists'
  | 'notes'
  | 'places'
  | 'archives';

type PurgeTarget = 'supabase' | 'drive' | 'both';

const PURGE_CATEGORIES: Array<{
  id: PurgeCategory;
  label: string;
  confirmText: string;
  hasDriveCopy: boolean;
  desc: string;
}> = [
  { id: 'media', label: 'Photos & Videos', confirmText: 'DELETE ALL MEDIA', hasDriveCopy: true, desc: 'Deletes all photos & videos (keeps trips, docs, tickets & text notes).' },
  { id: 'videos', label: 'Videos Only', confirmText: 'DELETE ALL VIDEOS', hasDriveCopy: true, desc: 'Deletes all trip videos from Drive, Supabase, local vault, and video cache.' },
  { id: 'photos', label: 'Photos Only', confirmText: 'DELETE ALL PHOTOS', hasDriveCopy: true, desc: 'Deletes all trip photos (keeps videos, docs, tickets & text notes).' },
  { id: 'documents', label: 'Documents (PDFs, IDs)', confirmText: 'DELETE ALL DOCUMENTS', hasDriveCopy: true, desc: 'Deletes uploaded document files & metadata (keeps tickets).' },
  { id: 'tickets', label: 'Tickets (Bookings)', confirmText: 'DELETE ALL TICKETS', hasDriveCopy: false, desc: 'Deletes all train, bus, and hotel booking tickets (keeps documents).' },
  { id: 'stays', label: 'Stays (Hotels/Dharamshalas)', confirmText: 'DELETE ALL STAYS', hasDriveCopy: false, desc: 'Deletes all accommodation stays across your trips.' },
  { id: 'transport', label: 'Transport & Routes', confirmText: 'DELETE ALL TRANSPORT', hasDriveCopy: false, desc: 'Deletes all train, bus, and local transit legs.' },
  { id: 'expenses', label: 'Expenses & Budget', confirmText: 'DELETE ALL EXPENSES', hasDriveCopy: false, desc: 'Deletes all recorded expenses and budget categories.' },
  { id: 'checklists', label: 'Checklists', confirmText: 'DELETE ALL CHECKLISTS', hasDriveCopy: false, desc: 'Deletes all packing and preparation checklist items.' },
  { id: 'notes', label: 'Text Notes & Journals', confirmText: 'DELETE ALL NOTES', hasDriveCopy: false, desc: 'Deletes text-only notes & journals (keeps photo/video memories).' },
  { id: 'places', label: 'Places & Bookmarks', confirmText: 'DELETE ALL PLACES', hasDriveCopy: false, desc: 'Deletes all saved places and bookmarks.' },
  { id: 'archives', label: 'Trip ZIP Archives', confirmText: 'DELETE ALL ARCHIVES', hasDriveCopy: true, desc: 'Deletes completed-trip ZIP archives (keeps live trip data).' },
];

export const MediaMigrationPanel: React.FC<MediaMigrationPanelProps> = ({
  driveConnected,
  cloudUserEmail,
}) => {
  const [summary, setSummary] = useState<MigrationSummaryView | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showLogs, setShowLogs] = useState(false);
  const [showCleanupPanel, setShowCleanupPanel] = useState(false);
  const [purgeCategory, setPurgeCategory] = useState<PurgeCategory>('media');
  const [purgeTarget, setPurgeTarget] = useState<PurgeTarget>('both');
  const [purgeConfirmText, setPurgeConfirmText] = useState('');
  const [purgeResultMsg, setPurgeResultMsg] = useState<string | null>(null);
  const [purgeElapsedSec, setPurgeElapsedSec] = useState(0);
  const [purgeProgress, setPurgeProgress] = useState<{
    stageLabel: string;
    totalItems: number;
    deletedCount: number;
    driveTotal: number;
    driveDeleted: number;
    supabaseTotal: number;
    supabaseDeleted: number;
    localVaultTotal: number;
    localVaultDeleted: number;
  } | null>(null);

  useEffect(() => {
    if (busyAction !== 'Purge All Media') return;
    setPurgeElapsedSec(0);
    const id = window.setInterval(() => {
      setPurgeElapsedSec((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [busyAction]);

  const loadReconciliation = useCallback(async () => {
    if (!cloudUserEmail) return;
    try {
      const headers = await buildDriveAuthHeaders();
      const res = await fetch(resolveDriveApiUrl('/api/migration/reconcile'), { headers });
      const data = await res.json();
      if (res.ok && data?.summary) {
        setSummary(data.summary);
      }
    } catch {
      // ignore initial load error
    }
  }, [cloudUserEmail]);

  useEffect(() => {
    loadReconciliation();
  }, [loadReconciliation]);

  const callStage = async (endpoint: string, label: string) => {
    setBusyAction(label);
    setErrorMsg(null);
    try {
      const headers = await buildDriveAuthHeaders();
      const res = await fetch(resolveDriveApiUrl(endpoint), {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || `${label} failed`);
      }
      setSummary(data.summary);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : `${label} failed`);
    } finally {
      setBusyAction(null);
    }
  };

  const selectedPurgeMeta =
    PURGE_CATEGORIES.find((c) => c.id === purgeCategory) || PURGE_CATEGORIES[0];

  const handlePurgeAllMedia = async () => {
    if (purgeConfirmText.trim() !== selectedPurgeMeta.confirmText) return;
    setBusyAction('Purge All Media');
    setErrorMsg(null);
    setPurgeResultMsg(null);
    setPurgeProgress({
      stageLabel: `Scanning ${selectedPurgeMeta.label}...`,
      totalItems: 0,
      deletedCount: 0,
      driveTotal: 0,
      driveDeleted: 0,
      supabaseTotal: 0,
      supabaseDeleted: 0,
      localVaultTotal: 0,
      localVaultDeleted: 0,
    });

    try {
      const headers = await buildDriveAuthHeaders();
      const res = await fetch(resolveDriveApiUrl('/api/media/purge-all'), {
        method: 'POST',
        headers: {
          ...headers,
          'Content-Type': 'application/json',
          Accept: 'application/x-ndjson',
        },
        body: JSON.stringify({
          category: purgeCategory,
          target: purgeTarget,
          confirmText: selectedPurgeMeta.confirmText,
          stream: true,
        }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData?.error || 'Failed to delete photos & videos');
      }

      let finalEvent: any = null;
      const reader = res.body?.getReader();
      if (reader) {
        const decoder = new TextDecoder();
        let buffer = '';
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() || '';
          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed) continue;
            const evt = JSON.parse(trimmed);
            if (evt.type === 'stage') {
              setPurgeProgress((prev) =>
                prev ? { ...prev, stageLabel: evt.message || 'Scanning...' } : prev
              );
            } else if (evt.type === 'totals') {
              setPurgeProgress((prev) => ({
                stageLabel:
                  evt.totalItems > 0
                    ? `Found ${evt.totalItems} items to delete...`
                    : 'No cloud media found — checking local device...',
                totalItems: evt.totalItems || 0,
                deletedCount: prev?.deletedCount || 0,
                driveTotal: evt.driveTotal || 0,
                driveDeleted: prev?.driveDeleted || 0,
                supabaseTotal: evt.supabaseTotal || 0,
                supabaseDeleted: prev?.supabaseDeleted || 0,
                localVaultTotal: evt.localVaultTotal || 0,
                localVaultDeleted: prev?.localVaultDeleted || 0,
              }));
            } else if (evt.type === 'progress') {
              setPurgeProgress({
                stageLabel: `Deleting from ${evt.currentTarget}...`,
                totalItems: evt.totalItems || 0,
                deletedCount: evt.deletedCount || 0,
                driveTotal: evt.driveTotal || 0,
                driveDeleted: evt.driveDeleted || 0,
                supabaseTotal: evt.supabaseTotal || 0,
                supabaseDeleted: evt.supabaseDeleted || 0,
                localVaultTotal: evt.localVaultTotal || 0,
                localVaultDeleted: evt.localVaultDeleted || 0,
              });
            } else if (evt.type === 'done') {
              finalEvent = evt;
            } else if (evt.type === 'error') {
              throw new Error(evt.error || 'Purge failed');
            }
          }
        }
      } else {
        finalEvent = await res.json();
      }

      setPurgeProgress((prev) =>
        prev ? { ...prev, stageLabel: 'Clearing local device IndexedDB cache...' } : prev
      );

      // Clear local video CacheStorage whenever media or videos are purged
      if ((purgeCategory === 'media' || purgeCategory === 'videos') && typeof caches !== 'undefined') {
        await caches.delete('nikdhara-local-videos').catch(() => {});
      }

      // Clean matching category from local Dexie when Supabase/Both was selected
      let localClearedCount = 0;
      if (purgeTarget === 'supabase' || purgeTarget === 'both') {
        if (purgeCategory === 'media' || purgeCategory === 'videos' || purgeCategory === 'photos' || purgeCategory === 'notes') {
          const allNotes = await db.notes.toArray();
          const targetNoteIds = allNotes
            .filter((n) => {
              const { meta } = parseMemoryMeta(n);
              const isVideo = Boolean(
                meta.mediaType === 'video' ||
                  n.mediaType === 'video' ||
                  n.mediaDataUrl?.startsWith('data:video/')
              );
              const isPhoto = Boolean(
                !isVideo &&
                  (meta.mediaType === 'photo' ||
                    n.mediaType === 'photo' ||
                    meta.originalMediaUrl ||
                    meta.thumbnailUrl ||
                    n.mediaDataUrl ||
                    n.thumbnailUrl ||
                    (n.photos && n.photos.length > 0))
              );
              if (purgeCategory === 'videos') return isVideo;
              if (purgeCategory === 'photos') return isPhoto;
              if (purgeCategory === 'media') return isVideo || isPhoto;
              return !isVideo && !isPhoto;
            })
            .map((n) => n.id);
          if (targetNoteIds.length > 0) {
            await db.notes.bulkDelete(targetNoteIds);
            localClearedCount = targetNoteIds.length;
          }
          const queued = await db.syncQueue.toArray();
          const qIds = queued
            .filter(
              (q) =>
                (q.entity === 'notes' || q.entity === 'trip_notes') &&
                targetNoteIds.includes(q.recordId)
            )
            .map((q) => q.id);
          if (qIds.length > 0) await db.syncQueue.bulkDelete(qIds);
        } else if (purgeCategory === 'documents') {
          localClearedCount = await db.documents.count();
          await db.documents.clear();
        } else if (purgeCategory === 'tickets') {
          localClearedCount = await db.bookings.count();
          await db.bookings.clear();
        } else if (purgeCategory === 'stays') {
          localClearedCount = await db.accommodations.count();
          await db.accommodations.clear();
        } else if (purgeCategory === 'transport') {
          localClearedCount = await db.transportLegs.count();
          await db.transportLegs.clear();
        } else if (purgeCategory === 'expenses') {
          localClearedCount = await db.expenses.count();
          await db.expenses.clear();
        } else if (purgeCategory === 'checklists') {
          localClearedCount = await db.checklists.count();
          await db.checklists.clear();
        } else if (purgeCategory === 'places') {
          localClearedCount = await db.places.count();
          await db.places.clear();
        }
      }

      setPurgeConfirmText('');
      const d = finalEvent?.deleted || {};
      const t = finalEvent?.totals || {};
      setPurgeResultMsg(
        `Complete (${selectedPurgeMeta.label} • ${purgeTarget.toUpperCase()})! Deleted ${
          d.driveFilesDeleted || 0
        }/${t.driveTotal || 0} Drive files, ${
          (d.supabaseStorageObjectsDeleted || 0) + (d.supabaseDbRowsDeleted || 0)
        }/${t.supabaseTotal || 0} Supabase items, ${d.localVaultFilesDeleted || 0}/${
          t.localVaultTotal || 0
        } local vault files, and ${localClearedCount} local device records.${
          finalEvent?.driveError ? ` (Drive note: ${finalEvent.driveError})` : ''
        }`
      );
      setPurgeProgress(null);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('yatra_storage_updated'));
      }
      await loadReconciliation();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to delete media');
      setPurgeProgress(null);
    } finally {
      setBusyAction(null);
    }
  };

  if (!cloudUserEmail) return null;

  return (
    <div className="bg-white rounded-2xl p-3.5 border border-[#E6E2D6] shadow-xs space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-xs font-black text-[#0B3528] flex items-center gap-1.5">
            <Cloud className="w-4 h-4 text-[#0F5B44]" />
            <span>Supabase → Drive Media Migration</span>
          </h3>
          <p className="text-[10px] text-gray-500 mt-0.5">
            Moves existing Supabase photos &amp; videos to Google Drive. Originals are never deleted until Drive SHA-256 verification passes.
          </p>
        </div>
        <button
          type="button"
          onClick={loadReconciliation}
          disabled={Boolean(busyAction)}
          className="p-1.5 rounded-lg border border-[#E6E2D6] text-gray-600 hover:bg-gray-50 cursor-pointer shrink-0"
          title="Refresh migration status"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${busyAction ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {summary?.migrationTableMissing && (
        <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-[10.5px] text-amber-800">
          Apply <code className="font-bold">supabase/migrations/009_media_migration_inventory.sql</code> in Supabase to enable persistent media migration tracking.
        </div>
      )}

      {errorMsg && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-[10.5px] text-rose-700 font-semibold flex items-center gap-1.5">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {summary && !summary.migrationTableMissing && (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-[10px]">
            <div className="rounded-xl bg-[#FAF8F2] border border-[#E6E2D6] p-2">
              <p className="text-gray-500 font-semibold">Total Media</p>
              <p className="font-black text-[#0B3528] text-xs mt-0.5">
                {summary.totalImages} img • {summary.totalVideos} vid
              </p>
              <p className="text-[9.5px] text-gray-500">{formatStorageBytes(summary.totalOriginalBytes)}</p>
            </div>
            <div className="rounded-xl bg-sky-50/70 border border-sky-200 p-2">
              <p className="text-sky-700 font-semibold">Already in Drive</p>
              <p className="font-black text-sky-900 text-xs mt-0.5">{summary.alreadyInDrive}</p>
              <p className="text-[9.5px] text-sky-700">Upload skipped</p>
            </div>
            <div className="rounded-xl bg-emerald-50/70 border border-emerald-200 p-2">
              <p className="text-emerald-700 font-semibold">Verified / Deleted</p>
              <p className="font-black text-emerald-900 text-xs mt-0.5">
                {summary.newlyUploadedAndVerified} / {summary.deletedFromSupabase}
              </p>
              <p className="text-[9.5px] text-emerald-700">
                Freed: {formatStorageBytes(summary.supabaseBytesFreed)}
              </p>
            </div>
            <div className="rounded-xl bg-amber-50/70 border border-amber-200 p-2">
              <p className="text-amber-700 font-semibold">Pending / Failed</p>
              <p className="font-black text-amber-900 text-xs mt-0.5">
                {summary.pending + summary.waitingVerification} / {summary.failedOrAttention}
              </p>
              <p className="text-[9.5px] text-amber-700">Originals retained</p>
            </div>
          </div>

          {summary.items.length > 0 && (
            <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
              {summary.items.slice(0, 20).map((item) => {
                const badge = STATUS_LABEL[item.status] || STATUS_LABEL.pending;
                return (
                  <div
                    key={item.id}
                    className="rounded-xl bg-[#FAF8F2] border border-[#E6E2D6] px-2.5 py-2 flex items-center justify-between gap-2 text-[10px]"
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-[#0B3528] truncate">{item.filename}</p>
                      <p className="text-[9.5px] text-gray-500">
                        {item.media_type.toUpperCase()} • {formatStorageBytes(item.file_size)}
                        {item.last_error ? ` • ${item.last_error}` : ''}
                      </p>
                    </div>
                    <span className={`px-2 py-0.5 rounded-full border text-[9px] font-bold shrink-0 ${badge.cls}`}>
                      {badge.label}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => callStage('/api/migration/audit', 'Stage A Audit')}
          disabled={Boolean(busyAction)}
          className="flex-1 min-w-[110px] py-2 px-3 rounded-xl border border-[#0F5B44] text-[#0F5B44] text-[10.5px] font-black flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          {busyAction === 'Stage A Audit' ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Database className="w-3.5 h-3.5" />
          )}
          <span>1. Audit Media</span>
        </button>
        <button
          type="button"
          onClick={() => callStage('/api/migration/run', 'Stage B Migrate')}
          disabled={!driveConnected || Boolean(busyAction)}
          className="flex-1 min-w-[120px] py-2 px-3 rounded-xl bg-[#0F5B44] text-white text-[10.5px] font-black flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          {busyAction === 'Stage B Migrate' ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <ShieldCheck className="w-3.5 h-3.5" />
          )}
          <span>2. Migrate &amp; Verify</span>
        </button>
        <button
          type="button"
          onClick={() => callStage('/api/migration/cleanup', 'Stage C Cleanup')}
          disabled={
            !driveConnected ||
            Boolean(busyAction) ||
            !summary ||
            summary.verifiedReadyToDelete <= 0
          }
          className="w-full py-2 px-3 rounded-xl border border-teal-700 bg-teal-50 text-teal-900 text-[10.5px] font-black flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
        >
          {busyAction === 'Stage C Cleanup' ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Trash2 className="w-3.5 h-3.5" />
          )}
          <span>
            3. Clean Verified Supabase Copies ({summary?.verifiedReadyToDelete || 0})
          </span>
        </button>
      </div>

      {summary && summary.logs.length > 0 && (
        <div>
          <button
            type="button"
            onClick={() => setShowLogs((p) => !p)}
            className="text-[10px] font-bold text-[#0F5B44] underline cursor-pointer"
          >
            {showLogs ? 'Hide Migration Log' : `Show Migration Log (${summary.logs.length})`}
          </button>
          {showLogs && (
            <div className="mt-2 space-y-1 max-h-36 overflow-y-auto rounded-xl bg-[#FAF8F2] border border-[#E6E2D6] p-2 text-[9.5px]">
              {summary.logs.map((log) => (
                <div key={log.id} className="flex items-start gap-1.5">
                  <CheckCircle2
                    className={`w-3 h-3 mt-0.5 shrink-0 ${
                      log.level === 'error'
                        ? 'text-rose-600'
                        : log.level === 'warning'
                          ? 'text-amber-600'
                          : 'text-emerald-600'
                    }`}
                  />
                  <span className="text-gray-700">
                    <strong className="uppercase">{log.stage}:</strong> {log.message}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* CONFIRMED SELECTIVE DATA CLEANUP (COLLAPSIBLE TO KEEP BACKUP TAB CLEAN) */}
      <div className="rounded-xl border border-rose-200 bg-rose-50/50 p-3 space-y-2.5">
        <button
          type="button"
          onClick={() => setShowCleanupPanel((p) => !p)}
          className="w-full flex items-center justify-between gap-2 text-left cursor-pointer"
        >
          <div className="flex items-center gap-2">
            <Trash2 className="w-4 h-4 text-rose-600 shrink-0" />
            <div>
              <p className="text-[11px] font-black text-rose-900">Manage &amp; Delete Specific Data</p>
              <p className="text-[9.5px] text-rose-700">
                Delete photos, videos, documents, tickets, stays, or notes from Supabase, Drive, or both.
              </p>
            </div>
          </div>
          <span className="text-[10px] font-black text-rose-700 shrink-0">
            {showCleanupPanel ? 'Hide ▲' : 'Open ▼'}
          </span>
        </button>

        {showCleanupPanel && (
          <div className="space-y-2.5 pt-2 border-t border-rose-200/70">

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <div>
            <label className="block text-[9.5px] font-bold text-rose-900 mb-1">
              1. What do you want to delete?
            </label>
            <select
              value={purgeCategory}
              onChange={(e) => {
                setPurgeCategory(e.target.value as PurgeCategory);
                setPurgeConfirmText('');
              }}
              disabled={Boolean(busyAction)}
              className="w-full rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 text-[10.5px] font-bold text-[#0B3528] focus:outline-none focus:border-rose-400"
            >
              {PURGE_CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[9.5px] font-bold text-rose-900 mb-1">
              2. Delete from Supabase, Drive, or Both?
            </label>
            <div className="grid grid-cols-3 gap-1">
              {(
                [
                  { id: 'supabase', label: 'Supabase' },
                  { id: 'drive', label: 'Drive' },
                  { id: 'both', label: 'Both' },
                ] as Array<{ id: PurgeTarget; label: string }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  disabled={Boolean(busyAction)}
                  onClick={() => setPurgeTarget(opt.id)}
                  className={`py-1.5 px-2 rounded-lg text-[10px] font-black border cursor-pointer transition-colors ${
                    purgeTarget === opt.id
                      ? 'bg-rose-600 text-white border-rose-600'
                      : 'bg-white text-rose-900 border-rose-200 hover:bg-rose-50'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {!selectedPurgeMeta.hasDriveCopy && purgeTarget === 'drive' && (
          <p className="text-[9.5px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2 py-1 font-semibold">
            Note: {selectedPurgeMeta.label} are stored in Supabase Database (not Google Drive). Select Supabase or Both to delete them.
          </p>
        )}
        {purgeProgress && busyAction === 'Purge All Media' && (
          <div className="rounded-lg bg-white border border-rose-200 p-2.5 space-y-1.5 text-[10px]">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-rose-900 truncate">{purgeProgress.stageLabel}</span>
              <span className="font-black text-rose-700 tabular-nums shrink-0">
                {purgeProgress.totalItems > 0
                  ? `${Math.round((purgeProgress.deletedCount / purgeProgress.totalItems) * 100)}%`
                  : '…'}
              </span>
            </div>
            <div className="w-full h-2 bg-rose-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-rose-600 rounded-full transition-all duration-300"
                style={{
                  width: `${
                    purgeProgress.totalItems > 0
                      ? Math.max(4, Math.min(100, Math.round((purgeProgress.deletedCount / purgeProgress.totalItems) * 100)))
                      : 15
                  }%`,
                }}
              />
            </div>
            <div className="grid grid-cols-3 gap-1.5 text-center pt-0.5">
              <div className="rounded bg-rose-50/70 py-1">
                <p className="text-[9px] text-gray-500">Total</p>
                <p className="font-black text-[#0B3528] tabular-nums">{purgeProgress.totalItems}</p>
              </div>
              <div className="rounded bg-emerald-50/70 py-1">
                <p className="text-[9px] text-gray-500">Deleted</p>
                <p className="font-black text-emerald-700 tabular-nums">{purgeProgress.deletedCount}</p>
              </div>
              <div className="rounded bg-amber-50/70 py-1">
                <p className="text-[9px] text-gray-500">Remaining</p>
                <p className="font-black text-amber-800 tabular-nums">
                  {Math.max(0, purgeProgress.totalItems - purgeProgress.deletedCount)}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between text-[9.5px] text-gray-600 gap-x-2">
              <span>
                Drive: {purgeProgress.driveDeleted}/{purgeProgress.driveTotal} • Supabase:{' '}
                {purgeProgress.supabaseDeleted}/{purgeProgress.supabaseTotal} • Local:{' '}
                {purgeProgress.localVaultDeleted}/{purgeProgress.localVaultTotal}
              </span>
              <span className="font-bold text-rose-800 tabular-nums">
                Elapsed {purgeElapsedSec}s
                {purgeProgress.deletedCount > 0 &&
                purgeProgress.totalItems > purgeProgress.deletedCount &&
                purgeElapsedSec > 0
                  ? ` • ~${Math.max(
                      1,
                      Math.ceil(
                        (purgeElapsedSec / purgeProgress.deletedCount) *
                          (purgeProgress.totalItems - purgeProgress.deletedCount)
                      )
                    )}s left`
                  : ''}
              </span>
            </div>
          </div>
        )}
        {purgeResultMsg && (
          <div className="rounded-lg bg-white border border-emerald-200 px-2.5 py-1.5 text-[10px] font-semibold text-emerald-800">
            {purgeResultMsg}
          </div>
        )}
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={purgeConfirmText}
            onChange={(e) => setPurgeConfirmText(e.target.value)}
            placeholder={`Type ${selectedPurgeMeta.confirmText} to confirm`}
            className="flex-1 rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 text-[10.5px] font-semibold text-[#0B3528] focus:outline-none focus:border-rose-400"
          />
          <button
            type="button"
            onClick={handlePurgeAllMedia}
            disabled={purgeConfirmText.trim() !== selectedPurgeMeta.confirmText || Boolean(busyAction)}
            className="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-[10.5px] font-black flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40 shrink-0"
          >
            {busyAction === 'Purge All Media' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Trash2 className="w-3.5 h-3.5" />
            )}
            <span>
              Delete {selectedPurgeMeta.label} ({purgeTarget === 'both' ? 'Both' : purgeTarget === 'drive' ? 'Drive' : 'Supabase'})
            </span>
          </button>
        </div>
          </div>
        )}
      </div>
    </div>
  );
};
