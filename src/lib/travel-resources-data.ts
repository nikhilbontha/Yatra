import { scopeStorageKey } from './user-isolation';

export type BookingPortalCategory =
  | 'Trains'
  | 'Buses'
  | 'Flights'
  | 'Accommodation'
  | 'Local Transport'
  | 'Tourism & Activities'
  | 'Temple Booking';

export interface BookingPortalRecord {
  id: string;
  name: string;
  shortLabel: string;
  category: BookingPortalCategory;
  description: string;
  url: string;
  isOfficialGovOrTrust: boolean;
  regionTag?: string;
  lastVerified: string;
}

export const VERIFIED_BOOKING_PORTALS: BookingPortalRecord[] = [
  // Trains
  {
    id: 'irctc',
    name: 'IRCTC Official Rail Booking',
    shortLabel: 'Trains (IRCTC)',
    category: 'Trains',
    description: 'Official Indian Railways e-ticketing, tatkal, and seat availability portal.',
    url: 'https://www.irctc.co.in',
    isOfficialGovOrTrust: true,
    lastVerified: '2026-12-01',
  },
  {
    id: 'indianrail-enquiry',
    name: 'Indian Railways PNR & Seat Enquiry',
    shortLabel: 'PNR & Enquiry',
    category: 'Trains',
    description: 'Official PNR status, train schedule, and fare enquiry.',
    url: 'https://www.indianrail.gov.in',
    isOfficialGovOrTrust: true,
    lastVerified: '2026-12-01',
  },
  {
    id: 'ntes',
    name: 'NTES Live Train Running Status',
    shortLabel: 'Live Train Status',
    category: 'Trains',
    description: 'National Train Enquiry System for live train arrivals & departures.',
    url: 'https://enquiry.indianrail.gov.in',
    isOfficialGovOrTrust: true,
    lastVerified: '2026-12-01',
  },
  // Buses
  {
    id: 'redbus',
    name: 'redBus India',
    shortLabel: 'Buses (redBus)',
    category: 'Buses',
    description: 'Intercity private & RTC bus ticket booking across India.',
    url: 'https://www.redbus.in',
    isOfficialGovOrTrust: false,
    lastVerified: '2026-12-01',
  },
  {
    id: 'tgsrtc',
    name: 'TGSRTC Official Bus Booking',
    shortLabel: 'TGSRTC Buses',
    category: 'Buses',
    description: 'Official Telangana State Road Transport Corporation online reservations.',
    url: 'https://www.tgsrtcbus.in',
    isOfficialGovOrTrust: true,
    regionTag: 'Telangana',
    lastVerified: '2026-12-01',
  },
  {
    id: 'apsrtc',
    name: 'APSRTC Official Bus Booking',
    shortLabel: 'APSRTC Buses',
    category: 'Buses',
    description: 'Official Andhra Pradesh State Road Transport Corporation portal.',
    url: 'https://www.apsrtconline.in',
    isOfficialGovOrTrust: true,
    regionTag: 'Andhra Pradesh',
    lastVerified: '2026-12-01',
  },
  {
    id: 'ksrtc',
    name: 'KSRTC Official Bus Booking',
    shortLabel: 'KSRTC Buses',
    category: 'Buses',
    description: 'Karnataka State Road Transport Corporation official ticket booking.',
    url: 'https://ksrtc.in',
    isOfficialGovOrTrust: true,
    regionTag: 'Karnataka',
    lastVerified: '2026-12-01',
  },
  // Flights
  {
    id: 'google-flights',
    name: 'Google Flights',
    shortLabel: 'Flights (Search)',
    category: 'Flights',
    description: 'Compare airline schedules and fares across domestic & international routes.',
    url: 'https://www.google.com/travel/flights',
    isOfficialGovOrTrust: false,
    lastVerified: '2026-12-01',
  },
  {
    id: 'indigo',
    name: 'IndiGo Official Website',
    shortLabel: 'IndiGo Airlines',
    category: 'Flights',
    description: 'Official IndiGo flight booking, web check-in, and flight status.',
    url: 'https://www.goindigo.in',
    isOfficialGovOrTrust: false,
    lastVerified: '2026-12-01',
  },
  {
    id: 'airindia',
    name: 'Air India Official Website',
    shortLabel: 'Air India',
    category: 'Flights',
    description: 'Official Air India reservations, manage booking, and flight status.',
    url: 'https://www.airindia.com',
    isOfficialGovOrTrust: false,
    lastVerified: '2026-12-01',
  },
  // Accommodation
  {
    id: 'makemytrip',
    name: 'MakeMyTrip Hotels',
    shortLabel: 'Hotels (MMT)',
    category: 'Accommodation',
    description: 'Hotels, homestays, and guest house bookings across India.',
    url: 'https://www.makemytrip.com/hotels/',
    isOfficialGovOrTrust: false,
    lastVerified: '2026-12-01',
  },
  {
    id: 'irctc-retiring',
    name: 'IRCTC Retiring Rooms',
    shortLabel: 'Railway Rooms',
    category: 'Accommodation',
    description: 'Official railway station retiring rooms and dormitories for PNR holders.',
    url: 'https://www.rr.irctc.co.in',
    isOfficialGovOrTrust: true,
    lastVerified: '2026-12-01',
  },
  // Local Transport
  {
    id: 'uber-india',
    name: 'Uber India',
    shortLabel: 'Cabs (Uber)',
    category: 'Local Transport',
    description: 'On-demand city cabs, auto-rickshaws, and intercity rentals.',
    url: 'https://www.uber.com/in/en/',
    isOfficialGovOrTrust: false,
    lastVerified: '2026-12-01',
  },
  {
    id: 'ola-cabs',
    name: 'Ola Cabs',
    shortLabel: 'Cabs (Ola)',
    category: 'Local Transport',
    description: 'Local taxis, outstation cabs, and rental vehicles across Indian cities.',
    url: 'https://www.olacabs.com',
    isOfficialGovOrTrust: false,
    lastVerified: '2026-12-01',
  },
  // Tourism & Activities
  {
    id: 'incredible-india',
    name: 'Incredible India (Ministry of Tourism)',
    shortLabel: 'Incredible India',
    category: 'Tourism & Activities',
    description: 'Official Government of India tourism portal for destinations & heritage.',
    url: 'https://www.incredibleindia.gov.in',
    isOfficialGovOrTrust: true,
    lastVerified: '2026-12-01',
  },
  {
    id: 'asi-tickets',
    name: 'ASI Monument E-Ticketing',
    shortLabel: 'ASI Monuments',
    category: 'Tourism & Activities',
    description: 'Official Archaeological Survey of India entry tickets for UNESCO & heritage sites.',
    url: 'https://asi.payumoney.com',
    isOfficialGovOrTrust: true,
    lastVerified: '2026-12-01',
  },
  // Temple Booking
  {
    id: 'ttd-tirupati',
    name: 'TTD Official Darshan & Stay (Tirupati)',
    shortLabel: 'TTD Tirupati',
    category: 'Temple Booking',
    description: 'Official Tirumala Tirupati Devasthanams Special Entry Darshan & accommodation.',
    url: 'https://ttdevasthanams.ap.gov.in',
    isOfficialGovOrTrust: true,
    regionTag: 'Andhra Pradesh',
    lastVerified: '2026-12-01',
  },
  {
    id: 'shirdi-sai',
    name: 'Shri Saibaba Sansthan Trust (Shirdi)',
    shortLabel: 'Shirdi Sai',
    category: 'Temple Booking',
    description: 'Official online darshan passes, aarti booking, and Bhakta Niwas stays.',
    url: 'https://online.sai.org.in',
    isOfficialGovOrTrust: true,
    regionTag: 'Maharashtra',
    lastVerified: '2026-12-01',
  },
  {
    id: 'kashi-vishwanath',
    name: 'Shri Kashi Vishwanath Temple Trust',
    shortLabel: 'Kashi Vishwanath',
    category: 'Temple Booking',
    description: 'Official Sugam Darshan and Rudrabhishekam booking portal (Varanasi).',
    url: 'https://www.shrikashivishwanath.org',
    isOfficialGovOrTrust: true,
    regionTag: 'Uttar Pradesh',
    lastVerified: '2026-12-01',
  },
  {
    id: 'badrinath-kedarnath',
    name: 'Badrinath-Kedarnath Temple Committee',
    shortLabel: 'Char Dham BKTC',
    category: 'Temple Booking',
    description: 'Official BKTC portal for Char Dham yatra & puja services.',
    url: 'https://badrinath-kedarnath.gov.in',
    isOfficialGovOrTrust: true,
    regionTag: 'Uttarakhand',
    lastVerified: '2026-12-01',
  },
];

export interface EmergencyHelplineRecord {
  id: string;
  name: string;
  number: string;
  category: 'National SOS' | 'Police' | 'Medical' | 'Railways' | 'Women & Child' | 'Tourist';
  description: string;
  state: string;
  source: string;
  lastVerified: string;
}

export const VERIFIED_EMERGENCY_HELPLINES: EmergencyHelplineRecord[] = [
  {
    id: 'nat-112',
    name: 'National Emergency Helpline (ERSS)',
    number: '112',
    category: 'National SOS',
    description: 'Single pan-India emergency number for Police, Fire, and Ambulance.',
    state: 'All India',
    source: 'Ministry of Home Affairs (112.gov.in)',
    lastVerified: '2026-12-01',
  },
  {
    id: 'pol-100',
    name: 'Police Emergency',
    number: '100',
    category: 'Police',
    description: 'Direct police control room across Indian states.',
    state: 'All India',
    source: 'State Police Services',
    lastVerified: '2026-12-01',
  },
  {
    id: 'amb-108',
    name: 'Medical & Ambulance Services',
    number: '108',
    category: 'Medical',
    description: '24x7 emergency ambulance and medical response.',
    state: 'All India',
    source: 'National Health Mission',
    lastVerified: '2026-12-01',
  },
  {
    id: 'fire-101',
    name: 'Fire & Rescue Services',
    number: '101',
    category: 'National SOS',
    description: 'Fire brigade and disaster rescue helpline.',
    state: 'All India',
    source: 'State Fire Services',
    lastVerified: '2026-12-01',
  },
  {
    id: 'rail-139',
    name: 'Indian Railways Helpline (RailMadad)',
    number: '139',
    category: 'Railways',
    description: '24x7 railway security, medical assistance, and PNR/train complaints.',
    state: 'All India',
    source: 'Ministry of Railways',
    lastVerified: '2026-12-01',
  },
  {
    id: 'women-1091',
    name: 'Women Helpline',
    number: '1091',
    category: 'Women & Child',
    description: 'Dedicated women safety & police assistance helpline.',
    state: 'All India',
    source: 'NCW / State Police',
    lastVerified: '2026-12-01',
  },
  {
    id: 'child-1098',
    name: 'CHILDLINE India',
    number: '1098',
    category: 'Women & Child',
    description: '24x7 national emergency helpline for children in distress.',
    state: 'All India',
    source: 'Ministry of Women & Child Development',
    lastVerified: '2026-12-01',
  },
  {
    id: 'tourist-1363',
    name: 'Incredible India Tourist Helpline',
    number: '1800111363',
    category: 'Tourist',
    description: '24x7 toll-free multilingual tourist helpline (1363 / 1800-11-1363).',
    state: 'All India',
    source: 'Ministry of Tourism, Govt. of India',
    lastVerified: '2026-12-01',
  },
];

/* ============================================================================
   SMART PACKING CHECKLISTS (User-isolated & Trip-aware)
   ============================================================================ */
export type PackingCategory =
  | 'General Travel'
  | 'Solo Travel'
  | 'Family Travel'
  | 'Pilgrimage'
  | 'Temple Visits'
  | 'Trekking & Adventure'
  | 'Road Trips'
  | 'Beach Trips'
  | 'Winter Travel'
  | 'International Travel'
  | 'Business Travel';

export interface PackingItem {
  id: string;
  name: string;
  group: string;
  quantity: number;
  priority: 'Essential' | 'Recommended' | 'Optional';
  packed: boolean;
  notes?: string;
}

export interface PackingChecklist {
  id: string;
  title: string;
  category: PackingCategory;
  tripId?: string;
  items: PackingItem[];
  updatedAt: string;
}

export function generateSmartPackingSuggestions(category: PackingCategory, daysCount = 4): PackingItem[] {
  const base: Omit<PackingItem, 'id'>[] = [
    { name: 'Original Photo ID (Aadhaar / Passport)', group: 'Documents', quantity: 1, priority: 'Essential', packed: false },
    { name: 'Tickets & Stay Confirmations (Offline PDF)', group: 'Documents', quantity: 1, priority: 'Essential', packed: false },
    { name: 'Phone Charger & Power Bank', group: 'Electronics', quantity: 1, priority: 'Essential', packed: false },
    { name: 'Daily Outfits', group: 'Clothes', quantity: Math.max(2, daysCount), priority: 'Essential', packed: false },
    { name: 'Comfortable Walking Footwear', group: 'Footwear', quantity: 1, priority: 'Essential', packed: false },
    { name: 'Personal Medicines & First-Aid Kit', group: 'Health', quantity: 1, priority: 'Essential', packed: false },
    { name: 'Toiletries & Sunscreen', group: 'Toiletries', quantity: 1, priority: 'Recommended', packed: false },
    { name: 'Reusable Water Bottle', group: 'Accessories', quantity: 1, priority: 'Recommended', packed: false },
  ];

  if (category === 'Pilgrimage' || category === 'Temple Visits') {
    base.push(
      { name: 'Traditional Modest Attire (Dhoti / Saree / Kurta)', group: 'Clothes', quantity: 2, priority: 'Essential', packed: false },
      { name: 'Easy Slip-On Footwear & Sock Bag', group: 'Footwear', quantity: 1, priority: 'Recommended', packed: false },
      { name: 'Small Pouch for Cloakroom Valuables', group: 'Accessories', quantity: 1, priority: 'Recommended', packed: false }
    );
  } else if (category === 'Winter Travel' || category === 'Trekking & Adventure') {
    base.push(
      { name: 'Thermal Layer & Windproof Jacket', group: 'Clothes', quantity: 1, priority: 'Essential', packed: false },
      { name: 'Rain Poncho & Grip Trekking Shoes', group: 'Footwear', quantity: 1, priority: 'Essential', packed: false },
      { name: 'ORS Sachets & Torch / Headlamp', group: 'Health', quantity: 2, priority: 'Recommended', packed: false }
    );
  } else if (category === 'International Travel') {
    base.push(
      { name: 'Valid Passport (6+ Months) & Visa Copies', group: 'Documents', quantity: 1, priority: 'Essential', packed: false },
      { name: 'Universal Travel Adapter & Forex Card', group: 'Electronics', quantity: 1, priority: 'Essential', packed: false },
      { name: 'Travel Insurance Policy', group: 'Documents', quantity: 1, priority: 'Essential', packed: false }
    );
  } else if (category === 'Beach Trips') {
    base.push(
      { name: 'Quick-Dry Swimwear & Beach Towel', group: 'Clothes', quantity: 1, priority: 'Recommended', packed: false },
      { name: 'Sunglasses, Hat & Waterproof Phone Pouch', group: 'Accessories', quantity: 1, priority: 'Recommended', packed: false }
    );
  }

  return base.map((item, idx) => ({
    ...item,
    id: `pack-${Date.now()}-${idx}`,
  }));
}

const PACKING_STORAGE_BASE = 'nikdhara_packing_checklists_v1';
const LIBRARY_STORAGE_BASE = 'nikdhara_resource_library_v1';
const MEMORY_FALLBACK = new Map<string, string>();

function readScoped<T>(baseKey: string, fallback: T): T {
  try {
    const key = scopeStorageKey(baseKey);
    const raw =
      typeof localStorage !== 'undefined'
        ? localStorage.getItem(key)
        : MEMORY_FALLBACK.get(key) ?? null;
    if (raw) return JSON.parse(raw) as T;
  } catch {}
  return fallback;
}

function writeScoped(baseKey: string, val: unknown): void {
  try {
    const key = scopeStorageKey(baseKey);
    const s = JSON.stringify(val);
    if (typeof localStorage !== 'undefined') localStorage.setItem(key, s);
    else MEMORY_FALLBACK.set(key, s);
  } catch {}
}

export function loadPackingChecklists(): PackingChecklist[] {
  return readScoped<PackingChecklist[]>(PACKING_STORAGE_BASE, []);
}

export function savePackingChecklists(lists: PackingChecklist[]): void {
  writeScoped(PACKING_STORAGE_BASE, lists);
}

export interface SavedResourceItem {
  id: string;
  kind: 'portal' | 'temple' | 'helpline' | 'tool' | 'note';
  title: string;
  subtitle: string;
  url?: string;
  tripId?: string;
  savedAt: string;
}

export function loadSavedResourceLibrary(): SavedResourceItem[] {
  return readScoped<SavedResourceItem[]>(LIBRARY_STORAGE_BASE, []);
}

export function toggleSavedResource(item: Omit<SavedResourceItem, 'savedAt'>): SavedResourceItem[] {
  const current = loadSavedResourceLibrary();
  const exists = current.some((x) => x.id === item.id);
  const next = exists
    ? current.filter((x) => x.id !== item.id)
    : [{ ...item, savedAt: new Date().toISOString() }, ...current];
  writeScoped(LIBRARY_STORAGE_BASE, next);
  return next;
}
