import { getSupabaseClient } from '@/lib/supabase';
import { scopeStorageKey } from '@/lib/user-isolation';
import { CommunityProfileRecord, getCommunityProfile } from './profile-service';

export type FollowStatus = 'none' | 'pending' | 'accepted';

export interface FollowRelation {
  followerId: string;
  followingId: string;
  status: 'pending' | 'accepted';
  createdAt: string;
  profile?: CommunityProfileRecord | null;
}

interface LocalSocialGraphState {
  follows: FollowRelation[];
  blocks: { blockerId: string; blockedId: string }[];
  mutes: { muterId: string; mutedId: string }[];
  restricts: { restricterId: string; restrictedId: string }[];
  reports: { id: string; reporterId: string; targetUserId: string; reason: string; createdAt: string }[];
}

function readLocalGraph(): LocalSocialGraphState {
  if (typeof window === 'undefined') {
    return { follows: [], blocks: [], mutes: [], restricts: [], reports: [] };
  }
  try {
    const raw = localStorage.getItem(scopeStorageKey('nikdhara_community_social_graph_v1', 'global'));
    if (raw) return JSON.parse(raw) as LocalSocialGraphState;
  } catch {}
  return { follows: [], blocks: [], mutes: [], restricts: [], reports: [] };
}

function writeLocalGraph(state: LocalSocialGraphState): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(
      scopeStorageKey('nikdhara_community_social_graph_v1', 'global'),
      JSON.stringify(state)
    );
  } catch {}
}

export async function getFollowStatus(followerId: string, targetUserId: string): Promise<FollowStatus> {
  if (!followerId || !targetUserId || followerId === targetUserId) return 'none';
  const sb = getSupabaseClient();
  if (sb) {
    try {
      const { data, error } = await sb
        .from('community_follows')
        .select('status')
        .eq('follower_id', followerId)
        .eq('following_id', targetUserId)
        .maybeSingle();
      if (!error && data?.status) {
        return data.status === 'pending' ? 'pending' : 'accepted';
      }
    } catch {}
  }
  const local = readLocalGraph();
  const match = local.follows.find(
    (f) => f.followerId === followerId && f.followingId === targetUserId
  );
  return match ? match.status : 'none';
}

export async function followUser(
  followerId: string,
  targetUserId: string,
  targetIsPrivate: boolean
): Promise<FollowStatus> {
  if (!followerId || !targetUserId || followerId === targetUserId) return 'none';
  const nextStatus: 'pending' | 'accepted' = targetIsPrivate ? 'pending' : 'accepted';
  const now = new Date().toISOString();

  const local = readLocalGraph();
  const filtered = local.follows.filter(
    (f) => !(f.followerId === followerId && f.followingId === targetUserId)
  );
  filtered.push({ followerId, followingId: targetUserId, status: nextStatus, createdAt: now });
  writeLocalGraph({ ...local, follows: filtered });

  const sb = getSupabaseClient();
  if (sb) {
    try {
      await sb.from('community_follows').upsert(
        {
          follower_id: followerId,
          following_id: targetUserId,
          status: nextStatus,
          created_at: now,
        },
        { onConflict: 'follower_id,following_id' }
      );
    } catch {}
  }
  return nextStatus;
}

export async function unfollowOrCancelRequest(
  followerId: string,
  targetUserId: string
): Promise<void> {
  const local = readLocalGraph();
  writeLocalGraph({
    ...local,
    follows: local.follows.filter(
      (f) => !(f.followerId === followerId && f.followingId === targetUserId)
    ),
  });
  const sb = getSupabaseClient();
  if (sb) {
    try {
      await sb
        .from('community_follows')
        .delete()
        .eq('follower_id', followerId)
        .eq('following_id', targetUserId);
    } catch {}
  }
}

export async function removeFollower(ownerId: string, followerId: string): Promise<void> {
  return unfollowOrCancelRequest(followerId, ownerId);
}

export async function respondToFollowRequest(
  ownerId: string,
  requesterId: string,
  decision: 'accept' | 'reject'
): Promise<void> {
  if (decision === 'reject') {
    await unfollowOrCancelRequest(requesterId, ownerId);
    return;
  }
  const local = readLocalGraph();
  writeLocalGraph({
    ...local,
    follows: local.follows.map((f) =>
      f.followerId === requesterId && f.followingId === ownerId
        ? { ...f, status: 'accepted' }
        : f
    ),
  });
  const sb = getSupabaseClient();
  if (sb) {
    try {
      await sb
        .from('community_follows')
        .update({ status: 'accepted' })
        .eq('follower_id', requesterId)
        .eq('following_id', ownerId);
    } catch {}
  }
}

export async function getSocialCountsAndLists(userId: string): Promise<{
  followers: FollowRelation[];
  following: FollowRelation[];
  pendingRequests: FollowRelation[];
}> {
  const local = readLocalGraph();
  let rows = local.follows;

  const sb = getSupabaseClient();
  if (sb && userId) {
    try {
      const { data, error } = await sb
        .from('community_follows')
        .select('follower_id, following_id, status, created_at')
        .or(`follower_id.eq.${userId},following_id.eq.${userId}`);
      if (!error && Array.isArray(data) && data.length > 0) {
        rows = data.map((r: any) => ({
          followerId: r.follower_id,
          followingId: r.following_id,
          status: r.status === 'pending' ? 'pending' : 'accepted',
          createdAt: r.created_at,
        }));
      }
    } catch {}
  }

  const followersRaw = rows.filter((r) => r.followingId === userId && r.status === 'accepted');
  const followingRaw = rows.filter((r) => r.followerId === userId && r.status === 'accepted');
  const pendingRaw = rows.filter((r) => r.followingId === userId && r.status === 'pending');

  const hydrate = async (list: FollowRelation[], key: 'followerId' | 'followingId') =>
    Promise.all(
      list.map(async (item) => ({
        ...item,
        profile: await getCommunityProfile(item[key]),
      }))
    );

  const [followers, following, pendingRequests] = await Promise.all([
    hydrate(followersRaw, 'followerId'),
    hydrate(followingRaw, 'followingId'),
    hydrate(pendingRaw, 'followerId'),
  ]);

  return { followers, following, pendingRequests };
}

export async function blockUser(blockerId: string, blockedId: string): Promise<void> {
  if (!blockerId || !blockedId || blockerId === blockedId) return;
  const local = readLocalGraph();
  if (!local.blocks.some((b) => b.blockerId === blockerId && b.blockedId === blockedId)) {
    local.blocks.push({ blockerId, blockedId });
  }
  local.follows = local.follows.filter(
    (f) =>
      !(
        (f.followerId === blockerId && f.followingId === blockedId) ||
        (f.followerId === blockedId && f.followingId === blockerId)
      )
  );
  writeLocalGraph(local);

  const sb = getSupabaseClient();
  if (sb) {
    try {
      await sb.from('community_blocks').upsert({ blocker_id: blockerId, blocked_id: blockedId });
      await sb
        .from('community_follows')
        .delete()
        .or(`and(follower_id.eq.${blockerId},following_id.eq.${blockedId}),and(follower_id.eq.${blockedId},following_id.eq.${blockerId})`);
    } catch {}
  }
}

export async function unblockUser(blockerId: string, blockedId: string): Promise<void> {
  const local = readLocalGraph();
  writeLocalGraph({
    ...local,
    blocks: local.blocks.filter((b) => !(b.blockerId === blockerId && b.blockedId === blockedId)),
  });
  const sb = getSupabaseClient();
  if (sb) {
    try {
      await sb
        .from('community_blocks')
        .delete()
        .eq('blocker_id', blockerId)
        .eq('blocked_id', blockedId);
    } catch {}
  }
}

export async function isUserBlockedEitherWay(userA: string, userB: string): Promise<boolean> {
  if (!userA || !userB) return false;
  const local = readLocalGraph();
  if (
    local.blocks.some(
      (b) =>
        (b.blockerId === userA && b.blockedId === userB) ||
        (b.blockerId === userB && b.blockedId === userA)
    )
  ) {
    return true;
  }
  const sb = getSupabaseClient();
  if (sb) {
    try {
      const { data } = await sb
        .from('community_blocks')
        .select('blocker_id')
        .or(`and(blocker_id.eq.${userA},blocked_id.eq.${userB}),and(blocker_id.eq.${userB},blocked_id.eq.${userA})`)
        .limit(1);
      if (Array.isArray(data) && data.length > 0) return true;
    } catch {}
  }
  return false;
}

export async function toggleMuteUser(muterId: string, mutedId: string): Promise<boolean> {
  const local = readLocalGraph();
  const exists = local.mutes.some((m) => m.muterId === muterId && m.mutedId === mutedId);
  local.mutes = exists
    ? local.mutes.filter((m) => !(m.muterId === muterId && m.mutedId === mutedId))
    : [...local.mutes, { muterId, mutedId }];
  writeLocalGraph(local);
  const sb = getSupabaseClient();
  if (sb) {
    try {
      if (exists) {
        await sb.from('community_mutes').delete().eq('muter_id', muterId).eq('muted_id', mutedId);
      } else {
        await sb.from('community_mutes').upsert({ muter_id: muterId, muted_id: mutedId });
      }
    } catch {}
  }
  return !exists;
}

export async function toggleRestrictUser(restricterId: string, restrictedId: string): Promise<boolean> {
  const local = readLocalGraph();
  const exists = local.restricts.some(
    (r) => r.restricterId === restricterId && r.restrictedId === restrictedId
  );
  local.restricts = exists
    ? local.restricts.filter(
        (r) => !(r.restricterId === restricterId && r.restrictedId === restrictedId)
      )
    : [...local.restricts, { restricterId, restrictedId }];
  writeLocalGraph(local);
  const sb = getSupabaseClient();
  if (sb) {
    try {
      if (exists) {
        await sb
          .from('community_restricts')
          .delete()
          .eq('restricter_id', restricterId)
          .eq('restricted_id', restrictedId);
      } else {
        await sb
          .from('community_restricts')
          .upsert({ restricter_id: restricterId, restricted_id: restrictedId });
      }
    } catch {}
  }
  return !exists;
}

export async function reportCommunityUser(
  reporterId: string,
  targetUserId: string,
  reason: string
): Promise<void> {
  const local = readLocalGraph();
  local.reports.unshift({
    id: `rep-${Date.now()}`,
    reporterId,
    targetUserId,
    reason,
    createdAt: new Date().toISOString(),
  });
  writeLocalGraph(local);
  const sb = getSupabaseClient();
  if (sb) {
    try {
      await sb.from('community_reports').insert({
        reporter_id: reporterId,
        target_user_id: targetUserId,
        reason,
      });
    } catch {}
  }
}

/**
 * Privacy Rule: When an account switches from public to private, move its existing media
 * from `community-public-media` to `community-private-media` and update DB references.
 */
export async function migrateAccountMediaToPrivate(userId: string): Promise<{ moved: number }> {
  const sb = getSupabaseClient();
  if (!sb || !userId) return { moved: 0 };
  let moved = 0;
  try {
    const { data: mediaRows } = await sb
      .from('community_post_media')
      .select('id, bucket_id, storage_path')
      .eq('user_id', userId)
      .eq('bucket_id', 'community-public-media');

    if (Array.isArray(mediaRows)) {
      for (const row of mediaRows) {
        const { data: blob, error: dlErr } = await sb.storage
          .from('community-public-media')
          .download(row.storage_path);
        if (dlErr || !blob) continue;

        const { error: upErr } = await sb.storage
          .from('community-private-media')
          .upload(row.storage_path, blob, { upsert: true });
        if (!upErr) {
          await sb
            .from('community_post_media')
            .update({ bucket_id: 'community-private-media' })
            .eq('id', row.id);
          await sb.storage.from('community-public-media').remove([row.storage_path]);
          moved++;
        }
      }
    }
  } catch {}
  return { moved };
}
