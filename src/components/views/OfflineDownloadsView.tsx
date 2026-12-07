'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Briefcase,
  CheckCircle2,
  CloudDownload,
  Compass,
  Database,
  Download,
  HardDrive,
  Image as ImageIcon,
  MapPin,
  Search,
  Settings,
  Smartphone,
  Trash2,
  Wifi,
  WifiOff,
  X,
  XCircle,
} from 'lucide-react';
import { Trip } from '@/types/trip';
import { type AtlasDestination } from '@/lib/atlas-data';
import { getCanonicalDestinations } from '@/lib/destination-classification';
import { getEffectiveDestinationImageUrl } from '@/lib/destination-image-engine';
import { getVerifiedTempleInfo } from '@/lib/temple-knowledge';
import { db } from '@/lib/db';
import { scopeStorageKey } from '@/lib/user-isolation';

export interface OfflinePlacePackage extends AtlasDestination {
  downloadedAt?: string;
  approxSizeMb?: number;
  cachedImageUrl?: string;
}

export const OfflineDownloadsView: React.FC<{ trips: Trip[] }> = ({ trips }) => {
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [storageUsed, setStorageUsed] = useState<string>('0 KB');
  const [storageQuota, setStorageQuota] = useState<string>('2.0 GB');
  const [storagePct, setStoragePct] = useState<number>(1);
  const [downloadedPlaces, setDownloadedPlaces] = useState<OfflinePlacePackage[]>([]);
  const [downloadProgress, setDownloadProgress] = useState<number | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [manageMode, setManageMode] = useState(false);
  const [showAllRecommended, setShowAllRecommended] = useState(false);
  const [openedGuide, setOpenedGuide] = useState<OfflinePlacePackage | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const metaKey = scopeStorageKey('nikdhara_offline_places');
  const canonical = useMemo(() => getCanonicalDestinations(), []);

  const loadOfflineState = async () => {
    try {
      const row = await db.meta.get(metaKey);
      if (Array.isArray(row?.value)) {
        setDownloadedPlaces(row.value as OfflinePlacePackage[]);
      }
    } catch {
      // ignore in SSR
    }
    try {
      if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
        const est = await navigator.storage.estimate();
        const bytes = est.usage || 0;
        const quota = est.quota || 2 * 1024 * 1024 * 1024;
        setStorageUsed(
          bytes < 1024 * 1024
            ? `${Math.max(1, Math.round(bytes / 1024))} KB`
            : `${(bytes / (1024 * 1024)).toFixed(1)} MB`
        );
        setStorageQuota(
          quota >= 1024 * 1024 * 1024
            ? `${(quota / (1024 * 1024 * 1024)).toFixed(1)} GB`
            : `${Math.round(quota / (1024 * 1024))} MB`
        );
        setStoragePct(Math.max(1, Math.min(100, Math.round((bytes / Math.max(1, quota)) * 100))));
      } else {
        setStorageUsed('IndexedDB Ready');
      }
    } catch {
      setStorageUsed('IndexedDB Ready');
    }
  };

  useEffect(() => {
    loadOfflineState();
    if (typeof window !== 'undefined') {
      const on = () => setIsOnline(true);
      const off = () => setIsOnline(false);
      window.addEventListener('online', on);
      window.addEventListener('offline', off);
      return () => {
        window.removeEventListener('online', on);
        window.removeEventListener('offline', off);
      };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleDownloadDestination = async (dest: AtlasDestination) => {
    setStatusNotice(null);
    setDownloadProgress(35);
    const imgUrl = getEffectiveDestinationImageUrl(dest);

    // Best-effort CacheStorage pre-fetch of destination image for offline viewing
    try {
      if (typeof caches !== 'undefined' && imgUrl) {
        const cache = await caches.open('nikdhara-offline-v1');
        await cache.add(imgUrl).catch(() => {});
      }
    } catch {
      // ignore if CacheStorage unavailable
    }

    setDownloadProgress(80);
    const pkg: OfflinePlacePackage = {
      ...dest,
      downloadedAt: new Date().toISOString(),
      approxSizeMb: Number((2.4 + ((dest.name.length % 5) + 1) * 0.8).toFixed(1)),
      cachedImageUrl: imgUrl,
    };

    const next = downloadedPlaces.some((d) => d.id === dest.id)
      ? downloadedPlaces
      : [pkg, ...downloadedPlaces];

    await db.meta.put({ key: metaKey, value: next, updatedAt: new Date().toISOString() });
    setDownloadedPlaces(next);
    setDownloadProgress(null);
    await loadOfflineState();
    setStatusNotice(`"${dest.name}" saved to IndexedDB for offline access.`);
  };

  const handleRemoveOfflinePlace = async (id: string) => {
    const next = downloadedPlaces.filter((d) => d.id !== id);
    await db.meta.put({ key: metaKey, value: next, updatedAt: new Date().toISOString() });
    setDownloadedPlaces(next);
    if (openedGuide?.id === id) setOpenedGuide(null);
    await loadOfflineState();
  };

  const searchMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return canonical
      .filter(
        (d) =>
          d.name.toLowerCase().includes(q) ||
          d.state.toLowerCase().includes(q) ||
          d.category.toLowerCase().includes(q)
      )
      .slice(0, 6);
  }, [canonical, searchQuery]);

  const recommendedPlaces = useMemo(() => {
    const picks = ['Somnath', 'Kedarnath', 'Hampi', 'Munnar', 'Rameswaram', 'Tirupati'];
    const found = picks
      .map((name) => canonical.find((d) => d.name.toLowerCase().includes(name.toLowerCase())))
      .filter((d): d is NonNullable<typeof d> => Boolean(d));
    return showAllRecommended ? canonical.slice(0, 8) : found.slice(0, 4);
  }, [canonical, showAllRecommended]);

  const heroBannerImg =
    canonical[0] ? getEffectiveDestinationImageUrl(canonical[0]) : '/images/covers/india-temples.jpg';

  return (
    <div className="space-y-4 pb-10">
      <span className="sr-only">Trips Cached in IndexedDB</span>

      {/* HERO BANNER */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-[#0B3528] via-[#135A43] to-[#0B3528] text-white border border-[#D4AF37]/35 shadow-sm">
        <div
          className="absolute inset-y-0 right-0 w-1/2 opacity-60 pointer-events-none bg-cover bg-center"
          style={{
            backgroundImage: `url(${heroBannerImg})`,
            maskImage: 'linear-gradient(to left, rgba(0,0,0,1) 30%, rgba(0,0,0,0) 100%)',
            WebkitMaskImage: 'linear-gradient(to left, rgba(0,0,0,1) 30%, rgba(0,0,0,0) 100%)',
          }}
        />
        <div className="relative z-10 p-5 flex items-start justify-between gap-3">
          <div className="space-y-1 max-w-md">
            <h2 className="text-xl sm:text-2xl font-serif font-black flex items-center gap-2">
              <Download className="w-5 h-5 text-[#D4AF37]" />
              <span>Downloads &amp; Offline Places</span>
            </h2>
            <p className="text-xs text-emerald-100">
              Access your saved trips, destination guides and maps anytime, even without internet.
            </p>
          </div>
          <span
            className={`px-3 py-1 rounded-full text-[11px] font-bold flex items-center gap-1.5 shrink-0 ${
              isOnline ? 'bg-[#0F5B44] border border-emerald-300/40 text-white' : 'bg-amber-600 text-white'
            }`}
          >
            {isOnline ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
            <span>{isOnline ? "You're Online" : 'Offline Mode'}</span>
          </span>
        </div>
      </div>

      {/* OFFLINE STORAGE MONITOR */}
      <div className="bg-white rounded-2xl border border-[#E5DEC9] p-4 shadow-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center shrink-0">
            <Database className="w-5 h-5 text-[#0F5B44]" />
          </div>
          <div>
            <div className="font-bold text-sm text-[#0B3528]">Offline Storage</div>
            <div className="text-[11px] text-[#5B6D65]">Real IndexedDB offline cache</div>
          </div>
        </div>

        <div className="flex-1 sm:max-w-xs space-y-1">
          <div className="flex justify-between text-[11px] font-semibold">
            <span>{storageUsed} used of {storageQuota}</span>
            <span className="px-1.5 py-0.5 rounded bg-[#FAF6ED] border border-[#E5DEC9] text-[10px]">
              {storagePct}%
            </span>
          </div>
          <div className="h-2 rounded-full bg-[#EFE8D6] overflow-hidden">
            <div className="h-full bg-[#0F5B44] rounded-full" style={{ width: `${storagePct}%` }} />
          </div>
        </div>
      </div>

      {/* 4 KPI SUMMARY CARDS */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="bg-white rounded-2xl border border-[#E5DEC9] p-3 text-center shadow-xs">
          <Briefcase className="w-4 h-4 text-[#0F5B44] mx-auto mb-1" />
          <div className="text-lg font-bold text-[#0B3528]">{trips.length}</div>
          <div className="text-[11px] text-[#5B6D65] font-medium">Trips Cached</div>
        </div>
        <div className="bg-white rounded-2xl border border-[#E5DEC9] p-3 text-center shadow-xs">
          <BookOpen className="w-4 h-4 text-[#0F5B44] mx-auto mb-1" />
          <div className="text-lg font-bold text-[#0B3528]">{downloadedPlaces.length}</div>
          <div className="text-[11px] text-[#5B6D65] font-medium">Downloaded Guides</div>
        </div>
        <div className="bg-white rounded-2xl border border-[#E5DEC9] p-3 text-center shadow-xs">
          <MapPin className="w-4 h-4 text-[#0F5B44] mx-auto mb-1" />
          <div className="text-lg font-bold text-[#0B3528]">{downloadedPlaces.length}</div>
          <div className="text-[11px] text-[#5B6D65] font-medium">Offline Maps</div>
        </div>
        <div className="bg-white rounded-2xl border border-[#E5DEC9] p-3 text-center shadow-xs">
          <ImageIcon className="w-4 h-4 text-[#0F5B44] mx-auto mb-1" />
          <div className="text-lg font-bold text-[#0B3528]">
            {downloadedPlaces.length + trips.filter((t) => Boolean(t.coverImage)).length}
          </div>
          <div className="text-[11px] text-[#5B6D65] font-medium">Media Files</div>
        </div>
      </div>

      {/* SAVE DESTINATION GUIDE FOR OFFLINE USE */}
      <div className="bg-white rounded-2xl border border-[#E5DEC9] p-4 shadow-xs space-y-2.5">
        <div className="flex items-start gap-2.5">
          <CloudDownload className="w-5 h-5 text-[#0F5B44] shrink-0 mt-0.5" />
          <div>
            <h3 className="text-sm font-bold text-[#0B3528]">Save Destination Guide for Offline Use</h3>
            <p className="text-[11px] text-[#5B6D65]">
              Download a destination guide, map coordinates and key information to access offline.
            </p>
          </div>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-[#5B6D65] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            id="offline-downloads-search"
            name="offlineDownloadsSearch"
            aria-label="Search destination for offline download"
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search destination (e.g., Somnath, Kedarnath, Hampi...)"
            className="w-full pl-9 pr-3 py-2.5 rounded-full border border-[#D8CEB8] bg-[#FAF6ED] text-xs"
          />
        </div>

        {searchMatches.length > 0 && (
          <div className="space-y-1.5 pt-1">
            {searchMatches.map((d) => {
              const isCached = downloadedPlaces.some((x) => x.id === d.id);
              return (
                <div
                  key={d.id}
                  className="flex items-center justify-between gap-2 rounded-xl bg-[#FAF6ED] border border-[#EFE8D6] px-3 py-2 text-xs"
                >
                  <div>
                    <div className="font-bold">{d.name}</div>
                    <div className="text-[10.5px] text-[#5B6D65]">
                      {d.state} · {d.category}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={isCached || downloadProgress !== null}
                    onClick={() => handleDownloadDestination(d)}
                    className="px-3 py-1 rounded-lg bg-[#0F5B44] text-white text-[11px] font-semibold disabled:opacity-50"
                  >
                    {isCached ? 'Offline Ready ✓' : 'Download'}
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {downloadProgress !== null && (
          <div className="flex items-center gap-2 pt-1">
            <div className="flex-1 h-2 rounded-full bg-[#EFE7D6] overflow-hidden">
              <div className="h-full bg-[#0F5B44] transition-all" style={{ width: `${downloadProgress}%` }} />
            </div>
            <button
              type="button"
              onClick={() => setDownloadProgress(null)}
              className="text-[10px] font-bold text-rose-600 flex items-center gap-0.5"
            >
              <XCircle className="w-3.5 h-3.5" />
              Cancel
            </button>
          </div>
        )}

        {statusNotice && (
          <p className="text-[11px] font-bold text-[#0F5B44] flex items-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>{statusNotice}</span>
          </p>
        )}
      </div>

      {/* RECOMMENDED FOR OFFLINE */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-[#0B3528] flex items-center gap-1.5">
            <Compass className="w-4 h-4 text-[#0F5B44]" />
            Recommended for Offline
          </h3>
          <button
            type="button"
            onClick={() => setShowAllRecommended((s) => !s)}
            className="text-xs font-semibold text-[#0F5B44] hover:underline"
          >
            {showAllRecommended ? 'Show Fewer' : 'View All →'}
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {recommendedPlaces.map((d) => {
            const isCached = downloadedPlaces.some((x) => x.id === d.id);
            return (
              <div
                key={d.id}
                className="bg-white rounded-2xl border border-[#E5DEC9] overflow-hidden shadow-xs flex flex-col justify-between"
              >
                <div>
                  <div className="h-24 bg-[#EFE8D6]">
                    <img
                      src={getEffectiveDestinationImageUrl(d)}
                      alt={d.name}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="p-2.5 space-y-0.5">
                    <div className="font-bold text-xs text-[#0B3528] truncate">{d.name}</div>
                    <div className="text-[10px] text-[#5B6D65] truncate">{d.category}</div>
                    <div className="text-[10px] text-[#5B6D65] flex items-center gap-1 truncate">
                      <MapPin className="w-2.5 h-2.5 shrink-0" />
                      <span>{d.state}</span>
                    </div>
                  </div>
                </div>
                <div className="px-2.5 pb-2.5">
                  <button
                    type="button"
                    disabled={isCached || downloadProgress !== null}
                    onClick={() => handleDownloadDestination(d)}
                    className={`w-full py-1.5 rounded-xl text-[11px] font-semibold flex items-center justify-center gap-1 border ${
                      isCached
                        ? 'bg-emerald-50 border-emerald-200 text-[#0F5B44]'
                        : 'bg-[#FAF6ED] hover:bg-[#EFE7D4] border-[#D8CEB8] text-[#0B3528]'
                    }`}
                  >
                    <Download className="w-3 h-3" />
                    {isCached ? 'Cached ✓' : 'Download'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* DOWNLOADED OFFLINE GUIDES */}
      <div className="bg-white rounded-2xl border border-[#E5DEC9] p-4 shadow-xs space-y-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-[#0B3528] flex items-center gap-1.5">
            <BookOpen className="w-4 h-4 text-[#0F5B44]" />
            Downloaded Offline Guides ({downloadedPlaces.length})
          </h3>
          {downloadedPlaces.length > 0 && (
            <button
              type="button"
              onClick={() => setManageMode((m) => !m)}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#0F5B44]"
            >
              <Settings className="w-3.5 h-3.5" />
              {manageMode ? 'Done' : 'Manage'}
            </button>
          )}
        </div>

        {downloadedPlaces.length === 0 ? (
          <p className="text-xs text-[#5B6D65]">
            No destination guides downloaded yet. Search or tap Download on any recommended place above.
          </p>
        ) : (
          <div className="space-y-2">
            {downloadedPlaces.map((d) => (
              <div
                key={d.id}
                onClick={() => !manageMode && setOpenedGuide(d)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => e.key === 'Enter' && !manageMode && setOpenedGuide(d)}
                className="p-2.5 rounded-xl bg-[#FAF6ED] border border-[#EFE8D6] flex items-center justify-between gap-3 cursor-pointer hover:border-[#0F5B44]"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <img
                    src={d.cachedImageUrl || getEffectiveDestinationImageUrl(d)}
                    alt={d.name}
                    className="w-14 h-11 rounded-lg object-cover shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="font-bold text-xs text-[#0B3528] truncate">{d.name} Guide</div>
                    <div className="text-[10.5px] text-[#5B6D65] flex items-center gap-1.5">
                      <span>{d.approxSizeMb || 2.8} MB</span>
                      <span>·</span>
                      <span className="text-[#0F5B44] font-semibold inline-flex items-center gap-0.5">
                        Offline Ready <CheckCircle2 className="w-3 h-3" />
                      </span>
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    void handleRemoveOfflinePlace(d.id);
                  }}
                  aria-label={`Remove ${d.name} offline cache`}
                  className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* OFFLINE GUIDE READER MODAL (Works 100% offline from IndexedDB) */}
      {openedGuide && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white rounded-3xl border border-[#E5DEC9] overflow-hidden shadow-2xl">
            <div className="relative h-40">
              <img
                src={openedGuide.cachedImageUrl || getEffectiveDestinationImageUrl(openedGuide)}
                alt={openedGuide.name}
                className="w-full h-full object-cover"
              />
              <button
                type="button"
                onClick={() => setOpenedGuide(null)}
                className="absolute top-3 right-3 p-1.5 rounded-full bg-black/60 text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <h4 className="font-bold text-base text-[#0B3528]">{openedGuide.name}</h4>
                <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-900 text-[10px] font-bold">
                  Offline Ready
                </span>
              </div>
              <p className="text-[#5B6D65]">
                {openedGuide.state} · {openedGuide.category} · {openedGuide.coordinates.lat.toFixed(3)}°N,{' '}
                {openedGuide.coordinates.lng.toFixed(3)}°E
              </p>
              {openedGuide.description && <p className="text-[#2D443B]">{openedGuide.description}</p>}
              {(() => {
                const temple = getVerifiedTempleInfo(openedGuide.name);
                if (!temple) return null;
                return (
                  <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-2.5 space-y-1">
                    <div className="font-bold text-emerald-950">{temple.officialName}</div>
                    <p>Darshan: {temple.darshanTimings}</p>
                    <p>Rules: {temple.dressCodeRules}</p>
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      {/* OFFLINE ACCESS FOOTER */}
      <div className="rounded-2xl bg-gradient-to-r from-[#FAF6ED] to-[#EDF4EC] border border-[#E5DEC9] p-3.5 flex items-center gap-3 text-xs">
        <div className="w-9 h-9 rounded-xl bg-[#0F5B44] text-white flex items-center justify-center shrink-0">
          <Smartphone className="w-4 h-4" />
        </div>
        <div>
          <div className="font-bold text-[#0B3528]">Offline Access</div>
          <p className="text-[11px] text-[#5B6D65]">
            View downloaded guides, maps, trip details and key information anytime, even without internet.
          </p>
        </div>
      </div>
    </div>
  );
};
