import { describe, expect, it } from 'vitest';
import {
  listPublicItineraries,
  PublicItinerarySnapshot,
} from '@/lib/community/trip-integration-service';

describe('Phase 8: Trip Planner Integration', () => {
  it('returns an array for listPublicItineraries in non-browser environment', () => {
    const items: PublicItinerarySnapshot[] = listPublicItineraries();
    expect(Array.isArray(items)).toBe(true);
  });
});
