'use client';

import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  Award,
  Bookmark,
  CheckCircle2,
  Compass,
  Edit3,
  Film,
  Grid,
  Link2,
  Lock,
  MapPin,
  MoreHorizontal,
  QrCode,
  Search,
  Share2,
  ShieldAlert,
  Tag,
  UserCheck,
  UserMinus,
  UserPlus,
  X,
} from 'lucide-react';
import { getSupabaseClient } from '@/lib/supabase';
import { getAllTrips } from '@/lib/db';
import type { Trip } from '@/types/trip';
import { useCommunityTheme } from '@/components/community/CommunityThemeContext';
import { TravellerOnboardingFlow } from '@/components/community/TravellerOnboardingFlow';
import {
  CommunityProfileRecord,
  getCommunityProfile,
} from '@/lib/community/profile-service';
import {
  blockUser,
  FollowRelation,
  FollowStatus,
  followUser,
  getFollowStatus,
  getSocialCountsAndLists,
  isUserBlockedEitherWay,
  migrateAccountMediaToPrivate,
  removeFollower,
  reportCommunityUser,
  respondToFollowRequest,
  toggleMuteUser,
  toggleRestrictUser,
  unfollowOrCancelRequest,
} from '@/lib/community/social-graph-service';

type ProfileTab = 'posts' | 'reels' | 'trips' | 'map' | 'tagged' | 'saved';

function ProfileContent() {
  const { darkMode } = useCommunityTheme();
  const searchParams = useSearchParams();
  const targetUserParam = searchParams.get('id') || '';

  const [loading, setLoading] = useState(true);
  const [viewerId, setViewerId] = useState<string | null>(null);
  const [profile, setProfile] = useState<CommunityProfileRecord | null>(null);
  const [blockedEitherWay, setBlockedEitherWay] = useState(false);

  const [followStatus, setFollowStatus] = useState<FollowStatus>('none');
  const [followers, setFollowers] = useState<FollowRelation[]>([]);
  const [following, setFollowing] = useState<FollowRelation[]>([]);
  const [pendingRequests, setPendingRequests] = useState<FollowRelation[]>([]);
  const [trips, setTrips] = useState<Trip[]>([]);

  const [activeTab, setActiveTab] = useState<ProfileTab>('posts');
  const [showEditModal, setShowEditModal] = useState(false);
  const [showQrModal, setShowQrModal] = useState(false);
  const [listModal, setListModal] = useState<'followers' | 'following' | 'requests' | null>(null);
  const [listSearch, setListSearch] = useState('');
  const [showVisitorMenu, setShowVisitorMenu] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2600);
  };

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const sb = getSupabaseClient();
      const { data } = sb ? await sb.auth.getUser() : { data: { user: null } };
      const uid = data?.user?.id || null;
      setViewerId(uid);

      const profileOwnerId = targetUserParam || uid || '';
      if (!profileOwnerId) {
        setProfile(null);
        setLoading(false);
        return;
      }

      if (uid && profileOwnerId !== uid) {
        const blocked = await isUserBlockedEitherWay(uid, profileOwnerId);
        setBlockedEitherWay(blocked);
        if (blocked) {
          setProfile(null);
          setLoading(false);
          return;
        }
      } else {
        setBlockedEitherWay(false);
      }

      const [prof, social, localTrips] = await Promise.all([
        getCommunityProfile(profileOwnerId),
        getSocialCountsAndLists(profileOwnerId),
        profileOwnerId === uid ? getAllTrips().catch(() => []) : Promise.resolve([]),
      ]);

      setProfile(prof);
      setFollowers(social.followers);
      setFollowing(social.following);
      setPendingRequests(social.pendingRequests);
      setTrips(localTrips);

      if (uid && profileOwnerId !== uid) {
        const st = await getFollowStatus(uid, profileOwnerId);
        setFollowStatus(st);
      }
    } finally {
      setLoading(false);
    }
  }, [targetUserParam]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const isOwner = Boolean(viewerId && profile && viewerId === profile.userId);
  const canViewContent = Boolean(
    profile && (!profile.isPrivate || isOwner || followStatus === 'accepted')
  );

  const completedTrips = useMemo(
    () => trips.filter((t) => t.status === 'completed'),
    [trips]
  );

  const handleFollowToggle = async () => {
    if (!viewerId || !profile || isOwner) return;
    if (followStatus === 'none') {
      const next = await followUser(viewerId, profile.userId, profile.isPrivate);
      setFollowStatus(next);
      showToast(next === 'pending' ? 'Follow request sent' : `Following @${profile.username}`);
    } else {
      await unfollowOrCancelRequest(viewerId, profile.userId);
      setFollowStatus('none');
      showToast(followStatus === 'pending' ? 'Request cancelled' : `Unfollowed @${profile.username}`);
    }
    await loadAll();
  };

  const handleShareProfile = async () => {
    if (!profile || typeof window === 'undefined') return;
    const shareUrl = `${window.location.origin}/community/profile?id=${profile.userId}`;
    try {
      if (navigator.share) {
        await navigator.share({
          title: `${profile.displayName} (@${profile.username}) on NIKDHARA`,
          url: shareUrl,
        });
        return;
      }
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareUrl);
        showToast('Profile link copied!');
        return;
      }
    } catch {}
    showToast(shareUrl);
  };

  const cardClass = darkMode
    ? 'border-[#1E3B32] bg-[#0F231E] text-[#F5EFE2]'
    : 'border-[#E2D5BD] bg-white text-[#0B3528]';

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-44 rounded-3xl bg-black/5 dark:bg-white/10 animate-pulse" />
        <div className="h-56 rounded-3xl bg-black/5 dark:bg-white/10 animate-pulse" />
      </div>
    );
  }

  if (blockedEitherWay) {
    return (
      <div className={`rounded-3xl border p-8 text-center space-y-3 ${cardClass}`}>
        <ShieldAlert className="w-8 h-8 text-rose-600 mx-auto" />
        <h1 className="text-base font-black font-serif">User Unavailable</h1>
        <p className="text-xs opacity-75">
          This profile is unavailable due to block settings.
        </p>
        <Link href="/community" className="inline-block px-4 py-2 rounded-full bg-[#0F5B44] text-white text-xs font-bold">
          Back to Community
        </Link>
      </div>
    );
  }

  if (!profile) {
    return (
      <div className={`rounded-3xl border p-8 text-center space-y-3 ${cardClass}`}>
        <h1 className="text-base font-black font-serif">Traveller Profile Not Found</h1>
        <p className="text-xs opacity-75">
          {viewerId
            ? 'Complete your traveller onboarding on the Community home page to unlock your profile.'
            : 'Sign in with Email or Google to view and manage your NIKDHARA profile.'}
        </p>
        <Link href="/community" className="inline-block px-4 py-2 rounded-full bg-[#0F5B44] text-white text-xs font-bold">
          Go to Community Home
        </Link>
      </div>
    );
  }

  const visibleTabs: { id: ProfileTab; label: string; Icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'posts', label: 'Posts', Icon: Grid },
    { id: 'reels', label: 'Reels', Icon: Film },
    { id: 'trips', label: 'Trips', Icon: Compass },
    { id: 'map', label: 'Map', Icon: MapPin },
    { id: 'tagged', label: 'Tagged', Icon: Tag },
    ...(isOwner ? [{ id: 'saved' as const, label: 'Saved', Icon: Bookmark }] : []),
  ];

  const modalItems =
    listModal === 'followers'
      ? followers
      : listModal === 'following'
        ? following
        : pendingRequests;

  const filteredModalItems = modalItems.filter((item) => {
    const q = listSearch.trim().toLowerCase();
    if (!q) return true;
    const uname = item.profile?.username?.toLowerCase() || '';
    const dname = item.profile?.displayName?.toLowerCase() || '';
    return uname.includes(q) || dname.includes(q);
  });

  return (
    <div className="space-y-4">
      {toast && (
        <div className="rounded-xl bg-[#0B3528] text-white px-4 py-2 text-xs font-bold shadow-md">
          {toast}
        </div>
      )}

      {/* Profile Header Card */}
      <div className={`rounded-3xl border p-4 sm:p-6 space-y-4 shadow-xs ${cardClass}`}>
        <div className="flex items-start gap-4">
          <div className="p-0.5 rounded-full bg-gradient-to-tr from-[#FF6B6B] to-[#8B5CF6] shrink-0">
            <div className="w-18 h-18 sm:w-20 sm:h-20 rounded-full overflow-hidden bg-[#0F5B44] text-white border-2 border-white dark:border-[#091512] flex items-center justify-center font-black text-lg">
              {profile.avatarUrl ? (
                <img src={profile.avatarUrl} alt={profile.displayName} className="w-full h-full object-cover" />
              ) : (
                profile.displayName.slice(0, 2).toUpperCase()
              )}
            </div>
          </div>

          <div className="flex-1 min-w-0 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <h1 className="text-base sm:text-lg font-black font-serif truncate">
                  {profile.displayName}
                </h1>
                {profile.isVerified && <CheckCircle2 className="w-4 h-4 text-[#167946] shrink-0" />}
                {profile.isPrivate && (
                  <span title="Private account">
                    <Lock className="w-3.5 h-3.5 opacity-70 shrink-0" />
                  </span>
                )}
              </div>

              {!isOwner && viewerId && (
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setShowVisitorMenu((v) => !v)}
                    aria-label="Profile options"
                    className="p-1.5 rounded-full hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                  >
                    <MoreHorizontal className="w-4 h-4" />
                  </button>
                  {showVisitorMenu && (
                    <div className="absolute right-0 top-8 z-20 w-44 rounded-xl border border-[#E2D5BD] dark:border-[#1E3B32] bg-white dark:bg-[#0F231E] shadow-lg py-1 text-xs">
                      <button
                        type="button"
                        onClick={async () => {
                          const muted = await toggleMuteUser(viewerId, profile.userId);
                          setShowVisitorMenu(false);
                          showToast(muted ? 'User muted' : 'User unmuted');
                        }}
                        className="w-full text-left px-3 py-2 hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
                      >
                        Mute / Unmute
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          const restricted = await toggleRestrictUser(viewerId, profile.userId);
                          setShowVisitorMenu(false);
                          showToast(restricted ? 'User restricted' : 'Restriction removed');
                        }}
                        className="w-full text-left px-3 py-2 hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
                      >
                        Restrict / Unrestrict
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await reportCommunityUser(viewerId, profile.userId, 'Profile reported by user');
                          setShowVisitorMenu(false);
                          showToast('Report submitted');
                        }}
                        className="w-full text-left px-3 py-2 text-amber-700 hover:bg-amber-50 cursor-pointer"
                      >
                        Report User
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await blockUser(viewerId, profile.userId);
                          setShowVisitorMenu(false);
                          showToast('User blocked');
                          await loadAll();
                        }}
                        className="w-full text-left px-3 py-2 text-rose-700 font-bold hover:bg-rose-50 cursor-pointer"
                      >
                        Block User
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            <p className="text-xs font-bold opacity-75">@{profile.username}</p>

            {/* Counts Row */}
            <div className="grid grid-cols-4 gap-2 pt-2 text-center">
              <div className="p-1.5 rounded-xl bg-black/5 dark:bg-white/5">
                <p className="text-sm font-black">0</p>
                <p className="text-[10px] opacity-75">Posts</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setListSearch('');
                  setListModal('followers');
                }}
                className="p-1.5 rounded-xl bg-black/5 dark:bg-white/5 cursor-pointer"
              >
                <p className="text-sm font-black">{followers.length}</p>
                <p className="text-[10px] opacity-75">Followers</p>
              </button>
              <button
                type="button"
                onClick={() => {
                  setListSearch('');
                  setListModal('following');
                }}
                className="p-1.5 rounded-xl bg-black/5 dark:bg-white/5 cursor-pointer"
              >
                <p className="text-sm font-black">{following.length}</p>
                <p className="text-[10px] opacity-75">Following</p>
              </button>
              <div className="p-1.5 rounded-xl bg-black/5 dark:bg-white/5">
                <p className="text-sm font-black">{trips.length}</p>
                <p className="text-[10px] opacity-75">Trips</p>
              </div>
            </div>
          </div>
        </div>

        {/* Bio & Travel Metadata */}
        <div className="space-y-1.5 text-xs">
          {profile.bio && <p className="leading-relaxed">{profile.bio}</p>}
          <div className="flex flex-wrap items-center gap-3 text-[11px] opacity-80">
            {profile.homeCity && (
              <span className="inline-flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5 text-[#167946]" /> {profile.homeCity}
              </span>
            )}
            {profile.websiteUrl && (
              <a
                href={profile.websiteUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[#0F5B44] dark:text-amber-300 font-bold underline"
              >
                <Link2 className="w-3.5 h-3.5" /> Website
              </a>
            )}
          </div>
          {profile.travelStyle.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {profile.travelStyle.map((s) => (
                <span
                  key={s}
                  className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#0F5B44]/10 text-[#0F5B44] dark:bg-emerald-900/40 dark:text-emerald-200"
                >
                  {s}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-2">
          {isOwner ? (
            <>
              <button
                type="button"
                onClick={() => setShowEditModal(true)}
                className="flex-1 py-2 px-3 rounded-full bg-[#0F5B44] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Edit3 className="w-3.5 h-3.5" /> Edit Profile
              </button>
              {pendingRequests.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setListSearch('');
                    setListModal('requests');
                  }}
                  className="py-2 px-3 rounded-full bg-amber-100 text-amber-900 text-xs font-bold cursor-pointer"
                >
                  Requests ({pendingRequests.length})
                </button>
              )}
            </>
          ) : (
            <button
              type="button"
              onClick={() => void handleFollowToggle()}
              className={`flex-1 py-2 px-4 rounded-full text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                followStatus === 'none'
                  ? 'bg-[#0F5B44] text-white'
                  : 'border border-[#E2D5BD] dark:border-[#1E3B32]'
              }`}
            >
              {followStatus === 'accepted' ? (
                <>
                  <UserCheck className="w-3.5 h-3.5" /> Following
                </>
              ) : followStatus === 'pending' ? (
                'Requested'
              ) : (
                <>
                  <UserPlus className="w-3.5 h-3.5" /> Follow
                </>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleShareProfile()}
            aria-label="Share Profile"
            className="py-2 px-3 rounded-full border border-[#E2D5BD] dark:border-[#1E3B32] text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
          >
            <Share2 className="w-3.5 h-3.5" /> Share
          </button>
          <button
            type="button"
            onClick={() => setShowQrModal(true)}
            aria-label="Profile QR Code"
            className="py-2 px-3 rounded-full border border-[#E2D5BD] dark:border-[#1E3B32] text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
          >
            <QrCode className="w-3.5 h-3.5" /> QR
          </button>
        </div>
      </div>

      {/* Travel Passport Summary */}
      <div className={`rounded-2xl border p-4 flex items-center justify-between gap-3 ${cardClass}`}>
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center shrink-0">
            <Award className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-black">Travel Passport</p>
            <p className="text-[11px] opacity-75">
              {completedTrips.length} completed trips · {profile.visitedPlaces.length} visited · {profile.wishlistPlaces.length} wishlist
            </p>
          </div>
        </div>
      </div>

      {/* Content Tabs or Private Lock */}
      {!canViewContent ? (
        <div className={`rounded-3xl border p-8 text-center space-y-2 ${cardClass}`}>
          <Lock className="w-7 h-7 mx-auto opacity-70" />
          <h2 className="text-sm font-black font-serif">This Account is Private</h2>
          <p className="text-xs opacity-75">
            Follow @{profile.username} to see their travel posts, reels, and visited map.
          </p>
        </div>
      ) : (
        <div className={`rounded-3xl border overflow-hidden ${cardClass}`}>
          <div className="flex items-center overflow-x-auto border-b border-[#E2D5BD] dark:border-[#1E3B32]">
            {visibleTabs.map((t) => {
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  className={`flex-1 min-w-[72px] py-2.5 px-2 text-[11px] font-bold inline-flex items-center justify-center gap-1 border-b-2 cursor-pointer ${
                    active
                      ? 'border-[#0F5B44] text-[#0F5B44] dark:border-amber-300 dark:text-amber-300'
                      : 'border-transparent opacity-70'
                  }`}
                >
                  <t.Icon className="w-3.5 h-3.5" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>

          <div className="p-6 text-center text-xs opacity-75">
            {activeTab === 'trips' && trips.length > 0 ? (
              <div className="space-y-2 text-left">
                {trips.map((tr) => (
                  <div
                    key={tr.id}
                    className="p-3 rounded-2xl border border-[#E2D5BD] dark:border-[#1E3B32] flex items-center justify-between"
                  >
                    <div>
                      <p className="font-bold text-xs opacity-100">{tr.title}</p>
                      <p className="text-[11px] opacity-75">
                        {tr.origin} → {tr.destination}
                      </p>
                    </div>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#0F5B44]/10 text-[#0F5B44]">
                      {tr.status}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p>No {activeTab} shared yet.</p>
            )}
          </div>
        </div>
      )}

      {/* Edit Profile Modal */}
      {showEditModal && isOwner && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto space-y-2">
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setShowEditModal(false)}
                aria-label="Close Edit Profile"
                className="p-2 rounded-full bg-white text-[#0B3528] shadow-md cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <TravellerOnboardingFlow
              userId={profile.userId}
              defaultDisplayName={profile.displayName}
              existingProfile={profile}
              onComplete={async (updated) => {
                if (!profile.isPrivate && updated.isPrivate) {
                  await migrateAccountMediaToPrivate(profile.userId);
                  showToast('Account set to Private. Media moved to private storage.');
                } else {
                  showToast('Profile updated!');
                }
                setProfile(updated);
                setShowEditModal(false);
              }}
            />
          </div>
        </div>
      )}

      {/* Followers / Following / Requests Searchable Modal */}
      {listModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className={`w-full max-w-sm rounded-3xl border p-4 space-y-3 shadow-2xl ${cardClass}`}>
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black font-serif capitalize">{listModal}</h3>
              <button
                type="button"
                onClick={() => setListModal(null)}
                aria-label="Close list"
                className="p-1.5 rounded-full hover:bg-black/5 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 opacity-60" />
              <input
                type="text"
                value={listSearch}
                onChange={(e) => setListSearch(e.target.value)}
                placeholder="Search travellers..."
                className="w-full rounded-xl border border-[#E2D5BD] dark:border-[#1E3B32] bg-transparent pl-8 pr-3 py-1.5 text-xs"
              />
            </div>
            <div className="max-h-64 overflow-y-auto space-y-2">
              {filteredModalItems.length === 0 ? (
                <p className="text-xs text-center py-6 opacity-70">No travellers found.</p>
              ) : (
                filteredModalItems.map((rel) => {
                  const otherId =
                    listModal === 'following' ? rel.followingId : rel.followerId;
                  return (
                    <div
                      key={`${rel.followerId}-${rel.followingId}`}
                      className="flex items-center justify-between gap-2 text-xs py-1"
                    >
                      <Link
                        href={`/community/profile?id=${otherId}`}
                        onClick={() => setListModal(null)}
                        className="font-bold truncate hover:underline"
                      >
                        @{rel.profile?.username || otherId.slice(0, 8)}
                      </Link>
                      {listModal === 'requests' && isOwner && (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={async () => {
                              await respondToFollowRequest(profile.userId, rel.followerId, 'accept');
                              await loadAll();
                            }}
                            className="px-2.5 py-1 rounded-lg bg-[#0F5B44] text-white text-[10px] font-bold cursor-pointer"
                          >
                            Accept
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await respondToFollowRequest(profile.userId, rel.followerId, 'reject');
                              await loadAll();
                            }}
                            className="px-2.5 py-1 rounded-lg border border-rose-300 text-rose-700 text-[10px] font-bold cursor-pointer"
                          >
                            Reject
                          </button>
                        </div>
                      )}
                      {listModal === 'followers' && isOwner && (
                        <button
                          type="button"
                          onClick={async () => {
                            await removeFollower(profile.userId, rel.followerId);
                            await loadAll();
                          }}
                          className="px-2 py-1 rounded-lg border border-[#E2D5BD] text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <UserMinus className="w-3 h-3" /> Remove
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* QR Code Share Modal */}
      {showQrModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className={`w-full max-w-xs rounded-3xl border p-5 text-center space-y-3 shadow-2xl ${cardClass}`}>
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black font-serif">Profile QR</h3>
              <button
                type="button"
                onClick={() => setShowQrModal(false)}
                className="p-1 rounded-full hover:bg-black/5 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 rounded-2xl bg-[#FAF5EA] text-[#0B3528] border border-[#E2D5BD] space-y-2">
              <QrCode className="w-24 h-24 mx-auto text-[#0F5B44]" />
              <p className="text-xs font-black">@{profile.username}</p>
              <p className="text-[10px] opacity-75 break-all">
                {typeof window !== 'undefined'
                  ? `${window.location.origin}/community/profile?id=${profile.userId}`
                  : ''}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function CommunityProfilePage() {
  return (
    <Suspense fallback={<div className="h-48 rounded-3xl bg-black/5 animate-pulse" />}>
      <ProfileContent />
    </Suspense>
  );
}
