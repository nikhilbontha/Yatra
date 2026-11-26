'use client';

import React from 'react';
import { Trip } from '@/types/trip';
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Clock,
  Plus,
  ChevronRight,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';

interface TripSwitcherViewProps {
  trips: Trip[];
  activeTripId: string;
  onBack: () => void;
  onSelectTrip: (tripId: string) => void;
  onOpenCreateTrip: () => void;
}

export const TripSwitcherView: React.FC<TripSwitcherViewProps> = ({
  trips,
  activeTripId,
  onBack,
  onSelectTrip,
  onOpenCreateTrip,
}) => {
  const formatDateDisplay = (start?: string, end?: string) => {
    if (!start) return 'Dates pending';
    try {
      const s = new Date(start + 'T12:00:00');
      const sFormatted = s.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
      if (!end) return sFormatted;
      const e = new Date(end + 'T12:00:00');
      const eFormatted = e.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
      return `${sFormatted} – ${eFormatted}`;
    } catch {
      return `${start} to ${end || ''}`;
    }
  };

  return (
    <div className="min-h-screen bg-[#FFFDF9] text-[#192722] flex flex-col justify-between pb-10">
      {/* Top Header */}
      <div>
        <header className="sticky top-0 z-30 bg-[#FFFDF9]/95 backdrop-blur-md border-b border-[#d4a359]/30 px-3.5 sm:px-6 py-2.5">
          <div className="max-w-md sm:max-w-xl mx-auto flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={onBack}
              className="w-9 h-9 rounded-full hover:bg-emerald-50 text-[#0c4030] flex items-center justify-center transition-colors cursor-pointer touch-manipulation"
              aria-label="Back"
            >
              <ArrowLeft className="w-5 h-5 stroke-[2.2]" />
            </button>

            {/* Center Brand */}
            <div className="flex flex-col items-center">
              <div className="flex items-center gap-1.5">
                <svg className="w-5 h-3 text-[#0c4030]" viewBox="0 0 100 45" fill="none">
                  <path d="M10 40 L35 15 L50 28 L72 8 L95 40 Z" stroke="#0c4030" strokeWidth="4" fill="none" />
                  <path d="M72 8 L72 2" stroke="#d97706" strokeWidth="3" />
                  <path d="M72 2 Q78 4 82 2 Q78 8 72 7 Z" fill="#ea580c" />
                </svg>
                <span className="text-lg font-black text-[#0c4030] tracking-wider font-serif leading-none">
                  NIKDHARA
                </span>
              </div>
              <span className="text-[8.5px] font-semibold text-[#556960] tracking-widest uppercase">
                Plan • Travel • Remember
              </span>
            </div>

            <div className="w-9" />
          </div>
        </header>

        {/* Main Content */}
        <main className="max-w-md sm:max-w-xl mx-auto w-full px-3.5 sm:px-6 pt-4 space-y-4">
          {/* Title Header */}
          <div className="text-center space-y-1">
            <h2 className="text-2xl sm:text-3xl font-black text-[#0c4030] tracking-tight font-serif">
              Switch Trip
            </h2>
            <div className="flex items-center justify-center gap-1.5 pt-0.5">
              <span className="w-6 h-[1px] bg-[#d4a359]/70" />
              <span className="text-[#b47b18] text-xs">🪷</span>
              <span className="w-6 h-[1px] bg-[#d4a359]/70" />
            </div>
            <p className="text-xs text-[#556960]">
              Choose a trip to continue or create a new one.
            </p>
          </div>

          {/* Trips List */}
          <div className="space-y-3 pt-2">
            {trips.map(tripItem => {
              const isActive = tripItem.id === activeTripId;
              const isCompleted = tripItem.status === 'completed';

              return (
                <button
                  key={tripItem.id}
                  type="button"
                  onClick={() => onSelectTrip(tripItem.id)}
                  className={`w-full text-left p-3.5 sm:p-4 rounded-3xl border-2 transition-all flex items-center justify-between gap-3 shadow-xs cursor-pointer touch-manipulation group ${
                    isActive
                      ? 'border-[#C06206] bg-amber-50/40 ring-2 ring-[#C06206]/20'
                      : 'border-[#e5ebe7] bg-white hover:border-[#0c4030]/50'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {/* Thumbnail */}
                    <div className="relative w-16 h-16 sm:w-20 sm:h-20 shrink-0 rounded-2xl overflow-hidden bg-gray-100 border border-gray-200">
                      <img
                        src={tripItem.coverImage || '/images/flow/page04-trip-overview.jpg'}
                        alt={tripItem.title}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                      />
                    </div>

                    {/* Details */}
                    <div className="space-y-1 min-w-0">
                      <h3 className="text-sm sm:text-base font-black text-[#0c4030] truncate font-serif">
                        {tripItem.title}
                      </h3>

                      <div className="flex items-center gap-1.5 text-[11px] text-[#556960] font-semibold">
                        <Calendar className="w-3 h-3 text-[#b47b18]" />
                        <span>{formatDateDisplay(tripItem.startDate, tripItem.endDate)}</span>
                      </div>

                      <div className="pt-0.5">
                        {isCompleted ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-50 text-emerald-800 border border-emerald-200">
                            <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                            <span>Completed</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-50 text-amber-800 border border-amber-200">
                            <Clock className="w-3 h-3 text-amber-600" />
                            <span>Planning</span>
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Radio / Checkmark Indicator */}
                  <div className="shrink-0 pl-1">
                    {isActive ? (
                      <div className="w-6 h-6 rounded-full bg-[#C06206] text-white flex items-center justify-center shadow-xs">
                        <CheckCircle2 className="w-4 h-4 stroke-[2.5]" />
                      </div>
                    ) : (
                      <div className="w-6 h-6 rounded-full border-2 border-gray-300 group-hover:border-[#0c4030] transition-colors" />
                    )}
                  </div>
                </button>
              );
            })}

            {/* Create New Trip Dashed Card */}
            <button
              type="button"
              onClick={onOpenCreateTrip}
              className="w-full text-left p-4 rounded-3xl border-2 border-dashed border-[#d4a359] bg-[#FFFDF9] hover:bg-amber-50/50 transition-all flex items-center justify-between gap-3 cursor-pointer touch-manipulation group"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-amber-100/70 text-[#b47b18] flex items-center justify-center font-bold text-lg group-hover:scale-105 transition-transform">
                  <Plus className="w-5 h-5 stroke-[3]" />
                </div>
                <div>
                  <h4 className="text-sm font-extrabold text-[#0c4030]">Create New Trip</h4>
                  <p className="text-[11px] text-[#556960]">
                    Plan another journey, add dates, destinations and more.
                  </p>
                </div>
              </div>
              <ChevronRight className="w-5 h-5 text-gray-400 group-hover:text-[#0c4030] transition-colors shrink-0" />
            </button>
          </div>
        </main>
      </div>

      {/* Bottom Scenic Artwork Vignette */}
      <div className="max-w-md sm:max-w-xl mx-auto w-full px-3.5 sm:px-6 pt-6">
        <div className="relative w-full aspect-16/7 rounded-3xl overflow-hidden border border-[#d4a359]/30 shadow-2xs bg-gradient-to-t from-emerald-50 to-amber-50 flex items-end justify-center">
          <img
            src="/images/flow/page05-switch-trip.jpg"
            alt="NIKDHARA Mountain Sunrise"
            className="w-full h-full object-cover object-bottom opacity-85"
          />
        </div>
      </div>
    </div>
  );
};
