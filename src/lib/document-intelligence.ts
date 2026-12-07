import { BookingDocument, ItineraryDay } from '@/types/trip';

export type DocCategoryKey =
  | 'train'
  | 'bus'
  | 'flight'
  | 'stay'
  | 'id'
  | 'darshan'
  | 'insurance'
  | 'emergency'
  | 'permits'
  | 'other';

export interface DocCategoryMeta {
  key: DocCategoryKey;
  label: string;
  shortLabel: string;
  bgClass: string;
  textClass: string;
}

export const DOCUMENT_CATEGORIES: DocCategoryMeta[] = [
  { key: 'train', label: 'Train Tickets', shortLabel: 'Train Tickets', bgClass: 'bg-blue-50', textClass: 'text-blue-700' },
  { key: 'bus', label: 'Bus Tickets', shortLabel: 'Bus Tickets', bgClass: 'bg-emerald-50', textClass: 'text-emerald-700' },
  { key: 'flight', label: 'Flight Tickets', shortLabel: 'Flight Tickets', bgClass: 'bg-sky-50', textClass: 'text-sky-700' },
  { key: 'stay', label: 'Stay Bookings', shortLabel: 'Stay Bookings', bgClass: 'bg-amber-50', textClass: 'text-amber-700' },
  { key: 'id', label: 'ID Proofs', shortLabel: 'ID Proofs', bgClass: 'bg-indigo-50', textClass: 'text-indigo-700' },
  { key: 'darshan', label: 'Darshan Passes', shortLabel: 'Darshan Passes', bgClass: 'bg-orange-50', textClass: 'text-orange-700' },
  { key: 'insurance', label: 'Insurance', shortLabel: 'Insurance', bgClass: 'bg-teal-50', textClass: 'text-teal-700' },
  { key: 'emergency', label: 'Emergency Documents', shortLabel: 'Emergency Docs', bgClass: 'bg-rose-50', textClass: 'text-rose-700' },
  { key: 'permits', label: 'Travel Permits', shortLabel: 'Travel Permits', bgClass: 'bg-cyan-50', textClass: 'text-cyan-700' },
  { key: 'other', label: 'Other Files', shortLabel: 'Other Files', bgClass: 'bg-purple-50', textClass: 'text-purple-700' },
];

export function classifyDocumentCategory(doc: BookingDocument): DocCategoryKey {
  const titleLower = (doc.title || '').toLowerCase();
  const catLower = (doc.category || '').toLowerCase();
  const typeLower = (doc.docType || '').toLowerCase();
  const customTypeLower = (doc.type || '').toLowerCase();

  if (
    typeLower.includes('train') ||
    catLower.includes('train') ||
    customTypeLower.includes('train') ||
    titleLower.includes('train') ||
    titleLower.includes('express') ||
    titleLower.includes('sf ')
  ) {
    return 'train';
  }
  if (
    typeLower.includes('bus') ||
    catLower.includes('bus') ||
    customTypeLower.includes('bus') ||
    titleLower.includes('bus') ||
    titleLower.includes('msrtc') ||
    titleLower.includes('setc')
  ) {
    return 'bus';
  }
  if (
    typeLower.includes('flight') ||
    catLower.includes('flight') ||
    customTypeLower.includes('flight') ||
    titleLower.includes('flight') ||
    titleLower.includes('indigo') ||
    titleLower.includes('airways')
  ) {
    return 'flight';
  }
  if (
    typeLower.includes('hotel') ||
    catLower.includes('hotel') ||
    catLower.includes('stay') ||
    catLower.includes('accommodation') ||
    customTypeLower.includes('hotel') ||
    titleLower.includes('stay') ||
    titleLower.includes('hotel') ||
    titleLower.includes('accommodation') ||
    titleLower.includes('dharamshala') ||
    titleLower.includes('bhakta niwas') ||
    titleLower.includes('residency')
  ) {
    return 'stay';
  }
  if (
    typeLower.includes('id') ||
    catLower.includes('id') ||
    catLower.includes('identity') ||
    customTypeLower.includes('id') ||
    titleLower.includes('aadhaar') ||
    titleLower.includes('passport') ||
    titleLower.includes('pan card') ||
    titleLower.includes('voter') ||
    titleLower.includes('driving') ||
    titleLower.includes('yatri pass') ||
    titleLower.includes('id proof')
  ) {
    return 'id';
  }
  if (
    typeLower.includes('temple') ||
    catLower.includes('darshan') ||
    catLower.includes('temple') ||
    customTypeLower.includes('temple') ||
    titleLower.includes('darshan') ||
    titleLower.includes('aarti') ||
    titleLower.includes('theertham')
  ) {
    return 'darshan';
  }
  if (
    catLower.includes('insurance') ||
    typeLower.includes('insurance') ||
    titleLower.includes('insurance') ||
    titleLower.includes('policy')
  ) {
    return 'insurance';
  }
  if (
    catLower.includes('emergency') ||
    typeLower.includes('emergency') ||
    titleLower.includes('emergency') ||
    titleLower.includes('medical') ||
    titleLower.includes('helpline')
  ) {
    return 'emergency';
  }
  if (
    catLower.includes('permit') ||
    typeLower.includes('permit') ||
    titleLower.includes('permit') ||
    titleLower.includes('entry pass')
  ) {
    return 'permits';
  }
  return 'other';
}

export function isTripWideDocument(doc: BookingDocument): boolean {
  const cat = classifyDocumentCategory(doc);
  if (cat === 'id' || cat === 'insurance' || cat === 'emergency') return true;
  const notesLower = (doc.notes || '').toLowerCase();
  return notesLower.includes('[trip-wide]');
}

function normalizeDateToken(value?: string): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  const isoMatch = trimmed.match(/\d{4}-\d{2}-\d{2}/);
  if (isoMatch) return isoMatch[0];
  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    const y = parsed.getFullYear();
    const m = String(parsed.getMonth() + 1).padStart(2, '0');
    const d = String(parsed.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return null;
}

/**
 * Extracts explicit day assignments from `doc.dayId` plus `[days:day-1,day-2]` markers in notes,
 * and falls back to matching `travelDate`/`date` against `days`.
 */
export function getAssociatedDayIds(doc: BookingDocument, days: ItineraryDay[]): string[] {
  const matched = new Set<string>();

  if (doc.dayId) {
    matched.add(doc.dayId);
  }

  // Support many-to-many day tags stored safely in notes: [days:id1,id2]
  const multiMatch = (doc.notes || '').match(/\[days:([^\]]+)\]/i);
  if (multiMatch?.[1]) {
    for (const id of multiMatch[1].split(',').map(s => s.trim()).filter(Boolean)) {
      matched.add(id);
    }
  }

  // Check date match if no explicit dayId was assigned
  const docIso = normalizeDateToken(doc.travelDate) || normalizeDateToken(doc.date);
  if (docIso && days.length > 0) {
    for (const day of days) {
      if (day.date === docIso) {
        matched.add(day.id);
      }
    }
  }

  // Match "Day X" or "Day X – Y" in date/notes if days exist
  const dayRangeStr = `${doc.date || ''} ${doc.notes || ''}`;
  const rangeMatch = dayRangeStr.match(/day\s*(\d+)\s*[–-]\s*(\d+)/i);
  if (rangeMatch) {
    const startNum = parseInt(rangeMatch[1], 10);
    const endNum = parseInt(rangeMatch[2], 10);
    for (const day of days) {
      if (day.dayNumber >= startNum && day.dayNumber <= endNum) {
        matched.add(day.id);
      }
    }
  } else {
    const singleDayMatch = dayRangeStr.match(/\bday\s*(\d+)\b/i);
    if (singleDayMatch) {
      const num = parseInt(singleDayMatch[1], 10);
      const found = days.find(d => d.dayNumber === num);
      if (found) matched.add(found.id);
    }
  }

  return Array.from(matched);
}

export function getDocumentsForDay(
  docs: BookingDocument[],
  day: ItineraryDay | undefined,
  allDays: ItineraryDay[]
): {
  daySpecificDocs: BookingDocument[];
  tripWideDocs: BookingDocument[];
  combinedDocs: BookingDocument[];
} {
  if (!day) {
    return { daySpecificDocs: [], tripWideDocs: [], combinedDocs: [] };
  }
  const daySpecificDocs: BookingDocument[] = [];
  const tripWideDocs: BookingDocument[] = [];

  for (const doc of docs) {
    const associated = getAssociatedDayIds(doc, allDays);
    if (associated.includes(day.id)) {
      daySpecificDocs.push(doc);
    } else if (isTripWideDocument(doc)) {
      tripWideDocs.push(doc);
    }
  }

  return {
    daySpecificDocs,
    tripWideDocs,
    combinedDocs: [...daySpecificDocs, ...tripWideDocs],
  };
}

export function parseFileSizeBytes(fileSize?: number | string): number {
  if (typeof fileSize === 'number' && Number.isFinite(fileSize)) {
    return Math.max(0, fileSize);
  }
  if (typeof fileSize !== 'string' || !fileSize.trim()) return 0;
  const match = fileSize.trim().match(/^([\d.]+)\s*(b|kb|mb|gb)?$/i);
  if (!match) return 0;
  const num = parseFloat(match[1]);
  if (Number.isNaN(num)) return 0;
  const unit = (match[2] || 'b').toLowerCase();
  if (unit === 'gb') return Math.round(num * 1024 * 1024 * 1024);
  if (unit === 'mb') return Math.round(num * 1024 * 1024);
  if (unit === 'kb') return Math.round(num * 1024);
  return Math.round(num);
}

export function formatStorageSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export interface DuplicateCandidateGroup {
  key: string;
  docs: BookingDocument[];
}

export function findDuplicateDocumentCandidates(docs: BookingDocument[]): DuplicateCandidateGroup[] {
  const groups = new Map<string, BookingDocument[]>();
  for (const doc of docs) {
    const normTitle = (doc.title || '').trim().toLowerCase();
    const normFile = (doc.fileName || '').trim().toLowerCase();
    const size = parseFileSizeBytes(doc.fileSize);
    const key = normFile ? `${normFile}::${size}` : `${normTitle}::${size}`;
    const arr = groups.get(key) || [];
    arr.push(doc);
    groups.set(key, arr);
  }
  return Array.from(groups.entries())
    .filter(([, groupDocs]) => groupDocs.length > 1)
    .map(([key, groupDocs]) => ({ key, docs: groupDocs }));
}

export interface DocumentStorageSummary {
  totalFiles: number;
  totalBytes: number;
  quotaBytes: number;
  usedPercent: number;
  offlineFiles: number;
  offlineBytes: number;
  largestFiles: Array<{ doc: BookingDocument; bytes: number }>;
  duplicates: DuplicateCandidateGroup[];
}

export function computeDocumentStorageSummary(
  docs: BookingDocument[],
  quotaBytes = 1024 * 1024 * 1024 // 1 GB local vault display baseline
): DocumentStorageSummary {
  let totalBytes = 0;
  let offlineFiles = 0;
  let offlineBytes = 0;
  const sized: Array<{ doc: BookingDocument; bytes: number }> = [];

  for (const doc of docs) {
    const bytes = parseFileSizeBytes(doc.fileSize) || (doc.blobData ? Math.round(doc.blobData.length * 0.75) : 0);
    totalBytes += bytes;
    if (doc.offlineCached || doc.isOfflineAvailable) {
      offlineFiles++;
      offlineBytes += bytes;
    }
    sized.push({ doc, bytes });
  }

  sized.sort((a, b) => b.bytes - a.bytes);
  const usedPercent = quotaBytes > 0 ? Math.min(100, Math.round((totalBytes / quotaBytes) * 100)) : 0;

  return {
    totalFiles: docs.length,
    totalBytes,
    quotaBytes,
    usedPercent,
    offlineFiles,
    offlineBytes,
    largestFiles: sized.slice(0, 5),
    duplicates: findDuplicateDocumentCandidates(docs),
  };
}

export function getDocumentFormatBadge(doc: BookingDocument): string {
  const ft = (doc.fileType || '').toLowerCase();
  const fn = (doc.fileName || '').toLowerCase();
  if (doc.pdfBlob || doc.pdfUrl || ft.includes('pdf') || fn.endsWith('.pdf')) return 'PDF';
  if (doc.imageBlob || doc.imageUrl || ft.startsWith('image/') || /\.(png|jpe?g|webp|heic)$/.test(fn)) {
    return fn.endsWith('.png') || ft.includes('png') ? 'PNG' : 'JPG';
  }
  return 'FILE';
}

export interface DocumentReminderItem {
  id: string;
  docId: string;
  title: string;
  remindAt: string; // ISO datetime-local
  kind: 'departure' | 'checkin' | 'darshan' | 'expiry';
}

export function loadDocFavourites(tripId?: string): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(`nikdhara_doc_favs_${tripId || 'global'}`);
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

export function saveDocFavourites(tripId: string | undefined, ids: string[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`nikdhara_doc_favs_${tripId || 'global'}`, JSON.stringify(ids));
  } catch {
    // ignore storage quota
  }
}

export function loadDocReminders(tripId?: string): DocumentReminderItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(`nikdhara_doc_reminders_${tripId || 'global'}`);
    return raw ? (JSON.parse(raw) as DocumentReminderItem[]) : [];
  } catch {
    return [];
  }
}

export function saveDocReminders(tripId: string | undefined, items: DocumentReminderItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`nikdhara_doc_reminders_${tripId || 'global'}`, JSON.stringify(items));
  } catch {
    // ignore storage quota
  }
}

export function loadCustomDocCategories(tripId?: string): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(`nikdhara_doc_custom_cats_${tripId || 'global'}`);
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

export function saveCustomDocCategories(tripId: string | undefined, cats: string[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`nikdhara_doc_custom_cats_${tripId || 'global'}`, JSON.stringify(cats));
  } catch {
    // ignore storage quota
  }
}
