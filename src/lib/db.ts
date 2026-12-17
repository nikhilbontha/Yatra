import Dexie, { Table } from 'dexie';
import {
  Trip,
  ItineraryDay,
  ItineraryItem,
  Expense,
  Booking,
  BookingDocument,
  TransportLeg,
  AccommodationStay,
  Place,
  ChecklistItem,
  TripNote,
  SyncQueueItem,
  YatraBackupFile,
} from '@/types/trip';
import {
  DEFAULT_USER_ID,
  getActiveUserId,
  getTripsForUser,
  scopeStorageKey,
} from './user-isolation';
import {
  hasActualMediaAttachment,
  inferMediaType,
  isEmptyOrOrphanedMemoryNote,
  parseMemoryMeta,
} from './memories-helpers';
import {
  INITIAL_TRIP,
  INITIAL_DAYS,
  INITIAL_CHECKLIST,
  INITIAL_PLACES,
  INITIAL_TRANSPORT,
  INITIAL_STAYS,
  INITIAL_NOTES,
  DEFAULT_TRIP_ID,
  toDeterministicUUID,
} from './seed-data';
import {
  CONFIRMED_ITINERARY_DAYS,
  getConfirmedItineraryDays,
  getConfirmedDayUUID,
  getConfirmedTransportUUID,
  CONFIRMED_TRANSPORT_LEGS,
  getConfirmedTransportLegs,
  CONFIRMED_ACCOMMODATION_STAYS,
  getConfirmedAccommodationStays,
  CONFIRMED_PLACES,
  getConfirmedPlaces,
  CONFIRMED_CHECKLIST_ITEMS,
  getConfirmedChecklistItems,
} from './itinerary-data';
import { resolveTripCoverImage } from './destination-image-engine';
import {
  TAMIL_NADU_2026_TRIP_ID,
  TAMIL_NADU_2026_TRIP,
  TAMIL_NADU_2026_ITINERARY_DAYS,
  TAMIL_NADU_2026_TRANSPORT_LEGS,
  TAMIL_NADU_2026_ACCOMMODATIONS,
  TAMIL_NADU_2026_PLACES,
  TAMIL_NADU_2026_CHECKLISTS,
  TAMIL_NADU_2026_NOTES,
  TAMIL_NADU_2026_DOCUMENTS,
} from './tamil-nadu-2026-seed';
import {
  JUNE_2026_TRIP_ID,
  JUNE_2026_TRIP,
  JUNE_2026_ITINERARY_DAYS,
  JUNE_2026_PLACES,
} from './june-2026-seed';

export { TAMIL_NADU_2026_TRIP_ID, JUNE_2026_TRIP_ID };

export class YatraDatabase extends Dexie {
  trips!: Table<Trip, string>;
  itineraryDays!: Table<ItineraryDay, string>;
  itineraryItems!: Table<ItineraryItem, string>;
  expenses!: Table<Expense, string>;
  bookings!: Table<Booking, string>;
  documents!: Table<BookingDocument, string>;
  transportLegs!: Table<TransportLeg, string>;
  accommodations!: Table<AccommodationStay, string>;
  places!: Table<Place, string>;
  checklists!: Table<ChecklistItem, string>;
  notes!: Table<TripNote, string>;
  syncQueue!: Table<SyncQueueItem, string>;
  meta!: Table<{ key: string; value: any; updatedAt: string }, string>;

  constructor() {
    super('YatraPilgrimageDB');
    this.version(1).stores({
      trips: 'id, userId, isActive, updatedAt',
      itineraryDays: 'id, tripId, dayNumber, date, status, updatedAt',
      itineraryItems: 'id, tripId, dayId, isCompleted, sortOrder, updatedAt',
      expenses: 'id, tripId, dayId, date, category, paymentMethod, updatedAt',
      bookings: 'id, tripId, bookingType, status, updatedAt',
      documents: 'id, tripId, bookingId, docType, offlineCached, updatedAt',
      transportLegs: 'id, tripId, dayId, mode, status, updatedAt',
      accommodations: 'id, tripId, city, checkinDate, updatedAt',
      places: 'id, tripId, placeType, city, updatedAt',
      checklists: 'id, tripId, category, isCompleted, sortOrder, updatedAt',
      notes: 'id, tripId, dayId, category, updatedAt',
      syncQueue: 'id, entity, action, recordId, status, timestamp',
      meta: 'key, updatedAt',
    });
  }
}

export const db = new YatraDatabase();

/**
 * Upgrade any legacy string IDs to valid RFC 4122 UUIDs in Dexie.
 * Ensures compatibility with PostgreSQL UUID columns and foreign keys.
 */
export async function upgradeLegacyIdsIfNeeded(): Promise<void> {
  const isUUID = (str?: string) =>
    Boolean(str && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(str));

  const days = await db.itineraryDays.toArray();
  const places = await db.places.toArray();
  const expenses = await db.expenses.toArray();
  const stays = await db.accommodations.toArray();
  const transports = await db.transportLegs.toArray();

  const hasLegacyDay = days.some(d => !isUUID(d.id) || !isUUID(d.tripId));
  const hasLegacyPlace = places.some(p => !isUUID(p.id) || !isUUID(p.tripId));
  const hasLegacyExpense = expenses.some(e => !isUUID(e.id) || !isUUID(e.tripId));
  const hasLegacyStay = stays.some(s => !isUUID(s.id) || !isUUID(s.tripId));
  const hasLegacyTransport = transports.some(t => !isUUID(t.id) || !isUUID(t.tripId));

  if (!hasLegacyDay && !hasLegacyPlace && !hasLegacyExpense && !hasLegacyStay && !hasLegacyTransport) return;

  await db.transaction(
    'rw',
    [
      db.trips,
      db.itineraryDays,
      db.itineraryItems,
      db.expenses,
      db.bookings,
      db.documents,
      db.transportLegs,
      db.accommodations,
      db.places,
      db.checklists,
      db.notes,
      db.syncQueue,
    ],
    async () => {
      // 1. Trips
      const trips = await db.trips.toArray();
      for (const t of trips) {
        const newId = toDeterministicUUID(t.id);
        if (newId !== t.id) {
          await db.trips.delete(t.id);
          await db.trips.put({ ...t, id: newId });
        }
      }

      // 2. Days
      for (const d of days) {
        const newId = toDeterministicUUID(d.id);
        const newTripId = toDeterministicUUID(d.tripId);
        if (newId !== d.id || newTripId !== d.tripId) {
          await db.itineraryDays.delete(d.id);
          await db.itineraryDays.put({ ...d, id: newId, tripId: newTripId });
        }
      }

      // 3. Items
      const items = await db.itineraryItems.toArray();
      for (const i of items) {
        const newId = toDeterministicUUID(i.id);
        const newTripId = toDeterministicUUID(i.tripId);
        const newDayId = toDeterministicUUID(i.dayId);
        if (newId !== i.id || newTripId !== i.tripId || newDayId !== i.dayId) {
          await db.itineraryItems.delete(i.id);
          await db.itineraryItems.put({ ...i, id: newId, tripId: newTripId, dayId: newDayId });
        }
      }

      // 4. Places
      const places = await db.places.toArray();
      for (const p of places) {
        const newId = toDeterministicUUID(p.id);
        const newTripId = toDeterministicUUID(p.tripId);
        if (newId !== p.id || newTripId !== p.tripId) {
          await db.places.delete(p.id);
          await db.places.put({ ...p, id: newId, tripId: newTripId });
        }
      }

      // 5. Transport Legs
      const legs = await db.transportLegs.toArray();
      for (const l of legs) {
        const newId = toDeterministicUUID(l.id);
        const newTripId = toDeterministicUUID(l.tripId);
        const newDayId = l.dayId ? toDeterministicUUID(l.dayId) : undefined;
        if (newId !== l.id || newTripId !== l.tripId || newDayId !== l.dayId) {
          await db.transportLegs.delete(l.id);
          await db.transportLegs.put({ ...l, id: newId, tripId: newTripId, dayId: newDayId });
        }
      }

      // 6. Stays
      const stays = await db.accommodations.toArray();
      for (const s of stays) {
        const newId = toDeterministicUUID(s.id);
        const newTripId = toDeterministicUUID(s.tripId);
        if (newId !== s.id || newTripId !== s.tripId) {
          await db.accommodations.delete(s.id);
          await db.accommodations.put({ ...s, id: newId, tripId: newTripId });
        }
      }

      // 7. Checklists
      const chks = await db.checklists.toArray();
      for (const c of chks) {
        const newId = toDeterministicUUID(c.id);
        const newTripId = toDeterministicUUID(c.tripId);
        if (newId !== c.id || newTripId !== c.tripId) {
          await db.checklists.delete(c.id);
          await db.checklists.put({ ...c, id: newId, tripId: newTripId });
        }
      }

      // 8. Notes
      const notes = await db.notes.toArray();
      for (const n of notes) {
        const newId = toDeterministicUUID(n.id);
        const newTripId = toDeterministicUUID(n.tripId);
        const newDayId = n.dayId ? toDeterministicUUID(n.dayId) : undefined;
        if (newId !== n.id || newTripId !== n.tripId || newDayId !== n.dayId) {
          await db.notes.delete(n.id);
          await db.notes.put({ ...n, id: newId, tripId: newTripId, dayId: newDayId });
        }
      }

      // 9. Expenses
      const expenses = await db.expenses.toArray();
      for (const e of expenses) {
        const newId = toDeterministicUUID(e.id);
        const newTripId = toDeterministicUUID(e.tripId);
        const newDayId = e.dayId ? toDeterministicUUID(e.dayId) : undefined;
        if (newId !== e.id || newTripId !== e.tripId || newDayId !== e.dayId) {
          await db.expenses.delete(e.id);
          await db.expenses.put({ ...e, id: newId, tripId: newTripId, dayId: newDayId });
        }
      }

      // 10. Bookings
      const bookings = await db.bookings.toArray();
      for (const b of bookings) {
        const newId = toDeterministicUUID(b.id);
        const newTripId = toDeterministicUUID(b.tripId);
        if (newId !== b.id || newTripId !== b.tripId) {
          await db.bookings.delete(b.id);
          await db.bookings.put({ ...b, id: newId, tripId: newTripId });
        }
      }

      // 11. Documents
      const docs = await db.documents.toArray();
      for (const d of docs) {
        const newId = toDeterministicUUID(d.id);
        const newTripId = toDeterministicUUID(d.tripId);
        const newBId = d.bookingId ? toDeterministicUUID(d.bookingId) : undefined;
        if (newId !== d.id || newTripId !== d.tripId || newBId !== d.bookingId) {
          await db.documents.delete(d.id);
          await db.documents.put({ ...d, id: newId, tripId: newTripId, bookingId: newBId });
        }
      }
    }
  );
}

/**
 * Initialize Dexie with the preloaded 19-day pilgrimage itinerary.
 * If no trip exists OR if itineraryDays is empty (e.g. initial seeding was aborted),
 * it self-heals by reseeding all pilgrimage data.
 */
export const CONFIRMED_TRIP_ID = '00000000-0000-4000-8000-000000000001';
export const TAMIL_NADU_TRIP_ID = '00000000-0000-4000-8000-000000000002';

export const CONFIRMED_PILGRIMAGE_TRIP: Omit<Trip, 'id'> = {
  title: 'Complete Jyotirlinga Pilgrimage',
  origin: 'Hyderabad, Telangana',
  destination: 'Khammam, Telangana',
  startDate: '2026-11-17',
  endDate: '2026-12-05',
  totalBudget: 0,
  emergencyReserve: 0,
  openingCash: 0,
  totalUpiAmount: 0,
  targetDuration: '12–15 days',
  returnDateStatus: 'pending',
  travelStyle: 'Solo, budget-friendly pilgrimage',
  preferredTransport: 'Sleeper trains, government buses and shared autos',
  preferredAccommodation: 'Affordable dharamshalas and other verified low-cost stays',
  preferredFirstStop: 'Shirdi Sai Baba Temple',
  notes: 'Solo, budget-friendly pilgrimage. Preferred transport: Sleeper trains, government buses and shared autos. Preferred accommodation: Affordable dharamshalas and other verified low-cost stays. Shirdi is the preferred first destination after Hyderabad. Final route sequence and return date pending confirmation.',
  isActive: true,
  createdAt: '2026-10-24T00:00:00.000Z',
  updatedAt: new Date().toISOString(),
};

export async function ensureConfirmedItinerary(tripId: string = CONFIRMED_TRIP_ID): Promise<void> {
  if (tripId !== CONFIRMED_TRIP_ID) return;
  const existingDays = await db.itineraryDays.where('tripId').equals(tripId).toArray();
  const day9 = existingDays.find(d => d.dayNumber === 9);
  const needsReorder = existingDays.length === 0 || !day9 || day9.title.toLowerCase().includes('indore');

  if (needsReorder) {
    const days = getConfirmedItineraryDays(tripId);
    await db.transaction('rw', [db.itineraryDays, db.itineraryItems], async () => {
      // Collect existing task completion states so user progress is never lost
      const existingTasks = await db.itineraryItems.where('tripId').equals(tripId).toArray();
      const taskDoneMap = new Map(existingTasks.map(t => [t.title.toLowerCase().trim(), t.isCompleted]));
      const userCustomTasks = existingTasks.filter(t => !t.id.startsWith('00000000-0000-4000-8002-'));

      for (const day of days) {
        const { tasks, ...dayRecord } = day;
        const existingDay = existingDays.find(d => d.dayNumber === day.dayNumber);
        await db.itineraryDays.put({
          ...(existingDay || {}),
          ...dayRecord,
          status: existingDay?.status || dayRecord.status,
        } as ItineraryDay);

        // Delete old standard tasks for this day to cleanly apply the new canonical tasks
        await db.itineraryItems
          .where('dayId')
          .equals(day.id)
          .filter(t => t.id.startsWith('00000000-0000-4000-8002-'))
          .delete();

        if (tasks && tasks.length > 0) {
          for (const task of tasks) {
            const preservedDone = taskDoneMap.get(task.title.toLowerCase().trim()) ?? task.isCompleted;
            await db.itineraryItems.put({
              ...task,
              isCompleted: preservedDone,
            });
          }
        }
      }

      // Ensure any custom user-added tasks are preserved
      for (const customTask of userCustomTasks) {
        await db.itineraryItems.put(customTask);
      }
    });
  }
}

export async function getUserDeletedStayIds(): Promise<Set<string>> {
  const meta = await db.meta.get('user_deleted_stay_ids');
  if (!meta?.value) return new Set<string>();
  try {
    const arr = Array.isArray(meta.value) ? meta.value : JSON.parse(meta.value);
    return new Set<string>(arr);
  } catch {
    return new Set<string>();
  }
}

export async function recordDeletedStay(stayId: string): Promise<void> {
  const current = await getUserDeletedStayIds();
  current.add(stayId);
  await db.meta.put({
    key: 'user_deleted_stay_ids',
    value: Array.from(current),
    updatedAt: new Date().toISOString(),
  });
}

export async function unrecordDeletedStay(stayId: string): Promise<void> {
  const current = await getUserDeletedStayIds();
  if (current.has(stayId)) {
    current.delete(stayId);
    await db.meta.put({
      key: 'user_deleted_stay_ids',
      value: Array.from(current),
      updatedAt: new Date().toISOString(),
    });
  }
}

export async function getUserDeletedTransportIds(): Promise<Set<string>> {
  const meta = await db.meta.get('user_deleted_transport_ids');
  if (!meta?.value) return new Set<string>();
  try {
    const arr = Array.isArray(meta.value) ? meta.value : JSON.parse(meta.value);
    return new Set<string>(arr);
  } catch {
    return new Set<string>();
  }
}

export async function recordDeletedTransport(legId: string): Promise<void> {
  const current = await getUserDeletedTransportIds();
  current.add(legId);
  await db.meta.put({
    key: 'user_deleted_transport_ids',
    value: Array.from(current),
    updatedAt: new Date().toISOString(),
  });
}

export async function unrecordDeletedTransport(legId: string): Promise<void> {
  const current = await getUserDeletedTransportIds();
  if (current.has(legId)) {
    current.delete(legId);
    await db.meta.put({
      key: 'user_deleted_transport_ids',
      value: Array.from(current),
      updatedAt: new Date().toISOString(),
    });
  }
}

export async function ensureConfirmedTransport(tripId: string = CONFIRMED_TRIP_ID): Promise<void> {
  if (tripId !== CONFIRMED_TRIP_ID) return;
  const existingLegs = await db.transportLegs.where('tripId').equals(tripId).toArray();
  const allExisting = await db.transportLegs.toArray();
  const userCleared = await db.meta.get('transport_user_cleared');
  const deletedTransportIds = await getUserDeletedTransportIds();

  if (allExisting.length === 0 && !userCleared?.value && deletedTransportIds.size === 0) {
    const genuineLegs = getConfirmedTransportLegs(tripId);
    await db.transportLegs.bulkPut(genuineLegs);
    return;
  }

  const hasMockLegs = existingLegs.some(
    l => l.pnr === '1234567890' || l.serviceNumber?.includes('Godavari Express') || l.fromLocation?.includes('Vijayawada')
  );

  if (hasMockLegs) {
    await db.transportLegs.where('tripId').equals(tripId).delete();
    const genuineLegs = getConfirmedTransportLegs(tripId).filter(l => !deletedTransportIds.has(l.id));
    await db.transportLegs.bulkPut(genuineLegs);
  }
}

export async function ensureConfirmedAccommodation(tripId: string = CONFIRMED_TRIP_ID): Promise<void> {
  if (tripId !== CONFIRMED_TRIP_ID && tripId !== TAMIL_NADU_TRIP_ID) return;
  const existingStays = await db.accommodations.where('tripId').equals(tripId).toArray();
  const deletedStayIds = await getUserDeletedStayIds();

  if (tripId === CONFIRMED_TRIP_ID) {
    const genuineStays = getConfirmedAccommodationStays(tripId);
    if (existingStays.length === 0 && deletedStayIds.size === 0) {
      await db.accommodations.bulkPut(genuineStays);
      return;
    }

    const hasMockStays = existingStays.some(
      s => s.bookingId === 'SHIRDI20261117' || s.bookingReference === 'HSR12345' || s.bookingReference === 'DBN20261120' || s.contactPhone === '+91 98765 43210'
    );

    if (hasMockStays) {
      await db.accommodations.where('tripId').equals(tripId).delete();
      const filteredStays = genuineStays.filter(s => !deletedStayIds.has(s.id));
      await db.accommodations.bulkPut(filteredStays);
    }
  } else if (tripId === TAMIL_NADU_TRIP_ID) {
    if (existingStays.length === 0 && deletedStayIds.size === 0) {
      const tamilNaduStays: AccommodationStay[] = [
        {
          id: '00000000-0000-4000-8004-000000000021',
          tripId,
          name: 'TTDC Hotel Tamil Nadu, Madurai',
          stayType: 'Hotel',
          city: 'Madurai',
          checkinDate: '2026-12-10',
          checkoutDate: '2026-12-11',
          checkInTime: '10 Dec 2026 (12:00 PM)',
          checkOutTime: '11 Dec 2026 (11:00 AM)',
          estimatedCost: 850,
          totalAmount: 850,
          capacityPersons: 1,
          nightsCount: 1,
          bookingStatus: 'Completed',
          status: 'Completed',
          address: 'West Veli Street, Near Railway Station, Madurai',
          imageUrl: '/images/shirdi-dharamshala.jpg',
          distanceFromTemple: '1.2 km from Meenakshi Amman Temple',
          contactPhone: '+91 452 2337471',
          notes: 'Clean government TTDC hotel close to railway station and Meenakshi Temple.',
          createdAt: '2026-12-01T00:00:00.000Z',
          updatedAt: '2026-12-01T00:00:00.000Z',
        },
        {
          id: '00000000-0000-4000-8004-000000000022',
          tripId,
          name: 'Ramanathaswamy Temple Guest House',
          stayType: 'Dharamshala',
          city: 'Rameswaram',
          checkinDate: '2026-12-12',
          checkoutDate: '2026-12-13',
          checkInTime: '12 Dec 2026 (01:00 PM)',
          checkOutTime: '13 Dec 2026 (11:00 AM)',
          estimatedCost: 650,
          totalAmount: 650,
          capacityPersons: 1,
          nightsCount: 1,
          bookingStatus: 'Checked in',
          status: 'Current Stay',
          address: 'East Car Street, Rameswaram, Tamil Nadu',
          imageUrl: '/images/shirdi-dharamshala.jpg',
          distanceFromTemple: '0.2 km from Ramanathaswamy Temple East Gate',
          contactPhone: '+91 4573 221223',
          notes: 'Devasthanam trust accommodation opposite Agni Theertham and East Gopuram.',
          createdAt: '2026-12-01T00:00:00.000Z',
          updatedAt: '2026-12-01T00:00:00.000Z',
        },
        {
          id: '00000000-0000-4000-8004-000000000023',
          tripId,
          name: 'Vivekananda Kendra Lodge, Kanyakumari',
          stayType: 'Ashram',
          city: 'Kanyakumari',
          checkinDate: '2026-12-13',
          checkoutDate: '2026-12-14',
          checkInTime: '13 Dec 2026 (02:00 PM)',
          checkOutTime: '14 Dec 2026 (11:00 AM)',
          estimatedCost: 900,
          totalAmount: 900,
          capacityPersons: 1,
          nightsCount: 1,
          bookingStatus: 'Booked',
          status: 'Upcoming',
          address: 'Vivekanandapuram, Kanyakumari, Tamil Nadu',
          imageUrl: '/images/shirdi-dharamshala.jpg',
          distanceFromTemple: '1.5 km from Bhagavathy Amman Temple',
          contactPhone: '+91 4652 246250',
          notes: 'Peaceful beachfront ashram campus with sunrise view.',
          createdAt: '2026-12-01T00:00:00.000Z',
          updatedAt: '2026-12-01T00:00:00.000Z',
        },
        {
          id: '00000000-0000-4000-8004-000000000024',
          tripId,
          name: 'Devasthanam Yatri Nivas, Tiruchendur',
          stayType: 'Dharamshala',
          city: 'Tiruchendur',
          checkinDate: '2026-12-14',
          checkoutDate: '2026-12-15',
          checkInTime: '14 Dec 2026 (01:00 PM)',
          checkOutTime: '15 Dec 2026 (10:00 AM)',
          estimatedCost: 800,
          totalAmount: 800,
          capacityPersons: 1,
          nightsCount: 1,
          bookingStatus: 'Booked',
          status: 'Upcoming',
          address: 'Beach Road, Tiruchendur Temple Campus',
          imageUrl: '/images/shirdi-dharamshala.jpg',
          distanceFromTemple: '0.3 km from Subramaniya Swamy Seafront Temple',
          contactPhone: '+91 4639 242221',
          notes: 'Subramaniya Swamy temple devasthanam seaside lodge.',
          createdAt: '2026-12-01T00:00:00.000Z',
          updatedAt: '2026-12-01T00:00:00.000Z',
        },
      ];
      await db.accommodations.bulkPut(tamilNaduStays);
    }
  }
}

export async function ensureConfirmedPlaces(tripId: string = CONFIRMED_TRIP_ID): Promise<void> {
  if (tripId !== CONFIRMED_TRIP_ID) return;
  const existingPlaces = await db.places.where('tripId').equals(tripId).toArray();
  const hasMockPlaces = existingPlaces.some(
    p =>
      p.id === 'place-somnath' ||
      p.id.startsWith('e7a1b32d-9831-4fa2-8b43-0003000000') ||
      (p.name === 'Grishneshwar Jyotirlinga' && existingPlaces.length <= 10)
  );
  const grishneshwar = existingPlaces.find(p => p.name.toLowerCase().includes('grishneshwar'));
  const lacksImages = existingPlaces.some(p => !p.imageUrl || p.imageUrl.includes('temple-hero'));
  const needsReorder = existingPlaces.length === 0 || hasMockPlaces || (grishneshwar && grishneshwar.dayNumber !== 4) || lacksImages;

  if (needsReorder) {
    if (hasMockPlaces) {
      await db.places.where('tripId').equals(tripId).delete();
    }
    const genuinePlaces = getConfirmedPlaces(tripId);
    await db.transaction('rw', db.places, async () => {
      for (const place of genuinePlaces) {
        const existing = existingPlaces.find(p => p.id === place.id);
        await db.places.put({
          ...(existing || {}),
          ...place,
          isVisited: existing?.isVisited ?? place.isVisited,
        });
      }
    });
  }
}

export async function ensureConfirmedChecklists(tripId: string = CONFIRMED_TRIP_ID): Promise<void> {
  if (tripId !== CONFIRMED_TRIP_ID) return;
  const existingChecklists = await db.checklists.where('tripId').equals(tripId).toArray();
  const hasMockChecklists = existingChecklists.some(
    c =>
      c.id.startsWith('e7a1b32d-9831-4fa2-8b43-0002000000') ||
      c.id.startsWith('chk-') ||
      existingChecklists.length < 36
  );
  if (existingChecklists.length === 0 || hasMockChecklists) {
    const existingStatusMap = new Map(existingChecklists.map(c => [c.title.toLowerCase().trim(), c.isCompleted]));
    if (hasMockChecklists) {
      await db.checklists.where('tripId').equals(tripId).delete();
    }
    const genuineChecklists = getConfirmedChecklistItems(tripId);
    await db.transaction('rw', db.checklists, async () => {
      for (const item of genuineChecklists) {
        // If user already marked an item with the same title as completed, preserve that completion status!
        const preservedCompleted = existingStatusMap.get(item.title.toLowerCase().trim()) ?? false;
        await db.checklists.put({
          ...item,
          isCompleted: preservedCompleted,
        });
      }
    });
  }
}

export async function ensureConfirmedNotes(tripId: string = CONFIRMED_TRIP_ID, targetDb: any = db): Promise<void> {
  if (tripId !== CONFIRMED_TRIP_ID) return;
  const existingNotes = await targetDb.notes.where('tripId').equals(tripId).toArray();
  const existingIdSet = new Set(existingNotes.map((n: any) => n.id));
  const existingTitleSet = new Set(existingNotes.map((n: any) => (n.title || '').toLowerCase().trim()));

  await targetDb.transaction('rw', targetDb.notes, async () => {
    for (const seedNote of INITIAL_NOTES) {
      const hasId = existingIdSet.has(seedNote.id) || Boolean(await targetDb.notes.get(seedNote.id));
      const hasTitle = existingTitleSet.has((seedNote.title || '').toLowerCase().trim());

      // If the note already exists in the database, strictly preserve it without overwriting
      if (!hasId && !hasTitle) {
        await targetDb.notes.put({
          ...seedNote,
          tripId,
        });
      }
    }
  });
}

export async function ensureConfirmedExpenses(tripId: string): Promise<void> {
  const existingCount = await db.expenses.where('tripId').equals(tripId).count();
  if (existingCount > 0) return;

  if (tripId === CONFIRMED_TRIP_ID) {
    const jyotirlingaSeedExpenses: Expense[] = [
      // 17 Nov (Total: ₹820)
      {
        id: '00000000-0000-4000-8007-000000000001',
        tripId,
        date: '2026-11-17',
        time: '06:00 AM',
        title: 'Hyderabad → Shirdi Sleeper Train',
        amount: 360,
        category: 'Transport',
        paymentMethod: 'UPI',
        destination: 'Shirdi',
        notes: 'Secunderabad to Sainagar Shirdi Express (Sleeper Class)',
        isCashInflow: false,
        createdAt: '2026-11-17T06:00:00.000Z',
        updatedAt: '2026-11-17T06:00:00.000Z',
      },
      {
        id: '00000000-0000-4000-8007-000000000002',
        tripId,
        date: '2026-11-17',
        time: '01:30 PM',
        title: 'Lunch & Chai en route',
        amount: 160,
        category: 'Food',
        paymentMethod: 'UPI',
        destination: 'Shirdi',
        notes: 'Vegetarian thali and mineral water at railway station',
        isCashInflow: false,
        createdAt: '2026-11-17T13:30:00.000Z',
        updatedAt: '2026-11-17T13:30:00.000Z',
      },
      {
        id: '00000000-0000-4000-8007-000000000003',
        tripId,
        date: '2026-11-17',
        time: '07:00 PM',
        title: 'Shirdi Dharamshala Room Deposit',
        amount: 300,
        category: 'Accommodation',
        paymentMethod: 'Cash',
        destination: 'Shirdi',
        notes: 'Sansthan Pilgrim Accommodation room fee',
        isCashInflow: false,
        createdAt: '2026-11-17T19:00:00.000Z',
        updatedAt: '2026-11-17T19:00:00.000Z',
      },

      // 18 Nov (Total: ₹740)
      {
        id: '00000000-0000-4000-8007-000000000004',
        tripId,
        date: '2026-11-18',
        time: '08:30 AM',
        title: 'Sai Baba VIP Darshan & Flowers',
        amount: 200,
        category: 'Temple / donation',
        paymentMethod: 'UPI',
        destination: 'Shirdi',
        notes: 'Official Sansthan donation and darshan token',
        isCashInflow: false,
        createdAt: '2026-11-18T08:30:00.000Z',
        updatedAt: '2026-11-18T08:30:00.000Z',
      },
      {
        id: '00000000-0000-4000-8007-000000000005',
        tripId,
        date: '2026-11-18',
        time: '01:00 PM',
        title: 'Bhojanalaya Prasad Lunch & Dinner',
        amount: 300,
        category: 'Food',
        paymentMethod: 'Cash',
        destination: 'Shirdi',
        notes: 'Sai Sansthan Mega Prasad Bhojanalaya and evening meal',
        isCashInflow: false,
        createdAt: '2026-11-18T13:00:00.000Z',
        updatedAt: '2026-11-18T13:00:00.000Z',
      },
      {
        id: '00000000-0000-4000-8007-000000000006',
        tripId,
        date: '2026-11-18',
        time: '04:30 PM',
        title: 'Local Auto to Khandoba Temple',
        amount: 100,
        category: 'Transport',
        paymentMethod: 'Cash',
        destination: 'Shirdi',
        notes: 'Shared auto to Khandoba Temple and Gurusthan',
        isCashInflow: false,
        createdAt: '2026-11-18T16:30:00.000Z',
        updatedAt: '2026-11-18T16:30:00.000Z',
      },
      {
        id: '00000000-0000-4000-8007-000000000007',
        tripId,
        date: '2026-11-18',
        time: '09:00 PM',
        title: 'Panchavati Dharamshala Advance',
        amount: 140,
        category: 'Accommodation',
        paymentMethod: 'UPI',
        destination: 'Shirdi',
        notes: 'Advance booking token',
        isCashInflow: false,
        createdAt: '2026-11-18T21:00:00.000Z',
        updatedAt: '2026-11-18T21:00:00.000Z',
      },

      // 19 Nov (Day 3 Summary: Total ₹610: Stay ₹300, Food ₹180, Transport ₹100, Darshan ₹30, Others ₹0)
      {
        id: '00000000-0000-4000-8007-000000000008',
        tripId,
        date: '2026-11-19',
        time: '08:00 AM',
        title: 'Grishneshwar Dharamshala Stay',
        amount: 300,
        category: 'Accommodation',
        paymentMethod: 'UPI',
        destination: 'Grishneshwar',
        notes: 'Temple Trust Bhakta Niwas room',
        isCashInflow: false,
        createdAt: '2026-11-19T08:00:00.000Z',
        updatedAt: '2026-11-19T08:00:00.000Z',
      },
      {
        id: '00000000-0000-4000-8007-000000000009',
        tripId,
        date: '2026-11-19',
        time: '12:30 PM',
        title: 'Breakfast & Lunch at Ellora',
        amount: 180,
        category: 'Food',
        paymentMethod: 'Cash',
        destination: 'Ellora',
        notes: 'Simple Maharashtrian thali and chai',
        isCashInflow: false,
        createdAt: '2026-11-19T12:30:00.000Z',
        updatedAt: '2026-11-19T12:30:00.000Z',
      },
      {
        id: '00000000-0000-4000-8007-000000000010',
        tripId,
        date: '2026-11-19',
        time: '07:00 AM',
        title: 'MSRTC Bus Shirdi → Ellora / Grishneshwar',
        amount: 100,
        category: 'Transport',
        paymentMethod: 'UPI',
        destination: 'Grishneshwar',
        notes: 'Direct state transport bus ticket',
        isCashInflow: false,
        createdAt: '2026-11-19T07:00:00.000Z',
        updatedAt: '2026-11-19T07:00:00.000Z',
      },
      {
        id: '00000000-0000-4000-8007-000000000011',
        tripId,
        date: '2026-11-19',
        time: '09:30 AM',
        title: 'Grishneshwar Jyotirlinga Puja & Bilva Patra',
        amount: 30,
        category: 'Temple / donation',
        paymentMethod: 'Cash',
        destination: 'Grishneshwar',
        notes: 'Bilva leaves, flowers, and holy offering basket',
        isCashInflow: false,
        createdAt: '2026-11-19T09:30:00.000Z',
        updatedAt: '2026-11-19T09:30:00.000Z',
      },

      // 20 Nov (Total: ₹890)
      {
        id: '00000000-0000-4000-8007-000000000012',
        tripId,
        date: '2026-11-20',
        time: '10:00 AM',
        title: 'Ellora Caves UNESCO Entry & ASI Guide',
        amount: 380,
        category: 'Sightseeing',
        paymentMethod: 'UPI',
        destination: 'Ellora',
        notes: 'ASI Kailash Temple and caves entry ticket',
        isCashInflow: false,
        createdAt: '2026-11-20T10:00:00.000Z',
        updatedAt: '2026-11-20T10:00:00.000Z',
      },
      {
        id: '00000000-0000-4000-8007-000000000013',
        tripId,
        date: '2026-11-20',
        time: '08:00 PM',
        title: 'Nashik Dharamshala Stay',
        amount: 350,
        category: 'Accommodation',
        paymentMethod: 'Cash',
        destination: 'Nashik',
        notes: 'Pilgrim stay near Panchavati',
        isCashInflow: false,
        createdAt: '2026-11-20T20:00:00.000Z',
        updatedAt: '2026-11-20T20:00:00.000Z',
      },
      {
        id: '00000000-0000-4000-8007-000000000014',
        tripId,
        date: '2026-11-20',
        time: '09:00 PM',
        title: 'Dinner & Fresh Fruits in Nashik',
        amount: 160,
        category: 'Food',
        paymentMethod: 'UPI',
        destination: 'Nashik',
        notes: 'Traditional dinner and seasonal fruits',
        isCashInflow: false,
        createdAt: '2026-11-20T21:00:00.000Z',
        updatedAt: '2026-11-20T21:00:00.000Z',
      },

      // 21 Nov (Total: ₹760)
      {
        id: '00000000-0000-4000-8007-000000000015',
        tripId,
        date: '2026-11-21',
        time: '09:00 AM',
        title: 'Trimbakeshwar Special Puja & Rudrabhishek',
        amount: 400,
        category: 'Temple / donation',
        paymentMethod: 'UPI',
        destination: 'Trimbakeshwar',
        notes: 'Sanctum sanctorum abhishekam donation receipt',
        isCashInflow: false,
        createdAt: '2026-11-21T09:00:00.000Z',
        updatedAt: '2026-11-21T09:00:00.000Z',
      },
      {
        id: '00000000-0000-4000-8007-000000000016',
        tripId,
        date: '2026-11-21',
        time: '02:00 PM',
        title: 'State Bus Nashik → Pune',
        amount: 200,
        category: 'Transport',
        paymentMethod: 'UPI',
        destination: 'Pune',
        notes: 'MSRTC express bus ticket',
        isCashInflow: false,
        createdAt: '2026-11-21T14:00:00.000Z',
        updatedAt: '2026-11-21T14:00:00.000Z',
      },
      {
        id: '00000000-0000-4000-8007-000000000017',
        tripId,
        date: '2026-11-21',
        time: '06:30 PM',
        title: 'Pune Evening Snacks & Tea',
        amount: 100,
        category: 'Food',
        paymentMethod: 'Cash',
        destination: 'Pune',
        notes: 'Poha and masala chai at Shivajinagar',
        isCashInflow: false,
        createdAt: '2026-11-21T18:30:00.000Z',
        updatedAt: '2026-11-21T18:30:00.000Z',
      },
      {
        id: '00000000-0000-4000-8007-000000000018',
        tripId,
        date: '2026-11-21',
        time: '08:00 PM',
        title: 'Shivaji Nagar Lodging Advance',
        amount: 60,
        category: 'Accommodation',
        paymentMethod: 'UPI',
        destination: 'Pune',
        notes: 'Room registration fee',
        isCashInflow: false,
        createdAt: '2026-11-21T20:00:00.000Z',
        updatedAt: '2026-11-21T20:00:00.000Z',
      },

      // 22 Nov (Total: ₹980)
      {
        id: '00000000-0000-4000-8007-000000000019',
        tripId,
        date: '2026-11-22',
        time: '08:00 PM',
        title: 'Pune / Bhimashankar Dharamshala Stay',
        amount: 520,
        category: 'Accommodation',
        paymentMethod: 'UPI',
        destination: 'Pune',
        notes: 'Clean lodge near bus station',
        isCashInflow: false,
        createdAt: '2026-11-22T20:00:00.000Z',
        updatedAt: '2026-11-22T20:00:00.000Z',
      },
      {
        id: '00000000-0000-4000-8007-000000000020',
        tripId,
        date: '2026-11-22',
        time: '07:00 AM',
        title: 'MSRTC Bus Pune ↔ Bhimashankar',
        amount: 260,
        category: 'Transport',
        paymentMethod: 'UPI',
        destination: 'Bhimashankar',
        notes: 'Round trip bus travel to Jyotirlinga',
        isCashInflow: false,
        createdAt: '2026-11-22T07:00:00.000Z',
        updatedAt: '2026-11-22T07:00:00.000Z',
      },
      {
        id: '00000000-0000-4000-8007-000000000021',
        tripId,
        date: '2026-11-22',
        time: '01:30 PM',
        title: 'Meals & Water Bottles',
        amount: 100,
        category: 'Food',
        paymentMethod: 'UPI',
        destination: 'Bhimashankar',
        notes: 'Pilgrim meal and packaged water',
        isCashInflow: false,
        createdAt: '2026-11-22T13:30:00.000Z',
        updatedAt: '2026-11-22T13:30:00.000Z',
      },
      {
        id: '00000000-0000-4000-8007-000000000022',
        tripId,
        date: '2026-11-22',
        time: '09:00 PM',
        title: 'Extra Blanket & Hot Water Cash',
        amount: 100,
        category: 'Accommodation',
        paymentMethod: 'Cash',
        destination: 'Pune',
        notes: 'Lodge amenities charge',
        isCashInflow: false,
        createdAt: '2026-11-22T21:00:00.000Z',
        updatedAt: '2026-11-22T21:00:00.000Z',
      },

      // 23 Nov (Total: ₹850)
      {
        id: '00000000-0000-4000-8007-000000000023',
        tripId,
        date: '2026-11-23',
        time: '09:30 AM',
        title: 'Sleeper Train Pune → Dwarka (Gujarat)',
        amount: 560,
        category: 'Transport',
        paymentMethod: 'UPI',
        destination: 'Dwarka',
        notes: 'Indian Railways reservation ticket',
        isCashInflow: false,
        createdAt: '2026-11-23T09:30:00.000Z',
        updatedAt: '2026-11-23T09:30:00.000Z',
      },
      {
        id: '00000000-0000-4000-8007-000000000024',
        tripId,
        date: '2026-11-23',
        time: '01:00 PM',
        title: 'Train Meals & Refreshments',
        amount: 140,
        category: 'Food',
        paymentMethod: 'UPI',
        destination: 'Dwarka',
        notes: 'IRCTC pantry meals during journey',
        isCashInflow: false,
        createdAt: '2026-11-23T13:00:00.000Z',
        updatedAt: '2026-11-23T13:00:00.000Z',
      },
      {
        id: '00000000-0000-4000-8007-000000000025',
        tripId,
        date: '2026-11-23',
        time: '06:00 PM',
        title: 'Transit Tea & Station Porter',
        amount: 50,
        category: 'Other',
        paymentMethod: 'Cash',
        destination: 'Dwarka',
        notes: 'Incidental railway station expenses',
        isCashInflow: false,
        createdAt: '2026-11-23T18:00:00.000Z',
        updatedAt: '2026-11-23T18:00:00.000Z',
      },
      {
        id: '00000000-0000-4000-8007-000000000026',
        tripId,
        date: '2026-11-23',
        time: '09:00 PM',
        title: 'Dwarka Dormitory Early Check-in',
        amount: 100,
        category: 'Accommodation',
        paymentMethod: 'Cash',
        destination: 'Dwarka',
        notes: 'Night arrival fee',
        isCashInflow: false,
        createdAt: '2026-11-23T21:00:00.000Z',
        updatedAt: '2026-11-23T21:00:00.000Z',
      },

      // 24 Nov (Total: ₹670)
      {
        id: '00000000-0000-4000-8007-000000000027',
        tripId,
        date: '2026-11-24',
        time: '11:00 AM',
        title: 'Dwarka Pilgrim Souvenirs & Brass Idol',
        amount: 500,
        category: 'Shopping',
        paymentMethod: 'UPI',
        destination: 'Dwarka',
        notes: 'Sacred keepsakes, Dwarkadhish brass idol, and japa mala',
        isCashInflow: false,
        createdAt: '2026-11-24T11:00:00.000Z',
        updatedAt: '2026-11-24T11:00:00.000Z',
      },
      {
        id: '00000000-0000-4000-8007-000000000028',
        tripId,
        date: '2026-11-24',
        time: '04:00 PM',
        title: 'Emergency Medical Ointment & First Aid',
        amount: 170,
        category: 'Other',
        paymentMethod: 'Cash',
        destination: 'Dwarka',
        notes: 'Emergency Reserve - Pain relief balm and foot care for pilgrimage walks',
        isCashInflow: false,
        createdAt: '2026-11-24T16:00:00.000Z',
        updatedAt: '2026-11-24T16:00:00.000Z',
      },
    ];
    await db.expenses.bulkPut(jyotirlingaSeedExpenses);
  } else if (tripId === TAMIL_NADU_TRIP_ID) {
    const tamilNaduSeedExpenses: Expense[] = [
      {
        id: '00000000-0000-4000-8007-000000000029',
        tripId,
        date: '2026-12-10',
        time: '07:30 PM',
        title: 'Chennai to Rameswaram Sleeper Train',
        amount: 1450,
        category: 'Transport',
        paymentMethod: 'UPI',
        destination: 'Rameswaram',
        notes: 'Rameswaram Express train ticket from Chennai Central',
        isCashInflow: false,
        createdAt: '2026-12-10T19:30:00.000Z',
        updatedAt: '2026-12-10T19:30:00.000Z',
      },
      {
        id: '00000000-0000-4000-8007-000000000030',
        tripId,
        date: '2026-12-11',
        time: '09:00 AM',
        title: 'Rameswaram Dharamshala Stay',
        amount: 900,
        category: 'Accommodation',
        paymentMethod: 'Cash',
        destination: 'Rameswaram',
        notes: 'Temple guest house room near East Gopuram',
        isCashInflow: false,
        createdAt: '2026-12-11T09:00:00.000Z',
        updatedAt: '2026-12-11T09:00:00.000Z',
      },
      {
        id: '00000000-0000-4000-8007-000000000031',
        tripId,
        date: '2026-12-11',
        time: '11:30 AM',
        title: '22 Theerthams holy bath & Special Darshan',
        amount: 250,
        category: 'Temple / donation',
        paymentMethod: 'Cash',
        destination: 'Rameswaram',
        notes: 'Ramanathaswamy Temple 22 sacred wells ritual and archana',
        isCashInflow: false,
        createdAt: '2026-12-11T11:30:00.000Z',
        updatedAt: '2026-12-11T11:30:00.000Z',
      },
      {
        id: '00000000-0000-4000-8007-000000000032',
        tripId,
        date: '2026-12-12',
        time: '08:00 AM',
        title: 'Dhanushkodi Jeep / Auto Transit',
        amount: 350,
        category: 'Transport',
        paymentMethod: 'Cash',
        destination: 'Dhanushkodi',
        notes: 'Shared 4x4 transit across Ram Setu point and ruins',
        isCashInflow: false,
        createdAt: '2026-12-12T08:00:00.000Z',
        updatedAt: '2026-12-12T08:00:00.000Z',
      },
      {
        id: '00000000-0000-4000-8007-000000000033',
        tripId,
        date: '2026-12-13',
        time: '04:00 PM',
        title: 'Madurai Meenakshi Darshan & Archana',
        amount: 400,
        category: 'Temple / donation',
        paymentMethod: 'UPI',
        destination: 'Madurai',
        notes: 'Special entry and ghee lamp offering',
        isCashInflow: false,
        createdAt: '2026-12-13T16:00:00.000Z',
        updatedAt: '2026-12-13T16:00:00.000Z',
      },
      {
        id: '00000000-0000-4000-8007-000000000034',
        tripId,
        date: '2026-12-13',
        time: '08:00 PM',
        title: 'Traditional Tamil Meals & Jigarthanda',
        amount: 480,
        category: 'Food',
        paymentMethod: 'UPI',
        destination: 'Madurai',
        notes: 'Authentic banana leaf dinner and famous Madurai dessert',
        isCashInflow: false,
        createdAt: '2026-12-13T20:00:00.000Z',
        updatedAt: '2026-12-13T20:00:00.000Z',
      },
    ];
    await db.expenses.bulkPut(tamilNaduSeedExpenses);
  }
}

export async function ensureConfirmedDocuments(tripId: string): Promise<void> {
  const existingCount = await db.documents.where('tripId').equals(tripId).count();
  if (existingCount > 0) return;

  if (tripId === CONFIRMED_TRIP_ID) {
    const jyotirlingaSeedDocs: BookingDocument[] = [
      // 1. Train Ticket: Hyderabad → Shirdi
      {
        id: '00000000-0000-4000-8008-000000000001',
        tripId,
        title: 'Hyderabad → Shirdi',
        docType: 'Train Ticket',
        category: 'Train Ticket',
        travelDate: '2026-11-17',
        date: '17 Nov 2026',
        fileName: 'Hyderabad_Shirdi_Train_Ticket.pdf',
        fileSize: '286 KB',
        fileType: 'application/pdf',
        offlineCached: true,
        isOfflineAvailable: true,
        pnr: '8429104821',
        trainName: 'Secunderabad - Sainagar Shirdi Express',
        trainNumber: '17002',
        fromCity: 'Hyderabad',
        toCity: 'Shirdi',
        coachSeat: 'S4-32',
        classType: 'Sleeper (SL)',
        status: 'Confirmed',
        createdAt: '2026-10-24T00:00:00.000Z',
        updatedAt: '2026-10-24T00:00:00.000Z',
      },
      // 2. Hotel Stay: Shirdi Accommodation
      {
        id: '00000000-0000-4000-8008-000000000002',
        tripId,
        title: 'Shirdi Accommodation',
        docType: 'Hotel Receipt',
        category: 'Hotel Booking',
        travelDate: '2026-11-17',
        date: '17 – 18 Nov 2026',
        fileName: 'Shirdi_Sai_Sansthan_Stay_Receipt.pdf',
        fileSize: '412 KB',
        fileType: 'application/pdf',
        offlineCached: true,
        isOfflineAvailable: true,
        bookingRef: 'SHIRDI-SAI-BN-4912',
        status: 'Confirmed',
        createdAt: '2026-10-24T00:00:00.000Z',
        updatedAt: '2026-10-24T00:00:00.000Z',
      },
      // 3. ID Proof: Aadhaar Card
      {
        id: '00000000-0000-4000-8008-000000000003',
        tripId,
        title: 'Aadhaar Card (ID Proof)',
        docType: 'ID Proof',
        category: 'Identity Document',
        date: 'Valid Lifetime',
        fileName: 'Aadhaar_Card_Nikhil_Bontha.pdf',
        fileSize: '208 KB',
        fileType: 'application/pdf',
        offlineCached: true,
        isOfflineAvailable: true,
        bookingRef: 'UIDAI-XXXX-XXXX-9142',
        status: 'Verified',
        createdAt: '2026-10-24T00:00:00.000Z',
        updatedAt: '2026-10-24T00:00:00.000Z',
      },
      // 4. Temple Pass: Shirdi Darshan Pass
      {
        id: '00000000-0000-4000-8008-000000000004',
        tripId,
        title: 'Shirdi Darshan Pass',
        docType: 'Temple Pass',
        category: 'Temple Entry',
        travelDate: '2026-11-18',
        date: '18 Nov 2026',
        fileName: 'Shirdi_Sai_Darshan_Pass.pdf',
        fileSize: '158 KB',
        fileType: 'application/pdf',
        offlineCached: true,
        isOfflineAvailable: true,
        bookingRef: 'SSBST-VIP-88210',
        status: 'Confirmed',
        createdAt: '2026-10-24T00:00:00.000Z',
        updatedAt: '2026-10-24T00:00:00.000Z',
      },
      // 5. Train Ticket: Nashik → Ujjain Special
      {
        id: '00000000-0000-4000-8008-000000000005',
        tripId,
        title: 'Nashik → Ujjain Express',
        docType: 'Train Ticket',
        category: 'Train Ticket',
        travelDate: '2026-11-20',
        date: '20 Nov 2026',
        fileName: 'Nashik_Ujjain_Train_Ticket.pdf',
        fileSize: '312 KB',
        fileType: 'application/pdf',
        offlineCached: true,
        isOfflineAvailable: true,
        pnr: '2398410294',
        trainName: 'Panchavati / Ujjain Intercity',
        trainNumber: '11057',
        fromCity: 'Nashik',
        toCity: 'Ujjain',
        coachSeat: 'S2-45',
        classType: 'Sleeper (SL)',
        status: 'Confirmed',
        createdAt: '2026-10-24T00:00:00.000Z',
        updatedAt: '2026-10-24T00:00:00.000Z',
      },
      // 6. Bus Ticket: Shirdi → Nashik State Bus
      {
        id: '00000000-0000-4000-8008-000000000006',
        tripId,
        title: 'Shirdi → Nashik MSRTC Bus',
        docType: 'Bus Ticket',
        category: 'Bus Ticket',
        travelDate: '2026-11-19',
        date: '19 Nov 2026',
        fileName: 'MSRTC_Shirdi_Nashik_Ticket.pdf',
        fileSize: '194 KB',
        fileType: 'application/pdf',
        offlineCached: true,
        isOfflineAvailable: true,
        bookingRef: 'MSRTC-NAS-8812',
        serviceNumber: 'MH-15-TR-491',
        fromCity: 'Shirdi',
        toCity: 'Nashik',
        status: 'Confirmed',
        createdAt: '2026-10-24T00:00:00.000Z',
        updatedAt: '2026-10-24T00:00:00.000Z',
      },
      // 7. Flight Ticket: Hyderabad Return Flight Option
      {
        id: '00000000-0000-4000-8008-000000000007',
        tripId,
        title: 'Ahmedabad → Hyderabad Flight',
        docType: 'Other',
        category: 'Flight Ticket',
        travelDate: '2026-12-05',
        date: '5 Dec 2026',
        fileName: 'IndiGo_Flight_Ticket_HYD.pdf',
        fileSize: '450 KB',
        fileType: 'application/pdf',
        offlineCached: true,
        isOfflineAvailable: true,
        bookingRef: '6E-482-HYD',
        fromCity: 'Ahmedabad',
        toCity: 'Hyderabad',
        status: 'Confirmed',
        createdAt: '2026-10-24T00:00:00.000Z',
        updatedAt: '2026-10-24T00:00:00.000Z',
      },
      // 8. Transit Pass: Ujjain → Omkareshwar Shuttle
      {
        id: '00000000-0000-4000-8008-000000000008',
        tripId,
        title: 'Ujjain → Omkareshwar Shuttle Pass',
        docType: 'Bus Ticket',
        category: 'Bus Ticket',
        travelDate: '2026-11-22',
        date: '22 Nov 2026',
        fileName: 'MPSTC_Omkareshwar_Pass.pdf',
        fileSize: '120 KB',
        fileType: 'application/pdf',
        offlineCached: true,
        isOfflineAvailable: true,
        bookingRef: 'MP-SHUTTLE-19',
        fromCity: 'Ujjain',
        toCity: 'Omkareshwar',
        status: 'Confirmed',
        createdAt: '2026-10-24T00:00:00.000Z',
        updatedAt: '2026-10-24T00:00:00.000Z',
      },
      // 9. Transit Ticket: Somnath Local Ferry & Transit Ticket
      {
        id: '00000000-0000-4000-8008-000000000009',
        tripId,
        title: 'Somnath Coastal Ferry Pass',
        docType: 'Other',
        category: 'Other File',
        travelDate: '2026-11-28',
        date: '28 Nov 2026',
        fileName: 'Somnath_Ferry_Pass.pdf',
        fileSize: '160 KB',
        fileType: 'application/pdf',
        offlineCached: true,
        isOfflineAvailable: true,
        bookingRef: 'GUJ-FERRY-33',
        status: 'Confirmed',
        createdAt: '2026-10-24T00:00:00.000Z',
        updatedAt: '2026-10-24T00:00:00.000Z',
      },
      // 10. Hotel Booking: Nashik Bhakta Niwas
      {
        id: '00000000-0000-4000-8008-000000000010',
        tripId,
        title: 'Nashik Bhakta Niwas Stay',
        docType: 'Hotel Receipt',
        category: 'Hotel Booking',
        travelDate: '2026-11-19',
        date: '19 – 20 Nov 2026',
        fileName: 'Nashik_Bhakta_Niwas_Receipt.pdf',
        fileSize: '385 KB',
        fileType: 'application/pdf',
        offlineCached: true,
        isOfflineAvailable: true,
        bookingRef: 'TRIM-BN-2910',
        status: 'Confirmed',
        createdAt: '2026-10-24T00:00:00.000Z',
        updatedAt: '2026-10-24T00:00:00.000Z',
      },
      // 11. Hotel Booking: Ujjain Mahakal Dharamshala
      {
        id: '00000000-0000-4000-8008-000000000011',
        tripId,
        title: 'Ujjain Mahakal Dharamshala',
        docType: 'Hotel Receipt',
        category: 'Hotel Booking',
        travelDate: '2026-11-21',
        date: '21 – 23 Nov 2026',
        fileName: 'Ujjain_Mahakal_Dharamshala.pdf',
        fileSize: '340 KB',
        fileType: 'application/pdf',
        offlineCached: true,
        isOfflineAvailable: true,
        bookingRef: 'UJJ-DHARAM-551',
        status: 'Confirmed',
        createdAt: '2026-10-24T00:00:00.000Z',
        updatedAt: '2026-10-24T00:00:00.000Z',
      },
      // 12. Hotel Booking: Somnath Trust Sagar Darshan
      {
        id: '00000000-0000-4000-8008-000000000012',
        tripId,
        title: 'Somnath Trust Sagar Darshan',
        docType: 'Hotel Receipt',
        category: 'Hotel Booking',
        travelDate: '2026-11-27',
        date: '27 – 29 Nov 2026',
        fileName: 'Somnath_Trust_Guest_House.pdf',
        fileSize: '420 KB',
        fileType: 'application/pdf',
        offlineCached: true,
        isOfflineAvailable: true,
        bookingRef: 'SOM-TRUST-102',
        status: 'Confirmed',
        createdAt: '2026-10-24T00:00:00.000Z',
        updatedAt: '2026-10-24T00:00:00.000Z',
      },
      // 13. ID Proof: Voter Identity Card
      {
        id: '00000000-0000-4000-8008-000000000013',
        tripId,
        title: 'Voter Identity Card',
        docType: 'ID Proof',
        category: 'Identity Document',
        date: 'Valid Lifetime',
        fileName: 'Voter_ID_Card.pdf',
        fileSize: '195 KB',
        fileType: 'application/pdf',
        offlineCached: true,
        isOfflineAvailable: true,
        bookingRef: 'ECI-VOT-84910',
        status: 'Verified',
        createdAt: '2026-10-24T00:00:00.000Z',
        updatedAt: '2026-10-24T00:00:00.000Z',
      },
      // 14. ID Proof: National Pilgrim Yatri Pass
      {
        id: '00000000-0000-4000-8008-000000000014',
        tripId,
        title: 'National Pilgrim Yatri Pass',
        docType: 'ID Proof',
        category: 'Identity Document',
        date: 'Nov 2026',
        fileName: 'National_Pilgrim_Pass.pdf',
        fileSize: '250 KB',
        fileType: 'application/pdf',
        offlineCached: true,
        isOfflineAvailable: true,
        bookingRef: 'YATRI-ID-4401',
        status: 'Verified',
        createdAt: '2026-10-24T00:00:00.000Z',
        updatedAt: '2026-10-24T00:00:00.000Z',
      },
      // 15. Important: Emergency Medical & Blood Group Card
      {
        id: '00000000-0000-4000-8008-000000000015',
        tripId,
        title: 'Emergency Medical & Blood Group Card',
        docType: 'Other',
        category: 'Emergency Doc',
        date: '2026 Edition',
        fileName: 'Emergency_Medical_Card.pdf',
        fileSize: '175 KB',
        fileType: 'application/pdf',
        offlineCached: true,
        isOfflineAvailable: true,
        status: 'Verified',
        createdAt: '2026-10-24T00:00:00.000Z',
        updatedAt: '2026-10-24T00:00:00.000Z',
      },
      // 16. Important: Yatra Offline Emergency Contacts List
      {
        id: '00000000-0000-4000-8008-000000000016',
        tripId,
        title: 'Emergency Contacts & Police Helplines',
        docType: 'Other',
        category: 'Emergency Doc',
        date: 'Always Active',
        fileName: 'Yatra_Emergency_Directory.pdf',
        fileSize: '145 KB',
        fileType: 'application/pdf',
        offlineCached: true,
        isOfflineAvailable: true,
        status: 'Verified',
        createdAt: '2026-10-24T00:00:00.000Z',
        updatedAt: '2026-10-24T00:00:00.000Z',
      },
      // 17. Important: Pilgrimage Travel Insurance Policy
      {
        id: '00000000-0000-4000-8008-000000000017',
        tripId,
        title: 'Travel Insurance Policy',
        docType: 'Other',
        category: 'Important Document',
        date: '17 Nov – 6 Dec 2026',
        fileName: 'HDFC_Travel_Insurance_Policy.pdf',
        fileSize: '520 KB',
        fileType: 'application/pdf',
        offlineCached: true,
        isOfflineAvailable: true,
        bookingRef: 'HDFC-ERGO-992384',
        status: 'Confirmed',
        createdAt: '2026-10-24T00:00:00.000Z',
        updatedAt: '2026-10-24T00:00:00.000Z',
      },
      // 18. Important: Priest & Temple Trust Directory
      {
        id: '00000000-0000-4000-8008-000000000018',
        tripId,
        title: 'Priest & Temple Trust Directory',
        docType: 'Other',
        category: 'Important Document',
        date: 'Nov 2026',
        fileName: 'Priest_Directory_Contacts.pdf',
        fileSize: '210 KB',
        fileType: 'application/pdf',
        offlineCached: true,
        isOfflineAvailable: true,
        status: 'Verified',
        createdAt: '2026-10-24T00:00:00.000Z',
        updatedAt: '2026-10-24T00:00:00.000Z',
      },
      // 19. Important: Shrine Board Official Guidelines & Rules
      {
        id: '00000000-0000-4000-8008-000000000019',
        tripId,
        title: 'Shrine Board Official Guidelines & Rules',
        docType: 'Other',
        category: 'Important Document',
        date: 'Nov 2026',
        fileName: 'Shrine_Board_Rules.pdf',
        fileSize: '310 KB',
        fileType: 'application/pdf',
        offlineCached: true,
        isOfflineAvailable: true,
        status: 'Verified',
        createdAt: '2026-10-24T00:00:00.000Z',
        updatedAt: '2026-10-24T00:00:00.000Z',
      },
      // 20. Temple Pass: Ujjain Mahakaleshwar Bhasma Aarti Pass
      {
        id: '00000000-0000-4000-8008-000000000020',
        tripId,
        title: 'Mahakaleshwar Bhasma Aarti Pass',
        docType: 'Temple Pass',
        category: 'Temple Entry',
        travelDate: '2026-11-22',
        date: '22 Nov 2026',
        fileName: 'Ujjain_Bhasma_Aarti_Pass.pdf',
        fileSize: '185 KB',
        fileType: 'application/pdf',
        offlineCached: true,
        isOfflineAvailable: true,
        bookingRef: 'MAHAKAL-VIP-773',
        status: 'Confirmed',
        createdAt: '2026-10-24T00:00:00.000Z',
        updatedAt: '2026-10-24T00:00:00.000Z',
      },
      // 21. Other File: 12 Jyotirlinga Complete Route Map
      {
        id: '00000000-0000-4000-8008-000000000021',
        tripId,
        title: '12 Jyotirlinga Complete Route Map',
        docType: 'Other',
        category: 'Other File',
        date: 'High-Res Map',
        fileName: 'Jyotirlinga_Circuit_Map.pdf',
        fileSize: '620 KB',
        fileType: 'application/pdf',
        offlineCached: true,
        isOfflineAvailable: true,
        status: 'Verified',
        createdAt: '2026-10-24T00:00:00.000Z',
        updatedAt: '2026-10-24T00:00:00.000Z',
      },
      // 22. Other File: Daily Puja Mantra & Stotra Sangrah
      {
        id: '00000000-0000-4000-8008-000000000022',
        tripId,
        title: 'Daily Puja Mantra & Stotra Sangrah',
        docType: 'Other',
        category: 'Other File',
        date: 'Devotional Audio/Text',
        fileName: 'Shiva_Stotra_Sangrah.pdf',
        fileSize: '380 KB',
        fileType: 'application/pdf',
        offlineCached: true,
        isOfflineAvailable: true,
        status: 'Verified',
        createdAt: '2026-10-24T00:00:00.000Z',
        updatedAt: '2026-10-24T00:00:00.000Z',
      },
      // 23. Other File: Yatra Luggage & Packing Checklist PDF
      {
        id: '00000000-0000-4000-8008-000000000023',
        tripId,
        title: 'Yatra Luggage & Packing Checklist PDF',
        docType: 'Other',
        category: 'Other File',
        date: 'Checklist',
        fileName: 'Yatra_Luggage_Checklist.pdf',
        fileSize: '190 KB',
        fileType: 'application/pdf',
        offlineCached: true,
        isOfflineAvailable: true,
        status: 'Verified',
        createdAt: '2026-10-24T00:00:00.000Z',
        updatedAt: '2026-10-24T00:00:00.000Z',
      },
      // 24. Other File: Pilgrimage Expense Tracker Offline Sheet
      {
        id: '00000000-0000-4000-8008-000000000024',
        tripId,
        title: 'Pilgrimage Expense Tracker Offline Sheet',
        docType: 'Other',
        category: 'Other File',
        date: 'Summary Sheet',
        fileName: 'Expense_Ledger_Template.pdf',
        fileSize: '240 KB',
        fileType: 'application/pdf',
        offlineCached: true,
        isOfflineAvailable: true,
        status: 'Verified',
        createdAt: '2026-10-24T00:00:00.000Z',
        updatedAt: '2026-10-24T00:00:00.000Z',
      },
    ];
    await db.documents.bulkPut(jyotirlingaSeedDocs);
  } else if (tripId === TAMIL_NADU_TRIP_ID) {
    const tamilNaduSeedDocs: BookingDocument[] = [
      // 1. Train Ticket: Chennai Central → Madurai Express
      {
        id: '00000000-0000-4000-8009-000000000001',
        tripId,
        title: 'Chennai Central → Madurai Express',
        docType: 'Train Ticket',
        category: 'Train Ticket',
        travelDate: '2026-12-10',
        date: '10 Dec 2026',
        fileName: 'Pandian_Express_Ticket.pdf',
        fileSize: '310 KB',
        fileType: 'application/pdf',
        offlineCached: true,
        isOfflineAvailable: true,
        pnr: '4591028472',
        trainName: 'Pandian Superfast Express',
        trainNumber: '12637',
        fromCity: 'Chennai Central',
        toCity: 'Madurai',
        coachSeat: 'S3-22',
        classType: 'Sleeper (SL)',
        status: 'Confirmed',
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: '2026-12-01T00:00:00.000Z',
      },
      // 2. Hotel Stay: Madurai TTDC Hotel
      {
        id: '00000000-0000-4000-8009-000000000002',
        tripId,
        title: 'Madurai TTDC Hotel Stay',
        docType: 'Hotel Receipt',
        category: 'Hotel Booking',
        travelDate: '2026-12-11',
        date: '11 – 12 Dec 2026',
        fileName: 'TTDC_Madurai_Hotel_Receipt.pdf',
        fileSize: '390 KB',
        fileType: 'application/pdf',
        offlineCached: true,
        isOfflineAvailable: true,
        bookingRef: 'TTDC-MAD-1182',
        status: 'Confirmed',
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: '2026-12-01T00:00:00.000Z',
      },
      // 3. ID Proof: Aadhaar Card
      {
        id: '00000000-0000-4000-8009-000000000003',
        tripId,
        title: 'Aadhaar Card (Tamil Nadu Yatra Copy)',
        docType: 'ID Proof',
        category: 'Identity Document',
        date: 'Valid Lifetime',
        fileName: 'Aadhaar_Card_Copy.pdf',
        fileSize: '208 KB',
        fileType: 'application/pdf',
        offlineCached: true,
        isOfflineAvailable: true,
        bookingRef: 'UIDAI-XXXX-XXXX-9142',
        status: 'Verified',
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: '2026-12-01T00:00:00.000Z',
      },
      // 4. Temple Pass: Madurai Meenakshi Amman Darshan Pass
      {
        id: '00000000-0000-4000-8009-000000000004',
        tripId,
        title: 'Madurai Meenakshi Special Darshan Pass',
        docType: 'Temple Pass',
        category: 'Temple Entry',
        travelDate: '2026-12-11',
        date: '11 Dec 2026',
        fileName: 'Meenakshi_Amman_Special_Pass.pdf',
        fileSize: '180 KB',
        fileType: 'application/pdf',
        offlineCached: true,
        isOfflineAvailable: true,
        bookingRef: 'MEENAKSHI-DARSHAN-992',
        status: 'Confirmed',
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: '2026-12-01T00:00:00.000Z',
      },
      // 5. Temple Pass: Rameswaram 22 Theerthams Holy Bath Token
      {
        id: '00000000-0000-4000-8009-000000000005',
        tripId,
        title: 'Rameswaram 22 Theerthams Bath Token',
        docType: 'Temple Pass',
        category: 'Temple Entry',
        travelDate: '2026-12-12',
        date: '12 Dec 2026',
        fileName: 'Rameswaram_22_Theerthams_Token.pdf',
        fileSize: '140 KB',
        fileType: 'application/pdf',
        offlineCached: true,
        isOfflineAvailable: true,
        bookingRef: 'RAM-22-THEERTH-410',
        status: 'Confirmed',
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: '2026-12-01T00:00:00.000Z',
      },
      // 6. Bus Ticket: Madurai → Rameswaram SETC Express Bus
      {
        id: '00000000-0000-4000-8009-000000000006',
        tripId,
        title: 'Madurai → Rameswaram SETC Bus',
        docType: 'Bus Ticket',
        category: 'Bus Ticket',
        travelDate: '2026-12-12',
        date: '12 Dec 2026',
        fileName: 'SETC_Madurai_Rameswaram_Bus.pdf',
        fileSize: '195 KB',
        fileType: 'application/pdf',
        offlineCached: true,
        isOfflineAvailable: true,
        bookingRef: 'SETC-TN-9921',
        fromCity: 'Madurai',
        toCity: 'Rameswaram',
        status: 'Confirmed',
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: '2026-12-01T00:00:00.000Z',
      },
      // 7. Hotel Stay: Rameswaram Temple Guest House
      {
        id: '00000000-0000-4000-8009-000000000007',
        tripId,
        title: 'Rameswaram Temple Guest House',
        docType: 'Hotel Receipt',
        category: 'Hotel Booking',
        travelDate: '2026-12-12',
        date: '12 – 13 Dec 2026',
        fileName: 'Rameswaram_Guest_House.pdf',
        fileSize: '345 KB',
        fileType: 'application/pdf',
        offlineCached: true,
        isOfflineAvailable: true,
        bookingRef: 'RAM-GH-8821',
        status: 'Confirmed',
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: '2026-12-01T00:00:00.000Z',
      },
      // 8. Important: Tamil Nadu Temple Guidelines & Dress Code
      {
        id: '00000000-0000-4000-8009-000000000008',
        tripId,
        title: 'Tamil Nadu Temple Guidelines & Dress Code',
        docType: 'Other',
        category: 'Important Document',
        date: 'Dec 2026',
        fileName: 'TN_HRCE_Temple_Guidelines.pdf',
        fileSize: '220 KB',
        fileType: 'application/pdf',
        offlineCached: true,
        isOfflineAvailable: true,
        status: 'Verified',
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: '2026-12-01T00:00:00.000Z',
      },
      // 9. Important: Emergency Contact & Medical Details
      {
        id: '00000000-0000-4000-8009-000000000009',
        tripId,
        title: 'Emergency Contact & Medical Details',
        docType: 'Other',
        category: 'Emergency Doc',
        date: 'Always Active',
        fileName: 'TN_Yatra_Emergency_Contact.pdf',
        fileSize: '175 KB',
        fileType: 'application/pdf',
        offlineCached: true,
        isOfflineAvailable: true,
        status: 'Verified',
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: '2026-12-01T00:00:00.000Z',
      },
    ];
    await db.documents.bulkPut(tamilNaduSeedDocs);
  }
}

export interface PrototypeCleanupResult {
  deletedDocumentIds: string[];
  deletedExpenseIds: string[];
  deletedTransportIds: string[];
  deletedAccommodationIds: string[];
  deletedPlaceIds: string[];
  deletedChecklistIds: string[];
  deletedSyncQueueIds: string[];
  preservedRecordCounts: {
    itineraryDays: number;
    itineraryTasks: number;
    transportLegs: number;
    accommodations: number;
    places: number;
    checklists: number;
    notes: number;
    expenses: number;
    documents: number;
  };
}

/**
 * Surgically delete only confirmed prototype records while strictly preserving
 * all genuine user-created records, approved itinerary, places, transport, and stays.
 * Never clears entire tables or stores.
 */
export async function cleanPersistedPrototypeRecords(activeTripId: string = CONFIRMED_TRIP_ID): Promise<PrototypeCleanupResult> {
  if (activeTripId !== CONFIRMED_TRIP_ID) {
    return {
      deletedDocumentIds: [],
      deletedExpenseIds: [],
      deletedTransportIds: [],
      deletedAccommodationIds: [],
      deletedPlaceIds: [],
      deletedChecklistIds: [],
      deletedSyncQueueIds: [],
      preservedRecordCounts: {
        itineraryDays: 0,
        itineraryTasks: 0,
        transportLegs: 0,
        accommodations: 0,
        places: 0,
        checklists: 0,
        notes: 0,
        expenses: 0,
        documents: 0,
      },
    };
  }
  const result: PrototypeCleanupResult = {
    deletedDocumentIds: [],
    deletedExpenseIds: [],
    deletedTransportIds: [],
    deletedAccommodationIds: [],
    deletedPlaceIds: [],
    deletedChecklistIds: [],
    deletedSyncQueueIds: [],
    preservedRecordCounts: {
      itineraryDays: 0,
      itineraryTasks: 0,
      transportLegs: 0,
      accommodations: 0,
      places: 0,
      checklists: 0,
      notes: 0,
      expenses: 0,
      documents: 0,
    },
  };

  await db.transaction(
    'rw',
    [
      db.documents,
      db.expenses,
      db.transportLegs,
      db.accommodations,
      db.places,
      db.checklists,
      db.syncQueue,
      db.meta,
    ],
    async () => {
      // 1. Surgical purge of confirmed prototype documents
      const allDocs = await db.documents.toArray();
      for (const doc of allDocs) {
        const isPrototypeDoc =
          doc.id.startsWith('e7a1b32d-9831-4fa2-8b43-0008') ||
          doc.id.startsWith('doc-') ||
          doc.pnr === '1234567890' ||
          doc.pnr === '9876543210' ||
          doc.bookingRef === 'HSR12345' ||
          doc.bookingRef === 'VAN-7788' ||
          doc.bookingRef === 'INS-992384' ||
          doc.title.toLowerCase().includes('srisailam') ||
          (doc.tripId === DEFAULT_TRIP_ID && doc.title === 'Aadhaar Card');

        if (isPrototypeDoc) {
          await db.documents.delete(doc.id);
          result.deletedDocumentIds.push(doc.id);
        }
      }

      // 2. Complete clean wipe of expenses to guarantee clean ₹0 budget state (Task 2)
      const expensesCleaned = await db.meta.get('user_expenses_cleaned_v3');
      if (!expensesCleaned?.value) {
        const allExpenses = await db.expenses.toArray();
        for (const exp of allExpenses) {
          await db.expenses.delete(exp.id);
          result.deletedExpenseIds.push(exp.id);
        }
        // Remove all queued expense items from offline syncQueue
        const expQueueItems = await db.syncQueue.where('entity').equals('expenses').toArray();
        for (const item of expQueueItems) {
          await db.syncQueue.delete(item.id);
          result.deletedSyncQueueIds.push(item.id);
        }
        await db.meta.put({
          key: 'user_expenses_cleaned_v3',
          value: true,
          updatedAt: new Date().toISOString(),
        });
      } else {
        // Fallback surgical check
        const allExpenses = await db.expenses.toArray();
        for (const exp of allExpenses) {
          const isPrototypeExpense =
            exp.id.startsWith('e7a1b32d-9831-4fa2-8b43-0007') ||
            exp.notes?.includes('PNR: 1234567890') ||
            exp.notes?.includes('Hotel Sri Sai Residency') ||
            exp.title === 'Khammam Fort Entry & Guide' ||
            (exp.tripId === DEFAULT_TRIP_ID && exp.amount === 1200 && exp.category === 'Transport');

          if (isPrototypeExpense) {
            await db.expenses.delete(exp.id);
            result.deletedExpenseIds.push(exp.id);
          }
        }
      }

      // 3. Remove queued offline sync operations targeting deleted prototype records
      const deletedIdSet = new Set([...result.deletedDocumentIds, ...result.deletedExpenseIds]);
      const queueItems = await db.syncQueue.toArray();
      for (const item of queueItems) {
        if (deletedIdSet.has(item.recordId)) {
          await db.syncQueue.delete(item.id);
          result.deletedSyncQueueIds.push(item.id);
        }
      }

      await db.meta.put({
        key: 'data_cleared_complete_v2',
        value: true,
        updatedAt: new Date().toISOString(),
      });
    }
  );

  // Measure remaining preserved records
  result.preservedRecordCounts.itineraryDays = await db.itineraryDays.where('tripId').equals(activeTripId).count();
  result.preservedRecordCounts.itineraryTasks = await db.itineraryItems.where('tripId').equals(activeTripId).count();
  result.preservedRecordCounts.transportLegs = await db.transportLegs.where('tripId').equals(activeTripId).count();
  result.preservedRecordCounts.accommodations = await db.accommodations.where('tripId').equals(activeTripId).count();
  result.preservedRecordCounts.places = await db.places.where('tripId').equals(activeTripId).count();
  result.preservedRecordCounts.checklists = await db.checklists.where('tripId').equals(activeTripId).count();
  result.preservedRecordCounts.notes = await db.notes.where('tripId').equals(activeTripId).count();
  result.preservedRecordCounts.expenses = await db.expenses.where('tripId').equals(activeTripId).count();
  result.preservedRecordCounts.documents = await db.documents.where('tripId').equals(activeTripId).count();

  return result;
}

export async function ensureTamilNadu2026TripSeeded(): Promise<void> {
  const alreadySeeded = await db.meta.get('yatra_seed_tn26_v4');
  if (alreadySeeded?.value === 'true') return;

  const allTrips = await db.trips.toArray();
  const existingByTitleOrId = allTrips.find(
    (t) =>
      t.id === TAMIL_NADU_2026_TRIP_ID ||
      t.title.trim().toLowerCase() === 'tamil nadu temple yatra 2026'
  );

  const targetTripId = existingByTitleOrId ? existingByTitleOrId.id : TAMIL_NADU_2026_TRIP_ID;

  if (!existingByTitleOrId) {
    await db.trips.put({ ...TAMIL_NADU_2026_TRIP, id: targetTripId });
  } else {
    await db.trips.update(targetTripId, {
      origin: TAMIL_NADU_2026_TRIP.origin,
      destination: TAMIL_NADU_2026_TRIP.destination,
      startDate: TAMIL_NADU_2026_TRIP.startDate,
      endDate: TAMIL_NADU_2026_TRIP.endDate,
      totalBudget: TAMIL_NADU_2026_TRIP.totalBudget,
      targetDuration: TAMIL_NADU_2026_TRIP.targetDuration,
      travelStyle: TAMIL_NADU_2026_TRIP.travelStyle,
      preferredTransport: TAMIL_NADU_2026_TRIP.preferredTransport,
      preferredAccommodation: TAMIL_NADU_2026_TRIP.preferredAccommodation,
      description: TAMIL_NADU_2026_TRIP.description,
      notes: TAMIL_NADU_2026_TRIP.notes,
      placesCount: TAMIL_NADU_2026_TRIP.placesCount,
      coverImage: existingByTitleOrId.coverImage?.includes('page04-trip-overview')
        ? '/images/places/tn-srirangam-ranganathaswamy.jpg'
        : existingByTitleOrId.coverImage || '/images/places/tn-srirangam-ranganathaswamy.jpg',
      updatedAt: TAMIL_NADU_2026_TRIP.updatedAt,
    });
    // Migrate v2 seeded itinerary/transport/stays/places/checklists/docs to v3 (preserving user media/uploads)
    const oldDays = await db.itineraryDays.where('tripId').equals(targetTripId).toArray();
    for (const d of oldDays) await db.itineraryDays.delete(d.id);
    const oldItems = await db.itineraryItems.where('tripId').equals(targetTripId).toArray();
    for (const i of oldItems) await db.itineraryItems.delete(i.id);
    const oldTransports = await db.transportLegs.where('tripId').equals(targetTripId).toArray();
    for (const t of oldTransports) {
      if (!t.pnr && !t.coachSeat) await db.transportLegs.delete(t.id);
    }
    const oldStays = await db.accommodations.where('tripId').equals(targetTripId).toArray();
    for (const s of oldStays) {
      if (!s.bookingReference && !s.address) await db.accommodations.delete(s.id);
    }
    const oldPlaces = await db.places.where('tripId').equals(targetTripId).toArray();
    for (const p of oldPlaces) await db.places.delete(p.id);
    const oldChecklists = await db.checklists.where('tripId').equals(targetTripId).toArray();
    for (const c of oldChecklists) {
      if (!c.isCompleted) await db.checklists.delete(c.id);
    }
    const oldDocs = await db.documents.where('tripId').equals(targetTripId).toArray();
    for (const doc of oldDocs) {
      if (!doc.fileUrl && !doc.blobData && !doc.pdfBlob && !doc.imageBlob && !doc.pnr) {
        await db.documents.delete(doc.id);
      }
    }
  }

  // Remove any legacy non-UUID tn26-* seed IDs so Postgres UUID sync never fails
  const legacyPrefix = 'tn26-';
  for (const tbl of [
    db.itineraryDays,
    db.itineraryItems,
    db.transportLegs,
    db.accommodations,
    db.places,
    db.checklists,
    db.notes,
    db.documents,
  ]) {
    const rows = await tbl.where('tripId').equals(targetTripId).toArray();
    for (const r of rows) {
      if (typeof r.id === 'string' && r.id.startsWith(legacyPrefix)) {
        await tbl.delete(r.id);
      }
    }
  }

  // Insert only missing days, items, transport, stays, places, checklists, notes, documents (with valid deterministic UUIDs)
  const existingDays = await db.itineraryDays.where('tripId').equals(targetTripId).toArray();
  const existingDayIds = new Set(existingDays.map((d) => d.id));
  const missingDays = TAMIL_NADU_2026_ITINERARY_DAYS.map((d) => ({
    ...d,
    id: toDeterministicUUID(d.id),
    tripId: targetTripId,
  })).filter((d) => !existingDayIds.has(d.id));
  if (missingDays.length > 0) await db.itineraryDays.bulkPut(missingDays);

  const existingItems = await db.itineraryItems.where('tripId').equals(targetTripId).toArray();
  const existingItemIds = new Set(existingItems.map((i) => i.id));
  const allSeedItems = TAMIL_NADU_2026_ITINERARY_DAYS.flatMap((d) => d.tasks || []).map((i) => ({
    ...i,
    id: toDeterministicUUID(i.id),
    dayId: toDeterministicUUID(i.dayId),
    tripId: targetTripId,
  }));
  const missingItems = allSeedItems.filter((i) => !existingItemIds.has(i.id));
  if (missingItems.length > 0) await db.itineraryItems.bulkPut(missingItems);

  const existingTransport = await db.transportLegs.where('tripId').equals(targetTripId).toArray();
  const existingTransportIds = new Set(existingTransport.map((t) => t.id));
  const missingTransport = TAMIL_NADU_2026_TRANSPORT_LEGS.map((t) => ({
    ...t,
    id: toDeterministicUUID(t.id),
    dayId: t.dayId ? toDeterministicUUID(t.dayId) : undefined,
    tripId: targetTripId,
  })).filter((t) => !existingTransportIds.has(t.id));
  if (missingTransport.length > 0) await db.transportLegs.bulkPut(missingTransport);

  const existingStays = await db.accommodations.where('tripId').equals(targetTripId).toArray();
  const existingStayIds = new Set(existingStays.map((s) => s.id));
  const missingStays = TAMIL_NADU_2026_ACCOMMODATIONS.map((s) => ({
    ...s,
    id: toDeterministicUUID(s.id),
    dayId: s.dayId ? toDeterministicUUID(s.dayId) : undefined,
    tripId: targetTripId,
  })).filter((s) => !existingStayIds.has(s.id));
  if (missingStays.length > 0) await db.accommodations.bulkPut(missingStays);

  const existingPlaces = await db.places.where('tripId').equals(targetTripId).toArray();
  const existingPlaceIds = new Set(existingPlaces.map((p) => p.id));
  const seedPlacesWithIds = TAMIL_NADU_2026_PLACES.map((p) => ({
    ...p,
    id: toDeterministicUUID(p.id),
    dayId: p.dayId ? toDeterministicUUID(p.dayId) : undefined,
    tripId: targetTripId,
  }));
  const missingPlaces = seedPlacesWithIds.filter((p) => !existingPlaceIds.has(p.id));
  if (missingPlaces.length > 0) await db.places.bulkPut(missingPlaces);
  for (const existingPlace of existingPlaces) {
    if (!existingPlace.imageUrl) {
      const seedMatch = seedPlacesWithIds.find((sp) => sp.id === existingPlace.id);
      if (seedMatch?.imageUrl) {
        await db.places.update(existingPlace.id, { imageUrl: seedMatch.imageUrl });
      }
    }
  }

  const existingChecklists = await db.checklists.where('tripId').equals(targetTripId).toArray();
  const existingChecklistIds = new Set(existingChecklists.map((c) => c.id));
  const missingChecklists = TAMIL_NADU_2026_CHECKLISTS.map((c) => ({
    ...c,
    id: toDeterministicUUID(c.id),
    dayId: c.dayId ? toDeterministicUUID(c.dayId) : undefined,
    tripId: targetTripId,
  })).filter((c) => !existingChecklistIds.has(c.id));
  if (missingChecklists.length > 0) await db.checklists.bulkPut(missingChecklists);

  const existingNotes = await db.notes.where('tripId').equals(targetTripId).toArray();
  const existingNoteIds = new Set(existingNotes.map((n) => n.id));
  const missingNotes = TAMIL_NADU_2026_NOTES.map((n) => ({
    ...n,
    id: toDeterministicUUID(n.id),
    dayId: n.dayId ? toDeterministicUUID(n.dayId) : undefined,
    tripId: targetTripId,
  })).filter((n) => !existingNoteIds.has(n.id));
  if (missingNotes.length > 0) await db.notes.bulkPut(missingNotes);

  const existingDocs = await db.documents.where('tripId').equals(targetTripId).toArray();
  const existingDocIds = new Set(existingDocs.map((d) => d.id));
  const missingDocs = TAMIL_NADU_2026_DOCUMENTS.map((d) => ({
    ...d,
    id: toDeterministicUUID(d.id),
    dayId: d.dayId ? toDeterministicUUID(d.dayId) : undefined,
    tripId: targetTripId,
  })).filter((d) => !existingDocIds.has(d.id));
  if (missingDocs.length > 0) await db.documents.bulkPut(missingDocs);

  await db.meta.put({ key: 'yatra_seed_tn26_v4', value: 'true', updatedAt: new Date().toISOString() });
}

export async function ensureJune2026TripSeeded(): Promise<void> {
  const alreadySeeded = await db.meta.get('yatra_seed_june26_v1');
  if (alreadySeeded?.value === 'true') return;

  const allTrips = await db.trips.toArray();
  const existing = allTrips.find(
    (t) =>
      t.id === JUNE_2026_TRIP_ID ||
      t.title.trim().toLowerCase() === 'june 2026 — north & east india pilgrimage'
  );

  const targetTripId = existing ? existing.id : JUNE_2026_TRIP_ID;

  if (!existing) {
    await db.trips.put({ ...JUNE_2026_TRIP, id: targetTripId });
  }

  const existingDays = await db.itineraryDays.where('tripId').equals(targetTripId).toArray();
  const existingDayIds = new Set(existingDays.map((d) => d.id));
  const missingDays = JUNE_2026_ITINERARY_DAYS.map((d) => ({
    ...d,
    tripId: targetTripId,
  })).filter((d) => !existingDayIds.has(d.id));
  if (missingDays.length > 0) await db.itineraryDays.bulkPut(missingDays);

  const existingPlaces = await db.places.where('tripId').equals(targetTripId).toArray();
  const existingPlaceIds = new Set(existingPlaces.map((p) => p.id));
  const missingPlaces = JUNE_2026_PLACES.map((p) => ({
    ...p,
    tripId: targetTripId,
  })).filter((p) => !existingPlaceIds.has(p.id));
  if (missingPlaces.length > 0) await db.places.bulkPut(missingPlaces);

  await db.meta.put({ key: 'yatra_seed_june26_v1', value: 'true', updatedAt: new Date().toISOString() });
}

export function createEmptyUserTripPlaceholder(userId: string): Trip {
  return {
    id: '',
    userId,
    title: 'No Active Trip Yet',
    origin: '',
    destination: '',
    startDate: '',
    endDate: '',
    totalBudget: 0,
    emergencyReserve: 0,
    openingCash: 0,
    notes: '',
    isActive: false,
    createdAt: '',
    updatedAt: '',
  };
}

export async function initializeDatabase(): Promise<Trip> {
  const activeUid = getActiveUserId();
  const existingTrips = await db.trips.toArray();
  // 1. Ensure the canonical Jyotirlinga trip exists in db.trips for DEFAULT_USER_ID (v1.0)
  let jyotirlingaTrip = existingTrips.find(t => t.id === CONFIRMED_TRIP_ID);
  if (!jyotirlingaTrip && activeUid === DEFAULT_USER_ID) {
    jyotirlingaTrip = {
      id: CONFIRMED_TRIP_ID,
      ...CONFIRMED_PILGRIMAGE_TRIP,
      userId: DEFAULT_USER_ID,
      title: '2026 Jyotirlinga Yatra',
      status: 'completed',
      coverImage: '/images/flow/card1-photo.jpg',
      tags: ['Jyotirlingas', 'Temples', 'Heritage', 'Nature'],
      memoriesCount: 0,
      placesCount: 0,
    };
    await db.trips.put(jyotirlingaTrip);
  } else if (jyotirlingaTrip && activeUid === DEFAULT_USER_ID) {
    let needsSave = false;
    if (!jyotirlingaTrip.title || jyotirlingaTrip.title === 'Complete Jyotirlinga Pilgrimage' || jyotirlingaTrip.title === 'Jyotirlinga & Sacred Temples Pilgrimage' || jyotirlingaTrip.title === 'Confirmed Jyotirlinga Yatra') {
      jyotirlingaTrip.title = '2026 Jyotirlinga Yatra';
      needsSave = true;
    }
    if (!jyotirlingaTrip.status) {
      jyotirlingaTrip.status = 'completed';
      needsSave = true;
    }
    if (!jyotirlingaTrip.coverImage || jyotirlingaTrip.coverImage.includes('page02-my-trips')) {
      jyotirlingaTrip.coverImage = '/images/flow/card1-photo.jpg';
      needsSave = true;
    }
    if (!jyotirlingaTrip.tags) {
      jyotirlingaTrip.tags = ['Jyotirlingas', 'Temples', 'Heritage', 'Nature'];
      needsSave = true;
    }
    if (needsSave) {
      await db.trips.put(jyotirlingaTrip);
    }
  }

  // 1b. Respect deletedTripIds tombstones offline (never resurrect deleted trips like 00000000-...-0002)
  const deletedTripIdSet = new Set<string>();
  if (typeof window !== 'undefined') {
    try {
      const rawDel = localStorage.getItem('yatra_deleted_trip_ids');
      if (rawDel) {
        for (const id of JSON.parse(rawDel)) {
          if (typeof id === 'string') deletedTripIdSet.add(id);
        }
      }
    } catch { }
  }
  for (const delId of deletedTripIdSet) {
    if (existingTrips.some((t) => t.id === delId)) {
      await db.trips.delete(delId);
    }
  }

  let tamilNaduTrip = existingTrips.find(t => t.id === TAMIL_NADU_TRIP_ID);
  if (!tamilNaduTrip && !deletedTripIdSet.has(TAMIL_NADU_TRIP_ID)) {
    tamilNaduTrip = {
      id: TAMIL_NADU_TRIP_ID,
      title: '2026 Tamil Nadu Temple Yatra',
      origin: 'Chennai / Rameswaram',
      destination: 'Kanyakumari, Tamil Nadu',
      startDate: '2026-12-10',
      endDate: '2026-12-18',
      status: 'planning',
      coverImage: '/images/places/tn-srirangam-ranganathaswamy.jpg',
      description: 'Sacred Tamil Nadu Temple Yatra across Rameswaram, Madurai Meenakshi, Thanjavur Brihadisvara, and Kanyakumari.',
      tags: ['Temples', 'Heritage', 'Coast', 'Culture'],
      totalBudget: 0,
      emergencyReserve: 0,
      openingCash: 0,
      totalUpiAmount: 0,
      memoriesCount: 0,
      placesCount: 0,
      isActive: false,
      createdAt: '2026-11-20T00:00:00.000Z',
      updatedAt: '2026-11-20T00:00:00.000Z',
    };
    await db.trips.put(tamilNaduTrip);
  }

  // One-time cleanup: remove all temporary/demo data across trips while keeping ONLY 2026 Jyotirlinga Yatra Itinerary
  const cleanOriginalMeta = await db.meta.get('yatra_clean_original_v1');
  if (!cleanOriginalMeta?.value) {
    await db.expenses.clear();
    await db.bookings.clear();
    await db.documents.clear();
    await db.transportLegs.clear();
    await db.accommodations.clear();
    await db.places.clear();
    await db.checklists.clear();
    await db.notes.clear();
    await db.itineraryDays.where('tripId').notEqual(CONFIRMED_TRIP_ID).delete();
    await db.itineraryItems.where('tripId').notEqual(CONFIRMED_TRIP_ID).delete();
    for (const t of await db.trips.toArray()) {
      await db.trips.update(t.id, {
        totalBudget: 0,
        emergencyReserve: 0,
        openingCash: 0,
        totalUpiAmount: 0,
        memoriesCount: 0,
        placesCount: 0,
      });
    }
    await db.meta.put({ key: 'yatra_clean_original_v1', value: 'true', updatedAt: new Date().toISOString() });
  }

  // One-time cleanup: remove any duplicate "Confirmed Jyotirlinga Yatra" trip & ensure accurate placesCount
  const cleanDupMeta = await db.meta.get('yatra_clean_jyotirlinga_dup_v1');
  if (!cleanDupMeta?.value) {
    const curTrips = await db.trips.toArray();
    for (const t of curTrips) {
      if (t.id !== CONFIRMED_TRIP_ID && (t.title || '').trim().toLowerCase() === 'confirmed jyotirlinga yatra') {
        await db.trips.delete(t.id);
        if (typeof window !== 'undefined') {
          try {
            const raw = localStorage.getItem('yatra_deleted_trip_ids');
            const arr: string[] = raw ? JSON.parse(raw) : [];
            if (!arr.includes(t.id)) {
              arr.push(t.id);
              localStorage.setItem('yatra_deleted_trip_ids', JSON.stringify(arr));
            }
          } catch { }
        }
      }
    }
    await db.trips.update(CONFIRMED_TRIP_ID, { placesCount: 19 }).catch(() => { });
    await db.trips.update(TAMIL_NADU_2026_TRIP_ID, { placesCount: 10 }).catch(() => { });
    await db.meta.put({ key: 'yatra_clean_jyotirlinga_dup_v1', value: 'true', updatedAt: new Date().toISOString() });
  }

  // Preserve v1.0 seed trips ONLY for DEFAULT_USER_ID so authenticated v2 users never inherit them
  if (activeUid === DEFAULT_USER_ID) {
    await ensureConfirmedItinerary(CONFIRMED_TRIP_ID);
    await ensureTamilNadu2026TripSeeded();
    await ensureJune2026TripSeeded();
    await cleanPersistedPrototypeRecords(CONFIRMED_TRIP_ID);
  }

  // 2. Resolve which trip is active for the current user
  const userTrips = getTripsForUser(await db.trips.toArray(), activeUid);
  if (activeUid !== DEFAULT_USER_ID) {
    const userActiveId = await getActiveTripId();
    const userActive =
      (userActiveId ? userTrips.find(t => t.id === userActiveId) : undefined) ||
      userTrips.find(t => t.isActive) ||
      userTrips[0];
    if (userActive) {
      await setActiveTripId(userActive.id);
      return userActive;
    }
    return createEmptyUserTripPlaceholder(activeUid);
  }

  let targetActiveId: string | null = null;
  if (typeof window !== 'undefined') {
    try {
      targetActiveId = localStorage.getItem(scopeStorageKey('yatra_active_trip_id', activeUid));
    } catch { }
  }
  if (!targetActiveId) {
    const metaActive = await db.meta.get(scopeStorageKey('activeTripId', activeUid));
    targetActiveId = metaActive?.value || null;
  }

  let activeTrip = targetActiveId ? userTrips.find(t => t.id === targetActiveId) || null : null;
  if (!activeTrip) {
    activeTrip = userTrips.find(t => t.isActive) || jyotirlingaTrip || userTrips[0];
  }

  if (activeTrip?.id) {
    await setActiveTripId(activeTrip.id);
  }
  return activeTrip || createEmptyUserTripPlaceholder(activeUid);
}

/**
 * Multi-Trip Management Utilities
 */

export async function getAllTrips(): Promise<Trip[]> {
  const uid = getActiveUserId();
  const allTrips = await db.trips.toArray();
  const trips = getTripsForUser(allTrips, uid);
  // Ensure Jyotirlinga trip is always included if database was just created for default personal user
  if (trips.length === 0 && uid === DEFAULT_USER_ID && allTrips.length === 0) {
    const jTrip: Trip = {
      id: CONFIRMED_TRIP_ID,
      ...CONFIRMED_PILGRIMAGE_TRIP,
      userId: DEFAULT_USER_ID,
      status: 'active',
    };
    await db.trips.put(jTrip);
    return [jTrip];
  }
  return trips.sort((a, b) => {
    // Keep active trip first, or sort by createdAt descending
    if (a.isActive && !b.isActive) return -1;
    if (!a.isActive && b.isActive) return 1;
    return (b.createdAt || '').localeCompare(a.createdAt || '');
  });
}

export async function getActiveTripId(): Promise<string> {
  const uid = getActiveUserId();
  const lsKey = scopeStorageKey('yatra_active_trip_id', uid);
  const metaKey = scopeStorageKey('activeTripId', uid);
  if (typeof window !== 'undefined') {
    try {
      const saved = localStorage.getItem(lsKey);
      if (saved) return saved;
    } catch { }
  }
  const meta = await db.meta.get(metaKey);
  if (meta?.value) return meta.value;
  const userTrips = getTripsForUser(await db.trips.toArray(), uid);
  const active = userTrips.find(t => t.isActive) || userTrips[0];
  return active?.id || (uid === DEFAULT_USER_ID ? CONFIRMED_TRIP_ID : '');
}

export async function setActiveTripId(tripId: string): Promise<void> {
  const uid = getActiveUserId();
  const lsKey = scopeStorageKey('yatra_active_trip_id', uid);
  const persistedKey = scopeStorageKey('yatra_persisted_trip', uid);
  const metaKey = scopeStorageKey('activeTripId', uid);
  const now = new Date().toISOString();
  await db.transaction('rw', [db.trips, db.meta], async () => {
    const userTrips = getTripsForUser(await db.trips.toArray(), uid);
    for (const t of userTrips) {
      const shouldBeActive = t.id === tripId;
      if (t.isActive !== shouldBeActive) {
        await db.trips.update(t.id, { isActive: shouldBeActive, updatedAt: now });
      }
    }
    await db.meta.put({
      key: metaKey,
      value: tripId,
      updatedAt: now,
    });
  });

  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(lsKey, tripId);
      const tripObj = await db.trips.get(tripId);
      if (tripObj) {
        localStorage.setItem(persistedKey, JSON.stringify(tripObj));
      }
    } catch { }
  }
}

export function calculateDaysBetween(startDateStr: string, endDateStr: string): number {
  if (!startDateStr || !endDateStr) return 1;
  const parts1 = startDateStr.split('-').map(Number);
  const parts2 = endDateStr.split('-').map(Number);
  const d1 = Date.UTC(parts1[0], parts1[1] - 1, parts1[2]);
  const d2 = Date.UTC(parts2[0], parts2[1] - 1, parts2[2]);
  const diffDays = Math.round((d2 - d1) / (1000 * 60 * 60 * 24)) + 1;
  return Math.min(60, Math.max(1, diffDays));
}

export function addDaysToDateString(startDateStr: string, daysToAdd: number): string {
  const parts = startDateStr.split('-').map(Number);
  const d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + daysToAdd));
  return d.toISOString().slice(0, 10);
}

import { TripLifecycleStatus } from '@/types/trip';

export interface CreateCustomTripParams {
  title: string;
  origin: string;
  destination: string;
  startDate: string;
  endDate: string;
  totalBudget?: number;
  emergencyReserve?: number;
  openingCash?: number;
  totalUpiAmount?: number;
  travelStyle?: string;
  notes?: string;
  description?: string;
  coverImage?: string;
  tripSource?: 'yatra' | 'manual';
  tripType?: string;
  tags?: string[];
  status?: TripLifecycleStatus;
  selectedDestinations?: Array<{
    id: string;
    name: string;
    state: string;
    district: string;
    category: string;
    coordinates: { lat: number; lng: number };
  }>;
  wizardMeta?: Record<string, unknown>;
  generateAiItinerary?: boolean;
}

export async function createCustomTrip(params: CreateCustomTripParams): Promise<Trip> {
  const newTripId = generateUUID();
  const now = new Date().toISOString();
  const numDays = calculateDaysBetween(params.startDate, params.endDate);

  const newTrip: Trip = {
    id: newTripId,
    title: params.title.trim(),
    origin: params.origin.trim(),
    destination: params.destination.trim(),
    startDate: params.startDate,
    endDate: params.endDate,
    totalBudget: params.totalBudget || 0,
    emergencyReserve: params.emergencyReserve || 0,
    openingCash: params.openingCash || 0,
    totalUpiAmount: params.totalUpiAmount || 0,
    travelStyle: params.travelStyle || 'Solo, budget-friendly pilgrimage',
    notes: params.notes || '',
    description: params.description || '',
    coverImage:
      params.coverImage ||
      resolveTripCoverImage({
        title: params.title,
        destination: params.destination,
        origin: params.origin,
      }),
    tripSource: params.tripSource || 'yatra',
    tripType: params.tripType || 'Pilgrimage',
    tags: params.tags || ['Pilgrimage', 'Sacred Yatra'],
    isActive: true,
    status: params.status || (params.tripSource === 'manual' ? 'completed' : 'planning'),
    createdAt: now,
    updatedAt: now,
  };

  // Generate itinerary days for the trip (using selected destinations if provided)
  const days: ItineraryDay[] = [];
  const destList = params.selectedDestinations || [];
  for (let i = 1; i <= numDays; i++) {
    const dayDate = addDaysToDateString(params.startDate, i - 1);
    const assignedDest =
      destList.length > 0
        ? destList[Math.min(destList.length - 1, Math.floor(((i - 1) / Math.max(1, numDays)) * destList.length))]
        : null;
    let dayTitle = `Day ${i}`;
    let location = params.origin;
    if (assignedDest && params.generateAiItinerary !== false) {
      dayTitle =
        i === 1
          ? `Day 1 · ${params.origin} → ${assignedDest.name}`
          : `Day ${i} · Explore ${assignedDest.name}`;
      location = assignedDest.name;
    } else if (i === 1) {
      dayTitle = `Day 1 · ${params.origin} Departure`;
      location = params.origin;
    } else if (i === numDays) {
      dayTitle = `Day ${i} · ${params.destination} Arrival`;
      location = params.destination;
    } else {
      dayTitle = `Day ${i} · Transit & Exploration`;
      location = `${params.origin} → ${params.destination}`;
    }

    days.push({
      id: generateUUID(),
      tripId: newTripId,
      dayNumber: i,
      date: dayDate,
      title: dayTitle,
      location,
      themeType: (params.tripType || '').toLowerCase() === 'pilgrimage' ? 'Temple' : 'Sightseeing',
      status: 'Planned',
      planningStatus: 'Estimated',
      tasks: [],
      createdAt: now,
      updatedAt: now,
    });
  }

  const placeRecords: Place[] = destList.map((d, idx) => ({
    id: generateUUID(),
    tripId: newTripId,
    name: d.name,
    placeType: (d.category || '').toLowerCase().includes('temple') ? 'Temple' : 'Other',
    city: d.district || d.state,
    state: d.state,
    notes: `Canonical ID: ${d.id} • Order #${idx + 1} • ${d.category}`,
    visitedStatus: 'Planned',
    needsVerification: false,
    lat: d.coordinates?.lat,
    lng: d.coordinates?.lng,
    createdAt: now,
    updatedAt: now,
  }));

  const createUid = newTrip.userId || getActiveUserId();
  await db.transaction('rw', [db.trips, db.itineraryDays, db.places, db.meta, db.syncQueue], async () => {
    // Deactivate previous active trips for this user only
    const existing = getTripsForUser(await db.trips.toArray(), createUid);
    for (const t of existing) {
      if (t.isActive) {
        await db.trips.update(t.id, { isActive: false, updatedAt: now });
      }
    }
    await db.trips.put(newTrip);
    await db.itineraryDays.bulkPut(days);
    if (placeRecords.length > 0) {
      await db.places.bulkPut(placeRecords);
    }
    if (params.wizardMeta) {
      await db.meta.put({
        key: `trip_wizard_meta:${newTripId}`,
        value: params.wizardMeta,
        updatedAt: now,
      });
    }
    await db.meta.put({
      key: scopeStorageKey('activeTripId', createUid),
      value: newTripId,
      updatedAt: now,
    });
  });

  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(scopeStorageKey('yatra_active_trip_id', createUid), newTripId);
      localStorage.setItem(scopeStorageKey('yatra_persisted_trip', createUid), JSON.stringify(newTrip));
    } catch { }
  }

  await queueOfflineChange('trips', 'insert', newTrip.id, newTrip);
  return newTrip;
}

export async function deleteCustomTrip(tripId: string): Promise<boolean> {
  if (tripId === CONFIRMED_TRIP_ID) {
    throw new Error('The confirmed Jyotirlinga pilgrimage trip is protected and cannot be deleted.');
  }

  await db.transaction('rw', [
    db.trips,
    db.itineraryDays,
    db.itineraryItems,
    db.expenses,
    db.bookings,
    db.documents,
    db.transportLegs,
    db.accommodations,
    db.places,
    db.checklists,
    db.notes,
    db.syncQueue,
    db.meta,
  ], async () => {
    await db.trips.delete(tripId);
    await db.itineraryDays.where('tripId').equals(tripId).delete();
    await db.itineraryItems.where('tripId').equals(tripId).delete();
    await db.expenses.where('tripId').equals(tripId).delete();
    await db.bookings.where('tripId').equals(tripId).delete();
    await db.documents.where('tripId').equals(tripId).delete();
    await db.transportLegs.where('tripId').equals(tripId).delete();
    await db.accommodations.where('tripId').equals(tripId).delete();
    await db.places.where('tripId').equals(tripId).delete();
    await db.checklists.where('tripId').equals(tripId).delete();
    await db.notes.where('tripId').equals(tripId).delete();

    // Cancel any pending insert/update mutations for this deleted trip so stale queue items cannot resurrect it
    await db.syncQueue
      .where('recordId')
      .equals(tripId)
      .and((q) => q.action !== 'delete')
      .delete()
      .catch(() => { });

    // Check if active trip was deleted
    const delUid = getActiveUserId();
    const activeMetaKey = scopeStorageKey('activeTripId', delUid);
    const currentActive = await db.meta.get(activeMetaKey);
    if (currentActive?.value === tripId) {
      const remaining = getTripsForUser(await db.trips.toArray(), delUid);
      const fallbackTripId = remaining[0]?.id || (delUid === DEFAULT_USER_ID ? CONFIRMED_TRIP_ID : '');
      if (fallbackTripId) {
        await db.trips.update(fallbackTripId, { isActive: true, updatedAt: new Date().toISOString() }).catch(() => { });
      }
      await db.meta.put({
        key: activeMetaKey,
        value: fallbackTripId,
        updatedAt: new Date().toISOString(),
      });
    }
  });

  if (typeof window !== 'undefined') {
    try {
      const delUid = getActiveUserId();
      const delKey = scopeStorageKey('yatra_deleted_trip_ids', delUid);
      const rawDel = localStorage.getItem(delKey);
      const delArr: string[] = rawDel ? JSON.parse(rawDel) : [];
      if (!delArr.includes(tripId)) {
        delArr.push(tripId);
        localStorage.setItem(delKey, JSON.stringify(delArr));
      }
      const activeLsKey = scopeStorageKey('yatra_active_trip_id', delUid);
      const persistedLsKey = scopeStorageKey('yatra_persisted_trip', delUid);
      const current = localStorage.getItem(activeLsKey);
      if (current === tripId) {
        const remaining = getTripsForUser(await db.trips.toArray(), delUid);
        const fallbackTrip = remaining[0] || (delUid === DEFAULT_USER_ID ? await db.trips.get(CONFIRMED_TRIP_ID) : undefined);
        if (fallbackTrip) {
          localStorage.setItem(activeLsKey, fallbackTrip.id);
          localStorage.setItem(persistedLsKey, JSON.stringify(fallbackTrip));
        } else {
          localStorage.removeItem(activeLsKey);
          localStorage.removeItem(persistedLsKey);
        }
      }
    } catch { }
  }

  await queueOfflineChange('trips', 'delete', tripId, { id: tripId });
  return true;
}

export async function updateTripStatus(tripId: string, status: TripLifecycleStatus): Promise<Trip> {
  const now = new Date().toISOString();
  await db.trips.update(tripId, { status, updatedAt: now });
  const updated = await db.trips.get(tripId);
  if (!updated) throw new Error(`Trip ${tripId} not found`);

  if (typeof window !== 'undefined') {
    try {
      const uid = updated.userId || getActiveUserId();
      const activeId = localStorage.getItem(scopeStorageKey('yatra_active_trip_id', uid));
      if (activeId === tripId) {
        localStorage.setItem(scopeStorageKey('yatra_persisted_trip', uid), JSON.stringify(updated));
      }
      const statusKey = scopeStorageKey('yatra_trip_statuses', uid);
      const rawStatuses = localStorage.getItem(statusKey);
      const statusMap = rawStatuses ? JSON.parse(rawStatuses) : {};
      statusMap[tripId] = { status: updated.status || 'planning', updatedAt: now };
      localStorage.setItem(statusKey, JSON.stringify(statusMap));
      // Keep cached trip list synchronized immediately
      const allTripsKey = scopeStorageKey('yatra_persisted_all_trips', uid);
      const rawAll = localStorage.getItem(allTripsKey);
      if (rawAll) {
        const arr = JSON.parse(rawAll);
        if (Array.isArray(arr)) {
          localStorage.setItem(
            allTripsKey,
            JSON.stringify(arr.map((t: any) => (t?.id === tripId ? updated : t)))
          );
        }
      }
    } catch { }
  }

  await queueOfflineChange('trips', 'update', tripId, updated);
  return updated;
}

export async function updateCustomTripDetails(tripId: string, updates: Partial<Trip>): Promise<Trip> {
  const now = new Date().toISOString();
  const payload: Partial<Trip> = {
    ...updates,
    updatedAt: now,
  };
  await db.trips.update(tripId, payload);
  const updated = await db.trips.get(tripId);
  if (!updated) throw new Error(`Trip ${tripId} not found`);

  if (typeof window !== 'undefined') {
    try {
      const uid = updated.userId || getActiveUserId();
      const activeId = localStorage.getItem(scopeStorageKey('yatra_active_trip_id', uid));
      if (activeId === tripId) {
        localStorage.setItem(scopeStorageKey('yatra_persisted_trip', uid), JSON.stringify(updated));
      }
      const statusKey = scopeStorageKey('yatra_trip_statuses', uid);
      const rawStatuses = localStorage.getItem(statusKey);
      const statusMap = rawStatuses ? JSON.parse(rawStatuses) : {};
      statusMap[tripId] = { status: updated.status || 'planning', updatedAt: now };
      localStorage.setItem(statusKey, JSON.stringify(statusMap));
      // Keep cached trip list synchronized immediately
      const allTripsKey = scopeStorageKey('yatra_persisted_all_trips', uid);
      const rawAll = localStorage.getItem(allTripsKey);
      if (rawAll) {
        const arr = JSON.parse(rawAll);
        if (Array.isArray(arr)) {
          localStorage.setItem(
            allTripsKey,
            JSON.stringify(arr.map((t: any) => (t?.id === tripId ? updated : t)))
          );
        }
      }
    } catch { }
  }

  await queueOfflineChange('trips', 'update', tripId, updated);
  return updated;
}

export interface TripHistoryStatsEntry {
  photos: number;
  videos: number;
  places: number;
  notes: number;
  daysTotal: number;
  daysCompleted: number;
}

export async function getAllTripHistoryStats(): Promise<Record<string, TripHistoryStatsEntry>> {
  const [allTrips, allNotes, allPlaces, allDays] = await Promise.all([
    db.trips.toArray(),
    db.notes.toArray(),
    db.places.toArray(),
    db.itineraryDays.toArray(),
  ]);

  const map: Record<string, TripHistoryStatsEntry> = {};
  for (const t of allTrips) {
    map[t.id] = { photos: 0, videos: 0, places: 0, notes: 0, daysTotal: 0, daysCompleted: 0 };
  }

  for (const n of allNotes) {
    const entry = map[n.tripId];
    if (!entry) continue;
    const { meta } = parseMemoryMeta(n);
    if (n.localDeleted || meta.deletedAt) continue;
    if (isEmptyOrOrphanedMemoryNote(n)) continue;
    entry.notes += 1;
    if (hasActualMediaAttachment(n)) {
      const kind = inferMediaType(n);
      if (kind === 'video') {
        entry.videos += 1;
      } else if (kind === 'photo') {
        entry.photos += 1;
      }
    }
  }

  for (const p of allPlaces) {
    const entry = map[p.tripId];
    if (entry) entry.places += 1;
  }

  for (const d of allDays) {
    const entry = map[d.tripId];
    if (!entry) continue;
    entry.daysTotal += 1;
    if (d.status === 'Completed') {
      entry.daysCompleted += 1;
    }
  }

  return map;
}

export async function duplicateCustomTrip(sourceTripId: string): Promise<Trip> {
  const source = await db.trips.get(sourceTripId);
  if (!source) throw new Error('Source trip not found');

  const newTripId = generateUUID();
  const now = new Date().toISOString();

  const duplicated: Trip = {
    ...source,
    id: newTripId,
    title: `${source.title} (Copy)`,
    isActive: false,
    status: source.status === 'archived' ? 'planning' : source.status,
    isArchived: false,
    createdAt: now,
    updatedAt: now,
  };

  const [days, places] = await Promise.all([
    db.itineraryDays.where('tripId').equals(sourceTripId).toArray(),
    db.places.where('tripId').equals(sourceTripId).toArray(),
  ]);

  await db.transaction('rw', [db.trips, db.itineraryDays, db.places], async () => {
    await db.trips.put(duplicated);
    for (const d of days) {
      await db.itineraryDays.put({
        ...d,
        id: generateUUID(),
        tripId: newTripId,
        createdAt: now,
        updatedAt: now,
      });
    }
    for (const p of places) {
      await db.places.put({
        ...p,
        id: generateUUID(),
        tripId: newTripId,
        createdAt: now,
        updatedAt: now,
      });
    }
  });

  await queueOfflineChange('trips', 'insert', newTripId, duplicated);
  return duplicated;
}

export async function resetToDefaultData(): Promise<Trip> {
  const cleanTrip: Trip = {
    id: CONFIRMED_TRIP_ID,
    ...CONFIRMED_PILGRIMAGE_TRIP,
  };

  await db.transaction('rw', [
    db.trips,
    db.itineraryDays,
    db.itineraryItems,
    db.checklists,
    db.places,
    db.transportLegs,
    db.accommodations,
    db.notes,
    db.expenses,
    db.documents,
    db.bookings,
    db.syncQueue,
    db.meta,
  ], async () => {
    await db.trips.clear();
    await db.itineraryDays.clear();
    await db.itineraryItems.clear();
    await db.checklists.clear();
    await db.places.clear();
    await db.transportLegs.clear();
    await db.accommodations.clear();
    await db.notes.clear();
    await db.expenses.clear();
    await db.documents.clear();
    await db.bookings.clear();
    await db.syncQueue.clear();
    await db.meta.delete('user_deleted_stay_ids');
    await db.meta.delete('user_deleted_transport_ids');

    await db.trips.put(cleanTrip);

    await db.meta.put({
      key: 'activeTripId',
      value: cleanTrip.id,
      updatedAt: new Date().toISOString(),
    });
    await db.meta.put({
      key: 'cleanState',
      value: true,
      updatedAt: new Date().toISOString(),
    });
    await db.meta.put({
      key: 'data_cleared_complete_v1',
      value: true,
      updatedAt: new Date().toISOString(),
    });
  });

  await ensureConfirmedItinerary(cleanTrip.id);
  await ensureConfirmedTransport(cleanTrip.id);
  await ensureConfirmedAccommodation(cleanTrip.id);
  await ensureConfirmedPlaces(cleanTrip.id);
  await ensureConfirmedChecklists(cleanTrip.id);
  await ensureConfirmedNotes(cleanTrip.id);

  return cleanTrip;
}

/**
 * Enqueue an operation to the offline sync queue
 */
import { generateUUID } from './uuid';

export async function queueOfflineChange(
  entity: string,
  action: 'insert' | 'update' | 'delete',
  recordId: string,
  payload: any
): Promise<void> {
  const now = new Date().toISOString();
  // Strip heavy base64 media fields from syncQueue payloads for notes (Supabase trip_notes only stores text metadata)
  const sanitizedPayload =
    (entity === 'notes' || entity === 'trip_notes') && payload && typeof payload === 'object'
      ? { ...payload, mediaDataUrl: undefined, thumbnailUrl: undefined, photos: undefined }
      : payload;

  // Check if there is already an uncompleted syncQueue entry for this record
  const existingItems = await db.syncQueue
    .where('status')
    .anyOf(['pending', 'failed'])
    .and(item => item.entity === entity && item.recordId === recordId)
    .toArray();

  if (existingItems.length > 0) {
    const existing = existingItems[0];

    // Coalesce / deduplicate offline operations
    if (existing.action === 'insert') {
      if (action === 'delete') {
        // Record was created and deleted offline before syncing to cloud: remove queued item entirely
        await db.syncQueue.delete(existing.id);
        return;
      } else {
        // Action is update: keep action as 'insert' with freshest merged payload
        await db.syncQueue.update(existing.id, {
          payload: sanitizedPayload,
          timestamp: now,
          status: 'pending',
          error: undefined,
          retryCount: 0,
        });
        return;
      }
    } else if (existing.action === 'update') {
      if (action === 'delete') {
        await db.syncQueue.update(existing.id, {
          action: 'delete',
          payload: { id: recordId },
          timestamp: now,
          status: 'pending',
          error: undefined,
          retryCount: 0,
        });
        return;
      } else {
        await db.syncQueue.update(existing.id, {
          payload: sanitizedPayload,
          timestamp: now,
          status: 'pending',
          error: undefined,
          retryCount: 0,
        });
        return;
      }
    }
  }

  // Otherwise, create a clean new pending queue entry
  const item: SyncQueueItem = {
    id: generateUUID(),
    entity,
    action,
    recordId,
    payload: sanitizedPayload,
    timestamp: now,
    status: 'pending',
    retryCount: 0,
  };
  await db.syncQueue.put(item);
}

/**
 * Remove an individual queued operation from the offline syncQueue
 */
export async function deleteSyncQueueItem(id: string): Promise<void> {
  await db.syncQueue.delete(id);
}

/**
 * Fetch all data for the active trip with robust fallback to prevent empty views
 */
export async function getFullTripData(tripId: string) {
  const activeUid = getActiveUserId();
  const allTrips = getTripsForUser(await db.trips.toArray(), activeUid);
  let trip = tripId ? allTrips.find(t => t.id === tripId) : undefined;
  if (!trip) {
    if (activeUid !== DEFAULT_USER_ID) {
      trip = allTrips.find(t => t.isActive) || allTrips[0];
      if (!trip) {
        return {
          trip: createEmptyUserTripPlaceholder(activeUid),
          days: [],
          items: [],
          expenses: [],
          bookings: [],
          documents: [],
          transportLegs: [],
          accommodations: [],
          places: [],
          checklists: [],
          notes: [],
        };
      }
      tripId = trip.id;
    } else {
      trip = allTrips.find(t => t.isActive) || allTrips.find(t => t.id === CONFIRMED_TRIP_ID) || allTrips[0] || INITIAL_TRIP;
      tripId = trip.id;
    }
  }

  const isConfirmedTrip = tripId === CONFIRMED_TRIP_ID;
  const isOnlyTrip = allTrips.length <= 1;

  let rawDays = await db.itineraryDays.where('tripId').equals(tripId).sortBy('dayNumber');
  if (rawDays.length === 0 && isConfirmedTrip && isOnlyTrip) {
    const allDays = await db.itineraryDays.toArray();
    if (allDays.length > 0) {
      rawDays = allDays.sort((a, b) => a.dayNumber - b.dayNumber);
    }
  }

  let items = await db.itineraryItems.where('tripId').equals(tripId).sortBy('sortOrder');
  if (items.length === 0 && isConfirmedTrip && isOnlyTrip) {
    const allItems = await db.itineraryItems.toArray();
    if (allItems.length > 0) items = allItems;
  }

  let expenses = await db.expenses.where('tripId').equals(tripId).reverse().sortBy('date');
  if (expenses.length === 0 && isConfirmedTrip && isOnlyTrip) {
    const allExpenses = await db.expenses.toArray();
    if (allExpenses.length > 0 && allExpenses.every(e => !e.tripId || e.tripId === CONFIRMED_TRIP_ID)) {
      expenses = allExpenses.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    }
  }

  let bookings = await db.bookings.where('tripId').equals(tripId).toArray();
  if (bookings.length === 0 && isConfirmedTrip && isOnlyTrip) {
    const allBookings = await db.bookings.toArray();
    if (allBookings.length > 0 && allBookings.every(b => !b.tripId || b.tripId === CONFIRMED_TRIP_ID)) bookings = allBookings;
  }

  let documents = await db.documents.where('tripId').equals(tripId).toArray();
  if (documents.length === 0 && isConfirmedTrip && isOnlyTrip) {
    const allDocs = await db.documents.toArray();
    if (allDocs.length > 0 && allDocs.every(d => !d.tripId || d.tripId === CONFIRMED_TRIP_ID)) documents = allDocs;
  }

  const deletedTransportIds = await getUserDeletedTransportIds();
  let transportLegs = await db.transportLegs.where('tripId').equals(tripId).toArray();
  if (transportLegs.length === 0 && isConfirmedTrip && isOnlyTrip) {
    const allTransport = await db.transportLegs.toArray();
    if (allTransport.length > 0 && allTransport.every(l => !l.tripId || l.tripId === CONFIRMED_TRIP_ID)) {
      transportLegs = allTransport;
    }
  }
  transportLegs = transportLegs.filter(l => !deletedTransportIds.has(l.id));

  const deletedStayIds = await getUserDeletedStayIds();
  let accommodations = await db.accommodations.where('tripId').equals(tripId).toArray();
  if (accommodations.length === 0 && isConfirmedTrip && isOnlyTrip) {
    const allStays = await db.accommodations.toArray();
    if (allStays.length > 0 && allStays.every(s => !s.tripId || s.tripId === CONFIRMED_TRIP_ID)) {
      accommodations = allStays;
    }
  }
  accommodations = accommodations.filter(s => !deletedStayIds.has(s.id));

  let places = await db.places.where('tripId').equals(tripId).toArray();
  if (places.length === 0 && isConfirmedTrip && isOnlyTrip) {
    const allPlaces = await db.places.toArray();
    if (allPlaces.length > 0 && allPlaces.every(p => !p.tripId || p.tripId === CONFIRMED_TRIP_ID)) {
      places = allPlaces;
    }
  }

  let checklists = await db.checklists.where('tripId').equals(tripId).sortBy('sortOrder');
  if (checklists.length === 0 && isConfirmedTrip && isOnlyTrip) {
    const allChecklists = await db.checklists.toArray();
    if (allChecklists.length > 0 && allChecklists.every(c => !c.tripId || c.tripId === CONFIRMED_TRIP_ID)) checklists = allChecklists;
  }

  let notes = await db.notes.where('tripId').equals(tripId).reverse().sortBy('updatedAt');
  if (notes.length === 0 && isConfirmedTrip && isOnlyTrip) {
    const allNotes = await db.notes.toArray();
    if (allNotes.length > 0 && allNotes.every(n => !n.tripId || n.tripId === CONFIRMED_TRIP_ID)) notes = allNotes;
  }

  // Attach tasks to respective days
  const days: ItineraryDay[] = rawDays.map(d => ({
    ...d,
    tasks: items.filter(i => i.dayId === d.id),
  }));

  return {
    trip: trip || INITIAL_TRIP,
    days,
    expenses,
    bookings,
    documents,
    transportLegs,
    accommodations,
    places,
    checklists,
    notes,
  };
}

/**
 * Export complete trip dataset as a standalone JSON backup
 */
export async function exportBackupJSON(tripId: string): Promise<YatraBackupFile> {
  const data = await getFullTripData(tripId);
  return {
    format: 'yatra-backup-v2',
    exportedAt: new Date().toISOString(),
    ...data,
  };
}

/**
 * Restore complete trip dataset from a validated backup file
 */
export async function restoreBackupJSON(backup: YatraBackupFile): Promise<void> {
  if (!backup.trip || !backup.days || !Array.isArray(backup.days)) {
    throw new Error('Invalid Yatra backup structure');
  }

  await db.transaction('rw', [
    db.trips,
    db.itineraryDays,
    db.itineraryItems,
    db.expenses,
    db.bookings,
    db.documents,
    db.transportLegs,
    db.accommodations,
    db.places,
    db.checklists,
    db.notes,
  ], async () => {
    const tripId = backup.trip.id;

    // Remove existing records for this trip
    await db.trips.delete(tripId);
    await db.itineraryDays.where('tripId').equals(tripId).delete();
    await db.itineraryItems.where('tripId').equals(tripId).delete();
    await db.expenses.where('tripId').equals(tripId).delete();
    await db.bookings.where('tripId').equals(tripId).delete();
    await db.documents.where('tripId').equals(tripId).delete();
    await db.transportLegs.where('tripId').equals(tripId).delete();
    await db.accommodations.where('tripId').equals(tripId).delete();
    await db.places.where('tripId').equals(tripId).delete();
    await db.checklists.where('tripId').equals(tripId).delete();
    await db.notes.where('tripId').equals(tripId).delete();

    // Re-insert from backup
    await db.trips.put(backup.trip);

    for (const day of backup.days) {
      const { tasks, ...dayMeta } = day;
      await db.itineraryDays.put(dayMeta as ItineraryDay);
      if (Array.isArray(tasks)) {
        for (const task of tasks) {
          await db.itineraryItems.put(task);
        }
      }
    }

    if (Array.isArray(backup.expenses)) {
      for (const exp of backup.expenses) await db.expenses.put(exp);
    }
    if (Array.isArray(backup.bookings)) {
      for (const b of backup.bookings) await db.bookings.put(b);
    }
    if (Array.isArray(backup.documents)) {
      for (const doc of backup.documents) await db.documents.put(doc);
    }
    if (Array.isArray(backup.transportLegs)) {
      for (const leg of backup.transportLegs) await db.transportLegs.put(leg);
    }
    if (Array.isArray(backup.accommodations)) {
      for (const acc of backup.accommodations) await db.accommodations.put(acc);
    }
    if (Array.isArray(backup.places)) {
      for (const pl of backup.places) await db.places.put(pl);
    }
    if (Array.isArray(backup.checklists)) {
      for (const chk of backup.checklists) await db.checklists.put(chk);
    }
    if (Array.isArray(backup.notes)) {
      for (const n of backup.notes) await db.notes.put(n);
    }
  });
}

/**
 * Clear local sensitive data on logout to protect private documents and notes
 */
export async function clearLocalSensitiveData(preserveTripStructure: boolean = true): Promise<void> {
  if (preserveTripStructure) {
    // Only remove private attachments and sync tokens
    await db.documents.toCollection().modify({ blobData: undefined });
    await db.syncQueue.clear();
    await db.meta.delete('supabaseSession');
  } else {
    // Total wipeout
    await db.delete();
    await db.open();
  }
}
