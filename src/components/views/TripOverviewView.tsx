'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Trip, ItineraryDay, Expense, TripLifecycleStatus } from '@/types/trip';
import {
  ArrowLeft,
  BedDouble,
  Bell,
  Calendar,
  CalendarCheck,
  CheckSquare,
  ChevronRight,
  CloudSun,
  Coins,
  Edit3,
  FileText,
  Flag,
  Info,
  Landmark,
  Map as MapIcon,
  MapPin,
  Route,
  Shirt,
  TrainFront,
  Camera,
} from 'lucide-react';
import { formatRupee } from '@/lib/calculations';
import { getAppSettings } from '@/lib/app-settings';
import { getActiveUserId } from '@/lib/user-isolation';
import { DietaryAccessibilitySelector } from '@/components/DietaryAccessibilitySelector';
import {
  DietaryAccessibilityPreferences,
  getEffectiveDietaryAccessibility,
  loadProfileDietaryAccessibility,
  saveTripDietaryOverride,
} from '@/lib/dietary-accessibility';
import {
  DayEssentialsBundle,
  EssentialWeatherResult,
  SmartReminderItem,
  extractItineraryEssentialsDays,
  fetchWeatherForDestinationDate,
  generateSmartRemindersForTrip,
  loadTripReminders,
  saveTripReminders,
} from '@/lib/trip-essentials-engine';
import { EssentialsTabId, TripEssentialsModal } from '@/components/modals/TripEssentialsModal';
import { NavTab, MoreSubTab } from '@/components/Navigation';

interface TripOverviewViewProps {
  trip: Trip;
  days: ItineraryDay[];
  expenses: Expense[];
  onBack: () => void;
  onEnterWorkspace: () => void;
  onOpenQuickAction: (tab: NavTab, subTab?: MoreSubTab) => void;
  onUpdateStatus?: (status: TripLifecycleStatus) => Promise<void>;
  onOpenProfile?: () => void;
}

export const TripOverviewView: React.FC<TripOverviewViewProps> = ({
  trip,
  days,
  expenses,
  onBack,
  onEnterWorkspace,
  onOpenQuickAction,
  onUpdateStatus,
  onOpenProfile,
}) => {
  const [userAvatar, setUserAvatar] = useState<string>('/images/flow/user-avatar-hq.jpg');
  const [tempUnit, setTempUnit] = useState<'C' | 'F'>('C');
  const [essentialsModalTab, setEssentialsModalTab] = useState<EssentialsTabId | null>(null);
  const [weatherByDate, setWeatherByDate] = useState<Record<string, EssentialWeatherResult>>({});
  const [reminders, setReminders] = useState<SmartReminderItem[]>([]);
  const [templeRefreshTick, setTempleRefreshTick] = useState<number>(0);
  const [showTripPrefsModal, setShowTripPrefsModal] = useState(false);
  const [tripPrefsOverride, setTripPrefsOverride] = useState<{
    prefs: DietaryAccessibilityPreferences;
    isTripOverride: boolean;
  }>(() => getEffectiveDietaryAccessibility(trip.id, typeof window !== 'undefined' ? getActiveUserId() : undefined));

  useEffect(() => {
    setTripPrefsOverride(
      getEffectiveDietaryAccessibility(trip.id, typeof window !== 'undefined' ? getActiveUserId() : undefined)
    );
  }, [trip.id]);

  const activeUserId = typeof window !== 'undefined' ? getActiveUserId() : undefined;
  const dayBundles = useMemo(
    () => extractItineraryEssentialsDays(trip, days),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [trip, days, templeRefreshTick]
  );

  useEffect(() => {
    let cancelled = false;
    const loadEssentials = async () => {
      const results: Record<string, EssentialWeatherResult> = {};
      // Fetch weather for upcoming/first 4 days non-blocking, deduplicated & cached
      await Promise.all(
        dayBundles.slice(0, 4).map(async (day) => {
          const w = await fetchWeatherForDestinationDate({
            destination: day.destination,
            dateIso: day.dateIso,
            coordinates: day.coordinates,
          });
          results[`${day.destination.toLowerCase()}__${day.dateIso}`] = w;
        })
      );
      if (!cancelled) {
        setWeatherByDate(results);
        const existing = loadTripReminders(trip.id, activeUserId);
        const merged = generateSmartRemindersForTrip(trip, dayBundles, results, existing);
        setReminders(merged);
        saveTripReminders(trip.id, merged, activeUserId).catch(() => {});
      }
    };
    loadEssentials();
    return () => {
      cancelled = true;
    };
  }, [trip, dayBundles, activeUserId]);

  const handleRefreshDayWeather = async (day: DayEssentialsBundle) => {
    const w = await fetchWeatherForDestinationDate({
      destination: day.destination,
      dateIso: day.dateIso,
      coordinates: day.coordinates,
      forceRefresh: true,
    });
    setWeatherByDate((prev) => ({
      ...prev,
      [`${day.destination.toLowerCase()}__${day.dateIso}`]: w,
    }));
  };

  const handleUpdateReminders = async (next: SmartReminderItem[]) => {
    setReminders(next);
    await saveTripReminders(trip.id, next, activeUserId);
  };

  useEffect(() => {
    const loadPrefs = () => {
      if (typeof window !== 'undefined') {
        const stored = localStorage.getItem('yatra_user_avatar');
        if (stored) setUserAvatar(stored);
        setTempUnit(getAppSettings().temperatureUnit);
      }
    };
    loadPrefs();
    window.addEventListener('yatra_avatar_updated', loadPrefs);
    window.addEventListener('yatra_app_settings_updated', loadPrefs);
    return () => {
      window.removeEventListener('yatra_avatar_updated', loadPrefs);
      window.removeEventListener('yatra_app_settings_updated', loadPrefs);
    };
  }, []);

  const calculateDaysCount = (start?: string, end?: string): number => {
    if (!start || !end) return days.length || 9;
    const parts1 = start.split('-').map(Number);
    const parts2 = end.split('-').map(Number);
    const d1 = Date.UTC(parts1[0], parts1[1] - 1, parts1[2]);
    const d2 = Date.UTC(parts2[0], parts2[1] - 1, parts2[2]);
    const diff = Math.round((d2 - d1) / (1000 * 60 * 60 * 24)) + 1;
    return Math.max(1, diff);
  };

  const durationDays = calculateDaysCount(trip.startDate, trip.endDate);
  const durationNights = Math.max(0, durationDays - 1);

  const formatDateDisplay = (start?: string, end?: string) => {
    if (!start) return '10 Dec 2026 – 18 Dec 2026';
    try {
      const s = new Date(start + 'T12:00:00');
      const sFormatted = s.toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });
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

  // Status & Progress State
  const [currentStatus, setCurrentStatus] = useState<TripLifecycleStatus>(trip.status || 'planning');
  const [isEditingStatus, setIsEditingStatus] = useState<boolean>(false);

  useEffect(() => {
    if (trip.status) {
      setCurrentStatus(trip.status);
    }
  }, [trip.status]);

  const handleUpdateStatus = async (newStatus: TripLifecycleStatus) => {
    setCurrentStatus(newStatus);
    setIsEditingStatus(false);
    if (onUpdateStatus) {
      await onUpdateStatus(newStatus);
    }
  };

  const handleSelectStep = (stepIdx: number) => {
    let newStatus: TripLifecycleStatus = 'planning';
    if (stepIdx === 0) newStatus = 'planning';
    else if (stepIdx === 1) newStatus = 'preparing';
    else if (stepIdx === 2 || stepIdx === 3) newStatus = 'active';
    else if (stepIdx === 4) newStatus = 'completed';
    handleUpdateStatus(newStatus);
  };

  const completedDaysCount = (days || []).filter(
    (d) => d.status === 'Completed' || (d.tasks && d.tasks.length > 0 && d.tasks.every((t) => t.isCompleted))
  ).length;
  const totalDaysCount = (days || []).length;
  const dayCompletionPercent =
    totalDaysCount > 0 ? Math.round((completedDaysCount / totalDaysCount) * 100) : 0;
  const allDaysDone = totalDaysCount > 0 && completedDaysCount === totalDaysCount;
  const isCompleted = currentStatus === 'completed' || allDaysDone;

  const basePercent =
    currentStatus === 'completed'
      ? 100
      : currentStatus === 'active'
        ? 65
        : currentStatus === 'preparing'
          ? 40
          : 25;

  const progressPercent = isCompleted
    ? 100
    : completedDaysCount > 0
      ? Math.max(basePercent, dayCompletionPercent)
      : basePercent;

  const progressLabel = isCompleted
    ? 'Completed (100%)'
    : completedDaysCount > 0 && totalDaysCount > 0
      ? `${currentStatus === 'active' ? 'Traveling' : currentStatus === 'preparing' ? 'Prepare' : 'Planning'} (${progressPercent}%)`
      : currentStatus === 'active'
        ? 'Traveling (65%)'
        : currentStatus === 'preparing'
          ? 'Prepare (40%)'
          : 'Planning (25%)';

  // Financial calculations
  const totalBudget = trip.totalBudget || 10000;
  const totalSpent = useMemo(
    () =>
      (expenses || [])
        .filter((e) => !e.isCashInflow && (!e.tripId || e.tripId === trip.id))
        .reduce((sum, e) => sum + Number(e.amount || 0), 0),
    [expenses, trip.id]
  );
  const remainingBalance = totalBudget - totalSpent;

  // Destinations & Route Stops Preview
  const routeStops = useMemo(() => {
    const rawStops = (days || [])
      .map((d) => (d.title || '').split('→').pop()?.split('–')[0]?.trim() || '')
      .filter(Boolean);
    const unique = Array.from(new Set(rawStops));
    if (unique.length > 0) {
      return unique.slice(0, 4).join(' • ') + (unique.length > 4 ? ' ...' : '');
    }
    return [trip.origin, trip.destination].filter(Boolean).join(' • ') || 'Itinerary Ready';
  }, [days, trip.origin, trip.destination]);

  const destinationsCount = trip.placesCount || days.length || 12;

  const heroImage = useMemo(() => {
    if (trip.coverImage && !trip.coverImage.includes('page02-my-trips')) {
      return trip.coverImage;
    }
    const titleLower = (trip.title || '').toLowerCase();
    if (titleLower.includes('tamil nadu') || titleLower.includes('temple') || titleLower.includes('yatra')) {
      return '/images/covers/india-temples.jpg';
    }
    if (titleLower.includes('kashmir') || titleLower.includes('kedarnath') || titleLower.includes('himalaya')) {
      return '/images/covers/india-himalayas.jpg';
    }
    return '/images/flow/card1-photo.jpg';
  }, [trip.coverImage, trip.title]);

  const tripBadge = useMemo(() => {
    const t = (trip.title || '').toLowerCase();
    if (t.includes('pilgrimage') || t.includes('yatra') || t.includes('temple') || t.includes('jyotirlinga')) {
      return 'Pilgrimage Trip';
    }
    return 'Journey Overview';
  }, [trip.title]);

  const primaryDay = dayBundles[0];
  const primaryWeather = primaryDay
    ? weatherByDate[`${primaryDay.destination.toLowerCase()}__${primaryDay.dateIso}`]
    : undefined;
  const primaryTemple = primaryDay?.temples[0];
  const activeRemindersCount = reminders.filter(
    (r) => r.enabled && r.status !== 'dismissed' && r.status !== 'done'
  ).length;

  const formatEssentialTemp = (c: number) =>
    `${tempUnit === 'F' ? Math.round((c * 9) / 5 + 32) : Math.round(c)}°${tempUnit}`;

  const weatherSummaryText =
    primaryWeather && primaryWeather.lowC !== undefined && primaryWeather.highC !== undefined
      ? `${formatEssentialTemp(primaryWeather.lowC)} – ${formatEssentialTemp(primaryWeather.highC)}`
      : tempUnit === 'F'
        ? '75°F – 88°F'
        : '24°C – 31°C';

  const weatherSubLabel =
    primaryWeather?.provenance === 'forecast'
      ? 'Live'
      : primaryWeather?.provenance === 'historical_estimate'
        ? 'Est.'
        : '';

  const dressSummaryText = primaryTemple?.isVerified
    ? 'Traditional / Modest'
    : 'Confirm locally';

  const timingsSummaryText = primaryTemple?.isVerified
    ? primaryTemple.openingTime && primaryTemple.closingTime
      ? `${primaryTemple.openingTime} – ${primaryTemple.closingTime}`
      : 'Verified Hours'
    : 'Confirm w/ temple';

  const reminderSummaryText =
    activeRemindersCount > 0 ? `${activeRemindersCount} Smart Alerts` : 'Carry ID & meds';

  return (
    <div className="relative min-h-screen bg-[#FAF5EA] text-[#192722] flex flex-col justify-between select-none overflow-x-hidden pb-6">
      <div className="relative w-full z-10 flex-1 flex flex-col">
        {/* Top App Bar */}
        <header className="sticky top-0 z-30 bg-[#FAF5EA]/95 backdrop-blur-md px-4 py-2.5 border-b border-[#e2d5bd]/50">
          <div className="w-full sm:max-w-xl mx-auto flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={onBack}
              className="w-9 h-9 rounded-full bg-white border border-[#e2d5bd] shadow-2xs flex items-center justify-center text-[#0c4030] hover:border-[#d4a359] active:scale-95 transition-all cursor-pointer"
              aria-label="Back to My Trips"
              title="Back to My Trips"
            >
              <ArrowLeft className="w-4.5 h-4.5 stroke-[2.3]" />
            </button>

            <div className="flex flex-col items-center">
              <div className="flex items-center gap-1.5">
                <svg className="w-6 h-4 text-[#0c4030]" viewBox="0 0 100 45" fill="none" aria-hidden="true">
                  <path d="M10 40 L35 15 L50 28 L72 8 L95 40 Z" stroke="#0c4030" strokeWidth="4.5" fill="none" />
                  <path d="M72 8 L72 2" stroke="#d97706" strokeWidth="3" />
                  <path d="M72 2 Q78 4 82 2 Q78 8 72 7 Z" fill="#ea580c" />
                </svg>
                <span className="text-lg sm:text-xl font-black text-[#0c4030] tracking-wider font-serif leading-none">
                  NIKDHARA
                </span>
              </div>
              <span className="text-[8.5px] font-bold text-[#556960] tracking-[0.18em] uppercase mt-0.5">
                PLAN • TRAVEL • REMEMBER
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setEssentialsModalTab('reminders')}
                className="relative w-9 h-9 rounded-full bg-white border border-[#e2d5bd] shadow-2xs flex items-center justify-center text-[#0c4030] hover:border-[#d4a359] cursor-pointer"
                aria-label="Trip Reminders"
                title="Trip Reminders"
              >
                <Bell className="w-4 h-4" />
                <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-rose-500 ring-1 ring-white" />
              </button>
              <button
                type="button"
                onClick={onOpenProfile || onBack}
                className="w-9 h-9 rounded-full overflow-hidden border-2 border-[#d4af37] shadow-xs cursor-pointer bg-amber-900 active:scale-95 transition-transform"
                aria-label="Pilgrim Profile & Settings"
                title="Pilgrim Profile & Settings"
              >
                <img src={userAvatar} alt="Pilgrim Avatar" className="w-full h-full object-cover" />
              </button>
            </div>
          </div>
        </header>

        {/* Section Heading */}
        <div className="flex items-center justify-center gap-3 pt-2.5 pb-2 px-4">
          <span className="flex-1 max-w-[60px] h-[1px] bg-[#0B3528]/35" />
          <h1 className="text-base sm:text-lg font-black text-[#0B3528] font-serif tracking-tight">
            Trip Overview
          </h1>
          <span className="flex-1 max-w-[60px] h-[1px] bg-[#0B3528]/35" />
        </div>

        {/* Main Content */}
        <main className="w-full sm:max-w-xl mx-auto px-3 sm:px-4 space-y-2.5 pb-4">
          {/* 1. HERO BANNER CARD */}
          <div className="relative rounded-3xl overflow-hidden bg-[#0B3528] text-white border border-[#D4AF37]/45 shadow-md">
            <img
              src={heroImage}
              alt={trip.title}
              className="absolute inset-y-0 right-0 w-[62%] h-full object-cover object-center"
            />
            <div
              className="absolute inset-0 pointer-events-none"
              style={{
                background:
                  'linear-gradient(90deg, rgba(11,53,40,0.98) 0%, rgba(11,53,40,0.88) 42%, rgba(11,53,40,0.22) 78%, rgba(11,53,40,0.08) 100%)',
              }}
            />
            <div className="relative z-10 p-4 sm:p-5 space-y-2.5">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FAF1DE] text-[#0B3528] text-[10.5px] font-black shadow-2xs">
                <Landmark className="w-3.5 h-3.5 text-[#D97706]" />
                <span>{tripBadge}</span>
              </div>

              <div className="max-w-[72%] space-y-1">
                <h2 className="text-xl sm:text-2xl font-black font-serif leading-tight tracking-tight text-white drop-shadow-xs">
                  {trip.title}
                </h2>
                <p className="text-[11px] sm:text-xs font-semibold text-emerald-100/95">
                  {trip.tags && trip.tags.length > 0
                    ? trip.tags.join(' • ')
                    : 'Temples • Heritage • Culture'}
                </p>
              </div>

              {/* Frosted Date & Duration Strip */}
              <div className="inline-flex flex-wrap items-center gap-2.5 px-3 py-1.5 rounded-xl bg-white/95 text-[#0B3528] text-[11px] font-bold shadow-xs">
                <span className="inline-flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-rose-600" />
                  <span>{formatDateDisplay(trip.startDate, trip.endDate)}</span>
                </span>
                <span className="text-gray-300">|</span>
                <span className="inline-flex items-center gap-1.5">
                  <BedDouble className="w-3.5 h-3.5 text-rose-600" />
                  <span>
                    {durationDays} Days / {durationNights} Nights
                  </span>
                </span>
              </div>
            </div>
          </div>

          {/* 2. THREE KPI STAT CARDS */}
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-2xl bg-[#FFFDF9] border border-[#e2d5bd] p-2 sm:p-3 flex items-center gap-1.5 sm:gap-2 shadow-2xs">
              <MapPin className="w-4.5 h-4.5 sm:w-5 sm:h-5 text-[#D97706] shrink-0" />
              <div className="min-w-0">
                <p className="text-[13px] sm:text-base font-black text-[#0B3528] leading-tight tabular-nums">
                  {destinationsCount}
                </p>
                <p className="text-[10px] sm:text-[10.5px] font-bold text-[#4b6057] leading-tight">
                  Destinations
                </p>
              </div>
            </div>

            <div className="rounded-2xl bg-[#EAF7ED] border border-[#b7dfc2] p-2 sm:p-3 flex items-center gap-1.5 sm:gap-2 shadow-2xs">
              <Coins className="w-4.5 h-4.5 sm:w-5 sm:h-5 text-[#D97706] shrink-0" />
              <div className="min-w-0">
                <p className="text-[13px] sm:text-base font-black text-[#0B3528] leading-tight tabular-nums">
                  {formatRupee(totalBudget)}
                </p>
                <p className="text-[10px] sm:text-[10.5px] font-bold text-[#0B3528] leading-tight">Budget</p>
                <p className="text-[9px] sm:text-[9.5px] font-bold text-[#0F5B44] leading-tight whitespace-nowrap">
                  Spent: {formatRupee(totalSpent)}
                </p>
              </div>
            </div>

            <div className="rounded-2xl bg-[#FFFDF9] border border-[#e2d5bd] p-2 sm:p-3 flex items-center gap-1.5 sm:gap-2 shadow-2xs">
              <CalendarCheck className="w-4.5 h-4.5 sm:w-5 sm:h-5 text-[#D97706] shrink-0" />
              <div className="min-w-0">
                <p
                  className={`text-[12.5px] sm:text-base font-black leading-tight tabular-nums ${remainingBalance >= 0 ? 'text-[#0B3528]' : 'text-rose-600'
                    }`}
                >
                  {formatRupee(remainingBalance)}
                </p>
                <p className="text-[10px] sm:text-[10.5px] font-bold text-[#4b6057] leading-tight">Balance</p>
                <span className="sr-only">Bal: {formatRupee(remainingBalance)}</span>
              </div>
            </div>
          </div>

          {/* 3. TRIP PROGRESS CARD */}
          <div className="relative rounded-2xl border border-[#e2d5bd] bg-[#FFFDF9] p-3.5 space-y-2.5 shadow-2xs">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs sm:text-[13px] font-black text-[#0B3528] font-serif">
                <Flag className="w-4 h-4 text-[#167946] fill-[#167946]" />
                <span>Trip Progress</span>
              </span>

              <div className="relative">
                <button
                  type="button"
                  onClick={() => setIsEditingStatus(!isEditingStatus)}
                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10.5px] font-extrabold border transition-colors cursor-pointer ${isCompleted
                    ? 'bg-[#D7F2DF] text-[#167946] border-[#A7DFB9]'
                    : 'bg-[#FDECD4] text-[#B55708] border-[#F6D8A8]'
                    }`}
                  title="Tap to change trip progress"
                >
                  <span>{isCompleted ? '✓' : '⏱'}</span>
                  <span>{progressLabel}</span>
                </button>

                {isEditingStatus && (
                  <div className="absolute right-0 top-7 z-40 bg-white rounded-xl shadow-xl border border-[#e2d5bd] py-1 text-xs min-w-[175px]">
                    <div className="px-3 py-1 font-bold text-gray-400 text-[10px] uppercase border-b border-gray-100">
                      Set Progress
                    </div>
                    {(
                      [
                        ['planning', '⏱ Planning (25%)'],
                        ['preparing', '🧭 Prepare (40%)'],
                        ['active', '🧭 Traveling (65%)'],
                        ['completed', '✓ Completed (100%)'],
                      ] as const
                    ).map(([statusKey, label]) => (
                      <button
                        key={statusKey}
                        type="button"
                        onClick={() => handleUpdateStatus(statusKey)}
                        className="w-full text-left px-3 py-1.5 hover:bg-amber-50 flex items-center justify-between font-bold text-[#0B3528] cursor-pointer"
                      >
                        <span>{label}</span>
                        {currentStatus === statusKey && <span>✓</span>}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* 5-Stage Stepper */}
            <div className="relative flex items-center justify-between pt-1 px-2">
              <div className="absolute top-[11px] left-5 right-5 h-1 bg-gray-200 z-0 rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#167946] rounded-full transition-all duration-300"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>

              {['Plan', 'Prepare', 'Travel', 'Explore', 'Complete'].map((step, idx) => {
                const isPassed =
                  isCompleted ||
                  (currentStatus === 'active' && idx <= 2) ||
                  (currentStatus === 'preparing' && idx <= 1) ||
                  (currentStatus === 'planning' && idx === 0);

                return (
                  <button
                    key={step}
                    type="button"
                    onClick={() => handleSelectStep(idx)}
                    className="relative z-10 flex flex-col items-center cursor-pointer focus:outline-none"
                    title={`Click to set stage to ${step}`}
                  >
                    <div
                      className={`w-5.5 h-5.5 rounded-full flex items-center justify-center text-[10px] font-black transition-all ${isPassed
                        ? 'bg-[#167946] text-white shadow-2xs'
                        : 'bg-white border-2 border-gray-300 text-gray-400'
                        }`}
                    >
                      {isPassed ? '✓' : idx + 1}
                    </div>
                    <span className="text-[10px] font-bold text-[#0B3528] mt-1">{step}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 4. ITINERARY SUMMARY ROW */}
          <button
            type="button"
            onClick={() => onOpenQuickAction('itinerary')}
            className="w-full rounded-2xl bg-[#FFFDF9] border border-[#e2d5bd] px-3.5 py-2.5 flex items-center justify-between gap-2.5 shadow-2xs hover:border-[#d4a359] transition-colors cursor-pointer text-left"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-[#E2F5EA] flex items-center justify-center shrink-0">
                <CalendarCheck className="w-4.5 h-4.5 text-[#167946]" />
              </div>
              <div className="min-w-0">
                <p className="text-xs sm:text-[13px] font-black text-[#0B3528] font-serif">
                  Itinerary ({durationDays} Days)
                </p>
                <p className="text-[11px] font-medium text-[#556960] truncate">{routeStops}</p>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-[#0B3528] shrink-0" />
          </button>

          {/* 5. 8-TILE QUICK ACTIONS GRID (4x2) */}
          <section aria-label="Quick Actions">
            <span className="sr-only">Quick Actions</span>
            <div className="grid grid-cols-4 gap-2">
              {[
                {
                  id: 'itinerary',
                  label: 'Itinerary',
                  icon: Route,
                  color: 'text-[#167946]',
                  onClick: () => onOpenQuickAction('itinerary'),
                },
                {
                  id: 'budget',
                  label: 'Budget',
                  icon: Coins,
                  color: 'text-[#D97706]',
                  onClick: () => onOpenQuickAction('budget'),
                },
                {
                  id: 'accommodation',
                  label: 'Stay',
                  srLabel: 'Accommodation',
                  icon: BedDouble,
                  color: 'text-purple-600',
                  onClick: () => onOpenQuickAction('accommodation'),
                },
                {
                  id: 'tickets',
                  label: 'Tickets',
                  icon: TrainFront,
                  color: 'text-pink-600',
                  onClick: () => onOpenQuickAction('tickets'),
                },
                {
                  id: 'memories',
                  label: 'Memories',
                  srLabel: 'Notes',
                  icon: Camera,
                  color: 'text-purple-600',
                  onClick: () => onOpenQuickAction('more', 'notes'),
                },
                {
                  id: 'checklist',
                  label: 'Checklist',
                  icon: CheckSquare,
                  color: 'text-[#D97706]',
                  onClick: () => onOpenQuickAction('more', 'checklists'),
                },
                {
                  id: 'documents',
                  label: 'Documents',
                  icon: FileText,
                  color: 'text-blue-600',
                  onClick: () => onOpenQuickAction('documents'),
                },
                {
                  id: 'places',
                  label: 'Map & Route',
                  srLabel: 'Places',
                  icon: MapIcon,
                  color: 'text-[#167946]',
                  onClick: () => onOpenQuickAction('more', 'map'),
                },
              ].map((action) => {
                const Icon = action.icon;
                return (
                  <button
                    key={action.id}
                    type="button"
                    onClick={action.onClick}
                    aria-label={action.srLabel || action.label}
                    className="rounded-2xl bg-[#FFFDF9] border border-[#e2d5bd] py-2.5 px-1.5 flex flex-col items-center justify-center gap-1.5 shadow-2xs hover:border-[#d4a359] hover:bg-[#FAF6ED] active:scale-95 transition-all cursor-pointer"
                  >
                    <Icon className={`w-5.5 h-5.5 ${action.color} stroke-[2]`} />
                    <span className="text-[10.5px] font-bold text-[#0B3528] leading-tight text-center truncate max-w-full">
                      {action.label}
                    </span>
                    {action.srLabel && <span className="sr-only">{action.srLabel}</span>}
                  </button>
                );
              })}
            </div>
          </section>

          {/* 6. TRIP ESSENTIALS CARD (Interactive, Itinerary-Aware) */}
          <div className="rounded-2xl bg-[#FFFDF9] border border-[#e2d5bd] p-3.5 space-y-2.5 shadow-2xs">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs sm:text-[13px] font-black text-[#0B3528] font-serif">
                <Info className="w-4 h-4 text-[#0B3528]" />
                <span>Trip Essentials</span>
              </div>
              <button
                type="button"
                onClick={() => setEssentialsModalTab('weather')}
                className="text-[10.5px] font-bold text-[#0F5B44] hover:underline cursor-pointer"
              >
                Day-Wise Details →
              </button>
            </div>

            <div className="grid grid-cols-4 divide-x divide-[#e2d5bd]/70 text-center">
              <button
                type="button"
                onClick={() => setEssentialsModalTab('weather')}
                className="px-1 py-1 rounded-xl hover:bg-[#FAF6ED] flex flex-col items-center gap-1 cursor-pointer transition-colors"
              >
                <CloudSun className="w-5 h-5 text-sky-600" />
                <p className="text-[10px] font-black text-[#0B3528]">
                  Weather {weatherSubLabel && <span className="text-[8.5px] text-[#0F5B44]">({weatherSubLabel})</span>}
                </p>
                <p className="text-[9.5px] font-semibold text-[#556960] leading-tight">
                  {weatherSummaryText}
                </p>
              </button>
              <button
                type="button"
                onClick={() => setEssentialsModalTab('dress')}
                className="px-1 py-1 rounded-xl hover:bg-[#FAF6ED] flex flex-col items-center gap-1 cursor-pointer transition-colors"
              >
                <Shirt className="w-5 h-5 text-indigo-500" />
                <p className="text-[10px] font-black text-[#0B3528]">Dress Code</p>
                <p className="text-[9.5px] font-semibold text-[#556960] leading-tight">
                  {dressSummaryText}
                </p>
              </button>
              <button
                type="button"
                onClick={() => setEssentialsModalTab('timings')}
                className="px-1 py-1 rounded-xl hover:bg-[#FAF6ED] flex flex-col items-center gap-1 cursor-pointer transition-colors"
              >
                <Landmark className="w-5 h-5 text-[#D97706]" />
                <p className="text-[10px] font-black text-[#0B3528]">Temple Timings</p>
                <p className="text-[9.5px] font-semibold text-[#556960] leading-tight">
                  {timingsSummaryText}
                </p>
              </button>
              <button
                type="button"
                onClick={() => setEssentialsModalTab('reminders')}
                className="px-1 py-1 rounded-xl hover:bg-[#FAF6ED] flex flex-col items-center gap-1 cursor-pointer transition-colors"
              >
                <Bell className="w-5 h-5 text-rose-500" />
                <p className="text-[10px] font-black text-[#0B3528]">Reminder</p>
                <p className="text-[9.5px] font-semibold text-[#556960] leading-tight">
                  {reminderSummaryText}
                </p>
              </button>
            </div>
          </div>

          <TripEssentialsModal
            isOpen={essentialsModalTab !== null}
            initialTab={essentialsModalTab || 'weather'}
            dayBundles={dayBundles}
            weatherByDate={weatherByDate}
            reminders={reminders}
            tempUnit={tempUnit}
            onClose={() => setEssentialsModalTab(null)}
            onRefreshWeather={handleRefreshDayWeather}
            onUpdateReminders={handleUpdateReminders}
            onTempleVerifiedUpdated={() => setTempleRefreshTick((t) => t + 1)}
          />

          {/* 6B. TRIP DIETARY & ACCESSIBILITY OVERRIDE */}
          <div className="rounded-2xl bg-[#FFFDF9] border border-[#e2d5bd] p-3 flex items-center justify-between gap-2 shadow-2xs">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] font-black text-[#0B3528]">
                  Dietary &amp; Accessibility
                </span>
                <span className="px-1.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-[9px] font-bold text-[#0F5B44]">
                  {tripPrefsOverride.isTripOverride ? 'Trip Override' : 'Profile Default'}
                </span>
              </div>
              <p className="text-[10px] text-[#556960] truncate mt-0.5">
                {tripPrefsOverride.prefs.dietaryPreferences.length +
                  tripPrefsOverride.prefs.foodPreferences.length +
                  tripPrefsOverride.prefs.accessibilityPreferences.length > 0
                  ? [
                      ...tripPrefsOverride.prefs.dietaryPreferences,
                      ...tripPrefsOverride.prefs.foodPreferences,
                      ...tripPrefsOverride.prefs.accessibilityPreferences,
                    ]
                      .slice(0, 4)
                      .join(' · ')
                  : 'No dietary or accessibility filters set'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowTripPrefsModal(true)}
              className="px-2.5 py-1.5 rounded-xl bg-[#FAF6ED] border border-[#e2d5bd] text-[10px] font-black text-[#0B3528] shrink-0 cursor-pointer"
            >
              Customize
            </button>
          </div>

          {showTripPrefsModal && (
            <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
              <div className="w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-[#FDFBF7] p-4 sm:p-5 space-y-3 shadow-2xl border border-[#e2d5bd] max-h-[88vh] overflow-y-auto">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-black text-[#0B3528]">
                    Trip Dietary &amp; Accessibility Override
                  </h3>
                  <button
                    type="button"
                    onClick={() => setShowTripPrefsModal(false)}
                    className="text-xs font-bold text-gray-500 hover:text-gray-800"
                  >
                    Close
                  </button>
                </div>
                <DietaryAccessibilitySelector
                  value={tripPrefsOverride.prefs}
                  onChange={(next) => setTripPrefsOverride({ prefs: next, isTripOverride: true })}
                  noteInputId="trip-pref-accessibility"
                  compact
                />
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#e2d5bd]">
                  <button
                    type="button"
                    onClick={() => {
                      saveTripDietaryOverride(trip.id, null, activeUserId);
                      setTripPrefsOverride({
                        prefs: loadProfileDietaryAccessibility(activeUserId),
                        isTripOverride: false,
                      });
                      setShowTripPrefsModal(false);
                    }}
                    className="px-3 py-2 rounded-xl border border-[#e2d5bd] bg-[#FAF6ED] text-[11px] font-bold text-[#0B3528]"
                  >
                    Use Profile Default
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      saveTripDietaryOverride(trip.id, tripPrefsOverride.prefs, activeUserId);
                      setTripPrefsOverride(prev => ({ ...prev, isTripOverride: true }));
                      setShowTripPrefsModal(false);
                    }}
                    className="px-4 py-2 rounded-xl bg-[#0B3528] text-white text-[11px] font-black"
                  >
                    Save Trip Override
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* 7. BOTTOM MANAGE TRIP CTA */}
          <button
            type="button"
            onClick={onEnterWorkspace}
            className="w-full py-3 rounded-full bg-[#0F5B44] hover:bg-[#0B3528] text-white text-sm font-black flex items-center justify-center gap-2 shadow-sm active:scale-[0.99] transition-all cursor-pointer"
          >
            <Edit3 className="w-4 h-4" />
            <span>Manage Trip</span>
          </button>
        </main>
      </div>
    </div>
  );
};
