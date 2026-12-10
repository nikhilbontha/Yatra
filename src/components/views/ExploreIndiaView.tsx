'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Bookmark, Camera, CheckCircle2, Compass, MapPin, Plus, Search, Sparkles, X } from 'lucide-react';
import { AtlasDestination, INDIAN_STATES } from '@/lib/atlas-data';
import {
  getCanonicalMeta,
  getCategoryFallbackImage,
  getExploreBharatDestinations,
  getPilgrimageDestinations,
  getRepresentativeCategoryPhoto,
  resolveCanonicalDestinationId,
} from '@/lib/destination-classification';
import {
  discoverDestinationImage,
  getEffectiveDestinationImageRecord,
  restoreAutomaticDestinationImage,
} from '@/lib/destination-image-engine';
import { CoverImagePickerModal } from '@/components/modals/CoverImagePickerModal';
import { VERIFIED_TEMPLE_DATABASE } from '@/lib/temple-knowledge';
import { CATEGORIES_REGISTRY, matchesCategory } from '@/data/categories-registry';
import { getActiveQuestionnaireSync } from '@/lib/auth';
import { scopeStorageKey } from '@/lib/user-isolation';
import { paginateSlice } from '@/lib/scale-perf';

export interface UserDestinationMarks {
  visitedIds: string[];
  wishlistIds: string[];
}

export function loadUserDestinationMarks(): UserDestinationMarks {
  if (typeof window === 'undefined') return { visitedIds: [], wishlistIds: [] };
  try {
    const raw = localStorage.getItem(scopeStorageKey('nikdhara_atlas_marks'));
    if (raw) {
      const parsed = JSON.parse(raw) as UserDestinationMarks;
      return {
        visitedIds: Array.from(new Set((parsed.visitedIds || []).map(resolveCanonicalDestinationId))),
        wishlistIds: Array.from(new Set((parsed.wishlistIds || []).map(resolveCanonicalDestinationId))),
      };
    }
  } catch {}
  return { visitedIds: [], wishlistIds: [] };
}

export function saveUserDestinationMarks(marks: UserDestinationMarks): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(scopeStorageKey('nikdhara_atlas_marks'), JSON.stringify(marks));
  } catch {}
}

interface ExploreIndiaViewProps {
  onSelectForMap?: (dest: AtlasDestination) => void;
  onPlanTripForDestination?: (dest: AtlasDestination) => void;
  initialCategory?: string;
  initialDestination?: AtlasDestination | null;
  pilgrimageMode?: boolean;
}

export function isPilgrimageDestination(d: AtlasDestination): boolean {
  const cls = getCanonicalMeta(d).classification;
  return cls === 'pilgrimage' || cls === 'both';
}

const PILGRIMAGE_CIRCUIT_PILLS = [
  { id: 'all', label: 'All Sacred Places' },
  { id: 'tradition:Hindu', label: 'Hindu & Temples' },
  { id: 'jyotirlinga', label: 'Jyotirlingas' },
  { id: 'char dham', label: 'Char Dham' },
  { id: 'tradition:Buddhist', label: 'Buddhist' },
  { id: 'tradition:Sikh', label: 'Sikh' },
  { id: 'tradition:Christian', label: 'Christian' },
  { id: 'tradition:Islamic', label: 'Islamic' },
  { id: 'tradition:Jain', label: 'Jain' },
  { id: 'ghat', label: 'Ghats & Ashrams' },
];

export const ExploreIndiaView: React.FC<ExploreIndiaViewProps> = ({
  onSelectForMap,
  onPlanTripForDestination,
  initialCategory = 'all',
  initialDestination = null,
  pilgrimageMode = false,
}) => {
  const questionnaire = getActiveQuestionnaireSync();
  const [search, setSearch] = useState('');
  const [selectedState, setSelectedState] = useState<string>('All');
  const [selectedCategory, setSelectedCategory] = useState<string>(initialCategory);
  const [marks, setMarks] = useState<UserDestinationMarks>(() => loadUserDestinationMarks());
  const [page, setPage] = useState(1);
  const [pilgrimageCircuit, setPilgrimageCircuit] = useState<string>('all');
  const [detailDest, setDetailDest] = useState<AtlasDestination | null>(initialDestination);
  const [imagePickerOpen, setImagePickerOpen] = useState(false);
  const [imageVersion, setImageVersion] = useState(0);
  const attemptedDiscoveryIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!detailDest) return;
    let cancelled = false;
    discoverDestinationImage(detailDest).then((rec) => {
      if (!cancelled && rec) setImageVersion((v) => v + 1);
    });
    return () => {
      cancelled = true;
    };
  }, [detailDest]);

  useEffect(() => {
    setSelectedCategory(initialCategory);
    setPage(1);
  }, [initialCategory]);

  useEffect(() => {
    if (initialDestination) {
      setDetailDest(initialDestination);
    }
  }, [initialDestination]);

  const toggleMark = (id: string, kind: 'visited' | 'wishlist') => {
    setMarks((prev) => {
      const list = kind === 'visited' ? prev.visitedIds : prev.wishlistIds;
      const nextList = list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
      const next: UserDestinationMarks =
        kind === 'visited'
          ? { ...prev, visitedIds: nextList }
          : { ...prev, wishlistIds: nextList };
      saveUserDestinationMarks(next);
      return next;
    });
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const userInterests = questionnaire?.interests || [];
    const userStates = questionnaire?.preferredStates || [];

    const sourcePool = pilgrimageMode
      ? getPilgrimageDestinations()
      : getExploreBharatDestinations();

    const matches = sourcePool.filter((d) => {
      if (pilgrimageMode && pilgrimageCircuit !== 'all') {
        if (pilgrimageCircuit.startsWith('tradition:')) {
          const targetTradition = pilgrimageCircuit.slice('tradition:'.length);
          if (d.canonicalMeta.tradition !== targetTradition) return false;
        } else {
          const fullLow = `${d.category || ''} ${(d.categories || []).join(' ')} ${d.name} ${d.summary || ''}`.toLowerCase();
          if (!fullLow.includes(pilgrimageCircuit)) return false;
        }
      }
      if (selectedState !== 'All' && d.state !== selectedState) return false;
      if (selectedCategory !== 'all' && !matchesCategory(d as any, selectedCategory)) return false;
      if (q) {
        const hit =
          d.name.toLowerCase().includes(q) ||
          d.state.toLowerCase().includes(q) ||
          (d.category || '').toLowerCase().includes(q) ||
          (d.summary || '').toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });

    // Prioritize destinations matching user's questionnaire without hiding any of India
    return [...matches].sort((a, b) => {
      const score = (d: AtlasDestination) => {
        let s = 0;
        if (userStates.includes(d.state)) s += 3;
        const catLow = (d.category || '').toLowerCase();
        for (const intr of userInterests) {
          if (catLow.includes(intr) || (intr === 'temples' && catLow.includes('temple'))) s += 2;
        }
        return s;
      };
      return score(b) - score(a);
    });
  }, [search, selectedState, selectedCategory, questionnaire, pilgrimageMode, pilgrimageCircuit]);

  const paged = paginateSlice(filtered, page, 18);
  const visibleIdsKey = paged.visible.map((d) => d.id).join('|');

  // Discover real original place images for visible cards that only have a category SVG fallback
  useEffect(() => {
    let cancelled = false;
    const pending = paged.visible.filter(
      (d) =>
        !attemptedDiscoveryIdsRef.current.has(d.id) &&
        getEffectiveDestinationImageRecord(d).verificationStatus === 'fallback'
    );
    if (pending.length === 0) return;

    for (const d of pending) {
      attemptedDiscoveryIdsRef.current.add(d.id);
    }

    const runBatch = async () => {
      let foundAny = false;
      const BATCH_SIZE = 4;
      for (let i = 0; i < pending.length; i += BATCH_SIZE) {
        if (cancelled) return;
        const slice = pending.slice(i, i + BATCH_SIZE);
        const results = await Promise.allSettled(
          slice.map((dest) => discoverDestinationImage(dest))
        );
        if (cancelled) return;
        if (results.some((r) => r.status === 'fulfilled' && r.value !== null)) {
          foundAny = true;
        }
      }
      if (!cancelled && foundAny) {
        setImageVersion((v) => v + 1);
      }
    };

    runBatch();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visibleIdsKey]);

  void imageVersion;

  return (
    <div className="space-y-3.5">
      {pilgrimageMode ? (
        <div className="relative rounded-3xl overflow-hidden bg-[#0B3528] text-white border border-[#D4AF37]/40 shadow-sm">
          <img
            src="/images/about/hero-banner.jpg"
            alt="Sacred Bharat Pilgrimage"
            className="absolute inset-0 w-full h-full object-cover opacity-25 pointer-events-none"
          />
          <div className="relative z-10 p-4 sm:p-5 space-y-2.5 bg-gradient-to-br from-[#0B3528]/85 via-[#0F4C3A]/80 to-[#146B51]/85">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/15 text-[10px] font-black uppercase text-amber-200">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Sacred Bharat • {filtered.length} Pilgrimage Destinations</span>
            </div>
            <h3 className="text-lg sm:text-xl font-serif font-black leading-tight">
              Pilgrimage &amp; Spiritual Journeys
            </h3>
            <p className="text-[11.5px] sm:text-xs text-emerald-100/95 leading-relaxed">
              Verified temples, Jyotirlingas, Char Dham shrines, sacred ghats, and spiritual circuits across Bharat.
            </p>
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-1 pb-0.5">
              {PILGRIMAGE_CIRCUIT_PILLS.map((pill) => (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => {
                    setPilgrimageCircuit(pill.id);
                    setPage(1);
                  }}
                  className={`px-3 py-1.5 rounded-full text-[11px] font-bold whitespace-nowrap border transition-all cursor-pointer shrink-0 ${
                    pilgrimageCircuit === pill.id
                      ? 'bg-[#D4AF37] text-[#0B3528] border-[#D4AF37]'
                      : 'bg-white/10 text-white border-white/25 hover:bg-white/20'
                  }`}
                >
                  {pill.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <div className="relative rounded-3xl overflow-hidden bg-[#0B3528] text-white border border-[#D4AF37]/30 shadow-sm">
          <img
            src="/images/covers/india-himalayas.jpg"
            alt="Explore Bharat"
            className="absolute inset-0 w-full h-full object-cover opacity-25 pointer-events-none"
          />
          <div className="relative z-10 p-4 sm:p-5 space-y-2 bg-gradient-to-br from-[#0B3528]/85 via-[#0F4C3A]/80 to-[#146B51]/85">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/15 text-[10px] font-black uppercase text-amber-200">
              <Sparkles className="w-3.5 h-3.5" />
              <span>All-India Discovery • {INDIAN_STATES.length} States &amp; UTs</span>
            </div>
            <h3 className="text-lg sm:text-xl font-serif font-black leading-tight">
              Explore Every Corner of Bharat
            </h3>
            <p className="text-[11.5px] sm:text-xs text-emerald-100/95 leading-relaxed">
              Showing {filtered.length} verified destinations across all {INDIAN_STATES.length} States &amp; UTs (mountains, beaches, heritage, wildlife, forts &amp; waterfalls).
            </p>
          </div>
        </div>
      )}

      {/* Search & State Filter */}
      <div className="bg-white rounded-3xl p-4 border border-[#E6D9C2] shadow-xs space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <div className="relative sm:col-span-2">
            <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder={
                pilgrimageMode
                  ? 'Search temples, Jyotirlingas, Char Dham, ghats...'
                  : 'Search hill stations, beaches, forts, waterfalls, wildlife...'
              }
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-[#E6D9C2] text-xs"
            />
          </div>
          <select
            value={selectedState}
            onChange={(e) => {
              setSelectedState(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 rounded-xl border border-[#E6D9C2] text-xs font-bold text-[#0B3528] bg-[#FAF6ED]"
          >
            <option value="All">All States &amp; UTs ({INDIAN_STATES.length})</option>
            {INDIAN_STATES.map((st) => (
              <option key={st.id} value={st.name}>
                {st.name}
              </option>
            ))}
          </select>
        </div>

        {/* Category Pills */}
        {!pilgrimageMode && (
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
            {CATEGORIES_REGISTRY.filter(
              (c) =>
                !['jyotirlingas', 'char_dham', 'temples', 'pilgrimage', 'spiritual'].includes(
                  c.id.toLowerCase()
                )
            )
              .slice(0, 12)
              .map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    setSelectedCategory(cat.id);
                    setPage(1);
                  }}
                  className={`px-3 py-1 rounded-full text-[11px] font-bold whitespace-nowrap cursor-pointer ${
                    selectedCategory === cat.id
                      ? 'bg-[#0B3528] text-white'
                      : 'bg-[#FAF6ED] text-[#0B3528] border border-[#E6D9C2]'
                  }`}
                >
                  {cat.shortTitle}
                </button>
              ))}
          </div>
        )}
      </div>

      {/* Destination Cards (Mobile-First Visual Photo Cards) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
        {paged.visible.map((dest) => {
          const isVisited = marks.visitedIds.includes(dest.id);
          const isWish = marks.wishlistIds.includes(dest.id);
          const imgRec = getEffectiveDestinationImageRecord(dest);
          const isFallback = imgRec.verificationStatus === 'fallback';
          const cardPhotoUrl = isFallback
            ? getRepresentativeCategoryPhoto(dest.category, getCanonicalMeta(dest).classification)
            : imgRec.displayImageUrl;
          return (
            <div
              key={dest.id}
              className="bg-white rounded-3xl overflow-hidden border border-[#E6D9C2] shadow-xs flex flex-col justify-between"
            >
              <div>
                {/* Original Destination Image Header */}
                <div
                  onClick={() => setDetailDest(dest)}
                  className="relative h-44 sm:h-40 bg-[#0B3528] overflow-hidden cursor-pointer group"
                >
                  <img
                    src={cardPhotoUrl}
                    alt={dest.name}
                    loading="lazy"
                    decoding="async"
                    onError={(e) => {
                      const fb = getRepresentativeCategoryPhoto(
                        dest.category,
                        getCanonicalMeta(dest).classification
                      );
                      if (!e.currentTarget.src.endsWith(fb)) e.currentTarget.src = fb;
                    }}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-black/25 pointer-events-none" />

                  {/* Top-left State & Category Badge */}
                  <span className="absolute top-2.5 left-2.5 max-w-[68%] truncate px-2.5 py-1 rounded-full bg-[#0B3528]/80 backdrop-blur-xs text-[10px] font-black uppercase tracking-wide text-amber-200 border border-white/15">
                    {dest.state} • {dest.category}
                  </span>

                  {/* Top-right Visited & Wishlist Buttons */}
                  <div
                    className="absolute top-2.5 right-2.5 flex items-center gap-1"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() => toggleMark(dest.id, 'visited')}
                      title="Mark Visited"
                      aria-label={`Mark ${dest.name} visited`}
                      className={`p-1.5 rounded-full border shadow-xs cursor-pointer ${
                        isVisited
                          ? 'bg-emerald-600 text-white border-emerald-500'
                          : 'bg-white/90 text-gray-700 border-white/60 hover:bg-white'
                      }`}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleMark(dest.id, 'wishlist')}
                      title="Save to Wishlist"
                      aria-label={`Save ${dest.name} to wishlist`}
                      className={`p-1.5 rounded-full border shadow-xs cursor-pointer ${
                        isWish
                          ? 'bg-amber-500 text-white border-amber-400'
                          : 'bg-white/90 text-gray-700 border-white/60 hover:bg-white'
                      }`}
                    >
                      <Bookmark className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Bottom Title Overlay */}
                  <div className="absolute bottom-2.5 left-3 right-3 text-white pointer-events-none">
                    <h4 className="text-[15px] font-black leading-snug drop-shadow-xs line-clamp-1">
                      {dest.name}
                    </h4>
                    <div className="flex items-center justify-between gap-2 text-[10px] text-emerald-100/90 mt-0.5">
                      <span className="flex items-center gap-1 truncate">
                        <MapPin className="w-3 h-3 text-[#D4AF37] shrink-0" />
                        {dest.coordinates.lat.toFixed(2)}°N, {dest.coordinates.lng.toFixed(2)}°E
                      </span>
                      {isFallback && (
                        <span className="px-1.5 py-0.5 rounded bg-black/45 text-[9px] font-bold text-amber-100 shrink-0">
                          Representative
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Card Body */}
                <div className="p-3.5 space-y-1.5">
                  <p className="text-xs text-gray-600 line-clamp-2 leading-relaxed">
                    {dest.summary}
                  </p>
                  <div className="flex items-center justify-between text-[10.5px] text-[#0F5B44] font-semibold pt-0.5">
                    <span>Best time: {dest.bestSeason || dest.bestTimeToVisit || 'Year-round'}</span>
                  </div>
                </div>
              </div>

              {/* Compact 2-Column Mobile Action Bar */}
              <div
                className={`grid ${
                  onSelectForMap ? 'grid-cols-2 divide-x divide-[#E6D9C2]' : 'grid-cols-1'
                } border-t border-[#E6D9C2]`}
              >
                <button
                  type="button"
                  onClick={() => setDetailDest(dest)}
                  className="py-2.5 px-2 bg-white hover:bg-[#FAF6ED] text-[11px] font-black text-[#0F5B44] flex items-center justify-center gap-1 cursor-pointer"
                >
                  <span>View Destination Details</span>
                </button>
                {onSelectForMap && (
                  <button
                    type="button"
                    onClick={() => onSelectForMap(dest)}
                    className="py-2.5 px-2 bg-[#FAF6ED] hover:bg-[#F3EAD8] text-[11px] font-black text-[#0B3528] flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Compass className="w-3.5 h-3.5 shrink-0" />
                    <span>3D India Map</span>
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {paged.hasMore && (
        <div className="flex justify-center">
          <button
            type="button"
            onClick={() => setPage((p) => p + 1)}
            className="px-5 py-2 rounded-2xl bg-white border border-[#E6D9C2] text-xs font-black text-[#0B3528]"
          >
            Load More ({paged.visible.length} of {paged.total})
          </button>
        </div>
      )}

      {/* Verified Destination Detail Modal */}
      {detailDest && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-3 sm:p-5">
          <div className="w-full max-w-lg max-h-[88vh] bg-[#FFFBF2] rounded-3xl border border-[#d4a359]/70 shadow-2xl overflow-hidden flex flex-col">
            <div className="relative h-44 shrink-0 bg-[#0B3528]">
              {(() => {
                void imageVersion;
                const imgRec = getEffectiveDestinationImageRecord(detailDest);
                const detailUrl =
                  imgRec.verificationStatus === 'fallback'
                    ? getRepresentativeCategoryPhoto(
                        detailDest.category,
                        getCanonicalMeta(detailDest).classification
                      )
                    : imgRec.displayImageUrl;
                return (
                  <>
                    <img
                      src={detailUrl}
                      alt={detailDest.name}
                      onError={(e) => {
                        const fb = getRepresentativeCategoryPhoto(
                          detailDest.category,
                          getCanonicalMeta(detailDest).classification
                        );
                        if (!e.currentTarget.src.endsWith(fb)) e.currentTarget.src = fb;
                      }}
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent" />
                    <button
                      type="button"
                      onClick={() => setImagePickerOpen(true)}
                      className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-white/90 hover:bg-white text-[#0B3528] text-[10.5px] font-bold flex items-center gap-1 shadow-md cursor-pointer"
                    >
                      <Camera className="w-3 h-3" />
                      <span>Change Image</span>
                    </button>
                  </>
                );
              })()}
              <button
                type="button"
                onClick={() => setDetailDest(null)}
                aria-label="Close Destination Details"
                className="absolute top-3 right-3 w-8 h-8 rounded-full bg-white/90 text-[#0B3528] flex items-center justify-center shadow-md cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
              <div className="absolute bottom-3 left-4 right-4 text-white">
                <span className="text-[10px] font-black uppercase tracking-wider text-amber-200">
                  {detailDest.state} • {detailDest.category}
                </span>
                <h3 className="text-lg font-serif font-black leading-tight">{detailDest.name}</h3>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3 text-xs text-[#192722]">
              <div className="p-3 rounded-2xl bg-[#FAF6ED]/80 border border-[#E6D9C2] space-y-1.5">
                <p className="text-[10px] font-black uppercase tracking-wider text-[#0F5B44]">
                  Overview & Cultural Significance
                </p>
                <p className="leading-relaxed text-[#2c3d37]">
                  {detailDest.description || detailDest.summary}
                </p>
                {detailDest.whyVisit && (
                  <p className="text-[11px] text-[#556960] pt-1 border-t border-[#E6D9C2]/70">
                    <strong>Why Visit:</strong> {detailDest.whyVisit}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="p-2.5 rounded-xl bg-[#FAF6ED] border border-[#E6D9C2]">
                  <span className="text-[10px] font-bold text-gray-500 uppercase block">Coordinates</span>
                  <span className="font-bold text-[#0B3528]">
                    {detailDest.coordinates.lat.toFixed(4)}°N, {detailDest.coordinates.lng.toFixed(4)}°E
                  </span>
                </div>
                <div className="p-2.5 rounded-xl bg-[#FAF6ED] border border-[#E6D9C2]">
                  <span className="text-[10px] font-bold text-gray-500 uppercase block">Best Season</span>
                  <span className="font-bold text-[#0B3528]">
                    {detailDest.bestSeason || detailDest.bestTimeToVisit || 'Unavailable — check local weather'}
                  </span>
                </div>
                <div className="p-2.5 rounded-xl bg-[#FAF6ED] border border-[#E6D9C2]">
                  <span className="text-[10px] font-bold text-gray-500 uppercase block">Region / State</span>
                  <span className="font-bold text-[#0B3528]">
                    {detailDest.state}{detailDest.district ? ` (${detailDest.district})` : ''}
                  </span>
                </div>
                <div className="p-2.5 rounded-xl bg-[#FAF6ED] border border-[#E6D9C2]">
                  <span className="text-[10px] font-bold text-gray-500 uppercase block">Accessibility</span>
                  <span className="font-bold text-[#0B3528]">
                    {detailDest.accessibility || 'Standard local access — verify step-free gates on arrival'}
                  </span>
                </div>
              </div>

              {detailDest.connectivity && (detailDest.connectivity.air || detailDest.connectivity.rail || detailDest.connectivity.road) && (
                <div className="p-3 rounded-xl bg-white border border-[#E6D9C2] space-y-1">
                  <p className="text-[10px] font-black uppercase text-[#0F5B44]">How to Reach</p>
                  {detailDest.connectivity.air && <p><strong>Air:</strong> {detailDest.connectivity.air}</p>}
                  {detailDest.connectivity.rail && <p><strong>Rail:</strong> {detailDest.connectivity.rail}</p>}
                  {detailDest.connectivity.road && <p><strong>Road:</strong> {detailDest.connectivity.road}</p>}
                </div>
              )}

              {detailDest.safetyAdvisory && (
                <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900">
                  <strong>Travel Advisory:</strong> {detailDest.safetyAdvisory}
                </div>
              )}

              {(() => {
                const nameLow = detailDest.name.toLowerCase();
                const verifiedTemple = VERIFIED_TEMPLE_DATABASE.find((t) =>
                  t.matchPatterns.some((p) => nameLow.includes(p))
                );
                if (verifiedTemple) {
                  return (
                    <div className="p-3 rounded-xl bg-[#FAF6ED] border border-[#D4AF37]/60 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-[10px] font-black uppercase text-[#0B3528]">
                          {verifiedTemple.officialName}
                        </p>
                        <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[9px] font-black uppercase">
                          Official Trust Info
                        </span>
                      </div>
                      <p><strong>Darshan Timings (Official):</strong> {verifiedTemple.darshanTimings}</p>
                      {verifiedTemple.aartiTimings && (
                        <p><strong>Aarti Timings (Official):</strong> {verifiedTemple.aartiTimings}</p>
                      )}
                      <p><strong>Dress Code (Official/Customary):</strong> {verifiedTemple.dressCodeRules}</p>
                      <p><strong>Booking / Entry:</strong> {verifiedTemple.bookingRequirement}</p>
                      <p className="text-[10px] text-gray-500">Source: {verifiedTemple.sourceReference}</p>
                    </div>
                  );
                }
                if (detailDest.category === 'Pilgrimage' || detailDest.category === 'Spiritual') {
                  return (
                    <div className="p-3 rounded-xl bg-[#FAF6ED] border border-[#E6D9C2] space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-[10px] font-black uppercase text-[#0B3528]">Temple Etiquette & Timings</p>
                        <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[9px] font-black uppercase">
                          Customary • Official Schedule Unavailable
                        </span>
                      </div>
                      <p className="text-[#3b4d45]">
                        Official shrine schedule is unavailable offline; customary modest attire and morning/evening darshan hours generally apply.
                      </p>
                    </div>
                  );
                }
                return null;
              })()}

              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => toggleMark(detailDest.id, 'wishlist')}
                  className={`flex-1 py-2 px-3 rounded-xl border text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer ${
                    marks.wishlistIds.includes(detailDest.id)
                      ? 'bg-amber-500 text-white border-amber-500'
                      : 'bg-[#FAF6ED] text-[#0B3528] border-[#E6D9C2]'
                  }`}
                >
                  <Bookmark className="w-3.5 h-3.5" />
                  <span>{marks.wishlistIds.includes(detailDest.id) ? 'Saved' : 'Save Destination'}</span>
                </button>
                {onSelectForMap && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = detailDest;
                      setDetailDest(null);
                      onSelectForMap(target);
                    }}
                    className="flex-1 py-2 px-3 rounded-xl bg-white border border-[#E6D9C2] text-xs font-black text-[#0B3528] flex items-center justify-center gap-1.5 cursor-pointer hover:bg-[#FAF6ED]"
                  >
                    <Compass className="w-3.5 h-3.5" />
                    <span>View on 3D India Map</span>
                  </button>
                )}
                {onPlanTripForDestination && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = detailDest;
                      setDetailDest(null);
                      onPlanTripForDestination(target);
                    }}
                    className="w-full py-2.5 px-3 rounded-xl bg-[#0B3528] text-white text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Plan Trip to {detailDest.name}</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {detailDest && (
        <CoverImagePickerModal
          isOpen={imagePickerOpen}
          title="Destination Image"
          currentUrl={getEffectiveDestinationImageRecord(detailDest).displayImageUrl}
          destinationName={detailDest.name}
          destinationId={detailDest.id}
          onSelect={() => setImageVersion((v) => v + 1)}
          onRestoreAutomatic={async () => {
            restoreAutomaticDestinationImage(detailDest.id);
            await discoverDestinationImage(detailDest, true);
            setImageVersion((v) => v + 1);
          }}
          onClose={() => setImagePickerOpen(false)}
        />
      )}
    </div>
  );
};

export default ExploreIndiaView;
