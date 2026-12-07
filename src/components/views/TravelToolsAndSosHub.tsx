'use client';

import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  ArrowRightLeft,
  Briefcase,
  Calculator,
  Calendar,
  Clock,
  Fuel,
  HeartPulse,
  Hospital,
  MapPin,
  PhoneCall,
  Route,
  Search,
  ShieldAlert,
  Sparkles,
  Wallet,
  X,
} from 'lucide-react';
import { loadSavedCalculations, type SavedCalculationRecord } from '@/lib/tools-sos-data';
import {
  BudgetEstimatorTool,
  CurrencyUnitTool,
  DistanceRouteTool,
  FuelCostTool,
  LuggageCalculatorTool,
  TimeDateTools,
  TripDayCounterTool,
} from './TravelToolsModules';
import { SafetySosHub } from './SafetySosModules';

type ActiveHubView =
  | 'dashboard'
  | 'tools-list'
  | 'sos'
  | 'budget'
  | 'distance'
  | 'days'
  | 'currency'
  | 'fuel'
  | 'luggage'
  | 'time';

export const TravelToolsAndSosHub: React.FC = () => {
  const [view, setView] = useState<ActiveHubView>('dashboard');
  const [search, setSearch] = useState('');
  const [recentTools, setRecentTools] = useState<ActiveHubView[]>([]);
  const [savedCalcs, setSavedCalcs] = useState<SavedCalculationRecord[]>(() =>
    loadSavedCalculations()
  );

  const refreshSaved = () => setSavedCalcs(loadSavedCalculations());

  const openTool = (id: ActiveHubView) => {
    setView(id);
    if (id !== 'dashboard' && id !== 'tools-list' && id !== 'sos') {
      setRecentTools((prev) => [id, ...prev.filter((x) => x !== id)].slice(0, 4));
    }
  };

  const toolsCatalog: {
    id: ActiveHubView;
    title: string;
    subtitle: string;
    keywords: string;
    icon: React.ReactNode;
  }[] = useMemo(
    () => [
      {
        id: 'budget',
        title: 'Budget & Per-Day Estimator',
        subtitle: 'Plan trip cost, per-day & per-person share',
        keywords: 'budget cost money reserve split',
        icon: <Wallet className="w-5 h-5 text-[#0F5B44]" />,
      },
      {
        id: 'distance',
        title: 'Distance & Route Calculator',
        subtitle: 'Find distance, route, time & fuel estimate',
        keywords: 'distance route map km road osrm',
        icon: <Route className="w-5 h-5 text-[#0F5B44]" />,
      },
      {
        id: 'days',
        title: 'Trip Day Counter',
        subtitle: 'Calculate trip duration & countdown',
        keywords: 'days nights countdown date calendar',
        icon: <Calendar className="w-5 h-5 text-[#0F5B44]" />,
      },
      {
        id: 'currency',
        title: 'Currency & Unit Converter',
        subtitle: 'Currency, distance, weight, temperature',
        keywords: 'currency usd inr eur unit km miles',
        icon: <ArrowRightLeft className="w-5 h-5 text-[#0F5B44]" />,
      },
      {
        id: 'fuel',
        title: 'Fuel Cost Calculator',
        subtitle: 'Estimate fuel quantity & total cost',
        keywords: 'fuel petrol diesel cng ev mileage',
        icon: <Fuel className="w-5 h-5 text-[#0F5B44]" />,
      },
      {
        id: 'luggage',
        title: 'Luggage Calculator',
        subtitle: 'Track baggage weight & limits',
        keywords: 'luggage bag weight kg lbs limit',
        icon: <Briefcase className="w-5 h-5 text-[#0F5B44]" />,
      },
      {
        id: 'time',
        title: 'Time & Date Tools',
        subtitle: 'World clock, timezone & date calculator',
        keywords: 'time timezone ist clock world',
        icon: <Clock className="w-5 h-5 text-[#0F5B44]" />,
      },
    ],
    []
  );

  const filteredTools = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return [];
    return toolsCatalog.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.subtitle.toLowerCase().includes(q) ||
        t.keywords.includes(q)
    );
  }, [search, toolsCatalog]);

  const activeToolMeta = toolsCatalog.find((t) => t.id === view);

  return (
    <div className="space-y-4">
      {view !== 'dashboard' && (
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => setView('dashboard')}
            className="px-3.5 py-1.5 rounded-full bg-white border border-[#E6D9C2] text-xs font-bold text-[#0B3528] cursor-pointer"
          >
            ← Back to Tools &amp; SOS
          </button>
          {activeToolMeta && (
            <span className="text-xs font-black text-[#0B3528]">{activeToolMeta.title}</span>
          )}
        </div>
      )}

      {/* MAIN DASHBOARD */}
      {view === 'dashboard' && (
        <div className="space-y-4">
          {/* Illustrated Hero Banner */}
          <div className="relative rounded-3xl overflow-hidden border border-[#D4AF37]/45 bg-[#0B3528] text-white p-5 sm:p-6 shadow-sm">
            <img
              src="/images/covers/india-himalayas.jpg"
              alt=""
              className="absolute inset-0 w-full h-full object-cover opacity-35 pointer-events-none"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-[#0B3528]/95 via-[#0F4C3A]/85 to-[#0B3528]/60 pointer-events-none" />
            <div className="relative z-10 space-y-3">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/15 text-[10px] font-black uppercase text-amber-200">
                <Sparkles className="w-3 h-3" />
                <span>NIKDHARA Utilities &amp; Safety</span>
              </div>
              <div>
                <h2 className="text-xl sm:text-2xl font-serif font-black">Travel Tools &amp; Safety SOS</h2>
                <p className="text-xs text-emerald-100 mt-0.5">
                  Plan smarter. Travel safer. Get real-time assistance on every journey.
                </p>
              </div>
              <div className="relative max-w-xl">
                <Search className="w-4 h-4 text-gray-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search tools, calculators, helplines..."
                  className="w-full pl-9 pr-8 py-2.5 rounded-full bg-white text-[#0B3528] text-xs font-semibold shadow-sm focus:outline-none"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Search Matches */}
          {search.trim() && (
            <div className="p-3.5 rounded-3xl bg-white border border-[#E6D9C2] space-y-2 text-xs">
              <p className="font-black text-[#0B3528]">Matching Tools ({filteredTools.length})</p>
              {filteredTools.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => openTool(t.id)}
                  className="w-full p-2.5 rounded-2xl bg-[#FAF6ED] border border-[#E6D9C2] flex items-center justify-between cursor-pointer"
                >
                  <span className="flex items-center gap-2 font-bold text-[#0B3528]">
                    {t.icon}
                    <span>{t.title}</span>
                  </span>
                  <ArrowRight className="w-3.5 h-3.5 text-[#0F5B44]" />
                </button>
              ))}
              {'safety sos emergency helpline medical check-in location'.includes(search.toLowerCase()) && (
                <button
                  type="button"
                  onClick={() => setView('sos')}
                  className="w-full p-2.5 rounded-2xl bg-rose-50 border border-rose-200 flex items-center justify-between cursor-pointer"
                >
                  <span className="flex items-center gap-2 font-bold text-rose-800">
                    <ShieldAlert className="w-4 h-4" />
                    <span>Open Safety SOS Hub</span>
                  </span>
                  <ArrowRight className="w-3.5 h-3.5 text-rose-700" />
                </button>
              )}
            </div>
          )}

          {/* Two Primary Mode Cards: Travel Tools + Safety SOS */}
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setView('tools-list')}
              className="relative overflow-hidden p-4 sm:p-5 rounded-3xl bg-gradient-to-br from-[#0B3528] to-[#14533C] border border-[#D4AF37]/40 text-white text-left space-y-2 shadow-sm cursor-pointer hover:opacity-95 transition-all group"
            >
              <div className="flex items-center justify-between">
                <div className="w-10 h-10 rounded-2xl bg-white/15 flex items-center justify-center">
                  <Calculator className="w-5 h-5 text-amber-300" />
                </div>
                <ArrowRight className="w-4 h-4 text-amber-200 group-hover:translate-x-0.5 transition-transform" />
              </div>
              <div>
                <h3 className="text-sm sm:text-base font-serif font-black">Travel Tools</h3>
                <p className="text-[11px] text-emerald-100">7 calculators &amp; planners</p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setView('sos')}
              className="relative overflow-hidden p-4 sm:p-5 rounded-3xl bg-gradient-to-br from-[#DC2626] to-[#991B1B] border border-rose-300/40 text-white text-left space-y-2 shadow-sm cursor-pointer hover:opacity-95 transition-all group"
            >
              <div className="flex items-center justify-between">
                <div className="w-10 h-10 rounded-2xl bg-white/15 flex items-center justify-center">
                  <ShieldAlert className="w-5 h-5 text-white" />
                </div>
                <ArrowRight className="w-4 h-4 text-rose-100 group-hover:translate-x-0.5 transition-transform" />
              </div>
              <div>
                <h3 className="text-sm sm:text-base font-serif font-black">Safety SOS</h3>
                <p className="text-[11px] text-rose-100">Emergency &amp; live support</p>
              </div>
            </button>
          </div>

          {/* Quick Tools 6-Grid */}
          <div className="bg-white rounded-3xl p-4 border border-[#E6D9C2] space-y-3 shadow-2xs">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-[#0B3528]">⚡ Quick Tools</h3>
              <button
                type="button"
                onClick={() => setView('tools-list')}
                className="text-xs font-bold text-[#0F5B44] hover:underline flex items-center gap-1 cursor-pointer"
              >
                <span>View All (7)</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2.5">
              {[
                { id: 'budget' as ActiveHubView, label: 'Budget Calculator', icon: <Wallet className="w-4 h-4 text-[#0F5B44]" /> },
                { id: 'distance' as ActiveHubView, label: 'Distance & Route', icon: <Route className="w-4 h-4 text-[#0F5B44]" /> },
                { id: 'days' as ActiveHubView, label: 'Day Counter', icon: <Calendar className="w-4 h-4 text-[#0F5B44]" /> },
                { id: 'currency' as ActiveHubView, label: 'Currency Converter', icon: <ArrowRightLeft className="w-4 h-4 text-[#0F5B44]" /> },
                { id: 'fuel' as ActiveHubView, label: 'Fuel Cost', icon: <Fuel className="w-4 h-4 text-[#0F5B44]" /> },
                { id: 'luggage' as ActiveHubView, label: 'Luggage Weight', icon: <Briefcase className="w-4 h-4 text-[#0F5B44]" /> },
              ].map((qt) => (
                <button
                  key={qt.id}
                  type="button"
                  onClick={() => openTool(qt.id)}
                  className="p-3 rounded-2xl bg-[#FAF6ED] hover:bg-[#F3EAD8] border border-[#E6D9C2] flex flex-col items-center text-center gap-2 cursor-pointer transition-colors"
                >
                  <div className="w-9 h-9 rounded-full bg-white border border-[#E6D9C2] flex items-center justify-center shadow-2xs">
                    {qt.icon}
                  </div>
                  <span className="text-[11px] font-bold text-[#0B3528] leading-tight">{qt.label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Safety SOS Quick Access Strip */}
          <div className="bg-white rounded-3xl p-4 border border-[#E6D9C2] space-y-3 shadow-2xs">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-[#0B3528] flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-rose-600" />
                <span>Safety &amp; Emergency Quick Access</span>
              </h3>
              <button
                type="button"
                onClick={() => setView('sos')}
                className="text-xs font-bold text-rose-700 hover:underline flex items-center gap-1 cursor-pointer"
              >
                <span>Open SOS Hub</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              <a
                href="tel:112"
                className="p-2.5 rounded-2xl bg-rose-50 hover:bg-rose-100 border border-rose-200 flex items-center gap-2 font-black text-rose-800"
              >
                <PhoneCall className="w-4 h-4 shrink-0" />
                <span>Call 112 SOS</span>
              </a>
              <button
                type="button"
                onClick={() => setView('sos')}
                className="p-2.5 rounded-2xl bg-[#FAF6ED] hover:bg-[#F3EAD8] border border-[#E6D9C2] flex items-center gap-2 font-bold text-[#0B3528] cursor-pointer"
              >
                <MapPin className="w-4 h-4 text-rose-600 shrink-0" />
                <span>Live Location</span>
              </button>
              <button
                type="button"
                onClick={() => setView('sos')}
                className="p-2.5 rounded-2xl bg-[#FAF6ED] hover:bg-[#F3EAD8] border border-[#E6D9C2] flex items-center gap-2 font-bold text-[#0B3528] cursor-pointer"
              >
                <HeartPulse className="w-4 h-4 text-rose-600 shrink-0" />
                <span>Medical Card</span>
              </button>
              <button
                type="button"
                onClick={() => setView('sos')}
                className="p-2.5 rounded-2xl bg-[#FAF6ED] hover:bg-[#F3EAD8] border border-[#E6D9C2] flex items-center gap-2 font-bold text-[#0B3528] cursor-pointer"
              >
                <Hospital className="w-4 h-4 text-[#0F5B44] shrink-0" />
                <span>Nearby Help</span>
              </button>
            </div>
          </div>

          {/* Recently Used & Saved Calculations */}
          {(recentTools.length > 0 || savedCalcs.length > 0) && (
            <div className="bg-white rounded-3xl p-4 border border-[#E6D9C2] space-y-2 text-xs">
              {recentTools.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-black text-[#0B3528]">Recent:</span>
                  {recentTools.map((id) => {
                    const meta = toolsCatalog.find((t) => t.id === id);
                    if (!meta) return null;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => openTool(id)}
                        className="px-2.5 py-1 rounded-full bg-[#FAF6ED] border border-[#E6D9C2] font-bold text-[#0B3528] cursor-pointer"
                      >
                        {meta.title}
                      </button>
                    );
                  })}
                </div>
              )}
              {savedCalcs.length > 0 && (
                <div className="space-y-1 pt-1">
                  <p className="font-black text-[#0B3528]">Saved Calculations ({savedCalcs.length})</p>
                  {savedCalcs.slice(0, 4).map((sc) => (
                    <div key={sc.id} className="p-2 rounded-xl bg-[#FAF6ED] flex items-center justify-between">
                      <span className="font-bold text-[#0B3528]">{sc.toolName}: {sc.summary}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ALL 7 TRAVEL TOOLS DIRECTORY */}
      {view === 'tools-list' && (
        <div className="space-y-2.5">
          <div className="rounded-3xl bg-gradient-to-br from-[#0B3528] to-[#14533C] text-white p-5 border border-[#D4AF37]/40">
            <h3 className="text-xl font-serif font-black">Travel Tools</h3>
            <p className="text-xs text-emerald-100">Plan, calculate and organise your journey better.</p>
          </div>
          {toolsCatalog.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => openTool(t.id)}
              className="w-full p-3.5 rounded-2xl bg-white hover:bg-[#FAF6ED] border border-[#E6D9C2] flex items-center justify-between gap-3 text-left cursor-pointer"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#FAF6ED] border border-[#E6D9C2] flex items-center justify-center shrink-0">
                  {t.icon}
                </div>
                <div>
                  <p className="text-xs sm:text-sm font-black text-[#0B3528]">{t.title}</p>
                  <p className="text-[11px] text-gray-500">{t.subtitle}</p>
                </div>
              </div>
              <ArrowRight className="w-4 h-4 text-[#0F5B44] shrink-0" />
            </button>
          ))}
        </div>
      )}

      {/* INDIVIDUAL TOOL VIEWS */}
      {view === 'budget' && <BudgetEstimatorTool onSaved={refreshSaved} />}
      {view === 'distance' && <DistanceRouteTool onSaved={refreshSaved} />}
      {view === 'days' && <TripDayCounterTool />}
      {view === 'currency' && <CurrencyUnitTool />}
      {view === 'fuel' && <FuelCostTool onSaved={refreshSaved} />}
      {view === 'luggage' && <LuggageCalculatorTool />}
      {view === 'time' && <TimeDateTools />}
      {view === 'sos' && <SafetySosHub />}
    </div>
  );
};
