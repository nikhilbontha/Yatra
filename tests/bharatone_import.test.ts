import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { BharatOneImportModal } from '@/components/modals/BharatOneImportModal';
import {
  MAX_IMPORT_SIZE_BYTES,
  SUPPORTED_FORMAT,
  bharatoneExportSchema,
  parseBharatOneExportJSON,
  parseBharatOneExportFile,
  calculateDayDate,
  calculateEndDate,
  checkDuplicateImport,
  importBharatOneTrip,
  BharatOneYatraTripExportV1,
} from '@/lib/bharatone-import';
import { Trip, ItineraryDay, ItineraryItem, Expense, Booking, BookingDocument, TripNote } from '@/types/trip';

// ---------------------------------------------------------------------------
// Mock Dexie Database Storage for Vitest
// ---------------------------------------------------------------------------
const mockStorage: {
  trips: Trip[];
  itineraryDays: ItineraryDay[];
  itineraryItems: ItineraryItem[];
  expenses: Expense[];
  bookings: Booking[];
  documents: BookingDocument[];
  notes: TripNote[];
  places: any[];
  checklists: any[];
  transportLegs: any[];
  accommodations: any[];
  syncQueue: any[];
  meta: Array<{ key: string; value: any; updatedAt: string }>;
} = {
  trips: [],
  itineraryDays: [],
  itineraryItems: [],
  expenses: [],
  bookings: [],
  documents: [],
  notes: [],
  places: [],
  checklists: [],
  transportLegs: [],
  accommodations: [],
  syncQueue: [],
  meta: [],
};

let failAtStep: 'trips' | 'itineraryDays' | 'itineraryItems' | 'meta' | 'syncQueue' | null = null;

// Mock Dexie db & queueOfflineChange
vi.mock('@/lib/db', async importOriginal => {
  const actual = await importOriginal<typeof import('@/lib/db')>();

  const createMockTable = (name: keyof typeof mockStorage) => ({
    where: (field: string) => ({
      equals: (val: any) => ({
        count: async () => (mockStorage[name] as any[]).filter(item => item[field] === val).length,
        delete: async () => {
          mockStorage[name] = (mockStorage[name] as any[]).filter(item => item[field] !== val) as any;
        },
        toArray: async () => (mockStorage[name] as any[]).filter(item => item[field] === val),
      }),
      anyOf: (vals: any[]) => ({
        count: async () => (mockStorage[name] as any[]).filter(item => vals.includes(item[field])).length,
        toArray: async () => (mockStorage[name] as any[]).filter(item => vals.includes(item[field])),
      }),
    }),
    get: async (id: string) =>
      (mockStorage[name] as any[]).find(item => item.id === id || item.key === id) || null,
    put: async (record: any) => {
      if (failAtStep === name) {
        throw new Error(`Simulated failure during ${name} put`);
      }
      const idx = (mockStorage[name] as any[]).findIndex(
        item =>
          (record.id && item.id === record.id) ||
          (record.key && item.key === record.key)
      );
      if (idx >= 0) (mockStorage[name] as any[])[idx] = record;
      else (mockStorage[name] as any[]).push(record);
      return record.id || record.key;
    },
    bulkPut: async (records: any[]) => {
      if (failAtStep === name) {
        throw new Error(`Simulated failure during ${name} bulkPut`);
      }
      for (const record of records) {
        const idx = (mockStorage[name] as any[]).findIndex(
          item =>
            (record.id && item.id === record.id) ||
            (record.key && item.key === record.key)
        );
        if (idx >= 0) (mockStorage[name] as any[])[idx] = record;
        else (mockStorage[name] as any[]).push(record);
      }
    },
    update: async (id: string, changes: any) => {
      const idx = (mockStorage[name] as any[]).findIndex(item => item.id === id);
      if (idx >= 0) {
        (mockStorage[name] as any[])[idx] = { ...(mockStorage[name] as any[])[idx], ...changes };
      }
    },
    delete: async (id: string) => {
      mockStorage[name] = (mockStorage[name] as any[]).filter(
        item => item.id !== id && item.key !== id
      ) as any;
    },
    toArray: async () => [...(mockStorage[name] as any[])],
    clear: async () => {
      mockStorage[name] = [] as any;
    },
  });

  const mockDb: any = {
    trips: createMockTable('trips'),
    itineraryDays: createMockTable('itineraryDays'),
    itineraryItems: createMockTable('itineraryItems'),
    expenses: createMockTable('expenses'),
    bookings: createMockTable('bookings'),
    documents: createMockTable('documents'),
    notes: createMockTable('notes'),
    places: createMockTable('places'),
    checklists: createMockTable('checklists'),
    transportLegs: createMockTable('transportLegs'),
    accommodations: createMockTable('accommodations'),
    syncQueue: createMockTable('syncQueue'),
    meta: createMockTable('meta'),
    transaction: async (_mode: string, _tables: any[], callback: () => Promise<any>) => {
      // Snapshot state for rollback simulation
      const snapshot = {
        trips: JSON.parse(JSON.stringify(mockStorage.trips)),
        itineraryDays: JSON.parse(JSON.stringify(mockStorage.itineraryDays)),
        itineraryItems: JSON.parse(JSON.stringify(mockStorage.itineraryItems)),
        expenses: JSON.parse(JSON.stringify(mockStorage.expenses)),
        documents: JSON.parse(JSON.stringify(mockStorage.documents)),
        notes: JSON.parse(JSON.stringify(mockStorage.notes)),
        meta: JSON.parse(JSON.stringify(mockStorage.meta)),
        syncQueue: JSON.parse(JSON.stringify(mockStorage.syncQueue)),
      };

      try {
        return await callback();
      } catch (err) {
        // Rollback state on error
        mockStorage.trips = snapshot.trips;
        mockStorage.itineraryDays = snapshot.itineraryDays;
        mockStorage.itineraryItems = snapshot.itineraryItems;
        mockStorage.expenses = snapshot.expenses;
        mockStorage.documents = snapshot.documents;
        mockStorage.notes = snapshot.notes;
        mockStorage.meta = snapshot.meta;
        mockStorage.syncQueue = snapshot.syncQueue;
        throw err;
      }
    },
  };

  return {
    ...actual,
    db: mockDb,
    queueOfflineChange: async (entity: string, action: string, recordId: string, payload: any) => {
      if (failAtStep === 'syncQueue') {
        throw new Error('Simulated failure during syncQueue write');
      }
      mockStorage.syncQueue.push({
        id: `queue-${Date.now()}-${Math.random()}`,
        entity,
        action,
        recordId,
        payload,
        status: 'pending',
        timestamp: new Date().toISOString(),
      });
    },
  };
});

// ---------------------------------------------------------------------------
// Sample Test Fixtures
// ---------------------------------------------------------------------------

const validExportFixture: BharatOneYatraTripExportV1 = {
  format: 'bharatone-yatra-v1',
  exportId: 'a1b2c3d4-e5f6-4a1b-8c2d-3e4f5a6b7c8d',
  exportedAt: '2026-11-01T10:00:00.000Z',
  source: 'BharatOne Travel Platform',
  generator: 'ai-grounded-engine',
  trip: {
    title: 'Varanasi Sacred Pilgrimage & Ganga Aarti',
    origin: 'Hyderabad',
    destination: 'Varanasi',
    durationDays: 3,
    startDate: '2026-11-17',
    endDate: '2026-11-19',
    estimatedBudgetINR: 18500,
    travelStyle: 'Pilgrim',
    notes: 'Verified temple timings with local trust schedules.',
  },
  days: [
    {
      dayNumber: 1,
      date: '2026-11-17',
      title: 'Arrival & Ganga Aarti',
      themeType: 'Temple',
      location: 'Varanasi, Uttar Pradesh',
      details: 'Arrive in Varanasi and participate in evening Dashashwamedh Ghat Aarti.',
      tasks: [
        {
          title: 'Hotel Check-in & Rest',
          itemType: 'Rest',
          timeSlot: 'Afternoon',
          timeEstimate: '02:00 PM',
          location: 'Godowlia Chowk',
          sortOrder: 1,
        },
        {
          title: 'Dashashwamedh Ghat Ganga Aarti',
          itemType: 'Darshan',
          timeSlot: 'Evening',
          timeEstimate: '06:30 PM',
          location: 'Dashashwamedh Ghat',
          notes: 'Arrive 45 mins early for riverbank seating.',
          estimatedCost: 200,
          isMandatoryDarshan: true,
          sortOrder: 2,
        },
      ],
      stayRecommendation: {
        name: 'Kashi Dharamshala Trust',
        category: 'Dharamshala',
        estimatedTariffINR: 1200,
        bookingGuidance: 'Walk-in booking available at reception desk.',
      },
    },
    {
      dayNumber: 2,
      date: '2026-11-18',
      title: 'Kashi Vishwanath Sanctum Darshan',
      themeType: 'Temple',
      location: 'Varanasi, Uttar Pradesh',
      details: 'Early morning Mangala Aarti followed by temple corridor tour.',
      tasks: [
        {
          title: 'Shri Kashi Vishwanath Darshan',
          itemType: 'Darshan',
          timeSlot: 'Morning',
          timeEstimate: '05:30 AM',
          location: 'Vishwanath Gali',
          notes: 'Traditional dress code strictly enforced.',
          estimatedCost: 500,
          isMandatoryDarshan: true,
          sortOrder: 1,
        },
        {
          title: 'Annapurna Mandir Visit',
          itemType: 'Darshan',
          timeSlot: 'Morning',
          timeEstimate: '09:00 AM',
          location: 'Adjacent to Vishwanath Temple',
          sortOrder: 2,
        },
        {
          title: 'Prasad Mahaprasad Lunch',
          itemType: 'Meal',
          timeSlot: 'Afternoon',
          timeEstimate: '12:30 PM',
          location: 'Annapurna Dining Hall',
          estimatedCost: 150,
          sortOrder: 3,
        },
      ],
      stayRecommendation: {
        name: 'Kashi Dharamshala Trust',
        category: 'Dharamshala',
        estimatedTariffINR: 1200,
      },
    },
    {
      dayNumber: 3,
      date: '2026-11-19',
      title: 'Sarnath Excursion & Departure',
      themeType: 'Sightseeing',
      location: 'Sarnath, Uttar Pradesh',
      details: 'Visit Dhamek Stupa and return to Varanasi junction for departure.',
      tasks: [
        {
          title: 'Dhamek Stupa & Archaeological Museum',
          itemType: 'Sightseeing',
          timeSlot: 'Morning',
          timeEstimate: '09:30 AM',
          location: 'Sarnath',
          estimatedCost: 300,
          sortOrder: 1,
        },
        {
          title: 'Departure Transfer to Varanasi Junction',
          itemType: 'Travel',
          timeSlot: 'Evening',
          timeEstimate: '05:00 PM',
          location: 'Varanasi Cantt Station',
          sortOrder: 2,
        },
      ],
    },
  ],
  budget: {
    totalEstimatedCostINR: 15200,
    budgetCeilingINR: 18500,
    isWithinBudget: true,
    categories: [
      { category: 'Accommodation', amountINR: 2400, percentage: 16 },
      { category: 'Transport', amountINR: 8500, percentage: 56 },
      { category: 'Darshan & Temple', amountINR: 2300, percentage: 15 },
      { category: 'Food', amountINR: 2000, percentage: 13 },
    ],
  },
  grounding: {
    isGrounded: true,
    destinationVerified: true,
    groundedAttractionsCount: 4,
    groundedHotelsCount: 1,
    disclaimer:
      'Timings and guidelines are grounded in local records. Please confirm temple aarti schedules locally.',
  },
};

// ---------------------------------------------------------------------------
// Test Suites
// ---------------------------------------------------------------------------

describe('BharatOne -> YATRA Secure Import Engine & Validation', () => {
  beforeEach(() => {
    mockStorage.trips = [];
    mockStorage.itineraryDays = [];
    mockStorage.itineraryItems = [];
    mockStorage.expenses = [];
    mockStorage.bookings = [];
    mockStorage.documents = [];
    mockStorage.notes = [];
    mockStorage.syncQueue = [];
    mockStorage.meta = [];
  });

  // =========================================================================
  // 1. Parser & Zod Schema Validation
  // =========================================================================
  describe('1. Parser & Zod Schema Validation', () => {
    it('1.1 parses and validates a complete valid 3-day fixture', () => {
      const jsonStr = JSON.stringify(validExportFixture);
      const result = parseBharatOneExportJSON(jsonStr);

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data?.format).toBe('bharatone-yatra-v1');
      expect(result.data?.exportId).toBe(validExportFixture.exportId);
      expect(result.data?.trip.title).toBe(validExportFixture.trip.title);
      expect(result.data?.days).toHaveLength(3);
    });

    it('1.2 rejects payloads exceeding 512 KB pre-parse limit', () => {
      // Create a payload larger than 512 KB (512 * 1024 bytes)
      const bigString = 'x'.repeat(MAX_IMPORT_SIZE_BYTES + 100);
      const oversizedPayload = {
        ...validExportFixture,
        trip: {
          ...validExportFixture.trip,
          notes: bigString,
        },
      };
      const jsonStr = JSON.stringify(oversizedPayload);
      const result = parseBharatOneExportJSON(jsonStr);

      expect(result.success).toBe(false);
      expect(result.error).toContain('exceeds maximum allowed size of 512 KB');
    });

    it('1.3 rejects invalid or unsupported format identifier', () => {
      const invalidFormat = {
        ...validExportFixture,
        format: 'unsupported-format-v2',
      };
      const result = parseBharatOneExportJSON(JSON.stringify(invalidFormat));

      expect(result.success).toBe(false);
      expect(result.error).toContain('does not match the BharatOne Yatra v1 export schema');
      expect(result.errorDetails?.some(d => d.includes('format'))).toBe(true);
    });

    it('1.4 rejects non-RFC 4122 v4 UUIDs in exportId', () => {
      const invalidUUID = {
        ...validExportFixture,
        exportId: 'not-a-valid-uuid-1234',
      };
      const result = parseBharatOneExportJSON(JSON.stringify(invalidUUID));

      expect(result.success).toBe(false);
      expect(result.errorDetails?.some(d => d.includes('exportId'))).toBe(true);
    });

    it('1.5 rejects negative budget figures and invalid durations', () => {
      const invalidBudget = {
        ...validExportFixture,
        trip: {
          ...validExportFixture.trip,
          estimatedBudgetINR: -500,
          durationDays: 45, // Exceeds max 30
        },
      };
      const result = parseBharatOneExportJSON(JSON.stringify(invalidBudget));

      expect(result.success).toBe(false);
      expect(result.errorDetails?.some(d => d.includes('estimatedBudgetINR'))).toBe(true);
      expect(result.errorDetails?.some(d => d.includes('durationDays'))).toBe(true);
    });

    it('1.6 rejects payload when endDate is before startDate', () => {
      const invalidDates = {
        ...validExportFixture,
        trip: {
          ...validExportFixture.trip,
          startDate: '2026-11-20',
          endDate: '2026-11-15', // earlier than startDate
        },
      };
      const result = parseBharatOneExportJSON(JSON.stringify(invalidDates));

      expect(result.success).toBe(false);
      expect(result.errorDetails?.some(d => d.includes('endDate'))).toBe(true);
    });

    it('1.7 trims whitespace and handles optional missing dates gracefully', () => {
      const optionalDates = {
        ...validExportFixture,
        trip: {
          title: '  Varanasi Darshan  ',
          origin: '  Hyderabad  ',
          destination: '  Varanasi  ',
          durationDays: 3,
          estimatedBudgetINR: 12000,
          travelStyle: 'Pilgrim',
        },
        days: [
          {
            dayNumber: 1,
            title: 'Arrival',
            themeType: 'Temple',
            location: 'Varanasi',
            tasks: [
              {
                title: 'Temple Visit',
                itemType: 'Darshan',
                sortOrder: 1,
              },
            ],
          },
        ],
      };
      const result = parseBharatOneExportJSON(JSON.stringify(optionalDates));

      expect(result.success).toBe(true);
      expect(result.data?.trip.title).toBe('Varanasi Darshan');
      expect(result.data?.trip.origin).toBe('Hyderabad');
      expect(result.data?.trip.destination).toBe('Varanasi');
      expect(result.data?.trip.startDate).toBeUndefined();
    });
  });

  // =========================================================================
  // 2. Date Calculation Helpers
  // =========================================================================
  describe('2. Date Calculation Helpers', () => {
    it('2.1 calculates day dates accurately across month boundaries', () => {
      const startDate = '2026-11-29';
      expect(calculateDayDate(startDate, 1)).toBe('2026-11-29');
      expect(calculateDayDate(startDate, 2)).toBe('2026-11-30');
      expect(calculateDayDate(startDate, 3)).toBe('2026-12-01');
      expect(calculateDayDate(startDate, 4)).toBe('2026-12-02');
    });

    it('2.2 calculates trip end date accurately from duration', () => {
      expect(calculateEndDate('2026-11-17', 3)).toBe('2026-11-19');
      expect(calculateEndDate('2026-11-01', 1)).toBe('2026-11-01');
      expect(calculateEndDate('2026-11-01', 10)).toBe('2026-11-10');
    });
  });

  // =========================================================================
  // 3. Deduplication Check via db.meta
  // =========================================================================
  describe('3. Deduplication Check via db.meta', () => {
    it('3.1 reports not duplicate when exportId is new', async () => {
      const dup = await checkDuplicateImport(validExportFixture.exportId);
      expect(dup.isDuplicate).toBe(false);
      expect(dup.existingTripId).toBeUndefined();
    });

    it('3.2 detects duplicate import when exportId exists in db.meta and trip exists in db.trips', async () => {
      const existingTripId = 'e1e2e3e4-0000-4000-8000-000000000001';
      mockStorage.trips.push({
        id: existingTripId,
        title: 'Original Varanasi Pilgrimage',
        origin: 'Hyderabad',
        destination: 'Varanasi',
        startDate: '2026-11-17',
        endDate: '2026-11-19',
        totalBudget: 18500,
        emergencyReserve: 2775,
        openingCash: 0,
        isActive: true,
        createdAt: '2026-11-01T08:00:00.000Z',
        updatedAt: '2026-11-01T08:00:00.000Z',
      });

      mockStorage.meta.push({
        key: `imported_export_${validExportFixture.exportId}`,
        value: {
          exportId: validExportFixture.exportId,
          tripId: existingTripId,
          importedAt: '2026-11-01T08:00:00.000Z',
          title: 'Original Varanasi Pilgrimage',
        },
        updatedAt: '2026-11-01T08:00:00.000Z',
      });

      const dup = await checkDuplicateImport(validExportFixture.exportId);
      expect(dup.isDuplicate).toBe(true);
      expect(dup.existingTripId).toBe(existingTripId);
      expect(dup.existingTitle).toBe('Original Varanasi Pilgrimage');
      expect(dup.importedAt).toBe('2026-11-01T08:00:00.000Z');
    });

    it('3.3 treats as not duplicate if trip was deleted even if meta entry lingered', async () => {
      mockStorage.meta.push({
        key: `imported_export_${validExportFixture.exportId}`,
        value: {
          exportId: validExportFixture.exportId,
          tripId: 'deleted-trip-uuid',
          importedAt: '2026-11-01T08:00:00.000Z',
        },
        updatedAt: '2026-11-01T08:00:00.000Z',
      });

      const dup = await checkDuplicateImport(validExportFixture.exportId);
      expect(dup.isDuplicate).toBe(false);
    });
  });

  // =========================================================================
  // 4. Atomic Dexie Import Transaction & Non-Destructive Invariant
  // =========================================================================
  describe('4. Atomic Dexie Import Transaction & Non-Destructive Invariant', () => {
    it('4.1 atomically imports as new trip and preserves sequence and foreign keys', async () => {
      const result = await importBharatOneTrip(validExportFixture, { mode: 'new_trip' });

      expect(result.success).toBe(true);
      expect(result.trip).toBeDefined();
      expect(result.daysCount).toBe(3);
      expect(result.itemsCount).toBe(7); // 2 + 3 + 2 = 7 tasks total

      // Check trip in mockStorage
      const storedTrip = mockStorage.trips.find(t => t.id === result.trip.id);
      expect(storedTrip).toBeDefined();
      expect(storedTrip?.title).toBe(validExportFixture.trip.title);
      expect(storedTrip?.totalBudget).toBe(18500);
      expect(storedTrip?.emergencyReserve).toBe(Math.round(18500 * 0.15));
      expect(storedTrip?.notes).toContain(`[BharatOne Import: ${validExportFixture.exportId}]`);

      // Check days in mockStorage
      const storedDays = mockStorage.itineraryDays.filter(d => d.tripId === result.trip.id);
      expect(storedDays).toHaveLength(3);
      expect(storedDays[0].dayNumber).toBe(1);
      expect(storedDays[1].dayNumber).toBe(2);
      expect(storedDays[2].dayNumber).toBe(3);

      // Check stay recommendation on day 1
      expect(storedDays[0].accommodationPlan).toContain('Kashi Dharamshala Trust');
      expect(storedDays[0].accommodationPlan).toContain('₹1200/night');
      expect(storedDays[0].accommodationStatus).toBe('Estimated');

      // Check items and foreign key associations
      const storedItems = mockStorage.itineraryItems.filter(i => i.tripId === result.trip.id);
      expect(storedItems).toHaveLength(7);
      for (const item of storedItems) {
        expect(item.tripId).toBe(result.trip.id);
        expect(item.needsVerification).toBe(true); // Safety rule invariant
        expect(storedDays.some(d => d.id === item.dayId)).toBe(true);
      }

      // Check meta entry
      const meta = mockStorage.meta.find(m => m.key === `imported_export_${validExportFixture.exportId}`);
      expect(meta).toBeDefined();
      expect(meta?.value.tripId).toBe(result.trip.id);
    });

    it('4.2 strictly preserves existing user expenses, documents, bookings, and notes (NON-DESTRUCTIVE)', async () => {
      // Pre-populate user records
      const existingTripId = 'user-trip-1234';
      const existingExpense: Expense = {
        id: 'exp-001',
        tripId: existingTripId,
        date: '2026-11-15',
        title: 'Train Ticket AC 2 Tier',
        amount: 3200,
        category: 'Transport',
        paymentMethod: 'UPI',
        isCashInflow: false,
        createdAt: '2026-11-15T00:00:00Z',
        updatedAt: '2026-11-15T00:00:00Z',
      };
      const existingDoc: BookingDocument = {
        id: 'doc-001',
        tripId: existingTripId,
        title: 'Confirmed IRCTC E-Ticket',
        docType: 'Train Ticket',
        fileName: 'ticket.pdf',
        offlineCached: true,
        createdAt: '2026-11-15T00:00:00Z',
        updatedAt: '2026-11-15T00:00:00Z',
      };
      const existingNote: TripNote = {
        id: 'note-001',
        tripId: existingTripId,
        title: 'Pandit Contact Number',
        content: 'Call Sharmaji before reaching Manikarnika',
        category: 'Contact',
        createdAt: '2026-11-15T00:00:00Z',
        updatedAt: '2026-11-15T00:00:00Z',
      };

      mockStorage.expenses.push(existingExpense);
      mockStorage.documents.push(existingDoc);
      mockStorage.notes.push(existingNote);

      // Perform import
      await importBharatOneTrip(validExportFixture, { mode: 'new_trip' });

      // Invariant: User-owned tables must remain 100% untouched
      expect(mockStorage.expenses).toHaveLength(1);
      expect(mockStorage.expenses[0]).toEqual(existingExpense);
      expect(mockStorage.documents).toHaveLength(1);
      expect(mockStorage.documents[0]).toEqual(existingDoc);
      expect(mockStorage.notes).toHaveLength(1);
      expect(mockStorage.notes[0]).toEqual(existingNote);
    });

    it('4.3 rejects in-place schedule update attempts for cloud sync safety and data integrity', async () => {
      await expect(
        importBharatOneTrip(validExportFixture, { mode: 'update_schedule' as any })
      ).rejects.toThrow('In-place itinerary schedule update is disabled');
    });

    it('4.4 blocks duplicate re-imports of the exact same exportId', async () => {
      // First import succeeds
      await importBharatOneTrip(validExportFixture);

      // Attempting to re-import the exact same exportId fails with clear error
      await expect(
        importBharatOneTrip(validExportFixture)
      ).rejects.toThrow('Duplicate imports of the same export are blocked');
    });

    it('4.5 safely imports different exportId with colliding title as separate disambiguated trip without replacing original', async () => {
      // First trip exists
      await importBharatOneTrip(validExportFixture);

      // Second plan with DIFFERENT exportId but SAME title
      const secondPlan: BharatOneYatraTripExportV1 = {
        ...validExportFixture,
        exportId: 'b2c3d4e5-f6a1-4b2c-8d3e-4f5a6b7c8d9e',
      };

      const result2 = await importBharatOneTrip(secondPlan);
      expect(result2.success).toBe(true);
      expect(result2.trip.title).toBe(`${validExportFixture.trip.title} (Imported)`);

      // Both trips coexist independently in Dexie
      expect(mockStorage.trips).toHaveLength(2);
      expect(mockStorage.trips[0].title).toBe(validExportFixture.trip.title);
      expect(mockStorage.trips[1].title).toBe(`${validExportFixture.trip.title} (Imported)`);
    });

    it('4.6 rolls back changes if failure occurs during trip insertion', async () => {
      failAtStep = 'trips';
      await expect(importBharatOneTrip(validExportFixture)).rejects.toThrow('Simulated failure during trips put');
      expect(mockStorage.trips).toHaveLength(0);
      expect(mockStorage.itineraryDays).toHaveLength(0);
      expect(mockStorage.itineraryItems).toHaveLength(0);
      expect(mockStorage.meta).toHaveLength(0);
    });

    it('4.7 rolls back changes if failure occurs during day insertion', async () => {
      failAtStep = 'itineraryDays';
      await expect(importBharatOneTrip(validExportFixture)).rejects.toThrow('Simulated failure during itineraryDays bulkPut');
      expect(mockStorage.trips).toHaveLength(0);
      expect(mockStorage.itineraryDays).toHaveLength(0);
      expect(mockStorage.itineraryItems).toHaveLength(0);
      expect(mockStorage.meta).toHaveLength(0);
    });

    it('4.8 rolls back changes if failure occurs during item insertion', async () => {
      failAtStep = 'itineraryItems';
      await expect(importBharatOneTrip(validExportFixture)).rejects.toThrow('Simulated failure during itineraryItems bulkPut');
      expect(mockStorage.trips).toHaveLength(0);
      expect(mockStorage.itineraryDays).toHaveLength(0);
      expect(mockStorage.itineraryItems).toHaveLength(0);
      expect(mockStorage.meta).toHaveLength(0);
    });

    it('4.9 rolls back changes if failure occurs during meta marker write (zero false duplicate marker)', async () => {
      failAtStep = 'meta';
      await expect(importBharatOneTrip(validExportFixture)).rejects.toThrow('Simulated failure during meta put');
      expect(mockStorage.trips).toHaveLength(0);
      expect(mockStorage.itineraryDays).toHaveLength(0);
      expect(mockStorage.itineraryItems).toHaveLength(0);
      expect(mockStorage.meta).toHaveLength(0);

      // Verify no lingering duplicate marker
      const dup = await checkDuplicateImport(validExportFixture.exportId);
      expect(dup.isDuplicate).toBe(false);
    });

    it('4.10 rolls back changes if failure occurs during syncQueue write', async () => {
      failAtStep = 'syncQueue';
      await expect(
        importBharatOneTrip(validExportFixture, { activeUserId: '00000000-0000-4000-a000-000000000099' })
      ).rejects.toThrow('Simulated failure during syncQueue write');
      expect(mockStorage.trips).toHaveLength(0);
      expect(mockStorage.itineraryDays).toHaveLength(0);
      expect(mockStorage.itineraryItems).toHaveLength(0);
      expect(mockStorage.meta).toHaveLength(0);
      expect(mockStorage.syncQueue).toHaveLength(0);
    });

    it('4.11 permits successful re-import after a failed rolled-back transaction without false duplicate markers', async () => {
      failAtStep = 'itineraryItems';
      await expect(importBharatOneTrip(validExportFixture)).rejects.toThrow();
      failAtStep = null;

      // Re-import succeeds completely
      const retryResult = await importBharatOneTrip(validExportFixture);
      expect(retryResult.success).toBe(true);
      expect(mockStorage.trips).toHaveLength(1);
      expect(mockStorage.itineraryDays).toHaveLength(3);
      expect(mockStorage.itineraryItems).toHaveLength(7);
    });
  });

  // =========================================================================
  // 5. Offline & Cloud Sync Alignment
  // =========================================================================
  describe('5. Offline & Cloud Sync Alignment', () => {
    it('5.1 imports cleanly in offline mode without userId and without queueing sync', async () => {
      const result = await importBharatOneTrip(validExportFixture, {
        mode: 'new_trip',
        activeUserId: undefined,
      });

      expect(result.success).toBe(true);
      expect(result.trip.userId).toBeUndefined();
      expect(mockStorage.syncQueue).toHaveLength(0);
    });

    it('5.2 queues sync operations when authenticated with userId', async () => {
      const userId = '00000000-0000-4000-a000-000000000099';
      const result = await importBharatOneTrip(validExportFixture, {
        mode: 'new_trip',
        activeUserId: userId,
      });

      expect(result.success).toBe(true);
      expect(result.trip.userId).toBe(userId);

      // Verify syncQueue has 1 trip + 3 days + 7 items = 11 queued events
      expect(mockStorage.syncQueue).toHaveLength(11);

      const tripQueueItem = mockStorage.syncQueue.find(q => q.entity === 'trips');
      expect(tripQueueItem).toBeDefined();
      expect(tripQueueItem.payload.userId).toBe(userId);

      const dayQueueItems = mockStorage.syncQueue.filter(q => q.entity === 'itineraryDays');
      expect(dayQueueItems).toHaveLength(3);

      const itemQueueItems = mockStorage.syncQueue.filter(q => q.entity === 'itineraryItems');
      expect(itemQueueItems).toHaveLength(7);
    });
  });

  // =========================================================================
  // 6. Interactive Preview Modal Rendering (Static Markup)
  // =========================================================================
  describe('6. Interactive Preview Modal Rendering', () => {
    it('6.1 returns null when isOpen is false', () => {
      const html = renderToStaticMarkup(
        React.createElement(BharatOneImportModal, {
          isOpen: false,
          exportData: validExportFixture,
          onClose: () => { },
          onConfirmImport: () => { },
        })
      );
      expect(html).toBe('');
    });

    it('6.2 renders complete preview with route, dates, budget, activities, and safety guarantee', () => {
      const html = renderToStaticMarkup(
        React.createElement(BharatOneImportModal, {
          isOpen: true,
          exportData: validExportFixture,
          onClose: () => { },
          onConfirmImport: () => { },
        })
      );

      // Title & badges
      expect(html).toContain('Varanasi Sacred Pilgrimage &amp; Ganga Aarti');
      expect(html).toContain('BharatOne Itinerary');
      expect(html).toContain('Grounded AI Engine');

      // Route & metrics
      expect(html).toContain('Hyderabad');
      expect(html).toContain('Varanasi');
      expect(html).toContain('3 Days');
      expect(html).toContain('18,500');
      expect(html).toContain('7 Plan Items');

      // Daily schedule items
      expect(html).toContain('Arrival &amp; Ganga Aarti');
      expect(html).toContain('Kashi Vishwanath Sanctum Darshan');
      expect(html).toContain('Sarnath Excursion &amp; Departure');

      // Safety invariant
      expect(html).toContain('Offline Vault Protection Guarantee');
      expect(html).toContain('never alters, overwrites, or deletes your personal recorded expenses');

      // Actions
      expect(html).toContain('Cancel');
      expect(html).toContain('Confirm &amp; Add to My Vault');
    });

    it('6.3 renders duplicate warning banner and "View Trip in Vault" button when same exportId is detected', () => {
      const html = renderToStaticMarkup(
        React.createElement(BharatOneImportModal, {
          isOpen: true,
          exportData: validExportFixture,
          isDuplicate: true,
          duplicateMeta: {
            existingTripId: 'trip-1234',
            existingTitle: 'Prior Varanasi Vault Record',
            importedAt: '2026-11-01T08:00:00.000Z',
          },
          onClose: () => { },
          onConfirmImport: () => { },
        })
      );

      // Duplicate alert
      expect(html).toContain('Itinerary Already in Vault');
      expect(html).toContain('Prior Varanasi Vault Record');
      expect(html).toContain('re-importing the same export file is blocked');

      // Blocked confirm, provides View Trip in Vault
      expect(html).toContain('View Trip in Vault');
      expect(html).toContain('Close');
      expect(html).not.toContain('Confirm &amp; Add to My Vault');
    });

    it('6.4 renders separate trip info banner and disambiguated title when title collision is detected', () => {
      const html = renderToStaticMarkup(
        React.createElement(BharatOneImportModal, {
          isOpen: true,
          exportData: validExportFixture,
          isDuplicate: false,
          hasTitleCollision: true,
          collidingTripTitle: 'Varanasi Sacred Pilgrimage & Ganga Aarti',
          suggestedTitle: 'Varanasi Sacred Pilgrimage & Ganga Aarti (Imported)',
          onClose: () => { },
          onConfirmImport: () => { },
        })
      );

      // Informational banner
      expect(html).toContain('Separate Vault Trip');
      expect(html).toContain('Your existing trip remains completely untouched');
      expect(html).toContain('Varanasi Sacred Pilgrimage &amp; Ganga Aarti (Imported)');

      // Confirm button is available
      expect(html).toContain('Confirm &amp; Add to My Vault');
    });
  });
});
