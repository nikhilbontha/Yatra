import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  blockUser,
  followUser,
  getFollowStatus,
  getSocialCountsAndLists,
  isUserBlockedEitherWay,
  removeFollower,
  respondToFollowRequest,
  toggleMuteUser,
  toggleRestrictUser,
  unblockUser,
  unfollowOrCancelRequest,
} from '@/lib/community/social-graph-service';

describe('Phase 3: Traveller Profile & Follow System', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal('window', {});
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, String(v)),
    });
  });

  const userA = 'user-a-uuid';
  const userB = 'user-b-uuid';
  const privateUserC = 'user-c-private-uuid';

  it('follows public accounts immediately and sends pending request for private accounts', async () => {
    const pubStatus = await followUser(userA, userB, false);
    expect(pubStatus).toBe('accepted');
    expect(await getFollowStatus(userA, userB)).toBe('accepted');

    const privStatus = await followUser(userA, privateUserC, true);
    expect(privStatus).toBe('pending');
    expect(await getFollowStatus(userA, privateUserC)).toBe('pending');

    // Accept pending request
    await respondToFollowRequest(privateUserC, userA, 'accept');
    expect(await getFollowStatus(userA, privateUserC)).toBe('accepted');

    // Remove follower
    await removeFollower(privateUserC, userA);
    expect(await getFollowStatus(userA, privateUserC)).toBe('none');
  });

  it('cancels follow request and unfollows cleanly', async () => {
    await followUser(userA, privateUserC, true);
    await unfollowOrCancelRequest(userA, privateUserC);
    expect(await getFollowStatus(userA, privateUserC)).toBe('none');
  });

  it('computes accurate followers, following, and pending request counts', async () => {
    await followUser(userA, userB, false);
    await followUser(userB, privateUserC, true);

    const bStats = await getSocialCountsAndLists(userB);
    expect(bStats.followers).toHaveLength(1);

    const cStats = await getSocialCountsAndLists(privateUserC);
    expect(cStats.pendingRequests).toHaveLength(1);
    expect(cStats.followers).toHaveLength(0);
  });

  it('blocking removes follow relations and isolates users both ways', async () => {
    await followUser(userA, userB, false);
    await blockUser(userA, userB);

    expect(await isUserBlockedEitherWay(userA, userB)).toBe(true);
    expect(await isUserBlockedEitherWay(userB, userA)).toBe(true);
    expect(await getFollowStatus(userA, userB)).toBe('none');

    await unblockUser(userA, userB);
    expect(await isUserBlockedEitherWay(userA, userB)).toBe(false);
  });

  it('toggles mute and restrict cleanly', async () => {
    expect(await toggleMuteUser(userA, userB)).toBe(true);
    expect(await toggleMuteUser(userA, userB)).toBe(false);
    expect(await toggleRestrictUser(userA, userB)).toBe(true);
    expect(await toggleRestrictUser(userA, userB)).toBe(false);
  });
});
