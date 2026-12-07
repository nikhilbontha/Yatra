import { describe, it, expect, vi, afterEach } from 'vitest';
import crypto from 'crypto';
import {
  buildStandardNikdharaFolderSegments,
  clearDriveSessionForUser,
  decryptServerTokens,
  downloadFileFromGoogleDrive,
  encryptServerTokens,
  generatePkcePair,
  readDriveSessionForUser,
  uploadBufferToGoogleDrive,
  verifyOAuthState,
  writeDriveSessionForUser,
} from '@/lib/gdrive-server';
import {
  packVersionedEncryptedVault,
  runIdempotentDriveMigration,
  unpackVersionedEncryptedVault,
} from '@/lib/gdrive-vault';
import { Trip } from '@/types/trip';

describe('Phase I: Production Google Drive Security, Multi-User Isolation & Vault Tests', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('generates valid S256 PKCE pairs and timing-safe OAuth CSRF state validation', () => {
    const { codeVerifier, codeChallenge } = generatePkcePair();
    expect(codeVerifier.length).toBeGreaterThanOrEqual(40);
    const expectedChallenge = crypto
      .createHash('sha256')
      .update(codeVerifier)
      .digest('base64url');
    expect(codeChallenge).toBe(expectedChallenge);
    expect(verifyOAuthState('abc123', 'abc123')).toBe(true);
    expect(verifyOAuthState('abc123', 'abc124')).toBe(false);
  });

  it('encrypts OAuth tokens at rest with AES-256-GCM and rejects tampered ciphertext', () => {
    const sealed = encryptServerTokens({
      accessToken: 'ya29.test-access-token',
      refreshToken: '1//test-refresh-token',
    });
    expect(sealed.ciphertext).not.toContain('ya29.test-access-token');
    expect(sealed.ciphertext).not.toContain('1//test-refresh-token');

    const unsealed = decryptServerTokens(sealed);
    expect(unsealed.accessToken).toBe('ya29.test-access-token');
    expect(unsealed.refreshToken).toBe('1//test-refresh-token');

    expect(() =>
      decryptServerTokens({
        ...sealed,
        authTag: Buffer.from('0000000000000000').toString('base64'),
      })
    ).toThrow();
  });

  it('enforces strict per-user isolation for stored Drive sessions', async () => {
    const userA = `test-user-a-${Date.now()}`;
    const userB = `test-user-b-${Date.now()}`;

    await writeDriveSessionForUser({
      userId: userA,
      email: 'usera@example.com',
      accessToken: 'token-a',
      refreshToken: 'refresh-a',
      expiresAt: Date.now() + 3600_000,
      scope: 'drive.file',
      connectedAt: new Date().toISOString(),
    });
    await writeDriveSessionForUser({
      userId: userB,
      email: 'userb@example.com',
      accessToken: 'token-b',
      refreshToken: 'refresh-b',
      expiresAt: Date.now() + 3600_000,
      scope: 'drive.file',
      connectedAt: new Date().toISOString(),
    });

    const loadedA = await readDriveSessionForUser(userA);
    const loadedB = await readDriveSessionForUser(userB);
    expect(loadedA?.email).toBe('usera@example.com');
    expect(loadedA?.accessToken).toBe('token-a');
    expect(loadedB?.email).toBe('userb@example.com');
    expect(loadedB?.accessToken).toBe('token-b');

    await clearDriveSessionForUser(userA);
    expect(await readDriveSessionForUser(userA)).toBeNull();
    expect((await readDriveSessionForUser(userB))?.email).toBe('userb@example.com');

    await clearDriveSessionForUser(userB);
  });

  it('builds standardized NIKDHARA My Drive folder hierarchy paths', () => {
    expect(
      buildStandardNikdharaFolderSegments({
        category: 'photo',
        tripName: 'Kashi Yatra',
        dayLabel: 'Day 01',
      })
    ).toEqual(['NIKDHARA', 'Memories', 'Kashi Yatra', 'Day 01', 'Photos']);

    expect(
      buildStandardNikdharaFolderSegments({
        category: 'video',
        tripName: 'Kashi Yatra',
        dayLabel: 'Day 02',
      })
    ).toEqual(['NIKDHARA', 'Memories', 'Kashi Yatra', 'Day 02', 'Videos']);

    expect(buildStandardNikdharaFolderSegments({ category: 'encrypted_vault' })).toEqual([
      'NIKDHARA',
      'Backups',
      'Encrypted Vaults',
    ]);
  });

  it('uses resumable upload when requested and verifies SHA-256 checksum on download', async () => {
    const payload = new Uint8Array(Buffer.from('resumable-video-bytes-sample'));
    const expectedSha = crypto.createHash('sha256').update(payload).digest('hex');

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      const decoded = decodeURIComponent(url);
      if (decoded.includes('application/vnd.google-apps.folder')) {
        return new Response(JSON.stringify({ files: [{ id: 'folder-1', name: 'NIKDHARA' }] }), { status: 200 });
      }
      if (url.includes('files?q=')) {
        return new Response(JSON.stringify({ files: [] }), { status: 200 });
      }
      if (url.includes('uploadType=resumable')) {
        return new Response(null, {
          status: 200,
          headers: { Location: 'https://upload.example.com/resumable/session-1' },
        });
      }
      if (url === 'https://upload.example.com/resumable/session-1') {
        return new Response(JSON.stringify({ id: 'drive-file-resumable-1' }), { status: 200 });
      }
      if (url.includes('drive/v3/files/drive-file-resumable-1?fields=')) {
        return new Response(
          JSON.stringify({
            id: 'drive-file-resumable-1',
            name: 'clip.mp4',
            mimeType: 'video/mp4',
            size: String(payload.byteLength),
            trashed: false,
            appProperties: { nikdharaSha256: expectedSha },
          }),
          { status: 200 }
        );
      }
      if (url.includes('alt=media')) {
        // Return corrupted bytes to test checksum rejection
        return new Response(Buffer.from('corrupted-bytes'), { status: 200 });
      }
      if (url.includes('drive/v3/files/drive-file-resumable-1')) {
        return new Response(
          JSON.stringify({
            id: 'drive-file-resumable-1',
            name: 'clip.mp4',
            mimeType: 'video/mp4',
            appProperties: { nikdharaSha256: expectedSha },
          }),
          { status: 200 }
        );
      }
      return new Response('{}', { status: 404 });
    });

    vi.stubGlobal('fetch', fetchMock);

    const uploaded = await uploadBufferToGoogleDrive({
      accessToken: 'tok',
      fileName: 'clip.mp4',
      mimeType: 'video/mp4',
      bytes: payload,
      folderSegments: ['NIKDHARA', 'Memories', 'Trip', 'Day 01', 'Videos'],
      userId: 'user-test',
      useResumable: true,
    });
    expect(uploaded.id).toBe('drive-file-resumable-1');
    expect(uploaded.sha256Checksum).toBe(expectedSha);

    await expect(downloadFileFromGoogleDrive('tok', 'drive-file-resumable-1')).rejects.toThrow(
      /checksum mismatch/i
    );
  });

  it('encrypts versioned vault with unique random salt and rejects wrong password', async () => {
    const trip: Trip = {
      id: 't-1',
      title: 'Rameswaram Pilgrimage',
      origin: 'Chennai',
      destination: 'Rameswaram',
      startDate: '2026-06-01',
      endDate: '2026-06-05',
      totalBudget: 25000,
      emergencyReserve: 3000,
      openingCash: 5000,
      isActive: true,
      createdAt: '2026-05-01T00:00:00Z',
      updatedAt: '2026-05-01T00:00:00Z',
    };

    const env1 = await packVersionedEncryptedVault(
      {
        schemaVersion: 2,
        userId: 'u1',
        exportedAt: '2026-05-10T00:00:00Z',
        trip,
        days: [],
        expenses: [],
        notes: [],
      },
      'StrongPass#2026'
    );
    const env2 = await packVersionedEncryptedVault(
      {
        schemaVersion: 2,
        userId: 'u1',
        exportedAt: '2026-05-10T00:00:00Z',
        trip,
        days: [],
        expenses: [],
        notes: [],
      },
      'StrongPass#2026'
    );

    expect(env1.schema).toBe('nikdhara-vault-v2');
    expect(env1.salt).not.toBe(env2.salt);

    const decoded = await unpackVersionedEncryptedVault(env1, 'StrongPass#2026');
    expect(decoded.trip.title).toBe('Rameswaram Pilgrimage');

    await expect(unpackVersionedEncryptedVault(env1, 'WrongPassword')).rejects.toThrow();
  });

  it('supports pausing mid-queue without marking unuploaded items as uploaded', async () => {
    let count = 0;
    const result = await runIdempotentDriveMigration({
      tripName: 'Test Trip',
      concurrency: 1,
      shouldPause: () => count >= 1,
      items: [
        {
          id: '1',
          filename: 'a.jpg',
          sizeBytes: 100,
          mimeType: 'image/jpeg',
          sha256: 's1',
          isDuplicate: false,
          attempts: 0,
          status: 'pending',
        },
        {
          id: '2',
          filename: 'b.jpg',
          sizeBytes: 100,
          mimeType: 'image/jpeg',
          sha256: 's2',
          isDuplicate: false,
          attempts: 0,
          status: 'pending',
        },
      ],
      uploader: async () => {
        count += 1;
        return { id: `df-${count}`, folderPath: 'NIKDHARA/Memories/Test Trip/Day 01/Photos' };
      },
    });
    expect(result[0].status).toBe('uploaded');
    expect(result[1].status).toBe('pending');
  });

  it('builds server OAuth URL with PKCE S256 and supports account switching without storing tokens in localStorage', async () => {
    const { buildGoogleOAuthUrl, generatePkcePair } = await import('@/lib/gdrive-server');
    const prevId = process.env.GOOGLE_CLIENT_ID;
    const prevSecret = process.env.GOOGLE_CLIENT_SECRET;
    process.env.GOOGLE_CLIENT_ID = 'owner-server-client-id.apps.googleusercontent.com';
    process.env.GOOGLE_CLIENT_SECRET = 'owner-server-secret';
    try {
      const { codeChallenge } = generatePkcePair();
      const urlDefault = new URL(buildGoogleOAuthUrl('state-1', codeChallenge, false));
      expect(urlDefault.searchParams.get('code_challenge_method')).toBe('S256');
      expect(urlDefault.searchParams.get('prompt')).toBe('consent');
      expect(urlDefault.searchParams.get('scope')).toContain('drive.file');

      const urlSwitch = new URL(buildGoogleOAuthUrl('state-2', codeChallenge, true));
      expect(urlSwitch.searchParams.get('prompt')).toBe('select_account consent');
    } finally {
      process.env.GOOGLE_CLIENT_ID = prevId;
      process.env.GOOGLE_CLIENT_SECRET = prevSecret;
    }
  });
});
