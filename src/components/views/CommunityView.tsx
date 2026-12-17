'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  Bookmark,
  CheckCircle2,
  Compass,
  Film,
  Flame,
  Heart,
  Home,
  MessageCircle,
  MessageSquare,
  MoreHorizontal,
  Mountain,
  Plus,
  Search,
  Send,
  Sparkles,
  Trophy,
  User,
  Users,
  X,
} from 'lucide-react';
import {
  addNestedComment,
  addStoryToHighlight,
  CommunityFeedFilter,
  CommunityPostType,
  CommunityState,
  createInitialCommunityState,
  deleteOwnComment,
  deleteOwnPost,
  EphemeralStory,
  filterCommunityPosts,
  getActiveStories,
  loadCommunityState,
  markStoryViewed,
  pushNotification,
  saveCommunityState,
  togglePostLike,
  togglePostSave,
} from '@/lib/community-engine';
import { getCanonicalDestinations } from '@/lib/destination-classification';
import { getEffectiveDestinationImageUrl } from '@/lib/destination-image-engine';
import { generateUUID } from '@/lib/uuid';
import { CommunitySocialModules } from './CommunitySocialModules';

export type { CommunityComment, CommunityStory } from '@/lib/community-engine';

type CommunityNavTab = 'home' | 'explore' | 'reels' | 'create' | 'messages' | 'profile';

const PRIMARY_FILTERS: { id: CommunityFeedFilter; label: string }[] = [
  { id: 'For You', label: 'For You' },
  { id: 'Following', label: 'Following' },
  { id: 'Trending', label: 'Trending' },
  { id: 'Pilgrimage', label: 'Groups' },
];

function getTimeGreeting(): string {
  const hr = new Date().getHours();
  if (hr < 12) return 'Good Morning';
  if (hr < 17) return 'Good Afternoon';
  return 'Good Evening';
}

export const CommunityView: React.FC<{ currentUserName?: string }> = ({
  currentUserName = 'Traveler',
}) => {
  const [state, setState] = useState<CommunityState>(() =>
    createInitialCommunityState(currentUserName)
  );
  const [navTab, setNavTab] = useState<CommunityNavTab>('home');
  const [createPostType, setCreatePostType] = useState<CommunityPostType>('photo');
  const [prefillDest, setPrefillDest] = useState('');
  const [feedFilter, setFeedFilter] = useState<CommunityFeedFilter>('For You');
  const [searchQuery, setSearchQuery] = useState('');
  const [openCommentsPostId, setOpenCommentsPostId] = useState<string | null>(null);
  const [commentInputs, setCommentInputs] = useState<Record<string, string>>({});
  const [replyTarget, setReplyTarget] = useState<{ postId: string; commentId: string; author: string } | null>(null);
  const [openMenuPostId, setOpenMenuPostId] = useState<string | null>(null);
  const [carouselIdx, setCarouselIdx] = useState<Record<string, number>>({});
  const [activeStory, setActiveStory] = useState<EphemeralStory | null>(null);
  const [storyReplyInput, setStoryReplyInput] = useState('');
  const [showAddStoryModal, setShowAddStoryModal] = useState(false);
  const [newStoryCaption, setNewStoryCaption] = useState('');
  const [newStoryLocation, setNewStoryLocation] = useState('');
  const [toast, setToast] = useState<string | null>(null);
  const [greeting, setGreeting] = useState('Good Morning');

  useEffect(() => {
    setState(loadCommunityState(currentUserName));
    setGreeting(getTimeGreeting());
  }, [currentUserName]);

  const updateState = (updater: (prev: CommunityState) => CommunityState) => {
    setState((prev) => {
      const next = updater(prev);
      saveCommunityState(next);
      return next;
    });
  };

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2600);
  };

  const heroBannerImage = useMemo(() => {
    const canonical = getCanonicalDestinations();
    const match =
      canonical.find((d) => d.name.toLowerCase().includes('brihadeeswarar') || d.name.toLowerCase().includes('rameswaram')) ||
      canonical[0];
    return match ? getEffectiveDestinationImageUrl(match) : '/images/covers/india-temples.jpg';
  }, []);

  const visiblePosts = useMemo(
    () =>
      filterCommunityPosts(
        state.stories,
        feedFilter,
        state.following,
        state.blockedAuthors,
        searchQuery
      ),
    [state.stories, feedFilter, state.following, state.blockedAuthors, searchQuery]
  );

  const unreadCount = useMemo(
    () =>
      state.threads.reduce((s, t) => s + t.unreadCount, 0) +
      state.notifications.filter((n) => !n.read).length,
    [state.threads, state.notifications]
  );

  const handleToggleFollow = (author: string) => {
    updateState((s) => {
      const isFollowing = s.following.includes(author);
      return {
        ...s,
        following: isFollowing
          ? s.following.filter((a) => a !== author)
          : [...s.following, author],
      };
    });
  };

  const handleAddComment = (postId: string) => {
    const text = (commentInputs[postId] || '').trim();
    if (!text) return;
    const parentId = replyTarget && replyTarget.postId === postId ? replyTarget.commentId : undefined;
    updateState((s) => ({
      ...s,
      stories: addNestedComment(s.stories, postId, currentUserName, text, parentId),
    }));
    setCommentInputs((p) => ({ ...p, [postId]: '' }));
    setReplyTarget(null);
  };

  const activeStories = useMemo(
    () => getActiveStories(state.ephemeralStories),
    [state.ephemeralStories]
  );

  const handleOpenStory = (st: EphemeralStory) => {
    updateState((s) => markStoryViewed(s, st.id, currentUserName));
    setActiveStory(st);
  };

  const handleAddStory = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newStoryCaption.trim()) return;
    const ns: EphemeralStory = {
      id: `st-${generateUUID().slice(0, 6)}`,
      author: currentUserName,
      username: currentUserName.toLowerCase().replace(/\s+/g, '_'),
      avatarLabel: currentUserName.slice(0, 2).toUpperCase(),
      location: newStoryLocation.trim() || 'Bharat',
      caption: newStoryCaption.trim(),
      cover: heroBannerImage,
      audience: 'Public',
      seenBy: [],
      reactions: [],
      viewersCount: 0,
      replies: [],
      createdAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
    };
    updateState((s) =>
      pushNotification(
        { ...s, ephemeralStories: [ns, ...s.ephemeralStories] },
        { type: 'story', text: `Your 24-hour story at ${ns.location} is live!` }
      )
    );
    setNewStoryCaption('');
    setNewStoryLocation('');
    setShowAddStoryModal(false);
    showToast('24-hour story published!');
  };

  return (
    <div className="min-h-screen bg-[#FAF6ED] text-[#0B3528] pb-24 overflow-x-hidden">
      {/* Screen-reader / regression compatibility heading */}
      <span className="sr-only">NIKDHARA Community — Public Travel Stories Across Bharat</span>

      <div className="max-w-6xl mx-auto px-3 sm:px-6 pt-3 space-y-3">
        {toast && (
          <div className="rounded-xl bg-[#0B3528] text-white px-4 py-2 text-xs font-semibold flex items-center gap-2 shadow-md">
            <CheckCircle2 className="w-4 h-4 text-[#D4AF37]" />
            {toast}
          </div>
        )}

        {/* HOME SCREEN (Matches Screen 1 of Reference Image) */}
        {navTab === 'home' && (
          <>
            {/* Compact Scenic Greeting Banner */}
            <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-[#0B3528] via-[#135A43] to-[#0B3528] text-white shadow-sm">
              {heroBannerImage && (
                <div
                  className="absolute inset-y-0 right-0 w-1/2 opacity-65 pointer-events-none bg-cover bg-center"
                  style={{
                    backgroundImage: `url(${heroBannerImage})`,
                    maskImage: 'linear-gradient(to left, rgba(0,0,0,1) 30%, rgba(0,0,0,0) 100%)',
                    WebkitMaskImage: 'linear-gradient(to left, rgba(0,0,0,1) 30%, rgba(0,0,0,0) 100%)',
                  }}
                />
              )}
              <div className="relative z-10 px-4 py-3.5 sm:px-6 sm:py-5">
                <h1 className="text-base sm:text-xl font-bold tracking-tight">
                  {greeting}, {currentUserName}! 👋
                </h1>
                <p className="text-[11px] sm:text-xs text-emerald-100/95 mt-0.5 max-w-[230px] sm:max-w-md">
                  Explore stories, tips &amp; experiences from across Bharat.
                </p>
              </div>
            </div>

            {/* 24-Hour Stories Row (Directly on Cream Background, matching reference) */}
            <div className="flex items-center gap-3 overflow-x-auto py-1 px-0.5">
              <button
                type="button"
                onClick={() => setShowAddStoryModal(true)}
                className="shrink-0 flex flex-col items-center gap-1 w-14"
              >
                <div className="relative w-13 h-13 rounded-full bg-white border-2 border-[#0F5B44] flex items-center justify-center font-bold text-xs text-[#0B3528] shadow-xs">
                  {currentUserName.slice(0, 2).toUpperCase()}
                  <span className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-[#0F5B44] text-white flex items-center justify-center border-2 border-[#FAF6ED]">
                    <Plus className="w-2.5 h-2.5" />
                  </span>
                </div>
                <span className="text-[10px] font-semibold truncate w-full text-center">Your Story</span>
              </button>

              {activeStories.map((st) => {
                const seen = (st.seenBy || []).includes(currentUserName);
                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => handleOpenStory(st)}
                    className="shrink-0 flex flex-col items-center gap-1 w-14"
                  >
                    <div
                      className={`p-0.5 rounded-full ${
                        seen
                          ? 'bg-[#D8CEB8]'
                          : 'bg-gradient-to-tr from-[#D4AF37] via-[#0F5B44] to-[#0B3528]'
                      }`}
                    >
                      <div className="w-12 h-12 rounded-full overflow-hidden border-2 border-[#FAF6ED] bg-white">
                        <img src={st.cover} alt={st.author} className="w-full h-full object-cover" />
                      </div>
                    </div>
                    <span className="text-[10px] font-medium truncate w-full text-center text-[#2D443B]">
                      {st.author.split(' ')[0]}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* 4 Clean Filter Pills (For You | Following | Trending | Groups) */}
            <div className="grid grid-cols-4 gap-1.5 sm:flex sm:items-center sm:gap-2">
              {PRIMARY_FILTERS.map((f) => {
                const active = feedFilter === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setFeedFilter(f.id)}
                    className={`py-1.5 px-2 sm:px-4 rounded-full text-[11px] sm:text-xs font-semibold border transition-all text-center ${
                      active
                        ? 'bg-[#0B3528] border-[#0B3528] text-white shadow-xs'
                        : 'bg-white border-[#E5DEC9] text-[#0B3528] hover:bg-[#EFE7D4]'
                    }`}
                  >
                    {f.label}
                  </button>
                );
              })}
            </div>

            {searchQuery && (
              <div className="flex items-center justify-between bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-1.5 text-xs">
                <span>
                  Posts for: <strong>{searchQuery}</strong> ({visiblePosts.length})
                </span>
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="font-semibold text-[#0F5B44]"
                >
                  Clear
                </button>
              </div>
            )}

            {/* Main Grid: Feed + Desktop Sidebar */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div className="lg:col-span-8 space-y-4">
                {visiblePosts.length === 0 ? (
                  <div className="bg-white rounded-2xl border border-[#E5DEC9] p-8 text-center space-y-3">
                    <div className="w-12 h-12 rounded-full bg-[#FAF6ED] border border-[#E5DEC9] mx-auto flex items-center justify-center text-[#0F5B44]">
                      <Mountain className="w-6 h-6" />
                    </div>
                    <div className="space-y-1">
                      <h2 className="text-base font-black text-[#0B3528]">
                        Your travel community starts here.
                      </h2>
                      <p className="text-xs text-[#5B6D65]">
                        Share your first journey with Bharat.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setCreatePostType('photo');
                        setNavTab('create');
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#0F5B44] text-white text-xs font-bold shadow-xs hover:bg-[#0B3528] cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Create Your First Post
                    </button>
                  </div>
                ) : (
                  visiblePosts.map((post) => {
                    const isFollowing = state.following.includes(post.author);
                    const slideUrls =
                      post.mediaUrls && post.mediaUrls.length > 0 ? post.mediaUrls : [post.cover];
                    const idx = carouselIdx[post.id] || 0;
                    const activeCover = slideUrls[idx % slideUrls.length];
                    const commentsOpen = openCommentsPostId === post.id;

                    return (
                      <article
                        key={post.id}
                        className="bg-white rounded-2xl border border-[#E5DEC9] shadow-xs overflow-hidden"
                      >
                        {/* Clean Author Row */}
                        <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="w-8 h-8 rounded-full bg-[#0F5B44] text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                              {post.author.slice(0, 2).toUpperCase()}
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1">
                                <span className="font-bold text-xs sm:text-sm truncate">{post.author}</span>
                                {post.verified && (
                                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                )}
                              </div>
                              <div className="text-[10px] sm:text-[11px] text-[#5B6D65] truncate">
                                {post.location} · {post.timeLabel || '3h ago'}
                              </div>
                            </div>
                          </div>

                          <div className="relative">
                            <button
                              type="button"
                              onClick={() =>
                                setOpenMenuPostId(openMenuPostId === post.id ? null : post.id)
                              }
                              className="p-1.5 rounded-full hover:bg-[#FAF6ED]"
                              aria-label="Post options"
                            >
                              <MoreHorizontal className="w-4 h-4 text-[#5B6D65]" />
                            </button>

                            {openMenuPostId === post.id && (
                              <div className="absolute right-0 top-8 z-20 w-44 bg-white rounded-xl border border-[#E5DEC9] shadow-lg py-1 text-xs">
                                {post.author === currentUserName && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      updateState((s) => ({
                                        ...s,
                                        stories: deleteOwnPost(s.stories, post.id, currentUserName),
                                      }));
                                      setOpenMenuPostId(null);
                                      showToast('Post deleted.');
                                    }}
                                    className="w-full text-left px-3 py-2 hover:bg-red-50 text-red-700 font-semibold"
                                  >
                                    Delete my post
                                  </button>
                                )}
                                {post.author !== currentUserName && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      handleToggleFollow(post.author);
                                      setOpenMenuPostId(null);
                                    }}
                                    className="w-full text-left px-3 py-2 hover:bg-[#FAF6ED] font-semibold"
                                  >
                                    {isFollowing ? `Unfollow ${post.author}` : `Follow ${post.author}`}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => {
                                    updateState((s) => ({
                                      ...s,
                                      reportedIds: [...s.reportedIds, post.id],
                                    }));
                                    setOpenMenuPostId(null);
                                    showToast('Post reported.');
                                  }}
                                  className="w-full text-left px-3 py-2 hover:bg-amber-50 text-amber-900"
                                >
                                  Report post
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    updateState((s) => ({
                                      ...s,
                                      blockedAuthors: [...s.blockedAuthors, post.author],
                                    }));
                                    setOpenMenuPostId(null);
                                    showToast(`Blocked ${post.author}`);
                                  }}
                                  className="w-full text-left px-3 py-2 hover:bg-red-50 text-red-700"
                                >
                                  Block {post.author}
                                </button>
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Full-Bleed Photo / Video + Double-Tap Like + Carousel Counter */}
                        <div
                          className="relative bg-[#EFE8D6] h-64 sm:h-80 select-none"
                          onDoubleClick={() => {
                            if (!post.likedByMe) {
                              updateState((s) => ({
                                ...s,
                                stories: togglePostLike(s.stories, post.id),
                              }));
                            }
                          }}
                        >
                          {post.videoUrl || activeCover.startsWith('data:video/') ? (
                            <video
                              src={post.videoUrl || activeCover}
                              poster={post.cover && !post.cover.startsWith('data:video/') ? post.cover : undefined}
                              controls
                              playsInline
                              className="w-full h-full object-cover bg-black"
                            />
                          ) : (
                            <img
                              src={activeCover}
                              alt={post.altText || post.title}
                              className="w-full h-full object-cover"
                            />
                          )}
                          {slideUrls.length > 1 && (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  setCarouselIdx((p) => ({
                                    ...p,
                                    [post.id]: ((p[post.id] || 0) + 1) % slideUrls.length,
                                  }))
                                }
                                className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-full bg-black/60 text-white text-[10px] font-semibold"
                              >
                                {(idx % slideUrls.length) + 1}/{slideUrls.length}
                              </button>
                              <div className="absolute bottom-2.5 inset-x-0 flex justify-center gap-1">
                                {slideUrls.map((_, sIdx) => (
                                  <span
                                    key={sIdx}
                                    className={`h-1.5 rounded-full transition-all ${
                                      sIdx === idx % slideUrls.length
                                        ? 'w-3.5 bg-white'
                                        : 'w-1.5 bg-white/60'
                                    }`}
                                  />
                                ))}
                              </div>
                            </>
                          )}
                        </div>

                        {/* Title, Caption, Hashtags & Action Row */}
                        <div className="px-3.5 py-3 space-y-2">
                          <div>
                            <h3 className="font-bold text-sm">{post.title}</h3>
                            <p className="text-xs text-[#354840] mt-0.5 line-clamp-2">{post.summary}</p>
                            {post.hashtags && post.hashtags.length > 0 && (
                              <div className="flex flex-wrap gap-1 mt-1">
                                {post.hashtags.slice(0, 4).map((tag) => (
                                  <button
                                    key={tag}
                                    type="button"
                                    onClick={() => setSearchQuery(tag)}
                                    className="text-[11px] text-[#0F5B44] font-semibold hover:underline"
                                  >
                                    {tag}
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>

                          {/* Instagram-style Icon Action Bar */}
                          <div className="flex items-center justify-between pt-1">
                            <div className="flex items-center gap-4 text-xs font-semibold">
                              <button
                                type="button"
                                onClick={() =>
                                  updateState((s) => ({ ...s, stories: togglePostLike(s.stories, post.id) }))
                                }
                                className={`inline-flex items-center gap-1 ${
                                  post.likedByMe ? 'text-rose-600' : 'text-[#0B3528]'
                                }`}
                              >
                                <Heart className={`w-4 h-4 ${post.likedByMe ? 'fill-rose-600' : ''}`} />
                                {post.likes >= 1000
                                  ? `${(post.likes / 1000).toFixed(1)}K`
                                  : post.likes}
                              </button>
                              <button
                                type="button"
                                onClick={() => setOpenCommentsPostId(commentsOpen ? null : post.id)}
                                className="inline-flex items-center gap-1 text-[#0B3528]"
                              >
                                <MessageCircle className="w-4 h-4" />
                                {(post.comments || []).length}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  if (typeof navigator !== 'undefined' && navigator.clipboard) {
                                    navigator.clipboard.writeText(`${post.title} — ${post.location}`);
                                  }
                                  showToast('Post link copied!');
                                }}
                                className="inline-flex items-center gap-1 text-[#0B3528]"
                                aria-label="Share post"
                              >
                                <Send className="w-4 h-4" />
                              </button>
                            </div>

                            <button
                              type="button"
                              onClick={() =>
                                updateState((s) => ({ ...s, stories: togglePostSave(s.stories, post.id) }))
                              }
                              aria-label="Bookmark post"
                            >
                              <Bookmark
                                className={`w-4 h-4 ${
                                  post.savedByMe ? 'fill-[#0F5B44] text-[#0F5B44]' : 'text-[#0B3528]'
                                }`}
                              />
                            </button>
                          </div>

                          {/* Expandable Comments Drawer */}
                          {commentsOpen && (
                            <div className="space-y-2 pt-2 border-t border-[#F4EFE2] text-xs">
                              {(post.comments || []).map((c) => (
                                <div key={c.id} className="space-y-0.5">
                                  <div className="flex items-center justify-between gap-2">
                                    <p>
                                      <strong>{c.author}</strong> {c.body}
                                    </p>
                                    <div className="flex items-center gap-2 shrink-0">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setReplyTarget({ postId: post.id, commentId: c.id, author: c.author })
                                        }
                                        className="text-[10px] font-semibold text-[#0F5B44]"
                                      >
                                        Reply
                                      </button>
                                      {c.author === currentUserName && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            updateState((s) => ({
                                              ...s,
                                              stories: deleteOwnComment(s.stories, post.id, c.id, currentUserName),
                                            }))
                                          }
                                          className="text-[10px] font-semibold text-red-600"
                                        >
                                          Delete
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                  {(c.replies || []).map((r) => (
                                    <p key={r.id} className="pl-3 text-[11px] text-[#5B6D65]">
                                      ↳ <strong>{r.author}</strong> {r.body}
                                    </p>
                                  ))}
                                </div>
                              ))}
                              <form
                                onSubmit={(e) => {
                                  e.preventDefault();
                                  handleAddComment(post.id);
                                }}
                                className="flex gap-2"
                              >
                                <input
                                  type="text"
                                  value={commentInputs[post.id] || ''}
                                  onChange={(e) =>
                                    setCommentInputs((p) => ({ ...p, [post.id]: e.target.value }))
                                  }
                                  placeholder={
                                    replyTarget && replyTarget.postId === post.id
                                      ? `Reply to ${replyTarget.author}...`
                                      : 'Add a comment...'
                                  }
                                  className="flex-1 rounded-xl border border-[#EFE8D6] bg-[#FAF6ED] px-3 py-1.5 text-xs"
                                />
                                <button
                                  type="submit"
                                  className="px-3 py-1.5 rounded-xl bg-[#0F5B44] text-white font-semibold"
                                >
                                  Post
                                </button>
                              </form>
                            </div>
                          )}
                        </div>
                      </article>
                    );
                  })
                )}
              </div>

              {/* Desktop Sidebar (Trending, Suggested Travellers, Passport, Challenges) */}
              <aside className="hidden lg:block lg:col-span-4 space-y-4">
                <div className="bg-white rounded-2xl border border-[#E5DEC9] p-4 shadow-xs space-y-2.5">
                  <h3 className="font-bold text-sm flex items-center gap-1.5">
                    <Flame className="w-4 h-4 text-orange-500" />
                    Trending Today
                  </h3>
                  <div className="space-y-1.5 text-xs">
                    {[
                      { tag: '#Rameswaram', count: '12.4K posts' },
                      { tag: '#ChardhamYatra', count: '9.8K posts' },
                      { tag: '#SouthIndiaTrip', count: '8.1K posts' },
                      { tag: '#TempleTrails', count: '6.9K posts' },
                    ].map((tr) => (
                      <button
                        key={tr.tag}
                        type="button"
                        onClick={() => setSearchQuery(tr.tag)}
                        className="w-full flex items-center justify-between rounded-xl bg-[#FAF6ED] hover:bg-[#EFE7D4] px-3 py-2 text-left"
                      >
                        <span className="font-bold">{tr.tag}</span>
                        <span className="text-[11px] text-[#5B6D65]">{tr.count}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="bg-white rounded-2xl border border-[#E5DEC9] p-4 shadow-xs space-y-2.5">
                  <h3 className="font-bold text-sm">Suggested Travellers</h3>
                  <div className="space-y-2 text-xs">
                    {[
                      { name: 'Ananya V.', sub: 'Travel & Temples' },
                      { name: 'Srihari K.', sub: 'Heritage Explorer' },
                      { name: 'Pooja Sharma', sub: 'Nature & Trekking' },
                    ].map((tr) => {
                      const isF = state.following.includes(tr.name);
                      return (
                        <div key={tr.name} className="flex items-center justify-between gap-2">
                          <div>
                            <div className="font-bold">{tr.name}</div>
                            <div className="text-[11px] text-[#5B6D65]">{tr.sub}</div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleToggleFollow(tr.name)}
                            className={`px-3 py-1 rounded-full text-[11px] font-semibold border ${
                              isF
                                ? 'bg-emerald-50 border-[#0F5B44] text-[#0F5B44]'
                                : 'bg-[#FAF6ED] border-[#D8CEB8]'
                            }`}
                          >
                            {isF ? 'Following' : 'Follow'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setNavTab('profile')}
                  className="w-full text-left bg-white rounded-2xl border border-[#E5DEC9] p-4 shadow-xs space-y-1"
                >
                  <div className="font-bold text-sm">Your Travel Passport</div>
                  <p className="text-xs text-[#5B6D65]">
                    Visited {state.profile.visitedCount} Destinations · {state.following.length} Following
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setNavTab('profile')}
                  className="w-full text-left bg-white rounded-2xl border border-[#E5DEC9] p-4 shadow-xs space-y-1"
                >
                  <div className="font-bold text-sm flex items-center gap-1.5">
                    <Trophy className="w-4 h-4 text-[#D4AF37]" />
                    Community Challenges
                  </div>
                  <p className="text-xs text-[#5B6D65]">#TempleJourney — Share your temple travel stories!</p>
                </button>
              </aside>
            </div>
          </>
        )}

        {/* SCREENS 2–6: EXPLORE, REELS, CREATE, MESSAGES, PROFILE */}
        {navTab !== 'home' && (
          <CommunitySocialModules
            section={navTab}
            state={state}
            currentUserName={currentUserName}
            initialPostType={createPostType}
            prefillDestinationName={prefillDest}
            onUpdateState={updateState}
            onDoneCreate={(kind) => {
              setPrefillDest('');
              setNavTab(kind === 'reel' ? 'reels' : 'home');
              showToast(
                kind === 'story'
                  ? '24-hour Story published to Home!'
                  : kind === 'reel'
                    ? 'Reel published to Journeys!'
                    : 'Published to NIKDHARA Community!'
              );
            }}
            onSearchDestinationPosts={(destName) => {
              setSearchQuery(destName);
              setNavTab('home');
            }}
            onSwitchToCreateReel={() => {
              setCreatePostType('video');
              setNavTab('create');
            }}
            onCreateForDestination={(destName) => {
              setPrefillDest(destName);
              setCreatePostType('photo');
              setNavTab('create');
            }}
            onOpenPostFromNotification={(postId) => {
              setNavTab('home');
              if (postId) setOpenCommentsPostId(postId);
            }}
          />
        )}
      </div>

      {/* STORY VIEWER MODAL (24h Story with Next/Prev, Reactions, Poll, Reply & Highlight Save) */}
      {activeStory && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="relative w-full max-w-sm rounded-3xl overflow-hidden bg-[#0B3528] text-white shadow-2xl">
            <img src={activeStory.cover} alt={activeStory.caption} className="w-full h-[460px] object-cover opacity-90" />
            <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-transparent to-black/65 pointer-events-none" />

            <div className="absolute top-3 left-3 right-3 flex items-center justify-between text-xs">
              <div>
                <div className="font-bold">@{activeStory.username}</div>
                <div className="text-[11px] text-emerald-200">
                  {activeStory.location} · 24h · {activeStory.viewersCount} views
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                {activeStory.author === currentUserName && (
                  <button
                    type="button"
                    onClick={() => {
                      updateState((s) => addStoryToHighlight(s, activeStory, 'Trips'));
                      showToast('Saved story to Profile Highlights!');
                    }}
                    className="px-2 py-1 rounded-full bg-white/20 text-[10px] font-semibold"
                  >
                    + Highlight
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setActiveStory(null)}
                  className="p-1.5 rounded-full bg-black/50"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Prev / Next Story Tap Zones */}
            <div className="absolute inset-y-20 left-2 flex items-center">
              <button
                type="button"
                onClick={() => {
                  const idx = activeStories.findIndex((x) => x.id === activeStory.id);
                  const prev = activeStories[(idx - 1 + activeStories.length) % activeStories.length];
                  if (prev) handleOpenStory(prev);
                }}
                className="px-2 py-1 rounded-full bg-black/40 text-xs"
              >
                ‹
              </button>
            </div>
            <div className="absolute inset-y-20 right-2 flex items-center">
              <button
                type="button"
                onClick={() => {
                  const idx = activeStories.findIndex((x) => x.id === activeStory.id);
                  const next = activeStories[(idx + 1) % activeStories.length];
                  if (next) handleOpenStory(next);
                }}
                className="px-2 py-1 rounded-full bg-black/40 text-xs"
              >
                ›
              </button>
            </div>

            <div className="absolute bottom-3 left-3 right-3 space-y-2 text-xs">
              <p className="font-medium">{activeStory.caption}</p>
              <div className="flex items-center gap-2">
                {['🙏', '❤️', '🔥'].map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => {
                      updateState((s) =>
                        pushNotification(s, {
                          type: 'story',
                          text: `Reacted ${emoji} to @${activeStory.username}'s story`,
                        })
                      );
                      showToast(`Sent ${emoji} reaction`);
                    }}
                    className="px-2.5 py-1 rounded-full bg-white/20 hover:bg-white/30"
                  >
                    {emoji}
                  </button>
                ))}
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!storyReplyInput.trim()) return;
                  const replyText = storyReplyInput.trim();
                  updateState((s) =>
                    pushNotification(
                      {
                        ...s,
                        ephemeralStories: s.ephemeralStories.map((st) =>
                          st.id !== activeStory.id
                            ? st
                            : {
                                ...st,
                                replies: [
                                  ...st.replies,
                                  { id: `sr-${generateUUID().slice(0, 6)}`, author: currentUserName, text: replyText },
                                ],
                              }
                        ),
                      },
                      { type: 'story', text: `Replied to @${activeStory.username}: "${replyText}"` }
                    )
                  );
                  showToast(`Replied to @${activeStory.username}`);
                  setStoryReplyInput('');
                }}
                className="flex gap-2"
              >
                <input
                  type="text"
                  placeholder="Reply to story..."
                  value={storyReplyInput}
                  onChange={(e) => setStoryReplyInput(e.target.value)}
                  className="flex-1 rounded-xl bg-white/20 px-3 py-1.5 text-xs placeholder:text-white/70"
                />
                <button type="submit" className="px-3 py-1.5 rounded-xl bg-[#0F5B44] font-semibold">
                  Send
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* ADD 24H STORY MODAL */}
      {showAddStoryModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleAddStory}
            className="w-full max-w-md bg-white rounded-2xl border border-[#E5DEC9] p-5 space-y-3 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base">Share 24-Hour Travel Story</h3>
              <button type="button" onClick={() => setShowAddStoryModal(false)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="text"
              placeholder="Location (e.g. Tirupati, AP)"
              value={newStoryLocation}
              onChange={(e) => setNewStoryLocation(e.target.value)}
              className="w-full rounded-xl border border-[#D8CEB8] bg-[#FAF6ED] px-3 py-2 text-xs"
            />
            <textarea
              required
              rows={3}
              placeholder="What are you exploring right now?"
              value={newStoryCaption}
              onChange={(e) => setNewStoryCaption(e.target.value)}
              className="w-full rounded-xl border border-[#D8CEB8] bg-[#FAF6ED] px-3 py-2 text-xs"
            />
            <button type="submit" className="w-full py-2 rounded-xl bg-[#0B3528] text-white text-xs font-bold">
              Post 24h Story
            </button>
          </form>
        </div>
      )}

      {/* STICKY BOTTOM 6-ICON BAR (Matches Reference Image Bottom Bar) */}
      <nav
        aria-label="Community Navigation"
        className="fixed bottom-0 inset-x-0 z-30 bg-[#FAF6ED]/95 backdrop-blur-md border-t border-[#E5DEC9] px-3 py-2 shadow-lg"
      >
        <div className="max-w-lg mx-auto flex items-center justify-around">
          {(
            [
              { id: 'home', label: 'Home', icon: Home },
              { id: 'explore', label: 'Explore', icon: Search },
              { id: 'reels', label: 'Reels', icon: Film },
              { id: 'create', label: 'Create', icon: Plus, isCreate: true },
              { id: 'messages', label: 'Messages', icon: MessageSquare, badge: unreadCount },
              { id: 'profile', label: 'Profile', icon: User },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = navTab === item.id;
            const isCreate = 'isCreate' in item && item.isCreate;
            return (
              <button
                key={item.id}
                type="button"
                aria-label={item.label}
                onClick={() => setNavTab(item.id)}
                className="relative flex flex-col items-center justify-center"
              >
                <span
                  className={`w-9 h-9 rounded-full flex items-center justify-center transition-all ${
                    isCreate
                      ? active
                        ? 'bg-[#0B3528] text-white shadow-sm'
                        : 'bg-[#D4AF37] text-white shadow-xs'
                      : active
                        ? 'bg-[#0F5B44] text-white shadow-sm'
                        : 'text-[#0B3528] hover:bg-[#EFE7D4]'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                </span>
                <span className="sr-only">{item.label}</span>
                {'badge' in item && item.badge && item.badge > 0 && !active && (
                  <span className="absolute top-0 right-0 w-2 h-2 rounded-full bg-red-500" />
                )}
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
};
