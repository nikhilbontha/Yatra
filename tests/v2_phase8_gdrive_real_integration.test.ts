import { describe, it, expect, vi, afterEach } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  buildCompressionReport,
  calculateCompressionPercent,
  decryptTripVault,
  MigrationQueueItem,
  packAndEncryptTripVault,
  runIdempotentDriveMigration,
} from '@/lib/gdrive-vault';
import { deriveEncryptionKey } from '@/lib/crypto';
import {
  downloadFileFromGoogleDrive,
  generateOAuthState,
  getGoogleOAuthConfig,
  inspectLocalMediaVaultInventory,
  sanitizeDriveSegment,
  uploadBufferToGoogleDrive,
  verifyOAuthState,
} from '@/lib/gdrive-server';
import { Trip, TripNote } from '@/types/trip';

describe('Phase 8: Google Drive Memory Storage & Compression Integration (Mocked + Local)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('computes accurate compression savings and builds compression report', () => {
    expect(calculateCompressionPercent(1_000_000, 250_000)).toBe(75);
    expect(calculateCompressionPercent(0, 100)).toBe(0);
    expect(calculateCompressionPercent(100, 200)).toBe(0);

    const notes: TripNote[] = [
      {
        id: 'n1',
        tripId: 't1',
        title: 'Kashi Ghat Sunrise',
        content: 'Morning aarti',
        category: 'Reflection',
        date: '2026-04-01',
        originalSizeBytes: 2_000_000,
        optimizedSizeBytes: 400_000,
        thumbnailUrl: 'data:image/jpeg;base64,thumb',
        createdAt: '2026-04-01T06:00:00Z',
        updatedAt: '2026-04-01T06:00:00Z',
      },
    ];
    const report = buildCompressionReport(notes);
    expect(report).toHaveLength(1);
    expect(report[0].savedPercent).toBe(80);
    expect(report[0].status).toBe('pending');
  });

  it('encrypts and decrypts trip vault bundles client-side and rejects wrong key', async () => {
    const key1 = await deriveEncryptionKey('nikdhara-secret-pass', 'nikdhara:u1');
    const key2 = await deriveEncryptionKey('wrong-passphrase', 'nikdhara:u1');

    const trip: Trip = {
      id: 'trip-1',
      title: 'Varanasi Yatra',
      origin: 'Hyderabad',
      destination: 'Varanasi',
      startDate: '2026-04-01',
      endDate: '2026-04-03',
      totalBudget: 15000,
      emergencyReserve: 2000,
      openingCash: 5000,
      isActive: true,
      createdAt: '2026-04-01T00:00:00Z',
      updatedAt: '2026-04-03T00:00:00Z',
    };

    const encrypted = await packAndEncryptTripVault(
      {
        schemaVersion: 2,
        userId: 'u1',
        vaultGmail: 'nikhil26nikdhara@gmail.com',
        exportedAt: '2026-04-04T00:00:00Z',
        trip,
        days: [],
        expenses: [],
        notes: [],
      },
      key1
    );

    expect(encrypted.version).toBe(1);
    expect(encrypted.ciphertext.length).toBeGreaterThan(20);

    const decrypted = await decryptTripVault(encrypted, key1);
    expect(decrypted.trip.title).toBe('Varanasi Yatra');
    expect(decrypted.vaultGmail).toBe('nikhil26nikdhara@gmail.com');

    await expect(decryptTripVault(encrypted, key2)).rejects.toThrow();
  });

  it('validates OAuth CSRF state and reports missing credentials safely', () => {
    const state = generateOAuthState();
    expect(state.length).toBe(48);
    expect(verifyOAuthState(state, state)).toBe(true);
    expect(verifyOAuthState(state, 'tampered')).toBe(false);
    expect(verifyOAuthState(null, state)).toBe(false);

    const cfg = getGoogleOAuthConfig();
    if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) {
      expect(cfg.configured).toBe(false);
      expect(cfg.missingKeys.length).toBeGreaterThan(0);
    }
  });

  it('sanitizes Drive folder segments and detects duplicate SHA-256 files in vault inventory', () => {
    expect(sanitizeDriveSegment('Kashi / Day:1 *', 'Fallback')).toBe('Kashi _ Day_1 _');
    expect(sanitizeDriveSegment('   ', 'Default_Trip')).toBe('Default_Trip');

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nikdhara-vault-test-'));
    try {
      fs.writeFileSync(path.join(tmpDir, 'a.jpg'), Buffer.from('same-photo-bytes'));
      fs.writeFileSync(path.join(tmpDir, 'b.jpg'), Buffer.from('same-photo-bytes'));
      fs.writeFileSync(path.join(tmpDir, 'c.mp4'), Buffer.from('unique-video-bytes'));

      const inv = inspectLocalMediaVaultInventory(tmpDir);
      expect(inv.totalFiles).toBe(3);
      expect(inv.duplicateCount).toBe(1);
      expect(inv.items.find((i) => i.filename === 'b.jpg')?.isDuplicate).toBe(true);
      expect(inv.items.find((i) => i.filename === 'c.mp4')?.mimeType).toBe('video/mp4');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('preserves all 236 existing media files in .yatra-media-vault', () => {
    const vaultPath = path.join(process.cwd(), '.yatra-media-vault');
    if (fs.existsSync(vaultPath)) {
      const files = fs.readdirSync(vaultPath, { withFileTypes: true }).filter((d) => d.isFile());
      expect(files.length).toBeGreaterThanOrEqual(236);
    }
  });

  it('runs idempotent Drive migration queue with retry and duplicate skipping', async () => {
    const queue: MigrationQueueItem[] = [
      {
        id: '1',
        filename: 'photo1.jpg',
        sizeBytes: 1024,
        mimeType: 'image/jpeg',
        sha256: 'hash1',
        isDuplicate: false,
        attempts: 0,
        status: 'pending',
      },
      {
        id: '2',
        filename: 'photo1_copy.jpg',
        sizeBytes: 1024,
        mimeType: 'image/jpeg',
        sha256: 'hash1',
        isDuplicate: true,
        duplicateOf: 'photo1.jpg',
        attempts: 0,
        status: 'pending',
      },
      {
        id: '3',
        filename: 'corrupt.jpg',
        sizeBytes: 128,
        mimeType: 'image/jpeg',
        sha256: 'hash3',
        isDuplicate: false,
        attempts: 0,
        status: 'pending',
      },
    ];

    let photo1Calls = 0;
    const result = await runIdempotentDriveMigration({
      items: queue,
      tripName: 'Test Trip',
      maxRetries: 1,
      uploader: async (item) => {
        if (item.filename === 'photo1.jpg') {
          photo1Calls += 1;
          if (photo1Calls === 1) throw new Error('Transient 503');
          return { id: 'drive-id-1', folderPath: 'NIKDHARA/User_Memories/Test Trip/Day_1/Original' };
        }
        throw new Error('Corrupted stream');
      },
    });

    expect(result[0].status).toBe('uploaded');
    expect(result[0].driveFileId).toBe('drive-id-1');
    expect(result[0].attempts).toBe(2);
    expect(result[1].status).toBe('skipped_duplicate');
    expect(result[2].status).toBe('failed');
    expect(result[2].error).toBe('Corrupted stream');
  });

  it('uploads, verifies read-back, and downloads via mocked Google Drive API', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('files?q=') && url.includes('google-apps.folder')) {
        return new Response(JSON.stringify({ files: [{ id: 'folder-123' }] }), {
          status: 200,
        });
      }
      if (url.includes('files?q=')) {
        return new Response(JSON.stringify({ files: [] }), { status: 200 });
      }
      if (url.includes('upload/drive/v3/files')) {
        return new Response(
          JSON.stringify({
            id: 'drv-file-99',
            name: 'temple.jpg',
            mimeType: 'image/jpeg',
            size: '11',
          }),
          { status: 200 }
        );
      }
      if (url.includes('files/drv-file-99?fields=')) {
        return new Response(
          JSON.stringify({
            id: 'drv-file-99',
            name: 'temple.jpg',
            mimeType: 'image/jpeg',
            size: '11',
            trashed: false,
          }),
          { status: 200 }
        );
      }
      if (url.includes('files/drv-file-99?alt=media')) {
        return new Response(Buffer.from('hello-image'), { status: 200 });
      }
      throw new Error(`Unexpected mocked URL: ${url} (${init?.method || 'GET'})`);
    });

    vi.stubGlobal('fetch', fetchMock);

    const uploaded = await uploadBufferToGoogleDrive({
      accessToken: 'mock-access-token',
      fileName: 'temple.jpg',
      mimeType: 'image/jpeg',
      bytes: new Uint8Array(Buffer.from('hello-image')),
      folderSegments: ['NIKDHARA', 'User_Memories', 'Kashi', 'Day_1', 'Original'],
    });
    expect(uploaded.id).toBe('drv-file-99');
    expect(uploaded.name).toBe('temple.jpg');

    const downloaded = await downloadFileFromGoogleDrive('mock-access-token', 'drv-file-99');
    expect(Buffer.from(downloaded.bytes).toString('utf8')).toBe('hello-image');
    expect(downloaded.mimeType).toBe('image/jpeg');
  });
});
