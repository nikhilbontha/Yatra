'use client';

import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bike,
  Bus,
  Calendar,
  Car,
  Check,
  Compass,
  Landmark,
  MapPin,
  Plane,
  Search,
  Sparkles,
  Train,
  Users,
  X,
} from 'lucide-react';
import { INDIAN_STATES } from '@/lib/atlas-data';
import { getCanonicalDestinations } from '@/lib/destination-classification';
import { getEffectiveDestinationImageUrl } from '@/lib/destination-image-engine';
import {
  getAiPlannerReadiness,
  type AiPlannerAnswers,
  type AiPlannerStep,
  type AiSelectedDestination,
} from '@/lib/ai-planner-types';

const STEP_LABELS: { step: AiPlannerStep; short: string }[] = [
  { step: 1, short: 'Trip Type' },
  { step: 2, short: 'Destinations' },
  { step: 3, short: 'Travel Dates' },
  { step: 4, short: 'Travellers' },
  { step: 5, short: 'Budget' },
  { step: 6, short: 'Transport' },
  { step: 7, short: 'Stay & Food' },
  { step: 8, short: 'Interests' },
  { step: 9, short: 'Review & Plan' },
];

export const AiPlannerWizard: React.FC<{
  answers: AiPlannerAnswers;
  onChange: (patch: Partial<AiPlannerAnswers>) => void;
  onGeneratePlan: () => void;
  isGenerating?: boolean;
}> = ({ answers, onChange, onGeneratePlan, isGenerating }) => {
  const [destSearch, setDestSearch] = useState('');
  const allDests = useMemo(() => getCanonicalDestinations(), []);
  const readiness = useMemo(() => getAiPlannerReadiness(answers), [answers]);

  const matchingDests = useMemo(() => {
    const q = destSearch.trim().toLowerCase();
    return allDests
      .filter((d) => {
        if (!q) return true;
        return (
          d.name.toLowerCase().includes(q) ||
          (d.shortName || '').toLowerCase().includes(q) ||
          d.state.toLowerCase().includes(q) ||
          (d.district || '').toLowerCase().includes(q)
        );
      })
      .slice(0, 14);
  }, [allDests, destSearch]);

  const setStep = (s: AiPlannerStep) => onChange({ currentStep: s });

  const toggleMulti = (list: string[], val: string, key: 'tripTypes' | 'transportModes' | 'foodPreferences' | 'interests') => {
    const exists = list.includes(val);
    const next = exists ? list.filter((x) => x !== val) : [...list, val];
    onChange({ [key]: next.length > 0 ? next : [val] } as Partial<AiPlannerAnswers>);
  };

  const addDest = (d: AiSelectedDestination) => {
    if (answers.destinations.some((x) => x.id === d.id)) return;
    onChange({ destinations: [...answers.destinations, d] });
  };

  return (
    <div className="space-y-4">
      {/* 9-Step Progress Strip */}
      <div className="bg-white rounded-3xl p-3 border border-[#E6D9C2] overflow-x-auto no-scrollbar">
        <div className="flex items-center justify-between gap-1.5 min-w-[580px]">
          {STEP_LABELS.map((item, idx) => {
            const done = item.step < answers.currentStep;
            const current = item.step === answers.currentStep;
            return (
              <React.Fragment key={item.step}>
                <button
                  type="button"
                  onClick={() => setStep(item.step)}
                  className="flex flex-col items-center gap-1 cursor-pointer group shrink-0"
                >
                  <span
                    className={`w-6 h-6 rounded-full text-[10px] font-black flex items-center justify-center transition-all ${
                      current
                        ? 'bg-[#0B3528] text-white ring-2 ring-[#D4AF37]'
                        : done
                        ? 'bg-[#0F5B44] text-white'
                        : 'bg-[#FAF6ED] border border-[#E6D9C2] text-gray-500'
                    }`}
                  >
                    {done ? <Check className="w-3 h-3" /> : item.step}
                  </span>
                  <span
                    className={`text-[9.5px] font-bold whitespace-nowrap ${
                      current ? 'text-[#0B3528]' : 'text-gray-500'
                    }`}
                  >
                    {item.short}
                  </span>
                </button>
                {idx < STEP_LABELS.length - 1 && (
                  <div
                    className={`flex-1 h-0.5 rounded-full mb-3 ${
                      item.step < answers.currentStep ? 'bg-[#0F5B44]' : 'bg-[#E6D9C2]'
                    }`}
                  />
                )}
              </React.Fragment>
            );
          })}
        </div>
      </div>

      {/* STEP CONTENT */}
      <div className="bg-white rounded-3xl p-4 sm:p-5 border border-[#E6D9C2] space-y-4 shadow-2xs">
        <p className="text-[11px] font-black uppercase tracking-wider text-[#0F5B44]">
          Step {answers.currentStep} of 9
        </p>

        {/* STEP 1 — TRIP TYPE */}
        {answers.currentStep === 1 && (
          <div className="space-y-3">
            <div>
              <h3 className="text-lg font-serif font-black text-[#0B3528]">Choose Your Trip Type</h3>
              <p className="text-xs text-gray-500">Tell me the main purpose of your journey (select one or more).</p>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {[
                { label: 'Pilgrimage / Temple Tour', img: '/images/covers/india-temples.jpg' },
                { label: 'Sightseeing / Leisure', img: '/images/covers/india-heritage.jpg' },
                { label: 'Family Vacation', img: '/images/covers/india-nature.jpg' },
                { label: 'Solo Travel', img: '/images/covers/india-himalayas.jpg' },
                { label: 'Group Trip', img: '/images/covers/india-ghats.jpg' },
                { label: 'Adventure / Trekking', img: '/images/covers/india-himalayas.jpg' },
                { label: 'Road Trip', img: '/images/covers/india-beaches.jpg' },
                { label: 'Custom Trip', img: '/images/covers/india-heritage.jpg' },
              ].map((t) => {
                const active = answers.tripTypes.includes(t.label);
                return (
                  <button
                    key={t.label}
                    type="button"
                    onClick={() => toggleMulti(answers.tripTypes, t.label, 'tripTypes')}
                    className={`relative rounded-2xl overflow-hidden border-2 text-left transition-all cursor-pointer ${
                      active ? 'border-[#0B3528] ring-2 ring-[#D4AF37]/60' : 'border-[#E6D9C2]'
                    }`}
                  >
                    <img src={t.img} alt={t.label} className="w-full h-20 object-cover" />
                    {active && (
                      <span className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-[#0F5B44] text-white flex items-center justify-center">
                        <Check className="w-3 h-3" />
                      </span>
                    )}
                    <div className="p-2 bg-[#FAF6ED]">
                      <p className="text-[11px] font-black text-[#0B3528] leading-tight">{t.label}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* STEP 2 — DESTINATIONS */}
        {answers.currentStep === 2 && (
          <div className="space-y-3 text-xs">
            <div>
              <h3 className="text-lg font-serif font-black text-[#0B3528]">Choose Your Destinations</h3>
              <p className="text-xs text-gray-500">Select your starting location and the places you want to visit.</p>
            </div>

            <div>
              <label className="font-bold text-[#0B3528] block mb-1">Starting From</label>
              <div className="relative">
                <MapPin className="w-4 h-4 text-[#0F5B44] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={answers.startingFrom}
                  onChange={(e) => onChange({ startingFrom: e.target.value })}
                  placeholder="e.g., Hyderabad, Telangana"
                  className="w-full pl-9 pr-3 py-2 rounded-xl border border-[#E6D9C2] bg-[#FAF6ED] font-semibold"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onChange({ destinationMode: 'specific' })}
                className={`p-2.5 rounded-xl border font-bold cursor-pointer ${
                  answers.destinationMode === 'specific'
                    ? 'bg-[#0B3528] text-white border-[#0B3528]'
                    : 'bg-[#FAF6ED] border-[#E6D9C2] text-[#0B3528]'
                }`}
              >
                Select specific destinations
              </button>
              <button
                type="button"
                onClick={() => onChange({ destinationMode: 'ai-suggest' })}
                className={`p-2.5 rounded-xl border font-bold cursor-pointer ${
                  answers.destinationMode === 'ai-suggest'
                    ? 'bg-[#0B3528] text-white border-[#0B3528]'
                    : 'bg-[#FAF6ED] border-[#E6D9C2] text-[#0B3528]'
                }`}
              >
                Get AI suggestions by state
              </button>
            </div>

            {answers.destinationMode === 'ai-suggest' && (
              <div>
                <label className="font-bold text-[#0B3528] block mb-1">Target State / UT</label>
                <select
                  value={answers.targetStateOrRegion}
                  onChange={(e) => onChange({ targetStateOrRegion: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-[#E6D9C2] bg-[#FAF6ED] font-bold"
                >
                  <option value="">Select a State / UT...</option>
                  {INDIAN_STATES.map((s) => (
                    <option key={s.id} value={s.name}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="relative">
              <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={destSearch}
                onChange={(e) => setDestSearch(e.target.value)}
                placeholder="Search NIKDHARA destination, city, temple..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-[#E6D9C2] bg-[#FAF6ED]"
              />
            </div>

            {answers.destinations.length > 0 && (
              <div className="space-y-1.5">
                <p className="font-black text-[#0B3528]">Selected Stops ({answers.destinations.length})</p>
                {answers.destinations.map((d, idx) => (
                  <div
                    key={d.id}
                    className="p-2 rounded-xl bg-[#DDF3E4]/50 border border-emerald-200 flex items-center justify-between"
                  >
                    <span className="font-bold text-[#0B3528]">
                      {idx + 1}. {d.name} ({d.state})
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        onChange({ destinations: answers.destinations.filter((x) => x.id !== d.id) })
                      }
                      className="text-rose-600 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-44 overflow-y-auto">
              {matchingDests.map((d) => {
                const added = answers.destinations.some((x) => x.id === d.id);
                return (
                  <button
                    key={d.id}
                    type="button"
                    disabled={added}
                    onClick={() =>
                      addDest({
                        id: d.id,
                        name: d.shortName || d.name,
                        state: d.state,
                        district: d.district || '',
                        category: d.category,
                        coordinates: d.coordinates,
                      })
                    }
                    className={`p-2 rounded-xl border text-left flex items-center gap-2 cursor-pointer ${
                      added ? 'bg-emerald-50 border-emerald-200 opacity-60' : 'bg-white border-[#E6D9C2] hover:border-[#0F5B44]'
                    }`}
                  >
                    <img
                      src={getEffectiveDestinationImageUrl(d)}
                      alt={d.name}
                      className="w-9 h-9 rounded-lg object-cover shrink-0 bg-[#0B3528]"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="font-bold text-[#0B3528] truncate">{d.shortName || d.name}</p>
                      <p className="text-[10px] text-gray-500 truncate">{d.state}</p>
                    </div>
                    <span className="text-[10px] font-black text-[#0F5B44]">{added ? 'Added' : '+ Add'}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* STEP 3 — TRAVEL DATES */}
        {answers.currentStep === 3 && (
          <div className="space-y-3 text-xs">
            <div>
              <h3 className="text-lg font-serif font-black text-[#0B3528]">Select Travel Dates</h3>
              <p className="text-xs text-gray-500">Choose your travel period and flexibility.</p>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="font-bold text-[#0B3528] block mb-1">Start Date</label>
                <input
                  type="date"
                  value={answers.startDate}
                  onChange={(e) => onChange({ startDate: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-[#E6D9C2] bg-[#FAF6ED] font-bold"
                />
              </div>
              <div>
                <label className="font-bold text-[#0B3528] block mb-1">End Date</label>
                <input
                  type="date"
                  value={answers.endDate}
                  min={answers.startDate || undefined}
                  onChange={(e) => onChange({ endDate: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-[#E6D9C2] bg-[#FAF6ED] font-bold"
                />
              </div>
            </div>
            <div>
              <label className="font-bold text-[#0B3528] block mb-1">Or Target Duration (Days)</label>
              <input
                type="number"
                min={1}
                max={30}
                value={readiness.computedDays}
                onChange={(e) => onChange({ durationDays: Math.max(1, Number(e.target.value) || 1) })}
                className="w-full px-3 py-2 rounded-xl border border-[#E6D9C2] bg-[#FAF6ED] font-bold"
              />
            </div>
            <div className="p-3 rounded-2xl bg-[#FAF1DE] border border-[#D4AF37]/40 flex items-center gap-2">
              <Calendar className="w-4 h-4 text-[#0F5B44]" />
              <span className="font-black text-[#0B3528]">
                Trip Duration: {readiness.computedDays} Days ({Math.max(0, readiness.computedDays - 1)} Nights)
              </span>
            </div>
            <div className="space-y-1.5">
              <p className="font-bold text-[#0B3528]">Date Flexibility</p>
              {[
                { id: 'fixed', label: 'Fixed dates (as selected)' },
                { id: 'plus-minus-2', label: 'Flexible by ±2 days' },
                { id: 'flexible', label: 'Flexible (let AI suggest best season)' },
              ].map((opt) => (
                <label key={opt.id} className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="radio"
                    checked={answers.dateFlexibility === opt.id}
                    onChange={() => onChange({ dateFlexibility: opt.id as any })}
                  />
                  <span>{opt.label}</span>
                </label>
              ))}
            </div>
          </div>
        )}

        {/* STEP 4 — TRAVELLERS */}
        {answers.currentStep === 4 && (
          <div className="space-y-3 text-xs">
            <div>
              <h3 className="text-lg font-serif font-black text-[#0B3528]">Travellers Details</h3>
              <p className="text-xs text-gray-500">Tell me about the people travelling.</p>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  ['adults', 'Adults (18–59)', 1],
                  ['children', 'Children (5–17)', 0],
                  ['seniors', 'Seniors (60+)', 0],
                ] as const
              ).map(([key, label, min]) => (
                <div key={key} className="p-2.5 rounded-2xl bg-[#FAF6ED] border border-[#E6D9C2] text-center space-y-1.5">
                  <p className="text-[10.5px] font-bold text-[#0B3528]">{label}</p>
                  <div className="flex items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => onChange({ [key]: Math.max(min, answers[key] - 1) })}
                      className="w-6 h-6 rounded-full bg-white border border-[#E6D9C2] font-black cursor-pointer"
                    >
                      -
                    </button>
                    <span className="font-black text-sm">{answers[key]}</span>
                    <button
                      type="button"
                      onClick={() => onChange({ [key]: answers[key] + 1 })}
                      className="w-6 h-6 rounded-full bg-white border border-[#E6D9C2] font-black cursor-pointer"
                    >
                      +
                    </button>
                  </div>
                </div>
              ))}
            </div>
            <div className="p-3 rounded-2xl bg-[#DDF3E4]/60 border border-emerald-200 flex items-center justify-between">
              <span className="font-bold text-[#0B3528] flex items-center gap-1.5">
                <Users className="w-4 h-4 text-[#0F5B44]" />
                <span>Total Travellers</span>
              </span>
              <span className="text-base font-black text-[#0B3528]">{readiness.totalTravellers}</span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  ['accessibilityWheelchair', 'Wheelchair / Accessibility'],
                  ['medicalAssistance', 'Medical assistance'],
                  ['childFriendly', 'Child-friendly plan'],
                  ['lessWalking', 'Prefer less walking'],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="flex items-center gap-2 p-2 rounded-xl bg-[#FAF6ED] border border-[#E6D9C2] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={answers[key]}
                    onChange={(e) => onChange({ [key]: e.target.checked })}
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>
          </div>
        )}

        {/* STEP 5 — BUDGET */}
        {answers.currentStep === 5 && (
          <div className="space-y-3 text-xs">
            <div>
              <h3 className="text-lg font-serif font-black text-[#0B3528]">Set Your Budget</h3>
              <p className="text-xs text-gray-500">Help me plan within your budget with realistic options.</p>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="font-bold text-[#0B3528] block mb-1">Total Trip Budget (₹)</label>
                <input
                  type="number"
                  min={0}
                  value={answers.totalBudget}
                  onChange={(e) => onChange({ totalBudget: Math.max(0, Number(e.target.value) || 0) })}
                  className="w-full px-3 py-2 rounded-xl border border-[#E6D9C2] bg-[#FAF6ED] font-black text-sm"
                />
              </div>
              <div>
                <label className="font-bold text-[#0B3528] block mb-1">Emergency Reserve (₹)</label>
                <input
                  type="number"
                  min={0}
                  value={answers.emergencyReserve}
                  onChange={(e) => onChange({ emergencyReserve: Math.max(0, Number(e.target.value) || 0) })}
                  className="w-full px-3 py-2 rounded-xl border border-[#E6D9C2] bg-[#FAF6ED] font-bold"
                />
              </div>
            </div>
            <div className="p-3.5 rounded-2xl bg-[#FAF1DE] border border-[#D4AF37]/50 space-y-1">
              <p className="font-black text-[#0B3528]">Budget Estimate Preview</p>
              <p>
                Per-day spendable: <strong>₹{Math.round(Math.max(0, answers.totalBudget - answers.emergencyReserve) / readiness.computedDays).toLocaleString('en-IN')}</strong>
              </p>
              <p>
                Per-person share: <strong>₹{Math.round(answers.totalBudget / readiness.totalTravellers).toLocaleString('en-IN')}</strong> ({readiness.totalTravellers} travellers)
              </p>
            </div>
          </div>
        )}

        {/* STEP 6 — TRANSPORT */}
        {answers.currentStep === 6 && (
          <div className="space-y-3 text-xs">
            <div>
              <h3 className="text-lg font-serif font-black text-[#0B3528]">Choose Transport Preferences</h3>
              <p className="text-xs text-gray-500">Select how you prefer to travel between destinations.</p>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {[
                { id: 'Train', icon: <Train className="w-4 h-4" /> },
                { id: 'Bus', icon: <Bus className="w-4 h-4" /> },
                { id: 'Flight', icon: <Plane className="w-4 h-4" /> },
                { id: 'Car / Taxi', icon: <Car className="w-4 h-4" /> },
                { id: 'Bike', icon: <Bike className="w-4 h-4" /> },
                { id: 'Mixed (Multiple)', icon: <Compass className="w-4 h-4" /> },
              ].map((t) => {
                const active = answers.transportModes.includes(t.id);
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => toggleMulti(answers.transportModes, t.id, 'transportModes')}
                    className={`p-2.5 rounded-2xl border font-bold flex flex-col items-center gap-1 cursor-pointer ${
                      active ? 'bg-[#0B3528] text-white border-[#0B3528]' : 'bg-[#FAF6ED] border-[#E6D9C2]'
                    }`}
                  >
                    {t.icon}
                    <span>{t.id}</span>
                  </button>
                );
              })}
            </div>
            {answers.transportModes.includes('Train') && (
              <div>
                <label className="font-bold text-[#0B3528] block mb-1">Train Class Preference</label>
                <select
                  value={answers.trainClass}
                  onChange={(e) => onChange({ trainClass: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-[#E6D9C2] bg-[#FAF6ED] font-bold"
                >
                  <option>Sleeper (SL)</option>
                  <option>AC 3 Tier (3A)</option>
                  <option>AC 2 Tier (2A)</option>
                  <option>Chair Car (CC)</option>
                </select>
              </div>
            )}
            <div className="flex flex-wrap gap-3">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={answers.preferDirectRoutes}
                  onChange={(e) => onChange({ preferDirectRoutes: e.target.checked })}
                />
                <span>Prefer direct routes</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={answers.considerNightTrain}
                  onChange={(e) => onChange({ considerNightTrain: e.target.checked })}
                />
                <span>Consider night travel</span>
              </label>
            </div>
          </div>
        )}

        {/* STEP 7 — STAY & FOOD */}
        {answers.currentStep === 7 && (
          <div className="space-y-3 text-xs">
            <div>
              <h3 className="text-lg font-serif font-black text-[#0B3528]">Stay &amp; Food Preferences</h3>
              <p className="text-xs text-gray-500">Choose your accommodation and dietary preferences.</p>
            </div>
            <div className="space-y-1.5">
              <p className="font-bold text-[#0B3528]">Accommodation Preference</p>
              {[
                'Budget (≤ ₹1,500)',
                'Standard (₹1,500 – ₹3,000)',
                'Comfort (₹3,000 – ₹6,000)',
                'Dharamshala / Temple Stay',
                'No accommodation required',
              ].map((tier) => (
                <label key={tier} className="flex items-center gap-2 p-2 rounded-xl bg-[#FAF6ED] border border-[#E6D9C2] cursor-pointer">
                  <input
                    type="radio"
                    checked={answers.accommodationTier === tier}
                    onChange={() => onChange({ accommodationTier: tier })}
                  />
                  <span className="font-bold text-[#0B3528]">{tier}</span>
                </label>
              ))}
            </div>
            <div className="space-y-1.5">
              <p className="font-bold text-[#0B3528]">Food Preferences</p>
              <div className="flex flex-wrap gap-1.5">
                {['Vegetarian', 'Non-Vegetarian', 'Jain Food', 'Local / Regional Cuisine', 'Famous Dishes'].map((f) => {
                  const active = answers.foodPreferences.includes(f);
                  return (
                    <button
                      key={f}
                      type="button"
                      onClick={() => toggleMulti(answers.foodPreferences, f, 'foodPreferences')}
                      className={`px-3 py-1.5 rounded-full border font-bold cursor-pointer ${
                        active ? 'bg-[#0B3528] text-white border-[#0B3528]' : 'bg-[#FAF6ED] border-[#E6D9C2]'
                      }`}
                    >
                      {f}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* STEP 8 — INTERESTS & PREFERENCES */}
        {answers.currentStep === 8 && (
          <div className="space-y-3 text-xs">
            <div>
              <h3 className="text-lg font-serif font-black text-[#0B3528]">Your Interests &amp; Trip Preferences</h3>
              <p className="text-xs text-gray-500">Select what you would like to experience.</p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {[
                'Temples & Spiritual Sites',
                'Heritage & Culture',
                'Nature & Scenic Spots',
                'Mountains & Hill Stations',
                'Beaches',
                'Waterfalls & Lakes',
                'Wildlife & Forests',
                'Local Food & Cuisine',
              ].map((intr) => {
                const active = answers.interests.includes(intr);
                return (
                  <button
                    key={intr}
                    type="button"
                    onClick={() => toggleMulti(answers.interests, intr, 'interests')}
                    className={`px-3 py-1.5 rounded-full border font-bold cursor-pointer ${
                      active ? 'bg-[#0B3528] text-white border-[#0B3528]' : 'bg-[#FAF6ED] border-[#E6D9C2]'
                    }`}
                  >
                    {intr}
                  </button>
                );
              })}
            </div>
            <div>
              <p className="font-bold text-[#0B3528] mb-1">Travel Pace</p>
              <div className="flex gap-2">
                {(['Relaxed', 'Balanced', 'Fast'] as const).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => onChange({ travelPace: p })}
                    className={`flex-1 py-2 rounded-xl border font-bold cursor-pointer ${
                      answers.travelPace === p ? 'bg-[#0B3528] text-white border-[#0B3528]' : 'bg-[#FAF6ED] border-[#E6D9C2]'
                    }`}
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>
            <input
              type="text"
              value={answers.avoidNotes}
              onChange={(e) => onChange({ avoidNotes: e.target.value })}
              placeholder="Anything to avoid? (e.g., crowded places, long treks)"
              className="w-full px-3 py-2 rounded-xl border border-[#E6D9C2] bg-[#FAF6ED]"
            />
            <textarea
              rows={2}
              value={answers.extraNotes}
              onChange={(e) => onChange({ extraNotes: e.target.value })}
              placeholder="Is there anything else I should know about your journey?"
              className="w-full px-3 py-2 rounded-xl border border-[#E6D9C2] bg-[#FAF6ED]"
            />
          </div>
        )}

        {/* STEP 9 — REVIEW & GENERATE PLAN */}
        {answers.currentStep === 9 && (
          <div className="space-y-3 text-xs">
            <div>
              <h3 className="text-lg font-serif font-black text-[#0B3528]">Review Your Details &amp; Generate Plan</h3>
              <p className="text-xs text-gray-500">Review your answers before researching real data and building your itinerary.</p>
            </div>

            {!readiness.ready && (
              <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 space-y-1">
                <p className="font-black">Missing required details:</p>
                <p>{readiness.missing.join(', ')}</p>
              </div>
            )}

            <div className="p-3 rounded-2xl bg-[#FAF6ED] border border-[#E6D9C2] space-y-1.5">
              {[
                ['Trip Type', answers.tripTypes.join(', '), 1],
                ['From', answers.startingFrom || 'Missing', 2],
                [
                  'Destinations',
                  answers.destinations.length > 0
                    ? answers.destinations.map((d) => d.name).join(' → ')
                    : answers.targetStateOrRegion || 'Not selected',
                  2,
                ],
                ['Duration', `${readiness.computedDays} Days`, 3],
                ['Travellers', `${readiness.totalTravellers} (${answers.adults}A, ${answers.children}C, ${answers.seniors}S)`, 4],
                ['Budget', `₹${answers.totalBudget.toLocaleString('en-IN')} (Reserve ₹${answers.emergencyReserve.toLocaleString('en-IN')})`, 5],
                ['Transport', answers.transportModes.join(', '), 6],
                ['Stay & Food', `${answers.accommodationTier} • ${answers.foodPreferences.join(', ')}`, 7],
                ['Pace', answers.travelPace, 8],
              ].map(([label, val, stepNum]) => (
                <div key={String(label)} className="flex items-center justify-between gap-2">
                  <span className="text-gray-500">{label}</span>
                  <button
                    type="button"
                    onClick={() => setStep(stepNum as AiPlannerStep)}
                    className="font-bold text-[#0B3528] hover:text-[#0F5B44] text-right cursor-pointer"
                  >
                    {val}
                  </button>
                </div>
              ))}
            </div>

            <div className="p-3 rounded-2xl bg-[#FAF1DE] border border-[#D4AF37]/50 space-y-1">
              <p className="font-black text-[#0B3528] flex items-center gap-1.5">
                <Landmark className="w-3.5 h-3.5 text-[#0F5B44]" />
                <span>What I will research next:</span>
              </p>
              <p>✓ Match canonical NIKDHARA destinations &amp; coordinates</p>
              <p>✓ Compute real road distance (OSRM) &amp; weather (Open-Meteo)</p>
              <p>✓ Include verified temple timings &amp; dress codes where available</p>
              <p>✓ Label estimated costs clearly without inventing live fares</p>
            </div>

            <button
              type="button"
              disabled={!readiness.ready || isGenerating}
              onClick={onGeneratePlan}
              className="w-full py-3 rounded-2xl bg-[#0B3528] hover:bg-[#0F5B44] text-white font-black text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <Sparkles className="w-4 h-4 text-amber-300" />
              <span>{isGenerating ? 'Researching & Generating Plan...' : 'Generate Trip Plan'}</span>
            </button>
          </div>
        )}

        {/* Wizard Footer Navigation */}
        <div className="flex items-center justify-between pt-2 border-t border-[#FAF6ED]">
          <button
            type="button"
            disabled={answers.currentStep === 1}
            onClick={() => setStep(Math.max(1, answers.currentStep - 1) as AiPlannerStep)}
            className="px-4 py-2 rounded-xl bg-[#FAF6ED] border border-[#E6D9C2] text-xs font-bold text-[#0B3528] flex items-center gap-1 cursor-pointer disabled:opacity-40"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Previous</span>
          </button>

          {answers.currentStep < 9 && (
            <button
              type="button"
              onClick={() => setStep(Math.min(9, answers.currentStep + 1) as AiPlannerStep)}
              className="px-4 py-2 rounded-xl bg-[#0B3528] text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
            >
              <span>Next: {STEP_LABELS[answers.currentStep]?.short}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
