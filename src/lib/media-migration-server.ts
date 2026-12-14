import crypto from 'crypto';
import {
  buildStandardNikdharaFolderSegments,
  findDriveFileByChecksum,
  getValidDriveAccessTokenForUser,
  uploadBufferToGoogleDrive,
  verifyDriveFileById,
} from './gdrive-server';
import { createSupabaseAdminClient, createSupabaseUserClient } from './server-auth';

export type MigrationStatus =
  | 'pending'
  | 'checking_drive'
  | 'already_in_drive'
  | 'uploading'
  | 'uploaded'
  | 'verifying'
  | 'verified'
  | 'deleting_supabase'
  | 'completed'
  | 'failed'
  | 'needs_attention';

export type VerificationStatus =
  | 'unverified'
  | 'verified'
  | 'checksum_mismatch'
  | 'inaccessible'
  | 'missing_source';

export interface MigrationInventoryItem {
  id: string;
  user_id: string;
  trip_id: string | null;
  note_id: string | null;
  source_bucket: string;
  source_path: string;
  filename: string;
  mime_type: string;
  media_type: 'image' | 'video';
  file_size: number;
  sha256_checksum: string | null;
  drive_file_id: string | null;
  drive_folder_id: string | null;
  drive_folder_path: string | null;
  status: MigrationStatus;
  verification_status: VerificationStatus;
  verified_at: string | null;
  deleted_from_supabase_at: string | null;
  supabase_bytes_freed: number;
  retry_count: number;
  last_error: string | null;
  updated_at: string;
}

export interface MigrationLogEntry {
  id: string;
  inventory_id: string | null;
  stage: 'audit' | 'upload' | 'verify' | 'delete' | 'reconcile';
  level: 'info' | 'warning' | 'error';
  message: string;
  created_at: string;
}

export interface MigrationSummary {
  totalFiles: number;
  totalImages: number;
  totalVideos: number;
  totalOriginalBytes: number;
  alreadyInDrive: number;
  newlyUploadedAndVerified: number;
  pending: number;
  uploading: number;
  waitingVerification: number;
  verifiedReadyToDelete: number;
  deletedFromSupabase: number;
  failedOrAttention: number;
  supabaseBytesFreed: number;
  items: MigrationInventoryItem[];
  logs: MigrationLogEntry[];
  migrationTableMissing?: boolean;
}

export interface MigrationDriver {
  listSourceMedia(userId: string): Promise<
    Array<{
      id: string;
      userId: string;
      tripId: string | null;
      tripName?: string | null;
      noteId: string | null;
      sourceBucket: string;
      sourcePath: string;
      filename: string;
      mimeType: string;
      fileSize: number;
      sha256Hash: string | null;
    }>
  >;
  downloadSourceObject(bucket: string, path: string): Promise<Uint8Array | null>;
  sourceObjectExists(bucket: string, path: string): Promise<boolean>;
  deleteSourceObject(bucket: string, path: string): Promise<void>;
  listInventory(userId: string): Promise<{ items: MigrationInventoryItem[]; tableMissing?: boolean }>;
  upsertInventoryItem(
    item: Omit<MigrationInventoryItem, 'id' | 'updated_at'> & { id?: string }
  ): Promise<MigrationInventoryItem>;
  updateInventoryItem(
    userId: string,
    id: string,
    patch: Partial<MigrationInventoryItem>
  ): Promise<MigrationInventoryItem>;
  appendLog(entry: {
    userId: string;
    inventoryId?: string | null;
    stage: MigrationLogEntry['stage'];
    level: MigrationLogEntry['level'];
    message: string;
    details?: Record<string, unknown>;
  }): Promise<void>;
  listLogs(userId: string): Promise<MigrationLogEntry[]>;
  getDriveAccessToken(userId: string): Promise<string | null>;
  findDriveByChecksum(params: {
    accessToken: string;
    sha256Checksum: string;
    expectedSize: number;
    userId: string;
  }): Promise<{ id: string; parents?: string[] } | null>;
  uploadToDrive(params: {
    accessToken: string;
    fileName: string;
    mimeType: string;
    bytes: Uint8Array;
    folderSegments: string[];
    userId: string;
    sha256Checksum: string;
    useResumable: boolean;
    appProperties: Record<string, string>;
  }): Promise<{ id: string; parents?: string[]; alreadyExists?: boolean }>;
  verifyDriveFile(params: {
    accessToken: string;
    fileId: string;
    expectedSha256: string;
    expectedSize: number;
    expectedMimeType?: string;
  }): Promise<{ verified: boolean; reason?: string }>;
}

const ACTIVE_USER_MIGRATION_LOCKS = new Map<string, string>();

export function acquireMigrationLock(userId: string): string | null {
  if (ACTIVE_USER_MIGRATION_LOCKS.has(userId)) {
    return null;
  }
  const token = crypto.randomUUID();
  ACTIVE_USER_MIGRATION_LOCKS.set(userId, token);
  return token;
}

export function releaseMigrationLock(userId: string, token: string): void {
  if (ACTIVE_USER_MIGRATION_LOCKS.get(userId) === token) {
    ACTIVE_USER_MIGRATION_LOCKS.delete(userId);
  }
}

export function computeSummaryFromItems(
  items: MigrationInventoryItem[],
  logs: MigrationLogEntry[],
  tableMissing = false
): MigrationSummary {
  let totalImages = 0;
  let totalVideos = 0;
  let totalOriginalBytes = 0;
  let alreadyInDrive = 0;
  let newlyUploadedAndVerified = 0;
  let pending = 0;
  let uploading = 0;
  let waitingVerification = 0;
  let verifiedReadyToDelete = 0;
  let deletedFromSupabase = 0;
  let failedOrAttention = 0;
  let supabaseBytesFreed = 0;

  for (const item of items) {
    if (item.media_type === 'video') totalVideos++;
    else totalImages++;
    totalOriginalBytes += Number(item.file_size || 0);
    supabaseBytesFreed += Number(item.supabase_bytes_freed || 0);

    switch (item.status) {
      case 'already_in_drive':
        alreadyInDrive++;
        if (item.verification_status === 'verified') verifiedReadyToDelete++;
        break;
      case 'verified':
        newlyUploadedAndVerified++;
        verifiedReadyToDelete++;
        break;
      case 'completed':
        deletedFromSupabase++;
        break;
      case 'uploading':
      case 'checking_drive':
        uploading++;
        break;
      case 'uploaded':
      case 'verifying':
        waitingVerification++;
        break;
      case 'failed':
      case 'needs_attention':
        failedOrAttention++;
        break;
      case 'pending':
      default:
        pending++;
        break;
    }
  }

  return {
    totalFiles: items.length,
    totalImages,
    totalVideos,
    totalOriginalBytes,
    alreadyInDrive,
    newlyUploadedAndVerified,
    pending,
    uploading,
    waitingVerification,
    verifiedReadyToDelete,
    deletedFromSupabase,
    failedOrAttention,
    supabaseBytesFreed,
    items,
    logs,
    migrationTableMissing: tableMissing,
  };
}

export function createSupabaseMigrationDriver(supabaseJwt?: string): MigrationDriver {
  const getClient = () => {
    const client =
      (supabaseJwt ? createSupabaseUserClient(supabaseJwt) : null) ||
      createSupabaseAdminClient();
    if (!client) {
      throw new Error('Authenticated Supabase client unavailable.');
    }
    return client;
  };

  return {
    async listSourceMedia(userId: string) {
      const sb = getClient();
      const { data: rows, error } = await sb
        .from('encrypted_media_objects')
        .select('id, user_id, trip_id, note_id, storage_path, mime_type, original_size_bytes, compressed_size_bytes, sha256_hash')
        .eq('user_id', userId);
      if (error) {
        if (error.code === 'PGRST205' || error.code === '42P01') return [];
        throw new Error(`Failed to list source media: ${error.message}`);
      }
      const tripIds = Array.from(
        new Set((rows || []).map((r: any) => r.trip_id).filter(Boolean))
      );
      const tripNameMap = new Map<string, string>();
      if (tripIds.length > 0) {
        const { data: trips } = await sb
          .from('trips')
          .select('id, title')
          .in('id', tripIds);
        for (const t of trips || []) {
          tripNameMap.set(t.id, t.title || 'Trip');
        }
      }
      return (rows || []).map((r: any) => {
        const parts = String(r.storage_path || '').split('/');
        const rawName = parts[parts.length - 1] || `${r.id}.bin`;
        return {
          id: r.id,
          userId: r.user_id,
          tripId: r.trip_id || null,
          tripName: r.trip_id ? tripNameMap.get(r.trip_id) || 'Trip' : 'General_Trip',
          noteId: r.note_id || null,
          sourceBucket: 'nikdhara-private-media',
          sourcePath: r.storage_path,
          filename: rawName,
          mimeType: r.mime_type || 'image/jpeg',
          fileSize: Number(r.compressed_size_bytes || r.original_size_bytes || 0),
          sha256Hash: r.sha256_hash || null,
        };
      });
    },
    async downloadSourceObject(bucket: string, path: string) {
      const sb = getClient();
      const { data, error } = await sb.storage.from(bucket).download(path);
      if (error || !data) return null;
      return new Uint8Array(await data.arrayBuffer());
    },
    async sourceObjectExists(bucket: string, path: string) {
      const sb = getClient();
      const idx = path.lastIndexOf('/');
      const dir = idx >= 0 ? path.slice(0, idx) : '';
      const name = idx >= 0 ? path.slice(idx + 1) : path;
      const { data, error } = await sb.storage.from(bucket).list(dir, {
        search: name,
        limit: 10,
      });
      if (error || !data) return true; // Fail safe: assume exists if unsure
      return data.some((f: any) => f.name === name);
    },
    async deleteSourceObject(bucket: string, path: string) {
      const sb = getClient();
      const { error } = await sb.storage.from(bucket).remove([path]);
      if (error) throw new Error(`Supabase Storage delete failed: ${error.message}`);
    },
    async listInventory(userId: string) {
      const sb = getClient();
      const { data, error } = await sb
        .from('media_migration_inventory')
        .select('*')
        .eq('user_id', userId)
        .order('updated_at', { ascending: false });
      if (error) {
        if (error.code === 'PGRST205' || error.code === '42P01') {
          return { items: [], tableMissing: true };
        }
        throw new Error(`Failed to load migration inventory: ${error.message}`);
      }
      return { items: (data || []) as MigrationInventoryItem[], tableMissing: false };
    },
    async upsertInventoryItem(item) {
      const sb = getClient();
      const { data, error } = await sb
        .from('media_migration_inventory')
        .upsert(item, { onConflict: 'user_id,source_bucket,source_path' })
        .select('*')
        .single();
      if (error || !data) {
        throw new Error(`Failed to persist migration inventory item: ${error?.message || 'unknown'}`);
      }
      return data as MigrationInventoryItem;
    },
    async updateInventoryItem(userId: string, id: string, patch: Partial<MigrationInventoryItem>) {
      const sb = getClient();
      const { data, error } = await sb
        .from('media_migration_inventory')
        .update({ ...patch, updated_at: new Date().toISOString() })
        .eq('id', id)
        .eq('user_id', userId)
        .select('*')
        .single();
      if (error || !data) {
        throw new Error(`Failed to update migration inventory item: ${error?.message || 'unknown'}`);
      }
      return data as MigrationInventoryItem;
    },
    async appendLog(entry) {
      const sb = getClient();
      await sb.from('media_migration_logs').insert({
        user_id: entry.userId,
        inventory_id: entry.inventoryId || null,
        stage: entry.stage,
        level: entry.level,
        message: entry.message,
        details: entry.details || null,
      });
    },
    async listLogs(userId: string) {
      const sb = getClient();
      const { data, error } = await sb
        .from('media_migration_logs')
        .select('id, inventory_id, stage, level, message, created_at')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(50);
      if (error) return [];
      return (data || []) as MigrationLogEntry[];
    },
    async getDriveAccessToken(userId: string) {
      try {
        const res = await getValidDriveAccessTokenForUser(userId, supabaseJwt);
        return res.accessToken;
      } catch {
        return null;
      }
    },
    async findDriveByChecksum(params) {
      return findDriveFileByChecksum(params);
    },
    async uploadToDrive(params) {
      return uploadBufferToGoogleDrive(params);
    },
    async verifyDriveFile(params) {
      return verifyDriveFileById(params);
    },
  };
}

/**
 * Stage A: Read-only audit. Builds migration inventory, computes missing SHA-256
 * checksums, detects already-uploaded Drive files, and NEVER modifies/deletes files.
 */
export async function auditMediaMigration(
  userId: string,
  driver: MigrationDriver
): Promise<MigrationSummary> {
  const existing = await driver.listInventory(userId);
  if (existing.tableMissing) {
    return computeSummaryFromItems([], [], true);
  }

  const sources = await driver.listSourceMedia(userId);
  const driveToken = await driver.getDriveAccessToken(userId);
  const byKey = new Map(existing.items.map((i) => [`${i.source_bucket}:${i.source_path}`, i]));

  for (const src of sources) {
    if (src.userId !== userId) continue;
    const key = `${src.sourceBucket}:${src.sourcePath}`;
    const prev = byKey.get(key);
    if (prev && prev.status === 'completed') continue;

    let sha256 = prev?.sha256_checksum || src.sha256Hash || null;
    let fileSize = prev?.file_size || src.fileSize;
    let status: MigrationStatus = prev?.status || 'pending';
    let verificationStatus: VerificationStatus = prev?.verification_status || 'unverified';
    let driveFileId = prev?.drive_file_id || null;
    let driveFolderId = prev?.drive_folder_id || null;
    let verifiedAt = prev?.verified_at || null;
    let lastError = prev?.last_error || null;

    if (!sha256) {
      const bytes = await driver.downloadSourceObject(src.sourceBucket, src.sourcePath);
      if (!bytes) {
        status = 'needs_attention';
        verificationStatus = 'missing_source';
        lastError = 'Original Supabase Storage object is missing or unreadable.';
      } else {
        sha256 = crypto.createHash('sha256').update(bytes).digest('hex');
        fileSize = bytes.byteLength;
      }
    }

    if (driveToken && sha256 && status === 'pending') {
      const matched = await driver.findDriveByChecksum({
        accessToken: driveToken,
        sha256Checksum: sha256,
        expectedSize: fileSize,
        userId,
      });
      if (matched) {
        const check = await driver.verifyDriveFile({
          accessToken: driveToken,
          fileId: matched.id,
          expectedSha256: sha256,
          expectedSize: fileSize,
          expectedMimeType: src.mimeType,
        });
        if (check.verified) {
          driveFileId = matched.id;
          driveFolderId = matched.parents?.[0] || null;
          status = 'already_in_drive';
          verificationStatus = 'verified';
          verifiedAt = new Date().toISOString();
          lastError = null;
        }
      }
    }

    const mediaType: 'image' | 'video' = src.mimeType.startsWith('video/') ? 'video' : 'image';
    const folderSegments = buildStandardNikdharaFolderSegments({
      category: mediaType === 'video' ? 'video' : 'photo',
      tripName: src.tripName || 'General_Trip',
    });

    await driver.upsertInventoryItem({
      user_id: userId,
      trip_id: src.tripId,
      note_id: src.noteId,
      source_bucket: src.sourceBucket,
      source_path: src.sourcePath,
      filename: src.filename,
      mime_type: src.mimeType,
      media_type: mediaType,
      file_size: fileSize,
      sha256_checksum: sha256,
      drive_file_id: driveFileId,
      drive_folder_id: driveFolderId,
      drive_folder_path: folderSegments.join('/'),
      status,
      verification_status: verificationStatus,
      verified_at: verifiedAt,
      deleted_from_supabase_at: prev?.deleted_from_supabase_at || null,
      supabase_bytes_freed: prev?.supabase_bytes_freed || 0,
      retry_count: prev?.retry_count || 0,
      last_error: lastError,
    });
  }

  await driver.appendLog({
    userId,
    stage: 'audit',
    level: 'info',
    message: `Stage A audit completed for ${sources.length} media object(s).`,
  });

  const refreshed = await driver.listInventory(userId);
  const logs = await driver.listLogs(userId);
  return computeSummaryFromItems(refreshed.items, logs);
}

/**
 * Stage B: Safe resumable upload + independent Drive verification.
 * Never deletes Supabase originals.
 */
export async function runMediaMigrationBatch(
  userId: string,
  driver: MigrationDriver,
  options?: { batchSize?: number }
): Promise<MigrationSummary> {
  const lockToken = acquireMigrationLock(userId);
  if (!lockToken) {
    throw new Error('Migration is already running for this user.');
  }

  try {
    const driveToken = await driver.getDriveAccessToken(userId);
    if (!driveToken) {
      throw new Error('Google Drive is not connected. Original Supabase files remain untouched.');
    }

    const inv = await driver.listInventory(userId);
    if (inv.tableMissing) return computeSummaryFromItems([], [], true);

    const candidates = inv.items.filter(
      (i) =>
        i.user_id === userId &&
        ['pending', 'failed', 'uploaded', 'checking_drive'].includes(i.status)
    );
    const batch = candidates.slice(0, options?.batchSize ?? 10);

    for (const item of batch) {
      try {
        await driver.updateInventoryItem(userId, item.id, { status: 'checking_drive', last_error: null });

        const bytes = await driver.downloadSourceObject(item.source_bucket, item.source_path);
        if (!bytes) {
          await driver.updateInventoryItem(userId, item.id, {
            status: 'needs_attention',
            verification_status: 'missing_source',
            last_error: 'Original Supabase Storage object is missing.',
          });
          await driver.appendLog({
            userId,
            inventoryId: item.id,
            stage: 'upload',
            level: 'error',
            message: `Missing source object ${item.source_path}`,
          });
          continue;
        }

        const sha256 = crypto.createHash('sha256').update(bytes).digest('hex');
        const actualSize = bytes.byteLength;

        // Check Drive by exact checksum BEFORE uploading
        const existingDrive =
          (item.drive_file_id
            ? { id: item.drive_file_id, parents: item.drive_folder_id ? [item.drive_folder_id] : undefined }
            : null) ||
          (await driver.findDriveByChecksum({
            accessToken: driveToken,
            sha256Checksum: sha256,
            expectedSize: actualSize,
            userId,
          }));

        let driveFileId = existingDrive?.id || null;
        let driveFolderId = existingDrive?.parents?.[0] || item.drive_folder_id || null;
        let reusedExisting = false;

        if (driveFileId) {
          const check = await driver.verifyDriveFile({
            accessToken: driveToken,
            fileId: driveFileId,
            expectedSha256: sha256,
            expectedSize: actualSize,
            expectedMimeType: item.mime_type,
          });
          if (check.verified) {
            reusedExisting = true;
            await driver.updateInventoryItem(userId, item.id, {
              sha256_checksum: sha256,
              file_size: actualSize,
              drive_file_id: driveFileId,
              drive_folder_id: driveFolderId,
              status: 'already_in_drive',
              verification_status: 'verified',
              verified_at: new Date().toISOString(),
              last_error: null,
            });
            await driver.appendLog({
              userId,
              inventoryId: item.id,
              stage: 'verify',
              level: 'info',
              message: `Already backed up in Drive (${driveFileId}) — upload skipped.`,
            });
          } else {
            driveFileId = null; // Re-upload if previous partial/corrupt
          }
        }

        if (!reusedExisting) {
          await driver.updateInventoryItem(userId, item.id, {
            status: 'uploading',
            sha256_checksum: sha256,
            file_size: actualSize,
          });

          const folderSegments = (item.drive_folder_path || `NIKDHARA/Memories/General_Trip/Day_01/${item.media_type === 'video' ? 'Videos' : 'Photos'}`).split('/');
          const uploaded = await driver.uploadToDrive({
            accessToken: driveToken,
            fileName: item.filename,
            mimeType: item.mime_type,
            bytes,
            folderSegments,
            userId,
            sha256Checksum: sha256,
            useResumable: item.media_type === 'video' || actualSize > 4 * 1024 * 1024,
            appProperties: {
              nikdharaUserId: userId,
              nikdharaTripId: item.trip_id || '',
              nikdharaSourceBucket: item.source_bucket,
              nikdharaSourcePath: item.source_path,
              nikdharaSha256: sha256,
              nikdharaMigrationSource: 'supabase_migration',
            },
          });

          await driver.updateInventoryItem(userId, item.id, {
            drive_file_id: uploaded.id,
            drive_folder_id: uploaded.parents?.[0] || null,
            status: 'verifying',
          });

          const check = await driver.verifyDriveFile({
            accessToken: driveToken,
            fileId: uploaded.id,
            expectedSha256: sha256,
            expectedSize: actualSize,
            expectedMimeType: item.mime_type,
          });

          if (!check.verified) {
            await driver.updateInventoryItem(userId, item.id, {
              status: 'failed',
              verification_status: check.reason?.includes('checksum') ? 'checksum_mismatch' : 'inaccessible',
              retry_count: (item.retry_count || 0) + 1,
              last_error: check.reason || 'Drive verification failed; Supabase original retained.',
            });
            await driver.appendLog({
              userId,
              inventoryId: item.id,
              stage: 'verify',
              level: 'error',
              message: `Verification failed for ${item.filename}: ${check.reason}`,
            });
            continue;
          }

          await driver.updateInventoryItem(userId, item.id, {
            status: uploaded.alreadyExists ? 'already_in_drive' : 'verified',
            verification_status: 'verified',
            verified_at: new Date().toISOString(),
            last_error: null,
          });
          await driver.appendLog({
            userId,
            inventoryId: item.id,
            stage: 'verify',
            level: 'info',
            message: `Verified in Google Drive (${uploaded.id}) for ${item.filename}.`,
          });
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Upload/verification failed';
        try {
          await driver.updateInventoryItem(userId, item.id, {
            status: 'failed',
            retry_count: (item.retry_count || 0) + 1,
            last_error: msg,
          });
        } catch {
          // If DB update itself fails, original Supabase file remains untouched.
        }
        await driver.appendLog({
          userId,
          inventoryId: item.id,
          stage: 'upload',
          level: 'error',
          message: `Migration failed for ${item.filename}: ${msg}`,
        }).catch(() => {});
      }
    }

    const refreshed = await driver.listInventory(userId);
    const logs = await driver.listLogs(userId);
    return computeSummaryFromItems(refreshed.items, logs);
  } finally {
    releaseMigrationLock(userId, lockToken);
  }
}

/**
 * Stage C: Strictly gated deletion of verified Supabase Storage objects.
 * NEVER deletes unless all 8 verification gates pass right before deletion.
 */
export async function cleanupVerifiedSupabaseMedia(
  userId: string,
  driver: MigrationDriver
): Promise<MigrationSummary> {
  const lockToken = acquireMigrationLock(userId);
  if (!lockToken) {
    throw new Error('Migration is already running for this user.');
  }

  try {
    const driveToken = await driver.getDriveAccessToken(userId);
    if (!driveToken) {
      throw new Error('Google Drive disconnected — cannot verify Drive copies before deletion.');
    }

    const inv = await driver.listInventory(userId);
    if (inv.tableMissing) return computeSummaryFromItems([], [], true);

    const readyItems = inv.items.filter(
      (item) =>
        item.user_id === userId &&
        (item.status === 'verified' || item.status === 'already_in_drive') &&
        item.verification_status === 'verified' &&
        Boolean(item.verified_at) &&
        Boolean(item.drive_file_id) &&
        Boolean(item.sha256_checksum) &&
        Boolean(item.source_bucket && item.source_path) &&
        item.source_path.startsWith(`${userId}/`)
    );

    for (const item of readyItems) {
      // Gate 7: Re-verify live Drive accessibility & SHA-256 right before deleting Supabase copy
      const liveCheck = await driver.verifyDriveFile({
        accessToken: driveToken,
        fileId: item.drive_file_id!,
        expectedSha256: item.sha256_checksum!,
        expectedSize: item.file_size,
        expectedMimeType: item.mime_type,
      });

      if (!liveCheck.verified) {
        await driver.updateInventoryItem(userId, item.id, {
          status: 'needs_attention',
          verification_status: 'inaccessible',
          last_error: `Pre-delete Drive re-check failed: ${liveCheck.reason || 'inaccessible'}`,
        });
        await driver.appendLog({
          userId,
          inventoryId: item.id,
          stage: 'delete',
          level: 'warning',
          message: `Skipped deleting ${item.source_path}: Drive re-check failed (${liveCheck.reason}).`,
        });
        continue;
      }

      try {
        await driver.updateInventoryItem(userId, item.id, { status: 'deleting_supabase' });
        await driver.deleteSourceObject(item.source_bucket, item.source_path);
        const stillExists = await driver.sourceObjectExists(item.source_bucket, item.source_path);
        if (stillExists) {
          throw new Error('Supabase Storage object still present after delete call.');
        }
        await driver.updateInventoryItem(userId, item.id, {
          status: 'completed',
          deleted_from_supabase_at: new Date().toISOString(),
          supabase_bytes_freed: item.file_size,
          last_error: null,
        });
        await driver.appendLog({
          userId,
          inventoryId: item.id,
          stage: 'delete',
          level: 'info',
          message: `Supabase copy safely deleted (${item.source_path}); Drive copy ${item.drive_file_id} preserved.`,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Supabase delete failed';
        // Revert to verified so retry can safely run again
        await driver.updateInventoryItem(userId, item.id, {
          status: 'verified',
          last_error: msg,
        }).catch(() => {});
        await driver.appendLog({
          userId,
          inventoryId: item.id,
          stage: 'delete',
          level: 'error',
          message: `Failed to delete Supabase copy ${item.source_path}: ${msg}`,
        }).catch(() => {});
      }
    }

    const refreshed = await driver.listInventory(userId);
    const logs = await driver.listLogs(userId);
    return computeSummaryFromItems(refreshed.items, logs);
  } finally {
    releaseMigrationLock(userId, lockToken);
  }
}

/**
 * Stage D: Final reconciliation report.
 */
export async function reconcileMediaMigration(
  userId: string,
  driver: MigrationDriver
): Promise<MigrationSummary> {
  const inv = await driver.listInventory(userId);
  if (inv.tableMissing) return computeSummaryFromItems([], [], true);
  const logs = await driver.listLogs(userId);
  return computeSummaryFromItems(inv.items, logs);
}
