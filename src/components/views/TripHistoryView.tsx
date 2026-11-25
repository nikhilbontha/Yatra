'use client';

import React, { useState } from 'react';
import { Trip } from '@/types/trip';
import {
  ArrowLeft,
  Calendar,
  MapPin,
  Search,
  Filter,
  CheckCircle2,
  Star,
  Camera,
  Wallet,
  ArrowRight,
  Sparkles,
} from 'lucide-react';
import { formatRupee } from '@/lib/calculations';

interface TripHistoryViewProps {
  trips: Trip[];
  onBack: () => void;
  onSelectTrip: (tripId: string) => void;
  onOpenTripOverview: (tripId: string) => void;
}

type FilterType = 'all' | 'completed' | 'upcoming' | 'drafts';

export const TripHistoryView: React.FC<TripHistoryViewProps> = ({
  trips,
  onBack,
  onSelectTrip,
  onOpenTripOverview,
}) => {
  const [activeFilter, setActiveFilter] = useState<FilterType>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearchOpen, setIsSearchOpen] = useState(false);

  const completedCount = trips.filter(t => t.status === 'completed').length;
  const upcomingCount = trips.filter(t => t.status === 'upcoming' || t.status === 'planning').length;

  const filteredTrips = trips.filter(t => {
    if (activeFilter === 'completed' && t.status !== 'completed') return false;
    if (activeFilter === 'upcoming' && t.status !== 'upcoming' && t.status !== 'planning') return false;
    if (activeFilter === 'drafts' && t.status !== 'planning') return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      return (
        t.title.toLowerCase().includes(q) ||
        (t.origin && t.origin.toLowerCase().includes(q)) ||
        (t.destination && t.destination.toLowerCase().includes(q))
      );
    }
    return true;
  });

  const formatDateDisplay = (start?: string, end?: string) => {
    if (!start) return 'Dates recorded';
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
    <div className="min-h-screen bg-[#FFFDF9] text-[#192722] flex flex-col pb-20">
      {/* Top Header */}
      <header className="sticky top-0 z-30 bg-[#FFFDF9]/95 backdrop-blur-md border-b border-[#d4a359]/30 px-3.5 sm:px-6 py-2.5">
        <div className="max-w-md sm:max-w-xl lg:max-w-3xl mx-auto flex items-center justify-between gap-3">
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
                YATRA
              </span>
            </div>
            <span className="text-[8.5px] font-semibold text-[#556960] tracking-widest uppercase">
              Plan • Travel • Remember
            </span>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setIsSearchOpen(prev => !prev)}
              className="w-8 h-8 rounded-full hover:bg-emerald-50 text-[#0c4030] flex items-center justify-center cursor-pointer"
              aria-label="Search Trips"
            >
              <Search className="w-4 h-4 stroke-[2.2]" />
            </button>
            <button
              type="button"
              className="w-8 h-8 rounded-full hover:bg-emerald-50 text-[#0c4030] flex items-center justify-center cursor-pointer"
              aria-label="Filter"
            >
              <Filter className="w-4 h-4 stroke-[2]" />
            </button>
          </div>
        </div>

        {/* Search Bar Drawer */}
        {isSearchOpen && (
          <div className="max-w-md sm:max-w-xl lg:max-w-3xl mx-auto pt-2 pb-1">
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Search past journeys by temple, city, or name..."
              className="w-full px-3.5 py-2 rounded-xl bg-white border border-[#d4a359]/70 text-xs text-gray-900 outline-none focus:ring-1 focus:ring-[#0c4030]"
              autoFocus
            />
          </div>
        )}
      </header>

      {/* Main Container */}
      <main className="max-w-md sm:max-w-xl lg:max-w-3xl mx-auto w-full px-3.5 sm:px-6 pt-3 space-y-4">
        {/* Banner with Framed Image Motif */}
        <div className="text-center space-y-1">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-2xl bg-amber-50/70 border border-amber-200 text-[#0c4030]">
            <span className="text-lg">🖼️</span>
            <h2 className="text-xl sm:text-2xl font-black tracking-tight font-serif">
              Trip History
            </h2>
          </div>
          <p className="text-xs text-[#556960] font-medium italic">
            My Past Journeys & Travel Memories
          </p>
          <div className="flex items-center justify-center gap-1.5 pt-0.5">
            <span className="w-6 h-[1px] bg-[#d4a359]/70" />
            <span className="text-[#b47b18] text-xs">🪷</span>
            <span className="w-6 h-[1px] bg-[#d4a359]/70" />
          </div>
        </div>

        {/* Filter Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar text-xs">
          <button
            type="button"
            onClick={() => setActiveFilter('all')}
            className={`px-3 py-1.5 rounded-full font-bold shrink-0 transition-all cursor-pointer ${
              activeFilter === 'all'
                ? 'bg-[#0c4030] text-white shadow-xs'
                : 'bg-white border border-gray-200 text-gray-600 hover:bg-gray-50'
            }`}
          >
            All Trips ({trips.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveFilter('completed')}
            className={`px-3 py-1.5 rounded-full font-bold shrink-0 transition-all cursor-pointer flex items-center gap-1 ${
              activeFilter === 'completed'
                ? 'bg-[#0c4030] text-white shadow-xs'
                : 'bg-white border border-gray-200 text-gray-600 hover:bg-gray-50'
            }`}
          >
            <CheckCircle2 className="w-3 h-3" />
            <span>Completed ({completedCount})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveFilter('upcoming')}
            className={`px-3 py-1.5 rounded-full font-bold shrink-0 transition-all cursor-pointer flex items-center gap-1 ${
              activeFilter === 'upcoming'
                ? 'bg-[#0c4030] text-white shadow-xs'
                : 'bg-white border border-gray-200 text-gray-600 hover:bg-gray-50'
            }`}
          >
            <Calendar className="w-3 h-3" />
            <span>Upcoming ({upcomingCount})</span>
          </button>
        </div>

        {/* Year Divider */}
        <div className="text-center pt-1">
          <span className="inline-block px-3 py-0.5 rounded-full bg-amber-100/70 text-[#b47b18] text-xs font-black tracking-widest border border-amber-200">
            — 2026 —
          </span>
        </div>

        {/* History Cards */}
        <div className="space-y-4">
          {filteredTrips.map(tripItem => {
            const isCompleted = tripItem.status === 'completed';
            const memoriesCount = tripItem.memoriesCount || (isCompleted ? 482 : 231);
            const expenseDisplay = formatRupee(tripItem.totalBudget || (isCompleted ? 9842 : 4560));
            const placesCount = tripItem.placesCount || (isCompleted ? 19 : 7);

            return (
              <div
                key={tripItem.id}
                className="rounded-3xl overflow-hidden bg-white border-2 border-[#d4a359]/60 shadow-sm hover:shadow-md transition-all flex flex-col"
              >
                {/* Photo & Header */}
                <div className="relative w-full h-44 sm:h-52 bg-gray-100 overflow-hidden">
                  <img
                    src={tripItem.coverImage || '/images/places/somnath-jyotirlinga.jpg'}
                    alt={tripItem.title}
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-black/20 pointer-events-none" />

                  {/* Badges */}
                  <div className="absolute top-3 left-3 flex items-center gap-1.5">
                    <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-emerald-700 text-white flex items-center gap-1 shadow-xs">
                      <CheckCircle2 className="w-3 h-3" />
                      <span>Completed</span>
                    </span>
                  </div>

                  <div className="absolute top-3 right-3 w-7 h-7 rounded-full bg-amber-500 text-white flex items-center justify-center shadow-xs">
                    <Star className="w-4 h-4 fill-white" />
                  </div>

                  {/* Destination Tag at bottom of photo */}
                  <div className="absolute bottom-3 left-3 text-white text-xs font-bold drop-shadow-md flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 text-amber-300" />
                    <span>{tripItem.destination || tripItem.origin}</span>
                  </div>
                </div>

                {/* Card Details */}
                <div className="p-4 sm:p-5 space-y-3">
                  <div>
                    <h3 className="text-base sm:text-xl font-black text-[#0c4030] tracking-tight font-serif">
                      {tripItem.title}
                    </h3>

                    <div className="flex items-center gap-1.5 text-xs text-[#556960] font-semibold mt-1">
                      <Calendar className="w-3.5 h-3.5 text-[#b47b18]" />
                      <span>{formatDateDisplay(tripItem.startDate, tripItem.endDate)}</span>
                    </div>

                    <p className="text-[11px] text-gray-500 font-medium mt-1">
                      {tripItem.tags ? tripItem.tags.join(' • ') : 'Jyotirlingas • Temples • Heritage • Nature'}
                    </p>
                  </div>

                  {/* Stats Strip: 3 Tiles */}
                  <div className="grid grid-cols-3 gap-2 p-2.5 rounded-2xl bg-gray-50 border border-gray-100 text-center text-xs">
                    <div>
                      <Camera className="w-3.5 h-3.5 text-gray-500 mx-auto mb-0.5" />
                      <span className="block font-black text-[#0c4030]">{memoriesCount}</span>
                      <span className="text-[9.5px] text-gray-400 font-bold">Memories</span>
                    </div>

                    <div>
                      <Wallet className="w-3.5 h-3.5 text-amber-600 mx-auto mb-0.5" />
                      <span className="block font-black text-[#0c4030]">{expenseDisplay}</span>
                      <span className="text-[9.5px] text-gray-400 font-bold">Expenses</span>
                    </div>

                    <div>
                      <span className="text-xs">🛕</span>
                      <span className="block font-black text-[#0c4030]">{placesCount}</span>
                      <span className="text-[9.5px] text-gray-400 font-bold">Places Visited</span>
                    </div>
                  </div>

                  {/* Actions: View Journey & Memories */}
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        onSelectTrip(tripItem.id);
                        onOpenTripOverview(tripItem.id);
                      }}
                      className="flex-1 py-2.5 px-3 rounded-xl bg-[#0c4030] hover:bg-[#0f543f] text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-xs transition-all card-press-3d cursor-pointer touch-manipulation"
                    >
                      <span>View Journey</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        onSelectTrip(tripItem.id);
                        onOpenTripOverview(tripItem.id);
                      }}
                      className="py-2.5 px-3.5 rounded-xl border border-[#d4a359] text-xs font-bold text-[#b47b18] hover:bg-amber-50/60 flex items-center gap-1.5 transition-all card-press-3d cursor-pointer"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      <span>Memories</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Footer Quote */}
        <div className="pt-6 pb-2 text-center space-y-2">
          <p className="text-xs sm:text-sm font-serif italic text-[#b47b18]">
            “Journeys may end, but the memories stay forever...”
          </p>
          <div className="w-12 h-12 mx-auto rounded-full overflow-hidden border border-[#d4a359]/40 bg-amber-50 flex items-center justify-center">
            <span className="text-xl">🎒</span>
          </div>
        </div>
      </main>
    </div>
  );
};
