import { Capacitor } from '@capacitor/core';
import { getSupabaseClient, isCloudConfigured } from './supabase';
import { toDeterministicUUID } from './seed-data';
import { getActiveUserId, scopeStorageKey } from './user-isolation';
import type { Trip } from '@/types/trip';

export type NotificationCategory =
  | 'trip_reminders'
  | 'itinerary_reminders'
  | 'transport_reminders'
  | 'booking_updates'
  | 'sync_alerts'
  | 'group_activity'
  | 'memories_sharing'
  | 'security_alerts';

export interface AppNotification {
  id: string;
  userId: string;
  category: NotificationCategory;
  title: string;
  description: string;
  isRead: boolean;
  tripId?: string;
  entityId?: string;
  navDestination?: string;
  idempotencyKey?: string;
  metadata?: Record<string, any>;
  createdAt: string;
  updatedAt: string;
}

export interface NotificationPreferences {
  tripReminders: boolean;
  itineraryReminders: boolean;
  transportReminders: boolean;
  bookingAlerts: boolean;
  syncAlerts: boolean;
  groupAlerts: boolean;
  memoriesAlerts: boolean;
  securityAlerts: boolean;
  localEnabled: boolean;
  pushEnabled: boolean;
  quietHoursEnabled: boolean;
  quietStart: string;
  quietEnd: string;
  updatedAt?: string;
}

export const DEFAULT_NOTIFICATION_PREFS: NotificationPreferences = {
  tripReminders: true,
  itineraryReminders: true,
  transportReminders: true,
  bookingAlerts: true,
  syncAlerts: true,
  groupAlerts: true,
  memoriesAlerts: true,
  securityAlerts: true,
  localEnabled: false,
  pushEnabled: false,
  quietHoursEnabled: false,
  quietStart: '22:00',
  quietEnd: '07:00',
};

const NOTIFS_STORAGE_BASE = 'nikdhara_notifications_v1';
const DELETED_NOTIFS_BASE = 'nikdhara_deleted_notif_ids_v1';
const PREFS_STORAGE_BASE = 'nikdhara_notif_prefs_v2';
const NOTIFS_UPDATED_EVENT = 'yatra_notifications_updated';

export function emitNotificationsUpdated(): void {
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new Event(NOTIFS_UPDATED_EVENT));
  }
}

export function subscribeNotificationsUpdated(cb: () => void): () => void {
  if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') {
    return () => {};
  }
  window.addEventListener(NOTIFS_UPDATED_EVENT, cb);
  return () => window.removeEventListener(NOTIFS_UPDATED_EVENT, cb);
}

export function getNotificationDeliveryCapabilities(): {
  inApp: boolean;
  browserLocalPermission: NotificationPermission | 'unsupported';
  nativeAndroidLocalSupported: boolean;
  remotePushConfigured: boolean;
  remotePushStatusReason: string;
} {
  const isNative = typeof window !== 'undefined' && Capacitor.isNativePlatform();
  const browserPerm: NotificationPermission | 'unsupported' =
    typeof window !== 'undefined' && 'Notification' in window
      ? Notification.permission
      : 'unsupported';
  return {
    inApp: true,
    browserLocalPermission: browserPerm,
    nativeAndroidLocalSupported: false, // @capacitor/local-notifications is not installed
    remotePushConfigured: false, // No FCM/APNs server delivery provider configured
    remotePushStatusReason: isNative
      ? 'Native @capacitor/push-notifications / FCM provider not configured in this build'
      : 'Remote Web Push VAPID/server provider not configured',
  };
}

export async function requestBrowserNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

export function isWithinQuietHours(prefs: NotificationPreferences, now = new Date()): boolean {
  if (!prefs.quietHoursEnabled) return false;
  const parseHm = (hm: string) => {
    const [h, m] = hm.split(':').map((n) => Number(n));
    return (Number.isFinite(h) ? h : 0) * 60 + (Number.isFinite(m) ? m : 0);
  };
  const cur = now.getHours() * 60 + now.getMinutes();
  const start = parseHm(prefs.quietStart || '22:00');
  const end = parseHm(prefs.quietEnd || '07:00');
  if (start === end) return false;
  if (start < end) return cur >= start && cur < end;
  return cur >= start || cur < end;
}

export function isCategoryEnabled(category: NotificationCategory, prefs: NotificationPreferences): boolean {
  switch (category) {
    case 'trip_reminders':
      return prefs.tripReminders;
    case 'itinerary_reminders':
      return prefs.itineraryReminders;
    case 'transport_reminders':
      return prefs.transportReminders;
    case 'booking_updates':
      return prefs.bookingAlerts;
    case 'sync_alerts':
      return prefs.syncAlerts;
    case 'group_activity':
      return prefs.groupAlerts;
    case 'memories_sharing':
      return prefs.memoriesAlerts;
    case 'security_alerts':
      return prefs.securityAlerts;
    default:
      return true;
  }
}

export function loadNotificationPreferences(userId?: string): NotificationPreferences {
  if (typeof window === 'undefined') return { ...DEFAULT_NOTIFICATION_PREFS };
  const uid = userId || getActiveUserId();
  try {
    const raw =
      localStorage.getItem(scopeStorageKey(PREFS_STORAGE_BASE, uid)) ||
      localStorage.getItem(scopeStorageKey('nikdhara_notif_prefs', uid));
    if (!raw) return { ...DEFAULT_NOTIFICATION_PREFS };
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_NOTIFICATION_PREFS,
      ...(typeof parsed.trips === 'boolean'
        ? { tripReminders: parsed.trips, itineraryReminders: parsed.trips }
        : {}),
      ...(typeof parsed.sync === 'boolean' ? { syncAlerts: parsed.sync } : {}),
      ...(typeof parsed.community === 'boolean'
        ? { groupAlerts: parsed.community, memoriesAlerts: parsed.community }
        : {}),
      ...parsed,
    };
  } catch {
    return { ...DEFAULT_NOTIFICATION_PREFS };
  }
}

export async function saveNotificationPreferences(
  prefs: NotificationPreferences,
  userId?: string
): Promise<NotificationPreferences> {
  const uid = userId || getActiveUserId();
  const next: NotificationPreferences = {
    ...prefs,
    updatedAt: new Date().toISOString(),
  };
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(scopeStorageKey(PREFS_STORAGE_BASE, uid), JSON.stringify(next));
      // Keep legacy 3-key shape in sync for backward compatibility
      localStorage.setItem(
        scopeStorageKey('nikdhara_notif_prefs', uid),
        JSON.stringify({
          trips: next.tripReminders,
          sync: next.syncAlerts,
          community: next.groupAlerts,
        })
      );
    } catch { }
  }

  if (isCloudConfigured() && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
    try {
      const sb = getSupabaseClient();
      const { data: sess } = (await sb?.auth.getSession()) || {};
      if (sb && sess?.session?.user?.id === uid) {
        await sb.from('notification_preferences').upsert(
          {
            user_id: uid,
            trip_reminders: next.tripReminders,
            itinerary_reminders: next.itineraryReminders,
            transport_reminders: next.transportReminders,
            booking_alerts: next.bookingAlerts,
            sync_alerts: next.syncAlerts,
            group_alerts: next.groupAlerts,
            memories_alerts: next.memoriesAlerts,
            security_alerts: next.securityAlerts,
            local_enabled: next.localEnabled,
            push_enabled: next.pushEnabled,
            quiet_hours_enabled: next.quietHoursEnabled,
            quiet_start: next.quietStart,
            quiet_end: next.quietEnd,
            updated_at: next.updatedAt,
          },
          { onConflict: 'user_id' }
        );
      }
    } catch {
      // Gracefully ignore if migration 011 is not yet applied
    }
  }
  return next;
}

function readLocalNotifications(userId: string): AppNotification[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(scopeStorageKey(NOTIFS_STORAGE_BASE, userId));
    const arr = raw ? (JSON.parse(raw) as AppNotification[]) : [];
    return Array.isArray(arr) ? arr.filter((n) => n && n.userId === userId) : [];
  } catch {
    return [];
  }
}

function writeLocalNotifications(userId: string, items: AppNotification[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(
      scopeStorageKey(NOTIFS_STORAGE_BASE, userId),
      JSON.stringify(items.slice(0, 200))
    );
  } catch { }
}

function readDeletedNotificationIds(userId: string): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = localStorage.getItem(scopeStorageKey(DELETED_NOTIFS_BASE, userId));
    const arr = raw ? (JSON.parse(raw) as string[]) : [];
    return new Set(Array.isArray(arr) ? arr : []);
  } catch {
    return new Set();
  }
}

function addDeletedNotificationIds(userId: string, ids: string[]): void {
  if (typeof window === 'undefined' || ids.length === 0) return;
  try {
    const cur = readDeletedNotificationIds(userId);
    ids.forEach((id) => cur.add(id));
    localStorage.setItem(
      scopeStorageKey(DELETED_NOTIFS_BASE, userId),
      JSON.stringify(Array.from(cur).slice(-300))
    );
  } catch { }
}

export async function listNotifications(userId?: string): Promise<AppNotification[]> {
  const uid = userId || getActiveUserId();
  const deleted = readDeletedNotificationIds(uid);
  const merged = new Map<string, AppNotification>();

  for (const localItem of readLocalNotifications(uid)) {
    if (!deleted.has(localItem.id)) {
      merged.set(localItem.id, localItem);
    }
  }

  if (isCloudConfigured() && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
    try {
      const sb = getSupabaseClient();
      const { data: sess } = (await sb?.auth.getSession()) || {};
      if (sb && sess?.session?.user?.id === uid) {
        const { data, error } = await sb
          .from('notifications')
          .select('*')
          .eq('user_id', uid)
          .order('created_at', { ascending: false })
          .limit(150);
        if (!error && Array.isArray(data)) {
          for (const row of data) {
            if (deleted.has(row.id)) continue;
            const mapped: AppNotification = {
              id: row.id,
              userId: row.user_id,
              category: row.category,
              title: row.title,
              description: row.description || '',
              isRead: Boolean(row.is_read),
              tripId: row.trip_id || undefined,
              entityId: row.entity_id || undefined,
              navDestination: row.nav_destination || undefined,
              idempotencyKey: row.idempotency_key || undefined,
              metadata: row.metadata || undefined,
              createdAt: row.created_at,
              updatedAt: row.updated_at || row.created_at,
            };
            const cur = merged.get(mapped.id);
            if (!cur || mapped.updatedAt >= cur.updatedAt) {
              merged.set(mapped.id, mapped);
            }
          }
          writeLocalNotifications(uid, Array.from(merged.values()));
        }
      }
    } catch {
      // Gracefully fall back to local cache if migration 011 is not yet applied
    }
  }

  return Array.from(merged.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function getUnreadNotificationCount(userId?: string): number {
  const uid = userId || getActiveUserId();
  const deleted = readDeletedNotificationIds(uid);
  return readLocalNotifications(uid).filter((n) => !n.isRead && !deleted.has(n.id)).length;
}

export async function createNotification(input: {
  userId?: string;
  category: NotificationCategory;
  title: string;
  description: string;
  tripId?: string;
  entityId?: string;
  navDestination?: string;
  idempotencyKey?: string;
  metadata?: Record<string, any>;
}): Promise<AppNotification | null> {
  const uid = input.userId || getActiveUserId();
  const prefs = loadNotificationPreferences(uid);
  if (!isCategoryEnabled(input.category, prefs)) {
    return null;
  }

  const existing = readLocalNotifications(uid);
  const deleted = readDeletedNotificationIds(uid);
  const id = input.idempotencyKey
    ? toDeterministicUUID(`notif-${uid}-${input.idempotencyKey}`)
    : toDeterministicUUID(`notif-${uid}-${Date.now()}-${Math.random()}`);

  if (deleted.has(id)) return null;
  if (input.idempotencyKey && existing.some((n) => n.id === id || n.idempotencyKey === input.idempotencyKey)) {
    return existing.find((n) => n.id === id || n.idempotencyKey === input.idempotencyKey) || null;
  }

  const now = new Date().toISOString();
  const record: AppNotification = {
    id,
    userId: uid,
    category: input.category,
    title: input.title,
    description: input.description,
    isRead: false,
    tripId: input.tripId,
    entityId: input.entityId,
    navDestination: input.navDestination,
    idempotencyKey: input.idempotencyKey,
    metadata: input.metadata,
    createdAt: now,
    updatedAt: now,
  };

  writeLocalNotifications(uid, [record, ...existing]);
  emitNotificationsUpdated();

  // Optional browser notification when explicitly enabled and outside quiet hours
  if (
    prefs.localEnabled &&
    !isWithinQuietHours(prefs) &&
    typeof window !== 'undefined' &&
    'Notification' in window &&
    Notification.permission === 'granted'
  ) {
    try {
      new Notification(record.title, { body: record.description });
    } catch { }
  }

  if (isCloudConfigured() && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
    try {
      const sb = getSupabaseClient();
      const { data: sess } = (await sb?.auth.getSession()) || {};
      if (sb && sess?.session?.user?.id === uid) {
        await sb.from('notifications').upsert(
          {
            id: record.id,
            user_id: uid,
            category: record.category,
            title: record.title,
            description: record.description,
            is_read: false,
            trip_id: record.tripId || null,
            entity_id: record.entityId || null,
            nav_destination: record.navDestination || null,
            idempotency_key: record.idempotencyKey || null,
            metadata: record.metadata || {},
            created_at: record.createdAt,
            updated_at: record.updatedAt,
          },
          { onConflict: 'id' }
        );
      }
    } catch { }
  }

  return record;
}

export async function markNotificationRead(id: string, userId?: string): Promise<void> {
  const uid = userId || getActiveUserId();
  const now = new Date().toISOString();
  const updated = readLocalNotifications(uid).map((n) =>
    n.id === id ? { ...n, isRead: true, updatedAt: now } : n
  );
  writeLocalNotifications(uid, updated);
  emitNotificationsUpdated();

  if (isCloudConfigured() && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
    try {
      const sb = getSupabaseClient();
      const { data: sess } = (await sb?.auth.getSession()) || {};
      if (sb && sess?.session?.user?.id === uid) {
        await sb.from('notifications').update({ is_read: true, updated_at: now }).eq('id', id).eq('user_id', uid);
      }
    } catch { }
  }
}

export async function markAllNotificationsRead(userId?: string): Promise<void> {
  const uid = userId || getActiveUserId();
  const now = new Date().toISOString();
  const updated = readLocalNotifications(uid).map((n) => ({ ...n, isRead: true, updatedAt: now }));
  writeLocalNotifications(uid, updated);
  emitNotificationsUpdated();

  if (isCloudConfigured() && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
    try {
      const sb = getSupabaseClient();
      const { data: sess } = (await sb?.auth.getSession()) || {};
      if (sb && sess?.session?.user?.id === uid) {
        await sb.from('notifications').update({ is_read: true, updated_at: now }).eq('user_id', uid).eq('is_read', false);
      }
    } catch { }
  }
}

export async function deleteNotification(id: string, userId?: string): Promise<void> {
  const uid = userId || getActiveUserId();
  addDeletedNotificationIds(uid, [id]);
  writeLocalNotifications(uid, readLocalNotifications(uid).filter((n) => n.id !== id));
  emitNotificationsUpdated();

  if (isCloudConfigured() && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
    try {
      const sb = getSupabaseClient();
      const { data: sess } = (await sb?.auth.getSession()) || {};
      if (sb && sess?.session?.user?.id === uid) {
        await sb.from('notifications').delete().eq('id', id).eq('user_id', uid);
      }
    } catch { }
  }
}

export async function clearReadNotifications(userId?: string): Promise<void> {
  const uid = userId || getActiveUserId();
  const all = readLocalNotifications(uid);
  const readIds = all.filter((n) => n.isRead).map((n) => n.id);
  if (readIds.length === 0) return;
  addDeletedNotificationIds(uid, readIds);
  writeLocalNotifications(uid, all.filter((n) => !n.isRead));
  emitNotificationsUpdated();

  if (isCloudConfigured() && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
    try {
      const sb = getSupabaseClient();
      const { data: sess } = (await sb?.auth.getSession()) || {};
      if (sb && sess?.session?.user?.id === uid) {
        await sb.from('notifications').delete().eq('user_id', uid).eq('is_read', true);
      }
    } catch { }
  }
}

/**
 * Evaluate real upcoming trip departure reminders (within 72 hours of trip startDate)
 * using deterministic idempotency keys so refreshing never duplicates reminders.
 */
export async function evaluateUpcomingTripReminders(
  trips: Trip[],
  userId?: string,
  now = new Date()
): Promise<AppNotification[]> {
  const created: AppNotification[] = [];
  const todayMidnight = new Date(now.toISOString().slice(0, 10) + 'T00:00:00Z').getTime();

  for (const t of trips) {
    if (!t.startDate || t.status === 'completed' || t.status === 'archived' || t.isArchived) continue;
    const startMs = new Date(t.startDate + 'T00:00:00Z').getTime();
    if (!Number.isFinite(startMs)) continue;
    const diffDays = Math.round((startMs - todayMidnight) / 86_400_000);
    if (diffDays >= 0 && diffDays <= 3) {
      const n = await createNotification({
        userId,
        category: 'trip_reminders',
        title: diffDays === 0 ? `Trip starts today: ${t.title}` : `Upcoming trip in ${diffDays} day${diffDays === 1 ? '' : 's'}: ${t.title}`,
        description: `${t.origin || 'Origin'} → ${t.destination || 'Destination'} (${t.startDate})`,
        tripId: t.id,
        navDestination: `trip:${t.id}:overview`,
        idempotencyKey: `trip-departure-${t.id}-${t.startDate}`,
      });
      if (n) created.push(n);
    }
  }
  return created;
}
