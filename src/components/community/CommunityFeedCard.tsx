'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Bookmark,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Compass,
  Heart,
  MapPin,
  MessageCircle,
  MoreHorizontal,
  Pin,
  Send,
  Trash2,
} from 'lucide-react';
import {
  addCommunityComment,
  CommunityPostRecord,
  deleteCommunityComment,
  editCommunityPost,
  listPostComments,
  listSavedCollections,
  markPostNotInterested,
  pinCommunityComment,
  PostCommentItem,
  reportCommunityPost,
  softDeletePost,
  toggleArchivePost,
  toggleCommentLike,
  toggleCommunityPostLike,
  togglePinPost,
  toggleSavePostToCollection,
} from '@/lib/community/posts-feed-service';
import { useCommunityTheme } from './CommunityThemeContext';

interface CommunityFeedCardProps {
  post: CommunityPostRecord;
  viewerId?: string | null;
  viewerName?: string;
  viewerUsername?: string;
  onChanged?: () => void;
}

export const CommunityFeedCard: React.FC<CommunityFeedCardProps> = ({
  post,
  viewerId,
  viewerName = 'Traveller',
  viewerUsername = 'traveller',
  onChanged,
}) => {
  const { darkMode } = useCommunityTheme();
  const [slideIdx, setSlideIdx] = useState(0);
  const [liked, setLiked] = useState(post.likedByMe);
  const [likesCount, setLikesCount] = useState(post.likesCount);
  const [saved, setSaved] = useState(post.savedByMe);
  const [showMenu, setShowMenu] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editCaption, setEditCaption] = useState(post.caption);
  const [showComments, setShowComments] = useState(false);
  const [comments, setComments] = useState<PostCommentItem[]>([]);
  const [commentInput, setCommentInput] = useState('');
  const [replyTo, setReplyTo] = useState<PostCommentItem | null>(null);
  const [showCollections, setShowCollections] = useState(false);
  const [newCollectionName, setNewCollectionName] = useState('');
  const [toast, setToast] = useState<string | null>(null);

  const isOwner = Boolean(viewerId && viewerId === post.userId);

  const flash = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2200);
  };

  useEffect(() => {
    if (showComments) {
      listPostComments(post.id).then(setComments).catch(() => {});
    }
  }, [showComments, post.id]);

  const handleLike = async (onlyIfUnliked = false) => {
    if (!viewerId) return flash('Sign in to like posts');
    if (onlyIfUnliked && liked) return;
    const res = await toggleCommunityPostLike(post.id, viewerId);
    setLiked(res.liked);
    setLikesCount(res.likesCount);
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!viewerId) return flash('Sign in to comment');
    if (!commentInput.trim()) return;
    try {
      const added = await addCommunityComment({
        postId: post.id,
        userId: viewerId,
        authorName: viewerName,
        authorUsername: viewerUsername,
        body: commentInput,
        parentId: replyTo?.id,
      });
      setComments((prev) => [...prev, added]);
      setCommentInput('');
      setReplyTo(null);
    } catch (err: any) {
      flash(err?.message || 'Could not post comment');
    }
  };

  const handleShare = async () => {
    const url =
      typeof window !== 'undefined' ? `${window.location.origin}/community/post?id=${post.id}` : '';
    try {
      if (navigator.share) {
        await navigator.share({ title: `${post.authorName} on NIKDHARA`, url });
        return;
      }
      if (navigator.clipboard?.writeText && url) {
        await navigator.clipboard.writeText(url);
        flash('Post link copied!');
      }
    } catch {}
  };

  const cardClass = darkMode
    ? 'border-[#1E3B32] bg-[#0F231E] text-[#F5EFE2]'
    : 'border-[#E2D5BD] bg-white text-[#0B3528]';

  const mediaList = post.media || [];
  const activeMedia = mediaList[slideIdx] || mediaList[0];

  return (
    <article className={`rounded-3xl border overflow-hidden shadow-xs ${cardClass}`}>
      {toast && (
        <div className="px-4 py-1.5 bg-[#0F5B44] text-white text-[11px] font-bold">{toast}</div>
      )}

      {/* Header */}
      <div className="px-4 py-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <Link
            href={`/community/profile?id=${post.userId}`}
            className="w-9 h-9 rounded-full overflow-hidden bg-[#0F5B44] text-white text-xs font-black flex items-center justify-center shrink-0"
          >
            {post.authorAvatar ? (
              <img src={post.authorAvatar} alt={post.authorName} className="w-full h-full object-cover" />
            ) : (
              post.authorName.slice(0, 2).toUpperCase()
            )}
          </Link>
          <div className="min-w-0">
            <div className="flex items-center gap-1">
              <Link
                href={`/community/profile?id=${post.userId}`}
                className="text-xs font-black truncate hover:underline"
              >
                @{post.authorUsername}
              </Link>
              {post.authorVerified && <CheckCircle2 className="w-3.5 h-3.5 text-[#167946] shrink-0" />}
              {post.isPinned && <Pin className="w-3 h-3 text-amber-500 shrink-0" />}
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[10.5px] opacity-75">
              {post.placeName && (
                <>
                  <Link
                    href={`/community/place?id=${encodeURIComponent(post.placeId || post.placeName)}`}
                    className="inline-flex items-center gap-0.5 hover:underline"
                  >
                    <MapPin className="w-3 h-3" /> {post.placeName}
                  </Link>
                  <Link
                    href={`/community/trips?addPlace=${encodeURIComponent(post.placeName)}`}
                    className="px-1.5 py-0.5 rounded bg-[#0F5B44]/10 text-[#0F5B44] dark:text-emerald-300 font-bold hover:underline"
                  >
                    + Trip
                  </Link>
                </>
              )}
              {post.tripTitle && (
                <Link
                  href="/"
                  className="inline-flex items-center gap-0.5 text-[#0F5B44] dark:text-amber-300 font-bold hover:underline"
                >
                  <Compass className="w-3 h-3" /> View trip
                </Link>
              )}
            </div>
          </div>
        </div>

        <div className="relative">
          <button
            type="button"
            onClick={() => setShowMenu((v) => !v)}
            aria-label="Post options"
            className="p-1.5 rounded-full hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
          >
            <MoreHorizontal className="w-4 h-4" />
          </button>
          {showMenu && (
            <div className="absolute right-0 top-8 z-20 w-44 rounded-xl border border-[#E2D5BD] dark:border-[#1E3B32] bg-white dark:bg-[#0F231E] shadow-lg py-1 text-xs">
              <Link
                href={`/community/post?id=${post.id}`}
                className="block px-3 py-2 hover:bg-black/5 dark:hover:bg-white/5"
              >
                Open post page
              </Link>
              {isOwner ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setEditing(true);
                      setShowMenu(false);
                    }}
                    className="w-full text-left px-3 py-2 hover:bg-black/5 cursor-pointer"
                  >
                    Edit caption
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const pinned = await togglePinPost(post.id, viewerId!);
                      setShowMenu(false);
                      flash(pinned ? 'Pinned to profile' : 'Unpinned');
                      onChanged?.();
                    }}
                    className="w-full text-left px-3 py-2 hover:bg-black/5 cursor-pointer"
                  >
                    {post.isPinned ? 'Unpin from profile' : 'Pin to profile'}
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await toggleArchivePost(post.id, viewerId!);
                      setShowMenu(false);
                      flash('Moved to archive');
                      onChanged?.();
                    }}
                    className="w-full text-left px-3 py-2 hover:bg-black/5 cursor-pointer"
                  >
                    Archive post
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await softDeletePost(post.id, viewerId!);
                      setShowMenu(false);
                      flash('Moved to Recently Deleted (30 days)');
                      onChanged?.();
                    }}
                    className="w-full text-left px-3 py-2 text-rose-700 font-bold hover:bg-rose-50 cursor-pointer"
                  >
                    Delete post
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      if (viewerId) markPostNotInterested(viewerId, post.id);
                      setShowMenu(false);
                      flash('Marked Not Interested');
                      onChanged?.();
                    }}
                    className="w-full text-left px-3 py-2 hover:bg-black/5 cursor-pointer"
                  >
                    Not interested
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (viewerId) reportCommunityPost(viewerId, post.id, 'Reported by user');
                      setShowMenu(false);
                      flash('Post reported');
                    }}
                    className="w-full text-left px-3 py-2 text-rose-700 hover:bg-rose-50 cursor-pointer"
                  >
                    Report post
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Media Carousel */}
      {activeMedia && (
        <div
          className="relative bg-black/5 dark:bg-black/40 aspect-square sm:aspect-[4/3] select-none"
          onDoubleClick={() => void handleLike(true)}
        >
          {activeMedia.mediaType === 'video' ? (
            <video
              src={activeMedia.url}
              controls
              muted
              autoPlay
              loop
              playsInline
              className="w-full h-full object-cover bg-black"
            />
          ) : (
            <img
              src={activeMedia.url}
              alt={activeMedia.altText || post.caption || 'Travel photo'}
              loading="lazy"
              className="w-full h-full object-cover"
            />
          )}

          {mediaList.length > 1 && (
            <>
              {slideIdx > 0 && (
                <button
                  type="button"
                  onClick={() => setSlideIdx((i) => Math.max(0, i - 1))}
                  aria-label="Previous slide"
                  className="absolute left-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-black/55 text-white flex items-center justify-center cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
              )}
              {slideIdx < mediaList.length - 1 && (
                <button
                  type="button"
                  onClick={() => setSlideIdx((i) => Math.min(mediaList.length - 1, i + 1))}
                  aria-label="Next slide"
                  className="absolute right-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-black/55 text-white flex items-center justify-center cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              )}
              <div className="absolute bottom-2 inset-x-0 flex justify-center gap-1">
                {mediaList.map((m, idx) => (
                  <span
                    key={m.id}
                    className={`w-1.5 h-1.5 rounded-full ${
                      idx === slideIdx ? 'bg-white' : 'bg-white/45'
                    }`}
                  />
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {/* Action Bar */}
      <div className="px-4 py-3 space-y-2">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => void handleLike(false)}
              aria-label="Like"
              className="inline-flex items-center gap-1 text-xs font-bold cursor-pointer"
            >
              <Heart className={`w-5 h-5 ${liked ? 'fill-rose-500 text-rose-500' : ''}`} />
              {(!post.hideLikeCount || isOwner) && <span>{likesCount}</span>}
            </button>
            {post.allowComments && (
              <button
                type="button"
                onClick={() => setShowComments((v) => !v)}
                aria-label="Comments"
                className="inline-flex items-center gap-1 text-xs font-bold cursor-pointer"
              >
                <MessageCircle className="w-5 h-5" />
                <span>{comments.length || post.commentsCount}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleShare()}
              aria-label="Share"
              className="inline-flex items-center gap-1 text-xs font-bold cursor-pointer"
            >
              <Send className="w-4.5 h-4.5" />
            </button>
          </div>
          <button
            type="button"
            onClick={() => setShowCollections((v) => !v)}
            aria-label="Save post"
            className="cursor-pointer"
          >
            <Bookmark className={`w-5 h-5 ${saved ? 'fill-[#0F5B44] text-[#0F5B44]' : ''}`} />
          </button>
        </div>

        {/* Save Collection Picker */}
        {showCollections && viewerId && (
          <div className="p-2.5 rounded-2xl border border-[#E2D5BD] dark:border-[#1E3B32] space-y-2 text-xs">
            <p className="font-bold">Save to collection</p>
            <div className="flex flex-wrap gap-1.5">
              {listSavedCollections(viewerId).map((col) => (
                <button
                  key={col.id}
                  type="button"
                  onClick={() => {
                    const nextSaved = toggleSavePostToCollection(viewerId, post.id, col.name);
                    setSaved(nextSaved);
                    setShowCollections(false);
                    flash(nextSaved ? `Saved to ${col.name}` : `Removed from ${col.name}`);
                  }}
                  className="px-2.5 py-1 rounded-full bg-[#0F5B44]/10 text-[#0F5B44] font-bold text-[11px] cursor-pointer"
                >
                  {col.name}
                </button>
              ))}
            </div>
            <div className="flex gap-1.5">
              <input
                type="text"
                value={newCollectionName}
                onChange={(e) => setNewCollectionName(e.target.value)}
                placeholder="New trip collection..."
                className="flex-1 rounded-lg border border-[#E2D5BD] bg-transparent px-2 py-1 text-[11px]"
              />
              <button
                type="button"
                onClick={() => {
                  if (!newCollectionName.trim()) return;
                  const nextSaved = toggleSavePostToCollection(
                    viewerId,
                    post.id,
                    newCollectionName.trim()
                  );
                  setSaved(nextSaved);
                  setNewCollectionName('');
                  setShowCollections(false);
                  flash('Saved to new collection');
                }}
                className="px-2.5 py-1 rounded-lg bg-[#0F5B44] text-white text-[11px] font-bold cursor-pointer"
              >
                Create &amp; Save
              </button>
            </div>
          </div>
        )}

        {/* Caption or Inline Editor */}
        {editing ? (
          <div className="space-y-2">
            <textarea
              rows={2}
              value={editCaption}
              onChange={(e) => setEditCaption(e.target.value)}
              className="w-full rounded-xl border border-[#E2D5BD] bg-transparent p-2 text-xs"
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={async () => {
                  if (!viewerId) return;
                  await editCommunityPost(post.id, viewerId, { caption: editCaption });
                  setEditing(false);
                  flash('Caption updated');
                  onChanged?.();
                }}
                className="px-3 py-1 rounded-full bg-[#0F5B44] text-white text-[11px] font-bold cursor-pointer"
              >
                Save
              </button>
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="px-3 py-1 rounded-full border text-[11px] font-bold cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <p className="text-xs leading-relaxed">
            <span className="font-black mr-1.5">@{post.authorUsername}</span>
            <span>{post.caption}</span>
          </p>
        )}

        {/* Comments & Threaded Replies */}
        {showComments && post.allowComments && (
          <div className="pt-2 border-t border-[#E2D5BD] dark:border-[#1E3B32] space-y-2 text-xs">
            {comments.map((c) => (
              <div
                key={c.id}
                className={`space-y-0.5 ${c.parentId ? 'pl-4 border-l-2 border-[#E2D5BD]' : ''}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <p>
                    <span className="font-bold mr-1">@{c.authorUsername}</span>
                    <span>{c.body}</span>
                    {c.isPinned && (
                      <span className="ml-1.5 text-[9px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-bold">
                        Pinned
                      </span>
                    )}
                  </p>
                  <div className="flex items-center gap-1.5 shrink-0 text-[10px]">
                    <button
                      type="button"
                      onClick={async () => {
                        await toggleCommentLike(c.id);
                        setComments(await listPostComments(post.id));
                      }}
                      className="opacity-75 hover:opacity-100 cursor-pointer"
                    >
                      ♥ {c.likesCount}
                    </button>
                    <button
                      type="button"
                      onClick={() => setReplyTo(c)}
                      className="opacity-75 hover:opacity-100 cursor-pointer"
                    >
                      Reply
                    </button>
                    {isOwner && (
                      <button
                        type="button"
                        onClick={async () => {
                          await pinCommunityComment(c.id, viewerId!);
                          setComments(await listPostComments(post.id));
                        }}
                        className="opacity-75 hover:opacity-100 cursor-pointer"
                      >
                        Pin
                      </button>
                    )}
                    {(c.userId === viewerId || isOwner) && (
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteCommunityComment(c.id, viewerId!, post.userId);
                          setComments(await listPostComments(post.id));
                        }}
                        aria-label="Delete comment"
                        className="text-rose-600 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}

            <form onSubmit={handleAddComment} className="flex gap-1.5 pt-1">
              <input
                type="text"
                value={commentInput}
                onChange={(e) => setCommentInput(e.target.value)}
                placeholder={
                  replyTo ? `Replying to @${replyTo.authorUsername}...` : 'Add a comment...'
                }
                className="flex-1 rounded-xl border border-[#E2D5BD] dark:border-[#1E3B32] bg-transparent px-3 py-1.5 text-xs"
              />
              <button
                type="submit"
                className="px-3 py-1.5 rounded-xl bg-[#0F5B44] text-white text-xs font-bold cursor-pointer"
              >
                Post
              </button>
            </form>
          </div>
        )}
      </div>
    </article>
  );
};
