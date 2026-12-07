'use client';

import React, { useState } from 'react';
import {
  AlertTriangle,
  Bell,
  BellRing,
  Check,
  CheckCircle2,
  Clock,
  CloudRain,
  CloudSun,
  Compass,
  Droplets,
  Edit2,
  ExternalLink,
  Landmark,
  Plus,
  RefreshCw,
  ShieldCheck,
  Shirt,
  Sun,
  Sunrise,
  Sunset,
  Wind,
  X,
} from 'lucide-react';
import {
  DayEssentialsBundle,
  EssentialWeatherResult,
  SmartReminderItem,
} from '@/lib/trip-essentials-engine';
import { saveTempleVerificationOverride } from '@/lib/temple-knowledge';

export type EssentialsTabId = 'weather' | 'dress' | 'timings' | 'reminders';

interface TripEssentialsModalProps {
  isOpen: boolean;
  initialTab: EssentialsTabId;
  dayBundles: DayEssentialsBundle[];
  weatherByDate: Record<string, EssentialWeatherResult>;
  reminders: SmartReminderItem[];
  tempUnit: 'C' | 'F';
  onClose: () => void;
  onRefreshWeather: (day: DayEssentialsBundle) => Promise<void>;
  onUpdateReminders: (next: SmartReminderItem[]) => Promise<void>;
  onTempleVerifiedUpdated: () => void;
}

function formatTemp(tempC: number | undefined, unit: 'C' | 'F'): string {
  if (tempC === undefined || Number.isNaN(tempC)) return '—';
  const val = unit === 'F' ? Math.round((tempC * 9) / 5 + 32) : Math.round(tempC);
  return `${val}°${unit}`;
}

export const TripEssentialsModal: React.FC<TripEssentialsModalProps> = ({
  isOpen,
  initialTab,
  dayBundles,
  weatherByDate,
  reminders,
  tempUnit,
  onClose,
  onRefreshWeather,
  onUpdateReminders,
  onTempleVerifiedUpdated,
}) => {
  const [tabOverride, setTabOverride] = useState<{
    base: EssentialsTabId;
    current: EssentialsTabId;
  } | null>(null);
  const activeTab =
    tabOverride && tabOverride.base === initialTab ? tabOverride.current : initialTab;
  const setActiveTab = (next: EssentialsTabId) =>
    setTabOverride({ base: initialTab, current: next });
  const [selectedDayIdx, setSelectedDayIdx] = useState<number>(0);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [editingTempleId, setEditingTempleId] = useState<string | null>(null);
  const [editDressText, setEditDressText] = useState<string>('');
  const [editTimingsText, setEditTimingsText] = useState<string>('');
  const [newReminderTitle, setNewReminderTitle] = useState<string>('');
  const [newReminderTime, setNewReminderTime] = useState<string>('07:00');
  const [editingRemId, setEditingRemId] = useState<string | null>(null);
  const [editRemTime, setEditRemTime] = useState<string>('07:00');
  const [notifPerm, setNotifPerm] = useState<string>(() =>
    typeof Notification !== 'undefined' ? Notification.permission : 'default'
  );

  if (!isOpen || dayBundles.length === 0) return null;

  const activeDay = dayBundles[Math.min(selectedDayIdx, dayBundles.length - 1)] || dayBundles[0];
  const weatherKey = `${activeDay.destination.toLowerCase()}__${activeDay.dateIso}`;
  const activeWeather = weatherByDate[weatherKey];
  const dayReminders = reminders.filter((r) => r.dayNumber === activeDay.dayNumber);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefreshWeather(activeDay);
    } finally {
      setRefreshing(false);
    }
  };

  const handleRequestNotifications = async () => {
    if (typeof Notification === 'undefined') return;
    try {
      const perm = await Notification.requestPermission();
      setNotifPerm(perm);
    } catch {}
  };

  const handleToggleReminder = async (id: string) => {
    const next = reminders.map((r) => (r.id === id ? { ...r, enabled: !r.enabled } : r));
    await onUpdateReminders(next);
  };

  const handleReminderStatus = async (
    id: string,
    status: SmartReminderItem['status'],
    snoozeMinutes?: number
  ) => {
    const snoozedUntil = snoozeMinutes
      ? new Date(Date.now() + snoozeMinutes * 60 * 1000).toISOString()
      : undefined;
    const next = reminders.map((r) => (r.id === id ? { ...r, status, snoozedUntil } : r));
    await onUpdateReminders(next);
  };

  const handleSaveReminderTime = async (id: string) => {
    const next = reminders.map((r) => (r.id === id ? { ...r, remindAtTime: editRemTime } : r));
    setEditingRemId(null);
    await onUpdateReminders(next);
  };

  const handleAddCustomReminder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newReminderTitle.trim()) return;
    const created: SmartReminderItem = {
      id: `custom-${Date.now()}`,
      tripId: reminders[0]?.tripId || 'trip',
      dayNumber: activeDay.dayNumber,
      dateIso: activeDay.dateIso,
      destination: activeDay.destination,
      category: 'journey',
      title: newReminderTitle.trim(),
      message: `Scheduled for Day ${activeDay.dayNumber} (${activeDay.destination})`,
      remindAtTime: newReminderTime,
      enabled: true,
      status: 'pending',
      isVerifiedSource: true,
    };
    setNewReminderTitle('');
    await onUpdateReminders([created, ...reminders]);
  };

  return (
    <div
      className="fixed inset-0 z-[70] bg-black/55 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Trip Essentials Details"
    >
      <div className="w-full sm:max-w-lg max-h-[90vh] bg-[#FAF5EA] rounded-t-3xl sm:rounded-3xl border border-[#d4a359]/60 shadow-2xl flex flex-col overflow-hidden text-xs">
        {/* Header */}
        <div className="bg-[#0B3528] text-white px-4 py-3.5 flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0">
            <p className="text-[10px] font-black uppercase tracking-wider text-amber-300">
              Day-Wise Trip Essentials
            </p>
            <h2 className="text-sm sm:text-base font-black font-serif truncate">
              Day {activeDay.dayNumber} · {activeDay.destination}
            </h2>
            <p className="text-[10.5px] text-emerald-100">{activeDay.dateIso}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Trip Essentials"
            className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Day Selector Strip */}
        <div className="px-3 py-2 bg-[#FFFDF9] border-b border-[#e2d5bd] flex items-center gap-1.5 overflow-x-auto shrink-0">
          {dayBundles.map((day, idx) => (
            <button
              key={`${day.dayNumber}-${day.dateIso}`}
              type="button"
              onClick={() => setSelectedDayIdx(idx)}
              className={`px-2.5 py-1 rounded-full text-[10.5px] font-bold whitespace-nowrap border cursor-pointer transition-colors ${
                idx === selectedDayIdx
                  ? 'bg-[#0B3528] text-white border-[#0B3528]'
                  : 'bg-[#FAF6ED] text-[#0B3528] border-[#e2d5bd]'
              }`}
            >
              Day {day.dayNumber} · {day.destination}
            </button>
          ))}
        </div>

        {/* 4 Category Tabs */}
        <div className="grid grid-cols-4 gap-1 px-3 py-2 bg-[#FAF5EA] border-b border-[#e2d5bd] shrink-0">
          {(
            [
              ['weather', 'Weather', CloudSun],
              ['dress', 'Dress Code', Shirt],
              ['timings', 'Timings', Landmark],
              ['reminders', 'Reminders', Bell],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`py-1.5 px-1 rounded-xl flex items-center justify-center gap-1 text-[10.5px] font-black cursor-pointer transition-all ${
                activeTab === id
                  ? 'bg-[#0F5B44] text-white shadow-2xs'
                  : 'bg-white text-[#0B3528] border border-[#e2d5bd]'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{label}</span>
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
          {/* 1. WEATHER TAB */}
          {activeTab === 'weather' && (
            <div className="space-y-3">
              <div className="p-4 rounded-2xl bg-[#FFFDF9] border border-[#e2d5bd] space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        activeWeather?.provenance === 'forecast'
                          ? 'bg-emerald-100 text-emerald-800'
                          : activeWeather?.provenance === 'historical_estimate'
                            ? 'bg-amber-100 text-amber-900'
                            : 'bg-gray-200 text-gray-800'
                      }`}
                    >
                      {activeWeather?.provenanceLabel || 'Loading weather...'}
                    </span>
                    <h3 className="text-base font-black text-[#0B3528] font-serif mt-1">
                      {activeDay.destination}
                    </h3>
                    <p className="text-[11px] text-[#556960]">
                      {activeDay.dateIso} • {activeWeather?.conditionLabel || 'Checking forecast...'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleRefresh}
                    aria-label="Refresh weather"
                    className="p-2 rounded-xl bg-[#FAF6ED] border border-[#e2d5bd] text-[#0B3528] cursor-pointer"
                  >
                    <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
                  </button>
                </div>

                {activeWeather?.severeAlert && (
                  <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-bold flex items-start gap-2 text-[11px]">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{activeWeather.severeAlert}</span>
                  </div>
                )}

                {activeWeather && activeWeather.provenance !== 'unavailable' ? (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    <div className="p-2.5 rounded-xl bg-[#FAF6ED] border border-[#e2d5bd]">
                      <p className="text-[10px] font-bold text-[#556960]">
                        {activeWeather.currentTempC !== undefined ? 'Temp / High' : 'Seasonal High / Low'}
                      </p>
                      <p className="text-sm font-black text-[#0B3528]">
                        {activeWeather.currentTempC !== undefined
                          ? formatTemp(activeWeather.currentTempC, tempUnit)
                          : `${formatTemp(activeWeather.highC, tempUnit)} / ${formatTemp(activeWeather.lowC, tempUnit)}`}
                      </p>
                    </div>
                    <div className="p-2.5 rounded-xl bg-[#FAF6ED] border border-[#e2d5bd]">
                      <p className="text-[10px] font-bold text-[#556960]">High / Low</p>
                      <p className="text-sm font-black text-[#0B3528]">
                        {formatTemp(activeWeather.highC, tempUnit)} / {formatTemp(activeWeather.lowC, tempUnit)}
                      </p>
                    </div>
                    <div className="p-2.5 rounded-xl bg-[#FAF6ED] border border-[#e2d5bd]">
                      <p className="text-[10px] font-bold text-[#556960] flex items-center gap-1">
                        <CloudRain className="w-3 h-3 text-sky-600" /> Rain Chance
                      </p>
                      <p className="text-sm font-black text-[#0B3528]">
                        {activeWeather.rainProbability !== undefined ? `${activeWeather.rainProbability}%` : '—'}
                      </p>
                    </div>
                    {activeWeather.feelsLikeC !== undefined && (
                      <div className="p-2.5 rounded-xl bg-[#FAF6ED] border border-[#e2d5bd]">
                        <p className="text-[10px] font-bold text-[#556960]">Feels Like</p>
                        <p className="text-sm font-black text-[#0B3528]">
                          {formatTemp(activeWeather.feelsLikeC, tempUnit)}
                        </p>
                      </div>
                    )}
                    {activeWeather.humidity !== undefined && (
                      <div className="p-2.5 rounded-xl bg-[#FAF6ED] border border-[#e2d5bd]">
                        <p className="text-[10px] font-bold text-[#556960] flex items-center gap-1">
                          <Droplets className="w-3 h-3 text-sky-600" /> Humidity
                        </p>
                        <p className="text-sm font-black text-[#0B3528]">{activeWeather.humidity}%</p>
                      </div>
                    )}
                    {activeWeather.windKmh !== undefined && (
                      <div className="p-2.5 rounded-xl bg-[#FAF6ED] border border-[#e2d5bd]">
                        <p className="text-[10px] font-bold text-[#556960] flex items-center gap-1">
                          <Wind className="w-3 h-3 text-emerald-700" /> Wind
                        </p>
                        <p className="text-sm font-black text-[#0B3528]">{Math.round(activeWeather.windKmh)} km/h</p>
                      </div>
                    )}
                    {activeWeather.uvIndex !== undefined && (
                      <div className="p-2.5 rounded-xl bg-[#FAF6ED] border border-[#e2d5bd]">
                        <p className="text-[10px] font-bold text-[#556960] flex items-center gap-1">
                          <Sun className="w-3 h-3 text-amber-600" /> UV Index
                        </p>
                        <p className="text-sm font-black text-[#0B3528]">{activeWeather.uvIndex}</p>
                      </div>
                    )}
                    {activeWeather.sunrise && (
                      <div className="p-2.5 rounded-xl bg-[#FAF6ED] border border-[#e2d5bd]">
                        <p className="text-[10px] font-bold text-[#556960] flex items-center gap-1">
                          <Sunrise className="w-3 h-3 text-amber-600" /> Sunrise
                        </p>
                        <p className="text-xs font-black text-[#0B3528]">
                          {activeWeather.sunrise.slice(11, 16)}
                        </p>
                      </div>
                    )}
                    {activeWeather.sunset && (
                      <div className="p-2.5 rounded-xl bg-[#FAF6ED] border border-[#e2d5bd]">
                        <p className="text-[10px] font-bold text-[#556960] flex items-center gap-1">
                          <Sunset className="w-3 h-3 text-orange-600" /> Sunset
                        </p>
                        <p className="text-xs font-black text-[#0B3528]">
                          {activeWeather.sunset.slice(11, 16)}
                        </p>
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="text-[11px] text-rose-700 font-semibold">
                    {activeWeather?.errorNote || 'Weather forecast unavailable.'}
                  </p>
                )}

                <div className="pt-2 border-t border-[#e2d5bd]/60 flex items-center justify-between text-[10px] text-[#556960]">
                  <span>Source: {activeWeather?.sourceName || 'Open-Meteo'}</span>
                  <span>
                    Updated:{' '}
                    {activeWeather?.updatedAt
                      ? new Date(activeWeather.updatedAt).toLocaleTimeString('en-IN')
                      : '—'}
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* 2. DRESS CODE TAB */}
          {activeTab === 'dress' && (
            <div className="space-y-3">
              {activeDay.temples.map((temple) => (
                <div
                  key={`dress-${temple.officialName}`}
                  className="p-4 rounded-2xl bg-[#FFFDF9] border border-[#e2d5bd] space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9.5px] font-bold ${
                          temple.isVerified
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-amber-100 text-amber-900'
                        }`}
                      >
                        <ShieldCheck className="w-3 h-3" />
                        <span>{temple.verificationLabel}</span>
                      </span>
                      <h4 className="text-sm font-black text-[#0B3528] font-serif mt-1">
                        {temple.officialName}
                      </h4>
                    </div>
                    {temple.templeId && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingTempleId(
                            editingTempleId === temple.templeId ? null : temple.templeId!
                          );
                          setEditDressText(temple.dressCodePolicy);
                          setEditTimingsText(temple.darshanTimings);
                        }}
                        className="p-1.5 rounded-lg bg-[#FAF6ED] border border-[#e2d5bd] text-[#0B3528] cursor-pointer"
                        title="Admin review / update record"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  {temple.mandatoryDressCode.length > 0 && (
                    <div className="p-2.5 rounded-xl bg-rose-50/70 border border-rose-200 space-y-1">
                      <p className="text-[10px] font-black uppercase text-rose-800">
                        Mandatory Requirements
                      </p>
                      <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-rose-900">
                        {temple.mandatoryDressCode.map((rule) => (
                          <li key={rule}>{rule}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <div className="p-2.5 rounded-xl bg-[#FAF6ED] border border-[#e2d5bd] space-y-1">
                    <p className="text-[10px] font-black uppercase text-[#0F5B44]">
                      {temple.isVerified ? 'Recommended Clothing' : 'Status'}
                    </p>
                    <p className="text-[11px] font-semibold text-[#0B3528]">
                      {temple.dressCodePolicy}
                    </p>
                    {temple.menGuidance && (
                      <p className="text-[10.5px] text-[#556960]">
                        <strong>Men:</strong> {temple.menGuidance}
                      </p>
                    )}
                    {temple.womenGuidance && (
                      <p className="text-[10.5px] text-[#556960]">
                        <strong>Women:</strong> {temple.womenGuidance}
                      </p>
                    )}
                    <p className="text-[10.5px] text-[#556960]">
                      <strong>Footwear:</strong> {temple.footwearRules}
                    </p>
                  </div>

                  {editingTempleId === temple.templeId && temple.templeId && (
                    <div className="p-2.5 rounded-xl bg-white border border-[#d4a359] space-y-2">
                      <p className="text-[10px] font-black text-[#0B3528]">
                        Update Verified Dress Code Record
                      </p>
                      <textarea
                        rows={2}
                        value={editDressText}
                        onChange={(e) => setEditDressText(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-[#dfd2ba] text-[11px]"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          saveTempleVerificationOverride(temple.templeId!, {
                            dressCodeRules: editDressText.trim(),
                          });
                          setEditingTempleId(null);
                          onTempleVerifiedUpdated();
                        }}
                        className="px-3 py-1.5 rounded-lg bg-[#0B3528] text-white font-bold text-[10.5px] cursor-pointer"
                      >
                        Save Verified Update
                      </button>
                    </div>
                  )}

                  <div className="flex items-center justify-between text-[10px] text-[#556960] pt-1 border-t border-[#e2d5bd]/60">
                    <span className="truncate">Source: {temple.sourceAuthority}</span>
                    {temple.sourceUrl ? (
                      <a
                        href={temple.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-0.5 font-bold text-[#0F5B44] underline shrink-0"
                      >
                        <span>Official Site</span>
                        <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                    ) : (
                      <span>{temple.lastVerifiedDate || 'Verify locally'}</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* 3. TEMPLE TIMINGS TAB */}
          {activeTab === 'timings' && (
            <div className="space-y-3">
              {activeDay.temples.map((temple) => (
                <div
                  key={`timings-${temple.officialName}`}
                  className="p-4 rounded-2xl bg-[#FFFDF9] border border-[#e2d5bd] space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9.5px] font-bold ${
                          temple.isVerified
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-amber-100 text-amber-900'
                        }`}
                      >
                        <Clock className="w-3 h-3" />
                        <span>{temple.verificationLabel}</span>
                      </span>
                      <h4 className="text-sm font-black text-[#0B3528] font-serif mt-1">
                        {temple.officialName}
                      </h4>
                    </div>
                    {temple.templeId && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingTempleId(
                            editingTempleId === temple.templeId ? null : temple.templeId!
                          );
                          setEditTimingsText(temple.darshanTimings);
                        }}
                        className="p-1.5 rounded-lg bg-[#FAF6ED] border border-[#e2d5bd] text-[#0B3528] cursor-pointer"
                        title="Admin review / update schedule"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  {temple.closureNote && (
                    <div className="p-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-bold text-[11px]">
                      {temple.closureNote}
                    </div>
                  )}

                  <div className="p-2.5 rounded-xl bg-[#FAF6ED] border border-[#e2d5bd] space-y-1.5 text-[11px]">
                    <p className="font-bold text-[#0B3528]">
                      <strong>Darshan Schedule:</strong> {temple.darshanTimings}
                    </p>
                    {temple.morningDarshan && (
                      <p className="text-[#4b6057]">
                        <strong>Morning:</strong> {temple.morningDarshan}
                      </p>
                    )}
                    {temple.eveningDarshan && (
                      <p className="text-[#4b6057]">
                        <strong>Evening:</strong> {temple.eveningDarshan}
                      </p>
                    )}
                    {temple.aartiTimings && (
                      <p className="text-[#4b6057]">
                        <strong>Pooja / Aarti:</strong> {temple.aartiTimings}
                      </p>
                    )}
                    {temple.weeklyExceptions && (
                      <p className="text-[#4b6057]">
                        <strong>Weekly Note:</strong> {temple.weeklyExceptions}
                      </p>
                    )}
                    {temple.festivalExceptions && (
                      <p className="text-[#4b6057]">
                        <strong>Festival Exceptions:</strong> {temple.festivalExceptions}
                      </p>
                    )}
                    <p className="text-[10px] text-[#556960]">Timezone: {temple.timeZone}</p>
                  </div>

                  {editingTempleId === temple.templeId && temple.templeId && (
                    <div className="p-2.5 rounded-xl bg-white border border-[#d4a359] space-y-2">
                      <p className="text-[10px] font-black text-[#0B3528]">
                        Update Verified Schedule Record
                      </p>
                      <textarea
                        rows={2}
                        value={editTimingsText}
                        onChange={(e) => setEditTimingsText(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-[#dfd2ba] text-[11px]"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          saveTempleVerificationOverride(temple.templeId!, {
                            darshanTimings: editTimingsText.trim(),
                          });
                          setEditingTempleId(null);
                          onTempleVerifiedUpdated();
                        }}
                        className="px-3 py-1.5 rounded-lg bg-[#0B3528] text-white font-bold text-[10.5px] cursor-pointer"
                      >
                        Save Verified Schedule
                      </button>
                    </div>
                  )}

                  <div className="flex items-center justify-between text-[10px] text-[#556960] pt-1 border-t border-[#e2d5bd]/60">
                    <span className="truncate">Source: {temple.sourceAuthority}</span>
                    <span>
                      {temple.lastVerifiedDate
                        ? `Verified: ${temple.lastVerifiedDate}`
                        : 'Confirm locally'}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* 4. REMINDERS TAB */}
          {activeTab === 'reminders' && (
            <div className="space-y-3">
              {/* Browser Notification Permission Bar */}
              <div className="p-3 rounded-2xl bg-[#FFFDF9] border border-[#e2d5bd] flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <BellRing className="w-4 h-4 text-[#0F5B44] shrink-0" />
                  <div className="min-w-0">
                    <p className="font-black text-[#0B3528]">Local &amp; Browser Alerts</p>
                    <p className="text-[10px] text-[#556960]">
                      Permission: <strong className="uppercase">{notifPerm}</strong>
                    </p>
                  </div>
                </div>
                {notifPerm !== 'granted' && (
                  <button
                    type="button"
                    onClick={handleRequestNotifications}
                    className="px-2.5 py-1 rounded-xl bg-[#0B3528] text-white text-[10.5px] font-bold cursor-pointer shrink-0"
                  >
                    Enable Alerts
                  </button>
                )}
              </div>

              {/* Add Custom Reminder */}
              <form
                onSubmit={handleAddCustomReminder}
                className="p-3 rounded-2xl bg-[#FFFDF9] border border-[#e2d5bd] flex items-center gap-1.5"
              >
                <input
                  id="new-essential-reminder"
                  name="newEssentialReminder"
                  aria-label="Add reminder for this day"
                  type="text"
                  value={newReminderTitle}
                  onChange={(e) => setNewReminderTitle(e.target.value)}
                  placeholder={`Add reminder for Day ${activeDay.dayNumber}...`}
                  className="flex-1 px-2.5 py-1.5 rounded-xl border border-[#dfd2ba] bg-white text-[11px]"
                />
                <input
                  id="new-essential-reminder-time"
                  name="newEssentialReminderTime"
                  aria-label="Reminder time"
                  type="time"
                  value={newReminderTime}
                  onChange={(e) => setNewReminderTime(e.target.value)}
                  className="px-2 py-1.5 rounded-xl border border-[#dfd2ba] bg-white text-[11px]"
                />
                <button
                  type="submit"
                  aria-label="Add reminder"
                  className="p-2 rounded-xl bg-[#0F5B44] text-white cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </form>

              {/* Day Reminders List */}
              {dayReminders.length === 0 ? (
                <div className="p-4 rounded-2xl bg-[#FFFDF9] border border-[#e2d5bd] text-center text-[#556960]">
                  No reminders for Day {activeDay.dayNumber} yet.
                </div>
              ) : (
                <div className="space-y-2">
                  {dayReminders.map((rem) => (
                    <div
                      key={rem.id}
                      className={`p-3 rounded-2xl border space-y-2 ${
                        rem.status === 'dismissed'
                          ? 'bg-gray-100 border-gray-200 opacity-60'
                          : rem.status === 'done'
                            ? 'bg-emerald-50/70 border-emerald-200'
                            : 'bg-[#FFFDF9] border-[#e2d5bd]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <Compass className="w-3.5 h-3.5 text-[#0F5B44] shrink-0" />
                            <p className="font-black text-[#0B3528] truncate">{rem.title}</p>
                          </div>
                          <p className="text-[11px] text-[#556960] mt-0.5">{rem.message}</p>
                          <p className="text-[10px] font-bold text-[#0F5B44] mt-1">
                            ⏰ {rem.remindAtTime} • {rem.status.toUpperCase()}
                          </p>
                        </div>

                        <button
                          type="button"
                          role="switch"
                          aria-checked={rem.enabled}
                          aria-label={`Toggle ${rem.title}`}
                          onClick={() => handleToggleReminder(rem.id)}
                          className={`w-9 h-5 rounded-full transition-colors cursor-pointer shrink-0 ${
                            rem.enabled ? 'bg-[#167946]' : 'bg-gray-300'
                          }`}
                        >
                          <span
                            className={`block w-4 h-4 rounded-full bg-white shadow-xs transform transition-transform ${
                              rem.enabled ? 'translate-x-4.5' : 'translate-x-0.5'
                            }`}
                          />
                        </button>
                      </div>

                      {editingRemId === rem.id ? (
                        <div className="flex items-center gap-1.5 pt-1">
                          <input
                            type="time"
                            value={editRemTime}
                            onChange={(e) => setEditRemTime(e.target.value)}
                            className="px-2 py-1 rounded-lg border border-[#dfd2ba] bg-white text-[10.5px]"
                          />
                          <button
                            type="button"
                            onClick={() => handleSaveReminderTime(rem.id)}
                            className="px-2.5 py-1 rounded-lg bg-[#167946] text-white text-[10px] font-bold cursor-pointer"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingRemId(null)}
                            className="px-2 py-1 rounded-lg bg-gray-200 text-[10px] font-bold cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-[#e2d5bd]/60">
                          <button
                            type="button"
                            onClick={() => handleReminderStatus(rem.id, 'done')}
                            className="px-2 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <CheckCircle2 className="w-3 h-3" /> Done
                          </button>
                          <button
                            type="button"
                            onClick={() => handleReminderStatus(rem.id, 'snoozed', 30)}
                            className="px-2 py-1 rounded-lg bg-[#FAF6ED] border border-[#e2d5bd] text-[#0B3528] text-[10px] font-bold cursor-pointer"
                          >
                            Snooze 30m
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingRemId(rem.id);
                              setEditRemTime(rem.remindAtTime);
                            }}
                            className="px-2 py-1 rounded-lg bg-[#FAF6ED] border border-[#e2d5bd] text-[#0B3528] text-[10px] font-bold cursor-pointer"
                          >
                            Edit Time
                          </button>
                          <button
                            type="button"
                            onClick={() => handleReminderStatus(rem.id, 'dismissed')}
                            className="ml-auto px-2 py-1 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-[10px] font-bold cursor-pointer"
                          >
                            Dismiss
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
