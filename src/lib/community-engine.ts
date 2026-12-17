import { IndiaRegionInterest } from './auth';
export interface CommunityTripRef {
  id: string;
  title: string;
  origin?: string;
  destination?: string;
  startDate?: string;
  endDate?: string;
  status?: string;
  tripType?: string;
}
import { getCanonicalDestinations } from './destination-classification';
import { getEffectiveDestinationImageUrl } from './destination-image-engine';
import { getSupabaseClient } from './supabase';
import { scopeStorageKey } from './user-isolation';
import { generateUUID } from './uuid';

export type CommunityPostType =
  | 'photo'
  | 'video'
  | 'carousel'
  | 'story'
  | 'review'
  | 'guide'
  | 'pilgrimage'
  | 'question';

export type CommunityFeedFilter =
  | 'For You'
  | 'Following'
  | 'Trending'
  | 'Latest'
  | 'Nearby'
  | 'Pilgrimage'
  | 'Adventure'
  | 'Nature'
  | 'Beaches'
  | 'Heritage';

export interface CommunityComment {
  id: string;
  author: string;
  body: string;
  createdAt?: string;
  replies?: CommunityComment[];
}

export interface CommunityStory {
  id: string;
  author: string;
  username?: string;
  verified?: boolean;
  region: IndiaRegionInterest;
  postType?: CommunityPostType;
  location: string;
  destinationId?: string;
  tripId?: string;
  title: string;
  summary: string;
  cover: string;
  mediaUrls?: string[];
  videoUrl?: string;
  altText?: string;
  hashtags?: string[];
  likes: number;
  likedByMe?: boolean;
  savedByMe?: boolean;
  repostsCount?: number;
  rating?: number;
  audience?: 'Public' | 'Followers';
  createdAt?: string;
  timeLabel?: string;
  comments?: CommunityComment[];
}

export interface CommunityDraft {
  id: string;
  postType: CommunityPostType;
  title: string;
  location: string;
  summary: string;
  hashtagsInput: string;
  region: IndiaRegionInterest;
  audience: 'Public' | 'Followers';
  mediaUrls: string[];
  videoUrl?: string;
  updatedAt: string;
}

export interface EphemeralStory {
  id: string;
  author: string;
  username: string;
  avatarLabel: string;
  location: string;
  caption: string;
  cover: string;
  videoUrl?: string;
  isVideo?: boolean;
  audience?: 'Public' | 'Followers';
  pollQuestion?: string;
  pollOptions?: { label: string; votes: number }[];
  seenBy?: string[];
  reactions?: { author: string; emoji: string }[];
  viewersCount: number;
  replies: { id: string; author: string; text: string; createdAt?: string }[];
  highlight?: boolean;
  createdAt?: string;
  expiresAt: string;
}

export interface StoryHighlight {
  id: string;
  title: string;
  cover: string;
  storyIds: string[];
}

export interface CommunityReel {
  id: string;
  author: string;
  username: string;
  verified?: boolean;
  location: string;
  caption: string;
  audioAttribution: string;
  cover: string;
  videoUrl?: string;
  durationLabel: string;
  hashtags: string[];
  views: number;
  likes: number;
  likedByMe?: boolean;
  savedByMe?: boolean;
  comments: CommunityComment[];
}

export interface DirectMessageThread {
  id: string;
  participantName: string;
  participantUsername: string;
  unreadCount: number;
  isGroup?: boolean;
  isRequest?: boolean;
  muted?: boolean;
  messages: {
    id: string;
    sender: string;
    body: string;
    time: string;
    sharedPostTitle?: string;
  }[];
}

export interface CommunityNotification {
  id: string;
  type: 'follow' | 'like' | 'comment' | 'mention' | 'story' | 'announcement';
  text: string;
  time: string;
  read: boolean;
  targetPostId?: string;
}

export interface SavedCollection {
  id: string;
  name: string;
  isPublic: boolean;
  postIds: string[];
  notes?: string;
}

export interface TravellerProfile {
  username: string;
  displayName: string;
  bio: string;
  homeRegion: string;
  interests: string[];
  followersCount: number;
  followingCount: number;
  visitedCount: number;
  isPrivate: boolean;
  verified: boolean;
}

export interface CommunityChallenge {
  id: string;
  hashtag: string;
  title: string;
  description: string;
  participantsCount: number;
  joined?: boolean;
}

export interface CommunityState {
  stories: CommunityStory[];
  drafts: CommunityDraft[];
  ephemeralStories: EphemeralStory[];
  archivedStories: EphemeralStory[];
  highlights: StoryHighlight[];
  reels: CommunityReel[];
  following: string[];
  blockedAuthors: string[];
  reportedIds: string[];
  searchHistory: string[];
  threads: DirectMessageThread[];
  notifications: CommunityNotification[];
  collections: SavedCollection[];
  challenges: CommunityChallenge[];
  profile: TravellerProfile;
}

function getDefaultDestinationPhoto(namePart: string, fallback: string): string {
  const canonical = getCanonicalDestinations();
  const match = canonical.find((d) => d.name.toLowerCase().includes(namePart.toLowerCase()));
  return match ? getEffectiveDestinationImageUrl(match) : fallback;
}

const DEMO_POST_IDS = new Set(['comm-1', 'comm-2', 'comm-3', 'comm-4']);
const DEMO_STORY_IDS = new Set(['st-1', 'st-2', 'st-3', 'st-4']);
const DEMO_HIGHLIGHT_IDS = new Set(['hl-1', 'hl-2', 'hl-3', 'hl-4']);
const DEMO_REEL_IDS = new Set(['reel-1', 'reel-2']);
const DEMO_THREAD_IDS = new Set(['dm-group-1', 'dm-1', 'dm-2']);
const DEMO_NOTIF_IDS = new Set(['n1', 'n2', 'n3']);
const DEMO_COLLECTION_IDS = new Set(['col-1', 'col-2']);
const DEMO_CHALLENGE_IDS = new Set(['ch-1', 'ch-2']);

export function createInitialCommunityState(currentUserName = 'Traveler'): CommunityState {
  return {
    stories: [],
    drafts: [],
    ephemeralStories: [],
    archivedStories: [],
    highlights: [],
    reels: [],
    following: [],
    blockedAuthors: [],
    reportedIds: [],
    searchHistory: [],
    threads: [],
    notifications: [],
    collections: [],
    challenges: [],
    profile: {
      username: currentUserName.toLowerCase().replace(/\s+/g, '_') || 'nikdhara_traveller',
      displayName: currentUserName,
      bio: '',
      homeRegion: '',
      interests: [],
      followersCount: 0,
      followingCount: 0,
      visitedCount: 0,
      isPrivate: false,
      verified: false,
    },
  };
}

/**
 * Filters out stories whose 24-hour expiry timestamp has passed.
 */
export function getActiveStories(stories: EphemeralStory[], nowMs = Date.now()): EphemeralStory[] {
  return stories.filter((s) => {
    const exp = new Date(s.expiresAt).getTime();
    return Number.isNaN(exp) || exp > nowMs;
  });
}

/**
 * Moves expired stories from active list to archive list while preserving Highlights.
 */
export function expireAndArchiveStories(state: CommunityState, nowMs = Date.now()): CommunityState {
  const active: EphemeralStory[] = [];
  const newlyExpired: EphemeralStory[] = [];
  for (const s of state.ephemeralStories) {
    const exp = new Date(s.expiresAt).getTime();
    if (!Number.isNaN(exp) && exp <= nowMs) {
      newlyExpired.push(s);
    } else {
      active.push(s);
    }
  }
  if (newlyExpired.length === 0) return state;
  const existingIds = new Set((state.archivedStories || []).map((a) => a.id));
  const mergedArchive = [
    ...newlyExpired.filter((x) => !existingIds.has(x.id)),
    ...(state.archivedStories || []),
  ];
  return {
    ...state,
    ephemeralStories: active,
    archivedStories: mergedArchive,
  };
}

export function markStoryViewed(
  state: CommunityState,
  storyId: string,
  viewerName: string
): CommunityState {
  return {
    ...state,
    ephemeralStories: state.ephemeralStories.map((st) => {
      if (st.id !== storyId) return st;
      const seen = st.seenBy || [];
      if (seen.includes(viewerName)) return st;
      return {
        ...st,
        seenBy: [...seen, viewerName],
        viewersCount: st.viewersCount + 1,
      };
    }),
  };
}

export function addStoryToHighlight(
  state: CommunityState,
  story: EphemeralStory,
  highlightTitle: string
): CommunityState {
  const cleanTitle = highlightTitle.trim() || 'Travel Highlight';
  const existing = (state.highlights || []).find(
    (h) => h.title.toLowerCase() === cleanTitle.toLowerCase()
  );
  if (existing) {
    return {
      ...state,
      highlights: state.highlights.map((h) =>
        h.id === existing.id && !h.storyIds.includes(story.id)
          ? { ...h, storyIds: [...h.storyIds, story.id], cover: story.cover || h.cover }
          : h
      ),
    };
  }
  return {
    ...state,
    highlights: [
      ...(state.highlights || []),
      {
        id: `hl-${generateUUID().slice(0, 6)}`,
        title: cleanTitle,
        cover: story.cover,
        storyIds: [story.id],
      },
    ],
  };
}

export function pushNotification(
  state: CommunityState,
  payload: Omit<CommunityNotification, 'id' | 'time' | 'read'>
): CommunityState {
  const duplicate = state.notifications.some(
    (n) => !n.read && n.type === payload.type && n.text === payload.text
  );
  if (duplicate) return state;
  const notif: CommunityNotification = {
    id: `n-${generateUUID().slice(0, 8)}`,
    type: payload.type,
    text: payload.text,
    time: 'Just now',
    read: false,
    targetPostId: payload.targetPostId,
  };
  return {
    ...state,
    notifications: [notif, ...state.notifications].slice(0, 50),
  };
}

export function filterCommunityPosts(
  posts: CommunityStory[],
  filter: CommunityFeedFilter,
  following: string[],
  blockedAuthors: string[],
  searchQuery: string
): CommunityStory[] {
  const q = searchQuery.trim().toLowerCase();
  let list = posts.filter((p) => !blockedAuthors.includes(p.author));

  if (filter === 'Following') {
    list = list.filter((p) => following.includes(p.author));
  } else if (filter === 'Trending') {
    list = [...list].sort((a, b) => b.likes - a.likes);
  } else if (filter === 'Pilgrimage') {
    list = list.filter((p) => p.region === 'temples' || p.postType === 'pilgrimage');
  } else if (filter === 'Adventure') {
    list = list.filter((p) => p.region === 'mountains' || p.region === 'deserts');
  } else if (filter === 'Nature') {
    list = list.filter((p) => p.region === 'wildlife' || p.region === 'mountains');
  } else if (filter === 'Beaches') {
    list = list.filter((p) => p.region === 'beaches');
  } else if (filter === 'Heritage') {
    list = list.filter((p) => p.region === 'heritage' || p.region === 'cities');
  }

  if (q) {
    list = list.filter(
      (p) =>
        p.title.toLowerCase().includes(q) ||
        p.location.toLowerCase().includes(q) ||
        p.summary.toLowerCase().includes(q) ||
        p.author.toLowerCase().includes(q) ||
        (p.hashtags || []).some((h) => h.toLowerCase().includes(q))
    );
  }

  return list;
}

export function togglePostLike(posts: CommunityStory[], postId: string): CommunityStory[] {
  return posts.map((p) =>
    p.id !== postId
      ? p
      : {
          ...p,
          likedByMe: !p.likedByMe,
          likes: p.likedByMe ? Math.max(0, p.likes - 1) : p.likes + 1,
        }
  );
}

export function togglePostSave(posts: CommunityStory[], postId: string): CommunityStory[] {
  return posts.map((p) => (p.id !== postId ? p : { ...p, savedByMe: !p.savedByMe }));
}

export function deleteOwnPost(
  posts: CommunityStory[],
  postId: string,
  currentUserName: string
): CommunityStory[] {
  return posts.filter((p) => !(p.id === postId && p.author === currentUserName));
}

export function editOwnPost(
  posts: CommunityStory[],
  postId: string,
  currentUserName: string,
  patch: { title?: string; summary?: string; audience?: 'Public' | 'Followers' }
): CommunityStory[] {
  return posts.map((p) =>
    p.id === postId && p.author === currentUserName ? { ...p, ...patch } : p
  );
}

export function addNestedComment(
  posts: CommunityStory[],
  postId: string,
  author: string,
  body: string,
  parentCommentId?: string
): CommunityStory[] {
  const clean = body.trim();
  if (!clean) return posts;
  const newComment: CommunityComment = {
    id: `c-${generateUUID().slice(0, 8)}`,
    author,
    body: clean,
    createdAt: new Date().toISOString(),
  };

  return posts.map((p) => {
    if (p.id !== postId) return p;
    const existing = p.comments || [];
    if (!parentCommentId) {
      return { ...p, comments: [...existing, newComment] };
    }
    return {
      ...p,
      comments: existing.map((c) =>
        c.id === parentCommentId ? { ...c, replies: [...(c.replies || []), newComment] } : c
      ),
    };
  });
}

export function deleteOwnComment(
  posts: CommunityStory[],
  postId: string,
  commentId: string,
  currentUserName: string
): CommunityStory[] {
  return posts.map((p) => {
    if (p.id !== postId) return p;
    return {
      ...p,
      comments: (p.comments || [])
        .filter((c) => !(c.id === commentId && c.author === currentUserName))
        .map((c) => ({
          ...c,
          replies: (c.replies || []).filter(
            (r) => !(r.id === commentId && r.author === currentUserName)
          ),
        })),
    };
  });
}

/**
 * Computes genuine Travel Passport metrics and earned achievements
 * strictly from completed user trips and published community posts.
 */
export function computeTravelPassportFromTrips(
  trips: CommunityTripRef[],
  state: CommunityState,
  currentUserName: string
): {
  completedTripsCount: number;
  visitedDestinations: string[];
  visitedStates: string[];
  achievements: { id: string; title: string; description: string; earned: boolean }[];
} {
  const completed = trips.filter((t) => t.status === 'completed');
  const destSet = new Set<string>();
  const stateSet = new Set<string>();

  for (const t of completed) {
    if (t.destination) {
      for (const part of t.destination.split(/[·,/]/).map((s) => s.trim()).filter(Boolean)) {
        destSet.add(part);
      }
    }
    const canonicalMatch = getCanonicalDestinations().find((d) =>
      (t.destination || '').toLowerCase().includes(d.name.toLowerCase())
    );
    if (canonicalMatch?.state) {
      stateSet.add(canonicalMatch.state);
    }
  }

  const myPosts = state.stories.filter((s) => s.author === currentUserName);
  const hasPilgrimage =
    completed.some((t) => /pilgrimage|temple|yatra/i.test(`${t.title} ${t.tripType || ''}`)) ||
    myPosts.some((p) => p.region === 'temples' || p.postType === 'pilgrimage');

  const achievements = [
    {
      id: 'ach-first',
      title: 'First Journey',
      description: 'Complete your first trip in NIKDHARA',
      earned: completed.length >= 1,
    },
    {
      id: 'ach-story',
      title: 'Community Storyteller',
      description: 'Publish a travel story or guide',
      earned: myPosts.length >= 1,
    },
    {
      id: 'ach-pilgrim',
      title: 'Pilgrimage Explorer',
      description: 'Complete a pilgrimage trip or share a temple journal',
      earned: hasPilgrimage,
    },
    {
      id: 'ach-states',
      title: 'Multi-State Explorer',
      description: 'Visit destinations across 2+ Indian states',
      earned: stateSet.size >= 2,
    },
  ];

  return {
    completedTripsCount: completed.length,
    visitedDestinations: Array.from(destSet),
    visitedStates: Array.from(stateSet),
    achievements,
  };
}

/**
 * Compresses an uploaded image file on the client using canvas (max 1280px JPEG)
 * or reads a video file as a Data URL (max 25MB).
 */
export async function readMediaFileForCommunity(file: File): Promise<{
  dataUrl: string;
  kind: 'image' | 'video';
}> {
  const isVideo = file.type.startsWith('video/');
  if (isVideo) {
    if (file.size > 25 * 1024 * 1024) {
      throw new Error('Video must be under 25 MB.');
    }
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Failed to read video file.'));
      reader.readAsDataURL(file);
    });
    return { dataUrl, kind: 'video' };
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });

  if (typeof document === 'undefined') {
    return { dataUrl: rawDataUrl, kind: 'image' };
  }

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Invalid image'));
      el.src = rawDataUrl;
    });
    const maxDim = 1280;
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height, 1));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      return { dataUrl: canvas.toDataURL('image/jpeg', 0.82), kind: 'image' };
    }
  } catch {
    // Fallback to rawDataUrl
  }
  return { dataUrl: rawDataUrl, kind: 'image' };
}

/**
 * Optional Supabase sync for public community posts when authenticated.
 */
export async function syncNewPostToSupabase(post: CommunityStory): Promise<void> {
  if (post.audience !== 'Public') return;
  try {
    const sb = getSupabaseClient();
    if (!sb) return;
    const { data } = await sb.auth.getUser();
    const userId = data?.user?.id;
    if (!userId) return;
    await sb.from('community_posts').insert({
      user_id: userId,
      author_name: post.author,
      region: post.region,
      location: post.location,
      title: post.title,
      summary: post.summary,
      cover_url: post.cover.startsWith('data:') ? null : post.cover,
      is_public: true,
      likes_count: post.likes,
    });
  } catch {
    // Offline or unconfigured Supabase — local persistence remains intact
  }
}

let inMemoryCommunityState: CommunityState | null = null;

export function loadCommunityState(currentUserName = 'Traveler'): CommunityState {
  const key = scopeStorageKey('nikdhara_community_state_v2');
  const defaults = createInitialCommunityState(currentUserName);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<CommunityState>;
        if (parsed && Array.isArray(parsed.stories)) {
          const cleanStories = parsed.stories.filter((s) => s && !DEMO_POST_IDS.has(s.id));
          const cleanEphem = (parsed.ephemeralStories || []).filter(
            (s) => s && !DEMO_STORY_IDS.has(s.id)
          ) as EphemeralStory[];
          const cleanHighlights = (parsed.highlights || []).filter(
            (h) => h && !DEMO_HIGHLIGHT_IDS.has(h.id)
          );
          const cleanReels = (parsed.reels || []).filter((r) => r && !DEMO_REEL_IDS.has(r.id));
          const cleanThreads = (parsed.threads || []).filter((t) => t && !DEMO_THREAD_IDS.has(t.id));
          const cleanNotifs = (parsed.notifications || []).filter(
            (n) => n && !DEMO_NOTIF_IDS.has(n.id)
          );
          const cleanCollections = (parsed.collections || []).filter(
            (c) => c && !DEMO_COLLECTION_IDS.has(c.id)
          );
          const cleanChallenges = (parsed.challenges || []).filter(
            (c) => c && !DEMO_CHALLENGE_IDS.has(c.id)
          );
          const merged: CommunityState = {
            ...defaults,
            ...parsed,
            stories: cleanStories,
            drafts: parsed.drafts || [],
            archivedStories: (parsed.archivedStories || []).filter(
              (s) => s && !DEMO_STORY_IDS.has(s.id)
            ),
            highlights: cleanHighlights,
            reels: cleanReels,
            threads: cleanThreads,
            notifications: cleanNotifs,
            collections: cleanCollections,
            challenges: cleanChallenges,
            searchHistory: parsed.searchHistory || [],
            ephemeralStories: getActiveStories(cleanEphem),
          };
          return expireAndArchiveStories(merged);
        }
      }
    }
  } catch {
    // ignore
  }
  if (inMemoryCommunityState) return expireAndArchiveStories(inMemoryCommunityState);
  return defaults;
}

export function saveCommunityState(state: CommunityState): void {
  inMemoryCommunityState = state;
  const key = scopeStorageKey('nikdhara_community_state_v2');
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(key, JSON.stringify(state));
    }
  } catch {
    // ignore
  }
}
