import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  buildZipBlobArchive,
  parseZipArchiveSafe,
  sanitizeZipEntryPath,
} from '../src/lib/zip-export';
import { computeSha256Hex, TripArchiveRecord } from '../src/lib/trip-archive';
import { TripArchiverPanel } from '../src/components/modals/TripArchiverPanel';

describe('Trip Archive ZIP Builder & Security Guards', () => {
  it('builds a valid PKZIP Blob archive and extracts JSON + binary entries with CRC verification', async () => {
    const manifestJson = JSON.stringify({ schemaVersion: 1, tripName: 'Kashi Yatra' });
    const fakePhoto = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
    const zipBlob = await buildZipBlobArchive([
      { name: 'NIKDHARA_Trip_Archive/manifest.json', content: manifestJson },
      { name: 'NIKDHARA_Trip_Archive/media/Day_01/Photos/temple.jpg', content: fakePhoto },
    ]);

    expect(zipBlob.size).toBeGreaterThan(50);
    const extracted = parseZipArchiveSafe(await zipBlob.arrayBuffer());
    expect(extracted.size).toBe(2);
    expect(new TextDecoder().decode(extracted.get('NIKDHARA_Trip_Archive/manifest.json'))).toBe(
      manifestJson
    );
    expect(extracted.get('NIKDHARA_Trip_Archive/media/Day_01/Photos/temple.jpg')).toEqual(
      fakePhoto
    );
  });

  it('rejects Zip-Slip path traversal, absolute paths, and drive letters', () => {
    expect(() => sanitizeZipEntryPath('../../etc/passwd')).toThrow();
    expect(() => sanitizeZipEntryPath('/etc/passwd')).toThrow();
    expect(() => sanitizeZipEntryPath('C:\\Windows\\system.ini')).toThrow();
    expect(() => sanitizeZipEntryPath('a/../b.json')).toThrow();
    expect(sanitizeZipEntryPath('NIKDHARA_Trip_Archive\\manifest.json')).toBe(
      'NIKDHARA_Trip_Archive/manifest.json'
    );
  });

  it('rejects oversized archives exceeding maxTotalBytes or maxEntries', async () => {
    const zipBlob = await buildZipBlobArchive([
      { name: 'a.txt', content: '1234567890' },
      { name: 'b.txt', content: '1234567890' },
    ]);
    const buf = await zipBlob.arrayBuffer();

    expect(() => parseZipArchiveSafe(buf, { maxEntries: 1 })).toThrow(/maximum allowed entries/);
    expect(() => parseZipArchiveSafe(buf, { maxTotalBytes: 15 })).toThrow(
      /maximum safe extraction size/
    );
  });

  it('computes deterministic SHA-256 checksums for ZIP archives', async () => {
    const zipA = await buildZipBlobArchive([{ name: 'manifest.json', content: '{"v":1}' }]);
    const zipB = await buildZipBlobArchive([{ name: 'manifest.json', content: '{"v":1}' }]);
    const zipC = await buildZipBlobArchive([{ name: 'manifest.json', content: '{"v":2}' }]);
    const hashA = await computeSha256Hex(zipA);
    const hashB = await computeSha256Hex(zipB);
    const hashC = await computeSha256Hex(zipC);
    expect(hashA).toHaveLength(64);
    expect(hashA).toBe(hashB);
    expect(hashA).not.toBe(hashC);
  });

  it('renders redesigned TripArchiverPanel with 3 tabs, trip selector, How It Works, and Last Archive', () => {
    const sampleArchive: TripArchiveRecord = {
      id: 'arch-1',
      userId: 'user-1',
      tripId: 'trip-1',
      tripName: 'Spiti Valley Road Trip',
      archiveVersion: 1,
      archiveFilename: 'Spiti_Valley_v1.zip',
      archiveFormat: 'manifest_only',
      idempotencyKey: 'user-1:trip-1:v1',
      supabaseBucket: 'trip-archives',
      supabaseStoragePath: 'user-1/trip-1/v1/Spiti_Valley_v1.zip',
      supabaseVerified: true,
      supabaseVerifiedAt: '2026-12-11T10:00:00Z',
      driveFileId: 'drv-123',
      driveFolderId: 'fld-1',
      driveVerified: true,
      driveVerifiedAt: '2026-12-11T10:00:05Z',
      archiveSize: 256000,
      checksumSha256: 'abc123def456',
      itemCount: 15,
      photoCount: 10,
      videoCount: 2,
      documentCount: 3,
      missingMedia: [],
      status: 'completed',
      lastError: null,
      restoreStatus: null,
      lastRestoredAt: null,
      snapshotCreatedAt: '2026-12-11T10:00:00Z',
      createdAt: '2026-12-11T10:00:00Z',
      completedAt: '2026-12-11T10:00:05Z',
      updatedAt: '2026-12-11T10:00:05Z',
    };

    const html = renderToStaticMarkup(
      React.createElement(TripArchiverPanel, {
        activeTripId: 'trip-1',
        archives: [sampleArchive],
        driveConnected: true,
        onRefreshArchives: async () => {},
      })
    );

    expect(html).toContain('Trip Archiver');
    expect(html).toContain('Create Archive');
    expect(html).toContain('Archive History (1)');
    expect(html).toContain('Restore Trip');
    expect(html).toContain('Select a Trip to Archive');
    expect(html).toContain('How It Works');
    expect(html).toContain('1. Select Trip');
    expect(html).toContain('2. Generate ZIP');
    expect(html).toContain('3. Save to Both');
    expect(html).toContain('4. Ready to Restore');
    expect(html).toContain('Last Archive');
    expect(html).toContain('Spiti Valley Road Trip • v1');
  });
});
