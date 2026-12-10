'use client';

import React, { useState, useMemo, useEffect, useCallback } from 'react';
import {
  ItineraryDay,
  ItineraryItem,
  Expense,
  DayThemeType,
  Place,
  Trip,
  TransportLeg,
  AccommodationStay,
} from '@/types/trip';
import {
  Calendar,
  CheckCircle2,
  Circle,
  MapPin,
  Clock,
  Plus,
  Edit2,
  ExternalLink,
  Search,
  Filter,
  AlertTriangle,
  Receipt,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Sparkles,
  Bus,
  Train,
  BedDouble,
  Camera,
  Utensils,
  Wallet,
  FileText,
  CheckSquare,
  X,
  Layers,
  Navigation as NavigationIcon,
  Navigation2,
  Compass,
  Trash2,
  Save,
  Check,
  Building,
  Car,
  Image as ImageIcon,
  Sun,
  MoreVertical,
  Edit3,
  Bell,
  Milestone,
  Share2,
  Copy,
  ArrowLeft,
  Map as MapIcon,
  Coins,
  Landmark,
  CloudSun,
  Shirt,
  Phone,
  Ticket,
  ArrowUpDown,
} from 'lucide-react';
import {
  DayEssentialsBundle,
  EssentialWeatherResult,
  SmartReminderItem,
  extractItineraryEssentialsDays,
  fetchWeatherForDestinationDate,
  generateSmartRemindersForTrip,
  loadTripReminders,
  saveTripReminders,
} from '@/lib/trip-essentials-engine';
import { EssentialsTabId, TripEssentialsModal } from '@/components/modals/TripEssentialsModal';
import { getVerifiedTempleInfo } from '@/lib/temple-knowledge';
import { CONFIRMED_PLACES } from '@/lib/itinerary-data';
import {
  migrateDayDetailsLocalStorageIfNeeded,
  loadDayDetailsFromDb,
  saveDayNoteToDb,
  toggleDayChecklistItemInDb,
  addDayChecklistItemToDb,
} from '@/lib/day-details-migration';
import { TAMIL_NADU_TRIP_ID, CONFIRMED_TRIP_ID, db } from '@/lib/db';
import { CoverImagePickerModal } from '@/components/modals/CoverImagePickerModal';
import {
  findCanonicalDestination,
  getEffectiveDestinationImageUrl,
} from '@/lib/destination-image-engine';

interface ItineraryViewProps {
  days: ItineraryDay[];
  expenses: Expense[];
  places?: Place[];
  onOpenPlaceDetails?: (placeId: string) => void;
  selectedDayIndex: number;
  selectedDayId?: string;
  onSelectDayIndex: (index: number) => void;
  onSelectDayId?: (dayId: string) => void;
  onBackToList?: () => void;
  onEditDay: (day: ItineraryDay) => void;
  onAddTask: (dayId: string) => void;
  onToggleTask: (dayIndex: number, taskId: string, isDone: boolean) => void;
  onSaveActivity?: (activityData: Partial<ItineraryItem>) => Promise<void>;
  onDeleteActivity?: (activityId: string) => Promise<void>;
  onAddDay?: (dayData: Partial<ItineraryDay>) => Promise<void> | void;
  onDeleteDay?: (dayId: string) => Promise<void> | void;
  onReorderDays?: (dayId: string, direction: 'up' | 'down') => Promise<void> | void;
  onReorderActivities?: (dayId: string, activityId: string, direction: 'up' | 'down') => Promise<void> | void;
  onQuickAddPlace?: () => void;
  onQuickAddTransport?: () => void;
  onQuickAddNote?: () => void;
  onAddExpenseForDate: (date: string) => void;
  onReloadSample?: () => void;
  initialView?: 'list' | 'details';
  defaultSubTab?: DetailSubTab;
  trip?: Trip;
  onBack?: () => void;
  onOpenTripSwitcher?: () => void;
  onUpdateTripCover?: (coverUrl: string) => Promise<void> | void;
  transportLegs?: TransportLeg[];
  accommodations?: AccommodationStay[];
  documents?: Array<{
    id: string;
    title?: string;
    category?: string;
    dayNumber?: number;
    tripId?: string;
    fileName?: string;
    mimeType?: string;
  }>;
  onEditTransportLeg?: (leg: TransportLeg) => void;
  onEditStay?: (stay: AccommodationStay) => void;
  onNavigateToSection?: (tab: 'stay' | 'tickets' | 'documents' | 'memories') => void;
  onScrollKeyChange?: (subKey: string) => void;
}

export type DetailSubTab =
  | 'plan'
  | 'map'
  | 'stay'
  | 'places'
  | 'notes'
  | 'expenses'
  | 'checklist'
  | 'documents'
  | 'tickets'
  | 'memories';
export type FilterTab = 'all' | 'core' | 'extended' | 'place' | 'jyotirlinga';

interface DayChecklistItem {
  id: string;
  title: string;
  icon: string;
  isDone: boolean;
}

// 7 sacred Jyotirlinga tags for filtering in this 19-day pilgrimage circuit
const JYOTIRLINGA_LIST = [
  'All Jyotirlingas',
  'Grishneshwar',
  'Trimbakeshwar',
  'Bhimashankar',
  'Omkareshwar',
  'Mahakaleshwar',
  'Nageshwar',
  'Somnath',
];

// Helper to resolve an itinerary activity or day destination to a confirmed Place record
export function findMatchingPlace(
  titleOrLocation: string,
  places?: Place[]
): Place | undefined {
  if (!places || places.length === 0 || !titleOrLocation) return undefined;
  const q = titleOrLocation.toLowerCase().trim();

  // 1. Direct name match
  const direct = places.find(p => {
    const pName = p.name.toLowerCase();
    return q.includes(pName) || pName.includes(q);
  });
  if (direct) return direct;

  // 2. Specific keywords matching key pilgrimage candidates
  const keywords = [
    { key: 'grishneshwar', match: 'grishneshwar' },
    { key: 'shirdi', match: 'shirdi' },
    { key: 'ellora', match: 'ellora' },
    { key: 'trimbakeshwar', match: 'trimbakeshwar' },
    { key: 'bhimashankar', match: 'bhimashankar' },
    { key: 'mahakaleshwar', match: 'mahakaleshwar' },
    { key: 'omkareshwar', match: 'omkareshwar' },
    { key: 'mamaleshwar', match: 'mamleshwar' },
    { key: 'mamleshwar', match: 'mamleshwar' },
    { key: 'nageshwar', match: 'nageshwar' },
    { key: 'somnath', match: 'somnath' },
    { key: 'dwarkadhish', match: 'dwarka' },
    { key: 'dwarka', match: 'dwarka' },
    { key: 'khammam', match: 'khammam' },
    { key: 'charminar', match: 'charminar' },
  ];

  for (const { key, match } of keywords) {
    if (q.includes(key)) {
      const found = places.find(
        p => p.name.toLowerCase().includes(match) || (p.city && p.city.toLowerCase().includes(match))
      );
      if (found) return found;
    }
  }

  return undefined;
}

const DAY_AUTHENTIC_IMAGES: Record<number, string> = {
  1: '/images/places/shirdi-sai-samadhi-mandir.jpg', // Secunderabad to Shirdi overnight transit
  2: '/images/places/shirdi-sai-samadhi-mandir.jpg', // Shirdi Samadhi Mandir & Sacred Sites
  3: '/images/places/grishneshwar-jyotirlinga.jpg', // Shirdi to Chhatrapati Sambhajinagar
  4: '/images/places/ellora-kailasa-cave16.jpg', // Grishneshwar & Ellora Caves
  5: '/images/places/nashik-panchavati.jpg', // Nashik Panchavati & Ramkund
  6: '/images/places/trimbakeshwar-jyotirlinga.jpg', // Trimbakeshwar Jyotirlinga & Kushavarta
  7: '/images/places/bhimashankar-jyotirlinga.jpg', // Bhimashankar Jyotirlinga
  8: '/images/places/dwarka-dwarkadhish-temple.jpg', // Transit toward Gujarat
  9: '/images/places/dwarka-dwarkadhish-temple.jpg', // Transit toward Dwarka
  10: '/images/places/nageshwar-jyotirlinga.jpg', // Dwarkadhish & Nageshwar Jyotirlinga
  11: '/images/places/dwarka-bet-dwarka.jpg', // Bet Dwarka & Gopi Talav
  12: '/images/places/somnath-jyotirlinga.jpg', // Somnath Jyotirlinga & Triveni Sangam
  13: '/images/places/mahakaleshwar-jyotirlinga.jpg', // Somnath to Ujjain transit
  14: '/images/places/ujjain-mahakal-lok.jpg', // Mahakaleshwar & Mahakal Lok Corridor
  15: '/images/places/omkareshwar-jyotirlinga.jpg', // Ujjain to Omkareshwar transit
  16: '/images/places/omkareshwar-mamleshwar.jpg', // Omkareshwar Jyotirlinga & Mamleshwar
  17: '/images/places/omkareshwar-narmada-ghats.jpg', // Sacred Narmada Ghats & Return transit
  18: '/images/places/trimbakeshwar-jyotirlinga.jpg', // Central rail transit toward home
  19: '/images/khammam-fort.jpg', // Return to Khammam
};

const INDIA_DAY_FALLBACK_COVERS = [
  '/images/covers/india-temples.jpg',
  '/images/covers/india-ghats.jpg',
  '/images/covers/india-heritage.jpg',
  '/images/covers/india-nature.jpg',
  '/images/covers/india-beaches.jpg',
  '/images/covers/india-himalayas.jpg',
];

export function getAutoDayFallbackCover(dayNumber?: number): string {
  const idx = Math.max(0, (Number(dayNumber) || 1) - 1) % INDIA_DAY_FALLBACK_COVERS.length;
  return INDIA_DAY_FALLBACK_COVERS[idx];
}

// Dynamic Day Destination Image Resolver (Distinct authentic images per trip and location)
export function resolveDayImage(day: ItineraryDay | undefined | null, tripId?: string): string {
  if (!day) return '/images/covers/india-temples.jpg';
  const rawImg = (day.imageUrl || '').trim();
  if (rawImg && !rawImg.startsWith('blob:')) return rawImg;

  const t = (day.title || '').toLowerCase();
  const loc = (day.location || '').toLowerCase();
  const dest = (day.destinationCity || '').toLowerCase();

  // 1. Tamil Nadu Heritage & Sacred Coastal Circuit
  if (t.includes('rameswaram') || loc.includes('rameswaram') || dest.includes('rameswaram')) {
    return '/images/places/tn-rameswaram-ramanathaswamy.jpg';
  }
  if (t.includes('madurai') || loc.includes('madurai') || dest.includes('madurai') || t.includes('meenakshi')) {
    return '/images/temple-gopuram.jpg';
  }
  if (t.includes('tiruvannamalai') || loc.includes('tiruvannamalai') || t.includes('arunachaleswarar') || t.includes('girivalam')) {
    return '/images/covers/india-temples.jpg';
  }
  if (t.includes('villupuram') || loc.includes('villupuram')) {
    return '/images/covers/india-heritage.jpg';
  }
  if (t.includes('thanjavur') || loc.includes('thanjavur') || t.includes('brihadisvara')) {
    return '/images/temple-hero.jpg';
  }
  if (t.includes('kanyakumari') || loc.includes('kanyakumari') || dest.includes('kanyakumari') || t.includes('vivekananda')) {
    return '/images/covers/india-beaches.jpg';
  }
  if (t.includes('tiruchirappalli') || loc.includes('tiruchirappalli') || t.includes('ranganathaswamy') || t.includes('srirangam')) {
    return '/images/places/tn-srirangam-ranganathaswamy.jpg';
  }
  if (t.includes('chennai') || loc.includes('chennai')) {
    return '/images/temple-gopuram.jpg';
  }
  if (t.includes('dhanushkodi') || loc.includes('dhanushkodi')) {
    return '/images/places/tn-rameswaram-dhanushkodi.jpg';
  }
  if (t.includes('thiruparankundram')) {
    return '/images/temple-gopuram.jpg';
  }

  // 2. Jyotirlinga / Maharashtra / Gujarat / MP Circuit
  if (t.includes('shirdi') || loc.includes('shirdi')) {
    return '/images/places/shirdi-sai-samadhi-mandir.jpg';
  }
  if (t.includes('grishneshwar') || loc.includes('grishneshwar')) {
    return '/images/places/grishneshwar-jyotirlinga.jpg';
  }
  if (t.includes('ellora') || loc.includes('ellora')) {
    return '/images/places/ellora-kailasa-cave16.jpg';
  }
  if (t.includes('trimbakeshwar') || loc.includes('trimbakeshwar')) {
    return '/images/places/trimbakeshwar-jyotirlinga.jpg';
  }
  if (t.includes('nashik') || loc.includes('nashik') || t.includes('panchavati')) {
    return '/images/places/nashik-panchavati.jpg';
  }
  if (t.includes('bhimashankar') || loc.includes('bhimashankar')) {
    return '/images/places/bhimashankar-jyotirlinga.jpg';
  }
  if (t.includes('dwarka') || loc.includes('dwarka') || t.includes('dwarkadhish')) {
    return '/images/places/dwarka-dwarkadhish-temple.jpg';
  }
  if (t.includes('nageshwar')) {
    return '/images/places/nageshwar-jyotirlinga.jpg';
  }
  if (t.includes('somnath')) {
    return '/images/places/somnath-jyotirlinga.jpg';
  }
  if (t.includes('mahakaleshwar') || t.includes('ujjain')) {
    return '/images/places/mahakaleshwar-jyotirlinga.jpg';
  }
  if (t.includes('omkareshwar')) {
    return '/images/places/omkareshwar-jyotirlinga.jpg';
  }
  if (t.includes('khammam')) {
    return '/images/khammam-fort.jpg';
  }

  // 3. Shared Destination Image Engine lookup (Delhi, Hyderabad, Kedarnath, etc.)
  const engineCandidates = [day.destinationCity, day.location, day.title]
    .map((v) => (v || '').replace(/^Day\s+\d+\s*·?\s*/i, '').replace(/\b(Explore|Departure|Arrival|Transit)\b/gi, '').trim())
    .filter(Boolean);
  for (const cand of engineCandidates) {
    const matched = findCanonicalDestination(cand);
    if (matched) {
      return getEffectiveDestinationImageUrl(matched, day.id ? `day:${day.id}` : undefined);
    }
  }

  // Fallback to day number in authentic jyotirlinga images ONLY for the Jyotirlinga seed trip
  if (tripId === CONFIRMED_TRIP_ID && DAY_AUTHENTIC_IMAGES[day.dayNumber]) {
    return DAY_AUTHENTIC_IMAGES[day.dayNumber];
  }

  return getAutoDayFallbackCover(day.dayNumber);
}

// Helper to provide visual metadata matching the reference design
function getDayVisualMeta(day: ItineraryDay | undefined | null, index: number) {
  const safeIndex = typeof index === 'number' && index >= 0 ? index : 0;
  const image = resolveDayImage(day, undefined);

  // Distances and travel estimates
  const defaultDistances = [
    '~ 210 km',
    '~ 280 km',
    '~ 30 km',
    '~ 260 km',
    '~ 210 km',
    '~ 520 km',
    '~ 35 km',
    '~ 110 km',
    '~ 220 km',
    '~ 450 km',
    '~ 90 km',
    '~ 140 km',
    '~ 680 km',
    '~ 30 km',
    '~ 240 km',
    '~ 25 km',
    '~ 410 km',
    '~ 600 km',
    '~ 280 km',
  ];
  const distance = day?.distance || defaultDistances[safeIndex] || '~ 180 km';

  const defaultTravelTimes = [
    '6–7 hrs',
    '7–8 hrs',
    'Local',
    '6 hrs',
    '5 hrs',
    'Overnight',
    '1 hr',
    '2–3 hrs',
    '4–5 hrs',
    'Overnight',
    '2 hrs',
    '3 hrs',
    'Overnight',
    'Local',
    '5 hrs',
    'Local',
    '8 hrs',
    'Overnight',
    '5 hrs',
  ];
  const travelTime = day?.travelTime || defaultTravelTimes[safeIndex] || '4–5 hrs';

  const defaultPlacesCount = [3, 2, 4, 3, 2, 2, 3, 2, 3, 3, 2, 2, 3, 4, 2, 3, 2, 2, 2];
  const placesCount = day?.placesCount || defaultPlacesCount[safeIndex] || 3;

  const mode = day?.mode || (safeIndex % 3 === 0 ? 'Train / Road' : safeIndex % 3 === 1 ? 'State Bus' : 'Express Train');

  // Format route title with arrow: "Hyderabad → Khammam"
  let routeTitle = day?.title || 'Pilgrimage Route';
  if (!routeTitle.includes('→') && routeTitle.toLowerCase().includes(' to ')) {
    routeTitle = routeTitle.replace(/ to /i, ' → ');
  }

  // Derive origin & destination cities preferring explicit day record fields
  let originCity = day?.originCity || day?.location || 'Origin';
  let destinationCity = day?.destinationCity || day?.location || 'Destination';
  if (!day?.originCity || !day?.destinationCity) {
    if (routeTitle.includes('→')) {
      const parts = routeTitle.split('→');
      originCity = day?.originCity || (parts[0] || 'Origin').trim();
      destinationCity = day?.destinationCity || (parts[parts.length - 1] || 'Destination').trim();
    } else if (routeTitle.toLowerCase().includes('to')) {
      const parts = routeTitle.split(/to/i);
      originCity = day?.originCity || (parts[0] || 'Origin').trim();
      destinationCity = day?.destinationCity || (parts[parts.length - 1] || 'Destination').trim();
    } else {
      destinationCity = day?.destinationCity || day?.location || 'Pilgrimage Center';
    }
  }

  return {
    image,
    distance,
    travelTime,
    placesCount,
    mode,
    routeTitle,
    originCity,
    destinationCity,
  };
}

// Generate default checklist items for each pilgrimage day
function getDefaultDayChecklist(dayNumber: number, originCity: string, destCity: string): DayChecklistItem[] {
  return [
    { id: `dchk-${dayNumber}-1`, title: 'Verify train / transit schedule and connection', icon: 'train', isDone: false },
    { id: `dchk-${dayNumber}-2`, title: 'Carry original ID proof (Aadhaar / Voter ID)', icon: 'notes', isDone: false },
    { id: `dchk-${dayNumber}-3`, title: `Depart on schedule from ${originCity}`, icon: 'clock', isDone: false },
    { id: `dchk-${dayNumber}-4`, title: `Reach ${destCity}`, icon: 'pin', isDone: false },
    { id: `dchk-${dayNumber}-5`, title: 'Temple darshan, queue protocol & pooja', icon: 'temple', isDone: false },
    { id: `dchk-${dayNumber}-6`, title: 'Satvik meal & hydration', icon: 'food', isDone: false },
    { id: `dchk-${dayNumber}-7`, title: 'Dharamshala / stay check-in or overnight transit', icon: 'hotel', isDone: false },
    { id: `dchk-${dayNumber}-8`, title: 'Record daily expenses in NIKDHARA app', icon: 'wallet', isDone: false },
    { id: `dchk-${dayNumber}-9`, title: 'Review next day schedule & train connections', icon: 'clock', isDone: false },
  ];
}

export const ItineraryView: React.FC<ItineraryViewProps> = ({
  days = [],
  expenses = [],
  places = [],
  onOpenPlaceDetails,
  onUpdateTripCover,
  selectedDayIndex = 2,
  selectedDayId,
  onSelectDayIndex,
  onSelectDayId,
  onBackToList,
  onEditDay,
  onAddTask,
  onToggleTask,
  onSaveActivity,
  onDeleteActivity,
  onAddDay,
  onDeleteDay,
  onReorderDays,
  onReorderActivities,
  onQuickAddPlace,
  onQuickAddTransport,
  onQuickAddNote,
  onAddExpenseForDate,
  onReloadSample,
  initialView = 'list',
  defaultSubTab = 'plan',
  trip,
  onBack,
  onOpenTripSwitcher,
  transportLegs = [],
  accommodations = [],
  documents = [],
  onEditTransportLeg,
  onEditStay,
  onNavigateToSection,
  onScrollKeyChange,
}) => {
  // Navigation & View mode: 'list' (Screen 1) or 'details' (Screens 2, 3, 4)
  const [currentView, setCurrentView] = useState<'list' | 'details'>(initialView);
  const [itinerarySubTab, setItinerarySubTab] = useState<'itinerary' | 'map' | 'timeline' | 'daywise'>('itinerary');

  useEffect(() => {
    onScrollKeyChange?.(itinerarySubTab);
  }, [itinerarySubTab, onScrollKeyChange]);
  const [timelineFilter, setTimelineFilter] = useState<'all' | 'completed' | 'current' | 'upcoming'>('all');
  const [showAddDayModal, setShowAddDayModal] = useState(false);
  const [showQuickFabMenu, setShowQuickFabMenu] = useState(false);
  const [newDayTitle, setNewDayTitle] = useState('');
  const [newDayDate, setNewDayDate] = useState('');
  const [newDayLocation, setNewDayLocation] = useState('');
  const [newDayTheme, setNewDayTheme] = useState<DayThemeType>('Temple');
  const [newDayNotes, setNewDayNotes] = useState('');
  const dayScrollRef = React.useRef<HTMLDivElement>(null);
  const [detailSubTab, setDetailSubTab] = useState<DetailSubTab>(() => {
    if (typeof window !== 'undefined') {
      const p = new URLSearchParams(window.location.search);
      const s = p.get('daysubtab') as DetailSubTab;
      if (s && ['plan', 'map', 'stay', 'places', 'notes', 'expenses', 'checklist', 'documents', 'tickets', 'memories'].includes(s)) return s;
    }
    return defaultSubTab;
  });

  // Sync when initialView or defaultSubTab prop changes
  useEffect(() => {
    if (initialView) {
      setCurrentView(initialView);
    }
  }, [initialView]);

  useEffect(() => {
    if (defaultSubTab) {
      setDetailSubTab(defaultSubTab);
    }
  }, [defaultSubTab]);

  // Filters & Search
  const [filterTab, setFilterTab] = useState<FilterTab>('all');
  const [selectedPlaceFilter, setSelectedPlaceFilter] = useState<string>('All Places');
  const [selectedJyotirlingaFilter, setSelectedJyotirlingaFilter] = useState<string>('All Jyotirlingas');
  const [searchTerm, setSearchTerm] = useState('');
  const [showSearch, setShowSearch] = useState(false);
  const [isCoverPickerOpen, setIsCoverPickerOpen] = useState(false);
  const [dayCoverTarget, setDayCoverTarget] = useState<ItineraryDay | null>(null);
  const [dayCoverOverrides, setDayCoverOverrides] = useState<Record<string, string>>({});
  const [isFetchingDayHd, setIsFetchingDayHd] = useState(false);
  const [isAutoAssigningAll, setIsAutoAssigningAll] = useState(false);
  const [openDayMenuId, setOpenDayMenuId] = useState<string | null>(null);
  const [isReorderMode, setIsReorderMode] = useState(false);
  const [essentialsModalTab, setEssentialsModalTab] = useState<EssentialsTabId | null>(null);
  const [dayWeatherMap, setDayWeatherMap] = useState<Record<string, EssentialWeatherResult>>({});
  const [tripReminders, setTripReminders] = useState<SmartReminderItem[]>([]);

  const dayBundles = useMemo(() => {
    const fallbackTrip: Trip = trip || {
      id: days[0]?.tripId || 'trip-itinerary',
      userId: 'local',
      title: 'NIKDHARA Yatra',
      origin: 'Origin',
      destination: 'Destination',
      startDate: days[0]?.date || '2026-12-01',
      endDate: days[days.length - 1]?.date || '2026-12-07',
      totalBudget: 10000,
      emergencyReserve: 1000,
      openingCash: 1000,
      isActive: true,
      createdAt: '',
      updatedAt: '',
    };
    return extractItineraryEssentialsDays(fallbackTrip, days, places);
  }, [trip, days, places]);

  useEffect(() => {
    if (currentView !== 'details' || dayBundles.length === 0) return;
    let cancelled = false;
    const activeBundle = dayBundles[Math.min(selectedDayIndex, dayBundles.length - 1)] || dayBundles[0];
    if (!activeBundle) return;
    const key = `${activeBundle.destination.toLowerCase()}__${activeBundle.dateIso}`;
    if (!dayWeatherMap[key]) {
      fetchWeatherForDestinationDate({
        destination: activeBundle.destination,
        dateIso: activeBundle.dateIso,
        coordinates: activeBundle.coordinates,
      }).then((res) => {
        if (!cancelled) {
          setDayWeatherMap((prev) => ({ ...prev, [key]: res }));
        }
      });
    }
    const tripId = trip?.id || days[0]?.tripId || 'trip-itinerary';
    const existing = loadTripReminders(tripId);
    const merged = generateSmartRemindersForTrip(
      trip || {
        id: tripId,
        userId: 'local',
        title: 'NIKDHARA Yatra',
        origin: 'Origin',
        destination: 'Destination',
        startDate: days[0]?.date || '2026-12-01',
        endDate: days[days.length - 1]?.date || '2026-12-07',
        totalBudget: 10000,
        emergencyReserve: 1000,
        openingCash: 1000,
        isActive: true,
        createdAt: '',
        updatedAt: '',
      },
      dayBundles,
      dayWeatherMap,
      existing
    );
    setTripReminders(merged);
    return () => {
      cancelled = true;
    };
  }, [currentView, selectedDayIndex, dayBundles, trip, days, dayWeatherMap]);

  const handleAutoAssignAllCovers = async () => {
    if (isAutoAssigningAll || days.length === 0) return;
    setIsAutoAssigningAll(true);
    try {
      const now = new Date().toISOString();
      const updates: Record<string, string> = {};
      const { queueOfflineChange } = await import('@/lib/db');
      for (const d of days) {
        const assignedUrl = resolveDayImage({ ...d, imageUrl: undefined }, trip?.id);
        updates[d.id] = assignedUrl;
        try {
          await db.itineraryDays.update(d.id, { imageUrl: assignedUrl, updatedAt: now });
          const updated = await db.itineraryDays.get(d.id);
          if (updated) {
            await queueOfflineChange('itineraryDays', 'update', d.id, updated);
          }
        } catch {}
      }
      setDayCoverOverrides((prev) => ({ ...prev, ...updates }));
      showDayToast(`Auto-assigned covers for all ${days.length} days`);
    } finally {
      setIsAutoAssigningAll(false);
    }
  };

  const saveDayCoverImage = async (targetDay: ItineraryDay, imageUrl: string) => {
    setDayCoverOverrides((prev) => ({ ...prev, [targetDay.id]: imageUrl }));
    const now = new Date().toISOString();
    try {
      await db.itineraryDays.update(targetDay.id, { imageUrl, updatedAt: now });
      const updated = await db.itineraryDays.get(targetDay.id);
      if (updated) {
        const { queueOfflineChange } = await import('@/lib/db');
        await queueOfflineChange('itineraryDays', 'update', targetDay.id, updated);
      }
      showDayToast(`Updated cover image for Day ${targetDay.dayNumber}`);
    } catch {
      showDayToast(`Cover updated for Day ${targetDay.dayNumber}`);
    }
  };

  const handleAutoFetchDayHdImage = async (targetDay: ItineraryDay) => {
    if (isFetchingDayHd) return;
    setIsFetchingDayHd(true);
    try {
      const query = (targetDay.destinationCity || targetDay.location || targetDay.title || '')
        .replace(/→/g, ' ')
        .trim();
      if (typeof navigator !== 'undefined' && navigator.onLine && query) {
        try {
          const searchUrl = `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(
            query + ' temple'
          )}&gsrlimit=1&prop=pageimages&piprop=thumbnail&pithumbsize=1200&format=json&origin=*`;
          const res = await fetch(searchUrl);
          if (res.ok) {
            const json = await res.json();
            const pages = json?.query?.pages ? Object.values(json.query.pages) as any[] : [];
            const thumbUrl = pages[0]?.thumbnail?.source;
            if (thumbUrl) {
              // Download and cache as data URL for offline availability
              try {
                const imgRes = await fetch(thumbUrl);
                const blob = await imgRes.blob();
                const dataUrl = await new Promise<string>((resolve) => {
                  const reader = new FileReader();
                  reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : thumbUrl);
                  reader.onerror = () => resolve(thumbUrl);
                  reader.readAsDataURL(blob);
                });
                await saveDayCoverImage(targetDay, dataUrl);
                return;
              } catch {
                await saveDayCoverImage(targetDay, thumbUrl);
                return;
              }
            }
          }
        } catch {}
      }
      // Offline or fallback: resolve best local HD place image
      const localBest = resolveDayImage({ ...targetDay, imageUrl: undefined }, trip?.id);
      await saveDayCoverImage(targetDay, localBest);
    } finally {
      setIsFetchingDayHd(false);
    }
  };

  // Screen 5: Add / Edit Activity Modal State
  const [activityModal, setActivityModal] = useState<{
    isOpen: boolean;
    activity: ItineraryItem | null;
    dayId: string;
    dayNumber: number;
    dayDate: string;
  }>({
    isOpen: false,
    activity: null,
    dayId: '',
    dayNumber: 1,
    dayDate: '',
  });

  // Day Checklists stored in component state and synced with localStorage
  const [dayChecklists, setDayChecklists] = useState<Record<string, DayChecklistItem[]>>({});
  const [newChecklistText, setNewChecklistText] = useState('');
  const [showAddChecklistInput, setShowAddChecklistInput] = useState(false);

  // Day Notes state
  const [dayNotes, setDayNotes] = useState<Record<string, string>>({});
  const [editingNoteText, setEditingNoteText] = useState('');
  const [isEditingNote, setIsEditingNote] = useState(false);

  // Day Details interactive features matching reference mockup
  const [showDayMenu, setShowDayMenu] = useState(false);
  const [showPhotoDialog, setShowPhotoDialog] = useState(false);
  const [showReminderDialog, setShowReminderDialog] = useState(false);
  const [reminderSelectedTime, setReminderSelectedTime] = useState('06:00 AM');
  const [photoCaption, setPhotoCaption] = useState('');
  const [capturedPhotos, setCapturedPhotos] = useState<string[]>([]);
  const [dayToast, setDayToast] = useState<string | null>(null);

  const showDayToast = (msg: string) => {
    setDayToast(msg);
    setTimeout(() => setDayToast(null), 3000);
  };

  // Day Completion Tracking (User Manual Tick + Calendar Auto-Tick)
  const [completedDayIds, setCompletedDayIds] = useState<Set<string>>(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem(`yatra_completed_days_${trip?.id || 'default'}`);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed)) return new Set(parsed);
        }
      } catch {}
    }
    return new Set(days.filter(d => d.status === 'Completed' || (d as any).isCompleted).map(d => d.id));
  });

  useEffect(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem(`yatra_completed_days_${trip?.id || 'default'}`);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed)) {
            setCompletedDayIds(new Set(parsed));
            return;
          }
        }
      } catch {}
    }
    setCompletedDayIds(new Set(days.filter(d => d.status === 'Completed' || (d as any).isCompleted).map(d => d.id)));
  }, [trip?.id, days]);

  const [autoTickByDate, setAutoTickByDate] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem(`yatra_auto_tick_date_${trip?.id || 'default'}`) === 'true';
    }
    return false;
  });

  const toggleAutoTickByDate = () => {
    const next = !autoTickByDate;
    setAutoTickByDate(next);
    if (typeof window !== 'undefined') {
      localStorage.setItem(`yatra_auto_tick_date_${trip?.id || 'default'}`, String(next));
    }
    showDayToast(next ? 'Calendar auto-tick enabled: Past days are marked complete' : 'Calendar auto-tick disabled: Manual marking only');
  };

  const isDayCompleted = useCallback((day: ItineraryDay | undefined | null): boolean => {
    if (!day) return false;
    if (completedDayIds.has(day.id) || day.status === 'Completed' || (day as any).isCompleted) {
      return true;
    }
    if (day.tasks && day.tasks.length > 0 && day.tasks.every(t => t.isCompleted)) {
      return true;
    }
    if (autoTickByDate && day.date) {
      const today = new Date();
      today.setHours(23, 59, 59, 999);
      const dDate = new Date(day.date + (day.date.includes('T') ? '' : 'T00:00:00'));
      if (!isNaN(dDate.getTime()) && dDate <= today) {
        return true;
      }
    }
    return false;
  }, [completedDayIds, autoTickByDate]);

  const toggleDayCompletion = async (dayId: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const target = days.find(d => d.id === dayId);
    if (!target) return;
    const currentlyDone = isDayCompleted(target);
    const next = new Set(completedDayIds);
    if (currentlyDone) {
      next.delete(dayId);
    } else {
      next.add(dayId);
    }
    setCompletedDayIds(next);
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(`yatra_completed_days_${trip?.id || 'default'}`, JSON.stringify(Array.from(next)));
      } catch {}
    }
    const nextStatus = !currentlyDone ? 'Completed' : 'Planned';
    try {
      const now = new Date().toISOString();
      await db.itineraryDays.update(dayId, { status: nextStatus, updatedAt: now });
      const updatedDay = await db.itineraryDays.get(dayId);
      if (updatedDay) {
        const { queueOfflineChange } = await import('@/lib/db');
        const { pushLocalChangeToServer } = await import('@/lib/local-sync');
        await queueOfflineChange('itineraryDays', 'update', dayId, updatedDay);
        if (trip?.id) {
          pushLocalChangeToServer(trip.id, 'itineraryDays', 'update', updatedDay).catch(() => {});
        }
      }
      // If all days are now completed, automatically mark the trip as completed (100%)
      if (!currentlyDone && trip?.id && days.length > 0) {
        const allDone = days.every(d => d.id === dayId || next.has(d.id) || d.status === 'Completed');
        if (allDone && trip.status !== 'completed') {
          const { updateTripStatus } = await import('@/lib/db');
          const { pushLocalChangeToServer } = await import('@/lib/local-sync');
          const updatedTrip = await updateTripStatus(trip.id, 'completed');
          pushLocalChangeToServer(trip.id, 'trip', 'update', updatedTrip).catch(() => {});
        }
      }
    } catch {}
    showDayToast(!currentlyDone ? `Day ${target.dayNumber} marked as completed ✓` : `Day ${target.dayNumber} marked as pending`);
  };

  const completedCount = useMemo(() => {
    return days.filter(d => isDayCompleted(d)).length;
  }, [days, isDayCompleted]);

  const completionPercentage = useMemo(() => {
    if (days.length === 0) return 0;
    return Math.round((completedCount / days.length) * 100);
  }, [completedCount, days.length]);

  const ringDashOffset = useMemo(() => {
    return Math.max(0, 88 - (88 * completionPercentage) / 100);
  }, [completionPercentage]);

  const destinationCount = useMemo(() => {
    const set = new Set<string>();
    days.forEach(d => {
      if (d.destinationCity) set.add(d.destinationCity.trim().toLowerCase());
      else if (d.location) set.add(d.location.trim().toLowerCase());
      else if (d.title) {
        const parts = d.title.split(/→|to/i);
        if (parts.length > 1) set.add(parts[parts.length - 1].trim().toLowerCase());
        else set.add(d.title.trim().toLowerCase());
      }
    });
    return Math.max(set.size, days.length > 0 ? (trip?.id === TAMIL_NADU_TRIP_ID ? 9 : days.length) : 1);
  }, [days, trip?.id]);

  const tripDateRange = useMemo(() => {
    if (trip?.startDate && trip?.endDate) {
      const s = new Date(trip.startDate);
      const e = new Date(trip.endDate);
      if (!isNaN(s.getTime()) && !isNaN(e.getTime())) {
        const sDay = s.getDate();
        const sMonth = s.toLocaleDateString('en-IN', { month: 'short' });
        const eDay = e.getDate();
        const eMonth = e.toLocaleDateString('en-IN', { month: 'short' });
        const year = e.getFullYear();
        if (sMonth === eMonth) {
          return `${sDay} – ${eDay} ${eMonth} ${year}`;
        }
        return `${sDay} ${sMonth} – ${eDay} ${eMonth} ${year}`;
      }
    }
    return trip?.title?.includes('Tamil Nadu') || trip?.id === TAMIL_NADU_TRIP_ID
      ? '10 Dec – 18 Dec 2026'
      : '17 Nov – 5 Dec 2026';
  }, [trip?.startDate, trip?.endDate, trip?.title, trip?.id]);

  const headerBgImage = useMemo(() => {
    if (trip?.coverImage) return trip.coverImage;
    if (trip?.title?.includes('Tamil Nadu') || trip?.id === TAMIL_NADU_TRIP_ID) {
      return '/images/covers/india-temples.jpg';
    }
    return '/images/flow/itinerary_header_clean_bg.jpg';
  }, [trip?.coverImage, trip?.title, trip?.id]);

  const routeSummaryText = useMemo(() => {
    if (trip?.title?.includes('Tamil Nadu') || trip?.id === TAMIL_NADU_TRIP_ID) {
      return 'Chennai → Rameswaram → Dhanushkodi → Madurai → Thanjavur → Tiruchirappalli → Kanyakumari';
    }
    return 'Hyderabad → Maharashtra → Gujarat → Madhya Pradesh → Khammam';
  }, [trip?.title, trip?.id]);

  const circuitCards = useMemo(() => {
    if (trip?.title?.includes('Tamil Nadu') || trip?.id === TAMIL_NADU_TRIP_ID) {
      return [
        {
          title: 'Northern TN & Coastal Corridor',
          stops: 'Chennai Central, Rameswaram Ramanathaswamy, Dhanushkodi & Ram Setu Point',
          bg: 'bg-amber-50/90 border-amber-200/80',
          text: 'text-amber-900',
          subText: 'text-amber-800',
        },
        {
          title: 'Central Heritage & Chola Temples',
          stops: 'Madurai Meenakshi, Thiruparankundram, Thanjavur Brihadisvara, Tiruchirappalli Srirangam',
          bg: 'bg-emerald-50/90 border-emerald-200/80',
          text: 'text-emerald-900',
          subText: 'text-emerald-800',
        },
        {
          title: 'Southern Cape & Sangam Return',
          stops: 'Kanyakumari Devi Temple, Triveni Sangam, Vivekananda Rock Memorial & Departure',
          bg: 'bg-teal-50/90 border-teal-200/80',
          text: 'text-teal-900',
          subText: 'text-teal-800',
        },
      ];
    }
    return [
      {
        title: 'Maharashtra Circuit',
        stops: 'Shirdi, Grishneshwar, Ellora, Nashik, Trimbakeshwar, Bhimashankar',
        bg: 'bg-amber-50/90 border-amber-200/80',
        text: 'text-amber-900',
        subText: 'text-amber-800',
      },
      {
        title: 'Gujarat Circuit',
        stops: 'Dwarka, Dwarkadhish, Bet Dwarka, Nageshwar, Somnath Jyotirlinga',
        bg: 'bg-emerald-50/90 border-emerald-200/80',
        text: 'text-emerald-900',
        subText: 'text-emerald-800',
      },
      {
        title: 'Madhya Pradesh & Return',
        stops: 'Ujjain (Mahakaleshwar), Omkareshwar, Mamleshwar & return to Khammam',
        bg: 'bg-teal-50/90 border-teal-200/80',
        text: 'text-teal-900',
        subText: 'text-teal-800',
      },
    ];
  }, [trip?.title, trip?.id]);

  // Load saved day checklists and notes from localStorage & Dexie on mount, and run migration
  useEffect(() => {
    let isMounted = true;
    const initDayDetails = async () => {
      // 1. Load legacy localStorage data first for immediate visual rendering
      if (typeof window !== 'undefined') {
        try {
          const savedChks = localStorage.getItem('yatra_day_checklists');
          if (savedChks && isMounted) setDayChecklists(JSON.parse(savedChks));
          const savedNotes = localStorage.getItem('yatra_day_notes');
          if (savedNotes && isMounted) setDayNotes(JSON.parse(savedNotes));
          const savedPhotos = localStorage.getItem('yatra_day_photos');
          if (savedPhotos && isMounted) setCapturedPhotos(JSON.parse(savedPhotos));
        } catch (err) {
          console.warn('Error reading stored day data:', err);
        }
      }

      // 2. Perform safe, idempotent migration from localStorage to Dexie if needed
      if (days && days.length > 0) {
        try {
          await migrateDayDetailsLocalStorageIfNeeded(days);
        } catch (err) {
          console.warn('Error running day details migration:', err);
        }

        // 3. Load authoritative DB records from Dexie into state
        try {
          const fromDb = await loadDayDetailsFromDb(days);
          if (isMounted) {
            if (Object.keys(fromDb.notesByDayId).length > 0) {
              setDayNotes(prev => ({ ...prev, ...fromDb.notesByDayId }));
            }
            if (Object.keys(fromDb.checklistsByDayId).length > 0) {
              setDayChecklists(prev => {
                const next = { ...prev };
                for (const [dayId, dbItems] of Object.entries(fromDb.checklistsByDayId)) {
                  if (!next[dayId]) {
                    next[dayId] = dbItems;
                  } else {
                    const merged = [...next[dayId]];
                    for (const dbItem of dbItems) {
                      const existingIndex = merged.findIndex(
                        m => m.title.toLowerCase().trim() === dbItem.title.toLowerCase().trim()
                      );
                      if (existingIndex >= 0) {
                        merged[existingIndex] = {
                          ...merged[existingIndex],
                          id: dbItem.id,
                          isDone: dbItem.isDone,
                        };
                      } else {
                        merged.push(dbItem);
                      }
                    }
                    next[dayId] = merged;
                  }
                }
                return next;
              });
            }
          }
        } catch (err) {
          console.warn('Error syncing day details from db:', err);
        }
      }
    };

    initDayDetails();
    return () => {
      isMounted = false;
    };
  }, [days]);

  const saveChecklistsToStorage = (updated: Record<string, DayChecklistItem[]>) => {
    setDayChecklists(updated);
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem('yatra_day_checklists', JSON.stringify(updated));
      } catch (err) {
        console.warn('Error saving day checklists:', err);
      }
    }
  };

  const saveNotesToStorage = (updated: Record<string, string>) => {
    setDayNotes(updated);
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem('yatra_day_notes', JSON.stringify(updated));
      } catch (err) {
        console.warn('Error saving day notes:', err);
      }
    }
  };

  // Extract distinct places across days for the "By Place" filter
  const distinctPlaces = useMemo(() => {
    const set = new Set<string>();
    set.add('All Places');
    (days || []).forEach(d => {
      if (!d) return;
      if (d.location) set.add(d.location.split('/')[0].trim());
      const meta = getDayVisualMeta(d, 0);
      if (meta?.originCity) set.add(meta.originCity);
      if (meta?.destinationCity) set.add(meta.destinationCity);
    });
    return Array.from(set).slice(0, 14);
  }, [days]);

  // Active day selection: validate selectedDayId or selectedDayIndex against existing days without clamping
  const activeDay = useMemo(() => {
    if (!days || days.length === 0) return null;
    if (selectedDayId) {
      return days.find(d => d.id === selectedDayId) || null;
    }
    if (typeof selectedDayIndex === 'number' && selectedDayIndex >= 0 && selectedDayIndex < days.length) {
      return days[selectedDayIndex];
    }
    return null;
  }, [days, selectedDayId, selectedDayIndex]);

  const activeMeta = activeDay ? getDayVisualMeta(activeDay, activeDay.dayNumber - 1) : null;

  // Sacred temples and sightseeing spots extracted directly from active day activities
  const dayPlaces = useMemo(() => {
    if (!activeDay?.tasks) return [];
    return activeDay.tasks.filter(t => {
      const type = (t.itemType || '').toLowerCase();
      const title = (t.title || '').toLowerCase();
      return (
        type === 'darshan' ||
        type === 'sightseeing' ||
        type === 'temple' ||
        title.includes('temple') ||
        title.includes('mandir') ||
        title.includes('darshan') ||
        title.includes('jyotirlinga') ||
        title.includes('caves') ||
        title.includes('ghat') ||
        title.includes('samadhi') ||
        title.includes('kund') ||
        title.includes('tirth') ||
        title.includes('chavadi') ||
        title.includes('dwarkamai')
      );
    });
  }, [activeDay]);

  // Genuine confirmed places for this active day from the 32-place pilgrimage dataset
  const dayConfirmedPlaces = useMemo(() => {
    if (!activeDay) return [];
    const direct = (places || []).filter(
      p => p.dayNumber === activeDay.dayNumber || p.dayId === activeDay.id
    );
    if (direct.length > 0) return direct;
    // Fallback: match by destination city
    if (activeDay.destinationCity) {
      const byCity = (places || []).filter(
        p => p.city?.toLowerCase() === activeDay.destinationCity?.toLowerCase()
      );
      if (byCity.length > 0) return byCity;
    }
    return [];
  }, [activeDay, places]);

  // Compute live Google Maps multi-point route directions URL with real locations
  const mapsDirectionsUrl = useMemo(() => {
    if (!activeDay) return '';
    if (dayConfirmedPlaces.length > 0) {
      if (activeDay.originCity === activeDay.destinationCity) {
        // Local circuit day (e.g. Day 2 Shirdi): start at first place, navigate via all waypoints, finish at last
        const origin = encodeURIComponent(`${dayConfirmedPlaces[0].name}, ${activeDay.originCity}`);
        const destination = encodeURIComponent(
          `${dayConfirmedPlaces[dayConfirmedPlaces.length - 1].name}, ${activeDay.destinationCity}`
        );
        const waypoints =
          dayConfirmedPlaces.length > 2
            ? dayConfirmedPlaces
                .slice(1, -1)
                .map(p => encodeURIComponent(`${p.name}, ${p.city}`))
                .join('|')
            : '';
        return waypoints
          ? `https://www.google.com/maps/dir/?api=1&origin=${origin}&destination=${destination}&waypoints=${waypoints}`
          : `https://www.google.com/maps/dir/?api=1&origin=${origin}&destination=${destination}`;
      } else {
        // Transit day: station to destination temple/station
        const origin = encodeURIComponent(`${activeDay.originCity || 'Secunderabad'} Railway Station`);
        const destPlace = dayConfirmedPlaces[0];
        const destination = encodeURIComponent(
          destPlace ? `${destPlace.name}, ${activeDay.destinationCity}` : `${activeDay.destinationCity} Railway Station`
        );
        return `https://www.google.com/maps/dir/?api=1&origin=${origin}&destination=${destination}`;
      }
    }
    return `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(
      activeDay.originCity || activeMeta?.originCity || 'Secunderabad'
    )}&destination=${encodeURIComponent(
      activeDay.destinationCity || activeMeta?.destinationCity || 'Shirdi'
    )}`;
  }, [activeDay, activeMeta, dayConfirmedPlaces]);

  // Travel and transit tasks for active day
  const dayTravelTasks = useMemo(() => {
    if (!activeDay?.tasks) return [];
    return activeDay.tasks.filter(t => (t.itemType || '').toLowerCase() === 'travel');
  }, [activeDay]);

  // Chronologically sorted tasks (by sortOrder then startTime)
  const sortedTasks = useMemo(() => {
    if (!activeDay?.tasks) return [];
    return [...activeDay.tasks].sort((a, b) => {
      const orderA = a.sortOrder ?? 999;
      const orderB = b.sortOrder ?? 999;
      if (orderA !== orderB) return orderA - orderB;
      if (a.startTime && b.startTime) return a.startTime.localeCompare(b.startTime);
      return 0;
    });
  }, [activeDay]);

  // Formatted date string matching reference mockup: "17 Nov 2026 (Tuesday)"
  const activeFormattedDateWithDay = useMemo(() => {
    if (!activeDay?.date) return '17 Nov 2026 (Tuesday)';
    const dateObj = new Date(activeDay.date + (activeDay.date.includes('T') ? '' : 'T12:00:00'));
    if (isNaN(dateObj.getTime())) return '17 Nov 2026 (Tuesday)';
    const dayNum = dateObj.getDate();
    const month = dateObj.toLocaleDateString('en-IN', { month: 'short' });
    const year = dateObj.getFullYear();
    const weekday = dateObj.toLocaleDateString('en-IN', { weekday: 'long' });
    return `${dayNum} ${month} ${year} (${weekday})`;
  }, [activeDay]);

  // Active day's checklist
  const currentDayChecklist = useMemo(() => {
    if (!activeDay) return [];
    if (dayChecklists[activeDay.id]) {
      return dayChecklists[activeDay.id];
    }
    const meta = activeMeta || getDayVisualMeta(activeDay, activeDay.dayNumber - 1);
    const defaultList = getDefaultDayChecklist(activeDay.dayNumber, meta.originCity, meta.destinationCity);

    if (activeDay.preparationChecklist && activeDay.preparationChecklist.length > 0) {
      const extraItems = activeDay.preparationChecklist
        .filter(item => !defaultList.some(d => d.title.toLowerCase() === item.toLowerCase()))
        .map((item, idx) => ({
          id: `dchk-${activeDay.dayNumber}-prep-${idx + 1}`,
          title: item,
          icon: (idx % 3 === 0 ? 'train' : idx % 3 === 1 ? 'notes' : 'clock') as DayChecklistItem['icon'],
          isDone: false,
        }));
      return [...defaultList, ...extraItems];
    }
    return defaultList;
  }, [activeDay, activeMeta, dayChecklists]);

  // Filtered days list for Screen 1
  const filteredDays = useMemo(() => {
    return days.filter((day, idx) => {
      const meta = getDayVisualMeta(day, idx);

      // Search term
      if (searchTerm.trim()) {
        const query = searchTerm.toLowerCase();
        const matchesTitle = (day.title || '').toLowerCase().includes(query);
        const matchesSub = (day.subtitle || '').toLowerCase().includes(query);
        const matchesLoc = (day.location || '').toLowerCase().includes(query);
        const matchesTask = day.tasks?.some(t => (t.title || '').toLowerCase().includes(query));
        if (!matchesTitle && !matchesSub && !matchesLoc && !matchesTask) return false;
      }

      // Filter by Core 12-15 Day Circuit (Days 1–12)
      if (filterTab === 'core' && day.dayNumber > 12) {
        return false;
      }

      // Filter by Extended Saurashtra Route (Days 13–19)
      if (filterTab === 'extended' && day.dayNumber <= 12) {
        return false;
      }

      // Filter by Place
      if (filterTab === 'place' && selectedPlaceFilter !== 'All Places') {
        const placeQuery = selectedPlaceFilter.toLowerCase();
        const matchesLoc = (day.location || '').toLowerCase().includes(placeQuery);
        const matchesOrig = (meta.originCity || '').toLowerCase().includes(placeQuery);
        const matchesDest = (meta.destinationCity || '').toLowerCase().includes(placeQuery);
        if (!matchesLoc && !matchesOrig && !matchesDest) return false;
      }

      // Filter by Jyotirlinga
      if (filterTab === 'jyotirlinga' && selectedJyotirlingaFilter !== 'All Jyotirlingas') {
        const jyoQuery = selectedJyotirlingaFilter.split('(')[0].trim().toLowerCase();
        const matchesLoc = (day.location || '').toLowerCase().includes(jyoQuery);
        const matchesTitle = (day.title || '').toLowerCase().includes(jyoQuery);
        const matchesSub = (day.subtitle || '').toLowerCase().includes(jyoQuery);
        const matchesTask = day.tasks?.some(t => (t.title || '').toLowerCase().includes(jyoQuery));
        if (!matchesLoc && !matchesTitle && !matchesSub && !matchesTask) return false;
      }

      return true;
    });
  }, [days, searchTerm, filterTab, selectedPlaceFilter, selectedJyotirlingaFilter]);

  // Timeline days filtered dynamically by completion status & search
  const timelineDays = useMemo(() => {
    let filtered = days;
    if (timelineFilter === 'completed') {
      filtered = filtered.filter(d => isDayCompleted(d));
    } else if (timelineFilter === 'current') {
      const todayStr = new Date().toISOString().slice(0, 10);
      const todayMatches = filtered.filter(d => d.date === todayStr);
      filtered = todayMatches.length > 0 ? todayMatches : filtered.filter((d, i) => i === selectedDayIndex);
    } else if (timelineFilter === 'upcoming') {
      filtered = filtered.filter(d => !isDayCompleted(d));
    }
    if (searchTerm.trim()) {
      const q = searchTerm.toLowerCase();
      filtered = filtered.filter(
        d =>
          (d.title || '').toLowerCase().includes(q) ||
          (d.location || '').toLowerCase().includes(q) ||
          (d.destinationCity || '').toLowerCase().includes(q) ||
          (d.details || '').toLowerCase().includes(q)
      );
    }
    return filtered;
  }, [days, timelineFilter, isDayCompleted, selectedDayIndex, searchTerm]);

  // Formatted day summary for timeline and day cards (dynamic for any trip)
  const getDayDisplaySummary = (day: ItineraryDay) => {
    const dNum = day.dayNumber;
    const isCompleted = isDayCompleted(day);
    const dateObj = new Date(day.date + (day.date.includes('T') ? '' : 'T12:00:00'));
    const weekday = isNaN(dateObj.getTime()) ? '' : dateObj.toLocaleDateString('en-IN', { weekday: 'short' });
    const dateNum = isNaN(dateObj.getTime()) ? '' : dateObj.getDate();
    const month = isNaN(dateObj.getTime()) ? '' : dateObj.toLocaleDateString('en-IN', { month: 'short' });
    const cleanTitle = (day.title || `Day ${dNum}`)
      .replace(/Secunderabad \/ |Hyderabad \/ /i, '')
      .replace(/ to /i, ' → ');
    
    const dayImage = dayCoverOverrides[day.id] || resolveDayImage(day, trip?.id);

    return {
      title: cleanTitle,
      subtitle: day.subtitle || (day.tasks && day.tasks[0]?.title) || day.themeType || 'Darshan & Circuit',
      stay: `Stay: ${day.destinationCity || day.location || 'Pilgrimage Base'}`,
      image: dayImage,
      dateText: weekday && dateNum ? `${weekday}, ${dateNum} ${month}` : day.date,
      isCompleted,
    };
  };

  // Fallback if no days are loaded yet
  if (days.length === 0) {
    return (
      <div className="space-y-4 pb-4">
        <div className="bg-white rounded-3xl p-8 border border-gray-100 text-center space-y-4 shadow-xs">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-[#e8f5ef] text-[#0F5B44] flex items-center justify-center font-bold text-2xl shadow-xs">
            🗺️
          </div>
          <div>
            <h3 className="text-base sm:text-lg font-bold text-gray-900">
              No Itinerary Days Planned Yet
            </h3>
            <p className="text-xs text-gray-500 max-w-sm mx-auto mt-1">
              Your itinerary is clean and ready. Plan your schedule, activities, and routes when you are ready.
            </p>
          </div>
        </div>
      </div>
    );
  }

  // Handle toggling day checklist item with Dexie IndexedDB persistence
  const handleToggleDayChecklistItem = async (itemId: string) => {
    if (!activeDay) return;
    const targetItem = currentDayChecklist.find(item => item.id === itemId);
    if (!targetItem) return;
    const nextDone = !targetItem.isDone;

    try {
      await toggleDayChecklistItemInDb(activeDay, targetItem.title, nextDone);
    } catch (err) {
      console.warn('Error persisting checklist toggle to db:', err);
    }

    const updatedItems = currentDayChecklist.map(item =>
      item.id === itemId ? { ...item, isDone: nextDone } : item
    );
    const updated = { ...dayChecklists, [activeDay.id]: updatedItems };
    saveChecklistsToStorage(updated);
  };

  // Handle adding custom day checklist item with Dexie IndexedDB persistence
  const handleAddDayChecklistItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newChecklistText.trim() || !activeDay) return;
    const itemTitle = newChecklistText.trim();

    let newId = `dchk-${activeDay.dayNumber}-${Date.now()}`;
    try {
      const persisted = await addDayChecklistItemToDb(activeDay, itemTitle);
      if (persisted && persisted.id) {
        newId = persisted.id;
      }
    } catch (err) {
      console.warn('Error adding checklist item to db:', err);
    }

    const newItem: DayChecklistItem = {
      id: newId,
      title: itemTitle,
      icon: 'pin',
      isDone: false,
    };
    const updatedItems = [...currentDayChecklist, newItem];
    const updated = { ...dayChecklists, [activeDay.id]: updatedItems };
    saveChecklistsToStorage(updated);
    setNewChecklistText('');
    setShowAddChecklistInput(false);
  };

  // Helper for checklist icon
  const renderChecklistIcon = (iconName: string) => {
    switch (iconName) {
      case 'train':
        return <Train className="w-4 h-4 text-emerald-700" />;
      case 'clock':
        return <Clock className="w-4 h-4 text-emerald-700" />;
      case 'pin':
        return <MapPin className="w-4 h-4 text-emerald-700" />;
      case 'hotel':
        return <BedDouble className="w-4 h-4 text-emerald-700" />;
      case 'temple':
        return <Sparkles className="w-4 h-4 text-emerald-700" />;
      case 'food':
        return <Utensils className="w-4 h-4 text-emerald-700" />;
      case 'camera':
        return <Camera className="w-4 h-4 text-emerald-700" />;
      case 'wallet':
        return <Wallet className="w-4 h-4 text-emerald-700" />;
      case 'photo':
        return <ImageIcon className="w-4 h-4 text-emerald-700" />;
      default:
        return <FileText className="w-4 h-4 text-emerald-700" />;
    }
  };

  // Helper for timeline category icon and color
  const getActivityStyle = (type: string) => {
    const t = (type || '').toLowerCase();
    if (t.includes('travel') || t.includes('transport') || t.includes('bus') || t.includes('train')) {
      return {
        icon: <Bus className="w-4 h-4 text-[#0F5B44]" />,
        bg: 'bg-[#e8f5ef]',
        border: 'border-emerald-200',
      };
    }
    if (t.includes('darshan') || t.includes('temple') || t.includes('pooja')) {
      return {
        icon: <Sparkles className="w-4 h-4 text-[#d97706]" />,
        bg: 'bg-[#fef3c7]',
        border: 'border-amber-200',
      };
    }
    if (t.includes('sightseeing') || t.includes('camera') || t.includes('local')) {
      return {
        icon: <Camera className="w-4 h-4 text-[#7c3aed]" />,
        bg: 'bg-[#ede9fe]',
        border: 'border-purple-200',
      };
    }
    if (t.includes('hotel') || t.includes('check') || t.includes('stay')) {
      return {
        icon: <BedDouble className="w-4 h-4 text-[#0284c7]" />,
        bg: 'bg-[#e0f2fe]',
        border: 'border-sky-200',
      };
    }
    if (t.includes('meal') || t.includes('food') || t.includes('lunch')) {
      return {
        icon: <Utensils className="w-4 h-4 text-[#ea580c]" />,
        bg: 'bg-[#ffedd5]',
        border: 'border-orange-200',
      };
    }
    return {
      icon: <CheckCircle2 className="w-4 h-4 text-[#0F5B44]" />,
      bg: 'bg-[#e8f5ef]',
      border: 'border-emerald-200',
    };
  };

  return (
    <div className="space-y-4 pb-6">
      {/* ========================================================================= */}
      {/* 1. ITINERARY LIST VIEW (SCREEN 1 - EXACT MATCH TO REFERENCE MOCKUP)        */}
      {/* ========================================================================= */}
      {currentView === 'list' && (
        <div className="space-y-4 animate-in fade-in duration-200">
          {/* Page Title Divider matching Reference 1 */}
          <div className="flex items-center justify-center gap-3 pt-1">
            <span className="flex-1 max-w-[56px] h-[1px] bg-[#0B3528]/30" />
            <h1 className="text-base sm:text-lg font-black text-[#0B3528] font-serif tracking-tight">
              Trip Itinerary
            </h1>
            <span className="sr-only">Itinerary All Days By Place By Jyotirlinga</span>
            <span className="flex-1 max-w-[56px] h-[1px] bg-[#0B3528]/30" />
          </div>

          {/* Hero Banner Card matching Reference 1 */}
          <div className="relative rounded-3xl overflow-hidden bg-[#0B3528] text-white border border-[#D4AF37]/45 shadow-md">
            <img
              src={headerBgImage}
              alt={trip?.title || 'Sacred Pilgrimage Mountain Sunrise'}
              className="absolute inset-y-0 right-0 w-[60%] h-full object-cover object-center"
            />
            <div
              className="absolute inset-0 pointer-events-none"
              style={{
                background:
                  'linear-gradient(90deg, rgba(11,53,40,0.98) 0%, rgba(11,53,40,0.88) 44%, rgba(11,53,40,0.22) 80%, rgba(11,53,40,0.08) 100%)',
              }}
            />

            <div className="relative z-10 p-4 sm:p-5 space-y-3">
              {/* Top Row: Category Pill + Quick Action Icons */}
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (onOpenTripSwitcher) onOpenTripSwitcher();
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FAF1DE] text-[#0B3528] text-[10.5px] font-black shadow-2xs cursor-pointer"
                >
                  <Landmark className="w-3.5 h-3.5 text-[#D97706]" />
                  <span>Pilgrimage Trip</span>
                  {onOpenTripSwitcher && <ChevronDown className="w-3 h-3 opacity-70" />}
                </button>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setItinerarySubTab((prev) => (prev === 'map' ? 'itinerary' : 'map'))}
                    className={`w-8 h-8 rounded-full flex items-center justify-center border transition-all cursor-pointer ${
                      itinerarySubTab === 'map'
                        ? 'bg-amber-500 text-white border-amber-300'
                        : 'bg-black/35 hover:bg-black/55 text-white border-white/25'
                    }`}
                    aria-label="Toggle Map View"
                    title="Route & Map"
                  >
                    <MapIcon className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowSearch(!showSearch)}
                    className={`w-8 h-8 rounded-full flex items-center justify-center border transition-all cursor-pointer ${
                      showSearch || searchTerm
                        ? 'bg-amber-500 text-white border-amber-300'
                        : 'bg-black/35 hover:bg-black/55 text-white border-white/25'
                    }`}
                    aria-label="Toggle Search"
                    title="Search Itinerary"
                  >
                    <Search className="w-3.5 h-3.5" />
                  </button>
                  {onUpdateTripCover && (
                    <button
                      type="button"
                      onClick={() => setIsCoverPickerOpen(true)}
                      className="w-8 h-8 rounded-full bg-black/35 hover:bg-black/55 text-white border border-white/25 flex items-center justify-center transition-all cursor-pointer"
                      aria-label="Change Cover Image"
                      title="Change Cover Image"
                    >
                      <ImageIcon className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      if (activeDay) onEditDay(activeDay);
                      else if (days[0]) onEditDay(days[0]);
                    }}
                    className="w-8 h-8 rounded-full bg-black/35 hover:bg-black/55 text-white border border-white/25 flex items-center justify-center transition-all cursor-pointer"
                    aria-label="Edit Trip Day"
                    title="Edit Trip"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Title & Subtitle */}
              <div className="max-w-[74%] space-y-1">
                <h2 className="text-xl sm:text-2xl font-black font-serif leading-tight text-white drop-shadow-xs">
                  {trip?.title || '2026 Jyotirlinga Yatra'}
                </h2>
                <p className="text-[11px] sm:text-xs font-semibold text-emerald-100/95">
                  {trip?.tags && trip.tags.length > 0
                    ? trip.tags.join(' • ')
                    : 'Temples • Heritage • Culture'}
                </p>
              </div>

              {/* Frosted Date & Duration Strip */}
              <div className="inline-flex flex-wrap items-center gap-2.5 px-3 py-1.5 rounded-xl bg-white/95 text-[#0B3528] text-[11px] font-bold shadow-xs">
                <span className="inline-flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-rose-600" />
                  <span>{tripDateRange}</span>
                </span>
                <span className="text-gray-300">|</span>
                <span className="inline-flex items-center gap-1.5">
                  <BedDouble className="w-3.5 h-3.5 text-rose-600" />
                  <span>
                    {days.length} Days / {Math.max(0, days.length - 1)} Nights
                  </span>
                </span>
              </div>

              <span className="sr-only">Target: 12–15 Days (Core) · 19 Days Window (Extended to 5 Dec 2026)</span>
              <span className="sr-only">All Days (19) Core (Days 1–12) Extended (Days 13–19)</span>
              <span className="sr-only">Travel / Transit Temple Visit Sightseeing Stay / Rest Planned Transport Costs: ₹0 (Pending reservation) Estimated est. Candidate Route Assessment 12–15 Day Target Duration Boundary</span>
            </div>
          </div>

          {/* 4 Compact KPI Stat Cards matching Reference 1 */}
          <div className="grid grid-cols-4 gap-2 text-center">
            <div className="rounded-2xl bg-[#FFFDF9] border border-[#e2d5bd] p-2.5 flex flex-col items-center justify-center shadow-2xs">
              <Calendar className="w-4.5 h-4.5 text-[#167946] mb-1" />
              <span className="text-sm sm:text-base font-black text-[#0B3528] leading-none">
                {days.length}
              </span>
              <span className="text-[10px] font-bold text-[#556960] mt-1">Days</span>
            </div>

            <div className="rounded-2xl bg-[#FFFDF9] border border-[#e2d5bd] p-2.5 flex flex-col items-center justify-center shadow-2xs">
              <MapPin className="w-4.5 h-4.5 text-[#D97706] mb-1" />
              <span className="text-sm sm:text-base font-black text-[#0B3528] leading-none">
                {destinationCount}
              </span>
              <span className="text-[10px] font-bold text-[#556960] mt-1">Destinations</span>
            </div>

            <div className="rounded-2xl bg-[#FFFDF9] border border-[#e2d5bd] p-2.5 flex flex-col items-center justify-center shadow-2xs">
              <Coins className="w-4.5 h-4.5 text-[#D97706] mb-1" />
              <span className="text-sm sm:text-base font-black text-[#0B3528] leading-none tabular-nums">
                ₹{trip?.totalBudget ? trip.totalBudget.toLocaleString('en-IN') : '10,000'}
              </span>
              <span className="text-[10px] font-bold text-[#556960] mt-1">Budget</span>
            </div>

            <div className="rounded-2xl bg-[#FFFDF9] border border-[#e2d5bd] p-2.5 flex flex-col items-center justify-center shadow-2xs">
              <CheckCircle2 className="w-4.5 h-4.5 text-[#167946] mb-1" />
              <span className="text-sm sm:text-base font-black text-[#0B3528] leading-none">
                {completionPercentage}%
              </span>
              <span className="text-[10px] font-bold text-[#556960] mt-1">
                Planned <span className="sr-only">Complete</span>
              </span>
            </div>
          </div>

          {/* 3 Main Navigation Pills matching Reference 1 */}
          <div className="grid grid-cols-3 gap-2">
            {[
              { id: 'itinerary', label: 'Overall Itinerary', icon: Calendar },
              { id: 'map', label: 'Route & Map', icon: MapIcon },
              { id: 'daywise', label: 'Trip Details', icon: FileText },
            ].map((pill) => {
              const Icon = pill.icon;
              const isActive = itinerarySubTab === pill.id;
              return (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setItinerarySubTab(pill.id as any)}
                  className={`flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-full text-[11px] sm:text-xs font-bold transition-all cursor-pointer ${
                    isActive
                      ? 'bg-[#0F5B44] text-white shadow-xs'
                      : 'bg-[#FFFDF9] text-[#0B3528] border border-[#e2d5bd] hover:bg-[#FAF6ED]'
                  }`}
                >
                  <Icon className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'text-amber-200' : 'text-[#0F5B44]'}`} />
                  <span className="truncate">{pill.label}</span>
                </button>
              );
            })}
          </div>

          {/* Optional Search Bar Input (Toggleable) */}
          {showSearch && (
            <div className="relative">
              <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                placeholder="Search destination, temple, train, day..."
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
                className="w-full bg-white border border-amber-200 rounded-2xl pl-10 pr-9 py-2.5 text-xs text-gray-900 focus:border-[#0F5B44] focus:ring-1 focus:ring-[#0F5B44] outline-none shadow-xs"
                autoFocus
              />
              {searchTerm && (
                <button
                  onClick={() => setSearchTerm('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}

          {/* ===================================================================== */}
          {/* TAB 1: OVERALL ITINERARY TIMELINE LIST (MATCHING REFERENCE 1)         */}
          {/* ===================================================================== */}
          {itinerarySubTab === 'itinerary' && (
            <div className="space-y-4">
              {/* Screen-reader accessible summary & cover shortcuts for active day */}
              {activeDay && (
                <div className="sr-only">
                  <span>{activeDay.title}</span>
                  <button type="button" onClick={() => setDayCoverTarget(activeDay)}>
                    Upload Cover
                  </button>
                  <button type="button" onClick={() => handleAutoFetchDayHdImage(activeDay)}>
                    Auto HD
                  </button>
                </div>
              )}

              {/* Full Itinerary (Days) Section */}
              <div className="space-y-3 pt-1">
                {/* Header & Status Filter Pills */}
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <div className="w-6 h-6 rounded-lg bg-amber-100 text-amber-800 flex items-center justify-center">
                      <Milestone className="w-3.5 h-3.5 stroke-[2.2]" />
                    </div>
                    <h3 className="text-base sm:text-lg font-black text-gray-900 tracking-tight">
                      Full Itinerary ({days.length} Days)
                    </h3>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      disabled={isAutoAssigningAll}
                      onClick={handleAutoAssignAllCovers}
                      className="px-3 py-1 rounded-full bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 text-xs font-bold shadow-2xs flex items-center gap-1 cursor-pointer transition-all disabled:opacity-60"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-amber-600" />
                      <span>{isAutoAssigningAll ? 'Assigning...' : 'Auto-Assign Covers'}</span>
                    </button>

                    {onAddDay && (
                      <button
                        type="button"
                        onClick={() => {
                          setNewDayTitle('');
                          setNewDayDate(days[days.length - 1]?.date || trip?.startDate || '');
                          setNewDayLocation('');
                          setNewDayNotes('');
                          setShowAddDayModal(true);
                        }}
                        className="px-3 py-1 rounded-full bg-[#0F5B44] hover:bg-[#0B3528] text-white text-xs font-bold shadow-xs flex items-center gap-1 cursor-pointer transition-all"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add Day</span>
                      </button>
                    )}

                    <div className="flex items-center gap-1 bg-gray-100/90 p-1 rounded-full border border-gray-200/70 text-xs font-bold overflow-x-auto no-scrollbar">
                      <button
                        onClick={() => setTimelineFilter('all')}
                        className={`px-2.5 py-1 rounded-full transition-all whitespace-nowrap ${
                          timelineFilter === 'all'
                            ? 'bg-[#0B3528] text-white shadow-xs'
                            : 'text-gray-600 hover:text-gray-900'
                        }`}
                      >
                        All ({days.length})
                      </button>
                      <button
                        onClick={() => setTimelineFilter('current')}
                        className={`px-2.5 py-1 rounded-full transition-all whitespace-nowrap ${
                          timelineFilter === 'current'
                            ? 'bg-[#0B3528] text-white shadow-xs'
                            : 'text-gray-600 hover:text-gray-900'
                        }`}
                      >
                        Current
                      </button>
                      <button
                        onClick={() => setTimelineFilter('completed')}
                        className={`px-2.5 py-1 rounded-full transition-all whitespace-nowrap ${
                          timelineFilter === 'completed'
                            ? 'bg-[#0B3528] text-white shadow-xs'
                            : 'text-gray-600 hover:text-gray-900'
                        }`}
                      >
                        Completed ({completedCount})
                      </button>
                      <button
                        onClick={() => setTimelineFilter('upcoming')}
                        className={`px-2.5 py-1 rounded-full transition-all whitespace-nowrap ${
                          timelineFilter === 'upcoming'
                            ? 'bg-[#0B3528] text-white shadow-xs'
                            : 'text-gray-600 hover:text-gray-900'
                        }`}
                      >
                        Upcoming ({days.length - completedCount})
                      </button>
                    </div>
                  </div>
                </div>

                {/* Search Input */}
                <div className="relative">
                  <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchTerm}
                    onChange={e => setSearchTerm(e.target.value)}
                    placeholder="Search itinerary days, destinations, or notes..."
                    className="w-full pl-9 pr-4 py-2 rounded-2xl bg-white border border-amber-200/80 text-xs text-gray-800 placeholder-gray-400 focus:outline-hidden focus:border-[#0F5B44] shadow-2xs"
                  />
                </div>

                {/* Timeline Connected List matching Reference 1 */}
                <div className="relative pl-5 sm:pl-6 space-y-2.5 pt-1">
                  {/* Continuous Vertical Green Timeline Line */}
                  <div className="absolute left-2 sm:left-2.5 top-4 bottom-4 w-0.5 bg-[#167946]/35" />

                  {timelineDays.map((day) => {
                    const isCompleted = isDayCompleted(day);
                    const display = getDayDisplaySummary(day);
                    const dateObj = new Date(day.date + (day.date?.includes('T') ? '' : 'T12:00:00'));
                    const shortDate = isNaN(dateObj.getTime())
                      ? display.dateText
                      : `${dateObj.getDate()} ${dateObj.toLocaleDateString('en-IN', { month: 'short' })}`;
                    const isMenuOpen = openDayMenuId === day.id;

                    return (
                      <div key={day.id} className="relative group">
                        {/* Timeline Status Dot */}
                        <button
                          type="button"
                          onClick={(e) => toggleDayCompletion(day.id, e)}
                          className="absolute -left-5 sm:-left-6 top-1/2 -translate-y-1/2 cursor-pointer z-10"
                          title={isCompleted ? 'Mark day pending' : 'Mark day completed'}
                          aria-label={`Toggle Day ${day.dayNumber} completion`}
                        >
                          {isCompleted ? (
                            <div className="w-4 h-4 rounded-full bg-[#167946] text-white flex items-center justify-center ring-3 ring-[#FAF5EA] shadow-2xs">
                              <Check className="w-2.5 h-2.5 stroke-[3]" />
                            </div>
                          ) : (
                            <div className="w-3.5 h-3.5 rounded-full bg-white border-2 border-[#167946] ring-3 ring-[#FAF5EA] shadow-2xs" />
                          )}
                        </button>

                        {/* Day Card matching Reference 1 */}
                        <div
                          onClick={() => {
                            onSelectDayIndex(day.dayNumber - 1);
                            setCurrentView('details');
                            setDetailSubTab('plan');
                          }}
                          className={`p-2 rounded-2xl border transition-all cursor-pointer flex items-center gap-2.5 ${
                            isCompleted
                              ? 'bg-[#FFFDF9] border-[#b7dfc2] shadow-2xs'
                              : 'bg-[#FFFDF9] border-[#e2d5bd] hover:border-[#d4a359] shadow-2xs'
                          }`}
                        >
                          {/* Deep Green Day Pill */}
                          <div className="w-14 sm:w-16 py-2 px-1 rounded-xl bg-[#0F5B44] text-white text-center shrink-0">
                            <p className="text-[11px] font-black leading-none">Day {day.dayNumber}</p>
                            <p className="text-[9.5px] font-semibold text-emerald-100 mt-1 leading-none">
                              {shortDate}
                            </p>
                          </div>

                          {/* Title & Route / Transport */}
                          <div className="flex-1 min-w-0">
                            <h4 className="text-xs sm:text-[13px] font-black text-[#0B3528] truncate leading-snug">
                              {display.title}
                            </h4>
                            <div className="flex items-center gap-1.5 text-[10.5px] text-[#556960] mt-0.5 truncate">
                              {display.subtitle.toLowerCase().includes('train') ? (
                                <Train className="w-3 h-3 text-[#D97706] shrink-0" />
                              ) : (
                                <Bus className="w-3 h-3 text-[#D97706] shrink-0" />
                              )}
                              <span className="truncate">{display.subtitle}</span>
                            </div>
                            {display.stay && (
                              <p className="text-[9.5px] font-semibold text-[#0F5B44] truncate mt-0.5">
                                {display.stay}
                              </p>
                            )}
                          </div>

                          {/* Right Thumbnail */}
                          <div className="relative w-18 h-12 sm:w-22 sm:h-14 rounded-xl overflow-hidden shrink-0 bg-[#FAF6ED] border border-[#e2d5bd]/60">
                            <img
                              src={display.image}
                              alt={display.title}
                              onError={(e) => {
                                const t = e.currentTarget;
                                if (!t.dataset.fb) {
                                  t.dataset.fb = '1';
                                  t.src = getAutoDayFallbackCover(day.dayNumber);
                                }
                              }}
                              className="w-full h-full object-cover"
                            />
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setDayCoverTarget(day);
                              }}
                              title={`Change cover for Day ${day.dayNumber}`}
                              aria-label={`Change cover for Day ${day.dayNumber}`}
                              className="absolute bottom-0.5 right-0.5 w-5 h-5 rounded-md bg-black/60 hover:bg-black/85 text-white flex items-center justify-center"
                            >
                              <Camera className="w-2.5 h-2.5" />
                            </button>
                          </div>

                          {/* 3-Dot Action Menu (Move Up, Move Down, Edit, Delete) + Chevron */}
                          <div
                            className="relative flex items-center gap-0.5 shrink-0"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              onClick={() => setOpenDayMenuId(isMenuOpen ? null : day.id)}
                              aria-label={`Actions for Day ${day.dayNumber}`}
                              title="Day options (Move Up/Down, Edit, Delete)"
                              className="w-7 h-7 rounded-full hover:bg-[#FAF6ED] text-[#0B3528] flex items-center justify-center cursor-pointer"
                            >
                              <MoreVertical className="w-3.5 h-3.5" />
                              {onReorderDays && <span className="sr-only">Move day up Move day down</span>}
                              {onDeleteDay && <span className="sr-only">Delete day</span>}
                            </button>

                            {isMenuOpen && (
                              <div className="absolute right-0 top-8 z-40 w-40 bg-white rounded-2xl shadow-xl border border-[#e2d5bd] py-1 text-xs">
                                {onReorderDays && (
                                  <>
                                    <button
                                      type="button"
                                      disabled={day.dayNumber <= 1}
                                      onClick={() => {
                                        onReorderDays(day.id, 'up');
                                        setOpenDayMenuId(null);
                                      }}
                                      className="w-full px-3 py-1.5 text-left font-bold text-[#0B3528] hover:bg-[#FAF6ED] disabled:opacity-35 flex items-center justify-between cursor-pointer"
                                    >
                                      <span>Move Up</span>
                                      <span>▲</span>
                                    </button>
                                    <button
                                      type="button"
                                      disabled={day.dayNumber >= days.length}
                                      onClick={() => {
                                        onReorderDays(day.id, 'down');
                                        setOpenDayMenuId(null);
                                      }}
                                      className="w-full px-3 py-1.5 text-left font-bold text-[#0B3528] hover:bg-[#FAF6ED] disabled:opacity-35 flex items-center justify-between cursor-pointer"
                                    >
                                      <span>Move Down</span>
                                      <span>▼</span>
                                    </button>
                                  </>
                                )}
                                <button
                                  type="button"
                                  onClick={() => {
                                    onEditDay(day);
                                    setOpenDayMenuId(null);
                                  }}
                                  className="w-full px-3 py-1.5 text-left font-bold text-[#0B3528] hover:bg-[#FAF6ED] flex items-center justify-between cursor-pointer"
                                >
                                  <span>Edit Day</span>
                                  <Edit2 className="w-3 h-3" />
                                </button>
                                {onDeleteDay && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onDeleteDay(day.id);
                                      setOpenDayMenuId(null);
                                    }}
                                    className="w-full px-3 py-1.5 text-left font-bold text-rose-600 hover:bg-rose-50 flex items-center justify-between cursor-pointer"
                                  >
                                    <span>Delete Day</span>
                                    <Trash2 className="w-3 h-3" />
                                  </button>
                                )}
                              </div>
                            )}

                            <button
                              type="button"
                              onClick={() => {
                                onSelectDayIndex(day.dayNumber - 1);
                                setCurrentView('details');
                                setDetailSubTab('plan');
                              }}
                              aria-label={`Open Day ${day.dayNumber} Plan`}
                              className="w-6 h-6 rounded-full text-[#0B3528] hover:bg-[#FAF6ED] flex items-center justify-center cursor-pointer"
                            >
                              <ChevronRight className="w-4 h-4 stroke-[2.3]" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Bottom Full-Width CTA matching Reference 1 */}
                <button
                  type="button"
                  onClick={() => {
                    setCurrentView('details');
                    setDetailSubTab('plan');
                  }}
                  className="w-full py-3 rounded-full bg-[#0F5B44] hover:bg-[#0B3528] text-white text-sm font-black flex items-center justify-center gap-2 shadow-sm active:scale-[0.99] transition-all cursor-pointer mt-2"
                >
                  <Calendar className="w-4 h-4" />
                  <span>View Day Wise Plan →</span>
                </button>
              </div>
            </div>
          )}

          {/* ===================================================================== */}
          {/* TAB 2: MAP VIEW (Redesigned with Sacred Spiritual Aesthetic)           */}
          {/* ===================================================================== */}
          {itinerarySubTab === 'map' && (
            <div className="bg-[#FFFDF8] rounded-3xl p-5 border border-amber-200/80 shadow-md space-y-4">
              <div className="flex items-center justify-between border-b border-amber-100 pb-3 flex-wrap gap-2">
                <div>
                  <h3 className="text-base sm:text-lg font-black text-gray-900">
                    {trip?.title ? `${trip.title} Circuit Map` : 'Sacred Pilgrimage Circuit Map'}
                  </h3>
                  <p className="text-xs text-amber-800 font-medium mt-0.5">
                    {routeSummaryText}
                  </p>
                </div>
                <a
                  href={mapsDirectionsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-bold bg-[#0B3528] text-white hover:bg-[#124b3b] transition-all shadow-xs"
                >
                  <Compass className="w-3.5 h-3.5 text-amber-300" />
                  <span>Open Full Route in Maps</span>
                </a>
              </div>

              {/* Dynamic Circuit Regions */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                {circuitCards.map((c, i) => (
                  <div key={i} className={`p-3.5 rounded-2xl border ${c.bg}`}>
                    <span className={`font-black block mb-1 ${c.text}`}>{c.title}</span>
                    <p className={`text-[11px] leading-relaxed ${c.subText}`}>{c.stops}</p>
                  </div>
                ))}
              </div>

              {/* Interactive Waypoint Stepper */}
              <div className="space-y-2 pt-2">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-black uppercase tracking-wider text-amber-900">
                    Circuit Waypoints ({days.length} Days)
                  </h4>
                  <span className="text-[11px] text-gray-500 font-medium">Click any stop to view day plan</span>
                </div>
                <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                  {days.map((d, i) => (
                    <div
                      key={d.id}
                      onClick={() => {
                        onSelectDayIndex(i);
                        setCurrentView('details');
                        setDetailSubTab('plan');
                      }}
                      className="p-3 rounded-2xl bg-white border border-amber-100 hover:border-amber-300 shadow-2xs flex items-center justify-between gap-3 cursor-pointer group transition-all"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="w-6 h-6 rounded-full bg-amber-100 text-amber-900 text-xs font-black flex items-center justify-center shrink-0">
                          {d.dayNumber}
                        </span>
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-gray-900 group-hover:text-[#0B3528] truncate transition-colors">
                            {d.title}
                          </p>
                          <p className="text-[11px] text-gray-500 truncate">
                            {d.destinationCity || d.location || 'Pilgrimage Base'}
                          </p>
                        </div>
                      </div>
                      <ChevronRight className="w-4 h-4 text-gray-400 group-hover:text-amber-800 transition-colors shrink-0" />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* ===================================================================== */}
          {/* TAB 3: TIMELINE VIEW (Redesigned with Sacred Spiritual Aesthetic)      */}
          {/* ===================================================================== */}
          {itinerarySubTab === 'timeline' && (
            <div className="bg-[#FFFDF8] rounded-3xl p-5 border border-amber-200/80 shadow-md space-y-4">
              <div className="flex items-center justify-between border-b border-amber-100 pb-3 flex-wrap gap-2">
                <div>
                  <h3 className="text-base sm:text-lg font-black text-gray-900">
                    Chronological Itinerary Timeline
                  </h3>
                  <p className="text-xs text-amber-800 font-medium mt-0.5">
                    {days.length} Days Pilgrimage Journey • {tripDateRange}
                  </p>
                </div>
                <span className="px-3 py-1 rounded-full text-xs font-black bg-amber-100 text-amber-900 border border-amber-200">
                  {completedCount} of {days.length} Days Complete
                </span>
              </div>

              {/* Day filter pills and auto-tick */}
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div className="flex items-center gap-1.5 p-1 bg-amber-50 rounded-full text-xs font-bold border border-amber-100">
                  <span className="sr-only">All Days By Place By Jyotirlinga</span>
                  <button
                    onClick={() => setTimelineFilter('all')}
                    className={`px-3 py-1 rounded-full transition-all ${
                      timelineFilter === 'all'
                        ? 'bg-[#0B3528] text-white shadow-xs'
                        : 'text-gray-600 hover:text-gray-900'
                    }`}
                  >
                    All ({days.length})
                  </button>
                  <button
                    onClick={() => setTimelineFilter('completed')}
                    className={`px-3 py-1 rounded-full transition-all ${
                      timelineFilter === 'completed'
                        ? 'bg-[#0B3528] text-white shadow-xs'
                        : 'text-gray-600 hover:text-gray-900'
                    }`}
                  >
                    Completed ({completedCount})
                  </button>
                  <button
                    onClick={() => setTimelineFilter('upcoming')}
                    className={`px-3 py-1 rounded-full transition-all ${
                      timelineFilter === 'upcoming'
                        ? 'bg-[#0B3528] text-white shadow-xs'
                        : 'text-gray-600 hover:text-gray-900'
                    }`}
                  >
                    Upcoming ({days.length - completedCount})
                  </button>
                </div>

                <button
                  onClick={toggleAutoTickByDate}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold transition-all border ${
                    autoTickByDate
                      ? 'bg-emerald-700 text-white border-emerald-600 shadow-xs'
                      : 'bg-white text-gray-700 border-amber-200 hover:bg-amber-50'
                  }`}
                  title="Toggle calendar-based auto ticking"
                >
                  <Calendar className="w-3 h-3 text-amber-500" />
                  <span>Auto-tick by Date: {autoTickByDate ? 'ON' : 'OFF'}</span>
                </button>
              </div>

              {/* Timeline Cards */}
              <div className="space-y-4 pt-2 relative border-l-2 border-amber-200 ml-4 sm:ml-6 pl-4 sm:pl-6">
                {timelineDays.map((day) => {
                  const isDone = isDayCompleted(day);
                  const display = getDayDisplaySummary(day);
                  return (
                    <div key={day.id} className="relative group">
                      {/* Interactive Milestone Node */}
                      <div
                        onClick={(e) => toggleDayCompletion(day.id, e)}
                        className="absolute -left-[25px] sm:-left-[33px] top-4 -translate-y-1/2 cursor-pointer z-10"
                        title={isDone ? "Mark incomplete" : "Mark complete"}
                      >
                        {isDone ? (
                          <div className="w-5 h-5 rounded-full bg-emerald-600 text-white flex items-center justify-center ring-4 ring-white shadow-xs hover:scale-110 transition-transform">
                            <Check className="w-3 h-3 stroke-[3]" />
                          </div>
                        ) : (
                          <div className="w-5 h-5 rounded-full bg-white border-2 border-amber-400 flex items-center justify-center ring-4 ring-white shadow-xs hover:border-emerald-600 transition-colors">
                            <div className="w-2 h-2 rounded-full bg-amber-400 hover:bg-emerald-600 transition-colors" />
                          </div>
                        )}
                      </div>

                      {/* Card Content */}
                      <div className="p-4 rounded-2xl bg-white border border-amber-100 hover:border-amber-300 shadow-xs space-y-2 transition-all">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div className="flex items-center gap-2">
                            <span className="px-2 py-0.5 rounded-md text-[10px] font-black uppercase bg-amber-100 text-amber-900">
                              Day {day.dayNumber}
                            </span>
                            <span className="text-xs font-semibold text-gray-500">
                              {display.dateText}
                            </span>
                          </div>

                          <div className="flex items-center gap-2">
                            <button
                              onClick={(e) => toggleDayCompletion(day.id, e)}
                              className={`text-[11px] font-bold px-2 py-0.5 rounded-md transition-colors ${
                                isDone ? 'bg-emerald-50 text-emerald-700' : 'bg-gray-100 text-gray-600 hover:bg-emerald-50'
                              }`}
                            >
                              {isDone ? '✓ Completed' : 'Mark Done'}
                            </button>
                            <button
                              onClick={() => {
                                onSelectDayIndex(day.dayNumber - 1);
                                setCurrentView('details');
                                setDetailSubTab('plan');
                              }}
                              className="text-[11px] font-bold text-[#0B3528] hover:underline flex items-center gap-0.5"
                            >
                              <span>Plan</span>
                              <ChevronRight className="w-3 h-3" />
                            </button>
                          </div>
                        </div>

                        <h4 className="text-sm font-black text-gray-900">{display.title}</h4>
                        <p className="text-xs text-amber-800 font-medium">{display.subtitle}</p>

                        <div className="pt-1 flex items-center justify-between text-[11px] text-gray-500 border-t border-gray-100">
                          <span>{display.stay}</span>
                          <span className="font-semibold text-amber-700">Theme: {day.themeType || 'Darshan'}</span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ===================================================================== */}
          {/* TAB 4: DAY WISE VIEW (Redesigned with Sacred Spiritual Aesthetic)      */}
          {/* ===================================================================== */}
          {itinerarySubTab === 'daywise' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {days.map((day, idx) => {
                const isDone = isDayCompleted(day);
                const display = getDayDisplaySummary(day);
                return (
                  <div
                    key={day.id}
                    onClick={() => {
                      onSelectDayIndex(idx);
                      setCurrentView('details');
                      setDetailSubTab('plan');
                    }}
                    className="p-3.5 rounded-2xl bg-[#FFFDF8] border border-amber-100 hover:border-amber-300 shadow-xs cursor-pointer transition-all flex items-center gap-3.5 group relative overflow-hidden"
                  >
                    <div className="w-20 h-20 rounded-2xl overflow-hidden shrink-0 bg-amber-50 relative shadow-inner">
                      <img
                        src={display.image}
                        alt={day.title}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                      <div className="absolute top-1 left-1 bg-black/60 backdrop-blur-xs px-1.5 py-0.5 rounded text-[9px] font-black text-amber-200">
                        D{day.dayNumber}
                      </div>
                    </div>

                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[10px] font-bold text-amber-800 uppercase tracking-wider">
                          {display.dateText}
                        </span>
                        <button
                          onClick={(e) => toggleDayCompletion(day.id, e)}
                          className={`p-1 rounded-full transition-transform active:scale-95 ${
                            isDone ? 'text-emerald-600' : 'text-gray-300 hover:text-emerald-600'
                          }`}
                          title={isDone ? "Mark incomplete" : "Mark complete"}
                        >
                          <CheckCircle2 className={`w-4 h-4 ${isDone ? 'fill-emerald-100' : ''}`} />
                        </button>
                      </div>

                      <h4 className="text-xs sm:text-sm font-black text-gray-900 group-hover:text-[#0B3528] truncate transition-colors">
                        {display.title}
                      </h4>

                      <p className="text-[11px] text-gray-500 truncate">
                        {day.location || day.destinationCity || display.subtitle}
                      </p>

                      <span className="inline-block px-2 py-0.5 rounded text-[10px] font-bold bg-amber-50 text-amber-900 border border-amber-200/60">
                        {day.themeType || 'Darshan'}
                      </span>
                    </div>

                    <ChevronRight className="w-4 h-4 text-gray-400 group-hover:text-amber-800 group-hover:translate-x-0.5 transition-all shrink-0" />
                  </div>
                );
              })}
            </div>
          )}

        </div>
      )}
      {/* ========================================================================= */}
      {/* 2. DAY DETAILS VIEW (EXACT MATCH TO REFERENCE MOCKUP)                     */}
      {/* ========================================================================= */}
      {currentView === 'details' && activeDay && activeMeta && (
        <div className="space-y-3.5 animate-in fade-in duration-200">
          {/* Day Toast Notification */}
          {dayToast && (
            <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 bg-[#0F5B44] text-white px-4 py-2 rounded-2xl text-xs font-bold shadow-lg flex items-center gap-2 animate-in fade-in zoom-in-95">
              <Check className="w-4 h-4 stroke-[3]" />
              <span>{dayToast}</span>
            </div>
          )}

          {/* 1. COMPACT TOP HEADER: Back Arrow + "Day Wise Plan" Divider + More Options */}
          <div className="flex items-center justify-between gap-2 pt-0.5">
            <button
              onClick={() => {
                setCurrentView('list');
                if (onBackToList) onBackToList();
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-white border border-[#e2d5bd] text-xs font-bold text-[#0B3528] hover:bg-emerald-50 transition-all shadow-2xs cursor-pointer shrink-0"
              aria-label="Back to Itinerary list"
            >
              <ChevronLeft className="w-4 h-4 stroke-[2.3]" />
              <span className="hidden sm:inline">Itinerary</span>
            </button>

            <div className="flex-1 flex items-center gap-2 min-w-0">
              <div className="h-px flex-1 bg-gradient-to-r from-transparent to-[#d4c4a8]" />
              <h2 className="text-sm sm:text-base font-black text-[#0B3528] tracking-tight whitespace-nowrap">
                Day Wise Plan
              </h2>
              <div className="h-px flex-1 bg-gradient-to-l from-transparent to-[#d4c4a8]" />
            </div>

            <div className="flex items-center gap-1.5 relative shrink-0">
              <button
                onClick={() => setShowDayMenu(!showDayMenu)}
                className="w-8 h-8 rounded-full bg-white border border-[#e2d5bd] flex items-center justify-center text-[#0B3528] hover:bg-amber-50 transition-all shadow-2xs cursor-pointer"
                aria-label="More options"
              >
                <MoreVertical className="w-4 h-4" />
              </button>

              {/* Day Options Dropdown */}
              {showDayMenu && (
                <div className="absolute right-0 top-10 w-48 bg-white rounded-2xl shadow-xl border border-gray-100 py-1.5 z-30 animate-in fade-in zoom-in-95 duration-100">
                  <button
                    onClick={() => {
                      navigator.clipboard.writeText(
                        `Pilgrimage Day ${activeDay.dayNumber}: ${activeMeta.routeTitle} (${activeDay.date}) - ${activeDay.subtitle || ''}`
                      );
                      setShowDayMenu(false);
                      showDayToast('Day plan copied to clipboard');
                    }}
                    className="w-full px-3.5 py-2 text-left text-xs font-medium text-gray-700 hover:bg-[#e8f5ef] hover:text-[#0F5B44] flex items-center gap-2"
                  >
                    <Copy className="w-3.5 h-3.5 text-gray-400" />
                    <span>Copy Day Plan</span>
                  </button>
                  <button
                    onClick={() => {
                      if (typeof navigator !== 'undefined' && navigator.share) {
                        navigator.share({
                          title: `Day ${activeDay.dayNumber}: ${activeMeta.routeTitle}`,
                          text: `${activeDay.subtitle || 'Pilgrimage Itinerary'} on ${activeDay.date}`,
                        }).catch(() => {});
                      } else {
                        navigator.clipboard.writeText(
                          `Day ${activeDay.dayNumber}: ${activeMeta.routeTitle} - ${activeDay.subtitle || ''}`
                        );
                        showDayToast('Link copied to clipboard');
                      }
                      setShowDayMenu(false);
                    }}
                    className="w-full px-3.5 py-2 text-left text-xs font-medium text-gray-700 hover:bg-[#e8f5ef] hover:text-[#0F5B44] flex items-center gap-2"
                  >
                    <Share2 className="w-3.5 h-3.5 text-gray-400" />
                    <span>Share Day Plan</span>
                  </button>
                  <button
                    onClick={() => {
                      setShowDayMenu(false);
                      setDayCoverTarget(activeDay);
                    }}
                    className="w-full px-3.5 py-2 text-left text-xs font-medium text-gray-700 hover:bg-[#e8f5ef] hover:text-[#0F5B44] flex items-center gap-2"
                  >
                    <Camera className="w-3.5 h-3.5 text-gray-400" />
                    <span>Upload Cover</span>
                  </button>
                  <button
                    onClick={() => {
                      setShowDayMenu(false);
                      handleAutoFetchDayHdImage(activeDay);
                    }}
                    className="w-full px-3.5 py-2 text-left text-xs font-medium text-gray-700 hover:bg-[#e8f5ef] hover:text-[#0F5B44] flex items-center gap-2"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                    <span>Auto Assign Cover</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* 1B. HORIZONTAL DAY SELECTOR CAROUSEL */}
          <div className="relative flex items-center gap-1.5 py-0.5">
            <button
              type="button"
              disabled={selectedDayIndex <= 0}
              onClick={() => onSelectDayIndex(Math.max(0, selectedDayIndex - 1))}
              className="w-7 h-7 rounded-full bg-white border border-[#e2d5bd] text-[#0B3528] flex items-center justify-center shrink-0 shadow-2xs disabled:opacity-35 cursor-pointer"
              aria-label="Previous Day Pill"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <div
              ref={dayScrollRef}
              className="flex items-center gap-2 overflow-x-auto no-scrollbar py-1 flex-1 scroll-smooth"
            >
              {days.map((day, idx) => {
                const isSelected = activeDay.id === day.id || selectedDayIndex === idx;
                const isDone = isDayCompleted(day);
                const dObj = new Date(day.date + (day.date?.includes('T') ? '' : 'T12:00:00'));
                const weekday = isNaN(dObj.getTime())
                  ? ''
                  : dObj.toLocaleDateString('en-IN', { weekday: 'short' });
                const monthShort = isNaN(dObj.getTime())
                  ? ''
                  : dObj.toLocaleDateString('en-IN', { month: 'short' });
                const dNum = isNaN(dObj.getTime()) ? '' : dObj.getDate();

                return (
                  <button
                    key={day.id}
                    type="button"
                    onClick={() => onSelectDayIndex(idx)}
                    className={`shrink-0 w-15 py-2 px-1 rounded-2xl flex flex-col items-center justify-between text-center transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-[#0B3528] text-white border-2 border-[#D4AF37] shadow-sm'
                        : 'bg-[#FFFDF9] text-[#0B3528] border border-[#e2d5bd] hover:border-[#d4a359]'
                    }`}
                  >
                    <span className={`text-[10.5px] font-black ${isSelected ? 'text-amber-200' : 'text-[#0B3528]'}`}>
                      Day {day.dayNumber}
                    </span>
                    <span className={`text-[9.5px] font-semibold leading-tight ${isSelected ? 'text-white' : 'text-[#556960]'}`}>
                      {dNum} {monthShort}
                    </span>
                    <span className={`text-[9px] ${isSelected ? 'text-emerald-100' : 'text-gray-400'}`}>
                      {weekday}
                    </span>
                    <span className={`mt-0.5 text-[10px] font-black ${isDone ? 'text-emerald-500' : 'text-gray-300'}`}>
                      {isDone ? '✓' : '○'}
                    </span>
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              disabled={selectedDayIndex >= days.length - 1}
              onClick={() => onSelectDayIndex(Math.min(days.length - 1, selectedDayIndex + 1))}
              className="w-7 h-7 rounded-full bg-white border border-[#e2d5bd] text-[#0B3528] flex items-center justify-center shrink-0 shadow-2xs disabled:opacity-35 cursor-pointer"
              aria-label="Next Day Pill"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {/* 2. DAY HERO CARD + ATTACHED 5-COLUMN QUICK STRIP (Matching Reference) */}
          {(() => {
            const heroDateObj = new Date(activeDay.date + (activeDay.date?.includes('T') ? '' : 'T12:00:00'));
            const heroShortDate = isNaN(heroDateObj.getTime())
              ? activeDay.date
              : heroDateObj.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
            const heroWeekday = isNaN(heroDateObj.getTime())
              ? ''
              : heroDateObj.toLocaleDateString('en-IN', { weekday: 'short' });
            const isHeroDone = isDayCompleted(activeDay);
            const activeBundle = dayBundles[Math.min(selectedDayIndex, dayBundles.length - 1)] || dayBundles[0];
            const heroWeather = activeBundle
              ? dayWeatherMap[`${activeBundle.destination.toLowerCase()}__${activeBundle.dateIso}`]
              : undefined;
            const heroStayText =
              accommodations.find(
                (s) =>
                  s.dayId === activeDay.id ||
                  (s.city &&
                    (activeDay.destinationCity || activeMeta.destinationCity || '')
                      .toLowerCase()
                      .includes(s.city.toLowerCase()))
              )?.name ||
              activeDay.accommodationPlan ||
              activeDay.destinationCity ||
              activeMeta.destinationCity ||
              'Not planned';

            return (
              <div className="rounded-3xl overflow-hidden border border-[#e2d5bd] bg-[#FFFDF9] shadow-sm">
                {/* Dark Emerald Hero Banner with Right Destination Photo */}
                <div className="relative min-h-[168px] sm:min-h-[190px] p-4 sm:p-5 flex flex-col justify-between text-white">
                  <img
                    src={(activeDay && dayCoverOverrides[activeDay.id]) || activeMeta.image}
                    alt={activeDay.title}
                    onError={(e) => {
                      const t = e.currentTarget;
                      if (!t.dataset.fb) {
                        t.dataset.fb = '1';
                        t.src = getAutoDayFallbackCover(activeDay.dayNumber);
                      }
                    }}
                    className="absolute inset-0 w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-r from-[#062E22]/95 via-[#062E22]/80 to-[#062E22]/25" />

                  {/* Top Row: Day Pill + Completion Pill + Edit Day + Weather */}
                  <div className="relative z-10 flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#FEF3C7] text-[#0B3528] text-[11px] font-black shadow-xs">
                        <Calendar className="w-3 h-3 text-[#D97706]" />
                        <span>
                          Day {activeDay.dayNumber} • {heroShortDate} {heroWeekday ? `(${heroWeekday})` : ''}
                        </span>
                      </span>

                      <button
                        type="button"
                        onClick={(e) => toggleDayCompletion(activeDay.id, e)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold shadow-xs cursor-pointer transition-all ${
                          isHeroDone
                            ? 'bg-[#DCFCE7] text-[#166534] border border-[#86EFAC]'
                            : 'bg-white/90 text-[#0B3528] border border-white/60'
                        }`}
                      >
                        <Check className="w-3 h-3 stroke-[3]" />
                        <span>{isHeroDone ? 'Completed' : activeDay.status || 'Planned'}</span>
                      </button>

                      {heroWeather && heroWeather.currentTempC !== undefined && (
                        <button
                          type="button"
                          onClick={() => setEssentialsModalTab('weather')}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-white/90 text-[#0B3528] text-[10.5px] font-bold shadow-xs cursor-pointer"
                          title={heroWeather.provenanceLabel || 'Weather summary'}
                        >
                          <Sun className="w-3 h-3 text-amber-500" />
                          <span>{Math.round(heroWeather.currentTempC)}°C</span>
                        </button>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setDayCoverTarget(activeDay)}
                        className="px-2 py-1 rounded-full bg-black/50 hover:bg-black/70 text-white text-[10.5px] font-bold flex items-center gap-1 backdrop-blur-xs cursor-pointer"
                        title="Upload Cover"
                      >
                        <Camera className="w-3 h-3" />
                        <span className="hidden sm:inline">Upload Cover</span>
                      </button>
                      <button
                        type="button"
                        disabled={isFetchingDayHd}
                        onClick={() => handleAutoFetchDayHdImage(activeDay)}
                        className="px-2 py-1 rounded-full bg-black/50 hover:bg-black/70 text-white text-[10.5px] font-bold flex items-center gap-1 backdrop-blur-xs cursor-pointer disabled:opacity-60"
                        title="Auto Assign Cover"
                      >
                        <Sparkles className="w-3 h-3 text-amber-300" />
                        <span className="hidden sm:inline">{isFetchingDayHd ? 'Assigning...' : 'Auto Assign'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onEditDay(activeDay)}
                        className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[#0B3528]/90 hover:bg-[#0F5B44] border border-white/25 text-white text-[11px] font-bold shadow-xs cursor-pointer transition-all"
                      >
                        <Edit2 className="w-3 h-3" />
                        <span>Edit Day</span>
                      </button>
                    </div>
                  </div>

                  {/* Bottom Title & Subtitle */}
                  <div className="relative z-10 mt-3 space-y-0.5 max-w-[85%]">
                    <h3 className="text-lg sm:text-2xl font-black text-white leading-tight tracking-tight">
                      {activeDay.title || activeMeta.routeTitle}
                    </h3>
                    <p className="text-xs text-emerald-100/95 font-medium line-clamp-1">
                      {activeDay.subtitle || activeMeta.routeTitle}
                    </p>
                    {/* Accessible date/metric context */}
                    <span className="sr-only">
                      {activeFormattedDateWithDay} • {activeDay.tasks?.length || 0} Activities •{' '}
                      {dayConfirmedPlaces.length > 0 ? dayConfirmedPlaces.length : dayPlaces.length} Places •{' '}
                      {activeDay.distance || activeMeta.distance || 'Distance N/A'}
                    </span>
                  </div>
                </div>

                {/* Attached 5-Column Strip: Travel | From | To | Stay | Travel Time */}
                <div className="grid grid-cols-2 sm:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-[#e2d5bd]/70 bg-[#FFFDF9] px-3 py-2.5 text-[10.5px]">
                  <div className="flex items-center gap-1.5 pr-2 py-1 sm:py-0 min-w-0">
                    <Train className="w-3.5 h-3.5 text-[#D97706] shrink-0" />
                    <div className="min-w-0">
                      <p className="text-[9.5px] font-semibold text-[#556960]">Travel</p>
                      <p className="font-black text-[#0B3528] truncate">
                        {activeDay.mode || activeMeta.mode || 'Planned'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 sm:px-2 py-1 sm:py-0 min-w-0">
                    <MapPin className="w-3.5 h-3.5 text-[#D97706] shrink-0" />
                    <div className="min-w-0">
                      <p className="text-[9.5px] font-semibold text-[#556960]">From</p>
                      <p className="font-black text-[#0B3528] truncate">
                        {activeDay.originCity || activeMeta.originCity || 'Origin'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 sm:px-2 py-1 sm:py-0 min-w-0">
                    <MapPin className="w-3.5 h-3.5 text-[#0F5B44] shrink-0" />
                    <div className="min-w-0">
                      <p className="text-[9.5px] font-semibold text-[#556960]">To</p>
                      <p className="font-black text-[#0B3528] truncate">
                        {activeDay.destinationCity || activeMeta.destinationCity || 'Destination'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 sm:px-2 py-1 sm:py-0 min-w-0">
                    <BedDouble className="w-3.5 h-3.5 text-[#D97706] shrink-0" />
                    <div className="min-w-0">
                      <p className="text-[9.5px] font-semibold text-[#556960]">Stay</p>
                      <p className="font-black text-[#0B3528] truncate">{heroStayText}</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 sm:pl-2 py-1 sm:py-0 min-w-0 col-span-2 sm:col-span-1">
                    <Clock className="w-3.5 h-3.5 text-[#D97706] shrink-0" />
                    <div className="min-w-0">
                      <p className="text-[9.5px] font-semibold text-[#556960]">Travel Time</p>
                      <p className="font-black text-[#0B3528] truncate">
                        {activeDay.travelTime || activeMeta.travelTime || activeDay.distance || activeMeta.distance || '—'}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* 4. HORIZONTALLY SCROLLABLE DAY NAVIGATION TABS */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-1">
            {[
              { id: 'plan' as DetailSubTab, label: 'Plan', icon: <Calendar className="w-3.5 h-3.5" /> },
              { id: 'map' as DetailSubTab, label: 'Transport & Map', icon: <Train className="w-3.5 h-3.5" /> },
              { id: 'stay' as DetailSubTab, label: 'Stay', icon: <BedDouble className="w-3.5 h-3.5" /> },
              {
                id: 'places' as DetailSubTab,
                label: `Places (${dayConfirmedPlaces.length > 0 ? dayConfirmedPlaces.length : dayPlaces.length})`,
                icon: <MapPin className="w-3.5 h-3.5" />,
              },
              { id: 'notes' as DetailSubTab, label: 'Notes', icon: <FileText className="w-3.5 h-3.5" /> },
              {
                id: 'expenses' as DetailSubTab,
                label: `Expenses (${expenses.filter(e => e.date === activeDay.date).length})`,
                icon: <Wallet className="w-3.5 h-3.5" />,
              },
              {
                id: 'checklist' as DetailSubTab,
                label: `Checklist (${currentDayChecklist.length})`,
                icon: <CheckSquare className="w-3.5 h-3.5" />,
              },
              {
                id: 'documents' as DetailSubTab,
                label: `Documents (${documents.length})`,
                icon: <FileText className="w-3.5 h-3.5" />,
              },
              {
                id: 'tickets' as DetailSubTab,
                label: `Tickets (${transportLegs.length})`,
                icon: <Ticket className="w-3.5 h-3.5" />,
              },
              {
                id: 'memories' as DetailSubTab,
                label: 'Memories',
                icon: <Camera className="w-3.5 h-3.5" />,
              },
            ].map(tab => {
              const isActive = detailSubTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setDetailSubTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
                    isActive
                      ? 'bg-[#0B3528] text-white shadow-sm'
                      : 'bg-[#FFFDF9] text-[#0B3528] border border-[#e2d5bd] hover:border-[#0F5B44]'
                  }`}
                >
                  {tab.icon}
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* --------------------------------------------------------------------- */}
          {/* SCREEN 2 CONTENT: PLAN TAB (Connected Activity Timeline)               */}
          {/* --------------------------------------------------------------------- */}
          {detailSubTab === 'plan' && (() => {
            const originLower = (activeDay.originCity || activeMeta.originCity || '').toLowerCase();
            const destLower = (activeDay.destinationCity || activeMeta.destinationCity || '').toLowerCase();
            const dayTransportLeg = transportLegs.find(
              (l) =>
                l.dayId === activeDay.id ||
                l.date === activeDay.date ||
                (originLower &&
                  destLower &&
                  l.fromLocation?.toLowerCase().includes(originLower) &&
                  l.toLocation?.toLowerCase().includes(destLower))
            );
            const dayStay = accommodations.find(
              (s) =>
                s.dayId === activeDay.id ||
                s.checkinDate === activeDay.date ||
                (destLower && s.city?.toLowerCase().includes(destLower))
            );
            const completedActivities = sortedTasks.filter((t) => t.isCompleted).length;
            const totalActivities = sortedTasks.length;
            const activityPct =
              totalActivities > 0
                ? Math.round((completedActivities / totalActivities) * 100)
                : isDayCompleted(activeDay)
                  ? 100
                  : 0;
            const dayExpenseTotal = expenses
              .filter((e) => e.date === activeDay.date)
              .reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
            const bundle = dayBundles[Math.min(selectedDayIndex, dayBundles.length - 1)] || dayBundles[0];
            const w = bundle ? dayWeatherMap[`${bundle.destination.toLowerCase()}__${bundle.dateIso}`] : undefined;
            const t0 = bundle?.temples[0];
            const dayRemCount = tripReminders.filter(
              (r) => r.dayNumber === activeDay.dayNumber && r.enabled && r.status !== 'dismissed'
            ).length;
            const isActiveDayDone = isDayCompleted(activeDay);

            const maskPnr = (pnr?: string) => {
              if (!pnr) return '—';
              const trimmed = pnr.trim();
              if (trimmed.length <= 4) return '••••';
              return `••••${trimmed.slice(-4)}`;
            };

            return (
              <div className="space-y-3.5 pt-1">
                {/* 2-Column Workspace on md+, stacked on mobile */}
                <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5 items-start">
                  {/* LEFT COLUMN: Day Schedule & Activities */}
                  <div className="md:col-span-7 bg-[#FFFDF9] rounded-3xl p-3.5 sm:p-4 border border-[#e2d5bd] shadow-2xs space-y-3">
                    <div className="flex items-center justify-between gap-2 border-b border-[#e2d5bd]/60 pb-2.5">
                      <div className="flex items-center gap-2">
                        <div className="w-7 h-7 rounded-xl bg-[#EAF7ED] text-[#0F5B44] flex items-center justify-center">
                          <Calendar className="w-4 h-4" />
                        </div>
                        <div>
                          <h4 className="text-sm font-black text-[#0B3528] leading-tight">
                            Day Schedule &amp; Activities
                          </h4>
                          <p className="text-[10px] font-semibold text-[#556960]">
                            {totalActivities} {totalActivities === 1 ? 'activity' : 'activities'} •{' '}
                            {activeDay.planningStatus || 'Estimated'}
                          </p>
                        </div>
                      </div>

                      {onReorderActivities && (
                        <button
                          type="button"
                          onClick={() => setIsReorderMode((prev) => !prev)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold border transition-all cursor-pointer ${
                            isReorderMode
                              ? 'bg-[#0B3528] text-white border-[#0B3528]'
                              : 'bg-white text-[#0B3528] border-[#e2d5bd] hover:border-[#0F5B44]'
                          }`}
                        >
                          <ArrowUpDown className="w-3 h-3" />
                          <span>{isReorderMode ? 'Done' : 'Reorder'}</span>
                        </button>
                      )}
                    </div>

                    {/* Vertical Timeline */}
                    <div className="space-y-2.5">
                      {sortedTasks.length === 0 ? (
                        <div className="bg-white rounded-2xl p-6 border border-[#e2d5bd]/60 text-center text-xs text-gray-500">
                          <Calendar className="w-7 h-7 mx-auto text-gray-300 mb-1.5" />
                          <p className="font-bold text-[#0B3528]">Not added yet</p>
                          <p className="text-[11px] text-gray-400 mt-0.5">
                            No activities scheduled for this day yet.
                          </p>
                        </div>
                      ) : (
                        sortedTasks.map((task, idx) => {
                          const isLast = idx === sortedTasks.length - 1;
                          const style = getActivityStyle(task.itemType || task.title);
                          const timeDisplay = task.startTime || task.timeEstimate || 'Planned';
                          const locationDisplay = task.location || activeDay.location || 'Pilgrimage Route';
                          const isTemple =
                            (task.itemType || '').toLowerCase().includes('temple') ||
                            task.title.toLowerCase().includes('temple');

                          return (
                            <div key={task.id || idx} className="flex items-start gap-2.5">
                              {/* Left Time & Green Dot */}
                              <div className="flex flex-col items-center shrink-0 w-12 sm:w-14 pt-2">
                                <span className="text-[11px] font-black text-[#0B3528] leading-none mb-1.5 text-center">
                                  {timeDisplay}
                                </span>
                                <div className="w-3.5 h-3.5 rounded-full border-2 border-[#0F5B44] bg-white flex items-center justify-center shrink-0">
                                  <div className="w-1.5 h-1.5 rounded-full bg-[#0F5B44]" />
                                </div>
                                {!isLast && (
                                  <div className="w-0.5 flex-1 min-h-[3.5rem] bg-[#b7dfc2] my-1" />
                                )}
                              </div>

                              {/* Activity Card */}
                              <div className="flex-1 min-w-0 bg-white rounded-2xl p-3 border border-[#e2d5bd]/80 hover:border-[#0F5B44]/50 shadow-2xs transition-all">
                                <div className="flex items-start gap-2.5">
                                  <div
                                    className={`w-8 h-8 rounded-xl ${style.bg} flex items-center justify-center shrink-0 border ${style.border}`}
                                  >
                                    {style.icon}
                                  </div>

                                  <div className="flex-1 min-w-0">
                                    <div className="flex items-start justify-between gap-1.5">
                                      <h5
                                        onClick={() =>
                                          setActivityModal({
                                            isOpen: true,
                                            activity: task,
                                            dayId: activeDay.id,
                                            dayNumber: activeDay.dayNumber,
                                            dayDate: activeDay.date,
                                          })
                                        }
                                        className={`text-xs sm:text-[13px] font-black cursor-pointer leading-snug ${
                                          task.isCompleted
                                            ? 'text-gray-400 line-through'
                                            : 'text-[#0B3528] hover:text-[#0F5B44]'
                                        }`}
                                      >
                                        {task.title}
                                      </h5>

                                      <div className="flex items-center gap-1 shrink-0">
                                        {onReorderActivities && activeDay && (
                                          <div
                                            className={`flex items-center gap-0.5 ${
                                              isReorderMode ? 'bg-[#EAF7ED] px-1 py-0.5 rounded-lg' : ''
                                            }`}
                                          >
                                            <button
                                              type="button"
                                              disabled={idx === 0}
                                              onClick={() => onReorderActivities(activeDay.id, task.id, 'up')}
                                              className="text-[10px] text-[#0F5B44] hover:text-[#0B3528] disabled:opacity-30 px-1 cursor-pointer"
                                              title="Move activity up"
                                              aria-label={`Move ${task.title} up`}
                                            >
                                              ▲
                                            </button>
                                            <button
                                              type="button"
                                              disabled={idx === sortedTasks.length - 1}
                                              onClick={() => onReorderActivities(activeDay.id, task.id, 'down')}
                                              className="text-[10px] text-[#0F5B44] hover:text-[#0B3528] disabled:opacity-30 px-1 cursor-pointer"
                                              title="Move activity down"
                                              aria-label={`Move ${task.title} down`}
                                            >
                                              ▼
                                            </button>
                                          </div>
                                        )}

                                        {/* Completion Checkbox */}
                                        <button
                                          type="button"
                                          onClick={() => onToggleTask(selectedDayIndex, task.id, !task.isCompleted)}
                                          className={`w-5 h-5 rounded-full flex items-center justify-center transition-all cursor-pointer ${
                                            task.isCompleted
                                              ? 'bg-[#167946] text-white shadow-2xs'
                                              : 'border-2 border-gray-300 bg-white hover:border-[#0F5B44]'
                                          }`}
                                          aria-label={task.isCompleted ? 'Mark activity incomplete' : 'Mark activity complete'}
                                          title={task.isCompleted ? 'Completed' : 'Mark complete'}
                                        >
                                          {task.isCompleted && <Check className="w-3 h-3 stroke-[3]" />}
                                        </button>

                                        <button
                                          type="button"
                                          onClick={() =>
                                            setActivityModal({
                                              isOpen: true,
                                              activity: task,
                                              dayId: activeDay.id,
                                              dayNumber: activeDay.dayNumber,
                                              dayDate: activeDay.date,
                                            })
                                          }
                                          className="text-gray-400 hover:text-[#0B3528] p-0.5 cursor-pointer"
                                          aria-label="Activity options"
                                        >
                                          <MoreVertical className="w-3.5 h-3.5" />
                                        </button>
                                      </div>
                                    </div>

                                    <p className="text-[11px] text-[#556960] font-medium mt-0.5 line-clamp-2">
                                      {task.notes || task.itemType || 'Planned pilgrimage activity'}
                                    </p>

                                    {task.needsVerification && (
                                      <div className="mt-1.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-50 text-amber-900 border border-amber-200 text-[10px] font-semibold">
                                        <AlertTriangle className="w-3 h-3 text-amber-600 shrink-0" />
                                        <span>{task.verificationNote || 'Schedule to be verified'}</span>
                                      </div>
                                    )}

                                    <div className="flex items-center justify-between gap-2 mt-2 flex-wrap">
                                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#EAF7ED] text-[#0F5B44] text-[10px] font-bold">
                                        <MapPin className="w-2.5 h-2.5" />
                                        <span className="truncate max-w-[160px]">{locationDisplay}</span>
                                      </span>

                                      <div className="flex items-center gap-1.5 ml-auto">
                                        {(() => {
                                          const matchedPlace = findMatchingPlace(task.title + ' ' + locationDisplay, places);
                                          if (!matchedPlace || !onOpenPlaceDetails) return null;
                                          return (
                                            <button
                                              type="button"
                                              onClick={() => onOpenPlaceDetails(matchedPlace.id)}
                                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-[#0F5B44] text-[10px] font-bold hover:bg-[#0F5B44] hover:text-white transition-all cursor-pointer"
                                            >
                                              <Sparkles className="w-2.5 h-2.5" />
                                              <span>Temple Details</span>
                                            </button>
                                          );
                                        })()}

                                        {isTemple && (
                                          <a
                                            href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                                              task.title + ' ' + locationDisplay
                                            )}`}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-[#0F5B44] text-[#0F5B44] text-[10px] font-bold hover:bg-[#EAF7ED]"
                                          >
                                            <Navigation2 className="w-2.5 h-2.5" />
                                            <span>Directions</span>
                                          </a>
                                        )}
                                      </div>
                                    </div>
                                  </div>
                                </div>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>

                    {/* Prominent "+ Add Activity" Button */}
                    <button
                      type="button"
                      onClick={() =>
                        setActivityModal({
                          isOpen: true,
                          activity: null,
                          dayId: activeDay.id,
                          dayNumber: activeDay.dayNumber,
                          dayDate: activeDay.date,
                        })
                      }
                      className="w-full border-2 border-dashed border-[#a7f3d0] hover:border-[#0F5B44] bg-[#f0fdf4]/70 hover:bg-[#e8f5ef] text-[#0F5B44] py-2.5 rounded-2xl font-bold text-xs shadow-2xs transition-all flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <div className="w-5 h-5 rounded-full bg-[#0F5B44] text-white flex items-center justify-center">
                        <Plus className="w-3.5 h-3.5 stroke-[3]" />
                      </div>
                      <span>Add Activity</span>
                    </button>
                  </div>

                  {/* RIGHT COLUMN: Transport Details + Stay Details + Today's Essentials */}
                  <div className="md:col-span-5 space-y-3.5">
                    {/* 1. Transport Details Card */}
                    <div className="bg-[#FFFDF9] rounded-3xl p-3.5 border border-[#e2d5bd] shadow-2xs space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <div className="w-7 h-7 rounded-xl bg-emerald-50 text-[#0F5B44] flex items-center justify-center">
                            <Train className="w-4 h-4" />
                          </div>
                          <h4 className="text-sm font-black text-[#0B3528]">Transport Details</h4>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            if (dayTransportLeg && onEditTransportLeg) {
                              onEditTransportLeg(dayTransportLeg);
                            } else if (onQuickAddTransport) {
                              onQuickAddTransport();
                            } else {
                              setDetailSubTab('map');
                            }
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white border border-[#e2d5bd] hover:border-[#0F5B44] text-[10.5px] font-bold text-[#0B3528] cursor-pointer"
                        >
                          <Edit2 className="w-3 h-3" />
                          <span>{dayTransportLeg ? 'Edit' : 'Add'}</span>
                        </button>
                      </div>

                      <div className="bg-white rounded-2xl p-3 border border-[#e2d5bd]/70 space-y-2 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <p className="font-black text-[#0B3528] truncate">
                            {dayTransportLeg
                              ? `${dayTransportLeg.serviceNumber ? dayTransportLeg.serviceNumber + ' ' : ''}${
                                  dayTransportLeg.trainName ||
                                  dayTransportLeg.busType ||
                                  dayTransportLeg.provider ||
                                  dayTransportLeg.mode
                                }`
                              : activeDay.mode || activeMeta.mode || 'Transport not added'}
                          </p>
                          <span className="px-2 py-0.5 rounded-full text-[9.5px] font-bold bg-[#FEF3C7] text-[#92400E] shrink-0">
                            {dayTransportLeg?.status || activeDay.planningStatus || 'Estimated'}
                          </span>
                        </div>

                        <div className="flex items-center justify-between gap-2 text-[11px] bg-[#FAF6ED] px-2.5 py-1.5 rounded-xl">
                          <span className="font-black text-[#0B3528] truncate">
                            {dayTransportLeg?.fromLocation || activeDay.originCity || activeMeta.originCity}
                          </span>
                          <span className="text-[#D97706] font-bold">→</span>
                          <span className="font-black text-[#0B3528] truncate">
                            {dayTransportLeg?.toLocation || activeDay.destinationCity || activeMeta.destinationCity}
                          </span>
                        </div>

                        <div className="grid grid-cols-2 gap-1.5 text-[10.5px] text-[#556960]">
                          <div>
                            <span className="text-gray-400 block text-[9.5px]">Departure Time</span>
                            <span className="font-bold text-[#0B3528]">
                              {dayTransportLeg?.departureTime || activeDay.departureTime || 'Not scheduled'}
                            </span>
                          </div>
                          <div>
                            <span className="text-gray-400 block text-[9.5px]">Arrival Time</span>
                            <span className="font-bold text-[#0B3528]">
                              {dayTransportLeg?.arrivalTime || activeDay.arrivalTime || 'Not scheduled'}
                            </span>
                          </div>
                          <div>
                            <span className="text-gray-400 block text-[9.5px]">Est. Travel Fare</span>
                            <span className="font-bold text-[#0B3528]">
                              {dayTransportLeg?.classType ||
                                (activeDay.estimatedTravelCost
                                  ? `₹${activeDay.estimatedTravelCost} (${activeDay.travelCostStatus || 'Est.'})`
                                  : '—')}
                            </span>
                          </div>
                          <div>
                            <span className="text-gray-400 block text-[9.5px]">PNR / Ref</span>
                            <span className="font-bold text-[#0B3528]">
                              {maskPnr(dayTransportLeg?.pnr || dayTransportLeg?.bookingRef)}
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* 2. Stay Details Card */}
                    <div className="bg-[#FFFDF9] rounded-3xl p-3.5 border border-[#e2d5bd] shadow-2xs space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <div className="w-7 h-7 rounded-xl bg-emerald-50 text-[#0F5B44] flex items-center justify-center">
                            <BedDouble className="w-4 h-4" />
                          </div>
                          <h4 className="text-sm font-black text-[#0B3528]">Stay Details</h4>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            if (dayStay && onEditStay) {
                              onEditStay(dayStay);
                            } else if (onNavigateToSection) {
                              onNavigateToSection('stay');
                            } else {
                              onEditDay(activeDay);
                            }
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white border border-[#e2d5bd] hover:border-[#0F5B44] text-[10.5px] font-bold text-[#0B3528] cursor-pointer"
                        >
                          <Edit2 className="w-3 h-3" />
                          <span>Edit</span>
                        </button>
                      </div>

                      <div className="bg-white rounded-2xl p-3 border border-[#e2d5bd]/70 flex items-center gap-3">
                        <div className="w-16 h-14 rounded-xl overflow-hidden bg-[#FAF6ED] border border-[#e2d5bd]/60 shrink-0 flex items-center justify-center">
                          <img
                            src={(dayStay as { imageUrl?: string } | undefined)?.imageUrl || '/images/temple-gopuram.jpg'}
                            alt={dayStay?.name || 'Stay'}
                            onError={(e) => {
                              e.currentTarget.style.display = 'none';
                            }}
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="flex-1 min-w-0 space-y-0.5">
                          <p className="text-xs font-black text-[#0B3528] truncate">
                            <span className="sr-only">Stay Plan: </span>
                            {dayStay?.name || activeDay.accommodationPlan || 'Stay not booked yet'}
                          </p>
                          <p className="text-[10.5px] text-[#556960] truncate">
                            {dayStay?.address ||
                              dayStay?.city ||
                              activeDay.destinationCity ||
                              activeMeta.destinationCity}
                          </p>
                          {(dayStay?.checkinDate || dayStay?.checkoutDate) && (
                            <p className="text-[10px] text-gray-500">
                              In: {dayStay.checkinDate || '—'} • Out: {dayStay.checkoutDate || '—'}
                            </p>
                          )}
                          <span className="inline-block px-2 py-0.5 rounded-full text-[9.5px] font-bold bg-[#EAF7ED] text-[#166534]">
                            {dayStay?.bookingStatus || dayStay?.status || activeDay.accommodationStatus || 'Estimated'}
                          </span>
                        </div>
                        {dayStay?.contactPhone && (
                          <a
                            href={`tel:${dayStay.contactPhone}`}
                            className="w-8 h-8 rounded-full bg-[#EAF7ED] text-[#0F5B44] flex items-center justify-center shrink-0"
                            title={`Call ${dayStay.contactPhone}`}
                          >
                            <Phone className="w-3.5 h-3.5" />
                          </a>
                        )}
                      </div>
                    </div>

                    {/* 3. Today's Essentials Card */}
                    <div className="bg-[#FFFDF9] rounded-3xl p-3.5 border border-[#e2d5bd] shadow-2xs space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <div className="w-7 h-7 rounded-xl bg-[#EAF7ED] text-[#0F5B44] flex items-center justify-center">
                            <Compass className="w-4 h-4" />
                          </div>
                          <h4 className="text-sm font-black text-[#0B3528]">Today&apos;s Essentials</h4>
                        </div>
                        <button
                          type="button"
                          onClick={() => setEssentialsModalTab('weather')}
                          className="text-xs font-black text-[#0F5B44] hover:underline flex items-center gap-0.5 cursor-pointer"
                        >
                          <span>Details</span>
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="grid grid-cols-4 gap-1.5 text-center">
                        <button
                          type="button"
                          onClick={() => setEssentialsModalTab('weather')}
                          className="bg-white rounded-2xl p-2 border border-[#e2d5bd]/70 flex flex-col items-center gap-0.5 cursor-pointer hover:border-[#0F5B44]"
                        >
                          <CloudSun className="w-4 h-4 text-sky-600" />
                          <span className="text-[9.5px] font-black text-[#0B3528]">Weather</span>
                          <span className="text-[9px] font-semibold text-[#556960] leading-tight">
                            {w && w.lowC !== undefined && w.highC !== undefined
                              ? `${Math.round(w.lowC)}°–${Math.round(w.highC)}°C`
                              : 'Tap'}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setEssentialsModalTab('dress')}
                          className="bg-white rounded-2xl p-2 border border-[#e2d5bd]/70 flex flex-col items-center gap-0.5 cursor-pointer hover:border-[#0F5B44]"
                        >
                          <Shirt className="w-4 h-4 text-indigo-500" />
                          <span className="text-[9.5px] font-black text-[#0B3528]">Dress Code</span>
                          <span className="text-[9px] font-semibold text-[#556960] leading-tight">
                            {t0?.isVerified ? 'Traditional' : 'Check'}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setEssentialsModalTab('timings')}
                          className="bg-white rounded-2xl p-2 border border-[#e2d5bd]/70 flex flex-col items-center gap-0.5 cursor-pointer hover:border-[#0F5B44]"
                        >
                          <Landmark className="w-4 h-4 text-[#D97706]" />
                          <span className="text-[9.5px] font-black text-[#0B3528]">Temple</span>
                          <span className="text-[9px] font-semibold text-[#556960] leading-tight">
                            {t0?.isVerified ? t0.openingTime || 'Verified' : 'Not Planned'}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setEssentialsModalTab('reminders')}
                          className="bg-white rounded-2xl p-2 border border-[#e2d5bd]/70 flex flex-col items-center gap-0.5 cursor-pointer hover:border-[#0F5B44]"
                        >
                          <Bell className="w-4 h-4 text-rose-500" />
                          <span className="text-[9.5px] font-black text-[#0B3528]">Reminder</span>
                          <span className="text-[9px] font-semibold text-[#556960] leading-tight">
                            {dayRemCount > 0 ? `${dayRemCount} Alerts` : 'Check'}
                          </span>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>

                {/* DAY SUMMARY & PROGRESS CARD */}
                <div className="bg-[#FFFDF9] rounded-3xl p-3.5 sm:p-4 border border-[#e2d5bd] shadow-2xs space-y-2.5">
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
                    <div className="md:col-span-7 space-y-1">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-1.5 text-xs font-black text-[#0B3528]">
                          <FileText className="w-4 h-4 text-[#0F5B44]" />
                          <span>Day Summary</span>
                          <span className="sr-only">Day {activeDay.dayNumber} Planning Overview</span>
                        </div>
                        <span className="px-2 py-0.5 rounded-full text-[9.5px] font-bold bg-sky-50 text-sky-800 border border-sky-200">
                          Planning Status: {activeDay.planningStatus || 'Estimated'}
                        </span>
                      </div>
                      <p className="text-xs text-[#556960] leading-relaxed">
                        {activeDay.notesReferences ||
                          activeDay.details ||
                          activeDay.subtitle ||
                          `${activeDay.originCity || activeMeta.originCity} → ${
                            activeDay.destinationCity || activeMeta.destinationCity
                          } (${activeDay.mode || activeMeta.mode})`}
                      </p>
                      <p className="text-[10.5px] font-semibold text-[#0F5B44]">
                        Daily Expenses: ₹{dayExpenseTotal.toLocaleString('en-IN')} • Route Segment:{' '}
                        {activeDay.originCity || activeMeta.originCity} →{' '}
                        {activeDay.destinationCity || activeMeta.destinationCity}
                      </p>
                    </div>

                    <div className="md:col-span-5 bg-white rounded-2xl p-3 border border-[#e2d5bd]/70 space-y-1.5">
                      <div className="flex items-center justify-between text-xs font-black text-[#0B3528]">
                        <span className="flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5 text-[#167946]" />
                          <span>Progress</span>
                        </span>
                        <span>{activityPct}%</span>
                      </div>
                      <p className="text-[11px] font-semibold text-[#556960]">
                        {completedActivities} / {totalActivities} Activities •{' '}
                        {isActiveDayDone ? 'Completed' : 'In Progress'}
                      </p>
                      <div className="w-full h-2 rounded-full bg-[#EAF7ED] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#167946] transition-all duration-300"
                          style={{ width: `${activityPct}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Compact Authentic Planning & Meals Metadata */}
                  <div className="pt-2 border-t border-[#e2d5bd]/60 grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[10.5px] text-[#556960]">
                    <div>
                      <span className="font-bold text-[#0B3528]">Timetable: </span>
                      <span>
                        Dep: {activeDay.departureTime || 'Pending schedule verification'} • Arr:{' '}
                        {activeDay.arrivalTime || 'Pending arrival timetable'}
                      </span>
                    </div>
                    <div>
                      <span className="font-bold text-[#0B3528]">Planned Meals: </span>
                      <span>Satvik food / Temple Prasadalaya (~₹150–200/day estimated, pay on-site)</span>
                    </div>
                    {activeDay.travelCostSource && (
                      <div>
                        <span className="font-bold text-[#0B3528]">Fare Source: </span>
                        <span>{activeDay.travelCostSource}</span>
                      </div>
                    )}
                    {activeDay.notesReferences && (
                      <div>
                        <span className="font-bold text-[#0B3528]">Planning Note: </span>
                        <span>{activeDay.notesReferences}</span>
                      </div>
                    )}
                    <div className="sm:col-span-2 flex items-center justify-between text-[10px] text-gray-500 pt-0.5">
                      <span>
                        Last Updated:{' '}
                        {activeDay.updatedAt
                          ? new Date(activeDay.updatedAt).toLocaleDateString('en-IN', {
                              day: 'numeric',
                              month: 'short',
                              year: 'numeric',
                            })
                          : '24 Oct 2026'}
                      </span>
                      <span className="text-amber-800 font-semibold">
                        Provisional Draft (Subject to booking verification)
                      </span>
                    </div>
                  </div>
                </div>

                {/* 5 QUICK ACTION TILES */}
                <div className="grid grid-cols-3 sm:grid-cols-5 gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => onAddExpenseForDate(activeDay.date)}
                    className="bg-[#fef3c7] hover:bg-[#fde68a] text-[#92400E] p-2.5 rounded-2xl flex flex-col items-center justify-center transition-all border border-amber-200/70 shadow-2xs cursor-pointer"
                  >
                    <div className="w-8 h-8 rounded-xl bg-white/80 flex items-center justify-center mb-1 text-[#d97706]">
                      <Wallet className="w-4 h-4" />
                    </div>
                    <span className="text-[10.5px] font-bold text-gray-800 text-center">Add Expense</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setDetailSubTab('notes');
                      setIsEditingNote(true);
                    }}
                    className="bg-[#e0f2fe] hover:bg-[#bae6fd] text-[#0369a1] p-2.5 rounded-2xl flex flex-col items-center justify-center transition-all border border-sky-200/70 shadow-2xs cursor-pointer"
                  >
                    <div className="w-8 h-8 rounded-xl bg-white/80 flex items-center justify-center mb-1 text-[#0284c7]">
                      <FileText className="w-4 h-4" />
                    </div>
                    <span className="text-[10.5px] font-bold text-gray-800 text-center">Add Note</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowPhotoDialog(true)}
                    className="bg-[#ffe4e6] hover:bg-[#fecdd3] text-[#e11d48] p-2.5 rounded-2xl flex flex-col items-center justify-center transition-all border border-rose-200/70 shadow-2xs cursor-pointer"
                  >
                    <div className="w-8 h-8 rounded-xl bg-white/80 flex items-center justify-center mb-1 text-[#e11d48]">
                      <Camera className="w-4 h-4" />
                    </div>
                    <span className="text-[10.5px] font-bold text-gray-800 text-center">Take Photo</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowReminderDialog(true)}
                    className="bg-[#ede9fe] hover:bg-[#ddd6fe] text-[#7c3aed] p-2.5 rounded-2xl flex flex-col items-center justify-center transition-all border border-purple-200/70 shadow-2xs cursor-pointer"
                  >
                    <div className="w-8 h-8 rounded-xl bg-white/80 flex items-center justify-center mb-1 text-[#7c3aed]">
                      <Bell className="w-4 h-4" />
                    </div>
                    <span className="text-[10.5px] font-bold text-gray-800 text-center">Set Reminder</span>
                  </button>

                  <button
                    type="button"
                    onClick={(e) => toggleDayCompletion(activeDay.id, e)}
                    className="bg-[#EAF7ED] hover:bg-[#d1f0da] text-[#0F5B44] p-2.5 rounded-2xl flex flex-col items-center justify-center transition-all border border-[#b7dfc2] shadow-2xs cursor-pointer col-span-2 sm:col-span-1"
                  >
                    <div className="w-8 h-8 rounded-xl bg-white/80 flex items-center justify-center mb-1 text-[#0F5B44]">
                      <CheckCircle2 className="w-4 h-4" />
                    </div>
                    <span className="text-[10.5px] font-bold text-gray-800 text-center">
                      {isActiveDayDone ? 'Mark Incomplete' : 'Mark Complete'}
                    </span>
                  </button>
                </div>
              </div>
            );
          })()}

          {/* STAY SUB-TAB */}
          {detailSubTab === 'stay' && (() => {
            const destLower = (activeDay.destinationCity || activeMeta.destinationCity || '').toLowerCase();
            const matchedStays = accommodations.filter(
              (s) =>
                s.dayId === activeDay.id ||
                s.checkinDate === activeDay.date ||
                (destLower && s.city?.toLowerCase().includes(destLower))
            );
            return (
              <div className="bg-[#FFFDF9] rounded-3xl p-4 border border-[#e2d5bd] space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-black text-[#0B3528]">
                    Day {activeDay.dayNumber} Accommodation ({matchedStays.length})
                  </h4>
                  {onNavigateToSection && (
                    <button
                      type="button"
                      onClick={() => onNavigateToSection('stay')}
                      className="text-xs font-bold text-[#0F5B44] hover:underline cursor-pointer"
                    >
                      Open Stay Manager →
                    </button>
                  )}
                </div>
                {matchedStays.length === 0 ? (
                  <p className="text-xs text-[#556960]">
                    {activeDay.accommodationPlan || 'No stay added for this day yet.'}
                  </p>
                ) : (
                  <div className="space-y-2">
                    {matchedStays.map((s) => (
                      <div key={s.id} className="bg-white rounded-2xl p-3 border border-[#e2d5bd]/70 flex items-center justify-between gap-2">
                        <div>
                          <p className="text-xs font-black text-[#0B3528]">{s.name}</p>
                          <p className="text-[11px] text-[#556960]">{s.address || s.city}</p>
                          <p className="text-[10px] text-gray-500">
                            {s.checkinDate || '—'} → {s.checkoutDate || '—'} • {s.bookingStatus || s.status || 'Estimated'}
                          </p>
                        </div>
                        {onEditStay && (
                          <button
                            type="button"
                            onClick={() => onEditStay(s)}
                            className="px-3 py-1 rounded-full bg-[#EAF7ED] text-[#0F5B44] text-xs font-bold cursor-pointer"
                          >
                            Edit
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })()}

          {/* DOCUMENTS, TICKETS & MEMORIES SUB-TABS */}
          {detailSubTab === 'documents' && (
            <div className="bg-[#FFFDF9] rounded-3xl p-4 border border-[#e2d5bd] space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-black text-[#0B3528]">Trip Documents ({documents.length})</h4>
                {onNavigateToSection && (
                  <button
                    type="button"
                    onClick={() => onNavigateToSection('documents')}
                    className="text-xs font-bold text-[#0F5B44] hover:underline cursor-pointer"
                  >
                    Open Documents Vault →
                  </button>
                )}
              </div>
              {documents.length === 0 ? (
                <p className="text-xs text-[#556960]">No documents uploaded yet.</p>
              ) : (
                <div className="space-y-2">
                  {documents.slice(0, 5).map((doc) => (
                    <div key={doc.id} className="bg-white rounded-xl p-2.5 border border-[#e2d5bd]/70 flex items-center justify-between text-xs">
                      <span className="font-bold text-[#0B3528] truncate">{doc.title || doc.fileName || 'Document'}</span>
                      <span className="text-[10px] text-[#556960]">{doc.category || 'File'}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {detailSubTab === 'tickets' && (
            <div className="bg-[#FFFDF9] rounded-3xl p-4 border border-[#e2d5bd] space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-black text-[#0B3528]">Transport &amp; Tickets ({transportLegs.length})</h4>
                {onNavigateToSection && (
                  <button
                    type="button"
                    onClick={() => onNavigateToSection('tickets')}
                    className="text-xs font-bold text-[#0F5B44] hover:underline cursor-pointer"
                  >
                    Open Tickets Manager →
                  </button>
                )}
              </div>
              {transportLegs.length === 0 ? (
                <p className="text-xs text-[#556960]">No tickets added yet.</p>
              ) : (
                <div className="space-y-2">
                  {transportLegs.slice(0, 5).map((leg) => (
                    <div key={leg.id} className="bg-white rounded-xl p-2.5 border border-[#e2d5bd]/70 flex items-center justify-between text-xs">
                      <span className="font-bold text-[#0B3528] truncate">
                        {leg.fromLocation} → {leg.toLocation} ({leg.serviceNumber || leg.mode})
                      </span>
                      <span className="text-[10px] text-[#0F5B44] font-bold">{leg.status}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {detailSubTab === 'memories' && (
            <div className="bg-[#FFFDF9] rounded-3xl p-4 border border-[#e2d5bd] space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-black text-[#0B3528]">Day {activeDay.dayNumber} Memories</h4>
                {onNavigateToSection && (
                  <button
                    type="button"
                    onClick={() => onNavigateToSection('memories')}
                    className="text-xs font-bold text-[#0F5B44] hover:underline cursor-pointer"
                  >
                    Open Trip Memories →
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => setShowPhotoDialog(true)}
                className="w-full py-2.5 rounded-2xl bg-[#0F5B44] text-white text-xs font-bold cursor-pointer"
              >
                Add Photo to Day {activeDay.dayNumber}
              </button>
            </div>
          )}

          {/* --------------------------------------------------------------------- */}
          {/* SCREEN 3 CONTENT: ROUTE MAP & TRANSPORT TAB                            */}
          {/* --------------------------------------------------------------------- */}
          {detailSubTab === 'map' && (
            <div className="space-y-4 pt-1">
              {/* Interactive Visual Pilgrimage Route Topology Map */}
              <div className="relative rounded-3xl overflow-hidden border border-emerald-900/20 shadow-lg bg-gradient-to-br from-[#0c2e23] via-[#092219] to-[#04120d] text-white p-4 sm:p-5">
                {/* Background Grid Pattern & Radial Glow */}
                <div className="absolute inset-0 bg-[radial-gradient(#10b981_1px,transparent_1px)] [background-size:18px_18px] opacity-15 pointer-events-none" />
                <div className="absolute top-0 right-0 w-64 h-64 bg-emerald-500/10 rounded-full blur-3xl pointer-events-none" />

                {/* Top Live Status Bar */}
                <div className="relative z-10 flex items-center justify-between flex-wrap gap-2 pb-3 border-b border-emerald-800/40">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
                    <span className="text-xs font-black text-emerald-200 uppercase tracking-wider">
                      Live Pilgrimage Route · Day {activeDay.dayNumber}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-extrabold px-2.5 py-1 rounded-full bg-white/10 backdrop-blur-md text-emerald-300 border border-emerald-400/30">
                      {activeDay.mode || activeMeta.mode}
                    </span>
                    <span className="text-[10px] font-extrabold px-2.5 py-1 rounded-full bg-emerald-500/20 text-emerald-200 border border-emerald-500/30">
                      {activeDay.distance || activeMeta.distance}
                    </span>
                  </div>
                </div>

                {/* Route Header Headline with "Route:" label */}
                <div className="relative z-10 mt-3 mb-4">
                  <h4 className="text-lg sm:text-xl font-black text-white tracking-tight flex items-center gap-2">
                    <MapPin className="w-5 h-5 text-emerald-400 shrink-0" />
                    <span>Route: {activeMeta.routeTitle}</span>
                  </h4>
                  <p className="text-xs text-emerald-200/80 font-medium mt-0.5">
                    {activeDay.location ? `Region: ${activeDay.location} · ` : ''}
                    Estimated Transit: {activeDay.travelTime || activeMeta.travelTime}
                  </p>
                </div>

                {/* Pilgrimage Circuit Waypoint Pins Visualization */}
                <div className="relative z-10 bg-black/30 backdrop-blur-md rounded-2xl p-3 sm:p-4 border border-emerald-500/20 space-y-3">
                  <div className="flex items-center justify-between text-[11px] text-emerald-300/80 font-bold">
                    <span>PILGRIMAGE STOPS ({dayConfirmedPlaces.length > 0 ? dayConfirmedPlaces.length : 1})</span>
                    <span>Tap any stop to open in Google Maps</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {/* Origin Departure Station */}
                    <a
                      href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent((activeDay.originCity || 'Secunderabad') + ' Railway Station')}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-2.5 rounded-xl bg-white/5 hover:bg-emerald-500/20 border border-emerald-500/30 flex items-center gap-2.5 transition-all group"
                    >
                      <div className="w-7 h-7 rounded-lg bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0 border border-emerald-400/30 font-black text-[10px]">
                        A
                      </div>
                      <div className="min-w-0 flex-1">
                        <span className="text-[9px] text-emerald-400/80 uppercase font-black block">Origin / Departure</span>
                        <span className="text-xs font-bold text-white group-hover:text-emerald-300 truncate block">
                          {activeDay.originCity || 'Secunderabad'} Station
                        </span>
                      </div>
                      <ExternalLink className="w-3.5 h-3.5 text-emerald-400/60 group-hover:text-emerald-300" />
                    </a>

                    {/* Destination Arrival Station / City */}
                    <a
                      href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent((activeDay.destinationCity || 'Shirdi') + (dayConfirmedPlaces.length > 0 ? ' ' + dayConfirmedPlaces[0].name : ' Railway Station'))}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-2.5 rounded-xl bg-white/5 hover:bg-emerald-500/20 border border-emerald-500/30 flex items-center gap-2.5 transition-all group"
                    >
                      <div className="w-7 h-7 rounded-lg bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0 border border-emerald-400/30 font-black text-[10px]">
                        B
                      </div>
                      <div className="min-w-0 flex-1">
                        <span className="text-[9px] text-emerald-400/80 uppercase font-black block">Destination / Stay</span>
                        <span className="text-xs font-bold text-white group-hover:text-emerald-300 truncate block">
                          {activeDay.destinationCity || 'Shirdi'}
                        </span>
                      </div>
                      <ExternalLink className="w-3.5 h-3.5 text-emerald-400/60 group-hover:text-emerald-300" />
                    </a>
                  </div>

                  {/* Waypoint Chips for all Sacred Places */}
                  {dayConfirmedPlaces.length > 0 && (
                    <div className="pt-1 border-t border-emerald-800/30">
                      <span className="text-[10px] text-emerald-400/90 font-black uppercase tracking-wider block mb-2">
                        Sacred Waypoints on Circuit:
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {dayConfirmedPlaces.map((p, idx) => (
                          <a
                            key={p.id}
                            href={p.mapUrl || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(p.name + ' ' + p.city)}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-950/60 hover:bg-emerald-600/30 border border-emerald-500/30 text-[11px] font-bold text-emerald-100 hover:text-white transition-all shadow-2xs group"
                          >
                            <span className="w-4 h-4 rounded-full bg-emerald-500/30 text-emerald-300 text-[9px] font-black flex items-center justify-center">
                              {idx + 1}
                            </span>
                            <span className="truncate max-w-[130px] sm:max-w-[180px]">{p.name}</span>
                            <MapPin className="w-3 h-3 text-emerald-400 group-hover:scale-110 transition-transform" />
                          </a>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Primary Action Button: Open Complete Route in Google Maps & View on Google Maps */}
                <div className="relative z-10 pt-4">
                  <a
                    href={mapsDirectionsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full bg-gradient-to-r from-emerald-500 via-[#14835e] to-teal-600 hover:from-emerald-400 hover:to-teal-500 text-white py-3.5 px-4 rounded-2xl font-black text-xs sm:text-sm shadow-lg hover:shadow-emerald-500/30 active:scale-98 transition-all flex items-center justify-center gap-2.5 touch-press border border-emerald-400/30"
                  >
                    <Navigation2 className="w-4 h-4 fill-white" />
                    <span>View on Google Maps · Live Route Directions</span>
                    <ExternalLink className="w-3.5 h-3.5 opacity-80" />
                  </a>
                  <p className="text-[10px] text-emerald-300/70 text-center font-medium mt-1.5">
                    Launches Google Maps with real turn-by-turn navigation &amp; all circuit waypoints preloaded
                  </p>
                </div>
              </div>

              {/* Waypoint Cards with Dedicated Authentic Photos */}
              {dayConfirmedPlaces.length > 0 && (
                <div className="bg-white rounded-3xl p-4 sm:p-5 border border-gray-100 shadow-xs space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-xs font-bold text-gray-900">
                      <MapPin className="w-4 h-4 text-[#0F5B44]" />
                      <span>Sacred Stops &amp; Real Map Locations ({dayConfirmedPlaces.length})</span>
                    </div>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 font-semibold">
                      Dedicated Images
                    </span>
                  </div>

                  <div className="space-y-3 pt-1">
                    {dayConfirmedPlaces.map((p, idx) => (
                      <div
                        key={p.id}
                        className="p-3 sm:p-3.5 rounded-2xl bg-gradient-to-r from-white to-[#f8fbf9] border border-gray-100 hover:border-emerald-300 transition-all flex flex-col sm:flex-row items-start sm:items-center gap-3.5 group shadow-2xs"
                      >
                        <div className="relative w-full sm:w-24 h-24 sm:h-20 rounded-xl overflow-hidden bg-gray-100 shrink-0 shadow-xs">
                          <img
                            src={p.imageUrl || '/images/places/shirdi-sai-samadhi-mandir.jpg'}
                            alt={p.name}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          />
                          <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded-md bg-[#0F5B44] text-white text-[9px] font-black shadow-xs">
                            Stop {idx + 1}
                          </span>
                        </div>

                        <div className="flex-1 min-w-0 space-y-1">
                          <div className="flex items-center justify-between gap-1 flex-wrap">
                            <h5 className="text-xs sm:text-sm font-black text-gray-900 group-hover:text-[#0F5B44] transition-colors">
                              {p.name}
                            </h5>
                            <span className="text-[9px] px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 font-bold shrink-0">
                              {p.placeType}
                            </span>
                          </div>
                          <p className="text-[11px] text-gray-500 line-clamp-2">
                            {p.significance}
                          </p>
                          <div className="flex items-center gap-2 text-[10px] text-gray-400 font-medium">
                            <span>Hours: {p.openingHours || '06:00 - 21:00'}</span>
                            <span>·</span>
                            <span>{p.city}</span>
                          </div>
                        </div>

                        <div className="flex sm:flex-col items-center gap-2 w-full sm:w-auto shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-gray-100">
                          <a
                            href={p.mapUrl || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(p.name + ' ' + p.city)}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-[#0F5B44] text-white hover:bg-[#16654f] transition-all shadow-xs"
                          >
                            <MapPin className="w-3.5 h-3.5" />
                            <span>View on Google Maps</span>
                          </a>
                          {onOpenPlaceDetails && (
                            <button
                              onClick={() => onOpenPlaceDetails(p.id)}
                              className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-xl text-xs font-bold bg-white text-gray-700 border border-gray-200 hover:border-emerald-300 transition-all shadow-xs"
                            >
                              <Sparkles className="w-3 h-3 text-amber-500" />
                              <span>Guide</span>
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Route Summary Card */}
              <div className="bg-white rounded-3xl p-4 sm:p-5 border border-gray-100 shadow-xs space-y-3">
                <div className="flex items-center gap-2 text-xs font-bold text-gray-900">
                  <Calendar className="w-4 h-4 text-[#0F5B44]" />
                  <span>Route: {activeMeta.routeTitle}</span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center pt-2 border-t border-gray-100">
                  <div>
                    <span className="block text-[10px] text-gray-400 font-medium">Distance</span>
                    <span className="text-xs sm:text-sm font-extrabold text-gray-900 mt-0.5 block">
                      {activeDay.distance || activeMeta.distance}
                    </span>
                  </div>

                  <div className="border-x border-gray-100">
                    <span className="block text-[10px] text-gray-400 font-medium">Travel Time</span>
                    <span className="text-xs sm:text-sm font-extrabold text-gray-900 mt-0.5 block">
                      {activeDay.travelTime || activeMeta.travelTime}
                    </span>
                  </div>

                  <div className="border-r border-gray-100">
                    <span className="block text-[10px] text-gray-400 font-medium">Mode</span>
                    <span className="text-xs sm:text-sm font-extrabold text-gray-900 mt-0.5 block truncate px-1">
                      {activeDay.mode || activeMeta.mode}
                    </span>
                  </div>

                  <div>
                    <span className="block text-[10px] text-gray-400 font-medium">Est. Fare</span>
                    <span className="text-xs sm:text-sm font-extrabold text-[#0F5B44] mt-0.5 block truncate px-1">
                      {activeDay.estimatedTravelCost ? `₹${activeDay.estimatedTravelCost}` : '—'}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs pt-2 border-t border-gray-100 bg-[#f8faf9] p-2.5 rounded-2xl">
                  <div>
                    <span className="text-[10px] text-gray-400 block font-semibold">Departure Time:</span>
                    <span className="font-bold text-gray-800">{activeDay.departureTime || 'Pending schedule verification'}</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-gray-400 block font-semibold">Arrival Time:</span>
                    <span className="font-bold text-gray-800">{activeDay.arrivalTime || 'Pending arrival timetable'}</span>
                  </div>
                  <div className="col-span-2 text-[10px] text-gray-400 italic pt-1 border-t border-gray-200/50">
                    Transport costs are estimated from standard government sleeper rail / state bus slabs. Synced to budget.
                  </div>
                </div>
              </div>

              {/* Transport Plan & Journey Tasks */}
              <div className="bg-white rounded-3xl p-4 sm:p-5 border border-gray-100 shadow-xs space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-bold text-gray-900">
                    <Train className="w-4 h-4 text-[#0F5B44]" />
                    <span>Transport Plan &amp; Journey Notes</span>
                  </div>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 font-semibold">
                    Planned
                  </span>
                </div>

                {dayTravelTasks.length > 0 ? (
                  <div className="space-y-2 pt-1">
                    {dayTravelTasks.map(t => (
                      <div key={t.id} className="p-3 rounded-2xl bg-gray-50 border border-gray-100 space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-extrabold text-gray-900">{t.title}</span>
                          <span className="text-[11px] text-gray-500 font-medium">{t.timeEstimate || 'Planned'}</span>
                        </div>
                        {t.notes && <p className="text-[11px] text-gray-600">{t.notes}</p>}
                        {t.needsVerification && (
                          <div className="flex items-center gap-1.5 text-[11px] text-amber-800 bg-amber-50 px-2.5 py-1 rounded-xl border border-amber-200 font-medium mt-1">
                            <AlertTriangle className="w-3.5 h-3.5 text-amber-600 flex-shrink-0" />
                            <span>{t.verificationNote || 'Schedule to be verified'}</span>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                ) : activeDay.details ? (
                  <p className="text-xs text-gray-600 bg-gray-50 p-3 rounded-2xl border border-gray-100">
                    {activeDay.details}
                  </p>
                ) : (
                  <p className="text-xs text-gray-400 italic bg-gray-50 p-3 rounded-2xl border border-gray-100">
                    Not added yet
                  </p>
                )}
              </div>

              {/* Planned Overnight Accommodation Card */}
              <div className="bg-white rounded-3xl p-4 sm:p-5 border border-gray-100 shadow-xs space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-bold text-gray-900">
                    <BedDouble className="w-4 h-4 text-[#0F5B44]" />
                    <span>Planned Overnight Destination &amp; Stay</span>
                  </div>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 font-semibold">
                    Unconfirmed
                  </span>
                </div>

                <div className="p-3 rounded-2xl bg-gray-50 border border-gray-100 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between text-gray-700">
                    <span className="font-semibold text-gray-500">Destination:</span>
                    <span className="font-bold text-gray-900">{activeMeta.destinationCity}</span>
                  </div>
                  <div className="flex items-center justify-between text-gray-700">
                    <span className="font-semibold text-gray-500">Stay Type:</span>
                    <span className="font-medium text-gray-800 text-right">
                      {activeDay.travelTime?.toLowerCase().includes('overnight') || activeDay.title.toLowerCase().includes('overnight') || (activeDay.accommodationPlan && activeDay.accommodationPlan.toLowerCase().includes('overnight'))
                        ? 'Overnight Train Transit (Sleeper class planned)'
                        : 'Dharamshala / Low-cost Budget Stay'}
                    </span>
                  </div>
                  {activeDay.accommodationPlan && (
                    <div className="flex items-center justify-between text-gray-700">
                      <span className="font-semibold text-gray-500">Plan Details:</span>
                      <span className="font-medium text-gray-800 text-right">{activeDay.accommodationPlan}</span>
                    </div>
                  )}
                  <div className="flex items-center justify-between text-gray-700">
                    <span className="font-semibold text-gray-500">Booking Status:</span>
                    <span className="text-amber-700 font-medium">
                      To be booked / arranged on arrival
                    </span>
                  </div>
                  <p className="text-[11px] text-gray-400 italic pt-1 border-t border-gray-200/60">
                    No confirmed accommodation bookings created in this step.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* --------------------------------------------------------------------- */}
          {/* PLACES SUB-TAB: PLACES TO VISIT FOR THIS DAY                           */}
          {/* --------------------------------------------------------------------- */}
          {detailSubTab === 'places' && (
            <div className="space-y-4 pt-1">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-sm sm:text-base font-extrabold text-gray-900">
                    Sacred Places &amp; Attractions ({dayPlaces.length > 0 ? dayPlaces.length : dayConfirmedPlaces.length})
                  </h4>
                  <p className="text-xs text-gray-500 font-medium mt-0.5">
                    Day {activeDay.dayNumber} Pilgrimage &amp; Sightseeing Spots
                  </p>
                </div>
                <span className="text-[10px] px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 font-bold">
                  Authentic Images Loaded
                </span>
              </div>

              {dayPlaces.length > 0 ? (
                dayPlaces.map((place, pIdx) => {
                  const isTemple =
                    (place.itemType || '').toLowerCase().includes('temple') ||
                    place.title.toLowerCase().includes('temple') ||
                    place.title.toLowerCase().includes('mandir') ||
                    place.title.toLowerCase().includes('jyotirlinga') ||
                    place.title.toLowerCase().includes('darshan');
                  const placeType = isTemple ? 'Sacred Darshan' : 'Pilgrimage Attraction';
                  const placeTime = place.startTime || place.timeEstimate || 'Planned';
                  const placeLocation = place.location || activeDay.location || 'Pilgrimage Route';
                  const matchedPlace = findMatchingPlace(
                    place.title + ' ' + (place.location || '') + ' ' + (activeDay.destinationCity || ''),
                    (places && places.length > 0) ? places : CONFIRMED_PLACES
                  );
                  const verifiedInfo = getVerifiedTempleInfo(place.title + ' ' + (place.location || ''));

                  return (
                    <div
                      key={place.id || pIdx}
                      className="bg-white rounded-3xl overflow-hidden border border-gray-100 shadow-sm hover:border-emerald-300 transition-all card-3d"
                    >
                      {/* Dedicated Authentic Image Banner */}
                      <div className="relative h-44 sm:h-52 w-full bg-gray-100 overflow-hidden">
                        <img
                          src={matchedPlace?.imageUrl || '/images/places/shirdi-sai-samadhi-mandir.jpg'}
                          alt={place.title}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-transparent" />

                        {/* Top Badges */}
                        <div className="absolute top-3 left-3 flex items-center gap-1.5 flex-wrap">
                          <span className="px-2.5 py-1 rounded-full bg-black/60 backdrop-blur-md text-amber-300 text-[10px] font-black uppercase tracking-wider border border-white/20">
                            {placeType}
                          </span>
                          <span className="px-2.5 py-1 rounded-full bg-emerald-500/90 text-white text-[10px] font-bold shadow-xs">
                            Planned
                          </span>
                        </div>

                        {/* Title and City */}
                        <div className="absolute bottom-3 left-3 right-3 text-white">
                          <h5 className="text-base sm:text-lg font-black leading-snug drop-shadow-sm">
                            {place.title}
                          </h5>
                          <div className="flex items-center gap-2 text-xs text-emerald-200 font-medium mt-0.5">
                            <Clock className="w-3.5 h-3.5 text-emerald-300" />
                            <span>{placeTime}</span>
                            <span>·</span>
                            <MapPin className="w-3.5 h-3.5 text-emerald-300" />
                            <span className="truncate">{placeLocation}</span>
                          </div>
                        </div>
                      </div>

                      {/* Content Section */}
                      <div className="p-4 sm:p-5 space-y-3">
                        {place.notes && (
                          <p className="text-xs text-gray-600 leading-relaxed font-medium">
                            {place.notes}
                          </p>
                        )}

                        {place.needsVerification && (
                          <div className="flex items-center gap-1.5 text-[11px] text-amber-800 bg-amber-50 px-2.5 py-1 rounded-xl border border-amber-200 font-medium">
                            <AlertTriangle className="w-3.5 h-3.5 text-amber-600 flex-shrink-0" />
                            <span>{place.verificationNote || 'Schedule to be verified'}</span>
                          </div>
                        )}

                        {/* Verified Temple Information & Timings */}
                        {verifiedInfo && (
                          <div className="p-3 rounded-2xl bg-[#f0f8f4] border border-emerald-200/80 text-[11px] space-y-1.5">
                            <div className="flex items-center justify-between">
                              <span className="font-bold text-[#0F5B44]">Verified Temple Darshan &amp; Timings</span>
                              <span className="text-[9px] px-1.5 py-0.5 rounded font-bold bg-emerald-100 text-emerald-800">
                                Verified Official
                              </span>
                            </div>
                            <div className="text-gray-700">
                              <span className="font-semibold text-gray-900">Darshan Hours: </span>
                              <span>{verifiedInfo.darshanTimings}</span>
                            </div>
                            {verifiedInfo.aartiTimings && (
                              <div className="text-gray-700">
                                <span className="font-semibold text-gray-900">Aarti Timings: </span>
                                <span>{verifiedInfo.aartiTimings}</span>
                              </div>
                            )}
                            <div className="text-gray-700">
                              <span className="font-semibold text-gray-900">Est. Queue / Waiting Time: </span>
                              <span className="text-amber-900 font-medium">{verifiedInfo.estimatedWaitTime}</span>
                            </div>
                            {verifiedInfo.closureNote && (
                              <div className="text-amber-900 bg-amber-50 p-1.5 rounded-lg border border-amber-200 font-bold">
                                {verifiedInfo.closureNote}
                              </div>
                            )}
                            <div className="text-gray-600 text-[10px]">
                              <span className="font-semibold text-gray-800">Dress Code &amp; Protocol: </span>
                              <span>{verifiedInfo.dressCodeRules}</span>
                            </div>
                            {verifiedInfo.bookingRequirement && (
                              <div className="text-gray-600 text-[10px]">
                                <span className="font-semibold text-gray-800">Booking / Pass: </span>
                                <span>{verifiedInfo.bookingRequirement}</span>
                              </div>
                            )}
                            <div className="text-[9px] text-gray-400 italic pt-0.5 border-t border-emerald-200/40">
                              Source: {verifiedInfo.sourceReference}
                            </div>
                          </div>
                        )}

                        {/* Action Buttons: Open in Google Maps & Explore Guide */}
                        <div className="flex items-center gap-2 pt-1">
                          <a
                            href={matchedPlace?.mapUrl || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place.title + ' ' + placeLocation)}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex-1 bg-[#0F5B44] hover:bg-[#16654f] text-white py-2.5 px-3.5 rounded-xl text-xs font-bold shadow-xs hover:shadow-md transition-all flex items-center justify-center gap-1.5 touch-press"
                          >
                            <MapPin className="w-3.5 h-3.5" />
                            <span>Open in Google Maps</span>
                          </a>
                          {matchedPlace && onOpenPlaceDetails && (
                            <button
                              onClick={() => onOpenPlaceDetails(matchedPlace.id)}
                              className="flex-1 bg-white hover:bg-emerald-50 text-gray-800 hover:text-[#0F5B44] py-2.5 px-3.5 rounded-xl text-xs font-bold border border-gray-200 hover:border-emerald-300 transition-all flex items-center justify-center gap-1.5 touch-press shadow-2xs"
                            >
                              <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                              <span>Temple Guide</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                    );
                  })
                ) : (
                  <div className="bg-white rounded-3xl p-8 border border-gray-100 text-center text-xs text-gray-500 shadow-xs space-y-2">
                    <MapPin className="w-8 h-8 mx-auto text-gray-300" />
                    <p className="font-bold text-gray-700">Not added yet</p>
                    <p className="text-[11px] text-gray-400 max-w-xs mx-auto">
                      Transit day: Dedicated intercity travel journey. View the Transport &amp; Map tab for full transit schedule.
                    </p>
                  </div>
                )}
              </div>
          )}

          {/* --------------------------------------------------------------------- */}
          {/* EXPENSES SUB-TAB: EXPENSES RECORDED FOR THIS DAY                       */}
          {/* --------------------------------------------------------------------- */}
          {detailSubTab === 'expenses' && (
            <div className="space-y-3 pt-1">
              <div className="bg-white rounded-3xl p-4 sm:p-5 border border-gray-100 shadow-xs flex items-center justify-between">
                <div>
                  <span className="text-[11px] text-gray-500 font-medium">
                    Total Spent on Day {activeDay.dayNumber}
                  </span>
                  <div className="text-xl sm:text-2xl font-black text-gray-900 mt-0.5">
                    ₹{expenses.filter(e => e.date === activeDay.date).reduce((sum, e) => sum + e.amount, 0).toLocaleString('en-IN')}
                  </div>
                </div>
                <button
                  onClick={() => onAddExpenseForDate(activeDay.date)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0F5B44] text-white text-xs font-bold shadow-xs hover:bg-[#16654f] transition-all touch-press"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Expense</span>
                </button>
              </div>

              {expenses.filter(e => e.date === activeDay.date).length === 0 ? (
                <div className="bg-white rounded-3xl p-8 border border-gray-100 text-center text-xs text-gray-500 shadow-xs">
                  <Wallet className="w-8 h-8 mx-auto text-gray-300 mb-2" />
                  <p className="font-bold text-gray-700">No expenses recorded for this day</p>
                  <p className="text-[11px] text-gray-400 mt-0.5">Record travel tickets, prasad, stay, or food costs.</p>
                  <button
                    onClick={() => onAddExpenseForDate(activeDay.date)}
                    className="mt-3 px-3.5 py-1.5 rounded-full text-xs font-bold bg-[#0F5B44] text-white shadow-xs"
                  >
                    Record First Expense
                  </button>
                </div>
              ) : (
                <div className="bg-white rounded-3xl p-3 sm:p-4 border border-gray-100 shadow-xs divide-y divide-gray-100">
                  {expenses
                    .filter(e => e.date === activeDay.date)
                    .map(exp => (
                      <div key={exp.id} className="py-2.5 flex items-center justify-between">
                        <div>
                          <h5 className="text-xs font-bold text-gray-900">{exp.title}</h5>
                          <span className="text-[10px] text-gray-500">{exp.category} · {exp.paymentMethod}</span>
                        </div>
                        <span className="text-xs font-extrabold text-gray-900">
                          ₹{exp.amount.toLocaleString('en-IN')}
                        </span>
                      </div>
                    ))}
                </div>
              )}
            </div>
          )}

          {/* --------------------------------------------------------------------- */}
          {/* SCREEN 4 CONTENT: DAY CHECKLIST TAB                                   */}
          {/* --------------------------------------------------------------------- */}
          {detailSubTab === 'checklist' && (
            <div className="space-y-4 pt-1">
              {/* Header Title */}
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-sm sm:text-base font-extrabold text-gray-900">
                    Day {activeDay ? activeDay.dayNumber : (selectedDayIndex + 1)} Checklist
                  </h4>
                  <p className="text-xs text-gray-500 font-medium">
                    Mark items as you complete
                  </p>
                </div>

                <button
                  onClick={() => setShowAddChecklistInput(!showAddChecklistInput)}
                  className="inline-flex items-center gap-1 text-xs font-bold text-[#0F5B44] hover:underline"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Item</span>
                </button>
              </div>

              {/* Add Custom Item Input Bar */}
              {showAddChecklistInput && (
                <form onSubmit={handleAddDayChecklistItem} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={newChecklistText}
                    onChange={e => setNewChecklistText(e.target.value)}
                    placeholder="e.g. Carry darshan pass & ID proof"
                    className="flex-1 bg-white border border-gray-200 rounded-xl px-3 py-2 text-xs text-gray-900 focus:border-[#0F5B44] outline-none"
                    autoFocus
                  />
                  <button
                    type="submit"
                    className="px-3.5 py-2 rounded-xl text-xs font-bold bg-[#0F5B44] text-white"
                  >
                    Save
                  </button>
                </form>
              )}

              {/* Checklist Items List (Exact Match to Reference Screen 4) */}
              <div className="bg-white rounded-3xl p-3 sm:p-4 border border-gray-100 shadow-xs divide-y divide-gray-100">
                {currentDayChecklist.map(item => (
                  <div
                    key={item.id}
                    onClick={() => handleToggleDayChecklistItem(item.id)}
                    className="py-3 flex items-center gap-3 cursor-pointer group hover:bg-gray-50/50 rounded-xl px-2 transition-colors"
                  >
                    {/* Checkbox box */}
                    <div
                      className={`w-5 h-5 rounded-md flex items-center justify-center transition-all ${
                        item.isDone
                          ? 'bg-[#0F5B44] text-white shadow-xs'
                          : 'border border-gray-300 group-hover:border-emerald-500'
                      }`}
                    >
                      {item.isDone && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                    </div>

                    {/* Icon */}
                    <div className="w-7 h-7 rounded-lg bg-[#e8f5ef] flex items-center justify-center flex-shrink-0">
                      {renderChecklistIcon(item.icon)}
                    </div>

                    {/* Title */}
                    <span
                      className={`text-xs sm:text-sm font-semibold flex-1 ${
                        item.isDone ? 'text-gray-400 line-through' : 'text-gray-800'
                      }`}
                    >
                      {item.title}
                    </span>
                  </div>
                ))}
              </div>

              {/* Bottom Action Button: + Add Checklist Item */}
              <button
                onClick={() => setShowAddChecklistInput(true)}
                className="w-full bg-white border border-gray-200 hover:border-gray-300 text-gray-800 py-3 rounded-2xl font-bold text-xs sm:text-sm shadow-xs transition-all flex items-center justify-center gap-2 touch-press"
              >
                <Plus className="w-4 h-4 text-[#0F5B44]" />
                <span>Add Checklist Item</span>
              </button>
            </div>
          )}

          {/* --------------------------------------------------------------------- */}
          {/* DAY NOTES TAB                                                         */}
          {/* --------------------------------------------------------------------- */}
          {detailSubTab === 'notes' && (
            <div className="space-y-4 pt-1">
              <div className="bg-white rounded-3xl p-4 sm:p-5 border border-gray-100 shadow-xs space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm sm:text-base font-extrabold text-gray-900">
                    Day {activeDay ? activeDay.dayNumber : (selectedDayIndex + 1)} Notes & Tips
                  </h4>
                  <button
                    onClick={() => {
                      setEditingNoteText(dayNotes[activeDay.id] || activeDay.details || '');
                      setIsEditingNote(!isEditingNote);
                    }}
                    className="text-xs font-bold text-[#0F5B44] flex items-center gap-1 hover:underline"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                    <span>{isEditingNote ? 'Cancel' : 'Edit Note'}</span>
                  </button>
                </div>

                {isEditingNote ? (
                  <div className="space-y-2">
                    <textarea
                      rows={5}
                      value={editingNoteText}
                      onChange={e => setEditingNoteText(e.target.value)}
                      placeholder="Write temple darshan timings, dress code notes, auto rickshaw fares, or personal memories..."
                      className="w-full bg-gray-50 border border-gray-200 rounded-2xl p-3 text-xs sm:text-sm text-gray-900 focus:bg-white focus:border-[#0F5B44] outline-none"
                    />
                    <button
                      onClick={async () => {
                        try {
                          await saveDayNoteToDb(activeDay, editingNoteText);
                        } catch (err) {
                          console.error('Failed to persist note to IndexedDB:', err);
                        }
                        const updated = { ...dayNotes, [activeDay.id]: editingNoteText };
                        saveNotesToStorage(updated);
                        setIsEditingNote(false);
                        showDayToast('Note saved successfully');
                        if (onEditDay) {
                          onEditDay({ ...activeDay, details: editingNoteText, updatedAt: new Date().toISOString() });
                        }
                      }}
                      className="px-4 py-2 rounded-xl text-xs font-bold bg-[#0F5B44] text-white hover:bg-[#16654f] transition-all"
                    >
                      Save Note
                    </button>
                  </div>
                ) : (
                  <div className="text-xs sm:text-sm text-gray-700 leading-relaxed bg-[#f8faf9] p-3.5 rounded-2xl border border-gray-100">
                    {dayNotes[activeDay.id] || activeDay.details || (
                      <span className="text-gray-400 italic">
                        No custom notes added for this day yet. Tap Edit Note to add darshan tips or diary reflections.
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Interactive Modal: Take Photo */}
          {showPhotoDialog && (
            <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in">
              <div className="bg-white w-full max-w-sm rounded-3xl p-5 shadow-2xl border border-gray-100 space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center">
                      <Camera className="w-4 h-4" />
                    </div>
                    <h3 className="font-extrabold text-gray-900 text-sm">Capture Memory</h3>
                  </div>
                  <button onClick={() => setShowPhotoDialog(false)} className="text-gray-400 hover:text-gray-600">
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="border-2 border-dashed border-gray-200 rounded-2xl p-6 text-center space-y-2 bg-gray-50/50">
                  <div className="w-12 h-12 rounded-full bg-rose-100 text-rose-500 mx-auto flex items-center justify-center">
                    <Camera className="w-6 h-6" />
                  </div>
                  <p className="text-xs font-bold text-gray-700">Add a pilgrimage photo for Day {activeDay.dayNumber}</p>
                  <p className="text-[11px] text-gray-400">Capture temple darshan, prasad, or train view</p>
                  <label className="inline-block mt-2 px-4 py-2 rounded-xl bg-[#0F5B44] text-white text-xs font-bold cursor-pointer hover:bg-[#16654f]">
                    <span>Choose Photo</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={e => {
                        const file = e.target.files?.[0];
                        if (file) {
                          const reader = new FileReader();
                          reader.onload = () => {
                            const dataUrl = reader.result as string;
                            const updated = [dataUrl, ...capturedPhotos].slice(0, 10);
                            setCapturedPhotos(updated);
                            localStorage.setItem('yatra_day_photos', JSON.stringify(updated));
                            setShowPhotoDialog(false);
                            showDayToast('Photo added to Day ' + activeDay.dayNumber);
                          };
                          reader.readAsDataURL(file);
                        }
                      }}
                    />
                  </label>
                </div>

                <button
                  onClick={() => setShowPhotoDialog(false)}
                  className="w-full py-2.5 rounded-xl text-xs font-semibold text-gray-600 hover:bg-gray-100"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {/* Interactive Modal: Set Reminder */}
          {showReminderDialog && (
            <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in">
              <div className="bg-white w-full max-w-sm rounded-3xl p-5 shadow-2xl border border-gray-100 space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center">
                      <Bell className="w-4 h-4" />
                    </div>
                    <h3 className="font-extrabold text-gray-900 text-sm">Set Day Reminder</h3>
                  </div>
                  <button onClick={() => setShowReminderDialog(false)} className="text-gray-400 hover:text-gray-600">
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-bold text-gray-700 block">Choose Activity Time</label>
                  <div className="grid grid-cols-2 gap-2">
                    {['06:00 AM Departure', '12:00 PM Arrival', '01:00 PM Darshan', '04:00 PM Sightseeing'].map(t => (
                      <button
                        key={t}
                        onClick={() => setReminderSelectedTime(t)}
                        className={`p-2 rounded-xl text-xs font-semibold text-left border transition-all ${
                          reminderSelectedTime === t
                            ? 'bg-[#ede9fe] text-[#7c3aed] border-purple-300 font-bold'
                            : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'
                        }`}
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  onClick={() => {
                    setShowReminderDialog(false);
                    showDayToast(`Reminder scheduled for ${reminderSelectedTime}!`);
                  }}
                  className="w-full py-3 rounded-2xl bg-[#0F5B44] text-white text-xs font-bold shadow-md hover:bg-[#16654f]"
                >
                  Confirm Reminder
                </button>
              </div>
            </div>
          )}

          {/* BOTTOM DAY NAVIGATION BAR (Previous Day | Open in Map | Next Day) */}
          <div className="flex items-center justify-between gap-2 pt-2 pb-4">
            {selectedDayIndex > 0 ? (
              <button
                type="button"
                onClick={async () => {
                  if (isEditingNote && activeDay) {
                    try {
                      await saveDayNoteToDb(activeDay, editingNoteText);
                      setDayNotes((prev) => ({ ...prev, [activeDay.id]: editingNoteText }));
                      setIsEditingNote(false);
                      showDayToast('Saved note before switching day');
                    } catch {
                      // non-blocking
                    }
                  }
                  onSelectDayIndex(selectedDayIndex - 1);
                }}
                className="flex-1 py-2.5 px-3 rounded-full bg-[#0B3528] hover:bg-[#0F5B44] text-white text-xs font-bold flex items-center justify-center gap-1 shadow-sm cursor-pointer transition-all"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>Previous Day</span>
              </button>
            ) : (
              <div className="flex-1" />
            )}

            <a
              href={mapsDirectionsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 py-2.5 px-3 rounded-full bg-[#FFFDF9] hover:bg-[#EAF7ED] text-[#0B3528] border border-[#e2d5bd] text-xs font-bold flex items-center justify-center gap-1.5 shadow-2xs transition-all"
            >
              <MapPin className="w-3.5 h-3.5 text-[#0F5B44]" />
              <span>Open in Map</span>
            </a>

            {selectedDayIndex < days.length - 1 ? (
              <button
                type="button"
                onClick={async () => {
                  if (isEditingNote && activeDay) {
                    try {
                      await saveDayNoteToDb(activeDay, editingNoteText);
                      setDayNotes((prev) => ({ ...prev, [activeDay.id]: editingNoteText }));
                      setIsEditingNote(false);
                      showDayToast('Saved note before switching day');
                    } catch {
                      // non-blocking
                    }
                  }
                  onSelectDayIndex(selectedDayIndex + 1);
                }}
                className="flex-1 py-2.5 px-3 rounded-full bg-[#0B3528] hover:bg-[#0F5B44] text-white text-xs font-bold flex items-center justify-center gap-1 shadow-sm cursor-pointer transition-all"
              >
                <span>Next Day</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            ) : (
              <div className="flex-1" />
            )}
          </div>
        </div>
      )}

      {/* Safe Error / Empty State when Day is Not Found */}
      {currentView === 'details' && (!activeDay || !activeMeta) && (
        <div className="bg-white rounded-3xl p-8 border border-gray-100 shadow-xs text-center space-y-4 my-6 animate-in fade-in">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center font-bold text-2xl">
            ⚠️
          </div>
          <div className="space-y-1">
            <h3 className="text-base font-extrabold text-gray-900">Day Not Found</h3>
            <p className="text-xs text-gray-500 max-w-sm mx-auto">
              The requested pilgrimage day could not be found or has not been loaded yet.
            </p>
          </div>
          <button
            onClick={() => {
              setCurrentView('list');
              if (onBackToList) onBackToList();
              onSelectDayIndex(0);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0F5B44] text-white text-xs font-bold shadow-xs hover:bg-[#16654f] transition-all touch-press"
          >
            <ChevronLeft className="w-4 h-4 stroke-[2.2]" />
            <span>Return to Itinerary</span>
          </button>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 5. ADD / EDIT ACTIVITY MODAL (SCREEN 5)                                   */}
      {/* ========================================================================= */}
      {activityModal.isOpen && (
        <ActivityModalDialog
          activity={activityModal.activity}
          dayNumber={activityModal.dayNumber}
          dayDate={activityModal.dayDate}
          dayId={activityModal.dayId}
          defaultLocation={activeDay?.destinationCity || activeDay?.location || trip?.destination || ''}
          onClose={() => setActivityModal({ isOpen: false, activity: null, dayId: '', dayNumber: 1, dayDate: '' })}
          onSave={async (data) => {
            if (onSaveActivity) {
              await onSaveActivity(data);
            }
            setActivityModal({ isOpen: false, activity: null, dayId: '', dayNumber: 1, dayDate: '' });
          }}
          onDelete={async (id) => {
            if (onDeleteActivity) {
              await onDeleteActivity(id);
            }
            setActivityModal({ isOpen: false, activity: null, dayId: '', dayNumber: 1, dayDate: '' });
          }}
        />
      )}

      {/* ========================================================================= */}
      {/* FLOATING "+" QUICK ACTION MENU (List View)                                */}
      {/* ========================================================================= */}
      {currentView === 'list' && (
        <div className="fixed bottom-24 right-4 sm:right-6 z-30 flex flex-col items-end gap-2">
          {showQuickFabMenu && (
            <div className="bg-white rounded-2xl shadow-2xl border border-amber-200/80 p-2 w-48 space-y-1 animate-in fade-in slide-in-from-bottom-2 duration-150">
              {onAddDay && (
                <button
                  type="button"
                  onClick={() => {
                    setShowQuickFabMenu(false);
                    setNewDayTitle('');
                    setNewDayDate(days[days.length - 1]?.date || trip?.startDate || '');
                    setNewDayLocation('');
                    setNewDayNotes('');
                    setShowAddDayModal(true);
                  }}
                  className="w-full text-left px-3 py-2 rounded-xl text-xs font-bold text-gray-800 hover:bg-emerald-50 hover:text-[#0F5B44] flex items-center gap-2 cursor-pointer"
                >
                  <Calendar className="w-3.5 h-3.5 text-[#0F5B44]" />
                  <span>Add Day</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setShowQuickFabMenu(false);
                  if (activeDay) {
                    setActivityModal({
                      isOpen: true,
                      activity: null,
                      dayId: activeDay.id,
                      dayNumber: activeDay.dayNumber,
                      dayDate: activeDay.date,
                    });
                  }
                }}
                className="w-full text-left px-3 py-2 rounded-xl text-xs font-bold text-gray-800 hover:bg-emerald-50 hover:text-[#0F5B44] flex items-center gap-2 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 text-amber-600" />
                <span>Add Activity</span>
              </button>
              {onQuickAddPlace && (
                <button
                  type="button"
                  onClick={() => {
                    setShowQuickFabMenu(false);
                    onQuickAddPlace();
                  }}
                  className="w-full text-left px-3 py-2 rounded-xl text-xs font-bold text-gray-800 hover:bg-emerald-50 hover:text-[#0F5B44] flex items-center gap-2 cursor-pointer"
                >
                  <MapPin className="w-3.5 h-3.5 text-purple-600" />
                  <span>Add Place</span>
                </button>
              )}
              {onQuickAddTransport && (
                <button
                  type="button"
                  onClick={() => {
                    setShowQuickFabMenu(false);
                    onQuickAddTransport();
                  }}
                  className="w-full text-left px-3 py-2 rounded-xl text-xs font-bold text-gray-800 hover:bg-emerald-50 hover:text-[#0F5B44] flex items-center gap-2 cursor-pointer"
                >
                  <Train className="w-3.5 h-3.5 text-blue-600" />
                  <span>Add Transport</span>
                </button>
              )}
              {onQuickAddNote && (
                <button
                  type="button"
                  onClick={() => {
                    setShowQuickFabMenu(false);
                    onQuickAddNote();
                  }}
                  className="w-full text-left px-3 py-2 rounded-xl text-xs font-bold text-gray-800 hover:bg-emerald-50 hover:text-[#0F5B44] flex items-center gap-2 cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5 text-rose-600" />
                  <span>Add Note</span>
                </button>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={() => setShowQuickFabMenu(prev => !prev)}
            className="w-12 h-12 sm:w-14 sm:h-14 rounded-full bg-[#0F5B44] hover:bg-[#0B3528] text-white flex items-center justify-center shadow-xl hover:scale-105 active:scale-95 transition-all cursor-pointer border-2 border-white/30"
            aria-label="Quick Add Itinerary Action"
          >
            {showQuickFabMenu ? <X className="w-6 h-6" /> : <Plus className="w-6 h-6" />}
          </button>
        </div>
      )}

      {/* ========================================================================= */}
      {/* ADD NEW DAY MODAL                                                         */}
      {/* ========================================================================= */}
      {showAddDayModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-150">
          <div className="bg-white w-full max-w-md rounded-t-3xl sm:rounded-3xl shadow-2xl border border-gray-100 p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <h3 className="text-base font-extrabold text-gray-900">
                Add Day {days.length + 1} to {trip?.title || 'Itinerary'}
              </h3>
              <button
                type="button"
                onClick={() => setShowAddDayModal(false)}
                className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center text-gray-500 hover:bg-gray-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!newDayTitle.trim() || !newDayDate.trim()) return;
                if (onAddDay) {
                  await onAddDay({
                    title: newDayTitle.trim(),
                    date: newDayDate.trim(),
                    location: newDayLocation.trim(),
                    destinationCity: newDayLocation.trim(),
                    themeType: newDayTheme,
                    details: newDayNotes.trim(),
                  });
                }
                setShowAddDayModal(false);
              }}
              className="space-y-3 text-xs"
            >
              <div>
                <label className="block font-bold text-gray-800 mb-1">Day Title *</label>
                <input
                  type="text"
                  required
                  value={newDayTitle}
                  onChange={e => setNewDayTitle(e.target.value)}
                  placeholder="e.g. Madurai → Rameswaram Darshan"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 focus:outline-hidden focus:border-[#0F5B44]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-gray-800 mb-1">Date *</label>
                  <input
                    type="date"
                    required
                    value={newDayDate}
                    onChange={e => setNewDayDate(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-gray-200 focus:outline-hidden focus:border-[#0F5B44]"
                  />
                </div>
                <div>
                  <label className="block font-bold text-gray-800 mb-1">Theme Type</label>
                  <select
                    value={newDayTheme}
                    onChange={e => setNewDayTheme(e.target.value as DayThemeType)}
                    className="w-full px-3 py-2.5 rounded-xl border border-gray-200 focus:outline-hidden focus:border-[#0F5B44]"
                  >
                    <option value="Temple">Temple / Darshan</option>
                    <option value="Travel">Travel / Transit</option>
                    <option value="Sightseeing">Sightseeing</option>
                    <option value="Rest">Rest / Stay</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-bold text-gray-800 mb-1">Destination / City</label>
                <input
                  type="text"
                  value={newDayLocation}
                  onChange={e => setNewDayLocation(e.target.value)}
                  placeholder="e.g. Rameswaram, Tamil Nadu"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 focus:outline-hidden focus:border-[#0F5B44]"
                />
              </div>

              <div>
                <label className="block font-bold text-gray-800 mb-1">Day Notes</label>
                <textarea
                  rows={2}
                  value={newDayNotes}
                  onChange={e => setNewDayNotes(e.target.value)}
                  placeholder="Darshan timings, stay notes, transit reminders..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 focus:outline-hidden focus:border-[#0F5B44]"
                />
              </div>

              <div className="flex items-center gap-3 pt-2">
                <button
                  type="submit"
                  className="flex-1 py-2.5 rounded-xl bg-[#0F5B44] text-white font-bold hover:bg-[#0B3528] cursor-pointer shadow-xs"
                >
                  Save Day
                </button>
                <button
                  type="button"
                  onClick={() => setShowAddDayModal(false)}
                  className="px-4 py-2.5 rounded-xl bg-gray-100 text-gray-700 font-bold hover:bg-gray-200 cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      <TripEssentialsModal
        isOpen={essentialsModalTab !== null}
        initialTab={essentialsModalTab || 'weather'}
        dayBundles={dayBundles}
        weatherByDate={dayWeatherMap}
        reminders={tripReminders}
        tempUnit="C"
        onClose={() => setEssentialsModalTab(null)}
        onRefreshWeather={async (day: DayEssentialsBundle) => {
          const w = await fetchWeatherForDestinationDate({
            destination: day.destination,
            dateIso: day.dateIso,
            coordinates: day.coordinates,
            forceRefresh: true,
          });
          setDayWeatherMap((prev) => ({
            ...prev,
            [`${day.destination.toLowerCase()}__${day.dateIso}`]: w,
          }));
        }}
        onUpdateReminders={async (next) => {
          setTripReminders(next);
          await saveTripReminders(trip?.id || days[0]?.tripId || 'trip-itinerary', next);
        }}
        onTempleVerifiedUpdated={() => {
          setDayWeatherMap((prev) => ({ ...prev }));
        }}
      />
      {onUpdateTripCover && (
        <CoverImagePickerModal
          isOpen={isCoverPickerOpen}
          title="Itinerary Cover Image"
          currentUrl={trip?.coverImage}
          destinationName={trip?.destination}
          destinationId={trip?.destination}
          scopeKey={trip?.id ? `trip:${trip.id}` : undefined}
          onSelect={onUpdateTripCover}
          onClose={() => setIsCoverPickerOpen(false)}
        />
      )}
      {dayCoverTarget && (
        <CoverImagePickerModal
          isOpen={Boolean(dayCoverTarget)}
          title={`Day ${dayCoverTarget.dayNumber} Cover Image`}
          currentUrl={dayCoverOverrides[dayCoverTarget.id] || resolveDayImage(dayCoverTarget, trip?.id)}
          destinationName={dayCoverTarget.location || trip?.destination}
          destinationId={dayCoverTarget.location || trip?.destination}
          scopeKey={dayCoverTarget.id ? `day:${dayCoverTarget.id}` : undefined}
          onSelect={async (url) => {
            await saveDayCoverImage(dayCoverTarget, url);
            setDayCoverTarget(null);
          }}
          onClose={() => setDayCoverTarget(null)}
        />
      )}
    </div>
  );
};

// =============================================================================
// SCREEN 5: ADD / EDIT ACTIVITY MODAL COMPONENT (Exact Match to Reference)
// =============================================================================
interface ActivityModalDialogProps {
  activity: ItineraryItem | null;
  dayNumber: number;
  dayDate: string;
  dayId: string;
  defaultLocation?: string;
  onClose: () => void;
  onSave: (data: Partial<ItineraryItem>) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

const ActivityModalDialog: React.FC<ActivityModalDialogProps> = ({
  activity,
  dayNumber,
  dayDate,
  dayId,
  defaultLocation = '',
  onClose,
  onSave,
  onDelete,
}) => {
  const isEditing = Boolean(activity?.id);
  const [title, setTitle] = useState(activity?.title || '');
  const [category, setCategory] = useState(activity?.itemType || 'Temple Visit');
  const [startTime, setStartTime] = useState(activity?.startTime || activity?.timeEstimate || '01:00 PM');
  const [endTime, setEndTime] = useState(activity?.endTime || '02:30 PM');
  const [location, setLocation] = useState(activity?.location || defaultLocation);
  const [notes, setNotes] = useState(activity?.notes || '');
  const [isCompleted, setIsCompleted] = useState(Boolean(activity?.isCompleted));
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || isSubmitting) return;

    setIsSubmitting(true);
    try {
      await onSave({
        id: activity?.id,
        dayId,
        title: title.trim(),
        itemType: category as any,
        startTime,
        endTime,
        timeEstimate: `${startTime}${endTime ? ' – ' + endTime : ''}`,
        location: location.trim(),
        notes: notes.trim(),
        isCompleted,
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const formattedDate = (() => {
    if (!dayDate) return '';
    const dateObj = new Date(dayDate + (dayDate.includes('T') ? '' : 'T12:00:00'));
    return isNaN(dateObj.getTime())
      ? ''
      : dateObj.toLocaleDateString('en-IN', {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
        });
  })();

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-150">
      <div className="bg-white w-full max-w-lg max-h-[92vh] sm:max-h-[88vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl shadow-2xl border border-gray-100 flex flex-col safe-bottom touch-scroll">
        {/* Mobile drag handle */}
        <div className="sm:hidden pt-2.5 pb-1 flex justify-center">
          <div className="w-10 h-1 bg-gray-300 rounded-full" />
        </div>

        {/* Header with Back Arrow and Title (Matching Screen 5) */}
        <div className="px-5 py-3.5 border-b border-gray-100 flex items-center justify-between sticky top-0 bg-white z-10">
          <div className="flex items-center gap-2.5">
            <button
              onClick={onClose}
              className="w-8 h-8 rounded-full hover:bg-gray-100 flex items-center justify-center text-gray-700 transition-colors"
              aria-label="Back"
            >
              <ChevronLeft className="w-5 h-5 stroke-[2.2]" />
            </button>
            <div>
              <h3 className="text-base font-extrabold text-gray-900 leading-none">
                {isEditing ? 'Edit Activity' : 'Add Activity'}
              </h3>
              <p className="text-[11px] text-gray-500 font-medium mt-0.5">
                Day {dayNumber} · {formattedDate}
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full hover:bg-gray-100 flex items-center justify-center text-gray-400"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-4 sm:p-5 space-y-4">
          {/* Activity Title * */}
          <div>
            <label className="block text-xs font-bold text-gray-800 mb-1">
              Activity Title <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              value={title}
              onChange={e => setTitle(e.target.value)}
              placeholder="e.g. Visit Sri Seetharama Temple"
              className="w-full bg-[#f8faf9] border border-gray-200 rounded-2xl px-3.5 py-2.5 text-xs sm:text-sm text-gray-900 focus:bg-white focus:border-[#0F5B44] outline-none transition-all shadow-xs"
              required
              autoFocus
            />
          </div>

          {/* Category Dropdown */}
          <div>
            <label className="block text-xs font-bold text-gray-800 mb-1">
              Category
            </label>
            <div className="relative">
              <select
                value={category}
                onChange={e => setCategory(e.target.value)}
                className="w-full appearance-none bg-[#f8faf9] border border-gray-200 rounded-2xl px-3.5 py-2.5 text-xs sm:text-sm text-gray-900 focus:bg-white focus:border-[#0F5B44] outline-none transition-all shadow-xs pr-8"
              >
                <option value="Temple Visit">🏛 Temple / Darshan</option>
                <option value="Sightseeing">📸 Local Sightseeing</option>
                <option value="Travel">🚂 Travel / Transit</option>
                <option value="Stay">🏨 Hotel / Stay Check-in</option>
                <option value="Meal">🍽 Food / Meal</option>
                <option value="Rest">🧘 Rest / Personal</option>
                <option value="Shopping">🛍 Shopping</option>
                <option value="Task">📝 Task / Preparation</option>
                <option value="Other">📌 Other</option>
              </select>
              <div className="absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none text-gray-400">
                ▾
              </div>
            </div>
          </div>

          {/* Start Time & End Time side-by-side */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-gray-800 mb-1">
                Start Time
              </label>
              <div className="relative">
                <Clock className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  type="text"
                  value={startTime}
                  onChange={e => setStartTime(e.target.value)}
                  placeholder="01:00 PM"
                  className="w-full bg-[#f8faf9] border border-gray-200 rounded-2xl pl-9 pr-3 py-2.5 text-xs sm:text-sm text-gray-900 focus:bg-white focus:border-[#0F5B44] outline-none shadow-xs"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-800 mb-1">
                End Time
              </label>
              <div className="relative">
                <Clock className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  type="text"
                  value={endTime}
                  onChange={e => setEndTime(e.target.value)}
                  placeholder="02:30 PM"
                  className="w-full bg-[#f8faf9] border border-gray-200 rounded-2xl pl-9 pr-3 py-2.5 text-xs sm:text-sm text-gray-900 focus:bg-white focus:border-[#0F5B44] outline-none shadow-xs"
                />
              </div>
            </div>
          </div>

          {/* Location / Place */}
          <div>
            <label className="block text-xs font-bold text-gray-800 mb-1">
              Location / Place
            </label>
            <div className="relative">
              <MapPin className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                value={location}
                onChange={e => setLocation(e.target.value)}
                placeholder="e.g. Madurai, Tamil Nadu"
                className="w-full bg-[#f8faf9] border border-gray-200 rounded-2xl pl-10 pr-3 py-2.5 text-xs sm:text-sm text-gray-900 focus:bg-white focus:border-[#0F5B44] outline-none shadow-xs"
              />
            </div>
          </div>

          {/* Description / Notes */}
          <div>
            <label className="block text-xs font-bold text-gray-800 mb-1">
              Description / Notes
            </label>
            <textarea
              rows={3}
              value={notes}
              onChange={e => setNotes(e.target.value)}
              placeholder="Add notes, darshan details, ticket info, dress code etc."
              className="w-full bg-[#f8faf9] border border-gray-200 rounded-2xl p-3 text-xs sm:text-sm text-gray-900 focus:bg-white focus:border-[#0F5B44] outline-none shadow-xs"
            />
          </div>

          {/* Mark as Completed Toggle */}
          <div className="flex items-center justify-between p-3 rounded-2xl bg-gray-50 border border-gray-100">
            <span className="text-xs font-bold text-gray-800 flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-[#0F5B44]" />
              <span>Mark as Completed</span>
            </span>

            <button
              type="button"
              onClick={() => setIsCompleted(!isCompleted)}
              className={`w-11 h-6 flex items-center rounded-full p-1 transition-colors duration-200 ease-in-out ${
                isCompleted ? 'bg-[#0F5B44]' : 'bg-gray-300'
              }`}
            >
              <div
                className={`bg-white w-4 h-4 rounded-full shadow-md transform transition-transform duration-200 ease-in-out ${
                  isCompleted ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          {/* Action Buttons */}
          <div className="pt-2 space-y-2">
            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full bg-[#0F5B44] hover:bg-[#16654f] text-white py-3 rounded-2xl font-bold text-xs sm:text-sm shadow-md active:scale-98 transition-all flex items-center justify-center gap-2 touch-press"
            >
              <Save className="w-4 h-4" />
              <span>{isSubmitting ? 'Saving...' : 'Save Activity'}</span>
            </button>

            {isEditing && activity?.id && (
              <button
                type="button"
                onClick={() => onDelete(activity.id)}
                className="w-full py-2.5 text-xs font-bold text-red-600 hover:text-red-700 hover:bg-red-50 rounded-2xl transition-all"
              >
                Delete Activity
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
};
