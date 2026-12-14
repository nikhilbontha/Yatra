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
      memStore[name] = memStore[name].filter((r) => r.id !== id);
    },
    async toArray() {
      return [...memStore[name]];
    },
    where(field: string) {
      return {
        equals(val: any) {
          let extra: ((r: any) => boolean) | null = null;
          const chain: any = {
            and(fn: (r: any) => boolean) {
              extra = fn;
              return chain;
            },
            async toArray() {
              return memStore[name].filter((r) => r[field] === val && (!extra || extra(r)));
            },
            async count() {
              return memStore[name].filter((r) => r[field] === val && (!extra || extra(r))).length;
            },
            async delete() {
              memStore[name] = memStore[name].filter((r) => !(r[field] === val && (!extra || extra(r))));
            },
          };
          return chain;
        },
        anyOf(vals: any[]) {
          const chain: any = {
            async toArray() {
              return memStore[name].filter((r) => vals.includes(r[field]));
            },
            async count() {
              return memStore[name].filter((r) => vals.includes(r[field])).length;
            },
          };
          return chain;
        },
      };
    },
  });

  return { memStore, makeTableMock };
});

const mockSupabaseRef: { current: any } = { current: null };

vi.mock('@/lib/supabase', () => ({
  getSupabaseClient: () => mockSupabaseRef.current,
}));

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
    meta: makeTableMock('meta'),
  },
  CONFIRMED_TRIP_ID: '00000000-0000-4000-8000-000000000003',
  getFullTripData: vi.fn(async (tripId: string) => ({
    trip: memStore.trips.find((t) => t.id === tripId) || null,
    days: [],
    expenses: [],
    bookings: [],
    documents: [],
    transportLegs: [],
    accommodations: [],
    places: [],
    checklists: [],
    notes: [],
  })),
  getUserDeletedStayIds: vi.fn(async () => []),
  getUserDeletedTransportIds: vi.fn(async () => []),
  queueOfflineChange: vi.fn(async () => {}),
}));

import { db } from '@/lib/db';
import {
  formatRecordForPostgres,
  subscribeSyncProgress,
  syncWithCloud,
  SyncProgressPhase,
} from '@/lib/sync';

describe('Multi-Device Sync Repair Verification', () => {
  const userId = '11111111-1111-4111-8111-111111111111';
  const activeTripId = '22222222-2222-4222-8222-222222222222';

  beforeEach(() => {
    for (const k of Object.keys(memStore)) {
      memStore[k] = [];
    }
    vi.stubGlobal('navigator', { onLine: true });
  });

  it('canonicalizes non-UUID trip IDs in formatRecordForPostgres to prevent PostgreSQL 22P02 rejections', () => {
    const payload = formatRecordForPostgres(
      'trips',
      {
        id: 'tirupati-local-trip',
        title: 'tirupati',
        origin: 'Home',
        destination: 'andhra pradesh',
        startDate: '2026-07-23',
        endDate: '2026-07-27',
        totalBudget: 0,
      },
      userId
    );
    expect(payload.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
    expect(payload.user_id).toBe(userId);
  });

  it('surfaces global trips push error instead of silently returning synced, and emits live sync progress phases', async () => {
    const phases: SyncProgressPhase[] = [];
    const unsub = subscribeSyncProgress((evt) => phases.push(evt.phase));

    await db.trips.put({
      id: activeTripId,
      userId,
      title: 'Tamil Nadu',
      origin: 'Khammam',
      destination: 'Madurai',
      startDate: '2026-11-27',
      endDate: '2026-12-03',
      totalBudget: 5000,
      isActive: true,
      createdAt: '2026-11-01T00:00:00.000Z',
      updatedAt: '2026-11-01T00:00:00.000Z',
    } as any);

    await db.trips.put({
      id: '33333333-3333-4333-8333-333333333333',
      userId,
      title: 'tirupati',
      origin: 'Home',
      destination: 'andhra pradesh',
      startDate: '2026-07-23',
      endDate: '2026-07-27',
      totalBudget: 0,
      isActive: false,
      createdAt: '2026-07-01T00:00:00.000Z',
      updatedAt: '2026-07-01T00:00:00.000Z',
    } as any);

    mockSupabaseRef.current = {
      auth: {
        getSession: async () => ({
          data: { session: { user: { id: userId, email: 'nikhil@example.com', user_metadata: {} } } },
          error: null,
        }),
        getUser: async () => ({
          data: { user: { id: userId, email: 'nikhil@example.com', user_metadata: {} } },
          error: null,
        }),
      },
      from(table: string) {
        const chain: any = {
          select() {
            return chain;
          },
          eq() {
            return chain;
          },
          maybeSingle() {
            return Promise.resolve({ data: null, error: null });
          },
          then(resolve: any, reject: any) {
            // Return only activeTripId from cloud so 'tirupati' is detected as missingInCloud
            const rows =
              table === 'trips'
                ? [
                    {
                      id: activeTripId,
                      user_id: userId,
                      title: 'Tamil Nadu',
                      origin: 'Khammam',
                      destination: 'Madurai',
                      start_date: '2026-11-27',
                      end_date: '2026-12-03',
                      total_budget: 5000,
                      is_active: true,
                      created_at: '2026-11-01T00:00:00.000Z',
                      updated_at: '2026-11-01T00:00:00.000Z',
                    },
                  ]
                : [];
            return Promise.resolve({ data: rows, error: null }).then(resolve, reject);
          },
          upsert(payload: any) {
            // Simulate a cloud rejection when pushing missingInCloud ('tirupati')
            const rows = Array.isArray(payload) ? payload : [payload];
            if (table === 'trips' && rows.some((r) => r.title === 'tirupati')) {
              return Promise.resolve({
                error: { code: '42501', message: 'new row violates row-level security policy' },
              });
            }
            return Promise.resolve({ error: null });
          },
        };
        return chain;
      },
    };

    const res = await syncWithCloud(activeTripId, true);
    unsub();

    expect(res.status).toBe('failed');
    expect(res.error).toContain('Failed pushing local trips to cloud');
    expect(phases).toContain('checking_auth');
    expect(phases).toContain('reconciling');
    expect(phases).toContain('uploading');
    expect(phases).toContain('downloading');
    expect(phases).toContain('failed');
  });

  it('reclaims local DEFAULT_USER_ID seed trips owned in Supabase and converges to all 7 canonical trips', async () => {
    // Simulate Android device where 2 canonical trips were locally seeded with DEFAULT_USER_ID and newer updatedAt
    const canonicalIds = [
      '00000000-0000-4000-8000-000000000001',
      '00000000-0000-4000-8000-000000000003',
      '00000000-0000-4000-8000-000000000004',
      '2a680090-a279-41f6-a5d8-40b9a7af4125',
      'eb52b311-42db-4f04-817f-f0829b935b86',
      'f5422724-435d-4ceb-aa31-3821bd2557e4',
      'e7a1b32d-9831-4fa2-8b43-10d76ae70000',
    ];

    await db.trips.put({
      id: canonicalIds[0],
      userId: 'default-local-user',
      title: '2026 Jyotirlinga Yatra',
      origin: 'Hyderabad',
      destination: '12 Jyotirlingas',
      startDate: '2026-10-24',
      endDate: '2026-11-10',
      totalBudget: 50000,
      isActive: false,
      createdAt: '2026-10-24T00:00:00.000Z',
      updatedAt: '2026-12-31T00:00:00.000Z', // newer than cloud
    } as any);

    await db.trips.put({
      id: canonicalIds[2],
      userId: 'default-local-user',
      title: 'June 2026 — North & East India Pilgrimage',
      origin: 'Hyderabad',
      destination: 'North & East India',
      startDate: '2026-06-30',
      endDate: '2026-07-15',
      totalBudget: 40000,
      isActive: false,
      createdAt: '2026-06-30T12:00:00.000Z',
      updatedAt: '2026-12-31T00:00:00.000Z', // newer than cloud
    } as any);

    const cloudRows = canonicalIds.map((id, i) => ({
      id,
      user_id: userId,
      title: `Trip ${i + 1}`,
      origin: 'Khammam',
      destination: 'India',
      start_date: '2026-11-01',
      end_date: '2026-11-05',
      total_budget: 10000,
      is_active: i === 6,
      created_at: '2026-11-01T00:00:00.000Z',
      updated_at: '2026-12-01T00:00:00.000Z',
    }));

    mockSupabaseRef.current = {
      auth: {
        getSession: async () => ({
          data: { session: { user: { id: userId, email: 'nikhil@example.com', user_metadata: {} } } },
          error: null,
        }),
        getUser: async () => ({
          data: { user: { id: userId, email: 'nikhil@example.com', user_metadata: {} } },
          error: null,
        }),
      },
      from(table: string) {
        const chain: any = {
          select() { return chain; },
          eq() { return chain; },
          maybeSingle() { return Promise.resolve({ data: null, error: null }); },
          then(resolve: any, reject: any) {
            return Promise.resolve({ data: table === 'trips' ? cloudRows : [], error: null }).then(resolve, reject);
          },
          upsert() { return Promise.resolve({ error: null }); },
        };
        return chain;
      },
    };

    const res = await syncWithCloud(canonicalIds[6], true);
    expect(res.status).toBe('synced');

    const allStored = await db.trips.toArray();
    const userOwned = allStored.filter((t) => t.userId === userId);
    expect(userOwned).toHaveLength(7);
    expect(new Set(userOwned.map((t) => t.id))).toEqual(new Set(canonicalIds));
  });
});
