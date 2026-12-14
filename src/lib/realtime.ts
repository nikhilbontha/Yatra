import { SupabaseClient } from '@supabase/supabase-js';
import { db, recordDeletedStay, recordDeletedTransport } from './db';
import { getActiveUserId, scopeStorageKey } from './user-isolation';
import { hydrateTripNoteFromCloud } from './memories-helpers';
import { toCamelCase } from './sync';

export type RealtimeConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'error';

export const REALTIME_CHILD_TABLES = [
  'itinerary_days',
  'itinerary_items',
  'expenses',
  'transport_legs',
  'accommodation_stays',
  'booking_documents',
  'places',
  'checklist_items',
  'trip_notes',
] as const;

export type RealtimeChildTable = (typeof REALTIME_CHILD_TABLES)[number];

const PG_TO_DEXIE_TABLE: Record<string, any> = {
  trips: db.trips,
  itinerary_days: db.itineraryDays,
  itinerary_items: db.itineraryItems,
  expenses: db.expenses,
  transport_legs: db.transportLegs,
  accommodation_stays: db.accommodations,
  booking_documents: db.documents,
  places: db.places,
  checklist_items: db.checklists,
  trip_notes: db.notes,
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface RealtimeChangeEvent {
  table: string;
  eventType: 'INSERT' | 'UPDATE' | 'DELETE';
  recordId: string;
  applied: boolean;
  deferredToSync?: boolean;
}

export interface StartRealtimeOptions {
  client: SupabaseClient;
  userId: string;
  activeTripId?: string | null;
  onDataApplied?: (evt: RealtimeChangeEvent) => void;
  onReconnectReconcile?: () => void;
  onStatusChange?: (status: RealtimeConnectionStatus) => void;
}

let activeChannel: any = null;
let activeClientRef: SupabaseClient | null = null;
let activeSubscriptionKey: string | null = null;
let currentStatus: RealtimeConnectionStatus = 'disconnected';
let hadPriorDisconnectOrError = false;
const statusListeners = new Set<(status: RealtimeConnectionStatus) => void>();

function setStatus(next: RealtimeConnectionStatus, cb?: (s: RealtimeConnectionStatus) => void) {
  currentStatus = next;
  if (cb) cb(next);
  for (const listener of statusListeners) {
    try {
      listener(next);
    } catch { }
  }
}

export function getRealtimeStatus(): RealtimeConnectionStatus {
  return currentStatus;
}

export function subscribeRealtimeStatus(listener: (status: RealtimeConnectionStatus) => void): () => void {
  statusListeners.add(listener);
  listener(currentStatus);
  return () => {
    statusListeners.delete(listener);
  };
}

/**
 * Map a snake_case Supabase row to the local Dexie camelCase shape.
 */
export function mapRealtimeRowToLocal(tableName: string, row: Record<string, any>): Record<string, any> {
  const camel = toCamelCase(row);
  if (tableName === 'trip_notes') {
    return hydrateTripNoteFromCloud(camel);
  }
  if (tableName === 'itinerary_days') {
    return {
      ...camel,
      details: row.details ?? row.notes ?? camel.details,
      tasks: Array.isArray(camel.tasks) ? camel.tasks : [],
    };
  }
  return camel;
}

/**
 * Apply a single Supabase Realtime `postgres_changes` payload to local Dexie.
 * Never overwrites a record that has pending/failed local mutations in `db.syncQueue`.
 */
export async function applyRealtimeChangeToLocal(
  tableName: string,
  payload: { eventType: 'INSERT' | 'UPDATE' | 'DELETE'; new?: any; old?: any }
): Promise<RealtimeChangeEvent> {
  const dexieTable = PG_TO_DEXIE_TABLE[tableName];
  const record = payload.eventType === 'DELETE' ? payload.old : payload.new;
  const recordId = String(record?.id || '');

  if (!dexieTable || !recordId) {
    return { table: tableName, eventType: payload.eventType, recordId, applied: false };
  }

  // Protect any pending/failed local mutations for this recordId
  try {
    const queueItems = await db.syncQueue.toArray();
    const hasPendingLocal = queueItems.some(
      (q) => q.status !== 'synced' && q.recordId === recordId
    );
    if (hasPendingLocal) {
      return {
        table: tableName,
        eventType: payload.eventType,
        recordId,
        applied: false,
        deferredToSync: true,
      };
    }
  } catch { }

  if (tableName === 'trips' && payload.eventType !== 'DELETE' && typeof window !== 'undefined') {
    try {
      const uid = String(record?.user_id || getActiveUserId());
      const rawDel =
        localStorage.getItem(scopeStorageKey('yatra_deleted_trip_ids', uid)) ||
        localStorage.getItem('yatra_deleted_trip_ids');
      if (rawDel) {
        const delIds = JSON.parse(rawDel);
        if (Array.isArray(delIds) && delIds.includes(recordId)) {
          return { table: tableName, eventType: payload.eventType, recordId, applied: false };
        }
      }
    } catch { }
  }

  if (tableName === 'trip_notes' && payload.eventType !== 'DELETE' && typeof window !== 'undefined') {
    try {
      const uid = getActiveUserId();
      const rawDel = localStorage.getItem(scopeStorageKey('yatra_deleted_note_ids', uid));
      if (rawDel) {
        const delIds = JSON.parse(rawDel);
        if (Array.isArray(delIds) && delIds.includes(recordId)) {
          return { table: tableName, eventType: payload.eventType, recordId, applied: false };
        }
      }
    } catch { }
  }

  if (payload.eventType === 'DELETE') {
    if (tableName === 'accommodation_stays') {
      await recordDeletedStay(recordId).catch(() => { });
    } else if (tableName === 'transport_legs') {
      await recordDeletedTransport(recordId).catch(() => { });
    }
    await dexieTable.delete(recordId).catch(() => { });
    return { table: tableName, eventType: 'DELETE', recordId, applied: true };
  }

  const mapped = mapRealtimeRowToLocal(tableName, record);
  const existing = await dexieTable.get(recordId).catch(() => undefined);
  if (existing) {
    const remoteTs = new Date(mapped.updatedAt || mapped.createdAt || 0).getTime();
    const localTs = new Date(existing.updatedAt || existing.createdAt || 0).getTime();
    if (localTs > remoteTs) {
      return { table: tableName, eventType: payload.eventType, recordId, applied: false };
    }
    await dexieTable.put({ ...existing, ...mapped });
  } else {
    await dexieTable.put(mapped);
  }

  return { table: tableName, eventType: payload.eventType, recordId, applied: true };
}

/**
 * Start or reuse a single deduplicated Supabase Realtime subscription for the
 * authenticated user (`trips` filtered by `user_id`) and active trip child tables
 * (`trip_id=eq.${activeTripId}`).
 */
export function startRealtimeSync(options: StartRealtimeOptions): () => void {
  const { client, userId, activeTripId, onDataApplied, onReconnectReconcile, onStatusChange } = options;
  if (!client || typeof (client as any).channel !== 'function' || !userId) {
    setStatus('disconnected', onStatusChange);
    return () => { };
  }

  const cleanTripId = activeTripId && UUID_RE.test(activeTripId) ? activeTripId : '';
  const subKey = `${userId}:${cleanTripId}`;

  if (activeChannel && activeSubscriptionKey === subKey && activeClientRef === client) {
    return () => stopRealtimeSync();
  }

  stopRealtimeSync();
  activeClientRef = client;
  activeSubscriptionKey = subKey;
  hadPriorDisconnectOrError = false;
  setStatus('connecting', onStatusChange);

  const channel = (client as any).channel(`nikdhara-sync-${subKey}`);

  // 1. User-owned trips table (has direct user_id column)
  channel.on(
    'postgres_changes',
    {
      event: '*',
      schema: 'public',
      table: 'trips',
      filter: `user_id=eq.${userId}`,
    },
    async (payload: any) => {
      const evt = await applyRealtimeChangeToLocal('trips', payload);
      if (evt.applied && onDataApplied) onDataApplied(evt);
      if (evt.deferredToSync && onReconnectReconcile) onReconnectReconcile();
    }
  );

  // 2. Trip-scoped child tables (ownership enforced via trip_id + RLS)
  if (cleanTripId) {
    for (const childTable of REALTIME_CHILD_TABLES) {
      channel.on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: childTable,
          filter: `trip_id=eq.${cleanTripId}`,
        },
        async (payload: any) => {
          const evt = await applyRealtimeChangeToLocal(childTable, payload);
          if (evt.applied && onDataApplied) onDataApplied(evt);
          if (evt.deferredToSync && onReconnectReconcile) onReconnectReconcile();
        }
      );
    }
  }

  channel.subscribe((status: string) => {
    if (status === 'SUBSCRIBED') {
      const shouldReconcile = hadPriorDisconnectOrError;
      hadPriorDisconnectOrError = false;
      setStatus('connected', onStatusChange);
      if (shouldReconcile && onReconnectReconcile) {
        onReconnectReconcile();
      }
    } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
      hadPriorDisconnectOrError = true;
      setStatus('error', onStatusChange);
    } else if (status === 'CLOSED') {
      hadPriorDisconnectOrError = true;
      setStatus('disconnected', onStatusChange);
    }
  });

  activeChannel = channel;
  return () => stopRealtimeSync();
}

export function stopRealtimeSync(): void {
  if (activeChannel) {
    try {
      if (activeClientRef && typeof (activeClientRef as any).removeChannel === 'function') {
        (activeClientRef as any).removeChannel(activeChannel);
      } else if (typeof activeChannel.unsubscribe === 'function') {
        activeChannel.unsubscribe();
      }
    } catch { }
  }
  activeChannel = null;
  activeClientRef = null;
  activeSubscriptionKey = null;
  hadPriorDisconnectOrError = false;
  setStatus('disconnected');
}
