'use client';

import React, { useEffect, useState } from 'react';
import { Trip, TripLifecycleStatus, Expense } from '@/types/trip';
import { CONFIRMED_TRIP_ID, db } from '@/lib/db';
import {
  Calendar,
  Compass,
  MapPin,
  Plus,
  CheckCircle2,
  Settings,
  Trash2,
  ArrowRight,
  ShieldCheck,
  Wallet,
  Clock,
  Sparkles,
  Layers,
} from 'lucide-react';
import { formatRupee } from '@/lib/calculations';

interface MyTripsViewProps {
  trips: Trip[];
  expenses?: Expense[];
  activeTripId: string;
  onSelectTrip: (tripId: string) => void;
  onCreateTrip: () => void;
  onEditTrip: (trip: Trip) => void;
  onDeleteTrip?: (tripId: string) => void;
}

export const MyTripsView: React.FC<MyTripsViewProps> = ({
  trips,
  expenses: propExpenses,
  activeTripId,
  onSelectTrip,
  onCreateTrip,
  onEditTrip,
  onDeleteTrip,
}) => {
  const [allExpenses, setAllExpenses] = useState<Expense[]>(propExpenses || []);

  useEffect(() => {
    if (propExpenses && propExpenses.length > 0) {
      setAllExpenses(propExpenses);
      return;
    }
    db.expenses.toArray().then((rows) => setAllExpenses(rows)).catch(() => {});
  }, [propExpenses]);

  const getRemainingBalance = (t: Trip) => {
    const spent = allExpenses
      .filter((e) => e.tripId === t.id && !e.isCashInflow)
      .reduce((sum, e) => sum + Number(e.amount || 0), 0);
    return (t.totalBudget || 0) - spent;
  };
  const getStatusBadge = (status?: TripLifecycleStatus, isActive?: boolean) => {
    if (isActive) {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-extrabold bg-emerald-50 text-emerald-800 border border-emerald-300 shadow-2xs">
          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
          Active Yatra
        </span>
      );
    }
    switch (status) {
      case 'active':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
            Traveling
          </span>
        );
      case 'upcoming':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
            <Clock className="w-3 h-3 text-blue-600" />
            Upcoming
          </span>
        );
      case 'completed':
      case 'archived':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
            <CheckCircle2 className="w-3 h-3 text-amber-600" />
            Completed Vault
          </span>
        );
      case 'planning':
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-50/80 text-amber-700 border border-amber-200">
            <Compass className="w-3 h-3 text-amber-600" />
            Planning
          </span>
        );
    }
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

  const formatDateDisplay = (dateStr?: string) => {
    if (!dateStr) return '';
    try {
      const parts = dateStr.split('-').map(Number);
      const d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
      return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
    } catch {
      return dateStr;
    }
  };

  return (
    <div className="space-y-4 sm:space-y-6 pb-20">
      {/* Ornate Header Banner */}
      <div className="relative rounded-3xl overflow-hidden border-2 border-[#d4a359]/70 bg-gradient-to-r from-[#FFFDF9] via-[#FFFBF2] to-[#FFFDF9] p-4 sm:p-6 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="text-[#b47b18] text-base">🛕</span>
              <h2 className="text-lg sm:text-2xl font-black text-[#0c4030] tracking-tight font-serif">
                My NIKDHARA Journeys
              </h2>
            </div>
            <p className="text-xs sm:text-sm text-[#4b5563] max-w-xl font-medium">
              Manage multiple pilgrimages independently. Switch trips at any time without losing itinerary schedules, tickets, or recorded expenses.
            </p>
          </div>

          <button
            type="button"
            onClick={onCreateTrip}
            className="inline-flex items-center justify-center gap-2 px-4 sm:px-5 py-2.5 rounded-2xl bg-gradient-to-r from-[#0F5B44] to-[#0A4533] text-white text-xs sm:text-sm font-bold shadow-md hover:from-[#136c52] hover:to-[#0e5640] transition-all card-press-3d cursor-pointer self-start sm:self-auto"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" />
            <span>Create New Trip</span>
          </button>
        </div>

        {/* Quick Stats Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mt-4 pt-4 border-t border-[#d4a359]/30">
          <div className="bg-white/80 rounded-2xl p-2.5 border border-[#e5ebe7] text-center">
            <span className="block text-[10px] text-gray-500 font-bold uppercase tracking-wider">Total Trips</span>
            <span className="text-base sm:text-lg font-black text-[#0F5B44]">{trips.length}</span>
          </div>
          <div className="bg-white/80 rounded-2xl p-2.5 border border-[#e5ebe7] text-center">
            <span className="block text-[10px] text-gray-500 font-bold uppercase tracking-wider">Active Trip</span>
            <span className="text-xs sm:text-sm font-black text-gray-900 truncate block mt-0.5">
              {trips.find(t => t.id === activeTripId)?.title.slice(0, 18) || 'None'}
            </span>
          </div>
          <div className="bg-white/80 rounded-2xl p-2.5 border border-[#e5ebe7] text-center">
            <span className="block text-[10px] text-gray-500 font-bold uppercase tracking-wider">Canonical Vault</span>
            <span className="text-xs sm:text-sm font-black text-amber-800 flex items-center justify-center gap-1 mt-0.5">
              <ShieldCheck className="w-3.5 h-3.5 text-amber-600" />
              19-Day Protected
            </span>
          </div>
          <div className="bg-white/80 rounded-2xl p-2.5 border border-[#e5ebe7] text-center">
            <span className="block text-[10px] text-gray-500 font-bold uppercase tracking-wider">Multi-Trip Isolation</span>
            <span className="text-xs sm:text-sm font-black text-emerald-700 flex items-center justify-center gap-1 mt-0.5">
              <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
              100% Offline
            </span>
          </div>
        </div>
      </div>

      {/* Trips Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 sm:gap-4">
        {trips.map(t => {
          const isActive = t.id === activeTripId;
          const isCanonicalJyotirlinga = t.id === CONFIRMED_TRIP_ID;
          const durationDays = calculateDaysCount(t.startDate, t.endDate);

          return (
            <div
              key={t.id}
              className={`relative rounded-3xl p-4 sm:p-5 transition-all bg-white border ${
                isActive
                  ? 'border-2 border-[#0F5B44] ring-2 ring-[#0F5B44]/20 shadow-md'
                  : 'border-[#e5ebe7] shadow-xs hover:border-[#0F5B44]/50 hover:shadow-sm'
              }`}
            >
              {/* Card Top: Badges & Protection */}
              <div className="flex items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-2 flex-wrap">
                  {getStatusBadge(t.status, isActive)}
                  {isCanonicalJyotirlinga && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-900 border border-amber-200">
                      <ShieldCheck className="w-3 h-3 text-amber-600" />
                      Original Jyotirlinga Yatra
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onEditTrip(t)}
                    className="p-1.5 rounded-xl hover:bg-gray-100 text-gray-500 hover:text-gray-900 transition-colors"
                    title="Edit Trip Settings & Budget"
                    aria-label={`Edit ${t.title}`}
                  >
                    <Settings className="w-4 h-4" />
                  </button>
                  {!isCanonicalJyotirlinga && onDeleteTrip && (
                    <button
                      type="button"
                      onClick={() => onDeleteTrip(t.id)}
                      className="p-1.5 rounded-xl hover:bg-red-50 text-gray-400 hover:text-red-600 transition-colors"
                      title="Delete Trip"
                      aria-label={`Delete ${t.title}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>

              {/* Title & Route */}
              <div className="space-y-1 mb-3.5">
                <h3 className="text-base sm:text-lg font-black text-gray-900 tracking-tight font-serif">
                  {t.title}
                </h3>
                <div className="flex items-center gap-1.5 text-xs text-[#4b5563] font-medium">
                  <MapPin className="w-3.5 h-3.5 text-[#0F5B44] shrink-0" />
                  <span>{t.origin || 'Origin'}</span>
                  <ArrowRight className="w-3 h-3 text-gray-400 shrink-0" />
                  <span>{t.destination || 'Destination'}</span>
                </div>
              </div>

              {/* Dates & Duration Banner */}
              <div className="flex items-center justify-between gap-2 p-2.5 rounded-2xl bg-gray-50 border border-gray-100 mb-3.5 text-xs">
                <div className="flex items-center gap-1.5 text-gray-700 font-semibold">
                  <Calendar className="w-3.5 h-3.5 text-[#b47b18]" />
                  <span>
                    {formatDateDisplay(t.startDate)} → {formatDateDisplay(t.endDate)}
                  </span>
                </div>
                <span className="font-bold text-[#0F5B44] shrink-0 bg-emerald-50 px-2 py-0.5 rounded-lg border border-emerald-100">
                  {durationDays} {durationDays === 1 ? 'Day' : 'Days'}
                </span>
              </div>

              {/* Budget Strip */}
              <div className="grid grid-cols-3 gap-2 mb-4 text-xs">
                <div className="p-2 rounded-xl bg-amber-50/70 border border-amber-100">
                  <span className="block text-[10px] text-gray-500 font-bold uppercase">Total Budget</span>
                  <span className="font-extrabold text-amber-900">
                    {t.totalBudget && t.totalBudget > 0 ? formatRupee(t.totalBudget) : 'Not set'}
                  </span>
                </div>
                <div className="p-2 rounded-xl bg-blue-50/70 border border-blue-100">
                  <span className="block text-[10px] text-gray-500 font-bold uppercase">Remaining</span>
                  <span className={`font-extrabold ${getRemainingBalance(t) >= 0 ? 'text-blue-900' : 'text-rose-700'}`}>
                    {formatRupee(getRemainingBalance(t))}
                  </span>
                </div>
                <div className="p-2 rounded-xl bg-emerald-50/70 border border-emerald-100">
                  <span className="block text-[10px] text-gray-500 font-bold uppercase">Reserve</span>
                  <span className="font-extrabold text-emerald-900">
                    {t.emergencyReserve && t.emergencyReserve > 0 ? formatRupee(t.emergencyReserve) : '₹0'}
                  </span>
                </div>
              </div>

              {/* Footer Button: Switch / Active */}
              {isActive ? (
                <div className="w-full py-2.5 px-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center justify-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  <span>Currently Active Trip</span>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => onSelectTrip(t.id)}
                  className="w-full py-2.5 px-4 rounded-xl bg-[#0F5B44] hover:bg-[#136c52] text-white text-xs font-bold flex items-center justify-center gap-2 transition-all card-press-3d cursor-pointer shadow-xs"
                >
                  <Compass className="w-4 h-4" />
                  <span>Open This Trip</span>
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
