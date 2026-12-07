import { scopeStorageKey } from './user-isolation';

export type WizardStepNumber = 1 | 2 | 3 | 4 | 5 | 6 | 7;

export type WizardTripType =
  | 'General'
  | 'Pilgrimage'
  | 'Solo'
  | 'Family'
  | 'Friends'
  | 'Group'
  | 'Road Trip'
  | 'Adventure'
  | 'International'
  | 'Weekend';

export type TravellerGroupType = 'Solo' | 'Family' | 'Friends' | 'Group' | 'Couple';
export type TransportOption = 'Train' | 'Bus' | 'Car' | 'Bike' | 'Flight' | 'Rental' | 'Walking' | 'Mixed';
export type AccommodationOption =
  | 'Hotel'
  | 'Dharamshala'
  | 'Hostel'
  | 'Homestay'
  | 'Resort'
  | 'Camping'
  | 'Guesthouse'
  | 'No Accommodation';
export type FoodPreference = 'Any' | 'Veg' | 'Non-Veg' | 'Vegan' | 'Other';
export type TravelPace = 'Relaxed' | 'Moderate' | 'Fast';

export interface SelectedDestinationDraft {
  id: string;
  name: string;
  state: string;
  district: string;
  category: string;
  coordinates: { lat: number; lng: number };
  isCustom?: boolean;
}

export interface BudgetCategoryAllocation {
  id: 'transport' | 'accommodation' | 'food' | 'temple' | 'activities' | 'shopping' | 'misc';
  label: string;
  amount: number;
  color: string;
}

export interface InvitedMemberDraft {
  id: string;
  name: string;
  contact: string;
  role: 'Organizer' | 'Co-Planner' | 'Viewer';
}

export interface TripDraft {
  draftId: string;
  currentStep: WizardStepNumber;
  // Step 1: Trip Essentials
  tripName: string;
  startingCity: string;
  tripType: WizardTripType;
  startDate: string;
  endDate: string;
  shortDescription: string;
  // Step 2: Select Destinations
  destinations: SelectedDestinationDraft[];
  mainDestinationId: string | null;
  // Step 3: Travellers & Preferences
  travellersCount: number;
  adultsCount: number;
  childrenCount: number;
  ageRangeNote: string;
  travellerType: TravellerGroupType;
  transportPreferences: TransportOption[];
  accommodationPreference: AccommodationOption;
  foodPreference: FoodPreference;
  dietaryNotes: string;
  travelPace: TravelPace;
  accessibilityNotes: string;
  preferredLanguage: string;
  familyFriendly: boolean;
  seniorFriendly: boolean;
  // Step 4: Budget Planning
  totalBudget: number;
  currency: string;
  emergencyReserve: number;
  openingCash: number;
  budgetAllocations: BudgetCategoryAllocation[];
  // Step 5: Trip Cover & Memories
  coverImage: string;
  imageSelectionMode: 'automatic' | 'manual';
  coverAttribution: string;
  // Step 6: Description & Advanced Settings
  purposeNotes: string;
  visibility: 'private' | 'shared';
  invitedMembers: InvitedMemberDraft[];
  sharedExpensesEnabled: boolean;
  sharedAlbumsEnabled: boolean;
  groupChatEnabled: boolean;
  offlineDownloadEnabled: boolean;
  cacheItineraryEnabled: boolean;
  cacheDestinationsEnabled: boolean;
  notificationsEnabled: boolean;
  departureReminders: boolean;
  budgetAlerts: boolean;
  dailyItineraryReminders: boolean;
  emergencyContactName: string;
  emergencyContactRelation: string;
  emergencyContactPhone: string;
  tags: string[];
  tripStatus: 'planning' | 'upcoming';
  // Step 7: Review & AI
  generateAiItinerary: boolean;
  updatedAt: string;
}

export function computeTripDuration(startDate: string, endDate: string): { days: number; nights: number; valid: boolean } {
  if (!startDate || !endDate) return { days: 0, nights: 0, valid: false };
  const s = new Date(startDate);
  const e = new Date(endDate);
  if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime()) || e < s) {
    return { days: 0, nights: 0, valid: false };
  }
  const diffDays = Math.round((e.getTime() - s.getTime()) / (1000 * 60 * 60 * 24)) + 1;
  return { days: Math.max(1, diffDays), nights: Math.max(0, diffDays - 1), valid: true };
}

export function computeSuggestedBudgetAllocation(
  totalBudget: number,
  emergencyReserve: number,
  tripType: WizardTripType
): BudgetCategoryAllocation[] {
  const spendable = Math.max(0, totalBudget - emergencyReserve);
  const weights =
    tripType === 'Pilgrimage'
      ? { transport: 0.35, accommodation: 0.22, food: 0.16, temple: 0.12, activities: 0.06, shopping: 0.04, misc: 0.05 }
      : { transport: 0.35, accommodation: 0.25, food: 0.16, temple: 0.04, activities: 0.10, shopping: 0.05, misc: 0.05 };

  const transport = Math.round(spendable * weights.transport);
  const accommodation = Math.round(spendable * weights.accommodation);
  const food = Math.round(spendable * weights.food);
  const temple = Math.round(spendable * weights.temple);
  const activities = Math.round(spendable * weights.activities);
  const shopping = Math.round(spendable * weights.shopping);
  const misc = Math.max(0, spendable - (transport + accommodation + food + temple + activities + shopping));

  return [
    { id: 'transport', label: 'Transport (Train/Bus/Fuel)', amount: transport, color: '#0F5B44' },
    { id: 'accommodation', label: 'Accommodation', amount: accommodation, color: '#D4AF37' },
    { id: 'food', label: 'Food & Local', amount: food, color: '#2563EB' },
    { id: 'temple', label: 'Temple / Darshan', amount: temple, color: '#D97706' },
    { id: 'activities', label: 'Activities & Sightseeing', amount: activities, color: '#059669' },
    { id: 'shopping', label: 'Shopping', amount: shopping, color: '#7C3AED' },
    { id: 'misc', label: 'Miscellaneous', amount: misc, color: '#6B7280' },
  ];
}

export function createDefaultTripDraft(startingCity = 'Hyderabad'): TripDraft {
  const defaultBudget = 10000;
  const defaultReserve = 1500;
  return {
    draftId: `draft-${Date.now()}`,
    currentStep: 1,
    tripName: '',
    startingCity,
    tripType: 'Pilgrimage',
    startDate: '',
    endDate: '',
    shortDescription: '',
    destinations: [],
    mainDestinationId: null,
    travellersCount: 1,
    adultsCount: 1,
    childrenCount: 0,
    ageRangeNote: '',
    travellerType: 'Solo',
    transportPreferences: ['Train'],
    accommodationPreference: 'Hotel',
    foodPreference: 'Any',
    dietaryNotes: '',
    travelPace: 'Moderate',
    accessibilityNotes: '',
    preferredLanguage: 'English',
    familyFriendly: false,
    seniorFriendly: false,
    totalBudget: defaultBudget,
    currency: 'INR',
    emergencyReserve: defaultReserve,
    openingCash: 1500,
    budgetAllocations: computeSuggestedBudgetAllocation(defaultBudget, defaultReserve, 'Pilgrimage'),
    coverImage: '/images/covers/india-temples.jpg',
    imageSelectionMode: 'automatic',
    coverAttribution: '',
    purposeNotes: '',
    visibility: 'private',
    invitedMembers: [],
    sharedExpensesEnabled: true,
    sharedAlbumsEnabled: true,
    groupChatEnabled: true,
    offlineDownloadEnabled: true,
    cacheItineraryEnabled: true,
    cacheDestinationsEnabled: true,
    notificationsEnabled: true,
    departureReminders: true,
    budgetAlerts: true,
    dailyItineraryReminders: false,
    emergencyContactName: '',
    emergencyContactRelation: '',
    emergencyContactPhone: '',
    tags: ['Pilgrimage'],
    tripStatus: 'planning',
    generateAiItinerary: true,
    updatedAt: new Date().toISOString(),
  };
}

export function validateWizardStep(step: WizardStepNumber, draft: TripDraft): string[] {
  const errors: string[] = [];
  if (step === 1 || step === 7) {
    if (!draft.tripName.trim()) errors.push('Trip Name is required.');
    if (!draft.startingCity.trim()) errors.push('Starting City is required.');
    if (!draft.startDate) errors.push('Start Date is required.');
    if (!draft.endDate) errors.push('End Date is required.');
    if (draft.startDate && draft.endDate && new Date(draft.endDate) < new Date(draft.startDate)) {
      errors.push('End Date cannot be earlier than Start Date.');
    }
  }
  if (step === 3 || step === 7) {
    if (draft.travellersCount < 1) errors.push('At least 1 traveller is required.');
    if (draft.adultsCount + draft.childrenCount < 1) errors.push('Adults + children must be at least 1.');
  }
  if (step === 4 || step === 7) {
    if (draft.totalBudget < 0) errors.push('Total budget cannot be negative.');
    if (draft.emergencyReserve > draft.totalBudget) {
      errors.push('Emergency reserve cannot exceed total trip budget.');
    }
    const allocated = draft.budgetAllocations.reduce((s, c) => s + (Number(c.amount) || 0), 0);
    const spendable = Math.max(0, draft.totalBudget - draft.emergencyReserve);
    if (allocated > spendable + 1) {
      errors.push(`Category allocations (₹${allocated.toLocaleString('en-IN')}) exceed spendable budget (₹${spendable.toLocaleString('en-IN')}).`);
    }
  }
  return errors;
}

const DRAFT_STORAGE_BASE = 'nikdhara_create_trip_draft_v2';
const DRAFT_MEMORY_STORE = new Map<string, string>();

export const DraftPersistenceService = {
  load(): TripDraft | null {
    try {
      const key = scopeStorageKey(DRAFT_STORAGE_BASE);
      const raw =
        typeof localStorage !== 'undefined'
          ? localStorage.getItem(key)
          : DRAFT_MEMORY_STORE.get(key) ?? null;
      if (!raw) return null;
      return JSON.parse(raw) as TripDraft;
    } catch {
      return null;
    }
  },
  save(draft: TripDraft): TripDraft {
    const next: TripDraft = { ...draft, updatedAt: new Date().toISOString() };
    try {
      const key = scopeStorageKey(DRAFT_STORAGE_BASE);
      const serialized = JSON.stringify(next);
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(key, serialized);
      } else {
        DRAFT_MEMORY_STORE.set(key, serialized);
      }
    } catch {}
    return next;
  },
  clear(): void {
    try {
      const key = scopeStorageKey(DRAFT_STORAGE_BASE);
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(key);
      } else {
        DRAFT_MEMORY_STORE.delete(key);
      }
    } catch {}
  },
};
