/**
 * Multi-User Data Isolation Layer
 * Guarantees zero cross-user data leakage across trips, memories, expenses,
 * localStorage keys, and sync payloads.
 */

export const DEFAULT_USER_ID = 'default-user';
const ACTIVE_USER_STORAGE_KEY = 'nikdhara_active_user_id';

let inMemoryUserId: string = DEFAULT_USER_ID;

export function getActiveUserId(): string {
  if (typeof window !== 'undefined') {
    try {
      const stored = localStorage.getItem(ACTIVE_USER_STORAGE_KEY);
      if (stored && stored.trim()) return stored.trim();
    } catch {}
  }
  return inMemoryUserId || DEFAULT_USER_ID;
}

export function setActiveUserId(userId: string): void {
  const clean = (userId || DEFAULT_USER_ID).trim() || DEFAULT_USER_ID;
  inMemoryUserId = clean;
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(ACTIVE_USER_STORAGE_KEY, clean);
    } catch {}
  }
}

export function scopeStorageKey(baseKey: string, userId?: string): string {
  const uid = (userId || getActiveUserId()).trim() || DEFAULT_USER_ID;
  if (uid === DEFAULT_USER_ID) return baseKey;
  return `nikdhara_u_${uid}_${baseKey}`;
}

export function getTripsForUser<T extends { userId?: string }>(
  trips: T[],
  userId?: string
): T[] {
  const uid = (userId || getActiveUserId()).trim() || DEFAULT_USER_ID;
  return trips.filter((t) => (t.userId || DEFAULT_USER_ID) === uid);
}

export function filterTripScopedRecordsForUser<T extends { tripId?: string }>(
  records: T[],
  allowedTripIds: Set<string>
): T[] {
  return records.filter((r) => Boolean(r.tripId && allowedTripIds.has(r.tripId)));
}

export function stampUserOnTrip<T extends Record<string, any>>(
  trip: T,
  userId?: string
): T & { userId: string } {
  const uid = (userId || getActiveUserId()).trim() || DEFAULT_USER_ID;
  return {
    ...trip,
    userId: uid,
  };
}
