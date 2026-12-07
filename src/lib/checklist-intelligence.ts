import { Trip, ItineraryDay, ChecklistItem, ChecklistCategory, ChecklistGroup } from '@/types/trip';

export type TripProfileType =
  | 'Pilgrimage'
  | 'Trekking'
  | 'Family Holiday'
  | 'Solo Travel'
  | 'Beach Trip'
  | 'Road Trip'
  | 'Business Travel'
  | 'Weekend Trip'
  | 'Custom Trip';

export interface TravelChecklistPreferences {
  travelStyle: TripProfileType;
  companions: 'Solo' | 'Family' | 'Group';
  preferredTransport: 'Train' | 'Flight' | 'Bus' | 'Car / Road';
  accommodationType: 'Hotel' | 'Dharamshala' | 'Homestay' | 'Hostel';
  dietaryPreference: 'Vegetarian / Satvik' | 'Standard' | 'Vegan';
  includeMedicineReminders: boolean;
  includeTechEssentials: boolean;
  frequentlyForgotten: string[];
  customRecurringItems: string[];
}

export const DEFAULT_CHECKLIST_PREFERENCES: TravelChecklistPreferences = {
  travelStyle: 'Pilgrimage',
  companions: 'Solo',
  preferredTransport: 'Train',
  accommodationType: 'Dharamshala',
  dietaryPreference: 'Vegetarian / Satvik',
  includeMedicineReminders: true,
  includeTechEssentials: true,
  frequentlyForgotten: ['Power bank', 'Extra pair of socks'],
  customRecurringItems: [],
};

export const PREFERENCES_STORAGE_KEY = 'yatra_checklist_preferences_v1';

export function loadChecklistPreferences(): TravelChecklistPreferences {
  if (typeof window === 'undefined') return DEFAULT_CHECKLIST_PREFERENCES;
  try {
    const raw = localStorage.getItem(PREFERENCES_STORAGE_KEY);
    if (!raw) return DEFAULT_CHECKLIST_PREFERENCES;
    const parsed = JSON.parse(raw);
    return { ...DEFAULT_CHECKLIST_PREFERENCES, ...parsed };
  } catch {
    return DEFAULT_CHECKLIST_PREFERENCES;
  }
}

export function saveChecklistPreferences(prefs: TravelChecklistPreferences): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage quota errors
  }
}

export interface SmartSuggestionItem {
  id: string;
  title: string;
  category: ChecklistCategory;
  checklistGroup: ChecklistGroup;
  priority: 'High' | 'Medium' | 'Low';
  reason: string;
  dayId?: string;
}

export interface CommonTemplateGroup {
  id: string;
  name: string;
  description: string;
  items: { title: string; category: ChecklistCategory; group: ChecklistGroup; priority: 'High' | 'Medium' | 'Low' }[];
}

export const COMMON_TRAVEL_TEMPLATES: CommonTemplateGroup[] = [
  {
    id: 'tpl-essentials',
    name: 'Travel Essentials',
    description: 'Core ID, money, phone, charger, power bank & tickets',
    items: [
      { title: 'Government ID Proof (Aadhaar / DL / Passport)', category: 'Documents', group: 'Documents and bookings', priority: 'High' },
      { title: 'Wallet, Cash & UPI / Bank Cards', category: 'Documents', group: 'Before departure', priority: 'High' },
      { title: 'Phone, Charger & Power Bank', category: 'Electronics', group: 'Packing essentials', priority: 'High' },
      { title: 'Confirmed Travel Tickets (Offline PDF)', category: 'Documents', group: 'Documents and bookings', priority: 'High' },
      { title: 'Accommodation Confirmation & Address', category: 'Documents', group: 'Documents and bookings', priority: 'Medium' },
    ],
  },
  {
    id: 'tpl-clothing',
    name: 'Clothing & Wear',
    description: 'Everyday wear, comfortable walking footwear & weather gear',
    items: [
      { title: 'Comfortable Walking Footwear', category: 'Clothing', group: 'Packing essentials', priority: 'High' },
      { title: 'Weather-Appropriate Everyday Clothing', category: 'Clothing', group: 'Packing essentials', priority: 'Medium' },
      { title: 'Extra Pair of Clothes & Undergarments', category: 'Clothing', group: 'Packing essentials', priority: 'Medium' },
      { title: 'Compact Umbrella / Rain Protection', category: 'Gear', group: 'Packing essentials', priority: 'Medium' },
    ],
  },
  {
    id: 'tpl-health',
    name: 'Health & Medical',
    description: 'Regular medicines, first-aid kit & hygiene essentials',
    items: [
      { title: 'Regular Personal Medicines & Prescriptions', category: 'Medicines', group: 'Packing essentials', priority: 'High' },
      { title: 'Basic First-Aid Kit & Pain Relief', category: 'Medicines', group: 'Packing essentials', priority: 'Medium' },
      { title: 'Personal Hygiene & Sanitizer', category: 'Toiletries', group: 'Packing essentials', priority: 'Medium' },
    ],
  },
  {
    id: 'tpl-food-safety',
    name: 'Food, Water & Safety',
    description: 'Reusable water bottle, light snacks & emergency contacts',
    items: [
      { title: 'Reusable Water Bottle (1 Litre)', category: 'Gear', group: 'Packing essentials', priority: 'High' },
      { title: 'Dry Snacks / Energy Bars for Transit', category: 'Pre-Trip Preparation', group: 'Packing essentials', priority: 'Low' },
      { title: 'Emergency Contacts & Family Itinerary Share', category: 'Pre-Trip Preparation', group: 'Travel safety', priority: 'High' },
    ],
  },
];

export const PRE_TRIP_STAGES: {
  stage: 'Before Booking' | 'Before Departure' | 'Departure Day';
  items: { title: string; category: ChecklistCategory; group: ChecklistGroup }[];
}[] = [
  {
    stage: 'Before Booking',
    items: [
      { title: 'Confirm trip dates & duration', category: 'Pre-Trip Preparation', group: 'Before departure' },
      { title: 'Check travel routes & transit connections', category: 'Pre-Trip Preparation', group: 'Before departure' },
      { title: 'Review trip budget & reserve', category: 'Pre-Trip Preparation', group: 'Before departure' },
      { title: 'Research destination & dress requirements', category: 'Pre-Trip Preparation', group: 'Before departure' },
    ],
  },
  {
    stage: 'Before Departure',
    items: [
      { title: 'Confirm train / bus / flight tickets', category: 'Documents', group: 'Documents and bookings' },
      { title: 'Confirm accommodation reservations', category: 'Documents', group: 'Documents and bookings' },
      { title: 'Pack trip essentials & clothing', category: 'Gear', group: 'Packing essentials' },
      { title: 'Download offline tickets & vouchers', category: 'Documents', group: 'Documents and bookings' },
      { title: 'Charge phone, camera & power bank', category: 'Electronics', group: 'Packing essentials' },
      { title: 'Prepare emergency contacts list', category: 'Pre-Trip Preparation', group: 'Travel safety' },
    ],
  },
  {
    stage: 'Departure Day',
    items: [
      { title: 'Check original ID & travel documents', category: 'Documents', group: 'Daily checklist' },
      { title: 'Verify departure time & platform / gate', category: 'Pre-Trip Preparation', group: 'Daily checklist' },
      { title: 'Check luggage locks & daypack', category: 'Gear', group: 'Daily checklist' },
      { title: 'Confirm local station / airport transport', category: 'Pre-Trip Preparation', group: 'Daily checklist' },
    ],
  },
];

export function detectTripProfile(trip?: Trip, days: ItineraryDay[] = []): TripProfileType {
  const hay = `${trip?.title || ''} ${trip?.description || ''} ${days.map(d => `${d.title} ${d.themeType || ''}`).join(' ')}`.toLowerCase();
  if (hay.includes('trek') || hay.includes('hike')) return 'Trekking';
  if (hay.includes('temple') || hay.includes('yatra') || hay.includes('pilgrimage') || hay.includes('darshan') || hay.includes('jyotirlinga')) {
    return 'Pilgrimage';
  }
  if (hay.includes('beach') || hay.includes('goa') || hay.includes('coastal')) return 'Beach Trip';
  if (hay.includes('business') || hay.includes('conference')) return 'Business Travel';
  if (hay.includes('family')) return 'Family Holiday';
  if (hay.includes('road')) return 'Road Trip';
  return 'Custom Trip';
}

export function getSmartChecklistSuggestions(
  trip?: Trip,
  days: ItineraryDay[] = [],
  prefs: TravelChecklistPreferences = DEFAULT_CHECKLIST_PREFERENCES,
  selectedDay?: ItineraryDay | null
): SmartSuggestionItem[] {
  const profile = detectTripProfile(trip, days);
  const out: SmartSuggestionItem[] = [];

  if (profile === 'Pilgrimage') {
    out.push(
      { id: 'sug-pil-1', title: 'Traditional Temple Outfit (Modest Dress Code)', category: 'Clothing', checklistGroup: 'Packing essentials', priority: 'High', reason: 'Pilgrimage trip temple dress code' },
      { id: 'sug-pil-2', title: 'Temple Darshan Entry Ticket / Pass', category: 'Documents', checklistGroup: 'Documents and bookings', priority: 'High', reason: 'Pilgrimage darshan entry' },
      { id: 'sug-pil-3', title: 'Small Hand Towel & Slip-On Footwear', category: 'Clothing', checklistGroup: 'Packing essentials', priority: 'Medium', reason: 'Convenient at temple footwear counters' },
      { id: 'sug-pil-4', title: 'Cash & Coins for Prasad / Hundi / Auto', category: 'Documents', checklistGroup: 'Before departure', priority: 'Medium', reason: 'Small change at temple towns' }
    );
  } else if (profile === 'Trekking') {
    out.push(
      { id: 'sug-trk-1', title: 'Sturdy Trekking Shoes & Grip Socks', category: 'Clothing', checklistGroup: 'Packing essentials', priority: 'High', reason: 'Trekking trail safety' },
      { id: 'sug-trk-2', title: 'Rain Poncho & Windproof Layer', category: 'Gear', checklistGroup: 'Packing essentials', priority: 'High', reason: 'Mountain weather protection' },
      { id: 'sug-trk-3', title: 'Trail First-Aid Kit & Electrolytes', category: 'Medicines', checklistGroup: 'Packing essentials', priority: 'High', reason: 'Trekking health safety' }
    );
  } else if (profile === 'Beach Trip') {
    out.push(
      { id: 'sug-bch-1', title: 'Sunscreen, Sunglasses & Sun Hat', category: 'Toiletries', checklistGroup: 'Packing essentials', priority: 'High', reason: 'Coastal sun protection' },
      { id: 'sug-bch-2', title: 'Quick-Dry Towel & Waterproof Pouch', category: 'Gear', checklistGroup: 'Packing essentials', priority: 'Medium', reason: 'Beach essentials' }
    );
  } else if (profile === 'Family Holiday') {
    out.push(
      { id: 'sug-fam-1', title: 'Family ID Documents & Copies', category: 'Documents', checklistGroup: 'Documents and bookings', priority: 'High', reason: 'Family travel verification' },
      { id: 'sug-fam-2', title: 'Snacks & Kid-Friendly Essentials', category: 'Pre-Trip Preparation', checklistGroup: 'Packing essentials', priority: 'Medium', reason: 'Family comfort on transit' }
    );
  } else {
    out.push(
      { id: 'sug-gen-1', title: 'Confirmed Transport & Stay Vouchers', category: 'Documents', checklistGroup: 'Documents and bookings', priority: 'High', reason: 'Core trip readiness' },
      { id: 'sug-gen-2', title: 'Comfortable Walking Shoes & Daypack', category: 'Gear', checklistGroup: 'Packing essentials', priority: 'Medium', reason: 'Daily sightseeing comfort' }
    );
  }

  if (prefs.includeMedicineReminders) {
    out.push({
      id: 'sug-pref-med',
      title: 'Personal Regular Medicines & Prescriptions',
      category: 'Medicines',
      checklistGroup: 'Packing essentials',
      priority: 'High',
      reason: 'From your Personal Preferences',
    });
  }

  if (prefs.includeTechEssentials) {
    out.push({
      id: 'sug-pref-tech',
      title: 'Power Bank, Charging Cable & Earphones',
      category: 'Electronics',
      checklistGroup: 'Packing essentials',
      priority: 'High',
      reason: 'From your Tech Preferences',
    });
  }

  prefs.frequentlyForgotten.forEach((itemTitle, idx) => {
    if (itemTitle.trim()) {
      out.push({
        id: `sug-fg-${idx}`,
        title: itemTitle.trim(),
        category: 'Gear',
        checklistGroup: 'Packing essentials',
        priority: 'Medium',
        reason: 'Frequently forgotten item',
      });
    }
  });

  if (selectedDay) {
    const dayCity = selectedDay.destinationCity || selectedDay.location || selectedDay.title;
    out.unshift({
      id: `sug-day-${selectedDay.id}`,
      title: `Verify Day ${selectedDay.dayNumber} route & timings (${dayCity})`,
      category: 'Pre-Trip Preparation',
      checklistGroup: 'Daily checklist',
      priority: 'High',
      reason: `Specific to Day ${selectedDay.dayNumber}`,
      dayId: selectedDay.id,
    });
  }

  return out;
}

export function filterNonDuplicateTitles<T extends { title: string }>(
  candidates: T[],
  existingItems: Pick<ChecklistItem, 'title'>[]
): T[] {
  const existingSet = new Set(existingItems.map(i => i.title.trim().toLowerCase()));
  return candidates.filter(c => !existingSet.has(c.title.trim().toLowerCase()));
}
