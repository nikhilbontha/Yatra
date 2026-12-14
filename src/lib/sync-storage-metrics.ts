import { db } from './db';
import { inferMediaType } from './memories-helpers';

export type StorageCategoryId =
  | 'photos'
  | 'videos'
  | 'tripData'
  | 'documents'
  | 'notes'
  | 'places'
  | 'resources';

export interface StorageCategoryStat {
  id: StorageCategoryId;
  label: string;
  subtitle?: string;
  bytes: number;
  items: number;
  percent: number;
}

export interface RealStorageBreakdown {
  totalLocalBytes: number;
  totalItems: number;
  categories: StorageCategoryStat[];
  deviceUsageBytes: number | null;
  deviceQuotaBytes: number | null;
}

export interface PendingCategoryCounts {
  photos: number;
  videos: number;
  documents: number;
  notes: number;
  places: number;
  others: number;
  total: number;
  failed: number;
}

export function formatStorageBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function estimateJsonBytes(value: unknown): number {
  try {
    return new Blob([JSON.stringify(value)]).size;
  } catch {
    try {
      return JSON.stringify(value).length;
    } catch {
      return 0;
    }
  }
}

async function measureCacheBucketBytes(cacheName: string): Promise<{ bytes: number; count: number }> {
  if (typeof window === 'undefined' || typeof caches === 'undefined') {
    return { bytes: 0, count: 0 };
  }
  try {
    const cache = await caches.open(cacheName);
    const keys = await cache.keys();
    let bytes = 0;
    for (const req of keys) {
      const res = await cache.match(req);
      if (!res) continue;
      const lenHeader = res.headers.get('content-length');
      if (lenHeader && Number(lenHeader) > 0) {
        bytes += Number(lenHeader);
      } else {
        const blob = await res.clone().blob();
        bytes += blob.size;
      }
    }
    return { bytes, count: keys.length };
  } catch {
    return { bytes: 0, count: 0 };
  }
}

export async function computeRealStorageBreakdown(): Promise<RealStorageBreakdown> {
  const [
    trips,
    days,
    items,
    legs,
    stays,
    bookings,
    expenses,
    documents,
    checklists,
    notes,
    places,
  ] = await Promise.all([
    db.trips.toArray().catch(() => []),
    db.itineraryDays.toArray().catch(() => []),
    db.itineraryItems.toArray().catch(() => []),
    db.transportLegs.toArray().catch(() => []),
    db.accommodations.toArray().catch(() => []),
    db.bookings.toArray().catch(() => []),
    db.expenses.toArray().catch(() => []),
    db.documents.toArray().catch(() => []),
    db.checklists.toArray().catch(() => []),
    db.notes.toArray().catch(() => []),
    db.places.toArray().catch(() => []),
  ]);

  let photoCount = 0;
  let photoBytes = 0;
  let videoCount = 0;
  let videoBytes = 0;
  let textNoteCount = 0;
  let textNoteBytes = 0;

  for (const n of notes) {
    if (n.localDeleted) continue;
    const type = inferMediaType(n);
    const estBytes =
      (n.optimizedSizeBytes && n.optimizedSizeBytes > 0
        ? n.optimizedSizeBytes
        : estimateJsonBytes(n));
    if (type === 'photo') {
      photoCount++;
      photoBytes += estBytes;
    } else if (type === 'video') {
      videoCount++;
      videoBytes +=
        n.originalSizeBytes && n.originalSizeBytes > 0 ? n.originalSizeBytes : estBytes;
    } else {
      textNoteCount++;
      textNoteBytes += estBytes;
    }
  }

  // Add disk-cached local videos from CacheStorage
  const localVideoCache = await measureCacheBucketBytes('nikdhara-local-videos');
  if (localVideoCache.bytes > videoBytes) {
    videoBytes = localVideoCache.bytes;
  }

  // Measure other offline CacheStorage buckets (maps/guides/offline assets)
  let resourceBytes = 0;
  let resourceCount = 0;
  if (typeof window !== 'undefined' && typeof caches !== 'undefined') {
    try {
      const names = await caches.keys();
      for (const name of names) {
        if (name === 'nikdhara-local-videos') continue;
        const stat = await measureCacheBucketBytes(name);
        resourceBytes += stat.bytes;
        resourceCount += stat.count;
      }
    } catch {
      // Ignore CacheStorage enumeration errors
    }
  }

  const tripDataRecords = [...trips, ...days, ...items, ...legs, ...stays, ...bookings, ...expenses];
  const tripDataCount = tripDataRecords.length;
  const tripDataBytes = estimateJsonBytes(tripDataRecords);

  const docCount = documents.length;
  const docBytes = estimateJsonBytes(documents);

  const notesAndChecklistsCount = textNoteCount + checklists.length;
  const notesAndChecklistsBytes = textNoteBytes + estimateJsonBytes(checklists);

  const placesCount = places.length;
  const placesBytes = estimateJsonBytes(places);

  const rawCategories: Array<Omit<StorageCategoryStat, 'percent'>> = [
    { id: 'photos', label: 'Photos & Memories', bytes: photoBytes, items: photoCount },
    { id: 'videos', label: 'Videos', bytes: videoBytes, items: videoCount },
    {
      id: 'tripData',
      label: 'Trip Data',
      subtitle: 'Itineraries, Routes, Plans',
      bytes: tripDataBytes,
      items: tripDataCount,
    },
    {
      id: 'documents',
      label: 'Documents',
      subtitle: 'Tickets, ID, PDF, etc',
      bytes: docBytes,
      items: docCount,
    },
    {
      id: 'notes',
      label: 'Notes & Journal',
      bytes: notesAndChecklistsBytes,
      items: notesAndChecklistsCount,
    },
    { id: 'places', label: 'Places & Bookmarks', bytes: placesBytes, items: placesCount },
    {
      id: 'resources',
      label: 'Travel Resources',
      subtitle: 'Maps, Guides, Offline Data',
      bytes: resourceBytes,
      items: resourceCount,
    },
  ];

  const totalLocalBytes = rawCategories.reduce((sum, c) => sum + c.bytes, 0);
  const totalItems = rawCategories.reduce((sum, c) => sum + c.items, 0);

  const categories: StorageCategoryStat[] = rawCategories.map((c) => ({
    ...c,
    percent: totalLocalBytes > 0 ? Number(((c.bytes / totalLocalBytes) * 100).toFixed(1)) : 0,
  }));

  let deviceUsageBytes: number | null = null;
  let deviceQuotaBytes: number | null = null;
  if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
    try {
      const est = await navigator.storage.estimate();
      if (typeof est.usage === 'number') deviceUsageBytes = est.usage;
      if (typeof est.quota === 'number') deviceQuotaBytes = est.quota;
    } catch {
      // Ignore unsupported storage.estimate
    }
  }

  return {
    totalLocalBytes,
    totalItems,
    categories,
    deviceUsageBytes,
    deviceQuotaBytes,
  };
}

export function computePendingByCategory(
  pendingItems: Array<{
    entity: string;
    recordId?: string;
    error?: string;
    mediaType?: string;
  }>,
  notesLookup?: Map<string, { mediaType?: string }>
): PendingCategoryCounts {
  const counts: PendingCategoryCounts = {
    photos: 0,
    videos: 0,
    documents: 0,
    notes: 0,
    places: 0,
    others: 0,
    total: pendingItems.length,
    failed: 0,
  };

  for (const item of pendingItems) {
    if (item.error) counts.failed++;
    const entity = item.entity;
    if (entity === 'documents') {
      counts.documents++;
    } else if (entity === 'places') {
      counts.places++;
    } else if (entity === 'checklists') {
      counts.notes++;
    } else if (entity === 'notes' || entity === 'trip_notes') {
      const noteType = item.mediaType || (item.recordId ? notesLookup?.get(item.recordId)?.mediaType : undefined);
      if (noteType === 'photo') counts.photos++;
      else if (noteType === 'video') counts.videos++;
      else counts.notes++;
    } else {
      counts.others++;
    }
  }

  return counts;
}
