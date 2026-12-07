import { describe, it, expect, vi } from 'vitest';
import {
  VAULT_QUOTA_BYTES,
  compactCompletedTripNotes,
  decryptTripVault,
  getVaultQuotaStatus,
  packAndEncryptTripVault,
  uploadEncryptedVaultToGoogleDrive,
} from '@/lib/gdrive-vault';
import { deriveEncryptionKey, generateSaltBase64 } from '@/lib/crypto';
import { TAMIL_NADU_2026_TRIP, TAMIL_NADU_2026_ITINERARY_DAYS } from '@/lib/tamil-nadu-2026-seed';

describe('NIKDHARA 2.0 — Phase 4: User-Owned 15 GB Gmail/Drive Encrypted Vault', () => {
  it('1. encrypts full trip + itinerary + budget + memories bundle with E2EE and rejects wrong key', async () => {
    const salt = generateSaltBase64();
    const ownerKey = await deriveEncryptionKey('OwnerVaultPass!2026', salt);
    const attackerKey = await deriveEncryptionKey('HackerAttempt!123', salt);

    const encrypted = await packAndEncryptTripVault(
      {
        schemaVersion: 2,
        userId: 'u_owner_1',
        vaultGmail: 'nikhil202nikdhara@gmail.com',
        exportedAt: '2026-12-04T10:35:00Z',
        trip: TAMIL_NADU_2026_TRIP,
        days: TAMIL_NADU_2026_ITINERARY_DAYS,
        expenses: [],
        notes: [],
      },
      ownerKey
    );

    expect(encrypted.ciphertext).not.toContain('Tamil Nadu');
    expect(encrypted.ciphertext).not.toContain('nikhil202nikdhara');

    const decrypted = await decryptTripVault(encrypted, ownerKey);
    expect(decrypted.trip.title).toBe(TAMIL_NADU_2026_TRIP.title);
    expect(decrypted.vaultGmail).toBe('nikhil202nikdhara@gmail.com');

    await expect(decryptTripVault(encrypted, attackerKey)).rejects.toThrow();
  });

  it('2. calculates 15 GB quota status and compacts completed trip media', () => {
    const quota = getVaultQuotaStatus(13 * 1024 * 1024 * 1024, VAULT_QUOTA_BYTES);
    expect(quota.percentUsed).toBeGreaterThan(85);
    expect(quota.isNearLimit).toBe(true);

    const heavyDataUrl = 'data:image/jpeg;base64,' + 'A'.repeat(200_000);
    const thumbUrl = 'data:image/jpeg;base64,' + 'B'.repeat(10_000);
    const { compacted, bytesSaved } = compactCompletedTripNotes([
      {
        id: 'n1',
        tripId: TAMIL_NADU_2026_TRIP.id,
        title: 'Temple Photo',
        content: '',
        category: 'Reflection',
        mediaDataUrl: heavyDataUrl,
        thumbnailUrl: thumbUrl,
        originalMediaUrl: '/api/media?id=n1',
        createdAt: '2026-12-01T00:00:00Z',
        updatedAt: '2026-12-01T00:00:00Z',
      },
    ]);

    expect(bytesSaved).toBeGreaterThan(150_000);
    expect(compacted[0].mediaDataUrl).toBe(thumbUrl);
  });

  it('3. uploads encrypted .nikdhara.enc payload to Google Drive appDataFolder', async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({ id: 'drive-file-123', name: 'tn-trip.nikdhara.enc' }),
    })) as any;
    vi.stubGlobal('fetch', fetchMock);

    const salt = generateSaltBase64();
    const key = await deriveEncryptionKey('DrivePass!2026', salt);
    const enc = await packAndEncryptTripVault(
      {
        schemaVersion: 2,
        userId: 'u_1',
        exportedAt: '2026-12-04T00:00:00Z',
        trip: TAMIL_NADU_2026_TRIP,
        days: [],
        expenses: [],
        notes: [],
      },
      key
    );

    const res = await uploadEncryptedVaultToGoogleDrive({
      accessToken: 'ya29.mock-token',
      fileName: 'tn-trip',
      encryptedPayload: enc,
    });
    expect(res.id).toBe('drive-file-123');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });
});
