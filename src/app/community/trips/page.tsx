'use client';

import React, { Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  Calendar,
  CheckCircle2,
  Compass,
  Copy,
  MapPin,
  Plus,
  Share2,
  WifiOff,
} from 'lucide-react';
import { getSupabaseClient } from '@/lib/supabase';
import { useCommunityTheme } from '@/components/community/CommunityThemeContext';
import { getCommunityProfile } from '@/lib/community/profile-service';
import {
  addPlaceFromPostToTrip,
  copyPublicItineraryToMyTrips,
  getOfflineTripSummary,
  listMyTripsForCommunity,
  listPublicItineraries,
  PublicItinerarySnapshot,
  shareTripAsPublicItinerary,
} from '@/lib/community/trip-integration-service';
import type { ItineraryDay, Trip } from '@/types/trip';

function CommunityTripsContent() {
  const { darkMode } = useCommunityTheme();
  const searchParams = useSearchParams();
  const addPlaceParam = searchParams.get('addPlace') || '';

  const [userId, setUserId] = useState<string | null>(null);
  const [username, setUsername] = useState<string>('traveller');
  const [tab, setTab] = useState<'my' | 'public'>('my');
  const [myTrips, setMyTrips] = useState<Trip[]>([]);
  const [publicItineraries, setPublicItineraries] = useState<PublicItinerarySnapshot[]>([]);
  const [selectedTripId, setSelectedTripId] = useState<string>('');
  const [offlineDays, setOfflineDays] = useState<ItineraryDay[]>([]);
  const [placeToAdd, setPlaceToAdd] = useState<string>(addPlaceParam);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    setLoading(true);
    const sb = getSupabaseClient();
    if (sb) {
      const { data } = await sb.auth.getUser();
      if (data.user) {
        setUserId(data.user.id);
        const prof = await getCommunityProfile(data.user.id);
        if (prof) setUsername(prof.username);
      }
    }
    const trips = await listMyTripsForCommunity().catch(() => []);
    setMyTrips(trips);
    if (trips.length > 0 && !selectedTripId) {
      setSelectedTripId(trips[0].id);
    }
    setPublicItineraries(listPublicItineraries());
    setLoading(false);
  }, [selectedTripId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    if (!selectedTripId) {
      setOfflineDays([]);
      return;
    }
    let active = true;
    (async () => {
      const full = await getOfflineTripSummary(selectedTripId).catch(() => null);
      if (active && full) {
        setOfflineDays(
          [...(full.days || [])].sort((a: ItineraryDay, b: ItineraryDay) => a.dayNumber - b.dayNumber)
        );
      }
    })();
    return () => {
      active = false;
    };
  }, [selectedTripId]);

  const handleSharePublic = async (tripId: string) => {
    if (!userId) {
      setStatusMsg('Sign in to share your itinerary publicly.');
      return;
    }
    const snap = await shareTripAsPublicItinerary({
      tripId,
      authorUserId: userId,
      authorUsername: username,
    });
    setPublicItineraries(listPublicItineraries());
    setStatusMsg(`Shared "${snap.title}" to Community Public Itineraries.`);
    setTab('public');
  };

  const handleCopyItinerary = async (snap: PublicItinerarySnapshot) => {
    const created = await copyPublicItineraryToMyTrips(snap);
    setMyTrips(await listMyTripsForCommunity().catch(() => []));
    setSelectedTripId(created.id);
    setStatusMsg(`Copied "${snap.title}" into your NIKDHARA My Trips!`);
    setTab('my');
  };

  const handleAddPlace = async () => {
    if (!selectedTripId || !placeToAdd.trim()) return;
    await addPlaceFromPostToTrip({
      tripId: selectedTripId,
      placeName: placeToAdd.trim(),
    });
    setStatusMsg(`Added "${placeToAdd.trim()}" to your trip Places list!`);
    setPlaceToAdd('');
  };

  const cardClass = darkMode
    ? 'bg-[#0F241D] border-[#214539] text-[#F4EFE4]'
    : 'bg-white border-[#E5DEC9] text-[#11261E]';
  const inputClass = darkMode
    ? 'bg-[#091512] border-[#214539] text-[#F4EFE4]'
    : 'bg-[#FAF5EA] border-[#E5DEC9] text-[#11261E]';

  return (
    <div className="space-y-4">
      <div className={`rounded-2xl border p-4 space-y-3 ${cardClass}`}>
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div>
            <h1 className="text-lg font-black flex items-center gap-2">
              <Compass className="w-5 h-5 text-[#0F5B44]" />
              <span>Trip Planner Integration</span>
            </h1>
            <p className="text-xs opacity-75">
              Offline itinerary viewer, add places from posts, and share or copy public itineraries
            </p>
          </div>
          <Link
            href="/"
            className="px-3 py-1.5 rounded-full bg-[#0F5B44] text-white text-xs font-bold"
          >
            Open Full Planner
          </Link>
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setTab('my')}
            className={`px-3 py-1.5 rounded-full text-xs font-bold border ${
              tab === 'my' ? 'bg-[#0F5B44] text-white border-[#0F5B44]' : inputClass
            }`}
          >
            My Trips &amp; Offline View ({myTrips.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('public')}
            className={`px-3 py-1.5 rounded-full text-xs font-bold border ${
              tab === 'public' ? 'bg-[#0F5B44] text-white border-[#0F5B44]' : inputClass
            }`}
          >
            Public Itineraries ({publicItineraries.length})
          </button>
        </div>
      </div>

      {statusMsg && (
        <div className="rounded-xl bg-emerald-600 text-white px-3 py-2 text-xs font-bold flex items-center gap-1.5">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{statusMsg}</span>
        </div>
      )}

      {/* Quick Add Place to Trip */}
      {myTrips.length > 0 && (
        <div className={`rounded-2xl border p-3.5 space-y-2 ${cardClass}`}>
          <p className="text-xs font-black flex items-center gap-1.5">
            <MapPin className="w-4 h-4 text-[#0F5B44]" />
            <span>Add a Destination / Place to Trip</span>
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selectedTripId}
              onChange={(e) => setSelectedTripId(e.target.value)}
              className={`min-w-0 max-w-full sm:max-w-[200px] px-3 py-2 rounded-xl border text-xs ${inputClass}`}
            >
              {myTrips.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={placeToAdd}
              onChange={(e) => setPlaceToAdd(e.target.value)}
              placeholder="Place name (e.g., Tungnath Temple)"
              className={`flex-1 min-w-[160px] px-3 py-2 rounded-xl border text-xs ${inputClass}`}
            />
            <button
              type="button"
              onClick={() => void handleAddPlace()}
              className="px-4 py-2 rounded-xl bg-[#0F5B44] text-white text-xs font-bold flex items-center justify-center gap-1 shrink-0 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add to Trip</span>
            </button>
          </div>
        </div>
      )}

      {loading ? (
        <div className={`rounded-2xl border p-8 text-center text-xs font-bold ${cardClass}`}>
          Loading trips...
        </div>
      ) : tab === 'my' ? (
        <div className="space-y-3">
          {myTrips.length === 0 ? (
            <div className={`rounded-2xl border p-6 text-center space-y-2 ${cardClass}`}>
              <p className="text-sm font-black">No Trips Found Locally</p>
              <p className="text-xs opacity-75">
                Create a trip in NIKDHARA or copy a public itinerary from the Community tab.
              </p>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {myTrips.map((t) => (
                  <div
                    key={t.id}
                    className={`rounded-2xl border p-3.5 space-y-2 ${
                      selectedTripId === t.id ? 'ring-2 ring-[#0F5B44]' : ''
                    } ${cardClass}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-black">{t.title}</p>
                        <p className="text-[11px] opacity-75">
                          {t.origin} → {t.destination}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedTripId(t.id)}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-bold shrink-0 whitespace-nowrap ${
                          darkMode ? 'bg-emerald-800 text-emerald-100' : 'bg-[#0F5B44]/10 text-[#0F5B44]'
                        }`}
                      >
                        View Days
                      </button>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[11px] opacity-90 flex-wrap">
                      <span className="flex items-center gap-1 whitespace-nowrap">
                        <Calendar className="w-3 h-3" />
                        <span>
                          {t.startDate} – {t.endDate}
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleSharePublic(t.id)}
                        className={`px-2.5 py-1 rounded-full border font-bold flex items-center gap-1 shrink-0 whitespace-nowrap ${
                          darkMode
                            ? 'border-emerald-400 text-emerald-200'
                            : 'border-[#0F5B44] text-[#0F5B44]'
                        }`}
                      >
                        <Share2 className="w-3 h-3" />
                        <span>Share Publicly</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {/* Offline Itinerary Viewer */}
              {selectedTripId && (
                <div className={`rounded-2xl border p-4 space-y-2.5 ${cardClass}`}>
                  <div className="flex items-center justify-between">
                    <h2 className="text-xs font-black flex items-center gap-1.5">
                      <WifiOff className="w-4 h-4 text-[#0F5B44]" />
                      <span>Offline Day-by-Day Itinerary</span>
                    </h2>
                    <span className="text-[11px] opacity-75">{offlineDays.length} day(s)</span>
                  </div>
                  {offlineDays.length === 0 ? (
                    <p className="text-xs opacity-70">No itinerary days saved for this trip yet.</p>
                  ) : (
                    <div className="space-y-2">
                      {offlineDays.map((d) => (
                        <div key={d.id} className={`rounded-xl border p-2.5 text-xs ${inputClass}`}>
                          <p className="font-black">
                            Day {d.dayNumber}: {d.title}
                          </p>
                          <p className="text-[11px] opacity-75">{d.location}</p>
                          {(d.details || d.subtitle) && (
                            <p className="text-[11px] mt-1 opacity-85">{d.details || d.subtitle}</p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {publicItineraries.length === 0 ? (
            <div className={`rounded-2xl border p-6 text-center space-y-2 ${cardClass}`}>
              <p className="text-sm font-black">No Public Itineraries Shared Yet</p>
              <p className="text-xs opacity-75">
                Share any of your trips from &ldquo;My Trips &amp; Offline View&rdquo; (personal
                tickets &amp; private expenses are never included).
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {publicItineraries.map((snap) => (
                <div key={snap.id} className={`rounded-2xl border p-4 space-y-2 ${cardClass}`}>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-black">{snap.title}</p>
                      <p className="text-[11px] opacity-75">
                        by @{snap.authorUsername} · {snap.totalDays} days
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleCopyItinerary(snap)}
                      className="px-3 py-1.5 rounded-full bg-[#0F5B44] text-white text-[11px] font-bold flex items-center gap-1"
                    >
                      <Copy className="w-3 h-3" />
                      <span>Copy Trip</span>
                    </button>
                  </div>
                  <p className="text-xs opacity-80">
                    {snap.origin} → {snap.destination} · {snap.travelStyle}
                  </p>
                  {snap.days.length > 0 && (
                    <p className="text-[11px] opacity-70">
                      Highlights: {snap.days.slice(0, 3).map((d) => d.title).join(' · ')}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function CommunityTripsPage() {
  return (
    <Suspense
      fallback={
        <div className="p-6 text-center text-xs font-bold opacity-75">Loading Trip Planner...</div>
      }
    >
      <CommunityTripsContent />
    </Suspense>
  );
}
