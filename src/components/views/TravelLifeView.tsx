'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  BookOpen,
  Briefcase,
  Calendar,
  CheckCircle2,
  ChevronRight,
  Compass,
  Flag,
  Image as ImageIcon,
  IndianRupee,
  Map as MapIcon,
  MapPin,
  Mountain,
  Route,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { Trip, TripNote } from '@/types/trip';
import { getCanonicalDestinations } from '@/lib/destination-classification';
import { getEffectiveDestinationImageUrl } from '@/lib/destination-image-engine';
import { db } from '@/lib/db';
import { computeMemoryStats, MemoryCountsBreakdown } from '@/lib/memories-helpers';
import { loadUserDestinationMarks } from './ExploreIndiaView';

export interface TravelLifeViewProps {
  trips: Trip[];
  notes: TripNote[];
  onOpen3DMap?: () => void;
  onOpenTripOverview?: (tripId: string) => void;
}

export const TravelLifeView: React.FC<TravelLifeViewProps> = ({
  trips,
  notes,
  onOpen3DMap,
  onOpenTripOverview,
}) => {
  const [marks, setMarks] = useState<{ visitedIds: string[]; wishlistIds: string[] }>({
    visitedIds: [],
    wishlistIds: [],
  });
  const [memoryStats, setMemoryStats] = useState<MemoryCountsBreakdown>(() => computeMemoryStats(notes));
  const dbNotesCount = memoryStats.total;
  const [showAllTimeline, setShowAllTimeline] = useState(false);
  const [showAllAchievements, setShowAllAchievements] = useState(false);

  useEffect(() => {
    setMarks(loadUserDestinationMarks());
    if (notes.length > 0) {
      setMemoryStats(computeMemoryStats(notes));
    } else {
      const allowedTripIds = new Set(trips.map((t) => t.id));
      db.notes
        .toArray()
        .then((all: TripNote[]) => {
          const scoped = allowedTripIds.size > 0
            ? all.filter((n) => n.tripId && allowedTripIds.has(n.tripId))
            : [];
          setMemoryStats(computeMemoryStats(scoped));
        })
        .catch(() => {});
    }
  }, [notes, trips]);

  const canonicalDestinations = useMemo(() => getCanonicalDestinations(), []);

  const completedTrips = useMemo(
    () => trips.filter((t) => t.status === 'completed'),
    [trips]
  );

  const totalBudget = useMemo(
    () => trips.reduce((sum, t) => sum + (Number(t.totalBudget) || 0), 0),
    [trips]
  );

  const visitedDestinations = useMemo(
    () => canonicalDestinations.filter((d) => marks.visitedIds.includes(d.id)),
    [canonicalDestinations, marks.visitedIds]
  );

  const visitedStates = useMemo(
    () => Array.from(new Set(visitedDestinations.map((d) => d.state).filter(Boolean))),
    [visitedDestinations]
  );

  const timelineTrips = useMemo(() => {
    const sorted = [...trips].sort(
      (a, b) => new Date(b.startDate || 0).getTime() - new Date(a.startDate || 0).getTime()
    );
    return showAllTimeline ? sorted : sorted.slice(0, 4);
  }, [trips, showAllTimeline]);

  const achievements = useMemo(() => {
    const pilgrimageCount =
      completedTrips.filter((t) => /pilgrimage|temple|yatra/i.test(`${t.title} ${t.tripType || ''}`)).length +
      visitedDestinations.filter((d) => d.canonicalMeta.classification !== 'tourism').length;

    const mountainCount = visitedDestinations.filter((d) =>
      /mountain|hill|valley|trek/i.test(d.category)
    ).length;

    const heritageCount = visitedDestinations.filter((d) =>
      /heritage|fort|monument|cave/i.test(d.category)
    ).length;

    return [
      {
        id: 'first-journey',
        title: 'First Journey',
        earned: completedTrips.length >= 1,
        progress: Math.min(1, completedTrips.length),
        target: 1,
        icon: Compass,
      },
      {
        id: 'pilgrimage-explorer',
        title: 'Pilgrimage Explorer',
        earned: pilgrimageCount >= 1,
        progress: Math.min(1, pilgrimageCount),
        target: 1,
        icon: Sparkles,
      },
      {
        id: 'mountain-explorer',
        title: 'Mountain Explorer',
        earned: mountainCount >= 1,
        progress: Math.min(1, mountainCount),
        target: 1,
        icon: Mountain,
      },
      {
        id: 'heritage-discoverer',
        title: 'Heritage Discoverer',
        earned: heritageCount >= 2,
        progress: Math.min(2, heritageCount),
        target: 2,
        icon: BookOpen,
      },
      {
        id: 'state-explorer',
        title: 'State Explorer',
        earned: visitedStates.length >= 3,
        progress: Math.min(3, visitedStates.length),
        target: 3,
        icon: MapIcon,
      },
    ];
  }, [completedTrips, visitedDestinations, visitedStates.length]);

  const getTripImage = (t: Trip): string => {
    if (t.coverImage) return t.coverImage;
    const match = canonicalDestinations.find((d) =>
      `${t.destination} ${t.title}`.toLowerCase().includes(d.name.toLowerCase())
    );
    return match ? getEffectiveDestinationImageUrl(match) : '/images/covers/india-temples.jpg';
  };

  const heroBannerImg = useMemo(() => {
    const pick =
      canonicalDestinations.find((d) => /mountain|valley|himalaya/i.test(d.category)) ||
      canonicalDestinations[0];
    return pick ? getEffectiveDestinationImageUrl(pick) : '/images/covers/india-himalayas.jpg';
  }, [canonicalDestinations]);

  const displayedAchievements = showAllAchievements ? achievements : achievements.slice(0, 5);

  return (
    <div className="space-y-4 pb-10">
      {/* HERO BANNER */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-[#0B3528] via-[#135A43] to-[#0B3528] text-white border border-[#D4AF37]/35 shadow-sm">
        <div
          className="absolute inset-y-0 right-0 w-1/2 opacity-65 pointer-events-none bg-cover bg-center"
          style={{
            backgroundImage: `url(${heroBannerImg})`,
            maskImage: 'linear-gradient(to left, rgba(0,0,0,1) 30%, rgba(0,0,0,0) 100%)',
            WebkitMaskImage: 'linear-gradient(to left, rgba(0,0,0,1) 30%, rgba(0,0,0,0) 100%)',
          }}
        />
        <div className="relative z-10 p-5 space-y-1">
          <h2 className="text-xl sm:text-2xl font-serif font-black flex items-center gap-2">
            <Compass className="w-5 h-5 text-[#D4AF37]" />
            <span>My Travel Life</span>
          </h2>
          <p className="text-xs text-emerald-100 max-w-xs sm:max-w-md">
            Your personal travel milestones across Bharat
          </p>
        </div>
      </div>

      {/* 6 KPI STAT CARDS */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
        {[
          { label: 'Total Trips', val: trips.length, icon: Briefcase },
          { label: 'Completed Trips', val: completedTrips.length, icon: Flag },
          { label: 'Visited Places', val: marks.visitedIds.length, icon: MapPin },
          { label: 'States Explored', val: visitedStates.length, icon: MapIcon },
          { label: 'Saved Memories', val: `${dbNotesCount} (${memoryStats.photos}📷 ${memoryStats.videos}🎬 ${memoryStats.textOnly}📝)`, icon: ImageIcon },
          { label: 'Planned Budget', val: `₹${totalBudget.toLocaleString('en-IN')}`, icon: IndianRupee },
        ].map((st) => {
          const Icon = st.icon;
          return (
            <div
              key={st.label}
              className="bg-white rounded-2xl border border-[#E5DEC9] p-3.5 shadow-xs flex items-center justify-between gap-2"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center shrink-0">
                  <Icon className="w-4 h-4 text-[#0F5B44]" />
                </div>
                <div className="min-w-0">
                  <div className="text-base sm:text-lg font-bold text-[#0B3528] truncate">{st.val}</div>
                  <div className="text-[10.5px] text-[#5B6D65] font-medium truncate">{st.label}</div>
                </div>
              </div>
              <ChevronRight className="w-3.5 h-3.5 text-[#9AA9A1] shrink-0" />
            </div>
          );
        })}
      </div>

      {/* MY BHARAT TRAVEL MAP */}
      <div className="rounded-3xl bg-gradient-to-r from-[#FAF6ED] via-white to-[#EAF3EA] border border-[#E5DEC9] p-4 sm:p-5 shadow-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="space-y-1.5">
          <h3 className="text-base font-bold text-[#0B3528] flex items-center gap-2">
            <MapIcon className="w-4 h-4 text-[#0F5B44]" />
            <span>My Bharat Travel Map</span>
          </h3>
          <p className="text-xs text-[#5B6D65]">
            {visitedStates.length > 0
              ? `Explored ${visitedDestinations.length} places across ${visitedStates.join(', ')}`
              : 'Mark destinations as Visited in Explore Bharat or the 3D Map to light up your Bharat map.'}
          </p>
          {onOpen3DMap && (
            <button
              type="button"
              onClick={onOpen3DMap}
              className="mt-1 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B3528] text-white text-xs font-bold hover:bg-[#0F5B44]"
            >
              <span>View on 3D Map</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {visitedDestinations.length > 0 && (
          <div className="flex flex-wrap gap-1.5 sm:max-w-xs justify-start sm:justify-end">
            {visitedDestinations.slice(0, 6).map((d) => (
              <span
                key={d.id}
                className="px-2.5 py-1 rounded-full bg-emerald-100 border border-emerald-300 text-[#0B3528] text-[10.5px] font-semibold inline-flex items-center gap-1"
              >
                <MapPin className="w-3 h-3 text-[#0F5B44]" />
                {d.name}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* MY TRAVEL TIMELINE */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-[#0B3528] flex items-center gap-1.5">
            <Route className="w-4 h-4 text-[#0F5B44]" />
            <span>My Travel Timeline</span>
          </h3>
          {trips.length > 4 && (
            <button
              type="button"
              onClick={() => setShowAllTimeline((s) => !s)}
              className="text-xs font-semibold text-[#0F5B44] hover:underline"
            >
              {showAllTimeline ? 'Show Fewer' : 'View All →'}
            </button>
          )}
        </div>

        {timelineTrips.length === 0 ? (
          <div className="bg-white rounded-2xl border border-[#E5DEC9] p-4 text-xs text-[#5B6D65]">
            No trips recorded yet. Create your first journey in My Trips to build your personal timeline.
          </div>
        ) : (
          <div
            className={
              showAllTimeline
                ? 'grid grid-cols-2 sm:grid-cols-4 gap-2.5'
                : 'flex gap-2.5 overflow-x-auto pb-1'
            }
          >
            {timelineTrips.map((t) => (
              <div
                key={t.id}
                onClick={() => onOpenTripOverview?.(t.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => e.key === 'Enter' && onOpenTripOverview?.(t.id)}
                className={`bg-white rounded-2xl border border-[#E5DEC9] overflow-hidden shadow-xs cursor-pointer ${
                  showAllTimeline ? '' : 'shrink-0 w-36 sm:w-44'
                }`}
              >
                <div className="relative h-24 bg-[#EFE8D6]">
                  <img
                    src={getTripImage(t)}
                    alt={t.title}
                    className="w-full h-full object-cover"
                  />
                  <span className="absolute bottom-1.5 left-1.5 px-2 py-0.5 rounded bg-black/65 text-white text-[9.5px] font-semibold inline-flex items-center gap-1">
                    <Calendar className="w-2.5 h-2.5" />
                    {t.startDate}
                  </span>
                </div>
                <div className="p-2.5">
                  <div className="font-bold text-xs text-[#0B3528] truncate">{t.title}</div>
                  <div className="text-[10px] text-[#5B6D65] truncate">
                    {t.destination || t.tripType || 'Journey'}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* TRAVEL ACHIEVEMENTS */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-[#0B3528] flex items-center gap-1.5">
            <Award className="w-4 h-4 text-[#0F5B44]" />
            <span>Travel Achievements</span>
          </h3>
          <button
            type="button"
            onClick={() => setShowAllAchievements((s) => !s)}
            className="text-xs font-semibold text-[#0F5B44] hover:underline"
          >
            {showAllAchievements ? 'Compact' : 'View All →'}
          </button>
        </div>

        <div className="grid grid-cols-3 sm:grid-cols-5 gap-2.5">
          {displayedAchievements.map((ach) => {
            const Icon = ach.icon;
            const pct = Math.round((ach.progress / ach.target) * 100);
            return (
              <div
                key={ach.id}
                className={`rounded-2xl border p-3 text-center flex flex-col items-center gap-1.5 shadow-xs ${
                  ach.earned
                    ? 'bg-white border-[#D4AF37]/60'
                    : 'bg-[#FAF6ED] border-[#E5DEC9] opacity-80'
                }`}
              >
                <div
                  className={`w-11 h-11 rounded-2xl flex items-center justify-center border-2 ${
                    ach.earned
                      ? 'bg-[#0B3528] border-[#D4AF37] text-[#D4AF37]'
                      : 'bg-white border-[#D8CEB8] text-[#5B6D65]'
                  }`}
                >
                  <Icon className="w-5 h-5" />
                </div>
                <div className="text-[11px] font-bold text-[#0B3528] leading-tight">
                  {ach.title}
                </div>
                {ach.earned ? (
                  <CheckCircle2 className="w-4 h-4 text-[#0F5B44]" />
                ) : (
                  <div className="w-full space-y-0.5">
                    <div className="h-1.5 rounded-full bg-[#E5DEC9] overflow-hidden">
                      <div className="h-full bg-[#0F5B44]" style={{ width: `${pct}%` }} />
                    </div>
                    <div className="text-[9.5px] text-[#5B6D65]">
                      {ach.progress}/{ach.target}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* MY TRAVEL INSIGHTS FOOTER */}
      <div className="rounded-2xl bg-gradient-to-r from-[#FAF6ED] to-[#EDF4EC] border border-[#E5DEC9] p-4 flex items-center gap-3 text-xs">
        <div className="w-9 h-9 rounded-xl bg-[#0F5B44] text-white flex items-center justify-center shrink-0">
          <TrendingUp className="w-4 h-4" />
        </div>
        <div>
          <div className="font-bold text-[#0B3528]">My Travel Insights</div>
          <p className="text-[11px] text-[#5B6D65]">
            {trips.length > 0
              ? `You have ${completedTrips.length} completed of ${trips.length} total trips, ${marks.visitedIds.length} visited places across ${visitedStates.length} states, and ${dbNotesCount} saved memories.`
              : 'Track your journeys, places, memories and travel goals in one place.'}
          </p>
        </div>
      </div>
    </div>
  );
};
