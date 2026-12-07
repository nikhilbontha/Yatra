import { getActiveQuestionnaireSync, saveActiveQuestionnaire, UserQuestionnaire } from '@/lib/auth';
import { getActiveUserId } from '@/lib/user-isolation';

export const DIETARY_PREFERENCE_OPTIONS = [
  'Vegetarian',
  'Strict vegetarian',
  'Vegan',
  'Jain vegetarian',
  'Eggetarian',
  'Non-vegetarian',
  'Pescatarian',
  'Satvik',
  'No onion or garlic',
  'Fasting-friendly food',
] as const;

export const DIETARY_RESTRICTION_OPTIONS = [
  'Dairy-free',
  'Gluten-free',
  'Nut allergy',
  'Peanut allergy',
  'Lactose intolerance',
  'Soy allergy',
  'Shellfish allergy',
  'Egg allergy',
  'Other food allergies',
] as const;

export const FOOD_PREFERENCE_OPTIONS = [
  'North Indian',
  'South Indian',
  'Andhra cuisine',
  'Telangana cuisine',
  'Tamil cuisine',
  'Gujarati cuisine',
  'Bengali cuisine',
  'Maharashtrian cuisine',
  'Kerala cuisine',
  'Jain food',
  'Simple homemade food',
  'Temple prasadam',
  'Budget meals',
] as const;

export const ACCESSIBILITY_PREFERENCE_OPTIONS = [
  'Wheelchair access',
  'Step-free access',
  'Lift availability',
  'Limited walking',
  'Rest breaks',
  'Accessible washrooms',
  'Assistance for elderly travellers',
  'Accessible accommodation',
  'Medical assistance availability',
] as const;

export interface DietaryAccessibilityPreferences {
  dietaryPreferences: string[];
  dietaryRestrictions: string[];
  customAllergyNote: string;
  foodPreferences: string[];
  accessibilityPreferences: string[];
  customAccessibilityNote: string;
  shareWithAiAssistant: boolean;
  updatedAt?: string;
}

export function createEmptyDietaryAccessibility(): DietaryAccessibilityPreferences {
  return {
    dietaryPreferences: [],
    dietaryRestrictions: [],
    customAllergyNote: '',
    foodPreferences: [],
    accessibilityPreferences: [],
    customAccessibilityNote: '',
    shareWithAiAssistant: false,
  };
}

const memoryProfileFallback = new Map<string, DietaryAccessibilityPreferences>();
const memoryTripFallback = new Map<string, DietaryAccessibilityPreferences>();

function getProfileStorageKey(userId?: string): string {
  const uid = userId || getActiveUserId();
  return `nikdhara_dietary_access_profile_${uid}`;
}

function getTripOverrideStorageKey(tripId: string, userId?: string): string {
  const uid = userId || getActiveUserId();
  return `nikdhara_dietary_access_trip_${uid}_${tripId}`;
}

export function formatDietaryAccessibilitySummary(prefs: DietaryAccessibilityPreferences): string {
  const parts = [
    ...prefs.dietaryPreferences,
    ...prefs.foodPreferences,
    ...prefs.accessibilityPreferences,
    prefs.customAccessibilityNote.trim(),
  ].filter(Boolean);
  return parts.join(', ');
}

export function loadProfileDietaryAccessibility(
  userId?: string,
  questionnaireOverride?: UserQuestionnaire | null
): DietaryAccessibilityPreferences {
  const empty = createEmptyDietaryAccessibility();
  const q = questionnaireOverride ?? getActiveQuestionnaireSync(userId);
  const pa = q?.profileAnswers;

  // 1. Try localStorage dedicated key first
  if (typeof window !== 'undefined') {
    try {
      const raw = window.localStorage.getItem(getProfileStorageKey(userId));
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<DietaryAccessibilityPreferences>;
        return {
          ...empty,
          ...parsed,
          dietaryPreferences: Array.isArray(parsed.dietaryPreferences) ? parsed.dietaryPreferences : [],
          dietaryRestrictions: Array.isArray(parsed.dietaryRestrictions) ? parsed.dietaryRestrictions : [],
          foodPreferences: Array.isArray(parsed.foodPreferences) ? parsed.foodPreferences : [],
          accessibilityPreferences: Array.isArray(parsed.accessibilityPreferences) ? parsed.accessibilityPreferences : [],
          customAllergyNote: typeof parsed.customAllergyNote === 'string' ? parsed.customAllergyNote : '',
          customAccessibilityNote: typeof parsed.customAccessibilityNote === 'string' ? parsed.customAccessibilityNote : '',
          shareWithAiAssistant: Boolean(parsed.shareWithAiAssistant),
        };
      }
    } catch {
      // fallback to questionnaire
    }
  } else {
    const mem = memoryProfileFallback.get(getProfileStorageKey(userId));
    if (mem) return mem;
  }

  // 2. Fallback to UserQuestionnaire.profileAnswers or legacy accessibilityNeeds
  if (pa) {
    const asArr = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
    return {
      dietaryPreferences: asArr(pa.dietaryPreferences),
      dietaryRestrictions: asArr(pa.dietaryRestrictions),
      customAllergyNote: typeof pa.customAllergyNote === 'string' ? pa.customAllergyNote : '',
      foodPreferences: asArr(pa.foodPreferences),
      accessibilityPreferences: asArr(pa.accessibilityPreferences),
      customAccessibilityNote:
        typeof pa.customAccessibilityNote === 'string'
          ? pa.customAccessibilityNote
          : q?.accessibilityNeeds || '',
      shareWithAiAssistant: pa.shareDietaryWithAi === 'true',
    };
  }

  if (q?.accessibilityNeeds) {
    return { ...empty, customAccessibilityNote: q.accessibilityNeeds };
  }

  return empty;
}

export async function saveProfileDietaryAccessibility(
  prefs: DietaryAccessibilityPreferences,
  userId?: string
): Promise<void> {
  const stamped: DietaryAccessibilityPreferences = {
    ...prefs,
    updatedAt: new Date().toISOString(),
  };

  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(getProfileStorageKey(userId), JSON.stringify(stamped));
    } catch {
      // ignore storage quota
    }
  } else {
    memoryProfileFallback.set(getProfileStorageKey(userId), stamped);
  }

  const existing = getActiveQuestionnaireSync(userId);
  const summary = formatDietaryAccessibilitySummary(stamped);
  const updatedQ: UserQuestionnaire = {
    interests: existing?.interests || ['temples'],
    primaryRegion: existing?.primaryRegion || 'temples',
    preferredStates: existing?.preferredStates,
    preferredTransport: existing?.preferredTransport,
    travelStyle: existing?.travelStyle || 'Family',
    budgetTier: existing?.budgetTier || 'Balanced',
    pace: existing?.pace || 'Balanced',
    preferredStay: existing?.preferredStay || 'Hotel',
    preferredDuration: existing?.preferredDuration || 'Short (4-7 Days)',
    isPublicProfile: existing?.isPublicProfile,
    completedSteps: existing?.completedSteps,
    accessibilityNeeds: summary || undefined,
    profileAnswers: {
      ...(existing?.profileAnswers || {}),
      dietaryPreferences: stamped.dietaryPreferences,
      dietaryRestrictions: stamped.dietaryRestrictions,
      // Keep sensitive allergy note private (stored in local profileAnswers only, never public)
      customAllergyNote: stamped.customAllergyNote,
      foodPreferences: stamped.foodPreferences,
      accessibilityPreferences: stamped.accessibilityPreferences,
      customAccessibilityNote: stamped.customAccessibilityNote,
      shareDietaryWithAi: stamped.shareWithAiAssistant ? 'true' : 'false',
    },
    completedAt: new Date().toISOString(),
  };

  await saveActiveQuestionnaire(updatedQ, userId);
}

export function loadTripDietaryOverride(
  tripId?: string,
  userId?: string
): DietaryAccessibilityPreferences | null {
  if (!tripId) return null;
  if (typeof window === 'undefined') {
    return memoryTripFallback.get(getTripOverrideStorageKey(tripId, userId)) || null;
  }
  try {
    const raw = window.localStorage.getItem(getTripOverrideStorageKey(tripId, userId));
    if (!raw) return null;
    return JSON.parse(raw) as DietaryAccessibilityPreferences;
  } catch {
    return null;
  }
}

export function saveTripDietaryOverride(
  tripId: string,
  prefs: DietaryAccessibilityPreferences | null,
  userId?: string
): void {
  if (!tripId) return;
  const key = getTripOverrideStorageKey(tripId, userId);
  if (typeof window === 'undefined') {
    if (!prefs) memoryTripFallback.delete(key);
    else memoryTripFallback.set(key, { ...prefs, updatedAt: new Date().toISOString() });
    return;
  }
  try {
    if (!prefs) {
      window.localStorage.removeItem(key);
    } else {
      window.localStorage.setItem(
        key,
        JSON.stringify({ ...prefs, updatedAt: new Date().toISOString() })
      );
    }
  } catch {
    // ignore storage quota
  }
}

export function getEffectiveDietaryAccessibility(
  tripId?: string,
  userId?: string
): { prefs: DietaryAccessibilityPreferences; isTripOverride: boolean } {
  const override = loadTripDietaryOverride(tripId, userId);
  if (override) {
    return { prefs: override, isTripOverride: true };
  }
  return { prefs: loadProfileDietaryAccessibility(userId), isTripOverride: false };
}

/**
 * Checks whether a destination / accommodation / food description satisfies
 * the user's accessibility & dietary filters where metadata is available.
 */
export function matchesAccessibilityAndDietaryText(
  text: string,
  prefs: DietaryAccessibilityPreferences
): boolean {
  const lower = (text || '').toLowerCase();
  if (!lower) return true;
  if (
    prefs.accessibilityPreferences.includes('Wheelchair access') ||
    prefs.accessibilityPreferences.includes('Step-free access')
  ) {
    if (lower.includes('steep climb') || lower.includes('1000+ steps') || lower.includes('no wheelchair')) {
      return false;
    }
  }
  return true;
}
