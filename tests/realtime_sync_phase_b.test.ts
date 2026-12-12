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
  recordDeletedStay: vi.fn(async () => {}),
  recordDeletedTransport: vi.fn(async () => {}),
  CONFIRMED_TRIP_ID: '00000000-0000-4000-8000-000000000003',
  getFullTripData: vi.fn(async () => ({})),
  getUserDeletedStayIds: vi.fn(async () => []),
  getUserDeletedTransportIds: vi.fn(async () => []),
  queueOfflineChange: vi.fn(async () => {}),
}));

import { db } from '@/lib/db';
import {
  applyRealtimeChangeToLocal,
  getRealtimeStatus,
  startRealtimeSync,
  stopRealtimeSync,
} from '@/lib/realtime';

function createMockRealtimeClient() {
  const channels: any[] = [];
  const client: any = {
    channels,
    channel: vi.fn((name: string) => {
      const handlers: Array<{ opts: any; cb: (payload: any) => Promise<void> }> = [];
      let statusCb: ((status: string) => void) | null = null;
      const ch: any = {
        name,
        handlers,
        on(_type: string, opts: any, cb: (payload: any) => Promise<void>) {
          handlers.push({ opts, cb });
          return ch;
        },
        subscribe(cb: (status: string) => void) {
          statusCb = cb;
          return ch;
        },
        emitStatus(status: string) {
          statusCb?.(status);
        },
        async emitChange(table: string, payload: any) {
          for (const h of handlers) {
            if (h.opts.table === table) {
              await h.cb(payload);
            }
          }
        },
      };
      channels.push(ch);
      return ch;
    }),
    removeChannel: vi.fn((ch: any) => {
      const idx = channels.indexOf(ch);
      if (idx >= 0) channels.splice(idx, 1);
    }),
  };
  return client;
}

describe('Phase B — Schema-Accurate Supabase Realtime & Reconnect Reconciliation', () => {
  const userId = '11111111-1111-4111-8111-111111111111';
  const tripId = '22222222-2222-4222-8222-222222222222';

  beforeEach(() => {
    stopRealtimeSync();
    for (const key of Object.keys(memStore)) {
      memStore[key] = [];
    }
  });

  it('subscribes trips with user_id filter, child tables with trip_id filter, and deduplicates channels', () => {
    const client = createMockRealtimeClient();

    startRealtimeSync({ client, userId, activeTripId: tripId });
    startRealtimeSync({ client, userId, activeTripId: tripId });

    expect(client.channel).toHaveBeenCalledTimes(1);
    const ch = client.channels[0];

    const tripsHandler = ch.handlers.find((h: any) => h.opts.table === 'trips');
    const expensesHandler = ch.handlers.find((h: any) => h.opts.table === 'expenses');
    const daysHandler = ch.handlers.find((h: any) => h.opts.table === 'itinerary_days');

    expect(tripsHandler.opts.filter).toBe(`user_id=eq.${userId}`);
    expect(expensesHandler.opts.filter).toBe(`trip_id=eq.${tripId}`);
    expect(daysHandler.opts.filter).toBe(`trip_id=eq.${tripId}`);

    stopRealtimeSync();
    expect(client.removeChannel).toHaveBeenCalledTimes(1);
    expect(getRealtimeStatus()).toBe('disconnected');
  });

  it('triggers onReconnectReconcile after recovering from CHANNEL_ERROR or CLOSED', () => {
    const client = createMockRealtimeClient();
    const onReconnectReconcile = vi.fn();

    startRealtimeSync({ client, userId, activeTripId: tripId, onReconnectReconcile });
    const ch = client.channels[0];

    ch.emitStatus('SUBSCRIBED');
    expect(getRealtimeStatus()).toBe('connected');
    expect(onReconnectReconcile).not.toHaveBeenCalled();

    ch.emitStatus('CHANNEL_ERROR');
    expect(getRealtimeStatus()).toBe('error');

    ch.emitStatus('SUBSCRIBED');
    expect(getRealtimeStatus()).toBe('connected');
    expect(onReconnectReconcile).toHaveBeenCalledTimes(1);
  });

  it('protects pending local mutations in syncQueue from being overwritten by Realtime events', async () => {
    const expId = '33333333-3333-4333-8333-333333333333';
    await db.expenses.put({
      id: expId,
      tripId,
      title: 'Local Offline Edit',
      amount: 750,
      updatedAt: '2026-12-12T10:00:00.000Z',
    } as any);
    await db.syncQueue.put({
      id: 'q-pending',
      entity: 'expenses',
      action: 'update',
      recordId: expId,
      payload: { id: expId, amount: 750 },
      timestamp: '2026-12-12T10:00:00.000Z',
      status: 'pending',
      retryCount: 0,
    });

    const evt = await applyRealtimeChangeToLocal('expenses', {
      eventType: 'UPDATE',
      new: {
        id: expId,
        trip_id: tripId,
        title: 'Remote Edit',
        amount: 500,
        updated_at: '2026-12-12T11:00:00.000Z',
      },
    });

    expect(evt.applied).toBe(false);
    expect(evt.deferredToSync).toBe(true);
    const localExp = await db.expenses.get(expId);
    expect(localExp?.title).toBe('Local Offline Edit');
    expect(localExp?.amount).toBe(750);
  });

  it('applies newer remote updates and ignores stale remote events when no local edit is pending', async () => {
    const expId = '44444444-4444-4444-8444-444444444444';
    await db.expenses.put({
      id: expId,
      tripId,
      title: 'Initial Expense',
      amount: 200,
      updatedAt: '2026-12-12T10:00:00.000Z',
    } as any);

    // Stale event should be ignored
    const staleEvt = await applyRealtimeChangeToLocal('expenses', {
      eventType: 'UPDATE',
      new: {
        id: expId,
        trip_id: tripId,
        title: 'Older Remote',
        amount: 100,
        updated_at: '2026-12-12T09:00:00.000Z',
      },
    });
    expect(staleEvt.applied).toBe(false);
    expect((await db.expenses.get(expId))?.amount).toBe(200);

    // Newer event should be applied
    const newerEvt = await applyRealtimeChangeToLocal('expenses', {
      eventType: 'UPDATE',
      new: {
        id: expId,
        trip_id: tripId,
        title: 'Updated From Web',
        amount: 450,
        updated_at: '2026-12-12T11:30:00.000Z',
      },
    });
    expect(newerEvt.applied).toBe(true);
    const updated = await db.expenses.get(expId);
    expect(updated?.title).toBe('Updated From Web');
    expect(updated?.amount).toBe(450);
  });
});
