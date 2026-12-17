import { describe, expect, it } from 'vitest';
import { isAdultDob } from '@/lib/community/groups-qa-service';

describe('Phase 9: Travel Groups & 18+ Travel Buddy rules', () => {
  it('verifies adult DOB (>= 18 years) before enabling Travel Buddy opt-in', () => {
    const refNow = Date.parse('2026-12-17T00:00:00Z');
    expect(isAdultDob('2000-01-01', refNow)).toBe(true);
    expect(isAdultDob('2012-06-15', refNow)).toBe(false);
    expect(isAdultDob('', refNow)).toBe(false);
  });
});
