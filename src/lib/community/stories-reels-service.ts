import { getSupabaseClient } from '@/lib/supabase';
import { scopeStorageKey } from '@/lib/user-isolation';
import {
  CommunityPostRecord,
  PostVisibility,
  validateVideoForCommunity,
} from '@/lib/community/posts-feed-service';

export type StoryInteractiveType = 'none' | 'poll' | 'quiz' | 'countdown';
export type StoryAudience = 'everyone' | 'close_friends';

export interface StoryPollPayload {
  question: string;
  options: string[];
  votesByUser: Record<string, number>;
}

export interface StoryQuizPayload {
  question: string;
  options: string[];
  correctIndex: number;
  answersByUser: Record<string, number>;
}

export interface StoryCountdownPayload {
  title: string;
  targetIso: string;
}

export interface StoryReactionItem {
  userId: string;
  emoji: string;
  createdAt: string;
}

export interface StoryReplyItem {
  id: string;
  userId: string;
  username: string;
  text: string;
  createdAt: string;
}

export interface CommunityStoryItem {
  id: string;
  userId: string;
  authorName: string;
  authorUsername: string;
  authorAvatarUrl?: string;
  mediaType: 'image' | 'video';
  bucketId: 'community-public-media' | 'community-private-media';
  storagePath: string;
  mediaUrl: string;
  textOverlay?: string;
  stickerEmoji?: string;
  locationTag?: string;
  interactiveType: StoryInteractiveType;
  poll?: StoryPollPayload;
  quiz?: StoryQuizPayload;
  countdown?: StoryCountdownPayload;
  audience: StoryAudience;
  hiddenFromUserIds: string[];
  viewerIds: string[];
  reactions: StoryReactionItem[];
  replies: StoryReplyItem[];
  createdAt: string;
  expiresAt: string;
}

export interface StoryAuthorGroup {
  userId: string;
  authorName: string;
  authorUsername: string;
  authorAvatarUrl?: string;
  hasCloseFriendsStory: boolean;
  hasUnseen: boolean;
  stories: CommunityStoryItem[];
}

export interface StoryHighlight {
  id: string;
  userId: string;
  title: string;
  coverUrl: string;
  storyIds: string[];
  createdAt: string;
}

const STORIES_LOCAL_KEY = 'nikdhara_community_stories_v1';
const HIGHLIGHTS_LOCAL_KEY = 'nikdhara_community_highlights_v1';
const CLOSE_FRIENDS_LOCAL_KEY = 'nikdhara_community_close_friends_v1';

function readLocalStories(): CommunityStoryItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORIES_LOCAL_KEY);
    return raw ? (JSON.parse(raw) as CommunityStoryItem[]) : [];
  } catch {
    return [];
  }
}

function writeLocalStories(items: CommunityStoryItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORIES_LOCAL_KEY, JSON.stringify(items.slice(0, 120)));
  } catch {
    // Ignore quota errors
  }
}

export function getCloseFriends(userId: string): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(scopeStorageKey(CLOSE_FRIENDS_LOCAL_KEY, userId));
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

export function toggleCloseFriend(userId: string, targetUserId: string): string[] {
  const current = new Set(getCloseFriends(userId));
  if (current.has(targetUserId)) {
    current.delete(targetUserId);
  } else {
    current.add(targetUserId);
  }
  const next = Array.from(current);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(scopeStorageKey(CLOSE_FRIENDS_LOCAL_KEY, userId), JSON.stringify(next));
    } catch {
      // Ignore
    }
  }
  return next;
}

export function getStoryHighlights(userId: string): StoryHighlight[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(scopeStorageKey(HIGHLIGHTS_LOCAL_KEY, userId));
    return raw ? (JSON.parse(raw) as StoryHighlight[]) : [];
  } catch {
    return [];
  }
}

export function addStoryToHighlight(
  userId: string,
  title: string,
  story: CommunityStoryItem
): StoryHighlight[] {
  const list = getStoryHighlights(userId);
  const cleanTitle = title.trim() || 'Travel Highlight';
  const existing = list.find((h) => h.title.toLowerCase() === cleanTitle.toLowerCase());
  let next: StoryHighlight[];
  if (existing) {
    next = list.map((h) =>
      h.id === existing.id && !h.storyIds.includes(story.id)
        ? { ...h, storyIds: [...h.storyIds, story.id], coverUrl: h.coverUrl || story.mediaUrl }
        : h
    );
  } else {
    next = [
      {
        id: `hl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        userId,
        title: cleanTitle,
        coverUrl: story.mediaUrl,
        storyIds: [story.id],
        createdAt: new Date().toISOString(),
      },
      ...list,
    ];
  }
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(scopeStorageKey(HIGHLIGHTS_LOCAL_KEY, userId), JSON.stringify(next));
    } catch {
      // Ignore
    }
  }
  return next;
}

export function isStoryExpired(expiresAt: string, nowMs = Date.now()): boolean {
  const exp = Date.parse(expiresAt);
  if (Number.isNaN(exp)) return true;
  return exp <= nowMs;
}

export function canViewerSeeStory(
  story: CommunityStoryItem,
  viewerId: string,
  closeFriendsOfAuthor: string[] = []
): boolean {
  if (story.userId === viewerId) return true;
  if (isStoryExpired(story.expiresAt)) return false;
  if (story.hiddenFromUserIds.includes(viewerId)) return false;
  if (story.audience === 'close_friends' && !closeFriendsOfAuthor.includes(viewerId)) {
    return false;
  }
  return true;
}

export async function compressStoryImageToJpeg(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const maxDim = 1280;
  const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');
  ctx.drawImage(bitmap, 0, 0, w, h);

  let quality = 0.85;
  let blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/jpeg', quality));
  while (blob && blob.size > 500 * 1024 && quality > 0.35) {
    quality -= 0.1;
    blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/jpeg', quality));
  }
  if (!blob) throw new Error('Failed to compress image');
  return blob;
}

export async function publishCommunityStory(params: {
  userId: string;
  authorName: string;
  authorUsername: string;
  authorAvatarUrl?: string;
  isPrivateAccount: boolean;
  file: File;
  textOverlay?: string;
  stickerEmoji?: string;
  locationTag?: string;
  interactiveType: StoryInteractiveType;
  pollQuestion?: string;
  pollOptions?: string[];
  quizQuestion?: string;
  quizOptions?: string[];
  quizCorrectIndex?: number;
  countdownTitle?: string;
  countdownTargetIso?: string;
  audience: StoryAudience;
  hiddenFromUserIds?: string[];
}): Promise<CommunityStoryItem> {
  const isVideo = params.file.type.startsWith('video/');
  if (isVideo) {
    await validateVideoForCommunity(params.file);
  }

  const bucketId: 'community-public-media' | 'community-private-media' =
    params.isPrivateAccount || params.audience === 'close_friends'
      ? 'community-private-media'
      : 'community-public-media';

  let uploadBlob: Blob = params.file;
  let ext = isVideo ? 'mp4' : 'jpg';
  if (!isVideo) {
    uploadBlob = await compressStoryImageToJpeg(params.file);
    ext = 'jpg';
  }

  const storyId =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `st-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const storagePath = `${params.userId}/stories/${storyId}.${ext}`;
  let mediaUrl = '';

  const sb = getSupabaseClient();
  if (sb) {
    try {
      const { error: upErr } = await sb.storage.from(bucketId).upload(storagePath, uploadBlob, {
        contentType: isVideo ? params.file.type || 'video/mp4' : 'image/jpeg',
        upsert: true,
      });
      if (!upErr) {
        if (bucketId === 'community-public-media') {
          mediaUrl = sb.storage.from(bucketId).getPublicUrl(storagePath).data.publicUrl;
        } else {
          const signed = await sb.storage.from(bucketId).createSignedUrl(storagePath, 86400);
          mediaUrl = signed.data?.signedUrl || '';
        }
      }
    } catch {
      // Fallback to object/data URL below if bucket isn't provisioned yet
    }
  }

  if (!mediaUrl && typeof URL !== 'undefined') {
    mediaUrl = await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
      reader.onerror = () => resolve('');
      reader.readAsDataURL(uploadBlob);
    });
  }

  const now = Date.now();
  const createdAt = new Date(now).toISOString();
  const expiresAt = new Date(now + 24 * 60 * 60 * 1000).toISOString();

  const item: CommunityStoryItem = {
    id: storyId,
    userId: params.userId,
    authorName: params.authorName,
    authorUsername: params.authorUsername,
    authorAvatarUrl: params.authorAvatarUrl,
    mediaType: isVideo ? 'video' : 'image',
    bucketId,
    storagePath,
    mediaUrl,
    textOverlay: params.textOverlay?.trim() || undefined,
    stickerEmoji: params.stickerEmoji?.trim() || undefined,
    locationTag: params.locationTag?.trim() || undefined,
    interactiveType: params.interactiveType,
    poll:
      params.interactiveType === 'poll' && params.pollQuestion?.trim()
        ? {
            question: params.pollQuestion.trim(),
            options: (params.pollOptions || ['Yes', 'No']).filter((o) => o.trim()).slice(0, 4),
            votesByUser: {},
          }
        : undefined,
    quiz:
      params.interactiveType === 'quiz' && params.quizQuestion?.trim()
        ? {
            question: params.quizQuestion.trim(),
            options: (params.quizOptions || ['Option A', 'Option B']).filter((o) => o.trim()).slice(0, 4),
            correctIndex: params.quizCorrectIndex ?? 0,
            answersByUser: {},
          }
        : undefined,
    countdown:
      params.interactiveType === 'countdown' && params.countdownTitle?.trim()
        ? {
            title: params.countdownTitle.trim(),
            targetIso: params.countdownTargetIso || new Date(now + 48 * 3600 * 1000).toISOString(),
          }
        : undefined,
    audience: params.audience,
    hiddenFromUserIds: params.hiddenFromUserIds || [],
    viewerIds: [],
    reactions: [],
    replies: [],
    createdAt,
    expiresAt,
  };

  const existing = readLocalStories().filter((s) => !isStoryExpired(s.expiresAt));
  writeLocalStories([item, ...existing]);
  return item;
}

export function listActiveStoryGroups(
  viewerId: string,
  followingIds: string[]
): StoryAuthorGroup[] {
  const now = Date.now();
  const visible = readLocalStories().filter((s) => {
    if (isStoryExpired(s.expiresAt, now)) return false;
    const isSelfOrFollowing = s.userId === viewerId || followingIds.includes(s.userId);
    if (!isSelfOrFollowing) return false;
    const authorCf = getCloseFriends(s.userId);
    return canViewerSeeStory(s, viewerId, authorCf);
  });

  const byAuthor = new Map<string, StoryAuthorGroup>();
  for (const story of visible) {
    const grp = byAuthor.get(story.userId) || {
      userId: story.userId,
      authorName: story.authorName,
      authorUsername: story.authorUsername,
      authorAvatarUrl: story.authorAvatarUrl,
      hasCloseFriendsStory: false,
      hasUnseen: false,
      stories: [],
    };
    grp.stories.push(story);
    if (story.audience === 'close_friends') grp.hasCloseFriendsStory = true;
    if (!story.viewerIds.includes(viewerId)) grp.hasUnseen = true;
    byAuthor.set(story.userId, grp);
  }

  const groups = Array.from(byAuthor.values());
  groups.sort((a, b) => {
    if (a.userId === viewerId) return -1;
    if (b.userId === viewerId) return 1;
    return (b.hasUnseen ? 1 : 0) - (a.hasUnseen ? 1 : 0);
  });
  return groups;
}

export function updateStoryRecord(
  storyId: string,
  updater: (story: CommunityStoryItem) => CommunityStoryItem
): CommunityStoryItem | null {
  const all = readLocalStories();
  let updated: CommunityStoryItem | null = null;
  const next = all.map((s) => {
    if (s.id !== storyId) return s;
    updated = updater(s);
    return updated;
  });
  writeLocalStories(next);
  return updated;
}

export function markStoryViewed(storyId: string, viewerId: string): CommunityStoryItem | null {
  return updateStoryRecord(storyId, (s) =>
    s.viewerIds.includes(viewerId) ? s : { ...s, viewerIds: [...s.viewerIds, viewerId] }
  );
}

export function voteOnStoryPoll(
  storyId: string,
  voterId: string,
  optionIndex: number
): CommunityStoryItem | null {
  return updateStoryRecord(storyId, (s) => {
    if (!s.poll) return s;
    return {
      ...s,
      poll: {
        ...s.poll,
        votesByUser: { ...s.poll.votesByUser, [voterId]: optionIndex },
      },
    };
  });
}

export function answerStoryQuiz(
  storyId: string,
  voterId: string,
  optionIndex: number
): CommunityStoryItem | null {
  return updateStoryRecord(storyId, (s) => {
    if (!s.quiz) return s;
    return {
      ...s,
      quiz: {
        ...s.quiz,
        answersByUser: { ...s.quiz.answersByUser, [voterId]: optionIndex },
      },
    };
  });
}

export function reactToStory(
  storyId: string,
  userId: string,
  emoji: string
): CommunityStoryItem | null {
  return updateStoryRecord(storyId, (s) => ({
    ...s,
    reactions: [
      ...s.reactions.filter((r) => r.userId !== userId),
      { userId, emoji, createdAt: new Date().toISOString() },
    ],
  }));
}

export function replyToStory(
  storyId: string,
  userId: string,
  username: string,
  text: string
): CommunityStoryItem | null {
  const clean = text.trim();
  if (!clean) return null;
  return updateStoryRecord(storyId, (s) => ({
    ...s,
    replies: [
      ...s.replies,
      {
        id: `rep-${Date.now()}`,
        userId,
        username,
        text: clean,
        createdAt: new Date().toISOString(),
      },
    ],
  }));
}

export async function listReelsFeedPage(params: {
  viewerId: string;
  page: number;
  pageSize?: number;
}): Promise<{ items: CommunityPostRecord[]; hasMore: boolean }> {
  const pageSize = params.pageSize ?? 8;
  const sb = getSupabaseClient();
  if (!sb) return { items: [], hasMore: false };

  try {
    const from = params.page * pageSize;
    const to = from + pageSize;
    const { data: postRows, error } = await sb
      .from('community_posts')
      .select('*, community_post_media!inner(*), community_profiles!inner(display_name, username, avatar_url)')
      .eq('is_deleted', false)
      .eq('is_archived', false)
      .eq('community_post_media.media_type', 'video')
      .order('created_at', { ascending: false })
      .range(from, to);

    if (error || !postRows) return { items: [], hasMore: false };

    const slice = postRows.slice(0, pageSize);
    const items: CommunityPostRecord[] = slice.map((row: Record<string, unknown>) => {
      const profileRow = row.community_profiles as Record<string, unknown> | undefined;
      const mediaRows = (row.community_post_media as Record<string, unknown>[] | undefined) || [];
      return {
        id: String(row.id),
        userId: String(row.user_id),
        authorName: String(profileRow?.display_name || 'Traveller'),
        authorUsername: String(profileRow?.username || 'traveller'),
        authorAvatar: profileRow?.avatar_url ? String(profileRow.avatar_url) : undefined,
        postType: 'video',
        visibility: (row.visibility as PostVisibility) || 'public',
        caption: String(row.caption || ''),
        hashtags: Array.isArray(row.hashtags) ? (row.hashtags as string[]) : [],
        mentions: Array.isArray(row.mentions) ? (row.mentions as string[]) : [],
        placeName: row.place_name ? String(row.place_name) : undefined,
        placeId: row.place_id ? String(row.place_id) : undefined,
        tripId: row.trip_id ? String(row.trip_id) : undefined,
        peopleTags: Array.isArray(row.people_tags) ? (row.people_tags as string[]) : [],
        allowComments: row.allow_comments !== false,
        hideLikeCount: Boolean(row.hide_like_count),
        isArchived: Boolean(row.is_archived),
        isPinned: Boolean(row.is_pinned),
        likesCount: Number(row.likes_count || 0),
        likedByMe: false,
        savedByMe: false,
        commentsCount: Number(row.comments_count || 0),
        createdAt: String(row.created_at || new Date().toISOString()),
        updatedAt: String(row.updated_at || row.created_at || new Date().toISOString()),
        media: mediaRows.map((m, idx) => {
          const bucket =
            m.bucket_id === 'community-private-media'
              ? 'community-private-media'
              : 'community-public-media';
          const path = String(m.storage_path || '');
          const url =
            bucket === 'community-public-media' && path
              ? sb.storage.from(bucket).getPublicUrl(path).data.publicUrl
              : String(m.public_url || '');
          return {
            id: String(m.id || `${row.id}-${idx}`),
            mediaType: 'video' as const,
            bucketId: bucket,
            storagePath: path,
            url,
            durationSec: m.duration_sec ? Number(m.duration_sec) : undefined,
            altText: String(m.alt_text || ''),
            sortOrder: Number(m.sort_order ?? idx),
          };
        }),
      };
    });

    return { items, hasMore: postRows.length > pageSize };
  } catch {
    return { items: [], hasMore: false };
  }
}
