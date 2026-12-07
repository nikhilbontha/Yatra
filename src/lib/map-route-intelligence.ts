import { ItineraryDay, Place, TransportLeg, AccommodationStay } from '@/types/trip';
import { getCanonicalDestinations } from '@/lib/destination-classification';
import { calculateHaversineKm } from '@/components/views/TravelResourcesAndTools';

export type RouteCoordSource = 'user_map_url' | 'atlas' | 'verified_hub' | 'unavailable';

export interface RouteStop {
  id: string;
  name: string;
  city: string;
  dayId?: string;
  dayNumber?: number;
  category: 'temple' | 'train' | 'bus' | 'flight' | 'stay' | 'attraction';
  lat: number | null;
  lng: number | null;
  coordSource: RouteCoordSource;
  imageUrl?: string;
  placeRef?: Place;
  legRef?: TransportLeg;
  stayRef?: AccommodationStay;
  distanceFromPrevKm?: number | null;
  estMinutesFromPrev?: number | null;
  isRailSegment?: boolean;
}

export interface DayRouteSummary {
  day: ItineraryDay;
  fromLabel: string;
  toLabel: string;
  stops: RouteStop[];
  legs: TransportLeg[];
  stays: AccommodationStay[];
  places: Place[];
  distanceKm: number | null;
  estDurationMinutes: number | null;
  hasConfirmedSchedule: boolean;
}

export interface OsrmRouteResult {
  distanceKm: number;
  durationMinutes: number;
  geometry: [number, number][]; // [lng, lat]
  steps: Array<{ instruction: string; distanceMeters: number; durationSeconds: number }>;
  source: 'osrm_provider' | 'estimated';
}

/**
 * Verified Indian railway/pilgrimage city & junction coordinates (WGS84).
 * Used only when a destination is not already matched in ATLAS_DESTINATIONS or place.mapUrl.
 */
const VERIFIED_HUB_COORDS: Record<string, { lat: number; lng: number; label: string }> = {
  khammam: { lat: 17.2473, lng: 80.1514, label: 'Khammam (KMT)' },
  chennai: { lat: 13.0827, lng: 80.2707, label: 'Chennai Egmore (MS)' },
  'chennai egmore': { lat: 13.0782, lng: 80.2615, label: 'Chennai Egmore (MS)' },
  'chennai central': { lat: 13.0827, lng: 80.2755, label: 'Chennai Central (MAS)' },
  perambur: { lat: 13.1076, lng: 80.2442, label: 'Perambur (PER)' },
  srirangam: { lat: 10.8626, lng: 78.6932, label: 'Srirangam' },
  tiruchirappalli: { lat: 10.7905, lng: 78.7047, label: 'Tiruchirappalli' },
  trichy: { lat: 10.7905, lng: 78.7047, label: 'Tiruchirappalli' },
  madurai: { lat: 9.9195, lng: 78.1193, label: 'Madurai (MDU)' },
  rameswaram: { lat: 9.2881, lng: 79.3174, label: 'Rameswaram (RMM)' },
  rameshwaram: { lat: 9.2881, lng: 79.3174, label: 'Rameswaram (RMM)' },
  villupuram: { lat: 11.9401, lng: 79.4861, label: 'Villupuram (VM)' },
  tiruvannamalai: { lat: 12.2253, lng: 79.0747, label: 'Tiruvannamalai (TNM)' },
  chidambaram: { lat: 11.3992, lng: 79.6935, label: 'Chidambaram' },
  kanchipuram: { lat: 12.8342, lng: 79.7036, label: 'Kanchipuram' },
  kumbakonam: { lat: 10.9602, lng: 79.3845, label: 'Kumbakonam' },
  thanjavur: { lat: 10.787, lng: 79.1378, label: 'Thanjavur' },
  kanyakumari: { lat: 8.0883, lng: 77.5385, label: 'Kanyakumari' },
  hyderabad: { lat: 17.385, lng: 78.4867, label: 'Hyderabad' },
  shirdi: { lat: 19.7645, lng: 74.4762, label: 'Shirdi' },
  nashik: { lat: 19.9975, lng: 73.7898, label: 'Nashik' },
  trimbakeshwar: { lat: 19.9322, lng: 73.5307, label: 'Trimbakeshwar' },
  ujjain: { lat: 23.1765, lng: 75.7885, label: 'Ujjain' },
  omkareshwar: { lat: 22.2456, lng: 76.1511, label: 'Omkareshwar' },
  dwarka: { lat: 22.2442, lng: 68.9685, label: 'Dwarka' },
  somnath: { lat: 20.888, lng: 70.4012, label: 'Somnath' },
  varanasi: { lat: 25.3176, lng: 82.9739, label: 'Varanasi' },
  pune: { lat: 18.5204, lng: 73.8567, label: 'Pune' },
  aurangabad: { lat: 19.8762, lng: 75.3433, label: 'Chhatrapati Sambhajinagar' },
};

export function parseCoordsFromMapUrl(mapUrl?: string): { lat: number; lng: number } | null {
  if (!mapUrl) return null;
  const match = mapUrl.match(/(-?\d{1,2}\.\d{3,}),\s*(-?\d{1,3}\.\d{3,})/);
  if (!match) return null;
  const lat = parseFloat(match[1]);
  const lng = parseFloat(match[2]);
  if (Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
    return { lat, lng };
  }
  return null;
}

export function resolveCoordinates(
  query: string,
  mapUrl?: string
): { lat: number | null; lng: number | null; source: RouteCoordSource; imageUrl?: string } {
  const fromUrl = parseCoordsFromMapUrl(mapUrl);
  if (fromUrl) {
    return { lat: fromUrl.lat, lng: fromUrl.lng, source: 'user_map_url' };
  }

  const q = query.trim().toLowerCase();
  if (!q) return { lat: null, lng: null, source: 'unavailable' };

  // 1. Check verified railway/city hubs first using longest-key word-boundary match
  const hubKeys = Object.keys(VERIFIED_HUB_COORDS).sort((a, b) => b.length - a.length);
  for (const key of hubKeys) {
    const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`\\b${escaped}\\b`, 'i').test(q)) {
      const coords = VERIFIED_HUB_COORDS[key];
      return { lat: coords.lat, lng: coords.lng, source: 'verified_hub' };
    }
  }

  // 2. Match canonical Atlas destinations using exact or word-boundary checks (min length 5)
  const atlas = getCanonicalDestinations();
  const atlasMatch = atlas.find(d => {
    const nameLower = d.name.trim().toLowerCase();
    if (nameLower.length < 5) return false;
    if (q === nameLower) return true;
    const escaped = nameLower.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`\\b${escaped}\\b`, 'i').test(q);
  });
  if (atlasMatch?.coordinates) {
    return {
      lat: atlasMatch.coordinates.lat,
      lng: atlasMatch.coordinates.lng,
      source: 'atlas',
    };
  }

  return { lat: null, lng: null, source: 'unavailable' };
}

export function formatDurationCompact(minutes: number | null): string {
  if (minutes === null || !Number.isFinite(minutes) || minutes <= 0) return 'Est. unavailable';
  const hrs = Math.floor(minutes / 60);
  const mins = Math.round(minutes % 60);
  if (hrs === 0) return `~ ${mins} mins`;
  if (mins === 0) return `~ ${hrs} hrs`;
  return `~ ${hrs} hrs ${mins} mins`;
}

export function buildTripRouteData(params: {
  days: ItineraryDay[];
  places: Place[];
  transportLegs: TransportLeg[];
  accommodations: AccommodationStay[];
}): {
  dayPlans: DayRouteSummary[];
  allStops: RouteStop[];
  totalDistanceKm: number;
  totalEstMinutes: number;
} {
  const sortedDays = [...params.days].sort((a, b) => a.dayNumber - b.dayNumber);
  const allStops: RouteStop[] = [];
  const dayPlans: DayRouteSummary[] = [];

  for (const day of sortedDays) {
    const dayLegs = params.transportLegs
      .filter(l => l.dayId === day.id || (day.date && l.date === day.date))
      .sort((a, b) => (a.departureTime || '').localeCompare(b.departureTime || ''));
    const dayPlaces = params.places.filter(p => p.dayId === day.id);
    const dayStays = params.accommodations.filter(s => s.dayId === day.id || (day.date && s.checkinDate === day.date));

    const dayStops: RouteStop[] = [];

    for (const leg of dayLegs) {
      const fromResolved = resolveCoordinates(leg.fromLocation);
      const toResolved = resolveCoordinates(leg.toLocation);
      const modeLower = (leg.mode || '').toLowerCase();
      const modeCat =
        modeLower.includes('train')
          ? 'train'
          : modeLower.includes('bus')
          ? 'bus'
          : modeLower.includes('flight')
          ? 'flight'
          : 'attraction';

      dayStops.push({
        id: `leg-from-${leg.id}`,
        name: leg.fromLocation,
        city: leg.fromLocation,
        dayId: day.id,
        dayNumber: day.dayNumber,
        category: modeCat,
        lat: fromResolved.lat,
        lng: fromResolved.lng,
        coordSource: fromResolved.source,
        imageUrl: fromResolved.imageUrl,
        legRef: leg,
        isRailSegment: leg.mode === 'Train',
      });

      dayStops.push({
        id: `leg-to-${leg.id}`,
        name: leg.toLocation,
        city: leg.toLocation,
        dayId: day.id,
        dayNumber: day.dayNumber,
        category: modeCat,
        lat: toResolved.lat,
        lng: toResolved.lng,
        coordSource: toResolved.source,
        imageUrl: toResolved.imageUrl,
        legRef: leg,
        isRailSegment: leg.mode === 'Train',
      });
    }

    for (const place of dayPlaces) {
      const resolved = resolveCoordinates(`${place.name} ${place.city}`, place.mapUrl);
      const cat =
        place.placeType === 'Jyotirlinga' || place.placeType === 'Temple' ? 'temple' : 'attraction';
      dayStops.push({
        id: `place-${place.id}`,
        name: place.name,
        city: place.city,
        dayId: day.id,
        dayNumber: day.dayNumber,
        category: cat,
        lat: resolved.lat,
        lng: resolved.lng,
        coordSource: resolved.source,
        imageUrl: place.imageUrl || resolved.imageUrl,
        placeRef: place,
      });
    }

    for (const stay of dayStays) {
      const resolved = resolveCoordinates(`${stay.name} ${stay.city}`, stay.mapsUrl);
      dayStops.push({
        id: `stay-${stay.id}`,
        name: stay.name,
        city: stay.city,
        dayId: day.id,
        dayNumber: day.dayNumber,
        category: 'stay',
        lat: resolved.lat,
        lng: resolved.lng,
        coordSource: resolved.source,
        imageUrl: stay.imageUrl || resolved.imageUrl,
        stayRef: stay,
      });
    }

    // Fallback to day originCity / destinationCity if no legs/places were attached yet
    if (dayStops.length === 0) {
      if (day.originCity) {
        const res = resolveCoordinates(day.originCity);
        dayStops.push({
          id: `day-origin-${day.id}`,
          name: day.originCity,
          city: day.originCity,
          dayId: day.id,
          dayNumber: day.dayNumber,
          category: 'attraction',
          lat: res.lat,
          lng: res.lng,
          coordSource: res.source,
          imageUrl: res.imageUrl,
        });
      }
      if (day.destinationCity && day.destinationCity !== day.originCity) {
        const res = resolveCoordinates(day.destinationCity);
        dayStops.push({
          id: `day-dest-${day.id}`,
          name: day.destinationCity,
          city: day.destinationCity,
          dayId: day.id,
          dayNumber: day.dayNumber,
          category: day.themeType === 'Temple' ? 'temple' : 'attraction',
          lat: res.lat,
          lng: res.lng,
          coordSource: res.source,
          imageUrl: res.imageUrl,
        });
      } else if (day.location) {
        const res = resolveCoordinates(day.location);
        dayStops.push({
          id: `day-loc-${day.id}`,
          name: day.location,
          city: day.location,
          dayId: day.id,
          dayNumber: day.dayNumber,
          category: day.themeType === 'Temple' ? 'temple' : 'attraction',
          lat: res.lat,
          lng: res.lng,
          coordSource: res.source,
          imageUrl: res.imageUrl,
        });
      }
    }

    // Deduplicate consecutive identical city/stop names in the same day
    const dedupedDayStops: RouteStop[] = [];
    for (const s of dayStops) {
      const prev = dedupedDayStops[dedupedDayStops.length - 1];
      if (!prev || prev.name.toLowerCase() !== s.name.toLowerCase() || prev.category !== s.category) {
        dedupedDayStops.push(s);
      }
    }

    let dayDistance = 0;
    let dayMinutes = 0;
    let hasDist = false;

    for (let i = 1; i < dedupedDayStops.length; i++) {
      const prev = dedupedDayStops[i - 1];
      const curr = dedupedDayStops[i];
      if (prev.lat !== null && prev.lng !== null && curr.lat !== null && curr.lng !== null) {
        const km = Math.round(calculateHaversineKm(prev.lat, prev.lng, curr.lat, curr.lng));
        if (km > 0) {
          curr.distanceFromPrevKm = km;
          const avgSpeedKmh = curr.isRailSegment ? 58 : 48;
          const mins = Math.round((km / avgSpeedKmh) * 60);
          curr.estMinutesFromPrev = mins;
          dayDistance += km;
          dayMinutes += mins;
          hasDist = true;
        }
      }
    }

    const fromLabel = dayLegs[0]?.fromLocation || day.originCity || dedupedDayStops[0]?.city || day.location || '';
    const toLabel =
      dayLegs[dayLegs.length - 1]?.toLocation ||
      day.destinationCity ||
      dedupedDayStops[dedupedDayStops.length - 1]?.city ||
      day.title;

    dayPlans.push({
      day,
      fromLabel,
      toLabel,
      stops: dedupedDayStops,
      legs: dayLegs,
      stays: dayStays,
      places: dayPlaces,
      distanceKm: hasDist ? dayDistance : null,
      estDurationMinutes: hasDist ? dayMinutes : null,
      hasConfirmedSchedule: dayLegs.some(l => l.status === 'Booked' || l.status === 'Confirmed'),
    });

    allStops.push(...dedupedDayStops);
  }

  // Compute total trip distance across ordered sequential stops with valid coordinates
  // (skip tiny < 2 km intra-city hops and deduplicate consecutive identical coordinates)
  let totalDistanceKm = 0;
  let totalEstMinutes = 0;
  const geoStops = allStops.filter(s => s.lat !== null && s.lng !== null);
  const seqStops: RouteStop[] = [];
  for (const s of geoStops) {
    const prev = seqStops[seqStops.length - 1];
    if (!prev || calculateHaversineKm(prev.lat!, prev.lng!, s.lat!, s.lng!) >= 2) {
      seqStops.push(s);
    }
  }
  for (let i = 1; i < seqStops.length; i++) {
    const prev = seqStops[i - 1];
    const curr = seqStops[i];
    const km = Math.round(calculateHaversineKm(prev.lat!, prev.lng!, curr.lat!, curr.lng!));
    if (km >= 2) {
      totalDistanceKm += km;
      totalEstMinutes += Math.round((km / (curr.isRailSegment ? 58 : 48)) * 60);
    }
  }

  return {
    dayPlans,
    allStops,
    totalDistanceKm,
    totalEstMinutes,
  };
}

export async function fetchOsrmRoadRoute(
  from: { lat: number; lng: number },
  to: { lat: number; lng: number },
  profile: 'driving' | 'walking' | 'cycling' = 'driving'
): Promise<OsrmRouteResult> {
  const osrmProfile = profile === 'walking' ? 'foot' : profile === 'cycling' ? 'bike' : 'driving';
  const url = `https://router.project-osrm.org/route/v1/${osrmProfile}/${from.lng},${from.lat};${to.lng},${to.lat}?overview=full&geometries=geojson&steps=true`;
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`OSRM ${res.status}`);
    const data = await res.json();
    const route = data?.routes?.[0];
    if (!route) throw new Error('No route found');
    const steps: OsrmRouteResult['steps'] = [];
    for (const leg of route.legs || []) {
      for (const step of leg.steps || []) {
        if (step.name || step.maneuver?.type) {
          steps.push({
            instruction: `${step.maneuver?.type || 'Proceed'}${step.maneuver?.modifier ? ` ${step.maneuver.modifier}` : ''}${step.name ? ` onto ${step.name}` : ''}`,
            distanceMeters: Math.round(step.distance || 0),
            durationSeconds: Math.round(step.duration || 0),
          });
        }
      }
    }
    return {
      distanceKm: Math.round((route.distance || 0) / 1000),
      durationMinutes: Math.round((route.duration || 0) / 60),
      geometry: (route.geometry?.coordinates || []) as [number, number][],
      steps: steps.slice(0, 20),
      source: 'osrm_provider',
    };
  } catch {
    const km = Math.round(calculateHaversineKm(from.lat, from.lng, to.lat, to.lng));
    const speed = profile === 'walking' ? 4.5 : profile === 'cycling' ? 15 : 48;
    return {
      distanceKm: km,
      durationMinutes: Math.max(1, Math.round((km / speed) * 60)),
      geometry: [
        [from.lng, from.lat],
        [to.lng, to.lat],
      ],
      steps: [],
      source: 'estimated',
    };
  }
}

export function buildExternalDirectionsUrl(params: {
  origin?: { lat: number; lng: number } | string;
  destination: { lat: number; lng: number } | string;
  mode?: 'driving' | 'walking' | 'cycling' | 'transit';
}): string {
  const destStr =
    typeof params.destination === 'string'
      ? encodeURIComponent(params.destination)
      : `${params.destination.lat},${params.destination.lng}`;
  const originStr = params.origin
    ? typeof params.origin === 'string'
      ? `&origin=${encodeURIComponent(params.origin)}`
      : `&origin=${params.origin.lat},${params.origin.lng}`
    : '';
  const modeStr = params.mode ? `&travelmode=${params.mode === 'cycling' ? 'bicycling' : params.mode}` : '';
  return `https://www.google.com/maps/dir/?api=1&destination=${destStr}${originStr}${modeStr}`;
}

export interface OfflineRouteCache {
  tripId: string;
  savedAt: string;
  totalDistanceKm: number;
  stopsCount: number;
  stops: Array<{ id: string; name: string; city: string; lat: number | null; lng: number | null; dayNumber?: number }>;
}

export function saveOfflineRouteCache(tripId: string, cache: OfflineRouteCache): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`nikdhara_offline_route_${tripId}`, JSON.stringify(cache));
  } catch {
    // ignore storage quota
  }
}

export function loadOfflineRouteCache(tripId?: string): OfflineRouteCache | null {
  if (typeof window === 'undefined' || !tripId) return null;
  try {
    const raw = window.localStorage.getItem(`nikdhara_offline_route_${tripId}`);
    return raw ? (JSON.parse(raw) as OfflineRouteCache) : null;
  } catch {
    return null;
  }
}
