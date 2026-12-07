import { scopeStorageKey } from './user-isolation';

export type AiPlannerStep = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;

export interface AiSelectedDestination {
  id: string;
  name: string;
  state: string;
  district: string;
  category: string;
  coordinates: { lat: number; lng: number };
}

export interface AiPlannerAnswers {
  currentStep: AiPlannerStep;
  // Step 1
  tripTypes: string[];
  // Step 2
  startingFrom: string;
  destinationMode: 'specific' | 'ai-suggest';
  destinations: AiSelectedDestination[];
  targetStateOrRegion: string;
  // Step 3
  startDate: string;
  endDate: string;
  durationDays: number;
  dateFlexibility: 'fixed' | 'plus-minus-2' | 'flexible';
  // Step 4
  adults: number;
  children: number;
  seniors: number;
  accessibilityWheelchair: boolean;
  medicalAssistance: boolean;
  childFriendly: boolean;
  lessWalking: boolean;
  // Step 5
  totalBudget: number;
  emergencyReserve: number;
  // Step 6
  transportModes: string[];
  trainClass: string;
  preferDirectRoutes: boolean;
  considerNightTrain: boolean;
  // Step 7
  accommodationTier: string;
  foodPreferences: string[];
  // Step 8
  interests: string[];
  travelPace: 'Relaxed' | 'Balanced' | 'Fast';
  avoidNotes: string;
  extraNotes: string;
  updatedAt: string;
}

export function createDefaultAiPlannerAnswers(): AiPlannerAnswers {
  return {
    currentStep: 1,
    tripTypes: ['Pilgrimage / Temple Tour'],
    startingFrom: 'Hyderabad, Telangana',
    destinationMode: 'specific',
    destinations: [],
    targetStateOrRegion: '',
    startDate: '',
    endDate: '',
    durationDays: 5,
    dateFlexibility: 'fixed',
    adults: 2,
    children: 0,
    seniors: 0,
    accessibilityWheelchair: false,
    medicalAssistance: false,
    childFriendly: false,
    lessWalking: false,
    totalBudget: 25000,
    emergencyReserve: 3000,
    transportModes: ['Train'],
    trainClass: 'Sleeper (SL)',
    preferDirectRoutes: true,
    considerNightTrain: false,
    accommodationTier: 'Budget (≤ ₹1,500)',
    foodPreferences: ['Vegetarian', 'Local / Regional Cuisine'],
    interests: ['Temples & Spiritual Sites', 'Heritage & Culture'],
    travelPace: 'Balanced',
    avoidNotes: '',
    extraNotes: '',
    updatedAt: new Date().toISOString(),
  };
}

export function getAiPlannerReadiness(ans: AiPlannerAnswers): {
  ready: boolean;
  missing: string[];
  totalTravellers: number;
  computedDays: number;
} {
  const missing: string[] = [];
  if (ans.tripTypes.length === 0) missing.push('Trip Type');
  if (!ans.startingFrom.trim()) missing.push('Starting Location');
  if (ans.destinationMode === 'specific' && ans.destinations.length === 0 && !ans.targetStateOrRegion.trim()) {
    missing.push('At least 1 Destination or Region');
  }
  const totalTravellers = Math.max(1, ans.adults + ans.children + ans.seniors);
  if (totalTravellers < 1) missing.push('Travellers');
  if (ans.totalBudget <= 0) missing.push('Budget');

  let computedDays = ans.durationDays;
  if (ans.startDate && ans.endDate) {
    const s = new Date(ans.startDate);
    const e = new Date(ans.endDate);
    if (!Number.isNaN(s.getTime()) && !Number.isNaN(e.getTime())) {
      if (e < s) {
        missing.push('Valid End Date (cannot be before Start Date)');
      } else {
        computedDays = Math.max(1, Math.round((e.getTime() - s.getTime()) / 86400000) + 1);
      }
    }
  } else if (!ans.durationDays || ans.durationDays < 1) {
    missing.push('Travel Dates or Duration');
  }

  return {
    ready: missing.length === 0,
    missing,
    totalTravellers,
    computedDays,
  };
}

const AI_ANSWERS_KEY = 'nikdhara_ai_planner_answers_v2';
const MEM_AI_STORE = new Map<string, string>();

export const AiPlannerDraftService = {
  load(): AiPlannerAnswers | null {
    try {
      const key = scopeStorageKey(AI_ANSWERS_KEY);
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(key) : MEM_AI_STORE.get(key) ?? null;
      return raw ? (JSON.parse(raw) as AiPlannerAnswers) : null;
    } catch {
      return null;
    }
  },
  save(ans: AiPlannerAnswers): AiPlannerAnswers {
    const next = { ...ans, updatedAt: new Date().toISOString() };
    try {
      const key = scopeStorageKey(AI_ANSWERS_KEY);
      const s = JSON.stringify(next);
      if (typeof localStorage !== 'undefined') localStorage.setItem(key, s);
      else MEM_AI_STORE.set(key, s);
    } catch {}
    return next;
  },
  clear(): void {
    try {
      const key = scopeStorageKey(AI_ANSWERS_KEY);
      if (typeof localStorage !== 'undefined') localStorage.removeItem(key);
      else MEM_AI_STORE.delete(key);
    } catch {}
  },
};
