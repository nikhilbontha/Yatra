import {
  createCustomTrip,
  db,
  getAllTrips,
  getFullTripData,
  queueOfflineChange,
} from '@/lib/db';
import { scopeStorageKey } from '@/lib/user-isolation';
import type { ItineraryDay, Place, Trip } from '@/types/trip';

export interface PublicItineraryDaySummary {
  dayNumber: number;
  title: string;
  location: string;
  notes?: string;
}

export interface PublicItinerarySnapshot {
  id: string;
  sourceTripId: string;
  authorUserId: string;
  authorUsername: string;
  title: string;
  origin: string;
  destination: string;
  totalDays: number;
  travelStyle: string;
  estimatedBudget: number;
  days: PublicItineraryDaySummary[];
  createdAt: string;
}

const PUBLIC_ITINERARIES_KEY = 'nikdhara_community_public_itineraries_v1';

export function listPublicItineraries(): PublicItinerarySnapshot[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(PUBLIC_ITINERARIES_KEY);
    return raw ? (JSON.parse(raw) as PublicItinerarySnapshot[]) : [];
  } catch {
    return [];
  }
}

export async function shareTripAsPublicItinerary(params: {
  tripId: string;
  authorUserId: string;
  authorUsername: string;
}): Promise<PublicItinerarySnapshot> {
  const full = await getFullTripData(params.tripId);
  const trip = full.trip;
  if (!trip) throw new Error('Trip not found in local database.');

  const days: PublicItineraryDaySummary[] = (full.days || [])
    .sort((a: ItineraryDay, b: ItineraryDay) => a.dayNumber - b.dayNumber)
    .map((d: ItineraryDay) => ({
      dayNumber: d.dayNumber,
      title: d.title || `Day ${d.dayNumber}`,
      location: d.location || trip.destination,
      notes: d.details || d.subtitle || undefined,
    }));

  const snapshot: PublicItinerarySnapshot = {
    id: `pub-itin-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    sourceTripId: trip.id,
    authorUserId: params.authorUserId,
    authorUsername: params.authorUsername,
    title: trip.title,
    origin: trip.origin || 'Bharat',
    destination: trip.destination || trip.title,
    totalDays: Math.max(1, days.length),
    travelStyle: trip.travelStyle || 'Pilgrimage & Heritage',
    estimatedBudget: Number(trip.totalBudget || 0),
    days,
    createdAt: new Date().toISOString(),
  };

  const prev = listPublicItineraries().filter((s) => s.sourceTripId !== trip.id);
  const next = [snapshot, ...prev].slice(0, 60);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(PUBLIC_ITINERARIES_KEY, JSON.stringify(next));
    } catch {
      // Ignore quota
    }
  }
  return snapshot;
}

export async function copyPublicItineraryToMyTrips(
  snapshot: PublicItinerarySnapshot
): Promise<Trip> {
  const start = new Date();
  start.setDate(start.getDate() + 14);
  const end = new Date(start);
  end.setDate(end.getDate() + Math.max(0, snapshot.totalDays - 1));

  const startIso = start.toISOString().slice(0, 10);
  const endIso = end.toISOString().slice(0, 10);

  const created = await createCustomTrip({
    title: `${snapshot.title} (Copy)`,
    origin: snapshot.origin,
    destination: snapshot.destination,
    startDate: startIso,
    endDate: endIso,
    totalBudget: snapshot.estimatedBudget,
    travelStyle: snapshot.travelStyle,
    notes: `Copied from @${snapshot.authorUsername}'s public NIKDHARA Community itinerary.`,
    tripSource: 'manual',
    status: 'upcoming',
  });

  // Populate day titles if itinerary days exist
  if (snapshot.days.length > 0) {
    const existingDays = await db.itineraryDays.where('tripId').equals(created.id).toArray();
    for (const srcDay of snapshot.days) {
      const target = existingDays.find((d: ItineraryDay) => d.dayNumber === srcDay.dayNumber);
      if (target) {
        await db.itineraryDays.update(target.id, {
          title: srcDay.title,
          location: srcDay.location,
          details: srcDay.notes || target.details,
        });
      }
    }
  }

  return created;
}

export async function addPlaceFromPostToTrip(params: {
  tripId: string;
  placeName: string;
  note?: string;
}): Promise<Place> {
  const cleanName = params.placeName.trim();
  if (!cleanName) throw new Error('Place name is required.');

  const now = new Date().toISOString();
  const place: Place = {
    id:
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `plc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    tripId: params.tripId,
    name: cleanName,
    city: cleanName,
    placeType: 'Other',
    needsVerification: false,
    notes: params.note || 'Added from NIKDHARA Community',
    createdAt: now,
    updatedAt: now,
  };

  await db.places.put(place);
  await queueOfflineChange('place', 'insert', place.id, place).catch(() => {});
  return place;
}

export async function getOfflineTripSummary(tripId: string) {
  return getFullTripData(tripId);
}

export async function listMyTripsForCommunity(): Promise<Trip[]> {
  return getAllTrips();
}

export function cacheOfflineItineraryReadonly(userId: string, tripId: string, data: unknown): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      scopeStorageKey(`nikdhara_offline_itin_${tripId}`, userId),
      JSON.stringify(data)
    );
  } catch {
    // Ignore
  }
}
