import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  extractItineraryEssentialsDays,
  fetchWeatherForDestinationDate,
  generateSmartRemindersForTrip,
  isDateWithinForecastWindow,
  loadTripReminders,
  saveTripReminders,
} from '@/lib/trip-essentials-engine';
import { getVerifiedTempleInfo, saveTempleVerificationOverride } from '@/lib/temple-knowledge';
import { TripEssentialsModal } from '@/components/modals/TripEssentialsModal';
import { ItineraryDay, ItineraryItem, Trip } from '@/types/trip';

const makeTask = (id: string, dayId: string, title: string, sortOrder: number): ItineraryItem => ({
  id,
  tripId: 'trip-tn-essentials',
  dayId,
  title,
  itemType: 'temple',
  isCompleted: false,
  needsVerification: false,
  sortOrder,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
});

const TN_TRIP: Trip = {
  id: 'trip-tn-essentials',
  userId: 'user-essentials-a',
  title: '2026 Tamil Nadu Temple Yatra',
  origin: 'Chennai',
  destination: 'Rameswaram',
  startDate: '2026-12-10',
  endDate: '2026-12-14',
  totalBudget: 15000,
  emergencyReserve: 2000,
  openingCash: 3000,
  isActive: true,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
};

const TN_DAYS: ItineraryDay[] = [
  {
    id: 'd1',
    tripId: TN_TRIP.id,
    dayNumber: 1,
    date: '2026-12-10',
    title: 'Chennai → Kanchipuram',
    distance: '75 km',
    status: 'Planned',
    themeType: 'Temple',
    tasks: [
      makeTask('t1', 'd1', 'Kapaleeshwarar Temple Mylapore', 1),
      makeTask('t2', 'd1', 'Kamakshi Amman Temple Kanchipuram', 2),
    ],
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  },
  {
    id: 'd3',
    tripId: TN_TRIP.id,
    dayNumber: 3,
    date: '2026-12-12',
    title: 'Kanchipuram → Tiruvannamalai',
    distance: '115 km',
    status: 'Planned',
    themeType: 'Temple',
    tasks: [
      makeTask('t3', 'd3', 'Arunachaleswarar Temple & Girivalam', 1),
    ],
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  },
  {
    id: 'd5',
    tripId: TN_TRIP.id,
    dayNumber: 5,
    date: '2028-05-20',
    title: 'Madurai → Unknown Shrine Village',
    distance: '60 km',
    status: 'Planned',
    themeType: 'Temple',
    tasks: [
      makeTask('t4', 'd5', 'Unknown Local Village Temple', 1),
    ],
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  },
];

describe('NIKDHARA — Real-Time Trip Essentials Engine & Modal Suite', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    (globalThis as unknown as { localStorage: Storage }).localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
      clear: () => {
        store.clear();
      },
      key: () => null,
      length: 0,
    };
  });

  it('1. Extracts itinerary-aware days, keeps multiple temples on Day 1 separate, and flags unverified temples honestly', () => {
    const bundles = extractItineraryEssentialsDays(TN_TRIP, TN_DAYS);
    expect(bundles.length).toBe(3);

    // Day 1 has both Kapaleeshwarar (Chennai) & Kamakshi Amman (Kanchipuram) separately
    expect(bundles[0].destination).toBe('Kanchipuram');
    expect(bundles[0].coordinates).toBeDefined();
    expect(bundles[0].temples.length).toBe(2);
    expect(bundles[0].temples[0].isVerified).toBe(true);
    expect(bundles[0].temples[1].isVerified).toBe(true);

    // Day 3 resolves Tiruvannamalai Arunachaleswarar
    expect(bundles[1].destination).toBe('Tiruvannamalai');
    expect(bundles[1].temples[0].officialName).toContain('Arunachaleswarar');

    // Day 5 unknown temple explicitly marks Not Verified without fabricating data
    const unknownTemple = bundles[2].temples.find((t) =>
      t.officialName.includes('Unknown Local Village Temple')
    );
    expect(unknownTemple?.isVerified).toBe(false);
    expect(unknownTemple?.dressCodePolicy).toBe('Official dress-code information not verified.');
    expect(unknownTemple?.darshanTimings).toBe('Please confirm timings with the temple administration.');
  });

  it('2. Separates Live Forecast (<=16 days) from Historical Estimate (>16 days) and caches Open-Meteo responses', async () => {
    const todayIso = new Date().toISOString().slice(0, 10);
    expect(isDateWithinForecastWindow(todayIso)).toBe(true);
    expect(isDateWithinForecastWindow('2028-05-20')).toBe(false);

    // Outside 16-day window -> Historical Estimate without hitting forecast API
    const estimate = await fetchWeatherForDestinationDate({
      destination: 'Rameswaram',
      dateIso: '2028-05-20',
      coordinates: { lat: 9.2881, lng: 79.3174 },
    });
    expect(estimate.provenance).toBe('historical_estimate');
    expect(estimate.provenanceLabel).toContain('Historical Estimate');

    // Inside 16-day window -> calls Open-Meteo once and caches for 30m
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        current: {
          temperature_2m: 29.4,
          apparent_temperature: 32.1,
          relative_humidity_2m: 72,
          weather_code: 2,
          wind_speed_10m: 14.5,
          wind_direction_10m: 110,
        },
        daily: {
          time: [todayIso],
          temperature_2m_max: [31.2],
          temperature_2m_min: [24.8],
          precipitation_probability_max: [65],
          precipitation_sum: [4.2],
          weather_code: [61],
          uv_index_max: [7.4],
          sunrise: [`${todayIso}T06:12`],
          sunset: [`${todayIso}T17:58`],
          wind_speed_10m_max: [18.0],
        },
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const live1 = await fetchWeatherForDestinationDate({
      destination: 'Tiruvannamalai',
      dateIso: todayIso,
      coordinates: { lat: 12.2253, lng: 79.0747 },
    });
    expect(live1.provenance).toBe('forecast');
    expect(live1.currentTempC).toBe(29.4);
    expect(live1.rainProbability).toBe(65);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Second call uses cache (no duplicate API request)
    const live2 = await fetchWeatherForDestinationDate({
      destination: 'Tiruvannamalai',
      dateIso: todayIso,
      coordinates: { lat: 12.2253, lng: 79.0747 },
    });
    expect(live2.currentTempC).toBe(29.4);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });

  it('3. Admin verification overrides update temple records and Smart Reminders isolate by userId', async () => {
    saveTempleVerificationOverride('rameswaram-ramanathaswamy', {
      dressCodeRules: 'Verified Dhoti/Saree mandatory for inner sanctum',
    });
    const updated = getVerifiedTempleInfo('Rameswaram');
    expect(updated?.dressCodeRules).toBe('Verified Dhoti/Saree mandatory for inner sanctum');

    const bundles = extractItineraryEssentialsDays(TN_TRIP, TN_DAYS);
    const reminders = generateSmartRemindersForTrip(TN_TRIP, bundles, {});
    expect(reminders.length).toBeGreaterThan(2);
    // Unverified Day 5 shrine must NOT generate verified temple schedule reminders
    expect(reminders.some((r) => r.title.includes('Unknown Local Village Temple'))).toBe(false);

    await saveTripReminders(TN_TRIP.id, reminders, 'user-A');
    expect(loadTripReminders(TN_TRIP.id, 'user-A').length).toBe(reminders.length);
    expect(loadTripReminders(TN_TRIP.id, 'user-B').length).toBe(0);
  });

  it('4. TripEssentialsModal renders Weather, Dress Code, Timings, and Reminders cleanly', () => {
    const bundles = extractItineraryEssentialsDays(TN_TRIP, TN_DAYS);
    const reminders = generateSmartRemindersForTrip(TN_TRIP, bundles, {});
    const todayWeather = {
      [`${bundles[0].destination.toLowerCase()}__${bundles[0].dateIso}`]: {
        destination: bundles[0].destination,
        dateIso: bundles[0].dateIso,
        provenance: 'historical_estimate' as const,
        provenanceLabel: 'Historical Estimate (Outside 16-day forecast window)',
        highC: 30,
        lowC: 23,
        rainProbability: 40,
        conditionLabel: 'Northeast monsoon / cool season (historical estimate)',
        sourceName: 'NIKDHARA Seasonal Climate Guidance',
        updatedAt: new Date().toISOString(),
      },
    };

    for (const tab of ['weather', 'dress', 'timings', 'reminders'] as const) {
      const html = renderToStaticMarkup(
        <TripEssentialsModal
          isOpen={true}
          initialTab={tab}
          dayBundles={bundles}
          weatherByDate={todayWeather}
          reminders={reminders}
          tempUnit="C"
          onClose={() => {}}
          onRefreshWeather={async () => {}}
          onUpdateReminders={async () => {}}
          onTempleVerifiedUpdated={() => {}}
        />
      );
      expect(html).toContain('Day-Wise Trip Essentials');
      expect(html).toContain('Day 1 · Kanchipuram');
    }
  });
});
