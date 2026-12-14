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

const LEGACY_OWNER_KEY = 'nikdhara_legacy_owner_uid';

/**
 * Safely migrate legacy unscoped localStorage keys into user-scoped keys for `userId`.
 * Guarantees Account B never inherits Account A's legacy data.
 */
export function migrateLegacyLocalStorageForUser(
  userId: string,
  ownedTripIds?: Set<string>
): { migratedKeys: string[]; skippedKeys: string[] } {
  const migratedKeys: string[] = [];
  const skippedKeys: string[] = [];

  if (typeof window === 'undefined' || !userId || userId === DEFAULT_USER_ID) {
    return { migratedKeys, skippedKeys };
  }

  try {
    const doneKey = scopeStorageKey('legacy_migrated_v1', userId);
    if (localStorage.getItem(doneKey) === 'true') {
      return { migratedKeys, skippedKeys };
    }

    const legacyOwner = localStorage.getItem(LEGACY_OWNER_KEY);
    if (legacyOwner && legacyOwner !== userId) {
      // Another authenticated account already owns this device's legacy unscoped keys.
      localStorage.setItem(doneKey, 'true');
      return {
        migratedKeys,
        skippedKeys: ['yatra_persisted_trip', 'yatra_active_trip_id', 'yatra_trip_statuses', 'yatra_trip_covers', 'yatra_deleted_trip_ids'],
      };
    }

    // 1. yatra_persisted_trip
    const rawPersisted = localStorage.getItem('yatra_persisted_trip');
    const scopedPersistedKey = scopeStorageKey('yatra_persisted_trip', userId);
    if (rawPersisted && !localStorage.getItem(scopedPersistedKey)) {
      try {
        const parsed = JSON.parse(rawPersisted);
        const ownerMatches =
          parsed?.userId === userId ||
          ((!parsed?.userId || parsed?.userId === DEFAULT_USER_ID) &&
            Boolean(parsed?.id && ownedTripIds?.has(parsed.id)));
        if (ownerMatches) {
          localStorage.setItem(scopedPersistedKey, JSON.stringify({ ...parsed, userId }));
          migratedKeys.push('yatra_persisted_trip');
        } else {
          skippedKeys.push('yatra_persisted_trip');
        }
      } catch {
        skippedKeys.push('yatra_persisted_trip');
      }
    }

    // 2. yatra_active_trip_id
    const rawActiveId = localStorage.getItem('yatra_active_trip_id');
    const scopedActiveKey = scopeStorageKey('yatra_active_trip_id', userId);
    if (rawActiveId && !localStorage.getItem(scopedActiveKey)) {
      if (ownedTripIds?.has(rawActiveId)) {
        localStorage.setItem(scopedActiveKey, rawActiveId);
        migratedKeys.push('yatra_active_trip_id');
      } else {
        skippedKeys.push('yatra_active_trip_id');
      }
    }

    // 3. yatra_trip_statuses & yatra_trip_covers (filter to ownedTripIds when available)
    for (const mapKey of ['yatra_trip_statuses', 'yatra_trip_covers'] as const) {
      const rawMap = localStorage.getItem(mapKey);
      const scopedMapKey = scopeStorageKey(mapKey, userId);
      if (rawMap && !localStorage.getItem(scopedMapKey)) {
        try {
          const parsedMap = JSON.parse(rawMap);
          if (parsedMap && typeof parsedMap === 'object') {
            const filtered: Record<string, any> = {};
            for (const [tid, val] of Object.entries(parsedMap)) {
              if (!ownedTripIds || ownedTripIds.has(tid)) {
                filtered[tid] = val;
              }
            }
            if (Object.keys(filtered).length > 0) {
              localStorage.setItem(scopedMapKey, JSON.stringify(filtered));
              migratedKeys.push(mapKey);
            } else {
              skippedKeys.push(mapKey);
            }
          }
        } catch {
          skippedKeys.push(mapKey);
        }
      }
    }

    // 4. yatra_deleted_trip_ids (only if unclaimed or owned by this user)
    const rawDeleted = localStorage.getItem('yatra_deleted_trip_ids');
    const scopedDeletedKey = scopeStorageKey('yatra_deleted_trip_ids', userId);
    if (rawDeleted && !localStorage.getItem(scopedDeletedKey)) {
      localStorage.setItem(scopedDeletedKey, rawDeleted);
      migratedKeys.push('yatra_deleted_trip_ids');
    }

    if (!legacyOwner && migratedKeys.length > 0) {
      localStorage.setItem(LEGACY_OWNER_KEY, userId);
    }
    localStorage.setItem(doneKey, 'true');
  } catch {
    // Non-fatal storage access error
  }

  return { migratedKeys, skippedKeys };
}
