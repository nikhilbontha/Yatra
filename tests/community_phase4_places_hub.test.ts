import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  answerPlaceQuestion,
  askPlaceQuestion,
  getPlaceHubById,
  isPlaceFollowed,
  listPlaceQuestions,
  listPlaceReviews,
  searchPlacesForHub,
  submitPlaceReview,
  toggleFollowPlace,
} from '@/lib/community/places-hub-service';

describe('Phase 4: Places & Destination Hubs', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal('window', {});
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, String(v)),
    });
  });

  it('loads canonical Bharat destination with explicit source & lastUpdated attribution', () => {
    const results = searchPlacesForHub('Kedarnath', 5);
    expect(results.length).toBeGreaterThan(0);

    const hub = getPlaceHubById(results[0].id);
    expect(hub).not.toBeNull();
    expect(hub?.sourceName).toContain('NIKDHARA Canonical Bharat Atlas');
    expect(hub?.lastUpdated).toBeTruthy();
    expect(hub?.destination.coordinates.lat).toBeTypeOf('number');
  });

  it('toggles place follow status cleanly', async () => {
    const uid = 'user-place-test';
    const placeId = 'kedarnath';
    expect(await isPlaceFollowed(uid, placeId)).toBe(false);
    expect(await toggleFollowPlace(uid, placeId)).toBe(true);
    expect(await isPlaceFollowed(uid, placeId)).toBe(true);
    expect(await toggleFollowPlace(uid, placeId)).toBe(false);
  });

  it('persists place reviews and Q&A answers', async () => {
    const uid = 'user-place-test';
    const placeId = 'hampi';

    await submitPlaceReview({
      placeId,
      userId: uid,
      authorName: 'Nikhil',
      rating: 5,
      title: 'Amazing heritage',
      body: 'Sunrise at Matanga Hill is unforgettable.',
    });
    const revs = await listPlaceReviews(placeId);
    expect(revs).toHaveLength(1);
    expect(revs[0].rating).toBe(5);

    const q = await askPlaceQuestion({
      placeId,
      userId: uid,
      authorName: 'Nikhil',
      question: 'Best time for Virupaksha Temple?',
    });
    await answerPlaceQuestion({
      questionId: q.id,
      userId: 'user-2',
      authorName: 'Aarav',
      answer: '6:30 AM right after sunrise.',
    });
    const qs = await listPlaceQuestions(placeId);
    expect(qs).toHaveLength(1);
    expect(qs[0].answers).toHaveLength(1);
  });
});
