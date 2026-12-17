import { ItineraryDay, Place, Trip, TripNote } from '@/types/trip';
import { resolveLocalMediaUrl } from './local-sync';
import { buildBudgetPdfBlob } from './budget-export';

export type MemoryMood = 'Happy' | 'Peaceful' | 'Emotional' | 'Spiritual' | 'Adventurous';

export interface DailyTimelineEntry {
  id: string;
  time: string;
  title: string;
  note?: string;
}

export interface RichMemoryMeta {
  mood?: MemoryMood;
  people?: string;
  foodNotes?: string;
  darshanNotes?: string;
  travelDetails?: string;
  isHighlight?: boolean;
  isPersonalOnly?: boolean;
  collectionIds?: string[];
  deletedAt?: string;
  timelineEvents?: DailyTimelineEntry[];
  // Cross-device cloud sync fields (carried safely in trip_notes.content)
  mediaType?: 'photo' | 'video' | 'story';
  memoryAlbum?: 'temples' | 'places' | 'food' | 'travel' | 'people';
  date?: string;
  time?: string;
  location?: string;
  dayNumber?: number;
  tags?: string[];
  isFavorite?: boolean;
  videoDuration?: string;
  originalMediaUrl?: string;
  thumbnailUrl?: string;
}

const META_MARKER = '\n<!--NIKDHARA_META:';
const META_TAG = '<!--NIKDHARA_META:';

export function parseMemoryMeta(note: TripNote): { cleanContent: string; meta: RichMemoryMeta } {
  const raw = note.content || '';
  const idx = raw.indexOf(META_TAG);
  if (idx < 0) {
    return {
      cleanContent: raw,
      meta: {
        isHighlight: Boolean(note.isPinned || note.isBookmark),
        deletedAt: note.localDeleted ? note.updatedAt : undefined,
      },
    };
  }
  const cleanContent = raw.slice(0, idx).replace(/\n+$/, '');
  const endIdx = raw.indexOf('-->', idx);
  const jsonStr =
    endIdx > idx
      ? raw.slice(idx + META_TAG.length, endIdx)
      : raw.slice(idx + META_TAG.length);
  try {
    const parsed = JSON.parse(jsonStr) as RichMemoryMeta;
    return { cleanContent, meta: parsed || {} };
  } catch {
    return { cleanContent, meta: {} };
  }
}

export function encodeMemoryContent(cleanContent: string, meta: RichMemoryMeta): string {
  const hasAny =
    meta.mood ||
    meta.people ||
    meta.foodNotes ||
    meta.darshanNotes ||
    meta.travelDetails ||
    meta.isHighlight ||
    meta.isPersonalOnly ||
    (meta.collectionIds && meta.collectionIds.length > 0) ||
    meta.deletedAt ||
    (meta.timelineEvents && meta.timelineEvents.length > 0) ||
    meta.mediaType ||
    meta.memoryAlbum ||
    meta.date ||
    meta.time ||
    meta.location ||
    meta.dayNumber !== undefined ||
    (meta.tags && meta.tags.length > 0) ||
    meta.isFavorite ||
    meta.videoDuration ||
    meta.originalMediaUrl ||
    meta.thumbnailUrl;
  if (!hasAny) return cleanContent.trim();
  return `${cleanContent.trim()}${META_MARKER}${JSON.stringify(meta)}-->`;
}

const MAX_SYNC_THUMB_CHARS = 260_000;

export function encodeTripNoteForCloud(note: Partial<TripNote>): string {
  const { cleanContent, meta } = parseMemoryMeta(note as TripNote);
  const rawThumb =
    (isUsableUrl(note.thumbnailUrl) ? note.thumbnailUrl : undefined) ||
    (isUsableUrl(note.mediaDataUrl) && !note.mediaDataUrl!.startsWith('data:video/')
      ? note.mediaDataUrl
      : undefined) ||
    meta.thumbnailUrl;
  const safeThumb =
    rawThumb && rawThumb.length <= MAX_SYNC_THUMB_CHARS ? rawThumb : meta.thumbnailUrl;

  const mergedMeta: RichMemoryMeta = {
    ...meta,
    mediaType: note.mediaType || meta.mediaType,
    memoryAlbum: note.memoryAlbum || meta.memoryAlbum,
    date: note.date || meta.date,
    time: note.time || meta.time,
    location: note.location || meta.location,
    dayNumber: note.dayNumber ?? meta.dayNumber,
    tags: note.tags && note.tags.length > 0 ? note.tags : meta.tags,
    isFavorite: note.isFavorite ?? meta.isFavorite,
    isHighlight: note.isPinned || note.isBookmark || meta.isHighlight || undefined,
    videoDuration: note.videoDuration || meta.videoDuration,
    originalMediaUrl: note.originalMediaUrl || meta.originalMediaUrl,
    thumbnailUrl: safeThumb,
  };
  return encodeMemoryContent(cleanContent, mergedMeta);
}

export function hydrateTripNoteFromCloud<T extends Partial<TripNote>>(note: T): T {
  const { meta } = parseMemoryMeta(note as TripNote);
  const thumb = note.thumbnailUrl || meta.thumbnailUrl;
  const originalUrl = note.originalMediaUrl || meta.originalMediaUrl;
  return {
    ...note,
    mediaType: note.mediaType || meta.mediaType,
    memoryAlbum: note.memoryAlbum || meta.memoryAlbum,
    date: note.date || meta.date,
    time: note.time || meta.time,
    location: note.location || meta.location,
    dayNumber: note.dayNumber ?? meta.dayNumber,
    tags: note.tags && note.tags.length > 0 ? note.tags : meta.tags,
    isFavorite: note.isFavorite ?? meta.isFavorite,
    isPinned: note.isPinned ?? meta.isHighlight,
    videoDuration: note.videoDuration || meta.videoDuration,
    originalMediaUrl: originalUrl,
    thumbnailUrl: thumb,
    mediaDataUrl: note.mediaDataUrl || thumb,
  };
}

function isUsableUrl(url?: string): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (!trimmed || trimmed.startsWith('blob:')) return false;
  return true;
}

export function hasActualMediaAttachment(note: TripNote): boolean {
  const { meta } = parseMemoryMeta(note);
  if (Array.isArray(note.photos) && note.photos.some((p) => isUsableUrl(p))) return true;
  if (isUsableUrl(note.mediaDataUrl)) return true;
  if (isUsableUrl(note.thumbnailUrl) || isUsableUrl(meta.thumbnailUrl)) return true;
  if (isUsableUrl(note.originalMediaUrl) || isUsableUrl(meta.originalMediaUrl)) return true;
  if (extractDriveFileId(note)) return true;
  return false;
}

export function inferMediaType(note: TripNote): 'photo' | 'video' | 'story' {
  const hasMedia = hasActualMediaAttachment(note);
  if (!hasMedia) {
    return 'story';
  }
  if (note.mediaType) return note.mediaType;
  if (
    note.mediaDataUrl?.startsWith('data:video/') ||
    note.videoDuration ||
    note.tags?.includes('video')
  ) {
    return 'video';
  }
  return 'photo';
}

export interface MemoryCountsBreakdown {
  total: number;
  photos: number;
  videos: number;
  withMedia: number;
  textOnly: number;
  trashed: number;
}

export function isEmptyOrOrphanedMemoryNote(note: TripNote): boolean {
  if (hasActualMediaAttachment(note)) return false;
  // If this record was a photo/video memory whose media attachment was deleted/purged, it is an orphaned stub
  if (
    note.mediaType === 'photo' ||
    note.mediaType === 'video' ||
    note.tags?.includes('photo') ||
    note.tags?.includes('video')
  ) {
    return true;
  }
  const { cleanContent } = parseMemoryMeta(note);
  const hasText = Boolean(cleanContent.trim() || (note.title || '').trim());
  return !hasText;
}

export function computeMemoryStats(notes: TripNote[]): MemoryCountsBreakdown {
  let total = 0;
  let photos = 0;
  let videos = 0;
  let withMedia = 0;
  let textOnly = 0;
  let trashed = 0;

  for (const n of notes) {
    const { meta } = parseMemoryMeta(n);
    if (n.localDeleted || meta.deletedAt) {
      trashed++;
      continue;
    }
    if (isEmptyOrOrphanedMemoryNote(n)) {
      continue;
    }
    total++;
    const kind = inferMediaType(n);
    if (kind === 'photo') {
      photos++;
      withMedia++;
    } else if (kind === 'video') {
      videos++;
      withMedia++;
    } else {
      textOnly++;
    }
  }

  return { total, photos, videos, withMedia, textOnly, trashed };
}

export function extractDriveFileId(note: TripNote): string | null {
  const raw = (note.originalMediaUrl || parseMemoryMeta(note).meta.originalMediaUrl || '').trim();
  if (raw.startsWith('gdrive:')) {
    const id = raw.slice('gdrive:'.length).trim();
    return id || null;
  }
  return null;
}

export function getMemoryThumbSrc(note: TripNote): string {
  const isVid = inferMediaType(note) === 'video';
  if (isUsableUrl(note.thumbnailUrl)) {
    return note.thumbnailUrl!;
  }
  const metaThumb = parseMemoryMeta(note).meta.thumbnailUrl;
  if (isUsableUrl(metaThumb)) {
    return metaThumb!;
  }
  if (
    isUsableUrl(note.mediaDataUrl) &&
    !note.mediaDataUrl!.startsWith('data:video/') &&
    (!note.mediaDataUrl!.startsWith('data:') || note.mediaDataUrl!.length <= 400_000)
  ) {
    return note.mediaDataUrl!;
  }
  if (
    note.photos &&
    note.photos.length > 0 &&
    isUsableUrl(note.photos[0]) &&
    (!note.photos[0].startsWith('data:') || note.photos[0].length <= 400_000)
  ) {
    return note.photos[0];
  }
  if (
    !isVid &&
    isUsableUrl(note.originalMediaUrl) &&
    !note.originalMediaUrl!.startsWith('gdrive:')
  ) {
    return resolveLocalMediaUrl(note.originalMediaUrl!);
  }
  const metaOrig = parseMemoryMeta(note).meta.originalMediaUrl;
  if (!isVid && isUsableUrl(metaOrig) && !metaOrig!.startsWith('gdrive:')) {
    return resolveLocalMediaUrl(metaOrig!);
  }
  return '';
}

export function getMemoryViewerSrc(note: TripNote, isOnline: boolean): { src: string; isOriginal: boolean } {
  const isVid = inferMediaType(note) === 'video';
  if (
    isOnline &&
    isUsableUrl(note.originalMediaUrl) &&
    !note.originalMediaUrl!.startsWith('gdrive:')
  ) {
    return { src: resolveLocalMediaUrl(note.originalMediaUrl!), isOriginal: true };
  }
  if (isUsableUrl(note.mediaDataUrl)) {
    if (!isVid || note.mediaDataUrl!.startsWith('data:video/') || note.mediaDataUrl!.startsWith('http') || note.mediaDataUrl!.startsWith('/api/')) {
      return { src: note.mediaDataUrl!, isOriginal: false };
    }
  }
  if (!isVid && note.photos && note.photos.length > 0 && isUsableUrl(note.photos[0])) {
    return { src: note.photos[0], isOriginal: false };
  }
  if (!isVid && isUsableUrl(note.thumbnailUrl)) {
    return { src: note.thumbnailUrl!, isOriginal: false };
  }
  return { src: '', isOriginal: false };
}

export interface DayMemorySummary {
  day: ItineraryDay;
  memories: TripNote[];
  photosCount: number;
  videosCount: number;
  storiesCount: number;
  coverSrc: string;
  hasMemories: boolean;
}

export function groupMemoriesByDay(notes: TripNote[], days: ItineraryDay[]): DayMemorySummary[] {
  const activeNotes = notes.filter(
    (n) => !n.localDeleted && !parseMemoryMeta(n).meta.deletedAt && !isEmptyOrOrphanedMemoryNote(n)
  );
  return [...days]
    .sort((a, b) => (a.dayNumber || 0) - (b.dayNumber || 0))
    .map((day, idx) => {
      const effectiveDayNum =
        typeof day.dayNumber === 'number' && Number.isFinite(day.dayNumber) && day.dayNumber > 0
          ? day.dayNumber
          : idx + 1;
      const dayMems = activeNotes.filter(
        (n) =>
          (Boolean(day.id) && n.dayId === day.id) ||
          (typeof n.dayNumber === 'number' && Number.isFinite(n.dayNumber) && n.dayNumber === effectiveDayNum) ||
          (Boolean(day.date) && Boolean(n.date) && n.date === day.date)
      );
      const photosCount = dayMems.filter((n) => inferMediaType(n) === 'photo').length;
      const videosCount = dayMems.filter((n) => inferMediaType(n) === 'video').length;
      const storiesCount = dayMems.filter((n) => inferMediaType(n) === 'story').length;
      let coverSrc = '';
      for (const m of dayMems) {
        const s = getMemoryThumbSrc(m);
        if (s) {
          coverSrc = s;
          break;
        }
      }
      if (!coverSrc && day.imageUrl && !day.imageUrl.startsWith('blob:')) {
        coverSrc = day.imageUrl;
      }
      return {
        day,
        memories: dayMems,
        photosCount,
        videosCount,
        storiesCount,
        coverSrc,
        hasMemories: dayMems.length > 0,
      };
    });
}

export interface TimePeriodGroup {
  label: string;
  items: TripNote[];
}

export function groupMemoriesByTimePeriod(notes: TripNote[]): TimePeriodGroup[] {
  const now = new Date();
  const todayStr = now.toISOString().slice(0, 10);
  const yesterday = new Date(now.getTime() - 86400000).toISOString().slice(0, 10);
  const weekAgo = now.getTime() - 7 * 86400000;
  const monthAgo = now.getTime() - 30 * 86400000;

  const buckets: Record<string, TripNote[]> = {
    Today: [],
    Yesterday: [],
    'This Week': [],
    'This Month': [],
    'Travel Archive': [],
  };

  const sorted = [...notes].sort((a, b) => {
    const da = a.date || a.createdAt || '';
    const db = b.date || b.createdAt || '';
    return db.localeCompare(da);
  });

  for (const n of sorted) {
    const dStr = (n.date || n.createdAt || '').slice(0, 10);
    const ts = new Date(dStr || n.createdAt).getTime();
    if (dStr === todayStr) buckets.Today.push(n);
    else if (dStr === yesterday) buckets.Yesterday.push(n);
    else if (!isNaN(ts) && ts >= weekAgo) buckets['This Week'].push(n);
    else if (!isNaN(ts) && ts >= monthAgo) buckets['This Month'].push(n);
    else buckets['Travel Archive'].push(n);
  }

  return Object.entries(buckets)
    .filter(([, items]) => items.length > 0)
    .map(([label, items]) => ({ label, items }));
}

export function generateSmartTravelStory(
  trip: Trip,
  days: ItineraryDay[],
  notes: TripNote[]
): { title: string; story: string; missingDays: ItineraryDay[] } {
  const activeNotes = notes.filter((n) => !n.localDeleted && !parseMemoryMeta(n).meta.deletedAt);
  const summaries = groupMemoriesByDay(activeNotes, days);
  const missingDays = summaries.filter((s) => !s.hasMemories).map((s) => s.day);
  const documentedDays = summaries.filter((s) => s.hasMemories);

  const places = Array.from(
    new Set(
      activeNotes
        .map((n) => n.location?.trim())
        .filter((x): x is string => Boolean(x))
    )
  );
  const photosTotal = activeNotes.filter((n) => inferMediaType(n) === 'photo').length;
  const videosTotal = activeNotes.filter((n) => inferMediaType(n) === 'video').length;

  const lines: string[] = [
    `${trip.title} — Travel Memory Book`,
    `Captured ${activeNotes.length} memories (${photosTotal} photos, ${videosTotal} videos) across ${documentedDays.length} documented day(s)${places.length ? ` including ${places.slice(0, 5).join(', ')}` : ''}.`,
    '',
  ];

  for (const d of documentedDays) {
    const highlights = d.memories.slice(0, 3).map((m) => m.title).join(' • ');
    lines.push(`Day ${String(d.day.dayNumber).padStart(2, '0')} (${d.day.title}): ${highlights}`);
  }

  if (activeNotes.length === 0) {
    lines.push('Start adding photos, videos, or daily journal reflections to build your travel story.');
  }

  return {
    title: `${trip.title} — Travel Story`,
    story: lines.join('\n'),
    missingDays,
  };
}

export function buildMemoryBookPdfBlob(trip: Trip, notes: TripNote[]): Blob {
  // Reuse clean PDF generator infrastructure with memory entries formatted cleanly
  const activeNotes = notes.filter((n) => !n.localDeleted && !parseMemoryMeta(n).meta.deletedAt);
  const pseudoExpenses = activeNotes.map((n, idx) => ({
    id: n.id,
    tripId: n.tripId,
    date: n.date || n.createdAt.slice(0, 10),
    title: `${n.title}${n.location ? ` (${n.location})` : ''}`,
    amount: idx + 1,
    category: 'Other' as const,
    paymentMethod: 'Cash' as const,
    isCashInflow: false,
    notes: parseMemoryMeta(n).cleanContent.slice(0, 60),
    createdAt: n.createdAt,
    updatedAt: n.updatedAt,
  }));
  return buildBudgetPdfBlob(trip, pseudoExpenses, {
    totalBudget: activeNotes.length,
    totalSpent: activeNotes.filter((n) => inferMediaType(n) === 'photo').length,
    remainingBalance: activeNotes.filter((n) => inferMediaType(n) === 'video').length,
  });
}

export async function renderScrapbookPngBlob(options: {
  title: string;
  subtitle: string;
  template: string;
  bgHex: string;
  stamp: string;
  items: { src: string; caption: string; date?: string; location?: string }[];
}): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = 1200;
  canvas.height = 1600;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');

  ctx.fillStyle = options.bgHex || '#FAF6ED';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Border frame
  ctx.strokeStyle = '#0B3528';
  ctx.lineWidth = 8;
  ctx.strokeRect(32, 32, canvas.width - 64, canvas.height - 64);

  // Header
  ctx.fillStyle = '#0B3528';
  ctx.font = 'bold 44px Georgia, serif';
  ctx.fillText(options.title.slice(0, 42), 72, 115);

  ctx.fillStyle = '#5c4d3c';
  ctx.font = '24px sans-serif';
  ctx.fillText(`${options.template} • ${options.subtitle}`.slice(0, 68), 72, 158);

  if (options.stamp) {
    ctx.fillStyle = '#0F5B44';
    ctx.fillRect(940, 74, 190, 54);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText(options.stamp.slice(0, 14), 962, 109);
  }

  const slots = options.items.slice(0, 4);
  const coords = [
    { x: 72, y: 210, w: 500, h: 580 },
    { x: 628, y: 210, w: 500, h: 580 },
    { x: 72, y: 850, w: 500, h: 580 },
    { x: 628, y: 850, w: 500, h: 580 },
  ];

  for (let i = 0; i < slots.length; i++) {
    const slot = slots[i];
    const box = coords[i];
    // Polaroid card
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(box.x, box.y, box.w, box.h);
    ctx.strokeStyle = '#E6D9C2';
    ctx.lineWidth = 3;
    ctx.strokeRect(box.x, box.y, box.w, box.h);

    if (slot.src) {
      try {
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const im = new Image();
          im.crossOrigin = 'anonymous';
          im.onload = () => resolve(im);
          im.onerror = reject;
          im.src = slot.src;
        });
        ctx.drawImage(img, box.x + 20, box.y + 20, box.w - 40, box.h - 120);
      } catch {
        ctx.fillStyle = '#E8F5EF';
        ctx.fillRect(box.x + 20, box.y + 20, box.w - 40, box.h - 120);
      }
    }

    ctx.fillStyle = '#1f2937';
    ctx.font = 'italic 22px Georgia, serif';
    ctx.fillText((slot.caption || 'Travel Memory').slice(0, 34), box.x + 24, box.y + box.h - 56);
    ctx.fillStyle = '#6b7280';
    ctx.font = '16px sans-serif';
    ctx.fillText(
      [slot.date, slot.location].filter(Boolean).join(' • ').slice(0, 42),
      box.x + 24,
      box.y + box.h - 24
    );
  }

  ctx.fillStyle = '#0B3528';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText('NIKDHARA — Digital Travel Memory Book', 72, 1520);

  return await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Failed to render scrapbook PNG'));
    }, 'image/png');
  });
}

export function groupMemoriesByPlace(
  notes: TripNote[],
  places: Place[]
): { location: string; state?: string; items: TripNote[]; visited: boolean }[] {
  const activeNotes = notes.filter((n) => !n.localDeleted && !parseMemoryMeta(n).meta.deletedAt);
  const map = new Map<string, { state?: string; items: TripNote[]; visited: boolean }>();

  for (const n of activeNotes) {
    const loc = (n.location || 'General Journey').trim();
    const entry = map.get(loc) || { items: [], visited: true };
    entry.items.push(n);
    map.set(loc, entry);
  }

  for (const p of places) {
    const key = (p.city || p.name || '').trim();
    if (!key) continue;
    const placeState = (p as { state?: string; region?: string }).state || (p as { region?: string }).region;
    if (!map.has(key)) {
      map.set(key, { state: placeState, items: [], visited: Boolean(p.isVisited) });
    } else {
      const existing = map.get(key)!;
      if (!existing.state && placeState) existing.state = placeState;
    }
  }

  return Array.from(map.entries()).map(([location, info]) => ({
    location,
    ...info,
  }));
}
