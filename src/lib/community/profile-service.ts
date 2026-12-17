import { getSupabaseClient } from '@/lib/supabase';
import { scopeStorageKey } from '@/lib/user-isolation';

export interface CommunityProfileRecord {
  userId: string;
  username: string;
  displayName: string;
  avatarUrl?: string;
  bio: string;
  websiteUrl?: string;
  homeCity: string;
  dob: string;
  languages: string[];
  travelStyle: string[];
  budgetRange: 'Budget' | 'Balanced' | 'Comfort' | 'Luxury';
  wishlistPlaces: string[];
  visitedPlaces: string[];
  isPrivate: boolean;
  isVerified: boolean;
  isProfessional: boolean;
  termsAcceptedAt?: string;
  createdAt?: string;
  updatedAt?: string;
}

export const TRAVEL_STYLE_OPTIONS = [
  'Solo',
  'Family',
  'Backpacking',
  'Trekking',
  'Pilgrimage',
  'Food',
  'Wildlife',
  'Luxury',
] as const;

export const LANGUAGE_CHOICES = [
  { code: 'en', label: 'English' },
  { code: 'hi', label: 'हिन्दी (Hindi)' },
  { code: 'bn', label: 'বাংলা (Bengali)' },
] as const;

export function normalizeUsername(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9._]/g, '')
    .slice(0, 24);
}

export function validateUsernameFormat(username: string): string | null {
  if (!username || username.length < 3) return 'Username must be at least 3 characters.';
  if (username.length > 24) return 'Username must be 24 characters or fewer.';
  if (!/^[a-z0-9][a-z0-9._]*[a-z0-9]$/.test(username)) {
    return 'Use lowercase letters, numbers, dots, or underscores (start and end with letter/number).';
  }
  if (/\.\./.test(username)) return 'Username cannot contain consecutive dots.';
  return null;
}

export function validateMinimumAge(dobStr: string, minAge = 13): { valid: boolean; age: number; message?: string } {
  if (!dobStr) {
    return { valid: false, age: 0, message: 'Please enter your date of birth.' };
  }
  const dob = new Date(dobStr + 'T00:00:00Z');
  if (Number.isNaN(dob.getTime())) {
    return { valid: false, age: 0, message: 'Invalid date of birth.' };
  }
  const now = new Date();
  let age = now.getUTCFullYear() - dob.getUTCFullYear();
  const m = now.getUTCMonth() - dob.getUTCMonth();
  if (m < 0 || (m === 0 && now.getUTCDate() < dob.getUTCDate())) {
    age--;
  }
  if (age < minAge) {
    return {
      valid: false,
      age,
      message: `You must be at least ${minAge} years old to join NIKDHARA Community.`,
    };
  }
  if (age > 120) {
    return { valid: false, age, message: 'Please enter a valid date of birth.' };
  }
  return { valid: true, age };
}

function readLocalProfile(userId: string): CommunityProfileRecord | null {
  if (typeof window === 'undefined' || !userId) return null;
  try {
    const raw = localStorage.getItem(scopeStorageKey('nikdhara_community_profile_v1', userId));
    if (!raw) return null;
    return JSON.parse(raw) as CommunityProfileRecord;
  } catch {
    return null;
  }
}

function writeLocalProfile(profile: CommunityProfileRecord): void {
  if (typeof window === 'undefined' || !profile.userId) return;
  try {
    localStorage.setItem(
      scopeStorageKey('nikdhara_community_profile_v1', profile.userId),
      JSON.stringify(profile)
    );
  } catch {}
}

export async function getCommunityProfile(userId: string): Promise<CommunityProfileRecord | null> {
  if (!userId) return null;
  const sb = getSupabaseClient();
  if (sb) {
    try {
      const { data, error } = await sb
        .from('community_profiles')
        .select('*')
        .eq('user_id', userId)
        .maybeSingle();
      if (!error && data) {
        const mapped: CommunityProfileRecord = {
          userId: data.user_id,
          username: data.username,
          displayName: data.display_name,
          avatarUrl: data.avatar_url || undefined,
          bio: data.bio || '',
          websiteUrl: data.website_url || '',
          homeCity: data.home_city || '',
          dob: data.dob || '',
          languages: Array.isArray(data.languages) ? data.languages : ['en'],
          travelStyle: Array.isArray(data.travel_style) ? data.travel_style : [],
          budgetRange: data.budget_range || 'Balanced',
          wishlistPlaces: Array.isArray(data.wishlist_places) ? data.wishlist_places : [],
          visitedPlaces: Array.isArray(data.visited_places) ? data.visited_places : [],
          isPrivate: Boolean(data.is_private),
          isVerified: Boolean(data.is_verified),
          isProfessional: Boolean(data.is_professional),
          termsAcceptedAt: data.terms_accepted_at || undefined,
          createdAt: data.created_at,
          updatedAt: data.updated_at,
        };
        writeLocalProfile(mapped);
        return mapped;
      }
    } catch {}
  }
  return readLocalProfile(userId);
}

export async function checkUsernameAvailable(
  rawUsername: string,
  currentUserId?: string
): Promise<{ available: boolean; reason?: string }> {
  const clean = normalizeUsername(rawUsername);
  const fmtErr = validateUsernameFormat(clean);
  if (fmtErr) return { available: false, reason: fmtErr };

  const sb = getSupabaseClient();
  if (sb) {
    try {
      const { data, error } = await sb
        .from('community_profiles')
        .select('user_id')
        .ilike('username', clean)
        .maybeSingle();
      if (!error) {
        if (data && data.user_id !== currentUserId) {
          return { available: false, reason: `@${clean} is already taken.` };
        }
        return { available: true };
      }
    } catch {}
  }
  return { available: true };
}

export async function cropAndCompressAvatar(
  file: File,
  zoom = 1,
  offsetX = 0,
  offsetY = 0
): Promise<{ blob: Blob; previewUrl: string }> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode selected image.'));
      el.src = objectUrl;
    });

    const size = 400;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable.');

    const baseScale = Math.max(size / img.naturalWidth, size / img.naturalHeight) * Math.max(1, zoom);
    const drawW = img.naturalWidth * baseScale;
    const drawH = img.naturalHeight * baseScale;
    const dx = (size - drawW) / 2 + offsetX * (size / 2);
    const dy = (size - drawH) / 2 + offsetY * (size / 2);

    ctx.fillStyle = '#FAF5EA';
    ctx.fillRect(0, 0, size, size);
    ctx.drawImage(img, dx, dy, drawW, drawH);

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('JPEG export failed.'))),
        'image/jpeg',
        0.82
      );
    });
    const previewUrl = canvas.toDataURL('image/jpeg', 0.82);
    return { blob, previewUrl };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function uploadCommunityAvatar(
  userId: string,
  blob: Blob,
  isPrivate: boolean
): Promise<string | undefined> {
  const sb = getSupabaseClient();
  if (!sb || !userId) return undefined;
  const bucket = isPrivate ? 'community-private-media' : 'community-public-media';
  const path = `${userId}/avatar_${Date.now()}.jpg`;
  try {
    const { error } = await sb.storage.from(bucket).upload(path, blob, {
      contentType: 'image/jpeg',
      upsert: true,
    });
    if (error) return undefined;
    if (!isPrivate) {
      const { data } = sb.storage.from(bucket).getPublicUrl(path);
      return data?.publicUrl;
    }
    const { data } = await sb.storage.from(bucket).createSignedUrl(path, 3600);
    return data?.signedUrl || path;
  } catch {
    return undefined;
  }
}

export async function upsertCommunityProfile(
  profile: CommunityProfileRecord
): Promise<{ ok: boolean; profile: CommunityProfileRecord; error?: string }> {
  const now = new Date().toISOString();
  const next: CommunityProfileRecord = {
    ...profile,
    username: normalizeUsername(profile.username),
    updatedAt: now,
    createdAt: profile.createdAt || now,
  };
  writeLocalProfile(next);

  const sb = getSupabaseClient();
  if (sb) {
    try {
      const { error } = await sb.from('community_profiles').upsert(
        {
          user_id: next.userId,
          username: next.username,
          display_name: next.displayName,
          avatar_url: next.avatarUrl || null,
          bio: next.bio,
          website_url: next.websiteUrl || null,
          home_city: next.homeCity,
          dob: next.dob || null,
          languages: next.languages,
          travel_style: next.travelStyle,
          budget_range: next.budgetRange,
          wishlist_places: next.wishlistPlaces,
          visited_places: next.visitedPlaces,
          is_private: next.isPrivate,
          terms_accepted_at: next.termsAcceptedAt || now,
          updated_at: now,
        },
        { onConflict: 'user_id' }
      );
      if (error) {
        return { ok: true, profile: next, error: error.message };
      }
    } catch (e: any) {
      return { ok: true, profile: next, error: e?.message };
    }
  }
  return { ok: true, profile: next };
}
