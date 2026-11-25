'use client';

import React, { useState, useEffect } from 'react';
import { Trip } from '@/types/trip';
import {
  Calendar,
  ArrowRight,
  Bell,
  CheckCircle2,
  Clock,
  Compass,
  History,
} from 'lucide-react';
import { CONFIRMED_TRIP_ID, TAMIL_NADU_TRIP_ID } from '@/lib/db';

interface MyTripsLandingViewProps {
  trips: Trip[];
  activeTripId: string;
  onSelectTrip: (tripId: string) => void;
  onOpenCreateTrip: () => void;
  onOpenTripHistory: () => void;
  onOpenTripOverview: (tripId: string) => void;
  onOpenProfile?: () => void;
}

export const MyTripsLandingView: React.FC<MyTripsLandingViewProps> = ({
  trips,
  activeTripId,
  onSelectTrip,
  onOpenCreateTrip,
  onOpenTripHistory,
  onOpenTripOverview,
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

  const jyotirlingaTrip = trips.find((t) => t.id === CONFIRMED_TRIP_ID);
  const tamilNaduTrip = trips.find((t) => t.id === TAMIL_NADU_TRIP_ID);
  const otherTrips = trips.filter(
    (t) => t.id !== CONFIRMED_TRIP_ID && t.id !== TAMIL_NADU_TRIP_ID
  );

  const calculateDaysCount = (start?: string, end?: string): number => {
    if (!start || !end) return 1;
    const parts1 = start.split('-').map(Number);
    const parts2 = end.split('-').map(Number);
    const d1 = Date.UTC(parts1[0], parts1[1] - 1, parts1[2]);
    const d2 = Date.UTC(parts2[0], parts2[1] - 1, parts2[2]);
    const diff = Math.round((d2 - d1) / (1000 * 60 * 60 * 24)) + 1;
    return Math.max(1, diff);
  };

  const renderStatusBadge = (status?: string) => {
    if (status === 'completed') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10.5px] font-bold bg-[#E2F5EA] text-[#167946]">
          <CheckCircle2 className="w-3 h-3 stroke-[2.5]" />
          <span>Completed</span>
        </span>
      );
    }
    if (status === 'active') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10.5px] font-bold bg-[#E0F2FE] text-[#0369A1]">
          <Compass className="w-3 h-3 stroke-[2.5]" />
          <span>Traveling</span>
        </span>
      );
    }
    if (status === 'preparing') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10.5px] font-bold bg-[#FEF3C7] text-[#D97706] border border-[#FDE68A]">
          <Clock className="w-3 h-3 stroke-[2.5]" />
          <span>Preparing</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10.5px] font-bold bg-[#FDECD4] text-[#B55708]">
        <Clock className="w-3 h-3 stroke-[2.5]" />
        <span>Planning</span>
      </span>
    );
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

  return (
    <div className="relative min-h-screen bg-[#FAF5EA] text-[#192722] flex flex-col pb-20 select-none overflow-x-hidden">
      {/* Corner Mandalas matching design system */}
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

      {/* Top App Bar */}
      <header className="sticky top-0 z-30 bg-[#FAF5EA]/95 backdrop-blur-md px-4 py-2 border-b border-[#e2d5bd]/40">
        <div className="max-w-md mx-auto flex items-center justify-between gap-3">
          {/* Left balance spacer to keep center brand perfectly centered */}
          <div className="w-[72px] shrink-0" aria-hidden="true" />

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
                YATRA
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

          {/* Right Action Icons: Bell & Avatar */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="relative w-8 h-8 rounded-full hover:bg-[#e2d5bd]/40 text-[#0c4030] flex items-center justify-center transition-colors cursor-pointer"
              aria-label="Notifications"
            >
              <Bell className="w-4.5 h-4.5 stroke-[2]" />
              <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-[#ea580c]" />
            </button>
            <div
              className="w-8 h-8 rounded-full overflow-hidden border-2 border-[#d4af37] shadow-xs cursor-pointer bg-amber-900 active:scale-95 transition-transform"
              title="Pilgrim Profile & Settings"
              role="button"
              tabIndex={0}
              onClick={onOpenProfile || onOpenTripHistory}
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

      {/* Hero Panoramic Artwork Section: Backpack, My Trips title, Temple with sunrise */}
      <section className="relative w-full max-w-md mx-auto px-3.5 pt-2 pb-1">
        <div className="relative w-full aspect-[682/155] rounded-2xl overflow-hidden shadow-2xs">
          <img
            src="/images/flow/page02-hero-art.jpg"
            alt="My Trips — My personal journey library"
            className="w-full h-full object-cover object-center pointer-events-none"
            loading="eager"
          />
        </div>
      </section>

      {/* Main Container */}
      <main className="max-w-md mx-auto w-full px-3.5 space-y-3 pt-1">
        {/* 1. Trip Card: 2026 Jyotirlinga Yatra */}
        {jyotirlingaTrip && (
          <div className="relative rounded-[26px] overflow-hidden bg-[#FFFDF9] border border-[#e2d5bd] shadow-[0_2px_12px_rgba(0,0,0,0.04)] p-3 flex flex-row gap-3 transition-all hover:border-[#0c4030]/40">
            {/* Left Photo: Somnath Jyotirlinga & Shivalinga */}
            <div className="relative w-[42%] shrink-0 aspect-[4/3.5] rounded-2xl overflow-hidden bg-gray-100">
              <img
                src="/images/flow/card1-photo.jpg"
                alt="2026 Jyotirlinga Yatra"
                className="w-full h-full object-cover"
              />
            </div>

            {/* Right Content */}
            <div className="relative flex-1 min-w-0 flex flex-col justify-between py-0.5">
              {/* Background Trishul & Mountain watermark */}
              <div
                className="absolute top-0 right-0 pointer-events-none opacity-25 select-none"
                aria-hidden="true"
              >
                <svg
                  className="w-14 h-14 text-[#8c7353]"
                  viewBox="0 0 100 100"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="3"
                >
                  {/* Mountain peak */}
                  <path d="M10 85 L50 25 L90 85 Z" opacity="0.4" />
                  {/* Trishul */}
                  <line x1="50" y1="10" x2="50" y2="85" strokeWidth="4" />
                  <path d="M30 30 Q50 45 70 30" strokeWidth="3.5" fill="none" />
                  <path d="M30 18 L30 32 M70 18 L70 32" strokeWidth="3" />
                  <polygon points="50,5 45,18 55,18" fill="currentColor" />
                </svg>
              </div>

              <div>
                <h3 className="text-[16px] sm:text-[17px] font-black text-[#0B3528] tracking-tight font-serif leading-snug">
                  {jyotirlingaTrip.title}
                </h3>

                {/* Dates */}
                <div className="flex items-center gap-1.5 text-[11px] text-[#556960] font-medium mt-1">
                  <Calendar className="w-3.5 h-3.5 text-[#b47b18]" />
                  <span>17 Nov – 5 Dec 2026</span>
                </div>

                {/* Status Badge */}
                <div className="mt-1.5">
                  {renderStatusBadge(jyotirlingaTrip.status)}
                </div>

                {/* Stats row */}
                <div className="flex items-center gap-1.5 text-[10.5px] text-[#4F5E56] font-semibold mt-2 flex-wrap">
                  <span className="flex items-center gap-0.5">
                    <span className="text-[#b47b18]">🛕</span>
                    <span>19 Places</span>
                  </span>
                  <span className="text-gray-300">|</span>
                  <span className="flex items-center gap-0.5">
                    <span>📅</span>
                    <span>19 Days</span>
                  </span>
                  <span className="text-gray-300">|</span>
                  <span className="flex items-center gap-0.5 text-[#0B3528]">
                    <span>₹</span>
                    <span>9,842</span>
                  </span>
                </div>
              </div>

              {/* Action Button: VIEW TRIP */}
              <button
                type="button"
                onClick={() => {
                  onSelectTrip(jyotirlingaTrip.id);
                  onOpenTripOverview(jyotirlingaTrip.id);
                }}
                className="mt-2.5 w-full py-2 px-3 rounded-xl bg-[#094031] hover:bg-[#0c523f] text-white text-[11.5px] font-bold tracking-wider flex items-center justify-center gap-1.5 transition-all card-press-3d cursor-pointer shadow-xs touch-manipulation"
              >
                <span>VIEW TRIP</span>
                <ArrowRight className="w-3.5 h-3.5 stroke-[2.5]" />
              </button>
            </div>
          </div>
        )}

        {/* 2. Trip Card: 2026 Tamil Nadu Temple Yatra */}
        {tamilNaduTrip && (
          <div className="relative rounded-[26px] overflow-hidden bg-[#FFFDF9] border border-[#e2d5bd] shadow-[0_2px_12px_rgba(0,0,0,0.04)] p-3 flex flex-row gap-3 transition-all hover:border-[#0c4030]/40">
            {/* Left Photo: Tamil Nadu Gopuram reflecting in water */}
            <div className="relative w-[42%] shrink-0 aspect-[4/3.5] rounded-2xl overflow-hidden bg-gray-100">
              <img
                src="/images/flow/card2-photo.jpg"
                alt="2026 Tamil Nadu Temple Yatra"
                className="w-full h-full object-cover"
              />
            </div>

            {/* Right Content */}
            <div className="relative flex-1 min-w-0 flex flex-col justify-between py-0.5">
              {/* Background Palm Tree watermark */}
              <div
                className="absolute top-0 right-0 pointer-events-none opacity-25 select-none"
                aria-hidden="true"
              >
                <svg
                  className="w-14 h-14 text-[#8c7353]"
                  viewBox="0 0 100 100"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                >
                  {/* Palm tree trunks and fronds */}
                  <path d="M40 90 Q48 50 50 30" strokeWidth="3" />
                  <path d="M50 30 Q30 20 20 30 M50 30 Q35 12 40 5 M50 30 Q58 10 65 5 M50 30 Q70 20 75 30 M50 30 Q65 35 70 45" />
                  <path d="M65 90 Q70 65 72 48" strokeWidth="2.5" />
                  <path d="M72 48 Q60 40 55 46 M72 48 Q70 35 75 30 M72 48 Q85 40 88 48" />
                </svg>
              </div>

              <div>
                <h3 className="text-[16px] sm:text-[17px] font-black text-[#0B3528] tracking-tight font-serif leading-snug">
                  {tamilNaduTrip.title}
                </h3>

                {/* Dates */}
                <div className="flex items-center gap-1.5 text-[11px] text-[#556960] font-medium mt-1">
                  <Calendar className="w-3.5 h-3.5 text-[#b47b18]" />
                  <span>—</span>
                </div>

                {/* Status Badge */}
                <div className="mt-1.5">
                  {renderStatusBadge(tamilNaduTrip.status)}
                </div>

                {/* Stats row */}
                <div className="flex items-center gap-1.5 text-[10.5px] text-[#4F5E56] font-semibold mt-2 flex-wrap">
                  <span className="flex items-center gap-0.5">
                    <span className="text-[#b47b18]">🛕</span>
                    <span>4 Places</span>
                  </span>
                  <span className="text-gray-300">|</span>
                  <span className="flex items-center gap-0.5">
                    <span>📅</span>
                    <span>8–10 Days</span>
                  </span>
                  <span className="text-gray-300">|</span>
                  <span className="flex items-center gap-0.5 text-[#B55708]">
                    <span>🎯</span>
                    <span>Budget Plan</span>
                  </span>
                </div>
              </div>

              {/* Action Button: CONTINUE */}
              <button
                type="button"
                onClick={() => {
                  onSelectTrip(tamilNaduTrip.id);
                  onOpenTripOverview(tamilNaduTrip.id);
                }}
                className="mt-2.5 w-full py-2 px-3 rounded-xl bg-[#BF5700] hover:bg-[#a64b00] text-white text-[11.5px] font-bold tracking-wider flex items-center justify-center gap-1.5 transition-all card-press-3d cursor-pointer shadow-xs touch-manipulation"
              >
                <span>CONTINUE</span>
                <ArrowRight className="w-3.5 h-3.5 stroke-[2.5]" />
              </button>
            </div>
          </div>
        )}

        {/* Additional User Custom Trips (if any) */}
        {otherTrips.map((tripItem) => (
          <div
            key={tripItem.id}
            className="relative rounded-[26px] overflow-hidden bg-[#FFFDF9] border border-[#e2d5bd] shadow-[0_2px_12px_rgba(0,0,0,0.04)] p-3 flex flex-row gap-3 transition-all hover:border-[#0c4030]/40"
          >
            <div className="relative w-[42%] shrink-0 aspect-[4/3.5] rounded-2xl overflow-hidden bg-emerald-950 flex items-center justify-center text-white font-serif text-lg">
              🛕
            </div>
            <div className="flex-1 min-w-0 flex flex-col justify-between py-0.5">
              <div>
                <h3 className="text-[16px] font-black text-[#0B3528] tracking-tight font-serif leading-snug">
                  {tripItem.title}
                </h3>
                <p className="text-[11px] text-[#556960] mt-1">
                  {formatDateDisplay(tripItem.startDate, tripItem.endDate)} •{' '}
                  {calculateDaysCount(tripItem.startDate, tripItem.endDate)} Days
                </p>
                <div className="mt-1.5">
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-gray-100 text-gray-700 capitalize">
                    {tripItem.status || 'planning'}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  onSelectTrip(tripItem.id);
                  onOpenTripOverview(tripItem.id);
                }}
                className="mt-2 w-full py-2 px-3 rounded-xl bg-[#094031] text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer touch-manipulation"
              >
                <span>VIEW TRIP</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ))}

        {/* Big Action Button: ＋ NEW TRIP */}
        <div className="pt-1">
          <button
            type="button"
            onClick={onOpenCreateTrip}
            className="relative w-full aspect-[634/65] rounded-2xl overflow-hidden shadow-md shadow-emerald-950/20 transition-all card-press-3d cursor-pointer touch-manipulation block group"
            aria-label="Plan a New Journey"
          >
            <img
              src="/images/flow/btn-new-trip-bg.jpg"
              alt="+ NEW TRIP"
              className="w-full h-full object-cover group-hover:brightness-105 transition-all"
            />
            <span className="sr-only">+ NEW TRIP</span>
          </button>
        </div>

        {/* Recent Journeys Section */}
        <section className="pt-3 pb-6 space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <History className="w-4 h-4 text-[#8C6239]" />
              <h4 className="text-[14px] font-extrabold text-[#0B3528] font-serif">
                Recent Journeys
              </h4>
            </div>
            <button
              type="button"
              onClick={onOpenTripHistory}
              className="text-[12px] font-bold text-[#B55708] hover:text-[#0c4030] flex items-center gap-0.5 cursor-pointer touch-manipulation"
            >
              <span>View All</span>
              <ArrowRight className="w-3.5 h-3.5 stroke-[2.5]" />
            </button>
          </div>

          {/* 3 Recent Cards Grid */}
          <div className="grid grid-cols-3 gap-2">
            {/* Kedarnath */}
            <div
              onClick={onOpenTripHistory}
              className="relative aspect-[211/108] rounded-xl overflow-hidden shadow-2xs hover:shadow-xs transition-all cursor-pointer group"
              role="button"
              tabIndex={0}
              aria-label="Kedarnath Yatra 2025"
            >
              <img
                src="/images/flow/recent-kedarnath.jpg"
                alt="Kedarnath Yatra 2025"
                className="w-full h-full object-cover group-hover:scale-104 transition-transform duration-300 pointer-events-none"
              />
            </div>

            {/* Shirdi */}
            <div
              onClick={onOpenTripHistory}
              className="relative aspect-[197/108] rounded-xl overflow-hidden shadow-2xs hover:shadow-xs transition-all cursor-pointer group"
              role="button"
              tabIndex={0}
              aria-label="Shirdi Darshan 2025"
            >
              <img
                src="/images/flow/recent-shirdi.jpg"
                alt="Shirdi Darshan 2025"
                className="w-full h-full object-cover group-hover:scale-104 transition-transform duration-300 pointer-events-none"
              />
            </div>

            {/* Lonavala */}
            <div
              onClick={onOpenTripHistory}
              className="relative aspect-[200/108] rounded-xl overflow-hidden shadow-2xs hover:shadow-xs transition-all cursor-pointer group"
              role="button"
              tabIndex={0}
              aria-label="Lonavala Trip 2024"
            >
              <img
                src="/images/flow/recent-lonavala.jpg"
                alt="Lonavala Trip 2024"
                className="w-full h-full object-cover group-hover:scale-104 transition-transform duration-300 pointer-events-none"
              />
            </div>
          </div>
        </section>
      </main>
    </div>
  );
};
