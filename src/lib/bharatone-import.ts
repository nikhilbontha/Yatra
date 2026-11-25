/**
 * BharatOne -> YATRA Secure Itinerary Import Engine
 *
 * Implements strict Zod validation, pre-parse 512 KB file limits,
 * deduplication checks against db.meta, and atomic non-destructive
 * Dexie transactions to import `bharatone-yatra-v1` exports into YATRA.
 */

import { z } from 'zod';
import { db, queueOfflineChange } from './db';
import { generateUUID } from './uuid';
import { Trip, ItineraryDay, ItineraryItem, DayThemeType } from '@/types/trip';

export const MAX_IMPORT_SIZE_BYTES = 512 * 1024; // 512 KB pre-parse ceiling
export const SUPPORTED_FORMAT = 'bharatone-yatra-v1' as const;

// ---------------------------------------------------------------------------
// 1. Zod Validation Schemas
// ---------------------------------------------------------------------------

const taskSchema = z.object({
  title: z.string().trim().min(1, 'Task title is required').max(200),
  itemType: z.enum(['Darshan', 'Travel', 'Sightseeing', 'Task', 'Rest', 'Meal']),
  timeSlot: z.enum(['Morning', 'Afternoon', 'Evening', 'Night']).optional(),
  timeEstimate: z.string().trim().max(50).optional(),
  location: z.string().trim().max(200).optional(),
  notes: z.string().trim().max(2000).optional(),
  estimatedCost: z.number().int().min(0).optional(),
  isMandatoryDarshan: z.boolean().optional(),
  attractionId: z.string().trim().optional(),
  sortOrder: z.number().int().min(0),
});

const stayRecommendationSchema = z.object({
  name: z.string().trim().min(1).max(200),
  category: z.string().trim().max(100),
  estimatedTariffINR: z.number().int().min(0),
  bookingGuidance: z.string().trim().max(1000).optional(),
});

const daySchema = z.object({
  dayNumber: z.number().int().positive('Day number must be at least 1').max(30),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Valid date required (YYYY-MM-DD)').optional(),
  title: z.string().trim().min(1, 'Day title is required').max(200),
  themeType: z.enum(['Temple', 'Sightseeing', 'Transport', 'Personal']).default('Temple'),
  location: z.string().trim().max(200),
  details: z.string().trim().max(1000).optional(),
  tasks: z.array(taskSchema).max(50),
  stayRecommendation: stayRecommendationSchema.optional(),
});

const budgetCategorySchema = z.object({
  category: z.string().trim().max(100),
  amountINR: z.number().int().min(0),
  percentage: z.number().min(0).max(100),
});

const budgetSchema = z.object({
  totalEstimatedCostINR: z.number().int().min(0),
  budgetCeilingINR: z.number().int().min(0),
  isWithinBudget: z.boolean(),
  categories: z.array(budgetCategorySchema).optional(),
});

const groundingSchema = z.object({
  isGrounded: z.boolean(),
  destinationVerified: z.boolean(),
  groundedAttractionsCount: z.number().int().min(0),
  groundedHotelsCount: z.number().int().min(0),
  disclaimer: z.string().trim().max(1000),
});

const tripSchema = z.object({
  title: z.string().trim().min(2, 'Trip title must be at least 2 characters').max(200),
  origin: z.string().trim().min(2, 'Origin must be at least 2 characters').max(100),
  destination: z.string().trim().min(2, 'Destination must be at least 2 characters').max(100),
  durationDays: z.number().int().min(1, 'Duration must be at least 1 day').max(30, 'Duration cannot exceed 30 days'),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Valid start date required (YYYY-MM-DD)').optional(),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Valid end date required (YYYY-MM-DD)').optional(),
  estimatedBudgetINR: z.number().int().min(0, 'Budget cannot be negative'),
  travelStyle: z.string().trim().max(100).default('Pilgrim'),
  notes: z.string().trim().max(1000).optional(),
});

export const bharatoneExportSchema = z.object({
  format: z.literal(SUPPORTED_FORMAT),
  exportId: z.string().uuid('exportId must be a valid RFC 4122 v4 UUID'),
  exportedAt: z.string().datetime({ message: 'exportedAt must be a valid ISO 8601 UTC timestamp' }).or(z.string().regex(/^\d{4}-\d{2}-\d{2}T/)),
  source: z.literal('BharatOne Travel Platform'),
  generator: z.enum(['ai-grounded-engine', 'ai-provider', 'deterministic-engine']),
  trip: tripSchema,
  days: z.array(daySchema).min(1, 'At least 1 day is required').max(30, 'At most 30 days allowed'),
  budget: budgetSchema.optional(),
  grounding: groundingSchema,
}).refine(data => {
  if (data.trip.startDate && data.trip.endDate) {
    return data.trip.endDate >= data.trip.startDate;
  }
  return true;
}, {
  message: 'End date must be on or after start date',
  path: ['trip', 'endDate'],
});

export type BharatOneYatraTripExportV1 = z.infer<typeof bharatoneExportSchema>;

// ---------------------------------------------------------------------------
// 2. Date Calculation Helpers
// ---------------------------------------------------------------------------

/**
 * Calculate YYYY-MM-DD from a start date string and day offset (1-based dayNumber).
 */
export function calculateDayDate(startDateStr: string, dayNumber: number): string {
  const parts = startDateStr.split('-').map(Number);
  const date = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  date.setUTCDate(date.getUTCDate() + (dayNumber - 1));
  return date.toISOString().slice(0, 10);
}

/**
 * Calculate end date given start date and duration in days.
 */
export function calculateEndDate(startDateStr: string, durationDays: number): string {
  return calculateDayDate(startDateStr, durationDays);
}

// ---------------------------------------------------------------------------
// 3. File Parser & Validator
// ---------------------------------------------------------------------------

export interface ParseResult {
  success: boolean;
  data?: BharatOneYatraTripExportV1;
  error?: string;
  errorDetails?: string[];
}

/**
 * Parse and validate JSON string directly. Enforces 512 KB pre-parse limit.
 */
export function parseBharatOneExportJSON(jsonString: string): ParseResult {
  const byteLength = typeof TextEncoder !== 'undefined'
    ? new TextEncoder().encode(jsonString).length
    : Buffer.byteLength(jsonString, 'utf8');

  if (byteLength > MAX_IMPORT_SIZE_BYTES) {
    return {
      success: false,
      error: `File exceeds maximum allowed size of 512 KB (size: ${Math.round(byteLength / 1024)} KB)`,
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonString);
  } catch (err: any) {
    return {
      success: false,
      error: `Invalid JSON syntax: ${err.message || 'Unable to parse JSON file'}`,
    };
  }

  const validation = bharatoneExportSchema.safeParse(parsed);
  if (!validation.success) {
    const errorDetails = validation.error.issues.map(
      issue => `${issue.path.join('.') || 'root'}: ${issue.message}`
    );
    return {
      success: false,
      error: 'The selected file does not match the BharatOne Yatra v1 export schema.',
      errorDetails,
    };
  }

  return {
    success: true,
    data: validation.data as BharatOneYatraTripExportV1,
  };
}

/**
 * Read and validate user-selected File object.
 */
export async function parseBharatOneExportFile(file: File): Promise<ParseResult> {
  if (file.size > MAX_IMPORT_SIZE_BYTES) {
    return {
      success: false,
      error: `File exceeds maximum allowed size of 512 KB (size: ${Math.round(file.size / 1024)} KB)`,
    };
  }

  try {
    const text = await file.text();
    return parseBharatOneExportJSON(text);
  } catch (err: any) {
    return {
      success: false,
      error: `Failed to read file: ${err.message || 'Unknown read error'}`,
    };
  }
}

// ---------------------------------------------------------------------------
// 4. Deduplication Check via Dexie db.meta
// ---------------------------------------------------------------------------

export interface DuplicateCheckResult {
  isDuplicate: boolean;
  existingTripId?: string;
  importedAt?: string;
  existingTitle?: string;
  metaKey: string;
  hasTitleCollision?: boolean;
  collidingTripTitle?: string;
  suggestedTitle?: string;
}

/**
 * Checks whether this exportId has already been imported into YATRA,
 * or if a different exportId collides with an existing trip title.
 */
export async function checkDuplicateImport(
  exportId: string,
  tripTitle?: string
): Promise<DuplicateCheckResult> {
  const metaKey = `imported_export_${exportId}`;
  const metaEntry = await db.meta.get(metaKey);

  // 1. Same-Export Check: exact exportId match
  if (metaEntry && metaEntry.value) {
    const { tripId, importedAt, title } = metaEntry.value;
    if (tripId) {
      const existingTrip = await db.trips.get(tripId);
      if (existingTrip) {
        return {
          isDuplicate: true,
          existingTripId: tripId,
          importedAt: importedAt || metaEntry.updatedAt,
          existingTitle: existingTrip.title || title,
          metaKey,
          hasTitleCollision: false,
          suggestedTitle: tripTitle?.trim(),
        };
      }
    }
  }

  // 2. Title Collision Check: different exportId, matching trip title
  if (tripTitle) {
    const trimmed = tripTitle.trim();
    const allTrips = await db.trips.toArray();
    const existingWithSameTitle = allTrips.find(
      t => t.title.toLowerCase() === trimmed.toLowerCase()
    );

    if (existingWithSameTitle) {
      const existingTitles = new Set(allTrips.map(t => t.title.toLowerCase()));
      let counter = 1;
      let candidate = `${trimmed} (Imported)`;
      while (existingTitles.has(candidate.toLowerCase())) {
        counter++;
        candidate = `${trimmed} (Imported ${counter})`;
      }
      return {
        isDuplicate: false,
        metaKey,
        hasTitleCollision: true,
        collidingTripTitle: existingWithSameTitle.title,
        suggestedTitle: candidate,
      };
    }
  }

  return {
    isDuplicate: false,
    metaKey,
    hasTitleCollision: false,
    suggestedTitle: tripTitle?.trim(),
  };
}

// ---------------------------------------------------------------------------
// 5. Atomic Import Engine (Dexie Transaction)
// ---------------------------------------------------------------------------

export interface ImportBharatOneOptions {
  mode?: 'new_trip';
  activeUserId?: string;
  setActive?: boolean;
}

export interface ImportBharatOneResult {
  success: boolean;
  trip: Trip;
  daysCount: number;
  itemsCount: number;
  mode: 'new_trip';
}

/**
 * Atomically imports a validated BharatOne export into YATRA's Dexie database.
 *
 * Invariants Guaranteed:
 * 1. Non-destructive: expenses, documents, bookings, notes, places, and checklists
 *    are NEVER deleted or modified.
 * 2. Deduplication safety: the same exportId cannot create a second import.
 * 3. Supabase RLS compatibility: trips gets valid UUID; child items omit user_id.
 * 4. Atomicity: single Dexie rw transaction guarantees zero partial or orphaned records.
 */
export async function importBharatOneTrip(
  exportData: BharatOneYatraTripExportV1,
  options: ImportBharatOneOptions = {}
): Promise<ImportBharatOneResult> {
  if ((options as any).mode === 'update_schedule') {
    throw new Error(
      'In-place itinerary schedule update is disabled for data integrity and cloud sync safety. Please import as a new trip.'
    );
  }

  // 1. Enforce deduplication invariant: same exportId must not create a second import
  const dupCheck = await checkDuplicateImport(exportData.exportId);
  if (dupCheck.isDuplicate) {
    throw new Error(
      `This itinerary has already been imported into your vault as "${dupCheck.existingTitle}". Duplicate imports of the same export are blocked.`
    );
  }

  const now = new Date().toISOString();

  // 2. Resolve trip dates
  const startDate = exportData.trip.startDate || now.slice(0, 10);
  const endDate = exportData.trip.endDate || calculateEndDate(startDate, exportData.trip.durationDays);

  const targetTripId = generateUUID();

  // 3. Resolve trip title with collision avoidance
  const allTrips = await db.trips.toArray();
  const existingTitles = new Set(allTrips.map(t => t.title.toLowerCase()));
  let targetTripTitle = exportData.trip.title.trim();

  if (existingTitles.has(targetTripTitle.toLowerCase())) {
    let counter = 1;
    let candidate = `${targetTripTitle} (Imported)`;
    while (existingTitles.has(candidate.toLowerCase())) {
      counter++;
      candidate = `${targetTripTitle} (Imported ${counter})`;
    }
    targetTripTitle = candidate;
  }

  // 4. Build Trip record
  const tripRecord: Trip = {
    id: targetTripId,
    userId: options.activeUserId,
    title: targetTripTitle,
    origin: exportData.trip.origin,
    destination: exportData.trip.destination,
    startDate,
    endDate,
    totalBudget: Math.round(exportData.trip.estimatedBudgetINR || 0),
    emergencyReserve: Math.round((exportData.trip.estimatedBudgetINR || 0) * 0.15),
    openingCash: 0,
    travelStyle: exportData.trip.travelStyle || 'Pilgrim',
    notes: [
      `[BharatOne Import: ${exportData.exportId}]`,
      exportData.trip.notes ? exportData.trip.notes : '',
      exportData.grounding?.disclaimer ? `Disclaimer: ${exportData.grounding.disclaimer}` : '',
    ].filter(Boolean).join('\n\n'),
    isActive: options.setActive !== false,
    createdAt: now,
    updatedAt: now,
  };

  // 5. Map Days and Activities
  const newDays: ItineraryDay[] = [];
  const newItems: ItineraryItem[] = [];

  const sortedDays = [...exportData.days].sort((a, b) => a.dayNumber - b.dayNumber);

  for (const day of sortedDays) {
    const dayId = generateUUID();
    const dayDate = day.date || calculateDayDate(startDate, day.dayNumber);

    let accommodationPlan: string | undefined;
    let accommodationStatus: 'Estimated' | undefined;

    if (day.stayRecommendation) {
      const stay = day.stayRecommendation;
      accommodationPlan = `${stay.name} (${stay.category}) — Est. ₹${stay.estimatedTariffINR}/night.${stay.bookingGuidance ? ' ' + stay.bookingGuidance : ''}`;
      accommodationStatus = 'Estimated';
    }

    const dayRecord: ItineraryDay = {
      id: dayId,
      tripId: targetTripId,
      dayNumber: day.dayNumber,
      date: dayDate,
      title: day.title,
      themeType: (day.themeType as DayThemeType) || 'Temple',
      location: day.location,
      details: day.details,
      status: 'Planned',
      planningStatus: 'Estimated',
      accommodationPlan,
      accommodationStatus,
      tasks: [], // tasks stored in db.itineraryItems
      createdAt: now,
      updatedAt: now,
    };

    newDays.push(dayRecord);

    const sortedTasks = [...day.tasks].sort((a, b) => a.sortOrder - b.sortOrder);

    for (const task of sortedTasks) {
      const itemId = generateUUID();
      const itemRecord: ItineraryItem = {
        id: itemId,
        tripId: targetTripId,
        dayId: dayId,
        title: task.title,
        itemType: task.itemType,
        timeEstimate: task.timeEstimate,
        location: task.location,
        notes: task.notes,
        sortOrder: task.sortOrder,
        estimatedCost: task.estimatedCost,
        costStatus: task.estimatedCost !== undefined ? 'Estimated' : undefined,
        planningStatus: 'Estimated',
        isCompleted: false,
        needsVerification: true, // Safety rule: imported plans require verification
        verificationNote: task.isMandatoryDarshan
          ? 'Mandatory sacred darshan schedule. Verify darshan protocol.'
          : 'Verify timings and entry requirements locally before visiting.',
        createdAt: now,
        updatedAt: now,
      };

      newItems.push(itemRecord);
    }
  }

  // 6. Execute atomic Dexie transaction
  await db.transaction('rw', [db.trips, db.itineraryDays, db.itineraryItems, db.meta, db.syncQueue], async () => {
    // If activating this trip, mark other trips as inactive
    if (tripRecord.isActive) {
      const currentTrips = await db.trips.toArray();
      for (const t of currentTrips) {
        if (t.isActive && t.id !== targetTripId) {
          await db.trips.update(t.id, { isActive: false, updatedAt: now });
        }
      }
    }

    // 1. Insert new trip
    await db.trips.put(tripRecord);

    // 2. Bulk insert new days and items
    await db.itineraryDays.bulkPut(newDays);
    await db.itineraryItems.bulkPut(newItems);

    // 3. Record import deduplication in db.meta
    await db.meta.put({
      key: `imported_export_${exportData.exportId}`,
      value: {
        exportId: exportData.exportId,
        tripId: targetTripId,
        importedAt: now,
        title: tripRecord.title,
        source: exportData.source,
        generator: exportData.generator,
        mode: 'new_trip',
      },
      updatedAt: now,
    });

    // 4. Update activeTripId marker in db.meta if active
    if (tripRecord.isActive) {
      await db.meta.put({
        key: 'activeTripId',
        value: targetTripId,
        updatedAt: now,
      });
    }

    // 5. If active user is present, queue offline sync records
    if (options.activeUserId) {
      await queueOfflineChange('trips', 'insert', targetTripId, tripRecord);

      for (const day of newDays) {
        await queueOfflineChange('itineraryDays', 'insert', day.id, day);
      }

      for (const item of newItems) {
        await queueOfflineChange('itineraryItems', 'insert', item.id, item);
      }
    }
  });

  const finalTrip = (await db.trips.get(targetTripId)) || tripRecord;

  return {
    success: true,
    trip: finalTrip,
    daysCount: newDays.length,
    itemsCount: newItems.length,
    mode: 'new_trip',
  };
}

