'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bell,
  BellOff,
  CalendarClock,
  Check,
  CheckCheck,
  CloudAlert,
  Image as ImageIcon,
  MapPin,
  Settings,
  ShieldAlert,
  Ticket,
  TrainFront,
  Trash2,
  Users,
  X,
  RefreshCw,
} from 'lucide-react';
import {
  clearReadNotifications,
  deleteNotification,
  getNotificationDeliveryCapabilities,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  requestBrowserNotificationPermission,
  subscribeNotificationsUpdated,
  type AppNotification,
  type NotificationCategory,
} from '@/lib/notifications';

export interface NotificationCenterModalProps {
  isOpen: boolean;
  onClose: () => void;
  userId?: string | null;
  onNavigate?: (navDestination?: string, tripId?: string) => void;
  onOpenPreferences?: () => void;
}

type ReadFilter = 'all' | 'unread' | 'read';

const CATEGORY_META: Record<
  NotificationCategory,
  { label: string; badgeClass: string; Icon: React.ComponentType<{ className?: string }> }
> = {
  trip_reminders: {
    label: 'Trip',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    Icon: CalendarClock,
  },
  itinerary_reminders: {
    label: 'Itinerary',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    Icon: MapPin,
  },
  transport_reminders: {
    label: 'Transport',
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
    Icon: TrainFront,
  },
  booking_updates: {
    label: 'Booking',
    badgeClass: 'bg-purple-50 text-purple-700 border-purple-200',
    Icon: Ticket,
  },
  sync_alerts: {
    label: 'Sync & Backup',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
    Icon: CloudAlert,
  },
  group_activity: {
    label: 'Group',
    badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    Icon: Users,
  },
  memories_sharing: {
    label: 'Memories',
    badgeClass: 'bg-pink-50 text-pink-700 border-pink-200',
    Icon: ImageIcon,
  },
  security_alerts: {
    label: 'Security',
    badgeClass: 'bg-slate-100 text-slate-800 border-slate-300',
    Icon: ShieldAlert,
  },
};

function getDayGroup(isoDate: string): 'Today' | 'Yesterday' | 'Earlier' {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return 'Earlier';
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfYesterday = new Date(startOfToday);
  startOfYesterday.setDate(startOfToday.getDate() - 1);

  if (date >= startOfToday) return 'Today';
  if (date >= startOfYesterday) return 'Yesterday';
  return 'Earlier';
}

function formatTimeAgo(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return '';
  const diffMs = Date.now() - date.getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

export const NotificationCenterModal: React.FC<NotificationCenterModalProps> = ({
  isOpen,
  onClose,
  userId,
  onNavigate,
  onOpenPreferences,
}) => {
  const [items, setItems] = useState<AppNotification[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [readFilter, setReadFilter] = useState<ReadFilter>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | NotificationCategory>('all');
  const [caps, setCaps] = useState(() => getNotificationDeliveryCapabilities());

  const loadItems = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await listNotifications(userId || undefined);
      setItems(list);
      setCaps(getNotificationDeliveryCapabilities());
    } catch (err: any) {
      setError(err?.message || 'Unable to load notifications right now.');
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    if (!isOpen) return;
    void loadItems();
    const unsubscribe = subscribeNotificationsUpdated(() => {
      void loadItems();
    });
    return unsubscribe;
  }, [isOpen, loadItems]);

  const unreadCount = useMemo(() => items.filter((n) => !n.isRead).length, [items]);
  const readCount = useMemo(() => items.filter((n) => n.isRead).length, [items]);

  const filteredItems = useMemo(() => {
    return items.filter((n) => {
      if (readFilter === 'unread' && n.isRead) return false;
      if (readFilter === 'read' && !n.isRead) return false;
      if (categoryFilter !== 'all' && n.category !== categoryFilter) return false;
      return true;
    });
  }, [items, readFilter, categoryFilter]);

  const groupedItems = useMemo(() => {
    const groups: Record<'Today' | 'Yesterday' | 'Earlier', AppNotification[]> = {
      Today: [],
      Yesterday: [],
      Earlier: [],
    };
    for (const item of filteredItems) {
      groups[getDayGroup(item.createdAt)].push(item);
    }
    return groups;
  }, [filteredItems]);

  if (!isOpen) return null;

  const handleMarkRead = async (id: string) => {
    await markNotificationRead(id, userId || undefined);
    setItems((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
  };

  const handleMarkAllRead = async () => {
    await markAllNotificationsRead(userId || undefined);
    setItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
  };

  const handleDelete = async (id: string) => {
    await deleteNotification(id, userId || undefined);
    setItems((prev) => prev.filter((n) => n.id !== id));
  };

  const handleClearRead = async () => {
    await clearReadNotifications(userId || undefined);
    setItems((prev) => prev.filter((n) => !n.isRead));
  };

  const handleOpenItem = async (item: AppNotification) => {
    if (!item.isRead) {
      await handleMarkRead(item.id);
    }
    if (onNavigate && (item.navDestination || item.tripId)) {
      onNavigate(item.navDestination, item.tripId);
      onClose();
    }
  };

  const handleEnableBrowserAlerts = async () => {
    await requestBrowserNotificationPermission();
    setCaps(getNotificationDeliveryCapabilities());
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Notification Center"
    >
      <div className="w-full sm:max-w-lg max-h-[90vh] bg-[#FAF5EA] rounded-t-3xl sm:rounded-3xl border border-[#e2d5bd] shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="bg-[#0B3528] text-white px-4 py-3.5 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-full bg-white/15 flex items-center justify-center">
              <Bell className="w-4.5 h-4.5 text-[#f7d88c]" />
            </div>
            <div>
              <h2 className="text-base font-black font-serif tracking-wide">Notifications</h2>
              <p className="text-[11px] text-emerald-100/80">
                {unreadCount > 0 ? `${unreadCount} unread` : 'All caught up'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {onOpenPreferences && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenPreferences();
                }}
                aria-label="Notification Preferences"
                className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors cursor-pointer"
                title="Notification Preferences"
              >
                <Settings className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Notifications"
              className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Filter & Bulk Actions Bar */}
        <div className="px-4 py-2.5 bg-[#FFFDF9] border-b border-[#e2d5bd] space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1 bg-[#F3EAD8] p-1 rounded-xl">
              {([
                { key: 'all', label: `All (${items.length})` },
                { key: 'unread', label: `Unread (${unreadCount})` },
                { key: 'read', label: `Read (${readCount})` },
              ] as const).map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setReadFilter(tab.key)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                    readFilter === tab.key
                      ? 'bg-[#0B3528] text-white shadow-xs'
                      : 'text-[#0B3528]/70 hover:text-[#0B3528]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={() => void handleMarkAllRead()}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold text-[#167946] bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 cursor-pointer"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  Mark All Read
                </button>
              )}
              {readCount > 0 && (
                <button
                  type="button"
                  onClick={() => void handleClearRead()}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                  Clear Read
                </button>
              )}
            </div>
          </div>

          {/* Category Filter */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
            <button
              type="button"
              onClick={() => setCategoryFilter('all')}
              className={`shrink-0 px-2.5 py-1 rounded-full text-[10px] font-bold border cursor-pointer ${
                categoryFilter === 'all'
                  ? 'bg-[#0B3528] text-white border-[#0B3528]'
                  : 'bg-white text-[#556960] border-[#e2d5bd]'
              }`}
            >
              All Categories
            </button>
            {(Object.keys(CATEGORY_META) as NotificationCategory[]).map((cat) => {
              const meta = CATEGORY_META[cat];
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`shrink-0 px-2.5 py-1 rounded-full text-[10px] font-bold border cursor-pointer ${
                    categoryFilter === cat
                      ? 'bg-[#0B3528] text-white border-[#0B3528]'
                      : 'bg-white text-[#556960] border-[#e2d5bd]'
                  }`}
                >
                  {meta.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {loading ? (
            <div className="space-y-2.5" aria-busy="true">
              <div className="h-16 rounded-2xl bg-[#EFE5D1] animate-pulse" />
              <div className="h-16 rounded-2xl bg-[#EFE5D1] animate-pulse" />
              <div className="h-16 rounded-2xl bg-[#EFE5D1] animate-pulse" />
            </div>
          ) : error ? (
            <div className="bg-rose-50 border border-rose-200 rounded-2xl p-4 text-center space-y-2">
              <p className="text-xs font-bold text-rose-800">{error}</p>
              <button
                type="button"
                onClick={() => void loadItems()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-600 text-white text-xs font-bold cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Retry
              </button>
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="bg-[#FFFDF9] border border-[#e2d5bd] rounded-2xl p-8 text-center space-y-2">
              <div className="w-12 h-12 rounded-full bg-[#F3EAD8] mx-auto flex items-center justify-center text-[#0B3528]/60">
                <BellOff className="w-5 h-5" />
              </div>
              <h3 className="text-sm font-black text-[#0B3528] font-serif">
                {readFilter === 'unread' ? 'No unread notifications' : 'No notifications yet'}
              </h3>
              <p className="text-xs text-[#556960] max-w-xs mx-auto">
                Real trip departure reminders, sync alerts, and account security notices will appear here automatically.
              </p>
            </div>
          ) : (
            (['Today', 'Yesterday', 'Earlier'] as const).map((groupName) => {
              const list = groupedItems[groupName];
              if (list.length === 0) return null;
              return (
                <div key={groupName} className="space-y-2">
                  <h3 className="text-[11px] font-black uppercase tracking-wider text-[#556960] px-1">
                    {groupName}
                  </h3>
                  <div className="space-y-2">
                    {list.map((item) => {
                      const meta = CATEGORY_META[item.category] || CATEGORY_META.trip_reminders;
                      const Icon = meta.Icon;
                      return (
                        <div
                          key={item.id}
                          role="button"
                          tabIndex={0}
                          onClick={() => void handleOpenItem(item)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              void handleOpenItem(item);
                            }
                          }}
                          className={`rounded-2xl border p-3 transition-colors cursor-pointer ${
                            item.isRead
                              ? 'bg-[#FFFDF9] border-[#e2d5bd]'
                              : 'bg-white border-[#167946]/40 shadow-xs'
                          }`}
                        >
                          <div className="flex items-start gap-2.5">
                            <div
                              className={`w-8 h-8 rounded-xl border flex items-center justify-center shrink-0 mt-0.5 ${meta.badgeClass}`}
                            >
                              <Icon className="w-4 h-4" />
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center justify-between gap-2">
                                <span
                                  className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${meta.badgeClass}`}
                                >
                                  {meta.label}
                                </span>
                                <span className="text-[10px] text-[#556960] shrink-0">
                                  {formatTimeAgo(item.createdAt)}
                                </span>
                              </div>
                              <p className="text-xs font-black text-[#0B3528] mt-1 flex items-center gap-1.5">
                                {!item.isRead && (
                                  <span
                                    className="w-2 h-2 rounded-full bg-[#167946] shrink-0"
                                    aria-label="Unread"
                                  />
                                )}
                                <span className="truncate">{item.title}</span>
                              </p>
                              <p className="text-[11px] text-[#455a51] mt-0.5 leading-relaxed">
                                {item.description}
                              </p>
                              <div className="flex items-center justify-end gap-2 mt-2">
                                {!item.isRead && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      void handleMarkRead(item.id);
                                    }}
                                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-bold text-[#167946] bg-emerald-50 hover:bg-emerald-100 cursor-pointer"
                                  >
                                    <Check className="w-3 h-3" />
                                    Mark as Read
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    void handleDelete(item.id);
                                  }}
                                  aria-label={`Delete ${item.title}`}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 cursor-pointer"
                                >
                                  <Trash2 className="w-3 h-3" />
                                  Delete
                                </button>
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Honest Delivery Status Footer */}
        <div className="px-4 py-2.5 bg-[#FFFDF9] border-t border-[#e2d5bd] text-[10px] text-[#556960] flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>
              In-App: <strong className="text-[#167946]">Active</strong>
            </span>
            <span>
              Browser Alerts:{' '}
              <strong className="text-[#0B3528] capitalize">{caps.browserLocalPermission}</strong>
            </span>
            <span title={caps.remotePushStatusReason}>
              Remote Push: <strong className="text-amber-700">Not configured</strong>
            </span>
          </div>
          {caps.browserLocalPermission === 'default' && (
            <button
              type="button"
              onClick={() => void handleEnableBrowserAlerts()}
              className="px-2.5 py-1 rounded-lg bg-[#0B3528] text-white font-bold cursor-pointer"
            >
              Enable Browser Alerts
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
