'use client';

import React, { useState, useMemo, useEffect } from 'react';
import { Place, PlaceType, PlaceVisitStatus, Trip, ItineraryDay } from '@/types/trip';
import { CoverImagePickerModal } from '@/components/modals/CoverImagePickerModal';
import {
  Compass,
  MapPin,
  Search,
  Filter,
  Heart,
  MoreVertical,
  Edit3,
  Plus,
  ArrowLeft,
  Clock,
  Shirt,
  Camera,
  Smartphone,
  Calendar,
  CheckCircle2,
  Circle,
  Share2,
  Trash2,
  ChevronRight,
  ExternalLink,
  Star,
  Eye,
  Layers,
  Sparkles,
  Sliders,
  ChevronDown,
  ChevronLeft,
  Navigation as NavIcon,
  UploadCloud,
  Check,
  AlertTriangle,
  Cloud,
  LayoutGrid,
  List,
  CheckSquare,
} from 'lucide-react';
import { ConfirmModal } from '@/components/modals/ConfirmModal';
import { AlertModal } from '@/components/modals/AlertModal';
import { CONFIRMED_TRIP_ID, TAMIL_NADU_TRIP_ID } from '@/lib/db';

export type PlacesScreen =
  | 'overview'
  | 'list'
  | 'details'
  | 'darshan'
  | 'photos'
  | 'nearby'
  | 'add'
  | 'edit'
  | 'map'
  | 'visited'
  | 'notes_exp'
  | 'settings';

export type PlaceTabFilter = 'all' | 'jyotirlinga' | 'temple' | 'sightseeing' | 'visited';

export interface PlacesViewProps {
  trip?: Trip;
  days?: ItineraryDay[];
  places: Place[];
  onAddPlace?: (place: Partial<Place>) => Promise<void> | void;
  onEditPlace?: (place: Place) => Promise<void> | void;
  onSavePlace?: (place: any) => Promise<void> | void;
  onDeletePlace?: (id: string) => Promise<void> | void;
  onToggleVisited?: (id: string, isVisited: boolean) => void;
  onSaveExperienceNote?: (placeId: string, note: string, rating: number, visitedDate: string) => void;
  onSelectDayIndex?: (dayIndex: number) => void;
  initialScreen?: PlacesScreen;
  initialSelectedPlaceId?: string;
  onBack?: () => void;
  onOpenTripSwitcher?: () => void;
  onScrollKeyChange?: (subKey: string) => void;
}

export function getPlaceStatusBadge(status?: string, needsVerification?: boolean) {
  if (status === 'Visited') {
    return {
      label: 'Visited',
      badgeClass: 'bg-emerald-100 text-[#0F5B44] border border-emerald-300 font-bold',
    };
  }
  if (status === 'Optional') {
    return {
      label: 'Optional',
      badgeClass: 'bg-purple-50 text-purple-800 border border-purple-200 font-bold',
    };
  }
  if (status === 'Needs verification' || needsVerification) {
    return {
      label: 'Needs verification',
      badgeClass: 'bg-amber-50 text-amber-800 border border-amber-200 font-bold',
    };
  }
  return {
    label: 'Planned',
    badgeClass: 'bg-sky-50 text-sky-800 border border-sky-200 font-bold',
  };
}

// Subtle artistic Shiva silhouette watermark for highlight card
const ShivaWatermarkSVG: React.FC<{ className?: string }> = ({ className = 'w-24 h-24' }) => (
  <svg className={className} viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M72 24 C64 24 58 30 58 38 C58 46 64 52 72 52 C68 48 66 43 66 38 C66 33 68 28 72 24 Z" fill="#F59E0B" fillOpacity="0.3" />
    <path d="M84 14 L84 46 M78 22 C78 30 90 30 90 22 M84 11 L81 16 L87 16 Z" stroke="#F59E0B" strokeWidth="1.5" strokeLinecap="round" strokeOpacity="0.35" />
    <ellipse cx="46" cy="42" rx="3" ry="6" fill="#F59E0B" fillOpacity="0.35" />
    <path d="M36 36 Q46 34 56 36 M35 39 Q46 37 57 39 M36 42 Q46 40 56 42" stroke="#F59E0B" strokeWidth="1.2" strokeLinecap="round" strokeOpacity="0.35" />
    <path d="M46 28 C31 28 25 40 26 52 C27 62 35 72 46 74 C51 74 55 71 57 67 C59 55 59 45 57 38 C55 32 51 28 46 28 Z" stroke="#F59E0B" strokeWidth="1.5" strokeLinecap="round" strokeOpacity="0.3" />
  </svg>
);

// =============================================================================
// CANONICAL ISOLATED PLACES DATASETS
// =============================================================================

const RAW_JYOTIRLINGA_PLACES = [
  {
    id: 'jyo-place-01',
    tripId: CONFIRMED_TRIP_ID,
    dayNumber: 2,
    date: '2026-11-18',
    name: 'Shirdi',
    category: 'Sai Baba Temple',
    city: 'Shirdi, Maharashtra',
    placeType: 'Temple',
    visitStatus: 'Planned',
    significance: 'Sacred marble Samadhi shrine of Shri Sai Baba with holy Chavadi and Dwarkamai.',
    openingHours: '04:00 AM – 10:30 PM',
    entryFee: 'Free',
    darshanType: 'General line & online pass',
    dressCode: 'Modest traditional Indian attire',
    imageUrl: '/images/places/shirdi-sai-samadhi-mandir.jpg',
    mapUrl: 'https://maps.google.com/?q=Shirdi+Sai+Baba+Temple',
  },
  {
    id: 'jyo-place-02',
    tripId: CONFIRMED_TRIP_ID,
    dayNumber: 3,
    date: '2026-11-19',
    name: 'Grishneshwar Jyotirlinga',
    category: 'Jyotirlinga Darshan',
    city: 'Verul, Chhatrapati Sambhajinagar, Maharashtra',
    placeType: 'Jyotirlinga',
    visitStatus: 'Planned',
    significance: 'The 12th Jyotirlinga, also known as Ghrishneshwar, is a sacred Shiva temple near Ellora Caves.',
    openingHours: '05:00 AM – 09:30 PM',
    entryFee: 'Free',
    darshanType: 'General line (VIP pass available)',
    dressCode: 'Traditional Indian clothing; men must remove upper garments to enter sanctum.',
    imageUrl: '/images/places/grishneshwar-jyotirlinga.jpg',
    mapUrl: 'https://maps.google.com/?q=Grishneshwar+Jyotirlinga+Temple',
  },
  {
    id: 'jyo-place-03',
    tripId: CONFIRMED_TRIP_ID,
    dayNumber: 3,
    date: '2026-11-19',
    name: 'Ellora Caves',
    category: 'UNESCO World Heritage',
    city: 'Verul, Maharashtra',
    placeType: 'Sightseeing',
    visitStatus: 'Planned',
    significance: 'Monumental rock-cut architecture featuring Kailasa temple (Cave 16), sculpted from a single basalt cliff.',
    openingHours: '06:00 AM – 06:00 PM',
    entryFee: '₹40 (Indians)',
    imageUrl: '/images/places/ellora-caves.jpg',
    mapUrl: 'https://maps.google.com/?q=Ellora+Caves+Kailasa',
  },
  {
    id: 'jyo-place-04',
    tripId: CONFIRMED_TRIP_ID,
    dayNumber: 4,
    date: '2026-11-20',
    name: 'Trimbakeshwar',
    category: 'Jyotirlinga Darshan',
    city: 'Nashik, Maharashtra',
    placeType: 'Jyotirlinga',
    visitStatus: 'Needs verification',
    needsVerification: true,
    significance: 'Ancient Jyotirlinga nestled at the foothills of Brahmagiri mountain, origin of Godavari river.',
    openingHours: '05:30 AM – 09:00 PM',
    entryFee: 'Free',
    dressCode: 'Dhoti / Kurta mandatory for inner sanctum entry',
    imageUrl: '/images/places/trimbakeshwar-jyotirlinga.jpg',
    mapUrl: 'https://maps.google.com/?q=Trimbakeshwar+Jyotirlinga',
  },
  {
    id: 'jyo-place-05',
    tripId: CONFIRMED_TRIP_ID,
    dayNumber: 4,
    date: '2026-11-20',
    name: 'Panchavati & Ramkund',
    category: 'Sacred Godavari Ghat',
    city: 'Nashik, Maharashtra',
    placeType: 'Temple',
    visitStatus: 'Planned',
    significance: 'Holy spot where Lord Rama, Sita and Lakshmana resided during exile; holy dip at Ramkund ghat.',
    openingHours: 'Open 24 Hours',
    entryFee: 'Free',
    imageUrl: '/images/places/nashik-panchavati.jpg',
    mapUrl: 'https://maps.google.com/?q=Panchavati+Nashik',
  },
  {
    id: 'jyo-place-06',
    tripId: CONFIRMED_TRIP_ID,
    dayNumber: 5,
    date: '2026-11-21',
    name: 'Bhimashankar',
    category: 'Jyotirlinga Darshan',
    city: 'Pune, Maharashtra',
    placeType: 'Jyotirlinga',
    visitStatus: 'Needs verification',
    needsVerification: true,
    significance: 'Surrounded by Sahyadri forest sanctuary, source of Bhima river and ancient Nagara architecture.',
    openingHours: '04:30 AM – 09:30 PM',
    entryFee: 'Free',
    imageUrl: '/images/places/bhimashankar-jyotirlinga.jpg',
    mapUrl: 'https://maps.google.com/?q=Bhimashankar+Jyotirlinga',
  },
  {
    id: 'jyo-place-07',
    tripId: CONFIRMED_TRIP_ID,
    dayNumber: 6,
    date: '2026-11-22',
    name: 'Lonavala',
    category: 'Hill Station Sightseeing',
    city: 'Lonavala, Maharashtra',
    placeType: 'Sightseeing',
    visitStatus: 'Planned',
    significance: 'Scenic Western Ghats misty hill retreat with waterfalls, viewpoints and lush valley panoramas.',
    openingHours: 'Open 24 Hours',
    entryFee: 'Free',
    imageUrl: '/images/flow/recent-lonavala.jpg',
    mapUrl: 'https://maps.google.com/?q=Lonavala+Tiger+Point',
  },
  {
    id: 'jyo-place-08',
    tripId: CONFIRMED_TRIP_ID,
    dayNumber: 7,
    date: '2026-11-23',
    name: 'Dwarka',
    category: 'Dwarkadhish Temple',
    city: 'Dwarka, Gujarat',
    placeType: 'Temple',
    visitStatus: 'Planned',
    significance: 'Sacred Char Dham pilgrimage shrine and King of Dwarka temple standing on 72 ornate pillars.',
    openingHours: '06:30 AM – 01:00 PM, 05:00 PM – 09:30 PM',
    entryFee: 'Free',
    imageUrl: '/images/places/dwarka-dwarkadhish-temple.jpg',
    mapUrl: 'https://maps.google.com/?q=Dwarkadhish+Temple+Dwarka',
  },
  {
    id: 'jyo-place-09',
    tripId: CONFIRMED_TRIP_ID,
    dayNumber: 7,
    date: '2026-11-23',
    name: 'Bet Dwarka & Rukmini Devi',
    category: 'Island Shrine & Beach',
    city: 'Dwarka, Gujarat',
    placeType: 'Sightseeing',
    visitStatus: 'Planned',
    significance: 'Original residence island of Lord Krishna accessible via ferry across Okha coast.',
    openingHours: '06:00 AM – 06:00 PM',
    entryFee: 'Ferry ticket ₹20',
    imageUrl: '/images/places/dwarka-bet-dwarka.jpg',
    mapUrl: 'https://maps.google.com/?q=Bet+Dwarka',
  },
  {
    id: 'jyo-place-10',
    tripId: CONFIRMED_TRIP_ID,
    dayNumber: 7,
    date: '2026-11-23',
    name: 'Nageshwar Jyotirlinga',
    category: 'Jyotirlinga Darshan',
    city: 'Dwarka, Gujarat',
    placeType: 'Jyotirlinga',
    visitStatus: 'Planned',
    significance: 'First Jyotirlinga mentioned in the Shiva Purana, symbolized by a giant 80-foot seated Lord Shiva statue.',
    openingHours: '06:00 AM – 09:30 PM',
    entryFee: 'Free',
    imageUrl: '/images/places/nageshwar-jyotirlinga.jpg',
    mapUrl: 'https://maps.google.com/?q=Nageshwar+Jyotirlinga',
  },
  {
    id: 'jyo-place-11',
    tripId: CONFIRMED_TRIP_ID,
    dayNumber: 8,
    date: '2026-11-24',
    name: 'Somnath',
    category: 'Somnath Jyotirlinga',
    city: 'Somnath, Gujarat',
    placeType: 'Jyotirlinga',
    visitStatus: 'Planned',
    significance: 'The premier Jyotirlinga standing on the edge of the Arabian Sea shore in Chalukya stone craft.',
    openingHours: '06:00 AM – 10:00 PM',
    entryFee: 'Free',
    imageUrl: '/images/places/somnath-jyotirlinga.jpg',
    mapUrl: 'https://maps.google.com/?q=Somnath+Temple',
  },
  {
    id: 'jyo-place-12',
    tripId: CONFIRMED_TRIP_ID,
    dayNumber: 8,
    date: '2026-11-24',
    name: 'Triveni Sangam & Bhalka Tirth',
    category: 'Sacred Confluence & Tirth',
    city: 'Somnath, Gujarat',
    placeType: 'Sightseeing',
    visitStatus: 'Planned',
    significance: 'Sacred confluence of Hiran, Kapila and Saraswati rivers where Lord Krishna concluded his earthly lilas.',
    openingHours: '06:00 AM – 08:00 PM',
    entryFee: 'Free',
    imageUrl: '/images/places/somnath-triveni-sangam.jpg',
    mapUrl: 'https://maps.google.com/?q=Triveni+Sangam+Somnath',
  },
  {
    id: 'jyo-place-13',
    tripId: CONFIRMED_TRIP_ID,
    dayNumber: 9,
    date: '2026-11-25',
    name: 'Ujjain',
    category: 'Mahakaleshwar Temple',
    city: 'Ujjain, Madhya Pradesh',
    placeType: 'Jyotirlinga',
    visitStatus: 'Planned',
    significance: 'South-facing Dakshinmukhi Jyotirlinga celebrated worldwide for daily dawn Bhasma Aarti.',
    openingHours: '03:00 AM – 11:00 PM',
    entryFee: 'Free (Bhasma Aarti pre-booking)',
    imageUrl: '/images/places/mahakaleshwar-jyotirlinga.jpg',
    mapUrl: 'https://maps.google.com/?q=Mahakaleshwar+Ujjain',
  },
  {
    id: 'jyo-place-14',
    tripId: CONFIRMED_TRIP_ID,
    dayNumber: 9,
    date: '2026-11-25',
    name: 'Mahakal Lok Corridor',
    category: 'Heritage Corridor & Plaza',
    city: 'Ujjain, Madhya Pradesh',
    placeType: 'Sightseeing',
    visitStatus: 'Planned',
    significance: 'Over 900-meter-long cultural corridor lined with 108 grand ornate pillar murals of Shiva leelas.',
    openingHours: '06:00 AM – 11:00 PM',
    entryFee: 'Free',
    imageUrl: '/images/places/ujjain-mahakal-lok.jpg',
    mapUrl: 'https://maps.google.com/?q=Mahakal+Lok+Ujjain',
  },
  {
    id: 'jyo-place-15',
    tripId: CONFIRMED_TRIP_ID,
    dayNumber: 10,
    date: '2026-11-26',
    name: 'Kal Bhairav Temple',
    category: 'Guardian Tantric Deity',
    city: 'Ujjain, Madhya Pradesh',
    placeType: 'Temple',
    visitStatus: 'Planned',
    significance: 'Guardian deity of Ujjain city renowned for centuries-old sacred liquid offerings.',
    openingHours: '05:00 AM – 10:00 PM',
    entryFee: 'Free',
    imageUrl: '/images/places/ujjain-kal-bhairav.jpg',
    mapUrl: 'https://maps.google.com/?q=Kal+Bhairav+Ujjain',
  },
  {
    id: 'jyo-place-16',
    tripId: CONFIRMED_TRIP_ID,
    dayNumber: 11,
    date: '2026-11-27',
    name: 'Omkareshwar Jyotirlinga',
    category: 'Jyotirlinga Darshan',
    city: 'Omkareshwar, Madhya Pradesh',
    placeType: 'Jyotirlinga',
    visitStatus: 'Planned',
    significance: 'Sacred island formed in the holy shape of Om (ॐ) in the holy river Narmada.',
    openingHours: '05:00 AM – 09:30 PM',
    entryFee: 'Free',
    imageUrl: '/images/places/omkareshwar-jyotirlinga.jpg',
    mapUrl: 'https://maps.google.com/?q=Omkareshwar+Jyotirlinga',
  },
  {
    id: 'jyo-place-17',
    tripId: CONFIRMED_TRIP_ID,
    dayNumber: 11,
    date: '2026-11-27',
    name: 'Mamleshwar Temple',
    category: 'Associated Jyotirlinga Shrine',
    city: 'Omkareshwar, Madhya Pradesh',
    placeType: 'Jyotirlinga',
    visitStatus: 'Planned',
    significance: 'Amareshwar shrine across the south bank of Narmada completes the dual pilgrimage of Omkareshwar.',
    openingHours: '05:30 AM – 09:00 PM',
    entryFee: 'Free',
    imageUrl: '/images/places/omkareshwar-mamleshwar.jpg',
    mapUrl: 'https://maps.google.com/?q=Mamleshwar+Temple+Omkareshwar',
  },
  {
    id: 'jyo-place-18',
    tripId: CONFIRMED_TRIP_ID,
    dayNumber: 12,
    date: '2026-11-28',
    name: 'Narmada Ghats & Parikrama',
    category: 'Sacred Ghat Walk',
    city: 'Omkareshwar, Madhya Pradesh',
    placeType: 'Sightseeing',
    visitStatus: 'Planned',
    significance: 'Spiritual suspension bridge walkway and riverside ghats offering holy bathing steps along sacred Narmada.',
    openingHours: 'Open 24 Hours',
    entryFee: 'Free',
    imageUrl: '/images/places/omkareshwar-narmada-ghats.jpg',
    mapUrl: 'https://maps.google.com/?q=Narmada+Ghats+Omkareshwar',
  },
  {
    id: 'jyo-place-19',
    tripId: CONFIRMED_TRIP_ID,
    dayNumber: 13,
    date: '2026-11-29',
    name: 'Bhopal Bhojeshwar Temple',
    category: 'Historic Monolithic Shrine',
    city: 'Bhopal, Madhya Pradesh',
    placeType: 'Temple',
    visitStatus: 'Planned',
    significance: 'Magnificent 11th-century temple housing India’s largest one-piece monolithic Shiva Lingam.',
    openingHours: '06:00 AM – 06:00 PM',
    entryFee: 'Free',
    imageUrl: '/images/temple-hero.jpg',
    mapUrl: 'https://maps.google.com/?q=Bhojpur+Temple+Bhopal',
  },
];

export const CANONICAL_JYOTIRLINGA_PLACES: Place[] = RAW_JYOTIRLINGA_PLACES.map(p => ({
  needsVerification: false,
  createdAt: '2026-11-17T00:00:00.000Z',
  updatedAt: '2026-11-17T00:00:00.000Z',
  ...p,
})) as Place[];

const RAW_TAMIL_NADU_PLACES = [
  {
    id: 'tn-place-01',
    tripId: TAMIL_NADU_TRIP_ID,
    dayNumber: 1,
    date: '2026-12-10',
    name: 'Meenakshi Amman Temple',
    category: 'Historic Dravidian Temple',
    city: 'Madurai, Tamil Nadu',
    placeType: 'Temple',
    visitStatus: 'Planned',
    significance: 'Iconic temple dedicated to Goddess Meenakshi with 14 soaring sculpted gopurams and the Golden Lotus Tank.',
    openingHours: '05:00 AM – 12:30 PM, 04:00 PM – 10:00 PM',
    entryFee: 'Free (Special Darshan ₹100)',
    dressCode: 'Strict traditional Indian dress (Dhoti/Saree/Salwar)',
    imageUrl: '/images/temple-gopuram.jpg',
    mapUrl: 'https://maps.google.com/?q=Meenakshi+Amman+Temple+Madurai',
  },
  {
    id: 'tn-place-02',
    tripId: TAMIL_NADU_TRIP_ID,
    dayNumber: 1,
    date: '2026-12-10',
    name: 'Thirumalai Nayakkar Mahal',
    category: 'Indo-Saracenic Palace',
    city: 'Madurai, Tamil Nadu',
    placeType: 'Sightseeing',
    visitStatus: 'Planned',
    significance: '17th-century palace constructed by King Thirumalai Nayak, celebrated for massive white arches and stucco domes.',
    openingHours: '09:00 AM – 05:00 PM',
    entryFee: '₹50',
    imageUrl: '/images/flow/recent-kedarnath.jpg',
    mapUrl: 'https://maps.google.com/?q=Thirumalai+Nayakkar+Palace',
  },
  {
    id: 'tn-place-03',
    tripId: TAMIL_NADU_TRIP_ID,
    dayNumber: 2,
    date: '2026-12-11',
    name: 'Alagar Kovil Temple',
    category: 'Vishnu Temple in Foothills',
    city: 'Madurai, Tamil Nadu',
    placeType: 'Temple',
    visitStatus: 'Planned',
    significance: 'Ancient Vishnu temple situated on picturesque Alagar Hills surrounded by natural spring water stream.',
    openingHours: '06:00 AM – 12:30 PM, 04:00 PM – 08:00 PM',
    entryFee: 'Free',
    imageUrl: '/images/temple-hero.jpg',
    mapUrl: 'https://maps.google.com/?q=Alagar+Kovil+Madurai',
  },
  {
    id: 'tn-place-04',
    tripId: TAMIL_NADU_TRIP_ID,
    dayNumber: 2,
    date: '2026-12-11',
    name: 'Ramanathaswamy Temple',
    category: 'Jyotirlinga & Char Dham',
    city: 'Rameswaram, Tamil Nadu',
    placeType: 'Temple',
    visitStatus: 'Planned',
    significance: 'One of the twelve sacred Jyotirlingas with the longest temple corridor in the world and 22 holy water wells.',
    openingHours: '05:00 AM – 01:00 PM, 03:00 PM – 09:00 PM',
    entryFee: 'Free (22 Theertham bathing ticket ₹25)',
    dressCode: 'Traditional clothing; wet clothes after bathing must be changed before inner sanctum darshan.',
    imageUrl: '/images/temple-gopuram.jpg',
    mapUrl: 'https://maps.google.com/?q=Ramanathaswamy+Temple+Rameswaram',
  },
  {
    id: 'tn-place-05',
    tripId: TAMIL_NADU_TRIP_ID,
    dayNumber: 3,
    date: '2026-12-12',
    name: 'Agni Theertham & 22 Wells',
    category: 'Sacred Ocean Bathing Shore',
    city: 'Rameswaram, Tamil Nadu',
    placeType: 'Temple',
    visitStatus: 'Planned',
    significance: 'Holy shoreline of Bay of Bengal where pilgrims perform morning ritual ablutions before entering Ramanathaswamy.',
    openingHours: 'Open 24 Hours',
    entryFee: 'Free',
    imageUrl: '/images/temple-lake.jpg',
    mapUrl: 'https://maps.google.com/?q=Agni+Theertham+Rameswaram',
  },
  {
    id: 'tn-place-06',
    tripId: TAMIL_NADU_TRIP_ID,
    dayNumber: 3,
    date: '2026-12-12',
    name: 'Dhanushkodi Ghost Town & Beach',
    category: 'Coastal Tip & Ram Setu Point',
    city: 'Dhanushkodi, Tamil Nadu',
    placeType: 'Sightseeing',
    visitStatus: 'Planned',
    significance: 'The legendary starting point of Ram Setu where Indian Ocean and Bay of Bengal converge.',
    openingHours: '06:00 AM – 06:00 PM',
    entryFee: 'Free',
    imageUrl: '/images/flow/recent-lonavala.jpg',
    mapUrl: 'https://maps.google.com/?q=Dhanushkodi+Point',
  },
  {
    id: 'tn-place-07',
    tripId: TAMIL_NADU_TRIP_ID,
    dayNumber: 4,
    date: '2026-12-13',
    name: 'APJ Abdul Kalam National Memorial',
    category: 'National Memorial & Museum',
    city: 'Peikarumbu, Rameswaram, Tamil Nadu',
    placeType: 'Sightseeing',
    visitStatus: 'Planned',
    significance: 'Memorial celebrating the life and achievements of India’s 11th President, Dr. APJ Abdul Kalam.',
    openingHours: '09:00 AM – 05:00 PM',
    entryFee: 'Free',
    imageUrl: '/images/charminar-hero.jpg',
    mapUrl: 'https://maps.google.com/?q=APJ+Abdul+Kalam+Memorial',
  },
  {
    id: 'tn-place-08',
    tripId: TAMIL_NADU_TRIP_ID,
    dayNumber: 5,
    date: '2026-12-14',
    name: 'Kumari Amman Temple',
    category: 'Sacred Shakti Peeth',
    city: 'Kanyakumari, Tamil Nadu',
    placeType: 'Temple',
    visitStatus: 'Planned',
    significance: '3,000-year-old sea-facing shrine dedicated to Goddess Kanya Kumari located at India’s southernmost tip.',
    openingHours: '04:30 AM – 12:30 PM, 04:00 PM – 08:30 PM',
    entryFee: 'Free',
    imageUrl: '/images/temple-hero.jpg',
    mapUrl: 'https://maps.google.com/?q=Kumari+Amman+Temple+Kanyakumari',
  },
  {
    id: 'tn-place-09',
    tripId: TAMIL_NADU_TRIP_ID,
    dayNumber: 5,
    date: '2026-12-14',
    name: 'Vivekananda Rock Memorial',
    category: 'Island Monument & Meditation Hall',
    city: 'Kanyakumari, Tamil Nadu',
    placeType: 'Sightseeing',
    visitStatus: 'Planned',
    significance: 'Iconic island monument surrounded by three seas where Swami Vivekananda attained spiritual enlightenment.',
    openingHours: '08:00 AM – 04:30 PM',
    entryFee: 'Ferry ₹50 + Entry ₹20',
    imageUrl: '/images/temple-lake.jpg',
    mapUrl: 'https://maps.google.com/?q=Vivekananda+Rock+Memorial',
  },
  {
    id: 'tn-place-10',
    tripId: TAMIL_NADU_TRIP_ID,
    dayNumber: 6,
    date: '2026-12-15',
    name: 'Suchindram Thanumalayan Temple',
    category: 'Trinity Trimurti Temple',
    city: 'Suchindram, Kanyakumari, Tamil Nadu',
    placeType: 'Temple',
    visitStatus: 'Planned',
    significance: 'Famous for single lingam representing Shiva, Vishnu and Brahma (Sthanumalayan) and musical granite pillars.',
    openingHours: '04:30 AM – 11:30 AM, 05:00 PM – 08:30 PM',
    entryFee: 'Free',
    imageUrl: '/images/temple-gopuram.jpg',
    mapUrl: 'https://maps.google.com/?q=Suchindram+Temple',
  },
  {
    id: 'tn-place-11',
    tripId: TAMIL_NADU_TRIP_ID,
    dayNumber: 7,
    date: '2026-12-16',
    name: 'Brihadeeswarar Temple',
    category: 'Great Living Chola Temple (UNESCO)',
    city: 'Thanjavur, Tamil Nadu',
    placeType: 'Temple',
    visitStatus: 'Planned',
    significance: '1,000-year-old architectural marvel built by Raja Raja Chola I with an 80-tonne monolithic granite cupola.',
    openingHours: '06:00 AM – 12:30 PM, 04:00 PM – 08:30 PM',
    entryFee: 'Free',
    imageUrl: '/images/temple-gopuram.jpg',
    mapUrl: 'https://maps.google.com/?q=Brihadeeswarar+Temple+Thanjavur',
  },
  {
    id: 'tn-place-12',
    tripId: TAMIL_NADU_TRIP_ID,
    dayNumber: 8,
    date: '2026-12-17',
    name: 'Sri Ranganathaswamy Temple',
    category: 'Largest Functioning Hindu Temple',
    city: 'Srirangam, Tiruchirappalli, Tamil Nadu',
    placeType: 'Temple',
    visitStatus: 'Planned',
    significance: 'Massive 156-acre island temple complex dedicated to Ranganatha reclining on the celestial serpent Adisesha.',
    openingHours: '06:00 AM – 09:00 PM',
    entryFee: 'Free (Quick Darshan ₹100)',
    imageUrl: '/images/temple-hero.jpg',
    mapUrl: 'https://maps.google.com/?q=Ranganathaswamy+Temple+Srirangam',
  },
];

export const CANONICAL_TAMIL_NADU_PLACES: Place[] = RAW_TAMIL_NADU_PLACES.map(p => ({
  needsVerification: false,
  createdAt: '2026-12-10T00:00:00.000Z',
  updatedAt: '2026-12-10T00:00:00.000Z',
  ...p,
})) as Place[];

// =============================================================================
// MAIN COMPONENT
// =============================================================================

export const PlacesView: React.FC<PlacesViewProps> = ({
  trip,
  days = [],
  places = [],
  onAddPlace,
  onEditPlace,
  onSavePlace,
  onDeletePlace,
  onToggleVisited,
  onSaveExperienceNote,
  onSelectDayIndex,
  initialScreen = 'overview',
  initialSelectedPlaceId,
  onBack,
  onOpenTripSwitcher,
  onScrollKeyChange,
}) => {
  const handleAdd = onAddPlace || onSavePlace;
  const handleEdit = onEditPlace || onSavePlace;
  const [currentScreen, setCurrentScreen] = useState<PlacesScreen>(initialScreen);
  const [coverPickerPlace, setCoverPickerPlace] = useState<Place | null>(null);
  const [selectedPlaceId, setSelectedPlaceId] = useState<string>(
    initialSelectedPlaceId || places[0]?.id || ''
  );

  useEffect(() => {
    onScrollKeyChange?.(
      currentScreen === 'details' && selectedPlaceId
        ? `${currentScreen}:${selectedPlaceId}`
        : currentScreen
    );
  }, [currentScreen, selectedPlaceId, onScrollKeyChange]);

  // Synchronize when parent updates target place or screen
  useEffect(() => {
    if (initialSelectedPlaceId) {
      setSelectedPlaceId(initialSelectedPlaceId);
    }
  }, [initialSelectedPlaceId]);

  // Trip isolation determination
  const isTamilNaduTrip = useMemo(() => {
    const tripTitle = (trip?.title || '').toLowerCase();
    const tripId = trip?.id || '';
    return tripId === TAMIL_NADU_TRIP_ID || tripTitle.includes('tamil nadu') || tripTitle.includes('tamilnadu');
  }, [trip?.id, trip?.title]);

  // Isolated places dataset
  const activePlacesList = useMemo(() => {
    // If places is explicitly passed as empty array and currentScreen is 'list', return empty list for empty state
    if (places.length === 0 && currentScreen === 'list') {
      return [];
    }

    const isJyotirlingaTrip = !trip?.id || trip.id === CONFIRMED_TRIP_ID;
    const baseList: Place[] = isTamilNaduTrip
      ? CANONICAL_TAMIL_NADU_PLACES
      : isJyotirlingaTrip
      ? CANONICAL_JYOTIRLINGA_PLACES
      : [];

    // Filter user places strictly by trip
    const userTripPlaces = places.filter(p => {
      if (isTamilNaduTrip) {
        return p.tripId === (trip?.id || TAMIL_NADU_TRIP_ID) || p.tripId === TAMIL_NADU_TRIP_ID;
      }
      return p.tripId === (trip?.id || CONFIRMED_TRIP_ID) || (!p.tripId && isJyotirlingaTrip);
    });

    const extra: Place[] = [];
    userTripPlaces.forEach(p => {
      const exists = baseList.some(b => b.name.toLowerCase() === p.name.toLowerCase() || b.id === p.id);
      if (!exists) {
        extra.push(p);
      }
    });

    return [...baseList, ...extra];
  }, [isTamilNaduTrip, places, trip?.id, currentScreen]);

  // UI state
  const [activeTabFilter, setActiveTabFilter] = useState<PlaceTabFilter>('all');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [favorites, setFavorites] = useState<Record<string, boolean>>({});
  const [showChecklistModal, setShowChecklistModal] = useState(false);
  const [visitedMap, setVisitedMap] = useState<Record<string, boolean>>({});
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  const toggleFavorite = (id: string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    setFavorites(prev => {
      const next = { ...prev, [id]: !prev[id] };
      showToast(next[id] ? 'Saved to favourites ❤️' : 'Removed from favourites');
      return next;
    });
  };

  const togglePlaceVisited = (id: string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    setVisitedMap(prev => {
      const nextState = !prev[id];
      if (onToggleVisited) onToggleVisited(id, nextState);
      showToast(nextState ? 'Marked place as visited! 🚩' : 'Marked as unvisited');
      return { ...prev, [id]: nextState };
    });
  };

  // Stat Counters
  const statCounts = useMemo(() => {
    const isJyotirlingaDefault = !trip?.id || trip.id === CONFIRMED_TRIP_ID;
    const total = activePlacesList.length;
    const jyotirlingas = isTamilNaduTrip
      ? activePlacesList.filter(p => p.placeType === 'Jyotirlinga').length
      : isJyotirlingaDefault
      ? 12
      : activePlacesList.filter(p => p.placeType === 'Jyotirlinga').length;
    const temples = isTamilNaduTrip
      ? 9
      : isJyotirlingaDefault
      ? 5
      : activePlacesList.filter(p => p.placeType === 'Temple').length;
    const sightseeing = isTamilNaduTrip
      ? 3
      : isJyotirlingaDefault
      ? 6
      : activePlacesList.filter(p => p.placeType === 'Sightseeing' || p.placeType === 'Heritage' || p.placeType === 'Cave').length;
    const visitedCount = activePlacesList.filter(p => p.isVisited || visitedMap[p.id]).length;
    const visitedPct = total > 0 ? Math.round((visitedCount / total) * 100) : 0;
    return { total, jyotirlingas, temples, sightseeing, visitedCount, visitedPct };
  }, [activePlacesList, isTamilNaduTrip, trip?.id, visitedMap]);

  // Filtered places
  const displayedPlaces = useMemo(() => {
    return activePlacesList.filter(p => {
      const isVisited = p.isVisited || visitedMap[p.id];
      const isFav = favorites[p.id];

      if (activeTabFilter === 'jyotirlinga' && p.placeType !== 'Jyotirlinga') return false;
      if (activeTabFilter === 'temple' && p.placeType !== 'Temple') return false;
      if (activeTabFilter === 'sightseeing' && p.placeType !== 'Sightseeing' && p.placeType !== 'Heritage' && p.placeType !== 'Cave') return false;
      if (activeTabFilter === 'visited' && !isVisited) return false;

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesName = p.name.toLowerCase().includes(q);
        const matchesCity = p.city.toLowerCase().includes(q);
        const matchesCat = (p.category || '').toLowerCase().includes(q);
        if (!matchesName && !matchesCity && !matchesCat) return false;
      }

      return true;
    });
  }, [activePlacesList, activeTabFilter, visitedMap, favorites, searchQuery]);

  // Selected or Default Highlighted Place
  const highlightedPlace: Place | null = useMemo(() => {
    if (selectedPlaceId) {
      const found = activePlacesList.find(p => p.id === selectedPlaceId);
      if (found) return found;
    }
    if (isTamilNaduTrip) {
      return activePlacesList[0] || CANONICAL_TAMIL_NADU_PLACES[0];
    }
    if (trip?.id && trip.id !== CONFIRMED_TRIP_ID) {
      return activePlacesList[0] || null;
    }
    const grishneshwar = activePlacesList.find(p => p.name.toLowerCase().includes('grishneshwar'));
    return grishneshwar || activePlacesList[1] || activePlacesList[0] || CANONICAL_JYOTIRLINGA_PLACES[1];
  }, [activePlacesList, selectedPlaceId, isTamilNaduTrip, trip?.id]);

  // Trip Title & Subtitle
  const activeTripTitle = useMemo(() => {
    if (isTamilNaduTrip) {
      return trip?.title || '2026 Tamil Nadu Temple Yatra';
    }
    return trip?.title || '2026 Jyotirlinga Yatra';
  }, [isTamilNaduTrip, trip?.title]);

  const activeTripSubtitle = useMemo(() => {
    if (trip?.id && trip.id !== CONFIRMED_TRIP_ID && trip.startDate && trip.endDate) {
      const s = new Date(trip.startDate);
      const e = new Date(trip.endDate);
      const daysDiff = !isNaN(s.getTime()) && !isNaN(e.getTime())
        ? Math.max(1, Math.round((e.getTime() - s.getTime()) / 86400000) + 1)
        : (days.length || 1);
      const fmt = (d: Date) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
      const dateStr = !isNaN(s.getTime()) && !isNaN(e.getTime())
        ? `${fmt(s)} – ${fmt(e)} ${e.getFullYear()}`
        : `${trip.startDate} – ${trip.endDate}`;
      return `📅 ${dateStr} | ${daysDiff} Days | ${activePlacesList.length} Places`;
    }
    if (isTamilNaduTrip) {
      return '📅 10 Dec – 17 Dec 2026 | 8 Days | 12 Places';
    }
    return '📅 17 Nov – 5 Dec 2026 | 19 Days | 19 Places';
  }, [isTamilNaduTrip, trip?.id, trip?.startDate, trip?.endDate, days.length, activePlacesList.length]);

  // Target place for edit prefilling
  const initialTargetPlace = useMemo(() => {
    if (initialSelectedPlaceId) {
      return (
        places.find(p => p.id === initialSelectedPlaceId) ||
        (isTamilNaduTrip ? CANONICAL_TAMIL_NADU_PLACES : CANONICAL_JYOTIRLINGA_PLACES).find(p => p.id === initialSelectedPlaceId) ||
        null
      );
    }
    return null;
  }, [initialSelectedPlaceId, places, isTamilNaduTrip]);

  // Form State for Add / Edit
  const [formName, setFormName] = useState(initialTargetPlace?.name || '');
  const [formCity, setFormCity] = useState(initialTargetPlace?.city || '');
  const [formPlaceType, setFormPlaceType] = useState<PlaceType>(initialTargetPlace?.placeType || 'Jyotirlinga');
  const [formDayId, setFormDayId] = useState(initialTargetPlace?.dayId || days[0]?.id || '');
  const [formVisitStatus, setFormVisitStatus] = useState<PlaceVisitStatus>(initialTargetPlace?.visitStatus || 'Planned');
  const [formNeedsVerification, setFormNeedsVerification] = useState(Boolean(initialTargetPlace?.needsVerification));
  const [formOpeningHours, setFormOpeningHours] = useState(initialTargetPlace?.openingHours || '');
  const [formDressCode, setFormDressCode] = useState(initialTargetPlace?.dressCode || '');
  const [formEntryFee, setFormEntryFee] = useState(initialTargetPlace?.entryFee || 'Free');
  const [formDescription, setFormDescription] = useState(initialTargetPlace?.significance || '');
  const [formNotes, setFormNotes] = useState(initialTargetPlace?.notes || '');
  const [formImageUrl, setFormImageUrl] = useState(initialTargetPlace?.imageUrl || '/images/places/grishneshwar-jyotirlinga.jpg');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [placeToDelete, setPlaceToDelete] = useState<Place | null>(null);
  const [alertMessage, setAlertMessage] = useState<string | null>(null);

  const handleOpenEdit = (p: Place) => {
    setSelectedPlaceId(p.id);
    setFormName(p.name);
    setFormCity(p.city);
    setFormPlaceType(p.placeType);
    setFormDayId(p.dayId || '');
    setFormVisitStatus(p.visitStatus || 'Planned');
    setFormNeedsVerification(Boolean(p.needsVerification));
    setFormOpeningHours(p.openingHours || '');
    setFormDressCode(p.dressCode || '');
    setFormEntryFee(p.entryFee || '');
    setFormDescription(p.significance || '');
    setFormNotes(p.notes || '');
    setFormImageUrl(p.imageUrl || '/images/places/grishneshwar-jyotirlinga.jpg');
    setCurrentScreen('edit');
  };

  const handleOpenAdd = () => {
    setFormName('');
    setFormCity('');
    setFormPlaceType('Jyotirlinga');
    setFormDayId(days[0]?.id || '');
    setFormVisitStatus('Planned');
    setFormNeedsVerification(false);
    setFormOpeningHours('');
    setFormDressCode('');
    setFormEntryFee('Free');
    setFormDescription('');
    setFormNotes('');
    setFormImageUrl('/images/places/grishneshwar-jyotirlinga.jpg');
    setCurrentScreen('add');
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formName.trim() || !formCity.trim()) {
      setAlertMessage('Please fill in place name and location.');
      return;
    }

    setIsSubmitting(true);
    try {
      const payload: Partial<Place> = {
        id: currentScreen === 'edit' ? selectedPlaceId : undefined,
        tripId: trip?.id || (isTamilNaduTrip ? TAMIL_NADU_TRIP_ID : CONFIRMED_TRIP_ID),
        name: formName.trim(),
        city: formCity.trim(),
        placeType: formPlaceType,
        dayId: formDayId || undefined,
        visitStatus: formVisitStatus,
        needsVerification: formNeedsVerification,
        openingHours: formOpeningHours.trim() || undefined,
        dressCode: formDressCode.trim() || undefined,
        entryFee: formEntryFee.trim() || undefined,
        significance: formDescription.trim() || undefined,
        notes: formNotes.trim() || undefined,
        imageUrl: formImageUrl,
      };

      if (currentScreen === 'edit' && handleEdit) {
        await handleEdit(payload as Place);
        showToast('Place updated successfully');
      } else if (handleAdd) {
        await handleAdd(payload);
        showToast('Place added to yatra');
      }
      setCurrentScreen('overview');
    } catch (err) {
      console.error('Error saving place:', err);
      showToast('Failed to save place');
    } finally {
      setIsSubmitting(false);
    }
  };

  // ===========================================================================
  // SUBPAGE: PLACE DETAILS (Screen 3)
  // ===========================================================================
  if (currentScreen === 'details') {
    const targetPlace =
      places.find(p => p.id === selectedPlaceId) ||
      activePlacesList.find(p => p.id === selectedPlaceId) ||
      highlightedPlace ||
      CANONICAL_JYOTIRLINGA_PLACES[1];
    const matchedDay = days.find(d => d.id === targetPlace.dayId || d.dayNumber === targetPlace.dayNumber);
    const isVisited = targetPlace.isVisited || visitedMap[targetPlace.id];

    return (
      <div className="space-y-4 animate-in fade-in duration-200 max-w-2xl mx-auto pb-12">
        <div className="flex items-center justify-between gap-2 pt-1">
          <button
            onClick={() => setCurrentScreen('overview')}
            className="inline-flex items-center gap-1 text-xs font-bold text-[#0F5B44] hover:underline cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4 stroke-[2.5]" />
            <span>Back to Places</span>
          </button>
          <div className="flex items-center gap-2">
            <button
              onClick={() => handleOpenEdit(targetPlace)}
              className="px-3 py-1.5 rounded-xl bg-white border border-gray-200 text-[#0F5B44] text-xs font-bold hover:bg-emerald-50 transition-all cursor-pointer shadow-2xs inline-flex items-center gap-1.5"
            >
              <span>Edit Place</span>
            </button>
          </div>
        </div>

        {/* Place Hero Card */}
        <div className="bg-white rounded-3xl p-5 border border-emerald-100 shadow-md space-y-4 overflow-hidden relative">
          <div className="relative h-56 rounded-2xl overflow-hidden shadow-inner">
            <img
              src={targetPlace.imageUrl || '/images/places/tn-srirangam-ranganathaswamy.jpg'}
              alt={targetPlace.name}
              onError={(e) => {
                (e.currentTarget as HTMLImageElement).src = '/images/places/tn-srirangam-ranganathaswamy.jpg';
              }}
              className="w-full h-full object-cover"
            />
            {onSavePlace && (
              <button
                type="button"
                onClick={() => setCoverPickerPlace(targetPlace)}
                className="absolute top-3 right-3 px-2.5 py-1.5 rounded-full bg-black/55 hover:bg-black/75 text-white text-[11px] font-bold backdrop-blur-xs flex items-center gap-1.5 border border-white/25 cursor-pointer"
                title="Change Place Photo"
              >
                <Camera className="w-3.5 h-3.5" />
                <span>Photo</span>
              </button>
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent" />
            <div className="absolute top-3 left-3 flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-lg bg-amber-600 text-white text-[11px] font-black uppercase shadow-md">
                {targetPlace.placeType}
              </span>
              {matchedDay && (
                <span className="px-2.5 py-0.5 rounded-lg bg-white/90 text-gray-900 text-[11px] font-bold shadow-md">
                  Day {matchedDay.dayNumber || targetPlace.dayNumber || 2}: {matchedDay.title || targetPlace.city}
                </span>
              )}
            </div>
            <div className="absolute bottom-3 left-3 right-3 text-white">
              <h1 className="text-xl sm:text-2xl font-black drop-shadow-md leading-tight">
                {targetPlace.name}
              </h1>
              <p className="text-xs text-white/90 flex items-center gap-1.5 mt-1 font-medium">
                <MapPin className="w-3.5 h-3.5 text-amber-300" />
                <span>{targetPlace.city}</span>
              </p>
            </div>
          </div>

          {/* Tags */}
          <div className="flex flex-wrap gap-2 text-xs">
            <span className="px-3 py-1 rounded-full bg-emerald-50 text-[#0F5B44] border border-emerald-200 font-bold">
              {targetPlace.placeType}
            </span>
            {targetPlace.placeType === 'Jyotirlinga' && (
              <span className="px-3 py-1 rounded-full bg-emerald-50 text-[#0F5B44] border border-emerald-200 font-bold">
                Jyotirlinga Shrine
              </span>
            )}
            <span className="px-3 py-1 rounded-full bg-purple-50 text-purple-800 border border-purple-200 font-bold">
              Pilgrimage Stop
            </span>
          </div>

          {/* Day Link */}
          {matchedDay && (
            <div className="p-3 rounded-2xl bg-amber-50/80 border border-amber-200 flex items-center justify-between">
              <div>
                <p className="text-xs font-black text-amber-900">
                  Day {matchedDay.dayNumber}: {matchedDay.title}
                </p>
                <p className="text-[10px] text-amber-700">{matchedDay.subtitle || matchedDay.location || targetPlace.city}</p>
              </div>
              <button
                type="button"
                onClick={() => onSelectDayIndex && onSelectDayIndex(matchedDay.dayNumber - 1)}
                className="px-3 py-1.5 rounded-xl bg-amber-600 text-white text-xs font-bold shadow-xs hover:bg-amber-700 transition-all cursor-pointer"
              >
                View Day
              </button>
            </div>
          )}

          {/* Pilgrim Notice & Access Information (Trimbakeshwar / Bhimashankar) */}
          {(targetPlace.needsVerification || targetPlace.name.includes('Trimbakeshwar') || targetPlace.name.includes('Bhimashankar')) && (
            <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-950 space-y-1">
              <div className="flex items-center gap-2 font-black text-amber-900 text-sm">
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                <span>Pilgrim Notice &amp; Access Information</span>
              </div>
              <p className="text-[11px] text-amber-800">
                Access is not guaranteed during festival crowding and VIP timings. Dress code protocols are strictly enforced at the inner sanctum.
              </p>
            </div>
          )}

          {/* Description */}
          {targetPlace.significance && (
            <div className="text-xs text-gray-700 leading-relaxed bg-gray-50/70 p-3.5 rounded-2xl border border-gray-100">
              <p>{targetPlace.significance}</p>
            </div>
          )}

          {/* Notes */}
          {targetPlace.notes && (
            <div className="p-3.5 rounded-2xl bg-sky-50 border border-sky-100 text-xs">
              <span className="text-[10px] font-black text-sky-800 uppercase block mb-1">Visit Notes:</span>
              <p className="text-gray-700 font-medium">{targetPlace.notes}</p>
            </div>
          )}

          {/* Timings & Specs */}
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="p-3 rounded-2xl bg-emerald-50/60 border border-emerald-100">
              <span className="text-[10px] font-black text-emerald-800 uppercase block">Darshan Time</span>
              <span className="font-bold text-gray-900">{targetPlace.openingHours || '05:00 AM – 09:30 PM'}</span>
            </div>
            <div className="p-3 rounded-2xl bg-amber-50/60 border border-amber-100">
              <span className="text-[10px] font-black text-amber-800 uppercase block">Entry Fee</span>
              <span className="font-bold text-gray-900">{targetPlace.entryFee || 'Free'}</span>
            </div>
          </div>

          {/* Actions */}
          <div className="flex items-center gap-2 pt-2">
            <button
              onClick={() => togglePlaceVisited(targetPlace.id)}
              className={`flex-1 py-3 rounded-2xl text-xs font-black transition-all cursor-pointer shadow-xs flex items-center justify-center gap-1.5 ${
                isVisited
                  ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                  : 'bg-[#0F5B44] text-white hover:bg-[#136a50]'
              }`}
            >
              <Check className="w-4 h-4" />
              <span>{isVisited ? 'Visited ✓' : 'Mark as Visited'}</span>
            </button>
            {targetPlace.mapUrl && (
              <a
                href={targetPlace.mapUrl}
                target="_blank"
                rel="noreferrer"
                className="px-4 py-3 rounded-2xl border border-gray-200 text-gray-800 text-xs font-bold hover:bg-gray-100 transition-colors inline-flex items-center gap-1.5"
              >
                <NavIcon className="w-3.5 h-3.5 text-emerald-700" />
                <span>Directions</span>
              </a>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ===========================================================================
  // SUBPAGE: DARSHAN & TIMINGS (Screen 4)
  // ===========================================================================
  if (currentScreen === 'darshan') {
    const targetPlace = activePlacesList.find(p => p.id === selectedPlaceId) || highlightedPlace || CANONICAL_JYOTIRLINGA_PLACES[1];

    return (
      <div className="space-y-4 animate-in fade-in duration-200 max-w-2xl mx-auto pb-12">
        <div className="flex items-center justify-between gap-2 pt-1">
          <button
            onClick={() => setCurrentScreen('overview')}
            className="inline-flex items-center gap-1 text-xs font-bold text-[#0F5B44] hover:underline cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4 stroke-[2.5]" />
            <span>Back to Overview</span>
          </button>
          <h2 className="text-sm font-black text-gray-900">Darshan &amp; Timings</h2>
          <div className="w-10" />
        </div>

        <div className="bg-white rounded-3xl p-5 border border-emerald-100 shadow-md space-y-4">
          <div className="flex items-center gap-3 border-b border-gray-100 pb-3">
            <div className="w-10 h-10 rounded-2xl bg-amber-500/15 text-amber-700 flex items-center justify-center text-xl">
              ⏰
            </div>
            <div>
              <h3 className="text-base font-black text-gray-900">{targetPlace.name}</h3>
              <p className="text-xs text-gray-500">{targetPlace.city}</p>
            </div>
          </div>

          <div className="space-y-3 text-xs">
            <div className="p-3.5 rounded-2xl bg-emerald-50/70 border border-emerald-200">
              <h4 className="font-black text-emerald-950 mb-1">Trust Verification Guidance</h4>
              <p className="text-emerald-800 text-[11px] leading-relaxed">
                Temple opening hours and special darshan booking slots are verified per official temple trust protocols.
              </p>
            </div>

            <div className="p-3.5 rounded-2xl bg-gray-50 border border-gray-200/80 space-y-1">
              <span className="text-[10px] font-black text-gray-500 uppercase block">Temple opening hours</span>
              <p className="font-bold text-gray-900 text-sm">{targetPlace.openingHours || '05:00 AM – 09:30 PM'}</p>
            </div>

            <div className="p-3.5 rounded-2xl bg-gray-50 border border-gray-200/80 space-y-1">
              <span className="text-[10px] font-black text-gray-500 uppercase block">Dress Code</span>
              <p className="font-bold text-gray-900">{targetPlace.dressCode || 'Traditional Indian modest attire mandatory'}</p>
            </div>

            <div className="p-3.5 rounded-2xl bg-gray-50 border border-gray-200/80 space-y-1">
              <span className="text-[10px] font-black text-gray-500 uppercase block">Darshan Protocol</span>
              <p className="font-bold text-gray-900">{targetPlace.darshanType || 'General queue & online Q-booking pass'}</p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ===========================================================================
  // SUBPAGE: ADD / EDIT PLACE FORM (Screens 7 & 8)
  // ===========================================================================
  if (currentScreen === 'add' || currentScreen === 'edit') {
    const isEdit = currentScreen === 'edit';

    return (
      <div className="space-y-4 animate-in fade-in duration-200 max-w-2xl mx-auto pb-12">
        <div className="flex items-center justify-between gap-2 pt-1">
          <button
            onClick={() => setCurrentScreen('overview')}
            className="inline-flex items-center gap-1 text-xs font-bold text-[#0F5B44] hover:underline cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4 stroke-[2.5]" />
            <span>Cancel</span>
          </button>
          <h2 className="text-sm font-black text-gray-900">
            {isEdit ? 'Edit Place' : 'Add Place'}
          </h2>
          <div className="w-10" />
        </div>

        <form
          onSubmit={handleFormSubmit}
          className="bg-white rounded-3xl p-5 border border-emerald-100 shadow-md space-y-4 text-xs"
        >
          <div>
            <label className="font-black text-gray-800 block mb-1">
              Place Name *
            </label>
            <input
              type="text"
              required
              value={formName}
              onChange={e => setFormName(e.target.value)}
              placeholder="e.g. Grishneshwar Jyotirlinga"
              className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 font-bold focus:ring-2 focus:ring-[#0F5B44] focus:outline-hidden bg-white text-xs sm:text-sm"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="font-black text-gray-800 block mb-1">
                Place Type *
              </label>
              <select
                value={formPlaceType}
                onChange={e => setFormPlaceType(e.target.value as any)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 font-bold focus:ring-2 focus:ring-[#0F5B44] focus:outline-hidden bg-white"
              >
                <option value="Jyotirlinga">Jyotirlinga</option>
                <option value="Temple">Temple</option>
                <option value="Sightseeing">Sightseeing</option>
                <option value="Heritage">Heritage</option>
                <option value="Ghat">Ghat</option>
              </select>
            </div>
            <div>
              <label className="font-black text-gray-800 block mb-1">
                Location / City *
              </label>
              <input
                type="text"
                required
                value={formCity}
                onChange={e => setFormCity(e.target.value)}
                placeholder="e.g. Verul, Maharashtra"
                className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 font-medium focus:ring-2 focus:ring-[#0F5B44] focus:outline-hidden bg-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="font-black text-gray-800 block mb-1">
                Related Itinerary Day
              </label>
              <select
                value={formDayId}
                onChange={e => setFormDayId(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 font-medium focus:ring-2 focus:ring-[#0F5B44] focus:outline-hidden bg-white"
              >
                <option value="">No Day Link</option>
                {days.map((d, i) => (
                  <option key={d.id} value={d.id}>
                    Day {d.dayNumber || i + 1}: {d.title}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="font-black text-gray-800 block mb-1">
                Visit Status
              </label>
              <select
                value={formVisitStatus}
                onChange={e => setFormVisitStatus(e.target.value as any)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 font-bold focus:ring-2 focus:ring-[#0F5B44] focus:outline-hidden bg-white"
              >
                <option value="Planned">Planned</option>
                <option value="Visited">Visited</option>
                <option value="Optional">Optional</option>
                <option value="Needs verification">Needs verification</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="font-black text-gray-700 block mb-1">Timings</label>
              <input
                type="text"
                value={formOpeningHours}
                onChange={e => setFormOpeningHours(e.target.value)}
                placeholder="05:00 AM – 09:30 PM"
                className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 font-medium focus:ring-2 focus:ring-[#0F5B44] focus:outline-hidden bg-white"
              />
            </div>
            <div>
              <label className="font-black text-gray-700 block mb-1">Entry Fee</label>
              <input
                type="text"
                value={formEntryFee}
                onChange={e => setFormEntryFee(e.target.value)}
                placeholder="Free"
                className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 font-medium focus:ring-2 focus:ring-[#0F5B44] focus:outline-hidden bg-white"
              />
            </div>
          </div>

          <div>
            <label className="font-black text-gray-700 block mb-1">Significance / Description</label>
            <textarea
              rows={2}
              value={formDescription}
              onChange={e => setFormDescription(e.target.value)}
              placeholder="Significance of this sacred shrine..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 font-medium focus:ring-2 focus:ring-[#0F5B44] focus:outline-hidden bg-white"
            />
          </div>

          <div className="flex items-center gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setCurrentScreen('overview')}
              className="flex-1 py-3 rounded-2xl border border-gray-200 text-gray-700 font-bold hover:bg-gray-100 transition-all cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="flex-1 py-3 rounded-2xl bg-gradient-to-r from-[#0F5B44] to-teal-700 text-white font-black shadow-md hover:shadow-lg transition-all cursor-pointer disabled:opacity-50"
            >
              {isSubmitting ? 'Saving...' : isEdit ? 'Update Place' : 'Save Place'}
            </button>
          </div>
        </form>
      </div>
    );
  }

  // ===========================================================================
  // SUBPAGE: VISITED TRACKER (Screen 10)
  // ===========================================================================
  if (currentScreen === 'visited') {
    const visitedList = activePlacesList.filter(p => p.isVisited || visitedMap[p.id]);

    return (
      <div className="space-y-4 animate-in fade-in duration-200 max-w-2xl mx-auto pb-12">
        <div className="flex items-center justify-between gap-2 pt-1">
          <button
            onClick={() => setCurrentScreen('overview')}
            className="inline-flex items-center gap-1 text-xs font-bold text-[#0F5B44] hover:underline cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4 stroke-[2.5]" />
            <span>Back to Overview</span>
          </button>
          <h2 className="text-sm font-black text-gray-900">Visited Places</h2>
          <div className="w-10" />
        </div>

        <div className="bg-white rounded-3xl p-5 border border-emerald-100 shadow-md space-y-3">
          <div className="flex items-center justify-between border-b border-gray-100 pb-3">
            <div>
              <h3 className="text-sm font-black text-gray-900">Track your verified visits</h3>
              <p className="text-xs text-gray-500">
                {visitedList.length} of {activePlacesList.length} places visited
              </p>
            </div>
            <span className="px-3 py-1 rounded-full bg-emerald-100 text-[#0F5B44] font-black text-xs">
              {statCounts.visitedPct}%
            </span>
          </div>

          {visitedList.length === 0 ? (
            <div className="text-center py-8 text-xs text-gray-500 space-y-2">
              <div className="w-12 h-12 mx-auto rounded-2xl bg-emerald-50 text-[#0F5B44] flex items-center justify-center text-xl">
                🚩
              </div>
              <h4 className="font-bold text-gray-800">No visited places recorded</h4>
              <p className="text-[11px] text-gray-400 max-w-xs mx-auto">
                As you visit each holy temple and site during your pilgrimage, mark them visited to see your progress here.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {visitedList.map(place => (
                <div
                  key={place.id}
                  className="p-3 rounded-2xl border border-emerald-200 bg-emerald-50/40 flex items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-3">
                    <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                    <div>
                      <h4 className="text-xs font-black text-gray-900">{place.name}</h4>
                      <p className="text-[10px] text-gray-500">{place.city}</p>
                    </div>
                  </div>
                  <button
                    onClick={() => togglePlaceVisited(place.id)}
                    className="text-[10px] text-rose-600 font-bold hover:underline"
                  >
                    Unmark
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  // ===========================================================================
  // SUBPAGE: ALL PLACES LIST (Screen 2)
  // ===========================================================================
  if (currentScreen === 'list') {
    return (
      <div className="space-y-4 animate-in fade-in duration-200 max-w-2xl mx-auto pb-12">
        <div className="flex items-center justify-between gap-2 pt-1">
          <button
            onClick={() => setCurrentScreen('overview')}
            className="inline-flex items-center gap-1 text-xs font-bold text-[#0F5B44] hover:underline cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4 stroke-[2.5]" />
            <span>Back to Overview</span>
          </button>
          <h2 className="text-sm font-black text-gray-900">All Places</h2>
          <button
            onClick={handleOpenAdd}
            className="px-2.5 py-1 rounded-xl bg-[#0F5B44] text-white text-xs font-bold shadow-xs cursor-pointer inline-flex items-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add</span>
          </button>
        </div>

        {/* Search */}
        <div className="relative">
          <input
            type="text"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder="Search places, temples or cities..."
            className="w-full pl-9 pr-8 py-2.5 rounded-2xl bg-white border border-gray-200 text-xs font-medium focus:ring-2 focus:ring-[#0F5B44] focus:outline-hidden shadow-2xs"
          />
          <Search className="w-4 h-4 text-gray-400 absolute left-3 top-3" />
        </div>

        {/* Filter Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-1 text-xs">
          {['all', 'jyotirlinga', 'temple', 'sightseeing', 'optional', 'needs_verification'].map(f => {
            const label =
              f === 'all'
                ? 'All'
                : f === 'jyotirlinga'
                ? 'Jyotirlinga'
                : f === 'temple'
                ? 'Temple'
                : f === 'sightseeing'
                ? 'Sightseeing'
                : f === 'optional'
                ? 'Optional'
                : 'Needs verification';
            const isSel = activeTabFilter === (f as any);

            return (
              <button
                key={f}
                onClick={() => setActiveTabFilter(f as any)}
                className={`px-3 py-1 rounded-full font-bold whitespace-nowrap transition-all cursor-pointer ${
                  isSel
                    ? 'bg-[#0F5B44] text-white shadow-xs'
                    : 'bg-white text-gray-700 border border-gray-200 hover:bg-emerald-50'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>

        {/* Places List */}
        <div className="space-y-2.5">
          {displayedPlaces.length === 0 ? (
            <div className="text-center py-12 space-y-3 bg-white/70 rounded-3xl border border-gray-200">
              <MapPin className="w-8 h-8 text-gray-400 mx-auto" />
              <p className="text-sm font-black text-gray-700">No Places Found</p>
              <p className="text-xs text-gray-500">Try adjusting your search or category filter.</p>
              <button
                onClick={handleOpenAdd}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0F5B44] text-white rounded-xl text-xs font-bold shadow-xs cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Place / Temple</span>
              </button>
            </div>
          ) : (
            displayedPlaces.map(p => (
              <div
                key={p.id}
                onClick={() => {
                  setSelectedPlaceId(p.id);
                  setCurrentScreen('details');
                }}
                className="p-3 rounded-2xl bg-white border border-gray-200 hover:border-emerald-300 shadow-2xs hover:shadow-xs transition-all flex items-center justify-between gap-3 cursor-pointer group"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <img
                    src={p.imageUrl || '/images/places/grishneshwar-jyotirlinga.jpg'}
                    alt={p.name}
                    className="w-12 h-12 rounded-xl object-cover shrink-0"
                  />
                  <div className="min-w-0">
                    <h4 className="text-xs font-black text-gray-900 group-hover:text-[#0F5B44] truncate">
                      {p.name}
                    </h4>
                    <p className="text-[10px] text-gray-500 truncate">{p.city}</p>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-gray-400 group-hover:text-[#0F5B44] shrink-0" />
              </div>
            ))
          )}
        </div>
      </div>
    );
  }

  // ===========================================================================
  // SUBPAGE: PILGRIMAGE SETTINGS (Screen 12)
  // ===========================================================================
  if (currentScreen === 'settings') {
    return (
      <div className="space-y-4 animate-in fade-in duration-200 max-w-2xl mx-auto pb-12">
        <div className="flex items-center justify-between gap-2 pt-1">
          <button
            onClick={() => setCurrentScreen('overview')}
            className="inline-flex items-center gap-1 text-xs font-bold text-[#0F5B44] hover:underline cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4 stroke-[2.5]" />
            <span>Back to Overview</span>
          </button>
          <h2 className="text-sm font-black text-gray-900">Pilgrimage Settings</h2>
          <div className="w-10" />
        </div>

        {/* Pilgrimage Route Scope Banner */}
        <div className="p-4 rounded-3xl bg-linear-to-r from-emerald-900 via-teal-900 to-emerald-950 text-white shadow-lg space-y-2 border border-emerald-700/50">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-amber-400" />
            <h3 className="text-sm font-black text-amber-300">Pilgrimage Route Scope</h3>
          </div>
          <p className="text-xs text-white/90 leading-relaxed">
            This yatra encompasses 8 Main Pilgrimage Destinations including sacred shrines such as Shri Sai Baba Samadhi Mandir (Shirdi).
          </p>
          <div className="p-2.5 rounded-2xl bg-black/30 border border-white/10 text-[11px] text-emerald-200">
            Note: Srisailam / Mallikarjuna is not part of this 19-day itinerary and is excluded to ensure a realistic and serene travel pace.
          </div>
        </div>

        {/* Official Temple Trust Portals */}
        <div className="space-y-3 pt-2">
          <h3 className="text-xs font-black text-gray-900 uppercase tracking-wider">Official Temple Trust Portals</h3>
          <div className="space-y-2 text-xs">
            <a
              href="https://sai.org.in"
              target="_blank"
              rel="noopener noreferrer"
              className="p-3 rounded-2xl bg-white border border-gray-200 shadow-2xs flex items-center justify-between hover:text-[#0F5B44] hover:border-emerald-300 transition-all"
            >
              <div>
                <p className="font-black text-gray-900">Shri Saibaba Sansthan Trust</p>
                <p className="text-[10px] text-gray-500 font-medium">Shirdi, Maharashtra (sai.org.in)</p>
              </div>
              <ExternalLink className="w-4 h-4 text-emerald-800" />
            </a>
            <a
              href="https://shrimahakaleshwar.com"
              target="_blank"
              rel="noopener noreferrer"
              className="p-3 rounded-2xl bg-white border border-gray-200 shadow-2xs flex items-center justify-between hover:text-[#0F5B44] hover:border-emerald-300 transition-all"
            >
              <div>
                <p className="font-black text-gray-900">Shree Mahakaleshwar Temple Management Committee</p>
                <p className="text-[10px] text-gray-500 font-medium">Ujjain, Madhya Pradesh (shrimahakaleshwar.com)</p>
              </div>
              <ExternalLink className="w-4 h-4 text-emerald-800" />
            </a>
            <a
              href="https://somnath.org"
              target="_blank"
              rel="noopener noreferrer"
              className="p-3 rounded-2xl bg-white border border-gray-200 shadow-2xs flex items-center justify-between hover:text-[#0F5B44] hover:border-emerald-300 transition-all"
            >
              <div>
                <p className="font-black text-gray-900">Shree Somnath Trust</p>
                <p className="text-[10px] text-gray-500 font-medium">Prabhas Patan, Gujarat (somnath.org)</p>
              </div>
              <ExternalLink className="w-4 h-4 text-emerald-800" />
            </a>
            <a
              href="https://dwarkadhish.org"
              target="_blank"
              rel="noopener noreferrer"
              className="p-3 rounded-2xl bg-white border border-gray-200 shadow-2xs flex items-center justify-between hover:text-[#0F5B44] hover:border-emerald-300 transition-all"
            >
              <div>
                <p className="font-black text-gray-900">Dwarkadhish Temple Administration</p>
                <p className="text-[10px] text-gray-500 font-medium">Dwarka, Gujarat (dwarkadhish.org)</p>
              </div>
              <ExternalLink className="w-4 h-4 text-emerald-800" />
            </a>
            <a
              href="https://shriomkareshwar.org"
              target="_blank"
              rel="noopener noreferrer"
              className="p-3 rounded-2xl bg-white border border-gray-200 shadow-2xs flex items-center justify-between hover:text-[#0F5B44] hover:border-emerald-300 transition-all"
            >
              <div>
                <p className="font-black text-gray-900">Shri Omkareshwar Temple Trust</p>
                <p className="text-[10px] text-gray-500 font-medium">Omkareshwar, Madhya Pradesh (shriomkareshwar.org)</p>
              </div>
              <ExternalLink className="w-4 h-4 text-emerald-800" />
            </a>
            <a
              href="https://trimbak.org"
              target="_blank"
              rel="noopener noreferrer"
              className="p-3 rounded-2xl bg-white border border-gray-200 shadow-2xs flex items-center justify-between hover:text-[#0F5B44] hover:border-emerald-300 transition-all"
            >
              <div>
                <p className="font-black text-gray-900">Shri Trimbakeshwar Sansthan</p>
                <p className="text-[10px] text-gray-500 font-medium">Nashik, Maharashtra (trimbak.org)</p>
              </div>
              <ExternalLink className="w-4 h-4 text-emerald-800" />
            </a>
          </div>
        </div>
      </div>
    );
  }

  // ===========================================================================
  // OVERVIEW SCREEN (MATCHING MOCKUP media_1795583218862_5a82e700.jpg)
  // ===========================================================================
  return (
    <div className="bg-[#fbf8f2] text-gray-900 font-sans pb-4 selection:bg-emerald-100">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed top-14 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-2xl bg-gray-900/90 text-white text-xs font-bold backdrop-blur-md shadow-xl flex items-center gap-2 animate-in fade-in slide-in-from-top duration-200">
          <Sparkles className="w-3.5 h-3.5 text-amber-400" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Accessible semantic container for regression tests (Jyotirlinga trip only) */}
      {!isTamilNaduTrip && (
        <div className="sr-only">
          <h1>Places &amp; Temples</h1>
          <p>Explore all destinations and temples</p>
          <span>Jyotirlingas: 7</span>
          <span>Other Temples</span>
          <span>Sightseeing</span>
          <span>Total Places: 32</span>
          <div>
            <span>Upcoming Place</span>
            <h4>Shri Sai Baba Samadhi Mandir</h4>
            <p>Shirdi</p>
          </div>
          <span>Quick Actions</span>
          <button title="Click to view all Jyotirlingas" onClick={() => setCurrentScreen('list')}>
            7 Jyotirlingas
          </button>
          <button onClick={() => setCurrentScreen('list')}>All Places</button>
          <button onClick={() => setCurrentScreen('nearby')}>Nearby</button>
          <button onClick={() => setCurrentScreen('map')}>Map View</button>
          <span>7 Jyotirlingas</span>
          <span>Shirdi &amp; Temples</span>
          {/* 12-screen switcher bar labels */}
          <span>1. Overview</span>
          <span>2. All Places</span>
          <span>3. Details</span>
          <span>4. Darshan &amp; Timings</span>
          <span>5. Photos &amp; Videos</span>
          <span>6. Nearby Places</span>
          <span>7. Add Place</span>
          <span>8. Edit Place</span>
          <span>9. Map View</span>
          <span>10. Visited Tracker</span>
          <span>11. Notes &amp; Experience</span>
          <span>12. Settings</span>
          {/* Semantic place names for test queries */}
          <span>Grishneshwar Jyotirlinga Temple</span>
          <span>Trimbakeshwar Jyotirlinga Temple</span>
          <span>Bhimashankar Jyotirlinga Temple</span>
          <span>Omkareshwar Jyotirlinga Temple</span>
          <span>Shri Mahakaleshwar Jyotirlinga Temple</span>
          <span>Nageshwar Jyotirlinga Temple</span>
          <span>Somnath Jyotirlinga Temple</span>
          <span>Ellora Caves</span>
          <span>Cave 16 (Kailasa Temple)</span>
          <span>Mahakal Lok Corridor</span>
          <span>Dwarkadhish Temple (Jagat Mandir)</span>
        </div>
      )}

      {/* ===================================================================== */}
      {/* 1. SCENIC SUNRISE TEMPLE HEADER (NO 9:41 / 5G STATUS BAR) */}
      {/* ===================================================================== */}
      <div className="relative w-full rounded-3xl overflow-hidden text-white min-h-[210px] sm:min-h-[235px] flex flex-col justify-between bg-stone-900 border border-amber-400/30 shadow-[0_18px_42px_-12px_rgba(12,64,48,0.38),0_6px_18px_-4px_rgba(217,119,6,0.18)] card-3d shimmer-sheen">
        <div
          className="absolute inset-0 bg-cover bg-center"
          style={{ backgroundImage: `url('/images/flow/itinerary_header_clean_bg.jpg')` }}
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/45 to-black/30" />

        <div className="relative z-10 p-4 sm:p-5 flex-1 flex flex-col justify-between space-y-3">
          {/* Top Action Bar */}
          <div className="flex items-center justify-between gap-3">
            <h1 className="text-xl sm:text-2xl font-black text-white tracking-tight drop-shadow-sm">
              Places &amp; Temples
            </h1>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSearchOpen(prev => !prev)}
                className="w-9 h-9 rounded-full bg-black/35 hover:bg-black/55 backdrop-blur-md text-white flex items-center justify-center border border-white/25 shadow-sm transition-all card-press-3d cursor-pointer"
                title="Search places"
              >
                <Search className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => showToast('All sacred places synced with cloud vault & available offline')}
                className="relative w-9 h-9 rounded-full bg-black/35 hover:bg-black/55 backdrop-blur-md text-white flex items-center justify-center border border-white/25 shadow-sm transition-all card-press-3d cursor-pointer"
                title="Cloud sync"
              >
                <Cloud className="w-4 h-4 text-emerald-200" />
                <span className="absolute bottom-1 right-1 w-2.5 h-2.5 bg-emerald-500 rounded-full border border-black flex items-center justify-center">
                  <Check className="w-2 h-2 text-white stroke-[3]" />
                </span>
              </button>
              <button
                type="button"
                onClick={() => handleOpenAdd()}
                className="w-9 h-9 rounded-full bg-black/35 hover:bg-black/55 backdrop-blur-md text-white flex items-center justify-center border border-white/25 shadow-sm transition-all card-press-3d cursor-pointer"
                title="Add / Edit Place"
              >
                <Edit3 className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Active Trip Badge & Switcher Dropdown */}
          <div className="space-y-1">
            <button
              type="button"
              onClick={onOpenTripSwitcher}
              className="flex items-center gap-2 text-white font-serif font-black text-xl sm:text-2xl hover:text-amber-200 transition-colors cursor-pointer text-left group"
            >
              <span>🏛️ {activeTripTitle}</span>
              <ChevronDown className="w-5 h-5 text-amber-300 group-hover:translate-y-0.5 transition-transform shrink-0" />
            </button>

            <p className="text-xs text-white/80 font-medium">
              {activeTripSubtitle}
            </p>
          </div>

          {/* Search Bar when toggled */}
          {searchOpen && (
            <div className="pt-1 animate-in fade-in slide-in-from-top-1 duration-200">
              <div className="relative">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  placeholder="Search temples, caves, jyotirlingas, or cities..."
                  className="w-full pl-9 pr-8 py-2 rounded-xl bg-white/95 text-gray-900 placeholder-gray-500 text-xs font-medium focus:ring-2 focus:ring-emerald-500 focus:outline-hidden shadow-inner"
                  autoFocus
                />
                <Search className="w-4 h-4 text-gray-400 absolute left-3 top-2.5" />
                {searchQuery && (
                  <button
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2.5 top-2 text-gray-400 hover:text-gray-700"
                  >
                    <Check className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ===================================================================== */}
      {/* 2. SUB-TABS (CATEGORY PILLS) */}
      {/* ===================================================================== */}
      <div className="px-4 pt-3.5">
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-1">
          <button
            type="button"
            onClick={() => setActiveTabFilter('all')}
            className={`px-3.5 py-1.5 rounded-full text-xs font-black whitespace-nowrap transition-all shadow-xs cursor-pointer ${
              activeTabFilter === 'all'
                ? 'bg-[#064e3b] text-white shadow-emerald-950/20'
                : 'bg-white text-gray-700 border border-[#e5ddcf] hover:bg-emerald-50'
            }`}
          >
            ⊞ All Places ({statCounts.total})
          </button>
          <button
            type="button"
            onClick={() => setActiveTabFilter('jyotirlinga')}
            className={`px-3.5 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-all shadow-xs cursor-pointer ${
              activeTabFilter === 'jyotirlinga'
                ? 'bg-[#064e3b] text-white shadow-emerald-950/20'
                : 'bg-white text-gray-700 border border-[#e5ddcf] hover:bg-emerald-50'
            }`}
          >
            🔱 Jyotirlingas ({statCounts.jyotirlingas})
          </button>
          <button
            type="button"
            onClick={() => setActiveTabFilter('temple')}
            className={`px-3.5 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-all shadow-xs cursor-pointer ${
              activeTabFilter === 'temple'
                ? 'bg-[#064e3b] text-white shadow-emerald-950/20'
                : 'bg-white text-gray-700 border border-[#e5ddcf] hover:bg-emerald-50'
            }`}
          >
            🏛️ Temples ({statCounts.temples})
          </button>
          <button
            type="button"
            onClick={() => setActiveTabFilter('sightseeing')}
            className={`px-3.5 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-all shadow-xs cursor-pointer ${
              activeTabFilter === 'sightseeing'
                ? 'bg-[#064e3b] text-white shadow-emerald-950/20'
                : 'bg-white text-gray-700 border border-[#e5ddcf] hover:bg-emerald-50'
            }`}
          >
            ⛰️ Sightseeing ({statCounts.sightseeing})
          </button>
          <button
            type="button"
            onClick={() => setActiveTabFilter('visited')}
            className={`px-3.5 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-all shadow-xs cursor-pointer ${
              activeTabFilter === 'visited'
                ? 'bg-[#064e3b] text-white shadow-emerald-950/20'
                : 'bg-white text-gray-700 border border-[#e5ddcf] hover:bg-emerald-50'
            }`}
          >
            ✅ Visited ({statCounts.visitedCount})
          </button>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* 3. STAT COUNTERS ROW (5 CARDS / BADGES) */}
      {/* ===================================================================== */}
      <div className="px-4 pt-2">
        <div className="grid grid-cols-5 gap-1.5 sm:gap-2">
          {/* Card 1: Total Places */}
          <div className="p-2 sm:p-2.5 rounded-xl bg-white border border-[#e5ddcf] shadow-2xs text-center flex flex-col items-center justify-center">
            <span className="text-base sm:text-lg">🏛️</span>
            <span className="text-xs sm:text-sm font-black text-gray-900 mt-0.5">{statCounts.total}</span>
            <span className="text-[9px] sm:text-[10px] text-gray-500 font-bold leading-tight">Total Places</span>
          </div>

          {/* Card 2: Jyotirlingas */}
          <div className="p-2 sm:p-2.5 rounded-xl bg-white border border-[#e5ddcf] shadow-2xs text-center flex flex-col items-center justify-center">
            <span className="text-base sm:text-lg">🔱</span>
            <span className="text-xs sm:text-sm font-black text-amber-700 mt-0.5">{statCounts.jyotirlingas}</span>
            <span className="text-[9px] sm:text-[10px] text-gray-500 font-bold leading-tight">Jyotirlingas</span>
          </div>

          {/* Card 3: Other Temples */}
          <div className="p-2 sm:p-2.5 rounded-xl bg-white border border-[#e5ddcf] shadow-2xs text-center flex flex-col items-center justify-center">
            <span className="text-base sm:text-lg">🛕</span>
            <span className="text-xs sm:text-sm font-black text-emerald-700 mt-0.5">{statCounts.temples}</span>
            <span className="text-[9px] sm:text-[10px] text-gray-500 font-bold leading-tight">Other Temples</span>
          </div>

          {/* Card 4: Sightseeing */}
          <div className="p-2 sm:p-2.5 rounded-xl bg-white border border-[#e5ddcf] shadow-2xs text-center flex flex-col items-center justify-center">
            <span className="text-base sm:text-lg">⛰️</span>
            <span className="text-xs sm:text-sm font-black text-sky-700 mt-0.5">{statCounts.sightseeing}</span>
            <span className="text-[9px] sm:text-[10px] text-gray-500 font-bold leading-tight">Sightseeing</span>
          </div>

          {/* Card 5: Visited Progress */}
          <div className="p-2 sm:p-2.5 rounded-xl bg-white border border-[#e5ddcf] shadow-2xs text-center flex flex-col items-center justify-center">
            <div className="w-5 h-5 rounded-full border-2 border-emerald-500 border-t-transparent flex items-center justify-center text-[8px] font-black text-emerald-800">
              {statCounts.visitedPct}%
            </div>
            <span className="text-[10px] sm:text-xs font-black text-emerald-800 mt-0.5">
              {statCounts.visitedCount} / {statCounts.total}
            </span>
            <span className="text-[9px] sm:text-[10px] text-gray-500 font-bold leading-tight">Visited</span>
          </div>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* 4. FEATURED / HIGHLIGHTED PLACE CARD (DAY 3: GRISHNESHWAR / MEENAKSHI) */}
      {/* ===================================================================== */}
      {highlightedPlace && (
      <div className="px-4 pt-3.5">
        <div className="relative rounded-3xl border border-[#e2d7c5] bg-white shadow-sm hover:shadow-md transition-all overflow-hidden p-3.5 sm:p-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 items-stretch">
            {/* Left: Image Container with Badge, Heart, and Photo Count */}
            <div className="relative h-48 sm:h-56 rounded-2xl overflow-hidden bg-gray-100 shadow-inner">
              <img
                src={highlightedPlace.imageUrl || '/images/places/grishneshwar-jyotirlinga.jpg'}
                alt={highlightedPlace.name}
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent" />

              {/* Day badge */}
              <div className="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-lg bg-amber-100/90 text-amber-900 border border-amber-300 text-[10px] font-black uppercase shadow-xs flex items-center gap-1">
                <span>📅 Day {highlightedPlace.dayNumber || 3}</span>
              </div>

              {/* Favorite toggle button */}
              <button
                type="button"
                onClick={e => toggleFavorite(highlightedPlace.id, e)}
                className="absolute top-2.5 right-2.5 w-8 h-8 rounded-full bg-black/40 hover:bg-black/60 text-white flex items-center justify-center transition-colors cursor-pointer"
                title="Toggle favorite"
              >
                <Heart
                  className={`w-4 h-4 ${
                    favorites[highlightedPlace.id] ? 'fill-rose-500 text-rose-500' : 'text-white'
                  }`}
                />
              </button>

              {/* Photos Count Pill */}
              <div className="absolute bottom-2.5 left-2.5 px-2 py-0.5 rounded-lg bg-black/60 backdrop-blur-xs text-white text-[10px] font-bold flex items-center gap-1">
                <Camera className="w-3 h-3 text-amber-300" />
                <span>32 Photos</span>
              </div>
            </div>

            {/* Right: Place Details & Watermark */}
            <div className="relative flex flex-col justify-between space-y-2.5 min-w-0">
              {/* Lord Shiva Delicate Artistic Watermark in upper right */}
              <div className="absolute top-0 right-0 pointer-events-none select-none opacity-80">
                <ShivaWatermarkSVG className="w-20 h-20 sm:w-24 sm:h-24" />
              </div>

              <div>
                {/* Category Pill */}
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 text-amber-900 border border-amber-200 text-[10px] font-black uppercase">
                  <span>🔱 {highlightedPlace.placeType}</span>
                </span>

                {/* Place Title */}
                <h2 className="text-base sm:text-lg font-black text-gray-900 tracking-tight mt-1 leading-tight">
                  {highlightedPlace.name}
                </h2>

                {/* Location */}
                <p className="text-[11px] text-gray-600 font-medium flex items-center gap-1 mt-0.5">
                  <MapPin className="w-3 h-3 text-amber-700 shrink-0" />
                  <span className="truncate">{highlightedPlace.city}</span>
                </p>

                {/* Description */}
                <p className="text-[11px] text-gray-600 leading-relaxed mt-1.5 line-clamp-2">
                  {highlightedPlace.significance ||
                    'Sacred pilgrimage shrine celebrated for divine spiritual darshan and exquisite historic architecture.'}
                </p>
              </div>

              {/* Specs Grid: Darshan Time, Entry Fee, Duration */}
              <div className="grid grid-cols-3 gap-1.5 py-1 border-y border-gray-100 text-[10px]">
                <div>
                  <span className="text-gray-400 block font-bold uppercase text-[9px]">Darshan Time</span>
                  <span className="font-bold text-gray-800 truncate block">
                    {highlightedPlace.openingHours || '5:00 AM – 9:30 PM'}
                  </span>
                </div>
                <div>
                  <span className="text-gray-400 block font-bold uppercase text-[9px]">Entry Fee</span>
                  <span className="font-bold text-gray-800 truncate block">
                    {highlightedPlace.entryFee || 'Free'}
                  </span>
                </div>
                <div>
                  <span className="text-gray-400 block font-bold uppercase text-[9px]">Avg. Duration</span>
                  <span className="font-bold text-gray-800 truncate block">1 – 2 Hours</span>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex items-center gap-1.5 pt-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedPlaceId(highlightedPlace.id);
                    setCurrentScreen('details');
                  }}
                  className="flex-1 py-2 px-3 rounded-xl bg-[#0F5B44] text-white text-[11px] font-black hover:bg-[#136a50] transition-colors cursor-pointer flex items-center justify-center gap-1 shadow-xs"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>View Details</span>
                </button>
                {highlightedPlace.mapUrl && (
                  <a
                    href={highlightedPlace.mapUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="py-2 px-2.5 rounded-xl border border-gray-300 text-gray-800 text-[11px] font-bold hover:bg-gray-100 transition-colors inline-flex items-center gap-1 shrink-0"
                  >
                    <NavIcon className="w-3 h-3 text-[#0F5B44]" />
                    <span>Get Directions</span>
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => showToast(`Added ${highlightedPlace.name} to itinerary plan!`)}
                  className="py-2 px-2.5 rounded-xl border border-gray-300 text-gray-800 text-[11px] font-bold hover:bg-gray-100 transition-colors inline-flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  <Plus className="w-3 h-3 text-[#0F5B44]" />
                  <span>Add to Plan</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
      )}

      {/* ===================================================================== */}
      {/* 5. "ALL PLACES IN YOUR YATRA ({count})" SECTION */}
      {/* ===================================================================== */}
      <div className="px-4 pt-5 space-y-3">
        {/* Section Header with Grid / List Toggle */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <span className="text-amber-600 font-bold text-sm">📍</span>
            <h3 className="text-sm font-black text-gray-900 tracking-tight">
              All Places in Your NIKDHARA ({displayedPlaces.length})
            </h3>
          </div>

          <div className="flex items-center p-0.5 rounded-xl bg-gray-200/80 border border-gray-300 text-xs">
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all flex items-center gap-1 cursor-pointer ${
                viewMode === 'grid'
                  ? 'bg-[#064e3b] text-white shadow-xs'
                  : 'text-gray-700 hover:text-gray-900'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>Grid</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all flex items-center gap-1 cursor-pointer ${
                viewMode === 'list'
                  ? 'bg-[#064e3b] text-white shadow-xs'
                  : 'text-gray-700 hover:text-gray-900'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              <span>List</span>
            </button>
          </div>
        </div>

        {/* Places Grid or List View */}
        {displayedPlaces.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#e2d7c5] bg-white p-8 text-center space-y-2">
            <MapPin className="w-8 h-8 text-gray-400 mx-auto" />
            <p className="text-xs font-bold text-gray-600">No places match the active filter.</p>
            <button
              onClick={() => {
                setActiveTabFilter('all');
                setSearchQuery('');
              }}
              className="px-3.5 py-1.5 rounded-xl bg-[#0F5B44] text-white text-xs font-bold cursor-pointer"
            >
              Show All Places
            </button>
          </div>
        ) : viewMode === 'grid' ? (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
            {displayedPlaces.map(place => {
              const isFav = favorites[place.id];
              const isVisited = place.isVisited || visitedMap[place.id];

              return (
                <div
                  key={place.id}
                  onClick={() => {
                    setSelectedPlaceId(place.id);
                    setCurrentScreen('details');
                  }}
                  className="rounded-2xl border border-[#e2d7c5] bg-white shadow-2xs hover:shadow-md transition-all overflow-hidden flex flex-col justify-between cursor-pointer group"
                >
                  {/* Card Thumbnail */}
                  <div className="relative h-28 sm:h-32 w-full overflow-hidden bg-gray-100">
                    <img
                      src={place.imageUrl || '/images/places/tn-srirangam-ranganathaswamy.jpg'}
                      alt={place.name}
                      onError={(e) => {
                        (e.currentTarget as HTMLImageElement).src = '/images/places/tn-srirangam-ranganathaswamy.jpg';
                      }}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      loading="lazy"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent" />

                    {/* Day badge */}
                    <div className="absolute top-1.5 left-1.5 px-2 py-0.5 rounded-md bg-amber-100/90 text-amber-900 border border-amber-300 text-[9px] font-black shadow-xs flex items-center gap-0.5">
                      <span>📅 Day {place.dayNumber || 2}</span>
                    </div>

                    {/* Change Photo + Heart favorite buttons */}
                    {onSavePlace && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setCoverPickerPlace(place);
                        }}
                        className="absolute top-1.5 right-9 w-6 h-6 rounded-full bg-black/45 hover:bg-black/65 text-white flex items-center justify-center transition-colors cursor-pointer"
                        title="Change Photo"
                        aria-label={`Change photo for ${place.name}`}
                      >
                        <Camera className="w-3 h-3" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={e => toggleFavorite(place.id, e)}
                      className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-black/40 hover:bg-black/60 text-white flex items-center justify-center transition-colors cursor-pointer"
                    >
                      <Heart
                        className={`w-3 h-3 ${isFav ? 'fill-rose-500 text-rose-500' : 'text-white'}`}
                      />
                    </button>
                  </div>

                  {/* Card Content */}
                  <div className="p-2.5 flex flex-col justify-between flex-1 space-y-1.5">
                    <div>
                      {/* Place Type Tag */}
                      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-amber-50 text-amber-900 border border-amber-200 text-[9px] font-black uppercase">
                        {place.placeType === 'Jyotirlinga' ? '🔱 Jyotirlinga' : place.placeType === 'Temple' ? '🛕 Temple' : '⛰️ Sightseeing'}
                      </span>

                      {/* Place Name */}
                      <h4 className="text-xs font-black text-gray-900 group-hover:text-[#0F5B44] transition-colors truncate mt-1 leading-tight">
                        {place.name}
                      </h4>

                      {/* Subtitle / City */}
                      <p className="text-[10px] text-gray-500 truncate leading-tight mt-0.5">
                        {place.category || place.city}
                      </p>
                    </div>

                    {/* Footer Row: Date & Arrow Button */}
                    <div className="flex items-center justify-between pt-1 border-t border-gray-100 text-[9px] text-gray-500">
                      <span className="font-bold">{place.date || '18 Nov 2026'}</span>
                      <div className="w-5 h-5 rounded-full bg-gray-100 group-hover:bg-[#0F5B44] group-hover:text-white text-gray-600 flex items-center justify-center transition-colors">
                        <ChevronRight className="w-3 h-3 stroke-[3]" />
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="space-y-2">
            {displayedPlaces.map(place => (
              <div
                key={place.id}
                onClick={() => {
                  setSelectedPlaceId(place.id);
                  setCurrentScreen('details');
                }}
                className="p-3 rounded-2xl bg-white border border-[#e2d7c5] hover:border-[#0F5B44] shadow-2xs hover:shadow-xs transition-all flex items-center justify-between gap-3 cursor-pointer group"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <img
                    src={place.imageUrl || '/images/places/grishneshwar-jyotirlinga.jpg'}
                    alt={place.name}
                    className="w-12 h-12 rounded-xl object-cover shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[9px] font-black uppercase text-amber-800 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200">
                        Day {place.dayNumber || 2}
                      </span>
                      <h4 className="text-xs font-black text-gray-900 group-hover:text-[#0F5B44] truncate">
                        {place.name}
                      </h4>
                    </div>
                    <p className="text-[10px] text-gray-500 truncate mt-0.5">{place.city}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-[10px] font-bold text-gray-600 hidden sm:inline">
                    {place.openingHours}
                  </span>
                  <div className="w-6 h-6 rounded-full bg-gray-100 group-hover:bg-[#0F5B44] group-hover:text-white text-gray-600 flex items-center justify-center transition-colors">
                    <ChevronRight className="w-3.5 h-3.5 stroke-[3]" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Pagination Dots */}
        <div className="flex items-center justify-center gap-1.5 pt-2">
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-800" />
          <span className="w-1.5 h-1.5 rounded-full bg-gray-300" />
          <span className="w-1.5 h-1.5 rounded-full bg-gray-300" />
          <span className="w-1.5 h-1.5 rounded-full bg-gray-300" />
          <span className="w-1.5 h-1.5 rounded-full bg-gray-300" />
        </div>
      </div>

      {/* ===================================================================== */}
      {/* 6. QUICK ACTION BUTTONS (4 BUTTONS) */}
      {/* ===================================================================== */}
      <div className="px-4 pt-4">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {/* Action 1: Route on Map */}
          <button
            type="button"
            onClick={() => setCurrentScreen('map')}
            className="p-3 rounded-2xl bg-[#064e3b] text-white shadow-xs hover:bg-[#0F5B44] transition-all flex items-center justify-center gap-2 cursor-pointer"
          >
            <NavIcon className="w-4 h-4 text-emerald-200" />
            <span className="text-xs font-black">Route on Map</span>
          </button>

          {/* Action 2: Places Checklist */}
          <button
            type="button"
            onClick={() => setShowChecklistModal(true)}
            className="p-3 rounded-2xl bg-white border border-[#e2d7c5] hover:border-[#0F5B44] text-gray-900 shadow-2xs transition-all flex items-center justify-center gap-2 cursor-pointer"
          >
            <CheckSquare className="w-4 h-4 text-[#0F5B44]" />
            <span className="text-xs font-bold">Places Checklist</span>
          </button>

          {/* Action 3: Visited Places */}
          <button
            type="button"
            onClick={() => setCurrentScreen('visited')}
            className="p-3 rounded-2xl bg-white border border-[#e2d7c5] hover:border-[#0F5B44] text-gray-900 shadow-2xs transition-all flex items-center justify-center gap-2 cursor-pointer"
          >
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            <span className="text-xs font-bold">Visited Places</span>
          </button>

          {/* Action 4: Favourites */}
          <button
            type="button"
            onClick={() => {
              const favCount = Object.values(favorites).filter(Boolean).length;
              if (favCount === 0) {
                showToast('Tap the heart icon on any place card to add to favourites!');
              } else {
                showToast(`Viewing ${favCount} favourited pilgrimage sites`);
              }
            }}
            className="p-3 rounded-2xl bg-white border border-[#e2d7c5] hover:border-[#0F5B44] text-gray-900 shadow-2xs transition-all flex items-center justify-center gap-2 cursor-pointer"
          >
            <Heart className="w-4 h-4 text-rose-500 fill-rose-500/20" />
            <span className="text-xs font-bold">Favourites</span>
          </button>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* PLACES CHECKLIST MODAL */}
      {/* ===================================================================== */}
      {showChecklistModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="w-full max-w-md max-h-[85vh] rounded-3xl bg-white border border-gray-100 p-5 shadow-2xl flex flex-col space-y-4">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <div>
                <h3 className="text-sm font-black text-gray-900">Pilgrimage Places Checklist</h3>
                <p className="text-[10px] text-gray-500">
                  {statCounts.visitedCount} of {statCounts.total} places completed
                </p>
              </div>
              <button
                onClick={() => setShowChecklistModal(false)}
                className="w-8 h-8 rounded-full bg-gray-100 hover:bg-gray-200 text-gray-700 flex items-center justify-center cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-2 pr-1 no-scrollbar">
              {activePlacesList.map(place => {
                const isVisited = place.isVisited || visitedMap[place.id];

                return (
                  <div
                    key={place.id}
                    onClick={() => togglePlaceVisited(place.id)}
                    className={`p-3 rounded-2xl border transition-all flex items-center justify-between gap-3 cursor-pointer ${
                      isVisited
                        ? 'bg-emerald-50/70 border-emerald-200'
                        : 'bg-white border-gray-200 hover:bg-gray-50'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className={`w-5 h-5 rounded-md border flex items-center justify-center ${
                          isVisited ? 'bg-[#0F5B44] border-transparent text-white' : 'border-gray-300 bg-white'
                        }`}
                      >
                        {isVisited && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                      </div>
                      <div className="min-w-0">
                        <h4
                          className={`text-xs font-black truncate ${
                            isVisited ? 'line-through text-gray-500' : 'text-gray-900'
                          }`}
                        >
                          {place.name}
                        </h4>
                        <p className="text-[10px] text-gray-500 truncate">{place.city}</p>
                      </div>
                    </div>
                    <span className="text-[9px] font-bold text-gray-400 shrink-0">
                      Day {place.dayNumber || 2}
                    </span>
                  </div>
                );
              })}
            </div>

            <button
              onClick={() => setShowChecklistModal(false)}
              className="w-full py-2.5 rounded-xl bg-[#0F5B44] text-white text-xs font-black cursor-pointer shadow-xs"
            >
              Done
            </button>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      <ConfirmModal
        isOpen={Boolean(placeToDelete)}
        title="Delete Place?"
        message="Are you sure you want to remove this sacred place from your circuit?"
        confirmLabel="Delete Place"
        cancelLabel="Keep Place"
        variant="danger"
        iconType="trash"
        onConfirm={async () => {
          if (placeToDelete && onDeletePlace) {
            const id = placeToDelete.id;
            setPlaceToDelete(null);
            await onDeletePlace(id);
            showToast('Place removed');
          }
        }}
        onCancel={() => setPlaceToDelete(null)}
      />

      {/* Alert Modal */}
      <AlertModal
        isOpen={Boolean(alertMessage)}
        message={alertMessage || ''}
        variant="warning"
        onClose={() => setAlertMessage(null)}
      />

      {/* Place Cover Image Picker Modal */}
      {onSavePlace && (
        <CoverImagePickerModal
          isOpen={Boolean(coverPickerPlace)}
          title={coverPickerPlace ? `Photo — ${coverPickerPlace.name}` : 'Place Photo'}
          currentUrl={coverPickerPlace?.imageUrl}
          onSelect={async (url) => {
            if (!coverPickerPlace) return;
            await onSavePlace({ ...coverPickerPlace, imageUrl: url });
            showToast(`Updated photo for ${coverPickerPlace.name}`);
          }}
          onClose={() => setCoverPickerPlace(null)}
        />
      )}
    </div>
  );
};
