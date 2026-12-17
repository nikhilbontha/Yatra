import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  addCommunityComment,
  containsOffensiveWords,
  deleteCommunityComment,
  editCommunityPost,
  extractHashtagsAndMentions,
  getCommunityPostById,
  listCommunityFeedPage,
  listPostComments,
  listPostDrafts,
  markPostNotInterested,
  pinCommunityComment,
  publishCommunityPost,
  savePostDraft,
  softDeletePost,
  toggleArchivePost,
  toggleCommunityPostLike,
  togglePinPost,
  toggleSavePostToCollection,
} from '@/lib/community/posts-feed-service';

describe('Phase 5: Create Posts, Private Media Routing & Home Feed', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal('window', {});
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, String(v)),
    });
  });

  const userA = 'user-post-a';
  const userB = 'user-post-b';

  it('extracts hashtags & mentions and blocks offensive comments', () => {
    const { hashtags, mentions } = extractHashtagsAndMentions(
      'Sunrise at #Kedarnath with @aarav #Himalayas'
    );
    expect(hashtags).toEqual(['#kedarnath', '#himalayas']);
    expect(mentions).toEqual(['aarav']);
    expect(containsOffensiveWords('Great trip!')).toBe(false);
    expect(containsOffensiveWords('Click spam_scam_test now')).toBe(true);
  });

  it('routes followers/private media to community-private-media and public to community-public-media', async () => {
    const blob = new Blob(['img'], { type: 'image/jpeg' });
    const pubPost = await publishCommunityPost({
      userId: userA,
      authorName: 'Nikhil',
      authorUsername: 'nikhil.yatra',
      authorIsPrivate: false,
      caption: 'Public Kedarnath view #Kedarnath',
      visibility: 'public',
      peopleTags: [],
      allowComments: true,
      hideLikeCount: false,
      mediaFiles: [{ blob, previewUrl: 'data:image/jpeg;base64,AA', mediaType: 'photo', altText: 'Temple' }],
    });
    expect(pubPost.media[0].bucketId).toBe('community-public-media');

    const privPost = await publishCommunityPost({
      userId: userA,
      authorName: 'Nikhil',
      authorUsername: 'nikhil.yatra',
      authorIsPrivate: false,
      caption: 'Followers only',
      visibility: 'followers',
      peopleTags: [],
      allowComments: true,
      hideLikeCount: false,
      mediaFiles: [{ blob, previewUrl: 'data:image/jpeg;base64,BB', mediaType: 'photo', altText: 'Private' }],
    });
    expect(privPost.media[0].bucketId).toBe('community-private-media');

    // User B cannot see User A's followers-only post without following
    const feedB = await listCommunityFeedPage({ viewerId: userB, feedTab: 'for_you' });
    expect(feedB.items.some((p) => p.id === pubPost.id)).toBe(true);
    expect(feedB.items.some((p) => p.id === privPost.id)).toBe(false);
  });

  it('supports drafts, likes, threaded comments, pin, archive, save collections, not interested, and soft delete', async () => {
    savePostDraft(userA, {
      id: 'd1',
      caption: 'Draft caption',
      visibility: 'public',
      allowComments: true,
      hideLikeCount: false,
      updatedAt: new Date().toISOString(),
    });
    expect(listPostDrafts(userA)).toHaveLength(1);

    const blob = new Blob(['img'], { type: 'image/jpeg' });
    const post = await publishCommunityPost({
      userId: userA,
      authorName: 'Nikhil',
      authorUsername: 'nikhil.yatra',
      authorIsPrivate: false,
      caption: 'Original caption',
      visibility: 'public',
      peopleTags: [],
      allowComments: true,
      hideLikeCount: false,
      mediaFiles: [{ blob, previewUrl: 'data:image/jpeg;base64,AA', mediaType: 'photo', altText: 'Alt' }],
    });

    const like1 = await toggleCommunityPostLike(post.id, userB);
    expect(like1).toEqual({ liked: true, likesCount: 1 });

    const c1 = await addCommunityComment({
      postId: post.id,
      userId: userB,
      authorName: 'Aarav',
      authorUsername: 'aarav',
      body: 'Lovely view!',
    });
    const reply = await addCommunityComment({
      postId: post.id,
      userId: userA,
      authorName: 'Nikhil',
      authorUsername: 'nikhil.yatra',
      body: 'Thank you!',
      parentId: c1.id,
    });
    await pinCommunityComment(c1.id, userA);
    expect((await listPostComments(post.id)).find((c) => c.id === c1.id)?.isPinned).toBe(true);
    await deleteCommunityComment(reply.id, userA, userA);
    expect(await listPostComments(post.id)).toHaveLength(1);

    await editCommunityPost(post.id, userA, { caption: 'Updated caption' });
    expect((await getCommunityPostById(post.id))?.caption).toBe('Updated caption');

    expect(await togglePinPost(post.id, userA)).toBe(true);
    expect(toggleSavePostToCollection(userB, post.id, 'Temples')).toBe(true);

    markPostNotInterested(userB, post.id);
    const feedB = await listCommunityFeedPage({ viewerId: userB, feedTab: 'for_you' });
    expect(feedB.items.some((p) => p.id === post.id)).toBe(false);

    expect(await toggleArchivePost(post.id, userA)).toBe(true);
    await softDeletePost(post.id, userA);
    expect(await getCommunityPostById(post.id)).toBeNull();
  });
});
