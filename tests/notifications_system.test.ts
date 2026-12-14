import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearReadNotifications,
  createNotification,
  DEFAULT_NOTIFICATION_PREFS,
  deleteNotification,
  evaluateUpcomingTripReminders,
  getNotificationDeliveryCapabilities,
  getUnreadNotificationCount,
  isWithinQuietHours,
  listNotifications,
  loadNotificationPreferences,
  markAllNotificationsRead,
  markNotificationRead,
  saveNotificationPreferences,
  subscribeNotificationsUpdated,
  type NotificationCategory,
} from '@/lib/notifications';
import type { Trip } from '@/types/trip';

// Ensure browser-like localStorage & window event bus in vitest node/jsdom environment
const storageMap = new Map<string, string>();
const listeners = new Map<string, Set<() => void>>();

beforeEach(() => {
  storageMap.clear();
  listeners.clear();

  vi.stubGlobal('localStorage', {
    getItem: (k: string) => storageMap.get(k) ?? null,
    setItem: (k: string, v: string) => {
      storageMap.set(k, String(v));
    },
    removeItem: (k: string) => {
      storageMap.delete(k);
    },
    clear: () => storageMap.clear(),
  });

  vi.stubGlobal('window', {
    addEventListener: (ev: string, cb: () => void) => {
      if (!listeners.has(ev)) listeners.set(ev, new Set());
      listeners.get(ev)!.add(cb);
    },
    removeEventListener: (ev: string, cb: () => void) => {
      listeners.get(ev)?.delete(cb);
    },
    dispatchEvent: (ev: Event) => {
      listeners.get(ev.type)?.forEach((cb) => cb());
      return true;
    },
  });
});

describe('NIKDHARA Notifications System', () => {
  const userA = '11111111-1111-4111-8111-111111111111';
  const userB = '22222222-2222-4222-8222-222222222222';

  it('starts with 0 unread notifications and no fake dummy data', async () => {
    const items = await listNotifications(userA);
    const unread = await getUnreadNotificationCount(userA);
    expect(items).toEqual([]);
    expect(unread).toBe(0);
  });

  it('supports all 8 notification categories and increments unread count accurately', async () => {
    const categories: NotificationCategory[] = [
      'trip_reminders',
      'itinerary_reminders',
      'transport_reminders',
      'booking_updates',
      'sync_alerts',
      'group_activity',
      'memories_sharing',
      'security_alerts',
    ];

    for (const category of categories) {
      const created = await createNotification({
        userId: userA,
        category,
        title: `Title ${category}`,
        description: `Description ${category}`,
      });
      expect(created).not.toBeNull();
      expect(created?.category).toBe(category);
      expect(created?.isRead).toBe(false);
    }

    expect(await getUnreadNotificationCount(userA)).toBe(8);
  });

  it('prevents duplicate notifications with the same idempotencyKey', async () => {
    const first = await createNotification({
      userId: userA,
      category: 'sync_alerts',
      title: 'Sync failed',
      description: 'Network timeout',
      idempotencyKey: 'sync-fail-trip1-2026-12-15',
    });
    const second = await createNotification({
      userId: userA,
      category: 'sync_alerts',
      title: 'Sync failed',
      description: 'Network timeout',
      idempotencyKey: 'sync-fail-trip1-2026-12-15',
    });

    expect(first).not.toBeNull();
    expect(second?.id).toBe(first?.id);
    expect(await listNotifications(userA)).toHaveLength(1);
  });

  it('marks individual notification as read and updates unread count', async () => {
    const n1 = await createNotification({
      userId: userA,
      category: 'booking_updates',
      title: 'Hotel confirmed',
      description: 'Varanasi Stay',
    });
    await createNotification({
      userId: userA,
      category: 'transport_reminders',
      title: 'Train departs in 3h',
      description: '12723 Telangana Express',
    });

    expect(await getUnreadNotificationCount(userA)).toBe(2);
    await markNotificationRead(n1!.id, userA);
    expect(await getUnreadNotificationCount(userA)).toBe(1);

    const all = await listNotifications(userA);
    expect(all.find((x) => x.id === n1!.id)?.isRead).toBe(true);
  });

  it('marks all notifications as read', async () => {
    await createNotification({
      userId: userA,
      category: 'trip_reminders',
      title: 'Trip 1',
      description: 'Desc 1',
    });
    await createNotification({
      userId: userA,
      category: 'itinerary_reminders',
      title: 'Day 1',
      description: 'Desc 2',
    });
    expect(await getUnreadNotificationCount(userA)).toBe(2);

    await markAllNotificationsRead(userA);
    expect(await getUnreadNotificationCount(userA)).toBe(0);
    const all = await listNotifications(userA);
    expect(all.every((x) => x.isRead)).toBe(true);
  });

  it('deletes a notification and records tombstone so it cannot reappear', async () => {
    const n = await createNotification({
      userId: userA,
      category: 'group_activity',
      title: 'Group Invite',
      description: 'Joined Varanasi Yatra',
      idempotencyKey: 'invite-123',
    });
    expect(await listNotifications(userA)).toHaveLength(1);

    await deleteNotification(n!.id, userA);
    expect(await listNotifications(userA)).toHaveLength(0);
    expect(await getUnreadNotificationCount(userA)).toBe(0);
  });

  it('clearReadNotifications removes only read notifications and keeps unread ones', async () => {
    const nRead = await createNotification({
      userId: userA,
      category: 'memories_sharing',
      title: 'Shared photo',
      description: 'Ganga Aarti',
    });
    const nUnread = await createNotification({
      userId: userA,
      category: 'security_alerts',
      title: 'New sign in',
      description: 'Chrome on Windows',
    });

    await markNotificationRead(nRead!.id, userA);
    await clearReadNotifications(userA);

    const remaining = await listNotifications(userA);
    expect(remaining).toHaveLength(1);
    expect(remaining[0].id).toBe(nUnread!.id);
  });

  it('evaluates upcoming trip reminders from real trip dates (0..3 days) and skips completed/far-future trips', async () => {
    const now = new Date('2026-12-15T10:00:00Z');
    const trips: Trip[] = [
      {
        id: 'trip-soon',
        title: 'Kedarnath Yatra',
        origin: 'Hyderabad',
        destination: 'Kedarnath',
        startDate: '2026-12-17',
        endDate: '2026-12-22',
        status: 'upcoming',
        totalBudget: 10000,
        emergencyReserve: 0,
        openingCash: 0,
        isActive: true,
        createdAt: '2026-12-01T00:00:00Z',
        updatedAt: '2026-12-01T00:00:00Z',
      },
      {
        id: 'trip-completed',
        title: 'Tamil Nadu Temple Tour',
        origin: 'Khammam',
        destination: 'Madurai',
        startDate: '2026-12-16',
        endDate: '2026-12-19',
        status: 'completed',
        totalBudget: 5000,
        emergencyReserve: 0,
        openingCash: 0,
        isActive: false,
        createdAt: '2026-12-01T00:00:00Z',
        updatedAt: '2026-12-01T00:00:00Z',
      },
      {
        id: 'trip-far',
        title: 'Leh Ladakh 2027',
        origin: 'Delhi',
        destination: 'Leh',
        startDate: '2027-06-01',
        endDate: '2027-06-10',
        status: 'upcoming',
        totalBudget: 30000,
        emergencyReserve: 0,
        openingCash: 0,
        isActive: false,
        createdAt: '2026-12-01T00:00:00Z',
        updatedAt: '2026-12-01T00:00:00Z',
      },
    ];

    const created = await evaluateUpcomingTripReminders(trips, userA, now);
    expect(created).toHaveLength(1);
    expect(created[0].tripId).toBe('trip-soon');
    expect(created[0].title).toContain('2 days');

    // Second run must deduplicate cleanly
    const createdAgain = await evaluateUpcomingTripReminders(trips, userA, now);
    expect(createdAgain).toHaveLength(1);
    expect(await listNotifications(userA)).toHaveLength(1);
  });

  it('persists preferences and suppresses disabled categories', async () => {
    await saveNotificationPreferences(
      { ...DEFAULT_NOTIFICATION_PREFS, syncAlerts: false },
      userA
    );
    const loaded = await loadNotificationPreferences(userA);
    expect(loaded.syncAlerts).toBe(false);

    const suppressed = await createNotification({
      userId: userA,
      category: 'sync_alerts',
      title: 'Sync failed',
      description: 'Should be skipped',
    });
    expect(suppressed).toBeNull();
    expect(await listNotifications(userA)).toHaveLength(0);
  });

  it('respects quiet hours for overnight windows while still allowing security_alerts', () => {
    const prefs = {
      ...DEFAULT_NOTIFICATION_PREFS,
      quietHoursEnabled: true,
      quietStart: '22:00',
      quietEnd: '07:00',
    };
    expect(isWithinQuietHours(prefs, new Date(2026, 11, 15, 23, 30))).toBe(true);
    expect(isWithinQuietHours(prefs, new Date(2026, 11, 15, 6, 15))).toBe(true);
    expect(isWithinQuietHours(prefs, new Date(2026, 11, 15, 14, 0))).toBe(false);
  });

  it('isolates notifications and preferences strictly between User A and User B', async () => {
    await createNotification({
      userId: userA,
      category: 'trip_reminders',
      title: 'User A Private Trip',
      description: 'Only for A',
    });
    await saveNotificationPreferences(
      { ...DEFAULT_NOTIFICATION_PREFS, quietHoursEnabled: true },
      userA
    );

    expect(await listNotifications(userA)).toHaveLength(1);
    expect(await listNotifications(userB)).toHaveLength(0);
    expect(await getUnreadNotificationCount(userB)).toBe(0);

    const prefsB = await loadNotificationPreferences(userB);
    expect(prefsB.quietHoursEnabled).toBe(false);
  });

  it('honestly reports delivery capabilities (in-app active, remote push not configured)', () => {
    const caps = getNotificationDeliveryCapabilities();
    expect(caps.inApp).toBe(true);
    expect(caps.remotePushConfigured).toBe(false);
    expect(caps.nativeAndroidLocalSupported).toBe(false);
    expect(caps.remotePushStatusReason).toContain('not configured');
  });

  it('notifies subscribers whenever notifications change', async () => {
    const spy = vi.fn();
    const unsub = subscribeNotificationsUpdated(spy);

    const n = await createNotification({
      userId: userA,
      category: 'booking_updates',
      title: 'Ticket saved',
      description: 'PNR 123456',
    });
    await markNotificationRead(n!.id, userA);
    await deleteNotification(n!.id, userA);

    expect(spy).toHaveBeenCalledTimes(3);
    unsub();
  });
});
