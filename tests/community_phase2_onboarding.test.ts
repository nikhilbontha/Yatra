import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getCommunityProfile,
  normalizeUsername,
  upsertCommunityProfile,
  validateMinimumAge,
  validateUsernameFormat,
} from '@/lib/community/profile-service';

describe('Phase 2: Login & Traveller Onboarding Validation', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal('window', {});
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, String(v)),
    });
  });

  it('normalizes and validates unique username formats', () => {
    expect(normalizeUsername('Nikhil Bontha!@')).toBe('nikhilbontha');
    expect(validateUsernameFormat('ab')).toBeTruthy();
    expect(validateUsernameFormat('nikhil..yatra')).toBeTruthy();
    expect(validateUsernameFormat('nikhil.yatra_26')).toBeNull();
  });

  it('enforces minimum age of 13 years', () => {
    const tooYoung = new Date();
    tooYoung.setUTCFullYear(tooYoung.getUTCFullYear() - 10);
    expect(validateMinimumAge(tooYoung.toISOString().slice(0, 10), 13).valid).toBe(false);

    expect(validateMinimumAge('1998-05-15', 13).valid).toBe(true);
  });

  it('persists and loads community profile cleanly scoped by userId', async () => {
    const uid = 'user-phase2-test';
    await upsertCommunityProfile({
      userId: uid,
      username: 'nikhil.yatra',
      displayName: 'Nikhil Bontha',
      bio: 'Exploring Bharat',
      homeCity: 'Hyderabad',
      dob: '1998-05-15',
      languages: ['en', 'hi'],
      travelStyle: ['Pilgrimage', 'Trekking'],
      budgetRange: 'Balanced',
      wishlistPlaces: [],
      visitedPlaces: [],
      isPrivate: false,
      isVerified: false,
      isProfessional: false,
    });

    const loaded = await getCommunityProfile(uid);
    expect(loaded?.username).toBe('nikhil.yatra');
    expect(loaded?.languages).toEqual(['en', 'hi']);
    expect(loaded?.travelStyle).toEqual(['Pilgrimage', 'Trekking']);
  });
});
