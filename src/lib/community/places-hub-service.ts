import { getCanonicalDestinations } from '@/lib/destination-classification';
import type { AtlasDestination } from '@/lib/atlas-data';
import { getSupabaseClient } from '@/lib/supabase';
import { scopeStorageKey } from '@/lib/user-isolation';
import { getCommunityProfile, upsertCommunityProfile } from './profile-service';

export interface PlaceReview {
  id: string;
  placeId: string;
  userId: string;
  authorName: string;
  rating: number;
  title: string;
  body: string;
  visitedMonth: string;
  createdAt: string;
}

export interface PlaceAnswer {
  id: string;
  questionId: string;
  userId: string;
  authorName: string;
  answer: string;
  upvotes: number;
  createdAt: string;
}

export interface PlaceQuestion {
  id: string;
  placeId: string;
  userId: string;
  authorName: string;
  question: string;
  bestAnswerId?: string;
  answers: PlaceAnswer[];
  createdAt: string;
}

export interface PlaceHubRecord {
  destination: AtlasDestination;
  sourceName: string;
  lastUpdated: string;
}

interface LocalPlaceHubStore {
  follows: Record<string, string[]>; // userId -> placeId[]
  reviews: PlaceReview[];
  questions: PlaceQuestion[];
  corrections: { id: string; placeId: string; userId: string; suggestion: string; createdAt: string }[];
}

function readLocalStore(): LocalPlaceHubStore {
  if (typeof window === 'undefined') {
    return { follows: {}, reviews: [], questions: [], corrections: [] };
  }
  try {
    const raw = localStorage.getItem(scopeStorageKey('nikdhara_place_hub_v1', 'global'));
    if (raw) return JSON.parse(raw) as LocalPlaceHubStore;
  } catch {}
  return { follows: {}, reviews: [], questions: [], corrections: [] };
}

function writeLocalStore(store: LocalPlaceHubStore): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(
      scopeStorageKey('nikdhara_place_hub_v1', 'global'),
      JSON.stringify(store)
    );
  } catch {}
}

export function getPlaceHubById(placeId?: string | null): PlaceHubRecord | null {
  const all = getCanonicalDestinations();
  if (all.length === 0) return null;
  const target = placeId
    ? all.find((d) => d.id === placeId || d.name.toLowerCase() === placeId.toLowerCase())
    : all[0];
  if (!target) return null;
  return {
    destination: target,
    sourceName: 'NIKDHARA Canonical Bharat Atlas',
    lastUpdated: '2026-12-17',
  };
}

export function searchPlacesForHub(query: string, limit = 12): AtlasDestination[] {
  const all = getCanonicalDestinations();
  const q = query.trim().toLowerCase();
  if (!q) return all.slice(0, limit);
  return all
    .filter(
      (d) =>
        d.name.toLowerCase().includes(q) ||
        d.state.toLowerCase().includes(q) ||
        (d.district || '').toLowerCase().includes(q) ||
        d.category.toLowerCase().includes(q)
    )
    .slice(0, limit);
}

export async function isPlaceFollowed(userId: string, placeId: string): Promise<boolean> {
  if (!userId || !placeId) return false;
  const sb = getSupabaseClient();
  if (sb) {
    try {
      const { data, error } = await sb
        .from('place_follows')
        .select('place_id')
        .eq('user_id', userId)
        .eq('place_id', placeId)
        .maybeSingle();
      if (!error && data) return true;
    } catch {}
  }
  const store = readLocalStore();
  return (store.follows[userId] || []).includes(placeId);
}

export async function toggleFollowPlace(userId: string, placeId: string): Promise<boolean> {
  if (!userId || !placeId) return false;
  const store = readLocalStore();
  const cur = store.follows[userId] || [];
  const exists = cur.includes(placeId);
  store.follows[userId] = exists ? cur.filter((id) => id !== placeId) : [...cur, placeId];
  writeLocalStore(store);

  const sb = getSupabaseClient();
  if (sb) {
    try {
      if (exists) {
        await sb.from('place_follows').delete().eq('user_id', userId).eq('place_id', placeId);
      } else {
        await sb.from('place_follows').upsert({ user_id: userId, place_id: placeId });
      }
    } catch {}
  }
  return !exists;
}

export async function toggleWishlistPlace(userId: string, placeName: string): Promise<boolean> {
  if (!userId || !placeName) return false;
  const prof = await getCommunityProfile(userId);
  if (!prof) return false;
  const exists = prof.wishlistPlaces.includes(placeName);
  const nextWishlist = exists
    ? prof.wishlistPlaces.filter((p) => p !== placeName)
    : [...prof.wishlistPlaces, placeName];
  await upsertCommunityProfile({ ...prof, wishlistPlaces: nextWishlist });
  return !exists;
}

export async function listPlaceReviews(placeId: string): Promise<PlaceReview[]> {
  const sb = getSupabaseClient();
  if (sb) {
    try {
      const { data, error } = await sb
        .from('place_reviews')
        .select('*')
        .eq('place_id', placeId)
        .order('created_at', { ascending: false })
        .limit(30);
      if (!error && Array.isArray(data)) {
        return data.map((r: any) => ({
          id: r.id,
          placeId: r.place_id,
          userId: r.user_id,
          authorName: r.author_name,
          rating: Number(r.rating),
          title: r.title || '',
          body: r.body,
          visitedMonth: r.visited_month || '',
          createdAt: r.created_at,
        }));
      }
    } catch {}
  }
  return readLocalStore().reviews.filter((r) => r.placeId === placeId);
}

export async function submitPlaceReview(input: {
  placeId: string;
  userId: string;
  authorName: string;
  rating: number;
  title?: string;
  body: string;
  visitedMonth?: string;
}): Promise<PlaceReview> {
  const review: PlaceReview = {
    id: `rev-${Date.now().toString(36)}`,
    placeId: input.placeId,
    userId: input.userId,
    authorName: input.authorName,
    rating: Math.max(1, Math.min(5, Math.round(input.rating))),
    title: (input.title || '').trim(),
    body: input.body.trim(),
    visitedMonth: (input.visitedMonth || '').trim(),
    createdAt: new Date().toISOString(),
  };
  const store = readLocalStore();
  store.reviews.unshift(review);
  writeLocalStore(store);

  const sb = getSupabaseClient();
  if (sb) {
    try {
      await sb.from('place_reviews').insert({
        place_id: review.placeId,
        user_id: review.userId,
        author_name: review.authorName,
        rating: review.rating,
        title: review.title,
        body: review.body,
        visited_month: review.visitedMonth,
      });
    } catch {}
  }
  return review;
}

export async function listPlaceQuestions(placeId: string): Promise<PlaceQuestion[]> {
  const sb = getSupabaseClient();
  if (sb) {
    try {
      const { data, error } = await sb
        .from('place_questions')
        .select('*')
        .eq('place_id', placeId)
        .order('created_at', { ascending: false })
        .limit(30);
      if (!error && Array.isArray(data)) {
        const qIds = data.map((q: any) => q.id);
        let answers: any[] = [];
        if (qIds.length > 0) {
          const { data: ansData } = await sb
            .from('place_answers')
            .select('*')
            .in('question_id', qIds)
            .order('created_at', { ascending: true });
          if (Array.isArray(ansData)) answers = ansData;
        }
        return data.map((q: any) => ({
          id: q.id,
          placeId: q.place_id,
          userId: q.user_id,
          authorName: q.author_name,
          question: q.question,
          bestAnswerId: q.best_answer_id || undefined,
          createdAt: q.created_at,
          answers: answers
            .filter((a) => a.question_id === q.id)
            .map((a) => ({
              id: a.id,
              questionId: a.question_id,
              userId: a.user_id,
              authorName: a.author_name,
              answer: a.answer,
              upvotes: Number(a.upvotes || 0),
              createdAt: a.created_at,
            })),
        }));
      }
    } catch {}
  }
  return readLocalStore().questions.filter((q) => q.placeId === placeId);
}

export async function askPlaceQuestion(input: {
  placeId: string;
  userId: string;
  authorName: string;
  question: string;
}): Promise<PlaceQuestion> {
  const q: PlaceQuestion = {
    id: `q-${Date.now().toString(36)}`,
    placeId: input.placeId,
    userId: input.userId,
    authorName: input.authorName,
    question: input.question.trim(),
    answers: [],
    createdAt: new Date().toISOString(),
  };
  const store = readLocalStore();
  store.questions.unshift(q);
  writeLocalStore(store);

  const sb = getSupabaseClient();
  if (sb) {
    try {
      await sb.from('place_questions').insert({
        place_id: q.placeId,
        user_id: q.userId,
        author_name: q.authorName,
        question: q.question,
      });
    } catch {}
  }
  return q;
}

export async function answerPlaceQuestion(input: {
  questionId: string;
  userId: string;
  authorName: string;
  answer: string;
}): Promise<PlaceAnswer> {
  const ans: PlaceAnswer = {
    id: `ans-${Date.now().toString(36)}`,
    questionId: input.questionId,
    userId: input.userId,
    authorName: input.authorName,
    answer: input.answer.trim(),
    upvotes: 0,
    createdAt: new Date().toISOString(),
  };
  const store = readLocalStore();
  store.questions = store.questions.map((q) =>
    q.id === input.questionId ? { ...q, answers: [...q.answers, ans] } : q
  );
  writeLocalStore(store);

  const sb = getSupabaseClient();
  if (sb) {
    try {
      await sb.from('place_answers').insert({
        question_id: ans.questionId,
        user_id: ans.userId,
        author_name: ans.authorName,
        answer: ans.answer,
      });
    } catch {}
  }
  return ans;
}

export async function submitPlaceCorrection(input: {
  placeId: string;
  userId: string;
  suggestion: string;
}): Promise<void> {
  const store = readLocalStore();
  store.corrections.unshift({
    id: `corr-${Date.now().toString(36)}`,
    placeId: input.placeId,
    userId: input.userId,
    suggestion: input.suggestion.trim(),
    createdAt: new Date().toISOString(),
  });
  writeLocalStore(store);
  const sb = getSupabaseClient();
  if (sb) {
    try {
      await sb.from('place_corrections').insert({
        place_id: input.placeId,
        user_id: input.userId,
        suggestion: input.suggestion.trim(),
      });
    } catch {}
  }
}
