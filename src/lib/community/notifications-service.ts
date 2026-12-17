import { getSupabaseClient } from '@/lib/supabase';
import { scopeStorageKey } from '@/lib/user-isolation';

export type CommunityNotificationCategory =
  | 'like'
  | 'comment'
  | 'reply'
  | 'follow'
  | 'follow_request'
  | 'mention'
  | 'tag'
  | 'story'
  | 'message'
  | 'call'
  | 'trip_alert'
  | 'admin';

export interface CommunityNotificationItem {
  id: string;
  userId: string;
  category: CommunityNotificationCategory;
  title: string;
  body: string;
  href: string;
  isRead: boolean;
  createdAt: string;
}

export interface NotificationPrefs {
  likes: boolean;
  comments: boolean;
  follows: boolean;
  messagesAndCalls: boolean;
  tripReminders: boolean;
  emailDigest: boolean;
  quietHoursEnabled: boolean;
  quietStart: string;
  quietEnd: string;
}

const NOTIF_LOCAL_KEY = 'nikdhara_community_notifications_v1';
const NOTIF_PREFS_KEY = 'nikdhara_community_notif_prefs_v1';

export const DEFAULT_NOTIF_PREFS: NotificationPrefs = {
  likes: true,
  comments: true,
  follows: true,
  messagesAndCalls: true,
  tripReminders: true,
  emailDigest: false,
  quietHoursEnabled: false,
  quietStart: '22:00',
  quietEnd: '07:00',
};

export function getCommunityNotifPrefs(userId: string): NotificationPrefs {
  if (typeof window === 'undefined') return DEFAULT_NOTIF_PREFS;
  try {
    const raw = window.localStorage.getItem(scopeStorageKey(NOTIF_PREFS_KEY, userId));
    return raw ? { ...DEFAULT_NOTIF_PREFS, ...(JSON.parse(raw) as Partial<NotificationPrefs>) } : DEFAULT_NOTIF_PREFS;
  } catch {
    return DEFAULT_NOTIF_PREFS;
  }
}

export function saveCommunityNotifPrefs(userId: string, prefs: NotificationPrefs): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(scopeStorageKey(NOTIF_PREFS_KEY, userId), JSON.stringify(prefs));
  } catch {
    // Ignore
  }
}

export function isWithinQuietHours(prefs: NotificationPrefs, date = new Date()): boolean {
  if (!prefs.quietHoursEnabled) return false;
  const [sh, sm] = prefs.quietStart.split(':').map(Number);
  const [eh, em] = prefs.quietEnd.split(':').map(Number);
  if ([sh, sm, eh, em].some((n) => Number.isNaN(n))) return false;
  const nowMin = date.getHours() * 60 + date.getMinutes();
  const startMin = sh * 60 + sm;
  const endMin = eh * 60 + em;
  if (startMin <= endMin) {
    return nowMin >= startMin && nowMin <= endMin;
  }
  return nowMin >= startMin || nowMin <= endMin;
}

export async function listCommunityNotifications(
  userId: string
): Promise<CommunityNotificationItem[]> {
  const sb = getSupabaseClient();
  let remote: CommunityNotificationItem[] = [];
  if (sb && userId !== 'guest') {
    try {
      const { data } = await sb
        .from('community_notifications')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(50);
      if (Array.isArray(data)) {
        remote = data.map((r: Record<string, unknown>) => ({
          id: String(r.id),
          userId: String(r.user_id),
          category: (r.category as CommunityNotificationCategory) || 'admin',
          title: String(r.title || 'Notification'),
          body: String(r.body || ''),
          href: String(r.href || '/community'),
          isRead: Boolean(r.is_read),
          createdAt: String(r.created_at || new Date().toISOString()),
        }));
      }
    } catch {
      // Fallback to local
    }
  }

  let local: CommunityNotificationItem[] = [];
  if (typeof window !== 'undefined') {
    try {
      const raw = window.localStorage.getItem(scopeStorageKey(NOTIF_LOCAL_KEY, userId));
      local = raw ? (JSON.parse(raw) as CommunityNotificationItem[]) : [];
    } catch {
      local = [];
    }
  }

  const seen = new Set<string>();
  const merged: CommunityNotificationItem[] = [];
  for (const item of [...remote, ...local]) {
    if (!seen.has(item.id)) {
      seen.add(item.id);
      merged.push(item);
    }
  }
  merged.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  return merged;
}

export function markAllCommunityNotificationsRead(
  userId: string,
  items: CommunityNotificationItem[]
): CommunityNotificationItem[] {
  const next = items.map((i) => ({ ...i, isRead: true }));
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(scopeStorageKey(NOTIF_LOCAL_KEY, userId), JSON.stringify(next));
    } catch {
      // Ignore
    }
  }
  return next;
}

export function markOneCommunityNotificationRead(
  userId: string,
  items: CommunityNotificationItem[],
  id: string
): CommunityNotificationItem[] {
  const next = items.map((i) => (i.id === id ? { ...i, isRead: true } : i));
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(scopeStorageKey(NOTIF_LOCAL_KEY, userId), JSON.stringify(next));
    } catch {
      // Ignore
    }
  }
  return next;
}
