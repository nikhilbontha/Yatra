import { describe, expect, it } from 'vitest';
import {
  canViewerSeeStory,
  CommunityStoryItem,
  isStoryExpired,
} from '@/lib/community/stories-reels-service';

function makeStory(overrides: Partial<CommunityStoryItem> = {}): CommunityStoryItem {
  const now = Date.now();
  return {
    id: 'st-1',
    userId: 'author-1',
    authorName: 'Aarav',
    authorUsername: 'aarav',
    mediaType: 'image',
    bucketId: 'community-public-media',
    storagePath: 'author-1/stories/st-1.jpg',
    mediaUrl: 'https://example.com/st-1.jpg',
    interactiveType: 'none',
    audience: 'everyone',
    hiddenFromUserIds: [],
    viewerIds: [],
    reactions: [],
    replies: [],
    createdAt: new Date(now).toISOString(),
    expiresAt: new Date(now + 24 * 3600 * 1000).toISOString(),
    ...overrides,
  };
}

describe('Phase 6: Stories & Reels logic', () => {
  it('marks stories past 24h expiresAt as expired', () => {
    const now = Date.now();
    expect(isStoryExpired(new Date(now - 1000).toISOString(), now)).toBe(true);
    expect(isStoryExpired(new Date(now + 60_000).toISOString(), now)).toBe(false);
  });

  it('enforces Close Friends and hiddenFromUserIds visibility rules', () => {
    const cfStory = makeStory({
      audience: 'close_friends',
      bucketId: 'community-private-media',
      hiddenFromUserIds: ['blocked-u'],
    });
    expect(canViewerSeeStory(cfStory, 'author-1', [])).toBe(true);
    expect(canViewerSeeStory(cfStory, 'friend-1', ['friend-1'])).toBe(true);
    expect(canViewerSeeStory(cfStory, 'stranger-1', ['friend-1'])).toBe(false);
    expect(canViewerSeeStory(cfStory, 'blocked-u', ['blocked-u'])).toBe(false);
  });
});
