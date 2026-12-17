'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Compass,
  Filter,
  Hash,
  Map as MapIcon,
  MapPin,
  Search,
  Sparkles,
  Trash2,
  User,
} from 'lucide-react';
import { getSupabaseClient } from '@/lib/supabase';
import { useCommunityTheme } from '@/components/community/CommunityThemeContext';
import { ExploreMapView } from '@/components/community/ExploreMapView';
import {
  clearRecentExploreSearches,
  ExploreSearchResults,
  getRecentExploreSearches,
  saveRecentExploreSearch,
  searchCommunityExplore,
} from '@/lib/community/explore-search-service';

type ExploreTab = 'all' | 'places' | 'travellers' | 'posts' | 'map';

export default function CommunityExplorePage() {
  const { darkMode } = useCommunityTheme();
  const [userId, setUserId] = useState<string>('guest');
  const [query, setQuery] = useState('');
  const [travelStyle, setTravelStyle] = useState('');
  const [budgetTier, setBudgetTier] = useState('');
  const [bestMonth, setBestMonth] = useState('');
  const [durationLabel, setDurationLabel] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [tab, setTab] = useState<ExploreTab>('all');
  const [recentSearches, setRecentSearches] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [results, setResults] = useState<ExploreSearchResults>({
    travellers: [],
    places: [],
    posts: [],
    hashtags: [],
  });

  const runSearch = useCallback(
    async (qOverride?: string) => {
      setLoading(true);
      const activeQ = qOverride !== undefined ? qOverride : query;
      const res = await searchCommunityExplore({
        query: activeQ,
        travelStyle: travelStyle || undefined,
        budgetTier: budgetTier || undefined,
        bestMonth: bestMonth || undefined,
        durationLabel: durationLabel || undefined,
      });
      setResults(res);
      setLoading(false);
    },
    [query, travelStyle, budgetTier, bestMonth, durationLabel]
  );

  useEffect(() => {
    let active = true;
    (async () => {
      const sb = getSupabaseClient();
      let uid = 'guest';
      if (sb) {
        const { data } = await sb.auth.getUser();
        uid = data.user?.id || 'guest';
      }
      if (!active) return;
      setUserId(uid);
      setRecentSearches(getRecentExploreSearches(uid));
      await runSearch('');
    })();
    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (query.trim()) {
      setRecentSearches(saveRecentExploreSearch(userId, query.trim()));
    }
    void runSearch(query);
  };

  const cardClass = darkMode
    ? 'bg-[#0F241D] border-[#214539] text-[#F4EFE4]'
    : 'bg-white border-[#E5DEC9] text-[#11261E]';
  const inputClass = darkMode
    ? 'bg-[#091512] border-[#214539] text-[#F4EFE4] placeholder:text-[#86A398]'
    : 'bg-[#FAF5EA] border-[#E5DEC9] text-[#11261E] placeholder:text-[#6B7F77]';

  return (
    <div className="space-y-4">
      {/* Header + Search */}
      <div className={`rounded-2xl border p-4 space-y-3 ${cardClass}`}>
        <div className="flex items-center justify-between gap-2">
          <div>
            <h1 className="text-lg font-black flex items-center gap-2">
              <Compass className="w-5 h-5 text-[#0F5B44]" />
              <span>Explore Bharat</span>
            </h1>
            <p className="text-xs opacity-75">
              Search destinations, travellers, #hashtags, and trip ideas
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowFilters((f) => !f)}
            className={`px-3 py-1.5 rounded-full border text-xs font-bold flex items-center gap-1 ${inputClass}`}
          >
            <Filter className="w-3.5 h-3.5" />
            <span>Filters</span>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute left-3 top-2.5 opacity-60" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search Kedarnath, @traveller, #pilgrimage..."
              className={`w-full pl-9 pr-3 py-2 rounded-xl border text-xs ${inputClass}`}
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2 rounded-xl bg-[#0F5B44] text-white text-xs font-bold shrink-0"
          >
            Search
          </button>
        </form>

        {/* Filters */}
        {showFilters && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
            <select
              value={travelStyle}
              onChange={(e) => setTravelStyle(e.target.value)}
              className={`px-2.5 py-2 rounded-xl border text-xs ${inputClass}`}
            >
              <option value="">Any Travel Style</option>
              <option value="Pilgrimage">Pilgrimage</option>
              <option value="Backpacking">Backpacking</option>
              <option value="Family">Family</option>
              <option value="Solo">Solo</option>
              <option value="Trekking">Trekking</option>
            </select>
            <select
              value={budgetTier}
              onChange={(e) => setBudgetTier(e.target.value)}
              className={`px-2.5 py-2 rounded-xl border text-xs ${inputClass}`}
            >
              <option value="">Any Budget</option>
              <option value="Budget">Budget</option>
              <option value="Mid-range">Mid-range</option>
              <option value="Luxury">Luxury</option>
            </select>
            <select
              value={bestMonth}
              onChange={(e) => setBestMonth(e.target.value)}
              className={`px-2.5 py-2 rounded-xl border text-xs ${inputClass}`}
            >
              <option value="">Any Season / Month</option>
              <option value="Winter">Winter (Oct–Feb)</option>
              <option value="Summer">Summer (Mar–Jun)</option>
              <option value="Monsoon">Monsoon (Jul–Sep)</option>
              <option value="May">May</option>
              <option value="October">October</option>
            </select>
            <select
              value={durationLabel}
              onChange={(e) => setDurationLabel(e.target.value)}
              className={`px-2.5 py-2 rounded-xl border text-xs ${inputClass}`}
            >
              <option value="">Any Duration</option>
              <option value="Weekend">Weekend (2–3d)</option>
              <option value="1 Week">1 Week (4–7d)</option>
              <option value="2+ Weeks">2+ Weeks</option>
            </select>
          </div>
        )}

        {/* Recent Searches */}
        {recentSearches.length > 0 && (
          <div className="flex items-center gap-1.5 flex-wrap pt-1">
            <span className="text-[10.5px] font-bold opacity-70">Recent:</span>
            {recentSearches.map((term) => (
              <button
                key={term}
                type="button"
                onClick={() => {
                  setQuery(term);
                  void runSearch(term);
                }}
                className={`px-2.5 py-0.5 rounded-full border text-[11px] font-semibold ${inputClass}`}
              >
                {term}
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                clearRecentExploreSearches(userId);
                setRecentSearches([]);
              }}
              className="text-[10.5px] text-rose-500 font-bold flex items-center gap-0.5 ml-1"
            >
              <Trash2 className="w-3 h-3" />
              <span>Clear</span>
            </button>
          </div>
        )}
      </div>

      {/* Category Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {(
          [
            { id: 'all', label: 'All' },
            { id: 'places', label: `Places (${results.places.length})` },
            { id: 'travellers', label: `Travellers (${results.travellers.length})` },
            { id: 'posts', label: `Posts (${results.posts.length})` },
            { id: 'map', label: 'Map View' },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`px-3 py-1.5 rounded-full text-xs font-bold shrink-0 border transition ${
              tab === item.id
                ? 'bg-[#0F5B44] text-white border-[#0F5B44]'
                : cardClass
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className={`rounded-2xl border p-8 text-center text-xs font-bold ${cardClass}`}>
          Searching Bharat destinations &amp; community...
        </div>
      ) : (
        <div className="space-y-4">
          {/* Map View */}
          {(tab === 'map' || tab === 'all') && results.places.length > 0 && (
            <div className={`rounded-2xl border p-3 space-y-2 ${cardClass}`}>
              <h2 className="text-xs font-black flex items-center gap-1.5">
                <MapIcon className="w-4 h-4 text-[#0F5B44]" />
                <span>Interactive Destination Map</span>
              </h2>
              <ExploreMapView places={results.places} />
            </div>
          )}

          {/* Hashtags */}
          {(tab === 'all' || tab === 'posts') && results.hashtags.length > 0 && (
            <div className={`rounded-2xl border p-3 space-y-2 ${cardClass}`}>
              <h2 className="text-xs font-black flex items-center gap-1.5">
                <Hash className="w-4 h-4 text-[#0F5B44]" />
                <span>Trending Travel Hashtags</span>
              </h2>
              <div className="flex flex-wrap gap-1.5">
                {results.hashtags.map((h) => (
                  <button
                    key={h.tag}
                    type="button"
                    onClick={() => {
                      const tagTerm = `#${h.tag}`;
                      setQuery(tagTerm);
                      void runSearch(tagTerm);
                    }}
                    className={`px-2.5 py-1 rounded-full border text-xs font-bold ${inputClass}`}
                  >
                    #{h.tag} ({h.count})
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Places Grid */}
          {(tab === 'all' || tab === 'places') && (
            <div className="space-y-2">
              <h2 className="text-xs font-black uppercase tracking-wider opacity-75">
                Bharat Places &amp; Hubs
              </h2>
              {results.places.length === 0 ? (
                <div className={`rounded-2xl border p-6 text-center text-xs ${cardClass}`}>
                  No matching destinations found.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {results.places.slice(0, tab === 'all' ? 6 : 24).map((p) => (
                    <Link
                      key={p.id}
                      href={`/community/place?id=${encodeURIComponent(p.id)}`}
                      className={`rounded-2xl border p-3.5 block hover:border-[#0F5B44] transition ${cardClass}`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-sm font-black">{p.name}</p>
                          <p className="text-[11px] opacity-75 flex items-center gap-1 mt-0.5">
                            <MapPin className="w-3 h-3 text-[#0F5B44]" />
                            <span>{p.state}</span>
                          </p>
                        </div>
                        <span className="px-2 py-0.5 rounded-full bg-[#0F5B44]/10 text-[#0F5B44] dark:text-emerald-300 text-[10px] font-bold">
                          {p.category}
                        </span>
                      </div>
                      <p className="text-xs opacity-80 mt-2 line-clamp-2">{p.summary}</p>
                      <p className="text-[10.5px] opacity-70 mt-2">
                        Best season: {p.bestSeason}
                      </p>
                    </Link>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Travellers */}
          {(tab === 'all' || tab === 'travellers') && (
            <div className="space-y-2">
              <h2 className="text-xs font-black uppercase tracking-wider opacity-75">
                Travellers
              </h2>
              {results.travellers.length === 0 ? (
                <div className={`rounded-2xl border p-6 text-center text-xs ${cardClass}`}>
                  No matching travellers yet.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {results.travellers.map((t) => (
                    <Link
                      key={t.userId}
                      href={`/community/profile?u=${encodeURIComponent(t.username)}`}
                      className={`rounded-2xl border p-3 flex items-center gap-3 ${cardClass}`}
                    >
                      <div className="w-10 h-10 rounded-full bg-[#0F5B44] text-white flex items-center justify-center text-xs font-black overflow-hidden shrink-0">
                        {t.avatarUrl ? (
                          <img src={t.avatarUrl} alt={t.displayName} className="w-full h-full object-cover" />
                        ) : (
                          <User className="w-4 h-4" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-black truncate">{t.displayName}</p>
                        <p className="text-[11px] opacity-75 truncate">
                          @{t.username} {t.homeCity ? `· ${t.homeCity}` : ''}
                        </p>
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Ranked Posts */}
          {(tab === 'all' || tab === 'posts') && (
            <div className="space-y-2">
              <h2 className="text-xs font-black uppercase tracking-wider opacity-75">
                Ranked Community Posts
              </h2>
              {results.posts.length === 0 ? (
                <div className={`rounded-2xl border p-6 text-center text-xs ${cardClass}`}>
                  No public posts match your search yet.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {results.posts.map(({ post, rankScore, reasons }) => (
                    <Link
                      key={post.id}
                      href={`/community/post?id=${encodeURIComponent(post.id)}`}
                      className={`rounded-2xl border p-3 space-y-2 block ${cardClass}`}
                    >
                      {post.media[0]?.url && (
                        <img
                          src={post.media[0].url}
                          alt={post.media[0].altText || post.caption}
                          className="w-full h-40 object-cover rounded-xl"
                          loading="lazy"
                        />
                      )}
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-bold">@{post.authorUsername}</span>
                        <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 font-bold flex items-center gap-1">
                          <Sparkles className="w-3 h-3" />
                          <span>Score {rankScore}</span>
                        </span>
                      </div>
                      <p className="text-xs line-clamp-2">{post.caption}</p>
                      <p className="text-[10px] opacity-70">Why ranked: {reasons.join(' · ')}</p>
                    </Link>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
