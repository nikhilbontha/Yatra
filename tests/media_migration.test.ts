import crypto from 'crypto';
import { describe, expect, it, vi } from 'vitest';
import {
  auditMediaMigration,
  cleanupVerifiedSupabaseMedia,
  MigrationDriver,
  MigrationInventoryItem,
  MigrationLogEntry,
  reconcileMediaMigration,
  runMediaMigrationBatch,
} from '../src/lib/media-migration-server';

function sha256Of(bytes: Uint8Array): string {
  return crypto.createHash('sha256').update(bytes).digest('hex');
}

function createInMemoryDriver(opts?: {
  driveConnected?: boolean;
  driveFiles?: Array<{
    id: string;
    name: string;
    mimeType: string;
    bytes: Uint8Array;
    userId?: string;
    trashed?: boolean;
  }>;
  sourceObjects?: Array<{
    id: string;
    userId: string;
    tripId: string;
    noteId: string;
    bucket: string;
    path: string;
    filename: string;
    mimeType: string;
    bytes: Uint8Array;
  }>;
}) {
  const driveFiles = new Map<
    string,
    { id: string; name: string; mimeType: string; bytes: Uint8Array; userId?: string; trashed?: boolean }
  >();
  for (const f of opts?.driveFiles || []) {
    driveFiles.set(f.id, f);
  }

  const storageObjects = new Map<string, Uint8Array>();
  const sourceRows = (opts?.sourceObjects || []).map((s) => {
    storageObjects.set(`${s.bucket}:${s.path}`, s.bytes);
    return {
      id: s.id,
      userId: s.userId,
      tripId: s.tripId,
      tripName: 'Kashi Yatra',
      noteId: s.noteId,
      sourceBucket: s.bucket,
      sourcePath: s.path,
      filename: s.filename,
      mimeType: s.mimeType,
      fileSize: s.bytes.byteLength,
      sha256Hash: sha256Of(s.bytes),
    };
  });

  const inventory = new Map<string, MigrationInventoryItem>();
  const logs: MigrationLogEntry[] = [];
  let driveConnected = opts?.driveConnected ?? true;
  let uploadCalls = 0;
  let lastUploadUseResumable = false;
  let failNextVerify = false;
  let failNextDelete = false;
  let failNextDbUpdate = false;
  let deleteCalls: Array<{ bucket: string; path: string }> = [];

  const driver: MigrationDriver = {
    async listSourceMedia(userId) {
      return sourceRows.filter((r) => r.userId === userId);
    },
    async downloadSourceObject(bucket, path) {
      return storageObjects.get(`${bucket}:${path}`) || null;
    },
    async sourceObjectExists(bucket, path) {
      return storageObjects.has(`${bucket}:${path}`);
    },
    async deleteSourceObject(bucket, path) {
      deleteCalls.push({ bucket, path });
      if (failNextDelete) {
        failNextDelete = false;
        throw new Error('Transient Supabase Storage delete error');
      }
      storageObjects.delete(`${bucket}:${path}`);
    },
    async listInventory(userId) {
      return {
        items: Array.from(inventory.values()).filter((i) => i.user_id === userId),
      };
    },
    async upsertInventoryItem(item) {
      const existing = Array.from(inventory.values()).find(
        (i) =>
          i.user_id === item.user_id &&
          i.source_bucket === item.source_bucket &&
          i.source_path === item.source_path
      );
      const id = existing?.id || item.id || crypto.randomUUID();
      const record: MigrationInventoryItem = {
        ...item,
        id,
        updated_at: new Date().toISOString(),
      };
      inventory.set(id, record);
      return record;
    },
    async updateInventoryItem(userId, id, patch) {
      if (failNextDbUpdate) {
        failNextDbUpdate = false;
        throw new Error('DB update failed');
      }
      const existing = inventory.get(id);
      if (!existing || existing.user_id !== userId) {
        throw new Error('Not found or cross-user access denied');
      }
      const next: MigrationInventoryItem = {
        ...existing,
        ...patch,
        updated_at: new Date().toISOString(),
      };
      inventory.set(id, next);
      return next;
    },
    async appendLog(entry) {
      logs.push({
        id: crypto.randomUUID(),
        inventory_id: entry.inventoryId || null,
        stage: entry.stage,
        level: entry.level,
        message: entry.message,
        created_at: new Date().toISOString(),
      });
    },
    async listLogs() {
      return logs;
    },
    async getDriveAccessToken() {
      return driveConnected ? 'mock-drive-token' : null;
    },
    async findDriveByChecksum({ sha256Checksum, expectedSize, userId }) {
      for (const f of driveFiles.values()) {
        if (f.trashed) continue;
        if (f.userId && f.userId !== userId) continue;
        if (sha256Of(f.bytes) === sha256Checksum && f.bytes.byteLength === expectedSize) {
          return { id: f.id, parents: ['folder-1'] };
        }
      }
      return null;
    },
    async uploadToDrive({ fileName, mimeType, bytes, userId, sha256Checksum, useResumable }) {
      uploadCalls++;
      lastUploadUseResumable = useResumable;
      // Check checksum match first (never filename alone)
      for (const f of driveFiles.values()) {
        if (!f.trashed && sha256Of(f.bytes) === sha256Checksum && f.bytes.byteLength === bytes.byteLength) {
          return { id: f.id, parents: ['folder-1'], alreadyExists: true };
        }
      }
      const id = `drv-${crypto.randomUUID().slice(0, 8)}`;
      driveFiles.set(id, { id, name: fileName, mimeType, bytes, userId });
      return { id, parents: ['folder-1'], alreadyExists: false };
    },
    async verifyDriveFile({ fileId, expectedSha256, expectedSize, expectedMimeType }) {
      if (failNextVerify) {
        failNextVerify = false;
        return { verified: false, reason: 'SHA-256 checksum mismatch' };
      }
      const f = driveFiles.get(fileId);
      if (!f || f.trashed) return { verified: false, reason: 'Drive file missing or trashed' };
      if (f.bytes.byteLength !== expectedSize) return { verified: false, reason: 'Size mismatch' };
      if (expectedMimeType && f.mimeType !== expectedMimeType) return { verified: false, reason: 'MIME mismatch' };
      if (sha256Of(f.bytes) !== expectedSha256) return { verified: false, reason: 'SHA-256 mismatch' };
      return { verified: true };
    },
  };

  return {
    driver,
    inventory,
    storageObjects,
    driveFiles,
    getUploadCalls: () => uploadCalls,
    getLastUploadUseResumable: () => lastUploadUseResumable,
    getDeleteCalls: () => deleteCalls,
    setDriveConnected: (v: boolean) => {
      driveConnected = v;
    },
    setFailNextVerify: (v: boolean) => {
      failNextVerify = v;
    },
    setFailNextDelete: (v: boolean) => {
      failNextDelete = v;
    },
    setFailNextDbUpdate: (v: boolean) => {
      failNextDbUpdate = v;
    },
  };
}

describe('NIKDHARA Safe Supabase-to-Drive Media Migration (14 Scenarios)', () => {
  const userA = 'user-aaa';
  const userB = 'user-bbb';

  it('1. Existing Drive file with matching checksum — upload skipped', async () => {
    const bytes = new Uint8Array([1, 2, 3, 4, 5]);
    const ctx = createInMemoryDriver({
      driveFiles: [{ id: 'drv-existing-1', name: 'old_name.jpg', mimeType: 'image/jpeg', bytes, userId: userA }],
      sourceObjects: [{
        id: 'obj-1', userId: userA, tripId: 't1', noteId: 'n1',
        bucket: 'nikdhara-private-media', path: `${userA}/t1/n1.enc`,
        filename: 'photo.jpg', mimeType: 'image/jpeg', bytes,
      }],
    });

    await auditMediaMigration(userA, ctx.driver);
    const res = await runMediaMigrationBatch(userA, ctx.driver);
    expect(ctx.getUploadCalls()).toBe(0);
    expect(res.alreadyInDrive).toBe(1);
    expect(res.items[0].drive_file_id).toBe('drv-existing-1');
  });

  it('2. Existing filename with different checksum — separate upload', async () => {
    const driveBytes = new Uint8Array([10, 20, 30]);
    const supaBytes = new Uint8Array([99, 88, 77, 66]);
    const ctx = createInMemoryDriver({
      driveFiles: [{ id: 'drv-same-name', name: 'IMG_001.jpg', mimeType: 'image/jpeg', bytes: driveBytes, userId: userA }],
      sourceObjects: [{
        id: 'obj-2', userId: userA, tripId: 't1', noteId: 'n2',
        bucket: 'nikdhara-private-media', path: `${userA}/t1/n2.enc`,
        filename: 'IMG_001.jpg', mimeType: 'image/jpeg', bytes: supaBytes,
      }],
    });

    await auditMediaMigration(userA, ctx.driver);
    const res = await runMediaMigrationBatch(userA, ctx.driver);
    expect(ctx.getUploadCalls()).toBe(1);
    expect(res.newlyUploadedAndVerified).toBe(1);
    expect(res.items[0].drive_file_id).not.toBe('drv-same-name');
  });

  it('3. Successful upload and checksum verification', async () => {
    const bytes = new Uint8Array([7, 8, 9, 10]);
    const ctx = createInMemoryDriver({
      sourceObjects: [{
        id: 'obj-3', userId: userA, tripId: 't1', noteId: 'n3',
        bucket: 'nikdhara-private-media', path: `${userA}/t1/n3.enc`,
        filename: 'temple.jpg', mimeType: 'image/jpeg', bytes,
      }],
    });

    await auditMediaMigration(userA, ctx.driver);
    const mig = await runMediaMigrationBatch(userA, ctx.driver);
    expect(mig.verifiedReadyToDelete).toBe(1);

    const cleaned = await cleanupVerifiedSupabaseMedia(userA, ctx.driver);
    expect(cleaned.deletedFromSupabase).toBe(1);
    expect(cleaned.supabaseBytesFreed).toBe(4);
    expect(ctx.storageObjects.has(`nikdhara-private-media:${userA}/t1/n3.enc`)).toBe(false);
  });

  it('4. Upload success but verification failure — no deletion', async () => {
    const bytes = new Uint8Array([11, 22, 33]);
    const ctx = createInMemoryDriver({
      sourceObjects: [{
        id: 'obj-4', userId: userA, tripId: 't1', noteId: 'n4',
        bucket: 'nikdhara-private-media', path: `${userA}/t1/n4.enc`,
        filename: 'bad_verify.jpg', mimeType: 'image/jpeg', bytes,
      }],
    });
    await auditMediaMigration(userA, ctx.driver);
    ctx.setFailNextVerify(true);
    const mig = await runMediaMigrationBatch(userA, ctx.driver);
    expect(mig.failedOrAttention).toBe(1);

    const cleaned = await cleanupVerifiedSupabaseMedia(userA, ctx.driver);
    expect(cleaned.deletedFromSupabase).toBe(0);
    expect(ctx.storageObjects.has(`nikdhara-private-media:${userA}/t1/n4.enc`)).toBe(true);
  });

  it('5. Drive disconnection — no deletion', async () => {
    const bytes = new Uint8Array([1, 3, 5, 7]);
    const ctx = createInMemoryDriver({
      sourceObjects: [{
        id: 'obj-5', userId: userA, tripId: 't1', noteId: 'n5',
        bucket: 'nikdhara-private-media', path: `${userA}/t1/n5.enc`,
        filename: 'offline.jpg', mimeType: 'image/jpeg', bytes,
      }],
    });
    await auditMediaMigration(userA, ctx.driver);
    ctx.setDriveConnected(false);

    await expect(runMediaMigrationBatch(userA, ctx.driver)).rejects.toThrow('Google Drive is not connected');
    await expect(cleanupVerifiedSupabaseMedia(userA, ctx.driver)).rejects.toThrow('Google Drive disconnected');
    expect(ctx.storageObjects.has(`nikdhara-private-media:${userA}/t1/n5.enc`)).toBe(true);
  });

  it('6. Supabase deletion failure — safe retry', async () => {
    const bytes = new Uint8Array([4, 5, 6]);
    const ctx = createInMemoryDriver({
      sourceObjects: [{
        id: 'obj-6', userId: userA, tripId: 't1', noteId: 'n6',
        bucket: 'nikdhara-private-media', path: `${userA}/t1/n6.enc`,
        filename: 'retry_del.jpg', mimeType: 'image/jpeg', bytes,
      }],
    });
    await auditMediaMigration(userA, ctx.driver);
    await runMediaMigrationBatch(userA, ctx.driver);

    ctx.setFailNextDelete(true);
    const firstCleanup = await cleanupVerifiedSupabaseMedia(userA, ctx.driver);
    expect(firstCleanup.deletedFromSupabase).toBe(0);
    expect(firstCleanup.verifiedReadyToDelete).toBe(1);
    expect(ctx.storageObjects.has(`nikdhara-private-media:${userA}/t1/n6.enc`)).toBe(true);

    const secondCleanup = await cleanupVerifiedSupabaseMedia(userA, ctx.driver);
    expect(secondCleanup.deletedFromSupabase).toBe(1);
    expect(ctx.storageObjects.has(`nikdhara-private-media:${userA}/t1/n6.enc`)).toBe(false);
  });

  it('7. Server interruption and migration resume', async () => {
    const b1 = new Uint8Array([1, 1, 1]);
    const b2 = new Uint8Array([2, 2, 2]);
    const ctx = createInMemoryDriver({
      sourceObjects: [
        { id: 'o1', userId: userA, tripId: 't1', noteId: 'n1', bucket: 'nikdhara-private-media', path: `${userA}/t1/n1.enc`, filename: 'a.jpg', mimeType: 'image/jpeg', bytes: b1 },
        { id: 'o2', userId: userA, tripId: 't1', noteId: 'n2', bucket: 'nikdhara-private-media', path: `${userA}/t1/n2.enc`, filename: 'b.jpg', mimeType: 'image/jpeg', bytes: b2 },
      ],
    });
    await auditMediaMigration(userA, ctx.driver);
    const batch1 = await runMediaMigrationBatch(userA, ctx.driver, { batchSize: 1 });
    expect(batch1.verifiedReadyToDelete).toBe(1);
    expect(batch1.pending).toBe(1);

    const batch2 = await runMediaMigrationBatch(userA, ctx.driver, { batchSize: 1 });
    expect(batch2.verifiedReadyToDelete).toBe(2);
    expect(batch2.pending).toBe(0);
  });

  it('8. Concurrent migration requests blocked safely by per-user lock', async () => {
    const bytes = new Uint8Array([9, 9, 9]);
    const ctx = createInMemoryDriver({
      sourceObjects: [{
        id: 'obj-8', userId: userA, tripId: 't1', noteId: 'n8',
        bucket: 'nikdhara-private-media', path: `${userA}/t1/n8.enc`,
        filename: 'conc.jpg', mimeType: 'image/jpeg', bytes,
      }],
    });
    await auditMediaMigration(userA, ctx.driver);

    const slowDriver: MigrationDriver = {
      ...ctx.driver,
      async uploadToDrive(p) {
        await new Promise((r) => setTimeout(r, 30));
        return ctx.driver.uploadToDrive(p);
      },
    };
    const p1 = runMediaMigrationBatch(userA, slowDriver);
    await expect(runMediaMigrationBatch(userA, slowDriver)).rejects.toThrow('already running');
    await p1;
  });

  it('9. Cross-user access prevention', async () => {
    const bytesA = new Uint8Array([1, 2]);
    const bytesB = new Uint8Array([3, 4]);
    const ctx = createInMemoryDriver({
      sourceObjects: [
        { id: 'oA', userId: userA, tripId: 't1', noteId: 'nA', bucket: 'nikdhara-private-media', path: `${userA}/t1/nA.enc`, filename: 'a.jpg', mimeType: 'image/jpeg', bytes: bytesA },
        { id: 'oB', userId: userB, tripId: 't2', noteId: 'nB', bucket: 'nikdhara-private-media', path: `${userB}/t2/nB.enc`, filename: 'b.jpg', mimeType: 'image/jpeg', bytes: bytesB },
      ],
    });
    const auditA = await auditMediaMigration(userA, ctx.driver);
    expect(auditA.totalFiles).toBe(1);
    expect(auditA.items[0].user_id).toBe(userA);
    await runMediaMigrationBatch(userA, ctx.driver);
    await cleanupVerifiedSupabaseMedia(userA, ctx.driver);
    expect(ctx.storageObjects.has(`nikdhara-private-media:${userB}/t2/nB.enc`)).toBe(true);
  });

  it('10. Missing Drive file after verification — blocks deletion', async () => {
    const bytes = new Uint8Array([5, 5, 5]);
    const ctx = createInMemoryDriver({
      sourceObjects: [{
        id: 'obj-10', userId: userA, tripId: 't1', noteId: 'n10',
        bucket: 'nikdhara-private-media', path: `${userA}/t1/n10.enc`,
        filename: 'deleted_from_drive.jpg', mimeType: 'image/jpeg', bytes,
      }],
    });
    await auditMediaMigration(userA, ctx.driver);
    const mig = await runMediaMigrationBatch(userA, ctx.driver);
    // Simulate user deleting the file in Drive before Stage C cleanup
    ctx.driveFiles.delete(mig.items[0].drive_file_id!);

    const cleaned = await cleanupVerifiedSupabaseMedia(userA, ctx.driver);
    expect(cleaned.deletedFromSupabase).toBe(0);
    expect(cleaned.failedOrAttention).toBe(1);
    expect(ctx.storageObjects.has(`nikdhara-private-media:${userA}/t1/n10.enc`)).toBe(true);
  });

  it('11. Duplicate retry prevention (idempotent audit & rerun)', async () => {
    const bytes = new Uint8Array([6, 6, 6]);
    const ctx = createInMemoryDriver({
      sourceObjects: [{
        id: 'obj-11', userId: userA, tripId: 't1', noteId: 'n11',
        bucket: 'nikdhara-private-media', path: `${userA}/t1/n11.enc`,
        filename: 'dup.jpg', mimeType: 'image/jpeg', bytes,
      }],
    });
    await auditMediaMigration(userA, ctx.driver);
    await auditMediaMigration(userA, ctx.driver);
    expect(ctx.inventory.size).toBe(1);

    await runMediaMigrationBatch(userA, ctx.driver);
    await runMediaMigrationBatch(userA, ctx.driver);
    expect(ctx.getUploadCalls()).toBe(1);
  });

  it('12. Large video resumable upload flag enabled', async () => {
    const bytes = new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112]);
    const ctx = createInMemoryDriver({
      sourceObjects: [{
        id: 'obj-12', userId: userA, tripId: 't1', noteId: 'n12',
        bucket: 'nikdhara-private-media', path: `${userA}/t1/n12.enc`,
        filename: 'darshan.mp4', mimeType: 'video/mp4', bytes,
      }],
    });
    await auditMediaMigration(userA, ctx.driver);
    const mig = await runMediaMigrationBatch(userA, ctx.driver);
    expect(ctx.getLastUploadUseResumable()).toBe(true);
    expect(mig.totalVideos).toBe(1);
    expect(mig.newlyUploadedAndVerified).toBe(1);
  });

  it('13. Database update failure — original Supabase file retained', async () => {
    const bytes = new Uint8Array([8, 8, 8]);
    const ctx = createInMemoryDriver({
      sourceObjects: [{
        id: 'obj-13', userId: userA, tripId: 't1', noteId: 'n13',
        bucket: 'nikdhara-private-media', path: `${userA}/t1/n13.enc`,
        filename: 'db_fail.jpg', mimeType: 'image/jpeg', bytes,
      }],
    });
    await auditMediaMigration(userA, ctx.driver);
    ctx.setFailNextDbUpdate(true);
    await runMediaMigrationBatch(userA, ctx.driver);
    const cleaned = await cleanupVerifiedSupabaseMedia(userA, ctx.driver);
    expect(cleaned.deletedFromSupabase).toBe(0);
    expect(ctx.storageObjects.has(`nikdhara-private-media:${userA}/t1/n13.enc`)).toBe(true);
  });

  it('14. Exact source-path deletion protection (never deletes bucket/folder or mismatched user path)', async () => {
    const bytes = new Uint8Array([12, 13, 14]);
    const ctx = createInMemoryDriver({
      sourceObjects: [{
        id: 'obj-14', userId: userA, tripId: 't1', noteId: 'n14',
        bucket: 'nikdhara-private-media', path: `other-user/t1/n14.enc`,
        filename: 'evil.jpg', mimeType: 'image/jpeg', bytes,
      }],
    });
    await auditMediaMigration(userA, ctx.driver);
    await runMediaMigrationBatch(userA, ctx.driver);
    await cleanupVerifiedSupabaseMedia(userA, ctx.driver);
    expect(ctx.getDeleteCalls().length).toBe(0);
    expect(ctx.storageObjects.has(`nikdhara-private-media:other-user/t1/n14.enc`)).toBe(true);

    const rec = await reconcileMediaMigration(userA, ctx.driver);
    expect(rec.deletedFromSupabase).toBe(0);
  });
});
