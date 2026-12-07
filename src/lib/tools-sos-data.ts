import { scopeStorageKey } from './user-isolation';

/* ============================================================================
   PART A: PURE CALCULATORS & UNIT/CURRENCY HELPERS
   ============================================================================ */

export interface BudgetCategoryInput {
  id: string;
  label: string;
  amount: number;
  color: string;
}

export function calculateBudgetSummary(params: {
  totalBudget: number;
  days: number;
  travellers: number;
  emergencyReserve: number;
  allocations: BudgetCategoryInput[];
}) {
  const safeBudget = Math.max(0, Number(params.totalBudget) || 0);
  const safeReserve = Math.max(0, Math.min(safeBudget, Number(params.emergencyReserve) || 0));
  const safeDays = Math.max(1, Number(params.days) || 1);
  const safeTravellers = Math.max(1, Number(params.travellers) || 1);
  const spendable = Math.max(0, safeBudget - safeReserve);
  const allocated = params.allocations.reduce((s, c) => s + Math.max(0, Number(c.amount) || 0), 0);
  const remaining = spendable - allocated;

  return {
    totalBudget: safeBudget,
    emergencyReserve: safeReserve,
    spendable,
    allocated,
    remaining,
    perDay: Math.round(spendable / safeDays),
    perPerson: Math.round(spendable / safeTravellers),
    isOverAllocated: allocated > spendable + 0.01,
  };
}

export type FuelType = 'Petrol' | 'Diesel' | 'CNG' | 'EV';

export function calculateFuelEstimate(params: {
  distanceKm: number;
  mileage: number;
  fuelPrice: number;
  travellers: number;
  fuelType: FuelType;
}) {
  const dist = Math.max(0, Number(params.distanceKm) || 0);
  const mileage = Math.max(0.1, Number(params.mileage) || 1);
  const price = Math.max(0, Number(params.fuelPrice) || 0);
  const travellers = Math.max(1, Number(params.travellers) || 1);

  const quantity = dist / mileage; // Litres, kg, or kWh
  const totalCost = Math.round(quantity * price);
  const perPerson = Math.round(totalCost / travellers);
  const unit = params.fuelType === 'EV' ? 'kWh' : params.fuelType === 'CNG' ? 'kg' : 'L';

  return {
    quantity: Number(quantity.toFixed(2)),
    unit,
    totalCost,
    perPerson,
  };
}

export interface LuggageItem {
  id: string;
  bagName: string;
  name: string;
  weightKg: number;
  quantity: number;
}

export function calculateLuggageSummary(items: LuggageItem[], limitKg: number) {
  const safeLimit = Math.max(1, Number(limitKg) || 15);
  const totalKg = items.reduce(
    (sum, item) => sum + Math.max(0, Number(item.weightKg) || 0) * Math.max(1, Number(item.quantity) || 1),
    0
  );
  const remainingKg = safeLimit - totalKg;
  return {
    totalKg: Number(totalKg.toFixed(2)),
    totalLbs: Number((totalKg * 2.20462).toFixed(2)),
    limitKg: safeLimit,
    limitLbs: Number((safeLimit * 2.20462).toFixed(2)),
    remainingKg: Number(remainingKg.toFixed(2)),
    isOverweight: totalKg > safeLimit,
  };
}

export type UnitCategory = 'distance' | 'weight' | 'temperature' | 'speed' | 'length';

export function convertUnitValue(
  category: UnitCategory,
  value: number,
  from: string,
  to: string
): number {
  const v = Number(value) || 0;
  if (from === to) return v;

  if (category === 'temperature') {
    if (from === 'C' && to === 'F') return Number(((v * 9) / 5 + 32).toFixed(2));
    if (from === 'F' && to === 'C') return Number((((v - 32) * 5) / 9).toFixed(2));
    return v;
  }

  const factors: Record<string, Record<string, number>> = {
    distance: { km: 1000, mi: 1609.344, m: 1 },
    weight: { kg: 1000, lb: 453.59237, g: 1 },
    speed: { kmh: 1, mph: 1.609344 },
    length: { m: 1, ft: 0.3048, in: 0.0254 },
  };
  const map = factors[category];
  if (!map || !map[from] || !map[to]) return v;
  const base = v * map[from];
  return Number((base / map[to]).toFixed(3));
}

export const SUPPORTED_CURRENCIES = [
  'INR',
  'USD',
  'EUR',
  'GBP',
  'AED',
  'SGD',
  'MYR',
  'THB',
  'JPY',
  'AUD',
  'CAD',
] as const;

export interface CurrencyRatesCache {
  base: string;
  rates: Record<string, number>;
  fetchedAt: string;
  isLive: boolean;
}

const CURRENCY_CACHE_KEY = 'nikdhara_currency_rates_cache_v1';

export async function fetchCurrencyRates(base = 'INR'): Promise<CurrencyRatesCache | null> {
  try {
    const res = await fetch(`https://open.er-api.com/v6/latest/${encodeURIComponent(base)}`);
    if (!res.ok) throw new Error('FX unavailable');
    const data = await res.json();
    if (data?.result === 'success' && data?.rates) {
      const payload: CurrencyRatesCache = {
        base,
        rates: data.rates,
        fetchedAt: new Date().toISOString(),
        isLive: true,
      };
      if (typeof localStorage !== 'undefined') {
        try {
          localStorage.setItem(`${CURRENCY_CACHE_KEY}_${base}`, JSON.stringify(payload));
        } catch {}
      }
      return payload;
    }
  } catch {}

  // Offline / API failure: return previously cached rates explicitly labeled isLive: false
  if (typeof localStorage !== 'undefined') {
    try {
      const raw = localStorage.getItem(`${CURRENCY_CACHE_KEY}_${base}`);
      if (raw) {
        const parsed = JSON.parse(raw) as CurrencyRatesCache;
        return { ...parsed, isLive: false };
      }
    } catch {}
  }
  return null;
}

export async function fetchOsrmRoadRoute(
  stops: { lat: number; lng: number }[],
  mode: 'driving' | 'foot' | 'bike' = 'driving'
): Promise<{ distanceKm: number; durationMin: number; geometryCoords: [number, number][] } | null> {
  if (stops.length < 2) return null;
  const profile = mode === 'foot' ? 'foot' : mode === 'bike' ? 'bike' : 'driving';
  const coordStr = stops.map((s) => `${s.lng},${s.lat}`).join(';');
  try {
    const res = await fetch(
      `https://router.project-osrm.org/route/v1/${profile}/${coordStr}?overview=full&geometries=geojson`
    );
    if (!res.ok) return null;
    const data = await res.json();
    const route = data?.routes?.[0];
    if (!route) return null;
    return {
      distanceKm: Number((Number(route.distance || 0) / 1000).toFixed(1)),
      durationMin: Math.round(Number(route.duration || 0) / 60),
      geometryCoords: Array.isArray(route.geometry?.coordinates) ? route.geometry.coordinates : [],
    };
  } catch {
    return null;
  }
}

/* ============================================================================
   PART B: SAFETY SOS DATA MODELS & USER-ISOLATED STORAGE
   ============================================================================ */

export interface TrustedContact {
  id: string;
  name: string;
  phone: string;
  relationship: string;
  email?: string;
  isPrimary?: boolean;
}

export interface MedicalEmergencyCard {
  fullName: string;
  bloodGroup: string;
  allergies: string;
  medicalConditions: string;
  medications: string;
  emergencyContact: string;
  preferredHospital: string;
  instructions: string;
  updatedAt: string;
}

export interface LiveLocationSession {
  active: boolean;
  durationMinutes: number;
  startedAt: string;
  expiresAt: string;
  contactIds: string[];
  lastLat?: number;
  lastLng?: number;
  lastUpdatedAt?: string;
}

export interface TravelCheckIn {
  id: string;
  type: 'Daily Check-in' | 'Reached Destination' | 'Started Journey' | 'Reached Accommodation' | 'Completed Trip' | 'Custom';
  tripId?: string;
  tripTitle?: string;
  scheduledTime: string;
  status: 'pending' | 'confirmed' | 'cancelled';
  escalationConsent: boolean;
  confirmedAt?: string;
  notes?: string;
}

export interface SosEventRecord {
  id: string;
  triggeredAt: string;
  lat?: number;
  lng?: number;
  deliveryMethod: 'native-sms' | 'call-112';
  status: 'prepared' | 'initiated';
  contactCount: number;
  messagePreview: string;
}

export interface SavedCalculationRecord {
  id: string;
  toolName: string;
  summary: string;
  savedAt: string;
}

const MEM_STORE = new Map<string, string>();

function readUserScoped<T>(baseKey: string, fallback: T): T {
  try {
    const key = scopeStorageKey(baseKey);
    const raw =
      typeof localStorage !== 'undefined' ? localStorage.getItem(key) : MEM_STORE.get(key) ?? null;
    if (raw) return JSON.parse(raw) as T;
  } catch {}
  return fallback;
}

function writeUserScoped(baseKey: string, val: unknown): void {
  try {
    const key = scopeStorageKey(baseKey);
    const s = JSON.stringify(val);
    if (typeof localStorage !== 'undefined') localStorage.setItem(key, s);
    else MEM_STORE.set(key, s);
  } catch {}
}

export const loadTrustedContacts = (): TrustedContact[] =>
  readUserScoped<TrustedContact[]>('nikdhara_trusted_contacts_v2', []);

export const saveTrustedContacts = (list: TrustedContact[]): void =>
  writeUserScoped('nikdhara_trusted_contacts_v2', list);

export const loadMedicalCard = (): MedicalEmergencyCard =>
  readUserScoped<MedicalEmergencyCard>('nikdhara_medical_card_v2', {
    fullName: '',
    bloodGroup: '',
    allergies: '',
    medicalConditions: '',
    medications: '',
    emergencyContact: '',
    preferredHospital: '',
    instructions: '',
    updatedAt: '',
  });

export const saveMedicalCard = (card: MedicalEmergencyCard): void =>
  writeUserScoped('nikdhara_medical_card_v2', { ...card, updatedAt: new Date().toISOString() });

export const loadLocationSession = (): LiveLocationSession | null => {
  const s = readUserScoped<LiveLocationSession | null>('nikdhara_live_loc_v2', null);
  if (s && s.active && new Date(s.expiresAt).getTime() <= Date.now()) {
    const expired = { ...s, active: false };
    writeUserScoped('nikdhara_live_loc_v2', expired);
    return expired;
  }
  return s;
};

export const saveLocationSession = (session: LiveLocationSession | null): void =>
  writeUserScoped('nikdhara_live_loc_v2', session);

export const loadTravelCheckIns = (): TravelCheckIn[] =>
  readUserScoped<TravelCheckIn[]>('nikdhara_checkins_v2', []);

export const saveTravelCheckIns = (items: TravelCheckIn[]): void =>
  writeUserScoped('nikdhara_checkins_v2', items);

export const loadSosLogs = (): SosEventRecord[] =>
  readUserScoped<SosEventRecord[]>('nikdhara_sos_logs_v2', []);

export const recordSosEvent = (ev: SosEventRecord): SosEventRecord[] => {
  const next = [ev, ...loadSosLogs()].slice(0, 20);
  writeUserScoped('nikdhara_sos_logs_v2', next);
  return next;
};

export const loadSavedCalculations = (): SavedCalculationRecord[] =>
  readUserScoped<SavedCalculationRecord[]>('nikdhara_saved_calcs_v2', []);

export const saveCalculationRecord = (rec: Omit<SavedCalculationRecord, 'id' | 'savedAt'>): SavedCalculationRecord[] => {
  const next: SavedCalculationRecord[] = [
    { ...rec, id: `calc-${Date.now()}`, savedAt: new Date().toISOString() },
    ...loadSavedCalculations(),
  ].slice(0, 25);
  writeUserScoped('nikdhara_saved_calcs_v2', next);
  return next;
};

export interface SafetyGuideRecord {
  id: string;
  category: string;
  title: string;
  tips: string[];
}

export const TRAVEL_SAFETY_GUIDES: SafetyGuideRecord[] = [
  {
    id: 'sg-solo',
    category: 'Solo Travel Safety',
    title: 'Solo Journey Essentials',
    tips: [
      'Share your itinerary and accommodation details with a trusted contact.',
      'Keep offline copies of photo IDs and emergency numbers (112, 139).',
      'Arrive at unfamiliar stations or towns during daylight when possible.',
    ],
  },
  {
    id: 'sg-women',
    category: 'Women Traveller Safety',
    title: 'Women Safety & Helplines',
    tips: [
      'Save Women Helpline 1091 and National Emergency 112 for one-tap access.',
      'Prefer verified transport portals (state RTC, IRCTC, registered cab apps).',
      'Use opt-in live location sharing with family during late-evening transit.',
    ],
  },
  {
    id: 'sg-train',
    category: 'Night Train Safety',
    title: 'Overnight Rail Travel Tips',
    tips: [
      'Use luggage chains or keep valuables in a small daypack near your berth.',
      'For railway security or medical help onboard, call 139 (RailMadad).',
      'Verify platform and coach position via official NTES before boarding.',
    ],
  },
  {
    id: 'sg-pilgrimage',
    category: 'Pilgrimage Safety',
    title: 'Crowded Temple & Yatra Safety',
    tips: [
      'Follow official temple trust cloakroom rules for phones and bags.',
      'Stay hydrated and carry ORS during long darshan queues or hill climbs.',
      'Keep a paper copy of emergency contact info for elderly family members.',
    ],
  },
  {
    id: 'sg-road',
    category: 'Road Trip Safety',
    title: 'Highway & Hill Driving',
    tips: [
      'Avoid night driving on unfamiliar mountain ghat roads.',
      'Carry a basic first-aid kit, torch, spare tyre, and offline maps.',
      'Check seasonal weather advisories before high-altitude passes.',
    ],
  },
  {
    id: 'sg-digital',
    category: 'Digital Payment Safety',
    title: 'UPI & Card Protection',
    tips: [
      'Never scan unknown QR codes to receive refunds or payments.',
      'Carry moderate emergency cash for remote shrines and hill towns.',
      'Keep bank helpline numbers handy in case a card needs immediate blocking.',
    ],
  },
];
