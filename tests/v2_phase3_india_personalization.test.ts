import { describe, it, expect } from 'vitest';
import { INDIA_REGION_THEMES, getPersonalizedTheme, getPersonalizedCoverForTrip } from '@/lib/india-themes';
import { IndiaRegionInterest } from '@/lib/auth';

describe('NIKDHARA 2.0 — Phase 3: All-India Dynamic Interest Personalization', () => {
  it('1. provides complete Indian region themes across temples, mountains, beaches, deserts, wildlife, heritage, cities, and adventure', () => {
    const regions: IndiaRegionInterest[] = [
      'temples',
      'mountains',
      'beaches',
      'deserts',
      'wildlife',
      'heritage',
      'cities',
      'adventure',
    ];
    for (const r of regions) {
      const theme = INDIA_REGION_THEMES[r];
      expect(theme.id).toBe(r);
      expect(theme.heroCover).toMatch(/^\/images\/covers\/india-/);
      expect(theme.topDestinations.length).toBeGreaterThanOrEqual(4);
      expect(theme.starterTripTitle.length).toBeGreaterThan(5);
    }
  });

  it('2. dynamically switches hero cover and destinations per user questionnaire', () => {
    const beachTheme = getPersonalizedTheme({
      interests: ['beaches'],
      primaryRegion: 'beaches',
      travelStyle: 'Friends',
      budgetTier: 'Balanced',
      pace: 'Relaxed',
      completedAt: '2026-12-04T00:00:00Z',
    });
    expect(beachTheme.label).toContain('Beaches');
    expect(beachTheme.heroCover).toBe('/images/covers/india-beaches.jpg');
    expect(getPersonalizedCoverForTrip('', {
      interests: ['mountains'],
      primaryRegion: 'mountains',
      travelStyle: 'Solo',
      budgetTier: 'Budget',
      pace: 'Fast-Paced',
      completedAt: '2026-12-04T00:00:00Z',
    })).toBe('/images/covers/india-himalayas.jpg');
  });
});
