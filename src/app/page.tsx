'use client';

import React, { useEffect, useState, useMemo, useRef } from 'react';
import {
  recordDeviceLogin,
  recordDeviceLogout,
  registerDeviceHeartbeat,
} from '@/lib/device-sessions';
import {
  DEFAULT_USER_ID,
  getActiveUserId,
  scopeStorageKey,
  setActiveUserId,
} from '@/lib/user-isolation';
import {
  pushLocalChangeToServer,
  pushFullLocalStateToServer,
  pullLocalServerUpdates,
  triggerTwoWayLocalSync,
} from '@/lib/local-sync';
import {
  Trip,
  ItineraryDay,
  ItineraryItem,
  Expense,
  ExpenseCategory,
  Booking,
  BookingDocument,
  TransportLeg,
  AccommodationStay,
  AccommodationBookingStatus,
  Place,
  ChecklistItem,
  ChecklistCategory,
  TripNote,
  NoteCategory,
  ConflictItem,
} from '@/types/trip';
import {
  db,
  initializeDatabase,
  resetToDefaultData,
  getFullTripData,
  queueOfflineChange,
  exportBackupJSON,
  restoreBackupJSON,
  clearLocalSensitiveData,
  recordDeletedStay,
  unrecordDeletedStay,
  recordDeletedTransport,
  unrecordDeletedTransport,
  CONFIRMED_PILGRIMAGE_TRIP,
  CONFIRMED_TRIP_ID,
  TAMIL_NADU_TRIP_ID,
  deleteSyncQueueItem,
  getAllTrips,
  getActiveTripId,
  setActiveTripId,
  createCustomTrip,
  deleteCustomTrip,
  updateTripStatus,
  updateCustomTripDetails,
  CreateCustomTripParams,
  getAllTripHistoryStats,
  duplicateCustomTrip,
  TripHistoryStatsEntry,
} from '@/lib/db';
import {
  CONFIRMED_ITINERARY_DAYS,
  getConfirmedPlaces,
  getConfirmedTransportLegs,
  getConfirmedAccommodationStays,
} from '@/lib/itinerary-data';
import { generateUUID } from '@/lib/uuid';
import { calculateBudget } from '@/lib/calculations';
import { syncWithCloud, resolveConflict, CloudRowCounts, clearSyncMemoryCaches, pullCloudTripsFast } from '@/lib/sync';
import { isCloudConfigured } from '@/lib/supabase';
import {
  GUEST_SAMPLE_TRIPS,
  getGuestSampleTripFullData,
  isGuestSampleTripId,
} from '@/lib/guest-sample-trips';
import { startRealtimeSync, stopRealtimeSync } from '@/lib/realtime';
import { executeCleanDataReset, CLEAN_EMPTY_TRIP } from '@/lib/clean-reset';
import { TAMIL_NADU_2026_TRIP } from '@/lib/tamil-nadu-2026-seed';
import { JUNE_2026_TRIP } from '@/lib/june-2026-seed';
import { getSupabaseClient, resetSupabaseClientInstance } from '@/lib/supabase';
import {
  initCapacitorChrome,
  registerCapacitorAuthDeepLink,
  registerCapacitorBackHandler,
} from '@/lib/capacitor-native';
import { signOutUser, syncSessionFromSupabaseUser } from '@/lib/auth';
import { clearScrollPosition, useWindowScrollRestoration } from '@/lib/scroll-restoration';
import { downloadBlobCrossPlatform } from '@/lib/budget-export';
import { NotificationCenterModal } from '@/components/modals/NotificationCenterModal';
import { createNotification, evaluateUpcomingTripReminders } from '@/lib/notifications';
import { Header } from '@/components/Header';
import { YatraTopBar } from '@/components/YatraTopBar';
import { Navigation, NavTab, MoreSubTab } from '@/components/Navigation';
import { HomeView } from '@/components/views/HomeView';
import { ItineraryView } from '@/components/views/ItineraryView';
import { BudgetView, getCategoryDisplayLabel } from '@/components/views/BudgetView';
import { TicketsView } from '@/components/views/TicketsView';
import { TransportView } from '@/components/views/TransportView';
import { DocumentsView } from '@/components/views/DocumentsView';
import { AccommodationView } from '@/components/views/AccommodationView';
import { MoreView } from '@/components/views/MoreView';
import { PlacesScreen } from '@/components/views/PlacesView';
import { MyTripsView } from '@/components/views/MyTripsView';
import { SplashView } from '@/components/views/SplashView';
import { MyTripsLandingView } from '@/components/views/MyTripsLandingView';
import { CreateTripView } from '@/components/views/CreateTripView';
import { TripOverviewView } from '@/components/views/TripOverviewView';
import { TripSwitcherView } from '@/components/views/TripSwitcherView';
import { TripHistoryView, ManualTripCreationPayload } from '@/components/views/TripHistoryView';
import { SyncInspectorModal } from '@/components/modals/SyncInspectorModal';
import { createCompletedTripArchive } from '@/lib/trip-archive';
import { SyncFailureModal } from '@/components/modals/SyncFailureModal';
import { ConfirmModal, ConfirmModalProps } from '@/components/modals/ConfirmModal';
import { AlertModal, AlertModalProps } from '@/components/modals/AlertModal';
import { ProfileModal, ProfileSubScreenId } from '@/components/modals/ProfileModal';
import { AuthView } from '@/components/views/AuthView';
import { SyncTableDetail } from '@/lib/sync';
import {
  syncStayExpense,
  deleteStayExpense,
  syncTransportExpense,
  deleteTransportExpense,
  syncTicketExpense,
  deleteTicketExpense,
} from '@/utils/autoExpenseSync';
import {
  TripSettingsModal,
  ExpenseModal,
  TicketModal,
  DayEditModal,
  ConflictModal,
  ActivityModal,
  StayModal,
  NoteModal,
  CreateTripModal,
  TripSwitcherModal,
} from '@/components/Modals';

// Error Boundary to prevent any single view crash from freezing the application
class ViewErrorBoundary extends React.Component<
  { children: React.ReactNode; viewName: string; onReset?: () => void },
  { hasError: boolean; error: Error | null }
> {
  constructor(props: any) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error(`ViewErrorBoundary [${this.props.viewName}] caught:`, error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="bg-white rounded-3xl p-6 sm:p-8 border border-red-100 shadow-sm text-center space-y-4 my-4">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-red-50 text-red-600 flex items-center justify-center font-bold text-xl">
            ⚠️
          </div>
          <div>
            <h3 className="text-base font-bold text-gray-900">
              Unable to load {this.props.viewName}
            </h3>
            <p className="text-xs text-gray-500 max-w-sm mx-auto mt-1">
              {this.state.error?.message || 'An unexpected error occurred while rendering this screen.'}
            </p>
          </div>
          <div className="flex items-center justify-center gap-3 pt-2">
            <button
              onClick={() => {
                this.setState({ hasError: false, error: null });
                if (this.props.onReset) this.props.onReset();
              }}
              className="px-4 py-2 rounded-xl bg-[#0F5B44] text-white text-xs font-bold shadow-xs hover:bg-[#16654f]"
            >
              Retry
            </button>
            <button
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded-xl bg-gray-100 text-gray-700 text-xs font-semibold hover:bg-gray-200"
            >
              Reload Page
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function YatraApp() {
  const [trip, setTrip] = useState<Trip>(() => ({
    id: CONFIRMED_TRIP_ID,
    ...CONFIRMED_PILGRIMAGE_TRIP,
  }));
  const [days, setDays] = useState<ItineraryDay[]>(CONFIRMED_ITINERARY_DAYS);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [documents, setDocuments] = useState<BookingDocument[]>([]);
  const [transportLegs, setTransportLegs] = useState<TransportLeg[]>([]);
  const [accommodations, setAccommodations] = useState<AccommodationStay[]>([]);
  const [places, setPlaces] = useState<Place[]>([]);
  const [checklists, setChecklists] = useState<ChecklistItem[]>([]);
  const [notes, setNotes] = useState<TripNote[]>([]);
  const [allTrips, setAllTrips] = useState<Trip[]>([]);
  const [isInitialHydrated, setIsInitialHydrated] = useState(false);
  const [isCreateTripModalOpen, setIsCreateTripModalOpen] = useState(false);
  const [isTripSwitcherModalOpen, setIsTripSwitcherModalOpen] = useState(false);

  // Application Screen Flow (Page 01 to Page 07)
  const [appScreen, setAppScreen] = useState<
    'splash' | 'my-trips' | 'create-trip' | 'trip-overview' | 'trip-switcher' | 'trip-history' | 'workspace'
  >('splash');
  const [isPasswordRecoveryOpen, setIsPasswordRecoveryOpen] = useState(false);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);

  const handleNotificationNavigate = async (navDestination?: string, tripId?: string) => {
    if (tripId && tripId !== trip.id) {
      await handleSwitchTrip(tripId);
    }
    if (navDestination === 'sync') {
      setIsSyncInspectorOpen(true);
      return;
    }
    if (navDestination === 'trip' || navDestination === 'itinerary') {
      setAppScreen('workspace');
      setActiveTab('itinerary');
      return;
    }
    if (navDestination === 'transport') {
      setAppScreen('workspace');
      setActiveTab('transport');
      return;
    }
    if (navDestination === 'bookings' || navDestination === 'tickets') {
      setAppScreen('workspace');
      setActiveTab('tickets');
      return;
    }
    if (tripId) {
      setAppScreen('trip-overview');
    }
  };

  const [tripHistoryStats, setTripHistoryStats] = useState<Record<string, TripHistoryStatsEntry>>({});

  useEffect(() => {
    if (appScreen === 'trip-history') {
      getAllTripHistoryStats().then(setTripHistoryStats).catch(() => { });
    }
  }, [appScreen, allTrips.length]);

  // Navigation state & Hierarchical History Stack
  interface HistoryEntry {
    tab: NavTab;
    subTab?: MoreSubTab;
    itineraryMode?: 'list' | 'details';
    dayIndex?: number;
    placeId?: string;
    placesScreen?: PlacesScreen;
  }

  const [activeTab, setActiveTab] = useState<NavTab>('home');
  const [activeMoreSubTab, setActiveMoreSubTab] = useState<MoreSubTab>('places');
  const [selectedPlaceId, setSelectedPlaceId] = useState<string | undefined>();
  const [placesScreen, setPlacesScreen] = useState<PlacesScreen | undefined>();
  const [selectedDayIndex, setSelectedDayIndex] = useState<number>(0);
  const [itineraryViewMode, setItineraryViewMode] = useState<'list' | 'details'>('list');
  const [myTripsSubKey, setMyTripsSubKey] = useState<string>('home');
  const [itinerarySubKey, setItinerarySubKey] = useState<string>('itinerary');
  const [moreSubRouteKey, setMoreSubRouteKey] = useState<string>('');
  const [navHistory, setNavHistory] = useState<HistoryEntry[]>([
    { tab: 'home' },
  ]);

  const activeScrollRouteKey = React.useMemo(() => {
    if (isPasswordRecoveryOpen) return 'app:recovery';
    if (appScreen === 'splash') return 'app:splash';
    if (appScreen === 'my-trips') return `app:my-trips:${myTripsSubKey || 'home'}`;
    if (appScreen === 'create-trip') return 'app:create-trip';
    if (appScreen === 'trip-overview') return `app:trip-overview:${trip?.id || 'default'}`;
    if (appScreen === 'trip-switcher') return 'app:trip-switcher';
    if (appScreen === 'trip-history') return 'app:trip-history';
    const tripKey = trip?.id || 'default';
    if (activeTab === 'itinerary') {
      if (itineraryViewMode === 'details') {
        return `app:workspace:${tripKey}:itinerary:details:day-${selectedDayIndex}`;
      }
      return `app:workspace:${tripKey}:itinerary:list:${itinerarySubKey || 'itinerary'}`;
    }
    if (activeTab === 'more') {
      const hasSubRoute = activeMoreSubTab === 'places' || activeMoreSubTab === 'notes';
      return `app:workspace:${tripKey}:more:${activeMoreSubTab}${hasSubRoute && moreSubRouteKey ? `:${moreSubRouteKey}` : ''}`;
    }
    return `app:workspace:${tripKey}:${activeTab}`;
  }, [
    isPasswordRecoveryOpen,
    appScreen,
    myTripsSubKey,
    trip?.id,
    activeTab,
    itineraryViewMode,
    selectedDayIndex,
    itinerarySubKey,
    activeMoreSubTab,
    moreSubRouteKey,
  ]);

  useWindowScrollRestoration(activeScrollRouteKey, {
    enabled: !isPasswordRecoveryOpen && appScreen !== 'splash',
  });

  const navigateToTabWithHistory = (
    tab: NavTab,
    subTab?: MoreSubTab,
    mode?: 'list' | 'details',
    dayIdx?: number
  ) => {
    if (tab === 'trips' || subTab === 'trips') {
      setAppScreen('my-trips');
      return;
    }

    const resolvedMode = tab === 'itinerary' ? (mode || (activeTab === 'itinerary' ? itineraryViewMode : 'list')) : undefined;
    const resolvedDayIdx = tab === 'itinerary' ? (dayIdx !== undefined ? dayIdx : selectedDayIndex) : undefined;

    if (tab === 'itinerary' && mode) {
      setItineraryViewMode(mode);
    }
    if (tab === 'itinerary' && dayIdx !== undefined) {
      setSelectedDayIndex(dayIdx);
    }
    setActiveTab(tab);
    if (subTab) setActiveMoreSubTab(subTab);

    setNavHistory(prev => {
      const last = prev[prev.length - 1];
      if (
        last &&
        last.tab === tab &&
        last.subTab === subTab &&
        last.itineraryMode === resolvedMode &&
        last.dayIndex === resolvedDayIdx
      ) {
        return prev;
      }
      return [
        ...prev.slice(-30),
        {
          tab,
          subTab,
          itineraryMode: resolvedMode,
          dayIndex: resolvedDayIdx,
        },
      ];
    });
  };

  const handleSelectItineraryDay = (dayIdx: number) => {
    clearScrollPosition(`app:workspace:${trip?.id || 'default'}:itinerary:details:day-${dayIdx}`);
    setSelectedDayIndex(dayIdx);
    setItineraryViewMode('details');
    setActiveTab('itinerary');
    if (typeof window !== 'undefined') {
      try {
        sessionStorage.setItem('yatra_selected_day_index', String(dayIdx));
        sessionStorage.setItem('yatra_itinerary_view_mode', 'details');
      } catch { }
    }
    setNavHistory(prev => {
      const last = prev[prev.length - 1];
      if (
        last &&
        last.tab === 'itinerary' &&
        last.itineraryMode === 'details' &&
        last.dayIndex === dayIdx
      ) {
        return prev;
      }
      return [
        ...prev.slice(-30),
        {
          tab: 'itinerary',
          itineraryMode: 'details',
          dayIndex: dayIdx,
        },
      ];
    });
  };

  const handleBackToItineraryList = () => {
    setItineraryViewMode('list');
    setActiveTab('itinerary');
    if (typeof window !== 'undefined') {
      try {
        sessionStorage.setItem('yatra_itinerary_view_mode', 'list');
      } catch { }
    }
    setNavHistory(prev => {
      const copy = [...prev];
      if (
        copy.length > 1 &&
        copy[copy.length - 2]?.tab === 'itinerary' &&
        copy[copy.length - 2]?.itineraryMode === 'list'
      ) {
        copy.pop();
        return copy;
      }
      return [...prev.slice(-30), { tab: 'itinerary', itineraryMode: 'list' }];
    });
  };

  const handleHeaderBack = () => {
    if (navHistory.length > 1) {
      const nextHistory = [...navHistory];
      nextHistory.pop(); // Remove current state
      const prev = nextHistory[nextHistory.length - 1];
      setNavHistory(nextHistory);

      if (prev.tab === 'home') {
        setActiveTab('home');
        setNavHistory([{ tab: 'home' }]);
        setAppScreen('trip-overview');
        return;
      }

      setActiveTab(prev.tab);

      if (prev.tab === 'itinerary') {
        const mode = prev.itineraryMode || 'list';
        setItineraryViewMode(mode);
        if (typeof prev.dayIndex === 'number') {
          setSelectedDayIndex(prev.dayIndex);
        }
        if (typeof window !== 'undefined') {
          try {
            sessionStorage.setItem('yatra_itinerary_view_mode', mode);
            if (typeof prev.dayIndex === 'number') {
              sessionStorage.setItem('yatra_selected_day_index', String(prev.dayIndex));
            }
          } catch { }
        }
      }

      if (prev.subTab) {
        setActiveMoreSubTab(prev.subTab);
      }

      if (prev.placesScreen) {
        setPlacesScreen(prev.placesScreen);
      }
      if (prev.placeId !== undefined) {
        setSelectedPlaceId(prev.placeId);
      }

      const title =
        prev.tab === 'itinerary' && prev.itineraryMode === 'details' && typeof prev.dayIndex === 'number'
          ? `Day ${prev.dayIndex + 1}`
          : prev.tab === 'itinerary' && prev.itineraryMode === 'list'
            ? 'Itinerary List'
            : prev.tab.charAt(0).toUpperCase() + prev.tab.slice(1);
      showToast(`Back to ${title}`);
      return;
    }

    if (activeTab !== 'home') {
      setActiveTab('home');
      setNavHistory([{ tab: 'home' }]);
      setAppScreen('trip-overview');
      showToast('Back to Trip Overview');
      return;
    }

    // When already on Home dashboard, return to Trip Overview (Page 04)
    setAppScreen('trip-overview');
    showToast('Back to Trip Overview');
  };

  // Connectivity & Sync state
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [pendingSyncCount, setPendingSyncCount] = useState<number>(0);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [conflicts, setConflicts] = useState<ConflictItem[]>([]);
  const [cloudUser, setCloudUser] = useState<any>(null);

  useEffect(() => {
    if (!isInitialHydrated || !cloudUser?.id || allTrips.length === 0) return;
    void evaluateUpcomingTripReminders(allTrips, cloudUser.id);
  }, [isInitialHydrated, cloudUser?.id, allTrips]);
  const [syncStatus, setSyncStatus] = useState<'signed_out' | 'syncing' | 'synced' | 'offline' | 'failed'>('signed_out');
  const [syncMessage, setSyncMessage] = useState<string>('Operating locally in IndexedDB');
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [cloudRowCounts, setCloudRowCounts] = useState<CloudRowCounts | null>(null);
  const [pendingLogoutGuard, setPendingLogoutGuard] = useState<{
    pendingCount: number;
    failedCount: number;
    syncing?: boolean;
    error?: string;
  } | null>(null);

  // Modal dialog states
  const [isTripSettingsOpen, setIsTripSettingsOpen] = useState(false);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [initialProfileSection, setInitialProfileSection] = useState<ProfileSubScreenId | undefined>(undefined);
  const [isExpenseModalOpen, setIsExpenseModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [expensePrefillDate, setExpensePrefillDate] = useState<string | undefined>();
  const [isTicketModalOpen, setIsTicketModalOpen] = useState(false);
  const [editingTicket, setEditingTicket] = useState<BookingDocument | null>(null);
  const [ticketPrefillTitle, setTicketPrefillTitle] = useState<string | undefined>();
  const [isDayEditOpen, setIsDayEditOpen] = useState(false);
  const [editingDay, setEditingDay] = useState<ItineraryDay | null>(null);

  // Additional mobile-friendly modal states
  const [activityModalDayId, setActivityModalDayId] = useState<string | null>(null);
  const [stayModalState, setStayModalState] = useState<{ isOpen: boolean; stay: AccommodationStay | null }>({
    isOpen: false,
    stay: null,
  });
  const [noteModalState, setNoteModalState] = useState<{ isOpen: boolean; note: TripNote | null }>({
    isOpen: false,
    note: null,
  });

  // Toast notifications
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Global 3D Confirmation and Alert Dialog States
  const [confirmDialog, setConfirmDialog] = useState<ConfirmModalProps | null>(null);
  const [alertDialog, setAlertDialog] = useState<AlertModalProps | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  const activeTripIdRef = useRef<string>(trip.id);
  activeTripIdRef.current = trip.id;

  const loadGuestSampleIntoState = (sampleId: string) => {
    const sample = getGuestSampleTripFullData(sampleId);
    activeTripIdRef.current = sample.trip.id;
    setTrip(sample.trip);
    setDays(sample.days);
    setExpenses(sample.expenses);
    setBookings(sample.bookings);
    setDocuments(sample.documents);
    setTransportLegs(sample.transportLegs);
    setAccommodations(sample.accommodations);
    setPlaces(sample.places);
    setChecklists(sample.checklists);
    setNotes(sample.notes);
    setAllTrips(GUEST_SAMPLE_TRIPS);
    setIsInitialHydrated(true);
  };

  // 1. Initial Load from IndexedDB (or read-only Guest Sample Trips when signed out)
  const refreshLocalData = async (tripId: string, force = false) => {
    if (!force && activeTripIdRef.current && tripId !== activeTripIdRef.current) {
      return;
    }
    if (!cloudUserRef.current && (isGuestSampleTripId(tripId) || isCloudConfigured())) {
      loadGuestSampleIntoState(
        isGuestSampleTripId(tripId) ? tripId : GUEST_SAMPLE_TRIPS[1].id
      );
      return;
    }
    const tripsListRaw = await getAllTrips();
    const tripsList = cloudUserRef.current
      ? tripsListRaw.filter((t) => !isGuestSampleTripId(t.id))
      : tripsListRaw;

    const resolvedTripId =
      cloudUserRef.current && (!tripId || isGuestSampleTripId(tripId))
        ? tripsList[0]?.id || ''
        : tripId;

    if (!resolvedTripId) {
      activeTripIdRef.current = '';
      setAllTrips(tripsList);
      setIsInitialHydrated(true);
      return;
    }

    const full = await getFullTripData(resolvedTripId);
    activeTripIdRef.current = full.trip?.id || '';
    if (full.trip?.id) {
      if (typeof window !== 'undefined') {
        try {
          localStorage.setItem(scopeStorageKey('yatra_persisted_trip'), JSON.stringify(full.trip));
        } catch { }
      }
    }
    setTrip(full.trip);
    setDays(full.days);
    setExpenses(full.expenses);
    setBookings(full.bookings);
    setDocuments(full.documents);
    setTransportLegs(full.transportLegs);
    setAccommodations(full.accommodations);
    setPlaces(full.places);
    setChecklists(full.checklists);
    setNotes(full.notes);

    setAllTrips(tripsList);
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(scopeStorageKey('yatra_persisted_all_trips'), JSON.stringify(tripsList));
      } catch { }
    }
    setIsInitialHydrated(true);

    const pendingCount = await db.syncQueue.where('status').equals('pending').count();
    setPendingSyncCount(pendingCount);
  };

  const handleSwitchTrip = async (newTripId: string) => {
    if (isGuestSampleTripId(newTripId)) {
      loadGuestSampleIntoState(newTripId);
      const sample = getGuestSampleTripFullData(newTripId);
      showToast(`Exploring Demo Trip: ${sample.trip.title}`);
      return;
    }
    if (newTripId !== trip.id) {
      activeTripIdRef.current = newTripId;
      lastLocalSyncTimeRef.current = null;
      await setActiveTripId(newTripId);
      await refreshLocalData(newTripId, true);
      // Sync any newer server updates in the background without blocking navigation
      pullLocalServerUpdates(newTripId, null)
        .then((res) => {
          if (res?.updated && activeTripIdRef.current === newTripId) {
            refreshLocalData(newTripId);
          }
        })
        .catch(() => { });
    }
    const switchedTrip = await db.trips.get(newTripId);
    showToast(`Active Trip: ${switchedTrip?.title || 'Switched'}`);
  };

  const handleCreateCustomTrip = async (params: CreateCustomTripParams) => {
    const created = await createCustomTrip(params);
    activeTripIdRef.current = created.id;
    showToast(`Created yatra: ${created.title}`);
    await refreshLocalData(created.id, true);
    pushFullLocalStateToServer(created.id).catch(() => { });
    setIsCreateTripModalOpen(false);
  };

  const handleDeleteCustomTrip = async (tripIdToDelete: string) => {
    if (tripIdToDelete === CONFIRMED_TRIP_ID) {
      showToast('The Jyotirlinga pilgrimage is protected and cannot be deleted.');
      return;
    }
    const tripToDelete = allTrips.find(t => t.id === tripIdToDelete);
    setConfirmDialog({
      isOpen: true,
      title: 'Delete Pilgrimage Yatra',
      message: `Are you sure you want to delete "${tripToDelete?.title || 'this trip'}"? All of its custom itinerary days, expenses, and records will be permanently removed.`,
      confirmLabel: 'Delete Trip',
      cancelLabel: 'Keep Trip',
      variant: 'danger',
      iconType: 'trash',
      onConfirm: async () => {
        setConfirmDialog(null);
        await deleteCustomTrip(tripIdToDelete);
        await pushLocalChangeToServer(tripIdToDelete, 'trip', 'delete', tripIdToDelete).catch(() => { });
        showToast('Trip deleted');
        const activeId = await getActiveTripId();
        await refreshLocalData(activeId);
      },
      onCancel: () => setConfirmDialog(null),
    });
  };

  // Sync Inspector Modal States (Task 12)
  const [isSyncInspectorOpen, setIsSyncInspectorOpen] = useState(false);
  const [syncTableDetails, setSyncTableDetails] = useState<SyncTableDetail[]>([]);
  const [syncPendingItems, setSyncPendingItems] = useState<any[]>([]);

  // Sync Failure Reason Popup State
  const [syncFailureModal, setSyncFailureModal] = useState<{
    isOpen: boolean;
    errorReason: string;
    technicalDetails?: string;
    failedItems?: any[];
  }>({
    isOpen: false,
    errorReason: '',
  });

  const handleDeleteQueueItem = async (queueId: string) => {
    try {
      await deleteSyncQueueItem(queueId);
      await refreshInspectorQueue();
      showToast('Queued operation removed');
    } catch (e: any) {
      showToast(`Could not remove operation: ${e.message}`);
    }
  };

  // Helper to load pending queue items with human-readable titles immediately
  const refreshInspectorQueue = async () => {
    try {
      const queue = await db.syncQueue.where('status').anyOf(['pending', 'failed']).toArray();
      const mapped = queue.map(q => {
        let displayTitle = '';
        if (q.entity === 'transportLegs' || q.entity === 'transport_legs') {
          displayTitle = q.payload?.fromLocation && q.payload?.toLocation
            ? `${q.payload.fromLocation} → ${q.payload.toLocation}`
            : 'Transport Journey';
        } else if (q.entity === 'accommodations' || q.entity === 'accommodation_stays') {
          displayTitle = q.payload?.name || q.payload?.city || 'Accommodation Stay';
        } else if (q.entity === 'expenses') {
          displayTitle = `${q.payload?.amount ? `₹${q.payload.amount}` : ''} ${q.payload?.title || 'Expense'}`.trim();
        } else if (q.entity === 'documents' || q.entity === 'booking_documents') {
          displayTitle = q.payload?.title || q.payload?.docType || 'Document';
        } else if (q.entity === 'notes' || q.entity === 'trip_notes') {
          displayTitle = q.payload?.title || 'Note';
        } else if (q.entity === 'checklists' || q.entity === 'checklist_items') {
          displayTitle = q.payload?.title || 'Checklist Item';
        } else {
          displayTitle = `${q.entity} Record`;
        }
        return {
          id: q.id,
          entity: q.entity,
          action: q.action,
          recordId: q.recordId,
          timestamp: q.timestamp || new Date().toISOString(),
          title: displayTitle,
          error: q.error,
        };
      });
      setSyncPendingItems(mapped);
      setPendingSyncCount(mapped.length);
    } catch { }
  };

  const cloudUserRef = useRef<any>(null);
  const isSyncingRef = useRef<boolean>(false);
  const isOnlineRef = useRef<boolean>(true);
  const handleCloudSyncRef = useRef<((silent?: boolean) => Promise<void>) | null>(null);

  cloudUserRef.current = cloudUser;
  isSyncingRef.current = isSyncing;
  isOnlineRef.current = isOnline;
  activeTripIdRef.current = trip?.id || CONFIRMED_TRIP_ID;

  const prevDeviceUserRef = useRef<string | null>(null);

  useEffect(() => {
    const uid = cloudUser?.id || getActiveUserId();
    if (uid && isOnline) {
      if (cloudUser?.id && prevDeviceUserRef.current !== cloudUser.id) {
        prevDeviceUserRef.current = cloudUser.id;
        recordDeviceLogin(cloudUser.id).catch(() => { });
      } else {
        registerDeviceHeartbeat(uid).catch(() => { });
      }
    }
    if (!cloudUser?.id) {
      prevDeviceUserRef.current = null;
    }
  }, [cloudUser?.id, isOnline]);

  useEffect(() => {
    if (!cloudUser?.id || !isOnline) {
      stopRealtimeSync();
      return;
    }
    const client = getSupabaseClient();
    if (!client) return;

    let refreshTimer: ReturnType<typeof setTimeout> | null = null;
    const stop = startRealtimeSync({
      client,
      userId: cloudUser.id,
      activeTripId: trip?.id || null,
      onDataApplied: () => {
        if (refreshTimer) clearTimeout(refreshTimer);
        refreshTimer = setTimeout(() => {
          refreshLocalData(activeTripIdRef.current, true).catch(() => { });
        }, 200);
      },
      onReconnectReconcile: () => {
        handleCloudSyncRef.current?.(true).catch(() => { });
      },
    });

    return () => {
      if (refreshTimer) clearTimeout(refreshTimer);
      stop();
    };
  }, [cloudUser?.id, isOnline, trip?.id]);

  const cloudSyncDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const triggerImmediateCloudSync = () => {
    if (!cloudUserRef.current || !isOnlineRef.current) return;
    if (cloudSyncDebounceRef.current) clearTimeout(cloudSyncDebounceRef.current);
    cloudSyncDebounceRef.current = setTimeout(() => {
      if (isSyncingRef.current) {
        // Retry once after current sync finishes
        cloudSyncDebounceRef.current = setTimeout(() => {
          if (cloudUserRef.current && isOnlineRef.current && !isSyncingRef.current) {
            handleCloudSyncRef.current?.(true).catch(() => { });
          }
        }, 1200);
        return;
      }
      handleCloudSyncRef.current?.(true).catch(() => { });
    }, 800);
  };

  // Synchronize with Cloud Handler
  const handleCloudSync = async (silent = false) => {
    if (isSyncingRef.current) return;
    isSyncingRef.current = true;
    setIsSyncing(true);
    setSyncStatus('syncing');
    if (!silent) {
      setSyncMessage('Synchronizing with private Supabase cloud...');
    }
    await refreshInspectorQueue();
    try {
      const resolvedTripId = await getActiveTripId();
      const targetTripId = resolvedTripId || activeTripIdRef.current || trip.id;
      const result = await syncWithCloud(targetTripId);
      setPendingSyncCount(result.pendingCount);
      if (result.tableDetails) setSyncTableDetails(result.tableDetails);
      if (result.status === 'syncing') {
        setSyncStatus('syncing');
        setSyncMessage(result.message || 'Synchronization already in progress...');
      } else if (result.status === 'synced') {
        setSyncStatus('synced');
        setSyncMessage(result.message || 'Synced with private cloud');
        if (result.lastSyncedAt) setLastSyncedAt(result.lastSyncedAt);
        if (result.rowCounts) setCloudRowCounts(result.rowCounts);
        if (!silent) showToast(result.message || 'Synced successfully!');
      } else if (result.status === 'unauthenticated') {
        setSyncStatus('signed_out');
        const reason = result.error || result.message || 'Operating locally in IndexedDB';
        setSyncMessage(reason);
        // Do NOT open SyncFailureModal for unauthenticated status - offline/local is primary
      } else if (result.status === 'offline') {
        setSyncStatus('offline');
        setSyncMessage(result.message || 'Offline mode: Changes queued locally on device');
        if (!silent) showToast('Offline: Changes queued locally');
      } else if (result.status === 'failed') {
        if (result.message?.includes('Synchronization already in progress')) {
          return;
        }
        setSyncStatus('failed');
        const failureReason = result.error || result.message || 'Cloud synchronization failed';
        setSyncMessage(failureReason);
        if (cloudUser?.id) {
          void createNotification({
            userId: cloudUser.id,
            category: 'sync_alerts',
            title: 'Cloud Sync Failed',
            description: failureReason,
            tripId: targetTripId,
            navDestination: 'sync',
            idempotencyKey: `sync-fail-${targetTripId}-${new Date().toISOString().slice(0, 10)}`,
          });
        }
        if (!silent) {
          showToast(`Sync failed: ${failureReason}`);
          setSyncFailureModal({
            isOpen: true,
            errorReason: failureReason,
            technicalDetails: result.error,
            failedItems: result.failedItems || [],
          });
        }
      } else if (result.status === 'conflict') {
        setSyncStatus('synced');
        setConflicts(result.conflicts || []);
        if (!silent) showToast('Sync completed with conflicts requiring review');
      }
      await refreshLocalData(targetTripId);
      await refreshInspectorQueue();
    } catch (err: any) {
      setSyncStatus('failed');
      const failureReason = err.message || 'Unknown network error';
      setSyncMessage(`Sync failed: ${failureReason}`);
      if (cloudUser?.id) {
        const failedTripId = trip.id;
        void createNotification({
          userId: cloudUser.id,
          category: 'sync_alerts',
          title: 'Cloud Sync Error',
          description: failureReason,
          tripId: failedTripId,
          navDestination: 'sync',
          idempotencyKey: `sync-err-${failedTripId}-${new Date().toISOString().slice(0, 10)}`,
        });
      }
      if (!silent) {
        showToast(`Sync failed: ${failureReason}`);
        setSyncFailureModal({
          isOpen: true,
          errorReason: failureReason,
          technicalDetails: err.stack || err.message,
        });
      }
    } finally {
      isSyncingRef.current = false;
      setIsSyncing(false);
    }
  };
  handleCloudSyncRef.current = handleCloudSync;

  const handleHeaderSync = async () => {
    if (isSyncing) return;
    setIsSyncing(true);
    setSyncStatus('syncing');
    setSyncMessage('Synchronizing across connected devices...');
    showToast('Syncing with local server & devices...');
    try {
      await triggerTwoWayLocalSync(trip.id);
      await refreshLocalData(trip.id);
      showToast('All devices synchronized (Local Server)');
      setSyncStatus('synced');
      setSyncMessage('Local server & devices synchronized');

      if (cloudUser) {
        await handleCloudSync();
      }
    } catch (err: any) {
      console.warn('Sync error:', err);
      showToast('Sync completed locally on device');
    } finally {
      setIsSyncing(false);
    }
  };

  const triggerCloudSyncWithInspector = async () => {
    await refreshInspectorQueue();
    setIsSyncInspectorOpen(true);
    if (cloudUser) {
      handleCloudSync();
    }
  };

  // Synchronous URL Search Param Tab Router on Mount
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const screenParam = params.get('screen') as any;
      const navParam = params.get('nav');
      if (screenParam && ['splash', 'my-trips', 'create-trip', 'trip-overview', 'trip-switcher', 'trip-history', 'workspace'].includes(screenParam)) {
        setAppScreen(screenParam);
      } else if (navParam === 'plan-trip') {
        setAppScreen('create-trip');
      }
      const tabParam = params.get('tab') as NavTab;
      if (tabParam && ['home', 'itinerary', 'budget', 'transport', 'accommodation', 'tickets', 'documents', 'more'].includes(tabParam)) {
        setActiveTab(tabParam === 'tickets' ? 'transport' : tabParam);
      }
      const subTabParam = params.get('subtab') as MoreSubTab;
      if (subTabParam) {
        setActiveMoreSubTab(subTabParam);
      }
      const d = params.get('day');
      if (d) {
        const parsed = parseInt(d, 10);
        if (!isNaN(parsed) && parsed >= 1 && parsed <= 19) setSelectedDayIndex(parsed - 1);
      }
      const v = params.get('view');
      if (v === 'details' || v === 'list') {
        setItineraryViewMode(v);
      } else if (d) {
        setItineraryViewMode('details');
      }
      if (params.get('profile') === 'open' || params.get('modal') === 'profile') {
        const sec = params.get('profileSection') as ProfileSubScreenId | null;
        if (sec) setInitialProfileSection(sec);
        setIsProfileOpen(true);
      }
      const onPopState = () => {
        const p = new URLSearchParams(window.location.search);
        if (p.get('nav') === 'plan-trip') {
          setAppScreen('create-trip');
        } else {
          setAppScreen((prev) => (prev === 'create-trip' ? 'my-trips' : prev));
        }
      };
      window.addEventListener('popstate', onPopState);
      return () => window.removeEventListener('popstate', onPopState);
    }
  }, []);

  useEffect(() => {
    let authUnsubscribe: (() => void) | null = null;

    const init = async () => {
      // 0. Restore Supabase user ID once before reading local trips so users never see another user's trips
      const client = getSupabaseClient();
      let initialSession: any = null;
      if (client) {
        try {
          const { data: { session }, error: sessionErr } = await client.auth.getSession();
          if (sessionErr) {
            console.warn('Supabase getSession error:', sessionErr.message);
          }
          initialSession = session;
          if (session?.user) {
            syncSessionFromSupabaseUser(session.user);
          }
        } catch { }
      }

      // 1. Only hydrate personal localStorage/IndexedDB when authenticated (or when cloud is not configured)
      let activeTrip = GUEST_SAMPLE_TRIPS[1];
      if (initialSession?.user || !isCloudConfigured()) {
        if (typeof window !== 'undefined') {
          try {
            const saved = localStorage.getItem(scopeStorageKey('yatra_persisted_trip'));
            if (saved) {
              const parsed = JSON.parse(saved);
              if (parsed && (parsed.id || parsed.title)) {
                setTrip(prev => ({ ...prev, ...parsed }));
              }
            }
            const savedTrips = localStorage.getItem(scopeStorageKey('yatra_persisted_all_trips'));
            if (savedTrips) {
              const parsedTrips = JSON.parse(savedTrips);
              if (Array.isArray(parsedTrips) && parsedTrips.length > 0) {
                setAllTrips(parsedTrips);
              }
            }
          } catch { }
        }
        activeTrip = await initializeDatabase();
        await refreshLocalData(activeTrip.id, true);
      } else {
        loadGuestSampleIntoState(GUEST_SAMPLE_TRIPS[1].id);
      }
      // Pull from local server ONLY for DEFAULT_USER_ID so local Wi-Fi sync never leaks into authenticated v2 accounts
      if (getActiveUserId() === DEFAULT_USER_ID) {
        pullLocalServerUpdates(activeTrip.id, null)
          .then(async (pullRes) => {
            if (pullRes.updated) {
              await refreshLocalData(activeTrip.id);
              lastLocalSyncTimeRef.current = pullRes.lastUpdated || pullRes.serverTime || new Date().toISOString();
            } else if (pullRes.serverTime) {
              lastLocalSyncTimeRef.current = pullRes.lastUpdated || pullRes.serverTime;
            }
            if (!pullRes.hasServerData && activeTrip.totalBudget && activeTrip.totalBudget > 0) {
              const serverTime = await pushFullLocalStateToServer(activeTrip.id);
              if (serverTime) lastLocalSyncTimeRef.current = serverTime;
            }
          })
          .catch(() => { });
      }

      // Restore saved day navigation state if refreshed
      if (typeof window !== 'undefined') {
        const savedDayIdx = sessionStorage.getItem('yatra_selected_day_index');
        if (savedDayIdx !== null) {
          const parsed = parseInt(savedDayIdx, 10);
          if (!isNaN(parsed) && parsed >= 0) setSelectedDayIndex(parsed);
        }
        const savedMode = sessionStorage.getItem('yatra_itinerary_view_mode');
        if (savedMode === 'list' || savedMode === 'details') {
          setItineraryViewMode(savedMode);
        }

        // URL Search Param Navigation Support
        const params = new URLSearchParams(window.location.search);
        const tabParam = params.get('tab') as NavTab;
        if (tabParam && ['home', 'itinerary', 'budget', 'transport', 'accommodation', 'tickets', 'documents', 'more'].includes(tabParam)) {
          setActiveTab(tabParam === 'tickets' ? 'transport' : tabParam);
        }
        const subTabParam = params.get('subtab') as MoreSubTab;
        if (subTabParam) {
          setActiveMoreSubTab(subTabParam);
        }
        const dayParam = params.get('day');
        if (dayParam) {
          const parsedDay = parseInt(dayParam, 10);
          if (!isNaN(parsedDay) && parsedDay >= 1) {
            setSelectedDayIndex(parsedDay - 1);
            setItineraryViewMode('details');
          }
        }
        const viewParam = params.get('view');
        if (viewParam === 'details' || viewParam === 'list') {
          setItineraryViewMode(viewParam);
        }
      }

      // Check online status
      if (typeof navigator !== 'undefined') {
        setIsOnline(navigator.onLine);
        let onlineTimer: any = null;
        window.addEventListener('online', () => {
          isOnlineRef.current = true;
          setIsOnline(true);
          showToast('Connection restored · Synchronizing...');
          clearTimeout(onlineTimer);
          onlineTimer = setTimeout(async () => {
            try {
              const targetTripId = activeTripIdRef.current || activeTrip.id;
              await triggerTwoWayLocalSync(targetTripId);
              await refreshLocalData(targetTripId);
              if (cloudUserRef.current) {
                await handleCloudSyncRef.current?.(true);
              }
            } catch { }
          }, 600);
        });
        window.addEventListener('offline', () => {
          setIsOnline(false);
          setSyncStatus('offline');
          setSyncMessage('Offline mode: Changes queued locally on device');
          showToast('Offline mode · Changes saved locally on device');
        });
      }

      // Check Supabase client and restore session (reuse initialSession — no duplicate getSession call)
      if (client) {
        const user = initialSession?.user ?? null;
        cloudUserRef.current = user;
        setCloudUser(user);

        const runBackgroundCloudSync = (targetUserTripId: string, showResultToast = false) => {
          setSyncStatus('syncing');
          setSyncMessage('Syncing trips with cloud...');
          void (async () => {
            try {
              const res = await syncWithCloud(targetUserTripId);
              setPendingSyncCount(res.pendingCount);
              if (res.status === 'synced') {
                setSyncStatus('synced');
                setSyncMessage(res.message || 'Synced with private cloud');
                if (res.lastSyncedAt) setLastSyncedAt(res.lastSyncedAt);
                if (res.rowCounts) setCloudRowCounts(res.rowCounts);
                await refreshLocalData(targetUserTripId, true);
                if (showResultToast) showToast('Synced with cloud successfully!');
              } else if (res.status === 'failed') {
                setSyncStatus('failed');
                setSyncMessage(res.error || res.message || 'Sync failed');
                if (showResultToast) showToast(`Sync error: ${res.error || res.message}`);
              } else if (res.status === 'unauthenticated') {
                setSyncStatus('signed_out');
                setSyncMessage('Sign in to sync your pilgrimage data to the cloud');
                setCloudUser(null);
              }
            } catch (err: any) {
              setSyncStatus('failed');
              setSyncMessage(`Sync failed: ${err.message}`);
              if (showResultToast) showToast(`Sync error: ${err.message}`);
            }
          })();
        };

        if (user) {
          // Fast-path: fetch user's cloud trips list immediately, then reconcile child tables in background
          void pullCloudTripsFast(user.id).then(async (fastTrips) => {
            const cleanFast = fastTrips.filter((t) => !isGuestSampleTripId(t.id));
            setAllTrips(cleanFast);
            const resolvedId = activeTrip.id || cleanFast[0]?.id || '';
            if (resolvedId) {
              await refreshLocalData(resolvedId, true);
            }
          });
          const userTripId = activeTrip.id || (await getActiveTripId());
          runBackgroundCloudSync(userTripId, false);
        } else {
          setSyncStatus('signed_out');
          setSyncMessage('Sign in to sync your pilgrimage data to the cloud');
        }

        // 2. Listen for auth changes using onAuthStateChange()
        let lastHandledSignInUserId: string | null = user?.id ?? null;
        let lastHandledSignInAt = user ? Date.now() : 0;

        const { data: authListener } = client.auth.onAuthStateChange(async (event, newSession) => {
          const newUser = newSession?.user ?? null;
          cloudUserRef.current = newUser;
          setCloudUser(newUser);

          if (event === 'PASSWORD_RECOVERY') {
            setIsPasswordRecoveryOpen(true);
            setAppScreen('my-trips');
          }

          if (event === 'SIGNED_IN' && newUser) {
            const now = Date.now();
            if (lastHandledSignInUserId === newUser.id && now - lastHandledSignInAt < 3000) {
              return;
            }
            lastHandledSignInUserId = newUser.id;
            lastHandledSignInAt = now;

            // Immediately purge any guest sample trips from state on login
            setAllTrips((prev) => prev.filter((t) => !isGuestSampleTripId(t.id)));
            if (isGuestSampleTripId(activeTripIdRef.current)) {
              activeTripIdRef.current = '';
            }

            syncSessionFromSupabaseUser(newUser);
            const cachedTripId = await getActiveTripId();
            const safeCachedTripId = isGuestSampleTripId(cachedTripId) ? '' : cachedTripId;
            await refreshLocalData(safeCachedTripId, true);

            // Fast-path cloud trips pull so authorized trips appear right away on APK/new device
            const fastTrips = await pullCloudTripsFast(newUser.id);
            const cleanFast = fastTrips.filter((t) => !isGuestSampleTripId(t.id));
            setAllTrips(cleanFast);
            const targetTripId = safeCachedTripId || cleanFast[0]?.id || '';
            if (targetTripId) {
              await refreshLocalData(targetTripId, true);
            }
            runBackgroundCloudSync(targetTripId, true);
          } else if (event === 'SIGNED_OUT') {
            clearSyncMemoryCaches();
            lastHandledSignInUserId = null;
            lastHandledSignInAt = 0;
            setSyncStatus('signed_out');
            setSyncMessage('Sign in to sync your pilgrimage data to the cloud');
            setCloudRowCounts(null);
            setLastSyncedAt(null);
          }
        });

        const deepLinkCleanup = registerCapacitorAuthDeepLink(async (callbackUrl) => {
          try {
            const parsed = new URL(callbackUrl);
            const code = parsed.searchParams.get('code');
            if (code) {
              await client.auth.exchangeCodeForSession(code);
            }
          } catch (err) {
            console.warn('Capacitor auth callback error:', err);
          }
        });

        authUnsubscribe = () => {
          authListener.subscription.unsubscribe();
          deepLinkCleanup();
        };
      } else {
        setSyncStatus('signed_out');
        setSyncMessage('Cloud sync not configured');
      }
    };

    init().catch(err => {
      console.error('Initialization error:', err);
    });

    return () => {
      if (authUnsubscribe) authUnsubscribe();
    };
  }, []);

  // Reference timestamp to track synchronization with the local Next.js server
  const lastLocalSyncTimeRef = useRef<string | null>(null);

  const backStateRef = useRef({
    appScreen,
    navHistoryLength: navHistory.length,
    isProfileOpen,
    isCreateTripModalOpen,
    noteModalOpen: noteModalState.isOpen,
    handleHeaderBack,
  });
  backStateRef.current = {
    appScreen,
    navHistoryLength: navHistory.length,
    isProfileOpen,
    isCreateTripModalOpen,
    noteModalOpen: noteModalState.isOpen,
    handleHeaderBack,
  };

  useEffect(() => {
    initCapacitorChrome();
    return registerCapacitorBackHandler(
      () => {
        const s = backStateRef.current;
        return (
          s.isProfileOpen ||
          s.isCreateTripModalOpen ||
          s.noteModalOpen ||
          s.appScreen === 'workspace' ||
          s.appScreen === 'trip-overview' ||
          s.appScreen === 'create-trip' ||
          s.appScreen === 'trip-switcher' ||
          s.appScreen === 'trip-history' ||
          s.navHistoryLength > 1
        );
      },
      () => {
        const s = backStateRef.current;
        if (s.isProfileOpen) {
          setIsProfileOpen(false);
        } else if (s.isCreateTripModalOpen) {
          setIsCreateTripModalOpen(false);
        } else if (s.noteModalOpen) {
          setNoteModalState({ isOpen: false, note: null });
        } else if (s.appScreen === 'workspace') {
          s.handleHeaderBack();
        } else if (s.appScreen !== 'my-trips' && s.appScreen !== 'splash') {
          setAppScreen('my-trips');
        }
      },
      () => showToast('Press back again to exit NIKDHARA')
    );
  }, []);

  // Periodic background check & tab-focus sync with local Next.js server (/api/sync)
  // This enables seamless real-time sync between mobile (http://192.168.1.71:3000) and localhost:3000
  useEffect(() => {
    let isCancelled = false;
    let isPolling = false;
    let consecutiveMisses = 0;
    let timerId: ReturnType<typeof setTimeout> | null = null;

    const scheduleNext = () => {
      if (isCancelled) return;
      const baseMs = 2000;
      const delay = consecutiveMisses >= 2 ? Math.min(20000, baseMs * Math.pow(2, consecutiveMisses - 1)) : baseMs;
      timerId = setTimeout(checkServerSync, delay);
    };

    const checkServerSync = async () => {
      if (isCancelled || !trip?.id || isPolling) return;
      isPolling = true;
      try {
        const res = await pullLocalServerUpdates(trip.id, lastLocalSyncTimeRef.current);
        if (res.serverTime || res.updated) {
          consecutiveMisses = 0;
        } else {
          consecutiveMisses = Math.min(consecutiveMisses + 1, 5);
        }
        if (res.updated) {
          lastLocalSyncTimeRef.current = res.lastUpdated || res.serverTime || new Date().toISOString();
          await refreshLocalData(trip.id);
        } else if (res.serverTime && !lastLocalSyncTimeRef.current) {
          lastLocalSyncTimeRef.current = res.lastUpdated || res.serverTime;
        }
      } catch {
        consecutiveMisses = Math.min(consecutiveMisses + 1, 5);
      } finally {
        isPolling = false;
        scheduleNext();
      }
    };

    checkServerSync();

    const onFocus = () => {
      consecutiveMisses = 0;
      if (timerId) clearTimeout(timerId);
      checkServerSync();
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);

    return () => {
      isCancelled = true;
      if (timerId) clearTimeout(timerId);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
    };
  }, [trip?.id]);

  // Periodic & focus-based Supabase Cloud Sync for seamless cross-device sync (mobile <-> localhost)
  useEffect(() => {
    if (!cloudUser) return;
    let isCancelled = false;

    const getIntervalMs = () => {
      if (typeof window === 'undefined') return 30000;
      try {
        const autoSync = localStorage.getItem('yatra_auto_sync');
        if (autoSync === 'false') return 0;
        const interval = localStorage.getItem('yatra_sync_interval');
        if (interval === '1m') return 60000;
        if (interval === '5m') return 300000;
        if (interval === '15m') return 900000;
      } catch { }
      return 30000;
    };

    const runCloudPoll = () => {
      if (isCancelled || !isOnlineRef.current || isSyncingRef.current || !cloudUserRef.current) return;
      handleCloudSyncRef.current?.(true).catch(() => { });
    };

    const intervalMs = getIntervalMs();
    const timer = intervalMs > 0 ? setInterval(runCloudPoll, intervalMs) : null;

    const onWakeSync = () => {
      if (document.visibilityState === 'hidden') return;
      runCloudPoll();
    };
    window.addEventListener('focus', onWakeSync);
    document.addEventListener('visibilitychange', onWakeSync);

    return () => {
      isCancelled = true;
      if (timer) clearInterval(timer);
      window.removeEventListener('focus', onWakeSync);
      document.removeEventListener('visibilitychange', onWakeSync);
    };
  }, [cloudUser?.id, trip?.id]);

  // Persist day selection & view mode in sessionStorage to survive page refresh
  useEffect(() => {
    if (typeof window !== 'undefined') {
      sessionStorage.setItem('yatra_selected_day_index', String(selectedDayIndex));
      sessionStorage.setItem('yatra_itinerary_view_mode', itineraryViewMode);
    }
  }, [selectedDayIndex, itineraryViewMode]);

  // Compute financial totals with zero-tolerance precision
  const budgetCalc = useMemo(() => {
    return calculateBudget(trip, expenses);
  }, [trip, expenses]);

  // ---------------------------------------------------------------------------
  // Action Handlers
  // ---------------------------------------------------------------------------

  const handleSaveTripSettings = async (updated: Partial<Trip>) => {
    const newTrip = { ...trip, ...updated, updatedAt: new Date().toISOString() };
    await db.trips.put(newTrip);
    await queueOfflineChange('trips', 'update', newTrip.id, newTrip);
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(scopeStorageKey('yatra_persisted_trip'), JSON.stringify(newTrip));
      } catch { }
    }
    setTrip(newTrip);
    setPendingSyncCount(prev => prev + 1);
    lastLocalSyncTimeRef.current = newTrip.updatedAt;
    showToast('Trip settings updated');
    await pushLocalChangeToServer(newTrip.id, 'trip', 'update', newTrip);
    await pushFullLocalStateToServer(newTrip.id);
    if (cloudUser) {
      handleCloudSync().catch(() => { });
    }
  };

  const handleNavigateToMoreSubTab = (subTab: MoreSubTab, targetPlaceId?: string, screen?: PlacesScreen) => {
    if (subTab === 'places') {
      if (targetPlaceId) {
        setSelectedPlaceId(targetPlaceId);
        setPlacesScreen(screen || 'details');
      } else {
        setPlacesScreen('overview');
      }
    }
    setActiveMoreSubTab(subTab);
    setActiveTab('more');
  };

  const handleOpenPlaceDetails = (placeId: string) => {
    setSelectedPlaceId(placeId);
    setPlacesScreen('details');
    setActiveMoreSubTab('places');
    setActiveTab('more');
  };

  const handleSaveExpense = async (expData: Partial<Expense>) => {
    const amount = Number(expData.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      showToast('Amount must be a finite number greater than zero');
      throw new Error('Amount must be a finite number greater than zero');
    }
    if (!expData.date || !expData.date.trim()) {
      showToast('Expense date is required');
      throw new Error('Expense date is required');
    }
    if (!expData.category) {
      showToast('Expense category is required');
      throw new Error('Expense category is required');
    }

    const isNew = !expData.id;
    const expId = expData.id || generateUUID();

    // Verify trip ownership when editing an existing expense
    if (!isNew) {
      const existing = await db.expenses.get(expId);
      if (existing && existing.tripId !== trip.id) {
        showToast('Unauthorized: cannot edit expense from another trip');
        throw new Error('Unauthorized: cannot edit expense from another trip');
      }
    }

    // Default title to category display label if blank
    const fallbackTitle = getCategoryDisplayLabel(expData.category as ExpenseCategory);
    const resolvedTitle = expData.title && expData.title.trim() ? expData.title.trim() : fallbackTitle;

    const newExpense: Expense = {
      id: expId,
      tripId: trip.id || CONFIRMED_TRIP_ID,
      dayId: expData.dayId || undefined,
      date: expData.date.trim(),
      title: resolvedTitle,
      amount: Math.round(amount * 100) / 100,
      category: expData.category || 'Transport',
      paymentMethod: expData.paymentMethod || 'Cash',
      destination: expData.destination?.trim() || undefined,
      notes: expData.notes?.trim() || undefined,
      isCashInflow: Boolean(expData.isCashInflow),
      createdAt: expData.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    await db.expenses.put(newExpense);
    await queueOfflineChange('expenses', isNew ? 'insert' : 'update', expId, newExpense);
    setExpenses(prev => {
      const idx = prev.findIndex(e => e.id === expId);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = newExpense;
        return copy.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
      }
      return [newExpense, ...prev].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    });
    await refreshLocalData(trip.id || CONFIRMED_TRIP_ID);
    showToast(isNew ? 'Expense logged' : 'Expense updated');
    pushLocalChangeToServer(trip.id || CONFIRMED_TRIP_ID, 'expenses', isNew ? 'create' : 'update', newExpense);
    triggerImmediateCloudSync();
  };

  const handleDeleteExpense = async (expenseId: string) => {
    const existing = await db.expenses.get(expenseId);
    if (existing && existing.tripId !== trip.id) {
      showToast('Unauthorized: cannot delete expense from another trip');
      return;
    }
    await db.expenses.delete(expenseId);
    await queueOfflineChange('expenses', 'delete', expenseId, { id: expenseId });
    setExpenses(prev => prev.filter(e => e.id !== expenseId));
    await refreshLocalData(trip.id || CONFIRMED_TRIP_ID);
    showToast('Expense removed');
    pushLocalChangeToServer(trip.id || CONFIRMED_TRIP_ID, 'expenses', 'delete', expenseId);
    triggerImmediateCloudSync();
  };

  const handleSaveTicket = async (docData: Partial<BookingDocument>, fileBlob?: string) => {
    if (!docData.title || !docData.title.trim()) {
      showToast('Document title is required');
      throw new Error('Document title is required');
    }

    const isNew = !docData.id;
    const docId = docData.id || generateUUID();

    // Verify trip ownership when editing an existing document
    if (!isNew) {
      const existing = await db.documents.get(docId);
      if (existing && existing.tripId !== trip.id) {
        showToast('Unauthorized: cannot edit document from another trip');
        throw new Error('Unauthorized: cannot edit document from another trip');
      }
    }

    const newDoc: BookingDocument = {
      id: docId,
      tripId: trip.id,
      dayId: docData.dayId || undefined,
      title: docData.title.trim(),
      docType: docData.docType || 'Train Ticket',
      fileName: docData.fileName || `${docData.title.trim().replace(/\s+/g, '_')}.pdf`,
      fileSize: docData.fileSize,
      fileType: docData.fileType,
      storagePath: docData.storagePath || `${trip.id}/${docId}`,
      blobData: fileBlob || docData.blobData || docData.pdfBlob || docData.imageBlob,
      pdfBlob: docData.pdfBlob || (docData.fileType?.includes('pdf') || docData.fileName?.toLowerCase().endsWith('.pdf') ? (fileBlob || docData.blobData) : undefined),
      pdfUrl: docData.pdfUrl,
      pdfFileName: docData.pdfFileName || (docData.fileName?.toLowerCase().endsWith('.pdf') ? docData.fileName : undefined),
      pdfFileSize: docData.pdfFileSize || (docData.fileName?.toLowerCase().endsWith('.pdf') ? docData.fileSize : undefined),
      imageBlob: docData.imageBlob || (docData.fileType?.includes('image') || docData.fileName?.match(/\.(jpe?g|png|webp|gif|svg)$/i) ? (fileBlob || docData.blobData) : undefined),
      imageUrl: docData.imageUrl,
      imageFileName: docData.imageFileName || (docData.fileName?.match(/\.(jpe?g|png|webp|gif|svg)$/i) ? docData.fileName : undefined),
      imageFileSize: docData.imageFileSize || (docData.fileName?.match(/\.(jpe?g|png|webp|gif|svg)$/i) ? docData.fileSize : undefined),
      offlineCached: Boolean(fileBlob || docData.blobData || docData.pdfBlob || docData.imageBlob || docData.offlineCached),
      travelDate: docData.travelDate?.trim() || undefined,
      pnr: docData.pnr?.trim() || undefined,
      bookingRef: docData.bookingRef?.trim() || docData.pnr?.trim() || undefined,
      notes: docData.notes?.trim() || undefined,
      status: docData.status || 'Confirmed',
      trainName: docData.trainName,
      trainNumber: docData.trainNumber,
      serviceNumber: docData.serviceNumber || docData.trainNumber,
      departureTime: docData.departureTime,
      arrivalTime: docData.arrivalTime,
      duration: docData.duration,
      fromStationCode: docData.fromStationCode,
      toStationCode: docData.toStationCode,
      fromCity: docData.fromCity,
      toCity: docData.toCity,
      classType: docData.classType,
      coachSeat: docData.coachSeat,
      berthType: docData.berthType,
      platform: docData.platform,
      passengers: docData.passengers,
      hotelAddress: docData.hotelAddress,
      contactPhone: docData.contactPhone,
      roomType: docData.roomType,
      totalAmount: docData.totalAmount,
      createdAt: docData.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    await db.documents.put(newDoc);
    await queueOfflineChange('documents', isNew ? 'insert' : 'update', docId, newDoc);

    // Auto-sync ticket expense to budget ledger
    try {
      const allExpenses = await db.expenses.toArray();
      const expenseAction = syncTicketExpense(newDoc, trip.id || CONFIRMED_TRIP_ID, allExpenses);
      if (expenseAction) {
        if (expenseAction.action === 'insert') {
          await db.expenses.put(expenseAction.expense);
          await queueOfflineChange('expenses', 'insert', expenseAction.expense.id, expenseAction.expense);
          setExpenses(prev => [expenseAction.expense, ...prev.filter(e => e.id !== expenseAction.expense.id)]);
          pushLocalChangeToServer(trip.id || CONFIRMED_TRIP_ID, 'expenses', 'create', expenseAction.expense);
        } else if (expenseAction.action === 'update') {
          await db.expenses.put(expenseAction.expense);
          await queueOfflineChange('expenses', 'update', expenseAction.expense.id, expenseAction.expense);
          setExpenses(prev => prev.map(e => e.id === expenseAction.expense.id ? expenseAction.expense : e));
          pushLocalChangeToServer(trip.id || CONFIRMED_TRIP_ID, 'expenses', 'update', expenseAction.expense);
        } else if (expenseAction.action === 'delete') {
          await db.expenses.delete(expenseAction.expenseId);
          await queueOfflineChange('expenses', 'delete', expenseAction.expenseId, { id: expenseAction.expenseId });
          setExpenses(prev => prev.filter(e => e.id !== expenseAction.expenseId));
          pushLocalChangeToServer(trip.id || CONFIRMED_TRIP_ID, 'expenses', 'delete', expenseAction.expenseId);
        }
      }
    } catch (err) {
      console.warn('Auto-expense sync for ticket failed:', err);
    }

    await refreshLocalData(trip.id);
    showToast(isNew ? 'Document saved in vault' : 'Document updated');
    pushLocalChangeToServer(trip.id, 'documents', isNew ? 'create' : 'update', newDoc);
    triggerImmediateCloudSync();
  };

  const handleDeleteTicket = async (docId: string) => {
    const existing = await db.documents.get(docId);
    if (existing && existing.tripId !== trip.id) {
      showToast('Unauthorized: cannot delete document from another trip');
      return;
    }
    await db.documents.delete(docId);
    await queueOfflineChange('documents', 'delete', docId, { id: docId });

    // Auto-delete linked expense
    try {
      const allExpenses = await db.expenses.toArray();
      const linkedExpenseId = deleteTicketExpense(docId, allExpenses);
      if (linkedExpenseId) {
        await db.expenses.delete(linkedExpenseId);
        await queueOfflineChange('expenses', 'delete', linkedExpenseId, { id: linkedExpenseId });
        setExpenses(prev => prev.filter(e => e.id !== linkedExpenseId));
        pushLocalChangeToServer(trip.id || CONFIRMED_TRIP_ID, 'expenses', 'delete', linkedExpenseId);
      }
    } catch (err) {
      console.warn('Auto-delete linked expense for ticket failed:', err);
    }

    await refreshLocalData(trip.id);
    showToast('Document removed');
    pushLocalChangeToServer(trip.id, 'documents', 'delete', docId);
    triggerImmediateCloudSync();
  };

  const handleToggleDayTask = async (dayIndex: number, taskId: string, isDone: boolean) => {
    const updatedDays = [...days];
    const day = updatedDays[dayIndex];
    if (!day) return;

    const task = day.tasks.find(t => t.id === taskId);
    if (!task) return;

    const now = new Date().toISOString();
    task.isCompleted = isDone;
    task.updatedAt = now;

    await db.itineraryItems.put(task);
    await queueOfflineChange('itineraryItems', 'update', task.id, task);
    pushLocalChangeToServer(trip.id, 'itineraryItems', 'update', task).catch(() => { });

    // Automatically mark the day completed when all tasks in the day are completed
    if (day.tasks.length > 0) {
      const allTasksDone = day.tasks.every(t => t.isCompleted);
      const nextDayStatus = allTasksDone ? 'Completed' : 'Planned';
      if (day.status !== nextDayStatus) {
        day.status = nextDayStatus as any;
        day.updatedAt = now;
        const { tasks: _tasks, ...dayMeta } = day;
        await db.itineraryDays.put(dayMeta as ItineraryDay);
        await queueOfflineChange('itineraryDays', 'update', day.id, dayMeta);
        pushLocalChangeToServer(trip.id, 'itineraryDays', 'update', dayMeta).catch(() => { });

        if (typeof window !== 'undefined') {
          try {
            const key = `yatra_completed_days_${trip.id}`;
            const raw = localStorage.getItem(key);
            const set = new Set<string>(raw ? JSON.parse(raw) : []);
            if (allTasksDone) set.add(day.id);
            else set.delete(day.id);
            localStorage.setItem(key, JSON.stringify(Array.from(set)));
          } catch { }
        }
      }
    }

    setDays(updatedDays);
    setPendingSyncCount(prev => prev + 1);

    // If all days are now completed, automatically update trip status to completed (100%)
    if (updatedDays.length > 0 && updatedDays.every(d => d.status === 'Completed') && trip.status !== 'completed') {
      try {
        const updatedTrip = await updateTripStatus(trip.id, 'completed');
        setTrip(updatedTrip);
        setAllTrips(prev => prev.map(t => (t.id === trip.id ? updatedTrip : t)));
        pushLocalChangeToServer(trip.id, 'trip', 'update', updatedTrip).catch(() => { });
        showToast('All days completed! Trip marked as Completed (100%)');
      } catch { }
    }

    triggerImmediateCloudSync();
  };

  const handleSaveDayEdit = async (updatedDay: Partial<ItineraryDay>) => {
    if (!updatedDay.id) return;
    const existing = days.find(d => d.id === updatedDay.id);
    if (!existing) return;

    const { tasks, ...dayMeta } = { ...existing, ...updatedDay, updatedAt: new Date().toISOString() };
    await db.itineraryDays.put(dayMeta as ItineraryDay);
    await queueOfflineChange('itineraryDays', 'update', dayMeta.id, dayMeta);
    pushLocalChangeToServer(trip.id, 'itineraryDays', 'update', dayMeta).catch(() => { });
    await refreshLocalData(trip.id);
    showToast('Day plan updated');
    triggerImmediateCloudSync();
  };

  const handleAddTaskToDay = (dayId: string) => {
    setActivityModalDayId(dayId);
  };

  const handleAddDay = async (dayData: Partial<ItineraryDay>) => {
    const title = (dayData.title || '').trim();
    const date = (dayData.date || '').trim();
    if (!title || !date) {
      showToast('Day title and valid date are required');
      return;
    }

    const nextDayNum = days.length + 1;
    const newDay: ItineraryDay = {
      id: generateUUID(),
      tripId: trip.id,
      dayNumber: dayData.dayNumber || nextDayNum,
      date,
      title,
      subtitle: dayData.subtitle || dayData.location || '',
      themeType: (dayData.themeType || 'Darshan') as any,
      details: dayData.details || '',
      location: dayData.location || dayData.destinationCity || '',
      status: 'Planned',
      tasks: [],
      originCity: dayData.originCity || '',
      destinationCity: dayData.destinationCity || dayData.location || '',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const { tasks: _tasks, ...dayRecord } = newDay;
    await db.itineraryDays.put(dayRecord as ItineraryDay);
    await queueOfflineChange('itineraryDays', 'insert', newDay.id, dayRecord);
    await refreshLocalData(trip.id);
    showToast(`Day ${newDay.dayNumber} added to itinerary`);
  };

  const handleDeleteDay = async (dayId: string) => {
    const targetDay = days.find(d => d.id === dayId);
    if (!targetDay) return;

    setConfirmDialog({
      isOpen: true,
      title: `Delete Day ${targetDay.dayNumber}?`,
      message: `Are you sure you want to delete "${targetDay.title}" and all its scheduled activities?`,
      confirmLabel: 'Delete Day',
      cancelLabel: 'Keep Day',
      variant: 'danger',
      iconType: 'trash',
      onConfirm: async () => {
        setConfirmDialog(null);
        await db.itineraryItems.where('dayId').equals(dayId).delete();
        await db.itineraryDays.delete(dayId);
        await queueOfflineChange('itineraryDays', 'delete', dayId, { id: dayId });

        // Renumber remaining days sequentially
        const remaining = days
          .filter(d => d.id !== dayId)
          .sort((a, b) => a.dayNumber - b.dayNumber);
        for (let i = 0; i < remaining.length; i++) {
          if (remaining[i].dayNumber !== i + 1) {
            const { tasks: _t, ...meta } = { ...remaining[i], dayNumber: i + 1, updatedAt: new Date().toISOString() };
            await db.itineraryDays.put(meta as ItineraryDay);
            await queueOfflineChange('itineraryDays', 'update', meta.id, meta);
          }
        }
        if (selectedDayIndex >= remaining.length) {
          setSelectedDayIndex(Math.max(0, remaining.length - 1));
        }
        await refreshLocalData(trip.id);
        showToast('Day removed from itinerary');
      },
      onCancel: () => setConfirmDialog(null),
    });
  };

  const handleReorderDays = async (dayId: string, direction: 'up' | 'down') => {
    const sorted = [...days].sort((a, b) => a.dayNumber - b.dayNumber);
    const idx = sorted.findIndex(d => d.id === dayId);
    const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (idx < 0 || swapIdx < 0 || swapIdx >= sorted.length) return;

    const current = sorted[idx];
    const adjacent = sorted[swapIdx];
    const now = new Date().toISOString();

    const { tasks: _t1, ...meta1 } = { ...current, dayNumber: adjacent.dayNumber, updatedAt: now };
    const { tasks: _t2, ...meta2 } = { ...adjacent, dayNumber: current.dayNumber, updatedAt: now };

    await db.itineraryDays.put(meta1 as ItineraryDay);
    await db.itineraryDays.put(meta2 as ItineraryDay);
    await queueOfflineChange('itineraryDays', 'update', meta1.id, meta1);
    await queueOfflineChange('itineraryDays', 'update', meta2.id, meta2);
    await refreshLocalData(trip.id);
    showToast('Day order updated');
  };

  const handleReorderActivities = async (dayId: string, activityId: string, direction: 'up' | 'down') => {
    const day = days.find(d => d.id === dayId);
    if (!day || !day.tasks) return;
    const sorted = [...day.tasks].sort((a, b) => (a.sortOrder ?? 999) - (b.sortOrder ?? 999));
    const idx = sorted.findIndex(t => t.id === activityId);
    const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (idx < 0 || swapIdx < 0 || swapIdx >= sorted.length) return;

    const now = new Date().toISOString();
    const reordered = [...sorted];
    const [moved] = reordered.splice(idx, 1);
    reordered.splice(swapIdx, 0, moved);

    for (let i = 0; i < reordered.length; i++) {
      const updatedItem: ItineraryItem = { ...reordered[i], sortOrder: i + 1, updatedAt: now };
      await db.itineraryItems.put(updatedItem);
      await queueOfflineChange('itineraryItems', 'update', updatedItem.id, updatedItem);
    }
    await refreshLocalData(trip.id);
  };

  const handleSaveActivity = async (
    arg1: string | Partial<ItineraryItem>,
    arg2?: string,
    arg3?: string
  ) => {
    let actData: Partial<ItineraryItem> = {};
    if (typeof arg1 === 'object') {
      actData = arg1;
    } else {
      actData = {
        title: arg1,
        itemType: (arg2 || 'Darshan') as any,
        timeEstimate: arg3,
        dayId: activityModalDayId || undefined,
      };
    }

    const isNew = !actData.id;
    const actId = actData.id || generateUUID();
    const dayId = actData.dayId || activityModalDayId || days[selectedDayIndex]?.id || '';

    const item: ItineraryItem = {
      id: actId,
      tripId: trip.id,
      dayId,
      title: (actData.title || '').trim(),
      itemType: (actData.itemType || 'Darshan') as any,
      timeEstimate: actData.timeEstimate || actData.startTime || '12:00 PM',
      startTime: actData.startTime,
      endTime: actData.endTime,
      location: actData.location,
      notes: actData.notes,
      isCompleted: Boolean(actData.isCompleted),
      needsVerification: false,
      sortOrder: actData.sortOrder || 10,
      createdAt: actData.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    await db.itineraryItems.put(item);
    await queueOfflineChange('itineraryItems', isNew ? 'insert' : 'update', actId, item);
    await refreshLocalData(trip.id);
    showToast(isNew ? 'Activity added' : 'Activity updated');
    triggerImmediateCloudSync();
  };

  const handleDeleteActivity = async (activityId: string) => {
    setConfirmDialog({
      isOpen: true,
      title: 'Delete Activity?',
      message: 'Are you sure you want to delete this activity from your pilgrimage itinerary?',
      confirmLabel: 'Delete Activity',
      cancelLabel: 'Keep Activity',
      variant: 'danger',
      iconType: 'trash',
      onConfirm: async () => {
        setConfirmDialog(null);
        await db.itineraryItems.delete(activityId);
        await queueOfflineChange('itineraryItems', 'delete', activityId, { id: activityId });
        await refreshLocalData(trip.id);
        showToast('Activity removed');
        triggerImmediateCloudSync();
      },
      onCancel: () => setConfirmDialog(null),
    });
  };

  const handleToggleChecklistItem = async (id: string, isDone: boolean) => {
    try {
      await db.checklists.update(id, { isCompleted: isDone, updatedAt: new Date().toISOString() });
      const item = await db.checklists.get(id);
      if (item) {
        await queueOfflineChange('checklists', 'update', id, item);
        setChecklists(prev => prev.map(c => (c.id === id ? { ...c, isCompleted: isDone } : c)));
        setPendingSyncCount(p => p + 1);
        pushLocalChangeToServer(trip.id, 'checklists', 'update', { ...item, isCompleted: isDone });
        triggerImmediateCloudSync();
      }
    } catch (err: any) {
      console.error('Failed to toggle checklist item:', err);
      showToast(`Error updating task: ${err.message || 'Storage error'}`);
      throw err;
    }
  };

  const handleAddChecklistItem = async (arg: any) => {
    let category: ChecklistCategory = 'Documents';
    let title = '';
    let description = '';
    let checklistGroup: any = undefined;
    let priority: 'Low' | 'Medium' | 'High' = 'Medium';
    let dueDate: string | undefined = undefined;
    let reminder: string | undefined = undefined;
    let dayId: string | undefined = undefined;

    if (typeof arg === 'string') {
      category = (arg as ChecklistCategory) || 'Documents';
      title = prompt(`Add item for ${category}:`) || '';
    } else if (arg && typeof arg === 'object') {
      category = (arg.category as ChecklistCategory) || 'Documents';
      title = arg.title || '';
      description = arg.description || '';
      checklistGroup = arg.checklistGroup;
      priority = arg.priority || 'Medium';
      dueDate = arg.dueDate;
      reminder = arg.reminder;
      dayId = arg.dayId;
    }
    if (!title || !title.trim()) return;

    try {
      const newItem: ChecklistItem = {
        id: generateUUID(),
        tripId: trip.id,
        category,
        checklistGroup,
        title: title.trim(),
        description: description ? description.trim() : undefined,
        priority,
        dueDate,
        reminder,
        dayId,
        isCompleted: false,
        sortOrder: checklists.length + 1,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      await db.checklists.put(newItem);
      await queueOfflineChange('checklists', 'insert', newItem.id, newItem);
      await refreshLocalData(trip.id);
      setPendingSyncCount(p => p + 1);
      showToast('Checklist item added');
      pushLocalChangeToServer(trip.id, 'checklists', 'create', newItem);
      triggerImmediateCloudSync();
    } catch (err: any) {
      console.error('Failed to add checklist item:', err);
      showToast(`Error adding checklist item: ${err.message || 'Storage error'}`);
      throw err;
    }
  };

  const handleEditChecklistItem = async (item: ChecklistItem) => {
    if (item.tripId && item.tripId !== trip.id) {
      console.warn('Trip mismatch on edit checklist item');
      showToast('Error: Cannot modify checklist item from another trip');
      return;
    }
    try {
      const updated: ChecklistItem = {
        ...item,
        updatedAt: new Date().toISOString(),
      };
      await db.checklists.put(updated);
      await queueOfflineChange('checklists', 'update', updated.id, updated);
      setChecklists(prev => prev.map(c => (c.id === updated.id ? updated : c)));
      setPendingSyncCount(p => p + 1);
      showToast('Checklist item updated');
      pushLocalChangeToServer(trip.id, 'checklists', 'update', updated);
      triggerImmediateCloudSync();
    } catch (err: any) {
      console.error('Failed to update checklist item:', err);
      showToast(`Error updating checklist item: ${err.message || 'Storage error'}`);
      throw err;
    }
  };

  const handleDeleteChecklistItem = async (id: string) => {
    try {
      await db.checklists.delete(id);
      await queueOfflineChange('checklists', 'delete', id, { id });
      setChecklists(prev => prev.filter(c => c.id !== id));
      setPendingSyncCount(p => p + 1);
      showToast('Item deleted');
      pushLocalChangeToServer(trip.id, 'checklists', 'delete', id);
      triggerImmediateCloudSync();
    } catch (err: any) {
      console.error('Failed to delete checklist item:', err);
      showToast(`Error deleting item: ${err.message || 'Storage error'}`);
      throw err;
    }
  };

  const handleSaveDocument = async (docData: Partial<BookingDocument>) => {
    await handleSaveTicket(docData, docData.blobData);
  };

  const handleSaveTransport = async (legData: Partial<TransportLeg>) => {
    if (!legData.fromLocation?.trim() || !legData.toLocation?.trim()) {
      showToast('Origin and destination are required');
      throw new Error('Origin and destination are required');
    }

    const isNew = !legData.id;
    const legId = legData.id || generateUUID();

    if (!isNew) {
      const existing = await db.transportLegs.get(legId);
      if (existing && existing.tripId !== trip.id && existing.tripId !== CONFIRMED_TRIP_ID && trip.id !== CONFIRMED_TRIP_ID) {
        showToast('Unauthorized: cannot edit journey from another trip');
        throw new Error('Unauthorized: cannot edit journey from another trip');
      }
    }

    // Determine status: respect user selection directly without artificial overrides (Task 8)
    const resolvedStatus: TransportLeg['status'] =
      legData.status || (legData.bookingRef || legData.pnr ? 'Booked' : 'Needs verification');

    const newLeg: TransportLeg = {
      id: legId,
      tripId: trip.id || CONFIRMED_TRIP_ID,
      dayId: legData.dayId || undefined,
      fromLocation: legData.fromLocation.trim(),
      toLocation: legData.toLocation.trim(),
      mode: legData.mode || 'Train',
      serviceNumber: legData.serviceNumber?.trim() || undefined,
      departureTime: legData.departureTime?.trim() || undefined,
      arrivalTime: legData.arrivalTime?.trim() || undefined,
      date: legData.date?.trim() || undefined,
      status: resolvedStatus,
      needsVerification: resolvedStatus === 'Needs verification',
      bookingRef: legData.bookingRef?.trim() || undefined,
      pnr: legData.pnr?.trim() || undefined,
      trainName: legData.trainName?.trim() || undefined,
      busType: legData.busType?.trim() || undefined,
      classType: legData.classType?.trim() || undefined,
      coachSeat: legData.coachSeat?.trim() || undefined,
      platformFrom: legData.platformFrom?.trim() || undefined,
      platformTo: legData.platformTo?.trim() || undefined,
      chartStatus: legData.chartStatus?.trim() || undefined,
      fare: typeof legData.fare === 'number' ? legData.fare : undefined,
      duration: legData.duration?.trim() || undefined,
      stops: typeof legData.stops === 'number' ? legData.stops : undefined,
      driverName: legData.driverName?.trim() || undefined,
      driverPhone: legData.driverPhone?.trim() || undefined,
      provider: legData.provider?.trim() || undefined,
      peopleCount: typeof legData.peopleCount === 'number' ? legData.peopleCount : undefined,
      pickupPoint: legData.pickupPoint?.trim() || undefined,
      dropPoint: legData.dropPoint?.trim() || undefined,
      notes: legData.notes?.trim() || undefined,
      createdAt: legData.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    // Optimistically update React state immediately (Task 7)
    await unrecordDeletedTransport(legId);
    setTransportLegs(prev => {
      const idx = prev.findIndex(l => l.id === legId);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = newLeg;
        return copy;
      }
      return [newLeg, ...prev];
    });

    await db.transportLegs.put(newLeg);
    await queueOfflineChange('transportLegs', isNew ? 'insert' : 'update', legId, newLeg);

    // Auto-sync transport expense to budget ledger
    try {
      const allExpenses = await db.expenses.toArray();
      const expenseAction = syncTransportExpense(newLeg, trip.id || CONFIRMED_TRIP_ID, allExpenses);
      if (expenseAction) {
        if (expenseAction.action === 'insert') {
          await db.expenses.put(expenseAction.expense);
          await queueOfflineChange('expenses', 'insert', expenseAction.expense.id, expenseAction.expense);
          setExpenses(prev => [expenseAction.expense, ...prev.filter(e => e.id !== expenseAction.expense.id)]);
          pushLocalChangeToServer(trip.id || CONFIRMED_TRIP_ID, 'expenses', 'create', expenseAction.expense);
        } else if (expenseAction.action === 'update') {
          await db.expenses.put(expenseAction.expense);
          await queueOfflineChange('expenses', 'update', expenseAction.expense.id, expenseAction.expense);
          setExpenses(prev => prev.map(e => e.id === expenseAction.expense.id ? expenseAction.expense : e));
          pushLocalChangeToServer(trip.id || CONFIRMED_TRIP_ID, 'expenses', 'update', expenseAction.expense);
        } else if (expenseAction.action === 'delete') {
          await db.expenses.delete(expenseAction.expenseId);
          await queueOfflineChange('expenses', 'delete', expenseAction.expenseId, { id: expenseAction.expenseId });
          setExpenses(prev => prev.filter(e => e.id !== expenseAction.expenseId));
          pushLocalChangeToServer(trip.id || CONFIRMED_TRIP_ID, 'expenses', 'delete', expenseAction.expenseId);
        }
      }
    } catch (err) {
      console.warn('Auto-expense sync for transport failed:', err);
    }

    await refreshLocalData(trip.id);
    showToast(isNew ? 'Journey added' : 'Journey updated');
    pushLocalChangeToServer(trip.id, 'transportLegs', isNew ? 'create' : 'update', newLeg);
    triggerImmediateCloudSync();
  };

  const handleDeleteTransport = async (legId: string) => {
    // Record deletion in metadata so it is permanent across refreshes and syncs
    await recordDeletedTransport(legId);
    // Optimistically update React state immediately
    setTransportLegs(prev => prev.filter(l => l.id !== legId));
    await db.transportLegs.delete(legId);
    await queueOfflineChange('transportLegs', 'delete', legId, { id: legId });

    // Auto-delete linked expense
    try {
      const allExpenses = await db.expenses.toArray();
      const linkedExpenseId = deleteTransportExpense(legId, allExpenses);
      if (linkedExpenseId) {
        await db.expenses.delete(linkedExpenseId);
        await queueOfflineChange('expenses', 'delete', linkedExpenseId, { id: linkedExpenseId });
        setExpenses(prev => prev.filter(e => e.id !== linkedExpenseId));
        pushLocalChangeToServer(trip.id || CONFIRMED_TRIP_ID, 'expenses', 'delete', linkedExpenseId);
      }
    } catch (err) {
      console.warn('Auto-delete linked expense for transport failed:', err);
    }

    await refreshLocalData(trip.id);
    showToast('Journey removed');
    pushLocalChangeToServer(trip.id, 'transportLegs', 'delete', legId);
    triggerImmediateCloudSync();
  };

  const handleAddStay = () => {
    setStayModalState({ isOpen: true, stay: null });
  };

  const handleEditStay = (stay: AccommodationStay) => {
    setStayModalState({ isOpen: true, stay });
  };

  const handleSaveStay = async (stayData: Partial<AccommodationStay>) => {
    if (!stayData.name?.trim()) {
      showToast('Accommodation name is required');
      return;
    }
    const isNew = !stayData.id;
    const stayId = stayData.id || generateUUID();

    let existing: AccommodationStay | undefined;
    if (!isNew) {
      existing = await db.accommodations.get(stayId);
      if (existing && existing.tripId !== trip.id && existing.tripId !== CONFIRMED_TRIP_ID && trip.id !== CONFIRMED_TRIP_ID) {
        showToast('Unauthorized: cannot modify accommodation from another trip');
        return;
      }
      if (!existing) {
        existing = accommodations.find(s => s.id === stayId);
      }
    }

    // Determine status: respect user's explicit selection directly without resetting to 'Needs research' (Task 9)
    const resolvedStatus =
      stayData.bookingStatus !== undefined && stayData.bookingStatus !== null && String(stayData.bookingStatus).trim() !== ''
        ? (stayData.bookingStatus as AccommodationBookingStatus)
        : stayData.status !== undefined && stayData.status !== null && String(stayData.status).trim() !== ''
          ? (stayData.status as AccommodationBookingStatus)
          : existing?.bookingStatus || 'Needs research';

    const newStay: AccommodationStay = {
      ...(existing || {}),
      ...stayData,
      id: stayId,
      tripId: trip.id || CONFIRMED_TRIP_ID,
      dayId: stayData.dayId !== undefined ? stayData.dayId : existing?.dayId,
      name: stayData.name.trim(),
      stayType: stayData.stayType || existing?.stayType || 'Dharamshala',
      city: (stayData.city || existing?.city || '').trim(),
      checkinDate: stayData.checkinDate || existing?.checkinDate,
      checkoutDate: stayData.checkoutDate || existing?.checkoutDate,
      checkInTime: stayData.checkInTime || existing?.checkInTime,
      checkOutTime: stayData.checkOutTime || existing?.checkOutTime,
      estimatedCost: Number(stayData.estimatedCost !== undefined ? stayData.estimatedCost : (stayData.totalAmount !== undefined ? stayData.totalAmount : (existing?.estimatedCost || 0))),
      totalAmount: Number(stayData.totalAmount !== undefined ? stayData.totalAmount : (stayData.estimatedCost !== undefined ? stayData.estimatedCost : (existing?.totalAmount || 0))),
      advancePaid: Number(stayData.advancePaid !== undefined ? stayData.advancePaid : (existing?.advancePaid || 0)),
      balanceDue: Number(stayData.balanceDue !== undefined ? stayData.balanceDue : (existing?.balanceDue || 0)),
      capacityPersons: Number(stayData.capacityPersons || existing?.capacityPersons || 1), // Solo traveller default
      nightsCount: Number(stayData.nightsCount !== undefined ? stayData.nightsCount : (existing?.nightsCount || 1)),
      bookingStatus: resolvedStatus,
      status: resolvedStatus,
      bookingId: stayData.bookingId !== undefined ? stayData.bookingId : existing?.bookingId,
      bookingReference: stayData.bookingReference !== undefined ? stayData.bookingReference : existing?.bookingReference,
      bookingDate: stayData.bookingDate || existing?.bookingDate,
      bookedFrom: stayData.bookedFrom || existing?.bookedFrom,
      paymentMethod: stayData.paymentMethod || existing?.paymentMethod || 'UPI',
      cancellationPolicy: stayData.cancellationPolicy || existing?.cancellationPolicy,
      address: stayData.address !== undefined ? stayData.address : existing?.address,
      contactPhone: stayData.contactPhone !== undefined ? stayData.contactPhone : existing?.contactPhone,
      imageUrl: stayData.imageUrl || existing?.imageUrl || '/images/shirdi-dharamshala.jpg',
      imageBlob: (stayData as any).imageBlob !== undefined ? (stayData as any).imageBlob : (existing as any)?.imageBlob,
      imageFileName: (stayData as any).imageFileName !== undefined ? (stayData as any).imageFileName : (existing as any)?.imageFileName,
      imageFileSize: (stayData as any).imageFileSize !== undefined ? (stayData as any).imageFileSize : (existing as any)?.imageFileSize,
      pdfBlob: (stayData as any).pdfBlob !== undefined ? (stayData as any).pdfBlob : (existing as any)?.pdfBlob,
      pdfUrl: (stayData as any).pdfUrl !== undefined ? (stayData as any).pdfUrl : (existing as any)?.pdfUrl,
      pdfFileName: (stayData as any).pdfFileName !== undefined ? (stayData as any).pdfFileName : (existing as any)?.pdfFileName,
      pdfFileSize: (stayData as any).pdfFileSize !== undefined ? (stayData as any).pdfFileSize : (existing as any)?.pdfFileSize,
      galleryUrls: stayData.galleryUrls || existing?.galleryUrls,
      distanceFromTemple: stayData.distanceFromTemple || existing?.distanceFromTemple,
      pricePerPerson: stayData.pricePerPerson !== undefined ? stayData.pricePerPerson : existing?.pricePerPerson,
      rating: stayData.rating !== undefined ? stayData.rating : existing?.rating,
      notes: stayData.notes !== undefined ? stayData.notes : existing?.notes,
      documentUrl: stayData.documentUrl !== undefined ? stayData.documentUrl : (stayData as any).pdfBlob || existing?.documentUrl,
      documentName: stayData.documentName !== undefined ? stayData.documentName : (stayData as any).pdfFileName || existing?.documentName,
      documentType: stayData.documentType !== undefined ? stayData.documentType : existing?.documentType,
      documentSize: stayData.documentSize !== undefined ? stayData.documentSize : (stayData as any).pdfFileSize || existing?.documentSize,
      attachedDocuments: stayData.attachedDocuments !== undefined ? stayData.attachedDocuments : existing?.attachedDocuments,
      createdAt: existing?.createdAt || stayData.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    await db.accommodations.put(newStay);
    await queueOfflineChange('accommodations', isNew ? 'insert' : 'update', stayId, newStay);

    // Auto-sync stay expense to budget ledger
    try {
      const allExpenses = await db.expenses.toArray();
      const expenseAction = syncStayExpense(newStay, trip.id || CONFIRMED_TRIP_ID, allExpenses);
      if (expenseAction) {
        if (expenseAction.action === 'insert') {
          await db.expenses.put(expenseAction.expense);
          await queueOfflineChange('expenses', 'insert', expenseAction.expense.id, expenseAction.expense);
          setExpenses(prev => [expenseAction.expense, ...prev.filter(e => e.id !== expenseAction.expense.id)]);
          pushLocalChangeToServer(trip.id || CONFIRMED_TRIP_ID, 'expenses', 'create', expenseAction.expense);
        } else if (expenseAction.action === 'update') {
          await db.expenses.put(expenseAction.expense);
          await queueOfflineChange('expenses', 'update', expenseAction.expense.id, expenseAction.expense);
          setExpenses(prev => prev.map(e => e.id === expenseAction.expense.id ? expenseAction.expense : e));
          pushLocalChangeToServer(trip.id || CONFIRMED_TRIP_ID, 'expenses', 'update', expenseAction.expense);
        } else if (expenseAction.action === 'delete') {
          await db.expenses.delete(expenseAction.expenseId);
          await queueOfflineChange('expenses', 'delete', expenseAction.expenseId, { id: expenseAction.expenseId });
          setExpenses(prev => prev.filter(e => e.id !== expenseAction.expenseId));
          pushLocalChangeToServer(trip.id || CONFIRMED_TRIP_ID, 'expenses', 'delete', expenseAction.expenseId);
        }
      }
    } catch (err) {
      console.warn('Auto-expense sync for stay failed:', err);
    }

    // Optimistically update React state immediately
    await unrecordDeletedStay(stayId);
    setAccommodations(prev => {
      const idx = prev.findIndex(s => s.id === stayId);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = newStay;
        return copy;
      }
      return [newStay, ...prev];
    });

    setStayModalState({ isOpen: false, stay: null });
    await refreshLocalData(trip.id);
    showToast(isNew ? 'Accommodation planned' : 'Accommodation updated');
    pushLocalChangeToServer(trip.id, 'accommodations', isNew ? 'create' : 'update', newStay);
    triggerImmediateCloudSync();
  };

  const handleDeleteStay = async (stayId: string) => {
    const existing = await db.accommodations.get(stayId);
    if (existing && existing.tripId !== trip.id) {
      showToast('Unauthorized: cannot remove accommodation from another trip');
      return;
    }
    // Record deletion in metadata so it is permanent across refreshes and syncs
    await recordDeletedStay(stayId);
    // Optimistically update React state immediately
    setAccommodations(prev => prev.filter(s => s.id !== stayId));
    await db.accommodations.delete(stayId);
    await queueOfflineChange('accommodations', 'delete', stayId, { id: stayId });

    // Auto-delete linked expense
    try {
      const allExpenses = await db.expenses.toArray();
      const linkedExpenseId = deleteStayExpense(stayId, allExpenses);
      if (linkedExpenseId) {
        await db.expenses.delete(linkedExpenseId);
        await queueOfflineChange('expenses', 'delete', linkedExpenseId, { id: linkedExpenseId });
        setExpenses(prev => prev.filter(e => e.id !== linkedExpenseId));
        pushLocalChangeToServer(trip.id || CONFIRMED_TRIP_ID, 'expenses', 'delete', linkedExpenseId);
      }
    } catch (err) {
      console.warn('Auto-delete linked expense for stay failed:', err);
    }

    await refreshLocalData(trip.id);
    showToast('Accommodation removed');
    pushLocalChangeToServer(trip.id, 'accommodations', 'delete', stayId);
    triggerImmediateCloudSync();
  };

  const handleSaveNote = async (noteData: Partial<TripNote>) => {
    try {
      if (noteData.id) {
        const existing = await db.notes.get(noteData.id);
        const updatedNote: TripNote = {
          ...(existing || {}),
          ...noteData,
          id: noteData.id,
          tripId: trip.id,
          title: (noteData.title ?? existing?.title ?? '').trim(),
          content: (noteData.content ?? existing?.content ?? '').trim(),
          category: (noteData.category ?? existing?.category ?? 'General') as NoteCategory,
          dayId: noteData.dayId !== undefined ? (noteData.dayId || existing?.dayId || undefined) : existing?.dayId,
          dayNumber: noteData.dayNumber ?? existing?.dayNumber,
          updatedAt: new Date().toISOString(),
        } as TripNote;
        await db.notes.put(updatedNote);
        setNotes(prev =>
          prev.some(n => n.id === updatedNote.id)
            ? prev.map(n => (n.id === updatedNote.id ? updatedNote : n))
            : [updatedNote, ...prev]
        );
        const queuePayload = { ...updatedNote, mediaDataUrl: undefined, photos: undefined };
        await queueOfflineChange('notes', existing ? 'update' : 'insert', noteData.id, queuePayload);
        setPendingSyncCount(p => p + 1);
        showToast(existing ? 'Note updated' : 'Memory saved');
        pushLocalChangeToServer(trip.id, 'notes', existing ? 'update' : 'create', updatedNote).catch(() => { });
        triggerImmediateCloudSync();
      } else {
        const newNote: TripNote = {
          id: generateUUID(),
          tripId: trip.id,
          dayId: noteData.dayId || undefined,
          title: (noteData.title || '').trim(),
          content: (noteData.content || '').trim(),
          category: (noteData.category || 'General') as NoteCategory,
          noteType: noteData.noteType || 'Daily',
          date: noteData.date || undefined,
          location: noteData.location || undefined,
          tags: noteData.tags || [],
          photos: noteData.photos || [],
          priority: noteData.priority || 'Medium',
          isImportant: noteData.isImportant || false,
          isPinned: noteData.isPinned || false,
          isBookmark: noteData.isBookmark || false,
          mediaType: noteData.mediaType,
          memoryAlbum: noteData.memoryAlbum,
          mediaDataUrl: noteData.mediaDataUrl,
          thumbnailUrl: noteData.thumbnailUrl,
          originalMediaUrl: noteData.originalMediaUrl,
          originalSizeBytes: noteData.originalSizeBytes,
          optimizedSizeBytes: noteData.optimizedSizeBytes,
          compressionQuality: noteData.compressionQuality,
          albumName: noteData.albumName,
          isFavorite: noteData.isFavorite,
          localDeleted: noteData.localDeleted,
          videoDuration: noteData.videoDuration,
          dayNumber: noteData.dayNumber,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
        await db.notes.put(newNote);
        setNotes(prev => [newNote, ...prev]);
        const newQueuePayload = { ...newNote, mediaDataUrl: undefined, photos: undefined };
        await queueOfflineChange('notes', 'insert', newNote.id, newQueuePayload);
        setPendingSyncCount(p => p + 1);
        showToast('Note added');
        pushLocalChangeToServer(trip.id, 'notes', 'create', newNote).catch(() => { });
        triggerImmediateCloudSync();
      }
    } catch (err: any) {
      console.error('Failed to save note locally:', err);
      showToast(`Error saving note: ${err.message || 'Storage error'}`);
      throw err;
    }
  };

  const handleAddNote = async (noteData?: Partial<TripNote>) => {
    if (noteData && noteData.title) {
      await handleSaveNote(noteData);
    } else {
      setNoteModalState({ isOpen: true, note: null });
    }
  };

  const handleEditNote = async (note: TripNote) => {
    await handleSaveNote(note);
  };

  const handleSaveNotesBatch = async (notesData: Partial<TripNote>[]) => {
    if (!notesData || notesData.length === 0) return;
    const now = new Date().toISOString();
    const builtNotes: TripNote[] = notesData.map((n) => ({
      id: n.id || generateUUID(),
      tripId: trip.id,
      dayId: n.dayId || undefined,
      title: (n.title || 'Memory').trim(),
      content: (n.content || '').trim(),
      category: (n.category || 'General') as NoteCategory,
      noteType: n.noteType || 'Experience',
      date: n.date || undefined,
      location: n.location || undefined,
      tags: n.tags || [],
      photos: n.photos || [],
      priority: n.priority || 'Medium',
      isImportant: n.isImportant || false,
      isPinned: n.isPinned || false,
      isBookmark: n.isBookmark || false,
      mediaType: n.mediaType,
      memoryAlbum: n.memoryAlbum,
      mediaDataUrl: n.mediaDataUrl,
      thumbnailUrl: n.thumbnailUrl,
      originalMediaUrl: n.originalMediaUrl,
      originalSizeBytes: n.originalSizeBytes,
      optimizedSizeBytes: n.optimizedSizeBytes,
      compressionQuality: n.compressionQuality,
      albumName: n.albumName,
      isFavorite: n.isFavorite,
      localDeleted: n.localDeleted,
      videoDuration: n.videoDuration,
      dayNumber: n.dayNumber,
      createdAt: n.createdAt || now,
      updatedAt: now,
    }));

    await db.notes.bulkPut(builtNotes);
    const queueRows = builtNotes.map((note) => ({
      id: generateUUID(),
      entity: 'notes',
      action: 'insert' as const,
      recordId: note.id,
      payload: { ...note, mediaDataUrl: undefined, photos: undefined },
      timestamp: now,
      status: 'pending' as const,
    }));
    await db.syncQueue.bulkPut(queueRows);

    const addedIds = new Set(builtNotes.map((n) => n.id));
    setNotes((prev) => [...builtNotes, ...prev.filter((p) => !addedIds.has(p.id))]);
    setPendingSyncCount((p) => p + builtNotes.length);

    for (const note of builtNotes) {
      pushLocalChangeToServer(trip.id, 'notes', 'create', note).catch(() => { });
    }
    triggerImmediateCloudSync();
  };

  const handleDeleteNote = async (noteId: string) => {
    try {
      setNotes(prev => prev.filter(n => n.id !== noteId));
      await db.notes.delete(noteId);
      await db.syncQueue
        .where('recordId')
        .equals(noteId)
        .and(q => q.action !== 'delete')
        .delete()
        .catch(() => { });
      if (typeof window !== 'undefined') {
        try {
          const uid = getActiveUserId();
          const delKey = scopeStorageKey('yatra_deleted_note_ids', uid);
          const raw = localStorage.getItem(delKey);
          const arr: string[] = raw ? JSON.parse(raw) : [];
          if (!arr.includes(noteId)) {
            arr.push(noteId);
            localStorage.setItem(delKey, JSON.stringify(arr.slice(-500)));
          }
        } catch { }
      }
      await queueOfflineChange('notes', 'delete', noteId, { id: noteId });
      setPendingSyncCount(p => p + 1);
      showToast('Memory removed');
      await pushLocalChangeToServer(trip.id, 'notes', 'delete', noteId);
      triggerImmediateCloudSync();
    } catch (err: any) {
      console.error('Failed to delete note:', err);
      showToast(`Error deleting note: ${err.message || 'Storage error'}`);
      throw err;
    }
  };

  // Places Handlers
  const handleSavePlace = async (placeData: Partial<Place>) => {
    if (!placeData.name?.trim() || !placeData.city?.trim()) {
      showToast('Place name and city are required');
      return;
    }
    const isNew = !placeData.id || placeData.id.startsWith('new-');
    if (!isNew) {
      const existing = await db.places.get(placeData.id!);
      if (existing && existing.tripId !== trip.id) {
        showToast('Error: Cannot modify a place belonging to another trip');
        return;
      }
    }
    const id = isNew ? generateUUID() : placeData.id!;

    let dayNumber = placeData.dayNumber;
    if (placeData.dayId && !dayNumber) {
      const matched = days.find(d => d.id === placeData.dayId);
      if (matched) dayNumber = matched.dayNumber;
    }

    const visitStatus =
      placeData.visitStatus ||
      (placeData.isVisited
        ? 'Visited'
        : placeData.needsVerification
          ? 'Needs verification'
          : 'Planned');

    const record: Place = {
      id,
      tripId: trip.id,
      dayId: placeData.dayId,
      dayNumber,
      date: placeData.date,
      name: placeData.name.trim(),
      city: placeData.city.trim(),
      placeType: placeData.placeType || 'Temple',
      visitStatus,
      significance: placeData.significance || '',
      openingHours: placeData.openingHours,
      dressCode: placeData.dressCode,
      darshanType: placeData.darshanType,
      entryFee: placeData.entryFee,
      needsVerification: Boolean(placeData.needsVerification),
      imageUrl: placeData.imageUrl || '/images/temple-hero.jpg',
      isVisited: Boolean(placeData.isVisited || visitStatus === 'Visited'),
      visitedDate: placeData.visitedDate,
      userNotes: placeData.userNotes,
      userRating: placeData.userRating,
      notes: placeData.notes,
      mapUrl: placeData.mapUrl,
      createdAt: placeData.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    await db.places.put(record);
    await queueOfflineChange('places', isNew ? 'insert' : 'update', id, record);
    await refreshLocalData(trip.id);
    showToast(isNew ? 'Place added' : 'Place updated');
    pushLocalChangeToServer(trip.id, 'places', isNew ? 'create' : 'update', record);
    triggerImmediateCloudSync();
  };

  const handleDeletePlace = async (placeId: string) => {
    const existing = await db.places.get(placeId);
    if (existing && existing.tripId !== trip.id) {
      showToast('Error: Cannot delete place belonging to another trip');
      return;
    }
    await db.places.delete(placeId);
    await queueOfflineChange('places', 'delete', placeId, { id: placeId });
    await refreshLocalData(trip.id);
    showToast('Place removed');
    pushLocalChangeToServer(trip.id, 'places', 'delete', placeId);
    triggerImmediateCloudSync();
  };

  // Backup Export & Restore
  const handleExportBackup = async () => {
    const backup = await exportBackupJSON(trip.id);
    const jsonStr = JSON.stringify(backup, null, 2);
    const blob = new Blob([jsonStr], { type: 'application/json' });
    await downloadBlobCrossPlatform(
      blob,
      `yatra-complete-backup-${new Date().toISOString().slice(0, 10)}.json`,
      'application/json'
    );
    showToast('Trip backup exported');
  };

  const handleRestoreBackup = async (file: File) => {
    try {
      const text = await file.text();
      const json = JSON.parse(text);
      setConfirmDialog({
        isOpen: true,
        title: 'Restore Trip Backup?',
        message: 'Restoring will replace existing local data for this trip with the backup file.\nDo you want to proceed?',
        confirmLabel: 'Restore Data',
        cancelLabel: 'Cancel',
        variant: 'warning',
        iconType: 'reset',
        onConfirm: async () => {
          setConfirmDialog(null);
          await restoreBackupJSON(json);
          await refreshLocalData(json.trip.id);
          pushFullLocalStateToServer(json.trip.id);
          showToast('Backup restored successfully!');
        },
        onCancel: () => setConfirmDialog(null),
      });
    } catch (err: any) {
      setAlertDialog({
        isOpen: true,
        title: 'Invalid Backup File',
        message: err.message || 'The selected backup file is malformed or corrupted.',
        variant: 'error',
        onClose: () => setAlertDialog(null),
      });
    }
  };

  const handleResetToSampleData = async () => {
    setConfirmDialog({
      isOpen: true,
      title: 'Reload Pilgrimage Sample?',
      message: 'This will reset your local itinerary days and default checklists to the official 19-day pilgrimage template.',
      confirmLabel: 'Reload Sample',
      cancelLabel: 'Keep Current',
      variant: 'warning',
      iconType: 'reset',
      onConfirm: async () => {
        setConfirmDialog(null);
        const resetTrip = await resetToDefaultData();
        await refreshLocalData(resetTrip.id);
        pushFullLocalStateToServer(resetTrip.id);
        showToast('Sample 19-day pilgrimage itinerary reloaded!');
      },
      onCancel: () => setConfirmDialog(null),
    });
  };

  const handleCleanDataReset = async () => {
    setConfirmDialog({
      isOpen: true,
      title: 'Clean Data Reset',
      message: 'This will permanently remove obsolete and sample trip records from local storage and Supabase cloud.\nYour auth account, database schema, and profile will NOT be touched.\n\nProceed with clean reset?',
      confirmLabel: 'Execute Reset',
      cancelLabel: 'Cancel',
      variant: 'danger',
      iconType: 'trash',
      onConfirm: async () => {
        setConfirmDialog(null);
        try {
          const res = await executeCleanDataReset(trip.id);
          const cleanTrip = await db.trips.toCollection().first();
          if (cleanTrip) {
            setTrip(cleanTrip);
            await refreshLocalData(cleanTrip.id);
            pushFullLocalStateToServer(cleanTrip.id);
          }
          showToast('Clean Data Reset complete! Obsolete records removed.');
        } catch (err: any) {
          setAlertDialog({
            isOpen: true,
            title: 'Clean Reset Error',
            message: err.message || 'An error occurred during clean reset.',
            variant: 'error',
            onClose: () => setAlertDialog(null),
          });
        }
      },
      onCancel: () => setConfirmDialog(null),
    });
  };

  // Cloud Settings & Supabase Auth
  const handleSaveCloudSettings = async (
    url: string,
    key: string,
    email?: string,
    password?: string,
    mode: 'sign_in' | 'sign_up' = 'sign_in'
  ) => {
    localStorage.setItem('yatra_supabase_url', url);
    localStorage.setItem('yatra_supabase_key', key);
    resetSupabaseClientInstance();

    const client = getSupabaseClient(url, key);
    if (!client) throw new Error('Could not initialize Supabase client with the provided URL and Key');

    if (email && password) {
      if (mode === 'sign_up') {
        const signUpRes = await client.auth.signUp({ email, password });
        if (signUpRes.error) throw signUpRes.error;
        if (!signUpRes.data.session && signUpRes.data.user && !signUpRes.data.user.confirmed_at) {
          setCloudUser(signUpRes.data.user);
          setSyncStatus('signed_out');
          setSyncMessage('Account created. Please verify your email before syncing.');
          showToast('Account registered! Check email to confirm registration.');
          return;
        }
        setCloudUser(signUpRes.data.user);
        setSyncStatus('signed_out');
        setSyncMessage('Authenticated. Ready to synchronize.');
        showToast('Account registered & signed in!');
      } else {
        const signInRes = await client.auth.signInWithPassword({ email, password });
        if (signInRes.error) throw signInRes.error;
        setCloudUser(signInRes.data.user);
        setSyncStatus('signed_out');
        setSyncMessage('Authenticated. Ready to synchronize.');
        showToast('Signed in successfully!');
      }
    } else {
      setSyncMessage('Cloud connection parameters configured.');
      showToast('Cloud connection parameters configured.');
    }
  };

  const executeSafeSignOut = async () => {
    setPendingLogoutGuard(null);
    const uidToLogout = cloudUser?.id || getActiveUserId();
    if (uidToLogout) {
      await recordDeviceLogout(uidToLogout).catch(() => { });
    }
    stopRealtimeSync();
    clearSyncMemoryCaches();
    await signOutUser();
    setCloudUser(null);
    cloudUserRef.current = null;
    setSyncStatus('signed_out');
    setSyncMessage('Signed out. Exploring Guest Sample Trips.');
    setCloudRowCounts(null);
    setLastSyncedAt(null);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('yatra_profile_updated'));
      window.dispatchEvent(new Event('yatra_avatar_updated'));
    }
    try {
      await db.meta.delete('supabaseSession');
      if (isCloudConfigured()) {
        loadGuestSampleIntoState(GUEST_SAMPLE_TRIPS[1].id);
      } else {
        const fallbackTripId = await getActiveTripId();
        await refreshLocalData(fallbackTripId, true);
      }
    } catch { }
    showToast('Signed out safely. Switched to Guest Sample Trips.');
  };

  const handleCloudSignOut = async () => {
    try {
      const unsynced = await db.syncQueue.where('status').anyOf(['pending', 'failed']).toArray();
      if (unsynced.length > 0) {
        const failedCount = unsynced.filter((item) => item.status === 'failed').length;
        setPendingLogoutGuard({
          pendingCount: unsynced.length - failedCount,
          failedCount,
        });
        return;
      }
    } catch { }
    await executeSafeSignOut();
  };

  const handleResolveConflict = async (conflict: ConflictItem, choice: 'keep_local' | 'keep_cloud') => {
    await resolveConflict(conflict, choice);
    setConflicts(prev => prev.filter(c => c.id !== conflict.id));
    await refreshLocalData(trip.id);
    showToast('Conflict resolved');
  };

  // Dedicated Full-Screen Views (Page 01 to Page 06)
  if (isPasswordRecoveryOpen) {
    return (
      <div className="min-h-screen bg-[#FAF5EA]">
        <AuthView
          initialMode="recovery"
          onAuthenticated={() => {
            setIsPasswordRecoveryOpen(false);
            setAppScreen('my-trips');
          }}
        />
      </div>
    );
  }

  if (appScreen === 'splash') {
    return (
      <SplashView
        onContinue={() => {
          if (typeof window !== 'undefined') {
            sessionStorage.setItem('yatra_splash_done', 'true');
          }
          setAppScreen('my-trips');
        }}
        autoTransitionSeconds={1}
      />
    );
  }

  if (appScreen === 'my-trips') {
    if (!isInitialHydrated && allTrips.length === 0) {
      return (
        <div className="min-h-screen bg-[#FAF6ED] p-4 sm:p-6 space-y-4">
          <div className="h-12 rounded-2xl bg-[#EFE5D1] animate-pulse" />
          <div className="h-44 rounded-3xl bg-[#EFE5D1] animate-pulse" />
          <div className="h-36 rounded-3xl bg-[#EFE5D1] animate-pulse" />
        </div>
      );
    }
    return (
      <>
        <MyTripsLandingView
          trips={
            !cloudUser && isCloudConfigured()
              ? GUEST_SAMPLE_TRIPS
              : allTrips.filter((t) => !isGuestSampleTripId(t.id))
          }
          isGuestMode={!cloudUser && isCloudConfigured()}
          activeTripId={trip.id}
          onSelectTrip={handleSwitchTrip}
          onOpenCreateTrip={() => {
            clearScrollPosition('app:create-trip');
            setAppScreen('create-trip');
          }}
          onScrollKeyChange={setMyTripsSubKey}
          onOpenTripHistory={() => setAppScreen('trip-history')}
          onOpenProfile={() => setIsProfileOpen(true)}
          onOpenNotifications={() => setIsNotificationsOpen(true)}
          onTripsChanged={async () => {
            const refreshed = await getAllTrips();
            setAllTrips(refreshed);
          }}
          cloudUser={cloudUser}
          onOpenCloudSync={() => setIsSyncInspectorOpen(true)}
          onOpenTripOverview={async (tripId) => {
            await handleSwitchTrip(tripId);
            setAppScreen('trip-overview');
          }}
        />
        <ProfileModal
          isOpen={isProfileOpen}
          initialSection={initialProfileSection}
          onClose={() => {
            setIsProfileOpen(false);
            setInitialProfileSection(undefined);
          }}
          trip={trip}
          cloudUser={cloudUser}
          isCloudConnected={Boolean(cloudUser) || syncStatus === 'synced'}
          syncStatus={syncStatus}
          lastSyncedAt={lastSyncedAt}
          onSync={triggerCloudSyncWithInspector}
          onExportBackup={handleExportBackup}
          onRestoreBackup={handleRestoreBackup}
          onSelectTrip={async (tripId) => {
            await handleSwitchTrip(tripId);
            setAppScreen('trip-overview');
          }}
          onSignOut={handleCloudSignOut}
        />
        <SyncInspectorModal
          isOpen={isSyncInspectorOpen}
          isSyncing={isSyncing}
          syncStatus={syncStatus}
          syncMessage={syncMessage}
          pendingCount={pendingSyncCount}
          lastSyncedAt={lastSyncedAt}
          tableDetails={syncTableDetails}
          pendingItems={syncPendingItems}
          cloudUser={cloudUser}
          onSyncNow={handleHeaderSync}
          onConnectCloud={handleSaveCloudSettings}
          onSignOutCloud={handleCloudSignOut}
          onDeleteQueueItem={handleDeleteQueueItem}
          onClose={() => setIsSyncInspectorOpen(false)}
          localCounts={{
            itineraryDays: days.length,
            transportLegs: transportLegs.length,
            accommodations: accommodations.length,
            documents: documents.length,
            expenses: expenses.length,
            checklistsNotes: checklists.length + notes.length,
          }}
        />
        <NotificationCenterModal
          isOpen={isNotificationsOpen}
          onClose={() => setIsNotificationsOpen(false)}
          userId={cloudUser?.id}
          onNavigate={(dest, tId) => void handleNotificationNavigate(dest, tId)}
          onOpenPreferences={() => {
            setInitialProfileSection('notifications');
            setIsProfileOpen(true);
          }}
        />
      </>
    );
  }

  if (appScreen === 'create-trip') {
    return (
      <CreateTripView
        onBack={() => {
          if (typeof window !== 'undefined') {
            const url = new URL(window.location.href);
            if (url.searchParams.get('nav') === 'plan-trip') {
              url.searchParams.delete('nav');
              window.history.pushState({ nav: 'home' }, '', url.toString());
            }
          }
          setAppScreen('my-trips');
        }}
        onCreateTrip={async (params) => {
          const created = await createCustomTrip(params);
          activeTripIdRef.current = created.id;
          if (typeof window !== 'undefined') {
            const url = new URL(window.location.href);
            if (url.searchParams.get('nav') === 'plan-trip') {
              url.searchParams.delete('nav');
              window.history.replaceState({}, '', url.toString());
            }
          }
          showToast(`Created yatra: ${created.title}`);
          await refreshLocalData(created.id, true);
          pushFullLocalStateToServer(created.id).catch(() => { });
          setAppScreen('trip-overview');
        }}
      />
    );
  }

  if (appScreen === 'trip-overview') {
    return (
      <>
        <TripOverviewView
          trip={trip}
          days={days}
          expenses={expenses}
          onBack={() => setAppScreen('my-trips')}
          onOpenProfile={() => setIsProfileOpen(true)}
          onEnterWorkspace={() => {
            setActiveTab('itinerary');
            setAppScreen('workspace');
          }}
          onOpenQuickAction={(tab, subTab) => {
            setActiveTab(tab);
            if (subTab) setActiveMoreSubTab(subTab);
            setAppScreen('workspace');
          }}
          onUpdateStatus={async (newStatus) => {
            try {
              const updated = await updateTripStatus(trip.id, newStatus);
              setTrip(updated);
              setAllTrips((prev) => prev.map((t) => (t.id === trip.id ? updated : t)));
              pushLocalChangeToServer(trip.id, 'trip', 'update', updated).catch(() => { });
              triggerImmediateCloudSync();
              if (
                newStatus === 'completed' &&
                (typeof localStorage === 'undefined' ||
                  localStorage.getItem('yatra_auto_trip_backup') !== 'false')
              ) {
                createCompletedTripArchive({ tripId: trip.id })
                  .then((arch) => {
                    if (arch.status === 'completed' || arch.status === 'partial') {
                      showToast('Completed-trip ZIP archive saved to Google Drive!');
                    } else if (arch.status === 'failed' && arch.lastError) {
                      showToast(`Trip archive queued (${arch.lastError})`);
                    }
                  })
                  .catch(() => { });
              }
              showToast(
                `Trip progress updated to ${newStatus === 'completed'
                  ? 'Completed (100%)'
                  : newStatus === 'active'
                    ? 'Traveling (65%)'
                    : newStatus === 'preparing'
                      ? 'Prepare (40%)'
                      : 'Planning (25%)'
                }`
              );
            } catch (e: any) {
              showToast('Failed to update trip progress');
            }
          }}
        />
        <ProfileModal
          isOpen={isProfileOpen}
          initialSection={initialProfileSection}
          onClose={() => {
            setIsProfileOpen(false);
            setInitialProfileSection(undefined);
          }}
          trip={trip}
          cloudUser={cloudUser}
          isCloudConnected={Boolean(cloudUser) || syncStatus === 'synced'}
          syncStatus={syncStatus}
          lastSyncedAt={lastSyncedAt}
          onSync={triggerCloudSyncWithInspector}
          onExportBackup={handleExportBackup}
          onRestoreBackup={handleRestoreBackup}
          onSelectTrip={async (tripId) => {
            await handleSwitchTrip(tripId);
            setAppScreen('trip-overview');
          }}
          onSignOut={handleCloudSignOut}
        />
        <SyncInspectorModal
          isOpen={isSyncInspectorOpen}
          isSyncing={isSyncing}
          syncStatus={syncStatus}
          syncMessage={syncMessage}
          pendingCount={pendingSyncCount}
          lastSyncedAt={lastSyncedAt}
          tableDetails={syncTableDetails}
          pendingItems={syncPendingItems}
          cloudUser={cloudUser}
          onSyncNow={handleHeaderSync}
          onConnectCloud={handleSaveCloudSettings}
          onSignOutCloud={handleCloudSignOut}
          onDeleteQueueItem={handleDeleteQueueItem}
          onClose={() => setIsSyncInspectorOpen(false)}
          localCounts={{
            itineraryDays: days.length,
            transportLegs: transportLegs.length,
            accommodations: accommodations.length,
            documents: documents.length,
            expenses: expenses.length,
            checklistsNotes: checklists.length + notes.length,
          }}
        />
        <NotificationCenterModal
          isOpen={isNotificationsOpen}
          onClose={() => setIsNotificationsOpen(false)}
          userId={cloudUser?.id}
          onNavigate={(dest, tId) => void handleNotificationNavigate(dest, tId)}
          onOpenPreferences={() => {
            setInitialProfileSection('notifications');
            setIsProfileOpen(true);
          }}
        />
      </>
    );
  }

  if (appScreen === 'trip-switcher') {
    return (
      <TripSwitcherView
        trips={allTrips}
        activeTripId={trip.id}
        onBack={() => setAppScreen('workspace')}
        onSelectTrip={async (tripId) => {
          await handleSwitchTrip(tripId);
          setAppScreen('trip-overview');
        }}
        onOpenCreateTrip={() => setAppScreen('create-trip')}
      />
    );
  }

  if (appScreen === 'trip-history') {
    return (
      <TripHistoryView
        trips={allTrips}
        tripStats={tripHistoryStats}
        onBack={() => setAppScreen('my-trips')}
        onSelectTrip={handleSwitchTrip}
        onOpenTripOverview={async (tripId) => {
          await handleSwitchTrip(tripId);
          setAppScreen('trip-overview');
        }}
        onOpenTripMemories={async (tripId) => {
          await handleSwitchTrip(tripId);
          setActiveTab('more');
          setActiveMoreSubTab('notes');
          setAppScreen('workspace');
        }}
        onOpenCreateTrip={() => setAppScreen('create-trip')}
        onCreateManualTrip={async (payload: ManualTripCreationPayload) => {
          const created = await createCustomTrip(payload.trip);
          const now = new Date().toISOString();
          for (const p of payload.places) {
            await db.places.put({
              id: generateUUID(),
              tripId: created.id,
              name: p.name,
              city: p.location || created.destination || 'India',
              placeType: (p.category as Place['placeType']) || 'Temple',
              visitStatus: 'Visited',
              needsVerification: false,
              notes: p.notes,
              createdAt: now,
              updatedAt: now,
            });
          }
          for (const m of payload.memories) {
            await db.notes.put({
              id: generateUUID(),
              tripId: created.id,
              title: m.title,
              content: m.content,
              category: 'General',
              noteType: 'Experience',
              mediaType: m.mediaType,
              mediaDataUrl: m.mediaDataUrl,
              thumbnailUrl: m.mediaDataUrl,
              photos: m.mediaDataUrl && m.mediaType === 'photo' ? [m.mediaDataUrl] : [],
              createdAt: now,
              updatedAt: now,
            });
          }
          const updatedAll = await getAllTrips();
          setAllTrips(updatedAll);
          getAllTripHistoryStats().then(setTripHistoryStats).catch(() => { });
          pushFullLocalStateToServer(created.id).catch(() => { });
          showToast(`Added historical trip: ${created.title}`);
        }}
        onBulkCreateManualTrips={async (items: CreateCustomTripParams[]) => {
          for (const item of items) {
            const created = await createCustomTrip(item);
            pushFullLocalStateToServer(created.id).catch(() => { });
          }
          const updatedAll = await getAllTrips();
          setAllTrips(updatedAll);
          getAllTripHistoryStats().then(setTripHistoryStats).catch(() => { });
          showToast(`Added ${items.length} historical trip${items.length > 1 ? 's' : ''}`);
        }}
        onUpdateTrip={async (tripId, updates) => {
          const updated = await updateCustomTripDetails(tripId, updates);
          setAllTrips((prev) => {
            const next = prev.map((t) => (t.id === tripId ? updated : t));
            if (typeof window !== 'undefined') {
              try {
                localStorage.setItem(scopeStorageKey('yatra_persisted_all_trips'), JSON.stringify(next));
              } catch { }
            }
            return next;
          });
          if (trip.id === tripId) setTrip(updated);
          pushLocalChangeToServer(tripId, 'trip', 'update', updated).catch(() => { });
          if (typeof navigator !== 'undefined' && navigator.onLine && cloudUser) {
            setSyncStatus('syncing');
            const res = await syncWithCloud(tripId, true).catch((err: any) => ({
              status: 'failed' as const,
              pendingCount: 1,
              syncedCount: 0,
              conflicts: [],
              message: err?.message || 'Cloud update failed',
              error: err?.message || 'Cloud update failed',
            }));
            setPendingSyncCount(res.pendingCount);
            if (res.status === 'synced') {
              setSyncStatus('synced');
              if (res.lastSyncedAt) setLastSyncedAt(res.lastSyncedAt);
              showToast(`Updated trip: ${updated.title}`);
            } else {
              setSyncStatus('failed');
              showToast(`Saved locally (sync pending): ${res.error || res.message || 'Check connection'}`);
            }
          } else {
            showToast(`Updated trip locally (Pending Sync): ${updated.title}`);
          }
        }}
        onDeleteTrip={async (tripId) => {
          await deleteCustomTrip(tripId);
          await pushLocalChangeToServer(tripId, 'trip', 'delete', tripId).catch(() => { });
          const remaining = await getAllTrips();
          setAllTrips(remaining);
          if (typeof window !== 'undefined') {
            try {
              localStorage.setItem(scopeStorageKey('yatra_persisted_all_trips'), JSON.stringify(remaining));
            } catch { }
          }
          getAllTripHistoryStats().then(setTripHistoryStats).catch(() => { });
          if (trip.id === tripId && remaining.length > 0) {
            await handleSwitchTrip(remaining[0].id);
          }
          if (typeof navigator !== 'undefined' && navigator.onLine && cloudUser) {
            setSyncStatus('syncing');
            const res = await syncWithCloud(remaining[0]?.id || '', true).catch((err: any) => ({
              status: 'failed' as const,
              pendingCount: 1,
              syncedCount: 0,
              conflicts: [],
              message: err?.message || 'Cloud delete failed',
              error: err?.message || 'Cloud delete failed',
            }));
            setPendingSyncCount(res.pendingCount);
            if (res.status === 'synced') {
              setSyncStatus('synced');
              if (res.lastSyncedAt) setLastSyncedAt(res.lastSyncedAt);
              showToast('Trip deleted from device & cloud');
            } else {
              setSyncStatus('failed');
              showToast(`Deleted locally (cloud sync pending): ${res.error || res.message || 'Retry sync'}`);
            }
          } else {
            showToast('Trip deleted locally · Pending cloud sync');
          }
        }}
        onDuplicateTrip={async (tripId) => {
          const dup = await duplicateCustomTrip(tripId);
          const updatedAll = await getAllTrips();
          setAllTrips(updatedAll);
          getAllTripHistoryStats().then(setTripHistoryStats).catch(() => { });
          pushFullLocalStateToServer(dup.id).catch(() => { });
          showToast(`Duplicated trip: ${dup.title}`);
        }}
        onChangeStatus={async (tripId, newStatus) => {
          const updated = await updateTripStatus(tripId, newStatus);
          setAllTrips((prev) => prev.map((t) => (t.id === tripId ? updated : t)));
          if (trip.id === tripId) setTrip(updated);
          pushLocalChangeToServer(tripId, 'trip', 'update', updated).catch(() => { });
          showToast(`Status updated to ${newStatus}`);
        }}
        onExportTrip={async (tripId) => {
          const backup = await exportBackupJSON(tripId);
          const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
          await downloadBlobCrossPlatform(blob, `yatra-trip-${tripId}.json`, 'application/json');
          showToast('Trip backup exported');
        }}
        onImportBackup={handleRestoreBackup}
        onSync={triggerCloudSyncWithInspector}
      />
    );
  }

  return (
    <div className="min-h-screen gradient-mesh-bg text-[#111827] flex flex-col font-sans relative overflow-x-clip selection:bg-[#0F5B44] selection:text-white">
      {/* Ambient 3D floating light orbs */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden z-0">
        <div className="absolute -top-24 -left-24 w-96 h-96 rounded-full bg-emerald-400/10 blur-3xl animate-float-3d" />
        <div className="absolute top-1/3 -right-24 w-96 h-96 rounded-full bg-amber-400/10 blur-3xl animate-float-3d" style={{ animationDelay: '-2.5s' }} />
        <div className="absolute -bottom-24 left-1/3 w-96 h-96 rounded-full bg-teal-400/10 blur-3xl animate-float-3d" style={{ animationDelay: '-1.2s' }} />
      </div>

      {/* Toast popup */}
      {toastMessage && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 bg-gradient-to-r from-[#0F5B44] via-[#137255] to-teal-700 text-white px-5 py-2.5 rounded-full text-xs font-bold shadow-xl border border-white/20 transition-all animate-bounce flex items-center gap-2">
          <span>✨</span>
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Main Container (full-bleed edge-to-edge on mobile, framed card on sm/lg+) */}
      <div className="w-full sm:max-w-xl lg:max-w-5xl mx-auto px-0 sm:px-6 py-0 sm:py-6 flex-1 flex flex-col lg:flex-row gap-0 sm:gap-5 relative z-10">
        {/* Navigation (Sidebar on Desktop, Bottom bar on Mobile) */}
        <Navigation
          activeTab={activeTab}
          onTabChange={(tab) => {
            if (tab === 'home') {
              setActiveTab('home');
              setNavHistory([{ tab: 'home' }]);
              setAppScreen('trip-overview');
            } else {
              navigateToTabWithHistory(tab);
            }
          }}
          activeMoreSubTab={activeMoreSubTab}
          onMoreSubTabChange={subTab => navigateToTabWithHistory('more', subTab)}
          pendingSyncCount={pendingSyncCount}
        />

        {/* Main Content Area */}
        <div className="flex-1 min-w-0 min-h-[100dvh] sm:min-h-0 pb-20 sm:pb-24 lg:pb-8 bg-[#FAF5EA] text-[#192722] rounded-none sm:rounded-3xl">
          {activeTab !== 'home' && (
            <YatraTopBar
              onBack={handleHeaderBack}
              onOpenProfile={() => setIsProfileOpen(true)}
              onOpenNotifications={() => setIsNotificationsOpen(true)}
            />
          )}

          {/* Offline Mode Indicator Banner */}
          {!isOnline && (
            <div className="mx-3 sm:mx-4 mt-2.5 bg-amber-50 border border-amber-200/80 rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs text-amber-900 shadow-2xs">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-2.5 h-2.5 rounded-full bg-amber-500 animate-pulse shrink-0" />
                <div className="min-w-0">
                  <p className="font-bold leading-tight truncate">Offline Mode Active</p>
                  <p className="text-[11px] text-amber-700 leading-none mt-0.5">All 19 pilgrimage days saved locally on device</p>
                </div>
              </div>
              <span className="text-[10px] font-bold text-amber-800 bg-amber-100/90 px-2 py-1 rounded-lg shrink-0">
                {pendingSyncCount > 0 ? `${pendingSyncCount} queued` : 'Local DB'}
              </span>
            </div>
          )}

          {/* Active View Router */}
          <main className="px-3 sm:px-4 mt-2 sm:mt-4">
            {activeTab === 'home' && (
              <ViewErrorBoundary viewName="Trip Overview">
                <TripOverviewView
                  trip={trip}
                  days={days}
                  expenses={expenses}
                  onBack={() => setAppScreen('my-trips')}
                  onOpenProfile={() => setIsProfileOpen(true)}
                  onEnterWorkspace={() => {
                    navigateToTabWithHistory('itinerary');
                  }}
                  onOpenQuickAction={(tab, subTab) => {
                    navigateToTabWithHistory(tab, subTab);
                  }}
                  onUpdateStatus={async (newStatus) => {
                    try {
                      const updated = await updateTripStatus(trip.id, newStatus);
                      setTrip(updated);
                      setAllTrips((prev) => prev.map((t) => (t.id === trip.id ? updated : t)));
                      pushLocalChangeToServer(trip.id, 'trip', 'update', updated).catch(() => { });
                      triggerImmediateCloudSync();
                      if (
                        newStatus === 'completed' &&
                        (typeof localStorage === 'undefined' ||
                          localStorage.getItem('yatra_auto_trip_backup') !== 'false')
                      ) {
                        createCompletedTripArchive({ tripId: trip.id })
                          .then((arch) => {
                            if (arch.status === 'completed' || arch.status === 'partial') {
                              showToast('Completed-trip ZIP archive saved to Google Drive!');
                            } else if (arch.status === 'failed' && arch.lastError) {
                              showToast(`Trip archive queued (${arch.lastError})`);
                            }
                          })
                          .catch(() => { });
                      }
                      showToast(
                        `Trip progress updated to ${newStatus === 'completed'
                          ? 'Completed (100%)'
                          : newStatus === 'active'
                            ? 'Traveling (65%)'
                            : newStatus === 'preparing'
                              ? 'Prepare (40%)'
                              : 'Planning (25%)'
                        }`
                      );
                    } catch (e: any) {
                      showToast('Failed to update trip progress');
                    }
                  }}
                />
              </ViewErrorBoundary>
            )}

            {activeTab === 'itinerary' && (
              <ViewErrorBoundary
                viewName="Itinerary"
                onReset={() => {
                  setItineraryViewMode('list');
                  setSelectedDayIndex(0);
                }}
              >
                <ItineraryView
                  trip={trip}
                  onBack={() => setAppScreen('trip-overview')}
                  onOpenTripSwitcher={() => setAppScreen('trip-switcher')}
                  onUpdateTripCover={async (coverUrl) => {
                    const updated = await updateCustomTripDetails(trip.id, { coverImage: coverUrl });
                    setTrip(updated);
                    setAllTrips((prev) => prev.map((t) => (t.id === trip.id ? updated : t)));
                    pushLocalChangeToServer(trip.id, 'trip', 'update', updated).catch(() => { });
                    triggerImmediateCloudSync();
                    showToast('Itinerary cover image updated');
                  }}
                  days={days}
                  expenses={expenses}
                  places={places}
                  onOpenPlaceDetails={handleOpenPlaceDetails}
                  selectedDayIndex={selectedDayIndex}
                  onSelectDayIndex={handleSelectItineraryDay}
                  onEditDay={day => {
                    setEditingDay(day);
                    setIsDayEditOpen(true);
                  }}
                  onAddTask={handleAddTaskToDay}
                  onToggleTask={handleToggleDayTask}
                  onSaveActivity={handleSaveActivity}
                  onDeleteActivity={handleDeleteActivity}
                  onAddDay={handleAddDay}
                  onDeleteDay={handleDeleteDay}
                  onReorderDays={handleReorderDays}
                  onReorderActivities={handleReorderActivities}
                  onQuickAddPlace={() => navigateToTabWithHistory('more', 'places')}
                  onQuickAddTransport={() => navigateToTabWithHistory('tickets')}
                  onQuickAddNote={() => navigateToTabWithHistory('more', 'notes')}
                  onAddExpenseForDate={date => {
                    setEditingExpense(null);
                    setExpensePrefillDate(date);
                    setIsExpenseModalOpen(true);
                  }}
                  onReloadSample={handleResetToSampleData}
                  initialView={itineraryViewMode}
                  onBackToList={handleBackToItineraryList}
                  onScrollKeyChange={setItinerarySubKey}
                  defaultSubTab="plan"
                  transportLegs={transportLegs}
                  accommodations={accommodations}
                  documents={documents}
                  onEditStay={handleEditStay}
                  onNavigateToSection={(section) => {
                    if (section === 'stay') navigateToTabWithHistory('accommodation');
                    else if (section === 'tickets') navigateToTabWithHistory('tickets');
                    else if (section === 'documents') navigateToTabWithHistory('documents');
                    else if (section === 'memories') navigateToTabWithHistory('more', 'notes');
                  }}
                />
              </ViewErrorBoundary>
            )}

            {activeTab === 'budget' && (
              <ViewErrorBoundary viewName="Budget">
                <BudgetView
                  trip={trip}
                  expenses={expenses}
                  budgetCalc={budgetCalc}
                  onAddExpense={() => {
                    setEditingExpense(null);
                    setIsExpenseModalOpen(true);
                  }}
                  onEditExpense={exp => {
                    setEditingExpense(exp);
                    setIsExpenseModalOpen(true);
                  }}
                  onDeleteExpense={handleDeleteExpense}
                  onSaveExpense={handleSaveExpense}
                  onEditTripSettings={() => setIsTripSettingsOpen(true)}
                  onBack={() => setAppScreen('trip-overview')}
                  onOpenTripSwitcher={() => setAppScreen('trip-switcher')}
                />
              </ViewErrorBoundary>
            )}

            {activeTab === 'tickets' && (
              <ViewErrorBoundary viewName="Tickets">
                <TicketsView
                  trip={trip}
                  days={days}
                  documents={documents}
                  transportLegs={transportLegs}
                  onSaveDocument={handleSaveDocument}
                  onDeleteDocument={handleDeleteTicket}
                  onDeleteTicket={handleDeleteTicket}
                  onSelectDayIndex={handleSelectItineraryDay}
                  onBack={() => {
                    setActiveTab('home');
                    setAppScreen('trip-overview');
                  }}
                  onOpenTripSwitcher={() => {
                    setAppScreen('trip-switcher');
                  }}
                  onSaveOffline={() => {
                    showToast('Ticket cached in local storage');
                  }}
                />
              </ViewErrorBoundary>
            )}

            {activeTab === 'transport' && (
              <ViewErrorBoundary viewName="Transit &amp; Tickets">
                <TransportView
                  trip={trip}
                  days={days}
                  transportLegs={transportLegs}
                  documents={documents}
                  initialFilter="all"
                  onSaveTransport={handleSaveTransport}
                  onDeleteTransport={handleDeleteTransport}
                  onSaveDocument={handleSaveDocument}
                  onDeleteDocument={handleDeleteTicket}
                  onAddTicket={prefill => {
                    setEditingTicket(null);
                    setTicketPrefillTitle(prefill);
                    setIsTicketModalOpen(true);
                  }}
                  onSelectDayIndex={handleSelectItineraryDay}
                  onSaveOffline={() => {
                    showToast('Transport cached in local storage');
                  }}
                />
              </ViewErrorBoundary>
            )}

            {activeTab === 'accommodation' && (
              <ViewErrorBoundary viewName="Accommodation">
                <AccommodationView
                  trip={trip}
                  days={days}
                  accommodations={accommodations}
                  onSaveStay={handleSaveStay}
                  onDeleteStay={handleDeleteStay}
                  initialScreen="overview"
                  initialSelectedStayId={undefined}
                  onSelectDayIndex={handleSelectItineraryDay}
                  onBack={() => {
                    setActiveTab('home');
                    setAppScreen('trip-overview');
                  }}
                  onOpenTripSwitcher={() => {
                    setAppScreen('trip-switcher');
                  }}
                />
              </ViewErrorBoundary>
            )}

            {activeTab === 'documents' && (
              <ViewErrorBoundary viewName="Documents">
                <DocumentsView
                  trip={trip}
                  days={days}
                  documents={documents}
                  onSaveDocument={handleSaveDocument}
                  onDeleteDocument={handleDeleteTicket}
                  onSelectDayIndex={handleSelectItineraryDay}
                  onBack={() => {
                    setActiveTab('home');
                    setAppScreen('trip-overview');
                  }}
                  onOpenTripSwitcher={() => {
                    setAppScreen('trip-switcher');
                  }}
                  onSaveOffline={() => {
                    showToast('Document cached in local storage');
                  }}
                />
              </ViewErrorBoundary>
            )}

            {activeTab === 'more' && (
              <ViewErrorBoundary viewName="More Tools">
                <MoreView
                  trip={trip}
                  days={days}
                  places={places}
                  accommodations={accommodations}
                  transportLegs={transportLegs}
                  checklists={checklists}
                  notes={notes}
                  activeSubTab={activeMoreSubTab}
                  initialSelectedPlaceId={selectedPlaceId}
                  initialPlacesScreen={placesScreen}
                  onSubTabChange={(tab) => {
                    setMoreSubRouteKey('');
                    setActiveMoreSubTab(tab);
                  }}
                  onScrollKeyChange={setMoreSubRouteKey}
                  onSelectDayIndex={handleSelectItineraryDay}
                  onAddStay={handleAddStay}
                  onEditStay={handleEditStay}
                  onSaveStay={handleSaveStay}
                  onDeleteStay={handleDeleteStay}
                  onAddNote={handleAddNote}
                  onEditNote={handleEditNote}
                  onSaveNotesBatch={handleSaveNotesBatch}
                  onDeleteNote={handleDeleteNote}
                  onAddChecklistItem={handleAddChecklistItem}
                  onEditChecklistItem={handleEditChecklistItem}
                  onToggleChecklistItem={handleToggleChecklistItem}
                  onDeleteChecklistItem={handleDeleteChecklistItem}
                  onExportBackup={handleExportBackup}
                  onRestoreBackup={handleRestoreBackup}
                  onSaveCloudSettings={handleSaveCloudSettings}
                  onCloudSignOut={handleCloudSignOut}
                  cloudUser={cloudUser}
                  isCloudConnected={Boolean(cloudUser)}
                  syncStatus={syncStatus}
                  syncMessage={syncMessage}
                  cloudRowCounts={cloudRowCounts}
                  lastSyncedAt={lastSyncedAt}
                  isSyncing={isSyncing}
                  pendingSyncCount={pendingSyncCount}
                  isOnline={isOnline}
                  onSync={handleHeaderSync}
                  onResetData={handleResetToSampleData}
                  onCleanDataReset={handleCleanDataReset}
                  onSavePlace={handleSavePlace}
                  onDeletePlace={handleDeletePlace}
                  onBack={() => {
                    setActiveTab('home');
                    setAppScreen('trip-overview');
                  }}
                  onOpenTripSwitcher={() => {
                    setAppScreen('trip-switcher');
                  }}
                />
              </ViewErrorBoundary>
            )}
          </main>
        </div>
      </div>

      {/* Modals */}
      {isTripSettingsOpen && (
        <TripSettingsModal
          trip={trip}
          onSave={handleSaveTripSettings}
          onClose={() => setIsTripSettingsOpen(false)}
        />
      )}

      {isExpenseModalOpen && (
        <ExpenseModal
          initialData={editingExpense}
          defaultDate={expensePrefillDate}
          days={days}
          onSave={handleSaveExpense}
          onClose={() => {
            setIsExpenseModalOpen(false);
            setEditingExpense(null);
            setExpensePrefillDate(undefined);
          }}
        />
      )}

      {isTicketModalOpen && (
        <TicketModal
          initialData={editingTicket}
          prefillTitle={ticketPrefillTitle}
          days={days}
          onSave={handleSaveTicket}
          onClose={() => {
            setIsTicketModalOpen(false);
            setEditingTicket(null);
            setTicketPrefillTitle(undefined);
          }}
        />
      )}

      {isDayEditOpen && editingDay && (
        <DayEditModal
          day={editingDay}
          onSave={handleSaveDayEdit}
          onClose={() => {
            setIsDayEditOpen(false);
            setEditingDay(null);
          }}
        />
      )}

      {activityModalDayId && (
        <ActivityModal
          isOpen={Boolean(activityModalDayId)}
          onSave={handleSaveActivity}
          onClose={() => setActivityModalDayId(null)}
        />
      )}

      {stayModalState.isOpen && (
        <StayModal
          isOpen={stayModalState.isOpen}
          initialData={stayModalState.stay}
          onSave={handleSaveStay}
          onClose={() => setStayModalState({ isOpen: false, stay: null })}
        />
      )}

      {noteModalState.isOpen && (
        <NoteModal
          isOpen={noteModalState.isOpen}
          initialData={noteModalState.note}
          onSave={handleSaveNote}
          onClose={() => setNoteModalState({ isOpen: false, note: null })}
        />
      )}

      {conflicts.length > 0 && (
        <ConflictModal
          conflicts={conflicts}
          onResolve={handleResolveConflict}
          onClose={() => setConflicts([])}
        />
      )}

      {/* Cloud Sync Live Inspector Modal (Task 12) */}
      <SyncInspectorModal
        isOpen={isSyncInspectorOpen}
        isSyncing={isSyncing}
        syncStatus={syncStatus}
        syncMessage={syncMessage}
        pendingCount={pendingSyncCount}
        lastSyncedAt={lastSyncedAt}
        tableDetails={syncTableDetails}
        pendingItems={syncPendingItems}
        cloudUser={cloudUser}
        tripId={trip.id}
        tripTitle={trip.title}
        onTripRestored={(restoredId) => handleSwitchTrip(restoredId)}
        onSyncNow={handleHeaderSync}
        onConnectCloud={handleSaveCloudSettings}
        onSignOutCloud={handleCloudSignOut}
        onDeleteQueueItem={handleDeleteQueueItem}
        onClose={() => setIsSyncInspectorOpen(false)}
        localCounts={{
          itineraryDays: days.length,
          transportLegs: transportLegs.length,
          accommodations: accommodations.length,
          documents: documents.length,
          expenses: expenses.length,
          checklistsNotes: checklists.length + notes.length,
        }}
      />
      {/* Global 3D Confirmation Modal */}
      {confirmDialog && (
        <ConfirmModal {...confirmDialog} />
      )}

      {/* Global 3D Alert Modal */}
      {alertDialog && (
        <AlertModal {...alertDialog} />
      )}

      {/* Cloud Sync Failure Reason Popup */}
      <SyncFailureModal
        isOpen={syncFailureModal.isOpen}
        onClose={() => setSyncFailureModal(prev => ({ ...prev, isOpen: false }))}
        onRetry={() => {
          setSyncFailureModal(prev => ({ ...prev, isOpen: false }));
          handleCloudSync();
        }}
        onOpenInspector={() => {
          setSyncFailureModal(prev => ({ ...prev, isOpen: false }));
          setIsSyncInspectorOpen(true);
        }}
        errorReason={syncFailureModal.errorReason}
        technicalDetails={syncFailureModal.technicalDetails}
        failedItems={syncFailureModal.failedItems}
        isRetrying={isSyncing}
      />

      {/* Global Pilgrim Profile & Settings Modal */}
      <ProfileModal
        isOpen={isProfileOpen}
        initialSection={initialProfileSection}
        onClose={() => {
          setIsProfileOpen(false);
          setInitialProfileSection(undefined);
        }}
        trip={trip}
        cloudUser={cloudUser}
        isCloudConnected={Boolean(cloudUser) || syncStatus === 'synced'}
        syncStatus={syncStatus}
        lastSyncedAt={lastSyncedAt}
        onSync={triggerCloudSyncWithInspector}
        onExportBackup={handleExportBackup}
        onRestoreBackup={handleRestoreBackup}
        onSelectTrip={async (tripId) => {
          await handleSwitchTrip(tripId);
          setAppScreen('trip-overview');
        }}
        onSignOut={handleCloudSignOut}
      />

      <NotificationCenterModal
        isOpen={isNotificationsOpen}
        onClose={() => setIsNotificationsOpen(false)}
        userId={cloudUser?.id}
        onNavigate={(dest, tId) => void handleNotificationNavigate(dest, tId)}
        onOpenPreferences={() => {
          setInitialProfileSection('notifications');
          setIsProfileOpen(true);
        }}
      />

      {/* Safe Logout Guard when unsynced local changes exist */}
      {pendingLogoutGuard && (
        <div className="fixed inset-0 z-120 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-3xl bg-white border border-[#E6E2D6] p-5 shadow-2xl space-y-3">
            <h3 className="text-base font-black text-[#0B3528]">Unsynchronized Changes</h3>
            <p className="text-xs text-gray-600 leading-relaxed">
              You have{' '}
              <span className="font-bold text-[#0B3528]">
                {pendingLogoutGuard.pendingCount} pending
              </span>
              {pendingLogoutGuard.failedCount > 0 && (
                <>
                  {' '}and{' '}
                  <span className="font-bold text-rose-700">
                    {pendingLogoutGuard.failedCount} failed
                  </span>
                </>
              )}{' '}
              local change(s) not yet confirmed in Supabase.
            </p>
            {pendingLogoutGuard.error && (
              <p className="text-[11px] text-rose-700 bg-rose-50 border border-rose-200 rounded-xl p-2">
                {pendingLogoutGuard.error}
              </p>
            )}
            <div className="flex flex-col gap-2 pt-1">
              <button
                type="button"
                disabled={pendingLogoutGuard.syncing || !isOnline}
                onClick={async () => {
                  setPendingLogoutGuard((prev) => (prev ? { ...prev, syncing: true, error: undefined } : prev));
                  try {
                    const res = await syncWithCloud(trip.id, true);
                    const remaining = await db.syncQueue.where('status').anyOf(['pending', 'failed']).count();
                    if (remaining === 0 && res.status !== 'failed') {
                      await executeSafeSignOut();
                    } else {
                      setPendingLogoutGuard((prev) =>
                        prev
                          ? {
                            ...prev,
                            syncing: false,
                            pendingCount: remaining,
                            error: res.error || 'Some changes could not sync yet.',
                          }
                          : prev
                      );
                    }
                  } catch (err: any) {
                    setPendingLogoutGuard((prev) =>
                      prev ? { ...prev, syncing: false, error: err?.message || 'Sync failed.' } : prev
                    );
                  }
                }}
                className="w-full py-2.5 rounded-xl bg-[#0F5B44] text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
              >
                {pendingLogoutGuard.syncing ? 'Syncing Changes...' : isOnline ? 'Sync First & Sign Out' : 'Offline — Cannot Sync Now'}
              </button>
              <button
                type="button"
                disabled={pendingLogoutGuard.syncing}
                onClick={() => executeSafeSignOut()}
                className="w-full py-2.5 rounded-xl bg-amber-50 text-amber-900 border border-amber-200 text-xs font-bold cursor-pointer"
              >
                Sign Out &amp; Keep Local Data
              </button>
              <button
                type="button"
                disabled={pendingLogoutGuard.syncing}
                onClick={() => setPendingLogoutGuard(null)}
                className="w-full py-2 rounded-xl bg-gray-100 text-gray-700 text-xs font-bold cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
