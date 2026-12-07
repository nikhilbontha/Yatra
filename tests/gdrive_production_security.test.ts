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

describe('Phase A7: Hardened OAuth State, Persistence & Fail-Closed Production Tests', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('generates short 48-char opaque OAuth state and excludes JWTs or secrets from authUrl', async () => {
    const { buildGoogleOAuthUrl, generateOAuthState, generatePkcePair } = await import(
      '@/lib/gdrive-server'
    );
    const prevId = process.env.GOOGLE_CLIENT_ID;
    const prevSecret = process.env.GOOGLE_CLIENT_SECRET;
    process.env.GOOGLE_CLIENT_ID = 'owner-server-client-id.apps.googleusercontent.com';
    process.env.GOOGLE_CLIENT_SECRET = 'owner-server-secret';
    try {
      const state = generateOAuthState();
      expect(state).toMatch(/^[a-f0-9]{48}$/);
      const { codeChallenge } = generatePkcePair();
      const authUrl = buildGoogleOAuthUrl(
        state,
        codeChallenge,
        false,
        'https://nikdhara.vercel.app',
      );
      const parsed = new URL(authUrl);
      expect(parsed.searchParams.get('state')).toBe(state);
      expect(parsed.searchParams.get('redirect_uri')).toBe(
        'https://nikdhara.vercel.app/api/gdrive/callback',
      );
      expect(authUrl).not.toContain('eyJ');
      expect(authUrl).not.toContain('owner-server-secret');
    } finally {
      process.env.GOOGLE_CLIENT_ID = prevId;
      process.env.GOOGLE_CLIENT_SECRET = prevSecret;
    }
  });

  it('enforces single-use atomic consumption, cross-user binding, and 10-minute expiry for OAuth state', async () => {
    const {
      consumeOAuthStateAtomically,
      generateOAuthState,
      generatePkcePair,
      storeOAuthStateTransaction,
    } = await import('@/lib/gdrive-server');

    const { codeVerifier } = generatePkcePair();
    const stateA = generateOAuthState();
    await storeOAuthStateTransaction({
      state: stateA,
      userId: 'user-A',
      codeVerifier,
      platform: 'android',
      redirectUri: 'https://nikdhara.vercel.app/api/gdrive/callback',
    });

    // Cross-user attempt must be rejected without consuming or leaking
    const crossUserAttempt = await consumeOAuthStateAtomically(stateA, 'user-B');
    expect(crossUserAttempt).toBeNull();

    // Legitimate owner consumes atomically once
    const firstConsume = await consumeOAuthStateAtomically(stateA, 'user-A');
    expect(firstConsume).not.toBeNull();
    expect(firstConsume?.userId).toBe('user-A');
    expect(firstConsume?.codeVerifier).toBe(codeVerifier);
    expect(firstConsume?.platform).toBe('android');
    expect(firstConsume?.redirectUri).toBe('https://nikdhara.vercel.app/api/gdrive/callback');

    // Replay / duplicate callback must be rejected
    const replayAttempt = await consumeOAuthStateAtomically(stateA, 'user-A');
    expect(replayAttempt).toBeNull();

    // Unknown / tampered state must be rejected
    expect(await consumeOAuthStateAtomically('tampered_unknown_state_123456', 'user-A')).toBeNull();

    // Expired state must be rejected
    const expiredState = generateOAuthState();
    await storeOAuthStateTransaction({
      state: expiredState,
      userId: 'user-A',
      codeVerifier,
      platform: 'web',
      redirectUri: 'http://localhost:3000/api/gdrive/callback',
      ttlMs: -1000,
    });
    expect(await consumeOAuthStateAtomically(expiredState, 'user-A')).toBeNull();
  });

  it('rejects invalid PKCE / authorization code exchange errors from Google', async () => {
    const { exchangeCodeForTokens } = await import('@/lib/gdrive-server');
    const prevId = process.env.GOOGLE_CLIENT_ID;
    const prevSecret = process.env.GOOGLE_CLIENT_SECRET;
    process.env.GOOGLE_CLIENT_ID = 'owner-server-client-id.apps.googleusercontent.com';
    process.env.GOOGLE_CLIENT_SECRET = 'owner-server-secret';
    try {
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => ({
          ok: false,
          status: 400,
          text: async () => '{"error":"invalid_grant","error_description":"Invalid code_verifier"}',
        })),
      );
      await expect(
        exchangeCodeForTokens('bad-code', {
          codeVerifier: 'bad-verifier',
          redirectUri: 'https://nikdhara.vercel.app/api/gdrive/callback',
        }),
      ).rejects.toThrow(/Google token exchange failed \(400\)/);
    } finally {
      process.env.GOOGLE_CLIENT_ID = prevId;
      process.env.GOOGLE_CLIENT_SECRET = prevSecret;
    }
  });

  it('throws and clears stored session when refresh token is missing or Google revokes access (400/401)', async () => {
    const { getValidDriveAccessTokenForUser } = await import('@/lib/gdrive-server');
    const userNoRefresh = `test-no-refresh-${Date.now()}`;
    await writeDriveSessionForUser({
      userId: userNoRefresh,
      email: 'norefresh@example.com',
      accessToken: 'expired-access',
      refreshToken: '',
      expiresAt: Date.now() - 60_000,
      scope: 'drive.file',
      connectedAt: new Date(Date.now() - 120_000).toISOString(),
    });
    await expect(getValidDriveAccessTokenForUser(userNoRefresh)).rejects.toThrow(
      /no refresh token is available/i,
    );
    expect(await readDriveSessionForUser(userNoRefresh)).toBeNull();

    const userRevoked = `test-revoked-${Date.now()}`;
    const prevId = process.env.GOOGLE_CLIENT_ID;
    const prevSecret = process.env.GOOGLE_CLIENT_SECRET;
    process.env.GOOGLE_CLIENT_ID = 'owner-server-client-id.apps.googleusercontent.com';
    process.env.GOOGLE_CLIENT_SECRET = 'owner-server-secret';
    try {
      await writeDriveSessionForUser({
        userId: userRevoked,
        email: 'revoked@example.com',
        accessToken: 'expired-access',
        refreshToken: '1//revoked-refresh-token',
        expiresAt: Date.now() - 60_000,
        scope: 'drive.file',
        connectedAt: new Date(Date.now() - 120_000).toISOString(),
      });
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => ({
          ok: false,
          status: 400,
          text: async () => '{"error":"invalid_grant","error_description":"Token has been expired or revoked."}',
        })),
      );
      await expect(getValidDriveAccessTokenForUser(userRevoked)).rejects.toThrow(
        /Failed to refresh Google Drive token \(400\)/,
      );
      expect(await readDriveSessionForUser(userRevoked)).toBeNull();
    } finally {
      process.env.GOOGLE_CLIENT_ID = prevId;
      process.env.GOOGLE_CLIENT_SECRET = prevSecret;
      await clearDriveSessionForUser(userRevoked);
    }
  });

  it('fails closed in production when Supabase admin persistence or encryption key is unavailable (no /tmp fallback)', async () => {
    const {
      getGoogleOAuthConfig,
      storeOAuthStateTransaction,
      generateOAuthState,
    } = await import('@/lib/gdrive-server');
    const env = process.env as Record<string, string | undefined>;
    const prevNodeEnv = env.NODE_ENV;
    const prevVercel = env.VERCEL;
    const prevServiceKey = env.SUPABASE_SERVICE_ROLE_KEY;
    const prevEncKey = env.GOOGLE_OAUTH_ENCRYPTION_KEY;
    try {
      env.NODE_ENV = 'production';
      env.VERCEL = '1';
      delete env.SUPABASE_SERVICE_ROLE_KEY;
      delete env.GOOGLE_OAUTH_ENCRYPTION_KEY;

      const cfg = getGoogleOAuthConfig('https://nikdhara.vercel.app');
      expect(cfg.missingKeys).toContain('SUPABASE_SERVICE_ROLE_KEY');
      expect(cfg.missingKeys).toContain('GOOGLE_OAUTH_ENCRYPTION_KEY');

      await expect(
        storeOAuthStateTransaction({
          state: generateOAuthState(),
          userId: 'prod-user-1',
          codeVerifier: 'verifier-1234567890123456789012345678901234567890',
          platform: 'web',
          redirectUri: 'https://nikdhara.vercel.app/api/gdrive/callback',
        }),
      ).rejects.toThrow(/SUPABASE_SERVICE_ROLE_KEY/i);

      await expect(readDriveSessionForUser('prod-user-1')).rejects.toThrow(
        /Persistent Google Drive storage unavailable in production|SUPABASE_SERVICE_ROLE_KEY/i,
      );
      await expect(
        writeDriveSessionForUser({
          userId: 'prod-user-1',
          email: 'prod@example.com',
          accessToken: 'ya29.prod',
          refreshToken: '1//prod',
          expiresAt: Date.now() + 3600_000,
          scope: 'drive.file',
          connectedAt: new Date().toISOString(),
        }),
      ).rejects.toThrow(/Persistent Google Drive storage unavailable in production|SUPABASE_SERVICE_ROLE_KEY/i);
    } finally {
      env.NODE_ENV = prevNodeEnv;
      if (prevVercel === undefined) delete env.VERCEL;
      else env.VERCEL = prevVercel;
      if (prevServiceKey === undefined) delete env.SUPABASE_SERVICE_ROLE_KEY;
      else env.SUPABASE_SERVICE_ROLE_KEY = prevServiceKey;
      if (prevEncKey === undefined) delete env.GOOGLE_OAUTH_ENCRYPTION_KEY;
      else env.GOOGLE_OAUTH_ENCRYPTION_KEY = prevEncKey;
    }
  });

  it('maintains consistent encrypted Drive session state across Web and Android for the same user and handles concurrent migration safely', async () => {
    const sharedUser = `shared-multiplatform-${Date.now()}`;
    try {
      await writeDriveSessionForUser({
        userId: sharedUser,
        email: 'traveler@gmail.com',
        accessToken: 'ya29.shared-token',
        refreshToken: '1//shared-refresh',
        expiresAt: Date.now() + 3600_000,
        scope: 'drive.file',
        connectedAt: new Date().toISOString(),
      });

      const [webRead, androidRead] = await Promise.all([
        readDriveSessionForUser(sharedUser),
        readDriveSessionForUser(sharedUser),
      ]);
      expect(webRead?.email).toBe('traveler@gmail.com');
      expect(androidRead?.email).toBe('traveler@gmail.com');
      expect(webRead?.refreshToken).toBe('1//shared-refresh');
      expect(androidRead?.refreshToken).toBe('1//shared-refresh');

      let uploads = 0;
      const migResult = await runIdempotentDriveMigration({
        tripName: 'Shared Trip',
        concurrency: 2,
        items: [
          {
            id: 'item-1',
            filename: 'a.jpg',
            sizeBytes: 100,
            mimeType: 'image/jpeg',
            sha256: 's1',
            isDuplicate: true,
            attempts: 0,
            status: 'pending',
          },
          {
            id: 'item-2',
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
          uploads += 1;
          return { id: `drive-file-${uploads}`, folderPath: 'NIKDHARA/Memories/Shared Trip/Day 01/Photos' };
        },
      });
      expect(migResult[0].status).toBe('skipped_duplicate');
      expect(migResult[1].status).toBe('uploaded');
    } finally {
      await clearDriveSessionForUser(sharedUser);
    }
  });

  it('completes Web and Android /api/gdrive/connect -> /callback round trips and enforces all CSRF/state/DB error codes', async () => {
    const { NextRequest } = await import('next/server');
    const connectRoute = await import('@/app/api/gdrive/connect/route');
    const callbackRoute = await import('@/app/api/gdrive/callback/route');
    const { generateOAuthState, storeOAuthStateTransaction } = await import('@/lib/gdrive-server');

    const prevId = process.env.GOOGLE_CLIENT_ID;
    const prevSecret = process.env.GOOGLE_CLIENT_SECRET;
    process.env.GOOGLE_CLIENT_ID = 'owner-server-client-id.apps.googleusercontent.com';
    process.env.GOOGLE_CLIENT_SECRET = 'owner-server-secret';

    const localProfile = `route_test_${Date.now()}`;
    const fullUserId = `local:${localProfile}`;

    try {
      vi.stubGlobal(
        'fetch',
        vi.fn(async (url: string) => {
          if (String(url).includes('oauth2.googleapis.com/token')) {
            return {
              ok: true,
              status: 200,
              json: async () => ({
                access_token: 'ya29.mock-access',
                refresh_token: '1//mock-refresh',
                expires_in: 3600,
                scope: 'https://www.googleapis.com/auth/drive.file',
              }),
            };
          }
          return {
            ok: true,
            status: 200,
            json: async () => ({ email: 'pilgrim@gmail.com' }),
          };
        }),
      );

      // 1. Successful Web round trip with nikdhara_gdrive_oauth_state cookie
      const connectReq = new NextRequest('https://nikdhara.vercel.app/api/gdrive/connect?platform=web', {
        headers: {
          'x-nikdhara-local-user': localProfile,
          'x-forwarded-host': 'nikdhara.vercel.app',
          'x-forwarded-proto': 'https',
        },
      });
      const connectRes = await connectRoute.GET(connectReq);
      expect(connectRes.status).toBe(200);
      const connectJson = (await connectRes.json()) as { authUrl: string };
      const authUrl = new URL(connectJson.authUrl);
      const webState = authUrl.searchParams.get('state')!;
      expect(webState).toMatch(/^[a-f0-9]{48}$/);
      expect(authUrl.searchParams.get('redirect_uri')).toBe(
        'https://nikdhara.vercel.app/api/gdrive/callback',
      );
      const setCookie = connectRes.cookies.get('nikdhara_gdrive_oauth_state');
      expect(setCookie?.value).toBe(webState);
      expect(setCookie?.httpOnly).toBe(true);
      expect(setCookie?.sameSite).toBe('lax');
      expect(setCookie?.secure).toBe(true);

      const webCallbackReq = new NextRequest(
        `https://nikdhara.vercel.app/api/gdrive/callback?state=${webState}&code=mock-code-1`,
        {
          headers: {
            'x-nikdhara-local-user': localProfile,
            'x-forwarded-host': 'nikdhara.vercel.app',
            'x-forwarded-proto': 'https',
            cookie: `nikdhara_gdrive_oauth_state=${webState}`,
          },
        },
      );
      const webCallbackRes = await callbackRoute.GET(webCallbackReq);
      expect(webCallbackRes.status).toBe(307);
      expect(webCallbackRes.headers.get('location')).toContain(
        'https://nikdhara.vercel.app/?gdrive_connected=1',
      );

      // 2. Replayed state must be rejected with OAUTH_STATE_ALREADY_CONSUMED
      const replayRes = await callbackRoute.GET(webCallbackReq);
      expect(replayRes.status).toBe(403);
      expect(await replayRes.json()).toMatchObject({
        code: 'OAUTH_STATE_ALREADY_CONSUMED',
      });

      // 3. Missing state parameter -> OAUTH_STATE_MISSING
      const missingStateRes = await callbackRoute.GET(
        new NextRequest('https://nikdhara.vercel.app/api/gdrive/callback?code=mock-code-2'),
      );
      expect(missingStateRes.status).toBe(403);
      expect(await missingStateRes.json()).toMatchObject({ code: 'OAUTH_STATE_MISSING' });

      // 4. Cookie/state mismatch -> OAUTH_COOKIE_MISMATCH
      const mismatchState = generateOAuthState();
      await storeOAuthStateTransaction({
        state: mismatchState,
        userId: fullUserId,
        codeVerifier: 'verifier-mismatch-123456789012345678901234567890',
        platform: 'web',
        redirectUri: 'https://nikdhara.vercel.app/api/gdrive/callback',
      });
      const mismatchRes = await callbackRoute.GET(
        new NextRequest(
          `https://nikdhara.vercel.app/api/gdrive/callback?state=${mismatchState}&code=mock-code-3`,
          {
            headers: {
              'x-nikdhara-local-user': localProfile,
              cookie: `nikdhara_gdrive_oauth_state=${generateOAuthState()}`,
            },
          },
        ),
      );
      expect(mismatchRes.status).toBe(403);
      expect(await mismatchRes.json()).toMatchObject({ code: 'OAUTH_COOKIE_MISMATCH' });

      // 5. Missing cookie still succeeds when DB state is valid & user-bound
      const noCookieState = generateOAuthState();
      await storeOAuthStateTransaction({
        state: noCookieState,
        userId: fullUserId,
        codeVerifier: 'verifier-nocookie-123456789012345678901234567890',
        platform: 'web',
        redirectUri: 'https://nikdhara.vercel.app/api/gdrive/callback',
      });
      const noCookieRes = await callbackRoute.GET(
        new NextRequest(
          `https://nikdhara.vercel.app/api/gdrive/callback?state=${noCookieState}&code=mock-code-4`,
          { headers: { 'x-nikdhara-local-user': localProfile } },
        ),
      );
      expect(noCookieRes.status).toBe(307);
      expect(noCookieRes.headers.get('location')).toContain('gdrive_connected=1');

      // 6. Expired state -> OAUTH_STATE_EXPIRED
      const expiredState = generateOAuthState();
      await storeOAuthStateTransaction({
        state: expiredState,
        userId: fullUserId,
        codeVerifier: 'verifier-expired-123456789012345678901234567890',
        platform: 'web',
        redirectUri: 'https://nikdhara.vercel.app/api/gdrive/callback',
        ttlMs: -1000,
      });
      const expiredRes = await callbackRoute.GET(
        new NextRequest(
          `https://nikdhara.vercel.app/api/gdrive/callback?state=${expiredState}&code=mock-code-5`,
          { headers: { 'x-nikdhara-local-user': localProfile } },
        ),
      );
      expect(expiredRes.status).toBe(403);
      expect(await expiredRes.json()).toMatchObject({ code: 'OAUTH_STATE_EXPIRED' });

      // 7. Android callback redirects to com.nikdhara.app://gdrive-callback
      const androidState = generateOAuthState();
      await storeOAuthStateTransaction({
        state: androidState,
        userId: fullUserId,
        codeVerifier: 'verifier-android-123456789012345678901234567890',
        platform: 'android',
        redirectUri: 'https://nikdhara.vercel.app/api/gdrive/callback',
      });
      const androidRes = await callbackRoute.GET(
        new NextRequest(
          `https://nikdhara.vercel.app/api/gdrive/callback?state=${androidState}&code=mock-code-6`,
        ),
      );
      expect(androidRes.status).toBe(307);
      expect(androidRes.headers.get('location')).toContain(
        'com.nikdhara.app://gdrive-callback?gdrive_connected=1',
      );

      // 8. Production storage/consume failure -> 503 OAUTH_STATE_STORAGE_FAILED / OAUTH_STATE_CONSUME_FAILED
      const env = process.env as Record<string, string | undefined>;
      const prevNodeEnv = env.NODE_ENV;
      const prevVercel = env.VERCEL;
      const prevServiceKey = env.SUPABASE_SERVICE_ROLE_KEY;
      const prevEncKey = env.GOOGLE_OAUTH_ENCRYPTION_KEY;
      try {
        env.NODE_ENV = 'production';
        env.VERCEL = '1';
        env.GOOGLE_OAUTH_ENCRYPTION_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
        env.SUPABASE_SERVICE_ROLE_KEY = 'fake-service-role-key-triggers-network-failure-on-bad-url';
        // Without SUPABASE_URL, admin client is null -> 503 OAUTH_STATE_STORAGE_FAILED / OAUTH_STATE_CONSUME_FAILED
        delete env.SUPABASE_SERVICE_ROLE_KEY;
        const failConsumeRes = await callbackRoute.GET(
          new NextRequest(
            `https://nikdhara.vercel.app/api/gdrive/callback?state=${generateOAuthState()}&code=mock-code-7`,
          ),
        );
        expect(failConsumeRes.status).toBe(503);
        expect(await failConsumeRes.json()).toMatchObject({
          code: 'OAUTH_STATE_CONSUME_FAILED',
        });
      } finally {
        env.NODE_ENV = prevNodeEnv;
        if (prevVercel === undefined) delete env.VERCEL;
        else env.VERCEL = prevVercel;
        if (prevServiceKey === undefined) delete env.SUPABASE_SERVICE_ROLE_KEY;
        else env.SUPABASE_SERVICE_ROLE_KEY = prevServiceKey;
        if (prevEncKey === undefined) delete env.GOOGLE_OAUTH_ENCRYPTION_KEY;
        else env.GOOGLE_OAUTH_ENCRYPTION_KEY = prevEncKey;
      }
    } finally {
      process.env.GOOGLE_CLIENT_ID = prevId;
      process.env.GOOGLE_CLIENT_SECRET = prevSecret;
      await clearDriveSessionForUser(fullUserId);
    }
  });

  it('keeps Drive connected on /api/gdrive/status when quota lookup or transient 503 token refresh fails', async () => {
    const { NextRequest } = await import('next/server');
    const statusRoute = await import('@/app/api/gdrive/status/route');
    const prevId = process.env.GOOGLE_CLIENT_ID;
    const prevSecret = process.env.GOOGLE_CLIENT_SECRET;
    process.env.GOOGLE_CLIENT_ID = 'owner-server-client-id.apps.googleusercontent.com';
    process.env.GOOGLE_CLIENT_SECRET = 'owner-server-secret';

    const localProfile = `status_persist_${Date.now()}`;
    const fullUserId = `local:${localProfile}`;

    try {
      // Case A: access token expired, Google token refresh transiently 503s -> session NOT cleared, remains connected
      await writeDriveSessionForUser({
        userId: fullUserId,
        email: 'persistent@gmail.com',
        accessToken: 'expired-access',
        refreshToken: '1//persistent-refresh',
        expiresAt: Date.now() - 60_000,
        scope: 'drive.file',
        connectedAt: new Date().toISOString(),
      });

      vi.stubGlobal(
        'fetch',
        vi.fn(async () => ({
          ok: false,
          status: 503,
          text: async () => 'Service Unavailable',
        })),
      );

      const req = new NextRequest('https://nikdhara.vercel.app/api/gdrive/status', {
        headers: { 'x-nikdhara-local-user': localProfile },
      });
      const res = await statusRoute.GET(req);
      const body = (await res.json()) as { connected: boolean; email: string | null };
      expect(body.connected).toBe(true);
      expect(body.email).toBe('persistent@gmail.com');
    } finally {
      process.env.GOOGLE_CLIENT_ID = prevId;
      process.env.GOOGLE_CLIENT_SECRET = prevSecret;
      await clearDriveSessionForUser(fullUserId);
    }
  });
});
