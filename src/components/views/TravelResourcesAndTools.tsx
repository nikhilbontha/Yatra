'use client';

import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  ArrowRightLeft,
  BookOpen,
  Briefcase,
  Calculator,
  Calendar,
  Car,
  Clock,
  CloudSun,
  Compass,
  ExternalLink,
  FileText,
  Fuel,
  Landmark,
  Layers,
  Plane,
  Route,
  Search,
  ShieldAlert,
  Train,
  Wallet,
  X,
} from 'lucide-react';
import { ATLAS_DESTINATIONS } from '@/lib/atlas-data';
import {
  loadSavedResourceLibrary,
  toggleSavedResource,
  VERIFIED_BOOKING_PORTALS,
  VERIFIED_EMERGENCY_HELPLINES,
  type SavedResourceItem,
} from '@/lib/travel-resources-data';
import {
  BookingHubSection,
  PackingGuidanceSection,
  ResourceLibrarySection,
  SafetyEmergencySection,
  TravelDocumentsSection,
  TravelGuidanceSection,
} from './TravelResourcesSections';
import { TravelToolsAndSosHub } from './TravelToolsAndSosHub';

export function calculateHaversineKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
    Math.cos((lat2 * Math.PI) / 180) *
    Math.sin(dLng / 2) *
    Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

type ResourceTab =
  | 'overview'
  | 'booking'
  | 'packing'
  | 'documents'
  | 'safety'
  | 'guidance'
  | 'tools'
  | 'library';

/* ============================================================================
   TRAVEL RESOURCES VIEW (Matches NIKDHARA Reference & 6-Tab Architecture)
   ============================================================================ */
export const TravelResourcesView: React.FC<{ activeTripId?: string }> = ({ activeTripId }) => {
  const [activeTab, setActiveTab] = useState<ResourceTab>('overview');
  const [guidanceSubTab, setGuidanceSubTab] = useState<'advisory' | 'pilgrimage'>('advisory');
  const [searchQuery, setSearchQuery] = useState('');
  const [savedItems, setSavedItems] = useState<SavedResourceItem[]>(() => loadSavedResourceLibrary());

  const savedIds = useMemo(() => new Set(savedItems.map((i) => i.id)), [savedItems]);

  const handleToggleSave = (item: Omit<SavedResourceItem, 'savedAt'>) => {
    setSavedItems(toggleSavedResource(item));
  };

  const quickBookingStrip = useMemo(
    () => [
      { id: 'irctc', label: 'Trains (IRCTC)', icon: <Train className="w-5 h-5 text-[#1D4ED8]" />, url: 'https://www.irctc.co.in' },
      { id: 'redbus', label: 'Buses (redBus)', icon: <Car className="w-5 h-5 text-[#DC2626]" />, url: 'https://www.redbus.in' },
      { id: 'google-flights', label: 'Flights (Google)', icon: <Plane className="w-5 h-5 text-[#2563EB]" />, url: 'https://www.google.com/travel/flights' },
      { id: 'makemytrip', label: 'Hotels (MMT)', icon: <Landmark className="w-5 h-5 text-[#0F5B44]" />, url: 'https://www.makemytrip.com/hotels/' },
      { id: 'ola-cabs', label: 'Cabs & Rental', icon: <Car className="w-5 h-5 text-[#D97706]" />, url: 'https://www.olacabs.com' },
      { id: 'incredible-india', label: 'Incredible India', icon: <Compass className="w-5 h-5 text-[#0B3528]" />, url: 'https://www.incredibleindia.gov.in' },
    ],
    []
  );

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return null;
    const portals = VERIFIED_BOOKING_PORTALS.filter(
      (p) => p.name.toLowerCase().includes(q) || p.category.toLowerCase().includes(q) || p.description.toLowerCase().includes(q)
    ).slice(0, 4);
    const helplines = VERIFIED_EMERGENCY_HELPLINES.filter(
      (h) => h.name.toLowerCase().includes(q) || h.number.includes(q) || h.category.toLowerCase().includes(q)
    ).slice(0, 4);
    return { portals, helplines };
  }, [searchQuery]);

  const navTabs: { id: ResourceTab; label: string; icon: React.ReactNode }[] = [
    { id: 'booking', label: 'Booking Hub', icon: <Train className="w-4 h-4" /> },
    { id: 'packing', label: 'Packing', icon: <Briefcase className="w-4 h-4" /> },
    { id: 'documents', label: 'Documents', icon: <FileText className="w-4 h-4" /> },
    { id: 'safety', label: 'Safety & Emergency', icon: <ShieldAlert className="w-4 h-4" /> },
    { id: 'guidance', label: 'Travel Guidance', icon: <Compass className="w-4 h-4" /> },
    { id: 'tools', label: 'Travel Tools', icon: <Calculator className="w-4 h-4" /> },
  ];

  return (
    <div className="space-y-4">
      {/* Hero Banner with Search */}
      <div className="relative rounded-3xl overflow-hidden bg-gradient-to-br from-[#0B3528] via-[#0F4C3A] to-[#146B51] text-white p-5 border border-[#D4AF37]/40 space-y-3">
        <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/15 text-[10px] font-black uppercase text-amber-200">
          <BookOpen className="w-3.5 h-3.5" />
          <span>TRAVEL RESOURCES</span>
        </div>
        <div>
          <h2 className="text-xl sm:text-2xl font-serif font-black">Travel Resources &amp; Guidance</h2>
          <p className="text-xs text-emerald-100 mt-0.5">
            Everything you need before, during and after your journey across Bharat.
          </p>
        </div>

        <div className="relative max-w-xl">
          <Search className="w-4 h-4 text-gray-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search guides, bookings, checklists, helplines..."
            className="w-full pl-9 pr-8 py-2.5 rounded-full bg-white text-[#0B3528] text-xs font-semibold shadow-sm focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear resource search"
              className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-[#0B3528] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Live Search Results Overlay */}
      {searchResults && (
        <div className="p-4 rounded-3xl bg-white border border-[#E6D9C2] space-y-3 shadow-xs">
          <div className="flex items-center justify-between text-xs">
            <span className="font-black text-[#0B3528]">Search Results for &ldquo;{searchQuery}&rdquo;</span>
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="text-[#0F5B44] font-bold hover:underline cursor-pointer"
            >
              Clear
            </button>
          </div>
          {searchResults.portals.length === 0 && searchResults.helplines.length === 0 ? (
            <p className="text-xs text-gray-500">No direct matches. Try opening one of the 6 tabs below.</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
              {searchResults.portals.map((p) => (
                <a
                  key={p.id}
                  href={p.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-2.5 rounded-xl bg-[#FAF6ED] border border-[#E6D9C2] flex items-center justify-between"
                >
                  <div>
                    <p className="font-black text-[#0B3528]">{p.name}</p>
                    <p className="text-[10px] text-gray-500">{p.category}</p>
                  </div>
                  <ExternalLink className="w-3.5 h-3.5 text-[#0F5B44]" />
                </a>
              ))}
              {searchResults.helplines.map((h) => (
                <a
                  key={h.id}
                  href={`tel:${h.number}`}
                  className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 flex items-center justify-between"
                >
                  <div>
                    <p className="font-black text-rose-900">{h.name}</p>
                    <p className="text-[10px] text-rose-700">{h.category}</p>
                  </div>
                  <span className="font-black text-rose-800">{h.number}</span>
                </a>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 6 Main Navigation Category Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
        {activeTab !== 'overview' && (
          <button
            type="button"
            onClick={() => setActiveTab('overview')}
            className="px-3 py-2.5 rounded-2xl bg-white border border-[#E6D9C2] text-xs font-bold text-[#0B3528] whitespace-nowrap cursor-pointer"
          >
            â† Overview
          </button>
        )}
        {navTabs.map((t) => {
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`px-3.5 py-2.5 rounded-2xl border text-xs font-bold flex flex-col items-center gap-1 min-w-[100px] whitespace-nowrap cursor-pointer transition-all ${active
                ? 'bg-[#0B3528] text-white border-[#0B3528] shadow-xs'
                : 'bg-white text-[#0B3528] border-[#E6D9C2] hover:bg-[#FAF6ED]'
                }`}
            >
              {t.icon}
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* OVERVIEW LANDING VIEW */}
      {activeTab === 'overview' && (
        <div className="space-y-4">
          {/* Verified Travel Booking Hub Strip */}
          <div className="bg-white rounded-3xl p-4 border border-[#E6D9C2] space-y-3 shadow-2xs">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm sm:text-base font-serif font-black text-[#0B3528]">
                  Verified Travel Booking Hub
                </h3>
                <p className="text-[11px] text-gray-500">
                  Official and trusted booking portals for a safe and hassle-free journey.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('booking')}
                className="text-xs font-black text-[#0F5B44] hover:underline flex items-center gap-1 cursor-pointer shrink-0"
              >
                <span>View All</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
              {quickBookingStrip.map((b) => (
                <a
                  key={b.id}
                  href={b.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-2.5 rounded-2xl bg-[#FAF6ED] hover:bg-[#F3EAD8] border border-[#E6D9C2] flex flex-col items-center text-center gap-1.5 transition-colors"
                >
                  {b.icon}
                  <span className="text-[10.5px] font-bold text-[#0B3528] leading-tight">{b.label}</span>
                </a>
              ))}
            </div>
          </div>

          {/* 6 Feature Cards Grid (2 Columns on Desktop/Tablet) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {[
              {
                id: 'packing',
                title: 'Packing Guidance',
                desc: 'Smart packing checklists for pilgrimage, solo, family, trekking and more.',
                img: '/images/covers/india-nature.jpg',
                icon: <Briefcase className="w-4 h-4 text-[#0F5B44]" />,
                onExplore: () => setActiveTab('packing'),
              },
              {
                id: 'documents',
                title: 'Travel Documents',
                desc: 'ID, tickets, visa, insurance and essential document checklists with reminders.',
                img: '/images/covers/india-heritage.jpg',
                icon: <FileText className="w-4 h-4 text-[#0F5B44]" />,
                onExplore: () => setActiveTab('documents'),
              },
              {
                id: 'safety',
                title: 'Emergency Helplines',
                desc: 'Verified national and state helplines, railway assistance, medical and safety.',
                img: '/images/covers/india-himalayas.jpg',
                icon: <ShieldAlert className="w-4 h-4 text-rose-600" />,
                onExplore: () => setActiveTab('safety'),
              },
              {
                id: 'advisory',
                title: 'Travel Advisory',
                desc: 'Live weather updates, seasonal tips, road alerts and safety advisories.',
                img: '/images/covers/india-beaches.jpg',
                icon: <CloudSun className="w-4 h-4 text-[#0F5B44]" />,
                onExplore: () => {
                  setGuidanceSubTab('advisory');
                  setActiveTab('guidance');
                },
              },
              {
                id: 'pilgrimage',
                title: 'Pilgrimage & Temple Guide',
                desc: 'Temple dress codes, darshan bookings, timings, official links and guidelines.',
                img: '/images/covers/india-temples.jpg',
                icon: <Landmark className="w-4 h-4 text-[#D97706]" />,
                onExplore: () => {
                  setGuidanceSubTab('pilgrimage');
                  setActiveTab('guidance');
                },
              },
              {
                id: 'tools',
                title: 'Travel Tools & Calculators',
                desc: 'Currency converter, distance & fuel cost, budget planner, duration and timezone.',
                img: '/images/covers/india-ghats.jpg',
                icon: <Calculator className="w-4 h-4 text-[#0F5B44]" />,
                onExplore: () => setActiveTab('tools'),
              },
            ].map((card) => (
              <div
                key={card.id}
                className="p-3 rounded-3xl bg-white border border-[#E6D9C2] flex gap-3 items-stretch shadow-2xs"
              >
                <img
                  src={card.img}
                  alt={card.title}
                  className="w-24 h-24 rounded-2xl object-cover shrink-0 bg-[#0B3528]"
                />
                <div className="flex-1 min-w-0 flex flex-col justify-between">
                  <div>
                    <h4 className="text-xs sm:text-sm font-black text-[#0B3528] flex items-center gap-1.5">
                      {card.icon}
                      <span className="truncate">{card.title}</span>
                    </h4>
                    <p className="text-[11px] text-[#4A5A52] line-clamp-2 mt-0.5">{card.desc}</p>
                  </div>
                  <button
                    type="button"
                    onClick={card.onExplore}
                    className="self-start mt-1.5 px-3 py-1 rounded-full bg-[#FAF6ED] hover:bg-[#F3EAD8] border border-[#E6D9C2] text-[11px] font-black text-[#0B3528] inline-flex items-center gap-1 cursor-pointer"
                  >
                    <span>Explore</span>
                    <ArrowRight className="w-3 h-3" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* My Travel Resource Library Banner */}
          <div className="p-4 rounded-3xl bg-white border border-[#E6D9C2] flex flex-wrap items-center justify-between gap-3 shadow-2xs">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-[#FAF1DE] border border-[#D4AF37]/40 flex items-center justify-center text-[#0B3528]">
                <Layers className="w-5 h-5" />
              </div>
              <div>
                <h4 className="text-sm font-black text-[#0B3528]">My Travel Resource Library</h4>
                <p className="text-[11px] text-gray-500">
                  Your saved guides, custom checklists, favourites and offline resources ({savedItems.length} saved).
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('library')}
              className="px-4 py-2 rounded-full bg-[#FAF6ED] hover:bg-[#F3EAD8] border border-[#E6D9C2] text-xs font-black text-[#0B3528] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <span>View Library</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* TAB CONTENT */}
      {activeTab === 'booking' && (
        <BookingHubSection savedIds={savedIds} onToggleSave={handleToggleSave} />
      )}
      {activeTab === 'packing' && <PackingGuidanceSection activeTripId={activeTripId} />}
      {activeTab === 'documents' && <TravelDocumentsSection activeTripId={activeTripId} />}
      {activeTab === 'safety' && (
        <SafetyEmergencySection savedIds={savedIds} onToggleSave={handleToggleSave} />
      )}
      {activeTab === 'guidance' && (
        <TravelGuidanceSection
          initialSubTab={guidanceSubTab}
          savedIds={savedIds}
          onToggleSave={handleToggleSave}
        />
      )}
      {activeTab === 'tools' && <TravelToolsAndSosHub />}
      {activeTab === 'library' && (
        <ResourceLibrarySection savedItems={savedItems} onToggleSave={handleToggleSave} />
      )}
    </div>
  );
};


export { TravelToolsAndSosHub as TravelToolsView } from './TravelToolsAndSosHub';
