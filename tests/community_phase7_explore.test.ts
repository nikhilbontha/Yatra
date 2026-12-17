import { describe, expect, it } from 'vitest';
import { computeExploreRankScore } from '@/lib/community/explore-search-service';
import { CommunityPostRecord } from '@/lib/community/posts-feed-service';

function makePost(overrides: Partial<CommunityPostRecord> = {}): CommunityPostRecord {
  const now = new Date().toISOString();
  return {
    id: 'p-1',
    userId: 'u-1',
    authorName: 'Meera',
    authorUsername: 'meera',
    postType: 'photo',
    visibility: 'public',
    caption: 'Morning aarti at Kedarnath temple',
    hashtags: ['#kedarnath', '#uttarakhand'],
    mentions: [],
    placeName: 'Kedarnath',
    peopleTags: [],
    allowComments: true,
    hideLikeCount: false,
    isArchived: false,
    isPinned: false,
    likesCount: 5,
    likedByMe: false,
    savedByMe: false,
    commentsCount: 2,
    media: [],
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

describe('Phase 7: Explore & Search explainable ranking', () => {
  it('ranks hashtag/place matches higher and provides clear reasons', () => {
    const now = Date.now();
    const matching = makePost({ createdAt: new Date(now - 3600 * 1000).toISOString() });
    const unrelated = makePost({
      id: 'p-2',
      caption: 'Beach sunset in Goa',
      hashtags: ['#goa'],
      placeName: 'Goa',
      likesCount: 0,
      commentsCount: 0,
      createdAt: new Date(now - 200 * 3600 * 1000).toISOString(),
    });

    const r1 = computeExploreRankScore(matching, 'kedarnath', now);
    const r2 = computeExploreRankScore(unrelated, 'kedarnath', now);

    expect(r1.score).toBeGreaterThan(r2.score);
    expect(r1.reasons.some((r) => r.includes('#kedarnath'))).toBe(true);
    expect(r1.reasons.some((r) => r.includes('Recent'))).toBe(true);
  });
});
