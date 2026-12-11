import { db } from './db';
import {
  buildDriveAuthHeaders,
  downloadDriveBackupFile,
  getDriveConnectionStatus,
  resolveDriveApiUrl,
  uploadBlobToNikdharaDrive,
} from './gdrive-vault';
import { extractDriveFileId, inferMediaType } from './memories-helpers';
import { dataUrlToBlob, saveLocalVideoToCache } from './media-compress';
import { buildProfileTravelPdfBlob, DEFAULT_PDF_SECTIONS } from './profile-pdf-export';
import { buildZipBlobArchive, parseZipArchiveSafe, ZipBlobEntryInput } from './zip-export';
import { getActiveUserId } from './user-isolation';
import { generateUUID } from './uuid';
import { safeParseJson } from './safe-json';
import { getSupabaseClient } from './supabase';

export type TripArchiveStatus =
  | 'queued'
  | 'generating'
  | 'uploading'
  | 'verifying'
  | 'completed'
  | 'partial'
  | 'failed'
  | 'restore_in_progress'
  | 'restored';

export interface TripArchiveRecord {
  id: string;
  userId: string;
  tripId: string;
  tripName: string;
  archiveVersion: number;
  archiveFilename: string;
  archiveFormat: 'media_included' | 'manifest_only';
  idempotencyKey: string;
  supabaseBucket: string;
  supabaseStoragePath: string | null;
  supabaseVerified: boolean;
  supabaseVerifiedAt: string | null;
  driveFileId: string | null;
  driveFolderId: string | null;
  driveVerified: boolean;
  driveVerifiedAt: string | null;
  archiveSize: number;
  checksumSha256: string | null;
  itemCount: number;
  photoCount: number;
  videoCount: number;
  documentCount: number;
  missingMedia: Array<{ id: string; title: string; reason: string }>;
  status: TripArchiveStatus;
  lastError: string | null;
  restoreStatus: string | null;
  lastRestoredAt: string | null;
  snapshotCreatedAt: string;
  createdAt: string;
  completedAt: string | null;
  updatedAt: string;
}

export interface ArchiveManifestEntry {
  id: string;
  kind: 'photo' | 'video' | 'document' | 'data' | 'report';
  filename: string;
  mimeType: string;
  dayNumber?: number;
  checksumSha256: string;
  driveFileId?: string | null;
  storagePath?: string | null;
  zipPath: string;
  sizeBytes: number;
}

export interface TripArchiveManifest {
  schemaVersion: 1;
  archiveVersion: number;
  archiveFormat: 'media_included' | 'manifest_only';
  tripId: string;
  tripName: string;
  startDate?: string;
  endDate?: string;
  createdAt: string;
  counts: {
    days: number;
    items: number;
    transportLegs: number;
    accommodations: number;
    expenses: number;
    bookings: number;
    documents: number;
    checklists: number;
    notes: number;
    places: number;
    photos: number;
    videos: number;
  };
  entries: ArchiveManifestEntry[];
}

export async function computeSha256Hex(input: Blob | Uint8Array | string): Promise<string> {
  let bytes: Uint8Array;
  if (typeof input === 'string') {
    bytes = new TextEncoder().encode(input);
  } else if (input instanceof Blob) {
    bytes = new Uint8Array(await input.arrayBuffer());
  } else {
    bytes = input;
  }
  if (typeof crypto !== 'undefined' && crypto.subtle?.digest) {
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const hash = await crypto.subtle.digest('SHA-256', copy.buffer);
    return Array.from(new Uint8Array(hash))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return `len_${bytes.length}`;
}

function getLocalArchivesKey(userId: string): string {
  return `nikdhara_trip_archives_${userId || 'default'}`;
}

export function readLocalTripArchives(userId?: string): TripArchiveRecord[] {
  if (typeof localStorage === 'undefined') return [];
  const uid = userId || getActiveUserId();
  try {
    const raw = localStorage.getItem(getLocalArchivesKey(uid));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalTripArchive(record: TripArchiveRecord): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const list = readLocalTripArchives(record.userId);
    const idx = list.findIndex((a) => a.id === record.id || a.idempotencyKey === record.idempotencyKey);
    if (idx >= 0) {
      list[idx] = record;
    } else {
      list.unshift(record);
    }
    localStorage.setItem(getLocalArchivesKey(record.userId), JSON.stringify(list));
  } catch {
    // Ignore quota errors
  }
}

function mapServerArchiveRow(row: any): TripArchiveRecord {
  return {
    id: row.id,
    userId: row.user_id,
    tripId: row.trip_id,
    tripName: row.trip_name,
    archiveVersion: Number(row.archive_version || 1),
    archiveFilename: row.archive_filename,
    archiveFormat: row.archive_format === 'media_included' ? 'media_included' : 'manifest_only',
    idempotencyKey: row.idempotency_key,
    supabaseBucket: row.supabase_bucket || 'trip-archives',
    supabaseStoragePath: row.supabase_storage_path || null,
    supabaseVerified: Boolean(row.supabase_verified),
    supabaseVerifiedAt: row.supabase_verified_at || null,
    driveFileId: row.drive_file_id || null,
    driveFolderId: row.drive_folder_id || null,
    driveVerified: Boolean(row.drive_verified),
    driveVerifiedAt: row.drive_verified_at || null,
    archiveSize: Number(row.archive_size || 0),
    checksumSha256: row.checksum_sha256 || null,
    itemCount: Number(row.item_count || 0),
    photoCount: Number(row.photo_count || 0),
    videoCount: Number(row.video_count || 0),
    documentCount: Number(row.document_count || 0),
    missingMedia: Array.isArray(row.missing_media) ? row.missing_media : [],
    status: (row.status || 'queued') as TripArchiveStatus,
    lastError: row.last_error || null,
    restoreStatus: row.restore_status || null,
    lastRestoredAt: row.last_restored_at || null,
    snapshotCreatedAt: row.snapshot_created_at || row.created_at || new Date().toISOString(),
    createdAt: row.created_at || new Date().toISOString(),
    completedAt: row.completed_at || null,
    updatedAt: row.updated_at || new Date().toISOString(),
  };
}

async function persistArchiveMetadata(record: TripArchiveRecord): Promise<TripArchiveRecord> {
  writeLocalTripArchive(record);
  const endpoint = resolveDriveApiUrl('/api/archives');
  if (!endpoint) return record;
  try {
    const headers = await buildDriveAuthHeaders();
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        ...headers,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(record),
    });
    const json = await safeParseJson<{ ok?: boolean; archive?: any }>(res);
    if (res.ok && json?.archive) {
      const mapped = mapServerArchiveRow(json.archive);
      writeLocalTripArchive(mapped);
      return mapped;
    }
  } catch {
    // Keep local archive metadata when offline
  }
  return record;
}

export async function listTripArchives(tripId?: string): Promise<TripArchiveRecord[]> {
  const uid = getActiveUserId();
  const local = readLocalTripArchives(uid);
  const endpoint = resolveDriveApiUrl(
    tripId ? `/api/archives?tripId=${encodeURIComponent(tripId)}` : '/api/archives'
  );
  if (!endpoint) {
    return tripId ? local.filter((a) => a.tripId === tripId) : local;
  }
  try {
    const headers = await buildDriveAuthHeaders();
    const res = await fetch(endpoint, { headers });
    const json = await safeParseJson<{ ok?: boolean; archives?: any[] }>(res);
    if (res.ok && Array.isArray(json?.archives)) {
      const merged = new Map<string, TripArchiveRecord>();
      for (const item of local) merged.set(item.idempotencyKey, item);
      for (const row of json.archives) {
        const mapped = mapServerArchiveRow(row);
        merged.set(mapped.idempotencyKey, mapped);
      }
      const result = Array.from(merged.values()).sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt)
      );
      return tripId ? result.filter((a) => a.tripId === tripId) : result;
    }
  } catch {
    // Fall back to local archive cache
  }
  return tripId ? local.filter((a) => a.tripId === tripId) : local;
}

function sanitizeFilename(raw: string, fallback: string): string {
  const cleaned = (raw || '').replace(/[\\/:*?"<>|]/g, '_').trim();
  return cleaned || fallback;
}

async function uploadZipToSupabasePrivateStorage(params: {
  tripId: string;
  archiveVersion: number;
  archiveFilename: string;
  zipBlob: Blob;
}): Promise<string> {
  const endpoint = resolveDriveApiUrl('/api/archives/upload');
  if (!endpoint) {
    throw new Error('Archive upload endpoint not configured.');
  }
  const headers = await buildDriveAuthHeaders();
  const signRes = await fetch(endpoint, {
    method: 'POST',
    headers: {
      ...headers,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      tripId: params.tripId,
      archiveVersion: params.archiveVersion,
      archiveFilename: params.archiveFilename,
    }),
  });
  const signJson = await safeParseJson<{
    ok?: boolean;
    objectPath?: string;
    signedUrl?: string;
    error?: string;
  }>(signRes);
  if (!signRes.ok || !signJson?.signedUrl || !signJson?.objectPath) {
    throw new Error(signJson?.error || 'Failed to obtain Supabase Storage signed upload URL.');
  }

  const putRes = await fetch(signJson.signedUrl, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/zip',
    },
    body: params.zipBlob,
  });
  if (!putRes.ok) {
    throw new Error(`Supabase Storage upload failed (${putRes.status}).`);
  }
  return signJson.objectPath;
}

export type TripArchiveMode = 'complete_manifest' | 'complete_with_media' | 'data_only';

export interface TripArchivePreview {
  tripId: string;
  tripTitle: string;
  startDate?: string;
  endDate?: string;
  daysCount: number;
  activitiesCount: number;
  ticketsCount: number;
  documentsCount: number;
  staysCount: number;
  expensesCount: number;
  transportCount: number;
  checklistsCount: number;
  notesCount: number;
  placesCount: number;
  photosCount: number;
  videosCount: number;
  structuredDataBytes: number;
  documentsBytes: number;
  mediaBytes: number;
  estimatedManifestOnlyBytes: number;
  estimatedWithMediaBytes: number;
  warnings: string[];
}

export async function getTripArchivePreview(tripId: string): Promise<TripArchivePreview> {
  const trip = await db.trips.get(tripId);
  const [days, items, legs, stays, expenses, bookings, documents, checklists, notes, places] =
    await Promise.all([
      db.itineraryDays.where('tripId').equals(tripId).toArray().catch(() => []),
      db.itineraryItems.where('tripId').equals(tripId).toArray().catch(() => []),
      db.transportLegs.where('tripId').equals(tripId).toArray().catch(() => []),
      db.accommodations.where('tripId').equals(tripId).toArray().catch(() => []),
      db.expenses.where('tripId').equals(tripId).toArray().catch(() => []),
      db.bookings.where('tripId').equals(tripId).toArray().catch(() => []),
      db.documents.where('tripId').equals(tripId).toArray().catch(() => []),
      db.checklists.where('tripId').equals(tripId).toArray().catch(() => []),
      db.notes.where('tripId').equals(tripId).toArray().catch(() => []),
      db.places.where('tripId').equals(tripId).toArray().catch(() => []),
    ]);

  const activeNotes = notes.filter((n) => !n.localDeleted);
  const textNotes = activeNotes.filter((n) => inferMediaType(n) === 'story');
  const mediaNotes = activeNotes.filter((n) => {
    const t = inferMediaType(n);
    return t === 'photo' || t === 'video';
  });
  const photosCount = mediaNotes.filter((n) => inferMediaType(n) === 'photo').length;
  const videosCount = mediaNotes.filter((n) => inferMediaType(n) === 'video').length;

  const encoder = new TextEncoder();
  const structuredDataBytes = encoder.encode(
    JSON.stringify({ trip, days, items, legs, stays, expenses, bookings, checklists, textNotes, places })
  ).length;
  const documentsBytes = documents.reduce(
    (sum, d) => sum + Number(d.fileSize || (d.fileUrl ? d.fileUrl.length : 0) || 0),
    0
  );
  const mediaBytes = mediaNotes.reduce(
    (sum, m) =>
      sum +
      Number(
        m.originalSizeBytes ||
          (m as any).compressedSizeBytes ||
          (m.mediaDataUrl ? Math.round(m.mediaDataUrl.length * 0.75) : 0)
      ),
    0
  );

  const warnings: string[] = [];
  const driveMissingCount = mediaNotes.filter((m) => !extractDriveFileId(m)).length;
  if (driveMissingCount > 0) {
    warnings.push(`${driveMissingCount} media item(s) have no Google Drive file ID yet.`);
  }
  const docsMissingFile = documents.filter((d) => !d.storagePath && !d.fileUrl).length;
  if (docsMissingFile > 0) {
    warnings.push(`${docsMissingFile} document(s) have metadata only (no binary attached).`);
  }

  return {
    tripId,
    tripTitle: trip?.title || 'NIKDHARA Trip',
    startDate: trip?.startDate,
    endDate: trip?.endDate,
    daysCount: days.length,
    activitiesCount: items.length,
    ticketsCount: bookings.length,
    documentsCount: documents.length,
    staysCount: stays.length,
    expensesCount: expenses.length,
    transportCount: legs.length,
    checklistsCount: checklists.length,
    notesCount: textNotes.length,
    placesCount: places.length,
    photosCount,
    videosCount,
    structuredDataBytes,
    documentsBytes,
    mediaBytes,
    estimatedManifestOnlyBytes: structuredDataBytes + documentsBytes + 4096,
    estimatedWithMediaBytes: structuredDataBytes + documentsBytes + mediaBytes + 4096,
    warnings,
  };
}

export async function createCompletedTripArchive(params: {
  tripId: string;
  forceNewVersion?: boolean;
  archiveMode?: TripArchiveMode;
  onStage?: (status: TripArchiveStatus, detail?: string) => void;
}): Promise<TripArchiveRecord> {
  const { tripId, forceNewVersion = false, archiveMode = 'complete_manifest', onStage } = params;
  const userId = getActiveUserId();
  const trip = await db.trips.get(tripId);
  if (!trip) {
    throw new Error('Trip not found.');
  }
  if (trip.userId && trip.userId !== userId && userId !== 'default_local_user') {
    throw new Error('Trip ownership verification failed.');
  }

  const existingArchives = await listTripArchives(tripId);
  const latest = existingArchives[0];
  if (
    latest &&
    !forceNewVersion &&
    latest.status === 'completed' &&
    latest.supabaseVerified &&
    latest.driveVerified
  ) {
    return latest;
  }

  const nextVersion =
    latest && forceNewVersion
      ? latest.archiveVersion + 1
      : latest?.archiveVersion || 1;
  const idempotencyKey = `${userId}:${tripId}:v${nextVersion}`;
  const safeTripSlug = sanitizeFilename(trip.title || 'Trip', 'Trip').replace(/\s+/g, '_');
  const archiveFilename = `${safeTripSlug}_Complete_Backup_v${nextVersion}.zip`;
  const now = new Date().toISOString();

  let record: TripArchiveRecord = {
    id: latest && !forceNewVersion ? latest.id : generateUUID(),
    userId,
    tripId,
    tripName: trip.title || 'NIKDHARA Trip',
    archiveVersion: nextVersion,
    archiveFilename,
    archiveFormat: 'manifest_only',
    idempotencyKey,
    supabaseBucket: 'trip-archives',
    supabaseStoragePath: latest?.supabaseStoragePath || null,
    supabaseVerified: false,
    supabaseVerifiedAt: null,
    driveFileId: latest?.driveFileId || null,
    driveFolderId: latest?.driveFolderId || null,
    driveVerified: false,
    driveVerifiedAt: null,
    archiveSize: 0,
    checksumSha256: null,
    itemCount: 0,
    photoCount: 0,
    videoCount: 0,
    documentCount: 0,
    missingMedia: [],
    status: 'generating',
    lastError: null,
    restoreStatus: null,
    lastRestoredAt: null,
    snapshotCreatedAt: now,
    createdAt: latest && !forceNewVersion ? latest.createdAt : now,
    completedAt: null,
    updatedAt: now,
  };

  onStage?.('generating', 'Creating trip snapshot & collecting data...');
  record = await persistArchiveMetadata(record);

  const [days, items, legs, stays, expenses, bookings, documents, checklists, notes, places] =
    await Promise.all([
      db.itineraryDays.where('tripId').equals(tripId).toArray().catch(() => []),
      db.itineraryItems.where('tripId').equals(tripId).toArray().catch(() => []),
      db.transportLegs.where('tripId').equals(tripId).toArray().catch(() => []),
      db.accommodations.where('tripId').equals(tripId).toArray().catch(() => []),
      db.expenses.where('tripId').equals(tripId).toArray().catch(() => []),
      db.bookings.where('tripId').equals(tripId).toArray().catch(() => []),
      db.documents.where('tripId').equals(tripId).toArray().catch(() => []),
      db.checklists.where('tripId').equals(tripId).toArray().catch(() => []),
      db.notes.where('tripId').equals(tripId).toArray().catch(() => []),
      db.places.where('tripId').equals(tripId).toArray().catch(() => []),
    ]);

  const activeNotes = notes.filter((n) => !n.localDeleted);
  const driveStatus = await getDriveConnectionStatus().catch(() => ({
    connected: false,
    email: null,
    configured: false,
    quota: null,
  }));
  const supaClient = getSupabaseClient();

  const root = 'NIKDHARA_Trip_Archive';
  const zipEntries: ZipBlobEntryInput[] = [];
  const manifestEntries: ArchiveManifestEntry[] = [];
  const missingMedia: Array<{ id: string; title: string; reason: string }> = [];

  const pushJsonEntry = async (zipPath: string, data: unknown) => {
    const content = JSON.stringify(data, null, 2);
    const bytes = new TextEncoder().encode(content);
    const checksumSha256 = await computeSha256Hex(bytes);
    zipEntries.push({ name: zipPath, content: bytes });
    manifestEntries.push({
      id: zipPath,
      kind: 'data',
      filename: zipPath.split('/').pop() || 'data.json',
      mimeType: 'application/json',
      checksumSha256,
      zipPath,
      sizeBytes: bytes.length,
    });
  };

  await pushJsonEntry(`${root}/trip/trip-details.json`, trip);
  await pushJsonEntry(`${root}/trip/itinerary.json`, { days, items });
  await pushJsonEntry(`${root}/trip/transport.json`, legs);
  await pushJsonEntry(`${root}/trip/accommodation.json`, stays);
  await pushJsonEntry(`${root}/trip/expenses.json`, expenses);
  await pushJsonEntry(`${root}/trip/budget.json`, {
    totalBudget: (trip as any).totalBudget ?? (trip as any).budget ?? 0,
    totalSpent: expenses.reduce((s, e) => s + Number(e.amount || 0), 0),
    bookings,
  });
  await pushJsonEntry(`${root}/trip/documents.json`, documents);
  await pushJsonEntry(
    `${root}/trip/notes.json`,
    activeNotes.filter((n) => inferMediaType(n) === 'story')
  );
  await pushJsonEntry(`${root}/trip/journal.json`, activeNotes);
  await pushJsonEntry(`${root}/trip/checklists.json`, checklists);
  await pushJsonEntry(`${root}/trip/places.json`, places);

  try {
    const pdfBlob = buildProfileTravelPdfBlob({
      userName: trip.title || 'Traveler',
      userEmail: '',
      userBio: '',
      trips: [trip],
      activeTrip: trip,
      days,
      transportLegs: legs,
      stays,
      expenses,
      places,
      notes: activeNotes,
      savedDestinations: [],
      sections: { ...DEFAULT_PDF_SECTIONS },
    });
    const pdfChecksum = await computeSha256Hex(pdfBlob);
    const pdfPath = `${root}/reports/trip-summary.pdf`;
    zipEntries.push({ name: pdfPath, content: pdfBlob });
    manifestEntries.push({
      id: 'trip-summary-pdf',
      kind: 'report',
      filename: 'trip-summary.pdf',
      mimeType: 'application/pdf',
      checksumSha256: pdfChecksum,
      zipPath: pdfPath,
      sizeBytes: pdfBlob.size,
    });
  } catch {
    // Non-fatal if PDF canvas unavailable
  }

  let photoCount = 0;
  let videoCount = 0;
  let documentCount = 0;
  let packagedMediaCount = 0;
  let totalMediaCount = 0;

  const includeMediaBinaries = archiveMode === 'complete_with_media';
  const mediaManifestRows: Array<{
    id: string;
    title: string;
    mediaType: 'photo' | 'video';
    dayNumber: number;
    driveFileId: string | null;
    originalSizeBytes: number;
    mimeType: string;
  }> = [];

  // Collect media (Photos & Videos) + record Drive references in manifest
  for (const n of activeNotes) {
    const mType = inferMediaType(n);
    if (mType !== 'photo' && mType !== 'video') continue;
    totalMediaCount++;
    if (mType === 'photo') photoCount++;
    else videoCount++;

    const dayLabel = `Day_${String(n.dayNumber || 1).padStart(2, '0')}`;
    const folder = mType === 'video' ? 'Videos' : 'Photos';
    const ext = mType === 'video' ? 'mp4' : 'jpg';
    const fileName = `${sanitizeFilename(n.title || n.id, n.id)}.${ext}`;
    const zipPath = `${root}/media/${dayLabel}/${folder}/${fileName}`;
    const driveId = extractDriveFileId(n);

    mediaManifestRows.push({
      id: n.id,
      title: n.title || fileName,
      mediaType: mType,
      dayNumber: n.dayNumber || 1,
      driveFileId: driveId || null,
      originalSizeBytes: Number(n.originalSizeBytes || (n as any).compressedSizeBytes || 0),
      mimeType: mType === 'video' ? 'video/mp4' : 'image/jpeg',
    });

    if (!includeMediaBinaries) {
      if (driveId) {
        manifestEntries.push({
          id: n.id,
          kind: mType,
          filename: fileName,
          mimeType: mType === 'video' ? 'video/mp4' : 'image/jpeg',
          dayNumber: n.dayNumber || 1,
          checksumSha256: '',
          driveFileId: driveId,
          zipPath,
          sizeBytes: n.originalSizeBytes || 0,
        });
      }
      continue;
    }

    let mediaBlob: Blob | null = null;
    if (mType === 'video' && typeof caches !== 'undefined') {
      try {
        const cache = await caches.open('nikdhara-local-videos');
        const match = await cache.match(`/local-video/${encodeURIComponent(n.id)}`);
        if (match) mediaBlob = await match.blob();
      } catch {}
    }
    if (!mediaBlob && driveId && driveStatus.connected) {
      try {
        const dl = await downloadDriveBackupFile(driveId);
        mediaBlob = dl.blob;
      } catch {}
    }
    if (!mediaBlob && n.mediaDataUrl?.startsWith('data:')) {
      if (mType === 'photo' || n.mediaDataUrl.startsWith('data:video/')) {
        mediaBlob = dataUrlToBlob(n.mediaDataUrl);
      }
    }
    if (!mediaBlob && mType === 'photo' && n.thumbnailUrl?.startsWith('data:')) {
      mediaBlob = dataUrlToBlob(n.thumbnailUrl);
    }

    if (mediaBlob && mediaBlob.size > 0) {
      packagedMediaCount++;
      const checksumSha256 = await computeSha256Hex(mediaBlob);
      zipEntries.push({ name: zipPath, content: mediaBlob });
      manifestEntries.push({
        id: n.id,
        kind: mType,
        filename: fileName,
        mimeType: mediaBlob.type || (mType === 'video' ? 'video/mp4' : 'image/jpeg'),
        dayNumber: n.dayNumber || 1,
        checksumSha256,
        driveFileId: driveId,
        zipPath,
        sizeBytes: mediaBlob.size,
      });
    } else {
      missingMedia.push({
        id: n.id,
        title: n.title || fileName,
        reason: driveId
          ? driveStatus.connected
            ? 'Could not download file from Google Drive (manifest reference retained)'
            : 'Google Drive disconnected (manifest reference retained)'
          : 'Original media binary unavailable on this device',
      });
      if (driveId) {
        manifestEntries.push({
          id: n.id,
          kind: mType,
          filename: fileName,
          mimeType: mType === 'video' ? 'video/mp4' : 'image/jpeg',
          dayNumber: n.dayNumber || 1,
          checksumSha256: '',
          driveFileId: driveId,
          zipPath,
          sizeBytes: n.originalSizeBytes || 0,
        });
      }
    }
  }

  // Collect documents / ticket binaries from Supabase Storage ('trip-documents') or local dataUrl
  for (const doc of documents) {
    documentCount++;
    const fileName = sanitizeFilename(doc.fileName || doc.title || doc.id, `${doc.id}.pdf`);
    const zipPath = `${root}/documents/${fileName}`;
    let docBlob: Blob | null = null;
    const docUrl = doc.fileUrl || '';

    if (doc.storagePath && supaClient) {
      try {
        const { data: dlBlob } = await supaClient.storage
          .from((doc as any).storageBucket || 'trip-documents')
          .download(doc.storagePath);
        if (dlBlob) docBlob = dlBlob;
      } catch {}
    }
    if (!docBlob && docUrl.startsWith('gdrive:') && driveStatus.connected) {
      try {
        const dl = await downloadDriveBackupFile(docUrl.slice('gdrive:'.length));
        docBlob = dl.blob;
      } catch {}
    }
    if (!docBlob && docUrl.startsWith('data:')) {
      docBlob = dataUrlToBlob(docUrl);
    }

    if (docBlob && docBlob.size > 0) {
      const checksumSha256 = await computeSha256Hex(docBlob);
      zipEntries.push({ name: zipPath, content: docBlob });
      manifestEntries.push({
        id: doc.id,
        kind: 'document',
        filename: fileName,
        mimeType: doc.fileType || docBlob.type || 'application/pdf',
        checksumSha256,
        storagePath: doc.storagePath || null,
        zipPath,
        sizeBytes: docBlob.size,
      });
    } else {
      missingMedia.push({
        id: doc.id,
        title: doc.title || fileName,
        reason: 'Document binary not found in Supabase Storage or local cache',
      });
    }
  }

  await pushJsonEntry(`${root}/media-manifest.json`, mediaManifestRows);
  await pushJsonEntry(`${root}/archive-metadata.json`, {
    schemaVersion: 1,
    archiveVersion: nextVersion,
    archiveMode,
    tripId,
    tripName: trip.title || 'NIKDHARA Trip',
    snapshotCreatedAt: now,
  });

  const archiveFormat: 'media_included' | 'manifest_only' =
    includeMediaBinaries && (totalMediaCount === 0 || packagedMediaCount === totalMediaCount)
      ? 'media_included'
      : 'manifest_only';

  const manifest: TripArchiveManifest = {
    schemaVersion: 1,
    archiveVersion: nextVersion,
    archiveFormat,
    tripId,
    tripName: trip.title || 'NIKDHARA Trip',
    startDate: trip.startDate,
    endDate: trip.endDate,
    createdAt: new Date().toISOString(),
    counts: {
      days: days.length,
      items: items.length,
      transportLegs: legs.length,
      accommodations: stays.length,
      expenses: expenses.length,
      bookings: bookings.length,
      documents: documents.length,
      checklists: checklists.length,
      notes: activeNotes.length,
      places: places.length,
      photos: photoCount,
      videos: videoCount,
    },
    entries: manifestEntries,
  };

  const manifestBytes = new TextEncoder().encode(JSON.stringify(manifest, null, 2));
  zipEntries.unshift({ name: `${root}/manifest.json`, content: manifestBytes });

  const zipBlob = await buildZipBlobArchive(zipEntries);
  const checksumSha256 = await computeSha256Hex(zipBlob);

  onStage?.('uploading', 'Uploading ZIP to Supabase Storage & Google Drive...');
  record = {
    ...record,
    archiveFormat,
    archiveSize: zipBlob.size,
    checksumSha256,
    photoCount,
    videoCount,
    documentCount,
    itemCount: manifestEntries.length,
    missingMedia,
    status: 'uploading',
    updatedAt: new Date().toISOString(),
  };
  record = await persistArchiveMetadata(record);

  let supabaseStoragePath = record.supabaseStoragePath;
  let driveFileId = record.driveFileId;
  const uploadErrors: string[] = [];

  // Copy 1: Supabase Private Storage (`trip-archives`) — skip if already verified for this version
  if (!latest?.supabaseVerified || forceNewVersion || !supabaseStoragePath) {
    try {
      supabaseStoragePath = await uploadZipToSupabasePrivateStorage({
        tripId,
        archiveVersion: nextVersion,
        archiveFilename,
        zipBlob,
      });
    } catch (err: any) {
      uploadErrors.push(err?.message || 'Supabase Storage upload failed');
    }
  }

  // Copy 2: Google Drive (`NIKDHARA/Trip Archives/<Trip>/`) — skip if already verified for this version
  if (!latest?.driveVerified || forceNewVersion || !driveFileId) {
    if (driveStatus.connected) {
      try {
        const uploaded = await uploadBlobToNikdharaDrive({
          blob: zipBlob,
          fileName: archiveFilename,
          tripName: trip.title || 'NIKDHARA_Trip',
          dayLabel: `v${nextVersion}`,
          variant: 'Trip_Archives',
          sha256Checksum: checksumSha256,
        });
        if (uploaded?.id) {
          driveFileId = uploaded.id;
        } else {
          uploadErrors.push('Google Drive did not return a file ID.');
        }
      } catch (err: any) {
        uploadErrors.push(err?.message || 'Google Drive upload failed');
      }
    } else {
      uploadErrors.push('Google Drive is not connected.');
    }
  }

  onStage?.('verifying', 'Server verifying both archive copies...');
  record = await persistArchiveMetadata({
    ...record,
    supabaseStoragePath,
    driveFileId,
    status: 'verifying',
    lastError: uploadErrors.length > 0 ? uploadErrors.join(' | ') : null,
    updatedAt: new Date().toISOString(),
  });

  // Trigger trusted server-side dual-copy verification
  const verifyEndpoint = resolveDriveApiUrl('/api/archives/verify');
  if (verifyEndpoint) {
    try {
      const headers = await buildDriveAuthHeaders();
      const verifyRes = await fetch(verifyEndpoint, {
        method: 'POST',
        headers: {
          ...headers,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ archiveId: record.id }),
      });
      const verifyJson = await safeParseJson<{ archive?: any }>(verifyRes);
      if (verifyJson?.archive) {
        const mapped = mapServerArchiveRow(verifyJson.archive);
        writeLocalTripArchive(mapped);
        return mapped;
      }
    } catch {
      // Fall through to local non-completed record
    }
  }

  return record;
}

export async function downloadArchiveZipBlob(archive: TripArchiveRecord): Promise<Blob> {
  if (archive.driveFileId) {
    try {
      const { blob } = await downloadDriveBackupFile(archive.driveFileId);
      return blob;
    } catch {
      // Fall back to Supabase Storage signed download URL
    }
  }
  if (archive.supabaseStoragePath) {
    const endpoint = resolveDriveApiUrl(
      `/api/archives/download?archiveId=${encodeURIComponent(archive.id)}`
    );
    if (endpoint) {
      const headers = await buildDriveAuthHeaders();
      const res = await fetch(endpoint, { headers });
      const json = await safeParseJson<{ signedUrl?: string; error?: string }>(res);
      if (res.ok && json?.signedUrl) {
        const fileRes = await fetch(json.signedUrl);
        if (fileRes.ok) return fileRes.blob();
      }
    }
  }
  throw new Error('Could not download archive from Google Drive or Supabase Storage.');
}

export async function previewTripArchiveRestore(archive: TripArchiveRecord): Promise<{
  manifest: TripArchiveManifest;
  files: Map<string, Uint8Array>;
  hasExistingTrip: boolean;
}> {
  const blob = await downloadArchiveZipBlob(archive);
  if (archive.checksumSha256) {
    const actualSha = await computeSha256Hex(blob);
    if (actualSha !== archive.checksumSha256) {
      throw new Error('Archive checksum verification failed — file may be corrupted.');
    }
  }
  const files = parseZipArchiveSafe(await blob.arrayBuffer());
  const manifestBytes = files.get('NIKDHARA_Trip_Archive/manifest.json');
  if (!manifestBytes) {
    throw new Error('Invalid archive: manifest.json is missing.');
  }
  const manifest = JSON.parse(new TextDecoder().decode(manifestBytes)) as TripArchiveManifest;
  if (manifest.schemaVersion !== 1 || !manifest.tripId) {
    throw new Error('Unsupported or invalid archive manifest schema.');
  }
  const existingTrip = await db.trips.get(manifest.tripId);
  return {
    manifest,
    files,
    hasExistingTrip: Boolean(existingTrip),
  };
}

export async function restoreTripFromArchive(params: {
  archive: TripArchiveRecord;
  mode: 'new' | 'merge';
  extracted?: {
    manifest: TripArchiveManifest;
    files: Map<string, Uint8Array>;
  };
}): Promise<{
  tripId: string;
  tripName: string;
  mode: 'new' | 'merge';
  restoredCounts: Record<string, number>;
}> {
  const { archive, mode } = params;
  const { manifest, files } = params.extracted || (await previewTripArchiveRestore(archive));
  const decoder = new TextDecoder();
  const readJson = <T,>(path: string, fallback: T): T => {
    const bytes = files.get(path);
    if (!bytes) return fallback;
    try {
      return JSON.parse(decoder.decode(bytes)) as T;
    } catch {
      return fallback;
    }
  };

  const root = 'NIKDHARA_Trip_Archive';
  const origTrip = readJson<any>(`${root}/trip/trip-details.json`, null);
  if (!origTrip) {
    throw new Error('Archive missing trip-details.json');
  }
  const itinerary = readJson<{ days: any[]; items: any[] }>(`${root}/trip/itinerary.json`, {
    days: [],
    items: [],
  });
  const legs = readJson<any[]>(`${root}/trip/transport.json`, []);
  const stays = readJson<any[]>(`${root}/trip/accommodation.json`, []);
  const expenses = readJson<any[]>(`${root}/trip/expenses.json`, []);
  const docs = readJson<any[]>(`${root}/trip/documents.json`, []);
  const notes = readJson<any[]>(`${root}/trip/journal.json`, []);
  const checklists = readJson<any[]>(`${root}/trip/checklists.json`, []);
  const places = readJson<any[]>(`${root}/trip/places.json`, []);

  const targetTripId = mode === 'new' ? generateUUID() : origTrip.id;
  const userId = getActiveUserId();
  const now = new Date().toISOString();

  const dayIdMap = new Map<string, string>();
  const mappedDays = (itinerary.days || []).map((d) => {
    const newId = mode === 'new' ? generateUUID() : d.id;
    dayIdMap.set(d.id, newId);
    return { ...d, id: newId, tripId: targetTripId, updatedAt: now };
  });

  const mappedItems = (itinerary.items || []).map((it) => ({
    ...it,
    id: mode === 'new' ? generateUUID() : it.id,
    tripId: targetTripId,
    dayId: dayIdMap.get(it.dayId) || it.dayId,
    updatedAt: now,
  }));

  const mappedLegs = (legs || []).map((l) => ({
    ...l,
    id: mode === 'new' ? generateUUID() : l.id,
    tripId: targetTripId,
    updatedAt: now,
  }));

  const mappedStays = (stays || []).map((s) => ({
    ...s,
    id: mode === 'new' ? generateUUID() : s.id,
    tripId: targetTripId,
    updatedAt: now,
  }));

  const mappedExpenses = (expenses || []).map((e) => ({
    ...e,
    id: mode === 'new' ? generateUUID() : e.id,
    tripId: targetTripId,
    updatedAt: now,
  }));

  const mappedChecklists = (checklists || []).map((c) => ({
    ...c,
    id: mode === 'new' ? generateUUID() : c.id,
    tripId: targetTripId,
    dayId: c.dayId ? dayIdMap.get(c.dayId) || c.dayId : undefined,
    updatedAt: now,
  }));

  const mappedPlaces = (places || []).map((p) => ({
    ...p,
    id: mode === 'new' ? generateUUID() : p.id,
    tripId: targetTripId,
    updatedAt: now,
  }));

  const mappedDocs = (docs || []).map((d) => {
    const newDocId = mode === 'new' ? generateUUID() : d.id;
    return { ...d, id: newDocId, tripId: targetTripId, updatedAt: now };
  });

  const mappedNotes = [];
  for (const n of notes || []) {
    const newNoteId = mode === 'new' ? generateUUID() : n.id;
    const manifestEntry = manifest.entries.find((e) => e.id === n.id);
    if (manifestEntry && manifestEntry.kind === 'video') {
      const vidBytes = files.get(manifestEntry.zipPath);
      if (vidBytes) {
        const vidBlob = new Blob([new Uint8Array(vidBytes)], { type: manifestEntry.mimeType });
        await saveLocalVideoToCache(newNoteId, vidBlob);
      }
    }
    mappedNotes.push({
      ...n,
      id: newNoteId,
      tripId: targetTripId,
      dayId: n.dayId ? dayIdMap.get(n.dayId) || n.dayId : undefined,
      updatedAt: now,
    });
  }

  const restoredTrip = {
    ...origTrip,
    id: targetTripId,
    userId,
    title: mode === 'new' ? `${origTrip.title} (Restored)` : origTrip.title,
    updatedAt: now,
  };

  await db.trips.put(restoredTrip);
  if (mappedDays.length) await db.itineraryDays.bulkPut(mappedDays);
  if (mappedItems.length) await db.itineraryItems.bulkPut(mappedItems);
  if (mappedLegs.length) await db.transportLegs.bulkPut(mappedLegs);
  if (mappedStays.length) await db.accommodations.bulkPut(mappedStays);
  if (mappedExpenses.length) await db.expenses.bulkPut(mappedExpenses);
  if (mappedDocs.length) await db.documents.bulkPut(mappedDocs);
  if (mappedChecklists.length) await db.checklists.bulkPut(mappedChecklists);
  if (mappedPlaces.length) await db.places.bulkPut(mappedPlaces);
  if (mappedNotes.length) await db.notes.bulkPut(mappedNotes);

  await persistArchiveMetadata({
    ...archive,
    restoreStatus: 'restored',
    lastRestoredAt: now,
    updatedAt: now,
  });

  return {
    tripId: targetTripId,
    tripName: restoredTrip.title,
    mode,
    restoredCounts: {
      days: mappedDays.length,
      items: mappedItems.length,
      transportLegs: mappedLegs.length,
      accommodations: mappedStays.length,
      expenses: mappedExpenses.length,
      documents: mappedDocs.length,
      checklists: mappedChecklists.length,
      places: mappedPlaces.length,
      notes: mappedNotes.length,
    },
  };
}
