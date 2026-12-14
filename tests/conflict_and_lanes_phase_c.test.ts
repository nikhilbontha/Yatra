import { describe, it, expect, beforeEach, vi } from 'vitest';

const { memStore, makeTableMock } = vi.hoisted(() => {
  const memStore: Record<string, any[]> = {
    trips: [],
    itineraryDays: [],
    itineraryItems: [],
    expenses: [],
    transportLegs: [],
    notes: [],
    accommodations: [],
    places: [],
    checklists: [],
    documents: [],
    syncQueue: [],
  };

  const makeTableMock = (name: string) => ({
    async get(id: string) {
      return memStore[name].find((r) => r.id === id);
    },
    async put(row: any) {
      const idx = memStore[name].findIndex((r) => r.id === row.id);
      if (idx >= 0) memStore[name][idx] = { ...row };
      else memStore[name].push({ ...row });
      return row.id;
    },
    async delete(id: string) {
      memStore[name] = memStore[name].filter((r) => r.id !== id);
    },
    async toArray() {
      return [...memStore[name]];
    },
    where(field: string) {
      return {
        equals(val: any) {
          let extraFilter: ((r: any) => boolean) | null = null;
          const chain: any = {
            and(fn: (r: any) => boolean) {
              extraFilter = fn;
              return chain;
            },
            async delete() {
              memStore[name] = memStore[name].filter((r) => {
                const match = r[field] === val && (!extraFilter || extraFilter(r));
                return !match;
              });
            },
          };
          return chain;
        },
      };
    },
  });

  return { memStore, makeTableMock };
});

vi.mock('@/lib/db', () => ({
  db: {
    trips: makeTableMock('trips'),
    itineraryDays: makeTableMock('itineraryDays'),
    itineraryItems: makeTableMock('itineraryItems'),
    expenses: makeTableMock('expenses'),
    transportLegs: makeTableMock('transportLegs'),
    notes: makeTableMock('notes'),
    accommodations: makeTableMock('accommodations'),
    places: makeTableMock('places'),
    checklists: makeTableMock('checklists'),
    documents: makeTableMock('documents'),
    syncQueue: makeTableMock('syncQueue'),
  },
  queueOfflineChange: vi.fn(async (entity: string, action: string, recordId: string, payload: any) => {
    memStore.syncQueue.push({
      id: `q-${recordId}`,
      entity,
      action,
      recordId,
      payload,
      timestamp: new Date().toISOString(),
      status: 'pending',
      retryCount: 0,
    });
  }),
  CONFIRMED_TRIP_ID: '00000000-0000-4000-8000-000000000003',
  getFullTripData: vi.fn(async () => ({})),
  getUserDeletedStayIds: vi.fn(async () => []),
  getUserDeletedTransportIds: vi.fn(async () => []),
}));

import { db } from '@/lib/db';
import {
  classifySyncQueueLane,
  reconcilePulledRecord,
  resolveConflict,
} from '@/lib/sync';
import type { ConflictItem } from '@/types/trip';

describe('Phase C — Conflict Resolution & Independent Queue Lanes', () => {
  beforeEach(() => {
    for (const key of Object.keys(memStore)) {
      memStore[key] = [];
    }
  });

  it('classifies syncQueue items into independent structured, documents, media, and archives lanes', () => {
    expect(classifySyncQueueLane({ entity: 'trips', payload: {} })).toBe('structured');
    expect(classifySyncQueueLane({ entity: 'itineraryDays', payload: {} })).toBe('structured');
    expect(classifySyncQueueLane({ entity: 'expenses', payload: {} })).toBe('structured');
    expect(classifySyncQueueLane({ entity: 'notes', payload: { title: 'Plain text note' } })).toBe('structured');

    expect(classifySyncQueueLane({ entity: 'documents', payload: {} })).toBe('documents');
    expect(classifySyncQueueLane({ entity: 'bookings', payload: {} })).toBe('documents');

    expect(classifySyncQueueLane({ entity: 'notes', payload: { mediaType: 'photo' } })).toBe('media');
    expect(classifySyncQueueLane({ entity: 'notes', payload: { mediaType: 'video', driveFileId: 'drv-1' } })).toBe('media');

    expect(classifySyncQueueLane({ entity: 'tripArchives', payload: {} })).toBe('archives');
  });

  it('protects pending/failed local edits and records explicit ConflictItem instead of overwriting', async () => {
    const expId = '11111111-1111-4111-8111-111111111111';
    const localExp = {
      id: expId,
      tripId: 'trip-1',
      title: 'Hotel Deposit (Local Offline)',
      amount: 2500,
      updatedAt: '2026-12-12T09:00:00.000Z',
    };
    const cloudExp = {
      id: expId,
      tripId: 'trip-1',
      title: 'Hotel Deposit (Other Device)',
      amount: 3200,
      updatedAt: '2026-12-12T10:00:00.000Z',
    };

    await db.expenses.put(localExp as any);
    const conflicts: ConflictItem[] = [];
    const unsynced = new Set<string>([expId]);

    const applied = await reconcilePulledRecord({
      entity: 'expenses',
      localRecord: localExp,
      cloudRecord: cloudExp,
      unsyncedRecordIds: unsynced,
      conflicts,
      putRecord: (rec) => db.expenses.put(rec as any),
    });

    expect(applied).toBe(false);
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0].entity).toBe('expenses');
    expect(conflicts[0].recordId).toBe(expId);
    expect((await db.expenses.get(expId))?.amount).toBe(2500);
  });

  it('resolves conflicts cleanly for both keep_local and keep_cloud', async () => {
    const expId = '22222222-2222-4222-8222-222222222222';
    const conflict: ConflictItem = {
      id: `conf-expenses-${expId}`,
      entity: 'expenses',
      recordId: expId,
      localData: { id: expId, amount: 1500, title: 'Local' },
      cloudData: { id: expId, amount: 2000, title: 'Cloud' },
      localUpdatedAt: '2026-12-12T09:00:00.000Z',
      cloudUpdatedAt: '2026-12-12T10:00:00.000Z',
    };

    // keep_local preserves local data and queues for cloud push
    await resolveConflict(conflict, 'keep_local');
    expect((await db.expenses.get(expId))?.amount).toBe(1500);
    expect(memStore.syncQueue).toHaveLength(1);

    // keep_cloud clears queued item and applies cloud data
    await resolveConflict(conflict, 'keep_cloud');
    expect((await db.expenses.get(expId))?.amount).toBe(2000);
    expect(memStore.syncQueue).toHaveLength(0);
  });
});
