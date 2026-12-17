import { getSupabaseClient } from '@/lib/supabase';
import { scopeStorageKey } from '@/lib/user-isolation';
import { CommunityProfileRecord } from '@/lib/community/profile-service';
import {
  CommunityPostRecord,
  PostVisibility,
} from '@/lib/community/posts-feed-service';
import { AtlasDestination } from '@/lib/atlas-data';
import { searchPlacesForHub } from '@/lib/community/places-hub-service';

export interface ExploreFilters {
  query: string;
  travelStyle?: string;
  budgetTier?: string;
  bestMonth?: string;
  durationLabel?: string;
}

export interface RankedExplorePost {
  post: CommunityPostRecord;
  rankScore: number;
  reasons: string[];
}

export interface ExploreSearchResults {
  travellers: CommunityProfileRecord[];
  places: AtlasDestination[];
  posts: RankedExplorePost[];
  hashtags: { tag: string; count: number }[];
}

const RECENT_SEARCH_KEY = 'nikdhara_explore_recent_searches_v1';

export function getRecentExploreSearches(userId: string): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(scopeStorageKey(RECENT_SEARCH_KEY, userId));
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

export function saveRecentExploreSearch(userId: string, term: string): string[] {
  const clean = term.trim();
  if (!clean) return getRecentExploreSearches(userId);
  const prev = getRecentExploreSearches(userId).filter(
    (t) => t.toLowerCase() !== clean.toLowerCase()
  );
  const next = [clean, ...prev].slice(0, 10);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(scopeStorageKey(RECENT_SEARCH_KEY, userId), JSON.stringify(next));
    } catch {
      // Ignore
    }
  }
  return next;
}

export function clearRecentExploreSearches(userId: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(scopeStorageKey(RECENT_SEARCH_KEY, userId));
  } catch {
    // Ignore
  }
}

/**
 * Explainable ranking formula for Explore posts:
 * score = engagement (likes*2 + comments*3) + recencyBoost (0..25) + queryMatch (0..40)
 */
export function computeExploreRankScore(
  post: CommunityPostRecord,
  query: string,
  nowMs = Date.now()
): { score: number; reasons: string[] } {
  const reasons: string[] = [];
  const engagement = post.likesCount * 2 + post.commentsCount * 3;
  if (engagement > 0) {
    reasons.push(`${post.likesCount} likes · ${post.commentsCount} comments`);
  }

  const ageHours = Math.max(0, (nowMs - Date.parse(post.createdAt || '')) / 3600000);
  let recencyBoost = 0;
  if (Number.isFinite(ageHours) && ageHours <= 72) {
    recencyBoost = Math.round(((72 - ageHours) / 72) * 25);
    reasons.push('Recent travel update');
  }

  let queryBoost = 0;
  const q = query.trim().toLowerCase().replace(/^#/, '');
  if (q) {
    const captionMatch = post.caption.toLowerCase().includes(q);
    const placeMatch = (post.placeName || '').toLowerCase().includes(q);
    const tagMatch = post.hashtags.some((t) => t.toLowerCase().includes(q));
    if (tagMatch) {
      queryBoost += 40;
      reasons.push(`Matches #${q}`);
    } else if (placeMatch) {
      queryBoost += 35;
      reasons.push(`Place: ${post.placeName}`);
    } else if (captionMatch) {
      queryBoost += 20;
      reasons.push('Matches caption');
    }
  }

  if (reasons.length === 0) {
    reasons.push('Public Bharat travel feed');
  }

  return {
    score: engagement + recencyBoost + queryBoost,
    reasons,
  };
}

export async function searchCommunityExplore(
  filters: ExploreFilters
): Promise<ExploreSearchResults> {
  const q = filters.query.trim();
  const cleanTag = q.replace(/^#/, '').toLowerCase();

  // 1. Places from NIKDHARA Bharat Atlas (real destination dataset)
  let places = searchPlacesForHub(q, 24);
  if (filters.bestMonth) {
    const m = filters.bestMonth.toLowerCase();
    const filtered = places.filter((p) => (p.bestSeason || '').toLowerCase().includes(m));
    if (filtered.length > 0) places = filtered;
  }

  const sb = getSupabaseClient();
  let travellers: CommunityProfileRecord[] = [];
  let rawPosts: CommunityPostRecord[] = [];

  if (sb) {
    // 2. Travellers
    try {
      let profQuery = sb
        .from('community_profiles')
        .select('*')
        .limit(20);
      if (q) {
        profQuery = profQuery.or(
          `username.ilike.%${q}%,display_name.ilike.%${q}%,home_city.ilike.%${q}%`
        );
      }
      if (filters.travelStyle) {
        profQuery = profQuery.ilike('travel_style', `%${filters.travelStyle}%`);
      }
      const { data: profRows } = await profQuery;
      if (Array.isArray(profRows)) {
        travellers = profRows.map((r: Record<string, unknown>) => ({
          userId: String(r.user_id),
          username: String(r.username || ''),
          displayName: String(r.display_name || ''),
          avatarUrl: r.avatar_url ? String(r.avatar_url) : undefined,
          bio: String(r.bio || ''),
          websiteUrl: r.website ? String(r.website) : undefined,
          homeCity: String(r.home_city || ''),
          dob: String(r.dob || ''),
          languages: Array.isArray(r.languages) ? (r.languages as string[]) : ['en'],
          travelStyle: Array.isArray(r.travel_style) ? (r.travel_style as string[]) : [],
          budgetRange: ((r.budget_range as string) || 'Balanced') as CommunityProfileRecord['budgetRange'],
          wishlistPlaces: Array.isArray(r.wishlist_places) ? (r.wishlist_places as string[]) : [],
          visitedPlaces: Array.isArray(r.visited_places) ? (r.visited_places as string[]) : [],
          isPrivate: Boolean(r.is_private),
          isVerified: Boolean(r.is_verified),
          isProfessional: Boolean(r.is_professional),
          termsAcceptedAt: r.terms_accepted_at ? String(r.terms_accepted_at) : undefined,
          createdAt: String(r.created_at || ''),
          updatedAt: String(r.updated_at || ''),
        }));
      }
    } catch {
      // Ignore if table not provisioned yet
    }

    // 3. Public Posts & Hashtags
    try {
      let postQuery = sb
        .from('community_posts')
        .select('*, community_post_media(*), community_profiles!inner(display_name, username, avatar_url)')
        .eq('visibility', 'public')
        .eq('is_deleted', false)
        .eq('is_archived', false)
        .order('created_at', { ascending: false })
        .limit(30);

      if (q) {
        postQuery = postQuery.or(`caption.ilike.%${cleanTag}%,place_name.ilike.%${cleanTag}%`);
      }
      const { data: postRows } = await postQuery;
      if (Array.isArray(postRows)) {
        rawPosts = postRows.map((row: Record<string, unknown>) => {
          const profileRow = row.community_profiles as Record<string, unknown> | undefined;
          const mediaRows =
            (row.community_post_media as Record<string, unknown>[] | undefined) || [];
          return {
            id: String(row.id),
            userId: String(row.user_id),
            authorName: String(profileRow?.display_name || 'Traveller'),
            authorUsername: String(profileRow?.username || 'traveller'),
            authorAvatar: profileRow?.avatar_url ? String(profileRow.avatar_url) : undefined,
            postType: (row.post_type as 'photo' | 'video' | 'carousel') || 'photo',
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
                mediaType: m.media_type === 'video' ? ('video' as const) : ('photo' as const),
                bucketId: bucket,
                storagePath: path,
                url,
                altText: String(m.alt_text || ''),
                sortOrder: Number(m.sort_order ?? idx),
              };
            }),
          };
        });
      }
    } catch {
      // Ignore if table not provisioned yet
    }
  }

  // Rank posts with explainable score
  const posts: RankedExplorePost[] = rawPosts
    .map((post) => {
      const { score, reasons } = computeExploreRankScore(post, q);
      return { post, rankScore: score, reasons };
    })
    .sort((a, b) => b.rankScore - a.rankScore);

  // Extract hashtag counts
  const tagCounts = new Map<string, number>();
  for (const { post } of posts) {
    for (const t of post.hashtags) {
      const norm = t.replace(/^#/, '').toLowerCase();
      if (norm) tagCounts.set(norm, (tagCounts.get(norm) || 0) + 1);
    }
  }
  const hashtags = Array.from(tagCounts.entries())
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 12);

  return {
    travellers,
    places,
    posts,
    hashtags,
  };
}
