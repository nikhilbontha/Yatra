'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  ClipboardList,
  Clock,
  Cloud,
  Database,
  Download,
  ExternalLink,
  Eye,
  FileArchive,
  FileText,
  HelpCircle,
  Hotel,
  Image as ImageIcon,
  Info,
  Loader2,
  MapPin,
  Package,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Ticket,
  Train,
  Wallet,
  XCircle,
} from 'lucide-react';
import { db } from '@/lib/db';
import { downloadBlobCrossPlatform } from '@/lib/budget-export';
import { formatStorageBytes } from '@/lib/sync-storage-metrics';
import { inferMediaType } from '@/lib/memories-helpers';
import { getActiveUserId } from '@/lib/user-isolation';
import {
  createCompletedTripArchive,
  downloadArchiveZipBlob,
  getTripArchivePreview,
  previewTripArchiveRestore,
  restoreTripFromArchive,
  TripArchiveManifest,
  TripArchiveMode,
  TripArchivePreview,
  TripArchiveRecord,
} from '@/lib/trip-archive';
import { Trip } from '@/types/trip';

interface TripListRow {
  trip: Trip;
  daysCount: number;
  mediaCount: number;
  docsCount: number;
  latestArchive: TripArchiveRecord | null;
  statusLabel: 'Completed' | 'Ongoing';
}

interface TripArchiverPanelProps {
  activeTripId: string;
  archives: TripArchiveRecord[];
  driveConnected: boolean;
  onRefreshArchives: () => Promise<void>;
}

export const TripArchiverPanel: React.FC<TripArchiverPanelProps> = ({
  activeTripId,
  archives,
  driveConnected,
  onRefreshArchives,
}) => {
  const [subTab, setSubTab] = useState<'create' | 'history' | 'restore'>('create');
  const [showHowItWorks, setShowHowItWorks] = useState(true);
  const [tripRows, setTripRows] = useState<TripListRow[]>([]);
  const [loadingTrips, setLoadingTrips] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'ongoing' | 'completed' | 'archived'>('all');
  const [sortBy, setSortBy] = useState<'newest' | 'name'>('newest');
  const [selectedTripId, setSelectedTripId] = useState<string>(activeTripId);

  const [preview, setPreview] = useState<TripArchivePreview | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [archiveOption, setArchiveOption] = useState<'complete' | 'data_only'>('complete');
  const [includeMediaBinaries, setIncludeMediaBinaries] = useState(false);

  const [busyMsg, setBusyMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [expandedArchiveId, setExpandedArchiveId] = useState<string | null>(null);

  const [restoreTargetArchiveId, setRestoreTargetArchiveId] = useState<string>('');
  const [restorePreview, setRestorePreview] = useState<{
    manifest: TripArchiveManifest;
    existingTrip: boolean;
    missingMediaCount: number;
  } | null>(null);
  const [restoreConfirmExisting, setRestoreConfirmExisting] = useState(false);
  const [restoreSuccessMsg, setRestoreSuccessMsg] = useState<string | null>(null);

  const loadTripsAndCounts = useCallback(async () => {
    setLoadingTrips(true);
    try {
      const uid = getActiveUserId();
      const [allTrips, allDays, allNotes, allDocs] = await Promise.all([
        db.trips.toArray().catch(() => []),
        db.itineraryDays.toArray().catch(() => []),
        db.notes.toArray().catch(() => []),
        db.documents.toArray().catch(() => []),
      ]);
      const ownedTrips = allTrips.filter(
        (t) => !t.userId || t.userId === uid || uid === 'default_local_user'
      );

      const archiveByTrip = new Map<string, TripArchiveRecord>();
      for (const a of archives) {
        if (!archiveByTrip.has(a.tripId)) archiveByTrip.set(a.tripId, a);
      }

      const rows: TripListRow[] = ownedTrips.map((trip) => {
        const daysCount = allDays.filter((d) => d.tripId === trip.id).length;
        const mediaCount = allNotes.filter((n) => {
          if (n.tripId !== trip.id || n.localDeleted) return false;
          const t = inferMediaType(n);
          return t === 'photo' || t === 'video';
        }).length;
        const docsCount = allDocs.filter((d) => d.tripId === trip.id).length;
        const statusLabel =
          (trip as any).status === 'completed' || (trip as any).isCompleted
            ? 'Completed'
            : 'Ongoing';
        return {
          trip,
          daysCount,
          mediaCount,
          docsCount,
          latestArchive: archiveByTrip.get(trip.id) || null,
          statusLabel,
        };
      });

      setTripRows(rows);
      if (rows.length > 0 && !rows.some((r) => r.trip.id === selectedTripId)) {
        setSelectedTripId(rows[0].trip.id);
      }
    } finally {
      setLoadingTrips(false);
    }
  }, [archives, selectedTripId]);

  useEffect(() => {
    loadTripsAndCounts();
  }, [loadTripsAndCounts]);

  useEffect(() => {
    if (!selectedTripId) {
      setPreview(null);
      return;
    }
    let active = true;
    setLoadingPreview(true);
    getTripArchivePreview(selectedTripId)
      .then((p) => {
        if (active) setPreview(p);
      })
      .catch(() => {
        if (active) setPreview(null);
      })
      .finally(() => {
        if (active) setLoadingPreview(false);
      });
    return () => {
      active = false;
    };
  }, [selectedTripId]);

  const filterCounts = useMemo(() => {
    let ongoing = 0;
    let completed = 0;
    let archived = 0;
    for (const r of tripRows) {
      if (r.statusLabel === 'Completed') completed++;
      else ongoing++;
      if (r.latestArchive) archived++;
    }
    return { all: tripRows.length, ongoing, completed, archived };
  }, [tripRows]);

  const filteredTrips = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = tripRows.filter((r) => {
      if (filterMode === 'ongoing' && r.statusLabel !== 'Ongoing') return false;
      if (filterMode === 'completed' && r.statusLabel !== 'Completed') return false;
      if (filterMode === 'archived' && !r.latestArchive) return false;
      if (q && !(r.trip.title || '').toLowerCase().includes(q)) return false;
      return true;
    });
    if (sortBy === 'name') {
      return [...list].sort((a, b) => (a.trip.title || '').localeCompare(b.trip.title || ''));
    }
    return [...list].sort((a, b) =>
      String(b.trip.startDate || '').localeCompare(String(a.trip.startDate || ''))
    );
  }, [tripRows, filterMode, searchQuery, sortBy]);

  const selectedTripRow = useMemo(
    () => tripRows.find((r) => r.trip.id === selectedTripId) || filteredTrips[0] || null,
    [tripRows, selectedTripId, filteredTrips]
  );

  const lastArchive = archives[0] || null;

  const handleCreateArchive = async (tripId: string, forceNewVersion = false) => {
    setErrorMsg(null);
    setBusyMsg('Preparing trip snapshot...');
    try {
      const mode: TripArchiveMode =
        archiveOption === 'data_only'
          ? 'data_only'
          : includeMediaBinaries
            ? 'complete_with_media'
            : 'complete_manifest';
      await createCompletedTripArchive({
        tripId,
        forceNewVersion,
        archiveMode: mode,
        onStage: (_stage, detail) => {
          if (detail) setBusyMsg(detail);
        },
      });
      await onRefreshArchives();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Archive creation failed');
    } finally {
      setBusyMsg(null);
    }
  };

  const handleDownloadArchive = async (arch: TripArchiveRecord) => {
    setErrorMsg(null);
    setBusyMsg(`Downloading ${arch.archiveFilename}...`);
    try {
      const blob = await downloadArchiveZipBlob(arch);
      await downloadBlobCrossPlatform(blob, arch.archiveFilename, blob.type || 'application/zip');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Download failed');
    } finally {
      setBusyMsg(null);
    }
  };

  const handleInspectForRestore = async (arch: TripArchiveRecord) => {
    setSubTab('restore');
    setRestoreTargetArchiveId(arch.id);
    setRestorePreview(null);
    setRestoreSuccessMsg(null);
    setRestoreConfirmExisting(false);
    setErrorMsg(null);
    setBusyMsg(`Verifying ${arch.archiveFilename}...`);
    try {
      const inspected = await previewTripArchiveRestore(arch);
      setRestorePreview({
        manifest: inspected.manifest,
        existingTrip: inspected.hasExistingTrip,
        missingMediaCount: arch.missingMedia?.length || 0,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Restore inspection failed');
    } finally {
      setBusyMsg(null);
    }
  };

  const handleExecuteRestore = async (mode: 'new' | 'merge') => {
    const arch = archives.find((a) => a.id === restoreTargetArchiveId);
    if (!arch) return;
    if (mode === 'merge' && !restoreConfirmExisting) return;
    setErrorMsg(null);
    setBusyMsg('Restoring trip records & documents...');
    try {
      const res = await restoreTripFromArchive({ archive: arch, mode });
      const totalRestored = Object.values(res.restoredCounts).reduce((s, n) => s + Number(n || 0), 0);
      const missingCount = arch.missingMedia?.length || 0;
      setRestoreSuccessMsg(
        `Restored ${totalRestored} records into "${arch.tripName}" (${
          mode === 'new' ? 'New Trip' : 'Merged'
        }).${missingCount > 0 ? ` ${missingCount} Drive media references reported.` : ''}`
      );
      await loadTripsAndCounts();
      await onRefreshArchives();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Restore failed');
    } finally {
      setBusyMsg(null);
    }
  };

  const renderStatusPill = (arch: TripArchiveRecord) => {
    if (arch.status === 'completed' && arch.supabaseVerified && arch.driveVerified) {
      return (
        <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 text-[9.5px] font-black inline-flex items-center gap-1">
          <CheckCircle2 className="w-3 h-3" />
          <span>Verified (Both)</span>
        </span>
      );
    }
    if (arch.status === 'partial') {
      return (
        <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-[9.5px] font-black inline-flex items-center gap-1">
          <AlertCircle className="w-3 h-3" />
          <span>Partial Backup</span>
        </span>
      );
    }
    if (arch.status === 'failed') {
      return (
        <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 text-[9.5px] font-black inline-flex items-center gap-1">
          <XCircle className="w-3 h-3" />
          <span>Failed</span>
        </span>
      );
    }
    return (
      <span className="px-2 py-0.5 rounded-full bg-sky-50 text-sky-700 border border-sky-200 text-[9.5px] font-black inline-flex items-center gap-1">
        <RefreshCw className="w-3 h-3 animate-spin" />
        <span className="capitalize">{arch.status.replace(/_/g, ' ')}</span>
      </span>
    );
  };

  const categoryTiles = preview
    ? [
        { label: 'Itinerary', value: `${preview.daysCount} days`, icon: <Calendar className="w-3.5 h-3.5 text-emerald-700" />, cardBg: 'bg-emerald-50/45 border-emerald-200/70', iconBg: 'bg-emerald-100/80 border-emerald-200' },
        { label: 'Tickets', value: `${preview.ticketsCount} items`, icon: <Ticket className="w-3.5 h-3.5 text-purple-700" />, cardBg: 'bg-purple-50/45 border-purple-200/70', iconBg: 'bg-purple-100/80 border-purple-200' },
        { label: 'Documents', value: `${preview.documentsCount} files`, icon: <FileText className="w-3.5 h-3.5 text-sky-700" />, cardBg: 'bg-sky-50/45 border-sky-200/70', iconBg: 'bg-sky-100/80 border-sky-200' },
        { label: 'Stay', value: `${preview.staysCount} bookings`, icon: <Hotel className="w-3.5 h-3.5 text-orange-600" />, cardBg: 'bg-orange-50/45 border-orange-200/70', iconBg: 'bg-orange-100/80 border-orange-200' },
        { label: 'Budget', value: `${preview.expensesCount} expenses`, icon: <Wallet className="w-3.5 h-3.5 text-amber-600" />, cardBg: 'bg-amber-50/45 border-amber-200/70', iconBg: 'bg-amber-100/80 border-amber-200' },
        { label: 'Transport', value: `${preview.transportCount} journeys`, icon: <Train className="w-3.5 h-3.5 text-cyan-700" />, cardBg: 'bg-cyan-50/45 border-cyan-200/70', iconBg: 'bg-cyan-100/80 border-cyan-200' },
        { label: 'Checklist', value: `${preview.checklistsCount} items`, icon: <ClipboardList className="w-3.5 h-3.5 text-violet-700" />, cardBg: 'bg-violet-50/45 border-violet-200/70', iconBg: 'bg-violet-100/80 border-violet-200' },
        { label: 'Notes & Journal', value: `${preview.notesCount} entries`, icon: <BookOpen className="w-3.5 h-3.5 text-rose-600" />, cardBg: 'bg-rose-50/45 border-rose-200/70', iconBg: 'bg-rose-100/80 border-rose-200' },
        { label: 'Map & Places', value: `${preview.placesCount} places`, icon: <MapPin className="w-3.5 h-3.5 text-teal-700" />, cardBg: 'bg-teal-50/45 border-teal-200/70', iconBg: 'bg-teal-100/80 border-teal-200' },
      ]
    : [];

  return (
    <div className="space-y-3">
      {/* MAIN TRIP ARCHIVER WORKSPACE CONTAINER */}
      <div className="bg-white rounded-2xl p-3.5 border border-[#E6E2D6] shadow-xs space-y-3">
        {/* TOP HEADER */}
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200/90 flex items-center justify-center shrink-0">
              <Package className="w-5 h-5 text-amber-700" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-black text-[#0B3528] leading-tight">
                Trip Archiver
              </h3>
              <p className="text-[10px] text-gray-500 mt-0.5 leading-snug">
                Select a trip, create a complete archive (ZIP) and save it securely to Supabase and Google Drive for future recovery.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowHowItWorks((p) => !p)}
            className="px-2.5 py-1 rounded-full border border-[#E6E2D6] bg-white hover:bg-[#FAF8F2] text-[10px] font-bold text-[#0B3528] inline-flex items-center gap-1 shrink-0 cursor-pointer"
          >
            <HelpCircle className="w-3.5 h-3.5 text-gray-500" />
            <span>How it works</span>
          </button>
        </div>

        {/* 3-TAB SEGMENTED CONTROL */}
        <div className="grid grid-cols-3 rounded-xl border border-[#E6E2D6] bg-[#FAF8F2] p-0.5 divide-x divide-[#E6E2D6]">
          {[
            { id: 'create' as const, label: 'Create Archive', icon: <Package className="w-3.5 h-3.5 shrink-0" /> },
            { id: 'history' as const, label: `Archive History (${archives.length})`, icon: <Clock className="w-3.5 h-3.5 shrink-0" /> },
            { id: 'restore' as const, label: 'Restore Trip', icon: <RotateCcw className="w-3.5 h-3.5 shrink-0" /> },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`py-2 px-2 rounded-lg text-[10.5px] font-black inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors truncate ${
                subTab === t.id
                  ? 'bg-[#0F5B44] text-white shadow-xs'
                  : 'text-[#0B3528] hover:bg-white/70'
              }`}
            >
              {t.icon}
              <span className="truncate">{t.label}</span>
            </button>
          ))}
        </div>

        {errorMsg && (
          <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-[10.5px] text-rose-800 font-semibold flex items-center justify-between gap-2">
            <span>{errorMsg}</span>
            <button
              type="button"
              onClick={() => setErrorMsg(null)}
              className="text-[10px] font-black underline cursor-pointer shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        {busyMsg && (
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-[10.5px] text-[#0F5B44] font-bold flex items-center gap-2">
            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
            <span>{busyMsg}</span>
          </div>
        )}

        {/* TAB 1: CREATE ARCHIVE (2-COL DESKTOP / STACKED MOBILE) */}
        {subTab === 'create' && (
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            {/* LEFT PANEL: SELECT A TRIP */}
            <div className="md:col-span-5 rounded-2xl p-3 border border-[#E6E2D6] bg-white space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-xs font-black text-[#0B3528] flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5 text-[#0F5B44]" />
                  <span>Select a Trip to Archive</span>
                </h4>
                <button
                  type="button"
                  onClick={() => setSortBy((s) => (s === 'newest' ? 'name' : 'newest'))}
                  className="text-[9.5px] font-bold text-[#0F5B44] cursor-pointer"
                >
                  {sortBy === 'newest' ? 'Newest' : 'A–Z'}
                </button>
              </div>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search trips..."
                  className="w-full pl-8 pr-2.5 py-1.5 rounded-xl border border-[#E6E2D6] bg-[#FAF8F2] text-[11px] text-[#0B3528] focus:outline-none focus:border-[#0F5B44]"
                />
              </div>

              <div className="flex flex-wrap gap-1">
                {[
                  { id: 'all' as const, label: `All (${filterCounts.all})` },
                  { id: 'ongoing' as const, label: `Ongoing (${filterCounts.ongoing})` },
                  { id: 'completed' as const, label: `Completed (${filterCounts.completed})` },
                  { id: 'archived' as const, label: `Archived (${filterCounts.archived})` },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setFilterMode(f.id)}
                    className={`px-2.5 py-0.5 rounded-full text-[9.5px] font-bold border cursor-pointer ${
                      filterMode === f.id
                        ? 'bg-[#0F5B44] text-white border-[#0F5B44]'
                        : 'bg-white text-gray-600 border-[#E6E2D6] hover:bg-[#FAF8F2]'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              {loadingTrips ? (
                <p className="text-[11px] text-gray-500 py-4 text-center">Loading trips...</p>
              ) : filteredTrips.length === 0 ? (
                <p className="text-[11px] text-gray-500 py-4 text-center">No matching trips found.</p>
              ) : (
                <div className="space-y-2 max-h-80 overflow-y-auto pr-0.5">
                  {filteredTrips.map((row) => {
                    const isSelected = selectedTripRow?.trip.id === row.trip.id;
                    return (
                      <button
                        key={row.trip.id}
                        type="button"
                        onClick={() => setSelectedTripId(row.trip.id)}
                        className={`w-full text-left rounded-xl p-2 border transition-all flex items-center gap-2.5 cursor-pointer ${
                          isSelected
                            ? 'border-[#0F5B44] bg-emerald-50/40 ring-1 ring-[#0F5B44]/20'
                            : 'border-[#E6E2D6] bg-white hover:bg-[#FAF8F2]'
                        }`}
                      >
                        <div className="w-12 h-12 rounded-lg bg-[#0F5B44]/10 overflow-hidden shrink-0 flex items-center justify-center">
                          {row.trip.coverImage ? (
                            <img
                              src={row.trip.coverImage}
                              alt={row.trip.title}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <MapPin className="w-4 h-4 text-[#0F5B44]" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex items-center justify-between gap-1">
                            <p className="text-[11px] font-black text-[#0B3528] truncate">
                              {row.trip.title}
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-[9.5px] text-gray-500 inline-flex items-center gap-1">
                              <Calendar className="w-2.5 h-2.5" />
                              {row.trip.startDate || '—'} – {row.trip.endDate || '—'}
                            </span>
                            <span
                              className={`px-1.5 py-0.5 rounded-full text-[8.5px] font-bold shrink-0 ${
                                row.statusLabel === 'Completed'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-sky-100 text-sky-800'
                              }`}
                            >
                              {row.statusLabel}
                            </span>
                          </div>
                          <div className="flex items-center gap-2.5 text-[9px] text-gray-600 font-semibold pt-0.5">
                            <span className="inline-flex items-center gap-0.5">
                              <Calendar className="w-2.5 h-2.5 text-gray-400" />
                              {row.daysCount} days
                            </span>
                            <span className="inline-flex items-center gap-0.5">
                              <ImageIcon className="w-2.5 h-2.5 text-gray-400" />
                              {row.mediaCount}
                            </span>
                            <span className="inline-flex items-center gap-0.5">
                              <FileText className="w-2.5 h-2.5 text-gray-400" />
                              {row.docsCount}
                            </span>
                          </div>
                        </div>
                        {isSelected && (
                          <span className="w-5 h-5 rounded-full bg-[#0F5B44] text-white flex items-center justify-center shrink-0">
                            <Check className="w-3 h-3" />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* RIGHT PANEL: SELECTED TRIP + ARCHIVE CONTENTS + OPTIONS */}
            <div className="md:col-span-7 space-y-2.5">
              {!selectedTripRow ? (
                <div className="rounded-2xl p-8 border border-[#E6E2D6] text-center text-xs text-gray-500">
                  Select a trip to preview its archive contents.
                </div>
              ) : (
                <>
                  {/* SELECTED TRIP HEADER CARD */}
                  <div className="rounded-2xl p-3 border border-[#E6E2D6] bg-white flex items-center gap-3">
                    <div className="w-16 h-12 rounded-xl bg-[#0F5B44]/10 overflow-hidden shrink-0 flex items-center justify-center">
                      {selectedTripRow.trip.coverImage ? (
                        <img
                          src={selectedTripRow.trip.coverImage}
                          alt={selectedTripRow.trip.title}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <MapPin className="w-5 h-5 text-[#0F5B44]" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <h4 className="text-sm font-black text-[#0B3528] truncate">
                        {selectedTripRow.trip.title}
                      </h4>
                      <div className="flex items-center gap-2 flex-wrap mt-0.5">
                        <span className="text-[10px] text-gray-500 inline-flex items-center gap-1">
                          <Calendar className="w-3 h-3" />
                          {selectedTripRow.trip.startDate || '—'} – {selectedTripRow.trip.endDate || '—'}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[9px] font-bold ${
                            selectedTripRow.statusLabel === 'Completed'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-sky-100 text-sky-800'
                          }`}
                        >
                          {selectedTripRow.statusLabel}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* ARCHIVE CONTENTS CARD */}
                  <div className="rounded-2xl p-3 border border-[#E6E2D6] bg-white space-y-2">
                    <div className="flex items-center justify-between">
                      <p className="text-[11px] font-black text-[#0B3528] flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#0F5B44]" />
                        <span>
                          Archive Contents <span className="font-semibold text-gray-500">(will be included in ZIP)</span>
                        </span>
                      </p>
                      {loadingPreview && <Loader2 className="w-3.5 h-3.5 animate-spin text-[#0F5B44]" />}
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                      {categoryTiles.map((tile) => (
                        <div
                          key={tile.label}
                          className={`rounded-xl border p-2 flex items-center gap-2 ${tile.cardBg}`}
                        >
                          <div className={`w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 ${tile.iconBg}`}>
                            {tile.icon}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-[10px] font-black text-[#0B3528] truncate">{tile.label}</p>
                            <p className="text-[9px] text-gray-600">{tile.value}</p>
                          </div>
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        </div>
                      ))}
                    </div>

                    {preview && preview.warnings.length > 0 && (
                      <div className="rounded-xl bg-amber-50 border border-amber-200 px-2.5 py-1.5 text-[9.5px] text-amber-900 space-y-0.5">
                        {preview.warnings.map((w, idx) => (
                          <p key={idx}>• {w}</p>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* ARCHIVE OPTIONS CARD */}
                  <div className="rounded-2xl p-3 border border-[#E6E2D6] bg-white space-y-2">
                    <p className="text-[11px] font-black text-[#0B3528] flex items-center gap-1.5">
                      <FileText className="w-3.5 h-3.5 text-[#0F5B44]" />
                      <span>Archive Options</span>
                    </p>

                    <button
                      type="button"
                      onClick={() => setArchiveOption('complete')}
                      className={`w-full text-left rounded-xl p-2.5 border flex items-center justify-between gap-2.5 cursor-pointer transition-colors ${
                        archiveOption === 'complete'
                          ? 'border-[#0F5B44] bg-emerald-50/35'
                          : 'border-[#E6E2D6] bg-white hover:bg-[#FAF8F2]'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                            archiveOption === 'complete' ? 'border-[#0F5B44]' : 'border-gray-300'
                          }`}
                        >
                          {archiveOption === 'complete' && (
                            <span className="w-2 h-2 rounded-full bg-[#0F5B44]" />
                          )}
                        </span>
                        <div className="min-w-0">
                          <p className="text-[11px] font-black text-[#0B3528]">
                            Complete Archive <span className="font-semibold text-gray-500">(Recommended)</span>
                          </p>
                          <p className="text-[9.5px] text-gray-600">
                            All trip data + documents + media manifest ({preview?.photosCount || 0} photos, {preview?.videosCount || 0} videos)
                          </p>
                        </div>
                      </div>
                      <span className="text-[10.5px] font-black text-[#0B3528] tabular-nums shrink-0">
                        ~ {formatStorageBytes(preview?.estimatedManifestOnlyBytes || 0)}
                      </span>
                    </button>

                    {archiveOption === 'complete' && (preview?.photosCount || 0) + (preview?.videosCount || 0) > 0 && (
                      <label className="flex items-start gap-2 rounded-xl bg-[#FAF8F2] border border-[#E6E2D6] px-2.5 py-2 text-[9.5px] text-gray-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={includeMediaBinaries}
                          onChange={(e) => setIncludeMediaBinaries(e.target.checked)}
                          className="mt-0.5"
                        />
                        <span>
                          Also embed original photos &amp; videos inside ZIP (~
                          {formatStorageBytes(preview?.estimatedWithMediaBytes || 0)}). Increases ZIP size and processing time.
                        </span>
                      </label>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setArchiveOption('data_only');
                        setIncludeMediaBinaries(false);
                      }}
                      className={`w-full text-left rounded-xl p-2.5 border flex items-center justify-between gap-2.5 cursor-pointer transition-colors ${
                        archiveOption === 'data_only'
                          ? 'border-[#0F5B44] bg-emerald-50/35'
                          : 'border-[#E6E2D6] bg-white hover:bg-[#FAF8F2]'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                            archiveOption === 'data_only' ? 'border-[#0F5B44]' : 'border-gray-300'
                          }`}
                        >
                          {archiveOption === 'data_only' && (
                            <span className="w-2 h-2 rounded-full bg-[#0F5B44]" />
                          )}
                        </span>
                        <div className="min-w-0">
                          <p className="text-[11px] font-black text-[#0B3528]">
                            Data Only <span className="font-semibold text-gray-500">(Without Media)</span>
                          </p>
                          <p className="text-[9.5px] text-gray-600">
                            All trip data + documents (media as Drive references)
                          </p>
                        </div>
                      </div>
                      <span className="text-[10.5px] font-black text-[#0B3528] tabular-nums shrink-0">
                        ~ {formatStorageBytes(preview?.estimatedManifestOnlyBytes || 0)}
                      </span>
                    </button>

                    {!driveConnected && (
                      <p className="text-[10px] text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-2.5 py-1.5 font-semibold">
                        Google Drive is disconnected — Supabase copy will be saved and Drive copy can be retried after reconnecting.
                      </p>
                    )}

                    <button
                      type="button"
                      onClick={() =>
                        handleCreateArchive(
                          selectedTripRow.trip.id,
                          Boolean(selectedTripRow.latestArchive)
                        )
                      }
                      disabled={Boolean(busyMsg)}
                      className="w-full py-2.5 px-4 rounded-xl bg-[#0F5B44] hover:bg-[#0B3528] disabled:opacity-50 text-white text-xs font-black flex items-center justify-center gap-2 cursor-pointer shadow-xs"
                    >
                      {busyMsg ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Package className="w-4 h-4" />
                      )}
                      <span>
                        {selectedTripRow.latestArchive
                          ? 'Create New Archive Version'
                          : 'Create & Save Archive'}
                      </span>
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: ARCHIVE HISTORY */}
        {subTab === 'history' && (
          <div className="space-y-2.5">
            {archives.length === 0 ? (
              <p className="text-xs text-gray-500 py-6 text-center">No trip archives created yet.</p>
            ) : (
              archives.map((arch) => (
                <div key={arch.id} className="rounded-xl bg-[#FAF8F2] border border-[#E6E2D6] p-3 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-black text-[#0B3528] truncate">
                        {arch.tripName} • v{arch.archiveVersion}
                      </p>
                      <p className="text-[10px] text-gray-500">
                        {new Date(arch.createdAt).toLocaleString()} • {formatStorageBytes(arch.archiveSize)}
                      </p>
                    </div>
                    {renderStatusPill(arch)}
                  </div>

                  <div className="flex flex-wrap gap-1.5 text-[9.5px] font-bold">
                    <span className={`px-2 py-0.5 rounded-full border ${arch.supabaseVerified ? 'bg-emerald-50 text-emerald-800 border-emerald-200' : 'bg-amber-50 text-amber-800 border-amber-200'}`}>
                      Supabase: {arch.supabaseVerified ? 'Verified ✓' : 'Pending'}
                    </span>
                    <span className={`px-2 py-0.5 rounded-full border ${arch.driveVerified ? 'bg-emerald-50 text-emerald-800 border-emerald-200' : 'bg-amber-50 text-amber-800 border-amber-200'}`}>
                      Drive: {arch.driveVerified ? 'Verified ✓' : 'Pending'}
                    </span>
                    <span className="px-2 py-0.5 rounded-full border bg-white text-gray-700 border-[#E6E2D6]">
                      SHA-256: {arch.checksumSha256 ? `${arch.checksumSha256.slice(0, 10)}…` : '—'}
                    </span>
                  </div>

                  {expandedArchiveId === arch.id && (
                    <div className="rounded-lg bg-white border border-[#E6E2D6] p-2 text-[9.5px] text-gray-700 space-y-0.5 break-all">
                      <p><strong>Filename:</strong> {arch.archiveFilename}</p>
                      <p><strong>Format:</strong> {arch.archiveFormat === 'media_included' ? 'Media Included' : 'Manifest + Documents'}</p>
                      <p><strong>Supabase Path:</strong> {arch.supabaseStoragePath || '—'}</p>
                      <p><strong>Drive File ID:</strong> {arch.driveFileId || '—'}</p>
                      {arch.lastError && <p className="text-rose-700"><strong>Last Error:</strong> {arch.lastError}</p>}
                    </div>
                  )}

                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => setExpandedArchiveId((p) => (p === arch.id ? null : arch.id))}
                      className="px-2.5 py-1 rounded-full border border-[#E6E2D6] bg-white text-[10px] font-bold text-[#0B3528] inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Eye className="w-3 h-3" />
                      <span>{expandedArchiveId === arch.id ? 'Hide' : 'Details'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDownloadArchive(arch)}
                      disabled={Boolean(busyMsg)}
                      className="px-2.5 py-1 rounded-full border border-[#E6E2D6] bg-white text-[10px] font-bold text-[#0B3528] inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Download className="w-3 h-3" />
                      <span>Download ZIP</span>
                    </button>
                    {arch.driveFileId && (
                      <a
                        href={`https://drive.google.com/file/d/${encodeURIComponent(arch.driveFileId)}/view`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-2.5 py-1 rounded-full border border-[#E6E2D6] bg-white text-[10px] font-bold text-[#0F5B44] inline-flex items-center gap-1"
                      >
                        <ExternalLink className="w-3 h-3" />
                        <span>Drive</span>
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => handleInspectForRestore(arch)}
                      disabled={Boolean(busyMsg)}
                      className="px-2.5 py-1 rounded-full bg-[#0F5B44] text-white text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Restore</span>
                    </button>
                    {(!arch.supabaseVerified || !arch.driveVerified) && (
                      <button
                        type="button"
                        onClick={() => handleCreateArchive(arch.tripId, false)}
                        disabled={Boolean(busyMsg)}
                        className="px-2.5 py-1 rounded-full bg-amber-600 text-white text-[10px] font-bold cursor-pointer"
                      >
                        Retry Failed
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleCreateArchive(arch.tripId, true)}
                      disabled={Boolean(busyMsg)}
                      className="px-2.5 py-1 rounded-full border border-[#0F5B44] text-[#0F5B44] bg-white text-[10px] font-bold cursor-pointer"
                    >
                      New Version
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {/* TAB 3: RESTORE TRIP */}
        {subTab === 'restore' && (
          <div className="space-y-3">
            <div>
              <label className="block text-[10.5px] font-black text-[#0B3528] mb-1">
                Select a Verified Archive to Restore
              </label>
              <div className="flex gap-2">
                <select
                  value={restoreTargetArchiveId}
                  onChange={(e) => setRestoreTargetArchiveId(e.target.value)}
                  className="flex-1 rounded-xl border border-[#E6E2D6] bg-[#FAF8F2] px-2.5 py-1.5 text-[11px] font-bold text-[#0B3528]"
                >
                  <option value="">Choose an archive...</option>
                  {archives.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.tripName} (v{a.archiveVersion} • {formatStorageBytes(a.archiveSize)})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!restoreTargetArchiveId || Boolean(busyMsg)}
                  onClick={() => {
                    const arch = archives.find((a) => a.id === restoreTargetArchiveId);
                    if (arch) handleInspectForRestore(arch);
                  }}
                  className="px-3 py-1.5 rounded-xl bg-[#0F5B44] text-white text-[10.5px] font-bold disabled:opacity-40 cursor-pointer"
                >
                  Verify &amp; Preview
                </button>
              </div>
            </div>

            {restoreSuccessMsg && (
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-[10.5px] text-emerald-900 font-bold">
                {restoreSuccessMsg}
              </div>
            )}

            {restorePreview && (
              <div className="rounded-xl bg-[#FAF8F2] border border-[#E6E2D6] p-3 space-y-2 text-[10.5px]">
                <div className="flex items-center justify-between">
                  <span className="font-black text-[#0B3528] flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-emerald-700" />
                    <span>ZIP, Checksum &amp; Manifest Verified</span>
                  </span>
                  <span className="text-[9.5px] font-bold text-gray-500">
                    v{restorePreview.manifest.archiveVersion}
                  </span>
                </div>
                <p className="text-gray-700">
                  Contains: {restorePreview.manifest.counts.days} days, {restorePreview.manifest.counts.items} activities,{' '}
                  {restorePreview.manifest.counts.documents} documents, {restorePreview.manifest.counts.photos} photos,{' '}
                  {restorePreview.manifest.counts.videos} videos.
                </p>
                {restorePreview.missingMediaCount > 0 && (
                  <p className="text-amber-800 font-semibold">
                    Note: {restorePreview.missingMediaCount} referenced Drive media item(s) could not be verified.
                  </p>
                )}

                {restorePreview.existingTrip && (
                  <label className="flex items-start gap-2 text-[10px] text-amber-900 bg-amber-50 border border-amber-200 rounded-lg p-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={restoreConfirmExisting}
                      onChange={(e) => setRestoreConfirmExisting(e.target.checked)}
                      className="mt-0.5"
                    />
                    <span>I confirm merging into the existing trip (otherwise restore as a new trip).</span>
                  </label>
                )}

                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => handleExecuteRestore('new')}
                    disabled={Boolean(busyMsg)}
                    className="flex-1 py-2 px-3 rounded-xl bg-[#0F5B44] text-white text-[11px] font-black cursor-pointer"
                  >
                    Restore as New Trip (Safe)
                  </button>
                  {restorePreview.existingTrip && (
                    <button
                      type="button"
                      onClick={() => handleExecuteRestore('merge')}
                      disabled={!restoreConfirmExisting || Boolean(busyMsg)}
                      className="py-2 px-3 rounded-xl border border-amber-600 text-amber-800 bg-white text-[11px] font-black disabled:opacity-40 cursor-pointer"
                    >
                      Merge Existing
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* HOW IT WORKS 4-STEP CARD WITH ARROWS */}
      {showHowItWorks && (
        <div className="bg-white rounded-2xl p-3.5 border border-[#E6E2D6] shadow-xs space-y-2.5">
          <p className="text-xs font-black text-[#0B3528] flex items-center gap-1.5">
            <Info className="w-3.5 h-3.5 text-amber-600" />
            <span>How It Works</span>
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-[1fr_auto_1fr_auto_1fr_auto_1fr] items-center gap-2 text-center text-[9.5px]">
            <div className="rounded-xl bg-[#FAF8F2] border border-[#E6E2D6] p-2.5 space-y-1">
              <ClipboardList className="w-5 h-5 text-emerald-700 mx-auto" />
              <p className="font-black text-[#0B3528]">1. Select Trip</p>
              <p className="text-[9px] text-gray-500">Choose a trip from your list</p>
            </div>
            <ArrowRight className="w-4 h-4 text-gray-300 hidden sm:block" />
            <div className="rounded-xl bg-[#FAF8F2] border border-[#E6E2D6] p-2.5 space-y-1">
              <FileArchive className="w-5 h-5 text-amber-600 mx-auto" />
              <p className="font-black text-[#0B3528]">2. Generate ZIP</p>
              <p className="text-[9px] text-gray-500">All trip data is compiled and compressed</p>
            </div>
            <ArrowRight className="w-4 h-4 text-gray-300 hidden sm:block" />
            <div className="rounded-xl bg-[#FAF8F2] border border-[#E6E2D6] p-2.5 space-y-1">
              <Database className="w-5 h-5 text-sky-700 mx-auto" />
              <p className="font-black text-[#0B3528]">3. Save to Both</p>
              <p className="text-[9px] text-gray-500">Saved to Supabase and Google Drive</p>
            </div>
            <ArrowRight className="w-4 h-4 text-gray-300 hidden sm:block" />
            <div className="rounded-xl bg-[#FAF8F2] border border-[#E6E2D6] p-2.5 space-y-1">
              <ShieldCheck className="w-5 h-5 text-emerald-700 mx-auto" />
              <p className="font-black text-[#0B3528]">4. Ready to Restore</p>
              <p className="text-[9px] text-gray-500">Use it anytime to recover your trip</p>
            </div>
          </div>
        </div>
      )}

      {/* LAST ARCHIVE FOOTER */}
      {lastArchive && (
        <div className="bg-white rounded-2xl px-3.5 py-2.5 border border-[#E6E2D6] shadow-xs flex flex-wrap items-center justify-between gap-2 text-[10.5px]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-7 h-7 rounded-full bg-emerald-50 border border-emerald-200 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-black text-[#0B3528]">Last Archive</p>
              <p className="text-[9.5px] text-gray-500 truncate">
                {lastArchive.tripName} • v{lastArchive.archiveVersion} •{' '}
                {new Date(lastArchive.createdAt).toLocaleDateString()}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 text-[9.5px] font-bold flex-wrap">
            <span className={`px-2 py-0.5 rounded-lg border ${lastArchive.supabaseVerified ? 'bg-emerald-50 text-emerald-800 border-emerald-200' : 'bg-amber-50 text-amber-800 border-amber-200'}`}>
              Supabase {lastArchive.supabaseVerified ? '✓' : '…'}
            </span>
            <span className={`px-2 py-0.5 rounded-lg border ${lastArchive.driveVerified ? 'bg-emerald-50 text-emerald-800 border-emerald-200' : 'bg-amber-50 text-amber-800 border-amber-200'}`}>
              Drive {lastArchive.driveVerified ? '✓' : '…'}
            </span>
            <span className="text-gray-700 font-black tabular-nums px-1">
              {formatStorageBytes(lastArchive.archiveSize)}
            </span>
            <button
              type="button"
              onClick={() => {
                setSubTab('history');
                setExpandedArchiveId(lastArchive.id);
              }}
              className="px-2.5 py-1 rounded-lg border border-[#E6E2D6] bg-white hover:bg-[#FAF8F2] text-[#0B3528] font-black inline-flex items-center gap-1 cursor-pointer"
            >
              <span>View</span>
              <ExternalLink className="w-3 h-3" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
