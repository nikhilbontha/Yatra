import { describe, it, expect, beforeEach, vi } from 'vitest';

const createStorageShim = () => {
  const store = new Map<string, string>();
  return {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => {
      store.set(k, String(v));
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    clear: () => {
      store.clear();
    },
    key: (i: number) => Array.from(store.keys())[i] ?? null,
    get length() {
      return store.size;
    },
  };
};

if (typeof (globalThis as any).window === 'undefined') {
  (globalThis as any).window = globalThis;
}
if (typeof (globalThis as any).localStorage === 'undefined') {
  (globalThis as any).localStorage = createStorageShim();
}
if (typeof (globalThis as any).sessionStorage === 'undefined') {
  (globalThis as any).sessionStorage = createStorageShim();
}
if (typeof (globalThis as any).dispatchEvent !== 'function') {
  (globalThis as any).dispatchEvent = () => true;
}
if (typeof (globalThis as any).Event === 'undefined') {
  (globalThis as any).Event = class Event {
    type: string;
    constructor(type: string) {
      this.type = type;
    }
  };
}
import {
  DEFAULT_USER_ID,
  getActiveUserId,
  getTripsForUser,
  migrateLegacyLocalStorageForUser,
  scopeStorageKey,
  setActiveUserId,
} from '@/lib/user-isolation';
import { signOutUser, syncSessionFromSupabaseUser } from '@/lib/auth';
import { pullLocalServerUpdates, pushLocalChangeToServer } from '@/lib/local-sync';

describe('Phase A — Account Isolation, Legacy Key Migration & Safe Local-Sync Gate', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    setActiveUserId(DEFAULT_USER_ID);
    vi.restoreAllMocks();
  });

  it('migrates legacy unscoped keys only to the matching owner and blocks Account B from inheriting Account A data', () => {
    const userA = '11111111-1111-4111-8111-11111111111a';
    const userB = '22222222-2222-4222-8222-22222222222b';
    const tripAId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

    localStorage.setItem(
      'yatra_persisted_trip',
      JSON.stringify({ id: tripAId, title: 'Tirupati', userId: userA })
    );
    localStorage.setItem('yatra_active_trip_id', tripAId);
    localStorage.setItem(
      'yatra_trip_statuses',
      JSON.stringify({ [tripAId]: { status: 'completed', updatedAt: '2026-12-01T00:00:00Z' } })
    );

    // Account A signs in with ownedTripIds containing tripAId -> legacy keys migrate to A's scoped keys
    const resA = migrateLegacyLocalStorageForUser(userA, new Set([tripAId]));
    expect(resA.migratedKeys).toContain('yatra_persisted_trip');
    expect(resA.migratedKeys).toContain('yatra_active_trip_id');
    expect(localStorage.getItem(scopeStorageKey('yatra_active_trip_id', userA))).toBe(tripAId);

    // Account B signs in on the same device -> must NOT inherit Account A's legacy keys
    const resB = migrateLegacyLocalStorageForUser(userB, new Set());
    expect(resB.migratedKeys).toEqual([]);
    expect(localStorage.getItem(scopeStorageKey('yatra_active_trip_id', userB))).toBeNull();
    expect(localStorage.getItem(scopeStorageKey('yatra_persisted_trip', userB))).toBeNull();
    expect(localStorage.getItem(scopeStorageKey('yatra_trip_statuses', userB))).toBeNull();
  });

  it('isolates trips and clears profile display keys on signOutUser while preserving user-scoped keys', async () => {
    const userA = '11111111-1111-4111-8111-11111111111a';
    const userB = '22222222-2222-4222-8222-22222222222b';

    syncSessionFromSupabaseUser({
      id: userA,
      email: 'usera@example.com',
      user_metadata: { full_name: 'User A' },
    });
    localStorage.setItem('yatra_user_bio', 'User A Bio');
    localStorage.setItem(scopeStorageKey('yatra_active_trip_id', userA), 'trip-a');

    expect(getActiveUserId()).toBe(userA);
    expect(localStorage.getItem('yatra_user_name')).toBe('User A');

    await signOutUser();

    expect(getActiveUserId()).toBe(DEFAULT_USER_ID);
    expect(localStorage.getItem('yatra_user_name')).toBeNull();
    expect(localStorage.getItem('yatra_user_bio')).toBeNull();
    expect(localStorage.getItem('yatra_user_email')).toBeNull();
    // User A's scoped trip pointer remains intact for when User A signs back in
    expect(localStorage.getItem(scopeStorageKey('yatra_active_trip_id', userA))).toBe('trip-a');

    // User B signs in and only sees User B's trips
    syncSessionFromSupabaseUser({
      id: userB,
      email: 'userb@example.com',
      user_metadata: { full_name: 'User B' },
    });
    const allTrips = [
      { id: 'trip-a', userId: userA, title: 'A Trip' },
      { id: 'trip-b', userId: userB, title: 'B Trip' },
    ];
    expect(getTripsForUser(allTrips, userB).map((t) => t.id)).toEqual(['trip-b']);
  });

  it('disables /api/sync local-sync side-channel when signed into an authenticated Supabase account', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status: 200 }));
    setActiveUserId('11111111-1111-4111-8111-11111111111a');

    await pushLocalChangeToServer('trip-1', 'trip', 'update', { id: 'trip-1', title: 'Cloud' });
    const pullRes = await pullLocalServerUpdates('trip-1');

    expect(pullRes.updated).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
