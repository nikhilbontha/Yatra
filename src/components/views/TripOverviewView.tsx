'use client';

import React, { useState, useEffect } from 'react';
import { Trip, ItineraryDay, Expense, TripLifecycleStatus } from '@/types/trip';
import {
  Calendar,
  CalendarCheck,
  Clock,
  ArrowLeft,
  Bell,
  Edit3,
  Camera,
  Wallet,
  FileText,
  BedDouble,
  Ticket,
  MapPin,
  CheckSquare,
} from 'lucide-react';
import { formatRupee } from '@/lib/calculations';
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
  const [userAvatar, setUserAvatar] = useState<string>('/images/flow/user-avatar.jpg');

  useEffect(() => {
    const loadAvatar = () => {
      if (typeof window !== 'undefined') {
        const stored = localStorage.getItem('yatra_user_avatar');
        if (stored) setUserAvatar(stored);
      }
    };
    loadAvatar();
    window.addEventListener('yatra_avatar_updated', loadAvatar);
    return () => window.removeEventListener('yatra_avatar_updated', loadAvatar);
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

  // Status & Progress State with Direct Edit Capability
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
    if (stepIdx === 0) {
      newStatus = 'planning';
    } else if (stepIdx === 1) {
      newStatus = 'preparing';
    } else if (stepIdx === 2 || stepIdx === 3) {
      newStatus = 'active';
    } else if (stepIdx === 4) {
      newStatus = 'completed';
    }
    handleUpdateStatus(newStatus);
  };

  const completedDaysCount = (days || []).filter(
    d => d.status === 'Completed' || (d.tasks && d.tasks.length > 0 && d.tasks.every(t => t.isCompleted))
  ).length;
  const totalDaysCount = (days || []).length;
  const dayCompletionPercent = totalDaysCount > 0 ? Math.round((completedDaysCount / totalDaysCount) * 100) : 0;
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
    ? `${currentStatus === 'active' ? 'Traveling' : currentStatus === 'preparing' ? 'Prepare' : 'Planning'} (${progressPercent}% · ${completedDaysCount}/${totalDaysCount} Days)`
    : currentStatus === 'active'
    ? 'Traveling (65%)'
    : currentStatus === 'preparing'
    ? 'Prepare (40%)'
    : 'Planning (25%)';

  const isTamilNadu =
    trip.title?.toLowerCase().includes('tamil nadu') ||
    trip.id === '00000000-0000-4000-8000-000000000002';

  return (
    <div className="relative min-h-screen bg-[#FAF5EA] text-[#192722] flex flex-col justify-between select-none overflow-x-hidden pb-6">
      {/* Corner Mandalas matching authentic aesthetic */}
      <div className="absolute top-0 left-0 w-28 h-28 opacity-25 pointer-events-none rotate-12 z-0">
        <img
          src="/images/mandala-left-wing.png"
          alt=""
          className="w-full h-full object-contain"
        />
      </div>
      <div className="absolute top-0 right-0 w-28 h-28 opacity-25 pointer-events-none -rotate-12 z-0">
        <img
          src="/images/mandala-right-wing.png"
          alt=""
          className="w-full h-full object-contain"
        />
      </div>

      <div className="relative w-full z-10 flex-1 flex flex-col">
        {/* Top App Bar matching Page 02 & Page 04 mockups */}
        <header className="sticky top-0 z-30 bg-[#FAF5EA]/95 backdrop-blur-md px-4 py-2 border-b border-[#e2d5bd]/40">
          <div className="w-full sm:max-w-xl mx-auto flex items-center justify-between gap-3">
            {/* Unique Premium Back Button */}
            <button
              type="button"
              onClick={onBack}
              className="group relative w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-white/95 border border-[#e2d5bd] shadow-[0_2px_8px_rgba(12,64,48,0.08)] flex items-center justify-center text-[#0c4030] hover:bg-[#FFFDF8] hover:border-[#d4a359] hover:shadow-[0_4px_14px_rgba(212,163,89,0.25)] active:scale-90 transition-all duration-200 cursor-pointer touch-manipulation"
              aria-label="Back to My Trips"
              title="Back to My Trips"
            >
              <ArrowLeft className="w-5 h-5 text-[#0c4030] stroke-[2.4] transition-transform duration-200 group-hover:-translate-x-0.5" />
            </button>

            {/* Center Brand */}
            <div className="flex flex-col items-center">
              <div className="flex items-center gap-1.5">
                <svg className="w-7 h-4 text-[#0c4030]" viewBox="0 0 100 45" fill="none">
                  <path
                    d="M10 40 L35 15 L50 28 L72 8 L95 40 Z"
                    stroke="#0c4030"
                    strokeWidth="4"
                    fill="none"
                  />
                  <path d="M72 8 L72 2" stroke="#d97706" strokeWidth="3" />
                  <path d="M72 2 Q78 4 82 2 Q78 8 72 7 Z" fill="#ea580c" />
                </svg>
                <span className="text-xl font-black text-[#0c4030] tracking-wider font-serif leading-none">
                  NIKDHARA
                </span>
              </div>
              <div className="flex items-center gap-1 mt-0.5">
                <span className="w-3 h-[1px] bg-[#d4a359]/70" />
                <span className="text-[10px] leading-none text-[#b47b18]">🪷</span>
                <span className="w-3 h-[1px] bg-[#d4a359]/70" />
              </div>
              <span className="text-[9px] font-semibold text-[#556960] tracking-widest uppercase mt-0.5">
                Plan • Travel • Remember
              </span>
            </div>

            {/* Right Action: Full Profile Avatar */}
            <div className="flex items-center justify-end">
              <div
                className="w-10 h-10 rounded-full overflow-hidden border-2 border-[#d4af37] shadow-sm cursor-pointer bg-amber-900 active:scale-95 transition-transform"
                title="Pilgrim Profile & Settings"
                role="button"
                tabIndex={0}
                onClick={onOpenProfile || onBack}
              >
                <img
                  src={userAvatar}
                  alt="Pilgrim Avatar"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
          </div>
        </header>

        {/* Section Heading */}
        <div className="flex items-center justify-center gap-2 pt-2.5 pb-1.5">
          <span className="w-6 sm:w-10 h-[1px] bg-[#d4a359]/70" />
          <h1 className="text-xs sm:text-sm font-extrabold text-[#0B3528] tracking-widest uppercase font-serif">
            — Trip Overview —
          </h1>
          <span className="w-6 sm:w-10 h-[1px] bg-[#d4a359]/70" />
        </div>

        {/* Main Content Area */}
        <main className="w-full sm:max-w-xl mx-auto px-3 sm:px-4 space-y-2.5 pb-2">
          {/* =========================================================================
              CARD 1: HERO CARD (Title, Dates, Best Temple Emblem & Coastal Artwork)
              ========================================================================= */}
          <div className="relative w-full rounded-[22px] overflow-hidden border border-[#e2d5bd] shadow-[0_4px_16px_rgba(0,0,0,0.03)] bg-[#FFFDF8]">
            {isTamilNadu ? (
              <div className="relative aspect-[632/193]">
                <img
                  src="/images/flow/card1_exact_perfect.jpg"
                  alt={trip.title}
                  className="w-full h-full object-cover pointer-events-none select-none"
                />
                <span className="sr-only">
                  {trip.title} - 10 Dec 2026 to 18 Dec 2026, 9 Days
                </span>
              </div>
            ) : (
              <div className="relative aspect-[632/193] p-4 sm:p-5 flex items-start justify-between gap-3 overflow-hidden">
                {/* Left Content */}
                <div className="relative z-10 flex-1 min-w-0 space-y-1">
                  <div className="flex items-start gap-2.5">
                    <img
                      src="/images/flow/best_golden_temple_emblem.png"
                      alt=""
                      className="w-7 sm:w-8 h-9 sm:h-10 shrink-0 object-contain mt-0.5"
                    />
                    <h2 className="text-base sm:text-lg font-black text-[#0B3528] tracking-tight font-serif leading-tight">
                      {trip.title}
                    </h2>
                  </div>
                  <p className="text-[11px] sm:text-xs font-semibold text-[#556960] tracking-wide pl-0.5">
                    {trip.tags ? trip.tags.join(' • ') : 'Jyotirlingas • Temples • Heritage • Nature'}
                  </p>

                  {/* Dates & Duration Banner */}
                  <div className="inline-flex items-center gap-2 p-1.5 sm:p-2 rounded-xl bg-amber-50/70 border border-[#d4a359]/40 mt-1.5 text-[10.5px] sm:text-[11px] text-[#0B3528] font-bold shadow-2xs">
                    <div className="flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5 text-[#C06206]" />
                      <span>{formatDateDisplay(trip.startDate, trip.endDate)}</span>
                    </div>
                    <span className="text-gray-300">|</span>
                    <div className="flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5 text-[#C06206]" />
                      <span>{durationDays} Days</span>
                    </div>
                  </div>
                </div>

                {/* Right Temple Artwork Bleed with Gradient Fade */}
                <div className="absolute right-0 top-0 bottom-0 w-[42%] overflow-hidden">
                  <img
                    src={
                      trip.id === '00000000-0000-4000-8000-000000000001'
                        ? '/images/flow/card1-photo.jpg'
                        : trip.coverImage && !trip.coverImage.includes('page02-my-trips')
                        ? trip.coverImage
                        : '/images/flow/card1-photo.jpg'
                    }
                    alt={trip.title}
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-r from-[#FFFDF8] via-[#FFFDF8]/30 to-transparent pointer-events-none" />
                </div>
              </div>
            )}
          </div>

          {/* =========================================================================
              CARD 2: TRIP PROGRESS CARD (With Prepare Option & Direct Edit)
              ========================================================================= */}
          <div className="relative w-full rounded-[20px] border border-[#e2d5bd] shadow-[0_4px_14px_rgba(0,0,0,0.03)] bg-[#FFFDF8] p-3.5 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-extrabold text-[#0B3528] font-serif text-[13px]">
                Trip Progress
              </span>

              {/* Status Badge with Edit Trigger */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setIsEditingStatus(!isEditingStatus)}
                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10.5px] font-extrabold bg-[#FDECD4] hover:bg-[#FCE3C0] text-[#B55708] border border-[#F6D8A8] transition-colors cursor-pointer active:scale-95 touch-manipulation"
                  title="Tap to change trip progress"
                >
                  <Clock className="w-3 h-3 stroke-[2.5]" />
                  <span>{progressLabel}</span>
                  <Edit3 className="w-2.5 h-2.5 ml-0.5 opacity-70" />
                </button>

                {/* Status Dropdown Popover with Prepare Option */}
                {isEditingStatus && (
                  <div className="absolute right-0 top-7 z-40 bg-white rounded-xl shadow-xl border border-[#e2d5bd] py-1 text-xs min-w-[175px] animate-in fade-in zoom-in-95">
                    <div className="px-3 py-1 font-bold text-gray-400 text-[10px] uppercase border-b border-gray-100">
                      Set Progress
                    </div>
                    <button
                      type="button"
                      onClick={() => handleUpdateStatus('planning')}
                      className="w-full text-left px-3 py-1.5 hover:bg-amber-50 flex items-center justify-between font-bold text-[#B55708]"
                    >
                      <span>⏱ Planning (25%)</span>
                      {currentStatus === 'planning' && <span>✓</span>}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleUpdateStatus('preparing')}
                      className="w-full text-left px-3 py-1.5 hover:bg-amber-50 flex items-center justify-between font-bold text-[#D97706]"
                    >
                      <span>🧭 Prepare (40%)</span>
                      {currentStatus === 'preparing' && <span>✓</span>}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleUpdateStatus('active')}
                      className="w-full text-left px-3 py-1.5 hover:bg-amber-50 flex items-center justify-between font-bold text-[#0369A1]"
                    >
                      <span>🧭 Traveling (65%)</span>
                      {currentStatus === 'active' && <span>✓</span>}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleUpdateStatus('completed')}
                      className="w-full text-left px-3 py-1.5 hover:bg-amber-50 flex items-center justify-between font-bold text-[#167946]"
                    >
                      <span>✓ Completed (100%)</span>
                      {currentStatus === 'completed' && <span>✓</span>}
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Stepper Dots & Line (Directly Clickable) */}
            <div className="relative flex items-center justify-between pt-1.5 px-2">
              <div className="absolute top-1/2 left-5 right-5 h-1 -translate-y-1/2 bg-gray-200 z-0">
                <div
                  className="h-full bg-gradient-to-r from-emerald-600 to-amber-500 rounded-full transition-all duration-300"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>

              {['Plan', 'Prepare', 'Travel', 'Explore', 'Complete'].map((step, idx) => {
                const isPassed =
                  isCompleted ||
                  (currentStatus === 'active' && idx <= 2) ||
                  (currentStatus === 'preparing' && idx === 0) ||
                  (currentStatus === 'planning' && idx === 0);

                const isActive =
                  (!isCompleted && currentStatus === 'planning' && idx === 1) ||
                  (!isCompleted && currentStatus === 'preparing' && idx === 1) ||
                  (!isCompleted && currentStatus === 'active' && idx === 3);

                return (
                  <button
                    key={step}
                    type="button"
                    onClick={() => handleSelectStep(idx)}
                    className="relative z-10 flex flex-col items-center group cursor-pointer touch-manipulation focus:outline-none"
                    title={`Click to set stage to ${step}`}
                  >
                    <div
                      className={`w-5.5 h-5.5 rounded-full flex items-center justify-center text-[10px] font-bold transition-all ${
                        isPassed
                          ? 'bg-[#167946] text-white shadow-2xs'
                          : isActive
                          ? 'border-2 border-[#D97706] bg-white ring-3 ring-amber-100 ring-offset-1'
                          : 'bg-white border-2 border-gray-300 text-gray-400 group-hover:border-amber-400'
                      }`}
                    >
                      {isPassed ? (
                        '✓'
                      ) : isActive ? (
                        <span className="w-2.5 h-2.5 rounded-full bg-[#D97706]" />
                      ) : null}
                    </div>
                    <span className="text-[9.5px] font-bold text-gray-600 mt-1 group-hover:text-amber-800 transition-colors">
                      {step}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* =========================================================================
              CARD 3: STATS CARD (Clean Illustrated Icons, Always Budget (Target))
              ========================================================================= */}
          <div className="relative w-full rounded-[20px] overflow-hidden border border-[#e2d5bd] shadow-[0_4px_14px_rgba(0,0,0,0.03)] bg-[#FFFDF8]">
            <div className="p-3 sm:p-3.5 grid grid-cols-3 divide-x divide-gray-100 items-center">
              {/* Col 1: Destinations */}
              <div className="px-1 flex items-center justify-center gap-2 sm:gap-2.5">
                <img
                  src="/images/flow/clean_stat_icon_temple.png"
                  alt=""
                  className="w-7 sm:w-8 h-7 sm:h-8 object-contain shrink-0"
                />
                <div className="text-left">
                  <span className="block text-base sm:text-lg font-black text-[#0B3528] leading-tight">
                    {trip.placesCount || days.length || 19}
                  </span>
                  <span className="text-[10px] sm:text-[11px] text-gray-500 font-bold block leading-tight">
                    Destinations
                  </span>
                </div>
              </div>

              {/* Col 2: Budget (Target) + Remaining Balance */}
              <div className="px-1 flex items-center justify-center gap-2 sm:gap-2.5">
                <img
                  src="/images/flow/clean_stat_icon_budget.png"
                  alt=""
                  className="w-7 sm:w-8 h-7 sm:h-8 object-contain shrink-0"
                />
                <div className="text-left">
                  <span className="block text-base sm:text-lg font-black text-[#0B3528] leading-tight">
                    {formatRupee(trip.totalBudget || 10000)}
                  </span>
                  <span className="text-[10px] sm:text-[11px] text-gray-500 font-bold block leading-tight">
                    Budget (Target)
                  </span>
                  {(() => {
                    const spent = (expenses || [])
                      .filter(e => !e.isCashInflow && (!e.tripId || e.tripId === trip.id))
                      .reduce((sum, e) => sum + Number(e.amount || 0), 0);
                    const remaining = (trip.totalBudget || 10000) - spent;
                    return (
                      <span className={`text-[10px] font-extrabold block leading-tight mt-0.5 ${remaining >= 0 ? 'text-emerald-700' : 'text-rose-600'}`}>
                        Bal: {formatRupee(remaining)}
                      </span>
                    );
                  })()}
                </div>
              </div>

              {/* Col 3: Days */}
              <div className="px-1 flex items-center justify-center gap-2 sm:gap-2.5">
                <img
                  src="/images/flow/clean_stat_icon_days.png"
                  alt=""
                  className="w-7 sm:w-8 h-7 sm:h-8 object-contain shrink-0"
                />
                <div className="text-left">
                  <span className="block text-base sm:text-lg font-black text-[#0B3528] leading-tight">
                    {durationDays}
                  </span>
                  <span className="text-[10px] sm:text-[11px] text-gray-500 font-bold block leading-tight">
                    Days
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* =========================================================================
              QUICK ACTIONS SECTION (3D Animated 4x2 Sacred Card Grid)
              ========================================================================= */}
          <section className="space-y-2.5 pt-1 select-none">
            <div className="flex items-center justify-between px-0.5">
              <h3 className="text-sm sm:text-base font-black text-[#0B3528] font-serif tracking-tight">
                Quick Actions
              </h3>
              <span className="text-[10.5px] font-bold text-[#9a6312] uppercase tracking-wider">
                Tap to Open
              </span>
            </div>

            <div className="grid grid-cols-4 gap-2 sm:gap-2.5">
              {[
                {
                  id: 'itinerary',
                  label: 'Itinerary',
                  icon: CalendarCheck,
                  onClick: () => onOpenQuickAction('itinerary'),
                },
                {
                  id: 'budget',
                  label: 'Budget',
                  icon: Wallet,
                  onClick: () => onOpenQuickAction('budget'),
                },
                {
                  id: 'documents',
                  label: 'Documents',
                  icon: FileText,
                  onClick: () => onOpenQuickAction('documents'),
                },
                {
                  id: 'accommodation',
                  label: 'Stay',
                  srLabel: 'Accommodation',
                  icon: BedDouble,
                  onClick: () => onOpenQuickAction('accommodation'),
                },
                {
                  id: 'tickets',
                  label: 'Tickets',
                  icon: Ticket,
                  onClick: () => onOpenQuickAction('tickets'),
                },
                {
                  id: 'places',
                  label: 'Places',
                  icon: MapPin,
                  onClick: () => onOpenQuickAction('more', 'places'),
                },
                {
                  id: 'checklist',
                  label: 'Checklist',
                  icon: CheckSquare,
                  onClick: () => onOpenQuickAction('more', 'checklists'),
                },
                {
                  id: 'memories',
                  label: 'Memories',
                  srLabel: 'Notes',
                  icon: Camera,
                  onClick: () => onOpenQuickAction('more', 'notes'),
                },
              ].map((action, idx) => {
                const Icon = action.icon;
                return (
                  <button
                    key={action.id}
                    type="button"
                    onClick={action.onClick}
                    aria-label={action.srLabel || action.label}
                    title={action.srLabel || action.label}
                    className="group relative rounded-2xl overflow-hidden bg-gradient-to-b from-[#FFFDF8] via-[#FCF6E8] to-[#F4E6CA] border border-[#e2d1b1] py-3 px-1.5 flex flex-col items-center justify-center gap-1.5 shadow-[0_5px_0_#d9c6a3,0_8px_16px_rgba(12,64,48,0.08)] hover:-translate-y-1 hover:shadow-[0_7px_0_#d9c6a3,0_12px_22px_rgba(12,64,48,0.14)] active:translate-y-1 active:shadow-[0_2px_0_#d9c6a3] transition-all duration-200 cursor-pointer touch-manipulation shimmer-sheen"
                    style={{ animationDelay: `${idx * 40}ms` }}
                  >
                    {/* Subtle Bottom Scenic Hills Accent */}
                    <svg
                      viewBox="0 0 120 26"
                      preserveAspectRatio="none"
                      className="absolute bottom-0 inset-x-0 w-full h-4 text-[#0c4030]/10 fill-current pointer-events-none"
                      aria-hidden="true"
                    >
                      <path d="M0,26 L0,16 Q25,6 55,15 T120,11 L120,26 Z" />
                    </svg>

                    <div className="relative z-10 w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-gradient-to-br from-amber-50 to-orange-100/90 border border-amber-300/70 flex items-center justify-center text-[#c05606] shadow-2xs group-hover:scale-110 group-hover:rotate-3 transition-transform duration-200">
                      <Icon className="w-4.5 h-4.5 sm:w-5 sm:h-5 stroke-[2.2]" />
                    </div>

                    <span className="relative z-10 text-[10.5px] sm:text-xs font-extrabold text-[#0B3528] leading-none tracking-tight truncate max-w-full">
                      {action.label}
                    </span>
                    {action.srLabel && <span className="sr-only">{action.srLabel}</span>}
                  </button>
                );
              })}
            </div>
          </section>
        </main>
      </div>
    </div>
  );
};
