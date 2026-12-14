import { db, getFullTripData, queueOfflineChange, setActiveTripId } from './db';
import { ATLAS_DESTINATIONS } from './atlas-data';
import { toDeterministicUUID } from './seed-data';
import { getActiveUserId, scopeStorageKey } from './user-isolation';
import { getSupabaseClient, isCloudConfigured } from './supabase';
import { syncWithCloud } from './sync';
import { NIKDHARA_MASTER_PROMPT_VERSION } from './ai-trip-import-prompt';
import type {
  AccommodationStay,
  Booking,
  BookingStatus,
  BookingType,
  ChecklistItem,
  DayThemeType,
  ExpenseCategory,
  ItineraryDay,
  ItineraryItem,
  Place,
  PlaceType,
  StayType,
  TransportLeg,
  TransportMode,
  Trip,
  TripNote,
} from '@/types/trip';

export type FieldOrigin = 'explicit' | 'inferred' | 'suggested' | 'missing';

export interface TaggedValue<T> {
  value: T;
  origin: FieldOrigin;
}

export interface ImportedItineraryDay {
  dayNumber: number;
  date?: string;
  dateOrigin: FieldOrigin;
  title: string;
  startingLocation?: string;
  destinations: string[];
  arrivalTime?: string;
  departureTime?: string;
  activities: Array<{
    title: string;
    itemType: 'Darshan' | 'Transport' | 'Stay' | 'Sightseeing' | 'Food' | 'Note';
    time?: string;
    location?: string;
    origin: FieldOrigin;
  }>;
  overnightLocation?: string;
  estimatedExpense?: number;
  notes?: string;
  origin: FieldOrigin;
}

export interface ImportedTransportLeg {
  id: string;
  dayNumber?: number;
  mode: TransportMode;
  serviceName?: string;
  serviceNumber?: string;
  serviceNumberOrigin: FieldOrigin;
  fromLocation: string;
  toLocation: string;
  date?: string;
  departureTime?: string;
  arrivalTime?: string;
  travelClass?: string;
  estimatedCost?: number;
  pnr?: string;
  bookingStatus: 'Needs verification' | 'Scheduled' | 'Booked';
  origin: FieldOrigin;
}

export interface ImportedAccommodationStay {
  id: string;
  dayNumber?: number;
  name: string;
  stayType: StayType;
  city: string;
  checkinDate?: string;
  checkoutDate?: string;
  nights?: number;
  estimatedCost?: number;
  bookingStatus: 'Not selected' | 'Option identified' | 'Booking pending' | 'Booked';
  notes?: string;
  origin: FieldOrigin;
}

export interface ImportedPlaceItem {
  id: string;
  name: string;
  state?: string;
  city?: string;
  placeType: PlaceType;
  dayNumber?: number;
  lat?: number;
  lng?: number;
  notes?: string;
  origin: FieldOrigin;
}

export interface ImportedBudgetBreakdown {
  totalBudget: TaggedValue<number>;
  currency: string;
  categories: Partial<Record<ExpenseCategory, TaggedValue<number>>>;
  emergencyReserve?: TaggedValue<number>;
  categorySum: number;
  hasMismatch: boolean;
}

export interface ImportedBookingItem {
  id: string;
  title: string;
  bookingType: BookingType;
  provider?: string;
  referencePnr?: string;
  bookingDate?: string;
  status: BookingStatus;
  notes?: string;
  origin: FieldOrigin;
}

export interface AiTripImportDraft {
  idempotencyHash: string;
  sourceText: string;
  title: TaggedValue<string>;
  description: TaggedValue<string>;
  origin: TaggedValue<string>;
  destinations: TaggedValue<string[]>;
  startDate: TaggedValue<string>;
  endDate: TaggedValue<string>;
  durationDays: TaggedValue<number>;
  travelersCount: TaggedValue<number>;
  travelType: TaggedValue<string>;
  budget: ImportedBudgetBreakdown;
  days: ImportedItineraryDay[];
  transport: ImportedTransportLeg[];
  accommodations: ImportedAccommodationStay[];
  places: ImportedPlaceItem[];
  bookings: ImportedBookingItem[];
  checklist: Array<{ title: string; category: ChecklistItem['category']; origin: FieldOrigin }>;
  notes: Array<{ title: string; content: string; category: TripNote['category']; origin: FieldOrigin }>;
  warnings: string[];
  missingFields: string[];
}

export type TripImportStatus =
  | 'processing'
  | 'needs_review'
  | 'held'
  | 'archived_for_later'
  | 'added_to_trip'
  | 'failed';

export interface SavedTripImportRecord {
  id: string;
  userId: string;
  title: string;
  sourceContent: string;
  draft: AiTripImportDraft;
  status: TripImportStatus;
  linkedTripId?: string;
  completenessPct: number;
  createdAt: string;
  updatedAt: string;
}

export type ExtractionStageId =
  | 'reading'
  | 'destinations'
  | 'itinerary'
  | 'transport_stays'
  | 'budget'
  | 'preview';

export interface ExtractionProgressEvent {
  stage: ExtractionStageId;
  label: string;
  index: number;
  total: number;
  percent: number;
}

export const EXTRACTION_STAGES: Array<{ id: ExtractionStageId; label: string }> = [
  { id: 'reading', label: 'Reading your travel plan' },
  { id: 'destinations', label: 'Identifying destinations' },
  { id: 'itinerary', label: 'Organizing day-wise itinerary' },
  { id: 'transport_stays', label: 'Extracting transport and stays' },
  { id: 'budget', label: 'Organizing budget and expenses' },
  { id: 'preview', label: 'Preparing your trip preview' },
];

export interface AiImportHistoryEntry {
  id: string;
  title: string;
  sourceText: string;
  createdAt: string;
  daysCount: number;
  destinationsCount: number;
}

const HISTORY_STORAGE_BASE = 'nikdhara_ai_import_history_v1';
const SAVED_IMPORTS_STORAGE_BASE = 'nikdhara_trip_imports_v1';

const MONTH_MAP: Record<string, number> = {
  jan: 1, january: 1,
  feb: 2, february: 2,
  mar: 3, march: 3,
  apr: 4, april: 4,
  may: 5,
  jun: 6, june: 6,
  jul: 7, july: 7,
  aug: 8, august: 8,
  sep: 9, sept: 9, september: 9,
  oct: 10, october: 10,
  nov: 11, november: 11,
  dec: 12, december: 12,
};

function simpleHash(str: string): string {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function addDaysIso(baseIso: string, offset: number): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(baseIso)) return '';
  const dt = new Date(`${baseIso}T00:00:00Z`);
  if (Number.isNaN(dt.getTime())) return '';
  dt.setUTCDate(dt.getUTCDate() + offset);
  return dt.toISOString().slice(0, 10);
}

function parseIsoDateFromText(text: string, fallbackYear = 2026): string | undefined {
  const isoMatch = text.match(/\b(20\d{2})-(\d{1,2})-(\d{1,2})\b/);
  if (isoMatch) {
    return `${isoMatch[1]}-${pad2(Number(isoMatch[2]))}-${pad2(Number(isoMatch[3]))}`;
  }
  const dmyMatch = text.match(/\b(\d{1,2})[\/\-](\d{1,2})[\/\-](20\d{2})\b/);
  if (dmyMatch) {
    return `${dmyMatch[3]}-${pad2(Number(dmyMatch[2]))}-${pad2(Number(dmyMatch[1]))}`;
  }
  const dMonY = text.match(/\b(\d{1,2})\s+(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t|tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)(?:\s*,?\s*(20\d{2}))?\b/i);
  if (dMonY) {
    const mon = MONTH_MAP[dMonY[2].toLowerCase()];
    const yr = dMonY[3] ? Number(dMonY[3]) : fallbackYear;
    if (mon) return `${yr}-${pad2(mon)}-${pad2(Number(dMonY[1]))}`;
  }
  const monDY = text.match(/\b(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t|tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+(\d{1,2})(?:\s*,?\s*(20\d{2}))?\b/i);
  if (monDY) {
    const mon = MONTH_MAP[monDY[1].toLowerCase()];
    const yr = monDY[3] ? Number(monDY[3]) : fallbackYear;
    if (mon) return `${yr}-${pad2(mon)}-${pad2(Number(monDY[2]))}`;
  }
  return undefined;
}

function parseAmountInr(raw: string): number | undefined {
  const m = raw.match(/(?:₹|Rs\.?|INR)\s*([0-9][0-9,]*(?:\.\d+)?)\s*(k)?/i) ||
    raw.match(/([0-9][0-9,]+)\s*(?:rupees|inr|rs\.?)/i);
  if (!m) return undefined;
  const base = Number(m[1].replace(/,/g, ''));
  if (!Number.isFinite(base)) return undefined;
  return m[2] ? Math.round(base * 1000) : Math.round(base);
}

function cleanLine(line: string): string {
  return line
    .replace(/^\s*(?:You said:|ChatGPT said:|User:|Assistant:)\s*/i, '')
    .replace(/^\s*#{1,6}\s*/, '')
    .replace(/^[\p{Extended_Pictographic}\uFE0F\u200D\s]+/u, '')
    .replace(/^\s*\d+\.\s+(?=Day\s+\d)/i, '')
    .replace(/\*\*/g, '')
    .replace(/^\s*[-*•]\s*/, '')
    .trim();
}

const GENERIC_PLACEHOLDER_RE = /^(?:not specified|origin \(check plan\)|destination \(check plan\)|see itinerary|new place|new stay \/ hotel|new ticket \/ booking.*|imported ai travel plan)$/i;

function isValidPlaceName(name?: string): boolean {
  const s = (name || '').trim();
  return s.length >= 2 && !GENERIC_PLACEHOLDER_RE.test(s);
}

function lookupCatalogPlace(name: string): { state?: string; city?: string; lat?: number; lng?: number; category?: string } | null {
  const q = name.trim().toLowerCase();
  if (q.length < 3) return null;
  const hit = (ATLAS_DESTINATIONS || []).find(
    (d) =>
      d.name.toLowerCase() === q ||
      d.id.toLowerCase() === q ||
      (q.length >= 5 && d.name.toLowerCase().includes(q))
  );
  if (!hit) return null;
  return {
    state: hit.state,
    city: hit.district || hit.state,
    lat: hit.coordinates?.lat,
    lng: hit.coordinates?.lng,
    category: hit.category,
  };
}

function inferPlaceType(name: string, catalogCat?: string): PlaceType {
  const s = `${name} ${catalogCat || ''}`.toLowerCase();
  if (s.includes('jyotirlinga')) return 'Jyotirlinga';
  if (s.includes('temple') || s.includes('mandir') || s.includes('darshan') || s.includes('dham') || s.includes('ఆలయం')) return 'Temple';
  if (s.includes('cave')) return 'Cave';
  if (s.includes('ghat')) return 'Ghat';
  if (s.includes('fort') || s.includes('palace') || s.includes('heritage')) return 'Heritage';
  if (s.includes('station') || s.includes('junction') || s.includes('airport')) return 'Transit';
  return 'Sightseeing';
}

export class NikdharaJsonImportError extends Error {
  code: 'invalid_json' | 'unsupported_schema' | 'empty_schema_template' | 'missing_data';
  recoveryHint: string;

  constructor(
    code: 'invalid_json' | 'unsupported_schema' | 'empty_schema_template' | 'missing_data',
    message: string,
    recoveryHint: string
  ) {
    super(message);
    this.name = 'NikdharaJsonImportError';
    this.code = code;
    this.recoveryHint = recoveryHint;
  }
}

function extractJsonCandidate(rawText: string): string | null {
  const fencedMatch = rawText.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fencedMatch?.[1]) {
    return fencedMatch[1].trim();
  }
  const trimmed = rawText.trim();
  if (trimmed.startsWith('{')) {
    return trimmed;
  }
  const idx = rawText.indexOf('"schema"');
  if (idx !== -1) {
    const startBrace = rawText.lastIndexOf('{', idx);
    const endBrace = rawText.lastIndexOf('}');
    if (startBrace !== -1 && endBrace > startBrace) {
      return rawText.slice(startBrace, endBrace + 1);
    }
    if (startBrace !== -1) {
      return rawText.slice(startBrace);
    }
  }
  return null;
}

function mapJsonTransportMode(rawMode?: string | null): TransportMode {
  const s = (rawMode || '').toLowerCase();
  if (s.includes('bus') || s.includes('apsrtc') || s.includes('tsrtc') || s.includes('ksrtc')) return 'State Bus';
  if (s.includes('car') || s.includes('taxi') || s.includes('cab')) return 'Taxi';
  if (s.includes('auto')) return 'Shared Auto';
  if (s.includes('train') || s.includes('rail')) return 'Train';
  return 'Other';
}

function mapJsonStayType(rawType?: string | null): StayType {
  const s = (rawType || '').toLowerCase();
  if (s.includes('dharamshala') || s.includes('niwas')) return 'Dharamshala';
  if (s.includes('ashram')) return 'Ashram';
  if (s.includes('guest')) return 'Guest House';
  if (s.includes('temple')) return 'Dharamshala';
  return 'Budget Hotel';
}

/**
 * Parse and strictly validate a ChatGPT response formatted with `nikdhara.trip.v1`.
 * Never fabricates records or accepts empty schema templates as real trips.
 */
export function parseAndValidateNikdharaJson(rawText: string): AiTripImportDraft {
  const sourceText = (rawText || '').trim();
  const candidate = extractJsonCandidate(sourceText);
  if (!candidate) {
    throw new NikdharaJsonImportError(
      'invalid_json',
      'No NIKDHARA JSON code block was found in the pasted text.',
      'Copy the complete ChatGPT response including the ```json ... ``` block, or switch to Direct Plan Import for plain text.'
    );
  }

  let parsed: any;
  try {
    parsed = JSON.parse(candidate);
  } catch {
    throw new NikdharaJsonImportError(
      'invalid_json',
      'The pasted JSON appears malformed or truncated.',
      'Ask ChatGPT to send the complete consolidated ```json ... ``` code block without truncation, then paste again.'
    );
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new NikdharaJsonImportError(
      'invalid_json',
      'Expected a JSON object at the root of the NIKDHARA plan.',
      'Make sure the pasted JSON starts with { and ends with }.'
    );
  }

  if (parsed.schema !== NIKDHARA_MASTER_PROMPT_VERSION) {
    throw new NikdharaJsonImportError(
      'unsupported_schema',
      `Unsupported schema "${String(parsed.schema || 'missing')}". Expected "${NIKDHARA_MASTER_PROMPT_VERSION}".`,
      'Use the latest NIKDHARA Smart Trip Prompt so ChatGPT outputs schema "nikdhara.trip.v1".'
    );
  }

  const trip = parsed.trip && typeof parsed.trip === 'object' ? parsed.trip : {};
  const rawItinerary = Array.isArray(parsed.itinerary) ? parsed.itinerary : [];
  const rawDestinations = Array.isArray(parsed.destinations) ? parsed.destinations : [];
  const rawTransport = Array.isArray(parsed.transport) ? parsed.transport : [];
  const rawAccommodation = Array.isArray(parsed.accommodation) ? parsed.accommodation : [];
  const rawBookings = Array.isArray(parsed.bookings) ? parsed.bookings : [];
  const rawChecklist = Array.isArray(parsed.checklist) ? parsed.checklist : [];
  const rawNotes = Array.isArray(parsed.notes) ? parsed.notes : [];
  const rawWarnings = Array.isArray(parsed.warnings) ? parsed.warnings : [];
  const rawMissing = Array.isArray(parsed.missing_information) ? parsed.missing_information : [];

  const titleStr = typeof trip.title === 'string' ? trip.title.trim() : '';
  const originStr =
    typeof trip.origin_city === 'string' && trip.origin_city.trim()
      ? trip.origin_city.trim()
      : typeof trip.start_location === 'string' && trip.start_location.trim()
        ? trip.start_location.trim()
        : '';

  if (
    !titleStr &&
    !originStr &&
    rawItinerary.length === 0 &&
    rawDestinations.length === 0 &&
    rawTransport.length === 0 &&
    rawAccommodation.length === 0
  ) {
    throw new NikdharaJsonImportError(
      'empty_schema_template',
      'This looks like the blank NIKDHARA schema template rather than a completed travel plan.',
      'Send the prompt to ChatGPT, answer its questions about your trip, and paste ChatGPT’s completed travel plan response here.'
    );
  }

  const warnings: string[] = rawWarnings
    .map((w: any) => (typeof w === 'string' ? w.trim() : ''))
    .filter(Boolean);
  const missingFields: string[] = rawMissing
    .map((m: any) => (typeof m === 'string' ? m.trim() : ''))
    .filter(Boolean);

  const days: ImportedItineraryDay[] = rawItinerary
    .filter((d: any) => d && typeof d === 'object')
    .map((d: any, idx: number): ImportedItineraryDay => {
      const dayNumber = Number.isFinite(Number(d.day_number)) ? Number(d.day_number) : idx + 1;
      const dateStr = typeof d.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d.date.trim()) ? d.date.trim() : undefined;
      const destList: string[] = [];
      if (typeof d.destination === 'string' && isValidPlaceName(d.destination)) {
        destList.push(d.destination.trim());
      }
      if (Array.isArray(d.places)) {
        for (const p of d.places) {
          const pName = typeof p === 'string' ? p.trim() : typeof p?.name === 'string' ? p.name.trim() : '';
          if (isValidPlaceName(pName) && !destList.some((x) => x.toLowerCase() === pName.toLowerCase())) {
            destList.push(pName);
          }
        }
      }
      const activities = (Array.isArray(d.activities) ? d.activities : [])
        .map((a: any) => {
          const actTitle = typeof a === 'string' ? a.trim() : typeof a?.title === 'string' ? a.title.trim() : '';
          if (!actTitle) return null;
          return {
            title: actTitle,
            itemType: 'Sightseeing' as const,
            time: typeof a?.time === 'string' ? a.time.trim() : undefined,
            location: typeof a?.location === 'string' ? a.location.trim() : undefined,
            origin: 'explicit' as FieldOrigin,
          };
        })
        .filter((x: any): x is NonNullable<typeof x> => Boolean(x));

      const dayNotes = Array.isArray(d.notes)
        ? d.notes.filter((n: any) => typeof n === 'string' && n.trim()).join(' • ')
        : typeof d.notes === 'string'
          ? d.notes.trim()
          : undefined;

      const dayTitle =
        typeof d.title === 'string' && d.title.trim()
          ? d.title.trim()
          : d.origin && d.destination
            ? `${d.origin} to ${d.destination}`
            : d.destination
              ? `${d.destination}`
              : `Day ${dayNumber}`;

      return {
        dayNumber,
        date: dateStr,
        dateOrigin: dateStr ? 'explicit' : 'missing',
        title: dayTitle,
        startingLocation: typeof d.origin === 'string' ? d.origin.trim() : undefined,
        destinations: destList,
        activities,
        overnightLocation: typeof d.accommodation_ref === 'string' ? d.accommodation_ref.trim() : undefined,
        estimatedExpense: Number.isFinite(Number(d.estimated_expenses)) ? Number(d.estimated_expenses) : undefined,
        notes: dayNotes || undefined,
        origin: 'explicit',
      };
    })
    .sort((a: ImportedItineraryDay, b: ImportedItineraryDay) => a.dayNumber - b.dayNumber);

  const orderedDestinations: string[] = [];
  for (const dest of rawDestinations) {
    const name = typeof dest === 'string' ? dest.trim() : typeof dest?.name === 'string' ? dest.name.trim() : '';
    if (isValidPlaceName(name) && !orderedDestinations.some((x) => x.toLowerCase() === name.toLowerCase())) {
      orderedDestinations.push(name);
    }
  }
  for (const d of days) {
    for (const dn of d.destinations) {
      if (isValidPlaceName(dn) && !orderedDestinations.some((x) => x.toLowerCase() === dn.toLowerCase())) {
        orderedDestinations.push(dn);
      }
    }
  }

  const places: ImportedPlaceItem[] = orderedDestinations.map((name, idx) => {
    const rawDest = rawDestinations.find(
      (d: any) => (typeof d === 'string' ? d.trim() : d?.name?.trim() || '').toLowerCase() === name.toLowerCase()
    );
    const cat = lookupCatalogPlace(name);
    const visitDay = Number.isFinite(Number(rawDest?.visit_day))
      ? Number(rawDest.visit_day)
      : days.find((d) => d.destinations.some((x) => x.toLowerCase() === name.toLowerCase()))?.dayNumber;
    return {
      id: toDeterministicUUID(`ai-json-place-${idx + 1}-${name.toLowerCase()}`),
      name,
      city: (typeof rawDest?.city === 'string' && rawDest.city.trim()) || cat?.city || name,
      state: (typeof rawDest?.state === 'string' && rawDest.state.trim()) || cat?.state,
      placeType: inferPlaceType(name, rawDest?.category || cat?.category),
      dayNumber: visitDay,
      lat: cat?.lat,
      lng: cat?.lng,
      origin: 'explicit',
    };
  });

  const transport: ImportedTransportLeg[] = rawTransport
    .filter((t: any) => t && typeof t === 'object')
    .map((t: any, idx: number): ImportedTransportLeg | null => {
      const fromLoc = typeof t.origin === 'string' && isValidPlaceName(t.origin) ? t.origin.trim() : '';
      const toLoc = typeof t.destination === 'string' && isValidPlaceName(t.destination) ? t.destination.trim() : '';
      const serviceName = typeof t.service_name === 'string' && t.service_name.trim() ? t.service_name.trim() : undefined;
      const serviceNumber = typeof t.service_number === 'string' && t.service_number.trim() ? t.service_number.trim() : undefined;
      if (!fromLoc && !toLoc && !serviceName && !serviceNumber) return null;
      const statusRaw = String(t.booking_status || '').toLowerCase();
      return {
        id: toDeterministicUUID(`ai-json-tr-${idx + 1}-${fromLoc}-${toLoc}`),
        mode: mapJsonTransportMode(t.mode),
        serviceName,
        serviceNumber,
        serviceNumberOrigin: serviceNumber ? 'explicit' : 'missing',
        fromLocation: fromLoc,
        toLocation: toLoc,
        date: typeof t.travel_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(t.travel_date) ? t.travel_date : undefined,
        departureTime: typeof t.departure_time === 'string' ? t.departure_time.trim() : undefined,
        arrivalTime: typeof t.arrival_time === 'string' ? t.arrival_time.trim() : undefined,
        estimatedCost: Number.isFinite(Number(t.estimated_fare)) && Number(t.estimated_fare) > 0 ? Number(t.estimated_fare) : undefined,
        bookingStatus: statusRaw === 'booked' || statusRaw === 'confirmed' ? 'Booked' : 'Needs verification',
        origin: 'explicit',
      };
    })
    .filter((x: ImportedTransportLeg | null): x is ImportedTransportLeg => Boolean(x));

  const accommodations: ImportedAccommodationStay[] = rawAccommodation
    .filter((a: any) => a && typeof a === 'object')
    .map((a: any, idx: number): ImportedAccommodationStay | null => {
      const propName = typeof a.property_name === 'string' ? a.property_name.trim() : '';
      const loc = typeof a.location === 'string' ? a.location.trim() : '';
      if (!propName && !loc) return null;
      const statusRaw = String(a.booking_status || '').toLowerCase();
      return {
        id: toDeterministicUUID(`ai-json-stay-${idx + 1}-${propName || loc}`),
        name: propName || `Stay in ${loc}`,
        stayType: mapJsonStayType(a.type),
        city: loc,
        checkinDate: typeof a.check_in === 'string' ? a.check_in : undefined,
        checkoutDate: typeof a.check_out === 'string' ? a.check_out : undefined,
        estimatedCost: Number.isFinite(Number(a.estimated_price)) && Number(a.estimated_price) > 0 ? Number(a.estimated_price) : undefined,
        bookingStatus: statusRaw === 'booked' || statusRaw === 'confirmed' ? 'Booked' : 'Option identified',
        origin: propName ? 'explicit' : 'inferred',
      };
    })
    .filter((x: ImportedAccommodationStay | null): x is ImportedAccommodationStay => Boolean(x));

  const bookings: ImportedBookingItem[] = rawBookings
    .filter((b: any) => b && (typeof b === 'string' || typeof b === 'object'))
    .map((b: any, idx: number): ImportedBookingItem | null => {
      const bTitle = typeof b === 'string' ? b.trim() : typeof b.title === 'string' ? b.title.trim() : typeof b.name === 'string' ? b.name.trim() : '';
      if (!bTitle || GENERIC_PLACEHOLDER_RE.test(bTitle)) return null;
      const rawStatus = String(b?.status || '').toLowerCase();
      const ref = typeof b?.reference === 'string' ? b.reference.trim() : typeof b?.pnr === 'string' ? b.pnr.trim() : undefined;
      return {
        id: `bk-json-${idx + 1}`,
        title: bTitle,
        bookingType: 'Other',
        referencePnr: ref,
        bookingDate: typeof b?.date === 'string' ? b.date : undefined,
        status: rawStatus === 'confirmed' && ref ? 'Confirmed' : 'Needs verification',
        notes: typeof b?.notes === 'string' ? b.notes : undefined,
        origin: 'explicit',
      };
    })
    .filter((x: ImportedBookingItem | null): x is ImportedBookingItem => Boolean(x));

  const checklist = rawChecklist
    .map((c: any) => {
      const cTitle = typeof c === 'string' ? c.trim() : typeof c?.title === 'string' ? c.title.trim() : '';
      if (!cTitle) return null;
      return { title: cTitle, category: 'Packing' as ChecklistItem['category'], origin: 'explicit' as FieldOrigin };
    })
    .filter((x: any): x is NonNullable<typeof x> => Boolean(x));

  const notes = rawNotes
    .map((n: any, idx: number) => {
      const content = typeof n === 'string' ? n.trim() : typeof n?.content === 'string' ? n.content.trim() : typeof n?.note === 'string' ? n.note.trim() : '';
      if (!content) return null;
      return {
        title: (typeof n?.title === 'string' && n.title.trim()) || `Travel Note ${idx + 1}`,
        content,
        category: 'Travel Tip' as TripNote['category'],
        origin: 'explicit' as FieldOrigin,
      };
    })
    .filter((x: any): x is NonNullable<typeof x> => Boolean(x));

  const rawBudget = parsed.budget && typeof parsed.budget === 'object' ? parsed.budget : {};
  const catMap: Partial<Record<ExpenseCategory, TaggedValue<number>>> = {};
  const addCat = (key: ExpenseCategory, val: any) => {
    const n = Number(val);
    if (Number.isFinite(n) && n > 0) catMap[key] = { value: Math.round(n), origin: 'explicit' };
  };
  addCat('Transport', rawBudget.transport);
  addCat('Accommodation', rawBudget.accommodation);
  addCat('Food', rawBudget.food);
  addCat('Sightseeing', rawBudget.tickets_and_activities);
  addCat('Other', rawBudget.other);
  const categorySum = Object.values(catMap).reduce((s, v) => s + (v?.value || 0), 0);
  const explicitTotal = Number(rawBudget.total_estimated ?? trip.total_estimated_budget);
  const totalBudgetVal = Number.isFinite(explicitTotal) && explicitTotal > 0 ? Math.round(explicitTotal) : categorySum;
  const totalBudgetOrigin: FieldOrigin = Number.isFinite(explicitTotal) && explicitTotal > 0 ? 'explicit' : categorySum > 0 ? 'inferred' : 'missing';

  const startDateVal = typeof trip.start_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(trip.start_date) ? trip.start_date : days[0]?.date || '';
  const endDateVal = typeof trip.end_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(trip.end_date) ? trip.end_date : days[days.length - 1]?.date || '';
  const durationVal = Number.isFinite(Number(trip.duration_days)) && Number(trip.duration_days) > 0 ? Number(trip.duration_days) : Math.max(days.length, 1);

  if (!originStr && !missingFields.includes('Origin city')) missingFields.push('Origin city');
  if (!startDateVal && !missingFields.includes('Start date')) missingFields.push('Start date');
  if (totalBudgetVal === 0 && !missingFields.includes('Total estimated budget')) missingFields.push('Total estimated budget');

  const finalTitle = titleStr || (orderedDestinations.length > 0 ? `${orderedDestinations.slice(0, 2).join(' & ')} (${durationVal} Days)` : 'Imported AI Travel Plan');

  return {
    idempotencyHash: simpleHash(`json::${finalTitle}::${sourceText.slice(0, 2000)}::${days.length}`),
    sourceText,
    title: { value: finalTitle, origin: titleStr ? 'explicit' : 'suggested' },
    description: {
      value: (typeof trip.description === 'string' && trip.description.trim()) || `${durationVal}-day trip`,
      origin: typeof trip.description === 'string' && trip.description.trim() ? 'explicit' : 'inferred',
    },
    origin: { value: originStr, origin: originStr ? 'explicit' : 'missing' },
    destinations: { value: orderedDestinations, origin: orderedDestinations.length > 0 ? 'explicit' : 'missing' },
    startDate: { value: startDateVal, origin: startDateVal ? 'explicit' : 'missing' },
    endDate: { value: endDateVal, origin: endDateVal ? 'explicit' : 'missing' },
    durationDays: { value: durationVal, origin: Number.isFinite(Number(trip.duration_days)) ? 'explicit' : 'inferred' },
    travelersCount: {
      value: Number.isFinite(Number(trip.traveller_count)) && Number(trip.traveller_count) > 0 ? Number(trip.traveller_count) : 1,
      origin: Number.isFinite(Number(trip.traveller_count)) && Number(trip.traveller_count) > 0 ? 'explicit' : 'missing',
    },
    travelType: {
      value: (typeof trip.travel_type === 'string' && trip.travel_type.trim()) || 'General',
      origin: typeof trip.travel_type === 'string' && trip.travel_type.trim() ? 'explicit' : 'inferred',
    },
    budget: {
      totalBudget: { value: totalBudgetVal, origin: totalBudgetOrigin },
      currency: typeof rawBudget.currency === 'string' && rawBudget.currency.trim() ? rawBudget.currency.trim() : 'INR',
      categories: catMap,
      categorySum,
      hasMismatch: totalBudgetVal > 0 && categorySum > 0 && Math.abs(totalBudgetVal - categorySum) > 100,
    },
    days,
    transport,
    accommodations,
    places,
    bookings,
    checklist,
    notes,
    warnings,
    missingFields,
  };
}

/**
 * Extract structured NIKDHARA trip data from either standardized `nikdhara.trip.v1` JSON
 * or any pasted ChatGPT prompt/conversation without inventing missing facts.
 */
export function extractTripFromPastedPlan(rawText: string): AiTripImportDraft {
  const sourceText = (rawText || '').trim();
  const hasJsonBlock = /```(?:json)?[\s\S]*```/i.test(sourceText) || sourceText.startsWith('{') || /"schema"\s*:/.test(sourceText);
  if (hasJsonBlock) {
    return parseAndValidateNikdharaJson(sourceText);
  }
  const warnings: string[] = [];
  const missingFields: string[] = [];

  const rawLines = sourceText.split(/\r?\n/);
  const lines = rawLines.map(cleanLine).filter(Boolean);

  // 1. Title extraction
  let titleVal = '';
  let titleOrigin: FieldOrigin = 'missing';
  for (const line of lines.slice(0, 20)) {
    const m = line.match(/^(?:Trip\s*(?:Name|Title)|Title|Plan)\s*:\s*(.+)$/i);
    if (m?.[1]) {
      titleVal = m[1].trim();
      titleOrigin = 'explicit';
      break;
    }
  }

  // 2. Origin & destinations extraction (scan full text, not just top 30 lines)
  let originVal = '';
  let originOrigin: FieldOrigin = 'missing';
  const explicitDestinations: string[] = [];

  for (const line of lines) {
    const origMatch = line.match(/^(?:Origin|Starting\s*(?:From|City|Point|Location)|Start\s*(?:City|From)|Departing\s*From|From)\s*:\s*(.+)$/i);
    if (origMatch?.[1] && !originVal) {
      originVal = origMatch[1].trim();
      originOrigin = 'explicit';
    }
    const proseOrigin = line.match(/\b(?:[Ss]tarting\s+from|[Dd]eparting\s+from|[Ss]tart\s+from)\s+([A-Z][a-zA-Z\s]{1,28}?)(?=$|[.,;]|\s+(?:to|and|with|for|on)\b)/);
    if (proseOrigin?.[1] && !originVal) {
      originVal = proseOrigin[1].trim();
      originOrigin = 'explicit';
    }
    const destMatch = line.match(/^(?:Destinations?|Places|Route|Visiting)\s*:\s*(.+)$/i);
    if (destMatch?.[1]) {
      const parts = destMatch[1].split(/[,→\->|\/]+/).map((s) => s.trim()).filter(Boolean);
      for (const p of parts) {
        if (isValidPlaceName(p) && !explicitDestinations.some((x) => x.toLowerCase() === p.toLowerCase())) {
          explicitDestinations.push(p);
        }
      }
    }
    const visitList = line.match(/\b(?:visiting|visit|destinations?|places\s+to\s+visit)\s*[:\-]?\s+([A-Z][a-zA-Z\s,]{3,80}?)(?:[.]|$)/);
    if (visitList?.[1] && !/^(?:Day|రోజు)\s+\d/i.test(line)) {
      const vParts = visitList[1].split(/,|and/).map((s) => s.trim()).filter((s) => s.length >= 3);
      for (const p of vParts) {
        if (isValidPlaceName(p) && !explicitDestinations.some((x) => x.toLowerCase() === p.toLowerCase())) {
          explicitDestinations.push(p);
        }
      }
    }
    const fromTo = line.match(/\bfrom\s+([A-Z][a-zA-Z\s]{2,25}?)\s+to\s+([A-Z][a-zA-Z\s,]{2,60}?)(?:\s+(?:for|on|in|by|\d|$)|[.,])/);
    if (fromTo) {
      if (!originVal) {
        originVal = fromTo[1].trim();
        originOrigin = 'explicit';
      }
      const dParts = fromTo[2].split(/,|and/).map((s) => s.trim()).filter((s) => s.length >= 2);
      for (const p of dParts) {
        if (isValidPlaceName(p) && !explicitDestinations.some((x) => x.toLowerCase() === p.toLowerCase())) {
          explicitDestinations.push(p);
        }
      }
    }
  }

  // 3. Dates & Duration (collect all dates on each line so contradictory ranges on one line are caught)
  const allFoundDates: string[] = [];
  for (const line of lines) {
    for (const m of line.matchAll(/\b(20\d{2})-(\d{1,2})-(\d{1,2})\b/g)) {
      const iso = `${m[1]}-${pad2(Number(m[2]))}-${pad2(Number(m[3]))}`;
      if (!allFoundDates.includes(iso)) allFoundDates.push(iso);
    }
    const d = parseIsoDateFromText(line);
    if (d && !allFoundDates.includes(d)) allFoundDates.push(d);
  }
  let startDateVal = allFoundDates[0] || '';
  let endDateVal = allFoundDates.length > 1 ? allFoundDates[allFoundDates.length - 1] : '';
  const startOrigin: FieldOrigin = startDateVal ? 'explicit' : 'missing';
  let endOrigin: FieldOrigin = endDateVal ? 'explicit' : 'missing';

  if (startDateVal && endDateVal && endDateVal < startDateVal) {
    warnings.push(`Contradictory dates detected (${startDateVal} to ${endDateVal}). Please review start and end dates.`);
  }

  let statedDuration = 0;
  const durMatch = sourceText.match(/\b(\d{1,2})\s*[-\s]?\s*(?:day|days|రోజులు)\b/i);
  if (durMatch) {
    statedDuration = Number(durMatch[1]);
  }

  // 4. Travelers & Travel Type
  let travelersVal = 1;
  let travelersOrigin: FieldOrigin = 'missing';
  const travMatch = sourceText.match(/\b(\d{1,2})\s+(?:travelers?|adults?|people|persons|members|pilgrims)\b/i);
  if (travMatch) {
    travelersVal = Number(travMatch[1]);
    travelersOrigin = 'explicit';
  } else if (/\bsolo\b/i.test(sourceText)) {
    travelersVal = 1;
    travelersOrigin = 'explicit';
  } else if (/\bfamily\b/i.test(sourceText)) {
    travelersVal = 4;
    travelersOrigin = 'inferred';
  }

  let travelTypeVal = 'General';
  let travelTypeOrigin: FieldOrigin = 'inferred';
  if (/pilgrimage|temple|darshan|jyotirlinga|yatra|ఆలయం|దర్శనం/i.test(sourceText)) {
    travelTypeVal = 'Pilgrimage';
    travelTypeOrigin = 'explicit';
  } else if (/trek|adventure|hill|mountain/i.test(sourceText)) {
    travelTypeVal = 'Adventure';
  } else if (/heritage|fort|palace|history/i.test(sourceText)) {
    travelTypeVal = 'Heritage';
  }

  // 5. Budget & Category Extraction
  let totalBudgetVal = 0;
  let totalBudgetOrigin: FieldOrigin = 'missing';
  const categoryBudgets: Partial<Record<ExpenseCategory, TaggedValue<number>>> = {};
  let emergencyReserve: TaggedValue<number> | undefined;

  for (const line of lines) {
    if (/(?:total\s*budget|overall\s*budget|budget\s*(?:is|approx|around|roughly|:))/i.test(line)) {
      const amt = parseAmountInr(line);
      if (amt !== undefined && totalBudgetVal === 0) {
        totalBudgetVal = amt;
        totalBudgetOrigin = 'explicit';
      }
    }
    const catMatchers: Array<[RegExp, ExpenseCategory]> = [
      [/^(?:transport|train|bus|flight|travel)\s*[:-]/i, 'Transport'],
      [/^(?:accommodation|stay|hotel|lodging|room)\s*[:-]/i, 'Accommodation'],
      [/^(?:food|meals|dining)\s*[:-]/i, 'Food'],
      [/^(?:temple|darshan|donation|pooja)\s*[:-]/i, 'Temple / donation'],
      [/^(?:sightseeing|tickets|entry|activities)\s*[:-]/i, 'Sightseeing'],
      [/^(?:shopping)\s*[:-]/i, 'Shopping'],
      [/^(?:misc|miscellaneous|other)\s*[:-]/i, 'Other'],
    ];
    for (const [re, cat] of catMatchers) {
      if (re.test(line)) {
        const amt = parseAmountInr(line);
        if (amt !== undefined) {
          categoryBudgets[cat] = { value: amt, origin: 'explicit' };
        }
      }
    }
    if (/^(?:emergency|reserve|buffer)\s*[:-]/i.test(line)) {
      const amt = parseAmountInr(line);
      if (amt !== undefined) {
        emergencyReserve = { value: amt, origin: 'explicit' };
      }
    }
  }

  const categorySum = Object.values(categoryBudgets).reduce((sum, v) => sum + (v?.value || 0), 0);
  if (totalBudgetVal === 0 && categorySum > 0) {
    totalBudgetVal = categorySum;
    totalBudgetOrigin = 'inferred';
  }
  const hasBudgetMismatch = totalBudgetVal > 0 && categorySum > 0 && Math.abs(totalBudgetVal - categorySum) > 100;
  if (hasBudgetMismatch) {
    warnings.push(`Stated budget (₹${totalBudgetVal.toLocaleString('en-IN')}) differs from category sum (₹${categorySum.toLocaleString('en-IN')}).`);
  }

  // 6. Day-wise Itinerary Extraction (preserves ALL days & merges repeated day headers cleanly)
  const dayMap = new Map<number, ImportedItineraryDay>();
  let currentDayNum: number | null = null;
  const dayHeaderRe = /^(?:Days?\s*0*(\d{1,2})(?:\s*[-–to&]+\s*0*(\d{1,2}))?|రోజు\s*0*(\d{1,2}))(?:\s*[\(\[]([^\)\]]+)[\)\]])?(?:\s*[:\-–—]\s*(.+))?$/i;
  const dateHeaderRe = /^(?:(20\d{2}-\d{1,2}-\d{1,2})|(\d{1,2}\s+(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t|tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)(?:\s*,?\s*20\d{2})?)|((?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t|tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{1,2}(?:\s*,?\s*20\d{2})?))\s*[:\-–—]\s*(.+)$/i;

  for (const line of lines) {
    const dm = line.match(dayHeaderRe);
    if (dm) {
      const startNum = Number(dm[1] || dm[3]);
      const endNum = dm[2] ? Math.max(startNum, Number(dm[2])) : startNum;
      currentDayNum = startNum;
      const bracketMeta = dm[4] || '';
      const restTitle = (dm[5] || '').trim();
      const lineDate = parseIsoDateFromText(bracketMeta) || parseIsoDateFromText(restTitle);

      for (let num = startNum; num <= Math.min(endNum, startNum + 14); num++) {
        const existing = dayMap.get(num);
        if (existing) {
          if (restTitle && restTitle.length > existing.title.length) existing.title = restTitle;
          if (lineDate && num === startNum && !existing.date) {
            existing.date = lineDate;
            existing.dateOrigin = 'explicit';
          }
        } else {
          const dayDestParts = restTitle
            .split(/[→\->,]/)
            .map((s) => s.trim())
            .filter((s) => isValidPlaceName(s) && !/^\d+$/.test(s));
          dayMap.set(num, {
            dayNumber: num,
            date:
              num === startNum && lineDate
                ? lineDate
                : startDateVal
                  ? addDaysIso(startDateVal, num - 1)
                  : undefined,
            dateOrigin: num === startNum && lineDate ? 'explicit' : startDateVal ? 'inferred' : 'missing',
            title: restTitle || `Day ${num}`,
            destinations: dayDestParts,
            activities: [],
            origin: 'explicit',
          });
        }
      }
      continue;
    }

    // Fallback: date-headed itinerary blocks (e.g. "15 Dec 2026: Khammam to Panskura") when no explicit Day N headers matched yet
    const dtMatch = line.match(dateHeaderRe);
    if (dtMatch && !/^(?:start|end|departure|return|check-?in|check-?out)\s*date/i.test(line)) {
      const dateStr = dtMatch[1] || dtMatch[2] || dtMatch[3] || '';
      const parsedDate = parseIsoDateFromText(dateStr);
      const restTitle = (dtMatch[4] || '').trim();
      if (parsedDate && restTitle) {
        const nextNum = dayMap.size + 1;
        currentDayNum = nextNum;
        const dayDestParts = restTitle
          .split(/[→\->,]/)
          .map((s) => s.trim())
          .filter((s) => isValidPlaceName(s) && !/^\d+$/.test(s));
        dayMap.set(nextNum, {
          dayNumber: nextNum,
          date: parsedDate,
          dateOrigin: 'explicit',
          title: restTitle,
          destinations: dayDestParts,
          activities: [],
          origin: 'explicit',
        });
        continue;
      }
    }

    if (currentDayNum !== null) {
      const dayObj = dayMap.get(currentDayNum)!;
      if (/^(?:here is|sure|let me know|hope this helps|would you like)/i.test(line)) continue;

      const timeMatch = line.match(/\b(\d{1,2}:\d{2}\s*(?:AM|PM)?)\b/i);
      const itemType: ImportedItineraryDay['activities'][0]['itemType'] =
        /temple|darshan|mandir|aarti|ఆలయం|దర్శనం/i.test(line)
          ? 'Darshan'
          : /train|bus|flight|auto|taxi|cab|depart|board|arrive|reach/i.test(line)
            ? 'Transport'
            : /hotel|stay|check-?in|check-?out|dharamshala|niwas|overnight/i.test(line)
              ? 'Stay'
              : /breakfast|lunch|dinner|food|meal|prasadam/i.test(line)
                ? 'Food'
                : 'Sightseeing';

      if (/overnight\s*(?:at|in)?\s*[:-]?\s*(.+)/i.test(line)) {
        const ov = line.match(/overnight\s*(?:at|in)?\s*[:-]?\s*(.+)/i);
        if (ov?.[1]) dayObj.overnightLocation = ov[1].trim();
      }

      if (!dayObj.activities.some((a) => a.title.toLowerCase() === line.toLowerCase())) {
        dayObj.activities.push({
          title: line,
          itemType,
          time: timeMatch?.[1],
          origin: 'explicit',
        });
      }
    }
  }

  // Never manufacture itinerary days when none were provided in the source plan
  const sortedDays = Array.from(dayMap.values()).sort((a, b) => a.dayNumber - b.dayNumber);

  const finalDuration = Math.max(sortedDays.length, statedDuration, 1);
  if (startDateVal && !endDateVal && (sortedDays.length > 1 || statedDuration > 1)) {
    endDateVal = addDaysIso(startDateVal, finalDuration - 1);
    endOrigin = 'inferred';
  }

  // 7. Transport Extraction (only real journeys, zero generic placeholders, zero advice-as-transport)
  const transport: ImportedTransportLeg[] = [];
  let activeDayForTransport: number | undefined;
  const namedServiceRe = /\b((?!(?:Board|Take|Catch|Book)\b)[A-Z][a-zA-Z]+(?:\s+(?!(?:Board|Take|Catch|Book)\b)[A-Z][a-zA-Z]+){0,3}\s+(?:Express|Superfast|Mail|Passenger|Vande Bharat|Rajdhani|Shatabdi|Duronto|Intercity)|(?:APSRTC|TSRTC|KSRTC|MSRTC|IndiGo|Air India|SpiceJet|Vistara|Akasa)(?:\s+[A-Za-z]+)?)\b/;
  const adviceSkipRe = /^(?:note|tip|remember|carry|pack|don't forget|book\s+(?:train|bus|flight)?\s*tickets?\s+(?:early|in advance)|local\s+(?:buses|trains|autos)|trains?\s+and\s+buses\s+are)\b/i;

  for (const line of lines) {
    const dm = line.match(dayHeaderRe);
    if (dm) {
      activeDayForTransport = Number(dm[1] || dm[3]);
    }
    if (/^transport\s*[:-]/i.test(line) || adviceSkipRe.test(line)) continue;

    const hasTransportWord = /\b(?:train|express|vande bharat|rajdhani|shatabdi|bus|apsrtc|tsrtc|ksrtc|flight|indigo|air india)\b/i.test(line);
    const routeMatch = line.match(/(?:from\s+)?([A-Z][A-Za-z\s]{2,24}?)\s*(?:->|→|\bto\b)\s*([A-Z][A-Za-z\s]{2,24}?)(?:\s+(?:by|via|on|at|in|for|\(|$)|[,.;(]|$)/);
    const serviceNameMatch = line.match(namedServiceRe);
    const trainNumMatch = line.match(/\b(\d{4,5})\b/) || line.match(/\b([A-Z]{2}-?\d{3,4})\b/);

    // Must have either a transport word + (route OR named service OR train number), not a generic sentence
    if (!hasTransportWord) continue;
    if (!routeMatch && !serviceNameMatch && !trainNumMatch) continue;

    const mode: TransportMode = /flight|indigo|air india|spicejet|vistara|akasa/i.test(line)
      ? 'Other'
      : /apsrtc|tsrtc|ksrtc|volvo|bus/i.test(line)
        ? 'State Bus'
        : 'Train';
    const pnrMatch = line.match(/\bPNR\s*[:#-]?\s*([A-Z0-9]{6,12})\b/i);
    const fare = parseAmountInr(line);
    const isBooked = /\b(?:booked|confirmed)\b/i.test(line) && Boolean(pnrMatch || trainNumMatch);

    const prevDest = transport[transport.length - 1]?.toLocation;
    const fromLoc = routeMatch?.[1]?.trim() || (activeDayForTransport === 1 ? originVal : prevDest) || '';
    const dayDest = activeDayForTransport ? dayMap.get(activeDayForTransport)?.destinations?.[0] : undefined;
    const toLoc = routeMatch?.[2]?.trim() || dayDest || '';

    if (!fromLoc && !toLoc && !serviceNameMatch && !trainNumMatch) continue;

    if (fromLoc && !originVal && activeDayForTransport === 1) {
      originVal = fromLoc;
      originOrigin = 'inferred';
    }
    if (toLoc && isValidPlaceName(toLoc) && !explicitDestinations.some((x) => x.toLowerCase() === toLoc.toLowerCase())) {
      explicitDestinations.push(toLoc);
    }

    transport.push({
      id: toDeterministicUUID(`ai-tr-${transport.length + 1}-${line.slice(0, 32)}`),
      dayNumber: activeDayForTransport,
      mode,
      serviceName: serviceNameMatch?.[1]?.trim(),
      serviceNumber: trainNumMatch?.[1],
      serviceNumberOrigin: trainNumMatch?.[1] ? 'explicit' : 'missing',
      fromLocation: fromLoc,
      toLocation: toLoc,
      date: activeDayForTransport && startDateVal ? addDaysIso(startDateVal, activeDayForTransport - 1) : undefined,
      estimatedCost: fare,
      pnr: pnrMatch?.[1],
      bookingStatus: isBooked ? 'Booked' : 'Needs verification',
      origin: 'explicit',
    });
  }

  // 8. Accommodation Extraction (only real stays/properties, never generic advice or 'See itinerary')
  const accommodations: ImportedAccommodationStay[] = [];
  let activeDayForStay: number | undefined;
  const stayAdviceSkipRe = /^(?:book\s+(?:a|your)?\s*(?:hotel|stay|room|accommodation)|accommodation\s*(?:options|:-)|hotels?\s+are\s+available|look\s+for\s+hotels?)/i;

  for (const line of lines) {
    const dm = line.match(dayHeaderRe);
    if (dm) {
      activeDayForStay = Number(dm[1] || dm[3]);
      continue;
    }
    if (stayAdviceSkipRe.test(line)) continue;
    const stayCue = line.match(/(?:check\s*in\s+(?:at|to)\s+|stay\s+(?:at|in)\s+|overnight\s+(?:at|in)\s+|hotel\s+|dharamshala|bhakta\s+niwas|ashram|guest\s+house|homestay|lodge)(.+)?/i);
    if (!stayCue) continue;

    const cleanStayName = line
      .replace(/^(?:check\s*in\s+(?:at|to)|stay\s+(?:at|in)|overnight\s+(?:at|in))\s+/i, '')
      .replace(/\s*\([^)]*₹[^)]*\)\s*$/, '')
      .trim()
      .slice(0, 80);
    if (cleanStayName.length < 4) continue;

    const stayType: StayType = /dharamshala|niwas/i.test(line)
      ? 'Dharamshala'
      : /ashram/i.test(line)
        ? 'Ashram'
        : /guest house/i.test(line)
          ? 'Guest House'
          : 'Budget Hotel';
    const cost = parseAmountInr(line);
    const isBooked = /\b(?:booked|confirmed)\b/i.test(line) && !/not\s+booked/i.test(line);
    const dayRef = activeDayForStay ? dayMap.get(activeDayForStay) : undefined;
    accommodations.push({
      id: toDeterministicUUID(`ai-stay-${accommodations.length + 1}-${cleanStayName.slice(0, 32)}`),
      dayNumber: activeDayForStay,
      name: cleanStayName,
      stayType,
      city: dayRef?.destinations[0] || explicitDestinations[0] || '',
      checkinDate: activeDayForStay && startDateVal ? addDaysIso(startDateVal, activeDayForStay - 1) : undefined,
      estimatedCost: cost,
      bookingStatus: isBooked ? 'Booked' : 'Option identified',
      origin: 'explicit',
    });
  }

  // 9. Places, Checklist & Notes Extraction
  const allOrderedDestinations = [...explicitDestinations];
  for (const d of sortedDays) {
    for (const dest of d.destinations) {
      if (isValidPlaceName(dest) && !allOrderedDestinations.some((x) => x.toLowerCase() === dest.toLowerCase())) {
        allOrderedDestinations.push(dest);
      }
    }
  }
  if (allOrderedDestinations.length === 0 && sourceText.length > 0) {
    const lowerText = sourceText.toLowerCase();
    const hits: Array<{ idx: number; name: string }> = [];
    for (const dest of ATLAS_DESTINATIONS || []) {
      const candidate = dest.name.trim();
      if (candidate.length < 4) continue;
      if (originVal && candidate.toLowerCase() === originVal.toLowerCase()) continue;
      const re = new RegExp(`\\b${candidate.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
      const m = re.exec(lowerText);
      if (m) {
        hits.push({ idx: m.index, name: candidate });
      }
    }
    hits.sort((a, b) => a.idx - b.idx);
    for (const h of hits) {
      if (!allOrderedDestinations.some((x) => x.toLowerCase() === h.name.toLowerCase())) {
        allOrderedDestinations.push(h.name);
      }
    }
  }

  const places: ImportedPlaceItem[] = allOrderedDestinations.map((destName, idx) => {
    const cat = lookupCatalogPlace(destName);
    const matchingDay = sortedDays.find((d) => d.destinations.some((x) => x.toLowerCase() === destName.toLowerCase()));
    return {
      id: toDeterministicUUID(`ai-place-${idx + 1}-${destName.toLowerCase()}`),
      name: destName,
      state: cat?.state,
      city: cat?.city || destName,
      placeType: inferPlaceType(destName, cat?.category),
      dayNumber: matchingDay?.dayNumber,
      lat: cat?.lat,
      lng: cat?.lng,
      origin: 'explicit',
    };
  });

  const checklist: AiTripImportDraft['checklist'] = [];
  const notes: AiTripImportDraft['notes'] = [];

  for (const line of lines) {
    if (/^(?:pack|carry|bring|checklist|don'?t forget|remember to)\b/i.test(line)) {
      checklist.push({
        title: line,
        category: /id|aadhaar|ticket|pass|document/i.test(line)
          ? 'Documents'
          : /medicine|first aid/i.test(line)
            ? 'Medicines'
            : /charger|power bank|phone/i.test(line)
              ? 'Electronics'
              : 'Packing',
        origin: 'explicit',
      });
    } else if (/^(?:note|tip|important|dress code|darshan timing|warning|instruction)\s*[:-]/i.test(line)) {
      notes.push({
        title: line.split(':')[0]?.trim() || 'Travel Tip',
        content: line,
        category: /warning|emergency/i.test(line) ? 'Emergency' : 'Travel Tip',
        origin: 'explicit',
      });
    }
  }

  // 9. Bookings (only concrete tickets/PNRs/passes — never from generic advice)
  const bookings: ImportedBookingItem[] = [];
  for (const line of lines) {
    if (/^(?:pack|carry|bring|remember|note|tip|book\s+tickets?\s+(?:early|in advance))\b/i.test(line)) continue;
    const isBookingCue = /\b(?:pnr\s*[:#-]?|booked\s+|confirmed\s+|e-ticket|ticket\s*#|darshan\s*pass|vip\s*darshan|seva\s*ticket|book\s+darshan\s+pass)\b/i.test(line);
    if (!isBookingCue) continue;
    const pnrMatch = line.match(/\bpnr\s*[:#-]?\s*([A-Z0-9]{6,12})\b/i);
    const isConfirmed = /\bconfirmed\b/i.test(line) && Boolean(pnrMatch);
    let bookingType: BookingType = 'Other';
    if (/\b(train|irctc|rail|express)\b/i.test(line)) bookingType = 'Train';
    else if (/\b(bus|apsrtc|tsrtc|ksrtc|volvo)\b/i.test(line)) bookingType = 'Bus';
    else if (/\b(hotel|stay|dharamshala|ashram|resort|check-?in)\b/i.test(line)) bookingType = 'Accommodation';
    else if (/\b(darshan|temple|seva|pooja|aarti|pass)\b/i.test(line)) bookingType = 'Temple booking';
    else if (/\b(aadhaar|passport|id|permit|document)\b/i.test(line)) bookingType = 'ID / document';

    const cleanTitle = line.replace(/^[-•*\d.)\s]+/, '').slice(0, 90);
    if (cleanTitle.length >= 4 && !bookings.some((b) => b.title.toLowerCase() === cleanTitle.toLowerCase())) {
      bookings.push({
        id: `bk-${bookings.length + 1}`,
        title: cleanTitle,
        bookingType,
        referencePnr: pnrMatch ? pnrMatch[1].toUpperCase() : undefined,
        status: isConfirmed ? 'Confirmed' : 'Needs verification',
        notes: isConfirmed ? undefined : 'Verify booking confirmation & ticket details',
        origin: 'explicit',
      });
    }
  }

  // 10. Synthesize missing title/origin and collect missingFields
  if (!titleVal) {
    if (allOrderedDestinations.length > 0) {
      titleVal = `${allOrderedDestinations.slice(0, 2).join(' & ')} (${finalDuration} Days)`;
      titleOrigin = 'suggested';
    } else {
      titleVal = 'Imported AI Travel Plan';
      titleOrigin = 'suggested';
    }
  }
  if (!originVal) {
    originVal = '';
    missingFields.push('Origin city');
  }
  if (!startDateVal) missingFields.push('Start date');
  if (!endDateVal) missingFields.push('End date');
  if (totalBudgetVal === 0) missingFields.push('Total estimated budget');
  if (transport.some((t) => t.serviceNumberOrigin === 'missing')) {
    missingFields.push('Train/flight numbers (not invented — review & add if booked)');
  }

  return {
    idempotencyHash: simpleHash(`${titleVal}::${sourceText.slice(0, 2000)}::${sortedDays.length}`),
    sourceText,
    title: { value: titleVal, origin: titleOrigin },
    description: {
      value: `${finalDuration}-day ${travelTypeVal.toLowerCase()} trip${allOrderedDestinations.length ? ` covering ${allOrderedDestinations.slice(0, 4).join(', ')}` : ''}`,
      origin: 'inferred',
    },
    origin: { value: originVal, origin: originOrigin },
    destinations: {
      value: allOrderedDestinations,
      origin: allOrderedDestinations.length > 0 ? 'explicit' : 'missing',
    },
    startDate: { value: startDateVal, origin: startOrigin },
    endDate: { value: endDateVal, origin: endOrigin },
    durationDays: { value: finalDuration, origin: sortedDays.length > 0 ? 'explicit' : 'inferred' },
    travelersCount: { value: travelersVal, origin: travelersOrigin },
    travelType: { value: travelTypeVal, origin: travelTypeOrigin },
    budget: {
      totalBudget: { value: totalBudgetVal, origin: totalBudgetOrigin },
      currency: 'INR',
      categories: categoryBudgets,
      emergencyReserve,
      categorySum,
      hasMismatch: hasBudgetMismatch,
    },
    days: sortedDays,
    transport,
    accommodations,
    places,
    bookings,
    checklist,
    notes,
    warnings,
    missingFields,
  };
}

export async function extractTripWithProgress(
  rawText: string,
  onProgress?: (event: ExtractionProgressEvent) => void,
  stepDelayMs = 140
): Promise<AiTripImportDraft> {
  const total = EXTRACTION_STAGES.length;
  for (let i = 0; i < total; i++) {
    const st = EXTRACTION_STAGES[i];
    onProgress?.({
      stage: st.id,
      label: st.label,
      index: i + 1,
      total,
      percent: Math.round(((i + 1) / total) * 100),
    });
    if (stepDelayMs > 0 && i < total - 1) {
      await new Promise((r) => setTimeout(r, stepDelayMs));
    }
  }
  return extractTripFromPastedPlan(rawText);
}

export interface ImportCompletenessReport {
  percentage: number;
  extractedCount: number;
  completeCount: number;
  partialCount: number;
  totalSections: number;
  explanation: string;
  sections: Array<{
    key: string;
    label: string;
    count: number;
    status: 'extracted' | 'partial' | 'missing';
  }>;
  missingSummary: string[];
}

export function computeImportCompleteness(draft: AiTripImportDraft): ImportCompletenessReport {
  const validPlaces = draft.places.filter((p) => isValidPlaceName(p.name));
  const validTransport = draft.transport.filter(
    (t) =>
      isValidPlaceName(t.fromLocation) ||
      isValidPlaceName(t.toLocation) ||
      Boolean(t.serviceName?.trim()) ||
      Boolean(t.serviceNumber?.trim())
  );
  const validStays = draft.accommodations.filter(
    (s) => s.name.trim().length >= 3 && !GENERIC_PLACEHOLDER_RE.test(s.name.trim())
  );
  const validBookings = (draft.bookings || []).filter(
    (b) => b.title.trim().length >= 3 && !GENERIC_PLACEHOLDER_RE.test(b.title.trim())
  );
  const validDays = draft.days.filter((d) => d.title.trim().length > 0);
  const hasOrigin = isValidPlaceName(draft.origin.value);
  const hasStart = Boolean(draft.startDate.value);
  const hasTitle = Boolean(draft.title.value.trim()) && draft.title.origin !== 'missing';

  const sections: ImportCompletenessReport['sections'] = [
    {
      key: 'overview',
      label: 'Overview',
      count: hasTitle ? 1 : 0,
      status: hasTitle && hasStart && hasOrigin ? 'extracted' : hasTitle ? 'partial' : 'missing',
    },
    {
      key: 'itinerary',
      label: 'Itinerary',
      count: validDays.length,
      status:
        validDays.length > 0 && validDays.some((d) => d.activities.length > 0 || d.destinations.length > 0)
          ? 'extracted'
          : validDays.length > 0
            ? 'partial'
            : 'missing',
    },
    {
      key: 'places',
      label: 'Places',
      count: validPlaces.length,
      status: validPlaces.length > 0 ? 'extracted' : 'missing',
    },
    {
      key: 'transport',
      label: 'Transport',
      count: validTransport.length,
      status:
        validTransport.length > 0 && validTransport.every((t) => isValidPlaceName(t.toLocation))
          ? 'extracted'
          : validTransport.length > 0
            ? 'partial'
            : 'missing',
    },
    {
      key: 'accommodations',
      label: 'Accommodation',
      count: validStays.length,
      status: validStays.length > 0 ? 'extracted' : 'missing',
    },
    {
      key: 'budget',
      label: 'Budget',
      count: draft.budget.totalBudget.value > 0 ? 1 : Object.keys(draft.budget.categories).length,
      status:
        draft.budget.totalBudget.value > 0
          ? 'extracted'
          : Object.keys(draft.budget.categories).length > 0
            ? 'partial'
            : 'missing',
    },
    {
      key: 'bookings',
      label: 'Bookings',
      count: validBookings.length,
      status: validBookings.length > 0 ? 'extracted' : 'missing',
    },
    {
      key: 'checklist',
      label: 'Checklist',
      count: draft.checklist.length,
      status: draft.checklist.length > 0 ? 'extracted' : 'missing',
    },
    {
      key: 'notes',
      label: 'Notes',
      count: draft.notes.length,
      status: draft.notes.length > 0 ? 'extracted' : 'missing',
    },
  ];

  let score = 0;
  for (const s of sections) {
    if (s.status === 'extracted') score += 1;
    else if (s.status === 'partial') score += 0.5;
  }
  const percentage = Math.round((score / sections.length) * 100);
  const completeCount = sections.filter((s) => s.status === 'extracted').length;
  const partialCount = sections.filter((s) => s.status === 'partial').length;
  const extractedCount = completeCount + partialCount;
  const missingSummary = sections.filter((s) => s.status === 'missing').map((s) => s.label);
  const explanation = `${completeCount} complete, ${partialCount} partial of ${sections.length} sections (${percentage}%)`;

  return {
    percentage,
    extractedCount,
    completeCount,
    partialCount,
    totalSections: sections.length,
    explanation,
    sections,
    missingSummary,
  };
}

export interface AiTripDiffSummary {
  existingTitle: string;
  incomingTitle: string;
  existingDays: number;
  incomingDays: number;
  existingBudget: number;
  incomingBudget: number;
  newDaysCount: number;
}

export async function compareDraftWithExistingTrip(
  draft: AiTripImportDraft,
  existingTripId: string
): Promise<AiTripDiffSummary | null> {
  const full = await getFullTripData(existingTripId);
  if (!full.trip) return null;
  const existingDayNums = new Set(full.days.map((d) => d.dayNumber));
  const newDaysCount = draft.days.filter((d) => !existingDayNums.has(d.dayNumber)).length;
  return {
    existingTitle: full.trip.title,
    incomingTitle: draft.title.value,
    existingDays: full.days.length,
    incomingDays: draft.days.length,
    existingBudget: Number(full.trip.totalBudget || 0),
    incomingBudget: Number(draft.budget.totalBudget.value || 0),
    newDaysCount,
  };
}

/**
 * Persist an AI-imported draft into NIKDHARA's canonical Dexie tables + syncQueue
 * using deterministic IDs for idempotency (preventing duplicate trips or days on retry).
 */
export async function createTripFromAiImport(
  draft: AiTripImportDraft,
  options?: { saveSourcePlan?: boolean; targetTripId?: string; importId?: string }
): Promise<{
  tripId: string;
  created: boolean;
  counts: {
    days: number;
    activities: number;
    transport: number;
    accommodations: number;
    places: number;
    bookings: number;
    checklist: number;
    notes: number;
  };
}> {
  const uid = getActiveUserId();
  const now = new Date().toISOString();
  const tripId =
    options?.targetTripId ||
    toDeterministicUUID(`ai-trip-${uid}-${draft.idempotencyHash}`);

  const existingTrip = await db.trips.get(tripId);
  const startDate = draft.startDate.value || now.slice(0, 10);
  const endDate =
    draft.endDate.value ||
    addDaysIso(startDate, Math.max(0, draft.days.length - 1)) ||
    startDate;

  const tripRecord: Trip = {
    id: tripId,
    userId: uid,
    title: draft.title.value.trim() || 'Imported AI Trip',
    origin: draft.origin.value.trim() || 'Not specified',
    destination: draft.destinations.value.join(' • ') || draft.title.value,
    startDate,
    endDate,
    totalBudget: Number(draft.budget.totalBudget.value || 0),
    emergencyReserve: Number(draft.budget.emergencyReserve?.value || 0),
    openingCash: 0,
    isActive: true,
    status: 'planning',
    tripType: draft.travelType.value,
    placesCount: draft.places.length,
    notes: draft.description.value,
    createdAt: existingTrip?.createdAt || now,
    updatedAt: now,
  };

  const dayRecords: ItineraryDay[] = [];
  const itemRecords: ItineraryItem[] = [];

  for (const d of draft.days) {
    const dayId = toDeterministicUUID(`${tripId}-day-${d.dayNumber}`);
    const dayDate = d.date || addDaysIso(startDate, d.dayNumber - 1) || startDate;
    const themeType: DayThemeType = d.activities.some((a) => a.itemType === 'Darshan')
      ? 'Temple'
      : d.activities.some((a) => a.itemType === 'Transport')
        ? 'Transport'
        : 'Sightseeing';

    dayRecords.push({
      id: dayId,
      tripId,
      dayNumber: d.dayNumber,
      date: dayDate,
      title: d.title || `Day ${d.dayNumber}`,
      location: d.destinations.join(' → ') || d.startingLocation || '',
      originCity: d.startingLocation,
      destinationCity: d.destinations[d.destinations.length - 1],
      themeType,
      tasks: [],
      status: 'Planned',
      details: d.notes || (d.overnightLocation ? `Overnight: ${d.overnightLocation}` : undefined),
      createdAt: now,
      updatedAt: now,
    });

    d.activities.forEach((act, idx) => {
      itemRecords.push({
        id: toDeterministicUUID(`${dayId}-item-${idx + 1}`),
        tripId,
        dayId,
        title: act.title,
        itemType: act.itemType,
        startTime: act.time,
        location: act.location,
        isCompleted: false,
        needsVerification: act.origin !== 'explicit',
        sortOrder: idx,
        createdAt: now,
        updatedAt: now,
      });
    });
  }

  const transportRecords: TransportLeg[] = draft.transport.map((t, idx) => ({
    id: toDeterministicUUID(`${tripId}-transport-${idx + 1}`),
    tripId,
    dayId: t.dayNumber ? toDeterministicUUID(`${tripId}-day-${t.dayNumber}`) : undefined,
    fromLocation: t.fromLocation,
    toLocation: t.toLocation,
    mode: t.mode,
    serviceNumber: t.serviceNumber,
    departureTime: t.departureTime,
    arrivalTime: t.arrivalTime,
    date: t.date,
    status: t.bookingStatus,
    needsVerification: t.bookingStatus === 'Needs verification' || t.serviceNumberOrigin === 'missing',
    estimatedCost: t.estimatedCost,
    notes: t.pnr ? `PNR: ${t.pnr}` : undefined,
    createdAt: now,
    updatedAt: now,
  }));

  const stayRecords: AccommodationStay[] = draft.accommodations.map((s, idx) => ({
    id: toDeterministicUUID(`${tripId}-stay-${idx + 1}`),
    tripId,
    dayId: s.dayNumber ? toDeterministicUUID(`${tripId}-day-${s.dayNumber}`) : undefined,
    name: s.name,
    stayType: s.stayType,
    city: s.city,
    checkinDate: s.checkinDate,
    checkoutDate: s.checkoutDate,
    estimatedCost: Number(s.estimatedCost || 0),
    bookingStatus: s.bookingStatus,
    needsVerification: s.bookingStatus !== 'Booked',
    notes: s.notes,
    createdAt: now,
    updatedAt: now,
  }));

  const placeRecords: Place[] = draft.places.map((p, idx) => ({
    id: toDeterministicUUID(`${tripId}-place-${idx + 1}`),
    tripId,
    dayId: p.dayNumber ? toDeterministicUUID(`${tripId}-day-${p.dayNumber}`) : undefined,
    name: p.name,
    placeType: p.placeType,
    city: p.city || p.name || '',
    state: p.state,
    lat: p.lat,
    lng: p.lng,
    visitedStatus: 'Planned',
    needsVerification: false,
    notes: p.notes,
    createdAt: now,
    updatedAt: now,
  }));

  const checklistRecords: ChecklistItem[] = draft.checklist.map((c, idx) => ({
    id: toDeterministicUUID(`${tripId}-chk-${idx + 1}`),
    tripId,
    category: c.category,
    title: c.title,
    isCompleted: false,
    sortOrder: idx,
    createdAt: now,
    updatedAt: now,
  }));

  const bookingRecords: Booking[] = (draft.bookings || []).map((b, idx) => ({
    id: toDeterministicUUID(`${tripId}-booking-${idx + 1}`),
    tripId,
    title: b.title,
    bookingType: b.bookingType,
    referencePnr: b.referencePnr,
    provider: b.provider,
    bookingDate: b.bookingDate,
    status: b.status,
    notes: b.notes,
    createdAt: now,
    updatedAt: now,
  }));

  const noteRecords: TripNote[] = draft.notes.map((n, idx) => ({
    id: toDeterministicUUID(`${tripId}-note-${idx + 1}`),
    tripId,
    title: n.title,
    content: n.content,
    category: n.category,
    createdAt: now,
    updatedAt: now,
  }));

  if (options?.saveSourcePlan !== false && draft.sourceText.trim()) {
    noteRecords.unshift({
      id: toDeterministicUUID(`${tripId}-source-plan`),
      tripId,
      title: 'Source Plan (Original ChatGPT Text)',
      content: draft.sourceText,
      category: 'General',
      noteType: 'Reminder',
      tags: ['Source Plan', 'AI Trip Import'],
      createdAt: now,
      updatedAt: now,
    });
  }

  await db.transaction(
    'rw',
    [
      db.trips,
      db.itineraryDays,
      db.itineraryItems,
      db.transportLegs,
      db.accommodations,
      db.places,
      db.bookings,
      db.checklists,
      db.notes,
      db.meta,
    ],
    async () => {
      await db.trips.put(tripRecord);
      if (dayRecords.length > 0) await db.itineraryDays.bulkPut(dayRecords);
      if (itemRecords.length > 0) await db.itineraryItems.bulkPut(itemRecords);
      if (transportRecords.length > 0) await db.transportLegs.bulkPut(transportRecords);
      if (stayRecords.length > 0) await db.accommodations.bulkPut(stayRecords);
      if (placeRecords.length > 0) await db.places.bulkPut(placeRecords);
      if (bookingRecords.length > 0) await db.bookings.bulkPut(bookingRecords);
      if (checklistRecords.length > 0) await db.checklists.bulkPut(checklistRecords);
      if (noteRecords.length > 0) await db.notes.bulkPut(noteRecords);
      if (draft.sourceText.trim()) {
        await db.meta.put({
          key: `ai_source_plan:${tripId}`,
          value: draft.sourceText,
          updatedAt: now,
        });
      }
    }
  );

  // Queue every record for cloud synchronization
  await queueOfflineChange('trips', existingTrip ? 'update' : 'insert', tripRecord.id, tripRecord);
  for (const d of dayRecords) await queueOfflineChange('itineraryDays', 'insert', d.id, d);
  for (const i of itemRecords) await queueOfflineChange('itineraryItems', 'insert', i.id, i);
  for (const t of transportRecords) await queueOfflineChange('transportLegs', 'insert', t.id, t);
  for (const s of stayRecords) await queueOfflineChange('accommodations', 'insert', s.id, s);
  for (const p of placeRecords) await queueOfflineChange('places', 'insert', p.id, p);
  for (const b of bookingRecords) await queueOfflineChange('bookings', 'insert', b.id, b);
  for (const c of checklistRecords) await queueOfflineChange('checklists', 'insert', c.id, c);
  for (const n of noteRecords) await queueOfflineChange('notes', 'insert', n.id, n);

  await setActiveTripId(tripId);
  await saveTripImportDraft(draft, 'added_to_trip', options?.importId, tripId);
  saveAiImportHistoryEntry({
    id: tripId,
    title: tripRecord.title,
    sourceText: draft.sourceText,
    createdAt: now,
    daysCount: dayRecords.length,
    destinationsCount: placeRecords.length,
  });

  if (typeof navigator === 'undefined' || navigator.onLine !== false) {
    syncWithCloud(tripId, true).catch(() => { });
  }

  return {
    tripId,
    created: !existingTrip,
    counts: {
      days: dayRecords.length,
      activities: itemRecords.length,
      transport: transportRecords.length,
      accommodations: stayRecords.length,
      places: placeRecords.length,
      bookings: bookingRecords.length,
      checklist: checklistRecords.length,
      notes: noteRecords.length,
    },
  };
}

function readLocalTripImportsForUser(userId: string): SavedTripImportRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(scopeStorageKey(SAVED_IMPORTS_STORAGE_BASE, userId));
    const parsed = raw ? (JSON.parse(raw) as SavedTripImportRecord[]) : [];
    return Array.isArray(parsed) ? parsed.filter((r) => r.userId === userId) : [];
  } catch {
    return [];
  }
}

function writeLocalTripImportsForUser(userId: string, records: SavedTripImportRecord[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(
      scopeStorageKey(SAVED_IMPORTS_STORAGE_BASE, userId),
      JSON.stringify(records.slice(0, 50))
    );
  } catch {
    // Ignore storage quota errors
  }
}

async function syncTripImportToSupabase(record: SavedTripImportRecord): Promise<void> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  if (!isCloudConfigured()) return;
  try {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    const { data: sessionData } = await supabase.auth.getSession();
    const authUid = sessionData?.session?.user?.id;
    if (!authUid || authUid !== record.userId) return;
    await supabase.from('trip_imports').upsert(
      {
        id: record.id,
        user_id: record.userId,
        title: record.title,
        source_content: record.sourceContent,
        extracted_json: record.draft,
        status: record.status,
        linked_trip_id: record.linkedTripId || null,
        completeness_pct: record.completenessPct,
        updated_at: record.updatedAt,
      },
      { onConflict: 'id' }
    );
  } catch {
    // Gracefully ignore if migration 010_trip_imports.sql is not yet applied
  }
}

export async function saveTripImportDraft(
  draft: AiTripImportDraft,
  status: TripImportStatus,
  existingImportId?: string,
  linkedTripId?: string
): Promise<SavedTripImportRecord> {
  const userId = getActiveUserId();
  const now = new Date().toISOString();
  const id =
    existingImportId ||
    toDeterministicUUID(`trip-import-${userId}-${draft.idempotencyHash}-${status === 'added_to_trip' ? 'added' : now}`);
  const completeness = computeImportCompleteness(draft);
  const existingList = await listTripImports();
  const prev = existingList.find((r) => r.id === id);

  const record: SavedTripImportRecord = {
    id,
    userId,
    title: draft.title.value.trim() || 'Untitled AI Travel Plan',
    sourceContent: draft.sourceText,
    draft,
    status,
    linkedTripId: linkedTripId || prev?.linkedTripId,
    completenessPct: completeness.percentage,
    createdAt: prev?.createdAt || now,
    updatedAt: now,
  };

  const next = [record, ...existingList.filter((r) => r.id !== id)];
  writeLocalTripImportsForUser(userId, next);
  try {
    await db.meta.put({
      key: `trip_import:${userId}:${id}`,
      value: JSON.stringify(record),
      updatedAt: now,
    });
  } catch {
    // Ignore Dexie errors in constrained environments
  }

  void syncTripImportToSupabase(record);
  return record;
}

export async function listTripImports(): Promise<SavedTripImportRecord[]> {
  const userId = getActiveUserId();
  const map = new Map<string, SavedTripImportRecord>();

  for (const r of readLocalTripImportsForUser(userId)) {
    map.set(r.id, r);
  }

  try {
    const prefix = `trip_import:${userId}:`;
    const metaRows = await db.meta.where('key').startsWith(prefix).toArray();
    for (const row of metaRows) {
      if (typeof row.value === 'string') {
        const parsed = JSON.parse(row.value) as SavedTripImportRecord;
        if (parsed && parsed.userId === userId) {
          const cur = map.get(parsed.id);
          if (!cur || parsed.updatedAt > cur.updatedAt) {
            map.set(parsed.id, parsed);
          }
        }
      }
    }
  } catch {
    // Ignore Dexie read errors
  }

  return Array.from(map.values()).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function getTripImport(id: string): Promise<SavedTripImportRecord | null> {
  const all = await listTripImports();
  return all.find((r) => r.id === id) || null;
}

export async function deleteTripImport(id: string): Promise<void> {
  const userId = getActiveUserId();
  const remaining = readLocalTripImportsForUser(userId).filter((r) => r.id !== id);
  writeLocalTripImportsForUser(userId, remaining);
  try {
    await db.meta.delete(`trip_import:${userId}:${id}`);
  } catch {
    // Ignore Dexie errors
  }
  if (typeof navigator === 'undefined' || navigator.onLine !== false) {
    try {
      const supabase = getSupabaseClient();
      const { data: sessionData } = (await supabase?.auth.getSession()) || {};
      if (supabase && sessionData?.session?.user?.id === userId) {
        await supabase.from('trip_imports').delete().eq('id', id).eq('user_id', userId);
      }
    } catch {
      // Ignore if migration 010 is not yet applied
    }
  }
}

export async function findDuplicateImport(
  draft: AiTripImportDraft
): Promise<{ kind: 'trip' | 'import'; title: string; status?: TripImportStatus; id: string } | null> {
  const uid = getActiveUserId();
  const candidateTripId = toDeterministicUUID(`ai-trip-${uid}-${draft.idempotencyHash}`);
  try {
    const existingTrip = await db.trips.get(candidateTripId);
    if (existingTrip && existingTrip.userId === uid) {
      return { kind: 'trip', title: existingTrip.title, id: existingTrip.id };
    }
  } catch {
    // Ignore Dexie errors
  }

  const imports = await listTripImports();
  const match = imports.find(
    (imp) =>
      imp.draft.idempotencyHash === draft.idempotencyHash ||
      (imp.title.trim().toLowerCase() === draft.title.value.trim().toLowerCase() &&
        imp.draft.days.length === draft.days.length &&
        imp.draft.days.length > 0)
  );
  if (match) {
    return { kind: 'import', title: match.title, status: match.status, id: match.id };
  }
  return null;
}

export function loadAiImportHistory(): AiImportHistoryEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(scopeStorageKey(HISTORY_STORAGE_BASE));
    return raw ? (JSON.parse(raw) as AiImportHistoryEntry[]) : [];
  } catch {
    return [];
  }
}

export function saveAiImportHistoryEntry(entry: AiImportHistoryEntry): AiImportHistoryEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const prev = loadAiImportHistory().filter((e) => e.id !== entry.id);
    const next = [entry, ...prev].slice(0, 12);
    localStorage.setItem(scopeStorageKey(HISTORY_STORAGE_BASE), JSON.stringify(next));
    return next;
  } catch {
    return [];
  }
}
