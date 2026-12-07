import { ATLAS_DESTINATIONS, INDIAN_STATES, type AtlasDestination } from './atlas-data';
import {
  getCanonicalDestinations,
  getPilgrimageDestinations,
  type CanonicalDestination,
} from './destination-classification';
import { getVerifiedTempleInfo, type VerifiedTempleInfo } from './temple-knowledge';
import { fetchOsrmRoadRoute } from './tools-sos-data';
import { scopeStorageKey } from './user-isolation';
import { getEffectiveDietaryAccessibility } from './dietary-accessibility';
import {
  createDefaultAiPlannerAnswers,
  getAiPlannerReadiness,
  type AiPlannerAnswers,
  type AiSelectedDestination,
} from './ai-planner-types';

export interface ProposedAiDay {
  dayNumber: number;
  date: string;
  title: string;
  stayCity: string;
  primaryDestination: AtlasDestination;
  activities: string[];
  morningActivity: string;
  afternoonActivity: string;
  eveningActivity: string;
  travelTip: string;
  transitKm?: number;
  transitDurationText?: string;
  estimatedDayCost?: number;
  templeInfo?: VerifiedTempleInfo | null;
}

export interface AiBudgetBreakdown {
  transport: number;
  stay: number;
  food: number;
  entryAndDarshan: number;
  misc: number;
  reserve: number;
  totalEstimated: number;
  userBudget: number;
  withinBudget: boolean;
}

export interface AiResearchSource {
  label: string;
  kind: 'verified' | 'live_api' | 'estimated';
  detail: string;
  fetchedAt: string;
}

export interface ProposedAiTripPlan {
  id: string;
  title: string;
  origin: string;
  destination: string;
  destinationSummary: string;
  startDate: string;
  endDate: string;
  durationDays: number;
  totalTravellers: number;
  estimatedBudget: number;
  budgetTier: string;
  tripType: string;
  travelStyle: string;
  transportMode: string;
  accommodationTier: string;
  routeDistanceKm: number;
  routeDurationText: string;
  routeSource: 'OSRM Live Road Route' | 'Haversine Road Estimate';
  weatherSummary: string;
  weatherSource: 'Open-Meteo Live Forecast' | 'Seasonal Climate Note (Offline/Future Date)';
  budgetBreakdown: AiBudgetBreakdown;
  packingChecklist: string[];
  feasibilityWarnings: string[];
  sources: AiResearchSource[];
  days: ProposedAiDay[];
  rationale: string;
  generatedAt: string;
  answersSnapshot?: AiPlannerAnswers;
}

export interface AiChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
  extractedFields?: string[];
  missingQuestions?: string[];
  attachedPlanId?: string;
}

export interface AiHistoryEntry {
  id: string;
  title: string;
  createdAt: string;
  messages: AiChatMessage[];
  plan?: ProposedAiTripPlan;
}

const MAJOR_INDIAN_CITY_COORDS: Record<string, { name: string; lat: number; lng: number }> = {
  hyderabad: { name: 'Hyderabad, Telangana', lat: 17.385, lng: 78.4867 },
  delhi: { name: 'New Delhi, Delhi', lat: 28.6139, lng: 77.209 },
  'new delhi': { name: 'New Delhi, Delhi', lat: 28.6139, lng: 77.209 },
  mumbai: { name: 'Mumbai, Maharashtra', lat: 19.076, lng: 72.8777 },
  bengaluru: { name: 'Bengaluru, Karnataka', lat: 12.9716, lng: 77.5946 },
  bangalore: { name: 'Bengaluru, Karnataka', lat: 12.9716, lng: 77.5946 },
  chennai: { name: 'Chennai, Tamil Nadu', lat: 13.0827, lng: 80.2707 },
  kolkata: { name: 'Kolkata, West Bengal', lat: 22.5726, lng: 88.3639 },
  pune: { name: 'Pune, Maharashtra', lat: 18.5204, lng: 73.8567 },
  ahmedabad: { name: 'Ahmedabad, Gujarat', lat: 23.0225, lng: 72.5714 },
  jaipur: { name: 'Jaipur, Rajasthan', lat: 26.9124, lng: 75.7873 },
  kochi: { name: 'Kochi, Kerala', lat: 9.9312, lng: 76.2673 },
  lucknow: { name: 'Lucknow, Uttar Pradesh', lat: 26.8467, lng: 80.9462 },
  vijayawada: { name: 'Vijayawada, Andhra Pradesh', lat: 16.5062, lng: 80.648 },
  visakhapatnam: { name: 'Visakhapatnam, Andhra Pradesh', lat: 17.6868, lng: 83.2185 },
  vizag: { name: 'Visakhapatnam, Andhra Pradesh', lat: 17.6868, lng: 83.2185 },
  varanasi: { name: 'Varanasi, Uttar Pradesh', lat: 25.3176, lng: 82.9739 },
  nagpur: { name: 'Nagpur, Maharashtra', lat: 21.1458, lng: 79.0882 },
  indore: { name: 'Indore, Madhya Pradesh', lat: 22.7196, lng: 75.8577 },
  bhopal: { name: 'Bhopal, Madhya Pradesh', lat: 23.2599, lng: 77.4126 },
  patna: { name: 'Patna, Bihar', lat: 25.5941, lng: 85.1376 },
  chandigarh: { name: 'Chandigarh', lat: 30.7333, lng: 76.7794 },
  guwahati: { name: 'Guwahati, Assam', lat: 26.1445, lng: 91.7362 },
  bhubaneswar: { name: 'Bhubaneswar, Odisha', lat: 20.2961, lng: 85.8245 },
};

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function addDaysToIso(isoDate: string, offset: number): string {
  const d = new Date(isoDate || Date.now());
  if (Number.isNaN(d.getTime())) {
    const fallback = new Date();
    fallback.setDate(fallback.getDate() + offset);
    return fallback.toISOString().split('T')[0];
  }
  d.setDate(d.getDate() + offset);
  return d.toISOString().split('T')[0];
}

function resolveOriginCoords(originText: string): { name: string; lat: number; lng: number } {
  const lower = originText.toLowerCase().trim();
  for (const [key, val] of Object.entries(MAJOR_INDIAN_CITY_COORDS)) {
    if (lower.includes(key)) return val;
  }
  const canonical = getCanonicalDestinations().find(
    (d) => lower.includes(d.name.toLowerCase()) || (d.district || '').toLowerCase() && lower.includes((d.district || '').toLowerCase())
  );
  if (canonical) {
    return {
      name: `${canonical.name}, ${canonical.state}`,
      lat: canonical.coordinates.lat,
      lng: canonical.coordinates.lng,
    };
  }
  return MAJOR_INDIAN_CITY_COORDS.hyderabad;
}

function formatDurationMinutes(totalMin: number): string {
  const hrs = Math.floor(totalMin / 60);
  const mins = Math.round(totalMin % 60);
  if (hrs <= 0) return `${mins} mins`;
  return mins > 0 ? `${hrs}h ${mins}m` : `${hrs}h`;
}

/**
 * Extracts structured requirements from a natural-language user query without
 * discarding or overwriting already-confirmed details unless explicitly updated.
 */
export function extractRequirementsFromQuery(
  query: string,
  current: AiPlannerAnswers
): {
  updated: AiPlannerAnswers;
  extractedFields: string[];
  missingQuestions: string[];
} {
  const trimmed = query.trim();
  const lower = trimmed.toLowerCase();
  const next: AiPlannerAnswers = {
    ...current,
    destinations: [...current.destinations],
    tripTypes: [...current.tripTypes],
    transportModes: [...current.transportModes],
    foodPreferences: [...current.foodPreferences],
    interests: [...current.interests],
    updatedAt: new Date().toISOString(),
  };
  const extractedFields: string[] = [];

  // 1. Duration (e.g. "5-day", "5 days", "weekend", "7 day")
  const dayMatch = lower.match(/(\d{1,2})\s*-?\s*days?/);
  if (dayMatch) {
    const days = Math.max(1, Math.min(30, parseInt(dayMatch[1], 10)));
    next.durationDays = days;
    next.endDate = addDaysToIso(next.startDate, days - 1);
    extractedFields.push(`Duration: ${days} days`);
  } else if (lower.includes('weekend')) {
    next.durationDays = 3;
    next.endDate = addDaysToIso(next.startDate, 2);
    extractedFields.push('Duration: 3 days (Weekend)');
  }

  // 2. Starting city (e.g. "from Hyderabad", "starting at Bengaluru")
  const fromMatch = trimmed.match(/\b(?:from|starting\s+(?:at|in|from))\s+([A-Za-z][A-Za-z\s]{2,25}?)(?=\s+(?:to|under|below|with|for|covering|in|on|by|via)|[.,!?]|$)/i);
  if (fromMatch) {
    const candidate = fromMatch[1].trim();
    const resolved = resolveOriginCoords(candidate);
    next.startingFrom = resolved.name.toLowerCase().includes(candidate.toLowerCase()) ? resolved.name : candidate;
    extractedFields.push(`From: ${next.startingFrom}`);
  } else {
    for (const key of Object.keys(MAJOR_INDIAN_CITY_COORDS)) {
      if (lower.includes(`from ${key}`)) {
        next.startingFrom = MAJOR_INDIAN_CITY_COORDS[key].name;
        extractedFields.push(`From: ${next.startingFrom}`);
        break;
      }
    }
  }

  // 3. Budget (e.g. "under ₹8,000", "budget 25000", "₹5k", "10,000")
  const budgetMatch = lower.match(/(?:under|below|budget(?:\s+of)?|within|max)\s*(?:₹|rs\.?|inr)?\s*([\d,]+)\s*(k)?/i) ||
    lower.match(/(?:₹|rs\.?)\s*([\d,]+)\s*(k)?/i);
  if (budgetMatch) {
    const rawNum = parseInt(budgetMatch[1].replace(/,/g, ''), 10);
    if (!Number.isNaN(rawNum) && rawNum > 0) {
      const amount = budgetMatch[2] ? rawNum * 1000 : rawNum;
      if (amount >= 500) {
        next.totalBudget = amount;
        extractedFields.push(`Budget: ₹${amount.toLocaleString('en-IN')}`);
      }
    }
  }

  // 4. Trip types & Interests
  const detectedTypes: string[] = [];
  if (/(temple|pilgrimage|jyotirlinga|darshan|spiritual|shakti|char dham)/i.test(lower)) {
    detectedTypes.push('Pilgrimage / Temple Tour');
    if (!next.interests.includes('Temples & Spiritual Sites')) {
      next.interests.push('Temples & Spiritual Sites');
    }
  }
  if (/(family|parents|kids|children)/i.test(lower)) detectedTypes.push('Family Vacation');
  if (/(solo|backpacking|alone)/i.test(lower)) {
    detectedTypes.push('Solo Travel');
    next.adults = 1;
    next.children = 0;
    next.seniors = 0;
  }
  if (/(trek|adventure|hiking|camp|mountain)/i.test(lower)) detectedTypes.push('Adventure / Trekking');
  if (/(road trip|drive|bike ride)/i.test(lower)) detectedTypes.push('Road Trip');
  if (/(beach|leisure|sightseeing|holiday|vacation|heritage|relax)/i.test(lower)) {
    detectedTypes.push('Sightseeing / Leisure');
  }
  if (detectedTypes.length > 0) {
    next.tripTypes = Array.from(new Set(detectedTypes));
    extractedFields.push(`Trip Type: ${next.tripTypes.join(', ')}`);
  }

  // 5. Travellers
  const familyMatch = lower.match(/(\d+)\s*(?:people|persons|travellers|travelers|members|adults)/);
  if (familyMatch) {
    const count = Math.max(1, Math.min(20, parseInt(familyMatch[1], 10)));
    next.adults = count;
    extractedFields.push(`Travellers: ${count} adults`);
  }
  if (/(senior|elderly|grandparents|parents)/i.test(lower) && next.seniors === 0) {
    next.seniors = 1;
    extractedFields.push('Includes senior citizen(s)');
  }

  // 6. Transport & Train Class
  const modes: string[] = [];
  if (/\b(train|rail|sleeper|3a|2a|irctc)\b/i.test(lower)) modes.push('Train');
  if (/\b(bus|rtc|volvo)\b/i.test(lower)) modes.push('Bus');
  if (/\b(flight|fly|air)\b/i.test(lower)) modes.push('Flight');
  if (/\b(car|cab|taxi|self drive)\b/i.test(lower)) modes.push('Car / Taxi');
  if (/\b(bike|motorcycle|scooty)\b/i.test(lower)) modes.push('Bike');
  if (modes.length > 0) {
    next.transportModes = modes;
    if (lower.includes('sleeper') || /\bsl\b/.test(lower)) next.trainClass = 'Sleeper (SL)';
    else if (lower.includes('3a') || lower.includes('3ac')) next.trainClass = 'AC 3 Tier (3A)';
    else if (lower.includes('2a') || lower.includes('2ac')) next.trainClass = 'AC 2 Tier (2A)';
    extractedFields.push(`Transport: ${modes.join(', ')}`);
  }

  // 7. Stay & Food
  if (/\b(budget|dharamshala|hostel|cheap|economical)\b/i.test(lower)) {
    next.accommodationTier = 'Budget (<= ₹1,500)';
  } else if (/\b(luxury|premium|resort|5 star)\b/i.test(lower)) {
    next.accommodationTier = 'Premium (>= ₹6,000)';
  } else if (/\b(comfort|3 star|4 star)\b/i.test(lower)) {
    next.accommodationTier = 'Comfort (₹3,000–₹6,000)';
  }
  if (/\bveg\b|vegetarian|satvik/i.test(lower) && !next.foodPreferences.includes('Vegetarian')) {
    next.foodPreferences.push('Vegetarian');
  }
  if (/\bjain\b/i.test(lower) && !next.foodPreferences.includes('Jain Food')) {
    next.foodPreferences.push('Jain Food');
  }

  // 8. Canonical Destinations & States
  const canonical = getCanonicalDestinations();
  const matchedDests: AiSelectedDestination[] = [];
  const originLower = next.startingFrom.toLowerCase();

  // Sort by name length desc so "Tirupati Balaji" matches before "Tirupati"
  const sortedCanonical = [...canonical].sort((a, b) => b.name.length - a.name.length);
  for (const dest of sortedCanonical) {
    const destLower = dest.name.toLowerCase();
    if (destLower.length < 4) continue;
    // Skip if this city was just specified as the starting point
    if (originLower.includes(destLower) && !lower.includes(`to ${destLower}`)) continue;
    const regex = new RegExp(`\\b${destLower.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
    if (regex.test(lower)) {
      if (!matchedDests.some((m) => m.id === dest.id) && !next.destinations.some((m) => m.id === dest.id)) {
        matchedDests.push({
          id: dest.id,
          name: dest.name,
          state: dest.state,
          district: dest.district || dest.state,
          category: dest.category,
          coordinates: dest.coordinates,
        });
      }
    }
  }

  if (matchedDests.length > 0) {
    next.destinationMode = 'specific';
    next.destinations = [...next.destinations, ...matchedDests];
    extractedFields.push(`Destinations: ${matchedDests.map((d) => d.name).join(', ')}`);
  }

  const matchedState = INDIAN_STATES.find((st) => lower.includes(st.name.toLowerCase()));
  if (matchedState) {
    next.targetStateOrRegion = matchedState.name;
    if (next.destinations.length === 0) {
      next.destinationMode = 'ai-suggest';
    }
    extractedFields.push(`Region/State: ${matchedState.name}`);
  }

  // Build concise missing-info questions (Ask Before Planning)
  const missingQuestions: string[] = [];
  if (!next.startingFrom.trim()) {
    missingQuestions.push('Which city are you starting from?');
  }
  if (next.destinations.length === 0 && !next.targetStateOrRegion.trim()) {
    missingQuestions.push('Which destinations or state would you like to visit?');
  }
  if (!dayMatch && !lower.includes('weekend') && current.durationDays === 5 && !extractedFields.some((f) => f.startsWith('Duration'))) {
    missingQuestions.push('How many days are you planning for (or exact travel dates)?');
  }
  if (!budgetMatch && current.totalBudget === 25000 && !lower.includes('budget')) {
    missingQuestions.push('What is your approximate total budget (in ₹)?');
  }
  const readiness = getAiPlannerReadiness(next);
  for (const m of readiness.missing) {
    if (!missingQuestions.some((q) => q.toLowerCase().includes(m.toLowerCase().slice(0, 10)))) {
      missingQuestions.push(m);
    }
  }

  return {
    updated: next,
    extractedFields,
    missingQuestions: missingQuestions.slice(0, 4),
  };
}

async function fetchWeatherForStop(
  lat: number,
  lng: number,
  startDate: string
): Promise<{
  summary: string;
  source: 'Open-Meteo Live Forecast' | 'Seasonal Climate Note (Offline/Future Date)';
}> {
  const target = new Date(startDate);
  const now = new Date();
  const diffDays = Math.round((target.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));

  // Open-Meteo free forecast covers roughly -2 to +14 days from today
  if (diffDays >= -1 && diffDays <= 14 && typeof fetch === 'function') {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    try {
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=Asia%2FKolkata&forecast_days=5`;
      const res = await fetch(url, { signal: controller.signal });
      clearTimeout(timer);
      if (res.ok) {
        const data = await res.json();
        const maxT = data?.daily?.temperature_2m_max?.[0];
        const minT = data?.daily?.temperature_2m_min?.[0];
        const rain = data?.daily?.precipitation_probability_max?.[0];
        if (typeof maxT === 'number' && typeof minT === 'number') {
          return {
            summary: `${Math.round(minT)}°C – ${Math.round(maxT)}°C · Rain chance ~${typeof rain === 'number' ? rain : 0}% (Open-Meteo live forecast)`,
            source: 'Open-Meteo Live Forecast',
          };
        }
      }
    } catch {
      clearTimeout(timer);
    }
  }

  const month = Number.isNaN(target.getMonth()) ? now.getMonth() : target.getMonth();
  let seasonal = 'Pleasant transitional weather expected; check live forecast 5 days before departure.';
  if (month >= 2 && month <= 4) {
    seasonal = 'Summer season (March–May): Warm afternoons; schedule outdoor sightseeing/darshan early morning and evening.';
  } else if (month >= 5 && month <= 8) {
    seasonal = 'Monsoon season (June–September): Carry rainwear and allow buffer time for road/hill transit.';
  } else if (month >= 9 || month <= 1) {
    seasonal = 'Post-monsoon / Winter season (October–February): Generally pleasant daytime temperatures; pack a light layer for mornings/evenings.';
  }
  return {
    summary: seasonal,
    source: 'Seasonal Climate Note (Offline/Future Date)',
  };
}

function selectDestinationsForAnswers(answers: AiPlannerAnswers): CanonicalDestination[] {
  const canonical = getCanonicalDestinations();

  if (answers.destinations.length > 0) {
    const resolved = answers.destinations
      .map((sel) => canonical.find((c) => c.id === sel.id || c.name.toLowerCase() === sel.name.toLowerCase()))
      .filter((d): d is CanonicalDestination => Boolean(d));
    if (resolved.length > 0) return resolved;
  }

  const isPilgrimage =
    answers.tripTypes.some((t) => /pilgrimage|temple/i.test(t)) ||
    answers.interests.some((i) => /temple|spiritual/i.test(i));

  let pool = isPilgrimage ? getPilgrimageDestinations() : canonical;

  if (answers.targetStateOrRegion.trim()) {
    const stateLower = answers.targetStateOrRegion.toLowerCase();
    const stateMatches = pool.filter((d) => d.state.toLowerCase().includes(stateLower));
    if (stateMatches.length > 0) pool = stateMatches;
  }

  const maxStops = Math.max(1, Math.min(answers.durationDays, 6));
  return pool.slice(0, maxStops);
}

function buildBudgetBreakdown(
  answers: AiPlannerAnswers,
  routeDistanceKm: number,
  daysCount: number
): { breakdown: AiBudgetBreakdown; warnings: string[] } {
  const travellers = Math.max(1, answers.adults + answers.children + answers.seniors);
  const nights = Math.max(1, daysCount - 1);
  const mode = answers.transportModes[0] || 'Train';

  let perPersonTransitPerKm = 1.4;
  if (/flight/i.test(mode)) perPersonTransitPerKm = 5.5;
  else if (/car|taxi/i.test(mode)) perPersonTransitPerKm = 3.2;
  else if (/bus/i.test(mode)) perPersonTransitPerKm = 1.6;
  else if (/sleeper/i.test(answers.trainClass)) perPersonTransitPerKm = 0.85;
  else if (/2a/i.test(answers.trainClass)) perPersonTransitPerKm = 2.4;

  const estimatedTransport = Math.round(Math.max(400, routeDistanceKm * perPersonTransitPerKm * travellers));

  let nightlyRoomRate = 1200;
  if (/standard/i.test(answers.accommodationTier)) nightlyRoomRate = 2200;
  else if (/comfort/i.test(answers.accommodationTier)) nightlyRoomRate = 4200;
  else if (/premium/i.test(answers.accommodationTier)) nightlyRoomRate = 7500;
  const rooms = Math.ceil(travellers / 2);
  const estimatedStay = nights * nightlyRoomRate * rooms;

  const dailyFoodPerPerson = /premium/i.test(answers.accommodationTier) ? 900 : /comfort/i.test(answers.accommodationTier) ? 650 : 400;
  const estimatedFood = daysCount * travellers * dailyFoodPerPerson;
  const estimatedEntry = daysCount * travellers * 150;
  const estimatedMisc = daysCount * travellers * 120;

  const totalEstimated = estimatedTransport + estimatedStay + estimatedFood + estimatedEntry + estimatedMisc;
  const withinBudget = totalEstimated <= answers.totalBudget;

  const warnings: string[] = [];
  if (!withinBudget) {
    warnings.push(
      `Estimated total (₹${totalEstimated.toLocaleString('en-IN')}) exceeds your ₹${answers.totalBudget.toLocaleString('en-IN')} budget by ₹${(totalEstimated - answers.totalBudget).toLocaleString('en-IN')}. Consider Dharamshala/budget stays or fewer stops.`
    );
  }
  if (routeDistanceKm / Math.max(1, daysCount) > 420) {
    warnings.push(
      `High daily travel load (~${Math.round(routeDistanceKm / Math.max(1, daysCount))} km/day average across ${Math.round(routeDistanceKm)} km). Consider adding a rest day or choosing Train/Flight overnight transit.`
    );
  }

  return {
    breakdown: {
      transport: estimatedTransport,
      stay: estimatedStay,
      food: estimatedFood,
      entryAndDarshan: estimatedEntry,
      misc: estimatedMisc,
      reserve: answers.emergencyReserve,
      totalEstimated,
      userBudget: answers.totalBudget,
      withinBudget,
    },
    warnings,
  };
}

function buildDayEntries(
  answers: AiPlannerAnswers,
  stops: CanonicalDestination[],
  origin: { name: string; lat: number; lng: number },
  totalRouteKm: number,
  budgetPerDay: number
): ProposedAiDay[] {
  const daysCount = Math.max(1, Math.min(30, answers.durationDays));
  const days: ProposedAiDay[] = [];
  const paceNote =
    answers.travelPace === 'Relaxed'
      ? 'Unrushed pace with afternoon rest'
      : answers.travelPace === 'Fast'
        ? 'Brisk sightseeing schedule'
        : 'Balanced sightseeing & rest';
  const authorizedProfile = getEffectiveDietaryAccessibility();
  const hasAiAuth = authorizedProfile.prefs.shareWithAiAssistant;
  const effectiveWheelchair =
    answers.accessibilityWheelchair ||
    (hasAiAuth &&
      (authorizedProfile.prefs.accessibilityPreferences.includes('Wheelchair access') ||
        authorizedProfile.prefs.accessibilityPreferences.includes('Step-free access')));
  const effectiveLessWalking =
    answers.lessWalking ||
    (hasAiAuth && authorizedProfile.prefs.accessibilityPreferences.includes('Limited walking'));
  const accessNote = effectiveWheelchair
    ? ' · Prioritize wheelchair-accessible entrances & battery carts'
    : effectiveLessWalking
      ? ' · Minimize long uphill walks'
      : '';
  const mergedFoods = hasAiAuth
    ? Array.from(
        new Set([
          ...answers.foodPreferences,
          ...authorizedProfile.prefs.dietaryPreferences,
          ...authorizedProfile.prefs.foodPreferences,
        ])
      )
    : answers.foodPreferences;
  const foodTag = mergedFoods.length > 0 ? mergedFoods.join(' / ') : 'Local regional cuisine';

  for (let i = 0; i < daysCount; i++) {
    const dest = stops[i % stops.length];
    const prevStop = i === 0 ? origin : stops[(i - 1) % stops.length].coordinates;
    const legKm = Math.round(haversineKm(prevStop.lat, prevStop.lng, dest.coordinates.lat, dest.coordinates.lng) * 1.25);
    const templeInfo = getVerifiedTempleInfo(dest.name);
    const date = addDaysToIso(answers.startDate, i);
    const transportLabel = answers.transportModes.join(' / ') || 'Train';

    const morningActivity =
      i === 0
        ? `Depart ${answers.startingFrom || origin.name} via ${transportLabel} (${answers.trainClass || 'Standard'}) toward ${dest.name} (~${legKm} km).`
        : templeInfo
          ? `Early morning visit to ${templeInfo.officialName} (${templeInfo.darshanTimings}).`
          : `Morning exploration of ${dest.name} (${dest.district}, ${dest.state}) — ${dest.bestTimeToVisit ? `Best season: ${dest.bestTimeToVisit}` : 'early arrival recommended'}.`;

    const afternoonActivity =
      `${foodTag} lunch break, hotel/stay check-in (${answers.accommodationTier}), and short rest (${paceNote}).`;

    const eveningActivity = templeInfo?.aartiTimings
      ? `Evening darshan / aarti (${templeInfo.aartiTimings.split('·')[0].trim()}) and local market walk.`
      : `Sunset viewpoint, local heritage walk, and dinner at a verified local eatery in ${dest.district}.`;

    const travelTip = templeInfo
      ? `Verified rule: ${templeInfo.dressCodeRules} ${templeInfo.bookingRequirement}${accessNote}`
      : `${`Carry valid photo ID and keep offline maps downloaded for ${dest.district || dest.state}.`}${accessNote}`;

    days.push({
      dayNumber: i + 1,
      date,
      title: i === 0 ? `Transit to ${dest.name}` : `Explore ${dest.name}`,
      stayCity: `${dest.name}, ${dest.state}`,
      primaryDestination: dest,
      activities: [morningActivity, afternoonActivity, eveningActivity],
      morningActivity,
      afternoonActivity,
      eveningActivity,
      travelTip,
      transitKm: legKm > 5 ? legKm : Math.round(totalRouteKm / daysCount),
      transitDurationText: legKm > 5 ? formatDurationMinutes((legKm / 52) * 60) : 'Local sightseeing',
      estimatedDayCost: Math.round(budgetPerDay),
      templeInfo,
    });
  }

  return days;
}

function buildPackingChecklist(answers: AiPlannerAnswers, stops: CanonicalDestination[]): string[] {
  const items = new Set<string>([
    'Original Govt. Photo ID (Aadhaar / Passport) + digital copy in NIKDHARA Documents',
    'Confirmed train/bus/hotel bookings & offline PDFs',
    'Power bank, charging cables & small torch',
    'First-aid pouch & personal prescriptions',
  ]);
  if (
    answers.tripTypes.some((t) => /pilgrimage|temple/i.test(t)) ||
    stops.some((s) => /temple|jyotirlinga|pilgrimage/i.test(s.category))
  ) {
    items.add('Modest traditional attire (shoulders & knees covered for temple dress codes)');
    items.add('Slip-on footwear & socks for temple courtyards');
  }
  if (answers.seniors > 0 || answers.lessWalking) {
    items.add('Comfortable cushioned walking shoes & knee/joint support if needed');
  }
  if (answers.children > 0) {
    items.add('Dry snacks, extra water bottle & child essentials');
  }
  return Array.from(items);
}

/**
 * Full real-data research & itinerary planner used by the 9-Step Wizard and AI Chat.
 * Calls OSRM for road distance/duration, Open-Meteo for live forecast (within window),
 * and VERIFIED_TEMPLE_DATABASE for official darshan rules.
 */
export async function researchAndGeneratePlan(answers: AiPlannerAnswers): Promise<ProposedAiTripPlan> {
  const nowIso = new Date().toISOString();
  const origin = resolveOriginCoords(answers.startingFrom || 'Hyderabad');
  const stops = selectDestinationsForAnswers(answers);
  const routePoints = [
    { lat: origin.lat, lng: origin.lng },
    ...stops.map((s) => s.coordinates),
  ];

  const osrmMode = answers.transportModes.some((m) => /bike/i.test(m)) ? 'bike' : 'driving';
  const osrm = await fetchOsrmRoadRoute(routePoints, osrmMode);

  let routeDistanceKm = osrm?.distanceKm ?? 0;
  let routeDurationMin = osrm?.durationMin ?? 0;
  let routeSource: ProposedAiTripPlan['routeSource'] = 'OSRM Live Road Route';

  if (!osrm || routeDistanceKm <= 0) {
    let straight = 0;
    for (let i = 1; i < routePoints.length; i++) {
      straight += haversineKm(
        routePoints[i - 1].lat,
        routePoints[i - 1].lng,
        routePoints[i].lat,
        routePoints[i].lng
      );
    }
    routeDistanceKm = Math.round(straight * 1.28);
    routeDurationMin = Math.round((routeDistanceKm / 50) * 60);
    routeSource = 'Haversine Road Estimate';
  }

  const primaryStop = stops[0];
  const weather = await fetchWeatherForStop(
    primaryStop.coordinates.lat,
    primaryStop.coordinates.lng,
    answers.startDate
  );

  const { breakdown, warnings } = buildBudgetBreakdown(answers, routeDistanceKm, answers.durationDays);
  const days = buildDayEntries(
    answers,
    stops,
    origin,
    routeDistanceKm,
    breakdown.totalEstimated / Math.max(1, answers.durationDays)
  );

  const verifiedTemplesCount = days.filter((d) => Boolean(d.templeInfo)).length;
  const sources: AiResearchSource[] = [
    {
      label: routeSource,
      kind: routeSource === 'OSRM Live Road Route' ? 'live_api' : 'estimated',
      detail: `${routeDistanceKm} km · ${formatDurationMinutes(routeDurationMin)} across ${stops.length} stop(s)`,
      fetchedAt: nowIso,
    },
    {
      label: weather.source,
      kind: weather.source === 'Open-Meteo Live Forecast' ? 'live_api' : 'estimated',
      detail: weather.summary,
      fetchedAt: nowIso,
    },
    {
      label: 'NIKDHARA Canonical Destination Catalog',
      kind: 'verified',
      detail: `Matched ${stops.map((s) => s.name).join(', ')} with verified coordinates & metadata`,
      fetchedAt: nowIso,
    },
    {
      label: 'Estimated Trip Cost Model',
      kind: 'estimated',
      detail: `Indicative estimate (₹${breakdown.totalEstimated.toLocaleString('en-IN')}) — actual train/hotel fares vary by booking date`,
      fetchedAt: nowIso,
    },
  ];

  if (verifiedTemplesCount > 0) {
    sources.push({
      label: 'Verified Official Temple Database',
      kind: 'verified',
      detail: `Official darshan timings, dress codes & booking portals attached for ${verifiedTemplesCount} day(s)`,
      fetchedAt: nowIso,
    });
  }

  const totalTravellers = Math.max(1, answers.adults + answers.children + answers.seniors);
  const destinationSummary = stops.map((s) => s.name).join(' · ');
  const title =
    stops.length === 1
      ? `${answers.durationDays}-Day ${stops[0].name} Yatra`
      : answers.targetStateOrRegion
        ? `${answers.durationDays}-Day ${answers.targetStateOrRegion} Journey`
        : `${answers.durationDays}-Day ${stops[0].name} & ${stops[1].name} Trip`;

  return {
    id: `ai-plan-${Date.now()}`,
    title,
    origin: answers.startingFrom || origin.name,
    destination: destinationSummary,
    destinationSummary,
    startDate: answers.startDate,
    endDate: answers.endDate,
    durationDays: answers.durationDays,
    totalTravellers,
    estimatedBudget: breakdown.totalEstimated,
    budgetTier: answers.accommodationTier,
    tripType: answers.tripTypes[0] || 'Custom Trip',
    travelStyle: `${answers.travelPace} · ${answers.accommodationTier}`,
    transportMode: answers.transportModes.join(', ') || 'Train',
    accommodationTier: answers.accommodationTier,
    routeDistanceKm,
    routeDurationText: formatDurationMinutes(routeDurationMin),
    routeSource,
    weatherSummary: weather.summary,
    weatherSource: weather.source,
    budgetBreakdown: breakdown,
    packingChecklist: buildPackingChecklist(answers, stops),
    feasibilityWarnings: warnings,
    sources,
    days,
    rationale: `Built from ${answers.startingFrom || origin.name} covering ${destinationSummary} for ${totalTravellers} traveller(s) over ${answers.durationDays} days using ${answers.transportModes.join(', ')}.`,
    generatedAt: nowIso,
    answersSnapshot: answers,
  };
}

/**
 * Regenerates a single day of an existing AI plan without disturbing other days.
 */
export function regenerateSingleAiDay(
  plan: ProposedAiTripPlan,
  dayNumber: number,
  instruction?: string
): ProposedAiTripPlan {
  const lower = (instruction || '').toLowerCase();
  const nextDays = plan.days.map((day) => {
    if (day.dayNumber !== dayNumber) return day;
    const dest = day.primaryDestination;
    const isRelaxed = lower.includes('relax') || lower.includes('light') || lower.includes('rest');
    const isFoodFocus = lower.includes('food') || lower.includes('cuisine');

    const morningActivity = isRelaxed
      ? `Unrushed 08:30 AM start at ${dest.name} with peaceful local walk and light sightseeing.`
      : `06:30 AM sunrise visit & priority darshan/sightseeing at ${dest.name} (${dest.district}).`;
    const afternoonActivity = isFoodFocus
      ? `Curated regional lunch trail in ${dest.district} followed by afternoon rest.`
      : `Traditional regional lunch, leisure break at stay, and optional museum/ghat visit.`;
    const eveningActivity = `Golden-hour visit at ${dest.name}, evening cultural/aarti experience, and early dinner.`;

    return {
      ...day,
      title: isRelaxed ? `Relaxed Day in ${dest.name}` : `Refreshed Plan: ${dest.name}`,
      morningActivity,
      afternoonActivity,
      eveningActivity,
      activities: [morningActivity, afternoonActivity, eveningActivity],
      travelTip: instruction?.trim()
        ? `Updated per request ("${instruction.trim()}") · ${day.travelTip}`
        : `Regenerated alternate schedule for Day ${dayNumber}.`,
    };
  });

  return {
    ...plan,
    days: nextDays,
    generatedAt: new Date().toISOString(),
  };
}

/**
 * Applies natural-language follow-up modifications to an existing plan
 * (e.g. "reduce to 3 days", "budget below ₹6,000", "add Madurai", "replace bus with train").
 */
export function applyConversationalModification(
  plan: ProposedAiTripPlan,
  instruction: string
): ProposedAiTripPlan {
  const lower = instruction.toLowerCase();
  let updated: ProposedAiTripPlan = {
    ...plan,
    days: [...plan.days],
    budgetBreakdown: { ...plan.budgetBreakdown },
    feasibilityWarnings: [...plan.feasibilityWarnings],
    generatedAt: new Date().toISOString(),
  };

  // 1. Reduce/change days
  const daysMatch = lower.match(/(?:reduce|change|make|cut|extend|to)\s*(?:it\s*)?(?:to\s*)?(\d{1,2})\s*days?/);
  if (daysMatch) {
    const newDays = Math.max(1, Math.min(30, parseInt(daysMatch[1], 10)));
    if (newDays < updated.days.length) {
      updated.days = updated.days.slice(0, newDays);
    } else if (newDays > updated.days.length) {
      const last = updated.days[updated.days.length - 1];
      while (updated.days.length < newDays) {
        const num = updated.days.length + 1;
        updated.days.push({
          ...last,
          dayNumber: num,
          date: addDaysToIso(updated.startDate, num - 1),
          title: `Extended Stay · ${last.primaryDestination.name}`,
        });
      }
    }
    updated.durationDays = newDays;
    updated.endDate = addDaysToIso(updated.startDate, newDays - 1);
    updated.title = updated.title.replace(/^\d+-Day/, `${newDays}-Day`);
  }

  // 2. Budget cap
  const budgetMatch = lower.match(/(?:under|below|budget|max)\s*(?:₹|rs\.?)?\s*([\d,]+)\s*(k)?/);
  if (budgetMatch) {
    const raw = parseInt(budgetMatch[1].replace(/,/g, ''), 10);
    const cap = budgetMatch[2] ? raw * 1000 : raw;
    if (cap >= 500) {
      updated.budgetBreakdown.userBudget = cap;
      updated.budgetBreakdown.withinBudget = updated.budgetBreakdown.totalEstimated <= cap;
      if (!updated.budgetBreakdown.withinBudget) {
        updated.feasibilityWarnings = [
          `Target cap ₹${cap.toLocaleString('en-IN')} is below current estimated cost (₹${updated.budgetBreakdown.totalEstimated.toLocaleString('en-IN')}). Switch stay to Dharamshala/Budget or reduce days.`,
        ];
      } else {
        updated.feasibilityWarnings = [];
      }
    }
  }

  // 3. Transport switch
  if (/(?:switch|change|replace.*with|use)(?:\s+to)?\s+(train|bus|flight|car|bike)/i.test(lower)) {
    const m = lower.match(/(?:switch|change|replace.*with|use)(?:\s+to)?\s+(train|bus|flight|car|bike)/i);
    if (m) {
      updated.transportMode = m[1].charAt(0).toUpperCase() + m[1].slice(1).toLowerCase();
    }
  }

  // 4. Add destination
  if (/\badd\b/i.test(lower)) {
    const canonical = getCanonicalDestinations();
    const found = canonical.find((d) => lower.includes(d.name.toLowerCase()));
    if (found && !updated.days.some((d) => d.primaryDestination.id === found.id)) {
      const nextNum = updated.days.length + 1;
      const templeInfo = getVerifiedTempleInfo(found.name);
      updated.days.push({
        dayNumber: nextNum,
        date: addDaysToIso(updated.startDate, nextNum - 1),
        title: `Explore ${found.name}`,
        stayCity: `${found.name}, ${found.state}`,
        primaryDestination: found,
        morningActivity: `Arrival & morning sightseeing in ${found.name}.`,
        afternoonActivity: `Local lunch & rest in ${found.district}.`,
        eveningActivity: `Evening visit & cultural walk in ${found.name}.`,
        activities: [
          `Arrival & morning sightseeing in ${found.name}.`,
          `Local lunch & rest in ${found.district}.`,
          `Evening visit & cultural walk in ${found.name}.`,
        ],
        travelTip: templeInfo ? `${templeInfo.dressCodeRules} ${templeInfo.bookingRequirement}` : 'Keep offline maps and ID ready.',
        templeInfo,
      });
      updated.durationDays = updated.days.length;
      updated.destinationSummary = `${updated.destinationSummary} · ${found.name}`;
      updated.endDate = addDaysToIso(updated.startDate, updated.durationDays - 1);
    }
  }

  return updated;
}

/**
 * Backward-compatible synchronous entry point for legacy callers.
 */
export function generateAiTripPlan(prompt: string): ProposedAiTripPlan {
  const base = createDefaultAiPlannerAnswers();
  const { updated } = extractRequirementsFromQuery(prompt, base);
  const origin = resolveOriginCoords(updated.startingFrom || 'Hyderabad');
  const stops = selectDestinationsForAnswers(updated);
  const routePoints = [{ lat: origin.lat, lng: origin.lng }, ...stops.map((s) => s.coordinates)];
  let straight = 0;
  for (let i = 1; i < routePoints.length; i++) {
    straight += haversineKm(routePoints[i - 1].lat, routePoints[i - 1].lng, routePoints[i].lat, routePoints[i].lng);
  }
  const routeDistanceKm = Math.round(straight * 1.28);
  const { breakdown, warnings } = buildBudgetBreakdown(updated, routeDistanceKm, updated.durationDays);
  const days = buildDayEntries(updated, stops, origin, routeDistanceKm, breakdown.totalEstimated / Math.max(1, updated.durationDays));

  const legacyOrigin = (updated.startingFrom || origin.name).split(',')[0].trim();
  const legacyDestination = updated.targetStateOrRegion || stops.map((s) => s.name).join(' · ');
  const legacyBudgetTier = /premium/i.test(updated.accommodationTier)
    ? 'Premium'
    : /comfort/i.test(updated.accommodationTier)
      ? 'Comfort'
      : /standard/i.test(updated.accommodationTier)
        ? 'Standard'
        : 'Budget';

  return {
    id: `ai-plan-${Date.now()}`,
    title: `${updated.durationDays}-Day ${stops[0]?.name || 'Bharat'} Journey`,
    origin: legacyOrigin,
    destination: legacyDestination,
    destinationSummary: stops.map((s) => s.name).join(' · '),
    startDate: updated.startDate,
    endDate: updated.endDate,
    durationDays: updated.durationDays,
    totalTravellers: Math.max(1, updated.adults + updated.children + updated.seniors),
    estimatedBudget: breakdown.totalEstimated,
    budgetTier: legacyBudgetTier,
    tripType: updated.tripTypes[0] || 'Custom Trip',
    travelStyle: `${updated.travelPace} · ${updated.accommodationTier}`,
    transportMode: updated.transportModes.join(', ') || 'Train',
    accommodationTier: updated.accommodationTier,
    routeDistanceKm,
    routeDurationText: formatDurationMinutes((routeDistanceKm / 50) * 60),
    routeSource: 'Haversine Road Estimate',
    weatherSummary: 'Check live forecast 5 days before departure.',
    weatherSource: 'Seasonal Climate Note (Offline/Future Date)',
    budgetBreakdown: breakdown,
    packingChecklist: buildPackingChecklist(updated, stops),
    feasibilityWarnings: warnings,
    sources: [
      {
        label: 'NIKDHARA Canonical Destination Catalog',
        kind: 'verified',
        detail: `${stops.map((s) => s.name).join(', ')}`,
        fetchedAt: new Date().toISOString(),
      },
    ],
    days,
    rationale: `Generated for "${prompt.trim()}".`,
    generatedAt: new Date().toISOString(),
    answersSnapshot: updated,
  };
}

let inMemoryAiHistory: AiHistoryEntry[] = [];

export function loadAiHistory(): AiHistoryEntry[] {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(scopeStorageKey('nikdhara_ai_history'));
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    }
  } catch {
    // ignore
  }
  return inMemoryAiHistory;
}

export function saveAiHistoryEntry(entry: AiHistoryEntry): AiHistoryEntry[] {
  const existing = loadAiHistory().filter((item) => item.id !== entry.id);
  const next = [entry, ...existing].slice(0, 20);
  inMemoryAiHistory = next;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(scopeStorageKey('nikdhara_ai_history'), JSON.stringify(next));
    }
  } catch {
    // ignore
  }
  return next;
}

export function deleteAiHistoryEntry(id: string): AiHistoryEntry[] {
  const next = loadAiHistory().filter((item) => item.id !== id);
  inMemoryAiHistory = next;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(scopeStorageKey('nikdhara_ai_history'), JSON.stringify(next));
    }
  } catch {
    // ignore
  }
  return next;
}
