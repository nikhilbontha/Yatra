import { describe, it, expect, beforeEach, vi } from 'vitest';

const { memStore, makeTableMock } = vi.hoisted(() => {
  const memStore: Record<string, any[]> = {
    trips: [],
    itineraryDays: [],
    itineraryItems: [],
    expenses: [],
    bookings: [],
    documents: [],
    transportLegs: [],
    accommodations: [],
    places: [],
    checklists: [],
    notes: [],
    syncQueue: [],
    meta: [],
  };

  const makeTableMock = (name: string) => ({
    async get(id: string) {
      if (name === 'meta') return memStore.meta.find((r) => r.key === id);
      return memStore[name].find((r) => r.id === id);
    },
    async put(row: any) {
      if (name === 'meta') {
        const idx = memStore.meta.findIndex((r) => r.key === row.key);
        if (idx >= 0) memStore.meta[idx] = { ...row };
        else memStore.meta.push({ ...row });
        return row.key;
      }
      const idx = memStore[name].findIndex((r) => r.id === row.id);
      if (idx >= 0) memStore[name][idx] = { ...row };
      else memStore[name].push({ ...row });
      return row.id;
    },
    async update(id: string, patch: any) {
      const idx = memStore[name].findIndex((r) => r.id === id);
      if (idx >= 0) memStore[name][idx] = { ...memStore[name][idx], ...patch };
    },
    async delete(id: string) {
      if (name === 'meta') {
        memStore.meta = memStore.meta.filter((r) => r.key !== id);
        return;
      }
      memStore[name] = memStore[name].filter((r) => r.id !== id);
    },
    async toArray() {
      return [...memStore[name]];
    },
    where(field: string) {
      return {
        anyOf(vals: any[]) {
          return {
            async toArray() {
              return memStore[name].filter((r) => vals.includes(r[field]));
            },
            and(pred: (r: any) => boolean) {
              return {
                async toArray() {
                  return memStore[name].filter((r) => vals.includes(r[field]) && pred(r));
                },
              };
            },
          };
        },
        equals(val: any) {
          return {
            async toArray() {
              return memStore[name].filter((r) => r[field] === val);
            },
            async delete() {
              memStore[name] = memStore[name].filter((r) => r[field] !== val);
            },
            and(pred: (r: any) => boolean) {
              return {
                async delete() {
                  memStore[name] = memStore[name].filter((r) => !(r[field] === val && pred(r)));
                },
              };
            },
          };
        },
      };
    },
  });

  return { memStore, makeTableMock };
});

vi.mock('@/lib/db', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/db')>();
  const mockDb: any = {
    trips: makeTableMock('trips'),
    itineraryDays: makeTableMock('itineraryDays'),
    itineraryItems: makeTableMock('itineraryItems'),
    expenses: makeTableMock('expenses'),
    bookings: makeTableMock('bookings'),
    documents: makeTableMock('documents'),
    transportLegs: makeTableMock('transportLegs'),
    accommodations: makeTableMock('accommodations'),
    places: makeTableMock('places'),
    checklists: makeTableMock('checklists'),
    notes: makeTableMock('notes'),
    syncQueue: makeTableMock('syncQueue'),
    meta: makeTableMock('meta'),
    transaction: async (_mode: string, _tables: any[], fn: () => Promise<void>) => {
      await fn();
    },
  };
  // Patch db methods in-place so real exported functions (updateCustomTripDetails, deleteCustomTrip) use mockDb
  Object.assign(actual.db, mockDb);
  return actual;
});

import { db, deleteCustomTrip, updateCustomTripDetails } from '@/lib/db';
import { applyRealtimeChangeToLocal } from '@/lib/realtime';
import { scopeStorageKey, setActiveUserId } from '@/lib/user-isolation';

describe('Stage 3 — Trip Edit, Delete & Anti-Resurrection', () => {
  const userId = 'c1fa11ad-f348-45bb-a8bd-d7660a9f2118';
  const tripId = '2a680090-a279-41f6-a5d8-40b9a7af4125';

  beforeEach(() => {
    for (const k of Object.keys(memStore)) {
      memStore[k] = [];
    }
    const ls: Record<string, string> = {};
    vi.stubGlobal('window', {});
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => (k in ls ? ls[k] : null),
      setItem: (k: string, v: string) => {
        ls[k] = String(v);
      },
      removeItem: (k: string) => {
        delete ls[k];
      },
    });
    setActiveUserId(userId);
  });

  it('updateCustomTripDetails updates trip title, status map, and yatra_persisted_all_trips cleanly', async () => {
    const original = {
      id: tripId,
      userId,
      title: 'delhi',
      origin: 'Hyderabad',
      destination: 'Delhi',
      startDate: '2026-12-11',
      endDate: '2026-12-18',
      totalBudget: 10000,
      emergencyReserve: 0,
      openingCash: 0,
      isActive: false,
      status: 'planning' as const,
      createdAt: '2026-12-05T06:14:29.189Z',
      updatedAt: '2026-12-05T06:14:29.189Z',
    };
    await db.trips.put(original);
    localStorage.setItem(scopeStorageKey('yatra_persisted_all_trips', userId), JSON.stringify([original]));

    const updated = await updateCustomTripDetails(tripId, { title: 'Delhi Heritage Yatra' });
    expect(updated.title).toBe('Delhi Heritage Yatra');
    expect(updated.status).toBe('planning');

    const statusMap = JSON.parse(localStorage.getItem(scopeStorageKey('yatra_trip_statuses', userId)) || '{}');
    expect(statusMap[tripId]?.status).toBe('planning');

    const cachedAll = JSON.parse(localStorage.getItem(scopeStorageKey('yatra_persisted_all_trips', userId)) || '[]');
    expect(cachedAll[0]?.title).toBe('Delhi Heritage Yatra');

    expect(memStore.syncQueue.some((q) => q.entity === 'trips' && q.action === 'update' && q.recordId === tripId)).toBe(true);
  });

  it('deleteCustomTrip cascades child records, cancels pending updates, records tombstone, and blocks Realtime resurrection', async () => {
    await db.trips.put({
      id: tripId,
      userId,
      title: 'delhi',
      origin: 'Hyderabad',
      destination: 'Delhi',
      startDate: '2026-12-11',
      endDate: '2026-12-18',
      totalBudget: 10000,
      emergencyReserve: 0,
      openingCash: 0,
      isActive: false,
      status: 'planning' as const,
      createdAt: '2026-12-05T06:14:29.189Z',
      updatedAt: '2026-12-05T06:14:29.189Z',
    });
    await db.expenses.put({
      id: 'exp-1',
      tripId,
      date: '2026-12-11',
      title: 'Ticket',
      amount: 500,
      category: 'Transport',
      paymentMethod: 'UPI',
      isCashInflow: false,
      createdAt: '2026-12-11T00:00:00.000Z',
      updatedAt: '2026-12-11T00:00:00.000Z',
    });
    await db.syncQueue.put({
      id: 'q-stale-update',
      entity: 'trips',
      action: 'update',
      recordId: tripId,
      payload: { id: tripId, title: 'delhi' },
      status: 'pending',
      timestamp: new Date().toISOString(),
    });

    await deleteCustomTrip(tripId);

    expect(await db.trips.get(tripId)).toBeUndefined();
    expect(memStore.expenses).toHaveLength(0);
    // Stale update queue item must be cancelled so it cannot resurrect the trip
    expect(memStore.syncQueue.some((q) => q.id === 'q-stale-update')).toBe(false);
    expect(memStore.syncQueue.some((q) => q.entity === 'trips' && q.action === 'delete' && q.recordId === tripId)).toBe(true);

    const delIds = JSON.parse(localStorage.getItem(scopeStorageKey('yatra_deleted_trip_ids', userId)) || '[]');
    expect(delIds).toContain(tripId);

    // Simulate stale Realtime INSERT/UPDATE arriving for the deleted trip
    const rtEvt = await applyRealtimeChangeToLocal('trips', {
      eventType: 'UPDATE',
      new: { id: tripId, user_id: userId, title: 'delhi', updated_at: new Date().toISOString() },
    });
    expect(rtEvt.applied).toBe(false);
    expect(await db.trips.get(tripId)).toBeUndefined();
  });
});
