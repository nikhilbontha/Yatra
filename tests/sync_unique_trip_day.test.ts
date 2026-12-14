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
    async update(id: string, patch: any) {
      const idx = memStore[name].findIndex((r) => r.id === id);
      if (idx >= 0) memStore[name][idx] = { ...memStore[name][idx], ...patch };
    },
    async delete(id: string) {
      memStore[name] = memStore[name].filter((r) => r.id !== id);
    },
    async toArray() {
      return [...memStore[name]];
    },
    async clear() {
      memStore[name] = [];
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
  getFullTripData: vi.fn(async (tripId: string) => {
    const trip = memStore.trips.find((t) => t.id === tripId) || null;
    const items = memStore.itineraryItems.filter((i) => i.tripId === tripId);
    const days = memStore.itineraryDays
      .filter((d) => d.tripId === tripId)
      .map((d) => ({
        ...d,
        tasks: items.filter((i) => i.dayId === d.id),
      }));
    return {
      trip,
      days,
      expenses: memStore.expenses.filter((e) => e.tripId === tripId),
      bookings: [],
      documents: memStore.documents.filter((d) => d.tripId === tripId),
      transportLegs: memStore.transportLegs.filter((t) => t.tripId === tripId),
      accommodations: memStore.accommodations.filter((a) => a.tripId === tripId),
      places: memStore.places.filter((p) => p.tripId === tripId),
      checklists: memStore.checklists.filter((c) => c.tripId === tripId),
      notes: memStore.notes.filter((n) => n.tripId === tripId),
    };
  }),
}));

import { db } from '@/lib/db';
import {
  reconcileItineraryDayConflict,
  remapLocalDayId,
  safeInitialCloudImport,
} from '@/lib/sync';

interface MockDayRow {
  id: string;
  trip_id: string;
  day_number: number;
  date: string;
  title: string;
  location?: string | null;
  status?: string;
  notes?: string | null;
  details?: string | null;
  created_at: string;
  updated_at: string;
}

function createStrictSupabaseMock(initialCloudDays: MockDayRow[] = []) {
  const tables: Record<string, any[]> = {
    trips: [
      {
        id: '11111111-1111-4111-8111-111111111111',
        user_id: 'user-1',
        title: 'Tirupati Darshan',
        origin: 'Hyderabad',
        destination: 'Tirupati',
        start_date: '2026-07-23',
        end_date: '2026-07-27',
        total_budget: 10000,
        emergency_reserve: 0,
        opening_cash: 0,
        is_active: true,
        created_at: '2026-07-01T00:00:00.000Z',
        updated_at: '2026-07-01T00:00:00.000Z',
      },
    ],
    budget_categories: [],
    itinerary_days: [...initialCloudDays],
    itinerary_items: [],
    places: [],
    booking_documents: [],
    transport_legs: [],
    accommodation_stays: [],
    checklist_items: [],
    trip_notes: [],
    expenses: [],
  };

  const client: any = {
    from(tableName: string) {
      const filters: Array<(r: any) => boolean> = [];
      const builder: any = {
        select() {
          return builder;
        },
        eq(col: string, val: any) {
          filters.push((r) => r[col] === val);
          return builder;
        },
        maybeSingle() {
          const rows = (tables[tableName] || []).filter((r) => filters.every((fn) => fn(r)));
          return Promise.resolve({ data: rows[0] || null, error: null });
        },
        then(resolve: any, reject: any) {
          const rows = (tables[tableName] || []).filter((r) => filters.every((fn) => fn(r)));
          return Promise.resolve({ data: rows, error: null }).then(resolve, reject);
        },
        upsert(payload: any | any[]) {
          const rows = Array.isArray(payload) ? payload : [payload];
          const target = tables[tableName] || (tables[tableName] = []);

          for (const row of rows) {
            if (tableName === 'itinerary_days') {
              const dupDayNum = target.find(
                (existing) =>
                  existing.id !== row.id &&
                  existing.trip_id === row.trip_id &&
                  Number(existing.day_number) === Number(row.day_number)
              );
              if (dupDayNum) {
                return Promise.resolve({
                  error: {
                    code: '23505',
                    message: 'duplicate key value violates unique constraint "unique_trip_day"',
                  },
                });
              }
              const dupDate = target.find(
                (existing) =>
                  existing.id !== row.id &&
                  existing.trip_id === row.trip_id &&
                  existing.date === row.date
              );
              if (dupDate) {
                return Promise.resolve({
                  error: {
                    code: '23505',
                    message: 'duplicate key value violates unique constraint "unique_trip_date"',
                  },
                });
              }
            }

            const idx = target.findIndex((r) => r.id === row.id);
            if (idx >= 0) {
              target[idx] = { ...target[idx], ...row };
            } else {
              target.push({ ...row });
            }
          }
          return Promise.resolve({ error: null });
        },
      };
      return builder;
    },
  };

  return { client, tables };
}

describe('Itinerary Day Unique Constraint Reconciliation & Bidirectional Convergence', () => {
  const tripId = '11111111-1111-4111-8111-111111111111';
  const cloudDayId = '22222222-2222-4222-8222-222222222222';
  const localDayId = '33333333-3333-4333-8333-333333333333';

  beforeEach(async () => {
    for (const key of Object.keys(memStore)) {
      memStore[key] = [];
    }

    await db.trips.put({
      id: tripId,
      userId: 'user-1',
      title: 'Tirupati Darshan',
      origin: 'Hyderabad',
      destination: 'Tirupati',
      startDate: '2026-07-23',
      endDate: '2026-07-27',
      totalBudget: 10000,
      emergencyReserve: 0,
      openingCash: 0,
      isActive: true,
      createdAt: '2026-07-01T00:00:00.000Z',
      updatedAt: '2026-07-01T00:00:00.000Z',
    } as any);
  });

  it('converges local UUID onto canonical cloud ID on unique_trip_day conflict and remaps all child dayId references', async () => {
    const { client, tables } = createStrictSupabaseMock([
      {
        id: cloudDayId,
        trip_id: tripId,
        day_number: 1,
        date: '2026-07-23',
        title: 'Cloud Day 1',
        created_at: '2026-07-01T00:00:00.000Z',
        updated_at: '2026-07-02T00:00:00.000Z',
      },
    ]);

    await db.itineraryDays.put({
      id: localDayId,
      tripId,
      dayNumber: 1,
      date: '2026-07-23',
      title: 'Local Day 1 (Updated)',
      location: 'Tirumala',
      themeType: 'Temple' as any,
      tasks: [],
      status: 'Planned',
      createdAt: '2026-07-01T00:00:00.000Z',
      updatedAt: '2026-07-03T00:00:00.000Z',
    });

    await db.itineraryItems.put({
      id: '44444444-4444-4444-8444-444444444444',
      tripId,
      dayId: localDayId,
      title: 'Morning Suprabhatam',
      itemType: 'Darshan' as any,
      isCompleted: false,
      needsVerification: false,
      sortOrder: 0,
      createdAt: '2026-07-01T00:00:00.000Z',
      updatedAt: '2026-07-03T00:00:00.000Z',
    });

    await db.expenses.put({
      id: '55555555-5555-4555-8555-555555555555',
      tripId,
      dayId: localDayId,
      title: 'Laddu Prasadam',
      amount: 300,
      category: 'Temple / donation' as any,
      date: '2026-07-23',
      paymentMethod: 'Cash',
      createdAt: '2026-07-01T00:00:00.000Z',
      updatedAt: '2026-07-03T00:00:00.000Z',
    } as any);

    await db.syncQueue.put({
      id: 'q-1',
      entity: 'itineraryDays',
      action: 'update',
      recordId: localDayId,
      payload: { id: localDayId, tripId, dayNumber: 1 },
      timestamp: '2026-07-03T00:00:00.000Z',
      status: 'pending',
      retryCount: 0,
    });

    const res = await safeInitialCloudImport(client, 'user-1', tripId);
    expect(res.importedCount).toBeGreaterThan(0);

    const oldLocal = await db.itineraryDays.get(localDayId);
    const canonicalLocal = await db.itineraryDays.get(cloudDayId);
    expect(oldLocal).toBeUndefined();
    expect(canonicalLocal?.title).toBe('Local Day 1 (Updated)');

    expect(tables.itinerary_days).toHaveLength(1);
    expect(tables.itinerary_days[0].id).toBe(cloudDayId);
    expect(tables.itinerary_days[0].title).toBe('Local Day 1 (Updated)');

    const item = await db.itineraryItems.get('44444444-4444-4444-8444-444444444444');
    const expense = await db.expenses.get('55555555-5555-4555-8555-555555555555');
    const qItem = await db.syncQueue.get('q-1');
    expect(item?.dayId).toBe(cloudDayId);
    expect(expense?.dayId).toBe(cloudDayId);
    expect(qItem?.recordId).toBe(cloudDayId);
    expect(qItem?.payload?.id).toBe(cloudDayId);
  });

  it('resolves unique_trip_date conflict when day_number differs but date matches cloud', async () => {
    const { client, tables } = createStrictSupabaseMock([
      {
        id: cloudDayId,
        trip_id: tripId,
        day_number: 2,
        date: '2026-07-24',
        title: 'Cloud Day 2',
        created_at: '2026-07-01T00:00:00.000Z',
        updated_at: '2026-07-05T00:00:00.000Z',
      },
    ]);

    const result = await reconcileItineraryDayConflict(client, 'user-1', tripId, {
      id: localDayId,
      tripId,
      dayNumber: 9,
      date: '2026-07-24',
      title: 'Stale Local Day',
      themeType: 'Temple' as any,
      tasks: [],
      status: 'Planned',
      createdAt: '2026-07-01T00:00:00.000Z',
      updatedAt: '2026-07-01T00:00:00.000Z',
    });

    expect(result.canonicalId).toBe(cloudDayId);
    expect(result.remappedFrom).toBe(localDayId);
    const merged = await db.itineraryDays.get(cloudDayId);
    expect(merged?.title).toBe('Cloud Day 2');
    expect(tables.itinerary_days).toHaveLength(1);
  });

  it('remapLocalDayId updates transportLegs, notes, and child queue payloads', async () => {
    await db.transportLegs.put({
      id: '66666666-6666-4666-8666-666666666666',
      tripId,
      dayId: localDayId,
      mode: 'Train',
      fromLocation: 'HYD',
      toLocation: 'TPTY',
      status: 'Confirmed',
      createdAt: '2026-07-01T00:00:00.000Z',
      updatedAt: '2026-07-01T00:00:00.000Z',
    } as any);
    await db.notes.put({
      id: '77777777-7777-4777-8777-777777777777',
      tripId,
      dayId: localDayId,
      title: 'Dress code note',
      content: 'Traditional wear',
      category: 'General',
      createdAt: '2026-07-01T00:00:00.000Z',
      updatedAt: '2026-07-01T00:00:00.000Z',
    } as any);
    await db.syncQueue.put({
      id: 'q-child',
      entity: 'expenses',
      action: 'update',
      recordId: '55555555-5555-4555-8555-555555555555',
      payload: { id: '55555555-5555-4555-8555-555555555555', dayId: localDayId },
      timestamp: '2026-07-01T00:00:00.000Z',
      status: 'pending',
      retryCount: 0,
    });

    await remapLocalDayId(localDayId, cloudDayId);

    const leg = await db.transportLegs.get('66666666-6666-4666-8666-666666666666');
    const note = await db.notes.get('77777777-7777-4777-8777-777777777777');
    const qChild = await db.syncQueue.get('q-child');
    expect(leg?.dayId).toBe(cloudDayId);
    expect(note?.dayId).toBe(cloudDayId);
    expect(qChild?.payload?.dayId).toBe(cloudDayId);
  });
});
