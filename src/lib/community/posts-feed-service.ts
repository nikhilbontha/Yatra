import { getSupabaseClient } from '@/lib/supabase';
import { scopeStorageKey } from '@/lib/user-isolation';

export type PostVisibility = 'public' | 'followers' | 'close_friends';
export type CropAspect = '1:1' | '4:5' | '16:9';
export type FilterPreset = 'none' | 'warm' | 'forest' | 'mono' | 'golden';

export interface MediaEditSettings {
  aspect: CropAspect;
  rotateDeg: number; // 0, 90, 180, 270
  filter: FilterPreset;
  brightness: number; // 50..150 (100 default)
  contrast: number; // 50..150
  saturation: number; // 0..200
  altText: string;
}

export interface PostMediaItem {
  id: string;
  mediaType: 'photo' | 'video';
  bucketId: 'community-public-media' | 'community-private-media';
  storagePath: string;
  url: string;
  thumbUrl?: string;
  width?: number;
  height?: number;
  durationSec?: number;
  altText: string;
  sortOrder: number;
}

export interface PostCommentItem {
  id: string;
  postId: string;
  userId: string;
  authorName: string;
  authorUsername: string;
  body: string;
  parentId?: string;
  isPinned: boolean;
  likesCount: number;
  likedByMe: boolean;
  createdAt: string;
}

export interface CommunityPostRecord {
  id: string;
  userId: string;
  authorName: string;
  authorUsername: string;
  authorAvatar?: string;
  authorVerified?: boolean;
  postType: 'photo' | 'video' | 'carousel';
  visibility: PostVisibility;
  caption: string;
  hashtags: string[];
  mentions: string[];
  placeId?: string;
  placeName?: string;
  tripId?: string;
  tripTitle?: string;
  peopleTags: string[];
  allowComments: boolean;
  hideLikeCount: boolean;
  isArchived: boolean;
  isPinned: boolean;
  scheduledAt?: string;
  deletedAt?: string;
  likesCount: number;
  likedByMe: boolean;
  savedByMe: boolean;
  commentsCount: number;
  media: PostMediaItem[];
  createdAt: string;
  updatedAt: string;
}

export interface PostDraftRecord {
  id: string;
  caption: string;
  placeId?: string;
  placeName?: string;
  tripId?: string;
  tripTitle?: string;
  visibility: PostVisibility;
  allowComments: boolean;
  hideLikeCount: boolean;
  scheduledAt?: string;
  updatedAt: string;
}

export interface SavedCollectionRecord {
  id: string;
  userId: string;
  name: string;
  postIds: string[];
}

const OFFENSIVE_WORDS = ['spam_scam_test', 'phishing_link_bad'];

export function containsOffensiveWords(text: string): boolean {
  const lower = text.toLowerCase();
  return OFFENSIVE_WORDS.some((w) => lower.includes(w));
}

export function extractHashtagsAndMentions(caption: string): {
  hashtags: string[];
  mentions: string[];
} {
  const hashtags = Array.from(
    new Set((caption.match(/#[a-zA-Z0-9_]+/g) || []).map((t) => t.toLowerCase()))
  );
  const mentions = Array.from(
    new Set((caption.match(/@[a-zA-Z0-9._]+/g) || []).map((m) => m.slice(1).toLowerCase()))
  );
  return { hashtags, mentions };
}

/**
 * Compresses & crops/rotates/filters a photo on-device to <= ~500 KB JPEG.
 */
export async function processPhotoForCommunity(
  file: File,
  settings: MediaEditSettings
): Promise<{ blob: Blob; previewUrl: string; width: number; height: number }> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode selected image.'));
      el.src = objectUrl;
    });

    const targetRatio =
      settings.aspect === '1:1' ? 1 : settings.aspect === '4:5' ? 4 / 5 : 16 / 9;
    const maxLongEdge = 1080;
    const outW = targetRatio >= 1 ? maxLongEdge : Math.round(maxLongEdge * targetRatio);
    const outH = targetRatio >= 1 ? Math.round(maxLongEdge / targetRatio) : maxLongEdge;

    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable.');

    const filterCss = [
      `brightness(${settings.brightness}%)`,
      `contrast(${settings.contrast}%)`,
      `saturate(${settings.saturation}%)`,
      settings.filter === 'warm' ? 'sepia(22%)' : '',
      settings.filter === 'forest' ? 'hue-rotate(-8deg) saturate(115%)' : '',
      settings.filter === 'mono' ? 'grayscale(100%)' : '',
      settings.filter === 'golden' ? 'sepia(35%) brightness(106%)' : '',
    ]
      .filter(Boolean)
      .join(' ');
    ctx.filter = filterCss;

    ctx.save();
    ctx.translate(outW / 2, outH / 2);
    ctx.rotate((settings.rotateDeg * Math.PI) / 180);

    const swapped = settings.rotateDeg % 180 !== 0;
    const srcW = swapped ? img.naturalHeight : img.naturalWidth;
    const srcH = swapped ? img.naturalWidth : img.naturalHeight;
    const scale = Math.max(outW / srcW, outH / srcH);
    const drawW = img.naturalWidth * scale;
    const drawH = img.naturalHeight * scale;
    ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
    ctx.restore();

    let quality = 0.82;
    let blob: Blob | null = null;
    for (let attempt = 0; attempt < 4; attempt++) {
      blob = await new Promise<Blob | null>((res) =>
        canvas.toBlob((b) => res(b), 'image/jpeg', quality)
      );
      if (blob && blob.size <= 512 * 1024) break;
      quality -= 0.14;
    }
    if (!blob) throw new Error('Failed to export JPEG.');
    const previewUrl = canvas.toDataURL('image/jpeg', Math.max(0.45, quality));
    return { blob, previewUrl, width: outW, height: outH };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function validateVideoForCommunity(file: File): Promise<{
  durationSec: number;
  thumbBlob?: Blob;
  thumbUrl: string;
}> {
  if (file.size > 15 * 1024 * 1024) {
    throw new Error('Videos must be 15 MB or smaller to stay within free storage limits.');
  }
  const url = URL.createObjectURL(file);
  const video = document.createElement('video');
  try {
    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;
    video.src = url;
    const durationSec = await new Promise<number>((resolve, reject) => {
      const t = setTimeout(() => resolve(0), 5000);
      video.onloadedmetadata = () => {
        clearTimeout(t);
        resolve(Number.isFinite(video.duration) ? video.duration : 0);
      };
      video.onerror = () => {
        clearTimeout(t);
        reject(new Error('Unsupported video format. Please choose an MP4 video.'));
      };
    });
    if (durationSec > 30.5) {
      throw new Error('Videos & Reels are limited to 30 seconds on the free plan.');
    }
    return { durationSec: Math.round(durationSec), thumbUrl: '' };
  } finally {
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(url);
  }
}

interface LocalPostsStore {
  posts: CommunityPostRecord[];
  comments: PostCommentItem[];
  collections: SavedCollectionRecord[];
  notInterestedIds: Record<string, string[]>; // userId -> postId[]
  reports: { id: string; postId: string; userId: string; reason: string; createdAt: string }[];
}

function readPostsStore(): LocalPostsStore {
  if (typeof window === 'undefined') {
    return { posts: [], comments: [], collections: [], notInterestedIds: {}, reports: [] };
  }
  try {
    const raw = localStorage.getItem(scopeStorageKey('nikdhara_community_posts_v4', 'global'));
    if (raw) return JSON.parse(raw) as LocalPostsStore;
  } catch {}
  return { posts: [], comments: [], collections: [], notInterestedIds: {}, reports: [] };
}

function writePostsStore(store: LocalPostsStore): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(
      scopeStorageKey('nikdhara_community_posts_v4', 'global'),
      JSON.stringify(store)
    );
  } catch {}
}

export function savePostDraft(userId: string, draft: PostDraftRecord): void {
  if (typeof window === 'undefined' || !userId) return;
  const key = scopeStorageKey('nikdhara_community_drafts_v4', userId);
  const list = listPostDrafts(userId).filter((d) => d.id !== draft.id);
  list.unshift({ ...draft, updatedAt: new Date().toISOString() });
  try {
    localStorage.setItem(key, JSON.stringify(list.slice(0, 10)));
  } catch {}
}

export function listPostDrafts(userId: string): PostDraftRecord[] {
  if (typeof window === 'undefined' || !userId) return [];
  try {
    const raw = localStorage.getItem(scopeStorageKey('nikdhara_community_drafts_v4', userId));
    return raw ? (JSON.parse(raw) as PostDraftRecord[]) : [];
  } catch {
    return [];
  }
}

export function deletePostDraft(userId: string, draftId: string): void {
  if (typeof window === 'undefined' || !userId) return;
  const key = scopeStorageKey('nikdhara_community_drafts_v4', userId);
  const list = listPostDrafts(userId).filter((d) => d.id !== draftId);
  try {
    localStorage.setItem(key, JSON.stringify(list));
  } catch {}
}

export async function publishCommunityPost(input: {
  userId: string;
  authorName: string;
  authorUsername: string;
  authorAvatar?: string;
  authorIsPrivate: boolean;
  caption: string;
  visibility: PostVisibility;
  placeId?: string;
  placeName?: string;
  tripId?: string;
  tripTitle?: string;
  peopleTags: string[];
  allowComments: boolean;
  hideLikeCount: boolean;
  scheduledAt?: string;
  mediaFiles: {
    blob: Blob;
    previewUrl: string;
    mediaType: 'photo' | 'video';
    altText: string;
    width?: number;
    height?: number;
    durationSec?: number;
  }[];
}): Promise<CommunityPostRecord> {
  if (input.mediaFiles.length === 0) {
    throw new Error('Add at least 1 photo or video before publishing.');
  }
  if (input.mediaFiles.length > 10) {
    throw new Error('Maximum 10 photos/videos allowed per post.');
  }

  const usePrivateBucket = input.authorIsPrivate || input.visibility !== 'public';
  const bucketId: 'community-public-media' | 'community-private-media' = usePrivateBucket
    ? 'community-private-media'
    : 'community-public-media';

  const sb = getSupabaseClient();
  const postId =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `post-${Date.now().toString(36)}`;
  const now = new Date().toISOString();
  const { hashtags, mentions } = extractHashtagsAndMentions(input.caption);

  const uploadedMedia: PostMediaItem[] = [];
  for (let i = 0; i < input.mediaFiles.length; i++) {
    const m = input.mediaFiles[i];
    const ext = m.mediaType === 'video' ? 'mp4' : 'jpg';
    const path = `${input.userId}/${postId}_${i}.${ext}`;
    let resolvedUrl = m.previewUrl;

    if (sb) {
      try {
        const { error: upErr } = await sb.storage.from(bucketId).upload(path, m.blob, {
          contentType: m.mediaType === 'video' ? 'video/mp4' : 'image/jpeg',
          upsert: true,
        });
        if (!upErr) {
          if (bucketId === 'community-public-media') {
            resolvedUrl = sb.storage.from(bucketId).getPublicUrl(path).data.publicUrl;
          } else {
            const { data: signed } = await sb.storage.from(bucketId).createSignedUrl(path, 3600);
            if (signed?.signedUrl) resolvedUrl = signed.signedUrl;
          }
        }
      } catch {}
    }

    uploadedMedia.push({
      id: `${postId}_m_${i}`,
      mediaType: m.mediaType,
      bucketId,
      storagePath: path,
      url: resolvedUrl,
      altText: m.altText,
      width: m.width,
      height: m.height,
      durationSec: m.durationSec,
      sortOrder: i,
    });
  }

  const postType: CommunityPostRecord['postType'] =
    uploadedMedia.length > 1
      ? 'carousel'
      : uploadedMedia[0].mediaType === 'video'
        ? 'video'
        : 'photo';

  const record: CommunityPostRecord = {
    id: postId,
    userId: input.userId,
    authorName: input.authorName,
    authorUsername: input.authorUsername,
    authorAvatar: input.authorAvatar,
    postType,
    visibility: input.visibility,
    caption: input.caption.trim(),
    hashtags,
    mentions,
    placeId: input.placeId,
    placeName: input.placeName,
    tripId: input.tripId,
    tripTitle: input.tripTitle,
    peopleTags: input.peopleTags,
    allowComments: input.allowComments,
    hideLikeCount: input.hideLikeCount,
    isArchived: false,
    isPinned: false,
    scheduledAt: input.scheduledAt || undefined,
    likesCount: 0,
    likedByMe: false,
    savedByMe: false,
    commentsCount: 0,
    media: uploadedMedia,
    createdAt: now,
    updatedAt: now,
  };

  const store = readPostsStore();
  store.posts.unshift(record);
  writePostsStore(store);

  if (sb) {
    try {
      await sb.from('community_posts').insert({
        id: record.id,
        user_id: record.userId,
        author_name: record.authorName,
        region: 'temples',
        location: record.placeName || 'Bharat',
        title: record.caption.slice(0, 80) || 'Travel Moment',
        summary: record.caption,
        cover_url: uploadedMedia[0]?.url?.startsWith('data:') ? null : uploadedMedia[0]?.url,
        post_type: record.postType,
        visibility: record.visibility,
        hashtags: record.hashtags,
        place_id: record.placeId || null,
        trip_id: record.tripId || null,
        allow_comments: record.allowComments,
        hide_like_count: record.hideLikeCount,
        is_public: record.visibility === 'public' && !input.authorIsPrivate,
        scheduled_at: record.scheduledAt || null,
      });
      await sb.from('community_post_media').insert(
        uploadedMedia.map((m) => ({
          post_id: record.id,
          user_id: record.userId,
          media_type: m.mediaType,
          bucket_id: m.bucketId,
          storage_path: m.storagePath,
          width: m.width || null,
          height: m.height || null,
          duration_sec: m.durationSec || null,
          alt_text: m.altText,
          sort_order: m.sortOrder,
        }))
      );
    } catch {}
  }

  return record;
}

export async function listCommunityFeedPage(opts: {
  viewerId?: string | null;
  feedTab: 'for_you' | 'following' | 'favourites';
  followingIds?: string[];
  blockedIds?: string[];
  mutedIds?: string[];
  page?: number;
  pageSize?: number;
}): Promise<{ items: CommunityPostRecord[]; hasMore: boolean }> {
  const page = opts.page ?? 0;
  const pageSize = opts.pageSize ?? 10;
  const nowMs = Date.now();
  const store = readPostsStore();
  const notInterested = new Set(
    opts.viewerId ? store.notInterestedIds[opts.viewerId] || [] : []
  );
  const blocked = new Set(opts.blockedIds || []);
  const muted = new Set(opts.mutedIds || []);
  const following = new Set(opts.followingIds || []);

  const filtered = store.posts.filter((p) => {
    if (p.deletedAt || p.isArchived) return false;
    if (p.scheduledAt && new Date(p.scheduledAt).getTime() > nowMs && p.userId !== opts.viewerId) {
      return false;
    }
    if (blocked.has(p.userId) || muted.has(p.userId) || notInterested.has(p.id)) return false;
    if (opts.feedTab === 'following' && p.userId !== opts.viewerId && !following.has(p.userId)) {
      return false;
    }
    if (p.visibility !== 'public' && p.userId !== opts.viewerId && !following.has(p.userId)) {
      return false;
    }
    return true;
  });

  const sorted =
    opts.feedTab === 'favourites'
      ? [...filtered].sort((a, b) => b.likesCount - a.likesCount)
      : [...filtered].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const start = page * pageSize;
  const slice = sorted.slice(start, start + pageSize);
  return { items: slice, hasMore: start + pageSize < sorted.length };
}

export async function getCommunityPostById(postId: string): Promise<CommunityPostRecord | null> {
  const store = readPostsStore();
  return store.posts.find((p) => p.id === postId && !p.deletedAt) || null;
}

export async function toggleCommunityPostLike(
  postId: string,
  userId: string
): Promise<{ liked: boolean; likesCount: number }> {
  const store = readPostsStore();
  let liked = false;
  let likesCount = 0;
  store.posts = store.posts.map((p) => {
    if (p.id !== postId) return p;
    liked = !p.likedByMe;
    likesCount = Math.max(0, p.likesCount + (liked ? 1 : -1));
    return { ...p, likedByMe: liked, likesCount };
  });
  writePostsStore(store);

  const sb = getSupabaseClient();
  if (sb && userId) {
    try {
      if (liked) {
        await sb.from('community_likes').upsert({ post_id: postId, user_id: userId });
      } else {
        await sb.from('community_likes').delete().eq('post_id', postId).eq('user_id', userId);
      }
    } catch {}
  }
  return { liked, likesCount };
}

export async function editCommunityPost(
  postId: string,
  userId: string,
  patch: { caption?: string; allowComments?: boolean; hideLikeCount?: boolean }
): Promise<CommunityPostRecord | null> {
  const store = readPostsStore();
  let updated: CommunityPostRecord | null = null;
  store.posts = store.posts.map((p) => {
    if (p.id !== postId || p.userId !== userId) return p;
    const nextCaption = patch.caption !== undefined ? patch.caption.trim() : p.caption;
    const { hashtags, mentions } = extractHashtagsAndMentions(nextCaption);
    updated = {
      ...p,
      ...patch,
      caption: nextCaption,
      hashtags,
      mentions,
      updatedAt: new Date().toISOString(),
    };
    return updated;
  });
  writePostsStore(store);
  return updated;
}

export async function toggleArchivePost(postId: string, userId: string): Promise<boolean> {
  const store = readPostsStore();
  let archived = false;
  store.posts = store.posts.map((p) => {
    if (p.id !== postId || p.userId !== userId) return p;
    archived = !p.isArchived;
    return { ...p, isArchived: archived };
  });
  writePostsStore(store);
  return archived;
}

export async function togglePinPost(postId: string, userId: string): Promise<boolean> {
  const store = readPostsStore();
  let pinned = false;
  store.posts = store.posts.map((p) => {
    if (p.id !== postId || p.userId !== userId) return p;
    pinned = !p.isPinned;
    return { ...p, isPinned: pinned };
  });
  writePostsStore(store);
  return pinned;
}

export async function softDeletePost(postId: string, userId: string): Promise<void> {
  const store = readPostsStore();
  const now = new Date().toISOString();
  store.posts = store.posts.map((p) =>
    p.id === postId && p.userId === userId ? { ...p, deletedAt: now } : p
  );
  writePostsStore(store);
}

export async function listPostComments(postId: string): Promise<PostCommentItem[]> {
  return readPostsStore().comments.filter((c) => c.postId === postId);
}

export async function addCommunityComment(input: {
  postId: string;
  userId: string;
  authorName: string;
  authorUsername: string;
  body: string;
  parentId?: string;
}): Promise<PostCommentItem> {
  if (containsOffensiveWords(input.body)) {
    throw new Error('Comment blocked by community safety filter.');
  }
  const comment: PostCommentItem = {
    id: `cmt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
    postId: input.postId,
    userId: input.userId,
    authorName: input.authorName,
    authorUsername: input.authorUsername,
    body: input.body.trim(),
    parentId: input.parentId,
    isPinned: false,
    likesCount: 0,
    likedByMe: false,
    createdAt: new Date().toISOString(),
  };
  const store = readPostsStore();
  store.comments.push(comment);
  store.posts = store.posts.map((p) =>
    p.id === input.postId ? { ...p, commentsCount: p.commentsCount + 1 } : p
  );
  writePostsStore(store);
  return comment;
}

export async function deleteCommunityComment(
  commentId: string,
  userId: string,
  postOwnerId?: string
): Promise<void> {
  const store = readPostsStore();
  const target = store.comments.find((c) => c.id === commentId);
  if (!target) return;
  if (target.userId !== userId && postOwnerId !== userId) return;
  store.comments = store.comments.filter((c) => c.id !== commentId && c.parentId !== commentId);
  store.posts = store.posts.map((p) =>
    p.id === target.postId
      ? { ...p, commentsCount: Math.max(0, p.commentsCount - 1) }
      : p
  );
  writePostsStore(store);
}

export async function toggleCommentLike(commentId: string): Promise<void> {
  const store = readPostsStore();
  store.comments = store.comments.map((c) =>
    c.id !== commentId
      ? c
      : {
          ...c,
          likedByMe: !c.likedByMe,
          likesCount: Math.max(0, c.likesCount + (!c.likedByMe ? 1 : -1)),
        }
  );
  writePostsStore(store);
}

export async function pinCommunityComment(commentId: string, postOwnerId: string): Promise<void> {
  const store = readPostsStore();
  const target = store.comments.find((c) => c.id === commentId);
  if (!target) return;
  const post = store.posts.find((p) => p.id === target.postId);
  if (!post || post.userId !== postOwnerId) return;
  store.comments = store.comments.map((c) =>
    c.postId === target.postId ? { ...c, isPinned: c.id === commentId ? !c.isPinned : false } : c
  );
  writePostsStore(store);
}

export function listSavedCollections(userId: string): SavedCollectionRecord[] {
  const store = readPostsStore();
  const mine = store.collections.filter((c) => c.userId === userId);
  if (mine.length === 0 && userId) {
    return [{ id: `col-default-${userId}`, userId, name: 'All Saved', postIds: [] }];
  }
  return mine;
}

export function toggleSavePostToCollection(
  userId: string,
  postId: string,
  collectionName = 'All Saved'
): boolean {
  const store = readPostsStore();
  let col = store.collections.find((c) => c.userId === userId && c.name === collectionName);
  if (!col) {
    col = {
      id: `col-${Date.now().toString(36)}`,
      userId,
      name: collectionName,
      postIds: [],
    };
    store.collections.push(col);
  }
  const exists = col.postIds.includes(postId);
  col.postIds = exists ? col.postIds.filter((id) => id !== postId) : [...col.postIds, postId];
  store.posts = store.posts.map((p) =>
    p.id === postId ? { ...p, savedByMe: !exists } : p
  );
  writePostsStore(store);
  return !exists;
}

export function markPostNotInterested(userId: string, postId: string): void {
  const store = readPostsStore();
  const list = store.notInterestedIds[userId] || [];
  if (!list.includes(postId)) {
    store.notInterestedIds[userId] = [...list, postId];
    writePostsStore(store);
  }
}

export function reportCommunityPost(userId: string, postId: string, reason: string): void {
  const store = readPostsStore();
  store.reports.unshift({
    id: `prep-${Date.now().toString(36)}`,
    postId,
    userId,
    reason,
    createdAt: new Date().toISOString(),
  });
  writePostsStore(store);
}
