'use client';

import React, { useState, useEffect } from 'react';
import { Trip, Expense } from '@/types/trip';
import {
  findCanonicalDestination,
  getEffectiveDestinationImageUrl,
  resolveTripCoverImage,
} from '@/lib/destination-image-engine';
import {
  Archive,
  ArrowLeft,
  ArrowRight,
  Bell,
  Bookmark,
  Briefcase,
  Calendar,
  CheckCircle2,
  Clock,
  Compass,
  Copy,
  Download,
  Edit3,
  Eye,
  MapPin,
  Menu,
  MoreVertical,
  Plane,
  Plus,
  RotateCcw,
  Share2,
  Trash2,
  X,
} from 'lucide-react';
import {
  db,
  deleteCustomTrip,
  duplicateCustomTrip,
  exportBackupJSON,
  updateCustomTripDetails,
} from '@/lib/db';
import { AuthView } from './AuthView';
import { TravelQuestionnaireView } from './TravelQuestionnaireView';
import { ExploreNavDrawer, ExploreNavPageId } from '@/components/ExploreNavDrawer';
import { ExploreIndiaView } from './ExploreIndiaView';
import { India3DMapView } from './India3DMapView';
import { AiAssistantView } from './AiAssistantView';
import { AiTripImportView } from './AiTripImportView';
import { GroupsView } from './GroupsView';
import { CommunityView } from './CommunityView';
import { TravelLifeView } from './V2EcosystemViews';
import { TravelResourcesView, TravelToolsView } from './TravelResourcesAndTools';
import { OfflineDownloadsView, SavedBookmarksView } from './DiscoveriesViews';
import { AtlasDestination } from '@/lib/atlas-data';
import { getCurrentSessionUser, signOutUser, StoredAuthAccount } from '@/lib/auth';
import { getUnreadNotificationCount, subscribeNotificationsUpdated } from '@/lib/notifications';
import { NotificationCenterModal } from '@/components/modals/NotificationCenterModal';

interface MyTripsLandingViewProps {
  trips: Trip[];
  expenses?: Expense[];
  activeTripId: string;
  onSelectTrip: (tripId: string) => void;
  onOpenCreateTrip: () => void;
  onOpenTripHistory: () => void;
  onOpenTripOverview: (tripId: string) => void;
  onOpenProfile?: () => void;
  onOpenNotifications?: () => void;
  cloudUser?: any;
  isGuestMode?: boolean;
  onOpenCloudSync?: () => void;
  onTripsChanged?: () => Promise<void>;
  onScrollKeyChange?: (subKey: string) => void;
}

type TripFilter = 'all' | 'ongoing' | 'upcoming' | 'completed' | 'archived';

export const MyTripsLandingView: React.FC<MyTripsLandingViewProps> = ({
  trips: propTrips,
  expenses: propExpenses,
  activeTripId,
  onOpenCreateTrip,
  onOpenTripHistory,
  onOpenTripOverview,
  onOpenProfile,
  onOpenNotifications,
  cloudUser,
  isGuestMode = false,
  onTripsChanged,
  onScrollKeyChange,
}) => {
  const [localTrips, setLocalTrips] = useState<Trip[]>(propTrips);
  useEffect(() => {
    setLocalTrips(propTrips);
  }, [propTrips]);
  const trips = localTrips;

  const [userAvatar, setUserAvatar] = useState<string>('/images/flow/user-avatar-hq.jpg');
  const [allExpenses, setAllExpenses] = useState<Expense[]>(propExpenses || []);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [onboardingAccount, setOnboardingAccount] = useState<StoredAuthAccount | null>(null);
  const [sessionUser, setSessionUser] = useState(() => getCurrentSessionUser());
  const [unreadNotifCount, setUnreadNotifCount] = useState(0);
  const [isNotifModalOpen, setIsNotifModalOpen] = useState(false);

  useEffect(() => {
    const refreshUnread = () => {
      setUnreadNotifCount(getUnreadNotificationCount(cloudUser?.id));
    };
    refreshUnread();
    return subscribeNotificationsUpdated(refreshUnread);
  }, [cloudUser?.id]);

  const handleNotificationsClick = () => {
    if (onOpenNotifications) {
      onOpenNotifications();
    } else {
      setIsNotifModalOpen(true);
    }
  };
  const [filter, setFilter] = useState<TripFilter>('all');
  const [isNavDrawerOpen, setIsNavDrawerOpen] = useState(false);
  const [activeNavPage, setActiveNavPage] = useState<ExploreNavPageId>(() => {
    if (typeof window !== 'undefined' && window.location?.search) {
      const navParam = new URLSearchParams(window.location.search).get('nav') as ExploreNavPageId | null;
      if (navParam) return navParam;
    }
    return 'home';
  });
  const [selectedExplorerDest, setSelectedExplorerDest] = useState<AtlasDestination | null>(null);
  const [selectedMapRegion, setSelectedMapRegion] = useState<string | undefined>(undefined);
  const [selectedMapDestId, setSelectedMapDestId] = useState<string | undefined>(undefined);
  const [mapReturnPage, setMapReturnPage] = useState<'explore-bharat' | 'pilgrimage-journeys' | null>(null);

  useEffect(() => {
    onScrollKeyChange?.(activeNavPage || 'home');
  }, [activeNavPage, onScrollKeyChange]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onPopState = () => {
      const navParam = new URLSearchParams(window.location.search).get('nav') as ExploreNavPageId | null;
      setActiveNavPage(navParam || 'home');
      setIsNavDrawerOpen(false);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isNavDrawerOpen) {
        setIsNavDrawerOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isNavDrawerOpen]);

  // Trip 3-dot options menu & modals
  const [openMenuTripId, setOpenMenuTripId] = useState<string | null>(null);

  useEffect(() => {
    if (!openMenuTripId) return;
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-trip-menu]')) return;
      setOpenMenuTripId(null);
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [openMenuTripId]);
  const [editingTrip, setEditingTrip] = useState<Trip | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editOrigin, setEditOrigin] = useState('');
  const [editDestination, setEditDestination] = useState('');
  const [editStartDate, setEditStartDate] = useState('');
  const [editEndDate, setEditEndDate] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [deletingTrip, setDeletingTrip] = useState<Trip | null>(null);
  const [actionToast, setActionToast] = useState<string | null>(null);

  const showActionToast = (msg: string) => {
    setActionToast(msg);
    setTimeout(() => setActionToast(null), 2600);
  };

  const notifyTripsUpdated = async () => {
    if (onTripsChanged) {
      await onTripsChanged();
    }
  };

  useEffect(() => {
    if (cloudUser && showAuthModal && !onboardingAccount) {
      setShowAuthModal(false);
    }
  }, [cloudUser, showAuthModal, onboardingAccount]);

  useEffect(() => {
    if (propExpenses && propExpenses.length > 0) {
      setAllExpenses(propExpenses);
      return;
    }
    db.expenses.toArray().then((rows) => setAllExpenses(rows)).catch(() => { });
  }, [propExpenses]);

  useEffect(() => {
    const syncAuthUi = () => {
      setSessionUser(getCurrentSessionUser());
      if (typeof window !== 'undefined') {
        const stored = localStorage.getItem('yatra_user_avatar');
        setUserAvatar(stored || '/images/flow/user-avatar-hq.jpg');
      }
    };
    syncAuthUi();
    window.addEventListener('yatra_avatar_updated', syncAuthUi);
    window.addEventListener('yatra_profile_updated', syncAuthUi);
    return () => {
      window.removeEventListener('yatra_avatar_updated', syncAuthUi);
      window.removeEventListener('yatra_profile_updated', syncAuthUi);
    };
  }, [cloudUser]);

  const getRemainingBalance = (t: Trip): number => {
    const spent = allExpenses
      .filter((e) => e.tripId === t.id && !e.isCashInflow)
      .reduce((sum, e) => sum + Number(e.amount || 0), 0);
    return (t.totalBudget || 0) - spent;
  };

  const calculateDaysCount = (start?: string, end?: string): number => {
    if (!start || !end) return 1;
    const parts1 = start.split('-').map(Number);
    const parts2 = end.split('-').map(Number);
    const d1 = Date.UTC(parts1[0], parts1[1] - 1, parts1[2]);
    const d2 = Date.UTC(parts2[0], parts2[1] - 1, parts2[2]);
    const diff = Math.round((d2 - d1) / (1000 * 60 * 60 * 24)) + 1;
    return Math.max(1, diff);
  };

  const getOngoingDayProgress = (start?: string, end?: string): { day: number; total: number; pct: number } => {
    const total = calculateDaysCount(start, end);
    if (!start) return { day: 1, total, pct: 25 };
    const startMs = new Date(start + 'T00:00:00').getTime();
    const nowMs = Date.now();
    const elapsedDays = Math.floor((nowMs - startMs) / (1000 * 60 * 60 * 24)) + 1;
    const day = Math.max(1, Math.min(total, elapsedDays));
    const pct = Math.max(12, Math.min(100, Math.round((day / total) * 100)));
    return { day, total, pct };
  };

  const formatDateDisplay = (start?: string, end?: string) => {
    if (!start) return 'Dates to be decided';
    try {
      const s = new Date(start + 'T12:00:00');
      const sFormatted = s.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
      if (!end) return sFormatted;
      const e = new Date(end + 'T12:00:00');
      const eFormatted = e.toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });
      return `${sFormatted} – ${eFormatted}`;
    } catch {
      return `${start} to ${end || ''}`;
    }
  };

  const renderStatusBadge = (status?: string) => {
    if (status === 'completed') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10.5px] font-bold bg-[#E2F5EA] text-[#167946] border border-[#167946]/20 shrink-0">
          <CheckCircle2 className="w-3 h-3 stroke-[2.5]" />
          <span>Completed</span>
        </span>
      );
    }
    if (status === 'active') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10.5px] font-bold bg-[#E2F5EA] text-[#0F5B44] border border-[#0F5B44]/25 shrink-0">
          <span className="w-2 h-2 rounded-full bg-[#167946]" />
          <span>Ongoing</span>
        </span>
      );
    }
    if (status === 'preparing') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10.5px] font-bold bg-[#FEF3C7] text-[#B55708] border border-[#FDE68A] shrink-0">
          <Clock className="w-3 h-3 stroke-[2.5]" />
          <span>Preparing</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10.5px] font-bold bg-[#FDECD4] text-[#B55708] border border-[#d4a359]/40 shrink-0">
        <Calendar className="w-3 h-3 stroke-[2.5]" />
        <span>Upcoming</span>
      </span>
    );
  };

  // Summary counts (archived trips excluded from main active counts)
  const nonArchivedTrips = trips.filter((t) => !t.isArchived && t.status !== 'archived');
  const archivedTrips = trips.filter((t) => t.isArchived || t.status === 'archived');
  const totalTripsCount = nonArchivedTrips.length;
  const ongoingCount = nonArchivedTrips.filter((t) => t.status === 'active').length;
  const completedCount = nonArchivedTrips.filter((t) => t.status === 'completed').length;
  const savedPlansCount = nonArchivedTrips.filter(
    (t) => t.isSaved || (t.status !== 'active' && t.status !== 'completed')
  ).length;

  const filteredTrips = trips.filter((t) => {
    const isArch = Boolean(t.isArchived || t.status === 'archived');
    if (filter === 'archived') return isArch;
    if (isArch) return false;
    if (filter === 'ongoing') return t.status === 'active';
    if (filter === 'completed') return t.status === 'completed';
    if (filter === 'upcoming') return t.status !== 'active' && t.status !== 'completed';
    return true;
  });

  const handleOpenEditTrip = (t: Trip) => {
    setOpenMenuTripId(null);
    setEditingTrip(t);
    setEditTitle(t.title || '');
    setEditOrigin(t.origin || '');
    setEditDestination(t.destination || '');
    setEditStartDate(t.startDate || '');
    setEditEndDate(t.endDate || '');
    setEditDescription(t.description || t.notes || '');
  };

  const handleSaveEditTrip = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTrip) return;
    const updated = await updateCustomTripDetails(editingTrip.id, {
      title: editTitle.trim() || editingTrip.title,
      origin: editOrigin.trim(),
      destination: editDestination.trim(),
      startDate: editStartDate,
      endDate: editEndDate,
      description: editDescription.trim(),
      notes: editDescription.trim(),
    });
    setLocalTrips((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
    setEditingTrip(null);
    await notifyTripsUpdated();
    showActionToast('Trip updated successfully');
  };

  const handleDuplicateTrip = async (t: Trip) => {
    setOpenMenuTripId(null);
    const dup = await duplicateCustomTrip(t.id);
    setLocalTrips((prev) => [dup, ...prev]);
    await notifyTripsUpdated();
    showActionToast(`Duplicated "${t.title}"`);
  };

  const handleToggleSaveTrip = async (t: Trip) => {
    setOpenMenuTripId(null);
    const nextSaved = !t.isSaved;
    const updated = await updateCustomTripDetails(t.id, { isSaved: nextSaved });
    setLocalTrips((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
    await notifyTripsUpdated();
    showActionToast(nextSaved ? 'Added to Saved Plans' : 'Removed from Saved Plans');
  };

  const handleShareTrip = async (t: Trip) => {
    setOpenMenuTripId(null);
    const shareUrl =
      typeof window !== 'undefined'
        ? `${window.location.origin}/?trip=${encodeURIComponent(t.id)}&view=overview`
        : '';
    const shareText = `NIKDHARA Trip: ${t.title}\nRoute: ${t.origin || 'Start'} → ${t.destination || 'Bharat'
      }\nDates: ${formatDateDisplay(t.startDate, t.endDate)}\n${shareUrl}`;
    try {
      if (typeof navigator !== 'undefined' && navigator.share) {
        await navigator.share({ title: t.title, text: shareText, url: shareUrl });
        return;
      }
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareText);
        showActionToast('Trip share link & summary copied!');
        return;
      }
    } catch { }
    showActionToast('Ready to share: ' + t.title);
  };

  const handleArchiveOrRestoreTrip = async (t: Trip) => {
    setOpenMenuTripId(null);
    const isArch = Boolean(t.isArchived || t.status === 'archived');
    const updated = await updateCustomTripDetails(t.id, {
      isArchived: !isArch,
      status: !isArch ? 'archived' : 'planning',
    });
    setLocalTrips((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
    await notifyTripsUpdated();
    showActionToast(!isArch ? `"${t.title}" archived` : `"${t.title}" restored`);
  };

  const handleDownloadSummary = async (t: Trip) => {
    setOpenMenuTripId(null);
    try {
      const backup = await exportBackupJSON(t.id);
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${(t.title || 'nikdhara-trip').toLowerCase().replace(/[^a-z0-9]+/g, '-')}-summary.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showActionToast(`Downloaded summary for "${t.title}"`);
    } catch {
      showActionToast('Could not download trip summary');
    }
  };

  const handleConfirmDeleteTrip = async () => {
    if (!deletingTrip) return;
    const target = deletingTrip;
    await deleteCustomTrip(target.id);
    setLocalTrips((prev) => prev.filter((t) => t.id !== target.id));
    setDeletingTrip(null);
    await notifyTripsUpdated();
    showActionToast(`Deleted "${target.title}"`);
  };

  const handleProfileClick = () => {
    if ((sessionUser || cloudUser) && onOpenProfile) {
      onOpenProfile();
    } else {
      setShowAuthModal(true);
    }
  };

  const pushNavUrl = (pageId: ExploreNavPageId) => {
    if (typeof window === 'undefined') return;
    try {
      const url = new URL(window.location.href);
      if (pageId === 'home') {
        url.searchParams.delete('nav');
      } else {
        url.searchParams.set('nav', pageId);
      }
      if (url.toString() !== window.location.href) {
        window.history.pushState({ nav: pageId }, '', url.toString());
      }
    } catch { }
  };

  const handleSelectNavPage = (pageId: ExploreNavPageId, dest?: AtlasDestination) => {
    if (dest) {
      setSelectedExplorerDest(dest);
      setSelectedMapRegion(dest.state);
      setSelectedMapDestId(dest.id);
    } else if (pageId !== 'explore-bharat') {
      setSelectedExplorerDest(null);
      if (pageId === 'india-3d-map') {
        setMapReturnPage(null);
        setSelectedMapRegion(undefined);
        setSelectedMapDestId(undefined);
      }
    }

    if (pageId === 'home') {
      setActiveNavPage('home');
      pushNavUrl('home');
      return;
    }
    if (pageId === 'my-trips') {
      setActiveNavPage('my-trips');
      onOpenTripHistory();
      return;
    }
    if (pageId === 'plan-trip') {
      setActiveNavPage('plan-trip');
      pushNavUrl('plan-trip');
      onOpenCreateTrip();
      return;
    }
    if (pageId !== activeNavPage || dest) {
      setActiveNavPage(pageId);
      pushNavUrl(pageId);
    }
  };

  const NAV_PAGE_TITLES: Record<ExploreNavPageId, string> = {
    home: 'Home',
    'my-trips': 'My Trip History',
    'explore-bharat': 'Explore Bharat',
    'india-3d-map': 'Bharat 3D Interactive Map',
    'pilgrimage-journeys': 'Pilgrimage & Spiritual Journeys',
    'ai-trip-import': 'AI Trip Import',
    'plan-trip': 'Plan a Trip',
    'travel-resources': 'Travel Resources',
    'travel-tools': 'Travel Tools & Safety SOS',
    'ai-assistant': 'AI Travel Assistant',
    'group-trips': 'Group Trips & Expense Splitting',
    community: 'NIKDHARA Community',
    'saved-bookmarks': 'Saved & Bookmarks',
    'offline-downloads': 'Downloads & Offline Places',
    'travel-life': 'My Travel Life',
  };

  const isDrawerSubpageActive =
    activeNavPage !== 'home' && activeNavPage !== 'my-trips' && activeNavPage !== 'plan-trip';

  if (isDrawerSubpageActive) {
    return (
      <div className="min-h-screen bg-[#FAF5EA] text-[#192722] flex flex-col">
        <header className="sticky top-0 z-30 bg-[#FAF5EA]/95 backdrop-blur-md px-3 sm:px-5 py-2.5 border-b border-[#e2d5bd]/60">
          <div className="w-full sm:max-w-3xl mx-auto flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={() => setIsNavDrawerOpen(true)}
                aria-label="Open Explore Navigation Menu"
                className="w-9 h-9 rounded-xl hover:bg-[#EFE7D6]/70 flex items-center justify-center text-[#0B3528] cursor-pointer shrink-0"
              >
                <Menu className="w-5 h-5 stroke-[2.2]" />
              </button>
              <button
                type="button"
                onClick={() => {
                  if (activeNavPage === 'india-3d-map' && mapReturnPage) {
                    const target = mapReturnPage;
                    setMapReturnPage(null);
                    handleSelectNavPage(target);
                  } else {
                    handleSelectNavPage('home');
                  }
                }}
                className="px-2.5 py-1 rounded-full bg-white border border-[#e2d5bd] text-[11px] font-bold text-[#0B3528] flex items-center gap-1 cursor-pointer shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>{activeNavPage === 'india-3d-map' && mapReturnPage ? 'Back' : 'Home'}</span>
              </button>
              <h1 className="text-sm sm:text-base font-black text-[#0B3528] font-serif truncate">
                {NAV_PAGE_TITLES[activeNavPage]}
              </h1>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleNotificationsClick}
                aria-label={unreadNotifCount > 0 ? `Notifications (${unreadNotifCount} unread)` : 'Notifications'}
                className="relative w-8 h-8 rounded-full hover:bg-[#EFE7D6]/70 flex items-center justify-center text-[#0B3528] cursor-pointer"
              >
                <Bell className="w-4.5 h-4.5" />
                {unreadNotifCount > 0 && (
                  <span
                    data-testid="notif-unread-badge"
                    className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-rose-500 text-white text-[9px] font-black flex items-center justify-center ring-2 ring-[#FAF5EA]"
                  >
                    {unreadNotifCount > 99 ? '99+' : unreadNotifCount}
                  </span>
                )}
              </button>
            </div>
          </div>
        </header>

        <main className="w-full sm:max-w-3xl mx-auto px-3 sm:px-5 py-4 flex-1">
          {activeNavPage === 'explore-bharat' && (
            <ExploreIndiaView
              key="explore-bharat"
              initialDestination={selectedExplorerDest}
              onSelectForMap={(dest) => {
                setMapReturnPage('explore-bharat');
                setSelectedMapRegion(dest.state);
                setSelectedMapDestId(dest.id);
                handleSelectNavPage('india-3d-map', dest);
              }}
              onPlanTripForDestination={() => onOpenCreateTrip()}
            />
          )}
          {activeNavPage === 'pilgrimage-journeys' && (
            <ExploreIndiaView
              key="pilgrimage-journeys"
              pilgrimageMode
              onSelectForMap={(dest) => {
                setMapReturnPage('pilgrimage-journeys');
                setSelectedMapRegion(dest.state);
                setSelectedMapDestId(dest.id);
                handleSelectNavPage('india-3d-map', dest);
              }}
              onPlanTripForDestination={() => onOpenCreateTrip()}
            />
          )}
          {activeNavPage === 'india-3d-map' && (
            <India3DMapView
              key={selectedMapDestId || selectedMapRegion || 'india-3d-map'}
              initialRegion={selectedMapRegion}
              initialSelectedDestId={selectedMapDestId}
            />
          )}
          {activeNavPage === 'travel-resources' && <TravelResourcesView activeTripId={activeTripId} />}
          {activeNavPage === 'travel-tools' && <TravelToolsView />}
          {activeNavPage === 'ai-trip-import' && (
            <AiTripImportView
              existingTrips={nonArchivedTrips}
              onTripCreated={async (newTripId) => {
                await notifyTripsUpdated();
                setActiveNavPage('my-trips');
                onOpenTripOverview(newTripId);
              }}
            />
          )}
          {activeNavPage === 'ai-assistant' && (
            <AiAssistantView
              onTripCreated={async (newTripId) => {
                await notifyTripsUpdated();
                onOpenTripOverview(newTripId);
              }}
            />
          )}
          {activeNavPage === 'group-trips' && (
            <GroupsView currentUserName={sessionUser?.name || cloudUser?.user_metadata?.full_name || 'You'} />
          )}
          {activeNavPage === 'community' && (
            <CommunityView currentUserName={sessionUser?.name || cloudUser?.user_metadata?.full_name || 'Traveler'} />
          )}
          {activeNavPage === 'saved-bookmarks' && (
            <SavedBookmarksView
              trips={nonArchivedTrips}
              onOpenTripOverview={onOpenTripOverview}
              onSelectForMap={(dest) => {
                setSelectedMapRegion(dest.state);
                setSelectedMapDestId(dest.id);
                handleSelectNavPage('india-3d-map', dest);
              }}
              onTripsChanged={() => {
                void notifyTripsUpdated();
              }}
              onOpenCommunityPost={() => handleSelectNavPage('community')}
            />
          )}
          {activeNavPage === 'offline-downloads' && (
            <OfflineDownloadsView trips={nonArchivedTrips} />
          )}
          {activeNavPage === 'travel-life' && (
            <TravelLifeView
              trips={nonArchivedTrips}
              notes={[]}
              onOpen3DMap={() => handleSelectNavPage('india-3d-map')}
              onOpenTripOverview={onOpenTripOverview}
            />
          )}
        </main>

        <ExploreNavDrawer
          isOpen={isNavDrawerOpen}
          activePage={activeNavPage}
          onClose={() => setIsNavDrawerOpen(false)}
          onSelectPage={handleSelectNavPage}
        />
      </div>
    );
  }

  return (
    <div className="relative min-h-screen bg-[#FAF5EA] text-[#192722] flex flex-col justify-between select-none overflow-x-hidden">
      <div>
        {/* Top App Bar */}
        <header className="sticky top-0 z-30 bg-[#FAF5EA]/95 backdrop-blur-md px-3 sm:px-5 py-2.5 border-b border-[#e2d5bd]/40">
          <div className="w-full sm:max-w-xl mx-auto flex items-center justify-between gap-2">
            {/* Left Menu Button */}
            <button
              type="button"
              onClick={() => setIsNavDrawerOpen(true)}
              aria-label="Open Explore Navigation Menu"
              className="w-9 h-9 rounded-xl hover:bg-[#EFE7D6]/70 flex items-center justify-center text-[#0B3528] cursor-pointer"
            >
              <Menu className="w-5 h-5 stroke-[2.2]" />
            </button>

            {/* Center Brand */}
            <div className="flex flex-col items-center">
              <div className="flex items-center gap-1.5">
                <svg className="w-7 h-4.5 text-[#0c4030]" viewBox="0 0 100 45" fill="none" aria-hidden="true">
                  <path
                    d="M10 40 L35 15 L50 28 L72 8 L95 40 Z"
                    stroke="#0c4030"
                    strokeWidth="4.5"
                    fill="none"
                  />
                  <path d="M72 8 L72 2" stroke="#d97706" strokeWidth="3" />
                  <path d="M72 2 Q78 4 82 2 Q78 8 72 7 Z" fill="#ea580c" />
                </svg>
                <span className="text-xl sm:text-2xl font-black text-[#0c4030] tracking-[0.1em] font-serif leading-none">
                  NIKDHARA
                </span>
              </div>
              <div className="flex items-center gap-1.5 mt-0.5">
                <span className="w-4 h-[1px] bg-[#d4a359]/80" />
                <span className="text-[9px] leading-none text-[#b47b18]">🪷</span>
                <span className="w-4 h-[1px] bg-[#d4a359]/80" />
              </div>
              <span className="text-[8.5px] sm:text-[9px] font-bold text-[#3b4d45] tracking-[0.09em] uppercase text-center">
                THE JOURNEY THROUGH EVERY LANDSCAPE OF BHARAT
              </span>
            </div>

            {/* Right Actions: Notification Bell & Profile Avatar */}
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={handleNotificationsClick}
                aria-label={unreadNotifCount > 0 ? `Notifications (${unreadNotifCount} unread)` : 'Notifications'}
                className="relative w-8 h-8 rounded-full hover:bg-[#EFE7D6]/70 flex items-center justify-center text-[#0B3528] cursor-pointer"
              >
                <Bell className="w-4.5 h-4.5" />
                {unreadNotifCount > 0 && (
                  <span
                    data-testid="notif-unread-badge"
                    className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-rose-500 text-white text-[9px] font-black flex items-center justify-center ring-2 ring-[#FAF5EA]"
                  >
                    {unreadNotifCount > 99 ? '99+' : unreadNotifCount}
                  </span>
                )}
              </button>
              <div
                className="w-9 h-9 sm:w-10 sm:h-10 rounded-full overflow-hidden border-2 border-[#d4af37] shadow-sm cursor-pointer bg-[#0B3528] active:scale-95 transition-transform"
                title={sessionUser ? `Account: ${sessionUser.name}` : 'Sign In / Sign Up'}
                aria-label="Profile Sign In or Sign Up"
                role="button"
                tabIndex={0}
                onClick={handleProfileClick}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') handleProfileClick();
                }}
              >
                <img
                  src={userAvatar}
                  alt="Pilgrim Avatar"
                  className="w-full h-full object-cover"
                  onError={(e) => {
                    (e.target as HTMLElement).style.display = 'none';
                  }}
                />
              </div>
            </div>
          </div>
        </header>

        {/* Panoramic Scenic Hero Banner */}
        <section className="relative w-full overflow-hidden">
          <div className="relative w-full sm:max-w-xl mx-auto pt-5 pb-12 px-4 text-center overflow-hidden">
            <img
              src="/images/flow/my-trips-hero-hq.jpg"
              alt="My Trips — Sacred Bharat Landscapes"
              className="absolute inset-0 w-full h-full object-cover object-center pointer-events-none"
            />
            <div
              className="absolute inset-0 pointer-events-none"
              style={{
                background:
                  'linear-gradient(180deg, rgba(250,245,234,0.75) 0%, rgba(250,245,234,0.12) 38%, rgba(250,245,234,0.08) 72%, rgba(250,245,234,0.95) 100%)',
              }}
            />

            <div className="relative z-10 flex flex-col items-center">
              <p className="text-[11px] font-bold text-[#1f3b2f] tracking-[0.14em] drop-shadow-[0_1px_2px_rgba(255,255,255,0.9)]">
                Plan • Travel • Remember
              </p>
              <h1 className="text-3xl sm:text-4xl font-black text-[#0B3528] font-serif leading-tight mt-0.5 drop-shadow-[0_1px_3px_rgba(255,255,255,0.9)]">
                My Trips
              </h1>
              <p className="text-xs sm:text-sm italic text-[#1f3b2f] font-semibold mt-0.5 drop-shadow-[0_1px_2px_rgba(255,255,255,0.9)]">
                My personal journey library
              </p>
              <div className="flex items-center justify-center gap-2 mt-2">
                <span className="w-10 h-[1.5px] bg-[#d4a359]" />
                <span className="text-xs text-[#b47b18]">🪷</span>
                <span className="w-10 h-[1.5px] bg-[#d4a359]" />
              </div>
            </div>
          </div>
        </section>

        {/* Main Container */}
        <main className="w-full sm:max-w-xl mx-auto px-3 sm:px-4 space-y-4 -mt-8 relative z-20 pb-8">
          {/* Emerald & Gold Summary Stats Pill */}
          <div className="rounded-2xl bg-gradient-to-r from-[#08382A] via-[#0E4D3A] to-[#08382A] border border-[#d4a359]/80 shadow-[0_10px_28px_-4px_rgba(212,163,89,0.45),0_8px_20px_-6px_rgba(8,56,42,0.5)] px-3 py-3 text-white grid grid-cols-4 divide-x divide-white/15">
            <div className="flex items-center justify-center gap-1.5 px-1">
              <Briefcase className="w-4 h-4 text-[#f0c97a] shrink-0" />
              <div className="leading-tight">
                <p className="text-sm font-black">{totalTripsCount}</p>
                <p className="text-[9.5px] text-emerald-100/90 font-medium">Total Trips</p>
              </div>
            </div>
            <div className="flex items-center justify-center gap-1.5 px-1">
              <Plane className="w-4 h-4 text-[#f0c97a] shrink-0" />
              <div className="leading-tight">
                <p className="text-sm font-black">{ongoingCount}</p>
                <p className="text-[9.5px] text-emerald-100/90 font-medium">Ongoing</p>
              </div>
            </div>
            <div className="flex items-center justify-center gap-1.5 px-1">
              <CheckCircle2 className="w-4 h-4 text-[#f0c97a] shrink-0" />
              <div className="leading-tight">
                <p className="text-sm font-black">{completedCount}</p>
                <p className="text-[9.5px] text-emerald-100/90 font-medium">Completed</p>
              </div>
            </div>
            <div className="flex items-center justify-center gap-1.5 px-1">
              <Bookmark className="w-4 h-4 text-[#f0c97a] shrink-0" />
              <div className="leading-tight">
                <p className="text-sm font-black">{savedPlansCount}</p>
                <p className="text-[9.5px] text-emerald-100/90 font-medium">Saved Plans</p>
              </div>
            </div>
          </div>

          {/* Primary + New Trip Pill Button */}
          <div className="flex justify-center">
            <button
              type="button"
              onClick={() => (isGuestMode ? setShowAuthModal(true) : onOpenCreateTrip())}
              aria-label="Plan a New Journey"
              className="w-full max-w-[300px] py-3 px-6 rounded-full bg-gradient-to-b from-[#0C4A38] to-[#073225] hover:from-[#105B45] hover:to-[#093D2D] text-white border border-[#d4a359] shadow-[0_8px_22px_-4px_rgba(8,56,42,0.45)] flex items-center justify-center gap-2 text-sm font-black tracking-wide transition-all active:scale-98 cursor-pointer touch-manipulation"
            >
              <Plus className="w-4.5 h-4.5 text-[#f0c97a] stroke-[2.8]" />
              <span className="font-serif">{isGuestMode ? 'Sign In to Plan Trip' : 'New Trip'}</span>
              <span className="sr-only">+ NEW TRIP</span>
            </button>
          </div>

          {isGuestMode && (
            <div className="rounded-2xl bg-gradient-to-r from-[#EFF5F1] via-white to-[#FAF6ED] border border-[#C6DEC9] p-3.5 shadow-2xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
              <div>
                <div className="flex items-center gap-1.5">
                  <span className="px-2 py-0.5 rounded-full bg-[#0F5B44] text-white text-[10px] font-black tracking-wide">
                    GUEST MODE • DEMO
                  </span>
                  <span className="text-xs font-black text-[#0B3528]">Explore Sample Trips</span>
                </div>
                <p className="text-[11px] text-[#4b6057] mt-1">
                  Discover what your travel dashboard can do. Sign in to access your personal trips — your account data remains private.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAuthModal(true)}
                className="px-3.5 py-2 rounded-full bg-[#0F5B44] hover:bg-[#0B4634] text-white text-xs font-black shrink-0 cursor-pointer"
              >
                Sign In to Access Personal Trips
              </button>
            </div>
          )}

          {/* Your Trips Header + Filter Tabs */}
          <section className="space-y-3 pt-1">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <span className="w-1 h-5 rounded-full bg-[#0B3528]" />
                <h2 className="text-base sm:text-lg font-black text-[#0B3528] font-serif">
                  {isGuestMode ? 'Explore Sample Trips' : 'Your Trips'}
                </h2>
                <span className="sr-only">Recent Journeys</span>
              </div>

              <div className="flex items-center gap-1 flex-wrap">
                {(
                  [
                    { id: 'all', label: 'All Trips' },
                    { id: 'ongoing', label: 'Ongoing' },
                    { id: 'upcoming', label: 'Upcoming' },
                    { id: 'completed', label: 'Completed' },
                    ...(archivedTrips.length > 0
                      ? ([{ id: 'archived', label: `Archived (${archivedTrips.length})` }] as const)
                      : []),
                  ] as const
                ).map((tab) => {
                  const active = filter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setFilter(tab.id)}
                      className={`px-2.5 py-1 rounded-full text-[10.5px] font-bold border transition-all cursor-pointer ${active
                        ? 'bg-[#0B3528] text-white border-[#0B3528] shadow-2xs'
                        : 'bg-white/90 text-[#3b4d45] border-[#e2d5bd] hover:bg-white'
                        }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Trip Cards List */}
            {filteredTrips.length === 0 ? (
              <div className="rounded-2xl bg-[#FFFDF9] border border-[#e2d5bd] p-6 text-center space-y-2.5 shadow-2xs">
                <div className="w-11 h-11 mx-auto rounded-2xl bg-[#FAF1DE] text-[#0B3528] flex items-center justify-center">
                  <Compass className="w-5 h-5" />
                </div>
                <h3 className="text-sm font-black text-[#0B3528] font-serif">
                  {trips.length === 0 ? 'No Trips Yet' : 'No trips in this filter'}
                </h3>
                <p className="text-xs text-[#556960] max-w-xs mx-auto">
                  {trips.length === 0
                    ? 'Start planning your first Bharat journey with itineraries, budgets, tickets, and private memories.'
                    : 'Try switching filters or create a new trip.'}
                </p>
                {trips.length === 0 && (
                  <button
                    type="button"
                    onClick={onOpenCreateTrip}
                    className="mt-1 inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#0B3528] text-white text-xs font-black cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Create Your First Trip</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredTrips.map((tripItem) => {
                  const daysCount = calculateDaysCount(tripItem.startDate, tripItem.endDate);
                  const balance = getRemainingBalance(tripItem);
                  const isOngoing = tripItem.status === 'active';
                  const progress = getOngoingDayProgress(tripItem.startDate, tripItem.endDate);
                  const isCurrent = tripItem.id === activeTripId;

                  return (
                    <div
                      key={tripItem.id}
                      onClick={() => onOpenTripOverview(tripItem.id)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') onOpenTripOverview(tripItem.id);
                      }}
                      className={`relative rounded-2xl bg-[#FFFDF9] border p-2.5 sm:p-3 flex gap-3 items-stretch shadow-[0_2px_10px_rgba(0,0,0,0.04)] hover:border-[#0B3528]/45 transition-all cursor-pointer ${openMenuTripId === tripItem.id ? 'z-50' : 'z-0'
                        } ${isCurrent ? 'border-[#d4a359]' : 'border-[#e2d5bd]'}`}
                    >
                      {/* Left Cover Photo */}
                      <div className="relative w-28 sm:w-32 shrink-0 aspect-[4/3] rounded-xl overflow-hidden bg-emerald-950">
                        <img
                          src={resolveTripCoverImage(tripItem)}
                          alt={tripItem.title}
                          className="w-full h-full object-cover"
                        />
                      </div>

                      {/* Right Trip Details */}
                      <div className="relative flex-1 min-w-0 flex flex-col justify-between py-0.5">
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <h3 className="text-[14px] sm:text-[15px] font-black text-[#0B3528] font-serif leading-snug truncate">
                              {tripItem.title}
                            </h3>
                            <div className="relative flex items-center gap-1 shrink-0" data-trip-menu="true">
                              {renderStatusBadge(tripItem.status)}
                              <button
                                type="button"
                                aria-label={`Trip options for ${tripItem.title}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setOpenMenuTripId((prev) =>
                                    prev === tripItem.id ? null : tripItem.id
                                  );
                                }}
                                className="w-7 h-7 rounded-full hover:bg-[#EFE7D6] flex items-center justify-center text-gray-500 hover:text-[#0B3528] cursor-pointer"
                              >
                                <MoreVertical className="w-4 h-4" />
                              </button>

                              {openMenuTripId === tripItem.id && (
                                <div
                                  onClick={(e) => e.stopPropagation()}
                                  className="absolute right-0 top-8 z-40 w-52 rounded-2xl bg-[#FFFDF9] border border-[#d4a359]/70 shadow-xl py-1.5 text-left"
                                  role="menu"
                                >
                                  {(() => {
                                    const isArch = Boolean(
                                      tripItem.isArchived || tripItem.status === 'archived'
                                    );
                                    const isOng = tripItem.status === 'active';
                                    const isComp = tripItem.status === 'completed';
                                    const menuBtnCls =
                                      'w-full px-3.5 py-2 text-xs font-bold text-[#0B3528] hover:bg-[#FAF1DE] flex items-center gap-2.5 cursor-pointer';

                                    if (isArch) {
                                      return (
                                        <>
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setOpenMenuTripId(null);
                                              onOpenTripOverview(tripItem.id);
                                            }}
                                            className={menuBtnCls}
                                          >
                                            <Eye className="w-3.5 h-3.5 text-[#0F5B44]" />
                                            <span>View Trip</span>
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => handleArchiveOrRestoreTrip(tripItem)}
                                            className={menuBtnCls}
                                          >
                                            <RotateCcw className="w-3.5 h-3.5 text-[#0F5B44]" />
                                            <span>Restore Trip</span>
                                          </button>
                                          <div className="my-1 border-t border-[#e2d5bd]/60" />
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setOpenMenuTripId(null);
                                              setDeletingTrip(tripItem);
                                            }}
                                            className="w-full px-3.5 py-2 text-xs font-bold text-rose-600 hover:bg-rose-50 flex items-center gap-2.5 cursor-pointer"
                                          >
                                            <Trash2 className="w-3.5 h-3.5" />
                                            <span>Delete Trip</span>
                                          </button>
                                        </>
                                      );
                                    }

                                    return (
                                      <>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setOpenMenuTripId(null);
                                            onOpenTripOverview(tripItem.id);
                                          }}
                                          className={menuBtnCls}
                                        >
                                          <Eye className="w-3.5 h-3.5 text-[#0F5B44]" />
                                          <span>View Trip</span>
                                        </button>
                                        {isComp && (
                                          <button
                                            type="button"
                                            onClick={() => handleDownloadSummary(tripItem)}
                                            className={menuBtnCls}
                                          >
                                            <Download className="w-3.5 h-3.5 text-[#0F5B44]" />
                                            <span>Download Trip Summary</span>
                                          </button>
                                        )}
                                        <button
                                          type="button"
                                          onClick={() => handleOpenEditTrip(tripItem)}
                                          className={menuBtnCls}
                                        >
                                          <Edit3 className="w-3.5 h-3.5 text-[#0F5B44]" />
                                          <span>Edit Trip</span>
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => handleToggleSaveTrip(tripItem)}
                                          className={menuBtnCls}
                                        >
                                          <Bookmark className="w-3.5 h-3.5 text-[#b47b18]" />
                                          <span>{tripItem.isSaved ? 'Unsave Trip' : 'Save Trip'}</span>
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => handleShareTrip(tripItem)}
                                          className={menuBtnCls}
                                        >
                                          <Share2 className="w-3.5 h-3.5 text-[#0F5B44]" />
                                          <span>Share Trip</span>
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => handleDuplicateTrip(tripItem)}
                                          className={menuBtnCls}
                                        >
                                          <Copy className="w-3.5 h-3.5 text-[#0F5B44]" />
                                          <span>Duplicate Trip</span>
                                        </button>
                                        {(isOng || isComp) && (
                                          <button
                                            type="button"
                                            onClick={() => handleArchiveOrRestoreTrip(tripItem)}
                                            className={menuBtnCls}
                                          >
                                            <Archive className="w-3.5 h-3.5 text-[#b47b18]" />
                                            <span>Archive Trip</span>
                                          </button>
                                        )}
                                        <div className="my-1 border-t border-[#e2d5bd]/60" />
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setOpenMenuTripId(null);
                                            setDeletingTrip(tripItem);
                                          }}
                                          className="w-full px-3.5 py-2 text-xs font-bold text-rose-600 hover:bg-rose-50 flex items-center gap-2.5 cursor-pointer"
                                        >
                                          <Trash2 className="w-3.5 h-3.5" />
                                          <span>Delete Trip</span>
                                        </button>
                                      </>
                                    );
                                  })()}
                                </div>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-1 text-[11px] text-[#556960] font-medium mt-1 truncate">
                            <MapPin className="w-3 h-3 text-[#b47b18] shrink-0" />
                            <span className="truncate">
                              {tripItem.origin && tripItem.destination
                                ? `${tripItem.origin} → ${tripItem.destination}`
                                : tripItem.destination || tripItem.origin || 'Bharat Yatra'}
                            </span>
                          </div>

                          <div className="flex items-center gap-1.5 text-[11px] text-[#556960] font-medium mt-0.5 flex-wrap">
                            <Calendar className="w-3 h-3 text-[#b47b18] shrink-0" />
                            <span>
                              {formatDateDisplay(tripItem.startDate, tripItem.endDate)} ({daysCount}{' '}
                              {daysCount === 1 ? 'Day' : 'Days'})
                            </span>
                          </div>
                        </div>

                        {/* Progress Bar for Ongoing OR Budget summary */}
                        {isOngoing ? (
                          <div className="mt-2 flex items-center gap-2">
                            <div className="flex-1 h-2 rounded-full bg-[#EFE7D6] overflow-hidden">
                              <div
                                className="h-full rounded-full bg-[#0B3528]"
                                style={{ width: `${progress.pct}%` }}
                              />
                            </div>
                            <span className="text-[10px] font-bold text-[#0B3528] shrink-0">
                              Day {progress.day} of {progress.total}
                            </span>
                          </div>
                        ) : (
                          <div className="mt-1.5 flex items-center justify-between text-[10.5px] font-bold text-[#4F5E56]">
                            <span>
                              ₹{(tripItem.totalBudget || 0).toLocaleString('en-IN')}{' '}
                              <span className={balance >= 0 ? 'text-emerald-700' : 'text-rose-600'}>
                                (Bal: ₹{balance.toLocaleString('en-IN')})
                              </span>
                            </span>
                            <span className="inline-flex items-center gap-0.5 text-[#0B3528]">
                              Open <ArrowRight className="w-3 h-3" />
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Bottom Section: Manage Your Trips & All Trips -> */}
          <section className="pt-2 pb-2 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-1 h-8 rounded-full bg-[#0c4030] shrink-0" />
                <div className="w-8 h-8 rounded-xl bg-white border border-[#e2d5bd] flex items-center justify-center text-[#0c4030] shadow-2xs shrink-0">
                  <Compass className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h4 className="text-[15px] font-black text-[#0B3528] font-serif leading-tight truncate">
                    Manage Your Trips
                  </h4>
                  <p className="text-[11px] text-[#556960] font-medium truncate">
                    Create, view, and organize your NIKDHARA journeys
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onOpenTripHistory}
                className="px-3 py-1.5 rounded-full bg-white border border-[#d4a359]/70 hover:bg-amber-50 text-[11px] font-bold text-[#B55708] hover:text-[#0c4030] flex items-center gap-1 cursor-pointer touch-manipulation shrink-0 shadow-2xs transition-colors"
              >
                <Calendar className="w-3.5 h-3.5" />
                <span>All Trips</span>
                <ArrowRight className="w-3 h-3 stroke-[2.5]" />
              </button>
            </div>

            {trips.length > 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {trips.slice(0, 4).map((t, idx) => {
                  const year = t.startDate ? t.startDate.slice(0, 4) : '2026';
                  const isCurrent = t.id === activeTripId;
                  const isCompleted = t.status === 'completed';
                  const fallbackCover =
                    idx === 0
                      ? '/images/covers/india-temples.jpg'
                      : idx === 1
                        ? '/images/covers/india-ghats.jpg'
                        : '/images/covers/india-himalayas.jpg';

                  return (
                    <div
                      key={`manage-${t.id}`}
                      onClick={() => onOpenTripOverview(t.id)}
                      className={`relative aspect-[16/10] rounded-2xl overflow-hidden shadow-xs hover:shadow-md transition-all cursor-pointer group border-2 ${isCurrent ? 'border-[#0c4030] ring-2 ring-[#0c4030]/25' : 'border-white/90'
                        }`}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') onOpenTripOverview(t.id);
                      }}
                      aria-label={`Open ${t.title}`}
                    >
                      <img
                        src={resolveTripCoverImage(t) || fallbackCover}
                        alt={t.title}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300 pointer-events-none"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent pointer-events-none" />
                      {isCompleted && (
                        <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded-full bg-emerald-600/90 text-white text-[8.5px] font-extrabold uppercase tracking-wider shadow-xs">
                          Completed
                        </span>
                      )}
                      <div className="absolute bottom-2 inset-x-2.5 text-white pointer-events-none">
                        <p className="text-[11.5px] font-black leading-tight truncate drop-shadow-xs">
                          {t.title}
                        </p>
                        <p className="text-[10px] font-bold text-amber-200 mt-0.5">{year}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </main>
      </div>

      {/* Bottom Bharat Heritage Silhouette (India Gate, Taj Mahal, Temple & Hills) */}
      <footer className="relative w-full overflow-hidden pointer-events-none select-none mt-2">
        <svg
          viewBox="0 0 1200 180"
          preserveAspectRatio="xMidYMax slice"
          className="w-full h-24 sm:h-28 block"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="skyFade" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#FAF5EA" stopOpacity="1" />
              <stop offset="100%" stopColor="#E6EFE8" stopOpacity="0.4" />
            </linearGradient>
          </defs>
          <rect width="1200" height="180" fill="url(#skyFade)" />
          {/* Distant Misty Mountains */}
          <path d="M0,120 Q180,60 360,105 T720,90 T1060,105 L1200,85 L1200,180 L0,180 Z" fill="#D5E3D8" opacity="0.7" />
          {/* India Gate Silhouette (Left) */}
          <g transform="translate(220, 48)" fill="#B7CBBF" opacity="0.85">
            <rect x="0" y="18" width="64" height="62" rx="2" />
            <rect x="-4" y="12" width="72" height="7" rx="1" />
            <rect x="4" y="5" width="56" height="7" rx="1" />
            <path d="M18,80 L18,46 A14,14 0 0,1 46,46 L46,80 Z" fill="#FAF5EA" />
          </g>
          {/* Taj Mahal Silhouette (Center) */}
          <g transform="translate(510, 26)" fill="#B7CBBF" opacity="0.9">
            <rect x="20" y="65" width="140" height="45" />
            <path d="M55,65 Q90,10 125,65 Z" />
            <rect x="88" y="8" width="4" height="14" />
            <circle cx="42" cy="58" r="12" />
            <circle cx="138" cy="58" r="12" />
            <rect x="0" y="38" width="9" height="72" rx="2" />
            <rect x="171" y="38" width="9" height="72" rx="2" />
            <path d="M74,110 L74,82 A16,16 0 0,1 106,82 L106,110 Z" fill="#FAF5EA" />
          </g>
          {/* Temple Shikhara Silhouette (Right) */}
          <g transform="translate(860, 22)" fill="#B7CBBF" opacity="0.85">
            <polygon points="40,0 12,98 68,98" />
            <rect x="20" y="25" width="40" height="6" fill="#D5E3D8" />
            <rect x="16" y="45" width="48" height="6" fill="#D5E3D8" />
            <rect x="12" y="65" width="56" height="6" fill="#D5E3D8" />
            <rect x="38" y="-10" width="4" height="12" />
          </g>
          {/* Lush Foreground Emerald Hills */}
          <path d="M0,140 Q140,105 320,132 T680,126 T1020,134 L1200,115 L1200,180 L0,180 Z" fill="#6D9B7E" opacity="0.7" />
          <path d="M0,155 Q200,125 430,148 T890,142 L1200,132 L1200,180 L0,180 Z" fill="#32694C" opacity="0.85" />
          <path d="M0,168 Q280,148 600,164 T1200,152 L1200,180 L0,180 Z" fill="#174732" />
        </svg>
      </footer>

      {/* Action Toast */}
      {actionToast && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full bg-[#0B3528] text-white text-xs font-bold shadow-lg border border-[#d4a359]/60">
          {actionToast}
        </div>
      )}

      {/* Edit Trip Modal */}
      {editingTrip && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEditTrip}
            className="w-full max-w-md rounded-3xl bg-[#FFFBF2] border border-[#d4a359]/70 p-5 space-y-3 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-[#0B3528] font-serif">Edit Trip</h3>
              <button
                type="button"
                onClick={() => setEditingTrip(null)}
                className="w-7 h-7 rounded-full hover:bg-[#EFE7D6] flex items-center justify-center text-gray-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#3b4d45] mb-1">Trip Name</label>
              <input
                type="text"
                required
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#dfd2ba] bg-white text-xs font-semibold"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-bold text-[#3b4d45] mb-1">Origin</label>
                <input
                  type="text"
                  value={editOrigin}
                  onChange={(e) => setEditOrigin(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#dfd2ba] bg-white text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#3b4d45] mb-1">Destination</label>
                <input
                  type="text"
                  value={editDestination}
                  onChange={(e) => setEditDestination(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#dfd2ba] bg-white text-xs"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-bold text-[#3b4d45] mb-1">Start Date</label>
                <input
                  type="date"
                  value={editStartDate}
                  onChange={(e) => setEditStartDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#dfd2ba] bg-white text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#3b4d45] mb-1">End Date</label>
                <input
                  type="date"
                  value={editEndDate}
                  onChange={(e) => setEditEndDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#dfd2ba] bg-white text-xs"
                />
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#3b4d45] mb-1">Description</label>
              <textarea
                rows={2}
                value={editDescription}
                onChange={(e) => setEditDescription(e.target.value)}
                placeholder="Notes or description..."
                className="w-full px-3 py-2 rounded-xl border border-[#dfd2ba] bg-white text-xs"
              />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setEditingTrip(null)}
                className="px-4 py-2 rounded-xl bg-[#F4ECDC] text-[#0B3528] text-xs font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-[#0B3528] text-white text-xs font-black cursor-pointer"
              >
                Save Changes
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Explicit Delete Confirmation Modal */}
      {deletingTrip && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-3xl bg-[#FFFBF2] border border-rose-200 p-5 space-y-3 shadow-2xl">
            <h3 className="text-base font-black text-rose-700 font-serif">
              Delete &ldquo;{deletingTrip.title}&rdquo;?
            </h3>
            <p className="text-xs text-[#4b6057] leading-relaxed">
              This will permanently remove the trip along with its itinerary, expenses, tickets, and memories. This action cannot be undone.
            </p>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setDeletingTrip(null)}
                className="px-4 py-2 rounded-xl bg-[#F4ECDC] text-[#0B3528] text-xs font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteTrip}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black cursor-pointer"
              >
                Delete Permanently
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Left Slide-In Explore & Travel Navigation Drawer */}
      <ExploreNavDrawer
        isOpen={isNavDrawerOpen}
        activePage={activeNavPage}
        onClose={() => setIsNavDrawerOpen(false)}
        onSelectPage={handleSelectNavPage}
      />

      {/* Sign Up / Sign In & Post-Signup Questionnaire Modal */}
      {showAuthModal && (
        <div className="fixed inset-0 z-50 bg-black/70 overflow-y-auto">
          <div className="relative">
            <div className="fixed top-4 right-4 z-50 flex items-center gap-2">
              {onOpenProfile && (
                <button
                  type="button"
                  onClick={() => {
                    setShowAuthModal(false);
                    onOpenProfile();
                  }}
                  className="px-3 py-1.5 rounded-full bg-[#FAF6ED] text-[#0B3528] text-xs font-bold shadow-md"
                >
                  Profile &amp; Sync
                </button>
              )}
              {sessionUser && (
                <button
                  type="button"
                  onClick={() => {
                    signOutUser();
                    setSessionUser(null);
                    setShowAuthModal(false);
                    window.location.reload();
                  }}
                  className="px-3 py-1.5 rounded-full bg-red-600 text-white text-xs font-bold shadow-md"
                >
                  Sign Out
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowAuthModal(false)}
                className="px-3 py-1.5 rounded-full bg-white text-[#0B3528] text-xs font-black shadow-md"
              >
                Close
              </button>
            </div>
            {onboardingAccount ? (
              <TravelQuestionnaireView
                userId={onboardingAccount.userId}
                userName={onboardingAccount.name}
                onComplete={() => {
                  setOnboardingAccount(null);
                  setShowAuthModal(false);
                  window.location.reload();
                }}
                onSkip={() => {
                  setOnboardingAccount(null);
                  setShowAuthModal(false);
                  window.location.reload();
                }}
              />
            ) : (
              <AuthView
                onAuthenticated={(acc, isNewAccount) => {
                  setSessionUser(acc ? { userId: acc.userId, name: acc.name, email: acc.email } : null);
                  if (isNewAccount && acc) {
                    setOnboardingAccount(acc);
                    return;
                  }
                  setShowAuthModal(false);
                }}
                onContinuePersonalV1={() => {
                  setSessionUser(null);
                  setShowAuthModal(false);
                  window.location.reload();
                }}
              />
            )}
          </div>
        </div>
      )}
      <NotificationCenterModal
        isOpen={isNotifModalOpen}
        onClose={() => setIsNotifModalOpen(false)}
        userId={cloudUser?.id}
      />
    </div>
  );
};
