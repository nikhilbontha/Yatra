import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect } from 'vitest';
import {
  addNestedComment,
  addStoryToHighlight,
  computeTravelPassportFromTrips,
  createInitialCommunityState,
  deleteOwnComment,
  deleteOwnPost,
  editOwnPost,
  expireAndArchiveStories,
  filterCommunityPosts,
  getActiveStories,
  loadCommunityState,
  markStoryViewed,
  pushNotification,
  saveCommunityState,
  togglePostLike,
  togglePostSave,
} from '@/lib/community-engine';
import type { CommunityStory, CommunityTripRef, EphemeralStory } from '@/lib/community-engine';
import { CommunityView } from '@/components/views/CommunityView';

const sampleRealPosts: CommunityStory[] = [
  {
    id: 'post-real-1',
    author: 'Nikhil B',
    username: 'nikhil_b',
    region: 'temples',
    postType: 'carousel',
    location: 'Rameswaram, Tamil Nadu',
    title: '22 Sacred Theerthams at Dawn',
    summary: 'Early morning darshan at Ramanathaswamy Temple.',
    cover: '/images/covers/india-temples.jpg',
    hashtags: ['#Rameswaram', '#Pilgrimage'],
    likes: 12,
    audience: 'Public',
    comments: [],
  },
  {
    id: 'post-real-2',
    author: 'Aarav K',
    username: 'aarav_k',
    region: 'mountains',
    postType: 'photo',
    location: 'Kedarnath, Uttarakhand',
    title: 'Kedarnath Morning Trek',
    summary: 'Crisp mountain air along the Mandakini river.',
    cover: '/images/covers/india-himalayas.jpg',
    hashtags: ['#Kedarnath', '#Himalayas'],
    likes: 25,
    audience: 'Public',
    comments: [],
  },
];

describe('NIKDHARA Community — Clean Empty Start & Instagram Social Workflows', () => {
  it('starts completely clean with zero temporary/demo posts, stories, reels, or fake counts', () => {
    const state = createInitialCommunityState('Nikhil');
    expect(state.stories).toEqual([]);
    expect(state.ephemeralStories).toEqual([]);
    expect(state.reels).toEqual([]);
    expect(state.threads).toEqual([]);
    expect(state.notifications).toEqual([]);
    expect(state.following).toEqual([]);
    expect(state.profile.followersCount).toBe(0);
    expect(state.profile.followingCount).toBe(0);
  });

  it('filters posts by For You, Following, Trending, Pilgrimage, blocked authors & hashtags', () => {
    const followingOnly = filterCommunityPosts(sampleRealPosts, 'Following', ['Nikhil B'], [], '');
    expect(followingOnly.every((p) => p.author === 'Nikhil B')).toBe(true);

    const trending = filterCommunityPosts(sampleRealPosts, 'Trending', [], [], '');
    expect(trending[0].likes).toBeGreaterThanOrEqual(trending[1].likes);

    const pilgrimage = filterCommunityPosts(sampleRealPosts, 'Pilgrimage', [], [], '');
    expect(pilgrimage.some((p) => p.title.includes('22 Sacred Theerthams'))).toBe(true);

    const unblocked = filterCommunityPosts(sampleRealPosts, 'For You', [], ['Nikhil B'], '');
    expect(unblocked.some((p) => p.author === 'Nikhil B')).toBe(false);

    const byHashtag = filterCommunityPosts(sampleRealPosts, 'For You', [], [], '#Rameswaram');
    expect(byHashtag.length).toBe(1);
    expect(byHashtag[0].location).toContain('Rameswaram');
  });

  it('toggles likes, bookmarks, nested comments, and edits/deletes own posts & comments', () => {
    const postId = sampleRealPosts[0].id;
    const initialLikes = sampleRealPosts[0].likes;

    const liked = togglePostLike(sampleRealPosts, postId);
    expect(liked[0].likedByMe).toBe(true);
    expect(liked[0].likes).toBe(initialLikes + 1);

    const unliked = togglePostLike(liked, postId);
    expect(unliked[0].likedByMe).toBe(false);
    expect(unliked[0].likes).toBe(initialLikes);

    const saved = togglePostSave(unliked, postId);
    expect(saved[0].savedByMe).toBe(true);

    const withComment = addNestedComment(saved, postId, 'Nikhil B', 'Great morning darshan tip!');
    const added = withComment[0].comments?.find((c) => c.author === 'Nikhil B');
    expect(added).toBeDefined();

    const withReply = addNestedComment(withComment, postId, 'Aarav K', 'Thank you!', added?.id);
    const parent = withReply[0].comments?.find((c) => c.id === added?.id);
    expect(parent?.replies?.length).toBe(1);

    const afterDeleteComment = deleteOwnComment(withReply, postId, added!.id, 'Nikhil B');
    expect(afterDeleteComment[0].comments?.some((c) => c.id === added!.id)).toBe(false);

    const edited = editOwnPost(sampleRealPosts, postId, 'Nikhil B', { title: 'Updated Title' });
    expect(edited[0].title).toBe('Updated Title');

    const cannotDeleteOther = deleteOwnPost(sampleRealPosts, 'post-real-2', 'Nikhil B');
    expect(cannotDeleteOther.length).toBe(sampleRealPosts.length);

    const deletedOwn = deleteOwnPost(edited, postId, 'Nikhil B');
    expect(deletedOwn.some((p) => p.id === postId)).toBe(false);
  });

  it('handles 24-hour story expiry, viewer tracking, highlights & duplicate-safe notifications', () => {
    const now = Date.now();
    const activeStory: EphemeralStory = {
      id: 'st-real-1',
      author: 'Nikhil B',
      username: 'nikhil_b',
      avatarLabel: 'NB',
      location: 'Rameswaram',
      caption: 'Sunrise darshan',
      cover: '/images/covers/india-temples.jpg',
      viewersCount: 0,
      replies: [],
      expiresAt: new Date(now + 3600_000).toISOString(),
    };
    const expiredStory: EphemeralStory = {
      ...activeStory,
      id: 'st-expired',
      expiresAt: new Date(now - 60_000).toISOString(),
    };
    const state = {
      ...createInitialCommunityState('Nikhil'),
      ephemeralStories: [expiredStory, activeStory],
    };

    const active = getActiveStories(state.ephemeralStories, now);
    expect(active.some((s) => s.id === 'st-expired')).toBe(false);

    const archivedState = expireAndArchiveStories(state, now);
    expect(archivedState.ephemeralStories.some((s) => s.id === 'st-expired')).toBe(false);
    expect(archivedState.archivedStories.some((s) => s.id === 'st-expired')).toBe(true);

    const s1 = markStoryViewed(archivedState, activeStory.id, 'Nikhil');
    const v1 = s1.ephemeralStories[0].viewersCount;
    const s2 = markStoryViewed(s1, activeStory.id, 'Nikhil');
    expect(s2.ephemeralStories[0].viewersCount).toBe(v1);

    const withHl = addStoryToHighlight(s2, expiredStory, '2026 Travels');
    expect(withHl.highlights.some((h) => h.title === '2026 Travels')).toBe(true);

    const n1 = pushNotification(withHl, { type: 'like', text: 'Aarav liked your post', targetPostId: 'post-real-1' });
    const n2 = pushNotification(n1, { type: 'like', text: 'Aarav liked your post', targetPostId: 'post-real-1' });
    expect(n2.notifications.length).toBe(n1.notifications.length);
  });

  it('computes Travel Passport strictly from completed trips and genuine activity', () => {
    const state = createInitialCommunityState('Nikhil');
    const trips = [
      {
        id: 't1',
        title: 'Tamil Nadu Temple Yatra',
        origin: 'Hyderabad',
        destination: 'Rameswaram · Madurai',
        startDate: '2026-01-01',
        endDate: '2026-01-05',
        status: 'completed',
      },
      {
        id: 't2',
        title: 'Planned Goa Trip',
        origin: 'Hyderabad',
        destination: 'Goa',
        startDate: '2026-12-20',
        endDate: '2026-12-25',
        status: 'planning',
      },
    ] as CommunityTripRef[];

    const passport = computeTravelPassportFromTrips(trips, state, 'Nikhil');
    expect(passport.completedTripsCount).toBe(1);
    expect(passport.visitedDestinations).toContain('Rameswaram');
    expect(passport.visitedDestinations).not.toContain('Goa');
    expect(passport.achievements.find((a) => a.id === 'ach-first')?.earned).toBe(true);
    expect(passport.achievements.find((a) => a.id === 'ach-pilgrim')?.earned).toBe(true);
  });

  it('persists and loads community state cleanly', () => {
    const state = createInitialCommunityState('Nikhil');
    state.profile.bio = 'Custom Bharat traveller bio';
    saveCommunityState(state);

    const loaded = loadCommunityState('Nikhil');
    expect(loaded.profile.bio).toBe('Custom Bharat traveller bio');
  });

  it('renders CommunityView with clean empty state & all 6 Instagram navigation tabs', () => {
    const html = renderToStaticMarkup(React.createElement(CommunityView, { currentUserName: 'Nikhil' }));
    expect(html).toContain('NIKDHARA Community');
    expect(html).toContain('Your travel community starts here.');
    expect(html).toContain('Create Your First Post');
    expect(html).toContain('Your Story');
    for (const nav of ['Home', 'Explore', 'Reels', 'Create', 'Messages', 'Profile']) {
      expect(html).toContain(nav);
    }
  });
});
