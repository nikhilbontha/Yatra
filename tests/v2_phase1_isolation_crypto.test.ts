import { describe, it, expect, beforeEach } from 'vitest';
import {
  deriveEncryptionKey,
  encryptJson,
  decryptJson,
  encryptString,
  decryptString,
  generateSaltBase64,
  hashPasswordForAuth,
} from '@/lib/crypto';
import {
  DEFAULT_USER_ID,
  filterTripScopedRecordsForUser,
  getActiveUserId,
  getTripsForUser,
  scopeStorageKey,
  setActiveUserId,
  stampUserOnTrip,
} from '@/lib/user-isolation';

describe('NIKDHARA 2.0 — Phase 1: E2E Encryption & 20-User Isolation', () => {
  beforeEach(() => {
    setActiveUserId(DEFAULT_USER_ID);
  });

  it('1. AES-256-GCM + PBKDF2 encrypts and decrypts memories/trips and rejects wrong keys', async () => {
    const salt = generateSaltBase64();
    const aliceKey = await deriveEncryptionKey('AliceStrongPass!2026', salt);
    const eveKey = await deriveEncryptionKey('WrongPass!9999', salt);

    const secretMemory = {
      title: 'Rameswaram Sunrise',
      content: 'Private family darshan notes',
      mediaDataUrl: 'data:image/jpeg;base64,/9j/4AAQ',
    };

    const encrypted = await encryptJson(secretMemory, aliceKey);
    expect(encrypted.version).toBe(1);
    expect(encrypted.ciphertext).not.toContain('Rameswaram');
    expect(encrypted.ciphertext).not.toContain('Private family');

    const decrypted = await decryptJson<typeof secretMemory>(encrypted, aliceKey);
    expect(decrypted).toEqual(secretMemory);

    await expect(decryptJson(encrypted, eveKey)).rejects.toThrow();

    const textPayload = await encryptString('₹12,500 budget', aliceKey);
    expect(await decryptString(textPayload, aliceKey)).toBe('₹12,500 budget');
    await expect(decryptString(textPayload, eveKey)).rejects.toThrow();
  });

  it('2. PBKDF2 password hashing is deterministic per salt and unique across users', async () => {
    const saltA = generateSaltBase64();
    const saltB = generateSaltBase64();
    const hash1 = await hashPasswordForAuth('MyPass123!', saltA);
    const hash2 = await hashPasswordForAuth('MyPass123!', saltA);
    const hash3 = await hashPasswordForAuth('MyPass123!', saltB);
    expect(hash1).toBe(hash2);
    expect(hash1).not.toBe(hash3);
  });

  it('3. Strict 20-user isolation: zero cross-user leakage for trips, notes, and storage keys', () => {
    const users = Array.from({ length: 20 }, (_, i) => `user-${String(i + 1).padStart(2, '0')}`);

    const allTrips = users.map((uid, idx) =>
      stampUserOnTrip(
        {
          id: `trip-${uid}`,
          title: `Trip for ${uid}`,
          destination: `City ${idx + 1}`,
          isActive: true,
        },
        uid
      )
    );

    const allNotes = users.map((uid) => ({
      id: `note-${uid}`,
      tripId: `trip-${uid}`,
      title: `Secret Memory of ${uid}`,
    }));

    for (const uid of users) {
      setActiveUserId(uid);
      expect(getActiveUserId()).toBe(uid);

      const userTrips = getTripsForUser(allTrips);
      expect(userTrips).toHaveLength(1);
      expect(userTrips[0].id).toBe(`trip-${uid}`);

      const allowedIds = new Set(userTrips.map((t) => t.id));
      const userNotes = filterTripScopedRecordsForUser(allNotes, allowedIds);
      expect(userNotes).toHaveLength(1);
      expect(userNotes[0].title).toBe(`Secret Memory of ${uid}`);

      // Verify other 19 users' records are completely absent
      const leaked = userNotes.filter((n) => n.tripId !== `trip-${uid}`);
      expect(leaked).toHaveLength(0);

      // Verify scoped storage keys are unique per user
      expect(scopeStorageKey('yatra_active_trip_id')).toBe(`nikdhara_u_${uid}_yatra_active_trip_id`);
    }

    // Backwards compatibility for v1.0 default-user
    setActiveUserId(DEFAULT_USER_ID);
    expect(scopeStorageKey('yatra_active_trip_id')).toBe('yatra_active_trip_id');
  });
});
