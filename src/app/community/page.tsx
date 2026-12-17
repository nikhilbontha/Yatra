'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Compass, Plus, RefreshCw, Sparkles, UserCheck } from 'lucide-react';
import { getSupabaseClient } from '@/lib/supabase';
import { useCommunityTheme } from '@/components/community/CommunityThemeContext';
import { CommunityAuthCard } from '@/components/community/CommunityAuthCard';
import { TravellerOnboardingFlow } from '@/components/community/TravellerOnboardingFlow';
import { CommunityFeedCard } from '@/components/community/CommunityFeedCard';
import { StoriesRingBar } from '@/components/community/StoriesRingBar';
import {
  CommunityProfileRecord,
  getCommunityProfile,
} from '@/lib/community/profile-service';
import {
  CommunityPostRecord,
  listCommunityFeedPage,
} from '@/lib/community/posts-feed-service';
import { getSocialCountsAndLists } from '@/lib/community/social-graph-service';

type FeedTab = 'for_you' | 'following' | 'favourites';

export default function CommunityHomePage() {
  const { darkMode } = useCommunityTheme();
  const [loading, setLoading] = useState(true);
  const [userId, setUserId] = useState<string | null>(null);
  const [userName, setUserName] = useState<string>('Traveller');
  const [profile, setProfile] = useState<CommunityProfileRecord | null>(null);
  const [feedTab, setFeedTab] = useState<FeedTab>('for_you');
  const [posts, setPosts] = useState<CommunityPostRecord[]>([]);
  const [followingIds, setFollowingIds] = useState<string[]>([]);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadFeed = useCallback(
    async (uid: string, tab: FeedTab, pageNum: number, append: boolean) => {
      const social = await getSocialCountsAndLists(uid);
      const nextFollowingIds = social.following.map((f) => f.followingId);
      setFollowingIds(nextFollowingIds);
      const res = await listCommunityFeedPage({
        viewerId: uid,
        feedTab: tab,
        followingIds: nextFollowingIds,
        page: pageNum,
        pageSize: 10,
      });
      setPosts((prev) => (append ? [...prev, ...res.items] : res.items));
      setHasMore(res.hasMore);
      setPage(pageNum);
    },
    []
  );

  const loadSessionAndProfile = useCallback(async () => {
    setLoading(true);
    setError(null);
    const sb = getSupabaseClient();
    if (!sb) {
      setLoading(false);
      return;
    }
    try {
      const { data, error: err } = await sb.auth.getUser();
      if (err || !data?.user) {
        setUserId(null);
        setProfile(null);
        setPosts([]);
      } else {
        setUserId(data.user.id);
        setUserName(
          data.user.user_metadata?.full_name ||
            data.user.email?.split('@')[0] ||
            'Traveller'
        );
        const prof = await getCommunityProfile(data.user.id);
        setProfile(prof);
        if (prof) {
          await loadFeed(data.user.id, feedTab, 0, false);
        }
      }
    } catch (e: any) {
      setError(e?.message || 'Unable to verify session');
    } finally {
      setLoading(false);
    }
  }, [feedTab, loadFeed]);

  useEffect(() => {
    void loadSessionAndProfile();
    const sb = getSupabaseClient();
    if (!sb) return;
    const { data: sub } = sb.auth.onAuthStateChange(() => {
      void loadSessionAndProfile();
    });
    return () => {
      sub.subscription.unsubscribe();
    };
  }, [loadSessionAndProfile]);

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-20 rounded-2xl bg-black/5 dark:bg-white/10 animate-pulse" />
        <div className="h-72 rounded-2xl bg-black/5 dark:bg-white/10 animate-pulse" />
      </div>
    );
  }

  const cardClass = darkMode
    ? 'border-[#1E3B32] bg-[#0F231E] text-[#F5EFE2]'
    : 'border-[#E2D5BD] bg-white text-[#0B3528]';

  return (
    <div className="space-y-4">
      {error && (
        <div className="rounded-2xl border border-rose-300 bg-rose-50 text-rose-800 p-3 text-xs font-bold">
          {error}
        </div>
      )}

      {!userId && (
        <CommunityAuthCard onAuthenticated={() => void loadSessionAndProfile()} />
      )}

      {userId && !profile && (
        <TravellerOnboardingFlow
          userId={userId}
          defaultDisplayName={userName}
          onComplete={(saved) => {
            setProfile(saved);
            void loadFeed(userId, feedTab, 0, false);
          }}
        />
      )}

      {userId && profile && (
        <>
          {/* Story Ring Bar */}
          <StoriesRingBar userId={userId} profile={profile} followingIds={followingIds} />

          {/* Feed Filter Bar + Pull/Manual Refresh */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              {([
                { id: 'for_you', label: 'For You' },
                { id: 'following', label: 'Following' },
                { id: 'favourites', label: 'Favourites' },
              ] as const).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setFeedTab(t.id);
                    void loadFeed(userId, t.id, 0, false);
                  }}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-bold border cursor-pointer ${
                    feedTab === t.id
                      ? 'bg-[#0F5B44] text-white border-[#0F5B44]'
                      : darkMode
                        ? 'border-[#1E3B32] text-[#F5EFE2]'
                        : 'border-[#E2D5BD] bg-white text-[#0B3528]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => void loadFeed(userId, feedTab, 0, false)}
              aria-label="Refresh feed"
              className="p-2 rounded-full border border-[#E2D5BD] dark:border-[#1E3B32] cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          </div>

          {posts.length === 0 ? (
            <div className={`rounded-3xl border p-8 text-center space-y-3 shadow-xs ${cardClass}`}>
              <div className="w-12 h-12 rounded-full bg-gradient-to-tr from-[#FF6B6B] to-[#8B5CF6] text-white mx-auto flex items-center justify-center">
                <Sparkles className="w-5 h-5" />
              </div>
              <h1 className="text-lg font-black font-serif">Welcome, {profile.displayName}!</h1>
              <p className="text-xs opacity-80 max-w-sm mx-auto leading-relaxed">
                {feedTab === 'following'
                  ? 'Follow travellers across Bharat to see their posts here.'
                  : 'Your travel community starts here. Share real photos, reels, and destination tips across Bharat.'}
              </p>
              <div className="flex items-center justify-center gap-2 pt-1">
                <Link
                  href="/community/create"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#0F5B44] text-white text-xs font-bold"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Create First Post
                </Link>
                <Link
                  href="/community/explore"
                  className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full border text-xs font-bold ${
                    darkMode ? 'border-[#1E3B32] text-[#F5EFE2]' : 'border-[#E2D5BD] text-[#0B3528]'
                  }`}
                >
                  <Compass className="w-3.5 h-3.5" />
                  Explore
                </Link>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {posts.map((post) => (
                <CommunityFeedCard
                  key={post.id}
                  post={post}
                  viewerId={userId}
                  viewerName={profile.displayName}
                  viewerUsername={profile.username}
                  onChanged={() => void loadFeed(userId, feedTab, 0, false)}
                />
              ))}

              {hasMore && (
                <button
                  type="button"
                  onClick={() => void loadFeed(userId, feedTab, page + 1, true)}
                  className="w-full py-2.5 rounded-full border border-[#E2D5BD] dark:border-[#1E3B32] text-xs font-bold cursor-pointer"
                >
                  Load More Posts
                </button>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
