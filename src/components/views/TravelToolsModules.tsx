'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRightLeft,
  Briefcase,
  Calendar,
  Clock,
  ExternalLink,
  Fuel,
  Plus,
  Route,
  Save,
  Trash2,
  Wallet,
} from 'lucide-react';
import { db, updateCustomTripDetails } from '@/lib/db';
import { ConfirmModal } from '@/components/modals/ConfirmModal';
import type { Trip } from '@/types/trip';
import { getCanonicalDestinations } from '@/lib/destination-classification';
import { calculateHaversineKm } from './TravelResourcesAndTools';
import {
  calculateBudgetSummary,
  calculateFuelEstimate,
  calculateLuggageSummary,
  convertUnitValue,
  fetchCurrencyRates,
  fetchOsrmRoadRoute,
  saveCalculationRecord,
  SUPPORTED_CURRENCIES,
  type BudgetCategoryInput,
  type CurrencyRatesCache,
  type FuelType,
  type LuggageItem,
  type UnitCategory,
} from '@/lib/tools-sos-data';

/* ============================================================================
   1. BUDGET & PER-DAY ESTIMATOR
   ============================================================================ */
export const BudgetEstimatorTool: React.FC<{ onSaved?: () => void }> = ({ onSaved }) => {
  const [totalBudget, setTotalBudget] = useState(15000);
  const [days, setDays] = useState(5);
  const [travellers, setTravellers] = useState(2);
  const [emergencyReserve, setEmergencyReserve] = useState(1000);
  const [openingCash, setOpeningCash] = useState(1500);
  const [pendingBudgetTarget, setPendingBudgetTarget] = useState<Trip | null>(null);
  const [allocations, setAllocations] = useState<BudgetCategoryInput[]>([
    { id: 'transport', label: 'Transport', amount: 5600, color: '#0F5B44' },
    { id: 'accommodation', label: 'Accommodation', amount: 2800, color: '#D4AF37' },
    { id: 'food', label: 'Food', amount: 2800, color: '#2563EB' },
    { id: 'activities', label: 'Activities / Darshan', amount: 1400, color: '#059669' },
    { id: 'misc', label: 'Miscellaneous', amount: 1400, color: '#6B7280' },
  ]);
  const [trips, setTrips] = useState<Trip[]>([]);
  const [selectedTripId, setSelectedTripId] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    db.trips
      .toArray()
      .then((list) => {
        setTrips(list);
        if (list[0]?.id) setSelectedTripId(list[0].id);
      })
      .catch(() => {});
  }, []);

  const summary = useMemo(
    () => calculateBudgetSummary({ totalBudget, days, travellers, emergencyReserve, allocations }),
    [totalBudget, days, travellers, emergencyReserve, allocations]
  );

  const totalForChart = Math.max(1, summary.allocated);
  let cumulativePct = 0;

  const handleAddToTrip = async () => {
    if (!selectedTripId) return;
    const target = trips.find((t) => t.id === selectedTripId);
    if (!target) return;
    setPendingBudgetTarget(target);
  };

  const confirmAddToTrip = async () => {
    if (!pendingBudgetTarget) return;
    const target = pendingBudgetTarget;
    setPendingBudgetTarget(null);
    await updateCustomTripDetails(target.id, {
      totalBudget: summary.totalBudget,
      emergencyReserve: summary.emergencyReserve,
      openingCash,
    });
    setNotice(`Updated planned budget for "${target.title}".`);
    setTimeout(() => setNotice(null), 2600);
  };

  return (
    <div className="space-y-3 text-xs">
      <div className="p-4 rounded-3xl bg-white border border-[#E6D9C2] space-y-3">
        <div>
          <label className="font-bold text-[#0B3528] block mb-1">Total Budget (₹)</label>
          <input
            type="number"
            min={0}
            value={totalBudget}
            onChange={(e) => setTotalBudget(Math.max(0, Number(e.target.value) || 0))}
            className="w-full px-3 py-2 rounded-xl border border-[#E6D9C2] bg-[#FAF6ED] text-sm font-black text-[#0B3528]"
          />
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="font-bold text-[#0B3528] block mb-1">Trip Duration (Days)</label>
            <input
              type="number"
              min={1}
              value={days}
              onChange={(e) => setDays(Math.max(1, Number(e.target.value) || 1))}
              className="w-full px-3 py-2 rounded-xl border border-[#E6D9C2] bg-[#FAF6ED] font-bold"
            />
          </div>
          <div>
            <label className="font-bold text-[#0B3528] block mb-1">Travellers</label>
            <div className="flex items-center justify-between px-2 py-1.5 rounded-xl border border-[#E6D9C2] bg-[#FAF6ED]">
              <button
                type="button"
                onClick={() => setTravellers((t) => Math.max(1, t - 1))}
                className="w-6 h-6 rounded-full bg-white font-black cursor-pointer"
              >
                -
              </button>
              <span className="font-black text-[#0B3528]">{travellers}</span>
              <button
                type="button"
                onClick={() => setTravellers((t) => t + 1)}
                className="w-6 h-6 rounded-full bg-white font-black cursor-pointer"
              >
                +
              </button>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="font-bold text-[#0B3528] block mb-1">Emergency Reserve (₹)</label>
            <input
              type="number"
              min={0}
              value={emergencyReserve}
              onChange={(e) => setEmergencyReserve(Math.max(0, Number(e.target.value) || 0))}
              className="w-full px-3 py-2 rounded-xl border border-[#E6D9C2] bg-[#FAF6ED] font-bold"
            />
          </div>
          <div>
            <label className="font-bold text-[#0B3528] block mb-1">Opening Cash (₹)</label>
            <input
              type="number"
              min={0}
              value={openingCash}
              onChange={(e) => setOpeningCash(Math.max(0, Number(e.target.value) || 0))}
              className="w-full px-3 py-2 rounded-xl border border-[#E6D9C2] bg-[#FAF6ED] font-bold"
            />
          </div>
        </div>
      </div>

      {/* Estimated Breakdown + Donut */}
      <div className="p-4 rounded-3xl bg-white border border-[#E6D9C2] space-y-3">
        <h4 className="font-black text-[#0B3528] text-sm">Estimated Breakdown</h4>
        <div className="flex items-center justify-center">
          <svg viewBox="0 0 120 120" className="w-32 h-32">
            <circle cx="60" cy="60" r="46" fill="none" stroke="#FAF6ED" strokeWidth="16" />
            {allocations.map((cat) => {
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
              ₹{summary.spendable.toLocaleString('en-IN')}
            </text>
            <text x="60" y="70" textAnchor="middle" fontSize="8" fill="#4A5A52">
              Spendable
            </text>
          </svg>
        </div>

        <div className="space-y-1.5">
          {allocations.map((cat, idx) => {
            const pct = summary.spendable > 0 ? Math.round((cat.amount / summary.spendable) * 100) : 0;
            return (
              <div key={cat.id} className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: cat.color }} />
                  <span className="font-semibold text-[#0B3528] truncate">{cat.label}</span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={0}
                    value={cat.amount}
                    onChange={(e) => {
                      const val = Math.max(0, Number(e.target.value) || 0);
                      setAllocations((prev) => prev.map((c, i) => (i === idx ? { ...c, amount: val } : c)));
                    }}
                    className="w-20 px-2 py-1 rounded-lg border border-[#E6D9C2] bg-[#FAF6ED] text-right font-bold"
                  />
                  <span className="w-9 text-right text-[10.5px] text-gray-500 font-bold">{pct}%</span>
                </div>
              </div>
            );
          })}
        </div>

        {summary.isOverAllocated && (
          <p className="p-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-bold">
            Warning: Category allocations exceed spendable budget by ₹{Math.abs(summary.remaining).toLocaleString('en-IN')}.
          </p>
        )}

        <div className="grid grid-cols-2 gap-2 pt-1">
          <div className="p-2.5 rounded-2xl bg-[#FAF6ED] border border-[#E6D9C2]">
            <span className="text-[10px] text-gray-500 block">Per Day</span>
            <span className="font-black text-[#0B3528] text-sm">
              ₹{summary.perDay.toLocaleString('en-IN')} / day
            </span>
          </div>
          <div className="p-2.5 rounded-2xl bg-[#FAF6ED] border border-[#E6D9C2]">
            <span className="text-[10px] text-gray-500 block">Per Person</span>
            <span className="font-black text-[#0F5B44] text-sm">
              ₹{summary.perPerson.toLocaleString('en-IN')} / person
            </span>
          </div>
        </div>

        <div className="flex flex-wrap gap-2 pt-1">
          {trips.length > 0 && (
            <select
              value={selectedTripId}
              onChange={(e) => setSelectedTripId(e.target.value)}
              className="flex-1 px-2.5 py-2 rounded-xl border border-[#E6D9C2] bg-[#FAF6ED] font-bold text-[#0B3528]"
            >
              {trips.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={handleAddToTrip}
            disabled={!selectedTripId}
            className="px-4 py-2 rounded-xl bg-[#0B3528] text-white font-black flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Wallet className="w-3.5 h-3.5" />
            <span>Add to Trip</span>
          </button>
          <button
            type="button"
            onClick={() => {
              saveCalculationRecord({
                toolName: 'Budget Estimator',
                summary: `₹${summary.totalBudget.toLocaleString('en-IN')} (${days}d, ${travellers}p) → ₹${summary.perDay}/day`,
              });
              onSaved?.();
              setNotice('Calculation saved.');
              setTimeout(() => setNotice(null), 2000);
            }}
            className="px-3 py-2 rounded-xl bg-[#FAF6ED] border border-[#E6D9C2] text-[#0B3528] font-bold flex items-center gap-1 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>Save</span>
          </button>
        </div>
        {notice && <p className="text-[#0F5B44] font-bold">{notice}</p>}
      </div>
      <ConfirmModal
        isOpen={Boolean(pendingBudgetTarget)}
        title="Update Trip Budget"
        message={`Update "${pendingBudgetTarget?.title || ''}" planned budget to ₹${summary.totalBudget.toLocaleString('en-IN')} (Reserve ₹${summary.emergencyReserve.toLocaleString('en-IN')})?`}
        confirmLabel="Update Budget"
        variant="primary"
        iconType="info"
        onConfirm={confirmAddToTrip}
        onCancel={() => setPendingBudgetTarget(null)}
      />
    </div>
  );
};

/* ============================================================================
   2. DISTANCE & ROUTE CALCULATOR (Multi-Stop + Real OSRM Road Routing)
   ============================================================================ */
export const DistanceRouteTool: React.FC<{ onSaved?: () => void }> = ({ onSaved }) => {
  const dests = useMemo(() => getCanonicalDestinations(), []);
  const [stops, setStops] = useState<string[]>([
    dests.find((d) => d.id === 'hyderabad')?.id || dests[0]?.id || '',
    dests.find((d) => d.id === 'rameshwaram')?.id || dests[1]?.id || '',
  ]);
  const [mode, setMode] = useState<'driving' | 'foot' | 'bike'>('driving');
  const [roadResult, setRoadResult] = useState<{ distanceKm: number; durationMin: number } | null>(null);
  const [roadUnavailable, setRoadUnavailable] = useState(false);
  const [loading, setLoading] = useState(false);

  const stopObjs = stops
    .map((id) => dests.find((d) => d.id === id))
    .filter((d): d is NonNullable<typeof d> => Boolean(d));

  const straightLineKm = useMemo(() => {
    let sum = 0;
    for (let i = 1; i < stopObjs.length; i++) {
      sum += calculateHaversineKm(
        stopObjs[i - 1].coordinates.lat,
        stopObjs[i - 1].coordinates.lng,
        stopObjs[i].coordinates.lat,
        stopObjs[i].coordinates.lng
      );
    }
    return sum;
  }, [stopObjs]);

  const calculateRoad = async () => {
    if (stopObjs.length < 2) return;
    setLoading(true);
    setRoadUnavailable(false);
    const res = await fetchOsrmRoadRoute(
      stopObjs.map((s) => s.coordinates),
      mode
    );
    if (res) {
      setRoadResult({ distanceKm: res.distanceKm, durationMin: res.durationMin });
    } else {
      setRoadResult(null);
      setRoadUnavailable(true);
    }
    setLoading(false);
  };

  useEffect(() => {
    calculateRoad();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stops.join(','), mode]);

  const googleMapsUrl =
    stopObjs.length >= 2
      ? `https://www.google.com/maps/dir/${stopObjs
          .map((s) => `${s.coordinates.lat},${s.coordinates.lng}`)
          .join('/')}`
      : '#';

  return (
    <div className="p-4 rounded-3xl bg-white border border-[#E6D9C2] space-y-3 text-xs">
      <div className="space-y-2">
        {stops.map((stopId, idx) => (
          <div key={`${idx}-${stopId}`} className="flex items-center gap-2">
            <span className="w-6 h-6 rounded-full bg-[#0B3528] text-white text-[10px] font-black flex items-center justify-center shrink-0">
              {idx + 1}
            </span>
            <select
              value={stopId}
              onChange={(e) => {
                const next = [...stops];
                next[idx] = e.target.value;
                setStops(next);
              }}
              className="flex-1 px-2.5 py-2 rounded-xl border border-[#E6D9C2] bg-[#FAF6ED] font-bold text-[#0B3528]"
            >
              {dests.slice(0, 250).map((d) => (
                <option key={d.id} value={d.id}>
                  {d.shortName || d.name} ({d.state})
                </option>
              ))}
            </select>
            {stops.length > 2 && (
              <button
                type="button"
                onClick={() => setStops((prev) => prev.filter((_, i) => i !== idx))}
                className="p-1.5 text-rose-500 cursor-pointer"
                aria-label="Remove stop"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        ))}
        <button
          type="button"
          onClick={() => setStops((p) => [...p, dests[2]?.id || p[0]])}
          className="text-[#0F5B44] font-bold flex items-center gap-1 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Add Stop</span>
        </button>
      </div>

      <div className="flex gap-1.5">
        {([
          { id: 'driving', label: 'Car / Road' },
          { id: 'foot', label: 'Walking' },
          { id: 'bike', label: 'Cycling' },
        ] as const).map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => setMode(m.id)}
            className={`flex-1 py-1.5 rounded-xl font-bold border cursor-pointer ${
              mode === m.id ? 'bg-[#0B3528] text-white border-[#0B3528]' : 'bg-[#FAF6ED] border-[#E6D9C2] text-[#0B3528]'
            }`}
          >
            {m.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div className="p-2.5 rounded-2xl bg-[#FAF6ED] border border-[#E6D9C2]">
          <span className="text-[10px] text-gray-500 block">Straight-Line Distance</span>
          <span className="font-black text-[#0B3528] text-sm">{straightLineKm.toLocaleString('en-IN')} km</span>
        </div>
        <div className="p-2.5 rounded-2xl bg-[#FAF6ED] border border-[#E6D9C2]">
          <span className="text-[10px] text-gray-500 block">Road Distance (OSRM)</span>
          <span className="font-black text-[#0F5B44] text-sm">
            {loading
              ? 'Calculating...'
              : roadResult
              ? `${roadResult.distanceKm.toLocaleString('en-IN')} km`
              : roadUnavailable
              ? 'Routing API offline'
              : '—'}
          </span>
        </div>
      </div>

      {roadResult && (
        <div className="p-2.5 rounded-2xl bg-[#DDF3E4]/60 border border-[#0F5B44]/30 flex items-center justify-between">
          <span className="font-bold text-[#0B3528]">
            Est. Travel Time: {Math.floor(roadResult.durationMin / 60)}h {roadResult.durationMin % 60}m
          </span>
          <span className="text-[10px] text-[#0F5B44] font-bold">Source: OSRM</span>
        </div>
      )}

      <div className="flex gap-2">
        <a
          href={googleMapsUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="flex-1 py-2.5 rounded-xl bg-[#0B3528] text-white font-black flex items-center justify-center gap-1.5"
        >
          <Route className="w-3.5 h-3.5" />
          <span>Open Directions</span>
          <ExternalLink className="w-3 h-3" />
        </a>
        <button
          type="button"
          onClick={() => {
            saveCalculationRecord({
              toolName: 'Distance & Route',
              summary: `${stopObjs.map((s) => s.shortName || s.name).join(' → ')} (${roadResult ? `${roadResult.distanceKm} km road` : `${straightLineKm} km air`})`,
            });
            onSaved?.();
          }}
          className="px-3.5 py-2.5 rounded-xl bg-[#FAF6ED] border border-[#E6D9C2] text-[#0B3528] font-bold cursor-pointer"
        >
          Save Route
        </button>
      </div>
    </div>
  );
};

/* ============================================================================
   3. TRIP DAY COUNTER
   ============================================================================ */
export const TripDayCounterTool: React.FC = () => {
  const [startDate, setStartDate] = useState('2026-12-10');
  const [endDate, setEndDate] = useState('2026-12-16');

  const stats = useMemo(() => {
    const s = new Date(`${startDate}T00:00:00`);
    const e = new Date(`${endDate}T00:00:00`);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime()) || e < s) {
      return null;
    }
    const totalDays = Math.round((e.getTime() - s.getTime()) / 86400000) + 1;
    const totalNights = Math.max(0, totalDays - 1);
    const daysUntilStart = Math.round((s.getTime() - today.getTime()) / 86400000);
    const elapsed = today < s ? 0 : today > e ? totalDays : Math.round((today.getTime() - s.getTime()) / 86400000) + 1;
    const status = today < s ? 'Upcoming' : today > e ? 'Completed' : 'Ongoing';
    return { totalDays, totalNights, daysUntilStart, elapsed, status };
  }, [startDate, endDate]);

  return (
    <div className="p-4 rounded-3xl bg-white border border-[#E6D9C2] space-y-3 text-xs">
      <div className="grid grid-cols-2 gap-2.5">
        <div>
          <label className="font-bold text-[#0B3528] block mb-1">Start Date</label>
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-[#E6D9C2] bg-[#FAF6ED] font-bold"
          />
        </div>
        <div>
          <label className="font-bold text-[#0B3528] block mb-1">End Date</label>
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-[#E6D9C2] bg-[#FAF6ED] font-bold"
          />
        </div>
      </div>

      {stats ? (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <div className="p-2.5 rounded-2xl bg-[#FAF6ED] border border-[#E6D9C2]">
            <span className="text-[10px] text-gray-500 block">Duration</span>
            <span className="font-black text-[#0B3528]">{stats.totalDays}d / {stats.totalNights}n</span>
          </div>
          <div className="p-2.5 rounded-2xl bg-[#FAF6ED] border border-[#E6D9C2]">
            <span className="text-[10px] text-gray-500 block">Status</span>
            <span className="font-black text-[#0F5B44]">{stats.status}</span>
          </div>
          <div className="p-2.5 rounded-2xl bg-[#FAF6ED] border border-[#E6D9C2]">
            <span className="text-[10px] text-gray-500 block">Countdown</span>
            <span className="font-black text-[#0B3528]">
              {stats.daysUntilStart > 0 ? `${stats.daysUntilStart}d left` : 'Started'}
            </span>
          </div>
          <div className="p-2.5 rounded-2xl bg-[#FAF6ED] border border-[#E6D9C2]">
            <span className="text-[10px] text-gray-500 block">Elapsed</span>
            <span className="font-black text-[#0B3528]">{stats.elapsed} / {stats.totalDays}d</span>
          </div>
        </div>
      ) : (
        <p className="text-rose-600 font-bold">End date cannot be earlier than start date.</p>
      )}
    </div>
  );
};

/* ============================================================================
   4. CURRENCY & UNIT CONVERTER
   ============================================================================ */
export const CurrencyUnitTool: React.FC = () => {
  const [amount, setAmount] = useState(1000);
  const [fromCurr, setFromCurr] = useState<string>('INR');
  const [toCurr, setToCurr] = useState<string>('USD');
  const [fxCache, setFxCache] = useState<CurrencyRatesCache | null>(null);

  const [unitCat, setUnitCat] = useState<UnitCategory>('distance');
  const [unitVal, setUnitVal] = useState(100);
  const [fromUnit, setFromUnit] = useState('km');
  const [toUnit, setToUnit] = useState('mi');

  useEffect(() => {
    fetchCurrencyRates(fromCurr).then(setFxCache);
  }, [fromCurr]);

  const unitOptions: Record<UnitCategory, string[]> = {
    distance: ['km', 'mi', 'm'],
    weight: ['kg', 'lb', 'g'],
    temperature: ['C', 'F'],
    speed: ['kmh', 'mph'],
    length: ['m', 'ft', 'in'],
  };

  const rate = fxCache?.rates?.[toCurr];
  const converted = rate ? Number((amount * rate).toFixed(2)) : null;

  return (
    <div className="space-y-3 text-xs">
      <div className="p-4 rounded-3xl bg-white border border-[#E6D9C2] space-y-3">
        <div className="flex items-center justify-between">
          <h4 className="font-black text-[#0B3528] text-sm">Currency Converter</h4>
          {fxCache && (
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                fxCache.isLive ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
              }`}
            >
              {fxCache.isLive ? 'Live Rates' : 'Offline Cached'}
            </span>
          )}
        </div>

        <div className="grid grid-cols-3 gap-2">
          <input
            type="number"
            min={0}
            value={amount}
            onChange={(e) => setAmount(Math.max(0, Number(e.target.value) || 0))}
            className="px-3 py-2 rounded-xl border border-[#E6D9C2] bg-[#FAF6ED] font-black"
          />
          <select
            value={fromCurr}
            onChange={(e) => setFromCurr(e.target.value)}
            className="px-2.5 py-2 rounded-xl border border-[#E6D9C2] bg-[#FAF6ED] font-bold"
          >
            {SUPPORTED_CURRENCIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <select
            value={toCurr}
            onChange={(e) => setToCurr(e.target.value)}
            className="px-2.5 py-2 rounded-xl border border-[#E6D9C2] bg-[#FAF6ED] font-bold"
          >
            {SUPPORTED_CURRENCIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        <div className="p-3 rounded-2xl bg-[#FAF6ED] border border-[#E6D9C2] flex items-center justify-between">
          <span className="font-black text-sm text-[#0B3528]">
            {converted !== null ? `${converted.toLocaleString()} ${toCurr}` : 'Rates unavailable offline'}
          </span>
          <button
            type="button"
            onClick={() => {
              const prevFrom = fromCurr;
              setFromCurr(toCurr);
              setToCurr(prevFrom);
            }}
            className="px-2.5 py-1 rounded-lg bg-white border border-[#E6D9C2] font-bold flex items-center gap-1 cursor-pointer"
          >
            <ArrowRightLeft className="w-3 h-3" />
            <span>Swap</span>
          </button>
        </div>
      </div>

      {/* Unit Converter */}
      <div className="p-4 rounded-3xl bg-white border border-[#E6D9C2] space-y-2.5">
        <h4 className="font-black text-[#0B3528] text-sm">Unit Converter</h4>
        <select
          value={unitCat}
          onChange={(e) => {
            const c = e.target.value as UnitCategory;
            setUnitCat(c);
            setFromUnit(unitOptions[c][0]);
            setToUnit(unitOptions[c][1]);
          }}
          className="w-full px-3 py-2 rounded-xl border border-[#E6D9C2] bg-[#FAF6ED] font-bold capitalize"
        >
          <option value="distance">Distance (km / mi / m)</option>
          <option value="weight">Weight (kg / lb / g)</option>
          <option value="temperature">Temperature (°C / °F)</option>
          <option value="speed">Speed (km/h / mph)</option>
          <option value="length">Length (m / ft / in)</option>
        </select>
        <div className="grid grid-cols-3 gap-2">
          <input
            type="number"
            value={unitVal}
            onChange={(e) => setUnitVal(Number(e.target.value) || 0)}
            className="px-3 py-2 rounded-xl border border-[#E6D9C2] bg-[#FAF6ED] font-bold"
          />
          <select
            value={fromUnit}
            onChange={(e) => setFromUnit(e.target.value)}
            className="px-2 py-2 rounded-xl border border-[#E6D9C2] bg-[#FAF6ED] font-bold"
          >
            {unitOptions[unitCat].map((u) => (
              <option key={u} value={u}>{u}</option>
            ))}
          </select>
          <select
            value={toUnit}
            onChange={(e) => setToUnit(e.target.value)}
            className="px-2 py-2 rounded-xl border border-[#E6D9C2] bg-[#FAF6ED] font-bold"
          >
            {unitOptions[unitCat].map((u) => (
              <option key={u} value={u}>{u}</option>
            ))}
          </select>
        </div>
        <p className="font-black text-[#0F5B44] text-sm">
          Result: {convertUnitValue(unitCat, unitVal, fromUnit, toUnit)} {toUnit}
        </p>
      </div>
    </div>
  );
};

/* ============================================================================
   5. FUEL COST CALCULATOR
   ============================================================================ */
export const FuelCostTool: React.FC<{ onSaved?: () => void }> = ({ onSaved }) => {
  const [distanceKm, setDistanceKm] = useState(350);
  const [fuelType, setFuelType] = useState<FuelType>('Petrol');
  const [mileage, setMileage] = useState(18);
  const [fuelPrice, setFuelPrice] = useState(108);
  const [travellers, setTravellers] = useState(2);

  const res = useMemo(
    () => calculateFuelEstimate({ distanceKm, mileage, fuelPrice, travellers, fuelType }),
    [distanceKm, mileage, fuelPrice, travellers, fuelType]
  );

  return (
    <div className="p-4 rounded-3xl bg-white border border-[#E6D9C2] space-y-3 text-xs">
      <div className="flex gap-1.5">
        {(['Petrol', 'Diesel', 'CNG', 'EV'] as FuelType[]).map((ft) => (
          <button
            key={ft}
            type="button"
            onClick={() => {
              setFuelType(ft);
              if (ft === 'EV') {
                setMileage(7);
                setFuelPrice(12);
              } else if (ft === 'CNG') {
                setMileage(26);
                setFuelPrice(90);
              } else if (ft === 'Diesel') {
                setMileage(20);
                setFuelPrice(96);
              } else {
                setMileage(18);
                setFuelPrice(108);
              }
            }}
            className={`flex-1 py-1.5 rounded-xl font-bold border cursor-pointer ${
              fuelType === ft ? 'bg-[#0B3528] text-white border-[#0B3528]' : 'bg-[#FAF6ED] border-[#E6D9C2]'
            }`}
          >
            {ft}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        <div>
          <label className="font-bold text-[#0B3528] block mb-1">Distance (km)</label>
          <input
            type="number"
            min={0}
            value={distanceKm}
            onChange={(e) => setDistanceKm(Math.max(0, Number(e.target.value) || 0))}
            className="w-full px-3 py-2 rounded-xl border border-[#E6D9C2] bg-[#FAF6ED] font-bold"
          />
        </div>
        <div>
          <label className="font-bold text-[#0B3528] block mb-1">
            {fuelType === 'EV' ? 'Efficiency (km/kWh)' : `Mileage (km/${res.unit})`}
          </label>
          <input
            type="number"
            min={0.1}
            step={0.5}
            value={mileage}
            onChange={(e) => setMileage(Math.max(0.1, Number(e.target.value) || 1))}
            className="w-full px-3 py-2 rounded-xl border border-[#E6D9C2] bg-[#FAF6ED] font-bold"
          />
        </div>
        <div>
          <label className="font-bold text-[#0B3528] block mb-1">
            Rate (₹/{res.unit})
          </label>
          <input
            type="number"
            min={0}
            value={fuelPrice}
            onChange={(e) => setFuelPrice(Math.max(0, Number(e.target.value) || 0))}
            className="w-full px-3 py-2 rounded-xl border border-[#E6D9C2] bg-[#FAF6ED] font-bold"
          />
        </div>
        <div>
          <label className="font-bold text-[#0B3528] block mb-1">Travellers</label>
          <input
            type="number"
            min={1}
            value={travellers}
            onChange={(e) => setTravellers(Math.max(1, Number(e.target.value) || 1))}
            className="w-full px-3 py-2 rounded-xl border border-[#E6D9C2] bg-[#FAF6ED] font-bold"
          />
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2">
        <div className="p-2.5 rounded-2xl bg-[#FAF6ED] border border-[#E6D9C2]">
          <span className="text-[10px] text-gray-500 block">Needed</span>
          <span className="font-black text-[#0B3528]">{res.quantity} {res.unit}</span>
        </div>
        <div className="p-2.5 rounded-2xl bg-[#FAF6ED] border border-[#E6D9C2]">
          <span className="text-[10px] text-gray-500 block">Total Cost</span>
          <span className="font-black text-[#0F5B44]">₹{res.totalCost.toLocaleString('en-IN')}</span>
        </div>
        <div className="p-2.5 rounded-2xl bg-[#FAF6ED] border border-[#E6D9C2]">
          <span className="text-[10px] text-gray-500 block">Per Person</span>
          <span className="font-black text-[#0B3528]">₹{res.perPerson.toLocaleString('en-IN')}</span>
        </div>
      </div>

      <button
        type="button"
        onClick={() => {
          saveCalculationRecord({
            toolName: 'Fuel Cost',
            summary: `${distanceKm} km (${fuelType}) → ${res.quantity} ${res.unit}, ₹${res.totalCost}`,
          });
          onSaved?.();
        }}
        className="w-full py-2 rounded-xl bg-[#0B3528] text-white font-bold cursor-pointer flex items-center justify-center gap-1.5"
      >
        <Fuel className="w-3.5 h-3.5" />
        <span>Save Fuel Estimate</span>
      </button>
    </div>
  );
};

/* ============================================================================
   6. LUGGAGE CALCULATOR
   ============================================================================ */
export const LuggageCalculatorTool: React.FC = () => {
  const [limitKg, setLimitKg] = useState(15);
  const [unit, setUnit] = useState<'kg' | 'lbs'>('kg');
  const [items, setItems] = useState<LuggageItem[]>([
    { id: 'l1', bagName: 'Cabin Bag', name: 'Clothes & Traditional Wear', weightKg: 6.0, quantity: 1 },
    { id: 'l2', bagName: 'Cabin Bag', name: 'Footwear & Toiletries', weightKg: 2.5, quantity: 1 },
  ]);
  const [bagName, setBagName] = useState('Cabin Bag');
  const [itemName, setItemName] = useState('');
  const [itemWeight, setItemWeight] = useState(1.0);
  const [itemQty, setItemQty] = useState(1);

  const summary = useMemo(() => calculateLuggageSummary(items, limitKg), [items, limitKg]);

  return (
    <div className="p-4 rounded-3xl bg-white border border-[#E6D9C2] space-y-3 text-xs">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="font-bold text-[#0B3528]">Limit (kg):</span>
          <input
            type="number"
            min={1}
            value={limitKg}
            onChange={(e) => setLimitKg(Math.max(1, Number(e.target.value) || 1))}
            className="w-16 px-2 py-1 rounded-lg border border-[#E6D9C2] bg-[#FAF6ED] font-bold"
          />
        </div>
        <div className="flex gap-1">
          {(['kg', 'lbs'] as const).map((u) => (
            <button
              key={u}
              type="button"
              onClick={() => setUnit(u)}
              className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer ${
                unit === u ? 'bg-[#0B3528] text-white' : 'bg-[#FAF6ED] text-[#0B3528]'
              }`}
            >
              {u}
            </button>
          ))}
        </div>
      </div>

      <div
        className={`p-3 rounded-2xl border flex items-center justify-between ${
          summary.isOverweight ? 'bg-rose-50 border-rose-200 text-rose-800' : 'bg-[#DDF3E4]/60 border-emerald-200 text-[#0B3528]'
        }`}
      >
        <span className="font-black">
          Total: {unit === 'kg' ? `${summary.totalKg} kg` : `${summary.totalLbs} lbs`} /{' '}
          {unit === 'kg' ? `${summary.limitKg} kg` : `${summary.limitLbs} lbs`}
        </span>
        <span className="font-bold">
          {summary.isOverweight
            ? `Overweight by ${Math.abs(summary.remainingKg)} kg`
            : `${summary.remainingKg} kg remaining`}
        </span>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
        <input
          type="text"
          value={bagName}
          onChange={(e) => setBagName(e.target.value)}
          placeholder="Bag"
          className="px-2.5 py-1.5 rounded-xl border border-[#E6D9C2] bg-[#FAF6ED]"
        />
        <input
          type="text"
          value={itemName}
          onChange={(e) => setItemName(e.target.value)}
          placeholder="Item name..."
          className="px-2.5 py-1.5 rounded-xl border border-[#E6D9C2] bg-[#FAF6ED]"
        />
        <input
          type="number"
          step={0.1}
          min={0.1}
          value={itemWeight}
          onChange={(e) => setItemWeight(Math.max(0.1, Number(e.target.value) || 0.1))}
          className="px-2.5 py-1.5 rounded-xl border border-[#E6D9C2] bg-[#FAF6ED]"
        />
        <button
          type="button"
          onClick={() => {
            if (!itemName.trim()) return;
            setItems((p) => [
              ...p,
              { id: `l-${Date.now()}`, bagName: bagName || 'Bag', name: itemName.trim(), weightKg: itemWeight, quantity: itemQty },
            ]);
            setItemName('');
            setItemQty(1);
          }}
          className="px-3 py-1.5 rounded-xl bg-[#0B3528] text-white font-bold cursor-pointer"
        >
          + Add Item
        </button>
      </div>

      <div className="space-y-1.5">
        {items.map((i) => (
          <div
            key={i.id}
            className="p-2.5 rounded-xl bg-[#FAF6ED] border border-[#E6D9C2] flex items-center justify-between"
          >
            <span>
              <strong className="text-[#0B3528]">{i.name}</strong> ({i.bagName}) • {i.weightKg} kg × {i.quantity}
            </span>
            <button
              type="button"
              onClick={() => setItems((p) => p.filter((x) => x.id !== i.id))}
              className="text-rose-500 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};

/* ============================================================================
   7. TIME & DATE TOOLS
   ============================================================================ */
export const TimeDateTools: React.FC = () => {
  const [targetOffset, setTargetOffset] = useState(4);
  const now = new Date();
  const formatOffsetTime = (offsetHrs: number) =>
    new Date(now.getTime() + offsetHrs * 3600000).toISOString().slice(11, 16);

  return (
    <div className="p-4 rounded-3xl bg-white border border-[#E6D9C2] space-y-3 text-xs">
      <h4 className="font-black text-[#0B3528] text-sm flex items-center gap-1.5">
        <Clock className="w-4 h-4 text-[#0F5B44]" />
        <span>World Clock &amp; Time Zone Converter</span>
      </h4>
      <select
        value={targetOffset}
        onChange={(e) => setTargetOffset(Number(e.target.value))}
        className="w-full px-3 py-2 rounded-xl border border-[#E6D9C2] bg-[#FAF6ED] font-bold"
      >
        <option value={4}>Dubai (GST, UTC+4)</option>
        <option value={8}>Singapore / Malaysia (UTC+8)</option>
        <option value={0}>London (UTC+0)</option>
        <option value={-5}>New York (EST, UTC-5)</option>
        <option value={9}>Tokyo (JST, UTC+9)</option>
      </select>
      <div className="grid grid-cols-2 gap-2">
        <div className="p-3 rounded-2xl bg-[#FAF6ED] border border-[#E6D9C2]">
          <span className="text-[10px] text-gray-500 block">India (IST, UTC+5:30)</span>
          <span className="font-black text-base text-[#0B3528]">{formatOffsetTime(5.5)}</span>
        </div>
        <div className="p-3 rounded-2xl bg-[#FAF6ED] border border-[#E6D9C2]">
          <span className="text-[10px] text-gray-500 block">Selected Time Zone</span>
          <span className="font-black text-base text-[#0F5B44]">{formatOffsetTime(targetOffset)}</span>
        </div>
      </div>
    </div>
  );
};
