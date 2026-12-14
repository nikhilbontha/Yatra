/**
 * NIKDHARA 2.0 — User-Owned 15 GB Google Drive End-to-End Encrypted Vault
 * Stores encrypted memories, itinerary plans, and budget backups inside the
 * user's own Gmail/Google Drive (e.g. name123nikdhara@gmail.com) so only the
 * authenticated user with their derived AES-256-GCM key can decrypt them.
 */

import {
  decryptJson,
  deriveEncryptionKey,
  encryptJson,
  EncryptedPayload,
  generateSaltBase64,
} from './crypto';
import { safeParseJson } from './safe-json';
import { isCapacitorNative } from './capacitor-native';
import { getSupabaseClient } from './supabase';
import { getActiveUserId } from './user-isolation';
import { Expense, ItineraryDay, Place, TransportLeg, Trip, TripNote, AccommodationStay } from '@/types/trip';

export function getConfiguredProductionApiBaseUrl(): string {
  return (process.env.NEXT_PUBLIC_API_BASE_URL || '').trim().replace(/\/+$/, '');
}

export function resolveDriveApiUrl(path: string): string {
  const prodBase = getConfiguredProductionApiBaseUrl();
  if (isCapacitorNative()) {
    return prodBase ? `${prodBase}${path}` : '';
  }
  return path;
}

export async function buildDriveAuthHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = {};
  if (typeof window === 'undefined') return headers;
  try {
    const activeUserId = getActiveUserId();
    if (activeUserId) {
      headers['X-Nikdhara-Local-User'] = activeUserId;
    }
    const sb = getSupabaseClient();
    if (sb) {
      let { data } = await sb.auth.getSession();
      const session = data?.session;
      const nowSec = Math.floor(Date.now() / 1000);
      if (session && session.expires_at && session.expires_at <= nowSec + 60) {
        const refreshed = await sb.auth.refreshSession().catch(() => null);
        if (refreshed?.data?.session) {
          data = refreshed.data;
        }
      }
      const token = data?.session?.access_token;
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }
    }
  } catch {
    // Best-effort auth header lookup
  }
  return headers;
}

const DRIVE_STATUS_HINT_PREFIX = 'nikdhara_gdrive_status_hint_v1_';

function getDriveHintStorageKey(): string | null {
  if (typeof window === 'undefined') return null;
  const uid = getActiveUserId();
  if (!uid) return null;
  return `${DRIVE_STATUS_HINT_PREFIX}${uid}`;
}

export function readCachedDriveStatusHint(): DriveConnectionStatus | null {
  try {
    const key = getDriveHintStorageKey();
    if (!key) return null;
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as DriveConnectionStatus;
    if (!parsed || !parsed.connected || !parsed.email) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function writeCachedDriveStatusHint(status: DriveConnectionStatus): void {
  try {
    const key = getDriveHintStorageKey();
    if (!key) return;
    if (!status.connected || !status.email) {
      window.localStorage.removeItem(key);
      return;
    }
    window.localStorage.setItem(
      key,
      JSON.stringify({
        configured: Boolean(status.configured),
        connected: true,
        missingKeys: status.missingKeys || [],
        redirectUri: status.redirectUri || '',
        email: status.email,
        connectedAt: status.connectedAt || new Date().toISOString(),
        quota: status.quota || null,
      })
    );
  } catch {
    // ignore storage quota errors
  }
}

export function clearCachedDriveStatusHint(): void {
  try {
    const key = getDriveHintStorageKey();
    if (key) window.localStorage.removeItem(key);
  } catch {
    // ignore
  }
}

export const VAULT_QUOTA_BYTES = 15 * 1024 * 1024 * 1024; // 15 GB

export interface VaultQuotaStatus {
  usedBytes: number;
  totalBytes: number;
  remainingBytes: number;
  percentUsed: number;
  isNearLimit: boolean;
}

export interface TripVaultBundle {
  schemaVersion: 2;
  userId: string;
  vaultGmail?: string;
  exportedAt: string;
  trip: Trip;
  days: ItineraryDay[];
  expenses: Expense[];
  notes: TripNote[];
  stays?: AccommodationStay[];
  transportLegs?: TransportLeg[];
  places?: Place[];
}

export interface VersionedEncryptedVaultEnvelope {
  schema: 'nikdhara-vault-v2';
  kdf: 'PBKDF2-SHA256';
  iterations: 100000;
  salt: string;
  payload: EncryptedPayload;
  exportedAt: string;
}

export async function packVersionedEncryptedVault(
  bundle: TripVaultBundle,
  passphrase: string
): Promise<VersionedEncryptedVaultEnvelope> {
  const salt = generateSaltBase64(16);
  const key = await deriveEncryptionKey(passphrase, salt);
  const payload = await encryptJson(bundle, key);
  return {
    schema: 'nikdhara-vault-v2',
    kdf: 'PBKDF2-SHA256',
    iterations: 100000,
    salt,
    payload,
    exportedAt: bundle.exportedAt,
  };
}

export async function unpackVersionedEncryptedVault(
  rawData: unknown,
  passphrase: string,
  legacyUserId?: string
): Promise<TripVaultBundle> {
  if (!rawData || typeof rawData !== 'object') {
    throw new Error('Invalid encrypted vault file format.');
  }
  const obj = rawData as Record<string, unknown>;
  if (obj.schema === 'nikdhara-vault-v2' && obj.salt && obj.payload) {
    const env = obj as unknown as VersionedEncryptedVaultEnvelope;
    const key = await deriveEncryptionKey(passphrase, env.salt);
    return decryptJson<TripVaultBundle>(env.payload, key);
  }
  if (obj.version === 1 && obj.iv && obj.ciphertext) {
    const fallbackSalt = `nikdhara:${legacyUserId || getActiveUserId()}`;
    const key = await deriveEncryptionKey(passphrase, fallbackSalt);
    return decryptJson<TripVaultBundle>(obj as unknown as EncryptedPayload, key);
  }
  throw new Error('Unsupported or corrupted NIKDHARA vault file.');
}

export function getVaultQuotaStatus(
  usedBytes: number,
  totalBytes = VAULT_QUOTA_BYTES
): VaultQuotaStatus {
  const safeUsed = Math.max(0, usedBytes);
  const safeTotal = Math.max(1, totalBytes);
  const remainingBytes = Math.max(0, safeTotal - safeUsed);
  const percentUsed = Math.min(100, Math.round((safeUsed / safeTotal) * 1000) / 10);
  return {
    usedBytes: safeUsed,
    totalBytes: safeTotal,
    remainingBytes,
    percentUsed,
    isNearLimit: percentUsed >= 85,
  };
}

export async function packAndEncryptTripVault(
  bundle: TripVaultBundle,
  key: CryptoKey
): Promise<EncryptedPayload> {
  return encryptJson(bundle, key);
}

export async function decryptTripVault(
  payload: EncryptedPayload,
  key: CryptoKey
): Promise<TripVaultBundle> {
  return decryptJson<TripVaultBundle>(payload, key);
}

/**
 * Post-trip storage compaction: keeps lightweight thumbnails & encrypted archive
 * references while trimming redundant oversized raw duplicates to save 15 GB quota.
 */
export function compactCompletedTripNotes(notes: TripNote[]): {
  compacted: TripNote[];
  bytesSaved: number;
} {
  let bytesSaved = 0;
  const compacted = notes.map((n) => {
    if (
      n.originalMediaUrl &&
      n.thumbnailUrl &&
      n.mediaDataUrl &&
      n.mediaDataUrl.length > 120_000
    ) {
      bytesSaved += n.mediaDataUrl.length - n.thumbnailUrl.length;
      return {
        ...n,
        mediaDataUrl: n.thumbnailUrl,
        photos: n.thumbnailUrl ? [n.thumbnailUrl] : n.photos,
      };
    }
    return n;
  });
  return { compacted, bytesSaved };
}

/**
 * Uploads an AES-256-GCM encrypted vault file into the user's Google Drive appDataFolder.
 * Requires a valid Google OAuth2 access token with `drive.appdata` or `drive.file` scope.
 */
export async function uploadEncryptedVaultToGoogleDrive(params: {
  accessToken: string;
  fileName: string;
  encryptedPayload: EncryptedPayload;
}): Promise<{ id: string; name: string; size?: string }> {
  const metadata = {
    name: params.fileName.endsWith('.nikdhara.enc')
      ? params.fileName
      : `${params.fileName}.nikdhara.enc`,
    parents: ['appDataFolder'],
    mimeType: 'application/json',
  };

  const boundary = `nikdhara_${Date.now()}`;
  const body =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/json\r\n\r\n` +
    `${JSON.stringify(params.encryptedPayload)}\r\n` +
    `--${boundary}--`;

  const res = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${params.accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body,
    }
  );

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Google Drive upload failed (${res.status}): ${errText}`);
  }

  return res.json();
}

export async function fetchGoogleDriveQuota(accessToken: string): Promise<VaultQuotaStatus> {
  const res = await fetch(
    'https://www.googleapis.com/drive/v3/about?fields=storageQuota',
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!res.ok) {
    throw new Error(`Could not fetch Google Drive quota (${res.status})`);
  }
  const data = await res.json();
  const used = Number(data?.storageQuota?.usage || 0);
  const limit = Number(data?.storageQuota?.limit || VAULT_QUOTA_BYTES);
  return getVaultQuotaStatus(used, limit);
}

export interface CompressionReportRow {
  noteId: string;
  fileName: string;
  originalBytes: number;
  compressedBytes: number;
  thumbnailBytes: number;
  savedPercent: number;
  driveFileId?: string;
  drivePath?: string;
  encrypted: boolean;
  status: 'pending' | 'uploaded' | 'skipped_duplicate' | 'failed';
  error?: string;
}

export interface DriveConnectionStatus {
  configured: boolean;
  missingKeys: string[];
  redirectUri: string;
  connected: boolean;
  email: string | null;
  connectedAt: string | null;
  quota: {
    limit: number;
    usage: number;
    usageInDrive: number;
  } | null;
  breakdown?: {
    photosBytes: number;
    photosCount: number;
    videosBytes: number;
    videosCount: number;
    archivesBytes: number;
    archivesCount: number;
    otherNikdharaBytes: number;
    otherNikdharaCount: number;
    totalNikdharaBytes: number;
  } | null;
  error?: string;
  offlineMode?: boolean;
}

export function calculateCompressionPercent(
  originalBytes: number,
  compressedBytes: number
): number {
  if (originalBytes <= 0) return 0;
  if (compressedBytes >= originalBytes) return 0;
  return Math.round(((originalBytes - compressedBytes) / originalBytes) * 1000) / 10;
}

export function buildCompressionReport(notes: TripNote[]): CompressionReportRow[] {
  return notes
    .filter(
      (n) =>
        (n.originalSizeBytes && n.originalSizeBytes > 0) ||
        (n.optimizedSizeBytes && n.optimizedSizeBytes > 0) ||
        Boolean(n.mediaDataUrl || n.originalMediaUrl)
    )
    .map((n) => {
      const orig = n.originalSizeBytes || 0;
      const comp = n.optimizedSizeBytes || (n.mediaDataUrl ? n.mediaDataUrl.length : 0);
      const thumb = n.thumbnailUrl ? n.thumbnailUrl.length : 0;
      return {
        noteId: n.id,
        fileName: n.title || `Memory_${n.id.slice(0, 6)}`,
        originalBytes: orig,
        compressedBytes: comp,
        thumbnailBytes: thumb,
        savedPercent: calculateCompressionPercent(orig, comp),
        status: 'pending' as const,
        encrypted: false,
      };
    });
}

export async function getDriveConnectionStatus(): Promise<DriveConnectionStatus> {
  const cachedHint = readCachedDriveStatusHint();
  const fallback: DriveConnectionStatus = cachedHint
    ? { ...cachedHint, configured: true, offlineMode: true }
    : {
        configured: false,
        connected: false,
        missingKeys: [],
        redirectUri: '',
        email: null,
        connectedAt: null,
        quota: null,
        offlineMode: true,
      };
  const endpoint = resolveDriveApiUrl('/api/gdrive/status');
  if (!endpoint) {
    return fallback;
  }
  const authHeaders = await buildDriveAuthHeaders();
  const tryFetchStatus = async (
    url: string,
    timeoutMs = 10000
  ): Promise<{ httpStatus: number; body: DriveConnectionStatus } | null> => {
    try {
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
      try {
        const res = await fetch(url, {
          cache: 'no-store',
          headers: authHeaders,
          signal: controller?.signal,
        });
        const parsed = await safeParseJson<DriveConnectionStatus>(res);
        if (!parsed) return null;
        return { httpStatus: res.status, body: parsed };
      } finally {
        if (timer) clearTimeout(timer);
      }
    } catch {
      return null;
    }
  };

  const primary = await tryFetchStatus(endpoint);
  if (!primary) {
    return fallback;
  }

  // On 401 (e.g., Supabase session still restoring on cold start), do not erase cached connected hint
  if (primary.httpStatus === 401) {
    if (cachedHint) {
      return {
        ...primary.body,
        connected: true,
        email: cachedHint.email,
        connectedAt: cachedHint.connectedAt,
        quota: cachedHint.quota || null,
      };
    }
    return primary.body;
  }

  if (primary.httpStatus >= 200 && primary.httpStatus < 300) {
    if (primary.body.connected && primary.body.email) {
      writeCachedDriveStatusHint(primary.body);
    } else if (!primary.body.connected) {
      clearCachedDriveStatusHint();
    }
  }
  return primary.body;
}

export function openDriveOAuthUrl(authUrl: string): { openedExternally: boolean } {
  if (typeof window === 'undefined' || !authUrl) {
    return { openedExternally: false };
  }
  if (isCapacitorNative()) {
    const nativeBridge = (window as unknown as {
      NikdharaNativeDownloader?: { openExternalBrowser?: (u: string) => boolean };
    })?.NikdharaNativeDownloader;
    if (nativeBridge?.openExternalBrowser?.(authUrl)) {
      return { openedExternally: true };
    }
    const opened = window.open(authUrl, '_system');
    if (opened) {
      return { openedExternally: true };
    }
  }
  window.location.href = authUrl;
  return { openedExternally: false };
}

export async function startDriveOAuthConnect(options?: {
  switchAccount?: boolean;
}): Promise<{
  configured: boolean;
  authUrl?: string;
  missingKeys?: string[];
  error?: string;
}> {
  const params = new URLSearchParams();
  if (isCapacitorNative()) params.set('platform', 'android');
  if (options?.switchAccount) params.set('switch', '1');
  const qs = params.toString() ? `?${params.toString()}` : '';
  const endpoint = resolveDriveApiUrl(`/api/gdrive/connect${qs}`);
  if (!endpoint) {
    return {
      configured: false,
      error:
        'Google Drive connection is temporarily unavailable. NIKDHARA is completing its Google integration setup. Your local memories remain safe.',
    };
  }
  try {
    const headers = await buildDriveAuthHeaders();
    const res = await fetch(endpoint, {
      cache: 'no-store',
      headers,
    });
    const parsed = await safeParseJson<{
      configured: boolean;
      authUrl?: string;
      missingKeys?: string[];
      error?: string;
    }>(res);
    if (res.status === 401) {
      return {
        configured: false,
        error: parsed?.error || 'Please sign in to your NIKDHARA account first, then connect Google Drive.',
      };
    }
    return (
      parsed || {
        configured: false,
        error:
          'Google Drive connection is temporarily unavailable. NIKDHARA is completing its Google integration setup. Your local memories remain safe.',
      }
    );
  } catch {
    return {
      configured: false,
      error:
        'Google Drive connection is temporarily unavailable. NIKDHARA is completing its Google integration setup. Your local memories remain safe.',
    };
  }
}

export async function disconnectGoogleDrive(): Promise<void> {
  clearCachedDriveStatusHint();
  const endpoint = resolveDriveApiUrl('/api/gdrive/disconnect');
  if (!endpoint) return;
  const headers = await buildDriveAuthHeaders();
  await fetch(endpoint, {
    method: 'POST',
    headers,
  }).catch(() => {});
}

export interface DriveBackupFileEntry {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  md5Checksum?: string;
  sha256Checksum?: string;
  webViewLink?: string;
  modifiedTime?: string;
}

export async function listDriveBackups(): Promise<DriveBackupFileEntry[]> {
  const endpoint = resolveDriveApiUrl('/api/gdrive/backups');
  if (!endpoint) {
    throw new Error('Google Drive server endpoint is not configured.');
  }
  const headers = await buildDriveAuthHeaders();
  const res = await fetch(endpoint, {
    cache: 'no-store',
    headers,
  });
  const parsed = await safeParseJson<{ ok?: boolean; files?: DriveBackupFileEntry[]; error?: string }>(res);
  if (!res.ok || !parsed?.ok) {
    throw new Error(parsed?.error || `Failed to list Google Drive backups (${res.status})`);
  }
  return parsed.files || [];
}

export async function downloadDriveBackupFile(
  fileId: string
): Promise<{ blob: Blob; filename: string; sha256?: string }> {
  const endpoint = resolveDriveApiUrl(
    `/api/gdrive/download?fileId=${encodeURIComponent(fileId)}&stream=1`
  );
  if (!endpoint) {
    throw new Error('Google Drive server endpoint is not configured.');
  }
  const headers = await buildDriveAuthHeaders();
  const res = await fetch(endpoint, { headers });
  if (!res.ok) {
    const errJson = await safeParseJson<{ error?: string }>(res);
    throw new Error(errJson?.error || `Download failed (${res.status})`);
  }
  const blob = await res.blob();
  const disp = res.headers.get('content-disposition') || '';
  const match = disp.match(/filename="([^"]+)"/);
  const filename = match?.[1] || `backup_${fileId}`;
  const sha256 = res.headers.get('x-nikdhara-sha256') || undefined;
  return { blob, filename, sha256 };
}

export interface DriveBackupSettings {
  autoBackup: boolean;
  wifiOnly: boolean;
  allowMobileData: boolean;
  includePhotos: boolean;
  includeVideos: boolean;
  includeDocuments: boolean;
}

const DEFAULT_BACKUP_SETTINGS: DriveBackupSettings = {
  autoBackup: false,
  wifiOnly: true,
  allowMobileData: false,
  includePhotos: true,
  includeVideos: true,
  includeDocuments: true,
};

export function loadDriveBackupSettings(userId: string): DriveBackupSettings {
  if (typeof window === 'undefined') return { ...DEFAULT_BACKUP_SETTINGS };
  try {
    const raw = localStorage.getItem(`nikdhara_gdrive_settings_${userId}`);
    if (!raw) return { ...DEFAULT_BACKUP_SETTINGS };
    return { ...DEFAULT_BACKUP_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_BACKUP_SETTINGS };
  }
}

export function saveDriveBackupSettings(
  userId: string,
  settings: DriveBackupSettings
): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(`nikdhara_gdrive_settings_${userId}`, JSON.stringify(settings));
  } catch {}
}

export async function uploadBlobToNikdharaDrive(params: {
  blob: Blob;
  fileName: string;
  tripName: string;
  dayLabel: string;
  variant:
    | 'Images'
    | 'Videos'
    | 'Documents'
    | 'Original'
    | 'Compressed'
    | 'Thumbnails'
    | 'Full_Backup'
    | 'Incremental_Backup'
    | 'Recovery_Metadata'
    | 'Encrypted_Backups'
    | 'Trip_Archives';
  sha256Checksum?: string;
}): Promise<{
  id: string;
  name: string;
  size: number;
  md5Checksum?: string;
  webViewLink?: string;
  folderPath: string;
  alreadyExists?: boolean;
}> {
  const endpoint = resolveDriveApiUrl('/api/gdrive/upload');
  if (!endpoint) {
    throw new Error('Google Drive server endpoint is not configured.');
  }
  const headers = await buildDriveAuthHeaders();
  // For files > 3.5 MB (e.g. MP4 videos), use direct resumable upload to Google Drive
  // to bypass Vercel's 4.5 MB serverless request payload limit.
  if (params.blob.size > 3.5 * 1024 * 1024) {
    try {
      const sessionRes = await fetch(resolveDriveApiUrl('/api/gdrive/upload-session'), {
        method: 'POST',
        headers: {
          ...headers,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          fileName: params.fileName,
          mimeType: params.blob.type || 'video/mp4',
          tripName: params.tripName,
          dayLabel: params.dayLabel,
          variant: params.variant,
          sha256Checksum: params.sha256Checksum,
        }),
      });
      const sessionJson = await safeParseJson<{ uploadUrl?: string; folderPath?: string }>(sessionRes);
      if (sessionRes.ok && sessionJson?.uploadUrl) {
        const putRes = await fetch(sessionJson.uploadUrl, {
          method: 'PUT',
          headers: {
            'Content-Type': params.blob.type || 'video/mp4',
          },
          body: params.blob,
        });
        const putJson = await safeParseJson<any>(putRes);
        if (putRes.ok && putJson?.id) {
          return {
            id: putJson.id,
            name: putJson.name || params.fileName,
            size: Number(putJson.size || params.blob.size),
            md5Checksum: putJson.md5Checksum,
            webViewLink: putJson.webViewLink,
            folderPath: sessionJson.folderPath || '',
          };
        }
      }
    } catch {
      // Fall back to standard server upload below if direct resumable PUT is blocked
    }
  }

  const form = new FormData();
  form.append('file', params.blob, params.fileName);
  form.append('tripName', params.tripName);
  form.append('dayLabel', params.dayLabel);
  form.append('variant', params.variant);
  if (params.sha256Checksum) {
    form.append('sha256Checksum', params.sha256Checksum);
  }

  const res = await fetch(resolveDriveApiUrl('/api/gdrive/upload'), {
    method: 'POST',
    headers,
    body: form,
  });
  const json = await safeParseJson<any>(res);
  if (!res.ok || !json) {
    throw new Error(json?.error || `Drive upload failed (${res.status})`);
  }
  return {
    ...json.file,
    folderPath: json.folderPath,
  };
}

export interface MigrationQueueItem {
  id: string;
  filename: string;
  sizeBytes: number;
  mimeType: string;
  sha256: string;
  isDuplicate: boolean;
  duplicateOf?: string;
  attempts: number;
  status: 'pending' | 'uploading' | 'uploaded' | 'skipped_duplicate' | 'failed';
  driveFileId?: string;
  folderPath?: string;
  uploadedBytes?: number;
  error?: string;
}

export async function runIdempotentDriveMigration(params: {
  items: MigrationQueueItem[];
  tripName: string;
  dayLabel?: string;
  maxRetries?: number;
  concurrency?: number;
  shouldPause?: () => boolean;
  uploader: (
    item: MigrationQueueItem
  ) => Promise<{ id: string; folderPath: string; uploadedBytes?: number }>;
  onProgress?: (updated: MigrationQueueItem[]) => void;
}): Promise<MigrationQueueItem[]> {
  const maxRetries = params.maxRetries ?? 2;
  const concurrency = Math.max(1, Math.min(6, params.concurrency ?? 4));
  const results = params.items.map((item) => ({ ...item }));

  const pendingIndices: number[] = [];
  for (let i = 0; i < results.length; i++) {
    const item = results[i];
    if (item.status === 'uploaded' || item.status === 'skipped_duplicate') {
      continue;
    }
    if (item.status === 'failed') {
      item.attempts = 0;
    }
    if (item.isDuplicate) {
      item.status = 'skipped_duplicate';
      continue;
    }
    pendingIndices.push(i);
  }
  params.onProgress?.([...results]);

  let cursor = 0;
  async function worker() {
    while (cursor < pendingIndices.length) {
      if (params.shouldPause?.()) {
        return;
      }
      const idx = pendingIndices[cursor++];
      const item = results[idx];
      let succeeded = false;
      while (item.attempts <= maxRetries && !succeeded) {
        try {
          item.attempts += 1;
          item.status = 'uploading';
          params.onProgress?.([...results]);
          const res = await params.uploader(item);
          item.driveFileId = res.id;
          item.folderPath = res.folderPath;
          item.uploadedBytes = res.uploadedBytes ?? item.sizeBytes;
          item.status = 'uploaded';
          item.error = undefined;
          succeeded = true;
        } catch (err) {
          item.error = err instanceof Error ? err.message : 'Upload failed';
          if (item.attempts > maxRetries) {
            item.status = 'failed';
          }
        }
        params.onProgress?.([...results]);
      }
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(concurrency, pendingIndices.length || 1) }, () => worker())
  );

  return results;
}
