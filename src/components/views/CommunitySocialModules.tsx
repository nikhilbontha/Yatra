'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Award,
  Bell,
  Bookmark,
  BookOpen,
  Camera,
  CheckCircle2,
  ChevronRight,
  Compass,
  Film,
  Flame,
  Grid,
  Heart,
  Image as ImageIcon,
  Lock,
  MapPin,
  MessageCircle,
  Mountain,
  Music,
  Pause,
  Play,
  Plus,
  Search,
  Send,
  Sparkles,
  Star,
  Sun,
  Trash2,
  Trees,
  Upload,
  Volume2,
  VolumeX,
  Waves,
  X,
} from 'lucide-react';
import { IndiaRegionInterest } from '@/lib/auth';
import { getAllTrips } from '@/lib/db';
import {
  CommunityDraft,
  CommunityPostType,
  CommunityReel,
  CommunityState,
  CommunityStory,
  CommunityTripRef,
  computeTravelPassportFromTrips,
  EphemeralStory,
  pushNotification,
  readMediaFileForCommunity,
  syncNewPostToSupabase,
} from '@/lib/community-engine';
import { getCanonicalDestinations } from '@/lib/destination-classification';
import { getEffectiveDestinationImageUrl } from '@/lib/destination-image-engine';
import { generateUUID } from '@/lib/uuid';

interface CommunitySocialModulesProps {
  section: 'explore' | 'reels' | 'create' | 'messages' | 'profile';
  state: CommunityState;
  currentUserName: string;
  initialPostType?: CommunityPostType;
  prefillDestinationName?: string;
  onUpdateState: (updater: (prev: CommunityState) => CommunityState) => void;
  onDoneCreate?: (createdKind: 'post' | 'story' | 'reel') => void;
  onSearchDestinationPosts?: (destName: string) => void;
  onSwitchToCreateReel?: () => void;
  onCreateForDestination?: (destName: string) => void;
  onOpenPostFromNotification?: (postId?: string) => void;
}

const EXPLORE_CATEGORIES = [
  { id: 'Temples', label: 'Temples', icon: Sparkles },
  { id: 'Pilgrimage', label: 'Pilgrimage', icon: Compass },
  { id: 'Mountains', label: 'Mountains', icon: Mountain },
  { id: 'Beaches', label: 'Beaches', icon: Sun },
  { id: 'Waterfalls', label: 'Waterfalls', icon: Waves },
  { id: 'Heritage', label: 'Heritage', icon: BookOpen },
  { id: 'Wildlife', label: 'Wildlife', icon: Trees },
  { id: 'Adventure', label: 'Adventure', icon: Flame },
];

export const CommunitySocialModules: React.FC<CommunitySocialModulesProps> = ({
  section,
  state,
  currentUserName,
  initialPostType = 'photo',
  prefillDestinationName = '',
  onUpdateState,
  onDoneCreate,
  onSearchDestinationPosts,
  onSwitchToCreateReel,
  onCreateForDestination,
  onOpenPostFromNotification,
}) => {
  // Explore state
  const [exploreQuery, setExploreQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');

  // Reels state
  const [reelFilter, setReelFilter] = useState<'Reels' | 'Shorts' | 'Travel Clips'>('Reels');
  const [activeReelIdx, setActiveReelIdx] = useState(0);
  const [reelPlaying, setReelPlaying] = useState(true);
  const [reelMuted, setReelMuted] = useState(true);
  const [reelCommentOpen, setReelCommentOpen] = useState(false);
  const [reelCommentInput, setReelCommentInput] = useState('');
  const videoRef = useRef<HTMLVideoElement | null>(null);

  // Create Post state
  const [postType, setPostType] = useState<CommunityPostType>(initialPostType);
  const [showCreateForm, setShowCreateForm] = useState(Boolean(prefillDestinationName));
  const [title, setTitle] = useState('');
  const [location, setLocation] = useState(prefillDestinationName);
  const [selectedDestId, setSelectedDestId] = useState('');
  const [selectedTripId, setSelectedTripId] = useState('');
  const [summary, setSummary] = useState('');
  const [hashtagsInput, setHashtagsInput] = useState('#NIKDHARA #BharatYatra');
  const [altText, setAltText] = useState('');
  const [audience, setAudience] = useState<'Public' | 'Followers'>('Public');
  const [region, setRegion] = useState<IndiaRegionInterest>('temples');
  const [rating, setRating] = useState(5);
  const [uploadedImages, setUploadedImages] = useState<string[]>([]);
  const [uploadedVideoUrl, setUploadedVideoUrl] = useState<string>('');
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isUploadingMedia, setIsUploadingMedia] = useState(false);
  const [userTrips, setUserTrips] = useState<CommunityTripRef[]>([]);

  // Messages / Notifications state
  const [msgTab, setMsgTab] = useState<'chats' | 'groups' | 'requests' | 'notifications'>('chats');
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [msgSearch, setMsgSearch] = useState('');
  const [dmInput, setDmInput] = useState('');

  // Profile state
  const [profileTab, setProfileTab] = useState<'posts' | 'reels' | 'saved' | 'guides'>('posts');
  const [showPassportModal, setShowPassportModal] = useState(false);
  const [showEditProfile, setShowEditProfile] = useState(false);
  const [editBio, setEditBio] = useState(state.profile.bio);
  const [editRegion, setEditRegion] = useState(state.profile.homeRegion);

  const canonicalDests = useMemo(() => getCanonicalDestinations(), []);

  useEffect(() => {
    let active = true;
    getAllTrips()
      .then((list) => {
        if (active) setUserTrips(list);
      })
      .catch(() => {
        // IndexedDB unavailable in SSR
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (prefillDestinationName) {
      setLocation(prefillDestinationName);
      setShowCreateForm(true);
    }
  }, [prefillDestinationName]);

  const passport = useMemo(
    () => computeTravelPassportFromTrips(userTrips, state, currentUserName),
    [userTrips, state, currentUserName]
  );

  /* ============================================================================
     SCREEN 2: EXPLORE BHARAT
     ============================================================================ */
  if (section === 'explore') {
    const q = exploreQuery.trim().toLowerCase();
    const filteredDests = canonicalDests
      .filter((d) => {
        if (selectedCategory !== 'All') {
          const catMatch =
            d.category.toLowerCase().includes(selectedCategory.toLowerCase()) ||
            (selectedCategory === 'Pilgrimage' &&
              (d.canonicalMeta.classification === 'pilgrimage' || d.canonicalMeta.classification === 'both'));
          if (!catMatch) return false;
        }
        return (
          !q ||
          d.name.toLowerCase().includes(q) ||
          d.state.toLowerCase().includes(q) ||
          (d.district || '').toLowerCase().includes(q) ||
          d.category.toLowerCase().includes(q)
        );
      })
      .slice(0, 9);

    const trendingDests = ['Kedarnath', 'Hampi', 'Dwarka']
      .map((name) => canonicalDests.find((d) => d.name.toLowerCase().includes(name.toLowerCase())))
      .filter((d): d is NonNullable<typeof d> => Boolean(d));

    const guides = state.stories.filter((s) => s.postType === 'guide' || s.region === 'temples').slice(0, 3);

    const recordSearch = (term: string) => {
      const clean = term.trim();
      if (!clean) return;
      onUpdateState((s) => ({
        ...s,
        searchHistory: [clean, ...(s.searchHistory || []).filter((x) => x !== clean)].slice(0, 6),
      }));
    };

    return (
      <div className="space-y-4">
        <div className="text-center space-y-1 pt-1">
          <h2 className="text-xl font-bold text-[#0B3528]">Explore Bharat</h2>
          <p className="text-xs text-[#5B6D65]">Find places, people, stories &amp; guides</p>
        </div>

        {/* Search Input */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (exploreQuery.trim()) {
              recordSearch(exploreQuery);
            }
          }}
          className="relative"
        >
          <Search className="w-4 h-4 text-[#5B6D65] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={exploreQuery}
            onChange={(e) => setExploreQuery(e.target.value)}
            placeholder="Search destinations, travellers, posts..."
            className="w-full rounded-full border border-[#D8CEB8] bg-white pl-10 pr-4 py-2.5 text-xs shadow-xs"
          />
        </form>

        {/* Search History */}
        {(state.searchHistory || []).length > 0 && (
          <div className="flex items-center gap-1.5 overflow-x-auto text-[11px]">
            <span className="text-[#5B6D65] shrink-0">Recent:</span>
            {(state.searchHistory || []).map((term) => (
              <button
                key={term}
                type="button"
                onClick={() => setExploreQuery(term)}
                className="shrink-0 px-2.5 py-0.5 rounded-full bg-white border border-[#E5DEC9] font-medium"
              >
                {term}
              </button>
            ))}
            <button
              type="button"
              onClick={() => onUpdateState((s) => ({ ...s, searchHistory: [] }))}
              className="shrink-0 text-[#0F5B44] font-semibold ml-1"
            >
              Clear
            </button>
          </div>
        )}

        {/* 8-Tile Category Grid */}
        <div className="grid grid-cols-4 gap-2">
          {EXPLORE_CATEGORIES.map((cat) => {
            const Icon = cat.icon;
            const active = selectedCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(active ? 'All' : cat.id)}
                className={`flex flex-col items-center justify-center gap-1.5 p-2.5 rounded-2xl border text-[11px] font-semibold transition-all ${
                  active
                    ? 'bg-[#0B3528] border-[#0B3528] text-white shadow-sm'
                    : 'bg-white border-[#E5DEC9] text-[#0B3528] hover:bg-[#FAF6ED]'
                }`}
              >
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                    active ? 'bg-white/15' : 'bg-[#FBF3DC] border border-[#EFE0B8]'
                  }`}
                >
                  <Icon className={`w-5 h-5 ${active ? 'text-[#D4AF37]' : 'text-[#9A6B16]'}`} />
                </div>
                <span className="truncate max-w-full">{cat.label}</span>
              </button>
            );
          })}
        </div>

        {/* Discover by Map Banner */}
        <div className="rounded-2xl bg-gradient-to-r from-[#0B3528] to-[#135A43] text-white p-4 shadow-sm flex items-center justify-between gap-3">
          <div>
            <div className="font-bold text-sm">Discover by Map</div>
            <p className="text-[11px] text-emerald-100 mt-0.5">
              Explore destinations on NIKDHARA 3D India Map
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              if (exploreQuery.trim()) recordSearch(exploreQuery);
              if (onSearchDestinationPosts) onSearchDestinationPosts(exploreQuery || '');
            }}
            className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center shrink-0"
            aria-label="Open map discovery"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>

        {/* Trending Destinations */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-sm flex items-center gap-1.5">
              Trending Destinations <Flame className="w-4 h-4 text-orange-500" />
            </h3>
            {selectedCategory !== 'All' && (
              <button
                type="button"
                onClick={() => setSelectedCategory('All')}
                className="text-xs font-semibold text-[#0F5B44]"
              >
                Reset Filter
              </button>
            )}
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            {(q || selectedCategory !== 'All' ? filteredDests : trendingDests).map((dest) => (
              <div
                key={dest.id}
                className="relative rounded-2xl overflow-hidden h-36 bg-[#EFE8D6] shadow-xs text-left group flex flex-col justify-end"
              >
                <img
                  src={getEffectiveDestinationImageUrl(dest)}
                  alt={dest.name}
                  className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-transparent" />
                <div className="relative z-10 p-2 text-white space-y-1">
                  <div className="font-bold text-xs truncate">{dest.name}</div>
                  <div className="flex gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        recordSearch(dest.name);
                        if (onSearchDestinationPosts) onSearchDestinationPosts(dest.name);
                      }}
                      className="px-1.5 py-0.5 rounded bg-white/20 text-[9px] font-semibold"
                    >
                      Posts
                    </button>
                    {onCreateForDestination && (
                      <button
                        type="button"
                        onClick={() => onCreateForDestination(`${dest.name}, ${dest.state}`)}
                        className="px-1.5 py-0.5 rounded bg-[#D4AF37] text-[#0B3528] text-[9px] font-bold"
                      >
                        + Post
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Top Travel Guides */}
        <div className="space-y-2.5">
          <h3 className="font-bold text-sm flex items-center gap-1.5">
            Top Travel Guides <BookOpen className="w-4 h-4 text-[#0F5B44]" />
          </h3>
          <div className="space-y-2">
            {guides.map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => onSearchDestinationPosts && onSearchDestinationPosts(g.location.split(',')[0])}
                className="w-full text-left bg-white rounded-2xl border border-[#E5DEC9] p-3 shadow-sm flex items-center gap-3 hover:border-[#0F5B44]"
              >
                <img src={g.cover} alt={g.title} className="w-16 h-16 rounded-xl object-cover shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="font-bold text-sm truncate">{g.title}</div>
                  <p className="text-[11px] text-[#5B6D65] line-clamp-2 mt-0.5">{g.summary}</p>
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  /* ============================================================================
     SCREEN 3: REELS (REAL VIDEO PLAYBACK + INTERACTIONS)
     ============================================================================ */
  if (section === 'reels') {
    const reel = state.reels[activeReelIdx % state.reels.length] || state.reels[0];
    if (!reel) return null;
    const isFollowing = state.following.includes(reel.author);

    const togglePlayPause = () => {
      if (videoRef.current) {
        if (videoRef.current.paused) {
          videoRef.current.play().catch(() => {});
          setReelPlaying(true);
        } else {
          videoRef.current.pause();
          setReelPlaying(false);
        }
      } else {
        setReelPlaying((p) => !p);
      }
    };

    const handleAddReelComment = (e: React.FormEvent) => {
      e.preventDefault();
      if (!reelCommentInput.trim()) return;
      const text = reelCommentInput.trim();
      onUpdateState((s) => ({
        ...s,
        reels: s.reels.map((r) =>
          r.id !== reel.id
            ? r
            : {
                ...r,
                comments: [
                  ...r.comments,
                  { id: `rc-${generateUUID().slice(0, 6)}`, author: currentUserName, body: text },
                ],
              }
        ),
      }));
      setReelCommentInput('');
    };

    return (
      <div className="space-y-3 max-w-md mx-auto">
        <div className="relative rounded-3xl overflow-hidden bg-[#0B3528] h-[540px] sm:h-[620px] shadow-xl">
          {reel.videoUrl ? (
            <video
              ref={videoRef}
              src={reel.videoUrl}
              poster={reel.cover}
              autoPlay
              loop
              muted={reelMuted}
              playsInline
              onClick={togglePlayPause}
              className="w-full h-full object-cover cursor-pointer"
            />
          ) : (
            <img
              src={reel.cover}
              alt={reel.caption}
              onClick={togglePlayPause}
              className="w-full h-full object-cover cursor-pointer"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-transparent to-black/55 pointer-events-none" />

          {/* Top Reels Header */}
          <div className="absolute top-3 left-3 right-3 flex items-center justify-between text-white">
            <div className="flex items-center gap-1.5 text-xs font-semibold">
              {(['Reels', 'Shorts', 'Travel Clips'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setReelFilter(tab)}
                  className={`px-2.5 py-1 rounded-full ${
                    reelFilter === tab ? 'bg-white/25 font-bold' : 'text-white/75'
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={togglePlayPause}
                className="p-2 rounded-full bg-black/40 hover:bg-black/60"
                aria-label={reelPlaying ? 'Pause' : 'Play'}
              >
                {reelPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              </button>
              <button
                type="button"
                onClick={() => setReelMuted((m) => !m)}
                className="p-2 rounded-full bg-black/40 hover:bg-black/60"
                aria-label={reelMuted ? 'Unmute' : 'Mute'}
              >
                {reelMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
              </button>
              <button
                type="button"
                onClick={onSwitchToCreateReel}
                className="p-2 rounded-full bg-black/40 hover:bg-black/60"
                aria-label="Create Reel"
              >
                <Camera className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Right Side Vertical Action Stack */}
          <div className="absolute right-3 bottom-20 flex flex-col items-center gap-4 text-white text-[11px] font-semibold">
            <button
              type="button"
              onClick={() =>
                onUpdateState((s) => ({
                  ...s,
                  reels: s.reels.map((r) =>
                    r.id !== reel.id
                      ? r
                      : { ...r, likedByMe: !r.likedByMe, likes: r.likedByMe ? r.likes - 1 : r.likes + 1 }
                  ),
                }))
              }
              className="flex flex-col items-center gap-0.5"
            >
              <Heart className={`w-6 h-6 ${reel.likedByMe ? 'fill-rose-500 text-rose-500' : ''}`} />
              <span>{reel.likes.toLocaleString('en-IN')}</span>
            </button>

            <button
              type="button"
              onClick={() => setReelCommentOpen((o) => !o)}
              className="flex flex-col items-center gap-0.5"
            >
              <MessageCircle className="w-6 h-6" />
              <span>{reel.comments.length}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (typeof navigator !== 'undefined' && navigator.clipboard) {
                  navigator.clipboard.writeText(`${reel.caption} — ${reel.location}`);
                }
              }}
              className="flex flex-col items-center gap-0.5"
            >
              <Send className="w-6 h-6" />
              <span>Share</span>
            </button>

            <button
              type="button"
              onClick={() =>
                onUpdateState((s) => ({
                  ...s,
                  reels: s.reels.map((r) => (r.id === reel.id ? { ...r, savedByMe: !r.savedByMe } : r)),
                }))
              }
              className="flex flex-col items-center gap-0.5"
            >
              <Bookmark className={`w-6 h-6 ${reel.savedByMe ? 'fill-[#D4AF37] text-[#D4AF37]' : ''}`} />
              <span>Save</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setReelCommentOpen(false);
                setActiveReelIdx((prev) => (prev + 1) % state.reels.length);
              }}
              className="px-2 py-1 rounded-full bg-white/20 text-[10px]"
            >
              Next ↓
            </button>
          </div>

          {/* Bottom Creator & Audio Overlay */}
          <div className="absolute bottom-4 left-3 right-16 text-white space-y-1.5">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-full bg-[#0F5B44] border border-white/60 flex items-center justify-center text-xs font-bold">
                {reel.author.slice(0, 2).toUpperCase()}
              </div>
              <span className="text-xs font-bold">@{reel.username}</span>
              {reel.verified && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />}
              <button
                type="button"
                onClick={() =>
                  onUpdateState((s) => ({
                    ...s,
                    following: isFollowing
                      ? s.following.filter((a) => a !== reel.author)
                      : [...s.following, reel.author],
                  }))
                }
                className="px-2.5 py-0.5 rounded-full border border-white/60 text-[10px] font-semibold"
              >
                {isFollowing ? 'Following' : 'Follow'}
              </button>
            </div>

            <p className="text-xs font-medium">{reel.caption}</p>
            <div className="flex items-center gap-2 text-[11px] text-emerald-200">
              <MapPin className="w-3 h-3 shrink-0" />
              <span className="truncate">{reel.location}</span>
              <span>·</span>
              <Music className="w-3 h-3 shrink-0" />
              <span className="truncate">{reel.audioAttribution}</span>
            </div>
          </div>
        </div>

        {/* Reel Comments Drawer */}
        {reelCommentOpen && (
          <div className="bg-white rounded-2xl border border-[#E5DEC9] p-3.5 space-y-2.5 text-xs shadow-sm">
            <div className="font-bold">Comments ({reel.comments.length})</div>
            <div className="space-y-1.5 max-h-36 overflow-y-auto">
              {reel.comments.map((c) => (
                <p key={c.id}>
                  <strong>{c.author}</strong> {c.body}
                </p>
              ))}
            </div>
            <form onSubmit={handleAddReelComment} className="flex gap-2">
              <input
                type="text"
                placeholder="Add comment to reel..."
                value={reelCommentInput}
                onChange={(e) => setReelCommentInput(e.target.value)}
                className="flex-1 rounded-xl border border-[#D8CEB8] bg-[#FAF6ED] px-3 py-1.5"
              />
              <button type="submit" className="px-3 py-1.5 rounded-xl bg-[#0F5B44] text-white font-semibold">
                Post
              </button>
            </form>
          </div>
        )}
      </div>
    );
  }

  /* ============================================================================
     SCREEN 4: CREATE (REAL MEDIA UPLOAD, DRAFTS, TRIP HIGHLIGHT, STORY, REEL, POST)
     ============================================================================ */
  if (section === 'create') {
    const CREATE_TILES: { id: CommunityPostType; title: string; sub: string; icon: React.ComponentType<{ className?: string }> }[] = [
      { id: 'photo', title: 'Post', sub: 'Photos / Carousel', icon: ImageIcon },
      { id: 'video', title: 'Reel', sub: 'Short Video', icon: Film },
      { id: 'story', title: 'Story', sub: '24-hour Update', icon: Plus },
      { id: 'guide', title: 'Travel Guide', sub: 'Detailed Guide', icon: BookOpen },
      { id: 'review', title: 'Review', sub: 'Rate & Review', icon: Star },
      { id: 'question', title: 'Question', sub: 'Ask Community', icon: MessageCircle },
      { id: 'carousel', title: 'Trip Highlight', sub: 'Share Your Trip', icon: Sparkles },
      { id: 'pilgrimage', title: 'Live Update', sub: 'From Your Journey', icon: MapPin },
    ];

    const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
      const files = Array.from(e.target.files || []);
      if (files.length === 0) return;
      setUploadError(null);
      setIsUploadingMedia(true);
      try {
        for (const file of files.slice(0, 5)) {
          const res = await readMediaFileForCommunity(file);
          if (res.kind === 'video') {
            setUploadedVideoUrl(res.dataUrl);
          } else {
            setUploadedImages((prev) => [...prev, res.dataUrl].slice(0, 5));
          }
        }
      } catch (err) {
        setUploadError(err instanceof Error ? err.message : 'Media upload failed.');
      } finally {
        setIsUploadingMedia(false);
      }
    };

    const handleSaveDraft = () => {
      const draft: CommunityDraft = {
        id: `draft-${generateUUID().slice(0, 6)}`,
        postType,
        title: title.trim() || 'Untitled Draft',
        location: location.trim(),
        summary: summary.trim(),
        hashtagsInput,
        region,
        audience,
        mediaUrls: uploadedImages,
        videoUrl: uploadedVideoUrl || undefined,
        updatedAt: new Date().toISOString(),
      };
      onUpdateState((s) => ({ ...s, drafts: [draft, ...(s.drafts || [])].slice(0, 10) }));
      setShowCreateForm(false);
    };

    const handlePublishPost = (e: React.FormEvent) => {
      e.preventDefault();
      if (!summary.trim() && !title.trim()) return;

      const destObj = canonicalDests.find((d) => d.id === selectedDestId);
      const fallbackCover = destObj
        ? getEffectiveDestinationImageUrl(destObj)
        : '/images/covers/india-temples.jpg';
      const cover = uploadedImages[0] || fallbackCover;
      const finalLoc = location.trim() || (destObj ? `${destObj.name}, ${destObj.state}` : 'Bharat');

      // 1. 24-Hour Story Flow
      if (postType === 'story') {
        const ns: EphemeralStory = {
          id: `st-${generateUUID().slice(0, 8)}`,
          author: currentUserName,
          username: currentUserName.toLowerCase().replace(/\s+/g, '_'),
          avatarLabel: currentUserName.slice(0, 2).toUpperCase(),
          location: finalLoc,
          caption: title.trim() ? `${title.trim()} — ${summary.trim()}` : summary.trim(),
          cover,
          videoUrl: uploadedVideoUrl || undefined,
          isVideo: Boolean(uploadedVideoUrl),
          audience,
          seenBy: [],
          reactions: [],
          viewersCount: 0,
          replies: [],
          createdAt: new Date().toISOString(),
          expiresAt: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
        };
        onUpdateState((s) =>
          pushNotification(
            { ...s, ephemeralStories: [ns, ...s.ephemeralStories] },
            { type: 'story', text: `Your 24-hour story at ${finalLoc} is now live!` }
          )
        );
        setTitle('');
        setSummary('');
        setUploadedImages([]);
        setUploadedVideoUrl('');
        setShowCreateForm(false);
        if (onDoneCreate) onDoneCreate('story');
        return;
      }

      const parsedHashtags = hashtagsInput
        .split(/\s+/)
        .map((h) => (h.startsWith('#') ? h : `#${h}`))
        .filter((h) => h.length > 1);

      // 2. Video / Reel Flow (adds to Reels + Home Feed)
      if (postType === 'video') {
        const newReel: CommunityReel = {
          id: `reel-${generateUUID().slice(0, 8)}`,
          author: currentUserName,
          username: currentUserName.toLowerCase().replace(/\s+/g, '_'),
          verified: state.profile.verified,
          location: finalLoc,
          caption: title.trim() || summary.trim(),
          audioAttribution: `Original Audio · ${currentUserName}`,
          cover,
          videoUrl: uploadedVideoUrl || undefined,
          durationLabel: '0:30',
          hashtags: parsedHashtags,
          views: 1,
          likes: 0,
          comments: [],
        };
        onUpdateState((s) =>
          pushNotification(
            { ...s, reels: [newReel, ...s.reels] },
            { type: 'announcement', text: `Your travel reel "${newReel.caption}" is live in Reels!` }
          )
        );
      }

      // 3. Permanent Community Post Flow
      const newPost: CommunityStory = {
        id: `comm-${generateUUID().slice(0, 8)}`,
        author: currentUserName,
        username: currentUserName.toLowerCase().replace(/\s+/g, '_'),
        verified: state.profile.verified,
        region,
        postType,
        location: finalLoc,
        destinationId: destObj?.id,
        tripId: selectedTripId || undefined,
        title: title.trim() || finalLoc,
        summary: summary.trim(),
        cover,
        mediaUrls: uploadedImages.length > 0 ? uploadedImages : undefined,
        videoUrl: uploadedVideoUrl || undefined,
        altText: altText.trim() || title.trim(),
        hashtags: parsedHashtags,
        likes: 0,
        likedByMe: false,
        repostsCount: 0,
        rating: postType === 'review' ? rating : undefined,
        audience,
        createdAt: new Date().toISOString(),
        timeLabel: 'Just now',
        comments: [],
      };

      onUpdateState((s) =>
        pushNotification(
          { ...s, stories: [newPost, ...s.stories] },
          {
            type: 'announcement',
            text: `Published "${newPost.title}" to NIKDHARA Community`,
            targetPostId: newPost.id,
          }
        )
      );
      void syncNewPostToSupabase(newPost);

      setTitle('');
      setSummary('');
      setUploadedImages([]);
      setUploadedVideoUrl('');
      setShowCreateForm(false);
      if (onDoneCreate) onDoneCreate(postType === 'video' ? 'reel' : 'post');
    };

    return (
      <div className="max-w-xl mx-auto space-y-4">
        <div className="relative overflow-hidden rounded-3xl border border-[#E5DEC9] bg-gradient-to-b from-[#E7F0E6] via-[#FAF6ED] to-white p-5 shadow-sm text-center space-y-1.5">
          <h2 className="text-lg font-bold text-[#0B3528]">Share Your Travel Experience</h2>
          <p className="text-xs text-[#5B6D65]">
            Post photos, videos, guides, reviews or travel questions with the NIKDHARA community.
          </p>
        </div>

        {!showCreateForm ? (
          <>
            <div className="grid grid-cols-2 gap-3">
              {CREATE_TILES.map((tile) => {
                const Icon = tile.icon;
                return (
                  <button
                    key={tile.id}
                    type="button"
                    onClick={() => {
                      setPostType(tile.id);
                      setShowCreateForm(true);
                    }}
                    className="p-4 rounded-2xl border border-[#E5DEC9] bg-white text-[#0B3528] hover:bg-[#FAF6ED] text-center flex flex-col items-center gap-1.5 shadow-xs transition-all"
                  >
                    <div className="w-11 h-11 rounded-full bg-[#FBF3DC] border border-[#EFE0B8] flex items-center justify-center">
                      <Icon className="w-5 h-5 text-[#0F5B44]" />
                    </div>
                    <div className="font-bold text-sm">{tile.title}</div>
                    <div className="text-[11px] text-[#5B6D65]">{tile.sub}</div>
                  </button>
                );
              })}
            </div>

            {(state.drafts || []).length > 0 && (
              <div className="bg-white rounded-2xl border border-[#E5DEC9] p-4 space-y-2 text-xs">
                <h3 className="font-bold text-sm">Saved Private Drafts ({state.drafts.length})</h3>
                {state.drafts.map((d) => (
                  <div key={d.id} className="flex items-center justify-between gap-2 rounded-xl bg-[#FAF6ED] p-2.5">
                    <div className="min-w-0">
                      <div className="font-bold truncate">{d.title}</div>
                      <div className="text-[10px] text-[#5B6D65]">{d.postType} · {d.location || 'Bharat'}</div>
                    </div>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setPostType(d.postType);
                          setTitle(d.title);
                          setLocation(d.location);
                          setSummary(d.summary);
                          setHashtagsInput(d.hashtagsInput);
                          setRegion(d.region);
                          setAudience(d.audience);
                          setUploadedImages(d.mediaUrls || []);
                          setUploadedVideoUrl(d.videoUrl || '');
                          setShowCreateForm(true);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-[#0F5B44] text-white font-semibold"
                      >
                        Resume
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateState((s) => ({
                            ...s,
                            drafts: s.drafts.filter((x) => x.id !== d.id),
                          }))
                        }
                        className="p-1 text-red-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        ) : (
          <form
            onSubmit={handlePublishPost}
            className="bg-white rounded-2xl border border-[#E5DEC9] p-4 shadow-sm space-y-3"
          >
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => setShowCreateForm(false)}
                className="inline-flex items-center gap-1 text-xs font-bold text-[#0F5B44]"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                All Post Types
              </button>
              <button
                type="button"
                onClick={() =>
                  setSummary((prev) =>
                    prev.trim()
                      ? prev
                      : `Visited ${location || 'this destination'} at dawn for peaceful views and local experiences.`
                  )
                }
                className="text-[11px] font-semibold px-2.5 py-1 rounded-xl bg-[#FAF6ED] border border-[#D8CEB8] text-[#0F5B44]"
              >
                ✨ AI Caption Assist
              </button>
            </div>

            <h3 className="font-bold text-sm capitalize">
              Create {postType === 'story' ? '24-Hour Story' : postType === 'video' ? 'Travel Reel' : postType}
            </h3>

            {/* Trip Highlight Selector from real user trips */}
            {postType === 'carousel' && userTrips.length > 0 && (
              <select
                value={selectedTripId}
                onChange={(e) => {
                  const id = e.target.value;
                  setSelectedTripId(id);
                  const trip = userTrips.find((t) => t.id === id);
                  if (trip) {
                    setTitle(trip.title);
                    setLocation(trip.destination || trip.origin || '');
                    setSummary(`Trip Highlight from ${trip.title} (${trip.startDate} to ${trip.endDate}).`);
                  }
                }}
                className="w-full rounded-xl border border-[#D8CEB8] bg-[#FAF6ED] px-3 py-2 text-xs"
              >
                <option value="">Optional: Share Highlight from My Trips (Public Summary Only)</option>
                {userTrips.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title} — {t.destination}
                  </option>
                ))}
              </select>
            )}

            {/* Real Photo & Video Upload */}
            <div className="rounded-xl border border-dashed border-[#0F5B44] bg-[#FAF6ED] p-3 space-y-2">
              <label className="flex items-center justify-center gap-2 text-xs font-semibold text-[#0F5B44] cursor-pointer">
                <Upload className="w-4 h-4" />
                <span>{isUploadingMedia ? 'Processing media...' : 'Upload Photos or Video from Device'}</span>
                <input
                  type="file"
                  accept={postType === 'video' ? 'video/*' : 'image/*,video/*'}
                  multiple={postType !== 'video'}
                  onChange={handleFileSelect}
                  className="hidden"
                />
              </label>
              {uploadError && <p className="text-[11px] text-red-700 text-center">{uploadError}</p>}
              {uploadedImages.length > 0 && (
                <div className="flex gap-2 overflow-x-auto pt-1">
                  {uploadedImages.map((src, i) => (
                    <div key={i} className="relative w-16 h-16 rounded-lg overflow-hidden shrink-0">
                      <img src={src} alt="Upload preview" className="w-full h-full object-cover" />
                      <button
                        type="button"
                        onClick={() => setUploadedImages((p) => p.filter((_, idx) => idx !== i))}
                        className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-black/70 text-white flex items-center justify-center"
                      >
                        <X className="w-2.5 h-2.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
              {uploadedVideoUrl && (
                <div className="relative rounded-xl overflow-hidden bg-black h-36">
                  <video src={uploadedVideoUrl} controls className="w-full h-full object-contain" />
                </div>
              )}
            </div>

            <input
              type="text"
              required={postType !== 'story'}
              placeholder={postType === 'story' ? 'Short headline (optional)' : 'Headline / Title'}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full rounded-xl border border-[#D8CEB8] bg-[#FAF6ED] px-3 py-2 text-xs"
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <select
                value={selectedDestId}
                onChange={(e) => {
                  const id = e.target.value;
                  setSelectedDestId(id);
                  const found = canonicalDests.find((d) => d.id === id);
                  if (found) setLocation(`${found.name}, ${found.state}`);
                }}
                className="rounded-xl border border-[#D8CEB8] bg-[#FAF6ED] px-3 py-2 text-xs"
              >
                <option value="">Tag NIKDHARA Destination</option>
                {canonicalDests.slice(0, 60).map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} ({d.state})
                  </option>
                ))}
              </select>
              <input
                type="text"
                placeholder="Location"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                className="rounded-xl border border-[#D8CEB8] bg-[#FAF6ED] px-3 py-2 text-xs"
              />
            </div>

            <textarea
              required
              rows={3}
              placeholder="Write your travel story, guide, or question..."
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              className="w-full rounded-xl border border-[#D8CEB8] bg-[#FAF6ED] px-3 py-2 text-xs"
            />

            <div className="grid grid-cols-2 gap-2">
              <select
                value={region}
                onChange={(e) => setRegion(e.target.value as IndiaRegionInterest)}
                className="rounded-xl border border-[#D8CEB8] bg-[#FAF6ED] px-3 py-2 text-xs"
              >
                <option value="temples">Pilgrimage / Temples</option>
                <option value="mountains">Mountains / Adventure</option>
                <option value="beaches">Beaches</option>
                <option value="heritage">Heritage</option>
                <option value="wildlife">Nature &amp; Wildlife</option>
              </select>
              <select
                value={audience}
                onChange={(e) => setAudience(e.target.value as 'Public' | 'Followers')}
                className="rounded-xl border border-[#D8CEB8] bg-[#FAF6ED] px-3 py-2 text-xs"
              >
                <option value="Public">Public Community</option>
                <option value="Followers">Followers Only</option>
              </select>
            </div>

            <input
              type="text"
              placeholder="Hashtags (e.g. #Rameswaram #NIKDHARA)"
              value={hashtagsInput}
              onChange={(e) => setHashtagsInput(e.target.value)}
              className="w-full rounded-xl border border-[#D8CEB8] bg-[#FAF6ED] px-3 py-2 text-xs"
            />

            <input
              type="text"
              placeholder="Alt text for accessibility (optional)"
              value={altText}
              onChange={(e) => setAltText(e.target.value)}
              className="w-full rounded-xl border border-[#D8CEB8] bg-[#FAF6ED] px-3 py-2 text-xs"
            />

            {postType === 'review' && (
              <div className="flex items-center gap-2 text-xs">
                <span className="font-semibold">Rating:</span>
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setRating(n)}
                    className={`p-0.5 ${n <= rating ? 'text-amber-500' : 'text-gray-300'}`}
                  >
                    <Star className="w-4 h-4 fill-current" />
                  </button>
                ))}
              </div>
            )}

            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={handleSaveDraft}
                className="py-2.5 rounded-xl border border-[#D8CEB8] bg-[#FAF6ED] text-[#0B3528] text-xs font-bold"
              >
                Save Draft
              </button>
              <button
                type="submit"
                className="col-span-2 py-2.5 rounded-xl bg-[#0B3528] text-white text-xs font-bold"
              >
                Publish Now
              </button>
            </div>
          </form>
        )}
      </div>
    );
  }

  /* ============================================================================
     SCREEN 5: MESSAGES & NOTIFICATIONS
     ============================================================================ */
  if (section === 'messages') {
    const activeThread = activeThreadId
      ? state.threads.find((t) => t.id === activeThreadId) || null
      : null;

    if (activeThread) {
      return (
        <div className="max-w-xl mx-auto bg-white rounded-2xl border border-[#E5DEC9] p-4 shadow-sm flex flex-col justify-between min-h-[460px]">
          <div className="space-y-3">
            <div className="flex items-center justify-between border-b border-[#EFE8D6] pb-3">
              <button
                type="button"
                onClick={() => setActiveThreadId(null)}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0F5B44]"
              >
                <ArrowLeft className="w-4 h-4" />
                Inbox
              </button>
              <div className="text-center">
                <div className="font-bold text-sm">{activeThread.participantName}</div>
                <div className="text-[10px] text-[#5B6D65]">@{activeThread.participantUsername}</div>
              </div>
              {activeThread.isRequest ? (
                <div className="flex gap-1">
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateState((s) => ({
                        ...s,
                        threads: s.threads.map((t) =>
                          t.id === activeThread.id ? { ...t, isRequest: false } : t
                        ),
                      }))
                    }
                    className="px-2 py-1 rounded-lg bg-[#0F5B44] text-white text-[10px] font-semibold"
                  >
                    Accept
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onUpdateState((s) => ({
                        ...s,
                        threads: s.threads.filter((t) => t.id !== activeThread.id),
                      }));
                      setActiveThreadId(null);
                    }}
                    className="px-2 py-1 rounded-lg border border-red-200 text-red-700 text-[10px] font-semibold"
                  >
                    Decline
                  </button>
                </div>
              ) : (
                <span className="w-10" />
              )}
            </div>

            <div className="space-y-2 max-h-80 overflow-y-auto">
              {activeThread.messages.map((m) => (
                <div
                  key={m.id}
                  className={`p-3 rounded-2xl text-xs max-w-[85%] ${
                    m.sender === currentUserName
                      ? 'ml-auto bg-[#0F5B44] text-white'
                      : 'bg-[#FAF6ED] border border-[#EFE8D6]'
                  }`}
                >
                  <div className="text-[10px] opacity-75 mb-0.5">
                    {m.sender} · {m.time}
                  </div>
                  <p>{m.body}</p>
                </div>
              ))}
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!dmInput.trim()) return;
              const text = dmInput.trim();
              onUpdateState((s) => ({
                ...s,
                threads: s.threads.map((t) =>
                  t.id === activeThread.id
                    ? {
                        ...t,
                        isRequest: false,
                        unreadCount: 0,
                        messages: [
                          ...t.messages,
                          { id: `m-${generateUUID().slice(0, 6)}`, sender: currentUserName, body: text, time: 'Just now' },
                        ],
                      }
                    : t
                ),
              }));
              setDmInput('');
            }}
            className="flex gap-2 pt-3 border-t border-[#EFE8D6]"
          >
            <input
              type="text"
              placeholder="Write a message..."
              value={dmInput}
              onChange={(e) => setDmInput(e.target.value)}
              className="flex-1 rounded-full border border-[#D8CEB8] bg-[#FAF6ED] px-4 py-2 text-xs"
            />
            <button type="submit" className="px-4 py-2 rounded-full bg-[#0B3528] text-white text-xs font-semibold">
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>
      );
    }

    const visibleThreads = state.threads
      .filter((t) => {
        if (msgTab === 'requests') return Boolean(t.isRequest);
        if (msgTab === 'groups') return Boolean(t.isGroup) && !t.isRequest;
        if (msgTab === 'chats') return !t.isRequest;
        return true;
      })
      .filter((t) => !msgSearch.trim() || t.participantName.toLowerCase().includes(msgSearch.toLowerCase()));

    const quickContacts = ['Meera', 'Ravi', 'Pooja', 'Karthik'];

    return (
      <div className="max-w-xl mx-auto space-y-3.5">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-bold text-[#0B3528]">Messages</h2>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-[#5B6D65] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search messages, groups..."
            value={msgSearch}
            onChange={(e) => setMsgSearch(e.target.value)}
            className="w-full rounded-full border border-[#D8CEB8] bg-white pl-10 pr-4 py-2 text-xs"
          />
        </div>

        <div className="flex items-center gap-3 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => {
              const newId = `dm-${generateUUID().slice(0, 6)}`;
              onUpdateState((s) => ({
                ...s,
                threads: [
                  {
                    id: newId,
                    participantName: 'New Travel Group',
                    participantUsername: 'travel_group',
                    unreadCount: 0,
                    isGroup: true,
                    messages: [{ id: 'init', sender: currentUserName, body: 'Started a new travel chat!', time: 'Just now' }],
                  },
                  ...s.threads,
                ],
              }));
              setActiveThreadId(newId);
            }}
            className="shrink-0 flex flex-col items-center gap-1 w-12"
          >
            <div className="w-11 h-11 rounded-full bg-[#0F5B44] text-white flex items-center justify-center shadow-xs">
              <Plus className="w-5 h-5" />
            </div>
            <span className="text-[10px] font-semibold">Add</span>
          </button>
          {quickContacts.map((name) => (
            <button
              key={name}
              type="button"
              onClick={() => {
                const existing = state.threads.find((t) =>
                  t.participantName.toLowerCase().includes(name.toLowerCase())
                );
                if (existing) {
                  setActiveThreadId(existing.id);
                } else {
                  const newId = `dm-${generateUUID().slice(0, 6)}`;
                  onUpdateState((s) => ({
                    ...s,
                    threads: [
                      {
                        id: newId,
                        participantName: name,
                        participantUsername: name.toLowerCase(),
                        unreadCount: 0,
                        messages: [],
                      },
                      ...s.threads,
                    ],
                  }));
                  setActiveThreadId(newId);
                }
              }}
              className="shrink-0 flex flex-col items-center gap-1 w-12"
            >
              <div className="w-11 h-11 rounded-full bg-[#FAF6ED] border-2 border-[#0F5B44] text-[#0B3528] font-bold text-xs flex items-center justify-center">
                {name.slice(0, 2).toUpperCase()}
              </div>
              <span className="text-[10px] font-medium truncate w-full text-center">{name}</span>
            </button>
          ))}
        </div>

        <div className="flex gap-1.5 overflow-x-auto pb-0.5">
          <button
            type="button"
            onClick={() => setMsgTab('chats')}
            className={`whitespace-nowrap shrink-0 px-3 py-1.5 rounded-full text-[11px] font-semibold ${
              msgTab === 'chats' ? 'bg-[#0F5B44] text-white' : 'bg-white border border-[#E5DEC9]'
            }`}
          >
            Chats ({state.threads.filter((t) => !t.isRequest).length})
          </button>
          <button
            type="button"
            onClick={() => setMsgTab('groups')}
            className={`whitespace-nowrap shrink-0 px-3 py-1.5 rounded-full text-[11px] font-semibold ${
              msgTab === 'groups' ? 'bg-[#0F5B44] text-white' : 'bg-white border border-[#E5DEC9]'
            }`}
          >
            Groups ({state.threads.filter((t) => t.isGroup && !t.isRequest).length})
          </button>
          <button
            type="button"
            onClick={() => setMsgTab('requests')}
            className={`whitespace-nowrap shrink-0 px-3 py-1.5 rounded-full text-[11px] font-semibold ${
              msgTab === 'requests' ? 'bg-[#0F5B44] text-white' : 'bg-white border border-[#E5DEC9]'
            }`}
          >
            Requests ({state.threads.filter((t) => t.isRequest).length})
          </button>
          <button
            type="button"
            onClick={() => {
              setMsgTab('notifications');
              onUpdateState((s) => ({
                ...s,
                notifications: s.notifications.map((n) => ({ ...n, read: true })),
              }));
            }}
            className={`whitespace-nowrap shrink-0 px-3 py-1.5 rounded-full text-[11px] font-semibold inline-flex items-center gap-1 ${
              msgTab === 'notifications' ? 'bg-[#0F5B44] text-white' : 'bg-white border border-[#E5DEC9]'
            }`}
          >
            <Bell className="w-3 h-3" />
            Alerts ({state.notifications.filter((n) => !n.read).length})
          </button>
        </div>

        {msgTab === 'notifications' ? (
          <div className="bg-white rounded-2xl border border-[#E5DEC9] p-3 space-y-2">
            {state.notifications.map((n) => (
              <button
                key={n.id}
                type="button"
                onClick={() => onOpenPostFromNotification && onOpenPostFromNotification(n.targetPostId)}
                className="w-full text-left rounded-xl bg-[#FAF6ED] hover:bg-[#EFE7D4] p-3 text-xs flex justify-between gap-2"
              >
                <span>{n.text}</span>
                <span className="text-[#5B6D65] shrink-0">{n.time}</span>
              </button>
            ))}
          </div>
        ) : (
          <div className="bg-white rounded-2xl border border-[#E5DEC9] divide-y divide-[#F4EFE2] shadow-sm">
            {visibleThreads.map((th) => (
              <button
                key={th.id}
                type="button"
                onClick={() => {
                  onUpdateState((s) => ({
                    ...s,
                    threads: s.threads.map((t) => (t.id === th.id ? { ...t, unreadCount: 0 } : t)),
                  }));
                  setActiveThreadId(th.id);
                }}
                className="w-full p-3.5 flex items-center justify-between gap-3 text-left hover:bg-[#FAF6ED]"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-full bg-[#0F5B44] text-white text-xs font-bold flex items-center justify-center shrink-0">
                    {th.participantName.slice(0, 2).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <div className="font-bold text-sm truncate">{th.participantName}</div>
                    <p className="text-xs text-[#5B6D65] truncate">
                      {th.messages[th.messages.length - 1]?.body || 'Start conversation'}
                    </p>
                  </div>
                </div>
                {th.unreadCount > 0 && (
                  <span className="w-5 h-5 rounded-full bg-[#0F5B44] text-white text-[10px] font-bold flex items-center justify-center shrink-0">
                    {th.unreadCount}
                  </span>
                )}
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }

  /* ============================================================================
     SCREEN 6: PROFILE & REAL TRAVEL PASSPORT
     ============================================================================ */
  const myPosts = state.stories.filter((s) => s.author === currentUserName);
  const gridPosts =
    profileTab === 'saved'
      ? state.stories.filter((s) => s.savedByMe)
      : profileTab === 'guides'
        ? state.stories.filter((s) => s.postType === 'guide')
        : profileTab === 'reels'
          ? state.reels.filter((r) => r.author === currentUserName).map((r) => ({
              id: r.id,
              cover: r.cover,
              title: r.caption,
              location: r.location,
            }))
          : myPosts;

  return (
    <div className="max-w-xl mx-auto space-y-4">
      <div className="bg-white rounded-3xl border border-[#E5DEC9] overflow-hidden shadow-sm">
        <div className="h-28 bg-gradient-to-r from-[#0B3528] via-[#0F5B44] to-[#D4AF37]/60 relative overflow-hidden">
          {state.stories[0]?.cover && (
            <img
              src={state.stories[0].cover}
              alt="Profile cover"
              className="w-full h-full object-cover opacity-55"
            />
          )}
          <button
            type="button"
            onClick={() =>
              onUpdateState((s) => ({
                ...s,
                profile: { ...s.profile, isPrivate: !s.profile.isPrivate },
              }))
            }
            className="absolute top-3 right-3 px-2.5 py-1 rounded-full bg-black/55 text-white text-[10px] font-semibold flex items-center gap-1"
          >
            <Lock className="w-3 h-3" />
            {state.profile.isPrivate ? 'Private' : 'Public'}
          </button>
        </div>

        <div className="px-4 pb-4 -mt-10 space-y-3">
          <div className="relative z-10 w-20 h-20 rounded-full bg-[#0F5B44] border-4 border-white text-white font-bold text-2xl flex items-center justify-center shadow-md">
            {currentUserName.slice(0, 2).toUpperCase()}
          </div>

          <div>
            <div className="flex items-center gap-1.5">
              <h2 className="font-bold text-lg">{state.profile.displayName}</h2>
              {state.profile.verified && <CheckCircle2 className="w-4 h-4 text-[#0F5B44]" />}
            </div>
            <p className="text-xs text-[#5B6D65]">
              @{state.profile.username} · {state.profile.homeRegion}
            </p>
            <p className="text-xs mt-1">{state.profile.bio}</p>
          </div>

          <div className="grid grid-cols-3 gap-2 text-center py-2 border-y border-[#EFE8D6]">
            <div>
              <div className="font-bold text-base">{myPosts.length}</div>
              <div className="text-[11px] text-[#5B6D65]">Posts</div>
            </div>
            <div>
              <div className="font-bold text-base">{state.profile.followersCount}</div>
              <div className="text-[11px] text-[#5B6D65]">Followers</div>
            </div>
            <div>
              <div className="font-bold text-base">{state.following.length}</div>
              <div className="text-[11px] text-[#5B6D65]">Following</div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setShowEditProfile(!showEditProfile)}
              className="py-2 px-2 rounded-xl border border-[#D8CEB8] bg-[#FAF6ED] text-[11px] sm:text-xs font-bold text-[#0B3528] truncate"
            >
              Edit Profile
            </button>
            <button
              type="button"
              onClick={() => setShowPassportModal(!showPassportModal)}
              className="py-2 px-2 rounded-xl bg-[#0B3528] text-white text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1 min-w-0"
            >
              <Award className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />
              <span className="truncate">Travel Passport</span>
            </button>
          </div>

          {showEditProfile && (
            <div className="rounded-2xl bg-[#FAF6ED] border border-[#E5DEC9] p-3 space-y-2 text-xs">
              <input
                type="text"
                value={editRegion}
                onChange={(e) => setEditRegion(e.target.value)}
                placeholder="Home region"
                className="w-full rounded-xl border border-[#D8CEB8] bg-white px-3 py-1.5"
              />
              <textarea
                rows={2}
                value={editBio}
                onChange={(e) => setEditBio(e.target.value)}
                placeholder="Travel bio"
                className="w-full rounded-xl border border-[#D8CEB8] bg-white px-3 py-1.5"
              />
              <button
                type="button"
                onClick={() => {
                  onUpdateState((s) => ({
                    ...s,
                    profile: { ...s.profile, bio: editBio, homeRegion: editRegion },
                  }));
                  setShowEditProfile(false);
                }}
                className="px-4 py-1.5 rounded-xl bg-[#0F5B44] text-white font-semibold"
              >
                Save Profile
              </button>
            </div>
          )}

          {showPassportModal && (
            <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-3.5 space-y-2 text-xs">
              <div className="font-bold text-sm flex items-center justify-between">
                <span>NIKDHARA Digital Travel Passport</span>
                <span className="text-emerald-800">{passport.completedTripsCount} Completed Trips</span>
              </div>
              <p className="text-[#354840]">
                Visited Places: <strong>{passport.visitedDestinations.length}</strong> · States:{' '}
                <strong>{passport.visitedStates.length}</strong> (derived strictly from completed trips).
              </p>
              <div className="grid grid-cols-2 gap-1.5 pt-1">
                {passport.achievements.map((ach) => (
                  <div
                    key={ach.id}
                    className={`rounded-xl p-2 border ${
                      ach.earned ? 'bg-white border-emerald-300' : 'bg-white/50 border-[#E5DEC9] opacity-60'
                    }`}
                  >
                    <div className="font-bold text-[11px]">
                      {ach.earned ? '🏅 ' : '🔒 '}
                      {ach.title}
                    </div>
                    <div className="text-[10px] text-[#5B6D65]">{ach.description}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Travel Highlights Strip */}
          <div className="grid grid-cols-5 gap-1.5 py-1">
            {(state.highlights || []).slice(0, 4).map((hl) => (
              <div key={hl.id} className="flex flex-col items-center gap-1">
                <div className="w-11 h-11 rounded-full p-0.5 border-2 border-[#D4AF37] overflow-hidden bg-[#FAF6ED]">
                  {hl.cover && <img src={hl.cover} alt={hl.title} className="w-full h-full rounded-full object-cover" />}
                </div>
                <span className="text-[10px] font-semibold text-[#354840] truncate max-w-full">{hl.title}</span>
              </div>
            ))}
            <button
              type="button"
              onClick={() => setShowPassportModal(true)}
              className="flex flex-col items-center gap-1"
            >
              <div className="w-11 h-11 rounded-full border-2 border-dashed border-[#0F5B44] bg-[#FAF6ED] flex items-center justify-center text-[#0F5B44]">
                <Plus className="w-4 h-4" />
              </div>
              <span className="text-[10px] font-semibold text-[#354840]">+ New</span>
            </button>
          </div>

          <div className="grid grid-cols-4 border-t border-[#EFE8D6] pt-1">
            {(
              [
                { id: 'posts', label: 'Posts', icon: Grid },
                { id: 'reels', label: 'Reels', icon: Film },
                { id: 'saved', label: 'Saved', icon: Bookmark },
                { id: 'guides', label: 'Guides', icon: BookOpen },
              ] as const
            ).map((t) => {
              const Icon = t.icon;
              const active = profileTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  aria-label={t.label}
                  onClick={() => setProfileTab(t.id)}
                  className={`py-2.5 flex items-center justify-center border-b-2 transition-colors ${
                    active ? 'border-[#0F5B44] text-[#0F5B44]' : 'border-transparent text-[#5B6D65]'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {gridPosts.length === 0 ? (
        <div className="bg-white rounded-2xl border border-[#E5DEC9] p-6 text-center text-xs text-[#5B6D65]">
          No items in this tab yet. Share a post, reel, or bookmark a guide!
        </div>
      ) : (
        <div className="grid grid-cols-3 gap-1.5">
          {gridPosts.map((p) => (
            <div key={p.id} className="relative aspect-square rounded-xl overflow-hidden bg-[#EFE8D6]">
              <img src={p.cover} alt={p.title} className="w-full h-full object-cover" />
              <div className="absolute bottom-1 left-1 right-1 px-1.5 py-0.5 rounded bg-black/55 text-white text-[9px] truncate">
                {p.location.split(',')[0]}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
