import { getSupabaseClient } from '@/lib/supabase';
import { scopeStorageKey } from '@/lib/user-isolation';
import { getAllTrips } from '@/lib/db';
import { getCommunityProfile } from '@/lib/community/profile-service';
import { migrateAccountMediaToPrivate } from '@/lib/community/social-graph-service';

export type CommunityLanguage = 'en' | 'hi' | 'bn';

export interface CommunityPrivacySettings {
  isPrivateAccount: boolean;
  whoCanComment: 'everyone' | 'followers' | 'nobody';
  whoCanDm: 'everyone' | 'followers' | 'nobody';
  whoCanTag: 'everyone' | 'followers' | 'nobody';
  showVisitedMapPublicly: boolean;
  showTripsOnProfile: boolean;
  hiddenWords: string[];
  dataSaverMode: boolean;
  language: CommunityLanguage;
}

const SETTINGS_KEY = 'nikdhara_community_privacy_settings_v1';

export const DEFAULT_PRIVACY_SETTINGS: CommunityPrivacySettings = {
  isPrivateAccount: false,
  whoCanComment: 'everyone',
  whoCanDm: 'followers',
  whoCanTag: 'everyone',
  showVisitedMapPublicly: true,
  showTripsOnProfile: true,
  hiddenWords: [],
  dataSaverMode: false,
  language: 'en',
};

export function getCommunityPrivacySettings(userId: string): CommunityPrivacySettings {
  if (typeof window === 'undefined') return DEFAULT_PRIVACY_SETTINGS;
  try {
    const raw = window.localStorage.getItem(scopeStorageKey(SETTINGS_KEY, userId));
    return raw
      ? { ...DEFAULT_PRIVACY_SETTINGS, ...(JSON.parse(raw) as Partial<CommunityPrivacySettings>) }
      : DEFAULT_PRIVACY_SETTINGS;
  } catch {
    return DEFAULT_PRIVACY_SETTINGS;
  }
}

export async function saveCommunityPrivacySettings(
  userId: string,
  next: CommunityPrivacySettings,
  wasPrivate: boolean
): Promise<void> {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(scopeStorageKey(SETTINGS_KEY, userId), JSON.stringify(next));
    } catch {
      // Ignore
    }
  }

  const sb = getSupabaseClient();
  if (sb && userId !== 'guest') {
    await sb
      .from('community_profiles')
      .update({
        is_private: next.isPrivateAccount,
        languages: [next.language],
        updated_at: new Date().toISOString(),
      })
      .eq('user_id', userId);
  }

  // Required privacy rule: when switching public -> private, migrate existing media to private bucket
  if (!wasPrivate && next.isPrivateAccount && userId !== 'guest') {
    await migrateAccountMediaToPrivate(userId).catch(() => {});
  }
}

export function filterTextWithHiddenWords(text: string, hiddenWords: string[]): boolean {
  if (!hiddenWords.length) return false;
  const lower = text.toLowerCase();
  return hiddenWords.some((w) => w.trim() && lower.includes(w.trim().toLowerCase()));
}

export async function buildManualCommunityDataExport(userId: string): Promise<string> {
  const [profile, trips] = await Promise.all([
    userId !== 'guest' ? getCommunityProfile(userId).catch(() => null) : Promise.resolve(null),
    getAllTrips().catch(() => []),
  ]);
  const settings = getCommunityPrivacySettings(userId);
  const payload = {
    exportedAt: new Date().toISOString(),
    app: 'NIKDHARA Community Free Edition',
    userId,
    communityProfile: profile,
    privacySettings: settings,
    tripsCount: trips.length,
    trips,
  };
  return JSON.stringify(payload, null, 2);
}
