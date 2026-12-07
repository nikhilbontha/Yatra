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
import type { CommunityTripRef } from '@/lib/community-engine';
import { CommunityView } from '@/components/views/CommunityView';

describe('NIKDHARA Community — Full Social Network Workflows', () => {
  it('filters posts by For You, Following, Trending, Pilgrimage, blocked authors & hashtags', () => {
    const state = createInitialCommunityState('Nikhil');

    const followingOnly = filterCommunityPosts(state.stories, 'Following', ['Meera Venkatesh'], [], '');
    expect(followingOnly.every((p) => p.author === 'Meera Venkatesh')).toBe(true);

    const trending = filterCommunityPosts(state.stories, 'Trending', [], [], '');
    expect(trending[0].likes).toBeGreaterThanOrEqual(trending[1].likes);

    const pilgrimage = filterCommunityPosts(state.stories, 'Pilgrimage', [], [], '');
    expect(pilgrimage.some((p) => p.title.includes('22 Sacred Theerthams'))).toBe(true);

    const unblocked = filterCommunityPosts(state.stories, 'For You', [], ['Meera Venkatesh'], '');
    expect(unblocked.some((p) => p.author === 'Meera Venkatesh')).toBe(false);

    const byHashtag = filterCommunityPosts(state.stories, 'For You', [], [], '#Rameswaram');
    expect(byHashtag.length).toBe(1);
    expect(byHashtag[0].location).toContain('Rameswaram');
  });

  it('toggles likes, bookmarks, nested comments, and edits/deletes own posts & comments', () => {
    const state = createInitialCommunityState('Nikhil');
    const postId = state.stories[0].id;
    const initialLikes = state.stories[0].likes;

    const liked = togglePostLike(state.stories, postId);
    expect(liked[0].likedByMe).toBe(true);
    expect(liked[0].likes).toBe(initialLikes + 1);

    const unliked = togglePostLike(liked, postId);
    expect(unliked[0].likedByMe).toBe(false);
    expect(unliked[0].likes).toBe(initialLikes);

    const saved = togglePostSave(unliked, postId);
    expect(saved[0].savedByMe).toBe(true);

    const withComment = addNestedComment(saved, postId, 'Nikhil', 'Great morning darshan tip!');
    const added = withComment[0].comments?.find((c) => c.author === 'Nikhil');
    expect(added).toBeDefined();

    const withReply = addNestedComment(withComment, postId, 'Meera', 'You are welcome!', added?.id);
    const parent = withReply[0].comments?.find((c) => c.id === added?.id);
    expect(parent?.replies?.length).toBe(1);

    const afterDeleteComment = deleteOwnComment(withReply, postId, added!.id, 'Nikhil');
    expect(afterDeleteComment[0].comments?.some((c) => c.id === added!.id)).toBe(false);

    // Own post edit & delete (cannot delete someone else's post)
    const ownPost = { ...state.stories[0], id: 'own-1', author: 'Nikhil' };
    const edited = editOwnPost([ownPost], 'own-1', 'Nikhil', { title: 'Updated Title' });
    expect(edited[0].title).toBe('Updated Title');

    const cannotDeleteOther = deleteOwnPost(state.stories, postId, 'Nikhil');
    expect(cannotDeleteOther.length).toBe(state.stories.length);

    const deletedOwn = deleteOwnPost(edited, 'own-1', 'Nikhil');
    expect(deletedOwn.length).toBe(0);
  });

  it('handles 24-hour story expiry, viewer tracking, highlights & duplicate-safe notifications', () => {
    let state = createInitialCommunityState('Nikhil');
    const now = Date.now();
    const expiredStory = {
      ...state.ephemeralStories[0],
      id: 'st-expired',
      expiresAt: new Date(now - 60_000).toISOString(),
    };
    state = { ...state, ephemeralStories: [expiredStory, ...state.ephemeralStories] };

    const active = getActiveStories(state.ephemeralStories, now);
    expect(active.some((s) => s.id === 'st-expired')).toBe(false);

    const archivedState = expireAndArchiveStories(state, now);
    expect(archivedState.ephemeralStories.some((s) => s.id === 'st-expired')).toBe(false);
    expect(archivedState.archivedStories.some((s) => s.id === 'st-expired')).toBe(true);

    // Viewer tracking avoids duplicate view count for same viewer
    const s1 = markStoryViewed(archivedState, archivedState.ephemeralStories[0].id, 'Nikhil');
    const v1 = s1.ephemeralStories[0].viewersCount;
    const s2 = markStoryViewed(s1, s1.ephemeralStories[0].id, 'Nikhil');
    expect(s2.ephemeralStories[0].viewersCount).toBe(v1);

    // Save story to Highlights
    const withHl = addStoryToHighlight(s2, expiredStory, '2026 Travels');
    expect(withHl.highlights.some((h) => h.title === '2026 Travels')).toBe(true);

    // Notifications deduplicate unread identical alerts
    const n1 = pushNotification(withHl, { type: 'like', text: 'Aarav liked your post', targetPostId: 'comm-1' });
    const n2 = pushNotification(n1, { type: 'like', text: 'Aarav liked your post', targetPostId: 'comm-1' });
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
    expect(passport.visitedDestinations).not.toContain('Goa'); // planning trip must NOT count as visited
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

  it('renders CommunityView with all 6 navigation items & feed elements', () => {
    const html = renderToStaticMarkup(React.createElement(CommunityView, { currentUserName: 'Nikhil' }));
    expect(html).toContain('NIKDHARA Community');
    expect(html).toContain('Public Travel Stories Across Bharat');
    expect(html).toContain('Your Story');
    expect(html).toContain('For You');
    expect(html).toContain('Following');
    expect(html).toContain('Trending');
    expect(html).toContain('Groups');
    expect(html).toContain('22 Sacred Theerthams at Dawn');
    for (const nav of ['Home', 'Explore', 'Reels', 'Create', 'Messages', 'Profile']) {
      expect(html).toContain(nav);
    }
  });
});
