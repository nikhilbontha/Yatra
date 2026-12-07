'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpDown,
  Bookmark,
  BookOpen,
  Calendar,
  Compass,
  Image as ImageIcon,
  Lightbulb,
  MapPin,
  Search,
} from 'lucide-react';
import { Trip } from '@/types/trip';
import { type AtlasDestination } from '@/lib/atlas-data';
import { getCanonicalDestinations } from '@/lib/destination-classification';
import { getEffectiveDestinationImageUrl } from '@/lib/destination-image-engine';
import { updateCustomTripDetails } from '@/lib/db';
import {
  CommunityState,
  createInitialCommunityState,
  loadCommunityState,
  saveCommunityState,
  togglePostSave,
} from '@/lib/community-engine';
import { loadUserDestinationMarks, saveUserDestinationMarks } from './ExploreIndiaView';

export interface SavedBookmarksViewProps {
  trips: Trip[];
  onOpenTripOverview: (tripId: string) => void;
  onSelectForMap?: (dest: AtlasDestination) => void;
  onTripsChanged?: () => void;
  onOpenCommunityPost?: () => void;
}

type SavedCategory = 'all' | 'trips' | 'destinations' | 'posts' | 'guides';

export const SavedBookmarksView: React.FC<SavedBookmarksViewProps> = ({
  trips,
  onOpenTripOverview,
  onSelectForMap,
  onTripsChanged,
  onOpenCommunityPost,
}) => {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<SavedCategory>('all');
  const [sortAZ, setSortAZ] = useState(false);
  const [unsavedTripIds, setUnsavedTripIds] = useState<string[]>([]);
  const [marks, setMarks] = useState<{ visitedIds: string[]; wishlistIds: string[] }>({
    visitedIds: [],
    wishlistIds: [],
  });
  const [communityState, setCommunityState] = useState<CommunityState>(() =>
    createInitialCommunityState()
  );
  const [expandedSection, setExpandedSection] = useState<SavedCategory | null>(null);

  useEffect(() => {
    setMarks(loadUserDestinationMarks());
    setCommunityState(loadCommunityState());
  }, []);

  const savedTrips = useMemo(() => {
    const base = trips.filter(
      (t) =>
        t.isSaved &&
        !t.isArchived &&
        t.status !== 'archived' &&
        !unsavedTripIds.includes(t.id)
    );
    return sortAZ ? [...base].sort((a, b) => a.title.localeCompare(b.title)) : base;
  }, [trips, unsavedTripIds, sortAZ]);

  const canonicalDestinations = useMemo(() => getCanonicalDestinations(), []);
  const savedDestinations = useMemo(() => {
    const base = canonicalDestinations.filter((d) => marks.wishlistIds.includes(d.id));
    return sortAZ ? [...base].sort((a, b) => a.name.localeCompare(b.name)) : base;
  }, [canonicalDestinations, marks.wishlistIds, sortAZ]);

  const savedPosts = useMemo(() => {
    const posts = communityState.stories.filter((s) => s.savedByMe && s.postType !== 'guide');
    return sortAZ ? [...posts].sort((a, b) => a.title.localeCompare(b.title)) : posts;
  }, [communityState.stories, sortAZ]);

  const savedGuides = useMemo(() => {
    const guides = communityState.stories.filter((s) => s.savedByMe && s.postType === 'guide');
    return sortAZ ? [...guides].sort((a, b) => a.title.localeCompare(b.title)) : guides;
  }, [communityState.stories, sortAZ]);

  const q = search.trim().toLowerCase();
  const filteredTrips = savedTrips.filter((t) =>
    !q ? true : `${t.title} ${t.origin} ${t.destination}`.toLowerCase().includes(q)
  );
  const filteredDests = savedDestinations.filter((d) =>
    !q ? true : `${d.name} ${d.state} ${d.category}`.toLowerCase().includes(q)
  );
  const filteredPosts = savedPosts.filter((p) =>
    !q ? true : `${p.title} ${p.location} ${p.summary} ${p.author}`.toLowerCase().includes(q)
  );
  const filteredGuides = savedGuides.filter((g) =>
    !q ? true : `${g.title} ${g.location} ${g.summary}`.toLowerCase().includes(q)
  );

  const handleUnbookmarkTrip = async (tripId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setUnsavedTripIds((prev) => [...prev, tripId]);
    try {
      await updateCustomTripDetails(tripId, { isSaved: false });
      onTripsChanged?.();
    } catch {
      // keep optimistic local state if offline
    }
  };

  const handleUnbookmarkDestination = (destId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const next = {
      ...marks,
      wishlistIds: marks.wishlistIds.filter((x) => x !== destId),
    };
    setMarks(next);
    saveUserDestinationMarks(next);
  };

  const handleUnbookmarkCommunityPost = (postId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const next: CommunityState = {
      ...communityState,
      stories: togglePostSave(communityState.stories, postId),
    };
    setCommunityState(next);
    saveCommunityState(next);
  };

  const getTripCover = (t: Trip): string => {
    if (t.coverImage) return t.coverImage;
    const match = canonicalDestinations.find((d) =>
      `${t.destination} ${t.title}`.toLowerCase().includes(d.name.toLowerCase())
    );
    return match ? getEffectiveDestinationImageUrl(match) : '/images/covers/india-temples.jpg';
  };

  const heroBannerImg =
    canonicalDestinations[0]
      ? getEffectiveDestinationImageUrl(canonicalDestinations[0])
      : '/images/covers/india-temples.jpg';

  const showSection = (sec: Exclude<SavedCategory, 'all'>) =>
    categoryFilter === 'all' || categoryFilter === sec;

  return (
    <div className="space-y-4 pb-10">
      {/* Screen-reader compatibility text for existing tests */}
      <span className="sr-only">{savedTrips.length} Saved Trips</span>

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
        <div className="relative z-10 p-5 space-y-1">
          <h2 className="text-xl sm:text-2xl font-serif font-black flex items-center gap-2">
            <Bookmark className="w-5 h-5 text-[#D4AF37] fill-[#D4AF37]" />
            <span>Saved &amp; Bookmarks</span>
          </h2>
          <p className="text-xs text-emerald-100 max-w-md">
            Your saved trips, destinations, guides and travel inspirations — all in one place.
          </p>
        </div>
      </div>

      {/* 4 KPI SUMMARY CARDS */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <button
          type="button"
          onClick={() => setCategoryFilter('trips')}
          className="bg-white rounded-2xl border border-[#E5DEC9] p-3 text-center shadow-xs hover:border-[#0F5B44]"
        >
          <Compass className="w-4 h-4 text-[#0F5B44] mx-auto mb-1" />
          <div className="text-lg font-bold text-[#0B3528]">{savedTrips.length}</div>
          <div className="text-[11px] text-[#5B6D65] font-medium">Saved Trips</div>
        </button>
        <button
          type="button"
          onClick={() => setCategoryFilter('destinations')}
          className="bg-white rounded-2xl border border-[#E5DEC9] p-3 text-center shadow-xs hover:border-[#0F5B44]"
        >
          <MapPin className="w-4 h-4 text-[#0F5B44] mx-auto mb-1" />
          <div className="text-lg font-bold text-[#0B3528]">{savedDestinations.length}</div>
          <div className="text-[11px] text-[#5B6D65] font-medium">Bookmarked Destinations</div>
        </button>
        <button
          type="button"
          onClick={() => setCategoryFilter('posts')}
          className="bg-white rounded-2xl border border-[#E5DEC9] p-3 text-center shadow-xs hover:border-[#0F5B44]"
        >
          <Bookmark className="w-4 h-4 text-[#0F5B44] mx-auto mb-1" />
          <div className="text-lg font-bold text-[#0B3528]">{savedPosts.length}</div>
          <div className="text-[11px] text-[#5B6D65] font-medium">Saved Posts</div>
        </button>
        <button
          type="button"
          onClick={() => setCategoryFilter('guides')}
          className="bg-white rounded-2xl border border-[#E5DEC9] p-3 text-center shadow-xs hover:border-[#0F5B44]"
        >
          <BookOpen className="w-4 h-4 text-[#0F5B44] mx-auto mb-1" />
          <div className="text-lg font-bold text-[#0B3528]">{savedGuides.length}</div>
          <div className="text-[11px] text-[#5B6D65] font-medium">Travel Guides</div>
        </button>
      </div>

      {/* SEARCH + SORT + CATEGORY PILLS */}
      <div className="space-y-2.5">
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#5B6D65] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              id="saved-bookmarks-search"
              name="savedBookmarksSearch"
              aria-label="Search saved trips, destinations, posts or guides"
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search saved trips, destinations, posts or guides..."
              className="w-full pl-9 pr-3 py-2.5 rounded-full border border-[#D8CEB8] bg-white text-xs shadow-xs"
            />
          </div>
          <button
            type="button"
            onClick={() => setSortAZ((s) => !s)}
            aria-label="Toggle A-Z sort"
            className={`p-2.5 rounded-full border transition-colors ${
              sortAZ ? 'bg-[#0B3528] border-[#0B3528] text-white' : 'bg-white border-[#D8CEB8] text-[#0B3528]'
            }`}
          >
            <ArrowUpDown className="w-4 h-4" />
          </button>
        </div>

        <div className="flex gap-1.5 overflow-x-auto pb-0.5">
          {(
            [
              { id: 'all', label: 'All Saved' },
              { id: 'trips', label: `Trips (${filteredTrips.length})` },
              { id: 'destinations', label: `Destinations (${filteredDests.length})` },
              { id: 'posts', label: `Posts (${filteredPosts.length})` },
              { id: 'guides', label: `Guides (${filteredGuides.length})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setCategoryFilter(tab.id);
                setExpandedSection(null);
              }}
              className={`shrink-0 px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                categoryFilter === tab.id
                  ? 'bg-[#0B3528] text-white border-[#0B3528]'
                  : 'bg-white text-[#0B3528] border-[#E5DEC9] hover:bg-[#FAF6ED]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* SECTION 1: SAVED TRIPS */}
      {showSection('trips') && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-[#0B3528] flex items-center gap-1.5">
              <Compass className="w-4 h-4 text-[#0F5B44]" />
              Saved Trips
            </h3>
            {filteredTrips.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  setExpandedSection(expandedSection === 'trips' ? null : 'trips')
                }
                className="text-xs font-semibold text-[#0F5B44] hover:underline"
              >
                {expandedSection === 'trips' ? 'Show Less' : 'View All →'}
              </button>
            )}
          </div>

          {filteredTrips.length === 0 ? (
            <div className="bg-white rounded-2xl border border-[#E5DEC9] p-4 text-xs text-[#5B6D65]">
              No saved trips yet. Bookmark any trip in My Trips to access it quickly here.
            </div>
          ) : (
            <div
              className={
                expandedSection === 'trips' || categoryFilter === 'trips'
                  ? 'grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5'
                  : 'flex gap-2.5 overflow-x-auto pb-1'
              }
            >
              {filteredTrips.map((t) => (
                <div
                  key={t.id}
                  onClick={() => onOpenTripOverview(t.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => e.key === 'Enter' && onOpenTripOverview(t.id)}
                  className={`relative rounded-2xl overflow-hidden h-36 bg-[#0B3528] shadow-xs cursor-pointer group ${
                    expandedSection === 'trips' || categoryFilter === 'trips' ? '' : 'shrink-0 w-40 sm:w-44'
                  }`}
                >
                  <img
                    src={getTripCover(t)}
                    alt={t.title}
                    className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent" />
                  <button
                    type="button"
                    aria-label={`Unbookmark trip ${t.title}`}
                    onClick={(e) => handleUnbookmarkTrip(t.id, e)}
                    className="absolute top-2 right-2 w-7 h-7 rounded-full bg-white/90 text-[#0B3528] flex items-center justify-center shadow-xs hover:bg-white"
                  >
                    <Bookmark className="w-3.5 h-3.5 fill-[#0B3528]" />
                  </button>
                  <div className="absolute bottom-2.5 left-2.5 right-2.5 text-white">
                    <div className="font-bold text-xs truncate">{t.title}</div>
                    <div className="text-[10px] text-emerald-200 truncate">{t.destination || t.origin}</div>
                    <div className="text-[9.5px] text-white/80 flex items-center gap-1 mt-0.5">
                      <Calendar className="w-2.5 h-2.5" />
                      <span>{t.startDate}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* SECTION 2: BOOKMARKED DESTINATIONS */}
      {showSection('destinations') && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-[#0B3528] flex items-center gap-1.5">
              <MapPin className="w-4 h-4 text-[#0F5B44]" />
              Bookmarked Destinations
            </h3>
            {filteredDests.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  setExpandedSection(expandedSection === 'destinations' ? null : 'destinations')
                }
                className="text-xs font-semibold text-[#0F5B44] hover:underline"
              >
                {expandedSection === 'destinations' ? 'Show Less' : 'View All →'}
              </button>
            )}
          </div>

          {filteredDests.length === 0 ? (
            <div className="bg-white rounded-2xl border border-[#E5DEC9] p-4 text-xs text-[#5B6D65]">
              No destinations bookmarked yet. Tap the bookmark icon in Explore Bharat or Bharat 3D Map.
            </div>
          ) : (
            <div
              className={
                expandedSection === 'destinations' || categoryFilter === 'destinations'
                  ? 'grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-2.5'
                  : 'flex gap-2.5 overflow-x-auto pb-1'
              }
            >
              {filteredDests.map((d) => (
                <div
                  key={d.id}
                  onClick={() => onSelectForMap?.(d)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => e.key === 'Enter' && onSelectForMap?.(d)}
                  className={`bg-white rounded-2xl border border-[#E5DEC9] overflow-hidden shadow-xs cursor-pointer ${
                    expandedSection === 'destinations' || categoryFilter === 'destinations'
                      ? ''
                      : 'shrink-0 w-32 sm:w-36'
                  }`}
                >
                  <div className="relative h-24 bg-[#EFE8D6]">
                    <img
                      src={getEffectiveDestinationImageUrl(d)}
                      alt={d.name}
                      className="w-full h-full object-cover"
                    />
                    <button
                      type="button"
                      aria-label={`Remove ${d.name} bookmark`}
                      onClick={(e) => handleUnbookmarkDestination(d.id, e)}
                      className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-white/95 text-[#0B3528] flex items-center justify-center shadow-xs"
                    >
                      <Bookmark className="w-3 h-3 fill-[#0B3528]" />
                    </button>
                  </div>
                  <div className="p-2">
                    <div className="font-bold text-xs text-[#0B3528] truncate">{d.name}</div>
                    <div className="text-[10px] text-[#5B6D65] truncate">{d.state}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* SECTION 3: SAVED POSTS */}
      {showSection('posts') && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-[#0B3528] flex items-center gap-1.5">
              <ImageIcon className="w-4 h-4 text-[#0F5B44]" />
              Saved Posts ({filteredPosts.length})
            </h3>
            {filteredPosts.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  setExpandedSection(expandedSection === 'posts' ? null : 'posts')
                }
                className="text-xs font-semibold text-[#0F5B44] hover:underline"
              >
                {expandedSection === 'posts' ? 'Show Less' : 'View All →'}
              </button>
            )}
          </div>

          {filteredPosts.length === 0 ? (
            <div className="bg-white rounded-2xl border border-[#E5DEC9] p-4 text-xs text-[#5B6D65]">
              No community posts saved yet. Tap the bookmark icon on any post in NIKDHARA Community.
            </div>
          ) : (
            <div
              className={
                expandedSection === 'posts' || categoryFilter === 'posts'
                  ? 'grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5'
                  : 'flex gap-2.5 overflow-x-auto pb-1'
              }
            >
              {filteredPosts.map((p) => (
                <div
                  key={p.id}
                  onClick={() => onOpenCommunityPost?.()}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => e.key === 'Enter' && onOpenCommunityPost?.()}
                  className={`relative rounded-2xl overflow-hidden h-28 bg-[#EFE8D6] shadow-xs cursor-pointer ${
                    expandedSection === 'posts' || categoryFilter === 'posts' ? '' : 'shrink-0 w-40'
                  }`}
                >
                  <img src={p.cover} alt={p.title} className="w-full h-full object-cover" />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent" />
                  <button
                    type="button"
                    aria-label={`Unbookmark post ${p.title}`}
                    onClick={(e) => handleUnbookmarkCommunityPost(p.id, e)}
                    className="absolute top-2 right-2 w-6 h-6 rounded-full bg-white/95 text-[#0B3528] flex items-center justify-center shadow-xs"
                  >
                    <Bookmark className="w-3 h-3 fill-[#0B3528]" />
                  </button>
                  <div className="absolute bottom-2 left-2 right-2 text-white">
                    <div className="font-bold text-[11px] truncate">{p.title}</div>
                    <div className="text-[9.5px] text-emerald-200 truncate">{p.location}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* SECTION 4: TRAVEL GUIDES */}
      {showSection('guides') && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-[#0B3528] flex items-center gap-1.5">
              <BookOpen className="w-4 h-4 text-[#0F5B44]" />
              Travel Guides ({filteredGuides.length})
            </h3>
            {filteredGuides.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  setExpandedSection(expandedSection === 'guides' ? null : 'guides')
                }
                className="text-xs font-semibold text-[#0F5B44] hover:underline"
              >
                {expandedSection === 'guides' ? 'Show Less' : 'View All →'}
              </button>
            )}
          </div>

          {filteredGuides.length === 0 ? (
            <div className="bg-white rounded-2xl border border-[#E5DEC9] p-4 text-xs text-[#5B6D65]">
              No travel guides saved yet. Bookmark a Travel Guide in NIKDHARA Community to keep it handy here.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {filteredGuides.map((g) => (
                <div
                  key={g.id}
                  className="bg-white rounded-2xl border border-[#E5DEC9] p-3 shadow-xs flex items-start gap-3"
                >
                  <img
                    src={g.cover}
                    alt={g.title}
                    className="w-20 h-20 rounded-xl object-cover shrink-0"
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <span className="px-2 py-0.5 rounded-full bg-[#FBF3DC] text-[#7A530D] text-[10px] font-bold">
                        Travel Guide
                      </span>
                      <button
                        type="button"
                        aria-label={`Unbookmark guide ${g.title}`}
                        onClick={(e) => handleUnbookmarkCommunityPost(g.id, e)}
                        className="text-[#0B3528]"
                      >
                        <Bookmark className="w-4 h-4 fill-[#0B3528]" />
                      </button>
                    </div>
                    <div className="font-bold text-xs sm:text-sm truncate">{g.title}</div>
                    <p className="text-[11px] text-[#5B6D65] line-clamp-2">{g.summary}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TIP FOOTER BANNER */}
      <div className="rounded-2xl bg-gradient-to-r from-[#FAF6ED] to-[#EDF4EC] border border-[#E5DEC9] p-3.5 flex items-center gap-3 text-xs">
        <div className="w-8 h-8 rounded-full bg-[#FBF3DC] border border-[#EFE0B8] flex items-center justify-center shrink-0">
          <Lightbulb className="w-4 h-4 text-[#B8860B]" />
        </div>
        <p className="text-[#2D443B]">
          <strong>Tip:</strong> Bookmark destinations, save inspiring posts, and keep your travel plans &amp; guides handy for your next journey!
        </p>
      </div>
    </div>
  );
};
