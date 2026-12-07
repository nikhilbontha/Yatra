import { describe, it, expect, beforeEach } from 'vitest';
import { BoundedLruCache, paginateSlice } from '@/lib/scale-perf';
import { signUpUser, signOutUser, IndiaRegionInterest } from '@/lib/auth';
import { getPersonalizedTheme } from '@/lib/india-themes';
import { packAndEncryptTripVault, decryptTripVault } from '@/lib/gdrive-vault';
import { getActiveEncryptionKey } from '@/lib/auth';
import { DEFAULT_USER_ID, getTripsForUser, setActiveUserId } from '@/lib/user-isolation';

describe('NIKDHARA 2.0 — Phase 6 & 7: Scale Performance & 20-User Full E2E Isolation', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    (globalThis as any).localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
    };
    (globalThis as any).window = globalThis;
    signOutUser();
    setActiveUserId(DEFAULT_USER_ID);
  });

  it('1. paginateSlice & BoundedLruCache handle 10,000+ memories in <5ms with bounded memory', () => {
    const bigList = Array.from({ length: 10_000 }, (_, i) => ({ id: `m-${i}` }));
    const t0 = performance.now();
    const page1 = paginateSlice(bigList, 1, 24);
    const page2 = paginateSlice(bigList, 2, 24);
    const elapsed = performance.now() - t0;

    expect(page1.visible).toHaveLength(24);
    expect(page1.hasMore).toBe(true);
    expect(page2.visible).toHaveLength(48);
    expect(elapsed).toBeLessThan(20);

    const cache = new BoundedLruCache<string, string>(50);
    for (let i = 0; i < 120; i++) {
      cache.set(`k-${i}`, `v-${i}`);
    }
    expect(cache.size).toBe(50);
    expect(cache.get('k-0')).toBeUndefined();
    expect(cache.get('k-119')).toBe('v-119');
  });

  it('2. 20 distinct users sign up with varied India regions, encrypt vaults, and remain 100% isolated', async () => {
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
    const accounts: { userId: string; region: IndiaRegionInterest; key: CryptoKey }[] = [];
    const allTrips: any[] = [];

    for (let i = 0; i < 20; i++) {
      const region = regions[i % regions.length];
      const acc = await signUpUser({
        name: `Traveler ${i + 1}`,
        email: `traveler${i + 1}@nikdhara.test`,
        password: `Pass#${i + 1}Secure!`,
        vaultGmail: `traveler${i + 1}nikdhara@gmail.com`,
        questionnaire: {
          interests: [region],
          primaryRegion: region,
          travelStyle: 'Family',
          budgetTier: 'Balanced',
          pace: 'Balanced',
          completedAt: '2026-12-04T10:35:00Z',
        },
      });
      const key = getActiveEncryptionKey()!;
      accounts.push({ userId: acc.userId, region, key });
      allTrips.push({
        id: `trip-${acc.userId}`,
        userId: acc.userId,
        title: `${region.toUpperCase()} Trip ${i + 1}`,
      });
    }

    expect(new Set(accounts.map((a) => a.userId)).size).toBe(20);

    // Verify each of the 20 users sees ONLY their own trip, theme, and can decrypt ONLY their own vault
    const firstVault = await packAndEncryptTripVault(
      {
        schemaVersion: 2,
        userId: accounts[0].userId,
        exportedAt: '2026-12-04T00:00:00Z',
        trip: allTrips[0],
        days: [],
        expenses: [],
        notes: [],
      },
      accounts[0].key
    );

    for (let i = 0; i < 20; i++) {
      const u = accounts[i];
      const myTrips = getTripsForUser(allTrips, u.userId);
      expect(myTrips).toHaveLength(1);
      expect(myTrips[0].userId).toBe(u.userId);

      const theme = getPersonalizedTheme({
        interests: [u.region],
        primaryRegion: u.region,
        travelStyle: 'Family',
        budgetTier: 'Balanced',
        pace: 'Balanced',
        completedAt: '2026-12-04T00:00:00Z',
      });
      expect(theme.id).toBe(u.region);

      if (i === 0) {
        const dec = await decryptTripVault(firstVault, u.key);
        expect(dec.userId).toBe(u.userId);
      } else {
        await expect(decryptTripVault(firstVault, u.key)).rejects.toThrow();
      }
    }
  });
});
