'use client';

import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  Bookmark,
  Bot,
  Briefcase,
  CalendarPlus,
  ChevronDown,
  ChevronRight,
  Compass,
  Download,
  Home,
  Landmark,
  Map,
  MapPin,
  MessageSquare,
  Search,
  Sparkles,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { ATLAS_DESTINATIONS, AtlasDestination } from '@/lib/atlas-data';
import { TranslationKey } from '@/lib/i18n';
import { useTranslation } from '@/lib/use-translation';

const NAV_TRANSLATION_KEY: Partial<Record<ExploreNavPageId, TranslationKey>> = {
  home: 'home',
  'my-trips': 'myTripHistory',
  'explore-bharat': 'exploreIndia',
  'india-3d-map': 'map3d',
  'pilgrimage-journeys': 'pilgrimage',
  'plan-trip': 'planTrip',
  'travel-resources': 'travelResources',
  'travel-tools': 'travelTools',
  'ai-assistant': 'aiAssistant',
  'group-trips': 'groups',
  community: 'community',
  'saved-bookmarks': 'savedBookmarks',
  'offline-downloads': 'offlineDownloads',
  'travel-life': 'travelLife',
};

export type ExploreNavPageId =
  | 'home'
  | 'my-trips'
  | 'explore-bharat'
  | 'india-3d-map'
  | 'pilgrimage-journeys'
  | 'ai-trip-import'
  | 'plan-trip'
  | 'travel-resources'
  | 'travel-tools'
  | 'ai-assistant'
  | 'group-trips'
  | 'community'
  | 'saved-bookmarks'
  | 'offline-downloads'
  | 'travel-life';

interface NavItem {
  id: ExploreNavPageId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: string;
  hasDot?: boolean;
  keywords: string;
}

interface NavCategory {
  id: string;
  title: string;
  items: NavItem[];
}

const MAIN_ITEMS: NavItem[] = [
  { id: 'home', label: 'Home', icon: Home, keywords: 'home main dashboard start' },
  { id: 'my-trips', label: 'My Trip History', icon: Briefcase, keywords: 'my trip history all journeys library' },
];

const NAV_CATEGORIES: NavCategory[] = [
  {
    id: 'discover',
    title: 'DISCOVER BHARAT',
    items: [
      {
        id: 'explore-bharat',
        label: 'Explore Bharat',
        icon: Compass,
        keywords: 'explore india destinations states atlas',
      },
      {
        id: 'india-3d-map',
        label: 'Bharat 3D Interactive Map',
        icon: Map,
        badge: '3D',
        keywords: '3d map interactive atlas pins',
      },
      {
        id: 'pilgrimage-journeys',
        label: 'Pilgrimage & Spiritual Journeys',
        icon: Landmark,
        keywords: 'pilgrimage temples jyotirlinga char dham spiritual',
      },
    ],
  },
  {
    id: 'plan',
    title: 'PLAN & TRAVEL',
    items: [
      {
        id: 'ai-trip-import',
        label: 'Create trip from AI plan',
        icon: Sparkles,
        badge: 'NEW',
        keywords: 'ai trip import chatgpt prompt paste itinerary',
      },
      {
        id: 'plan-trip',
        label: 'Plan a Trip',
        icon: CalendarPlus,
        keywords: 'create new trip plan itinerary',
      },
      {
        id: 'travel-resources',
        label: 'Travel Resources',
        icon: BookOpen,
        keywords: 'booking hub trains flights hotels darshan resources',
      },
      {
        id: 'travel-tools',
        label: 'Travel Tools',
        icon: Wrench,
        keywords: 'tools sos safety emergency weather currency',
      },
    ],
  },
  {
    id: 'social',
    title: 'TRAVEL WITH OTHERS',
    items: [
      {
        id: 'ai-assistant',
        label: 'AI Travel Assistant',
        icon: Bot,
        badge: 'AI',
        keywords: 'ai assistant planner itinerary generator',
      },
      {
        id: 'group-trips',
        label: 'Group Trips & Expense Splitting',
        icon: Users,
        keywords: 'groups split expenses family friends',
      },
      {
        id: 'community',
        label: 'NIKDHARA Community',
        icon: MessageSquare,
        hasDot: true,
        keywords: 'community stories travelers feed',
      },
    ],
  },
  {
    id: 'discoveries',
    title: 'YOUR DISCOVERIES',
    items: [
      {
        id: 'saved-bookmarks',
        label: 'Saved & Bookmarks',
        icon: Bookmark,
        keywords: 'saved bookmarks wishlist plans',
      },
      {
        id: 'offline-downloads',
        label: 'Downloads & Offline Places',
        icon: Download,
        keywords: 'downloads offline cached maps documents',
      },
      {
        id: 'travel-life',
        label: 'My Travel Life',
        icon: BarChart3,
        keywords: 'travel life stats visited states memories',
      },
    ],
  },
];

interface ExploreNavDrawerProps {
  isOpen: boolean;
  activePage: ExploreNavPageId;
  onClose: () => void;
  onSelectPage: (page: ExploreNavPageId, destination?: AtlasDestination) => void;
}

export const ExploreNavDrawer: React.FC<ExploreNavDrawerProps> = ({
  isOpen,
  activePage,
  onClose,
  onSelectPage,
}) => {
  const { lang, t } = useTranslation();
  const [searchQuery, setSearchQuery] = useState('');
  const [collapsedCategories, setCollapsedCategories] = useState<Record<string, boolean>>({});

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredMain = useMemo(() => {
    if (!normalizedQuery) return MAIN_ITEMS;
    return MAIN_ITEMS.filter(
      (item) =>
        item.label.toLowerCase().includes(normalizedQuery) ||
        item.keywords.includes(normalizedQuery)
    );
  }, [normalizedQuery]);

  const filteredCategories = useMemo(() => {
    if (!normalizedQuery) return NAV_CATEGORIES;
    return NAV_CATEGORIES.map((cat) => ({
      ...cat,
      items: cat.items.filter(
        (item) =>
          item.label.toLowerCase().includes(normalizedQuery) ||
          item.keywords.includes(normalizedQuery) ||
          cat.title.toLowerCase().includes(normalizedQuery)
      ),
    })).filter((cat) => cat.items.length > 0);
  }, [normalizedQuery]);

  const matchingDestinations = useMemo(() => {
    if (normalizedQuery.length < 2) return [];
    return ATLAS_DESTINATIONS.filter(
      (d) =>
        d.name.toLowerCase().includes(normalizedQuery) ||
        d.state.toLowerCase().includes(normalizedQuery) ||
        (d.category || '').toLowerCase().includes(normalizedQuery)
    ).slice(0, 5);
  }, [normalizedQuery]);

  if (!isOpen) return null;

  const toggleCategory = (catId: string) => {
    setCollapsedCategories((prev) => ({ ...prev, [catId]: !prev[catId] }));
  };

  const handleItemClick = (id: ExploreNavPageId, dest?: AtlasDestination) => {
    onSelectPage(id, dest);
    onClose();
  };

  const renderNavRow = (item: NavItem) => {
    const Icon = item.icon;
    const isActive = activePage === item.id;
    const labelKey = NAV_TRANSLATION_KEY[item.id];
    const displayLabel = lang !== 'en' && labelKey ? t(labelKey) : item.label;
    return (
      <button
        key={item.id}
        type="button"
        onClick={() => handleItemClick(item.id)}
        className={`w-full px-3 py-2 rounded-xl flex items-center justify-between gap-2 text-left transition-all cursor-pointer ${
          isActive
            ? 'bg-[#D7EFDC] text-[#0B3528] font-black shadow-2xs'
            : 'text-[#192722] hover:bg-[#F4ECDC]/80 font-bold'
        }`}
      >
        <span className="flex items-center gap-2.5 min-w-0">
          <span className="relative shrink-0">
            <Icon className={`w-4 h-4 ${isActive ? 'text-[#0B3528]' : 'text-[#0F5B44]'}`} />
            {item.hasDot && (
              <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-rose-500 ring-1 ring-[#FFFBF2]" />
            )}
          </span>
          <span className="text-[12.5px] truncate">{displayLabel}</span>
          {item.badge && (
            <span className="px-2 py-0.5 rounded-full bg-[#0B3528] text-white text-[9px] font-black tracking-wide shrink-0">
              {item.badge}
            </span>
          )}
        </span>
        {!isActive && <ChevronRight className="w-3.5 h-3.5 text-[#5f7268] shrink-0" />}
      </button>
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex" role="dialog" aria-modal="true" aria-label="Explore and Travel Navigation">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/45 backdrop-blur-[1px]"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Left Slide-In Drawer */}
      <aside className="relative z-10 w-[86%] max-w-[350px] h-full bg-[#FFFBF2] border-r border-[#d4a359]/60 shadow-2xl flex flex-col overflow-hidden animate-in slide-in-from-left duration-200">
        {/* Top Scenic NIKDHARA Header */}
        <div className="relative pt-3 pb-3 px-4 overflow-hidden bg-[#FAF5EA] border-b border-[#e2d5bd]/60 shrink-0">
          <img
            src="/images/flow/my-trips-hero-hq.jpg"
            alt=""
            aria-hidden="true"
            className="absolute inset-0 w-full h-full object-cover object-center opacity-45 pointer-events-none"
          />
          <div
            className="absolute inset-0 pointer-events-none"
            style={{
              background:
                'linear-gradient(180deg, rgba(250,245,234,0.88) 0%, rgba(250,245,234,0.55) 65%, rgba(255,251,242,0.95) 100%)',
            }}
          />

          <div className="relative z-10 flex items-start justify-between gap-2">
            <div className="w-7" aria-hidden="true" />
            <div className="flex flex-col items-center text-center">
              <div className="flex items-center gap-1.5">
                <svg className="w-6 h-4 text-[#0c4030]" viewBox="0 0 100 45" fill="none" aria-hidden="true">
                  <path
                    d="M10 40 L35 15 L50 28 L72 8 L95 40 Z"
                    stroke="#0c4030"
                    strokeWidth="4.5"
                    fill="none"
                  />
                  <path d="M72 8 L72 2" stroke="#d97706" strokeWidth="3" />
                  <path d="M72 2 Q78 4 82 2 Q78 8 72 7 Z" fill="#ea580c" />
                </svg>
                <span className="text-lg font-black text-[#0B3528] tracking-[0.1em] font-serif leading-none">
                  NIKDHARA
                </span>
              </div>
              <p className="text-[8.5px] font-bold text-[#2b4c3f] tracking-[0.08em] uppercase mt-1">
                THE JOURNEY THROUGH EVERY LANDSCAPE OF BHARAT
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Navigation Menu"
              className="w-7 h-7 rounded-full bg-white/85 hover:bg-white text-[#0B3528] flex items-center justify-center shadow-2xs cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Search Navigation Bar */}
          <div className="relative z-10 mt-3">
            <Search className="w-3.5 h-3.5 text-[#5f7268] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search features, places, tools..."
              aria-label="Search navigation"
              className="w-full pl-8.5 pr-8 py-2 rounded-xl bg-white/95 border border-[#dfd2ba] text-xs font-medium text-[#192722] placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-[#0B3528]/20"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear navigation search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-[#0B3528] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Scrollable Navigation Sections */}
        <nav className="flex-1 overflow-y-auto px-3 py-2.5 space-y-3" aria-label="Main navigation">
          {/* MAIN */}
          {filteredMain.length > 0 && (
            <div className="space-y-1">
              <p className="px-2 text-[10px] font-black tracking-wider text-[#5f7268] uppercase">
                MAIN
              </p>
              <div className="space-y-0.5">{filteredMain.map(renderNavRow)}</div>
            </div>
          )}

          {/* EXPANDABLE CATEGORIES */}
          {filteredCategories.map((category) => {
            const isCollapsed = Boolean(collapsedCategories[category.id]) && !normalizedQuery;
            return (
              <div key={category.id} className="space-y-1 pt-1 border-t border-[#e2d5bd]/60">
                <button
                  type="button"
                  onClick={() => toggleCategory(category.id)}
                  className="w-full px-2 py-1 flex items-center justify-between text-left cursor-pointer group"
                >
                  <span className="flex items-center gap-1.5">
                    <span className="w-1 h-3.5 rounded-full bg-[#0B3528]" />
                    <span className="text-[10.5px] font-black tracking-wider text-[#0F5B44] uppercase">
                      {category.title}
                    </span>
                  </span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 text-[#5f7268] transition-transform ${
                      isCollapsed ? '-rotate-90' : ''
                    }`}
                  />
                </button>
                {!isCollapsed && (
                  <div className="space-y-0.5">{category.items.map(renderNavRow)}</div>
                )}
              </div>
            );
          })}

          {matchingDestinations.length > 0 && (
            <div className="space-y-1 pt-1 border-t border-[#e2d5bd]/60">
              <p className="px-2 text-[10px] font-black tracking-wider text-[#0F5B44] uppercase">
                MATCHING DESTINATIONS
              </p>
              <div className="space-y-0.5">
                {matchingDestinations.map((dest) => (
                  <button
                    key={dest.id}
                    type="button"
                    onClick={() => handleItemClick('explore-bharat', dest)}
                    className="w-full px-3 py-2 rounded-xl flex items-center justify-between gap-2 text-left text-[#192722] hover:bg-[#F4ECDC]/80 cursor-pointer"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <MapPin className="w-3.5 h-3.5 text-[#b47b18] shrink-0" />
                      <span className="text-xs font-bold truncate">{dest.name}</span>
                      <span className="text-[10px] text-[#5f7268] truncate">({dest.state})</span>
                    </span>
                    <ChevronRight className="w-3.5 h-3.5 text-[#5f7268] shrink-0" />
                  </button>
                ))}
              </div>
            </div>
          )}

          {filteredMain.length === 0 &&
            filteredCategories.length === 0 &&
            matchingDestinations.length === 0 && (
              <div className="text-center py-6 space-y-2">
                <p className="text-xs text-[#5f7268] font-medium">
                  No matching features or destinations found.
                </p>
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="px-3 py-1 rounded-full bg-[#F4ECDC] text-[#0B3528] text-[11px] font-bold cursor-pointer"
                >
                  Clear search
                </button>
              </div>
            )}
        </nav>

        {/* Bottom Heritage Silhouette */}
        <div className="relative h-12 w-full overflow-hidden bg-[#FFFBF2] pointer-events-none select-none shrink-0 border-t border-[#e2d5bd]/40">
          <svg
            viewBox="0 0 1200 180"
            preserveAspectRatio="xMidYMax slice"
            className="w-full h-full block"
            aria-hidden="true"
          >
            <path d="M0,130 Q200,70 420,115 T860,95 L1200,115 L1200,180 L0,180 Z" fill="#D5E3D8" opacity="0.8" />
            <g transform="translate(230, 50)" fill="#B7CBBF" opacity="0.9">
              <rect x="0" y="18" width="60" height="62" rx="2" />
              <path d="M18,80 L18,46 A12,12 0 0,1 42,46 L42,80 Z" fill="#FFFBF2" />
            </g>
            <g transform="translate(520, 30)" fill="#B7CBBF" opacity="0.9">
              <rect x="20" y="65" width="130" height="45" />
              <path d="M52,65 Q85,12 118,65 Z" />
            </g>
            <path d="M0,152 Q260,120 560,148 T1200,138 L1200,180 L0,180 Z" fill="#32694C" opacity="0.85" />
            <path d="M0,168 Q340,148 700,164 T1200,154 L1200,180 L0,180 Z" fill="#174732" />
          </svg>
        </div>
      </aside>
    </div>
  );
};

export default ExploreNavDrawer;
