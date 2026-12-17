'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Bookmark,
  Film,
  Heart,
  MapPin,
  MessageCircle,
  Plus,
  Share2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { getSupabaseClient } from '@/lib/supabase';
import { useCommunityTheme } from '@/components/community/CommunityThemeContext';
import {
  addCommunityComment,
  CommunityPostRecord,
  listPostComments,
  PostCommentItem,
  toggleCommunityPostLike,
  toggleSavePostToCollection,
} from '@/lib/community/posts-feed-service';
import { listReelsFeedPage } from '@/lib/community/stories-reels-service';
import { getCommunityProfile } from '@/lib/community/profile-service';

export default function CommunityReelsPage() {
  const { darkMode } = useCommunityTheme();
  const [userId, setUserId] = useState<string | null>(null);
  const [myAuthorName, setMyAuthorName] = useState('Traveller');
  const [myUsername, setMyUsername] = useState('traveller');
  const [reels, setReels] = useState<CommunityPostRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [muted, setMuted] = useState(true);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [commentReelId, setCommentReelId] = useState<string | null>(null);
  const [comments, setComments] = useState<PostCommentItem[]>([]);
  const [commentInput, setCommentInput] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const loadReels = useCallback(async (uid: string, pageNum: number, append: boolean) => {
    const res = await listReelsFeedPage({ viewerId: uid, page: pageNum, pageSize: 8 });
    setReels((prev) => (append ? [...prev, ...res.items] : res.items));
    setHasMore(res.hasMore);
    setPage(pageNum);
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      const sb = getSupabaseClient();
      if (!sb) {
        if (active) setLoading(false);
        return;
      }
      const { data } = await sb.auth.getUser();
      const uid = data.user?.id || null;
      if (!active) return;
      setUserId(uid);
      if (uid) {
        const prof = await getCommunityProfile(uid);
        if (prof && active) {
          setMyAuthorName(prof.displayName);
          setMyUsername(prof.username);
        }
        await loadReels(uid, 0, false);
      }
      if (active) setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [loadReels]);

  const cardClass = darkMode
    ? 'bg-[#0F241D] border-[#214539] text-[#F4EFE4]'
    : 'bg-white border-[#E5DEC9] text-[#11261E]';

  const handleLike = async (reel: CommunityPostRecord) => {
    if (!userId) return;
    const res = await toggleCommunityPostLike(reel.id, userId);
    setReels((prev) =>
      prev.map((r) =>
        r.id === reel.id
          ? {
              ...r,
              likedByMe: res.liked,
              likesCount: res.likesCount,
            }
          : r
      )
    );
  };

  const handleSave = async (reel: CommunityPostRecord) => {
    if (!userId) return;
    await toggleSavePostToCollection(reel.id, userId, 'Saved Reels');
    setReels((prev) =>
      prev.map((r) => (r.id === reel.id ? { ...r, savedByMe: !r.savedByMe } : r))
    );
    setStatusMsg('Updated Saved Reels collection');
    setTimeout(() => setStatusMsg(null), 2000);
  };

  const openComments = async (reelId: string) => {
    setCommentReelId(reelId);
    const list = await listPostComments(reelId);
    setComments(list);
  };

  const submitComment = async () => {
    if (!userId || !commentReelId || !commentInput.trim()) return;
    const created = await addCommunityComment({
      postId: commentReelId,
      userId,
      authorName: myAuthorName,
      authorUsername: myUsername,
      body: commentInput.trim(),
    });
    if (created) {
      setComments((prev) => [...prev, created]);
      setReels((prev) =>
        prev.map((r) =>
          r.id === commentReelId ? { ...r, commentsCount: r.commentsCount + 1 } : r
        )
      );
      setCommentInput('');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-black flex items-center gap-2">
            <Film className="w-5 h-5 text-[#0F5B44]" />
            <span>Travel Reels</span>
          </h1>
          <p className="text-xs opacity-75">Short Bharat journeys (≤ 30s &amp; 15 MB)</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setMuted((m) => !m)}
            className={`px-3 py-1.5 rounded-full border text-xs font-bold flex items-center gap-1 ${cardClass}`}
          >
            {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
            <span>{muted ? 'Muted' : 'Sound On'}</span>
          </button>
          <Link
            href="/community/create"
            className="px-3 py-1.5 rounded-full bg-[#0F5B44] text-white text-xs font-bold flex items-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Reel</span>
          </Link>
        </div>
      </div>

      {statusMsg && (
        <div className="rounded-xl bg-emerald-600 text-white px-3 py-2 text-xs font-bold">
          {statusMsg}
        </div>
      )}

      {loading ? (
        <div className={`rounded-2xl border p-8 text-center text-xs font-bold ${cardClass}`}>
          Loading Travel Reels...
        </div>
      ) : reels.length === 0 ? (
        <div className={`rounded-2xl border p-8 text-center space-y-3 ${cardClass}`}>
          <Film className="w-10 h-10 mx-auto text-[#0F5B44]" />
          <h2 className="text-sm font-black">No Travel Reels Yet</h2>
          <p className="text-xs opacity-75 max-w-sm mx-auto">
            Upload your first vertical travel clip (up to 30 seconds and 15 MB) to share temples,
            mountain passes, train rides, and local food across Bharat.
          </p>
          <Link
            href="/community/create"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0F5B44] text-white text-xs font-bold"
          >
            <Plus className="w-4 h-4" />
            <span>Upload Reel</span>
          </Link>
        </div>
      ) : (
        <div className="space-y-4 snap-y snap-mandatory">
          {reels.map((reel) => {
            const vid = reel.media.find((m) => m.mediaType === 'video') || reel.media[0];
            return (
              <div
                key={reel.id}
                className="relative rounded-3xl overflow-hidden bg-black text-white snap-start aspect-[9/16] max-h-[75vh] mx-auto max-w-sm border border-[#214539]"
              >
                {vid?.url && (
                  <video
                    src={vid.url}
                    muted={muted}
                    playsInline
                    loop
                    controls
                    className="w-full h-full object-cover"
                  />
                )}

                {/* Right Action Column */}
                <div className="absolute right-3 bottom-20 flex flex-col items-center gap-3 z-10">
                  <button
                    type="button"
                    onClick={() => void handleLike(reel)}
                    className="flex flex-col items-center gap-0.5 text-xs font-bold"
                  >
                    <Heart
                      className={`w-6 h-6 ${reel.likedByMe ? 'fill-rose-500 text-rose-500' : 'text-white'}`}
                    />
                    <span>{reel.likesCount}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void openComments(reel.id)}
                    className="flex flex-col items-center gap-0.5 text-xs font-bold"
                  >
                    <MessageCircle className="w-6 h-6" />
                    <span>{reel.commentsCount}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSave(reel)}
                    className="flex flex-col items-center gap-0.5 text-xs font-bold"
                  >
                    <Bookmark className={`w-6 h-6 ${reel.savedByMe ? 'fill-amber-400 text-amber-400' : ''}`} />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (typeof navigator !== 'undefined' && navigator.clipboard) {
                        void navigator.clipboard.writeText(`${window.location.origin}/community/post?id=${reel.id}`);
                        setStatusMsg('Reel link copied');
                        setTimeout(() => setStatusMsg(null), 2000);
                      }
                    }}
                  >
                    <Share2 className="w-5 h-5" />
                  </button>
                </div>

                {/* Bottom Metadata */}
                <div className="absolute inset-x-0 bottom-0 p-4 bg-gradient-to-t from-black/85 via-black/40 to-transparent pointer-events-none">
                  <p className="text-xs font-black">@{reel.authorUsername}</p>
                  {reel.caption && <p className="text-xs mt-1 line-clamp-2">{reel.caption}</p>}
                  {reel.placeName && (
                    <p className="text-[11px] text-emerald-300 mt-1 flex items-center gap-1">
                      <MapPin className="w-3 h-3" />
                      <span>{reel.placeName}</span>
                    </p>
                  )}
                </div>
              </div>
            );
          })}

          {hasMore && userId && (
            <div className="text-center">
              <button
                type="button"
                onClick={() => void loadReels(userId, page + 1, true)}
                className="px-4 py-2 rounded-xl bg-[#0F5B44] text-white text-xs font-bold"
              >
                Load More Reels
              </button>
            </div>
          )}
        </div>
      )}

      {/* Comments Drawer */}
      {commentReelId && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-end sm:items-center justify-center p-3">
          <div className={`w-full max-w-md rounded-2xl border p-4 space-y-3 ${cardClass}`}>
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black">Reel Comments</h3>
              <button
                type="button"
                onClick={() => setCommentReelId(null)}
                className="text-xs font-bold opacity-75"
              >
                Close
              </button>
            </div>
            <div className="max-h-60 overflow-y-auto space-y-2">
              {comments.length === 0 ? (
                <p className="text-xs opacity-70">No comments yet. Be the first to reply!</p>
              ) : (
                comments.map((c) => (
                  <div key={c.id} className="text-xs border-b border-black/10 pb-1.5">
                    <span className="font-bold">@{c.authorUsername}: </span>
                    <span>{c.body}</span>
                  </div>
                ))
              )}
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={commentInput}
                onChange={(e) => setCommentInput(e.target.value)}
                placeholder="Write a comment..."
                className="flex-1 px-3 py-2 rounded-xl border border-gray-300 dark:border-gray-700 bg-transparent text-xs"
              />
              <button
                type="button"
                onClick={() => void submitComment()}
                className="px-4 py-2 rounded-xl bg-[#0F5B44] text-white text-xs font-bold"
              >
                Send
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
