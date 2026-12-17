'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Bell, CheckCheck, Moon, SlidersHorizontal } from 'lucide-react';
import { getSupabaseClient } from '@/lib/supabase';
import { useCommunityTheme } from '@/components/community/CommunityThemeContext';
import {
  CommunityNotificationItem,
  DEFAULT_NOTIF_PREFS,
  getCommunityNotifPrefs,
  listCommunityNotifications,
  markAllCommunityNotificationsRead,
  markOneCommunityNotificationRead,
  NotificationPrefs,
  saveCommunityNotifPrefs,
} from '@/lib/community/notifications-service';

export default function CommunityNotificationsPage() {
  const { darkMode } = useCommunityTheme();
  const [userId, setUserId] = useState<string>('guest');
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [items, setItems] = useState<CommunityNotificationItem[]>([]);
  const [prefs, setPrefs] = useState<NotificationPrefs>(DEFAULT_NOTIF_PREFS);
  const [showPrefs, setShowPrefs] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    (async () => {
      const sb = getSupabaseClient();
      let uid = 'guest';
      if (sb) {
        const { data } = await sb.auth.getUser();
        uid = data.user?.id || 'guest';
      }
      const list = await listCommunityNotifications(uid);
      if (!active) return;
      setUserId(uid);
      setItems(list);
      setPrefs(getCommunityNotifPrefs(uid));
      setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, []);

  const visible = filter === 'unread' ? items.filter((i) => !i.isRead) : items;
  const unreadCount = items.filter((i) => !i.isRead).length;

  const cardClass = darkMode
    ? 'bg-[#0F241D] border-[#214539] text-[#F4EFE4]'
    : 'bg-white border-[#E5DEC9] text-[#11261E]';
  const inputClass = darkMode
    ? 'bg-[#091512] border-[#214539] text-[#F4EFE4]'
    : 'bg-[#FAF5EA] border-[#E5DEC9] text-[#11261E]';

  return (
    <div className="space-y-4">
      <div className={`rounded-2xl border p-4 space-y-3 ${cardClass}`}>
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div>
            <h1 className="text-lg font-black flex items-center gap-2">
              <Bell className="w-5 h-5 text-[#0F5B44]" />
              <span>Notifications</span>
              {unreadCount > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-bold">
                  {unreadCount}
                </span>
              )}
            </h1>
            <p className="text-xs opacity-75">
              Likes, comments, follows, messages, calls, trip alerts &amp; admin notices
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowPrefs((s) => !s)}
              className={`px-3 py-1.5 rounded-full border text-xs font-bold flex items-center gap-1 ${inputClass}`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Preferences</span>
            </button>
            <button
              type="button"
              onClick={() => setItems(markAllCommunityNotificationsRead(userId, items))}
              className="px-3 py-1.5 rounded-full bg-[#0F5B44] text-white text-xs font-bold flex items-center gap-1"
            >
              <CheckCheck className="w-3.5 h-3.5" />
              <span>Mark All Read</span>
            </button>
          </div>
        </div>

        <div className="flex gap-1.5">
          {(['all', 'unread'] as const).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={`px-3 py-1 rounded-full text-xs font-bold border ${
                filter === f ? 'bg-[#0F5B44] text-white border-[#0F5B44]' : inputClass
              }`}
            >
              {f === 'all' ? `All (${items.length})` : `Unread (${unreadCount})`}
            </button>
          ))}
        </div>
      </div>

      {showPrefs && (
        <div className={`rounded-2xl border p-4 space-y-2.5 text-xs ${cardClass}`}>
          <p className="font-black">Notification &amp; Quiet Hours Controls</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {(
              [
                ['likes', 'Post & Reel Likes'],
                ['comments', 'Comments & Replies'],
                ['follows', 'Follows & Requests'],
                ['messagesAndCalls', 'Inbox Messages & STUN Calls'],
                ['tripReminders', 'NIKDHARA Trip Reminders'],
                ['emailDigest', 'Email Digest (Free Summary)'],
              ] as const
            ).map(([k, label]) => (
              <label key={k} className="flex items-center gap-2 font-semibold">
                <input
                  type="checkbox"
                  checked={prefs[k]}
                  onChange={(e) => {
                    const next = { ...prefs, [k]: e.target.checked };
                    setPrefs(next);
                    saveCommunityNotifPrefs(userId, next);
                  }}
                />
                <span>{label}</span>
              </label>
            ))}
          </div>

          <div className="pt-2 border-t border-black/10 flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 font-bold">
              <input
                type="checkbox"
                checked={prefs.quietHoursEnabled}
                onChange={(e) => {
                  const next = { ...prefs, quietHoursEnabled: e.target.checked };
                  setPrefs(next);
                  saveCommunityNotifPrefs(userId, next);
                }}
              />
              <Moon className="w-3.5 h-3.5" />
              <span>Quiet Hours</span>
            </label>
            <input
              type="time"
              value={prefs.quietStart}
              onChange={(e) => {
                const next = { ...prefs, quietStart: e.target.value };
                setPrefs(next);
                saveCommunityNotifPrefs(userId, next);
              }}
              className={`px-2 py-1 rounded-lg border text-xs ${inputClass}`}
            />
            <span>to</span>
            <input
              type="time"
              value={prefs.quietEnd}
              onChange={(e) => {
                const next = { ...prefs, quietEnd: e.target.value };
                setPrefs(next);
                saveCommunityNotifPrefs(userId, next);
              }}
              className={`px-2 py-1 rounded-lg border text-xs ${inputClass}`}
            />
          </div>
        </div>
      )}

      {loading ? (
        <div className={`rounded-2xl border p-8 text-center text-xs font-bold ${cardClass}`}>
          Loading notifications...
        </div>
      ) : visible.length === 0 ? (
        <div className={`rounded-2xl border p-8 text-center space-y-2 ${cardClass}`}>
          <Bell className="w-8 h-8 mx-auto text-[#0F5B44]" />
          <p className="text-sm font-black">All Caught Up</p>
          <p className="text-xs opacity-75">
            Real community and trip notifications will appear here when activity occurs.
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {visible.map((n) => (
            <Link
              key={n.id}
              href={n.href}
              onClick={() => setItems(markOneCommunityNotificationRead(userId, items, n.id))}
              className={`rounded-2xl border p-3.5 block ${
                !n.isRead ? 'border-[#0F5B44]' : ''
              } ${cardClass}`}
            >
              <div className="flex items-center justify-between text-xs">
                <span className="font-black">{n.title}</span>
                <span className="text-[10px] opacity-70">
                  {new Date(n.createdAt).toLocaleString()}
                </span>
              </div>
              <p className="text-xs opacity-80 mt-1">{n.body}</p>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
