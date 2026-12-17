'use client';

import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Bookmark,
  CheckCircle2,
  Compass,
  Edit,
  HelpCircle,
  MapPin,
  MessageSquare,
  Search,
  Star,
} from 'lucide-react';
import { getSupabaseClient } from '@/lib/supabase';
import { syncSessionFromSupabaseUser } from '@/lib/auth';
import { getAllTrips } from '@/lib/db';
import { getEffectiveDestinationImageUrl } from '@/lib/destination-image-engine';
import type { Trip } from '@/types/trip';
import { useCommunityTheme } from '@/components/community/CommunityThemeContext';
import { PlaceMapPreview } from '@/components/community/PlaceMapPreview';
import { getCommunityProfile } from '@/lib/community/profile-service';
import {
  answerPlaceQuestion,
  askPlaceQuestion,
  getPlaceHubById,
  isPlaceFollowed,
  listPlaceQuestions,
  listPlaceReviews,
  PlaceQuestion,
  PlaceReview,
  searchPlacesForHub,
  submitPlaceCorrection,
  submitPlaceReview,
  toggleFollowPlace,
  toggleWishlistPlace,
} from '@/lib/community/places-hub-service';

type PlaceTab = 'overview' | 'photos' | 'reviews' | 'qa';

function PlaceHubContent() {
  const { darkMode } = useCommunityTheme();
  const router = useRouter();
  const searchParams = useSearchParams();
  const placeIdParam = searchParams.get('id');

  const hub = useMemo(() => getPlaceHubById(placeIdParam), [placeIdParam]);
  const dest = hub?.destination || null;

  const [query, setQuery] = useState('');
  const searchResults = useMemo(
    () => (query.trim() ? searchPlacesForHub(query, 8) : []),
    [query]
  );

  const [userId, setUserId] = useState<string | null>(null);
  const [userName, setUserName] = useState('Traveller');
  const [followed, setFollowed] = useState(false);
  const [wishlisted, setWishlisted] = useState(false);
  const [matchingTrips, setMatchingTrips] = useState<Trip[]>([]);

  const [activeTab, setActiveTab] = useState<PlaceTab>('overview');
  const [reviews, setReviews] = useState<PlaceReview[]>([]);
  const [questions, setQuestions] = useState<PlaceQuestion[]>([]);

  // Forms
  const [revRating, setRevRating] = useState(5);
  const [revTitle, setRevTitle] = useState('');
  const [revBody, setRevBody] = useState('');
  const [revMonth, setRevMonth] = useState('');
  const [newQuestion, setNewQuestion] = useState('');
  const [answerInputs, setAnswerInputs] = useState<Record<string, string>>({});
  const [correctionOpen, setCorrectionOpen] = useState(false);
  const [correctionText, setCorrectionText] = useState('');
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2600);
  };

  const loadHubData = useCallback(async () => {
    if (!dest) return;
    const sb = getSupabaseClient();
    const { data } = sb ? await sb.auth.getUser() : { data: { user: null } };
    const uid = data?.user?.id || null;
    if (data?.user) {
      syncSessionFromSupabaseUser(data.user);
    }
    setUserId(uid);
    setUserName(data?.user?.user_metadata?.full_name || data?.user?.email?.split('@')[0] || 'Traveller');

    const [revs, qs, trips] = await Promise.all([
      listPlaceReviews(dest.id),
      listPlaceQuestions(dest.id),
      getAllTrips().catch(() => []),
    ]);
    setReviews(revs);
    setQuestions(qs);

    const lowerName = dest.name.toLowerCase();
    const shortKeyword = (dest.shortName || dest.name)
      .toLowerCase()
      .replace(/\b(dham|temple|mandir|ghat|fort|lake|falls|beach)\b/g, '')
      .trim();
    const lowerState = dest.state.toLowerCase();
    setMatchingTrips(
      trips.filter((t) => {
        const hay = `${t.destination || ''} ${t.title || ''}`.toLowerCase();
        return (
          hay.includes(lowerName) ||
          (shortKeyword.length >= 4 && hay.includes(shortKeyword)) ||
          hay.includes(lowerState)
        );
      })
    );

    if (uid) {
      const [isFol, prof] = await Promise.all([
        isPlaceFollowed(uid, dest.id),
        getCommunityProfile(uid),
      ]);
      setFollowed(isFol);
      setWishlisted(Boolean(prof?.wishlistPlaces.includes(dest.name)));
    }
  }, [dest]);

  useEffect(() => {
    void loadHubData();
  }, [loadHubData]);

  const cardClass = darkMode
    ? 'border-[#1E3B32] bg-[#0F231E] text-[#F5EFE2]'
    : 'border-[#E2D5BD] bg-white text-[#0B3528]';

  if (!dest || !hub) {
    return (
      <div className={`rounded-3xl border p-8 text-center space-y-3 ${cardClass}`}>
        <h1 className="text-base font-black font-serif">Destination Not Found</h1>
        <Link href="/community" className="inline-block px-4 py-2 rounded-full bg-[#0F5B44] text-white text-xs font-bold">
          Back to Community
        </Link>
      </div>
    );
  }

  const heroImage = getEffectiveDestinationImageUrl(dest);

  return (
    <div className="space-y-4">
      {toast && (
        <div className="rounded-xl bg-[#0B3528] text-white px-4 py-2 text-xs font-bold shadow-md">
          {toast}
        </div>
      )}

      {/* Quick Destination Switcher */}
      <div className="relative">
        <Search className="w-4 h-4 absolute left-3.5 top-3 opacity-60" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search any Bharat destination (e.g. Kedarnath, Hampi, Varanasi)..."
          className={`w-full rounded-2xl border pl-10 pr-4 py-2.5 text-xs font-medium ${
            darkMode ? 'bg-[#0F231E] border-[#1E3B32] text-[#F5EFE2]' : 'bg-white border-[#E2D5BD] text-[#0B3528]'
          }`}
        />
        {searchResults.length > 0 && (
          <div className={`absolute z-20 mt-1 w-full rounded-2xl border shadow-xl overflow-hidden ${cardClass}`}>
            {searchResults.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setQuery('');
                  router.push(`/community/place?id=${encodeURIComponent(item.id)}`);
                }}
                className="w-full text-left px-3.5 py-2 text-xs hover:bg-black/5 dark:hover:bg-white/5 flex items-center justify-between cursor-pointer"
              >
                <span className="font-bold">{item.name}</span>
                <span className="text-[10px] opacity-70">{item.state}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Hero Card */}
      <div className={`rounded-3xl border overflow-hidden shadow-xs ${cardClass}`}>
        <div className="relative h-48 sm:h-56 bg-[#EFE7D6]">
          <img src={heroImage} alt={dest.name} className="w-full h-full object-cover" />
          <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent" />
          <div className="absolute bottom-3 left-4 right-4 text-white">
            <span className="px-2 py-0.5 rounded-full bg-white/20 backdrop-blur-xs text-[10px] font-bold">
              {dest.category}
            </span>
            <h1 className="text-xl font-black font-serif mt-1">{dest.name}</h1>
            <p className="text-xs text-white/90 flex items-center gap-1">
              <MapPin className="w-3.5 h-3.5" />
              {dest.district ? `${dest.district}, ` : ''}
              {dest.state}
            </p>
          </div>
        </div>

        <div className="p-4 space-y-3">
          {/* Source & Last-Updated Attribution */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px] opacity-80 bg-black/5 dark:bg-white/5 px-3 py-1.5 rounded-xl">
            <span className="inline-flex items-center gap-1 font-semibold">
              <CheckCircle2 className="w-3.5 h-3.5 text-[#167946]" />
              Source: {hub.sourceName}
            </span>
            <span>Last updated: {hub.lastUpdated}</span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={async () => {
                if (!userId) return showToast('Sign in to follow places');
                const next = await toggleFollowPlace(userId, dest.id);
                setFollowed(next);
                showToast(next ? `Following ${dest.name}` : `Unfollowed ${dest.name}`);
              }}
              className={`px-3.5 py-1.5 rounded-full text-xs font-bold cursor-pointer ${
                followed ? 'bg-[#0F5B44] text-white' : 'border border-[#E2D5BD] dark:border-[#1E3B32]'
              }`}
            >
              {followed ? 'Following Place' : 'Follow Place'}
            </button>
            <button
              type="button"
              onClick={async () => {
                if (!userId) return showToast('Sign in to save to wishlist');
                const next = await toggleWishlistPlace(userId, dest.name);
                setWishlisted(next);
                showToast(next ? 'Added to Wishlist' : 'Removed from Wishlist');
              }}
              className={`px-3.5 py-1.5 rounded-full text-xs font-bold inline-flex items-center gap-1 cursor-pointer ${
                wishlisted ? 'bg-amber-100 text-amber-900' : 'border border-[#E2D5BD] dark:border-[#1E3B32]'
              }`}
            >
              <Bookmark className="w-3.5 h-3.5" />
              {wishlisted ? 'Wishlisted' : 'Wishlist'}
            </button>
            <button
              type="button"
              onClick={() => setCorrectionOpen((v) => !v)}
              className="ml-auto px-3 py-1.5 rounded-full border border-[#E2D5BD] dark:border-[#1E3B32] text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <Edit className="w-3 h-3" /> Suggest Edit
            </button>
          </div>

          {correctionOpen && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!userId || !correctionText.trim()) return;
                await submitPlaceCorrection({
                  placeId: dest.id,
                  userId,
                  suggestion: correctionText,
                });
                setCorrectionText('');
                setCorrectionOpen(false);
                showToast('Correction submitted for review');
              }}
              className="space-y-2 pt-2 border-t border-[#E2D5BD] dark:border-[#1E3B32]"
            >
              <textarea
                rows={2}
                required
                value={correctionText}
                onChange={(e) => setCorrectionText(e.target.value)}
                placeholder="Share an accurate correction (timings, permits, route update)..."
                className="w-full rounded-xl border border-[#E2D5BD] dark:border-[#1E3B32] bg-transparent p-2 text-xs"
              />
              <button
                type="submit"
                className="px-3 py-1.5 rounded-full bg-[#0F5B44] text-white text-xs font-bold cursor-pointer"
              >
                Submit Correction
              </button>
            </form>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className={`rounded-3xl border overflow-hidden ${cardClass}`}>
        <div className="flex border-b border-[#E2D5BD] dark:border-[#1E3B32]">
          {([
            { id: 'overview', label: 'Overview', Icon: Compass },
            { id: 'photos', label: 'Photos & Reels', Icon: MapPin },
            { id: 'reviews', label: `Reviews (${reviews.length})`, Icon: Star },
            { id: 'qa', label: `Q&A (${questions.length})`, Icon: HelpCircle },
          ] as const).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`flex-1 py-2.5 px-2 text-[11px] font-bold inline-flex items-center justify-center gap-1 border-b-2 cursor-pointer ${
                activeTab === t.id
                  ? 'border-[#0F5B44] text-[#0F5B44] dark:border-amber-300 dark:text-amber-300'
                  : 'border-transparent opacity-70'
              }`}
            >
              <t.Icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
            </button>
          ))}
        </div>

        <div className="p-4 space-y-4 text-xs">
          {activeTab === 'overview' && (
            <>
              <p className="leading-relaxed">{dest.description || dest.summary}</p>
              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <div className="p-2.5 rounded-xl bg-black/5 dark:bg-white/5">
                  <p className="opacity-70">Recommended Duration</p>
                  <p className="font-bold">{dest.duration || 'Not listed — check Q&A'}</p>
                </div>
                <div className="p-2.5 rounded-xl bg-black/5 dark:bg-white/5">
                  <p className="opacity-70">Elevation</p>
                  <p className="font-bold">{dest.elevationMeters ? `${dest.elevationMeters} m` : 'N/A'}</p>
                </div>
              </div>

              <PlaceMapPreview
                lat={dest.coordinates.lat}
                lng={dest.coordinates.lng}
                name={dest.name}
              />

              {/* Matching NIKDHARA Trips */}
              <div className="space-y-2 pt-1">
                <h2 className="text-sm font-black font-serif">Matching NIKDHARA Trips</h2>
                {matchingTrips.length === 0 ? (
                  <p className="opacity-75">
                    No matching trips in your planner yet.{' '}
                    <Link href="/?nav=plan-trip" className="text-[#0F5B44] dark:text-amber-300 font-bold underline">
                      Plan a trip to {dest.name}
                    </Link>
                  </p>
                ) : (
                  matchingTrips.map((tr) => (
                    <div
                      key={tr.id}
                      className="p-3 rounded-2xl border border-[#E2D5BD] dark:border-[#1E3B32] flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="font-bold truncate">{tr.title}</p>
                        <p className="text-[11px] opacity-75 truncate">
                          {tr.origin} → {tr.destination}
                        </p>
                      </div>
                      <Link
                        href="/"
                        className="shrink-0 px-3 py-1.5 rounded-full bg-[#0F5B44] text-white text-[11px] font-bold"
                      >
                        View trip
                      </Link>
                    </div>
                  ))
                )}
              </div>
            </>
          )}

          {activeTab === 'photos' && (
            <div className="py-8 text-center space-y-2 opacity-80">
              <p>No community photos or reels tagged for {dest.name} yet.</p>
              <Link
                href="/community/create"
                className="inline-block px-4 py-2 rounded-full bg-[#0F5B44] text-white text-xs font-bold"
              >
                Share First Photo
              </Link>
            </div>
          )}

          {activeTab === 'reviews' && (
            <div className="space-y-4">
              {userId && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!revBody.trim()) return;
                    const created = await submitPlaceReview({
                      placeId: dest.id,
                      userId,
                      authorName: userName,
                      rating: revRating,
                      title: revTitle,
                      body: revBody,
                      visitedMonth: revMonth,
                    });
                    setReviews((prev) => [created, ...prev]);
                    setRevTitle('');
                    setRevBody('');
                    setRevMonth('');
                    showToast('Review published!');
                  }}
                  className="p-3 rounded-2xl border border-[#E2D5BD] dark:border-[#1E3B32] space-y-2"
                >
                  <p className="font-black">Write a Traveller Review</p>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-bold">Rating:</span>
                    {[1, 2, 3, 4, 5].map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => setRevRating(r)}
                        className={`px-2 py-0.5 rounded-lg text-[11px] font-bold cursor-pointer ${
                          revRating >= r ? 'bg-amber-400 text-[#0B3528]' : 'bg-black/5'
                        }`}
                      >
                        ★ {r}
                      </button>
                    ))}
                  </div>
                  <input
                    type="text"
                    value={revTitle}
                    onChange={(e) => setRevTitle(e.target.value)}
                    placeholder="Review headline (optional)"
                    className="w-full rounded-xl border border-[#E2D5BD] dark:border-[#1E3B32] bg-transparent px-3 py-1.5 text-xs"
                  />
                  <textarea
                    rows={2}
                    required
                    value={revBody}
                    onChange={(e) => setRevBody(e.target.value)}
                    placeholder="Share practical stay, route, food, or darshan tips..."
                    className="w-full rounded-xl border border-[#E2D5BD] dark:border-[#1E3B32] bg-transparent p-2 text-xs"
                  />
                  <button
                    type="submit"
                    className="px-4 py-1.5 rounded-full bg-[#0F5B44] text-white text-xs font-bold cursor-pointer"
                  >
                    Post Review
                  </button>
                </form>
              )}

              {reviews.length === 0 ? (
                <p className="text-center py-4 opacity-75">No reviews yet. Be the first traveller to review {dest.name}.</p>
              ) : (
                reviews.map((r) => (
                  <div
                    key={r.id}
                    className="p-3 rounded-2xl border border-[#E2D5BD] dark:border-[#1E3B32] space-y-1"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold">{r.authorName}</span>
                      <span className="text-amber-600 font-black">{'★'.repeat(r.rating)}</span>
                    </div>
                    {r.title && <p className="font-bold">{r.title}</p>}
                    <p className="opacity-85">{r.body}</p>
                  </div>
                ))
              )}
            </div>
          )}

          {activeTab === 'qa' && (
            <div className="space-y-4">
              {userId && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!newQuestion.trim()) return;
                    const created = await askPlaceQuestion({
                      placeId: dest.id,
                      userId,
                      authorName: userName,
                      question: newQuestion,
                    });
                    setQuestions((prev) => [created, ...prev]);
                    setNewQuestion('');
                    showToast('Question posted!');
                  }}
                  className="flex gap-2"
                >
                  <input
                    type="text"
                    required
                    value={newQuestion}
                    onChange={(e) => setNewQuestion(e.target.value)}
                    placeholder={`Ask travellers about ${dest.name}...`}
                    className="flex-1 rounded-xl border border-[#E2D5BD] dark:border-[#1E3B32] bg-transparent px-3 py-2 text-xs"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-xl bg-[#0F5B44] text-white text-xs font-bold cursor-pointer"
                  >
                    Ask
                  </button>
                </form>
              )}

              {questions.length === 0 ? (
                <p className="text-center py-4 opacity-75">No questions yet for {dest.name}.</p>
              ) : (
                questions.map((q) => (
                  <div
                    key={q.id}
                    className="p-3 rounded-2xl border border-[#E2D5BD] dark:border-[#1E3B32] space-y-2"
                  >
                    <p className="font-bold flex items-start gap-1.5">
                      <MessageSquare className="w-3.5 h-3.5 text-[#167946] shrink-0 mt-0.5" />
                      <span>{q.question}</span>
                    </p>
                    <p className="text-[10px] opacity-70">Asked by {q.authorName}</p>
                    {q.answers.length > 0 && (
                      <div className="pl-3 border-l-2 border-[#E2D5BD] space-y-1.5">
                        {q.answers.map((a) => (
                          <div key={a.id} className="text-[11px]">
                            <span className="font-bold">{a.authorName}: </span>
                            <span>{a.answer}</span>
                          </div>
                        ))}
                      </div>
                    )}
                    {userId && (
                      <div className="flex gap-1.5 pt-1">
                        <input
                          type="text"
                          value={answerInputs[q.id] || ''}
                          onChange={(e) =>
                            setAnswerInputs((prev) => ({ ...prev, [q.id]: e.target.value }))
                          }
                          placeholder="Write an answer..."
                          className="flex-1 rounded-lg border border-[#E2D5BD] dark:border-[#1E3B32] bg-transparent px-2.5 py-1 text-[11px]"
                        />
                        <button
                          type="button"
                          onClick={async () => {
                            const txt = (answerInputs[q.id] || '').trim();
                            if (!txt) return;
                            const ans = await answerPlaceQuestion({
                              questionId: q.id,
                              userId,
                              authorName: userName,
                              answer: txt,
                            });
                            setQuestions((prev) =>
                              prev.map((item) =>
                                item.id === q.id
                                  ? { ...item, answers: [...item.answers, ans] }
                                  : item
                              )
                            );
                            setAnswerInputs((prev) => ({ ...prev, [q.id]: '' }));
                          }}
                          className="px-3 py-1 rounded-lg bg-[#0F5B44] text-white text-[11px] font-bold cursor-pointer"
                        >
                          Reply
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function CommunityPlacePage() {
  return (
    <Suspense fallback={<div className="h-56 rounded-3xl bg-black/5 animate-pulse" />}>
      <PlaceHubContent />
    </Suspense>
  );
}
