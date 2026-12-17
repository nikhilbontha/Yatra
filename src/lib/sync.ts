import { db, queueOfflineChange, getFullTripData, getAllTrips, getUserDeletedStayIds, getUserDeletedTransportIds, CONFIRMED_TRIP_ID } from './db';
import { getTripsForUser, scopeStorageKey } from './user-isolation';
import { getSupabaseClient } from './supabase';
import { ConflictItem, SyncQueueItem, Expense, BookingDocument, AccommodationStay, TransportLeg, ItineraryDay, ItineraryItem, Place, ChecklistItem, TripNote, Trip } from '@/types/trip';
import { SupabaseClient } from '@supabase/supabase-js';
import { toDeterministicUUID } from './seed-data';
import { encodeTripNoteForCloud, hydrateTripNoteFromCloud } from './memories-helpers';

export interface CloudRowCounts {
  trips: number;
  itineraryDays: number;
  itineraryItems: number;
  expenses: number;
  bookings: number;
  places: number;
  checklists: number;
  transportLegs: number;
  accommodations: number;
  notes: number;
  documents: number;
  budgetCategories?: number;
}

export interface SyncTableDetail {
  name: string;
  synced: number;
  pending: number;
  status: 'synced' | 'pending' | 'idle';
}

export type SyncQueueLane = 'structured' | 'documents' | 'media' | 'archives';

export type SyncProgressPhase =
  | 'idle'
  | 'checking_auth'
  | 'uploading'
  | 'downloading'
  | 'reconciling'
  | 'verifying'
  | 'completed'
  | 'partial'
  | 'failed'
  | 'offline'
  | 'unauthenticated';

export interface SyncProgressEvent {
  phase: SyncProgressPhase;
  detail: string;
  uploaded?: number;
  downloaded?: number;
}

const syncProgressListeners = new Set<(evt: SyncProgressEvent) => void>();
let currentSyncProgress: SyncProgressEvent = { phase: 'idle', detail: 'Idle' };

export function getCurrentSyncProgress(): SyncProgressEvent {
  return currentSyncProgress;
}

export function subscribeSyncProgress(listener: (evt: SyncProgressEvent) => void): () => void {
  syncProgressListeners.add(listener);
  listener(currentSyncProgress);
  return () => {
    syncProgressListeners.delete(listener);
  };
}

function emitSyncProgress(phase: SyncProgressPhase, detail: string, counts?: { uploaded?: number; downloaded?: number }) {
  currentSyncProgress = { phase, detail, ...counts };
  for (const listener of syncProgressListeners) {
    try {
      listener(currentSyncProgress);
    } catch { }
  }
}

export interface SyncLaneStatus {
  pending: number;
  failed: number;
  synced: number;
  lastError?: string;
}

export function classifySyncQueueLane(item: Pick<SyncQueueItem, 'entity' | 'payload'>): SyncQueueLane {
  if (item.entity === 'documents' || item.entity === 'bookings') {
    return 'documents';
  }
  if (item.entity === 'tripArchives') {
    return 'archives';
  }
  const p = item.payload || {};
  if (
    item.entity === 'notes' &&
    (p.mediaType === 'photo' ||
      p.mediaType === 'video' ||
      Boolean(p.driveFileId) ||
      Boolean(p.originalMediaUrl) ||
      (Array.isArray(p.photos) && p.photos.length > 0))
  ) {
    return 'media';
  }
  return 'structured';
}

export function createEmptyLaneStatuses(): Record<SyncQueueLane, SyncLaneStatus> {
  return {
    structured: { pending: 0, failed: 0, synced: 0 },
    documents: { pending: 0, failed: 0, synced: 0 },
    media: { pending: 0, failed: 0, synced: 0 },
    archives: { pending: 0, failed: 0, synced: 0 },
  };
}

/**
 * Reconcile a pulled cloud record against local Dexie while protecting any
 * pending/failed local mutation in `unsyncedRecordIds`. Creates an explicit
 * `ConflictItem` instead of silently overwriting unpushed local work.
 */
export async function reconcilePulledRecord<T extends { id: string; updatedAt?: string; createdAt?: string }>(params: {
  entity: ConflictItem['entity'];
  localRecord: T | undefined;
  cloudRecord: T;
  unsyncedRecordIds: Set<string>;
  conflicts: ConflictItem[];
  putRecord: (rec: T) => Promise<any>;
}): Promise<boolean> {
  const { entity, localRecord, cloudRecord, unsyncedRecordIds, conflicts, putRecord } = params;
  if (!localRecord) {
    await putRecord(cloudRecord);
    return true;
  }

  const remoteUpdated = new Date(cloudRecord.updatedAt || cloudRecord.createdAt || 0).getTime();
  const localUpdated = new Date(localRecord.updatedAt || localRecord.createdAt || 0).getTime();

  if (unsyncedRecordIds.has(cloudRecord.id)) {
    const conflictId = `conf-${entity}-${cloudRecord.id}`;
    if (!conflicts.some((c) => c.id === conflictId)) {
      conflicts.push({
        id: conflictId,
        entity,
        recordId: cloudRecord.id,
        localData: localRecord,
        cloudData: cloudRecord,
        localUpdatedAt: localRecord.updatedAt || localRecord.createdAt || new Date().toISOString(),
        cloudUpdatedAt: cloudRecord.updatedAt || cloudRecord.createdAt || new Date().toISOString(),
      });
    }
    return false;
  }

  if (remoteUpdated > localUpdated) {
    await putRecord(cloudRecord);
    return true;
  }

  return false;
}

export interface SyncResult {
  status: 'synced' | 'syncing' | 'offline' | 'unauthenticated' | 'conflict' | 'failed';
  pendingCount: number;
  syncedCount: number;
  conflicts: ConflictItem[];
  lastSyncedAt?: string;
  message?: string;
  error?: string;
  rowCounts?: CloudRowCounts;
  tableDetails?: SyncTableDetail[];
  laneStatuses?: Record<SyncQueueLane, SyncLaneStatus>;
  pendingItems?: Array<{
    id: string;
    entity: string;
    action: string;
    recordId: string;
    timestamp: string;
    error?: string;
  }>;
  failedItems?: Array<{
    entity: string;
    action: string;
    recordId?: string;
    title?: string;
    error?: string;
  }>;
}

/**
 * Map local Dexie entity names to Supabase PostgreSQL table names
 */
const ENTITY_TO_TABLE_MAP: Record<string, string> = {
  trips: 'trips',
  budgetCategories: 'budget_categories',
  itineraryDays: 'itinerary_days',
  itineraryItems: 'itinerary_items',
  expenses: 'expenses',
  bookings: 'bookings',
  documents: 'booking_documents',
  transportLegs: 'transport_legs',
  accommodations: 'accommodation_stays',
  places: 'places',
  checklists: 'checklist_items',
  notes: 'trip_notes',
};

/**
 * Dependency order for table inserts/upserts:
 * Parent tables must be inserted before child foreign key tables.
 */
export const TABLE_SYNC_ORDER = [
  'trips',
  'budget_categories',
  'itinerary_days',
  'itinerary_items',
  'places',
  'accommodation_stays',
  'transport_legs',
  'checklist_items',
  'trip_notes',
  'bookings',
  'expenses',
  'booking_documents',
];

/**
 * Sanitize a value for PostgreSQL:
 * Empty strings for UUID or DATE columns must be null.
 */
function sanitizeVal(val: any): any {
  if (val === undefined || val === '') return null;
  return val;
}

/**
 * Ensure a required PostgreSQL DATE column receives a valid YYYY-MM-DD string
 * (never an empty string "", which triggers PostgreSQL 22007).
 */
export function sanitizeRequiredDate(val: any, fallback: string): string {
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
      return trimmed.slice(0, 10);
    }
  }
  return fallback;
}

/**
 * Ensure a nullable PostgreSQL DATE column receives either YYYY-MM-DD or null.
 */
export function sanitizeNullableDate(val: any): string | null {
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
      return trimmed.slice(0, 10);
    }
  }
  return null;
}

function addDaysToIsoDate(baseIso: string, daysOffset: number): string {
  const [y, m, d] = baseIso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + daysOffset));
  return dt.toISOString().slice(0, 10);
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Validate and sanitize UUID format for PostgreSQL UUID columns.
 * Non-UUID strings (e.g. 'd1', invalid format) must return null to prevent 22P02 syntax errors.
 */
export function sanitizeUuid(val: any): string | null {
  if (!val || typeof val !== 'string') return null;
  const trimmed = val.trim();
  return UUID_REGEX.test(trimmed) ? trimmed : null;
}

/**
 * Normalize legacy 34-char deterministic activity UUIDs to valid 36-char canonical RFC 4122 UUIDs.
 */
export function canonicalizeTaskUuid(id: any): string {
  if (typeof id === 'string' && id.length === 34 && id.startsWith('00000000-0000-4000-8002-0000')) {
    return id.replace('00000000-0000-4000-8002-0000', '00000000-0000-4000-8002-000000');
  }
  return typeof id === 'string' ? id : '';
}

/**
 * Format local camelCase entity to exact PostgreSQL schema columns
 * matching 001_initial_schema.sql.
 *
 * CRITICAL RULE: Child tables (itinerary_days, itinerary_items, expenses, etc.)
 * DO NOT have a user_id column. Passing user_id causes PostgreSQL errors.
 */
export function formatRecordForPostgres(tableName: string, record: Record<string, any>, userId: string): Record<string, any> {
  const now = new Date().toISOString();

  switch (tableName) {
    case 'trips': {
      const fallbackStart = sanitizeRequiredDate(record.createdAt, now.slice(0, 10));
      const safeStartDate = sanitizeRequiredDate(record.startDate, fallbackStart);
      let safeEndDate = sanitizeRequiredDate(record.endDate, safeStartDate);
      if (safeEndDate < safeStartDate) {
        safeEndDate = safeStartDate;
      }
      return {
        id: toDeterministicUUID(record.id),
        user_id: userId,
        title: record.title,
        origin: record.origin,
        destination: record.destination,
        start_date: safeStartDate,
        end_date: safeEndDate,
        total_budget: Number(record.totalBudget || 0),
        emergency_reserve: Number(record.emergencyReserve || 0),
        opening_cash: Number(record.openingCash || 0),
        notes: sanitizeVal(record.notes),
        is_active: record.isActive !== false,
        created_at: record.createdAt || now,
        updated_at: record.updatedAt || now,
      };
    }

    case 'budget_categories':
      return {
        id: record.id,
        trip_id: record.tripId || record.trip_id,
        name: record.name,
        icon: record.icon || 'tag',
        allocated_amount: Number(record.allocatedAmount || record.allocated_amount || 0),
        created_at: record.createdAt || now,
      };

    case 'itinerary_days': {
      const dayNum = Math.max(1, Number(record.dayNumber || 1));
      const fallbackDayDate = addDaysToIsoDate('2026-06-01', dayNum - 1);
      return {
        id: toDeterministicUUID(record.id),
        trip_id: toDeterministicUUID(record.tripId || CONFIRMED_TRIP_ID),
        day_number: dayNum,
        date: sanitizeRequiredDate(record.date, fallbackDayDate),
        title: record.title,
        subtitle: sanitizeVal(record.subtitle),
        theme_type: record.themeType || 'Temple',
        details: sanitizeVal(record.details),
        location: sanitizeVal(record.location),
        status: record.status || 'Planned',
        created_at: record.createdAt || now,
        updated_at: record.updatedAt || now,
      };
    }

    case 'itinerary_items':
      return {
        id: toDeterministicUUID(canonicalizeTaskUuid(record.id)),
        trip_id: toDeterministicUUID(record.tripId || CONFIRMED_TRIP_ID),
        day_id: record.dayId ? toDeterministicUUID(record.dayId) : null,
        title: record.title,
        item_type: record.itemType || 'Task',
        time_estimate: sanitizeVal(record.timeEstimate),
        is_completed: Boolean(record.isCompleted),
        needs_verification: Boolean(record.needsVerification),
        verification_note: sanitizeVal(record.verificationNote),
        location: sanitizeVal(record.location),
        notes: sanitizeVal(record.notes),
        sort_order: Number(record.sortOrder || 0),
        created_at: record.createdAt || now,
        updated_at: record.updatedAt || now,
      };

    case 'expenses': {
      const VALID_CATEGORIES = ['Transport', 'Accommodation', 'Food', 'Temple / donation', 'Sightseeing', 'Shopping', 'Other'];
      const rawCategory = record.category || 'Other';
      const safeCategory = VALID_CATEGORIES.includes(rawCategory) ? rawCategory : 'Other';

      const VALID_PAYMENT_METHODS = ['Cash', 'UPI', 'Debit / credit card', 'Online booking', 'Other'];
      const rawMethod = record.paymentMethod || 'Cash';
      const safeMethod = VALID_PAYMENT_METHODS.includes(rawMethod) ? rawMethod : 'Other';

      return {
        id: record.id,
        trip_id: record.tripId,
        day_id: sanitizeUuid(record.dayId),
        date: sanitizeRequiredDate(record.date, now.slice(0, 10)),
        title: record.title,
        amount: Number(record.amount || 0),
        category: safeCategory,
        payment_method: safeMethod,
        destination: sanitizeVal(record.destination),
        notes: sanitizeVal(record.notes),
        is_cash_inflow: Boolean(record.isCashInflow),
        receipt_url: sanitizeVal(record.receiptUrl),
        created_at: record.createdAt || now,
        updated_at: record.updatedAt || now,
      };
    }

    case 'bookings':
      return {
        id: record.id,
        trip_id: record.tripId,
        title: record.title,
        booking_type: record.bookingType || 'Train',
        reference_pnr: sanitizeVal(record.referencePnr),
        provider: sanitizeVal(record.provider),
        booking_date: sanitizeNullableDate(record.bookingDate),
        departure_time: sanitizeVal(record.departureTime),
        arrival_time: sanitizeVal(record.arrivalTime),
        seat_details: sanitizeVal(record.seatDetails),
        status: record.status || 'Needs verification',
        notes: sanitizeVal(record.notes),
        created_at: record.createdAt || now,
        updated_at: record.updatedAt || now,
      };

    case 'booking_documents': {
      const validDocTypes = ['Train Ticket', 'Bus Ticket', 'Hotel Receipt', 'ID Proof', 'Temple Pass', 'Other'];
      const safeDocType = validDocTypes.includes(record.docType) ? record.docType : 'Other';
      const parsedSize = Number(record.fileSize);
      return {
        id: toDeterministicUUID(record.id),
        trip_id: toDeterministicUUID(record.tripId || CONFIRMED_TRIP_ID),
        booking_id: sanitizeUuid(record.bookingId),
        title: record.title,
        doc_type: safeDocType,
        file_name: record.fileName || 'ticket.pdf',
        file_size: Number.isFinite(parsedSize) ? Math.round(parsedSize) : null,
        file_type: sanitizeVal(record.fileType),
        storage_path: record.storagePath || `${userId}/${toDeterministicUUID(record.id)}.bin`,
        travel_date: sanitizeNullableDate(record.travelDate),
        notes: sanitizeVal(record.notes),
        created_at: record.createdAt || now,
        updated_at: record.updatedAt || now,
      };
    }

    case 'transport_legs': {
      const validModes = ['Train', 'State Bus', 'Local Bus', 'Shared Auto', 'Walking', 'Taxi', 'Other'];
      const safeMode = validModes.includes(record.mode) ? record.mode : 'Other';
      const validStatuses = ['Needs verification', 'Scheduled', 'Booked', 'Completed'];
      let safeStatus = record.status || 'Needs verification';
      if (safeStatus === 'Confirmed') safeStatus = 'Booked';
      if (!validStatuses.includes(safeStatus)) safeStatus = 'Needs verification';
      return {
        id: toDeterministicUUID(record.id),
        trip_id: toDeterministicUUID(record.tripId || CONFIRMED_TRIP_ID),
        day_id: record.dayId ? toDeterministicUUID(record.dayId) : null,
        from_location: record.fromLocation,
        to_location: record.toLocation,
        mode: safeMode,
        service_number: sanitizeVal(record.serviceNumber),
        departure_time: sanitizeVal(record.departureTime),
        arrival_time: sanitizeVal(record.arrivalTime),
        status: safeStatus,
        needs_verification: Boolean(record.needsVerification),
        booking_ref: sanitizeVal(record.bookingRef),
        notes: sanitizeVal(record.notes),
        created_at: record.createdAt || now,
        updated_at: record.updatedAt || now,
      };
    }

    case 'accommodation_stays': {
      const validStayTypes = ['Dharamshala', 'Budget Hotel', 'Ashram', 'Dormitory', 'Night Train', 'Other'];
      let safeStayType = record.stayType || 'Dharamshala';
      if (safeStayType === 'Hotel' || safeStayType === 'Guest House') safeStayType = 'Budget Hotel';
      if (!validStayTypes.includes(safeStayType)) safeStayType = 'Other';
      let encodedNotes = record.notes || '';
      const stayStatus = record.bookingStatus || record.status;
      if (stayStatus && !encodedNotes.includes(`[status:${stayStatus}]`)) {
        encodedNotes = encodedNotes.replace(/\[status:[^\]]+\]/g, '').trim();
        encodedNotes = encodedNotes ? `${encodedNotes} [status:${stayStatus}]` : `[status:${stayStatus}]`;
      }
      return {
        id: toDeterministicUUID(record.id),
        trip_id: toDeterministicUUID(record.tripId || CONFIRMED_TRIP_ID),
        name: record.name,
        stay_type: safeStayType,
        city: record.city,
        checkin_date: sanitizeNullableDate(record.checkinDate),
        checkout_date: sanitizeNullableDate(record.checkoutDate),
        estimated_cost: Number(record.estimatedCost || 0),
        contact_phone: sanitizeVal(record.contactPhone),
        address: sanitizeVal(record.address),
        booking_reference: sanitizeVal(record.bookingReference),
        notes: sanitizeVal(encodedNotes),
        created_at: record.createdAt || now,
        updated_at: record.updatedAt || now,
      };
    }

    case 'places': {
      const validPlaceTypes = ['Jyotirlinga', 'Temple', 'Cave', 'Ghat', 'Viewpoint', 'Heritage', 'Transit'];
      let safePlaceType = record.placeType || 'Jyotirlinga';
      if (safePlaceType === 'Sightseeing') safePlaceType = 'Viewpoint';
      else if (safePlaceType === 'City') safePlaceType = 'Heritage';
      else if (!validPlaceTypes.includes(safePlaceType)) safePlaceType = 'Temple';
      return {
        id: toDeterministicUUID(record.id),
        trip_id: toDeterministicUUID(record.tripId || CONFIRMED_TRIP_ID),
        name: record.name,
        city: record.city,
        place_type: safePlaceType,
        significance: sanitizeVal(record.significance),
        opening_hours: sanitizeVal(record.openingHours),
        dress_code: sanitizeVal(record.dressCode),
        darshan_type: sanitizeVal(record.darshanType),
        needs_verification: Boolean(record.needsVerification),
        map_url: sanitizeVal(record.mapUrl),
        notes: sanitizeVal(record.notes),
        created_at: record.createdAt || now,
        updated_at: record.updatedAt || now,
      };
    }

    case 'checklist_items': {
      const validCategories = ['Documents', 'Clothing', 'Medicines', 'Electronics', 'Toiletries', 'Gear', 'Pre-Trip Preparation'];
      let safeCategory = record.category || 'Documents';
      if (!validCategories.includes(safeCategory)) {
        if (safeCategory === 'Packing') safeCategory = 'Clothing';
        else if (safeCategory === 'Health' || safeCategory === 'Health & Safety') safeCategory = 'Medicines';
        else if (safeCategory === 'Preparation' || safeCategory === 'Pre-Trip') safeCategory = 'Pre-Trip Preparation';
        else if (safeCategory === 'Tech' || safeCategory === 'Gadgets') safeCategory = 'Electronics';
        else safeCategory = 'Documents';
      }
      return {
        id: toDeterministicUUID(record.id),
        trip_id: toDeterministicUUID(record.tripId || CONFIRMED_TRIP_ID),
        category: safeCategory,
        title: record.title,
        is_completed: Boolean(record.isCompleted),
        sort_order: Number(record.sortOrder || 0),
        created_at: record.createdAt || now,
        updated_at: record.updatedAt || now,
      };
    }

    case 'trip_notes': {
      const validCategories = ['General', 'Emergency', 'Travel Tip', 'Reflection', 'Contact'];
      let safeCategory = record.category || 'General';
      if (!validCategories.includes(safeCategory)) {
        if (safeCategory === 'Daily' || safeCategory === 'Experience') safeCategory = 'Reflection';
        else if (safeCategory === 'Reminder' || safeCategory === 'Temple Rules') safeCategory = 'Travel Tip';
        else if (safeCategory === 'Important') safeCategory = 'Emergency';
        else safeCategory = 'General';
      }
      return {
        id: record.id,
        trip_id: record.tripId,
        day_id: sanitizeUuid(record.dayId),
        title: (record.title || '').trim() || 'Memory',
        content: encodeTripNoteForCloud(record),
        category: safeCategory,
        created_at: record.createdAt || now,
        updated_at: record.updatedAt || now,
      };
    }

    default: {
      const result: Record<string, any> = {};
      for (const [key, val] of Object.entries(record)) {
        if (key === 'blobData' || key === 'tasks' || key === 'offlineCached') continue;
        const snakeKey = key.replace(/([A-Z])/g, '_$1').toLowerCase();
        result[snakeKey] = sanitizeVal(val);
      }
      return result;
    }
  }
}

/**
 * Format snake_case from PostgreSQL to camelCase for local TypeScript models
 */
export function toCamelCase(obj: Record<string, any>): Record<string, any> {
  const result: Record<string, any> = {};
  for (const [key, val] of Object.entries(obj)) {
    const camelKey = key.replace(/_([a-z])/g, (_, letter) => letter.toUpperCase());
    result[camelKey] = val;
  }
  return result;
}

/**
 * Query actual database row counts from Supabase to verify physical table state
 */
export async function fetchCloudRowCounts(client: SupabaseClient, tripId: string): Promise<CloudRowCounts> {
  const [
    { count: tripsCount, error: tErr },
    { count: daysCount, error: dErr },
    { count: itemsCount, error: iErr },
    { count: expCount, error: eErr },
    { count: bCount, error: bErr },
    { count: placesCount, error: pErr },
    { count: chkCount, error: cErr },
    { count: legsCount, error: lErr },
    { count: staysCount, error: sErr },
    { count: notesCount, error: nErr },
    { count: docCount, error: docErr },
    { count: bCatCount, error: bCatErr },
  ] = await Promise.all([
    client.from('trips').select('*', { count: 'exact', head: true }).eq('id', tripId),
    client.from('itinerary_days').select('*', { count: 'exact', head: true }).eq('trip_id', tripId),
    client.from('itinerary_items').select('*', { count: 'exact', head: true }).eq('trip_id', tripId),
    client.from('expenses').select('*', { count: 'exact', head: true }).eq('trip_id', tripId),
    client.from('bookings').select('*', { count: 'exact', head: true }).eq('trip_id', tripId),
    client.from('places').select('*', { count: 'exact', head: true }).eq('trip_id', tripId),
    client.from('checklist_items').select('*', { count: 'exact', head: true }).eq('trip_id', tripId),
    client.from('transport_legs').select('*', { count: 'exact', head: true }).eq('trip_id', tripId),
    client.from('accommodation_stays').select('*', { count: 'exact', head: true }).eq('trip_id', tripId),
    client.from('trip_notes').select('*', { count: 'exact', head: true }).eq('trip_id', tripId),
    client.from('booking_documents').select('*', { count: 'exact', head: true }).eq('trip_id', tripId),
    client.from('budget_categories').select('*', { count: 'exact', head: true }).eq('trip_id', tripId),
  ]);

  if (tErr) throw new Error(`Query trips failed: ${tErr.message} (Code: ${tErr.code})`);
  if (dErr) throw new Error(`Query itinerary_days failed: ${dErr.message} (Code: ${dErr.code})`);
  if (iErr) throw new Error(`Query itinerary_items failed: ${iErr.message} (Code: ${iErr.code})`);
  if (eErr) throw new Error(`Query expenses failed: ${eErr.message} (Code: ${eErr.code})`);
  if (bErr) throw new Error(`Query bookings failed: ${bErr.message} (Code: ${bErr.code})`);
  if (pErr) throw new Error(`Query places failed: ${pErr.message} (Code: ${pErr.code})`);
  if (cErr) throw new Error(`Query checklists failed: ${cErr.message} (Code: ${cErr.code})`);
  if (lErr) throw new Error(`Query transport_legs failed: ${lErr.message} (Code: ${lErr.code})`);
  if (sErr) throw new Error(`Query stays failed: ${sErr.message} (Code: ${sErr.code})`);
  if (nErr) throw new Error(`Query notes failed: ${nErr.message} (Code: ${nErr.code})`);
  if (docErr) throw new Error(`Query documents failed: ${docErr.message} (Code: ${docErr.code})`);

  return {
    trips: tripsCount ?? 0,
    itineraryDays: daysCount ?? 0,
    itineraryItems: itemsCount ?? 0,
    expenses: expCount ?? 0,
    bookings: bCount ?? 0,
    places: placesCount ?? 0,
    checklists: chkCount ?? 0,
    transportLegs: legsCount ?? 0,
    accommodations: staysCount ?? 0,
    notes: notesCount ?? 0,
    documents: docCount ?? 0,
    budgetCategories: bCatCount ?? 0,
  };
}

export interface MissingCloudRecordsCheck {
  needsImport: boolean;
  missingSummary: string[];
}

/**
 * Detect whether the active trip in Supabase is missing child entity records
 * (activities, places, transport, stays, checklists, or notes) compared to the local baseline.
 */
export async function checkMissingCloudRecords(
  client: SupabaseClient,
  tripId: string,
  local: {
    days: any[];
    places: any[];
    transportLegs: any[];
    accommodations: any[];
    checklists: any[];
    notes: any[];
  }
): Promise<MissingCloudRecordsCheck> {
  const allTasks = local.days.flatMap(d => d.tasks || []);
  const [
    { data: cloudDays, error: dErr },
    { data: cloudItems, error: iErr },
    { data: cloudPlaces, error: pErr },
    { data: cloudLegs, error: lErr },
    { data: cloudStays, error: sErr },
    { data: cloudChks, error: cErr },
    { data: cloudNotes, error: nErr },
    { data: cloudCategories, error: catErr },
  ] = await Promise.all([
    client.from('itinerary_days').select('id').eq('trip_id', tripId),
    client.from('itinerary_items').select('id').eq('trip_id', tripId),
    client.from('places').select('id').eq('trip_id', tripId),
    client.from('transport_legs').select('id').eq('trip_id', tripId),
    client.from('accommodation_stays').select('id').eq('trip_id', tripId),
    client.from('checklist_items').select('id').eq('trip_id', tripId),
    client.from('trip_notes').select('id').eq('trip_id', tripId),
    client.from('budget_categories').select('id').eq('trip_id', tripId),
  ]);

  if (dErr) throw new Error(`Query itinerary_days failed: ${dErr.message}`);
  if (iErr) throw new Error(`Query itinerary_items failed: ${iErr.message}`);
  if (pErr) throw new Error(`Query places failed: ${pErr.message}`);
  if (lErr) throw new Error(`Query transport_legs failed: ${lErr.message}`);
  if (sErr) throw new Error(`Query accommodation_stays failed: ${sErr.message}`);
  if (cErr) throw new Error(`Query checklist_items failed: ${cErr.message}`);
  if (nErr) throw new Error(`Query trip_notes failed: ${nErr.message}`);

  const cloudDayIds = new Set((cloudDays || []).map(r => r.id));
  const cloudItemIds = new Set((cloudItems || []).map(r => r.id));
  const cloudPlaceIds = new Set((cloudPlaces || []).map(r => r.id));
  const cloudLegIds = new Set((cloudLegs || []).map(r => r.id));
  const cloudStayIds = new Set((cloudStays || []).map(r => r.id));
  const cloudChkIds = new Set((cloudChks || []).map(r => r.id));
  const cloudNoteIds = new Set((cloudNotes || []).map(r => r.id));

  const missingDays = local.days.filter(d => !cloudDayIds.has(d.id));
  const missingTasks = allTasks.filter(t => !cloudItemIds.has(canonicalizeTaskUuid(t.id)));
  const missingPlaces = local.places.filter(p => !cloudPlaceIds.has(p.id) && !cloudPlaceIds.has(toDeterministicUUID(p.id)));
  const missingLegs = local.transportLegs.filter(l => !cloudLegIds.has(l.id));
  const missingStays = local.accommodations.filter(s => !cloudStayIds.has(s.id));
  const missingChks = local.checklists.filter(c => !cloudChkIds.has(c.id));
  const missingNotes = local.notes.filter(n => !cloudNoteIds.has(n.id));
  const missingCategories = !cloudCategories || cloudCategories.length === 0;

  const missing: string[] = [];
  if (missingDays.length > 0) missing.push(`days (${missingDays.length} missing)`);
  if (missingTasks.length > 0) missing.push(`activities (${missingTasks.length} missing)`);
  if (missingPlaces.length > 0) missing.push(`places (${missingPlaces.length} missing)`);
  if (missingLegs.length > 0) missing.push(`transport (${missingLegs.length} missing)`);
  if (missingStays.length > 0) missing.push(`accommodations (${missingStays.length} missing)`);
  if (missingChks.length > 0) missing.push(`checklists (${missingChks.length} missing)`);
  if (missingNotes.length > 0) missing.push(`notes (${missingNotes.length} missing)`);
  if (missingCategories) missing.push(`budget categories (missing)`);

  return {
    needsImport: missing.length > 0,
    missingSummary: missing,
  };
}

/**
 * Remap all local Dexie child records and pending syncQueue payloads from an old local
 * itinerary day ID to the canonical cloud itinerary day ID.
 */
export async function remapLocalDayId(oldDayId: string, canonicalDayId: string): Promise<void> {
  if (!oldDayId || !canonicalDayId || oldDayId === canonicalDayId) return;

  const tablesWithDayId: Array<{ table: any; required?: boolean }> = [
    { table: db.itineraryItems, required: true },
    { table: db.expenses },
    { table: db.transportLegs },
    { table: db.notes },
    { table: db.accommodations },
    { table: db.places },
    { table: db.checklists },
    { table: db.documents },
  ];

  for (const { table } of tablesWithDayId) {
    if (!table || typeof table.toArray !== 'function') continue;
    try {
      const rows = await table.toArray();
      for (const row of rows) {
        if (row?.dayId === oldDayId) {
          await table.put({ ...row, dayId: canonicalDayId });
        }
      }
    } catch {
      // Best-effort per table; ignore if table is unavailable in a minimal test mock
    }
  }

  try {
    const queueRows = await db.syncQueue.toArray();
    for (const q of queueRows) {
      if (q.status === 'synced') continue;
      if (q.entity === 'itineraryDays' && q.recordId === oldDayId) {
        await db.syncQueue.update(q.id, {
          recordId: canonicalDayId,
          payload: { ...(q.payload || {}), id: canonicalDayId },
        });
      } else if (q.payload?.dayId === oldDayId) {
        await db.syncQueue.update(q.id, {
          payload: { ...q.payload, dayId: canonicalDayId },
        });
      }
    }
  } catch {
    // Best-effort queue remap
  }
}

function mapCloudItineraryDayToLocal(rawDay: any, existingLocal?: Partial<ItineraryDay>): ItineraryDay {
  return {
    id: rawDay.id,
    tripId: rawDay.trip_id,
    dayNumber: Number(rawDay.day_number || existingLocal?.dayNumber || 1),
    date: rawDay.date || existingLocal?.date || '',
    title: rawDay.title || existingLocal?.title || `Day ${rawDay.day_number || 1}`,
    subtitle: rawDay.subtitle ?? existingLocal?.subtitle,
    location: rawDay.location || existingLocal?.location || '',
    originCity: existingLocal?.originCity,
    destinationCity: existingLocal?.destinationCity,
    themeType: (rawDay.theme_type || existingLocal?.themeType || 'Core Jyotirlinga') as any,
    tasks: existingLocal?.tasks || [],
    status: rawDay.status || existingLocal?.status || 'planned',
    details: rawDay.details ?? rawDay.notes ?? existingLocal?.details ?? undefined,
    imageUrl: rawDay.image_url || existingLocal?.imageUrl || undefined,
    createdAt: rawDay.created_at || existingLocal?.createdAt || new Date().toISOString(),
    updatedAt: rawDay.updated_at || existingLocal?.updatedAt || new Date().toISOString(),
  };
}

/**
 * Reconcile a local itinerary day against Supabase `itinerary_days` across all three
 * unique keys: primary `id`, `(trip_id, day_number)` (`unique_trip_day`), and
 * `(trip_id, date)` (`unique_trip_date`). Converges local Dexie and child `dayId`
 * references onto the canonical cloud `id` without throwing 23505.
 */
export async function reconcileItineraryDayConflict(
  client: SupabaseClient,
  userId: string,
  tripId: string,
  localDay: ItineraryDay,
  cloudDaysCache?: any[]
): Promise<{ canonicalId: string; remappedFrom: string | null; synced: boolean }> {
  const safeTripId = toDeterministicUUID(tripId || localDay.tripId || CONFIRMED_TRIP_ID);
  let cloudDays = cloudDaysCache;
  if (!cloudDays) {
    const { data, error } = await client
      .from('itinerary_days')
      .select('*')
      .eq('trip_id', safeTripId);
    if (error) {
      throw new Error(`Failed checking cloud itinerary days: ${error.message}`);
    }
    cloudDays = data || [];
  }

  const formatted = formatRecordForPostgres('itinerary_days', { ...localDay, tripId: safeTripId }, userId);
  const detId = toDeterministicUUID(localDay.id);

  const findMatch = (rows: any[]) =>
    rows.find((d) => d.id === localDay.id || d.id === detId) ||
    rows.find((d) => Number(d.day_number) === Number(formatted.day_number)) ||
    rows.find((d) => Boolean(formatted.date) && d.date === formatted.date);

  let match = findMatch(cloudDays);

  if (!match) {
    const { error: upsertErr } = await client.from('itinerary_days').upsert(formatted, { onConflict: 'id' });
    if (!upsertErr) {
      cloudDays.push(formatted);
      return { canonicalId: formatted.id, remappedFrom: null, synced: true };
    }
    if (upsertErr.code === '23505' || upsertErr.message?.includes('23505')) {
      const { data: refreshed, error: refreshErr } = await client
        .from('itinerary_days')
        .select('*')
        .eq('trip_id', safeTripId);
      if (refreshErr) {
        throw new Error(`Cloud sync error on 'itinerary_days': ${upsertErr.message} (Code: ${upsertErr.code})`);
      }
      cloudDays = refreshed || [];
      match = findMatch(cloudDays);
      if (!match) {
        throw new Error(`Cloud sync error on 'itinerary_days': ${upsertErr.message} (Code: ${upsertErr.code})`);
      }
    } else {
      throw new Error(`Cloud sync error on 'itinerary_days': ${upsertErr.message} (Code: ${upsertErr.code || 'unknown'})`);
    }
  }

  const canonicalId = match.id;
  const isExactIdMatch = localDay.id === canonicalId || detId === canonicalId;
  const remappedFrom = isExactIdMatch ? null : localDay.id;

  if (remappedFrom) {
    await remapLocalDayId(remappedFrom, canonicalId);
    try {
      if (typeof db.itineraryDays?.delete === 'function') {
        await db.itineraryDays.delete(remappedFrom);
      }
    } catch {
      // Ignore if already removed
    }
  }

  // If the cloud row matched by exact ID and has no timestamps (e.g., minimal projection), preserve it without re-upserting
  if (isExactIdMatch && !match.updated_at && !match.created_at) {
    return { canonicalId, remappedFrom: null, synced: false };
  }

  const remoteUpdated = new Date(match.updated_at || match.created_at || 0).getTime();
  const localUpdated = new Date(localDay.updatedAt || localDay.createdAt || 0).getTime();

  if (localUpdated > remoteUpdated) {
    const canonicalLocal: ItineraryDay = { ...localDay, id: canonicalId, tripId: safeTripId };
    if (typeof db.itineraryDays?.put === 'function') {
      await db.itineraryDays.put(canonicalLocal);
    }
    const updatePayload = formatRecordForPostgres('itinerary_days', canonicalLocal, userId);
    // Avoid colliding with another cloud day's unique_trip_day or unique_trip_date
    const otherSameDayNum = cloudDays.some((d) => d.id !== canonicalId && Number(d.day_number) === Number(updatePayload.day_number));
    if (otherSameDayNum && match.day_number != null) {
      updatePayload.day_number = match.day_number;
    }
    const otherSameDate = cloudDays.some((d) => d.id !== canonicalId && d.date === updatePayload.date);
    if (otherSameDate && match.date) {
      updatePayload.date = match.date;
    }
    const { error: updateErr } = await client.from('itinerary_days').upsert(updatePayload, { onConflict: 'id' });
    if (updateErr) {
      throw new Error(`Cloud sync error on 'itinerary_days': ${updateErr.message} (Code: ${updateErr.code || 'unknown'})`);
    }
    return { canonicalId, remappedFrom, synced: true };
  }

  const mergedLocal = mapCloudItineraryDayToLocal(match, localDay);
  if (typeof db.itineraryDays?.put === 'function') {
    await db.itineraryDays.put(mergedLocal);
  }
  return { canonicalId, remappedFrom, synced: false };
}

/**
 * Safely import existing local IndexedDB records into Supabase for the authenticated user.
 * Preserves local data, avoids duplicate trips, and satisfies all RLS policies and foreign keys.
 * Uses exact primary-key ID checks to ensure complete, conflict-safe synchronization.
 */
export async function safeInitialCloudImport(
  client: SupabaseClient,
  userId: string,
  tripId: string
): Promise<{ importedCount: number; message: string }> {
  if (!tripId) {
    return { importedCount: 0, message: 'No trip selected for import' };
  }
  let local = await getFullTripData(tripId);
  if (!local.trip) {
    return { importedCount: 0, message: 'Local trip not found' };
  }
  // Never import a trip belonging to another user or default-user seed into a new user's cloud account
  if (local.trip.userId && local.trip.userId !== userId) {
    return { importedCount: 0, message: 'Skipped import for non-owned local trip' };
  }
  let importedCount = 0;

  // 1. Check if the parent trip row exists in Supabase
  const { data: existingCloudTrip, error: checkTripError } = await client
    .from('trips')
    .select('id, user_id, created_at, total_budget')
    .eq('id', tripId)
    .maybeSingle();

  if (checkTripError) {
    throw new Error(`Failed checking cloud trip: ${checkTripError.message} (Code: ${checkTripError.code})`);
  }

  // Insert or update parent trip first (required by RLS policy on all child tables)
  const safeUserId = existingCloudTrip?.user_id || userId;
  const tripPayload = formatRecordForPostgres('trips', local.trip, safeUserId);

  // Preserve existing cloud created_at timestamp if trip already exists
  if (existingCloudTrip?.created_at) {
    tripPayload.created_at = existingCloudTrip.created_at;
  }

  // Preserve approved trip budget of ₹10,000:
  // If cloud already has the user-entered 10,000 and local is 0, preserve 10,000
  if (existingCloudTrip && Number(existingCloudTrip.total_budget) > 0 && Number(tripPayload.total_budget) === 0) {
    tripPayload.total_budget = Number(existingCloudTrip.total_budget);
  }

  // Strictly enforce user-approved opening_cash = 0 and emergency_reserve = 0
  // (Do NOT inherit or propagate the unapproved 1,000 cloud opening-cash prototype value)
  tripPayload.opening_cash = Number(local.trip?.openingCash || 0);
  tripPayload.emergency_reserve = Number(local.trip?.emergencyReserve || 0);

  const { error: tripUpsertError } = await client.from('trips').upsert(tripPayload, { onConflict: 'id' });
  if (tripUpsertError) {
    if (tripUpsertError.code === '42501') {
      console.warn('Skipped cloud import for protected trip ID:', tripId, tripUpsertError.message);
      return { importedCount: 0, message: 'Skipped cloud import for protected trip ID' };
    }
    throw new Error(`Cloud sync error on 'trips': ${tripUpsertError.message} (Code: ${tripUpsertError.code})`);
  }
  importedCount++;

  // 1b. Check and ensure budget_categories exist in Supabase (satisfies relational schema)
  try {
    const DEFAULT_BUDGET_CATEGORIES = [
      { name: 'Transport', icon: 'train', share: 0.35 },
      { name: 'Accommodation', icon: 'bed-double', share: 0.25 },
      { name: 'Food', icon: 'utensils', share: 0.15 },
      { name: 'Temple / donation', icon: 'landmark', share: 0.10 },
      { name: 'Sightseeing', icon: 'compass', share: 0.05 },
      { name: 'Shopping', icon: 'shopping-bag', share: 0.05 },
      { name: 'Other', icon: 'tag', share: 0.05 },
    ];

    const { data: cloudCategories } = await client
      .from('budget_categories')
      .select('id, name')
      .eq('trip_id', tripId);

    const existingCatMap = new Map((cloudCategories || []).map(c => [c.name, c.id]));
    const totalB = Number(tripPayload.total_budget || local.trip?.totalBudget || 0);
    const catPayload = DEFAULT_BUDGET_CATEGORIES.map(c => ({
      id: existingCatMap.get(c.name) || toDeterministicUUID(`${tripId}-category-${c.name}`),
      trip_id: tripId,
      name: c.name,
      icon: c.icon,
      allocated_amount: Math.round(totalB * c.share),
      created_at: new Date().toISOString(),
    }));
    const { error: catError } = await client.from('budget_categories').upsert(catPayload, { onConflict: 'id' });
    if (!catError) {
      importedCount += catPayload.length;
    }
  } catch (catErr: any) {
    console.warn('Budget categories sync warning:', catErr?.message);
  }

  // 2. Reconcile itinerary days across id, (trip_id, day_number), and (trip_id, date)
  const { data: cloudDays, error: daysFetchError } = await client
    .from('itinerary_days')
    .select('*')
    .eq('trip_id', tripId);

  if (daysFetchError) {
    throw new Error(`Failed checking cloud itinerary days: ${daysFetchError.message}`);
  }

  const mutableCloudDays = [...(cloudDays || [])];
  let anyDayRemapped = false;
  for (const localDay of local.days) {
    const res = await reconcileItineraryDayConflict(client, safeUserId, tripId, localDay, mutableCloudDays);
    if (res.remappedFrom) anyDayRemapped = true;
    if (res.synced) importedCount++;
  }
  if (anyDayRemapped) {
    local = await getFullTripData(tripId);
  }

  // 3. Check and upsert itinerary items (daily tasks & activities) using exact IDs
  const allTasks = local.days.flatMap(d => d.tasks);
  if (allTasks.length > 0) {
    const { data: cloudItems, error: itemsFetchError } = await client
      .from('itinerary_items')
      .select('id')
      .eq('trip_id', tripId);

    if (itemsFetchError) {
      throw new Error(`Failed checking cloud itinerary items: ${itemsFetchError.message}`);
    }

    const cloudItemIdSet = new Set((cloudItems || []).map(i => i.id));
    const missingTasks = allTasks.filter(t => !cloudItemIdSet.has(canonicalizeTaskUuid(t.id)));

    if (missingTasks.length > 0) {
      const itemsPayload = missingTasks.map(t => formatRecordForPostgres('itinerary_items', t, safeUserId));
      const { error: itemsError } = await client.from('itinerary_items').upsert(itemsPayload, { onConflict: 'id' });
      if (itemsError) {
        throw new Error(`Cloud sync error on 'itinerary_items': ${itemsError.message} (Code: ${itemsError.code})`);
      }
      importedCount += itemsPayload.length;
    }
  }

  // 4. Places using exact IDs
  if (local.places.length > 0) {
    const { data: cloudPlaces, error: placesFetchError } = await client
      .from('places')
      .select('id')
      .eq('trip_id', tripId);

    if (placesFetchError) {
      throw new Error(`Failed checking cloud places: ${placesFetchError.message}`);
    }

    const cloudPlaceIdSet = new Set((cloudPlaces || []).map(p => p.id));
    const missingPlaces = local.places.filter(p => !cloudPlaceIdSet.has(p.id) && !cloudPlaceIdSet.has(toDeterministicUUID(p.id)));

    if (missingPlaces.length > 0) {
      const placesPayload = missingPlaces.map(p => formatRecordForPostgres('places', p, safeUserId));
      const { error: placesError } = await client.from('places').upsert(placesPayload, { onConflict: 'id' });
      if (placesError) {
        throw new Error(`Cloud sync error on 'places': ${placesError.message} (Code: ${placesError.code})`);
      }
      importedCount += placesPayload.length;
    }
  }

  // 5. Transport Legs using exact IDs
  if (local.transportLegs.length > 0) {
    const { data: cloudLegs, error: legsFetchError } = await client
      .from('transport_legs')
      .select('id')
      .eq('trip_id', tripId);

    if (legsFetchError) {
      throw new Error(`Failed checking cloud transport legs: ${legsFetchError.message}`);
    }

    const cloudLegIdSet = new Set((cloudLegs || []).map(l => l.id));
    const missingLegs = local.transportLegs.filter(l => !cloudLegIdSet.has(l.id) && !cloudLegIdSet.has(toDeterministicUUID(l.id)));

    if (missingLegs.length > 0) {
      const legsPayload = missingLegs.map(l => formatRecordForPostgres('transport_legs', l, safeUserId));
      const { error: legsError } = await client.from('transport_legs').upsert(legsPayload, { onConflict: 'id' });
      if (legsError) {
        throw new Error(`Cloud sync error on 'transport_legs': ${legsError.message} (Code: ${legsError.code})`);
      }
      importedCount += legsPayload.length;
    }
  }

  // 6. Accommodations using exact IDs
  if (local.accommodations.length > 0) {
    const { data: cloudStays, error: staysFetchError } = await client
      .from('accommodation_stays')
      .select('id')
      .eq('trip_id', tripId);

    if (staysFetchError) {
      throw new Error(`Failed checking cloud accommodation stays: ${staysFetchError.message}`);
    }

    const cloudStayIdSet = new Set((cloudStays || []).map(s => s.id));
    const missingStays = local.accommodations.filter(s => !cloudStayIdSet.has(s.id) && !cloudStayIdSet.has(toDeterministicUUID(s.id)));

    if (missingStays.length > 0) {
      const staysPayload = missingStays.map(s => formatRecordForPostgres('accommodation_stays', s, safeUserId));
      const { error: staysError } = await client.from('accommodation_stays').upsert(staysPayload, { onConflict: 'id' });
      if (staysError) {
        throw new Error(`Cloud sync error on 'accommodation_stays': ${staysError.message} (Code: ${staysError.code})`);
      }
      importedCount += staysPayload.length;
    }
  }

  // 7. Checklists using exact IDs
  if (local.checklists.length > 0) {
    const { data: cloudChks, error: chksFetchError } = await client
      .from('checklist_items')
      .select('id')
      .eq('trip_id', tripId);

    if (chksFetchError) {
      throw new Error(`Failed checking cloud checklist items: ${chksFetchError.message}`);
    }

    const cloudChkIdSet = new Set((cloudChks || []).map(c => c.id));
    const missingChks = local.checklists.filter(c => !cloudChkIdSet.has(c.id) && !cloudChkIdSet.has(toDeterministicUUID(c.id)));

    if (missingChks.length > 0) {
      const chkPayload = missingChks.map(c => formatRecordForPostgres('checklist_items', c, safeUserId));
      const { error: chkError } = await client.from('checklist_items').upsert(chkPayload, { onConflict: 'id' });
      if (chkError) {
        throw new Error(`Cloud sync error on 'checklist_items': ${chkError.message} (Code: ${chkError.code})`);
      }
      importedCount += chkPayload.length;
    }
  }

  // 8. Notes using exact IDs
  if (local.notes.length > 0) {
    const { data: cloudNotes, error: notesFetchError } = await client
      .from('trip_notes')
      .select('id')
      .eq('trip_id', tripId);

    if (notesFetchError) {
      throw new Error(`Failed checking cloud trip notes: ${notesFetchError.message}`);
    }

    const cloudNoteIdSet = new Set((cloudNotes || []).map(n => n.id));
    const missingNotes = local.notes.filter(n => !cloudNoteIdSet.has(n.id) && !cloudNoteIdSet.has(toDeterministicUUID(n.id)));

    if (missingNotes.length > 0) {
      const notesPayload = missingNotes.map(n => formatRecordForPostgres('trip_notes', n, safeUserId));
      // Batch in chunks of 50 with 23503 day_id fallback so large galleries never fail payload limits or FK checks
      for (let i = 0; i < notesPayload.length; i += 50) {
        const chunk = notesPayload.slice(i, i + 50);
        let { error: notesError } = await client.from('trip_notes').upsert(chunk, { onConflict: 'id' });
        if (notesError && (notesError.code === '23503' || notesError.message?.includes('23503'))) {
          const fallbackChunk = chunk.map(p => ({ ...p, day_id: null }));
          const retryRes = await client.from('trip_notes').upsert(fallbackChunk, { onConflict: 'id' });
          notesError = retryRes.error;
        }
        if (notesError) {
          throw new Error(`Cloud sync error on 'trip_notes': ${notesError.message} (Code: ${notesError.code})`);
        }
        importedCount += chunk.length;
      }
    }
  }

  // 9. Expenses using exact IDs (preserve user logged expenses without inventing fake records)
  if (local.expenses.length > 0) {
    const { data: cloudExpenses, error: expFetchError } = await client
      .from('expenses')
      .select('id')
      .eq('trip_id', tripId);

    if (expFetchError) {
      throw new Error(`Failed checking cloud expenses: ${expFetchError.message}`);
    }

    const cloudExpenseIdSet = new Set((cloudExpenses || []).map(e => e.id));
    const missingExpenses = local.expenses.filter(e => !cloudExpenseIdSet.has(e.id));

    if (missingExpenses.length > 0) {
      const expPayload = missingExpenses.map(e => formatRecordForPostgres('expenses', e, safeUserId));
      let { error: expError } = await client.from('expenses').upsert(expPayload, { onConflict: 'id' });
      if (expError && (expError.code === '23503' || expError.message?.includes('23503'))) {
        const fallbackPayload = expPayload.map(p => ({ ...p, day_id: null }));
        const retryRes = await client.from('expenses').upsert(fallbackPayload, { onConflict: 'id' });
        expError = retryRes.error;
      }
      if (expError) {
        throw new Error(`Cloud sync error on 'expenses': ${expError.message} (Code: ${expError.code})`);
      }
      importedCount += expPayload.length;
    }
  }

  // 10. Bookings using exact IDs (preserve real user bookings)
  if (local.bookings.length > 0) {
    const { data: cloudBookings, error: bFetchError } = await client
      .from('bookings')
      .select('id')
      .eq('trip_id', tripId);

    if (bFetchError) {
      throw new Error(`Failed checking cloud bookings: ${bFetchError.message}`);
    }

    const cloudBookingIdSet = new Set((cloudBookings || []).map(b => b.id));
    const missingBookings = local.bookings.filter(b => !cloudBookingIdSet.has(b.id));

    if (missingBookings.length > 0) {
      const bPayload = missingBookings.map(b => formatRecordForPostgres('bookings', b, safeUserId));
      const { error: bError } = await client.from('bookings').upsert(bPayload, { onConflict: 'id' });
      if (bError) {
        throw new Error(`Cloud sync error on 'bookings': ${bError.message} (Code: ${bError.code})`);
      }
      importedCount += bPayload.length;
    }
  }

  // 11. Documents using exact IDs
  if (local.documents.length > 0) {
    const { data: cloudDocs, error: docFetchError } = await client
      .from('booking_documents')
      .select('id')
      .eq('trip_id', tripId);

    if (docFetchError) {
      throw new Error(`Failed checking cloud booking documents: ${docFetchError.message}`);
    }

    const cloudDocIdSet = new Set((cloudDocs || []).map(d => d.id));
    const missingDocs = local.documents.filter(d => !cloudDocIdSet.has(d.id) && !cloudDocIdSet.has(toDeterministicUUID(d.id)));

    if (missingDocs.length > 0) {
      const docPayload = missingDocs.map(d => formatRecordForPostgres('booking_documents', d, safeUserId));
      const { error: docError } = await client.from('booking_documents').upsert(docPayload, { onConflict: 'id' });
      if (docError) {
        throw new Error(`Cloud sync error on 'booking_documents': ${docError.message} (Code: ${docError.code})`);
      }
      importedCount += docPayload.length;
    }
  }

  return {
    importedCount,
    message: `Initial cloud import completed: synchronized ${importedCount} records to Supabase`,
  };
}

// Concurrency guard to coalesce overlapping sync runs onto the active promise
let activeCloudSyncPromise: Promise<SyncResult> | null = null;
let lastFreshUserFetch: { userId: string; fetchedAt: number; user: any } | null = null;
const hydratedInactiveTrips = new Set<string>();

export function clearSyncMemoryCaches(): void {
  lastFreshUserFetch = null;
  hydratedInactiveTrips.clear();
}

/**
 * Execute comprehensive two-way synchronization between local IndexedDB and private Supabase cloud.
 * Features bounded exponential backoff, retry tracking, and safe conflict detection.
 */
export async function syncWithCloud(tripId: string, forceImmediate: boolean = true): Promise<SyncResult> {
  if (activeCloudSyncPromise) {
    return activeCloudSyncPromise;
  }
  activeCloudSyncPromise = runSyncWithCloudInternal(tripId, forceImmediate).finally(() => {
    activeCloudSyncPromise = null;
  });
  return activeCloudSyncPromise;
}

async function runSyncWithCloudInternal(tripId: string, forceImmediate: boolean = true): Promise<SyncResult> {
  let syncedCount = 0;
  const conflicts: ConflictItem[] = [];

  try {
    const attemptedIso = new Date().toISOString();
    await db.meta.put({
      key: 'lastAttemptedSyncAt',
      value: attemptedIso,
      updatedAt: attemptedIso,
    }).catch(() => { });

    const allPendingOrFailed = await db.syncQueue
      .where('status')
      .anyOf(['pending', 'failed'])
      .toArray();

    // Strip bloated raw media fields from queued note payloads to prevent OOM,
    // while pre-encoding compact thumbnailUrl into content so previews sync across devices.
    for (const qItem of allPendingOrFailed) {
      if ((qItem.entity === 'notes' || qItem.entity === 'trip_notes') && qItem.payload && (qItem.payload.mediaDataUrl || qItem.payload.thumbnailUrl || qItem.payload.photos)) {
        const encodedContent = encodeTripNoteForCloud(qItem.payload);
        const safeThumb =
          typeof qItem.payload.thumbnailUrl === 'string' && qItem.payload.thumbnailUrl.length <= 260_000
            ? qItem.payload.thumbnailUrl
            : undefined;
        const stripped = {
          ...qItem.payload,
          content: encodedContent,
          mediaDataUrl: undefined,
          thumbnailUrl: safeThumb,
          photos: undefined,
        };
        qItem.payload = stripped;
        await db.syncQueue.update(qItem.id, { payload: stripped }).catch(() => { });
      }
    }

    const pendingCount = allPendingOrFailed.length;

    // 1. Check network connectivity
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return {
        status: 'offline',
        pendingCount,
        syncedCount: 0,
        conflicts: [],
        message: 'Offline mode: Changes queued locally on device',
      };
    }

    // 1b. Respect Wi-Fi only sync preference if enabled
    if (typeof window !== 'undefined' && localStorage.getItem('yatra_wifi_only_sync') === 'true') {
      const conn = (navigator as any).connection || (navigator as any).mozConnection || (navigator as any).webkitConnection;
      if (conn && conn.type === 'cellular') {
        return {
          status: 'offline',
          pendingCount,
          syncedCount: 0,
          conflicts: [],
          message: 'Wi-Fi only sync is enabled (waiting for Wi-Fi connection)',
        };
      }
    }

    // 2. Check Supabase client initialization
    const client = getSupabaseClient();
    if (!client) {
      return {
        status: 'offline',
        pendingCount,
        syncedCount: 0,
        conflicts: [],
        message: 'Cloud sync not configured: Working with local IndexedDB',
      };
    }

    // 3. Check Auth session using getSession() and getUser()
    emitSyncProgress('checking_auth', 'Verifying cloud account session...');
    const { data: sessionData, error: sessionErr } = await client.auth.getSession();
    if (sessionErr) {
      return {
        status: 'failed',
        pendingCount,
        syncedCount: 0,
        conflicts: [],
        message: `Auth session error: ${sessionErr.message}`,
        error: sessionErr.message,
      };
    }

    const sessionUser = sessionData.session?.user;
    if (!sessionUser) {
      return {
        status: 'unauthenticated',
        pendingCount,
        syncedCount: 0,
        conflicts: [],
        message: 'Sign in to sync your pilgrimage data to the cloud',
      };
    }

    // Fetch fresh user_metadata from Supabase Auth server (deduplicated within 15s to avoid duplicate /auth/v1/user calls)
    let user = sessionUser;
    try {
      const nowMs = Date.now();
      if (lastFreshUserFetch && lastFreshUserFetch.userId === sessionUser.id && nowMs - lastFreshUserFetch.fetchedAt < 15_000) {
        user = lastFreshUserFetch.user;
      } else if (typeof client.auth?.getUser === 'function') {
        const { data: freshData } = await client.auth.getUser();
        if (freshData?.user) {
          user = freshData.user;
          lastFreshUserFetch = { userId: sessionUser.id, fetchedAt: nowMs, user: freshData.user };
        }
      }
    } catch { }

    // 3b. Multi-User Global Sync: sync profile, deleted-trip tombstones, and all user trips
    emitSyncProgress('reconciling', 'Syncing account trips and profile...');
    let globalSyncError: string | null = null;
    try {
      const globalCount = await syncUserMetadataAndAllTripsWithCloud(client, user, tripId);
      syncedCount += globalCount;
    } catch (globalErr: any) {
      globalSyncError = globalErr?.message || 'Global trip sync failed';
      console.warn('Global multi-trip/profile sync error:', globalSyncError);
    }

    // 4. Initial Import check:
    // Check whether the trip or any child tables need initial cloud synchronization
    if (!tripId) {
      return {
        status: 'synced',
        pendingCount,
        syncedCount,
        conflicts: [],
        lastSyncedAt: new Date().toISOString(),
        message: 'Cloud account connected (no trips yet)',
      };
    }

    const local = await getFullTripData(tripId);
    let missingCheck: MissingCloudRecordsCheck;
    try {
      missingCheck = await checkMissingCloudRecords(client, tripId, local);
    } catch (checkErr: any) {
      const isAuthErr =
        checkErr.message?.includes('JWT') ||
        checkErr.message?.includes('auth') ||
        checkErr.message?.includes('PGRST301') ||
        checkErr.code === 'PGRST301';
      if (isAuthErr) {
        return {
          status: 'unauthenticated',
          pendingCount,
          syncedCount: 0,
          conflicts: [],
          message: 'Session expired. Please sign in again to sync.',
        };
      }
      throw checkErr;
    }

    let initialImportError: string | null = null;
    if (missingCheck.needsImport && local.days.length > 0) {
      try {
        const importRes = await safeInitialCloudImport(client, user.id, tripId);
        syncedCount += importRes.importedCount;
      } catch (importErr: any) {
        initialImportError = importErr?.message || 'Initial cloud import warning';
        console.warn('Initial cloud import isolated error (continuing queue and pull):', initialImportError);
      }
    }

    // Ensure parent trip row exists in Supabase with current user_id before child operations
    if (local.trip) {
      const parentTripPayload = formatRecordForPostgres('trips', local.trip, user.id);
      const { error: tripError } = await client.from('trips').upsert(parentTripPayload, { onConflict: 'id' });
      if (tripError) {
        console.warn('Trip upsert warning during sync:', tripError.message);
      }

      // Ensure budget_categories in Supabase are synchronized with current trip budget ceiling
      try {
        const DEFAULT_BUDGET_CATEGORIES = [
          { name: 'Transport', icon: 'train', share: 0.35 },
          { name: 'Accommodation', icon: 'bed-double', share: 0.25 },
          { name: 'Food', icon: 'utensils', share: 0.15 },
          { name: 'Temple / donation', icon: 'landmark', share: 0.10 },
          { name: 'Sightseeing', icon: 'compass', share: 0.05 },
          { name: 'Shopping', icon: 'shopping-bag', share: 0.05 },
          { name: 'Other', icon: 'tag', share: 0.05 },
        ];
        const { data: cloudCategories } = await client
          .from('budget_categories')
          .select('id, name')
          .eq('trip_id', tripId);

        const existingCatMap = new Map((cloudCategories || []).map(c => [c.name, c.id]));
        const totalB = Number(local.trip.totalBudget || 0);
        const catPayload = DEFAULT_BUDGET_CATEGORIES.map(c => ({
          id: existingCatMap.get(c.name) || toDeterministicUUID(`${tripId}-category-${c.name}`),
          trip_id: tripId,
          name: c.name,
          icon: c.icon,
          allocated_amount: Math.round(totalB * c.share),
          created_at: new Date().toISOString(),
        }));
        const { error: catUpsertError } = await client.from('budget_categories').upsert(catPayload, { onConflict: 'id' });
        if (catUpsertError) {
          console.warn('Budget categories sync warning:', catUpsertError.message);
        } else {
          syncedCount += catPayload.length;
        }
      } catch (catErr: any) {
        console.warn('Budget categories sync warning:', catErr?.message);
      }
    }

    // 5. Process pending / failed syncQueue items with bounded exponential backoff
    emitSyncProgress('uploading', 'Uploading pending local changes...');
    const now = new Date();
    const readyItems = forceImmediate
      ? allPendingOrFailed
      : allPendingOrFailed.filter(item => {
        if (!item.nextRetry) return true;
        return new Date(item.nextRetry) <= now;
      });

    let queueFailureError: string | null = globalSyncError || initialImportError;
    const failedItemDetails: { entity: string; action: string; recordId?: string; title?: string; error?: string }[] = [];
    const remappedDayIds = new Map<string, string>();
    const laneStatuses = createEmptyLaneStatuses();
    const LANE_PRIORITY: Record<SyncQueueLane, number> = {
      structured: 0,
      documents: 1,
      media: 2,
      archives: 3,
    };

    if (readyItems.length > 0) {
      // Sort items by independent queue lane first (structured -> documents -> media -> archives), then FK table order
      const sortedQueue = [...readyItems].sort((a, b) => {
        const laneDiff = LANE_PRIORITY[classifySyncQueueLane(a)] - LANE_PRIORITY[classifySyncQueueLane(b)];
        if (laneDiff !== 0) return laneDiff;
        const tableA = ENTITY_TO_TABLE_MAP[a.entity] || '';
        const tableB = ENTITY_TO_TABLE_MAP[b.entity] || '';
        const indexA = TABLE_SYNC_ORDER.indexOf(tableA);
        const indexB = TABLE_SYNC_ORDER.indexOf(tableB);
        return (indexA === -1 ? 99 : indexA) - (indexB === -1 ? 99 : indexB);
      });

      for (const item of sortedQueue) {
        const tableName = ENTITY_TO_TABLE_MAP[item.entity];
        if (!tableName) continue;
        const itemLane = classifySyncQueueLane(item);

        try {
          if (item.action === 'delete') {
            const safeId = sanitizeUuid(item.recordId);
            if (!safeId) {
              // Record had a local client ID and never reached cloud; mark as synced
              await db.syncQueue.update(item.id, {
                status: 'synced',
                error: undefined,
              });
              syncedCount++;
              continue;
            }
            const { error: delError } = await client.from(tableName).delete().eq('id', safeId);
            if (delError) {
              // If record doesn't exist on server (already deleted), treat as success
              if (delError.code === 'PGRST116' || delError.message?.includes('0 rows')) {
                await db.syncQueue.update(item.id, {
                  status: 'synced',
                  error: undefined,
                });
                syncedCount++;
                continue;
              }
              throw new Error(`Delete on ${tableName} failed: ${delError.message} (Code: ${delError.code || 'unknown'})`);
            }
          } else {
            let effectiveRecord = { ...(item.payload || {}), id: item.payload?.id || item.recordId };
            if (item.entity === 'trips' && !effectiveRecord.title) {
              const fullTrip = await db.trips.get(item.recordId);
              if (fullTrip) {
                effectiveRecord = { ...fullTrip, ...effectiveRecord };
              } else {
                await db.syncQueue.update(item.id, { status: 'synced', error: undefined });
                syncedCount++;
                continue;
              }
            } else if (item.entity === 'itineraryDays' && !effectiveRecord.title) {
              const fullDay = await db.itineraryDays.get(item.recordId);
              if (fullDay) {
                effectiveRecord = { ...fullDay, ...effectiveRecord };
              }
            }

            if (effectiveRecord.dayId && remappedDayIds.has(effectiveRecord.dayId)) {
              effectiveRecord.dayId = remappedDayIds.get(effectiveRecord.dayId);
            }

            if (tableName === 'itinerary_days') {
              const targetTripId = effectiveRecord.tripId || tripId;
              const recRes = await reconcileItineraryDayConflict(
                client,
                user.id,
                targetTripId,
                effectiveRecord as ItineraryDay
              );
              if (recRes.remappedFrom) {
                remappedDayIds.set(recRes.remappedFrom, recRes.canonicalId);
              }
            } else {
              const payload = formatRecordForPostgres(tableName, effectiveRecord, user.id);
              let { error: upsertError } = await client.from(tableName).upsert(payload, { onConflict: 'id' });
              if (upsertError && (upsertError.code === '23503' || upsertError.message?.includes('23503'))) {
                if (payload.day_id) {
                  payload.day_id = null;
                  const retryRes = await client.from(tableName).upsert(payload, { onConflict: 'id' });
                  upsertError = retryRes.error;
                }
              }
              if (upsertError) {
                throw new Error(`Upsert on ${tableName} (${item.recordId}) failed: ${upsertError.message} (Code: ${upsertError.code || 'unknown'})`);
              }
            }
          }

          // Mark successfully synced
          await db.syncQueue.update(item.id, {
            status: 'synced',
            error: undefined,
          });
          syncedCount++;
          laneStatuses[itemLane].synced++;
        } catch (itemErr: any) {
          queueFailureError = itemErr.message || 'Operation failed';
          laneStatuses[itemLane].lastError = itemErr.message || 'Operation failed';
          failedItemDetails.push({
            entity: item.entity,
            action: item.action,
            recordId: item.recordId,
            error: itemErr.message,
          });

          const nextRetryCount = (item.retryCount || 0) + 1;
          // Bounded exponential backoff: 1s, 2s, 4s, 8s, up to max 30s
          const backoffMs = Math.min(1000 * Math.pow(2, nextRetryCount), 30000);
          const nextRetry = new Date(Date.now() + backoffMs).toISOString();

          await db.syncQueue.update(item.id, {
            status: 'failed',
            error: itemErr.message,
            retryCount: nextRetryCount,
            lastAttempt: new Date().toISOString(),
            nextRetry,
          });

          // Check if this error was due to an expired/invalid token
          const isAuthErr =
            itemErr.message?.includes('JWT') ||
            itemErr.message?.includes('auth') ||
            itemErr.message?.includes('claim') ||
            itemErr.status === 401 ||
            itemErr.code === '401' ||
            itemErr.code === 'PGRST301';
          if (isAuthErr) {
            const remaining = await db.syncQueue.where('status').anyOf(['pending', 'failed']).count();
            return {
              status: 'unauthenticated',
              pendingCount: remaining,
              syncedCount,
              conflicts: [],
              message: 'Authentication expired during sync. Please sign in again.',
              error: itemErr.message,
            };
          }

          // Stop processing dependent items on this run to avoid cascading foreign key errors
          break;
        }
      }
    }

    // Clean up old synced queue items older than 2 hours
    const cutoffTime = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
    await db.syncQueue.where('status').equals('synced').and(i => i.timestamp < cutoffTime).delete();

    // 6. Pull remote updates for active trip (Pull Phase)
    emitSyncProgress('downloading', 'Downloading cloud updates...');
    const unsyncedAfterPush = await db.syncQueue.where('status').anyOf(['pending', 'failed']).toArray();
    const unsyncedRecordIds = new Set(unsyncedAfterPush.map(q => q.recordId));

    const { data: cloudTrip, error: tripPullErr } = await client
      .from('trips')
      .select('*')
      .eq('id', tripId)
      .maybeSingle();

    if (!tripPullErr && cloudTrip) {
      const localTrip = await db.trips.get(tripId);
      const cloudUpdated = new Date(cloudTrip.updated_at).getTime();
      const localUpdated = localTrip ? new Date(localTrip.updatedAt).getTime() : 0;

      if (localTrip) {
        const camelCloud = toCamelCase(cloudTrip) as any;
        const hasContentDifference = hasMeaningfulTripDifference(localTrip, camelCloud);

        // Only flag a genuine conflict if data attributes actually differ AND local has unpushed edits
        if (hasContentDifference && cloudUpdated > localUpdated) {
          if (unsyncedRecordIds.has(tripId)) {
            conflicts.push({
              id: `conf-trip-${tripId}`,
              entity: 'trips',
              recordId: tripId,
              localData: localTrip,
              cloudData: camelCloud,
              localUpdatedAt: localTrip.updatedAt,
              cloudUpdatedAt: cloudTrip.updated_at,
            });
          } else {
            // Cloud has genuinely newer remote changes from another device/session
            const totalBudget = (camelCloud.totalBudget !== undefined && Number(camelCloud.totalBudget) > 0)
              ? Number(camelCloud.totalBudget)
              : (localTrip.totalBudget || 0);

            const mergedCloudTrip = {
              ...localTrip,
              ...camelCloud,
              status: camelCloud.status || localTrip.status || 'planning',
              coverImage: camelCloud.coverImage || localTrip.coverImage,
              totalBudget,
              totalUpiAmount: (camelCloud.totalUpiAmount !== undefined && Number(camelCloud.totalUpiAmount) > 0)
                ? camelCloud.totalUpiAmount
                : (localTrip.totalUpiAmount !== undefined
                  ? localTrip.totalUpiAmount
                  : Math.max(0, Number(totalBudget || 0) - Number(camelCloud.openingCash || 0) - Number(camelCloud.emergencyReserve || 0))),
            };
            await db.trips.put(mergedCloudTrip);
            if (typeof window !== 'undefined') {
              try {
                localStorage.setItem(scopeStorageKey('yatra_persisted_trip', user.id), JSON.stringify(mergedCloudTrip));
              } catch { }
            }
          }
        } else if (Number(localTrip.totalBudget || 0) > 0 && Number(camelCloud.totalBudget || 0) === 0) {
          // Local has user-configured budget ceiling while cloud has 0: push local trip up to cloud
          const parentTripPayload = formatRecordForPostgres('trips', localTrip, user.id);
          await client.from('trips').upsert(parentTripPayload, { onConflict: 'id' });
        } else if (!hasContentDifference) {
          // Content is identical: align local Dexie timestamp with PostgreSQL trigger timestamp
          if (cloudUpdated !== localUpdated) {
            await db.trips.update(tripId, { updatedAt: cloudTrip.updated_at });
          }
        }
      }
    }

    // 6b. (Removed destructive per-device cloud expense wipe so multi-device sync never deletes another device's expenses)

    // 6c. Pull remote expenses from Supabase for active trip (Bidirectional Sync)
    const { data: cloudExpenses, error: expPullErr } = await client
      .from('expenses')
      .select('*')
      .eq('trip_id', tripId);

    if (!expPullErr && cloudExpenses && cloudExpenses.length > 0) {
      for (const rawExp of cloudExpenses) {
        const localExp = await db.expenses.get(rawExp.id);
        const camelExp: Expense = {
          id: rawExp.id,
          tripId: rawExp.trip_id,
          dayId: rawExp.day_id || undefined,
          date: rawExp.date,
          title: rawExp.title,
          amount: Number(rawExp.amount || 0),
          category: rawExp.category || 'Other',
          paymentMethod: rawExp.payment_method || 'Cash',
          destination: rawExp.destination || undefined,
          notes: rawExp.notes || undefined,
          isCashInflow: Boolean(rawExp.is_cash_inflow),
          receiptUrl: rawExp.receipt_url || undefined,
          createdAt: rawExp.created_at || new Date().toISOString(),
          updatedAt: rawExp.updated_at || new Date().toISOString(),
        };

        if (await reconcilePulledRecord({
          entity: 'expenses',
          localRecord: localExp,
          cloudRecord: camelExp,
          unsyncedRecordIds,
          conflicts,
          putRecord: (rec) => db.expenses.put(rec),
        })) {
          syncedCount++;
        }
      }
    }

    // 6c. Push any local expenses that are not yet in Supabase
    if (local.expenses.length > 0) {
      const existingCloudExpIds = new Set((cloudExpenses || []).map(e => e.id));
      const unpushedExpenses = local.expenses.filter(e => !existingCloudExpIds.has(e.id));
      if (unpushedExpenses.length > 0) {
        const expPayload = unpushedExpenses.map(e => formatRecordForPostgres('expenses', e, user.id));
        let { error: pushErr } = await client.from('expenses').upsert(expPayload, { onConflict: 'id' });
        if (pushErr && (pushErr.code === '23503' || pushErr.message?.includes('23503'))) {
          const fallbackPayload = expPayload.map(p => ({ ...p, day_id: null }));
          const retryRes = await client.from('expenses').upsert(fallbackPayload, { onConflict: 'id' });
          pushErr = retryRes.error;
        }
        if (!pushErr) {
          syncedCount += expPayload.length;
        }
      }
    }

    // 6d. Pull remote documents from Supabase for active trip
    const { data: cloudDocuments, error: docPullErr } = await client
      .from('booking_documents')
      .select('*')
      .eq('trip_id', tripId);

    if (!docPullErr && cloudDocuments && cloudDocuments.length > 0) {
      for (const rawDoc of cloudDocuments) {
        const localDoc = await db.documents.get(rawDoc.id);
        const camelDoc: BookingDocument = {
          id: rawDoc.id,
          tripId: rawDoc.trip_id,
          bookingId: rawDoc.booking_id || undefined,
          title: rawDoc.title,
          docType: rawDoc.doc_type || 'Other',
          fileUrl: rawDoc.file_url || localDoc?.fileUrl || undefined,
          storagePath: rawDoc.storage_path || localDoc?.storagePath || undefined,
          fileName: rawDoc.file_name || localDoc?.fileName || undefined,
          fileSize: rawDoc.file_size ? Number(rawDoc.file_size) : localDoc?.fileSize,
          fileType: rawDoc.file_type || localDoc?.fileType || undefined,
          notes: rawDoc.notes || localDoc?.notes || undefined,
          travelDate: rawDoc.travel_date || localDoc?.travelDate || undefined,
          pnr: rawDoc.pnr || localDoc?.pnr || undefined,
          bookingRef: rawDoc.booking_ref || localDoc?.bookingRef || undefined,
          status: rawDoc.status || localDoc?.status || 'Confirmed',
          offlineCached: Boolean(rawDoc.offline_cached || localDoc?.offlineCached || localDoc?.blobData || localDoc?.pdfBlob || localDoc?.imageBlob),
          // Strictly preserve local blobs and offline data attachments
          blobData: localDoc?.blobData,
          pdfBlob: localDoc?.pdfBlob,
          pdfUrl: localDoc?.pdfUrl,
          pdfFileName: localDoc?.pdfFileName,
          pdfFileSize: localDoc?.pdfFileSize,
          imageBlob: localDoc?.imageBlob,
          imageUrl: localDoc?.imageUrl,
          imageFileName: localDoc?.imageFileName,
          imageFileSize: localDoc?.imageFileSize,
          // Preserve transit metadata
          trainName: (rawDoc as any).train_name || localDoc?.trainName,
          trainNumber: (rawDoc as any).train_number || localDoc?.trainNumber,
          coachSeat: (rawDoc as any).coach_seat || localDoc?.coachSeat,
          classType: (rawDoc as any).class_type || localDoc?.classType,
          fromCity: (rawDoc as any).from_city || localDoc?.fromCity,
          toCity: (rawDoc as any).to_city || localDoc?.toCity,
          departureTime: (rawDoc as any).departure_time || localDoc?.departureTime,
          arrivalTime: (rawDoc as any).arrival_time || localDoc?.arrivalTime,
          platform: (rawDoc as any).platform || localDoc?.platform,
          totalAmount: (rawDoc as any).total_amount || localDoc?.totalAmount,
          createdAt: rawDoc.created_at || new Date().toISOString(),
          updatedAt: rawDoc.updated_at || new Date().toISOString(),
        };

        if (await reconcilePulledRecord({
          entity: 'documents',
          localRecord: localDoc,
          cloudRecord: camelDoc,
          unsyncedRecordIds,
          conflicts,
          putRecord: (rec) => db.documents.put(rec),
        })) {
          syncedCount++;
        }
      }
    }

    // 6e. Pull remote accommodations from Supabase for active trip
    const { data: cloudStays, error: stayPullErr } = await client
      .from('accommodation_stays')
      .select('*')
      .eq('trip_id', tripId);

    if (!stayPullErr && cloudStays && cloudStays.length > 0) {
      const deletedStays = await getUserDeletedStayIds();
      for (const rawStay of cloudStays) {
        if (deletedStays.has(rawStay.id)) continue;
        const localStay = await db.accommodations.get(rawStay.id);
        let pulledStatus = rawStay.booking_status || rawStay.status || localStay?.bookingStatus;
        let cleanNotes = rawStay.notes || undefined;
        if (cleanNotes && cleanNotes.includes('[status:')) {
          const match = cleanNotes.match(/\[status:([^\]]+)\]/);
          if (match && match[1]) {
            pulledStatus = match[1];
          }
          cleanNotes = cleanNotes.replace(/\[status:[^\]]+\]/g, '').trim() || undefined;
        }

        const camelStay: AccommodationStay = {
          id: rawStay.id,
          tripId: rawStay.trip_id,
          name: rawStay.name,
          stayType: rawStay.stay_type || 'Dharamshala',
          city: rawStay.city,
          checkinDate: rawStay.checkin_date || undefined,
          checkoutDate: rawStay.checkout_date || undefined,
          estimatedCost: Number(rawStay.estimated_cost || 0),
          contactPhone: rawStay.contact_phone || undefined,
          address: rawStay.address || undefined,
          bookingReference: rawStay.booking_reference || undefined,
          bookingStatus: (pulledStatus || 'Needs research') as any,
          status: (pulledStatus || 'Needs research') as any,
          capacityPersons: rawStay.capacity_persons || localStay?.capacityPersons || 1,
          nightsCount: rawStay.nights_count || localStay?.nightsCount || 1,
          notes: cleanNotes,
          documentUrl: rawStay.document_url || localStay?.documentUrl,
          documentName: rawStay.document_name || localStay?.documentName,
          documentSize: rawStay.document_size || localStay?.documentSize,
          imageUrl: rawStay.image_url || localStay?.imageUrl || '/images/shirdi-dharamshala.jpg',
          imageBlob: localStay?.imageBlob,
          imageFileName: localStay?.imageFileName,
          imageFileSize: localStay?.imageFileSize,
          pdfBlob: localStay?.pdfBlob,
          pdfUrl: localStay?.pdfUrl,
          pdfFileName: localStay?.pdfFileName,
          pdfFileSize: localStay?.pdfFileSize,
          mapsUrl: rawStay.maps_url || localStay?.mapsUrl,
          attachedDocuments: localStay?.attachedDocuments,
          createdAt: rawStay.created_at || new Date().toISOString(),
          updatedAt: rawStay.updated_at || new Date().toISOString(),
        };

        if (await reconcilePulledRecord({
          entity: 'accommodations',
          localRecord: localStay,
          cloudRecord: camelStay,
          unsyncedRecordIds,
          conflicts,
          putRecord: (rec) => db.accommodations.put(rec),
        })) {
          syncedCount++;
        }
      }
    }

    // 6f. Pull remote transport legs from Supabase for active trip
    const { data: cloudTransport, error: transPullErr } = await client
      .from('transport_legs')
      .select('*')
      .eq('trip_id', tripId);

    if (!transPullErr && cloudTransport && cloudTransport.length > 0) {
      const deletedTransports = await getUserDeletedTransportIds();
      for (const rawLeg of cloudTransport) {
        if (deletedTransports.has(rawLeg.id)) continue;
        const localLeg = await db.transportLegs.get(rawLeg.id);
        const camelLeg: TransportLeg = {
          id: rawLeg.id,
          tripId: rawLeg.trip_id,
          dayId: rawLeg.day_id || undefined,
          fromLocation: rawLeg.from_location,
          toLocation: rawLeg.to_location,
          mode: rawLeg.mode || 'Train',
          serviceNumber: rawLeg.service_number || undefined,
          departureTime: rawLeg.departure_time || undefined,
          arrivalTime: rawLeg.arrival_time || undefined,
          status: rawLeg.status || 'Needs verification',
          needsVerification: Boolean(rawLeg.needs_verification),
          bookingRef: rawLeg.booking_ref || undefined,
          notes: rawLeg.notes || undefined,
          createdAt: rawLeg.created_at || new Date().toISOString(),
          updatedAt: rawLeg.updated_at || new Date().toISOString(),
        };

        if (await reconcilePulledRecord({
          entity: 'transportLegs',
          localRecord: localLeg,
          cloudRecord: camelLeg,
          unsyncedRecordIds,
          conflicts,
          putRecord: (rec) => db.transportLegs.put(rec),
        })) {
          syncedCount++;
        }
      }
    }

    // 6g. Pull remote itinerary days for active trip
    const { data: cloudDays, error: daysPullErr } = await client
      .from('itinerary_days')
      .select('*')
      .eq('trip_id', tripId);

    if (!daysPullErr && cloudDays && cloudDays.length > 0) {
      const localTripDays = await db.itineraryDays.where('tripId').equals(tripId).toArray();
      for (const rawDay of cloudDays) {
        let localDay = await db.itineraryDays.get(rawDay.id);
        if (!localDay) {
          const dupLocal = localTripDays.find(
            (ld) =>
              ld.id !== rawDay.id &&
              (Number(ld.dayNumber) === Number(rawDay.day_number) ||
                (Boolean(rawDay.date) && ld.date === rawDay.date))
          );
          if (dupLocal) {
            await remapLocalDayId(dupLocal.id, rawDay.id);
            await db.itineraryDays.delete(dupLocal.id).catch(() => { });
            localDay = dupLocal;
          }
        }
        const camelDay = mapCloudItineraryDayToLocal(rawDay, localDay);
        if (!localDay) {
          await db.itineraryDays.put(camelDay);
          syncedCount++;
        } else {
          const remoteUpdated = new Date(rawDay.updated_at || rawDay.created_at).getTime();
          const localUpdated = new Date(localDay.updatedAt || localDay.createdAt).getTime();
          if (remoteUpdated > localUpdated && localDay.id === rawDay.id) {
            await db.itineraryDays.put(camelDay);
            syncedCount++;
          } else if (localDay.id !== rawDay.id) {
            await db.itineraryDays.put(
              localUpdated > remoteUpdated
                ? { ...localDay, id: rawDay.id, tripId: rawDay.trip_id }
                : camelDay
            );
            syncedCount++;
          }
        }
      }
    }

    // 6h. Pull remote itinerary items for active trip
    const { data: cloudItems, error: itemsPullErr } = await client
      .from('itinerary_items')
      .select('*')
      .eq('trip_id', tripId);

    if (!itemsPullErr && cloudItems && cloudItems.length > 0) {
      for (const rawItem of cloudItems) {
        const localItem = await db.itineraryItems.get(rawItem.id);
        const camelItem: ItineraryItem = {
          id: rawItem.id,
          tripId: rawItem.trip_id,
          dayId: rawItem.day_id,
          title: rawItem.title,
          itemType: (rawItem.category || rawItem.item_type || localItem?.itemType || 'Sightseeing') as any,
          startTime: rawItem.start_time || undefined,
          endTime: rawItem.end_time || undefined,
          location: rawItem.location || undefined,
          notes: rawItem.notes || undefined,
          isCompleted: Boolean(rawItem.is_completed ?? localItem?.isCompleted),
          needsVerification: Boolean(rawItem.needs_verification ?? localItem?.needsVerification),
          sortOrder: Number(rawItem.sort_order || 0),
          createdAt: rawItem.created_at || new Date().toISOString(),
          updatedAt: rawItem.updated_at || new Date().toISOString(),
        };
        if (await reconcilePulledRecord({
          entity: 'itineraryItems',
          localRecord: localItem,
          cloudRecord: camelItem,
          unsyncedRecordIds,
          conflicts,
          putRecord: (rec) => db.itineraryItems.put(rec),
        })) {
          syncedCount++;
        }
      }
    }

    // 6i. Pull remote places for active trip
    const { data: cloudPlaces, error: placesPullErr } = await client
      .from('places')
      .select('*')
      .eq('trip_id', tripId);

    if (!placesPullErr && cloudPlaces && cloudPlaces.length > 0) {
      for (const rawPlace of cloudPlaces) {
        const localPlace = await db.places.get(rawPlace.id);
        const camelPlace: Place = {
          id: rawPlace.id,
          tripId: rawPlace.trip_id,
          name: rawPlace.name,
          city: rawPlace.city,
          placeType: rawPlace.place_type || 'Temple',
          significance: rawPlace.significance || undefined,
          openingHours: rawPlace.opening_hours || undefined,
          dressCode: rawPlace.dress_code || undefined,
          darshanType: rawPlace.darshan_type || undefined,
          needsVerification: Boolean(rawPlace.needs_verification),
          mapUrl: rawPlace.map_url || undefined,
          notes: rawPlace.notes || undefined,
          imageUrl: localPlace?.imageUrl,
          createdAt: rawPlace.created_at || new Date().toISOString(),
          updatedAt: rawPlace.updated_at || new Date().toISOString(),
        };
        if (await reconcilePulledRecord({
          entity: 'places',
          localRecord: localPlace,
          cloudRecord: camelPlace,
          unsyncedRecordIds,
          conflicts,
          putRecord: (rec) => db.places.put(rec),
        })) {
          syncedCount++;
        }
      }
    }

    // 6j. Pull remote checklist items for active trip
    const { data: cloudChecklists, error: chkPullErr } = await client
      .from('checklist_items')
      .select('*')
      .eq('trip_id', tripId);

    if (!chkPullErr && cloudChecklists && cloudChecklists.length > 0) {
      for (const rawChk of cloudChecklists) {
        const localChk = await db.checklists.get(rawChk.id);
        const camelChk: ChecklistItem = {
          id: rawChk.id,
          tripId: rawChk.trip_id,
          category: rawChk.category || 'Documents',
          title: rawChk.title,
          isCompleted: Boolean(rawChk.is_completed),
          sortOrder: Number(rawChk.sort_order || 0),
          checklistGroup: localChk?.checklistGroup,
          subcategory: localChk?.subcategory,
          priority: localChk?.priority,
          createdAt: rawChk.created_at || new Date().toISOString(),
          updatedAt: rawChk.updated_at || new Date().toISOString(),
        };
        if (await reconcilePulledRecord({
          entity: 'checklists',
          localRecord: localChk,
          cloudRecord: camelChk,
          unsyncedRecordIds,
          conflicts,
          putRecord: (rec) => db.checklists.put(rec),
        })) {
          syncedCount++;
        }
      }
    }

    // 6k. Pull remote trip notes for active trip (preserving local media attachments)
    const { data: cloudNotes, error: notesPullErr } = await client
      .from('trip_notes')
      .select('*')
      .eq('trip_id', tripId);

    if (!notesPullErr && cloudNotes && cloudNotes.length > 0) {
      for (const rawNote of cloudNotes) {
        const localNote = await db.notes.get(rawNote.id);
        const camelNote: TripNote = hydrateTripNoteFromCloud({
          ...(localNote || {}),
          id: rawNote.id,
          tripId: rawNote.trip_id,
          dayId: rawNote.day_id || localNote?.dayId || undefined,
          title: rawNote.title || 'Memory',
          content: rawNote.content || '',
          category: rawNote.category || 'General',
          createdAt: rawNote.created_at || new Date().toISOString(),
          updatedAt: rawNote.updated_at || new Date().toISOString(),
        });
        if (await reconcilePulledRecord({
          entity: 'notes',
          localRecord: localNote,
          cloudRecord: camelNote,
          unsyncedRecordIds,
          conflicts,
          putRecord: (rec) => db.notes.put(rec),
        })) {
          syncedCount++;
        }
      }
    }

    // 7. Verify actual Supabase database row counts
    const rowCounts = await fetchCloudRowCounts(client, tripId);

    const syncedIso = new Date().toISOString();
    await db.meta.put({
      key: 'lastSyncedAt',
      value: syncedIso,
      updatedAt: syncedIso,
    });

    const remainingPending = await db.syncQueue.where('status').anyOf(['pending', 'failed']).count();
    const pendingQueueItems = await db.syncQueue.where('status').anyOf(['pending', 'failed']).toArray();

    const tableDetails: SyncTableDetail[] = [
      {
        name: 'Itinerary Days & Activities',
        synced: rowCounts.itineraryDays + rowCounts.itineraryItems,
        pending: pendingQueueItems.filter(q => q.entity === 'itineraryDays' || q.entity === 'itineraryItems').length,
        status: pendingQueueItems.some(q => q.entity === 'itineraryDays' || q.entity === 'itineraryItems') ? 'pending' : 'synced',
      },
      {
        name: 'Transport Journeys',
        synced: rowCounts.transportLegs,
        pending: pendingQueueItems.filter(q => q.entity === 'transportLegs').length,
        status: pendingQueueItems.some(q => q.entity === 'transportLegs') ? 'pending' : 'synced',
      },
      {
        name: 'Accommodations & Stays',
        synced: rowCounts.accommodations,
        pending: pendingQueueItems.filter(q => q.entity === 'accommodations').length,
        status: pendingQueueItems.some(q => q.entity === 'accommodations') ? 'pending' : 'synced',
      },
      {
        name: 'Documents & Passes',
        synced: rowCounts.documents,
        pending: pendingQueueItems.filter(q => q.entity === 'documents' || q.entity === 'bookings').length,
        status: pendingQueueItems.some(q => q.entity === 'documents' || q.entity === 'bookings') ? 'pending' : 'synced',
      },
      {
        name: 'Expenses & Budget',
        synced: rowCounts.expenses,
        pending: pendingQueueItems.filter(q => q.entity === 'expenses').length,
        status: pendingQueueItems.some(q => q.entity === 'expenses') ? 'pending' : 'synced',
      },
      {
        name: 'Checklists & Notes',
        synced: rowCounts.checklists + rowCounts.notes,
        pending: pendingQueueItems.filter(q => q.entity === 'checklists' || q.entity === 'notes').length,
        status: pendingQueueItems.some(q => q.entity === 'checklists' || q.entity === 'notes') ? 'pending' : 'synced',
      },
    ];

    const pendingItemsSummary = pendingQueueItems.map(q => ({
      id: q.id,
      entity: q.entity,
      action: q.action,
      recordId: q.recordId,
      timestamp: q.timestamp || (q as any).createdAt || new Date().toISOString(),
      error: q.error,
    }));

    for (const q of pendingQueueItems) {
      const lane = classifySyncQueueLane(q);
      if (q.status === 'failed') {
        laneStatuses[lane].failed++;
        if (!laneStatuses[lane].lastError && q.error) {
          laneStatuses[lane].lastError = q.error;
        }
      } else {
        laneStatuses[lane].pending++;
      }
    }

    // If any items are marked failed or queue/import/global error occurred, report status 'failed' with reason
    const failedQueueItems = pendingQueueItems.filter(q => q.status === 'failed');
    if (failedQueueItems.length > 0 || initialImportError || globalSyncError) {
      const primaryError =
        queueFailureError ||
        failedQueueItems[0]?.error ||
        globalSyncError ||
        initialImportError ||
        'One or more operations could not be synchronized to cloud';
      emitSyncProgress('failed', primaryError);
      return {
        status: 'failed',
        pendingCount: remainingPending,
        syncedCount,
        conflicts,
        lastSyncedAt: syncedIso,
        rowCounts,
        tableDetails,
        laneStatuses,
        pendingItems: pendingItemsSummary,
        error: primaryError,
        message: `Sync failed: ${primaryError}`,
        failedItems: failedItemDetails.length > 0 ? failedItemDetails : failedQueueItems.map(f => ({
          entity: f.entity,
          action: f.action,
          recordId: f.recordId,
          error: f.error,
        })),
      };
    }

    const summaryText = `Synced: ${rowCounts.itineraryDays} days, ${rowCounts.itineraryItems} activities, ${rowCounts.places} places in Supabase`;
    emitSyncProgress(
      conflicts.length > 0 ? 'partial' : 'completed',
      conflicts.length > 0 ? 'Conflicts need review' : summaryText,
      { uploaded: syncedCount }
    );

    return {
      status: conflicts.length > 0 ? 'conflict' : 'synced',
      pendingCount: remainingPending,
      syncedCount,
      conflicts,
      lastSyncedAt: syncedIso,
      rowCounts,
      tableDetails,
      laneStatuses,
      pendingItems: pendingItemsSummary,
      message: conflicts.length > 0 ? 'Sync completed with conflict alerts requiring review' : summaryText,
    };
  } catch (err: any) {
    const rawMsg = err?.message || 'Unknown network error';
    const isNetworkFetchFailure =
      rawMsg.includes('Failed to fetch') ||
      rawMsg.includes('NetworkError') ||
      rawMsg.includes('Load failed') ||
      err?.name === 'TypeError';
    const errorMsg = isNetworkFetchFailure
      ? `${rawMsg} — Unable to reach Supabase cloud server. Check your internet connection, VPN/firewall, or Supabase project URL.`
      : rawMsg;
    console.error('Cloud synchronization error:', err);
    const remainingPending = await db.syncQueue.where('status').anyOf(['pending', 'failed']).count();

    return {
      status: 'failed',
      pendingCount: remainingPending,
      syncedCount,
      conflicts,
      error: errorMsg,
      message: `Sync failed: ${errorMsg}`,
    };
  }
}

/**
 * Multi-User Global Sync:
 * Synchronizes user profile (name/bio/avatar), deleted-trip tombstones, and ALL trips
 * belonging to the signed-in Supabase user across Phone 1, Phone 2, Laptop, and PC.
 */
async function shrinkAvatarDataUrl(dataUrl: string, maxChars = 28000): Promise<string> {
  if (!dataUrl) return '';
  if (dataUrl.length <= maxChars) return dataUrl;
  if (!dataUrl.startsWith('data:image/') || typeof document === 'undefined' || typeof Image === 'undefined') {
    return '';
  }
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Avatar decode failed'));
      el.src = dataUrl;
    });
    const canvas = document.createElement('canvas');
    const size = 128;
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';
    ctx.drawImage(img, 0, 0, size, size);
    for (const q of [0.75, 0.55, 0.35]) {
      const compressed = canvas.toDataURL('image/jpeg', q);
      if (compressed.length <= maxChars) return compressed;
    }
    return '';
  } catch {
    return '';
  }
}

async function syncUserMetadataAndAllTripsWithCloud(
  client: SupabaseClient,
  user: { id: string; user_metadata?: Record<string, any> },
  activeTripId: string
): Promise<number> {
  let count = 0;
  const meta = user.user_metadata || {};

  // 1. Merge deleted-trip tombstones between user-scoped localStorage and Supabase user_metadata
  const localDeleted = new Set<string>();
  const scopedDeletedKey = scopeStorageKey('yatra_deleted_trip_ids', user.id);
  if (typeof window !== 'undefined') {
    try {
      const rawScoped = localStorage.getItem(scopedDeletedKey);
      const rawLegacy = rawScoped ? null : localStorage.getItem('yatra_deleted_trip_ids');
      const raw = rawScoped || rawLegacy;
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) arr.forEach((id) => typeof id === 'string' && localDeleted.add(id));
      }
    } catch { }
  }
  const cloudDeleted: string[] = Array.isArray(meta.yatra_deleted_trips) ? meta.yatra_deleted_trips : [];
  const mergedDeleted = new Set<string>([...localDeleted, ...cloudDeleted]);

  for (const delId of mergedDeleted) {
    await db.trips.delete(delId).catch(() => { });
  }
  if (typeof window !== 'undefined' && mergedDeleted.size > 0) {
    try {
      localStorage.setItem(scopedDeletedKey, JSON.stringify(Array.from(mergedDeleted)));
    } catch { }
  }

  // 1b. Merge per-trip lifecycle statuses (planning/preparing/active/completed) via user_metadata
  const cloudStatuses: Record<string, { status: string; updatedAt: string }> =
    meta.yatra_trip_statuses && typeof meta.yatra_trip_statuses === 'object' ? { ...meta.yatra_trip_statuses } : {};
  const statusStorageKey = scopeStorageKey('yatra_trip_statuses', user.id);
  let localStatusMap: Record<string, { status: string; updatedAt: string }> = {};
  if (typeof window !== 'undefined') {
    try {
      const raw = localStorage.getItem(statusStorageKey);
      if (raw) localStatusMap = JSON.parse(raw);
    } catch { }
  }
  let statusesChangedForCloud = false;
  let localStatusMapDirty = false;
  const allTripsForStatus = await db.trips.toArray();
  for (const t of allTripsForStatus) {
    if (!t?.id || mergedDeleted.has(t.id)) continue;
    const localMetaEntry = localStatusMap[t.id];
    const localStatus = localMetaEntry?.status || t.status;
    const localStatusMs = new Date(localMetaEntry?.updatedAt || t.updatedAt || t.createdAt || 0).getTime();
    const cloudEntry = cloudStatuses[t.id];
    const cloudUpdatedMs = cloudEntry?.updatedAt ? new Date(cloudEntry.updatedAt).getTime() : 0;

    if (cloudEntry?.status && cloudUpdatedMs > localStatusMs) {
      if (cloudEntry.status !== t.status) {
        await db.trips.update(t.id, { status: cloudEntry.status as any, updatedAt: cloudEntry.updatedAt });
        count++;
      }
      localStatusMap[t.id] = { status: cloudEntry.status, updatedAt: cloudEntry.updatedAt };
      localStatusMapDirty = true;
      if (typeof window !== 'undefined') {
        try {
          if (localStorage.getItem(scopeStorageKey('yatra_active_trip_id', user.id)) === t.id) {
            const updatedActive = await db.trips.get(t.id);
            if (updatedActive) {
              localStorage.setItem(scopeStorageKey('yatra_persisted_trip', user.id), JSON.stringify(updatedActive));
            }
          }
        } catch { }
      }
    } else if (localStatus && (localStatusMs > cloudUpdatedMs || !cloudEntry?.status)) {
      if (cloudEntry?.status !== localStatus) {
        cloudStatuses[t.id] = {
          status: localStatus,
          updatedAt: localMetaEntry?.updatedAt || t.updatedAt || new Date().toISOString(),
        };
        statusesChangedForCloud = true;
      }
    }
  }
  if (localStatusMapDirty && typeof window !== 'undefined') {
    try {
      localStorage.setItem(statusStorageKey, JSON.stringify(localStatusMap));
    } catch { }
  }

  // 1c. Merge per-trip cover images (URL/preset covers <= 4KB) via user_metadata
  const cloudCovers: Record<string, { coverImage: string; updatedAt: string }> =
    meta.yatra_trip_covers && typeof meta.yatra_trip_covers === 'object' ? { ...meta.yatra_trip_covers } : {};
  const coverStorageKey = scopeStorageKey('yatra_trip_covers', user.id);
  let localCoverMap: Record<string, { coverImage: string; updatedAt: string }> = {};
  if (typeof window !== 'undefined') {
    try {
      const raw = localStorage.getItem(coverStorageKey);
      if (raw) localCoverMap = JSON.parse(raw);
    } catch { }
  }
  let coversChangedForCloud = false;
  let localCoverMapDirty = false;
  for (const t of allTripsForStatus) {
    if (!t?.id || mergedDeleted.has(t.id)) continue;
    const localEntry = localCoverMap[t.id];
    const localCover = localEntry?.coverImage || t.coverImage;
    const localCoverMs = new Date(localEntry?.updatedAt || t.updatedAt || t.createdAt || 0).getTime();
    const cloudEntry = cloudCovers[t.id];
    const cloudCoverMs = cloudEntry?.updatedAt ? new Date(cloudEntry.updatedAt).getTime() : 0;

    if (cloudEntry?.coverImage && cloudCoverMs > localCoverMs) {
      if (cloudEntry.coverImage !== t.coverImage) {
        await db.trips.update(t.id, { coverImage: cloudEntry.coverImage, updatedAt: cloudEntry.updatedAt });
        count++;
      }
      localCoverMap[t.id] = { coverImage: cloudEntry.coverImage, updatedAt: cloudEntry.updatedAt };
      localCoverMapDirty = true;
    } else if (
      localCover &&
      localCover.length <= 4096 &&
      (localCoverMs > cloudCoverMs || !cloudEntry?.coverImage) &&
      cloudEntry?.coverImage !== localCover
    ) {
      cloudCovers[t.id] = {
        coverImage: localCover,
        updatedAt: localEntry?.updatedAt || t.updatedAt || new Date().toISOString(),
      };
      coversChangedForCloud = true;
    }
  }
  if (localCoverMapDirty && typeof window !== 'undefined') {
    try {
      localStorage.setItem(coverStorageKey, JSON.stringify(localCoverMap));
    } catch { }
  }

  // 2. Sync user profile (last-write-wins via updatedAt)
  let nextMetaProfile = meta.yatra_profile || null;
  let shouldUpdateUserMeta = mergedDeleted.size > cloudDeleted.length || statusesChangedForCloud || coversChangedForCloud;

  if (typeof window !== 'undefined') {
    try {
      const localProfile = {
        userName: localStorage.getItem('yatra_user_name') || '',
        userBio: localStorage.getItem('yatra_user_bio') || '',
        userEmail: localStorage.getItem('yatra_user_email') || '',
        userAvatar: localStorage.getItem('yatra_user_avatar') || '',
        updatedAt: localStorage.getItem('yatra_profile_updated_at') || '',
      };
      const cloudProfile = meta.yatra_profile;
      const localTs = localProfile.updatedAt ? new Date(localProfile.updatedAt).getTime() : 0;
      const cloudTs = cloudProfile?.updatedAt ? new Date(cloudProfile.updatedAt).getTime() : 0;

      if (cloudProfile && cloudTs > localTs) {
        if (cloudProfile.userName) localStorage.setItem('yatra_user_name', cloudProfile.userName);
        if (cloudProfile.userBio) localStorage.setItem('yatra_user_bio', cloudProfile.userBio);
        if (cloudProfile.userEmail) localStorage.setItem('yatra_user_email', cloudProfile.userEmail);
        if (cloudProfile.userAvatar) localStorage.setItem('yatra_user_avatar', cloudProfile.userAvatar);
        if (cloudProfile.updatedAt) localStorage.setItem('yatra_profile_updated_at', cloudProfile.updatedAt);
        window.dispatchEvent(new CustomEvent('yatra-profile-updated', { detail: cloudProfile }));
        window.dispatchEvent(new CustomEvent('yatra_profile_updated', { detail: cloudProfile }));
        window.dispatchEvent(new Event('yatra_avatar_updated'));
      } else if (
        (localProfile.userName || localProfile.userBio || localProfile.userAvatar) &&
        localTs >= cloudTs
      ) {
        const safeAvatar =
          localProfile.userAvatar && localProfile.userAvatar.length <= 32768
            ? localProfile.userAvatar
            : localProfile.userAvatar
              ? (await shrinkAvatarDataUrl(localProfile.userAvatar)) || cloudProfile?.userAvatar || ''
              : cloudProfile?.userAvatar || '';
        nextMetaProfile = {
          userName: localProfile.userName,
          userBio: localProfile.userBio,
          userEmail: localProfile.userEmail,
          userAvatar: safeAvatar,
          updatedAt: localProfile.updatedAt || new Date().toISOString(),
        };
        shouldUpdateUserMeta = true;
      }
    } catch { }
  }

  if (shouldUpdateUserMeta && typeof client.auth?.updateUser === 'function') {
    await client.auth
      .updateUser({
        data: {
          yatra_deleted_trips: Array.from(mergedDeleted),
          yatra_trip_statuses: cloudStatuses,
          yatra_trip_covers: cloudCovers,
          ...(nextMetaProfile ? { yatra_profile: nextMetaProfile } : {}),
        },
      })
      .catch(() => { });
  }

  // 3. Pull ALL trips belonging to user.id from Supabase
  const tripsQuery = client.from('trips').select('*');
  if (typeof tripsQuery?.eq !== 'function') return count;
  const { data: cloudTrips, error: tripsErr } = await tripsQuery.eq('user_id', user.id);
  if (tripsErr) {
    throw new Error(`Failed loading cloud trips: ${tripsErr.message} (Code: ${tripsErr.code || 'unknown'})`);
  }
  if (!Array.isArray(cloudTrips)) return count;

  const cloudTripIds = new Set<string>();
  for (const ct of cloudTrips) {
    if (!ct?.id || mergedDeleted.has(ct.id)) continue;
    cloudTripIds.add(ct.id);
    const localTrip = await db.trips.get(ct.id);
    const mapped: any = {
      id: ct.id,
      userId: ct.user_id || user.id,
      title: ct.title,
      origin: ct.origin || '',
      destination: ct.destination || '',
      startDate: ct.start_date || '',
      endDate: ct.end_date || '',
      totalBudget: Number(ct.total_budget || 0),
      emergencyReserve: Number(ct.emergency_reserve || 0),
      openingCash: Number(ct.opening_cash || 0),
      totalUpiAmount: ct.total_upi_amount != null ? Number(ct.total_upi_amount) : undefined,
      isActive: Boolean(ct.is_active),
      status: ct.status || cloudStatuses[ct.id]?.status || localTrip?.status || 'planning',
      tripType: ct.trip_type || localTrip?.tripType || undefined,
      coverImage: ct.cover_image || localTrip?.coverImage || undefined,
      notes: ct.notes || localTrip?.notes || undefined,
      placesCount: ct.places_count != null ? Number(ct.places_count) : localTrip?.placesCount,
      createdAt: ct.created_at || new Date().toISOString(),
      updatedAt: ct.updated_at || new Date().toISOString(),
    };
    if (!localTrip) {
      await db.trips.put(mapped);
      count++;
    } else {
      const rTs = new Date(mapped.updatedAt).getTime();
      const lTs = new Date(localTrip.updatedAt || localTrip.createdAt).getTime();
      if (rTs > lTs) {
        await db.trips.put({ ...localTrip, ...mapped, userId: user.id });
        count++;
      } else if (localTrip.userId !== user.id) {
        // Cloud confirms user.id owns this canonical trip ID: reclaim local seed/offline record for this user
        await db.trips.update(localTrip.id, { userId: user.id });
        count++;
      }
    }
  }

  // 4. Push any local non-deleted trips owned by user.id that are missing in Supabase
  const allLocalTrips = getTripsForUser(await db.trips.toArray(), user.id);
  const missingInCloud = allLocalTrips.filter(
    (t) => !mergedDeleted.has(t.id) && !cloudTripIds.has(t.id) && !cloudTripIds.has(toDeterministicUUID(t.id))
  );
  if (missingInCloud.length > 0) {
    const payloads = missingInCloud.map((t) => formatRecordForPostgres('trips', t, user.id));
    const { error: upErr } = await client.from('trips').upsert(payloads, { onConflict: 'id' });
    if (upErr) {
      throw new Error(`Failed pushing local trips to cloud: ${upErr.message} (Code: ${upErr.code || 'unknown'})`);
    }
    count += payloads.length;
  }

  // 5. Hydrate missing child records for other trips in background in parallel (never block initial trip list!)
  const childTables: Array<{ pg: string; dexie: any }> = [
    { pg: 'itinerary_days', dexie: db.itineraryDays },
    { pg: 'itinerary_items', dexie: db.itineraryItems },
    { pg: 'expenses', dexie: db.expenses },
    { pg: 'booking_documents', dexie: db.documents },
    { pg: 'transport_legs', dexie: db.transportLegs },
    { pg: 'accommodation_stays', dexie: db.accommodations },
    { pg: 'places', dexie: db.places },
    { pg: 'checklist_items', dexie: db.checklists },
    { pg: 'trip_notes', dexie: db.notes },
  ];

  const tripsToHydrate = Array.from(cloudTripIds).filter(
    (cid) => cid !== activeTripId && !hydratedInactiveTrips.has(`${user.id}:${cid}`)
  );

  if (tripsToHydrate.length > 0) {
    void Promise.all(
      tripsToHydrate.map(async (cid) => {
        hydratedInactiveTrips.add(`${user.id}:${cid}`);
        await Promise.all(
          childTables.map(async (tbl) => {
            try {
              const localCount = await tbl.dexie.where('tripId').equals(cid).count().catch(() => 0);
              if (localCount > 0) return;
              const q = client.from(tbl.pg).select('*');
              if (typeof q?.eq !== 'function') return;
              const { data: rows } = await q.eq('trip_id', cid);
              if (Array.isArray(rows) && rows.length > 0) {
                for (const row of rows) {
                  const baseRow = {
                    ...row,
                    tripId: row.trip_id || cid,
                    dayId: row.day_id || undefined,
                    createdAt: row.created_at || new Date().toISOString(),
                    updatedAt: row.updated_at || new Date().toISOString(),
                  };
                  const finalRow =
                    tbl.pg === 'trip_notes' ? hydrateTripNoteFromCloud(baseRow) : baseRow;
                  await tbl.dexie.put(finalRow).catch(() => { });
                }
              }
            } catch {
              // Ignore isolated background hydration errors
            }
          })
        );
      })
    ).catch(() => { });
  }

  return count;
}

/**
 * Compare local and cloud trip fields to determine if a real data divergence exists
 */
export function hasMeaningfulTripDifference(local: any, cloud: any): boolean {
  if (!local || !cloud) return false;
  return (
    (local.title || '') !== (cloud.title || '') ||
    (local.origin || '') !== (cloud.origin || '') ||
    (local.destination || '') !== (cloud.destination || '') ||
    (local.startDate || '') !== (cloud.startDate || '') ||
    (local.endDate || '') !== (cloud.endDate || '') ||
    Number(local.totalBudget || 0) !== Number(cloud.totalBudget || 0) ||
    Number(local.emergencyReserve || 0) !== Number(cloud.emergencyReserve || 0) ||
    Number(local.openingCash || 0) !== Number(cloud.openingCash || 0) ||
    (local.notes || '') !== (cloud.notes || '') ||
    (local.status || 'planning') !== (cloud.status || 'planning') ||
    Boolean(local.isActive) !== Boolean(cloud.isActive)
  );
}

/**
 * Conflict resolution handler
 */
export async function resolveConflict(
  conflict: ConflictItem,
  choice: 'keep_local' | 'keep_cloud'
): Promise<void> {
  const table = (db as any)[conflict.entity];
  if (!table) return;

  if (choice === 'keep_local') {
    const updatedLocal = {
      ...conflict.localData,
      updatedAt: new Date().toISOString(),
    };
    await table.put(updatedLocal);
    await queueOfflineChange(conflict.entity, 'update', conflict.recordId, updatedLocal);
  } else {
    // Dismiss pending local edits for this record so they do not overwrite cloud
    await db.syncQueue
      .where('entity')
      .equals(conflict.entity)
      .and(q => q.recordId === conflict.recordId)
      .delete();
    await table.put(conflict.cloudData);
  }
}

/**
 * Fast-path trip-list pull for login / session restoration:
 * fetches only the authenticated user's trips table (1 query) so My Trips
 * renders authorized cloud trips immediately without waiting for all child tables.
 */
export async function pullCloudTripsFast(userId: string): Promise<Trip[]> {
  const client = getSupabaseClient();
  if (!client || !userId || (typeof navigator !== 'undefined' && !navigator.onLine)) {
    return getAllTrips();
  }
  try {
    const deleted = new Set<string>();
    if (typeof window !== 'undefined') {
      try {
        const rawDel = localStorage.getItem(scopeStorageKey('yatra_deleted_trips', userId));
        if (rawDel) {
          const arr = JSON.parse(rawDel);
          if (Array.isArray(arr)) arr.forEach((id) => typeof id === 'string' && deleted.add(id));
        }
      } catch { }
    }
    const { data: cloudTrips, error } = await client
      .from('trips')
      .select('*')
      .eq('user_id', userId);
    if (!error && Array.isArray(cloudTrips)) {
      for (const ct of cloudTrips) {
        if (!ct?.id || deleted.has(ct.id)) continue;
        const localTrip = await db.trips.get(ct.id);
        const mapped: Trip = {
          id: ct.id,
          userId: ct.user_id || userId,
          title: ct.title,
          origin: ct.origin || '',
          destination: ct.destination || '',
          startDate: ct.start_date || '',
          endDate: ct.end_date || '',
          totalBudget: Number(ct.total_budget || 0),
          emergencyReserve: Number(ct.emergency_reserve || 0),
          openingCash: Number(ct.opening_cash || 0),
          totalUpiAmount: ct.total_upi_amount != null ? Number(ct.total_upi_amount) : undefined,
          isActive: Boolean(ct.is_active),
          status: ct.status || localTrip?.status || 'planning',
          tripType: ct.trip_type || localTrip?.tripType || undefined,
          coverImage: ct.cover_image || localTrip?.coverImage || undefined,
          notes: ct.notes || localTrip?.notes || undefined,
          placesCount: ct.places_count != null ? Number(ct.places_count) : localTrip?.placesCount,
          createdAt: ct.created_at || new Date().toISOString(),
          updatedAt: ct.updated_at || new Date().toISOString(),
        };
        const rTs = new Date(mapped.updatedAt).getTime();
        const lTs = localTrip ? new Date(localTrip.updatedAt || localTrip.createdAt).getTime() : 0;
        if (!localTrip || rTs > lTs) {
          await db.trips.put({ ...(localTrip || {}), ...mapped, userId });
        }
      }
    }
  } catch {
    // Non-blocking fast path; full syncWithCloud reconciles any transient errors
  }
  return getAllTrips();
}
