'use client';

import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Bike,
  Building2,
  Bus,
  Calendar,
  Car,
  Compass,
  Footprints,
  Globe,
  GripVertical,
  Heart,
  Home,
  Hotel,
  Landmark,
  MapPin,
  Mountain,
  Plane,
  Plus,
  Route,
  Search,
  Sparkles,
  Star,
  Tent,
  Train,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { INDIAN_STATES } from '@/lib/atlas-data';
import {
  getCanonicalDestinations,
  getExploreBharatDestinations,
  getPilgrimageDestinations,
} from '@/lib/destination-classification';
import { getEffectiveDestinationImageUrl } from '@/lib/destination-image-engine';
import { calculateHaversineKm } from '@/components/views/TravelResourcesAndTools';
import {
  computeSuggestedBudgetAllocation,
  computeTripDuration,
  type AccommodationOption,
  type FoodPreference,
  type SelectedDestinationDraft,
  type TransportOption,
  type TravelPace,
  type TravellerGroupType,
  type TripDraft,
  type WizardTripType,
} from '@/lib/trip-wizard-types';

const TRIP_TYPE_CARDS: { id: WizardTripType; label: string; icon: React.ReactNode }[] = [
  { id: 'General', label: 'General', icon: <Compass className="w-4 h-4" /> },
  { id: 'Pilgrimage', label: 'Pilgrimage', icon: <Landmark className="w-4 h-4" /> },
  { id: 'Solo', label: 'Solo', icon: <Users className="w-4 h-4" /> },
  { id: 'Family', label: 'Family', icon: <Heart className="w-4 h-4" /> },
  { id: 'Friends', label: 'Friends', icon: <Users className="w-4 h-4" /> },
  { id: 'Group', label: 'Group', icon: <Users className="w-4 h-4" /> },
  { id: 'Road Trip', label: 'Road Trip', icon: <Car className="w-4 h-4" /> },
  { id: 'Adventure', label: 'Adventure', icon: <Mountain className="w-4 h-4" /> },
  { id: 'International', label: 'International', icon: <Globe className="w-4 h-4" /> },
  { id: 'Weekend', label: 'Weekend', icon: <Calendar className="w-4 h-4" /> },
];

/* ============================================================================
   STEP 01 — TRIP ESSENTIALS
   ============================================================================ */
export const TripEssentialsStep: React.FC<{
  draft: TripDraft;
  onChange: (patch: Partial<TripDraft>) => void;
  errors: string[];
}> = ({ draft, onChange, errors }) => {
  const duration = computeTripDuration(draft.startDate, draft.endDate);

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-serif font-black text-[#0B3528]">Trip Essentials</h2>
        <p className="text-xs text-[#4A5A52]">Let&apos;s start your journey! Fill in the basic details.</p>
      </div>

      {errors.length > 0 && (
        <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200 text-xs text-rose-800 space-y-0.5">
          {errors.map((e) => (
            <p key={e}>• {e}</p>
          ))}
        </div>
      )}

      <div className="space-y-3">
        <div>
          <label className="text-xs font-bold text-[#0B3528] block mb-1">
            Trip Name <span className="text-rose-500">*</span>
          </label>
          <input
            type="text"
            value={draft.tripName}
            onChange={(e) => onChange({ tripName: e.target.value })}
            placeholder="e.g., Tamil Nadu Temple Yatra 2026"
            className="w-full px-3.5 py-2.5 rounded-2xl border border-[#E6D9C2] bg-white text-sm font-semibold text-[#0B3528] focus:outline-none focus:border-[#0F5B44]"
          />
        </div>

        <div>
          <label className="text-xs font-bold text-[#0B3528] block mb-1">
            Starting City <span className="text-rose-500">*</span>
          </label>
          <div className="relative">
            <MapPin className="w-4 h-4 text-[#0F5B44] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={draft.startingCity}
              onChange={(e) => onChange({ startingCity: e.target.value })}
              placeholder="e.g., Hyderabad"
              className="w-full pl-9 pr-3.5 py-2.5 rounded-2xl border border-[#E6D9C2] bg-white text-sm font-semibold text-[#0B3528] focus:outline-none focus:border-[#0F5B44]"
            />
          </div>
        </div>

        <div>
          <label className="text-xs font-bold text-[#0B3528] block mb-1.5">Trip Type</label>
          <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
            {TRIP_TYPE_CARDS.map((t) => {
              const active = draft.tripType === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() =>
                    onChange({
                      tripType: t.id,
                      budgetAllocations: computeSuggestedBudgetAllocation(
                        draft.totalBudget,
                        draft.emergencyReserve,
                        t.id
                      ),
                    })
                  }
                  className={`py-2.5 px-2 rounded-2xl border text-[11px] font-bold flex flex-col items-center gap-1 cursor-pointer transition-all ${
                    active
                      ? 'bg-[#0B3528] text-white border-[#0B3528] shadow-xs'
                      : 'bg-white text-[#0B3528] border-[#E6D9C2] hover:bg-[#FAF6ED]'
                  }`}
                >
                  {t.icon}
                  <span className="truncate max-w-full">{t.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="text-xs font-bold text-[#0B3528] block mb-1">
              Start Date <span className="text-rose-500">*</span>
            </label>
            <input
              type="date"
              value={draft.startDate}
              onChange={(e) => onChange({ startDate: e.target.value })}
              className="w-full px-3 py-2.5 rounded-2xl border border-[#E6D9C2] bg-white text-xs font-bold text-[#0B3528]"
            />
          </div>
          <div>
            <label className="text-xs font-bold text-[#0B3528] block mb-1">
              End Date <span className="text-rose-500">*</span>
            </label>
            <input
              type="date"
              value={draft.endDate}
              min={draft.startDate || undefined}
              onChange={(e) => onChange({ endDate: e.target.value })}
              className="w-full px-3 py-2.5 rounded-2xl border border-[#E6D9C2] bg-white text-xs font-bold text-[#0B3528]"
            />
          </div>
        </div>

        {duration.valid && (
          <div className="p-3 rounded-2xl bg-[#FAF1DE] border border-[#D4AF37]/50 flex items-center gap-2.5 text-xs">
            <Calendar className="w-4 h-4 text-[#0F5B44] shrink-0" />
            <div>
              <p className="font-bold text-[#0B3528]">Trip Duration</p>
              <p className="text-[#0F5B44] font-black">
                {duration.days} {duration.days === 1 ? 'Day' : 'Days'} · {duration.nights}{' '}
                {duration.nights === 1 ? 'Night' : 'Nights'}
              </p>
            </div>
          </div>
        )}

        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="text-xs font-bold text-[#0B3528]">Short Description</label>
            <span className="text-[10px] text-gray-500">{draft.shortDescription.length}/300</span>
          </div>
          <textarea
            rows={2}
            maxLength={300}
            value={draft.shortDescription}
            onChange={(e) => onChange({ shortDescription: e.target.value })}
            placeholder="Briefly describe your journey..."
            className="w-full px-3.5 py-2.5 rounded-2xl border border-[#E6D9C2] bg-white text-xs text-[#0B3528] focus:outline-none focus:border-[#0F5B44]"
          />
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
   STEP 02 — SELECT DESTINATIONS
   ============================================================================ */
export const DestinationSelectionStep: React.FC<{
  draft: TripDraft;
  onChange: (patch: Partial<TripDraft>) => void;
}> = ({ draft, onChange }) => {
  const [query, setQuery] = useState('');
  const [sourceTab, setSourceTab] = useState<'all' | 'explore' | 'pilgrimage' | 'temples' | 'nature' | 'heritage'>('all');
  const [stateFilter, setStateFilter] = useState('All');
  const [showCustomForm, setShowCustomForm] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customState, setCustomState] = useState('Andhra Pradesh');
  const [dragIdx, setDragIdx] = useState<number | null>(null);

  const pool = useMemo(() => {
    if (sourceTab === 'explore') return getExploreBharatDestinations();
    if (sourceTab === 'pilgrimage') return getPilgrimageDestinations();
    return getCanonicalDestinations();
  }, [sourceTab]);

  const searchResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    return pool
      .filter((d) => {
        if (stateFilter !== 'All' && d.state !== stateFilter) return false;
        if (sourceTab === 'temples' && !`${d.category} ${(d.categories || []).join(' ')}`.toLowerCase().includes('temple')) {
          return false;
        }
        if (sourceTab === 'nature' && !`${d.category} ${(d.categories || []).join(' ')}`.toLowerCase().match(/nature|hill|waterfall|beach|wildlife/)) {
          return false;
        }
        if (sourceTab === 'heritage' && !`${d.category} ${(d.categories || []).join(' ')}`.toLowerCase().match(/heritage|fort|palace|monument/)) {
          return false;
        }
        if (!q) return true;
        return (
          d.name.toLowerCase().includes(q) ||
          (d.shortName || '').toLowerCase().includes(q) ||
          d.state.toLowerCase().includes(q) ||
          (d.district || '').toLowerCase().includes(q) ||
          (d.category || '').toLowerCase().includes(q)
        );
      })
      .slice(0, 18);
  }, [pool, query, stateFilter, sourceTab]);

  const addDestination = (dest: SelectedDestinationDraft) => {
    if (draft.destinations.some((d) => d.id === dest.id)) return;
    const nextList = [...draft.destinations, dest];
    onChange({
      destinations: nextList,
      mainDestinationId: draft.mainDestinationId || dest.id,
    });
  };

  const removeDestination = (id: string) => {
    const nextList = draft.destinations.filter((d) => d.id !== id);
    onChange({
      destinations: nextList,
      mainDestinationId:
        draft.mainDestinationId === id ? nextList[0]?.id || null : draft.mainDestinationId,
    });
  };

  const moveDestination = (fromIdx: number, toIdx: number) => {
    if (toIdx < 0 || toIdx >= draft.destinations.length || fromIdx === toIdx) return;
    const next = [...draft.destinations];
    const [item] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, item);
    onChange({ destinations: next });
  };

  const optimizeRouteOrder = () => {
    if (draft.destinations.length < 3) return;
    const remaining = [...draft.destinations];
    const ordered: SelectedDestinationDraft[] = [remaining.shift()!];
    while (remaining.length > 0) {
      const last = ordered[ordered.length - 1];
      let bestIdx = 0;
      let bestDist = Infinity;
      remaining.forEach((cand, idx) => {
        const dist = calculateHaversineKm(
          last.coordinates.lat,
          last.coordinates.lng,
          cand.coordinates.lat,
          cand.coordinates.lng
        );
        if (dist < bestDist) {
          bestDist = dist;
          bestIdx = idx;
        }
      });
      ordered.push(remaining.splice(bestIdx, 1)[0]);
    }
    onChange({ destinations: ordered });
  };

  const totalRouteKm = useMemo(() => {
    if (draft.destinations.length < 2) return 0;
    let sum = 0;
    for (let i = 1; i < draft.destinations.length; i++) {
      const a = draft.destinations[i - 1].coordinates;
      const b = draft.destinations[i].coordinates;
      if (a.lat && b.lat) sum += calculateHaversineKm(a.lat, a.lng, b.lat, b.lng);
    }
    return Math.round(sum);
  }, [draft.destinations]);

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-serif font-black text-[#0B3528]">Select Destinations</h2>
        <p className="text-xs text-[#4A5A52]">Add the places you want to visit in this trip.</p>
      </div>

      {/* Search & Filter Controls */}
      <div className="space-y-2">
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search destination (e.g., Tirupati, Rameswaram)..."
              className="w-full pl-9 pr-3 py-2 rounded-2xl border border-[#E6D9C2] bg-white text-xs text-[#0B3528]"
            />
          </div>
          <select
            value={stateFilter}
            onChange={(e) => setStateFilter(e.target.value)}
            className="px-2.5 py-2 rounded-2xl border border-[#E6D9C2] bg-white text-[11px] font-bold text-[#0B3528] max-w-[140px]"
          >
            <option value="All">All States (36)</option>
            {INDIAN_STATES.map((st) => (
              <option key={st.id} value={st.name}>
                {st.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          {[
            { id: 'all', label: 'All' },
            { id: 'explore', label: 'Explore Bharat' },
            { id: 'pilgrimage', label: 'Pilgrimage' },
            { id: 'temples', label: 'Temples' },
            { id: 'nature', label: 'Nature' },
            { id: 'heritage', label: 'Heritage' },
          ].map((pill) => (
            <button
              key={pill.id}
              type="button"
              onClick={() => setSourceTab(pill.id as any)}
              className={`px-3 py-1 rounded-full text-[11px] font-bold whitespace-nowrap cursor-pointer ${
                sourceTab === pill.id
                  ? 'bg-[#0B3528] text-white'
                  : 'bg-white border border-[#E6D9C2] text-[#0B3528]'
              }`}
            >
              {pill.label}
            </button>
          ))}
        </div>
      </div>

      {/* Added Destinations List */}
      {draft.destinations.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-black text-[#0B3528]">
              Added Destinations ({draft.destinations.length})
            </h3>
            {draft.destinations.length >= 3 && (
              <button
                type="button"
                onClick={optimizeRouteOrder}
                className="text-[11px] font-bold text-[#0F5B44] hover:underline flex items-center gap-1 cursor-pointer"
              >
                <Sparkles className="w-3 h-3" />
                <span>Optimize Order</span>
              </button>
            )}
          </div>

          <div className="space-y-2">
            {draft.destinations.map((dest, idx) => {
              const isMain = draft.mainDestinationId === dest.id;
              const canonicalMatch = getCanonicalDestinations().find((c) => c.id === dest.id);
              const thumbUrl = canonicalMatch ? getEffectiveDestinationImageUrl(canonicalMatch) : '/images/covers/india-temples.jpg';
              return (
                <div
                  key={dest.id}
                  draggable
                  onDragStart={() => setDragIdx(idx)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => {
                    if (dragIdx !== null) moveDestination(dragIdx, idx);
                    setDragIdx(null);
                  }}
                  className="p-2.5 rounded-2xl bg-white border border-[#E6D9C2] flex items-center gap-2.5 shadow-2xs"
                >
                  <span className="w-6 h-6 rounded-full bg-[#D4AF37] text-[#0B3528] text-[11px] font-black flex items-center justify-center shrink-0">
                    {idx + 1}
                  </span>
                  <img
                    src={thumbUrl}
                    alt={dest.name}
                    className="w-11 h-11 rounded-xl object-cover shrink-0 bg-[#0B3528]"
                  />
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-black text-[#0B3528] truncate">{dest.name}</p>
                    <p className="text-[10.5px] text-gray-500 truncate">
                      {dest.district ? `${dest.district}, ` : ''}
                      {dest.state} • {dest.category}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => onChange({ mainDestinationId: dest.id })}
                      title={isMain ? 'Main Destination' : 'Set as Main Destination'}
                      className={`p-1 rounded-lg cursor-pointer ${
                        isMain ? 'text-amber-500 bg-amber-50' : 'text-gray-400 hover:text-amber-500'
                      }`}
                    >
                      <Star className={`w-3.5 h-3.5 ${isMain ? 'fill-amber-500' : ''}`} />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveDestination(idx, idx - 1)}
                      disabled={idx === 0}
                      aria-label="Move up"
                      className="p-1 text-gray-400 hover:text-[#0B3528] disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveDestination(idx, idx + 1)}
                      disabled={idx === draft.destinations.length - 1}
                      aria-label="Move down"
                      className="p-1 text-gray-400 hover:text-[#0B3528] disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <GripVertical className="w-3.5 h-3.5 text-gray-300 hidden sm:block" />
                    <button
                      type="button"
                      onClick={() => removeDestination(dest.id)}
                      aria-label="Remove destination"
                      className="p-1 text-rose-500 hover:bg-rose-50 rounded-lg cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Search Results Catalog */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <p className="text-[11px] font-bold text-[#0F5B44]">
            {query.trim() ? 'Matching Places' : 'Suggested Verified Places'}
          </p>
          <button
            type="button"
            onClick={() => setShowCustomForm((v) => !v)}
            className="text-[11px] font-bold text-[#0B3528] hover:underline flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3 h-3" />
            <span>Add Custom Place</span>
          </button>
        </div>

        {showCustomForm && (
          <div className="p-3 rounded-2xl bg-[#FAF1DE] border border-[#D4AF37]/50 flex flex-wrap gap-2">
            <input
              type="text"
              value={customName}
              onChange={(e) => setCustomName(e.target.value)}
              placeholder="Custom destination name..."
              className="flex-1 min-w-[150px] px-3 py-1.5 rounded-xl border border-[#E6D9C2] bg-white text-xs"
            />
            <select
              value={customState}
              onChange={(e) => setCustomState(e.target.value)}
              className="px-2.5 py-1.5 rounded-xl border border-[#E6D9C2] bg-white text-xs"
            >
              {INDIAN_STATES.map((s) => (
                <option key={s.id} value={s.name}>
                  {s.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => {
                if (!customName.trim()) return;
                addDestination({
                  id: `custom-${Date.now()}`,
                  name: customName.trim(),
                  state: customState,
                  district: '',
                  category: 'Custom',
                  coordinates: { lat: 0, lng: 0 },
                  isCustom: true,
                });
                setCustomName('');
                setShowCustomForm(false);
              }}
              className="px-3 py-1.5 rounded-xl bg-[#0B3528] text-white text-xs font-bold cursor-pointer"
            >
              Add
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-56 overflow-y-auto pr-0.5">
          {searchResults.map((d) => {
            const added = draft.destinations.some((x) => x.id === d.id);
            const img = getEffectiveDestinationImageUrl(d);
            return (
              <button
                key={d.id}
                type="button"
                disabled={added}
                onClick={() =>
                  addDestination({
                    id: d.id,
                    name: d.shortName || d.name,
                    state: d.state,
                    district: d.district || '',
                    category: d.category,
                    coordinates: d.coordinates,
                  })
                }
                className={`p-2 rounded-2xl border text-left flex items-center gap-2.5 transition-all cursor-pointer ${
                  added
                    ? 'bg-emerald-50 border-emerald-300 opacity-70'
                    : 'bg-white border-[#E6D9C2] hover:border-[#0F5B44]'
                }`}
              >
                <img src={img} alt={d.name} className="w-10 h-10 rounded-xl object-cover shrink-0 bg-[#0B3528]" />
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-bold text-[#0B3528] truncate">{d.shortName || d.name}</p>
                  <p className="text-[10px] text-gray-500 truncate">
                    {d.state} • {d.category}
                  </p>
                </div>
                <span className="text-[10px] font-black text-[#0F5B44] shrink-0">
                  {added ? 'Added' : '+ Add'}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Route & Distance Summary */}
      {draft.destinations.length > 0 && (
        <div className="p-3 rounded-2xl bg-white border border-[#E6D9C2] space-y-1.5 text-xs">
          <div className="flex items-center gap-2 font-bold text-[#0B3528]">
            <Route className="w-4 h-4 text-[#0F5B44]" />
            <span>Route Order:</span>
            <span className="text-[#0F5B44] truncate">
              {draft.destinations.map((d) => d.name).join(' → ')}
            </span>
          </div>
          {totalRouteKm > 0 && (
            <p className="text-[11px] text-gray-600 pl-6">
              Total Distance (Approx.): <strong>~ {totalRouteKm.toLocaleString('en-IN')} km</strong>
            </p>
          )}
        </div>
      )}
    </div>
  );
};

/* ============================================================================
   STEP 03 — TRAVELLERS & PREFERENCES
   ============================================================================ */
export const TravellerPreferencesStep: React.FC<{
  draft: TripDraft;
  onChange: (patch: Partial<TripDraft>) => void;
}> = ({ draft, onChange }) => {
  const transportOptions: { id: TransportOption; icon: React.ReactNode }[] = [
    { id: 'Train', icon: <Train className="w-4 h-4" /> },
    { id: 'Bus', icon: <Bus className="w-4 h-4" /> },
    { id: 'Car', icon: <Car className="w-4 h-4" /> },
    { id: 'Flight', icon: <Plane className="w-4 h-4" /> },
    { id: 'Bike', icon: <Bike className="w-4 h-4" /> },
    { id: 'Rental', icon: <Car className="w-4 h-4" /> },
    { id: 'Walking', icon: <Footprints className="w-4 h-4" /> },
    { id: 'Mixed', icon: <Route className="w-4 h-4" /> },
  ];

  const accommodationOptions: { id: AccommodationOption; icon: React.ReactNode }[] = [
    { id: 'Hotel', icon: <Hotel className="w-4 h-4" /> },
    { id: 'Dharamshala', icon: <Landmark className="w-4 h-4" /> },
    { id: 'Hostel', icon: <Building2 className="w-4 h-4" /> },
    { id: 'Homestay', icon: <Home className="w-4 h-4" /> },
    { id: 'Resort', icon: <Sparkles className="w-4 h-4" /> },
    { id: 'Camping', icon: <Tent className="w-4 h-4" /> },
    { id: 'Guesthouse', icon: <Home className="w-4 h-4" /> },
    { id: 'No Accommodation', icon: <X className="w-4 h-4" /> },
  ];

  const toggleTransport = (t: TransportOption) => {
    const exists = draft.transportPreferences.includes(t);
    const next = exists
      ? draft.transportPreferences.filter((x) => x !== t)
      : [...draft.transportPreferences, t];
    onChange({ transportPreferences: next.length > 0 ? next : [t] });
  };

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-serif font-black text-[#0B3528]">Travellers &amp; Preferences</h2>
        <p className="text-xs text-[#4A5A52]">Who is joining your journey?</p>
      </div>

      {/* Number of Travellers */}
      <div className="p-3.5 rounded-2xl bg-white border border-[#E6D9C2] space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-[#0B3528]">Number of Travellers</span>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => {
                const next = Math.max(1, draft.travellersCount - 1);
                onChange({
                  travellersCount: next,
                  adultsCount: Math.max(1, Math.min(draft.adultsCount, next)),
                });
              }}
              className="w-8 h-8 rounded-full border border-[#E6D9C2] bg-[#FAF6ED] font-black text-[#0B3528] cursor-pointer"
            >
              -
            </button>
            <span className="text-base font-black text-[#0B3528] w-6 text-center">{draft.travellersCount}</span>
            <button
              type="button"
              onClick={() => {
                const next = draft.travellersCount + 1;
                onChange({ travellersCount: next, adultsCount: draft.adultsCount + 1 });
              }}
              className="w-8 h-8 rounded-full border border-[#E6D9C2] bg-[#FAF6ED] font-black text-[#0B3528] cursor-pointer"
            >
              +
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 text-xs">
          <div>
            <label className="text-[10.5px] font-bold text-gray-500">Adults</label>
            <input
              type="number"
              min={1}
              value={draft.adultsCount}
              onChange={(e) => {
                const adults = Math.max(1, Number(e.target.value) || 1);
                onChange({ adultsCount: adults, travellersCount: adults + draft.childrenCount });
              }}
              className="w-full mt-0.5 px-2.5 py-1.5 rounded-xl border border-[#E6D9C2] bg-[#FAF6ED] font-bold"
            />
          </div>
          <div>
            <label className="text-[10.5px] font-bold text-gray-500">Children</label>
            <input
              type="number"
              min={0}
              value={draft.childrenCount}
              onChange={(e) => {
                const children = Math.max(0, Number(e.target.value) || 0);
                onChange({ childrenCount: children, travellersCount: draft.adultsCount + children });
              }}
              className="w-full mt-0.5 px-2.5 py-1.5 rounded-xl border border-[#E6D9C2] bg-[#FAF6ED] font-bold"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(['Solo', 'Family', 'Friends', 'Group', 'Couple'] as TravellerGroupType[]).map((gt) => (
            <button
              key={gt}
              type="button"
              onClick={() => onChange({ travellerType: gt })}
              className={`px-3 py-1 rounded-full text-[11px] font-bold cursor-pointer ${
                draft.travellerType === gt
                  ? 'bg-[#0B3528] text-white'
                  : 'bg-[#FAF6ED] border border-[#E6D9C2] text-[#0B3528]'
              }`}
            >
              {gt}
            </button>
          ))}
        </div>
      </div>

      {/* Preferred Transport */}
      <div>
        <label className="text-xs font-bold text-[#0B3528] block mb-1.5">Preferred Transport (Multi-select)</label>
        <div className="grid grid-cols-4 gap-2">
          {transportOptions.map((t) => {
            const active = draft.transportPreferences.includes(t.id);
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => toggleTransport(t.id)}
                className={`py-2 px-1 rounded-2xl border text-[11px] font-bold flex flex-col items-center gap-1 cursor-pointer ${
                  active
                    ? 'bg-[#0B3528] text-white border-[#0B3528]'
                    : 'bg-white text-[#0B3528] border-[#E6D9C2]'
                }`}
              >
                {t.icon}
                <span>{t.id}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Accommodation */}
      <div>
        <label className="text-xs font-bold text-[#0B3528] block mb-1.5">Accommodation</label>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {accommodationOptions.map((a) => {
            const active = draft.accommodationPreference === a.id;
            return (
              <button
                key={a.id}
                type="button"
                onClick={() => onChange({ accommodationPreference: a.id })}
                className={`py-2 px-2 rounded-2xl border text-[11px] font-bold flex flex-col items-center gap-1 cursor-pointer ${
                  active
                    ? 'bg-[#0B3528] text-white border-[#0B3528]'
                    : 'bg-white text-[#0B3528] border-[#E6D9C2]'
                }`}
              >
                {a.icon}
                <span className="truncate max-w-full">{a.id}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Food & Pace */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="text-xs font-bold text-[#0B3528] block mb-1.5">Food Preference</label>
          <div className="flex flex-wrap gap-1.5">
            {(['Any', 'Veg', 'Non-Veg', 'Vegan', 'Other'] as FoodPreference[]).map((fp) => (
              <button
                key={fp}
                type="button"
                onClick={() => onChange({ foodPreference: fp })}
                className={`px-3 py-1.5 rounded-full text-[11px] font-bold cursor-pointer ${
                  draft.foodPreference === fp
                    ? 'bg-[#0B3528] text-white'
                    : 'bg-white border border-[#E6D9C2] text-[#0B3528]'
                }`}
              >
                {fp}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="text-xs font-bold text-[#0B3528] block mb-1.5">Travel Pace</label>
          <div className="flex gap-1.5">
            {(['Relaxed', 'Moderate', 'Fast'] as TravelPace[]).map((pace) => (
              <button
                key={pace}
                type="button"
                onClick={() => onChange({ travelPace: pace })}
                className={`flex-1 py-1.5 rounded-full text-[11px] font-bold cursor-pointer ${
                  draft.travelPace === pace
                    ? 'bg-[#0B3528] text-white'
                    : 'bg-white border border-[#E6D9C2] text-[#0B3528]'
                }`}
              >
                {pace}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Additional Preferences */}
      <div className="p-3 rounded-2xl bg-white border border-[#E6D9C2] space-y-2 text-xs">
        <div className="flex flex-wrap gap-4">
          <label className="flex items-center gap-2 font-bold text-[#0B3528] cursor-pointer">
            <input
              type="checkbox"
              checked={draft.familyFriendly}
              onChange={(e) => onChange({ familyFriendly: e.target.checked })}
            />
            <span>Family-friendly</span>
          </label>
          <label className="flex items-center gap-2 font-bold text-[#0B3528] cursor-pointer">
            <input
              type="checkbox"
              checked={draft.seniorFriendly}
              onChange={(e) => onChange({ seniorFriendly: e.target.checked })}
            />
            <span>Senior-citizen-friendly</span>
          </label>
        </div>
        <input
          type="text"
          value={draft.accessibilityNotes}
          onChange={(e) => onChange({ accessibilityNotes: e.target.value })}
          placeholder="Optional accessibility or language notes (e.g., Wheelchair, Telugu/Hindi)..."
          className="w-full px-3 py-1.5 rounded-xl border border-[#E6D9C2] bg-[#FAF6ED] text-xs"
        />
      </div>
    </div>
  );
};

/* ============================================================================
   STEP 04 — BUDGET PLANNING
   ============================================================================ */
export const BudgetPlanningStep: React.FC<{
  draft: TripDraft;
  onChange: (patch: Partial<TripDraft>) => void;
  errors: string[];
}> = ({ draft, onChange, errors }) => {
  const spendable = Math.max(0, draft.totalBudget - draft.emergencyReserve);
  const allocated = draft.budgetAllocations.reduce((s, c) => s + (Number(c.amount) || 0), 0);
  const remaining = spendable - allocated;

  const updateTotalBudget = (nextTotal: number) => {
    const safeTotal = Math.max(0, nextTotal);
    onChange({
      totalBudget: safeTotal,
      budgetAllocations: computeSuggestedBudgetAllocation(
        safeTotal,
        Math.min(draft.emergencyReserve, safeTotal),
        draft.tripType
      ),
    });
  };

  // Build SVG Donut arcs
  const totalForChart = Math.max(1, allocated);
  let cumulativePct = 0;

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-serif font-black text-[#0B3528]">Budget Planning</h2>
        <p className="text-xs text-[#4A5A52]">Plan your travel budget and expense estimate.</p>
      </div>

      {errors.length > 0 && (
        <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200 text-xs text-rose-800 space-y-0.5">
          {errors.map((e) => (
            <p key={e}>• {e}</p>
          ))}
        </div>
      )}

      <div className="p-3.5 rounded-2xl bg-white border border-[#E6D9C2] space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex-1">
            <label className="text-xs font-bold text-[#0B3528] block mb-1">Total Trip Budget</label>
            <div className="relative">
              <Wallet className="w-4 h-4 text-[#0F5B44] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="number"
                min={0}
                value={draft.totalBudget}
                onChange={(e) => updateTotalBudget(Number(e.target.value) || 0)}
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-[#E6D9C2] bg-[#FAF6ED] text-sm font-black text-[#0B3528]"
              />
            </div>
          </div>
          <div className="w-24">
            <label className="text-xs font-bold text-[#0B3528] block mb-1">Currency</label>
            <select
              value={draft.currency}
              onChange={(e) => onChange({ currency: e.target.value })}
              className="w-full px-2.5 py-2 rounded-xl border border-[#E6D9C2] bg-[#FAF6ED] text-xs font-bold text-[#0B3528]"
            >
              <option value="INR">INR (₹)</option>
              <option value="USD">USD ($)</option>
              <option value="EUR">EUR (€)</option>
              <option value="GBP">GBP (£)</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {[5000, 10000, 15000, 25000, 50000].map((amt) => (
            <button
              key={amt}
              type="button"
              onClick={() => updateTotalBudget(amt)}
              className={`px-3 py-1 rounded-full text-[11px] font-bold cursor-pointer ${
                draft.totalBudget === amt
                  ? 'bg-[#0B3528] text-white'
                  : 'bg-[#FAF6ED] border border-[#E6D9C2] text-[#0B3528]'
              }`}
            >
              ₹{(amt / 1000).toFixed(0)}K
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="text-[11px] font-bold text-[#0B3528] block mb-1">Emergency Reserve</label>
            <input
              type="number"
              min={0}
              value={draft.emergencyReserve}
              onChange={(e) => {
                const res = Math.max(0, Number(e.target.value) || 0);
                onChange({
                  emergencyReserve: res,
                  budgetAllocations: computeSuggestedBudgetAllocation(draft.totalBudget, res, draft.tripType),
                });
              }}
              className="w-full px-3 py-2 rounded-xl border border-[#E6D9C2] bg-[#FAF6ED] text-xs font-bold text-[#0B3528]"
            />
          </div>
          <div>
            <label className="text-[11px] font-bold text-[#0B3528] block mb-1">Opening Cash (Funding)</label>
            <input
              type="number"
              min={0}
              value={draft.openingCash}
              onChange={(e) => onChange({ openingCash: Math.max(0, Number(e.target.value) || 0) })}
              className="w-full px-3 py-2 rounded-xl border border-[#E6D9C2] bg-[#FAF6ED] text-xs font-bold text-[#0B3528]"
            />
          </div>
        </div>
      </div>

      {/* Estimated Allocation Donut + Editable Categories */}
      <div className="p-3.5 rounded-2xl bg-white border border-[#E6D9C2] space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-black text-[#0B3528]">Estimated Allocation</h3>
          <button
            type="button"
            onClick={() =>
              onChange({
                budgetAllocations: computeSuggestedBudgetAllocation(
                  draft.totalBudget,
                  draft.emergencyReserve,
                  draft.tripType
                ),
              })
            }
            className="text-[11px] font-bold text-[#0F5B44] hover:underline cursor-pointer"
          >
            Auto-Balance
          </button>
        </div>

        <div className="flex items-center justify-center py-1">
          <svg viewBox="0 0 120 120" className="w-32 h-32">
            <circle cx="60" cy="60" r="46" fill="none" stroke="#FAF6ED" strokeWidth="16" />
            {draft.budgetAllocations.map((cat) => {
              const pct = (cat.amount / totalForChart) * 100;
              const circumference = 2 * Math.PI * 46;
              const dash = (pct / 100) * circumference;
              const offset = -((cumulativePct / 100) * circumference);
              cumulativePct += pct;
              if (cat.amount <= 0) return null;
              return (
                <circle
                  key={cat.id}
                  cx="60"
                  cy="60"
                  r="46"
                  fill="none"
                  stroke={cat.color}
                  strokeWidth="16"
                  strokeDasharray={`${dash} ${circumference}`}
                  strokeDashoffset={offset}
                  transform="rotate(-90 60 60)"
                />
              );
            })}
            <text x="60" y="57" textAnchor="middle" fontSize="11" fontWeight="bold" fill="#0B3528">
              ₹{spendable.toLocaleString('en-IN')}
            </text>
            <text x="60" y="70" textAnchor="middle" fontSize="8" fill="#4A5A52">
              Spendable
            </text>
          </svg>
        </div>

        <div className="space-y-2">
          {draft.budgetAllocations.map((cat, idx) => {
            const pct = spendable > 0 ? Math.round((cat.amount / spendable) * 100) : 0;
            return (
              <div key={cat.id} className="flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: cat.color }} />
                  <span className="font-semibold text-[#0B3528] truncate">{cat.label}</span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <input
                    type="number"
                    min={0}
                    value={cat.amount}
                    onChange={(e) => {
                      const val = Math.max(0, Number(e.target.value) || 0);
                      const next = draft.budgetAllocations.map((c, i) =>
                        i === idx ? { ...c, amount: val } : c
                      );
                      onChange({ budgetAllocations: next });
                    }}
                    className="w-20 px-2 py-1 rounded-lg border border-[#E6D9C2] bg-[#FAF6ED] text-right font-bold text-[#0B3528]"
                  />
                  <span className="w-9 text-right text-[10.5px] text-gray-500 font-bold">{pct}%</span>
                </div>
              </div>
            );
          })}
        </div>

        <div className="pt-2 border-t border-[#E6D9C2] flex items-center justify-between text-[11px]">
          <span className="text-gray-600">Remaining Unallocated:</span>
          <span className={`font-black ${remaining < 0 ? 'text-rose-600' : 'text-[#0F5B44]'}`}>
            ₹{remaining.toLocaleString('en-IN')}
          </span>
        </div>

        <div className="p-2.5 rounded-xl bg-[#FAF1DE] text-[11px] text-[#0B3528]">
          You can track actual expenses after trip creation. Opening cash is recorded as initial funding, not an expense.
        </div>
      </div>
    </div>
  );
};
