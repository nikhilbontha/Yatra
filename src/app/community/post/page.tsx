'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { getSupabaseClient } from '@/lib/supabase';
import { useCommunityTheme } from '@/components/community/CommunityThemeContext';
import { CommunityFeedCard } from '@/components/community/CommunityFeedCard';
import {
  CommunityPostRecord,
  getCommunityPostById,
} from '@/lib/community/posts-feed-service';
import {
  CommunityProfileRecord,
  getCommunityProfile,
} from '@/lib/community/profile-service';

function SinglePostContent() {
  const { darkMode } = useCommunityTheme();
  const searchParams = useSearchParams();
  const postId = searchParams.get('id') || '';

  const [loading, setLoading] = useState(true);
  const [post, setPost] = useState<CommunityPostRecord | null>(null);
  const [viewerId, setViewerId] = useState<string | null>(null);
  const [viewerProfile, setViewerProfile] = useState<CommunityProfileRecord | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const sb = getSupabaseClient();
      const { data } = sb ? await sb.auth.getUser() : { data: { user: null } };
      const uid = data?.user?.id || null;
      setViewerId(uid);
      if (uid) {
        setViewerProfile(await getCommunityProfile(uid));
      }
      if (postId) {
        setPost(await getCommunityPostById(postId));
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [postId]);

  if (loading) {
    return <div className="h-72 rounded-3xl bg-black/5 dark:bg-white/10 animate-pulse" />;
  }

  if (!post) {
    return (
      <div
        className={`rounded-3xl border p-8 text-center space-y-3 ${
          darkMode ? 'border-[#1E3B32] bg-[#0F231E]' : 'border-[#E2D5BD] bg-white'
        }`}
      >
        <h1 className="text-base font-black font-serif">Post Not Found</h1>
        <p className="text-xs opacity-75">
          This post may have been deleted or belongs to a private account.
        </p>
        <Link
          href="/community"
          className="inline-block px-4 py-2 rounded-full bg-[#0F5B44] text-white text-xs font-bold"
        >
          Back to Feed
        </Link>
      </div>
    );
  }

  return (
    <CommunityFeedCard
      post={post}
      viewerId={viewerId}
      viewerName={viewerProfile?.displayName}
      viewerUsername={viewerProfile?.username}
      onChanged={() => void load()}
    />
  );
}

export default function CommunityPostPage() {
  return (
    <Suspense fallback={<div className="h-72 rounded-3xl bg-black/5 animate-pulse" />}>
      <SinglePostContent />
    </Suspense>
  );
}
