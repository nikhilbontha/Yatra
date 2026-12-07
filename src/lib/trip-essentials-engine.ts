import { ATLAS_DESTINATIONS } from './atlas-data';
import { db } from './db';
import { getVerifiedTempleInfo, VerifiedTempleInfo } from './temple-knowledge';
import { scopeStorageKey } from './user-isolation';
import { ItineraryDay, Place, Trip } from '@/types/trip';

export type WeatherProvenance = 'forecast' | 'cached_forecast' | 'historical_estimate' | 'unavailable';

export interface EssentialWeatherResult {
  destination: string;
  dateIso: string;
  provenance: WeatherProvenance;
  provenanceLabel: string;
  currentTempC?: number;
  feelsLikeC?: number;
  highC?: number;
  lowC?: number;
  rainProbability?: number;
  precipitationMm?: number;
  humidity?: number;
  windKmh?: number;
  windDirectionDeg?: number;
  uvIndex?: number;
  sunrise?: string;
  sunset?: string;
  conditionLabel: string;
  severeAlert?: string;
  sourceName: string;
  sourceUrl?: string;
  updatedAt: string;
  coordinates?: { lat: number; lng: number };
  errorNote?: string;
}

export interface EssentialTempleRecord {
  queryName: string;
  templeId?: string;
  officialName: string;
  isVerified: boolean;
  verificationLabel: 'Officially Verified' | 'Not Verified';
  dressCodePolicy: string;
  mandatoryDressCode: string[];
  recommendedClothing: string[];
  footwearRules: string;
  restrictions: string[];
  menGuidance?: string;
  womenGuidance?: string;
  childrenGuidance?: string;
  openingTime?: string;
  closingTime?: string;
  morningDarshan?: string;
  eveningDarshan?: string;
  darshanTimings: string;
  aartiTimings?: string;
  poojaSchedules?: string[];
  weeklyExceptions?: string;
  festivalExceptions?: string;
  closureNote?: string;
  bookingRequirement?: string;
  timeZone: string;
  sourceAuthority: string;
  sourceUrl?: string;
  lastVerifiedDate?: string;
}

export interface DayEssentialsBundle {
  dayNumber: number;
  dateIso: string;
  destination: string;
  dayTitle: string;
  coordinates?: { lat: number; lng: number };
  temples: EssentialTempleRecord[];
}

export interface SmartReminderItem {
  id: string;
  tripId: string;
  dayNumber: number;
  dateIso: string;
  destination: string;
  category: 'weather' | 'dress_code' | 'temple_timings' | 'packing' | 'journey';
  title: string;
  message: string;
  remindAtTime: string; // HH:MM
  enabled: boolean;
  status: 'pending' | 'done' | 'dismissed' | 'snoozed';
  snoozedUntil?: string;
  isVerifiedSource: boolean;
  lastNotifiedAt?: string;
}

const WEATHER_CACHE_KEY = 'nikdhara_weather_cache_v1';
const WEATHER_TTL_MS = 30 * 60 * 1000; // 30 minutes
const inFlightWeatherRequests = new Map<string, Promise<EssentialWeatherResult>>();

function decodeWmoWeatherCode(code?: number): string {
  if (code === undefined || code === null) return 'Conditions unavailable';
  if (code === 0) return 'Clear sky';
  if (code <= 3) return 'Partly cloudy';
  if (code <= 48) return 'Foggy / Misty';
  if (code <= 57) return 'Light drizzle';
  if (code <= 67) return 'Rain showers';
  if (code <= 77) return 'Snow / Sleet';
  if (code <= 82) return 'Heavy rain showers';
  if (code >= 95) return 'Thunderstorm';
  return 'Mixed conditions';
}

export function isDateWithinForecastWindow(dateIso: string, now = new Date()): boolean {
  if (!dateIso || !/^\d{4}-\d{2}-\d{2}$/.test(dateIso)) return false;
  const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const [y, m, d] = dateIso.split('-').map(Number);
  const targetUtc = Date.UTC(y, m - 1, d);
  const diffDays = Math.round((targetUtc - todayUtc) / (1000 * 60 * 60 * 24));
  return diffDays >= 0 && diffDays <= 15; // Open-Meteo 16-day window
}

export function buildSeasonalClimateEstimate(
  destination: string,
  dateIso: string,
  coordinates?: { lat: number; lng: number }
): EssentialWeatherResult {
  const month = dateIso ? Number(dateIso.slice(5, 7)) : new Date().getMonth() + 1;
  const lat = coordinates?.lat ?? 13.0;

  let lowC = 22;
  let highC = 31;
  let conditionLabel = 'Pleasant seasonal climate (estimate)';
  let rainProb = 15;

  if (lat >= 28) {
    // North / Himalayan belt
    if (month >= 11 || month <= 2) {
      lowC = 6;
      highC = 19;
      conditionLabel = 'Cool winter season (historical estimate)';
    } else if (month >= 6 && month <= 9) {
      lowC = 22;
      highC = 31;
      rainProb = 65;
      conditionLabel = 'Monsoon season (historical estimate)';
    } else {
      lowC = 18;
      highC = 33;
      conditionLabel = 'Warm pre/post-summer (historical estimate)';
    }
  } else {
    // Peninsular / South India
    if (month >= 10 && month <= 12) {
      lowC = 23;
      highC = 30;
      rainProb = 45;
      conditionLabel = 'Northeast monsoon / cool season (historical estimate)';
    } else if (month >= 3 && month <= 6) {
      lowC = 26;
      highC = 37;
      conditionLabel = 'Warm summer season (historical estimate)';
    } else if (month >= 7 && month <= 9) {
      lowC = 24;
      highC = 32;
      rainProb = 55;
      conditionLabel = 'Southwest monsoon season (historical estimate)';
    } else {
      lowC = 21;
      highC = 31;
      conditionLabel = 'Mild winter season (historical estimate)';
    }
  }

  return {
    destination,
    dateIso,
    provenance: 'historical_estimate',
    provenanceLabel: 'Historical Estimate (Outside 16-day forecast window)',
    highC,
    lowC,
    rainProbability: rainProb,
    conditionLabel,
    sourceName: 'NIKDHARA Seasonal Climate Guidance',
    updatedAt: new Date().toISOString(),
    coordinates,
  };
}

export function resolveDestinationCoordinates(
  destinationName: string,
  places: Place[] = []
): { lat: number; lng: number } | undefined {
  const q = (destinationName || '').toLowerCase().trim();
  if (!q) return undefined;

  const matchedPlace = places.find(
    (p) =>
      typeof p.latitude === 'number' &&
      typeof p.longitude === 'number' &&
      (q.includes(p.name.toLowerCase()) ||
        (p.city && q.includes(p.city.toLowerCase())))
  );
  if (matchedPlace && matchedPlace.latitude && matchedPlace.longitude) {
    return { lat: matchedPlace.latitude, lng: matchedPlace.longitude };
  }

  const matchedAtlas = ATLAS_DESTINATIONS.find(
    (d) =>
      q.includes(d.name.toLowerCase()) ||
      d.name.toLowerCase().includes(q) ||
      (d.district && q.includes(d.district.toLowerCase()))
  );
  if (matchedAtlas?.coordinates) {
    return matchedAtlas.coordinates;
  }
  return undefined;
}

function readWeatherCache(): Record<string, { savedAt: number; data: EssentialWeatherResult }> {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(WEATHER_CACHE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function writeWeatherCache(key: string, data: EssentialWeatherResult): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const cache = readWeatherCache();
    cache[key] = { savedAt: Date.now(), data };
    // Prune to latest 40 entries
    const entries = Object.entries(cache).sort((a, b) => b[1].savedAt - a[1].savedAt).slice(0, 40);
    localStorage.setItem(WEATHER_CACHE_KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch {}
}

export async function fetchWeatherForDestinationDate(params: {
  destination: string;
  dateIso: string;
  coordinates?: { lat: number; lng: number };
  forceRefresh?: boolean;
}): Promise<EssentialWeatherResult> {
  const { destination, dateIso, coordinates, forceRefresh = false } = params;
  const cacheKey = `${destination.toLowerCase()}__${dateIso}`;
  const cache = readWeatherCache();
  const cachedEntry = cache[cacheKey];

  if (!isDateWithinForecastWindow(dateIso)) {
    return buildSeasonalClimateEstimate(destination, dateIso, coordinates);
  }

  if (!forceRefresh && cachedEntry && Date.now() - cachedEntry.savedAt < WEATHER_TTL_MS) {
    return cachedEntry.data;
  }

  if (!coordinates) {
    return {
      destination,
      dateIso,
      provenance: 'unavailable',
      provenanceLabel: 'Temporarily Unavailable',
      conditionLabel: 'Destination coordinates unavailable for live forecast',
      sourceName: 'Open-Meteo Forecast API',
      updatedAt: new Date().toISOString(),
      errorNote: 'No coordinates mapped for this destination.',
    };
  }

  if (!forceRefresh && inFlightWeatherRequests.has(cacheKey)) {
    return inFlightWeatherRequests.get(cacheKey)!;
  }

  const reqPromise = (async (): Promise<EssentialWeatherResult> => {
    try {
      const url =
        `https://api.open-meteo.com/v1/forecast?latitude=${coordinates.lat}&longitude=${coordinates.lng}` +
        `&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,wind_direction_10m` +
        `&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,weather_code,uv_index_max,sunrise,sunset,wind_speed_10m_max` +
        `&timezone=auto&forecast_days=16`;

      const res = await fetch(url);
      if (!res.ok) throw new Error(`Weather API error (${res.status})`);
      const json = await res.json();

      const dailyTimes: string[] = json?.daily?.time || [];
      const dayIdx = dailyTimes.indexOf(dateIso);
      const isToday = dayIdx === 0;

      const highC = dayIdx >= 0 ? Number(json.daily.temperature_2m_max?.[dayIdx]) : undefined;
      const lowC = dayIdx >= 0 ? Number(json.daily.temperature_2m_min?.[dayIdx]) : undefined;
      const rainProbability =
        dayIdx >= 0 ? Number(json.daily.precipitation_probability_max?.[dayIdx] ?? 0) : undefined;
      const precipitationMm =
        dayIdx >= 0 ? Number(json.daily.precipitation_sum?.[dayIdx] ?? 0) : undefined;
      const uvIndex = dayIdx >= 0 ? Number(json.daily.uv_index_max?.[dayIdx]) : undefined;
      const sunrise = dayIdx >= 0 ? json.daily.sunrise?.[dayIdx] : undefined;
      const sunset = dayIdx >= 0 ? json.daily.sunset?.[dayIdx] : undefined;
      const dailyCode = dayIdx >= 0 ? Number(json.daily.weather_code?.[dayIdx]) : undefined;
      const dailyWind = dayIdx >= 0 ? Number(json.daily.wind_speed_10m_max?.[dayIdx]) : undefined;

      const currentTempC = isToday ? Number(json?.current?.temperature_2m) : highC;
      const feelsLikeC = isToday ? Number(json?.current?.apparent_temperature) : undefined;
      const humidity = isToday ? Number(json?.current?.relative_humidity_2m) : undefined;
      const windKmh = isToday ? Number(json?.current?.wind_speed_10m) : dailyWind;
      const windDirectionDeg = isToday ? Number(json?.current?.wind_direction_10m) : undefined;
      const activeCode = isToday ? Number(json?.current?.weather_code) : dailyCode;

      let severeAlert: string | undefined;
      if (activeCode !== undefined && activeCode >= 95) {
        severeAlert = 'Thunderstorm alert in forecast — plan temple travel with caution.';
      } else if ((precipitationMm ?? 0) >= 30 || (rainProbability ?? 0) >= 80) {
        severeAlert = 'Heavy rain expected — carry waterproof gear and allow extra travel time.';
      } else if ((highC ?? 0) >= 40) {
        severeAlert = 'Extreme heat advisory — schedule outdoor darshan early morning or evening.';
      }

      const result: EssentialWeatherResult = {
        destination,
        dateIso,
        provenance: 'forecast',
        provenanceLabel: isToday ? 'Live / Current' : 'Live Forecast',
        currentTempC,
        feelsLikeC,
        highC,
        lowC,
        rainProbability,
        precipitationMm,
        humidity,
        windKmh,
        windDirectionDeg,
        uvIndex,
        sunrise,
        sunset,
        conditionLabel: decodeWmoWeatherCode(activeCode),
        severeAlert,
        sourceName: 'Open-Meteo Forecast API',
        sourceUrl: 'https://open-meteo.com',
        updatedAt: new Date().toISOString(),
        coordinates,
      };
      writeWeatherCache(cacheKey, result);
      return result;
    } catch {
      if (cachedEntry?.data) {
        return {
          ...cachedEntry.data,
          provenance: 'cached_forecast',
          provenanceLabel: 'Cached Forecast (Offline Fallback)',
        };
      }
      return {
        destination,
        dateIso,
        provenance: 'unavailable',
        provenanceLabel: 'Temporarily Unavailable',
        conditionLabel: 'Unable to fetch live weather offline or due to network error',
        sourceName: 'Open-Meteo Forecast API',
        updatedAt: new Date().toISOString(),
        coordinates,
        errorNote: 'Check internet connection and tap Retry.',
      };
    } finally {
      inFlightWeatherRequests.delete(cacheKey);
    }
  })();

  inFlightWeatherRequests.set(cacheKey, reqPromise);
  return reqPromise;
}

function mapVerifiedToEssentialRecord(queryName: string, info: VerifiedTempleInfo | null): EssentialTempleRecord {
  if (!info) {
    return {
      queryName,
      officialName: queryName,
      isVerified: false,
      verificationLabel: 'Not Verified',
      dressCodePolicy: 'Official dress-code information not verified.',
      mandatoryDressCode: [],
      recommendedClothing: ['Modest clothing respectful of local customs (general guidance only)'],
      footwearRules: 'Please confirm footwear rules at the temple entrance.',
      restrictions: [],
      darshanTimings: 'Please confirm timings with the temple administration.',
      timeZone: 'Asia/Kolkata',
      sourceAuthority: 'Unverified — confirm with temple administration',
    };
  }

  return {
    queryName,
    templeId: info.templeId,
    officialName: info.officialName,
    isVerified: true,
    verificationLabel: 'Officially Verified',
    dressCodePolicy: info.dressCodeRules,
    mandatoryDressCode: info.mandatoryDressCode || [],
    recommendedClothing: info.recommendedClothing || [info.dressCodeRules],
    footwearRules: info.footwearRules || 'Footwear must be removed before entering temple premises.',
    restrictions: info.restrictions || [],
    menGuidance: info.menGuidance,
    womenGuidance: info.womenGuidance,
    childrenGuidance: info.childrenGuidance,
    openingTime: info.openingTime,
    closingTime: info.closingTime,
    morningDarshan: info.morningDarshan,
    eveningDarshan: info.eveningDarshan,
    darshanTimings: info.darshanTimings,
    aartiTimings: info.aartiTimings,
    poojaSchedules: info.poojaSchedules,
    weeklyExceptions: info.weeklyExceptions,
    festivalExceptions: info.festivalExceptions,
    closureNote: info.closureNote,
    bookingRequirement: info.bookingRequirement,
    timeZone: info.timeZone || 'Asia/Kolkata',
    sourceAuthority: info.sourceReference,
    sourceUrl: info.sourceUrl,
    lastVerifiedDate: info.lastVerifiedDate,
  };
}

export function extractItineraryEssentialsDays(
  trip: Trip,
  days: ItineraryDay[] = [],
  places: Place[] = []
): DayEssentialsBundle[] {
  if (!days || days.length === 0) {
    const dest = trip.destination || trip.origin || trip.title;
    const verified = getVerifiedTempleInfo(`${trip.title} ${dest}`);
    return [
      {
        dayNumber: 1,
        dateIso: trip.startDate || new Date().toISOString().slice(0, 10),
        destination: dest,
        dayTitle: trip.title,
        coordinates: resolveDestinationCoordinates(dest, places),
        temples: [mapVerifiedToEssentialRecord(dest, verified)],
      },
    ];
  }

  return days.map((day) => {
    const titleParts = (day.title || '').split('→').map((s) => s.trim());
    const primaryDest =
      titleParts[titleParts.length - 1]?.split('(')[0]?.trim() ||
      trip.destination ||
      trip.title;

    const coordinates = resolveDestinationCoordinates(`${primaryDest} ${day.title}`, places);

    // Extract distinct temples/shrines for this day without mixing records
    const seenTempleIds = new Set<string>();
    const temples: EssentialTempleRecord[] = [];

    const candidates = [
      ...(day.tasks || []).map((t) => t.title),
      day.title || '',
      primaryDest,
    ];

    for (const candidate of candidates) {
      if (!candidate) continue;
      const verified = getVerifiedTempleInfo(candidate);
      if (verified) {
        const key = verified.templeId || verified.officialName;
        if (!seenTempleIds.has(key)) {
          seenTempleIds.add(key);
          temples.push(mapVerifiedToEssentialRecord(candidate, verified));
        }
      } else if (
        candidate !== day.title &&
        candidate !== primaryDest &&
        /(temple|mandir|jyotirlinga|shrine|kovil|ashram|ghat)/i.test(candidate)
      ) {
        const key = candidate.toLowerCase();
        if (!seenTempleIds.has(key)) {
          seenTempleIds.add(key);
          temples.push(mapVerifiedToEssentialRecord(candidate, null));
        }
      }
    }

    if (temples.length === 0) {
      temples.push(mapVerifiedToEssentialRecord(primaryDest, null));
    }

    return {
      dayNumber: day.dayNumber,
      dateIso: day.date || trip.startDate || new Date().toISOString().slice(0, 10),
      destination: primaryDest,
      dayTitle: day.title || `Day ${day.dayNumber}`,
      coordinates,
      temples,
    };
  });
}

/* ============================================================================
   SMART REMINDERS ENGINE (USER-SCOPED & OFFLINE-SAFE)
   ============================================================================ */
export function loadTripReminders(tripId: string, userId?: string): SmartReminderItem[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const key = scopeStorageKey(`nikdhara_trip_reminders_${tripId}`, userId);
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as SmartReminderItem[]) : [];
  } catch {
    return [];
  }
}

export async function saveTripReminders(
  tripId: string,
  reminders: SmartReminderItem[],
  userId?: string
): Promise<void> {
  const key = scopeStorageKey(`nikdhara_trip_reminders_${tripId}`, userId);
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(key, JSON.stringify(reminders));
    } catch {}
  }
  try {
    await db.meta.put({ key, value: reminders, updatedAt: new Date().toISOString() });
  } catch {}
}

export function generateSmartRemindersForTrip(
  trip: Trip,
  dayBundles: DayEssentialsBundle[],
  weatherByDate: Record<string, EssentialWeatherResult>,
  existingReminders: SmartReminderItem[] = []
): SmartReminderItem[] {
  const existingMap = new Map(existingReminders.map((r) => [r.id, r]));
  const generated: SmartReminderItem[] = [];

  for (const day of dayBundles) {
    const weather = weatherByDate[`${day.destination.toLowerCase()}__${day.dateIso}`];
    const wId = `rem-${trip.id}-d${day.dayNumber}-weather`;
    generated.push(
      existingMap.get(wId) || {
        id: wId,
        tripId: trip.id,
        dayNumber: day.dayNumber,
        dateIso: day.dateIso,
        destination: day.destination,
        category: 'weather',
        title: `Weather check for ${day.destination}`,
        message:
          weather && (weather.rainProbability ?? 0) >= 50
            ? `Rain probability ${weather.rainProbability}% — pack umbrella/rainwear.`
            : `Review ${day.destination} forecast & pack suitable clothing.`,
        remindAtTime: '06:30',
        enabled: true,
        status: 'pending',
        isVerifiedSource: true,
      }
    );

    for (const temple of day.temples) {
      if (temple.isVerified) {
        const dId = `rem-${trip.id}-d${day.dayNumber}-dress-${temple.templeId || temple.officialName.slice(0, 12)}`;
        generated.push(
          existingMap.get(dId) || {
            id: dId,
            tripId: trip.id,
            dayNumber: day.dayNumber,
            dateIso: day.dateIso,
            destination: day.destination,
            category: 'dress_code',
            title: `Dress code: ${temple.officialName}`,
            message: `${temple.dressCodePolicy} ${temple.footwearRules}`,
            remindAtTime: '05:45',
            enabled: true,
            status: 'pending',
            isVerifiedSource: true,
          }
        );

        const tId = `rem-${trip.id}-d${day.dayNumber}-timings-${temple.templeId || temple.officialName.slice(0, 12)}`;
        generated.push(
          existingMap.get(tId) || {
            id: tId,
            tripId: trip.id,
            dayNumber: day.dayNumber,
            dateIso: day.dateIso,
            destination: day.destination,
            category: 'temple_timings',
            title: `Darshan window: ${temple.officialName}`,
            message: `Verified hours: ${temple.darshanTimings}`,
            remindAtTime: '06:00',
            enabled: true,
            status: 'pending',
            isVerifiedSource: true,
          }
        );
      }
    }
  }

  // Preserve any custom user-added reminders
  for (const r of existingReminders) {
    if (r.id.startsWith('custom-') && !generated.some((g) => g.id === r.id)) {
      generated.push(r);
    }
  }
  return generated;
}
