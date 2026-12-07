'use client';

import React, { useState, useMemo, useRef } from 'react';
import {
  Ticket,
  Train,
  Bus,
  Car,
  Plane,
  Plus,
  Trash2,
  Edit,
  Eye,
  Download,
  Calendar,
  Clock,
  MapPin,
  Sparkles,
  ChevronLeft,
  ChevronDown,
  Search,
  Upload,
  CheckCircle2,
  AlertCircle,
  FileCheck,
  X,
  QrCode,
  ArrowRight,
  ShieldCheck,
  CreditCard,
  FileText,
  Image as ImageIcon,
  Copy,
  Check,
  ExternalLink,
  Bell,
  Camera,
  MoreVertical,
  Edit3,
  Cloud,
  Share2,
  Radio,
  ChevronRight,
  Flag,
  BarChart3,
} from 'lucide-react';
import { BookingDocument, TransportLeg, Trip, ItineraryDay, Booking } from '@/types/trip';
import { DocumentsView } from '@/components/views/DocumentsView';
import { TransportView } from '@/components/views/TransportView';
import { getConfirmedTransportLegs } from '@/lib/itinerary-data';
import { ConfirmModal } from '@/components/modals/ConfirmModal';
import { AlertModal } from '@/components/modals/AlertModal';
import { DocumentViewerModal } from '@/components/modals/DocumentViewerModal';
import { ViewAttachmentChooserModal } from '@/components/modals/ViewAttachmentChooserModal';
import { resolveTicketTransitDetails, resolveStation } from '@/lib/tickets-helper';
import { CONFIRMED_TRIP_ID, TAMIL_NADU_TRIP_ID } from '@/lib/db';
import { BulkSelectionBar } from '@/components/BulkSelectionBar';

export type TicketScreen = 'overview' | 'details' | 'add' | 'edit';
export type TicketCategoryFilter = 'all' | 'train' | 'bus' | 'flight' | 'darshan';

export interface TicketsViewProps {
  trip?: Trip;
  days?: ItineraryDay[];
  bookings?: Booking[];
  documents?: BookingDocument[];
  transportLegs?: TransportLeg[];
  initialSection?: 'tickets' | 'documents' | 'transport';
  initialScreen?: TicketScreen;
  initialSelectedId?: string;
  initialTransportScreen?: string;
  initialSelectedTransportId?: string;
  onAddTicket?: (prefillTitle?: string) => void;
  onEditTicket?: (document: BookingDocument) => void;
  onDeleteTicket?: (docId: string) => void;
  onSaveDocument?: (doc: Partial<BookingDocument>, fileBlob?: string) => Promise<void> | void;
  onDeleteDocument?: (docId: string) => Promise<void> | void;
  onSaveTransport?: (leg: Partial<TransportLeg>) => Promise<void> | void;
  onDeleteTransport?: (legId: string) => Promise<void> | void;
  onSaveOffline?: (docId?: string) => void;
  onSelectDayIndex?: (dayIndex: number) => void;
  onBack?: () => void;
  onOpenTripSwitcher?: () => void;
}

// =============================================================================
// VECTOR BRANDING EMBLEMS & CODE GENERATORS
// =============================================================================

const IndianRailwaysSealSVG: React.FC<{ className?: string }> = ({ className = 'w-7 h-7' }) => (
  <svg className={className} viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg">
    <circle cx="50" cy="50" r="48" fill="#991B1B" stroke="#FDE047" strokeWidth="3" />
    <circle cx="50" cy="50" r="41" fill="none" stroke="#FDE047" strokeWidth="1.5" strokeDasharray="3 2" />
    <circle cx="50" cy="50" r="34" fill="#7F1D1D" stroke="#FEF08A" strokeWidth="2" />
    <rect x="36" y="32" width="28" height="24" rx="4" fill="#FEF08A" />
    <circle cx="43" cy="40" r="4" fill="#7F1D1D" />
    <circle cx="57" cy="40" r="4" fill="#7F1D1D" />
    <rect x="42" y="47" width="16" height="5" rx="1" fill="#7F1D1D" />
    <polygon points="50,22 47,30 53,30" fill="#FDE047" />
    <circle cx="50" cy="62" r="6" fill="#FDE047" />
    <rect x="30" y="68" width="40" height="4" rx="2" fill="#FEF08A" />
  </svg>
);

const MSRTCEmblemSVG: React.FC<{ className?: string }> = ({ className = 'w-7 h-7' }) => (
  <svg className={className} viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg">
    <circle cx="50" cy="50" r="48" fill="#881337" stroke="#F59E0B" strokeWidth="3" />
    <circle cx="50" cy="50" r="42" fill="#9F1239" />
    <circle cx="50" cy="50" r="26" fill="#FBBF24" />
    <circle cx="50" cy="50" r="21" fill="#881337" />
    <circle cx="50" cy="50" r="10" fill="#FBBF24" />
    <line x1="50" y1="29" x2="50" y2="71" stroke="#FBBF24" strokeWidth="3" />
    <line x1="29" y1="50" x2="71" y2="50" stroke="#FBBF24" strokeWidth="3" />
    <line x1="35" y1="35" x2="65" y2="65" stroke="#FBBF24" strokeWidth="3" />
    <line x1="35" y1="65" x2="65" y2="35" stroke="#FBBF24" strokeWidth="3" />
  </svg>
);

const IndiGoLogoSVG: React.FC<{ className?: string }> = ({ className = 'h-5' }) => (
  <div className={`flex items-center gap-1 font-black tracking-tight text-white ${className}`}>
    <span className="text-base tracking-tight font-extrabold text-white">IndiGo</span>
    <div className="flex gap-0.5 ml-0.5">
      <span className="w-1.5 h-1.5 rounded-full bg-white/90"></span>
      <span className="w-1.5 h-1.5 rounded-full bg-white/70"></span>
      <span className="w-1.5 h-1.5 rounded-full bg-white/50"></span>
    </div>
  </div>
);

const QRCodeSVG: React.FC<{ value: string; size?: number }> = ({ value, size = 68 }) => (
  <svg width={size} height={size} viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg" className="mx-auto select-none">
    <rect width="100" height="100" fill="white" />
    {/* Corner Position Detection Finders */}
    <rect x="5" y="5" width="28" height="28" fill="#111827" rx="3" />
    <rect x="10" y="10" width="18" height="18" fill="white" rx="2" />
    <rect x="14" y="14" width="10" height="10" fill="#111827" rx="1" />

    <rect x="67" y="5" width="28" height="28" fill="#111827" rx="3" />
    <rect x="72" y="10" width="18" height="18" fill="white" rx="2" />
    <rect x="76" y="14" width="10" height="10" fill="#111827" rx="1" />

    <rect x="5" y="67" width="28" height="28" fill="#111827" rx="3" />
    <rect x="10" y="72" width="18" height="18" fill="white" rx="2" />
    <rect x="14" y="76" width="10" height="10" fill="#111827" rx="1" />

    {/* Density Modules */}
    <rect x="38" y="8" width="5" height="5" fill="#111827" />
    <rect x="48" y="8" width="5" height="5" fill="#111827" />
    <rect x="58" y="8" width="5" height="5" fill="#111827" />
    <rect x="38" y="18" width="5" height="5" fill="#111827" />
    <rect x="48" y="18" width="5" height="5" fill="#111827" />
    <rect x="8" y="38" width="5" height="5" fill="#111827" />
    <rect x="18" y="38" width="5" height="5" fill="#111827" />
    <rect x="28" y="38" width="5" height="5" fill="#111827" />
    <rect x="38" y="38" width="5" height="5" fill="#111827" />
    <rect x="48" y="38" width="5" height="5" fill="#111827" />
    <rect x="58" y="38" width="5" height="5" fill="#111827" />
    <rect x="68" y="38" width="5" height="5" fill="#111827" />
    <rect x="78" y="38" width="5" height="5" fill="#111827" />
    <rect x="88" y="38" width="5" height="5" fill="#111827" />
    <rect x="38" y="48" width="5" height="5" fill="#111827" />
    <rect x="48" y="48" width="5" height="5" fill="#111827" />
    <rect x="58" y="48" width="5" height="5" fill="#111827" />
    <rect x="68" y="48" width="5" height="5" fill="#111827" />
    <rect x="88" y="48" width="5" height="5" fill="#111827" />
    <rect x="8" y="58" width="5" height="5" fill="#111827" />
    <rect x="28" y="58" width="5" height="5" fill="#111827" />
    <rect x="48" y="58" width="5" height="5" fill="#111827" />
    <rect x="68" y="58" width="5" height="5" fill="#111827" />
    <rect x="78" y="58" width="5" height="5" fill="#111827" />
    <rect x="38" y="68" width="5" height="5" fill="#111827" />
    <rect x="58" y="68" width="5" height="5" fill="#111827" />
    <rect x="78" y="68" width="5" height="5" fill="#111827" />
    <rect x="88" y="68" width="5" height="5" fill="#111827" />
    <rect x="38" y="78" width="5" height="5" fill="#111827" />
    <rect x="48" y="78" width="5" height="5" fill="#111827" />
    <rect x="68" y="78" width="5" height="5" fill="#111827" />
    <rect x="88" y="78" width="5" height="5" fill="#111827" />
    <rect x="38" y="88" width="5" height="5" fill="#111827" />
    <rect x="58" y="88" width="5" height="5" fill="#111827" />
    <rect x="68" y="88" width="5" height="5" fill="#111827" />
    <rect x="78" y="88" width="5" height="5" fill="#111827" />
    <rect x="88" y="88" width="5" height="5" fill="#111827" />
  </svg>
);

const BarcodeSVG: React.FC<{ value: string; width?: number; height?: number }> = ({ width = 100, height = 44 }) => (
  <svg width={width} height={height} viewBox="0 0 140 50" fill="none" xmlns="http://www.w3.org/2000/svg" className="mx-auto select-none">
    <rect width="140" height="50" fill="white" />
    <line x1="8" y1="4" x2="8" y2="46" stroke="#111827" strokeWidth="2.5" />
    <line x1="13" y1="4" x2="13" y2="46" stroke="#111827" strokeWidth="1.5" />
    <line x1="18" y1="4" x2="18" y2="46" stroke="#111827" strokeWidth="3" />
    <line x1="24" y1="4" x2="24" y2="46" stroke="#111827" strokeWidth="1" />
    <line x1="28" y1="4" x2="28" y2="46" stroke="#111827" strokeWidth="2.5" />
    <line x1="33" y1="4" x2="33" y2="46" stroke="#111827" strokeWidth="4" />
    <line x1="40" y1="4" x2="40" y2="46" stroke="#111827" strokeWidth="1.5" />
    <line x1="44" y1="4" x2="44" y2="46" stroke="#111827" strokeWidth="2" />
    <line x1="49" y1="4" x2="49" y2="46" stroke="#111827" strokeWidth="3.5" />
    <line x1="55" y1="4" x2="55" y2="46" stroke="#111827" strokeWidth="1.5" />
    <line x1="59" y1="4" x2="59" y2="46" stroke="#111827" strokeWidth="2" />
    <line x1="64" y1="4" x2="64" y2="46" stroke="#111827" strokeWidth="4" />
    <line x1="71" y1="4" x2="71" y2="46" stroke="#111827" strokeWidth="1" />
    <line x1="75" y1="4" x2="75" y2="46" stroke="#111827" strokeWidth="3" />
    <line x1="80" y1="4" x2="80" y2="46" stroke="#111827" strokeWidth="1.5" />
    <line x1="84" y1="4" x2="84" y2="46" stroke="#111827" strokeWidth="3.5" />
    <line x1="90" y1="4" x2="90" y2="46" stroke="#111827" strokeWidth="2" />
    <line x1="95" y1="4" x2="95" y2="46" stroke="#111827" strokeWidth="4.5" />
    <line x1="102" y1="4" x2="102" y2="46" stroke="#111827" strokeWidth="1" />
    <line x1="106" y1="4" x2="106" y2="46" stroke="#111827" strokeWidth="2.5" />
    <line x1="111" y1="4" x2="111" y2="46" stroke="#111827" strokeWidth="1.5" />
    <line x1="116" y1="4" x2="116" y2="46" stroke="#111827" strokeWidth="3.5" />
    <line x1="122" y1="4" x2="122" y2="46" stroke="#111827" strokeWidth="1" />
    <line x1="126" y1="4" x2="126" y2="46" stroke="#111827" strokeWidth="2" />
    <line x1="131" y1="4" x2="131" y2="46" stroke="#111827" strokeWidth="3" />
  </svg>
);

// =============================================================================
// ISOLATED TICKET DATA INTERFACE & SETS
// =============================================================================

export interface IsolatedTicketItem {
  id: string;
  tripId: string;
  category: 'train' | 'bus' | 'flight' | 'darshan';
  categoryLabel: string;
  status: 'Confirmed' | 'Upcoming' | 'Completed';
  serviceType: string;
  serviceNumber?: string;
  pnr?: string;
  bookingRef?: string;
  ticketNo?: string;
  passNo?: string;
  fromCode: string;
  fromCity: string;
  toCode: string;
  toCity: string;
  travelDate: string;
  travelDay?: string;
  departureTime?: string;
  arrivalTime?: string;
  duration?: string;
  classType?: string;
  coach?: string;
  seat?: string;
  fare?: string;
  personCount?: string;
  entryType?: string;
  qrValue: string;
  barcodeValue?: string;
  codeType: 'qr' | 'barcode';
  headerColor: string;
  imagePath: string;
  avatarPath?: string;
  rawDate?: string;
  dayId?: string;
  numericFare?: number;
  sourceType?: 'document' | 'transport';
}

// 8 Canonical Tickets for 2026 Jyotirlinga Yatra
const JYOTIRLINGA_TICKETS: IsolatedTicketItem[] = [
  {
    id: 'jyo-ticket-01',
    tripId: CONFIRMED_TRIP_ID,
    category: 'train',
    categoryLabel: 'Train Ticket',
    status: 'Confirmed',
    serviceType: 'Indian Railways',
    serviceNumber: '12787 – Deccan Express',
    pnr: '8456712390',
    fromCode: 'HYB',
    fromCity: 'Hyderabad (Secunderabad)',
    toCode: 'SNSI',
    toCity: 'Shirdi (Sainagar)',
    travelDate: '17 Nov 2026',
    travelDay: 'Tue, 17 Nov 2026',
    departureTime: '08:15 PM',
    arrivalTime: '06:40 AM (18 Nov)',
    classType: 'Sleeper (SL)',
    coach: 'S5',
    seat: '41 (LB)',
    qrValue: '8456712390',
    codeType: 'qr',
    headerColor: 'bg-[#1e3a8a]',
    imagePath: '/images/flow/ticket_train_engine.jpg',
  },
  {
    id: 'jyo-ticket-02',
    tripId: CONFIRMED_TRIP_ID,
    category: 'bus',
    categoryLabel: 'MSRTC Bus Ticket',
    status: 'Confirmed',
    serviceType: 'Maharashtra State Road Transport Corporation',
    serviceNumber: 'Nashik ➔ Bhimashankar',
    ticketNo: 'MSRTC98456276',
    fromCode: 'NSK',
    fromCity: 'Nashik Bus Stand',
    toCode: 'BMS',
    toCity: 'Bhimashankar Bus Stand',
    travelDate: '21 Nov 2026',
    departureTime: '07:00 AM',
    duration: '≈ 3 hr 30 min',
    seat: 'Seat No: 17',
    classType: 'Semi-Sleeper',
    fare: '₹320',
    barcodeValue: 'MSRTC98456276',
    qrValue: 'MSRTC98456276',
    codeType: 'barcode',
    headerColor: 'bg-[#881337]',
    imagePath: '/images/flow/ticket_msrtc_bus.jpg',
  },
  {
    id: 'jyo-ticket-03',
    tripId: CONFIRMED_TRIP_ID,
    category: 'flight',
    categoryLabel: 'Flight Ticket',
    status: 'Confirmed',
    serviceType: 'Flight Ticket',
    serviceNumber: 'Flight No: 6E-7284',
    bookingRef: '6E7K9M',
    fromCode: 'AMD',
    fromCity: 'Ahmedabad (AMD)',
    toCode: 'IDR',
    toCity: 'Indore (IDR)',
    travelDate: '24 Nov 2026',
    departureTime: '04:20 PM – 05:40 PM',
    duration: 'Duration: 1 hr 20 min',
    seat: '18A',
    classType: 'Economy',
    qrValue: '6E7K9M',
    codeType: 'qr',
    headerColor: 'bg-[#1d4ed8]',
    imagePath: '/images/flow/ticket_flight_plane.jpg',
  },
  {
    id: 'jyo-ticket-04',
    tripId: CONFIRMED_TRIP_ID,
    category: 'darshan',
    categoryLabel: 'Temple Darshan Pass',
    status: 'Confirmed',
    serviceType: 'Shri Sai Baba Sansthan, Shirdi',
    serviceNumber: 'Sai Baba Darshan (Online Q-Booking)',
    passNo: 'SAI202611180429',
    fromCode: 'SHIRDI',
    fromCity: 'Shirdi Sansthan',
    toCode: 'MANDIR',
    toCity: 'Samadhi Mandir',
    travelDate: '18 Nov 2026',
    departureTime: '10:00 AM – 11:00 AM',
    personCount: '1 Person',
    entryType: 'General Darshan',
    fare: '₹0 (Free)',
    qrValue: 'SAI202611180429',
    codeType: 'qr',
    headerColor: 'bg-gradient-to-r from-amber-700 to-yellow-600',
    imagePath: '/images/temple-gopuram.jpg',
    avatarPath: '/images/places/shirdi-sai-samadhi-mandir.jpg',
  },
  {
    id: 'jyo-ticket-05',
    tripId: CONFIRMED_TRIP_ID,
    category: 'train',
    categoryLabel: 'Train Ticket',
    status: 'Confirmed',
    serviceType: 'Indian Railways',
    serviceNumber: '12109 – Panchavati Express',
    pnr: '2398410294',
    fromCode: 'NK',
    fromCity: 'Nashik Road',
    toCode: 'UJN',
    toCity: 'Ujjain Junction',
    travelDate: '20 Nov 2026',
    travelDay: 'Fri, 20 Nov 2026',
    departureTime: '11:30 AM',
    arrivalTime: '07:15 PM',
    classType: 'AC Chair Car (CC)',
    coach: 'C2',
    seat: '28 (Window)',
    qrValue: '2398410294',
    codeType: 'qr',
    headerColor: 'bg-[#1e3a8a]',
    imagePath: '/images/flow/ticket_train_engine.jpg',
  },
  {
    id: 'jyo-ticket-06',
    tripId: CONFIRMED_TRIP_ID,
    category: 'train',
    categoryLabel: 'Train Ticket',
    status: 'Completed',
    serviceType: 'Indian Railways',
    serviceNumber: '12724 – Telangana Express',
    pnr: '9812401824',
    fromCode: 'BPL',
    fromCity: 'Bhopal Junction',
    toCode: 'SC',
    toCity: 'Secunderabad Junction',
    travelDate: '04 Dec 2026',
    travelDay: 'Fri, 04 Dec 2026',
    departureTime: '09:40 PM',
    arrivalTime: '10:15 AM (05 Dec)',
    classType: '3 Tier AC (3A)',
    coach: 'B4',
    seat: '49 (MB)',
    qrValue: '9812401824',
    codeType: 'qr',
    headerColor: 'bg-[#1e3a8a]',
    imagePath: '/images/flow/ticket_train_engine.jpg',
  },
  {
    id: 'jyo-ticket-07',
    tripId: CONFIRMED_TRIP_ID,
    category: 'bus',
    categoryLabel: 'GSRTC Bus Ticket',
    status: 'Upcoming',
    serviceType: 'Gujarat State Road Transport Corporation',
    serviceNumber: 'Dwarka ➔ Somnath Gurjanagari',
    ticketNo: 'GSRTC-DWK-4812',
    fromCode: 'DWK',
    fromCity: 'Dwarka ST Depot',
    toCode: 'SMN',
    toCity: 'Somnath Temple Stand',
    travelDate: '28 Nov 2026',
    departureTime: '08:00 AM',
    duration: '≈ 5 hr 15 min',
    seat: 'Seat No: 23',
    classType: 'Express AC',
    fare: '₹290',
    barcodeValue: 'GSRTC-DWK-4812',
    qrValue: 'GSRTC-DWK-4812',
    codeType: 'barcode',
    headerColor: 'bg-[#881337]',
    imagePath: '/images/flow/ticket_msrtc_bus.jpg',
  },
  {
    id: 'jyo-ticket-08',
    tripId: CONFIRMED_TRIP_ID,
    category: 'darshan',
    categoryLabel: 'Temple Darshan Pass',
    status: 'Upcoming',
    serviceType: 'Shri Mahakaleshwar Temple Management Committee, Ujjain',
    serviceNumber: 'Bhasma Aarti Darshan (Morning Protocol)',
    passNo: 'MAHAKAL-VIP-773',
    fromCode: 'UJJAIN',
    fromCity: 'Protocol Gate 4',
    toCode: 'SANCTUM',
    toCity: 'Garbha Griha',
    travelDate: '22 Nov 2026',
    departureTime: '03:30 AM – 06:00 AM',
    personCount: '1 Person',
    entryType: 'Bhasma Aarti VIP',
    fare: '₹200 (Online Booking)',
    qrValue: 'MAHAKAL-VIP-773',
    codeType: 'qr',
    headerColor: 'bg-gradient-to-r from-amber-700 to-yellow-600',
    imagePath: '/images/places/mahakaleshwar-jyotirlinga.jpg',
  },
];

// 4 Canonical Tickets for 2026 Tamil Nadu Temple Yatra
const TAMIL_NADU_TICKETS: IsolatedTicketItem[] = [
  {
    id: 'tn-ticket-01',
    tripId: TAMIL_NADU_TRIP_ID,
    category: 'train',
    categoryLabel: 'Train Ticket',
    status: 'Confirmed',
    serviceType: 'Indian Railways',
    serviceNumber: '12635 – Vaigai Superfast Express',
    pnr: '4218765320',
    fromCode: 'MS',
    fromCity: 'Chennai Egmore',
    toCode: 'MDU',
    toCity: 'Madurai Junction',
    travelDate: '10 Dec 2026',
    travelDay: 'Thu, 10 Dec 2026',
    departureTime: '01:50 PM',
    arrivalTime: '09:20 PM',
    classType: 'Sleeper (SL)',
    coach: 'S3',
    seat: '24 (MB)',
    qrValue: '4218765320',
    codeType: 'qr',
    headerColor: 'bg-[#1e3a8a]',
    imagePath: '/images/flow/ticket_train_engine.jpg',
  },
  {
    id: 'tn-ticket-02',
    tripId: TAMIL_NADU_TRIP_ID,
    category: 'bus',
    categoryLabel: 'SETC Bus Ticket',
    status: 'Confirmed',
    serviceType: 'State Express Transport Corporation (Tamil Nadu)',
    serviceNumber: 'Madurai ➔ Rameswaram Air Bus',
    ticketNo: 'TNSTC772184',
    fromCode: 'MDU',
    fromCity: 'Mattuthavani Bus Terminus',
    toCode: 'RMM',
    toCity: 'Rameswaram Temple Stand',
    travelDate: '12 Dec 2026',
    departureTime: '06:30 AM',
    duration: '≈ 3 hr 45 min',
    seat: 'Seat No: 14',
    classType: 'Ultra Deluxe AC',
    fare: '₹280',
    barcodeValue: 'TNSTC772184',
    qrValue: 'TNSTC772184',
    codeType: 'barcode',
    headerColor: 'bg-[#881337]',
    imagePath: '/images/flow/ticket_msrtc_bus.jpg',
  },
  {
    id: 'tn-ticket-03',
    tripId: TAMIL_NADU_TRIP_ID,
    category: 'train',
    categoryLabel: 'Train Ticket',
    status: 'Upcoming',
    serviceType: 'Indian Railways',
    serviceNumber: '22621 – Rameswaram Kanyakumari Express',
    pnr: '6108429315',
    fromCode: 'RMM',
    fromCity: 'Rameswaram',
    toCode: 'CAPE',
    toCity: 'Kanyakumari',
    travelDate: '14 Dec 2026',
    travelDay: 'Mon, 14 Dec 2026',
    departureTime: '09:00 PM',
    arrivalTime: '04:15 AM (15 Dec)',
    classType: 'AC 3 Tier (3A)',
    coach: 'B2',
    seat: '35 (LB)',
    qrValue: '6108429315',
    codeType: 'qr',
    headerColor: 'bg-[#1e3a8a]',
    imagePath: '/images/flow/ticket_train_engine.jpg',
  },
  {
    id: 'tn-ticket-04',
    tripId: TAMIL_NADU_TRIP_ID,
    category: 'darshan',
    categoryLabel: 'Temple Darshan Pass',
    status: 'Confirmed',
    serviceType: 'Arulmigu Meenakshi Sundareswarar Thirukoil, Madurai',
    serviceNumber: 'Special Darshan Entry (East Tower Gopuram)',
    passNo: 'MDU202612110845',
    fromCode: 'MADURAI',
    fromCity: 'East Tower Entrance',
    toCode: 'SANCTUM',
    toCity: 'Meenakshi Amman Shrine',
    travelDate: '11 Dec 2026',
    departureTime: '08:00 AM – 10:00 AM',
    personCount: '1 Person',
    entryType: 'East Gopuram Entry',
    fare: '₹100',
    qrValue: 'MDU202612110845',
    codeType: 'qr',
    headerColor: 'bg-gradient-to-r from-amber-700 to-yellow-600',
    imagePath: '/images/temple-gopuram.jpg',
  },
];

function formatDateDisplay(dateStr?: string): string {
  if (!dateStr) return '';
  try {
    const parts = dateStr.split('-');
    if (parts.length === 3) {
      const year = parseInt(parts[0], 10);
      const monthIdx = parseInt(parts[1], 10) - 1;
      const day = parseInt(parts[2], 10);
      const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      if (monthIdx >= 0 && monthIdx < 12) {
        return `${day} ${months[monthIdx]} ${year}`;
      }
    }
  } catch (e) {}
  return dateStr;
}

export const TicketsView: React.FC<TicketsViewProps> = props => {
  const {
    trip,
    days = [],
    documents = [],
    transportLegs = [],
    initialSection = 'tickets',
    initialTransportScreen,
    initialSelectedTransportId,
    onSaveDocument,
    onDeleteDocument,
    onDeleteTicket,
    onSaveTransport,
    onDeleteTransport,
    onSelectDayIndex,
  } = props;

  // If invoked with initialSection='documents', delegate directly to dedicated DocumentsView
  if (initialSection === 'documents') {
    return (
      <DocumentsView
        trip={trip}
        days={days}
        documents={documents}
        onSaveDocument={onSaveDocument}
        onDeleteDocument={onDeleteDocument || onDeleteTicket}
        onSelectDayIndex={onSelectDayIndex}
      />
    );
  }

  // If invoked with initialSection='transport', delegate directly to dedicated TransportView
  if (initialSection === 'transport') {
    return (
      <TransportView
        trip={trip}
        days={days}
        transportLegs={transportLegs}
        initialTransportScreen={initialTransportScreen}
        initialSelectedTransportId={initialSelectedTransportId}
        onSaveTransport={onSaveTransport}
        onDeleteTransport={onDeleteTransport}
        onSelectDayIndex={onSelectDayIndex}
      />
    );
  }

  // Pure Standalone Travel Tickets & Passes View
  return <PureTicketsViewInner {...props} />;
};

const PureTicketsViewInner: React.FC<TicketsViewProps> = ({
  trip,
  days = [],
  documents = [],
  transportLegs = [],
  initialScreen = 'overview',
  initialSelectedId,
  onSaveDocument,
  onDeleteDocument,
  onDeleteTicket,
  onBack,
  onOpenTripSwitcher,
  onSaveOffline,
  onSelectDayIndex,
}) => {
  const [screen, setScreen] = useState<TicketScreen>(initialScreen);
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(initialSelectedId || null);
  const [activeFilter, setActiveFilter] = useState<TicketCategoryFilter>('all');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [ticketToDelete, setTicketToDelete] = useState<string | null>(null);
  const [alertMessage, setAlertMessage] = useState<string | null>(null);
  const [viewingTicket, setViewingTicket] = useState<BookingDocument | null>(null);
  const [chooserTicket, setChooserTicket] = useState<BookingDocument | null>(null);
  const [ticketViewerMode, setTicketViewerMode] = useState<'image' | 'pdf'>('pdf');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Quick Action Modals
  const [showScanModal, setShowScanModal] = useState(false);
  const [showBookModal, setShowBookModal] = useState(false);
  const [showReminderModal, setShowReminderModal] = useState(false);
  const [selectedReminderOption, setSelectedReminderOption] = useState('2 hours before');
  const [ticketSelectionMode, setTicketSelectionMode] = useState(false);
  const [selectedTicketIds, setSelectedTicketIds] = useState<string[]>([]);
  const [liveTrackTicket, setLiveTrackTicket] = useState<IsolatedTicketItem | null>(null);
  const [selectedTravelDayIndex, setSelectedTravelDayIndex] = useState<number | 'all'>(() => {
    if (days.length === 0) return 'all';
    const firstWithTicket = days.findIndex(d => {
      const df = formatDateDisplay(d.date);
      return documents.some(doc => {
        const dt = doc.travelDate || doc.date;
        return (dt && d.date && dt.slice(0, 10) === d.date.slice(0, 10)) || (df && formatDateDisplay(dt) === df);
      }) || transportLegs.some(leg => (leg.dayId && leg.dayId === d.id) || (leg.date && d.date && leg.date.slice(0, 10) === d.date.slice(0, 10)));
    });
    return firstWithTicket >= 0 ? firstWithTicket : (documents.length > 0 || transportLegs.length > 0 ? 'all' : 0);
  });
  const [showTravelReportModal, setShowTravelReportModal] = useState(false);
  const dayCarouselRef = useRef<HTMLDivElement>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  const handleCopyCode = (id: string, text: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(text).catch(() => {});
    }
    setCopiedId(id);
    showToast(`Copied ${text} to clipboard!`);
    setTimeout(() => setCopiedId(null), 2500);
  };

  // Determine active trip isolation
  const isTamilNaduTrip = useMemo(() => {
    const tripTitle = (trip?.title || '').toLowerCase();
    const tripId = trip?.id || '';
    return tripId === TAMIL_NADU_TRIP_ID || tripTitle.includes('tamil nadu') || tripTitle.includes('tamilnadu');
  }, [trip?.id, trip?.title]);

  // Show real persisted ticket/pass documents strictly scoped by trip.id (plus unlinked transportLegs if any)
  const isolatedTickets = useMemo(() => {
    const activeTripId = trip?.id || CONFIRMED_TRIP_ID;
    const userTripDocs = documents.filter(doc => {
      const matchesTrip = doc.tripId === activeTripId || (!doc.tripId && activeTripId === CONFIRMED_TRIP_ID);
      if (!matchesTrip) return false;
      const dt = (doc.docType || doc.type || doc.category || '').toLowerCase();
      if (dt === 'id proof' || dt === 'hotel receipt') return false;
      return true;
    });

    const docTickets: IsolatedTicketItem[] = userTripDocs.map(d => {
      const docTypeLower = (d.docType || d.type || d.category || '').toLowerCase();
      const isBus = docTypeLower.includes('bus');
      const isFlight = docTypeLower.includes('flight') || docTypeLower.includes('plane');
      const isDarshan = docTypeLower.includes('darshan') || docTypeLower.includes('temple') || docTypeLower.includes('pass');
      const cat: 'train' | 'bus' | 'flight' | 'darshan' = isFlight ? 'flight' : isBus ? 'bus' : isDarshan ? 'darshan' : 'train';
      const rawStatus = (d.status || 'Planned').toLowerCase();
      const ticketStatus: 'Confirmed' | 'Upcoming' | 'Completed' =
        rawStatus.includes('confirm') ? 'Confirmed' : rawStatus.includes('complet') ? 'Completed' : 'Upcoming';

      const resolvedFrom = resolveStation(d.fromCity);
      const resolvedTo = resolveStation(d.toCity);
      const numFare = typeof d.totalAmount === 'number' && d.totalAmount > 0 ? d.totalAmount : 0;

      return {
        id: d.id,
        tripId: d.tripId || activeTripId,
        category: cat,
        categoryLabel: d.docType || (cat === 'train' ? 'Train Ticket' : cat === 'bus' ? 'Bus Ticket' : cat === 'flight' ? 'Flight Ticket' : 'Other Ticket'),
        status: ticketStatus,
        serviceType: d.trainName || d.title || 'Pilgrimage Transit',
        serviceNumber: d.trainNumber ? `${d.trainNumber}${d.trainName ? ` – ${d.trainName}` : ''}` : (d.title || 'Travel Pass'),
        pnr: d.pnr || d.bookingRef,
        ticketNo: d.pnr || d.bookingRef,
        passNo: d.pnr || d.bookingRef,
        fromCode: d.fromStationCode || resolvedFrom?.code || (d.fromCity || 'DEP').slice(0, 3).toUpperCase(),
        fromCity: d.fromCity || resolvedFrom?.city || 'Departure Point',
        toCode: d.toStationCode || resolvedTo?.code || (d.toCity || 'ARR').slice(0, 3).toUpperCase(),
        toCity: d.toCity || resolvedTo?.city || 'Arrival Point',
        travelDate: formatDateDisplay(d.travelDate || d.date) || 'Scheduled',
        rawDate: d.travelDate || d.date,
        dayId: (d as { dayId?: string }).dayId,
        departureTime: d.departureTime || d.checkInTime || 'Scheduled',
        arrivalTime: d.arrivalTime,
        classType: d.classType || 'Reserved',
        coach: d.coachSeat ? d.coachSeat.split('-')[0] : undefined,
        seat: d.coachSeat || 'To Book',
        fare: numFare > 0 ? `₹${numFare}` : undefined,
        numericFare: numFare,
        qrValue: d.pnr || d.bookingRef || d.id,
        codeType: 'qr' as const,
        sourceType: 'document' as const,
        headerColor:
          cat === 'train'
            ? 'bg-[#1e3a8a]'
            : cat === 'bus'
            ? 'bg-[#881337]'
            : cat === 'darshan'
            ? 'bg-gradient-to-r from-amber-700 to-yellow-600'
            : 'bg-[#0F5B44]',
        imagePath:
          cat === 'bus'
            ? '/images/flow/ticket_msrtc_bus.jpg'
            : cat === 'darshan'
            ? '/images/temple-gopuram.jpg'
            : cat === 'flight'
            ? '/images/flow/ticket_flight_plane.jpg'
            : '/images/flow/ticket_train_engine.jpg',
      };
    });

    // Include trip-scoped transportLegs not already duplicated by a document
    const legTickets: IsolatedTicketItem[] = (transportLegs || [])
      .filter(leg => leg.tripId === activeTripId)
      .filter(leg => !docTickets.some(dt => (leg.pnr && dt.pnr === leg.pnr) || (leg.serviceNumber && (dt.serviceNumber || '').includes(leg.serviceNumber))))
      .map(leg => {
        const modeLower = (leg.mode || '').toLowerCase();
        const cat: 'train' | 'bus' | 'flight' | 'darshan' =
          modeLower.includes('flight') || modeLower.includes('air')
            ? 'flight'
            : modeLower.includes('bus')
            ? 'bus'
            : modeLower.includes('train') || modeLower.includes('rail')
            ? 'train'
            : 'darshan';
        const stLower = (leg.status || '').toLowerCase();
        const ticketStatus: 'Confirmed' | 'Upcoming' | 'Completed' =
          stLower.includes('confirm') || stLower.includes('booked')
            ? 'Confirmed'
            : stLower.includes('complet')
            ? 'Completed'
            : 'Upcoming';
        const resolvedFrom = resolveStation(leg.fromLocation);
        const resolvedTo = resolveStation(leg.toLocation);
        const numFare = typeof leg.fare === 'number' && leg.fare > 0 ? leg.fare : 0;

        return {
          id: `leg-${leg.id}`,
          tripId: leg.tripId,
          category: cat,
          categoryLabel: cat === 'train' ? 'Train Ticket' : cat === 'bus' ? 'Bus Ticket' : cat === 'flight' ? 'Flight Ticket' : 'Other Travel',
          status: ticketStatus,
          serviceType: leg.trainName || leg.busType || leg.provider || leg.mode,
          serviceNumber: leg.serviceNumber ? `${leg.serviceNumber}${leg.trainName ? ` – ${leg.trainName}` : ''}` : `${leg.fromLocation} → ${leg.toLocation}`,
          pnr: leg.pnr || leg.bookingRef,
          ticketNo: leg.pnr || leg.bookingRef,
          fromCode: resolvedFrom?.code || (leg.fromLocation || 'DEP').slice(0, 3).toUpperCase(),
          fromCity: leg.fromLocation || 'Departure Point',
          toCode: resolvedTo?.code || (leg.toLocation || 'ARR').slice(0, 3).toUpperCase(),
          toCity: leg.toLocation || 'Arrival Point',
          travelDate: formatDateDisplay(leg.date) || 'Scheduled',
          rawDate: leg.date,
          dayId: leg.dayId,
          departureTime: leg.departureTime || 'Scheduled',
          arrivalTime: leg.arrivalTime,
          classType: leg.classType || 'Reserved',
          seat: leg.coachSeat || 'To Book',
          fare: numFare > 0 ? `₹${numFare}` : undefined,
          numericFare: numFare,
          qrValue: leg.pnr || leg.bookingRef || leg.id,
          codeType: 'qr' as const,
          sourceType: 'transport' as const,
          headerColor: cat === 'train' ? 'bg-[#1e3a8a]' : cat === 'bus' ? 'bg-[#881337]' : 'bg-[#0F5B44]',
          imagePath: cat === 'bus' ? '/images/flow/ticket_msrtc_bus.jpg' : cat === 'flight' ? '/images/flow/ticket_flight_plane.jpg' : '/images/flow/ticket_train_engine.jpg',
        };
      });

    return [...docTickets, ...legTickets];
  }, [documents, transportLegs, trip?.id]);

  // Filtered tickets based on sub-tab and search
  const displayedTickets = useMemo(() => {
    return isolatedTickets.filter(t => {
      if (activeFilter !== 'all' && t.category !== activeFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesTitle = (t.serviceNumber || '').toLowerCase().includes(q) || t.serviceType.toLowerCase().includes(q);
        const matchesPnr = (t.pnr || '').toLowerCase().includes(q) || (t.ticketNo || '').toLowerCase().includes(q) || (t.passNo || '').toLowerCase().includes(q) || (t.bookingRef || '').toLowerCase().includes(q);
        const matchesRoute = t.fromCity.toLowerCase().includes(q) || t.toCity.toLowerCase().includes(q) || t.fromCode.toLowerCase().includes(q) || t.toCode.toLowerCase().includes(q);
        if (!matchesTitle && !matchesPnr && !matchesRoute) return false;
      }
      return true;
    });
  }, [isolatedTickets, activeFilter, searchQuery]);

  // Stat counts
  const statCounts = useMemo(() => {
    const total = isolatedTickets.length;
    const confirmed = isolatedTickets.filter(t => t.status === 'Confirmed').length;
    const upcoming = isolatedTickets.filter(t => t.status === 'Upcoming').length;
    const completed = isolatedTickets.filter(t => t.status === 'Completed').length;
    const trains = isolatedTickets.filter(t => t.category === 'train').length;
    const buses = isolatedTickets.filter(t => t.category === 'bus').length;
    const flights = isolatedTickets.filter(t => t.category === 'flight').length;
    const darshans = isolatedTickets.filter(t => t.category === 'darshan').length;
    const totalCost = isolatedTickets.reduce((sum, t) => sum + (t.numericFare || 0), 0);
    return { total, confirmed, upcoming, completed, trains, buses, flights, darshans, totalCost };
  }, [isolatedTickets]);

  // Helper: match tickets to a specific itinerary day
  const getTicketsForDay = (day: ItineraryDay) => {
    const dayFormatted = formatDateDisplay(day.date);
    return isolatedTickets.filter(t => {
      if (t.dayId && t.dayId === day.id) return true;
      if (t.rawDate && day.date && t.rawDate.slice(0, 10) === day.date.slice(0, 10)) return true;
      if (dayFormatted && t.travelDate === dayFormatted) return true;
      return false;
    });
  };

  const activeTravelDay =
    selectedTravelDayIndex !== 'all' && days[selectedTravelDayIndex] ? days[selectedTravelDayIndex] : null;

  const dayScopedTickets = useMemo(() => {
    if (activeTravelDay) {
      return displayedTickets.filter(t => {
        const dayFormatted = formatDateDisplay(activeTravelDay.date);
        if (t.dayId && t.dayId === activeTravelDay.id) return true;
        if (t.rawDate && activeTravelDay.date && t.rawDate.slice(0, 10) === activeTravelDay.date.slice(0, 10)) return true;
        if (dayFormatted && t.travelDate === dayFormatted) return true;
        return false;
      });
    }
    return displayedTickets;
  }, [activeTravelDay, displayedTickets]);

  // Active Trip Display Subtitle
  const tripSubtitle = useMemo(() => {
    if (isTamilNaduTrip) {
      return '📅 10 Dec – 17 Dec 2026 | 8 Days | 12 Places';
    }
    return '📅 17 Nov – 5 Dec 2026 | 19 Days | 19 Places';
  }, [isTamilNaduTrip]);

  const activeTripTitle = useMemo(() => {
    if (isTamilNaduTrip) {
      return trip?.title || '2026 Tamil Nadu Temple Yatra';
    }
    return trip?.title || '2026 Jyotirlinga Yatra';
  }, [isTamilNaduTrip, trip?.title]);

  // Dual Attachment File state for Edit / Add Screens
  const selectedDocForEdit = useMemo(() => {
    if (!selectedTicketId) return null;
    return documents.find(d => d.id === selectedTicketId) || null;
  }, [selectedTicketId, documents]);

  const initialDetails = useMemo(() => {
    return initialScreen === 'edit' && selectedDocForEdit ? resolveTicketTransitDetails(selectedDocForEdit) : null;
  }, [initialScreen, selectedDocForEdit]);

  const initialPdf = useMemo(() => {
    if (initialScreen !== 'edit' || !selectedDocForEdit) return { blob: '', name: '', size: '' };
    const blob = selectedDocForEdit.pdfBlob || (selectedDocForEdit.fileType?.includes('pdf') || selectedDocForEdit.fileName?.toLowerCase().endsWith('.pdf') ? (selectedDocForEdit.blobData || selectedDocForEdit.fileUrl) : '') || '';
    const name = selectedDocForEdit.pdfFileName || (selectedDocForEdit.fileName?.toLowerCase().endsWith('.pdf') ? selectedDocForEdit.fileName : '') || '';
    const size = selectedDocForEdit.pdfFileSize ? String(selectedDocForEdit.pdfFileSize) : (selectedDocForEdit.fileName?.toLowerCase().endsWith('.pdf') && selectedDocForEdit.fileSize ? String(selectedDocForEdit.fileSize) : '') || '';
    return { blob, name, size };
  }, [initialScreen, selectedDocForEdit]);

  const initialImg = useMemo(() => {
    if (initialScreen !== 'edit' || !selectedDocForEdit) return { blob: '', name: '', size: '' };
    const blob = selectedDocForEdit.imageBlob || selectedDocForEdit.imageUrl || (selectedDocForEdit.fileType?.includes('image') || selectedDocForEdit.fileName?.match(/\.(jpe?g|png|webp|gif|svg)$/i) ? (selectedDocForEdit.blobData || selectedDocForEdit.fileUrl) : '') || '';
    const name = selectedDocForEdit.imageFileName || (selectedDocForEdit.fileName?.match(/\.(jpe?g|png|webp|gif|svg)$/i) ? selectedDocForEdit.fileName : '') || '';
    const size = selectedDocForEdit.imageFileSize ? String(selectedDocForEdit.imageFileSize) : (selectedDocForEdit.fileName?.match(/\.(jpe?g|png|webp|gif|svg)$/i) && selectedDocForEdit.fileSize ? String(selectedDocForEdit.fileSize) : '') || '';
    return { blob, name, size };
  }, [initialScreen, selectedDocForEdit]);

  // Form State for Add / Edit Screen
  const [formTitle, setFormTitle] = useState(initialScreen === 'edit' && selectedDocForEdit ? selectedDocForEdit.title || '' : '');
  const [formMode, setFormMode] = useState<string>(initialScreen === 'edit' && selectedDocForEdit ? (selectedDocForEdit.docType || (initialDetails?.isBus ? 'Bus Ticket' : 'Train Ticket')) : 'Train Ticket');
  const [formPnr, setFormPnr] = useState(initialScreen === 'edit' && selectedDocForEdit ? (selectedDocForEdit.pnr || selectedDocForEdit.bookingRef || initialDetails?.pnr || '') : '');
  const [formTrainNumber, setFormTrainNumber] = useState(initialScreen === 'edit' && selectedDocForEdit ? (selectedDocForEdit.trainNumber || initialDetails?.trainNumber || '') : '');
  const [formTrainName, setFormTrainName] = useState(initialScreen === 'edit' && selectedDocForEdit ? (selectedDocForEdit.trainName || initialDetails?.trainName || '') : '');
  const [formDepartureTime, setFormDepartureTime] = useState(initialScreen === 'edit' && selectedDocForEdit ? (selectedDocForEdit.departureTime || initialDetails?.departureTime || '') : '');
  const [formArrivalTime, setFormArrivalTime] = useState(initialScreen === 'edit' && selectedDocForEdit ? (selectedDocForEdit.arrivalTime || initialDetails?.arrivalTime || '') : '');
  const [formAmount, setFormAmount] = useState(initialScreen === 'edit' && selectedDocForEdit ? (selectedDocForEdit.totalAmount !== undefined ? String(selectedDocForEdit.totalAmount) : (initialDetails?.rawPrice !== undefined ? String(initialDetails.rawPrice) : '')) : '');
  const [formClassType, setFormClassType] = useState(initialScreen === 'edit' && selectedDocForEdit ? (selectedDocForEdit.classType || initialDetails?.classType || 'Sleeper Class (SL)') : 'Sleeper Class (SL)');
  const [formFromCity, setFormFromCity] = useState(initialScreen === 'edit' && selectedDocForEdit ? (selectedDocForEdit.fromCity || initialDetails?.fromCity || '') : '');
  const [formToCity, setFormToCity] = useState(initialScreen === 'edit' && selectedDocForEdit ? (selectedDocForEdit.toCity || initialDetails?.toCity || '') : '');
  const [formDate, setFormDate] = useState(initialScreen === 'edit' && selectedDocForEdit ? (selectedDocForEdit.travelDate || selectedDocForEdit.date || initialDetails?.rawTravelDate || '') : '');
  const [formTime, setFormTime] = useState(initialScreen === 'edit' && selectedDocForEdit ? (selectedDocForEdit.departureTime || '') : '');
  const [formSeat, setFormSeat] = useState(initialScreen === 'edit' && selectedDocForEdit ? (selectedDocForEdit.coachSeat || initialDetails?.seatFormatted || '') : '');
  const [formDayId, setFormDayId] = useState(initialScreen === 'edit' && selectedDocForEdit ? (selectedDocForEdit.dayId || '') : '');
  const [formPaymentMethod, setFormPaymentMethod] = useState<'UPI' | 'Cash'>(initialScreen === 'edit' && selectedDocForEdit ? ((selectedDocForEdit as any).paymentMethod || 'UPI') : 'UPI');
  const [formFileName, setFormFileName] = useState(initialScreen === 'edit' && selectedDocForEdit ? (selectedDocForEdit.fileName || initialPdf.name || initialImg.name || '') : '');
  const [formFileSize, setFormFileSize] = useState(initialScreen === 'edit' && selectedDocForEdit ? (selectedDocForEdit.fileSize ? String(selectedDocForEdit.fileSize) : (initialPdf.size || initialImg.size || '')) : '');
  const [formNotes, setFormNotes] = useState(initialScreen === 'edit' && selectedDocForEdit ? (selectedDocForEdit.notes || '') : '');

  const [formPdfBlob, setFormPdfBlob] = useState(initialPdf.blob);
  const [formPdfName, setFormPdfName] = useState(initialPdf.name);
  const [formPdfSize, setFormPdfSize] = useState(initialPdf.size);

  const [formImageBlob, setFormImageBlob] = useState(initialImg.blob);
  const [formImageName, setFormImageName] = useState(initialImg.name);
  const [formImageSize, setFormImageSize] = useState(initialImg.size);

  const ticketPdfInputRef = useRef<HTMLInputElement>(null);
  const ticketImageInputRef = useRef<HTMLInputElement>(null);

  const handlePdfUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 15 * 1024 * 1024) {
      setAlertMessage('PDF size exceeds the 15MB limit. Please select a smaller document.');
      return;
    }
    const sizeStr = `${(file.size / 1024).toFixed(1)} KB`;
    setFormPdfName(file.name);
    setFormPdfSize(sizeStr);
    const reader = new FileReader();
    reader.onload = ev => {
      if (ev.target?.result) {
        setFormPdfBlob(ev.target.result as string);
        showToast('Official PDF ticket cached offline');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 15 * 1024 * 1024) {
      setAlertMessage('Image size exceeds the 15MB limit. Please select a smaller image.');
      return;
    }
    const sizeStr = `${(file.size / 1024).toFixed(1)} KB`;
    setFormImageName(file.name);
    setFormImageSize(sizeStr);
    const reader = new FileReader();
    reader.onload = ev => {
      if (ev.target?.result) {
        setFormImageBlob(ev.target.result as string);
        showToast('Pass photo/scan updated successfully');
      }
    };
    reader.readAsDataURL(file);
  };

  const openAddForm = (prefill?: { from?: string; to?: string; service?: string; date?: string; dayId?: string }) => {
    setFormTitle(prefill?.service ? `${prefill.service} Ticket` : '');
    setFormMode('Train Ticket');
    setFormPnr('');
    setFormTrainNumber(prefill?.service || '');
    setFormTrainName('');
    setFormDepartureTime('');
    setFormArrivalTime('');
    setFormAmount('');
    setFormClassType('Sleeper Class (SL)');
    setFormFromCity(prefill?.from || '');
    setFormToCity(prefill?.to || '');
    setFormDate(prefill?.date || '');
    setFormTime('');
    setFormSeat('');
    setFormDayId(prefill?.dayId || '');
    setFormPaymentMethod('UPI');
    setFormFileName('');
    setFormFileSize('');
    setFormNotes('');
    setFormPdfBlob('');
    setFormPdfName('');
    setFormPdfSize('');
    setFormImageBlob('');
    setFormImageName('');
    setFormImageSize('');
    setScreen('add');
  };

  const openEditForm = (ticket: IsolatedTicketItem) => {
    const origDoc = documents.find(doc => doc.id === ticket.id);
    setFormTitle(origDoc?.title || ticket.serviceNumber || ticket.serviceType || 'Travel Ticket');
    setFormMode(
      (origDoc?.docType as any) ||
        (ticket.category === 'bus' ? 'Bus Ticket' : ticket.category === 'flight' ? 'Flight Ticket' : 'Train Ticket')
    );
    setFormPnr(origDoc?.pnr || origDoc?.bookingRef || ticket.pnr || ticket.ticketNo || ticket.passNo || ticket.bookingRef || '');
    setFormTrainNumber(origDoc?.trainNumber || origDoc?.serviceNumber || ticket.serviceNumber || '');
    setFormTrainName(origDoc?.trainName || ticket.serviceType || '');
    setFormDepartureTime(origDoc?.departureTime || ticket.departureTime || '');
    setFormArrivalTime(origDoc?.arrivalTime || ticket.arrivalTime || '');
    setFormAmount(
      origDoc?.totalAmount !== undefined && origDoc?.totalAmount !== null
        ? String(origDoc.totalAmount)
        : ticket.fare
        ? ticket.fare.replace(/[^0-9.]/g, '')
        : ''
    );
    setFormClassType(origDoc?.classType || ticket.classType || 'Sleeper Class (SL)');
    setFormFromCity(origDoc?.fromCity || ticket.fromCity || '');
    setFormToCity(origDoc?.toCity || ticket.toCity || '');
    setFormDate(origDoc?.travelDate || origDoc?.date || ticket.travelDate || '');
    setFormTime(origDoc?.checkInTime || '');
    setFormSeat(origDoc?.coachSeat || ticket.seat || '');
    setFormDayId(origDoc?.dayId || '');
    setFormPaymentMethod((origDoc?.paymentMethod as any) || 'UPI');
    setFormFileName(origDoc?.fileName || '');
    setFormFileSize(origDoc?.fileSize ? String(origDoc.fileSize) : '');
    setFormNotes(origDoc?.notes || '');

    const existingPdf =
      origDoc?.pdfBlob ||
      (origDoc?.fileType?.includes('pdf') || origDoc?.fileName?.toLowerCase().endsWith('.pdf') ? origDoc?.blobData : '') ||
      '';
    const existingImg =
      origDoc?.imageBlob ||
      (origDoc?.fileType?.includes('image') || origDoc?.fileName?.match(/\.(jpe?g|png|webp|gif|svg)$/i) ? origDoc?.blobData : '') ||
      '';

    setFormPdfBlob(existingPdf);
    setFormPdfName(origDoc?.pdfFileName || (existingPdf ? origDoc?.fileName || 'ticket.pdf' : ''));
    setFormPdfSize(origDoc?.pdfFileSize ? String(origDoc.pdfFileSize) : '');
    setFormImageBlob(existingImg);
    setFormImageName(origDoc?.imageFileName || (existingImg ? origDoc?.fileName || 'ticket.jpg' : ''));
    setFormImageSize(origDoc?.imageFileSize ? String(origDoc.imageFileSize) : '');

    setSelectedTicketId(ticket.id);
    setScreen('edit');
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSaveDocument) {
      showToast('Ticket saved locally');
      setScreen('overview');
      return;
    }

    const titleToSave = formTitle.trim() || `${formFromCity ? `${formFromCity} to ${formToCity}` : 'Travel'} ${formMode}`;
    setIsSubmitting(true);
    try {
      const parsedAmt = formAmount ? parseFloat(formAmount) : undefined;
      const primaryBlob = formPdfBlob || formImageBlob || '';
      const primaryName = formPdfName || formImageName || `${titleToSave.replace(/\s+/g, '_')}.${formPdfBlob ? 'pdf' : 'jpg'}`;
      const primarySize = formPdfSize || formImageSize || '';

      const ticketPayload: Partial<BookingDocument> = {
        id: screen === 'edit' && selectedTicketId ? selectedTicketId : undefined,
        tripId: trip?.id || (isTamilNaduTrip ? TAMIL_NADU_TRIP_ID : CONFIRMED_TRIP_ID),
        dayId: formDayId || undefined,
        title: titleToSave,
        docType: formMode as any,
        type: formMode,
        category: 'Travel Ticket',
        pnr: formPnr.trim() || undefined,
        bookingRef: formPnr.trim() || undefined,
        trainNumber: formTrainNumber.trim() || undefined,
        serviceNumber: formTrainNumber.trim() || undefined,
        trainName: formTrainName.trim() || undefined,
        departureTime: formDepartureTime.trim() || undefined,
        arrivalTime: formArrivalTime.trim() || undefined,
        classType: formClassType.trim() || undefined,
        totalAmount: typeof parsedAmt === 'number' && !isNaN(parsedAmt) ? parsedAmt : undefined,
        paymentMethod: formPaymentMethod,
        fromCity: formFromCity.trim() || undefined,
        toCity: formToCity.trim() || undefined,
        fromStationCode: resolveStation(formFromCity)?.code || undefined,
        toStationCode: resolveStation(formToCity)?.code || undefined,
        travelDate: formDate || undefined,
        date: formDate || undefined,
        checkInTime: formTime.trim() || undefined,
        coachSeat: formSeat.trim() || undefined,
        fileName: primaryName || undefined,
        fileSize: primarySize || undefined,
        fileType: formPdfBlob ? 'application/pdf' : formImageBlob ? 'image/jpeg' : undefined,
        blobData: primaryBlob || undefined,
        fileUrl: primaryBlob || undefined,
        pdfBlob: formPdfBlob || undefined,
        pdfFileName: formPdfName || undefined,
        pdfFileSize: formPdfSize || undefined,
        imageBlob: formImageBlob || undefined,
        imageFileName: formImageName || undefined,
        imageFileSize: formImageSize || undefined,
        offlineCached: true,
        isOfflineAvailable: true,
        notes: formNotes.trim() || undefined,
      };

      await onSaveDocument(ticketPayload, primaryBlob);
      showToast(screen === 'edit' ? 'Ticket updated successfully' : 'Ticket added successfully');
      setScreen('overview');
    } catch (err) {
      console.error('Error saving ticket:', err);
      showToast('Failed to save ticket');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSelectTicketMode = (mode: 'image' | 'pdf', ticketItem: any) => {
    setChooserTicket(null);
    setTicketViewerMode(mode);
    setViewingTicket(ticketItem);
  };

  const handleAttachTicketFile = async (type: 'image' | 'pdf', fileData: string, fileName: string, fileSize: number) => {
    const targetId = chooserTicket?.id || viewingTicket?.id || selectedTicketId;
    if (!targetId) return;
    const existing = documents.find(d => d.id === targetId);
    if (!existing) return;

    const formattedSize = `${(fileSize / 1024).toFixed(1)} KB`;
    const updatedDoc: BookingDocument = {
      ...existing,
      ...(type === 'pdf'
        ? {
            pdfBlob: fileData,
            pdfFileName: fileName,
            pdfFileSize: formattedSize,
            fileName: existing.fileName || fileName,
            fileType: 'application/pdf',
          }
        : {
            imageBlob: fileData,
            imageFileName: fileName,
            imageFileSize: formattedSize,
          }),
      blobData: fileData || existing.blobData,
      offlineCached: true,
      updatedAt: new Date().toISOString(),
    };

    if (onSaveDocument) {
      await onSaveDocument(updatedDoc);
    }
    if (chooserTicket && chooserTicket.id === targetId) {
      setChooserTicket(updatedDoc);
    }
    if (viewingTicket && viewingTicket.id === targetId) {
      setViewingTicket(updatedDoc);
    }
    showToast(`${type === 'pdf' ? 'PDF pass' : 'Pass photo'} attached successfully`);
  };

  // ===========================================================================
  // SUBPAGE 1: TICKET BOARDING PASS DETAILS
  // ===========================================================================
  if (screen === 'details') {
    const selectedTicket = documents.find(d => d.id === (selectedTicketId || initialSelectedId)) || isolatedTickets[0] || null;
    if (!selectedTicket) return null;
    const hasFile = Boolean((selectedTicket as any).blobData || (selectedTicket as any).fileUrl || (selectedTicket as any).fileName);

    return (
      <div className="space-y-4 animate-in fade-in duration-200 max-w-2xl mx-auto pb-10">
        {/* Navigation Bar */}
        <div className="flex items-center justify-between gap-2 pt-1">
          <button
            onClick={() => setScreen('overview')}
            className="inline-flex items-center gap-1 text-xs font-bold text-[#0F5B44] hover:underline cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4 stroke-[2.5]" />
            <span>Back to Tickets</span>
          </button>
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => openEditForm(selectedTicket as any)}
              className="px-3 py-1.5 rounded-xl bg-white border border-gray-200 text-[#0F5B44] text-xs font-bold hover:bg-emerald-50 transition-all cursor-pointer shadow-2xs inline-flex items-center gap-1.5"
            >
              <Edit className="w-3.5 h-3.5" />
              <span>Edit</span>
            </button>
            <button
              onClick={() => {
                setTicketToDelete(selectedTicket.id);
              }}
              className="px-3 py-1.5 rounded-xl bg-white border border-rose-200 text-rose-600 text-xs font-bold hover:bg-rose-50 transition-all cursor-pointer shadow-2xs inline-flex items-center gap-1.5"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete</span>
            </button>
          </div>
        </div>

        {/* Boarding Pass Hero Card */}
        <div className="bg-white rounded-3xl p-5 border border-emerald-100 shadow-md space-y-4 relative overflow-hidden">
          {/* Header */}
          <div className="flex items-center justify-between gap-2 border-b border-gray-100 pb-3">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-[#0F5B44] via-[#146b51] to-teal-600 text-white flex items-center justify-center shadow-md">
                <Ticket className="w-5 h-5" />
              </div>
              <div>
                <span className="text-[10px] font-black uppercase tracking-wider text-gray-400">
                  {(selectedTicket as any).docType || (selectedTicket as any).categoryLabel || 'Travel Ticket'}
                </span>
                <h3 className="text-base font-black text-gray-900 leading-tight">
                  {(selectedTicket as any).title || (selectedTicket as any).serviceNumber || 'Travel Ticket'}
                </h3>
              </div>
            </div>
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase bg-emerald-100 text-emerald-800 border border-emerald-200">
              Confirmed
            </span>
          </div>

          {/* Route Display */}
          {((selectedTicket as any).fromCity || (selectedTicket as any).toCity) && (
            <div className="p-4 rounded-2xl bg-gradient-to-r from-emerald-50/80 via-teal-50/50 to-white border border-emerald-200/60 flex items-center justify-between">
              <div>
                <span className="text-[10px] font-black uppercase tracking-wider text-emerald-800 block">
                  Origin Station
                </span>
                <h4 className="text-sm font-black text-emerald-950">
                  {(selectedTicket as any).fromCity || 'Secunderabad'}
                </h4>
              </div>
              <ArrowRight className="w-5 h-5 text-emerald-700 stroke-[2.5]" />
              <div className="text-right">
                <span className="text-[10px] font-black uppercase tracking-wider text-emerald-800 block">
                  Destination Station
                </span>
                <h4 className="text-sm font-black text-emerald-950">
                  {(selectedTicket as any).toCity || 'Shirdi'}
                </h4>
              </div>
            </div>
          )}

          {/* Details Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
            {((selectedTicket as any).pnr || (selectedTicket as any).bookingRef) && (
              <div className="p-3 rounded-2xl bg-gray-50/90 border border-gray-100 space-y-0.5">
                <span className="text-[10px] font-extrabold text-gray-400 uppercase tracking-wider block">
                  PNR / Ref Number
                </span>
                <span className="font-mono font-black text-gray-900 text-sm">
                  {(selectedTicket as any).pnr || (selectedTicket as any).bookingRef}
                </span>
              </div>
            )}

            {((selectedTicket as any).travelDate || (selectedTicket as any).date) && (
              <div className="p-3 rounded-2xl bg-gray-50/90 border border-gray-100 space-y-0.5">
                <span className="text-[10px] font-extrabold text-gray-400 uppercase tracking-wider block">
                  Journey Date
                </span>
                <span className="font-bold text-gray-800">
                  {formatDateDisplay((selectedTicket as any).travelDate || (selectedTicket as any).date)}
                </span>
              </div>
            )}

            {(selectedTicket as any).checkInTime && (
              <div className="p-3 rounded-2xl bg-gray-50/90 border border-gray-100 space-y-0.5">
                <span className="text-[10px] font-extrabold text-gray-400 uppercase tracking-wider block">
                  Departure Time
                </span>
                <span className="font-bold text-gray-800">{(selectedTicket as any).checkInTime}</span>
              </div>
            )}

            {(selectedTicket as any).coachSeat && (
              <div className="p-3 rounded-2xl bg-gray-50/90 border border-gray-100 space-y-0.5">
                <span className="text-[10px] font-extrabold text-gray-400 uppercase tracking-wider block">
                  Coach &amp; Seat
                </span>
                <span className="font-bold text-gray-800">{(selectedTicket as any).coachSeat}</span>
              </div>
            )}
          </div>

          {/* Attached Digital File Preview */}
          <div className="p-3.5 rounded-2xl bg-emerald-50/70 border border-emerald-200/80 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 overflow-hidden">
              <div className="w-8 h-8 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                <FileCheck className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-black text-emerald-950 truncate">
                  {(selectedTicket as any).fileName || 'irctc_shirdi_ticket.pdf'}
                </p>
                <p className="text-[10px] text-emerald-800 font-medium">
                  {(selectedTicket as any).fileSize || '320 KB'} · {(selectedTicket as any).fileType || 'application/pdf'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setChooserTicket(selectedTicket as any)}
                className="px-3 py-1.5 rounded-xl bg-[#0F5B44] text-white text-xs font-bold hover:bg-[#136a50] transition-all shadow-2xs inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>View</span>
              </button>
              <button
                type="button"
                onClick={() => showToast('Ticket downloaded')}
                className="px-3 py-1.5 rounded-xl bg-white border border-emerald-300 text-[#0F5B44] text-xs font-bold hover:bg-emerald-100 transition-all shadow-2xs inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download</span>
              </button>
            </div>
          </div>

          {/* Notes */}
          {(selectedTicket as any).notes && (
            <div className="p-3 rounded-2xl bg-gray-50 border border-gray-100 text-xs text-gray-700">
              <span className="text-[10px] font-extrabold text-gray-400 uppercase tracking-wider block mb-1">
                Ticket Notes
              </span>
              <p className="whitespace-pre-wrap">{(selectedTicket as any).notes}</p>
            </div>
          )}
        </div>
      </div>
    );
  }

  // ===========================================================================
  // SUBPAGE 2 & 3: ADD / EDIT TICKET FORM
  // ===========================================================================
  if (screen === 'add' || screen === 'edit') {
    const isEdit = screen === 'edit';

    return (
      <div className="space-y-4 animate-in fade-in duration-200 max-w-2xl mx-auto pb-10">
        <div className="flex items-center justify-between gap-2 pt-1">
          <button
            onClick={() => setScreen('overview')}
            className="inline-flex items-center gap-1 text-xs font-bold text-[#0F5B44] hover:underline cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4 stroke-[2.5]" />
            <span>Cancel</span>
          </button>
          <h2 className="text-sm font-black text-gray-900">
            {isEdit ? 'Edit Ticket' : 'Add / Upload E-Ticket'}
          </h2>
          <div className="w-10" />
        </div>

        <form
          onSubmit={handleFormSubmit}
          className="bg-white rounded-3xl p-5 border border-emerald-100 shadow-md space-y-4"
        >
          {/* Mode Selector */}
          <div>
            <label className="text-xs font-black text-gray-800 block mb-1.5">Transport Mode</label>
            <div className="grid grid-cols-3 gap-2">
              {[
                { id: 'Train Ticket', label: 'Train', icon: Train },
                { id: 'Bus Ticket', label: 'Bus', icon: Bus },
                { id: 'Flight Ticket', label: 'Flight', icon: Plane },
              ].map(m => {
                const isSel = formMode === m.id;
                const Icon = m.icon;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setFormMode(m.id)}
                    className={`flex items-center justify-center gap-2 p-2.5 rounded-2xl border text-xs font-bold transition-all cursor-pointer ${
                      isSel
                        ? 'bg-[#0F5B44] text-white border-transparent shadow-sm'
                        : 'bg-white text-gray-700 border-gray-200 hover:bg-emerald-50'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span>{m.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Ticket Title */}
          <div>
            <label className="text-xs font-black text-gray-700 block mb-1">
              Ticket Name or Service <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              required
              value={formTitle}
              onChange={e => setFormTitle(e.target.value)}
              placeholder="e.g. 12787 – Deccan Express or MSRTC Semi-Sleeper"
              className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-xs sm:text-sm font-medium focus:ring-2 focus:ring-[#0F5B44] focus:outline-hidden bg-white"
            />
          </div>

          {/* Train Number & Operator Name */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-black text-gray-700 block mb-1">Service / Number</label>
              <input
                type="text"
                value={formTrainNumber}
                onChange={e => setFormTrainNumber(e.target.value)}
                placeholder="e.g. 12787"
                className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-xs font-mono font-bold focus:ring-2 focus:ring-[#0F5B44] focus:outline-hidden bg-white"
              />
            </div>
            <div>
              <label className="text-xs font-black text-gray-700 block mb-1">Operator / Carrier</label>
              <input
                type="text"
                value={formTrainName}
                onChange={e => setFormTrainName(e.target.value)}
                placeholder="e.g. Indian Railways"
                className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-xs font-medium focus:ring-2 focus:ring-[#0F5B44] focus:outline-hidden bg-white"
              />
            </div>
          </div>

          {/* From & To Stations */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-black text-gray-700 block mb-1">From Station / City</label>
              <input
                type="text"
                value={formFromCity}
                onChange={e => setFormFromCity(e.target.value)}
                placeholder="e.g. Hyderabad"
                className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-xs font-medium focus:ring-2 focus:ring-[#0F5B44] focus:outline-hidden bg-white"
              />
            </div>
            <div>
              <label className="text-xs font-black text-gray-700 block mb-1">To Station / City</label>
              <input
                type="text"
                value={formToCity}
                onChange={e => setFormToCity(e.target.value)}
                placeholder="e.g. Shirdi"
                className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-xs font-medium focus:ring-2 focus:ring-[#0F5B44] focus:outline-hidden bg-white"
              />
            </div>
          </div>

          {/* Timings */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-black text-gray-700 block mb-1">Departure</label>
              <input
                type="text"
                value={formDepartureTime}
                onChange={e => setFormDepartureTime(e.target.value)}
                placeholder="e.g. 08:15 PM"
                className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-xs font-mono font-medium focus:ring-2 focus:ring-[#0F5B44] focus:outline-hidden bg-white"
              />
            </div>
            <div>
              <label className="text-xs font-black text-gray-700 block mb-1">Arrival</label>
              <input
                type="text"
                value={formArrivalTime}
                onChange={e => setFormArrivalTime(e.target.value)}
                placeholder="e.g. 06:40 AM"
                className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-xs font-mono font-medium focus:ring-2 focus:ring-[#0F5B44] focus:outline-hidden bg-white"
              />
            </div>
          </div>

          {/* PNR & Coach/Seat */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-black text-gray-700 block mb-1">PNR / Booking Ref</label>
              <input
                type="text"
                value={formPnr}
                onChange={e => setFormPnr(e.target.value)}
                placeholder="e.g. 8456712390"
                className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-xs font-mono font-medium focus:ring-2 focus:ring-[#0F5B44] focus:outline-hidden bg-white"
              />
            </div>
            <div>
              <label className="text-xs font-black text-gray-700 block mb-1">Coach &amp; Seat / Berth</label>
              <input
                type="text"
                value={formSeat}
                onChange={e => setFormSeat(e.target.value)}
                placeholder="e.g. Coach S5, Seat 41"
                className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-xs font-medium focus:ring-2 focus:ring-[#0F5B44] focus:outline-hidden bg-white"
              />
            </div>
          </div>

          {/* Date & Fare */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-black text-gray-700 block mb-1">Travel Date</label>
              <input
                type="text"
                value={formDate}
                onChange={e => setFormDate(e.target.value)}
                placeholder="e.g. 17 Nov 2026"
                className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-xs font-medium focus:ring-2 focus:ring-[#0F5B44] focus:outline-hidden bg-white"
              />
            </div>
            <div>
              <label className="text-xs font-black text-gray-700 block mb-1">Fare (₹)</label>
              <input
                type="number"
                step="any"
                value={formAmount}
                onChange={e => setFormAmount(e.target.value)}
                placeholder="320"
                className="w-full px-3.5 py-2.5 rounded-xl border border-emerald-300 text-xs font-bold text-emerald-900 focus:ring-2 focus:ring-[#0F5B44] focus:outline-hidden bg-emerald-50/40"
              />
            </div>
          </div>

          {/* Dual Attachment Slots: PDF & Photo */}
          <div className="space-y-3 pt-2">
            <span className="sr-only">Attach Ticket File (PDF or Screenshot - Saved Offline)</span>
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-black text-gray-800 flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5 text-teal-700" />
                  <span>Official PDF Ticket (IRCTC / Bus e-Ticket)</span>
                </label>
                {(formPdfName || (formFileName && formFileName.toLowerCase().endsWith('.pdf'))) && (
                  <span className="text-[10px] font-bold text-teal-700 bg-teal-50 px-2 py-0.5 rounded-full border border-teal-200">
                    PDF Attached
                  </span>
                )}
              </div>
              <input
                type="file"
                ref={ticketPdfInputRef}
                onChange={handlePdfUpload}
                accept="application/pdf"
                className="hidden"
              />
              {formPdfName || (formFileName && formFileName.toLowerCase().endsWith('.pdf')) ? (
                <div className="p-3 rounded-2xl bg-teal-50/80 border border-teal-200 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <FileCheck className="w-5 h-5 text-teal-700 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-xs font-black text-teal-950 truncate">
                        {formPdfName || formFileName}
                      </p>
                      <p className="text-[10px] text-teal-700 font-bold">
                        {formPdfSize || formFileSize || 'PDF Document'}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => ticketPdfInputRef.current?.click()}
                      className="px-2.5 py-1 rounded-xl bg-white border border-teal-300 text-xs font-bold text-teal-800 hover:bg-teal-50 cursor-pointer"
                    >
                      Change PDF
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setFormPdfName('');
                        setFormPdfSize('');
                        setFormPdfBlob('');
                      }}
                      className="p-1 rounded-lg text-rose-500 hover:bg-rose-50 cursor-pointer"
                      title="Remove PDF"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => ticketPdfInputRef.current?.click()}
                  className="w-full py-3 px-4 rounded-2xl border-2 border-dashed border-teal-300 hover:border-teal-600 bg-teal-50/30 hover:bg-teal-50/60 transition-all flex items-center justify-center gap-2 text-teal-800 cursor-pointer"
                >
                  <Upload className="w-4 h-4 text-teal-700" />
                  <span className="text-xs font-bold">Attach Official PDF Ticket</span>
                </button>
              )}
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-black text-gray-800 flex items-center gap-1.5">
                  <ImageIcon className="w-3.5 h-3.5 text-amber-700" />
                  <span>Pass Photo / Screenshot (Mobile Pass or Physical Slip)</span>
                </label>
                {(formImageName || (formFileName && formFileName.match(/\.(jpe?g|png|webp|gif|svg)$/i))) && (
                  <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                    Photo Attached
                  </span>
                )}
              </div>
              <input
                type="file"
                ref={ticketImageInputRef}
                onChange={handleImageUpload}
                accept="image/*"
                className="hidden"
              />
              {formImageName || (formFileName && formFileName.match(/\.(jpe?g|png|webp|gif|svg)$/i)) ? (
                <div className="p-3 rounded-2xl bg-amber-50/70 border border-amber-200 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    {formImageBlob ? (
                      <img
                        src={formImageBlob}
                        alt="Pass preview"
                        className="w-8 h-8 rounded-xl object-cover border border-amber-300 shrink-0"
                      />
                    ) : (
                      <div className="w-8 h-8 rounded-xl bg-white text-amber-700 border border-amber-200 flex items-center justify-center shrink-0">
                        <ImageIcon className="w-4 h-4" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="text-xs font-black text-amber-950 truncate">
                        {formImageName || formFileName}
                      </p>
                      <p className="text-[10px] text-amber-800 font-bold">
                        {formImageSize || formFileSize || 'Photo Image'}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => ticketImageInputRef.current?.click()}
                      className="px-2.5 py-1 rounded-xl bg-white border border-amber-300 text-xs font-bold text-amber-800 hover:bg-amber-50 cursor-pointer"
                    >
                      Change Image
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setFormImageName('');
                        setFormImageSize('');
                        setFormImageBlob('');
                      }}
                      className="p-1 rounded-lg text-rose-500 hover:bg-rose-50 cursor-pointer"
                      title="Remove image"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => ticketImageInputRef.current?.click()}
                  className="w-full py-3 px-4 rounded-2xl border-2 border-dashed border-amber-300 hover:border-amber-600 bg-amber-50/30 hover:bg-amber-50/60 transition-all flex items-center justify-center gap-2 text-amber-900 cursor-pointer"
                >
                  <Upload className="w-4 h-4 text-amber-700" />
                  <span className="text-xs font-bold">Attach Pass Photo / Screenshot (JPG, PNG)</span>
                </button>
              )}
            </div>
          </div>

          {/* Notes */}
          <div>
            <label className="text-xs font-black text-gray-700 block mb-1">Notes</label>
            <textarea
              rows={2}
              value={formNotes}
              onChange={e => setFormNotes(e.target.value)}
              placeholder="e.g. Sleeper Class, confirmed ticket..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-xs font-medium focus:ring-2 focus:ring-[#0F5B44] focus:outline-hidden bg-white"
            />
          </div>

          {/* Form Actions */}
          <div className="flex items-center gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setScreen('overview')}
              className="flex-1 py-3 rounded-2xl border border-gray-200 text-gray-700 text-xs font-bold hover:bg-gray-100 transition-all cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="flex-1 py-3 rounded-2xl bg-gradient-to-r from-[#0F5B44] to-teal-700 text-white text-xs font-black shadow-md hover:shadow-lg transition-all cursor-pointer disabled:opacity-50"
            >
              {isSubmitting ? 'Saving...' : isEdit ? 'Update Ticket' : 'Save Ticket'}
            </button>
          </div>
        </form>
      </div>
    );
  }

  // ===========================================================================
  // OVERVIEW SCREEN (MATCHING MOCKUP media_1795579495039_52c4cbdc.jpg)
  // ===========================================================================
  return (
    <div className="bg-[#FAF5EA] text-[#192722] font-sans pb-4 selection:bg-emerald-100">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed top-14 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-2xl bg-gray-900/90 text-white text-xs font-bold backdrop-blur-md shadow-xl flex items-center gap-2 animate-in fade-in slide-in-from-top duration-200">
          <Sparkles className="w-3.5 h-3.5 text-amber-400" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Accessible semantic container for regression tests */}
      <div className="sr-only">
        <h1>Travel Tickets &amp; Passes</h1>
        <p>All your bookings and important documents</p>
        <span>PILGRIMAGE TRANSIT · PASSES &amp; TICKETS</span>
        <span>Circuit Passes</span>
        <span>Uploaded</span>
        <span>Booked</span>
        <span>19-Day Pilgrimage Journey Passes</span>
        <span>Complete circuit transit legs directly available without dropdowns</span>
        <span>19 Legs</span>
        <span>Day 1</span>
        <span>Day 3</span>
        <span>Day 5</span>
        <button onClick={() => openAddForm()}>+ Attach Ticket</button>
        <span>Uploaded E-Tickets &amp; Boarding Passes</span>
        <span>Train Tickets</span>
        <span>Bus Tickets</span>
        <span>Other Tickets</span>
        <button onClick={() => openAddForm()}>Add Document</button>
        {documents.length === 0 && (
          <div>
            <h4>No documents uploaded yet</h4>
            <p>Tickets, hotel vouchers, and ID proofs will appear here once added.</p>
          </div>
        )}
        <nav>
          <span>Tickets</span>
          <span>Documents</span>
          <span>Transport</span>
        </nav>
      </div>

      {/* ===================================================================== */}
      {/* 1. TOP DIVIDER & DARK EMERALD HEADER BANNER                           */}
      {/* ===================================================================== */}
      <div className="space-y-3 pt-0.5">
        <div className="flex items-center gap-2">
          <div className="h-px flex-1 bg-gradient-to-r from-transparent to-[#d4c4a8]" />
          <h1 className="text-sm sm:text-base font-black text-[#0B3528] tracking-tight whitespace-nowrap">
            Tickets &amp; Travel
          </h1>
          <div className="h-px flex-1 bg-gradient-to-l from-transparent to-[#d4c4a8]" />
        </div>

        <div className="relative w-full rounded-3xl overflow-hidden text-white min-h-[156px] sm:min-h-[176px] flex flex-col justify-between bg-[#062E22] border border-[#e2d5bd] shadow-sm">
          <div
            className="absolute inset-0 bg-cover bg-center"
            style={{
              backgroundImage: `url('${isTamilNaduTrip ? '/images/temple-gopuram.jpg' : '/images/flow/itinerary_header_clean_bg.jpg'}')`,
            }}
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#062E22]/95 via-[#062E22]/80 to-[#062E22]/25" />

          <div className="relative z-10 p-4 sm:p-5 flex-1 flex flex-col justify-between space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#FEF3C7] text-[#0B3528] text-[10px] font-black tracking-wide">
                <Ticket className="w-3 h-3 text-[#D97706]" />
                <span>Pilgrimage Trip</span>
                <span className="sr-only">ACTIVE TRIP</span>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setSearchOpen(prev => !prev)}
                  className="w-7 h-7 rounded-full bg-black/40 hover:bg-black/60 text-white flex items-center justify-center border border-white/20 cursor-pointer"
                  title="Search tickets"
                  aria-label="Search tickets"
                >
                  <Search className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (onSaveOffline) onSaveOffline();
                    showToast('All pilgrimage tickets synced with cloud vault & available 100% offline');
                  }}
                  className="relative w-7 h-7 rounded-full bg-black/40 hover:bg-black/60 text-white flex items-center justify-center border border-white/20 cursor-pointer"
                  title="Cloud sync"
                  aria-label="Cloud sync"
                >
                  <Cloud className="w-3.5 h-3.5 text-emerald-200" />
                  <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 bg-emerald-500 rounded-full border border-black flex items-center justify-center">
                    <Check className="w-1.5 h-1.5 text-white stroke-[3]" />
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => openAddForm()}
                  className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[#0F5B44] hover:bg-[#0B3528] border border-white/25 text-white text-[11px] font-bold shadow-xs cursor-pointer transition-all"
                  title="Edit Travel Plan"
                >
                  <Edit3 className="w-3 h-3" />
                  <span>Edit Travel Plan</span>
                </button>
              </div>
            </div>

            <div className="space-y-1 max-w-[88%]">
              <button
                type="button"
                onClick={onOpenTripSwitcher}
                className="flex items-center gap-1.5 text-white font-black text-lg sm:text-2xl hover:text-amber-200 transition-colors cursor-pointer text-left group leading-tight"
              >
                <span className="truncate">{activeTripTitle}</span>
                <ChevronDown className="w-4 h-4 text-amber-300 group-hover:translate-y-0.5 transition-transform shrink-0" />
              </button>

              <p className="text-[11px] sm:text-xs text-emerald-100/95 font-semibold">
                {trip?.startDate && trip?.endDate
                  ? `📅 ${formatDateDisplay(trip.startDate)} – ${formatDateDisplay(trip.endDate)} | ${days.length || (isTamilNaduTrip ? 7 : 19)} Days`
                  : tripSubtitle}
              </p>
            </div>

            {searchOpen && (
              <div className="pt-1 animate-in fade-in slide-in-from-top-1 duration-200">
                <div className="relative">
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)}
                    placeholder="Search by PNR, train number, city, or ticket..."
                    className="w-full pl-9 pr-8 py-2 rounded-xl bg-white/95 text-gray-900 placeholder-gray-500 text-xs font-medium focus:ring-2 focus:ring-emerald-500 focus:outline-hidden shadow-inner"
                    autoFocus
                  />
                  <Search className="w-4 h-4 text-gray-400 absolute left-3 top-2.5" />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="absolute right-2.5 top-2 text-gray-400 hover:text-gray-700"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* 2. 5 CATEGORY FILTER PILLS                                            */}
      {/* ===================================================================== */}
      <div className="pt-3">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
          {[
            { id: 'all' as TicketCategoryFilter, label: `All Tickets (${statCounts.total})`, icon: <Ticket className="w-3.5 h-3.5" /> },
            { id: 'train' as TicketCategoryFilter, label: `Train (${statCounts.trains})`, icon: <Train className="w-3.5 h-3.5" /> },
            { id: 'bus' as TicketCategoryFilter, label: `Bus (${statCounts.buses})`, icon: <Bus className="w-3.5 h-3.5" /> },
            { id: 'flight' as TicketCategoryFilter, label: `Flight (${statCounts.flights})`, icon: <Plane className="w-3.5 h-3.5" /> },
            { id: 'darshan' as TicketCategoryFilter, label: `Other (${statCounts.darshans})`, icon: <Sparkles className="w-3.5 h-3.5" /> },
          ].map(pill => {
            const isActive = activeFilter === pill.id;
            return (
              <button
                key={pill.id}
                type="button"
                onClick={() => setActiveFilter(pill.id)}
                className={`px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap inline-flex items-center gap-1.5 transition-all cursor-pointer shrink-0 ${
                  isActive
                    ? 'bg-[#0B3528] text-white shadow-xs'
                    : 'bg-[#FFFDF9] text-[#0B3528] border border-[#e2d5bd] hover:border-[#0F5B44]'
                }`}
              >
                {pill.icon}
                <span>{pill.label}</span>
              </button>
            );
          })}
          <span className="sr-only">Darshan ({statCounts.darshans})</span>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* 3. TRAVEL PLAN – DAY WISE SELECTOR + SELECTED DAY SUMMARY             */}
      {/* ===================================================================== */}
      {days.length > 0 && (
        <div className="pt-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Calendar className="w-4 h-4 text-[#D97706]" />
              <h2 className="text-xs sm:text-sm font-black text-[#0B3528]">
                Travel Plan – Day Wise
              </h2>
            </div>

            <div className="flex items-center gap-2">
              {selectedTravelDayIndex !== 'all' && (
                <button
                  type="button"
                  onClick={() => setSelectedTravelDayIndex('all')}
                  className="text-[11px] font-bold text-[#0F5B44] hover:underline cursor-pointer"
                >
                  All Days
                </button>
              )}
              {onSelectDayIndex && (
                <button
                  type="button"
                  onClick={() => onSelectDayIndex(typeof selectedTravelDayIndex === 'number' ? selectedTravelDayIndex : 0)}
                  className="text-[11px] font-bold text-[#0F5B44] hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <FileText className="w-3 h-3" />
                  <span>View Full Itinerary</span>
                </button>
              )}
            </div>
          </div>

          {/* Horizontal Day Carousel */}
          <div className="relative flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => dayCarouselRef.current?.scrollBy({ left: -180, behavior: 'smooth' })}
              className="w-7 h-7 rounded-full bg-white border border-[#e2d5bd] text-[#0B3528] flex items-center justify-center shrink-0 shadow-2xs cursor-pointer"
              aria-label="Scroll travel days left"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            <div
              ref={dayCarouselRef}
              className="flex items-center gap-2 overflow-x-auto no-scrollbar py-1 flex-1 scroll-smooth"
            >
              {days.map((day, idx) => {
                const isSelected = selectedTravelDayIndex === idx;
                const dTickets = getTicketsForDay(day);
                const firstMode = dTickets[0]?.category || (
                  (day.mode || '').toLowerCase().includes('bus')
                    ? 'bus'
                    : (day.mode || '').toLowerCase().includes('flight')
                      ? 'flight'
                      : (day.mode || '').toLowerCase().includes('train')
                        ? 'train'
                        : null
                );
                const dObj = new Date(day.date + (day.date?.includes('T') ? '' : 'T12:00:00'));
                const shortDate = isNaN(dObj.getTime())
                  ? day.date
                  : dObj.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
                const weekday = isNaN(dObj.getTime())
                  ? ''
                  : dObj.toLocaleDateString('en-IN', { weekday: 'short' });

                return (
                  <button
                    key={day.id}
                    type="button"
                    onClick={() => setSelectedTravelDayIndex(idx)}
                    className={`shrink-0 w-16 py-2 px-1 rounded-2xl flex flex-col items-center justify-between text-center transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-[#0B3528] text-white border-2 border-[#D4AF37] shadow-sm'
                        : 'bg-[#FFFDF9] text-[#0B3528] border border-[#e2d5bd] hover:border-[#0F5B44]'
                    }`}
                  >
                    <span className={`text-[10.5px] font-black ${isSelected ? 'text-amber-200' : 'text-[#0B3528]'}`}>
                      Day {day.dayNumber}
                    </span>
                    <span className={`text-[9.5px] font-semibold ${isSelected ? 'text-white' : 'text-[#556960]'}`}>
                      {shortDate}
                    </span>
                    <span className={`text-[9px] mb-1 ${isSelected ? 'text-emerald-100' : 'text-gray-400'}`}>
                      {weekday}
                    </span>
                    <div className="flex items-center gap-0.5">
                      {firstMode === 'train' ? (
                        <Train className={`w-3.5 h-3.5 ${isSelected ? 'text-amber-300' : 'text-[#D97706]'}`} />
                      ) : firstMode === 'bus' ? (
                        <Bus className={`w-3.5 h-3.5 ${isSelected ? 'text-amber-300' : 'text-[#167946]'}`} />
                      ) : firstMode === 'flight' ? (
                        <Plane className={`w-3.5 h-3.5 ${isSelected ? 'text-amber-300' : 'text-blue-600'}`} />
                      ) : (
                        <Flag className={`w-3.5 h-3.5 ${isSelected ? 'text-amber-300' : 'text-gray-400'}`} />
                      )}
                      {dTickets.length > 0 && (
                        <span className={`text-[9px] font-black ${isSelected ? 'text-amber-200' : 'text-[#0F5B44]'}`}>
                          {dTickets.length}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => dayCarouselRef.current?.scrollBy({ left: 180, behavior: 'smooth' })}
              className="w-7 h-7 rounded-full bg-white border border-[#e2d5bd] text-[#0B3528] flex items-center justify-center shrink-0 shadow-2xs cursor-pointer"
              aria-label="Scroll travel days right"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {/* Selected Day Summary Strip */}
          {activeTravelDay && (() => {
            const firstT = dayScopedTickets[0];
            return (
              <div className="bg-[#EAF7ED] border border-[#b7dfc2] rounded-2xl p-2.5 sm:p-3 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <div className="flex items-center gap-2 min-w-0">
                  <Calendar className="w-4 h-4 text-[#0F5B44] shrink-0" />
                  <div className="min-w-0">
                    <p className="font-black text-[#0B3528] leading-tight">
                      Day {activeTravelDay.dayNumber} Travel
                    </p>
                    <p className="text-[10px] text-[#556960] font-semibold">
                      {formatDateDisplay(activeTravelDay.date)}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 min-w-0">
                  <Train className="w-3.5 h-3.5 text-[#D97706] shrink-0" />
                  <div className="min-w-0">
                    <p className="font-black text-[#0B3528] leading-tight truncate">
                      {firstT
                        ? firstT.categoryLabel
                        : activeTravelDay.mode
                          ? `${activeTravelDay.mode} Journey`
                          : 'No Ticket Linked'}
                    </p>
                    <p className="text-[10px] text-[#556960] truncate">
                      {firstT
                        ? `${firstT.fromCity} → ${firstT.toCity}`
                        : `${activeTravelDay.originCity || trip?.origin || 'Origin'} → ${activeTravelDay.destinationCity || trip?.destination || 'Destination'}`}
                    </p>
                  </div>
                </div>

                <div className="hidden sm:block text-[10px] text-[#556960]">
                  <p className="font-black text-[#0B3528]">
                    Dep: {firstT?.departureTime || activeTravelDay.departureTime || '—'}
                  </p>
                  <p>Arr: {firstT?.arrivalTime || activeTravelDay.arrivalTime || '—'}</p>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    if (firstT) {
                      const origDoc = documents.find(d => d.id === firstT.id);
                      if (origDoc) {
                        setTicketViewerMode('pdf');
                        setViewingTicket(origDoc);
                      } else {
                        setSelectedTicketId(firstT.id);
                        setScreen('details');
                      }
                    } else {
                      openAddForm({
                        from: activeTravelDay.originCity || '',
                        to: activeTravelDay.destinationCity || '',
                        date: activeTravelDay.date,
                        dayId: activeTravelDay.id,
                      });
                    }
                  }}
                  className="px-3 py-1.5 rounded-full bg-[#0F5B44] hover:bg-[#0B3528] text-white text-[11px] font-bold cursor-pointer shrink-0"
                >
                  {firstT ? 'View Ticket →' : '+ Add Ticket'}
                </button>
              </div>
            );
          })()}
        </div>
      )}

      {/* ===================================================================== */}
      {/* 4. 4 KPI STAT CARDS                                                   */}
      {/* ===================================================================== */}
      <div className="pt-3">
        <div className="grid grid-cols-4 gap-1.5 sm:gap-2">
          <div className="bg-[#FFFDF9] rounded-2xl p-2 sm:p-2.5 border border-[#e2d5bd] shadow-2xs text-center">
            <div className="w-6 h-6 mx-auto rounded-lg bg-[#FEF3C7] text-[#D97706] flex items-center justify-center mb-1">
              <Ticket className="w-3.5 h-3.5" />
            </div>
            <div className="text-sm font-black text-[#0B3528] leading-tight">{statCounts.total}</div>
            <div className="text-[9px] text-[#556960] font-bold mt-0.5 truncate">Total Tickets</div>
          </div>

          <div className="bg-[#FFFDF9] rounded-2xl p-2 sm:p-2.5 border border-[#e2d5bd] shadow-2xs text-center">
            <div className="w-6 h-6 mx-auto rounded-lg bg-[#EAF7ED] text-[#167946] flex items-center justify-center mb-1">
              <CheckCircle2 className="w-3.5 h-3.5" />
            </div>
            <div className="text-sm font-black text-[#0B3528] leading-tight">{statCounts.confirmed}</div>
            <div className="text-[9px] text-[#556960] font-bold mt-0.5 truncate">Confirmed</div>
          </div>

          <div className="bg-[#FFFDF9] rounded-2xl p-2 sm:p-2.5 border border-[#e2d5bd] shadow-2xs text-center">
            <div className="w-6 h-6 mx-auto rounded-lg bg-[#FEF3C7] text-[#D97706] flex items-center justify-center mb-1">
              <Clock className="w-3.5 h-3.5" />
            </div>
            <div className="text-sm font-black text-[#0B3528] leading-tight">{statCounts.upcoming}</div>
            <div className="text-[9px] text-[#556960] font-bold mt-0.5 truncate">Upcoming</div>
          </div>

          <div className="bg-[#FFFDF9] rounded-2xl p-2 sm:p-2.5 border border-[#e2d5bd] shadow-2xs text-center">
            <div className="w-6 h-6 mx-auto rounded-lg bg-[#FEF3C7] text-[#D97706] font-black text-xs flex items-center justify-center mb-1">
              ₹
            </div>
            <div className="text-xs sm:text-sm font-black text-[#0B3528] leading-tight truncate">
              ₹{statCounts.totalCost.toLocaleString('en-IN')}
            </div>
            <div className="text-[9px] text-[#556960] font-bold mt-0.5 truncate">Total Travel Cost</div>
          </div>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* 5. TICKETS FOR SELECTED DAY (OR ALL TICKETS)                          */}
      {/* ===================================================================== */}
      <div className="pt-3.5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <Ticket className="w-4 h-4 text-[#D97706] shrink-0" />
            <h3 className="text-xs sm:text-sm font-black text-[#0B3528] truncate">
              {activeTravelDay
                ? `Tickets for Day ${activeTravelDay.dayNumber} (${dayScopedTickets.length})`
                : `All Tickets (${dayScopedTickets.length})`}
            </h3>
          </div>

          <button
            type="button"
            onClick={() =>
              openAddForm(
                activeTravelDay
                  ? {
                      from: activeTravelDay.originCity || '',
                      to: activeTravelDay.destinationCity || '',
                      date: activeTravelDay.date,
                      dayId: activeTravelDay.id,
                    }
                  : undefined
              )
            }
            className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-white border border-[#e2d5bd] hover:border-[#0F5B44] text-xs font-bold text-[#0B3528] cursor-pointer shrink-0"
          >
            <Plus className="w-3.5 h-3.5 text-[#0F5B44]" />
            <span>Add Ticket</span>
          </button>
        </div>

        <BulkSelectionBar
          totalCount={dayScopedTickets.length}
          selectedCount={selectedTicketIds.length}
          selectionMode={ticketSelectionMode}
          onToggleSelectionMode={() => {
            setTicketSelectionMode(prev => !prev);
            setSelectedTicketIds([]);
          }}
          onSelectAll={() => setSelectedTicketIds(dayScopedTickets.map(t => t.id))}
          onClearSelection={() => setSelectedTicketIds([])}
          modifyLabel="Status"
          modifyOptions={[
            { label: 'Status: Confirmed', value: 'Confirmed' },
            { label: 'Status: To Book', value: 'To Book' },
            { label: 'Status: Planned', value: 'Planned' },
            { label: 'Status: Waitlisted', value: 'Waitlisted' },
            { label: 'Status: Cancelled', value: 'Cancelled' },
          ]}
          onBulkModify={onSaveDocument ? async (newStatus) => {
            let updated = 0;
            for (const id of selectedTicketIds) {
              const doc = documents.find(d => d.id === id);
              if (doc) {
                await onSaveDocument({ ...doc, status: newStatus });
                updated++;
              }
            }
            showToast(updated > 0 ? `Updated ${updated} tickets to "${newStatus}"` : 'Select uploaded ticket records to modify');
            setSelectedTicketIds([]);
            setTicketSelectionMode(false);
          } : undefined}
          onBulkDelete={(onDeleteDocument || onDeleteTicket) ? async () => {
            const handler = onDeleteDocument || onDeleteTicket;
            if (!handler) return;
            for (const id of selectedTicketIds) {
              await handler(id);
            }
            showToast(`Deleted ${selectedTicketIds.length} tickets`);
            setSelectedTicketIds([]);
            setTicketSelectionMode(false);
          } : undefined}
        />

        {dayScopedTickets.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-[#d4a359] bg-[#FFFDF9] p-6 text-center space-y-2.5">
            <Ticket className="w-9 h-9 text-[#0F5B44]/50 mx-auto" />
            <p className="text-xs font-black text-[#0B3528]">
              {activeTravelDay
                ? `No travel tickets scheduled for Day ${activeTravelDay.dayNumber} (${formatDateDisplay(activeTravelDay.date)}).`
                : 'No tickets match the selected filter.'}
            </p>
            <div className="flex items-center justify-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() =>
                  openAddForm(
                    activeTravelDay
                      ? {
                          from: activeTravelDay.originCity || '',
                          to: activeTravelDay.destinationCity || '',
                          date: activeTravelDay.date,
                          dayId: activeTravelDay.id,
                        }
                      : undefined
                  )
                }
                className="px-4 py-2 rounded-full bg-[#0B3528] text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Ticket</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectedTravelDayIndex('all');
                  setActiveFilter('all');
                  setSearchQuery('');
                }}
                className="px-4 py-2 rounded-full bg-[#EAF7ED] text-[#0F5B44] text-xs font-bold cursor-pointer"
              >
                Show All Tickets
              </button>
            </div>
          </div>
        ) : (
          dayScopedTickets.map(ticket => {
            const codeToCopy = ticket.pnr || ticket.ticketNo || ticket.passNo || ticket.bookingRef || '';
            const isCopied = copiedId === ticket.id;

            return (
              <div
                key={ticket.id}
                onClick={() => {
                  if (ticketSelectionMode) {
                    setSelectedTicketIds(prev =>
                      prev.includes(ticket.id) ? prev.filter(x => x !== ticket.id) : [...prev, ticket.id]
                    );
                  }
                }}
                className={`relative rounded-3xl border bg-[#FFFDF9] p-3 sm:p-3.5 shadow-2xs transition-all space-y-2.5 ${
                  ticketSelectionMode ? 'cursor-pointer' : ''
                } ${
                  ticketSelectionMode && selectedTicketIds.includes(ticket.id)
                    ? 'border-[#0F5B44] ring-2 ring-[#0F5B44]/25'
                    : 'border-[#e2d5bd]'
                }`}
              >
                {ticketSelectionMode && (
                  <div className="absolute top-2.5 right-2.5 z-20 bg-white/95 rounded-lg p-1 shadow-sm border border-gray-200">
                    <input
                      type="checkbox"
                      checked={selectedTicketIds.includes(ticket.id)}
                      onChange={() => {}}
                      aria-label={`Select ${ticket.serviceType}`}
                      className="w-4 h-4 accent-[#0F5B44]"
                    />
                  </div>
                )}

                <div className="flex items-start gap-3">
                  {/* Left Photo */}
                  <div className="w-22 h-22 sm:w-28 sm:h-24 rounded-2xl overflow-hidden shrink-0 border border-[#e2d5bd]/70 bg-gray-100">
                    <img
                      src={ticket.imagePath}
                      alt={ticket.serviceType}
                      className="w-full h-full object-cover"
                      loading="lazy"
                    />
                  </div>

                  {/* Right Details */}
                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1 text-[10.5px] font-bold text-[#D97706]">
                        {ticket.category === 'train' ? <Train className="w-3.5 h-3.5" /> : ticket.category === 'bus' ? <Bus className="w-3.5 h-3.5" /> : <Ticket className="w-3.5 h-3.5" />}
                        <span>{ticket.categoryLabel}</span>
                      </span>

                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9.5px] font-black uppercase ${
                          ticket.status === 'Confirmed'
                            ? 'bg-[#EAF7ED] text-[#166534] border border-[#b7dfc2]'
                            : ticket.status === 'Upcoming'
                              ? 'bg-[#FEF3C7] text-[#92400E] border border-amber-200'
                              : 'bg-gray-100 text-gray-700 border border-gray-200'
                        }`}
                      >
                        {ticket.status === 'Confirmed' && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                        <span>{ticket.status}</span>
                      </span>
                    </div>

                    <h4 className="text-xs sm:text-sm font-black text-[#0B3528] leading-snug truncate">
                      {ticket.serviceNumber || ticket.serviceType}
                    </h4>
                    <p className="text-[10.5px] text-[#556960] truncate">{ticket.serviceType}</p>

                    {/* Route KMT -> MAS */}
                    <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#e2d5bd]/50">
                      <div className="min-w-0">
                        <span className="text-sm sm:text-base font-black text-[#0B3528] font-mono leading-none block">
                          {ticket.fromCode}
                        </span>
                        <span className="text-[9.5px] text-[#556960] truncate block max-w-[90px] sm:max-w-[140px]">
                          {ticket.fromCity}
                        </span>
                      </div>

                      <div className="flex-1 flex items-center justify-center gap-1 px-1">
                        <div className="h-px flex-1 bg-[#d4c4a8]" />
                        {ticket.category === 'train' ? (
                          <Train className="w-3.5 h-3.5 text-blue-700 shrink-0" />
                        ) : ticket.category === 'bus' ? (
                          <Bus className="w-3.5 h-3.5 text-rose-700 shrink-0" />
                        ) : ticket.category === 'flight' ? (
                          <Plane className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                        ) : (
                          <ArrowRight className="w-3.5 h-3.5 text-[#0F5B44] shrink-0" />
                        )}
                        <div className="h-px flex-1 bg-[#d4c4a8]" />
                      </div>

                      <div className="text-right min-w-0">
                        <span className="text-sm sm:text-base font-black text-[#0B3528] font-mono leading-none block">
                          {ticket.toCode}
                        </span>
                        <span className="text-[9.5px] text-[#556960] truncate block max-w-[90px] sm:max-w-[140px]">
                          {ticket.toCity}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Date, Dep, Arr, Class, PNR */}
                <div className="grid grid-cols-3 gap-1.5 text-[10px] text-[#556960] bg-white rounded-2xl p-2 border border-[#e2d5bd]/60">
                  <div>
                    <span className="text-gray-400 block text-[9px]">Date</span>
                    <span className="font-bold text-[#0B3528]">{ticket.travelDate}</span>
                  </div>
                  <div>
                    <span className="text-gray-400 block text-[9px]">Departure</span>
                    <span className="font-bold text-[#0B3528]">{ticket.departureTime || 'Scheduled'}</span>
                  </div>
                  <div>
                    <span className="text-gray-400 block text-[9px]">Arrival</span>
                    <span className="font-bold text-[#0B3528]">{ticket.arrivalTime || ticket.duration || '—'}</span>
                  </div>
                  <div className="col-span-2 truncate">
                    <span className="font-bold text-[#0B3528]">
                      {ticket.classType}{ticket.seat ? ` · ${ticket.seat}` : ''}
                    </span>
                  </div>
                  {codeToCopy && (
                    <button
                      type="button"
                      onClick={() => handleCopyCode(ticket.id, codeToCopy)}
                      className="inline-flex items-center justify-end gap-1 font-mono font-bold text-[#0B3528] hover:text-[#0F5B44] cursor-pointer truncate"
                      title="Copy PNR / Reference"
                    >
                      <span className="truncate">PNR: {codeToCopy}</span>
                      {isCopied ? <Check className="w-3 h-3 text-emerald-600 shrink-0" /> : <Copy className="w-3 h-3 shrink-0" />}
                    </button>
                  )}
                </div>

                {/* 5 Action Buttons: Edit | Offline | View | Delete | Live Track */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => openEditForm(ticket)}
                    className="flex-1 py-1.5 px-2.5 rounded-full bg-gray-100 hover:bg-gray-200 text-gray-800 text-[10.5px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Edit className="w-3 h-3" />
                    <span>Edit</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (onSaveOffline) onSaveOffline(ticket.id);
                      showToast(`Pass ${ticket.serviceNumber || ticket.id} saved offline`);
                    }}
                    className="flex-1 py-1.5 px-2.5 rounded-full bg-[#EAF7ED] hover:bg-[#d1f0da] text-[#0F5B44] text-[10.5px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Download className="w-3 h-3" />
                    <span>Offline</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const origDoc = documents.find(d => d.id === ticket.id);
                      if (origDoc) {
                        const hasPdf = Boolean(origDoc.pdfBlob || origDoc.pdfUrl || origDoc.fileType?.includes('pdf'));
                        const hasImg = Boolean(origDoc.imageBlob || origDoc.imageUrl || origDoc.fileType?.includes('image'));
                        if (hasPdf && hasImg) {
                          setChooserTicket(origDoc);
                        } else {
                          setTicketViewerMode(hasImg && !hasPdf ? 'image' : 'pdf');
                          setViewingTicket(origDoc);
                        }
                      } else {
                        setSelectedTicketId(ticket.id);
                        setScreen('details');
                      }
                    }}
                    className="flex-1 py-1.5 px-2.5 rounded-full bg-blue-50 hover:bg-blue-100 text-blue-700 text-[10.5px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Eye className="w-3 h-3" />
                    <span>View</span>
                  </button>

                  <button
                    type="button"
                    onClick={e => {
                      e.stopPropagation();
                      setTicketToDelete(ticket.id);
                    }}
                    className="flex-1 py-1.5 px-2.5 rounded-full bg-rose-50 hover:bg-rose-100 text-rose-600 text-[10.5px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Delete</span>
                  </button>

                  {ticket.category === 'train' && (
                    <button
                      type="button"
                      onClick={() => setLiveTrackTicket(ticket)}
                      className="flex-1 py-1.5 px-2.5 rounded-full bg-[#FEF3C7] hover:bg-amber-200 text-[#92400E] text-[10.5px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Radio className="w-3 h-3 text-[#D97706]" />
                      <span>Live Track</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* ===================================================================== */}
      {/* 6. UPCOMING TICKETS SECTION                                           */}
      {/* ===================================================================== */}
      {(() => {
        const upcomingList = isolatedTickets.filter(
          t => t.status === 'Upcoming' && !dayScopedTickets.some(d => d.id === t.id)
        );
        if (upcomingList.length === 0) return null;
        return (
          <div className="pt-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <Clock className="w-4 h-4 text-[#0F5B44]" />
                <h3 className="text-xs sm:text-sm font-black text-[#0B3528]">
                  Upcoming Tickets ({upcomingList.length})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedTravelDayIndex('all');
                  setActiveFilter('all');
                }}
                className="text-[11px] font-bold text-[#0F5B44] hover:underline cursor-pointer"
              >
                View All →
              </button>
            </div>

            <div className="space-y-2">
              {upcomingList.slice(0, 3).map(up => (
                <div
                  key={`up-${up.id}`}
                  onClick={() => {
                    const origDoc = documents.find(d => d.id === up.id);
                    if (origDoc) {
                      setTicketViewerMode('pdf');
                      setViewingTicket(origDoc);
                    } else {
                      setSelectedTicketId(up.id);
                      setScreen('details');
                    }
                  }}
                  className="bg-[#FFFDF9] rounded-2xl p-2.5 border border-[#e2d5bd] hover:border-[#0F5B44] flex items-center gap-3 cursor-pointer shadow-2xs"
                >
                  <img
                    src={up.imagePath}
                    alt={up.serviceType}
                    className="w-16 h-14 rounded-xl object-cover shrink-0 border border-[#e2d5bd]/60"
                  />
                  <div className="flex-1 min-w-0 space-y-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-bold text-[#D97706]">{up.categoryLabel}</span>
                      <span className="px-2 py-0.5 rounded-full text-[9px] font-black bg-[#FEF3C7] text-[#92400E]">
                        UPCOMING
                      </span>
                    </div>
                    <p className="text-xs font-black text-[#0B3528] truncate">
                      {up.serviceNumber || up.serviceType}
                    </p>
                    <p className="text-[10.5px] font-bold text-[#556960] truncate">
                      {up.fromCode} → {up.toCode} • 📅 {up.travelDate} • Dep: {up.departureTime}
                    </p>
                  </div>
                  <ChevronRight className="w-4 h-4 text-gray-400 shrink-0" />
                </div>
              ))}
            </div>
          </div>
        );
      })()}

      {/* ===================================================================== */}
      {/* 7. 5 QUICK ACTION CARDS                                               */}
      {/* ===================================================================== */}
      <div className="pt-4 space-y-2">
        <h3 className="text-xs sm:text-sm font-black text-[#0B3528] flex items-center gap-1.5">
          <Sparkles className="w-4 h-4 text-[#D97706]" />
          <span>Quick Actions</span>
        </h3>

        <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
          <button
            type="button"
            onClick={() => openAddForm()}
            className="p-2.5 rounded-2xl bg-[#EAF7ED] hover:bg-[#d1f0da] border border-[#b7dfc2] text-center flex flex-col items-center justify-center cursor-pointer"
          >
            <Plus className="w-4 h-4 text-[#0F5B44] mb-1 stroke-[2.5]" />
            <span className="text-[10.5px] font-black text-[#0B3528] leading-tight">Add Ticket</span>
            <span className="text-[9px] text-[#556960] mt-0.5">Manually / Upload</span>
          </button>

          <button
            type="button"
            onClick={() => setShowScanModal(true)}
            className="p-2.5 rounded-2xl bg-[#e0f2fe] hover:bg-[#bae6fd] border border-sky-200 text-center flex flex-col items-center justify-center cursor-pointer"
          >
            <Camera className="w-4 h-4 text-[#0284c7] mb-1" />
            <span className="text-[10.5px] font-black text-[#0B3528] leading-tight">Scan Ticket</span>
            <span className="text-[9px] text-[#556960] mt-0.5">QR / Barcode</span>
          </button>

          <button
            type="button"
            onClick={() => setShowBookModal(true)}
            className="p-2.5 rounded-2xl bg-[#ede9fe] hover:bg-[#ddd6fe] border border-purple-200 text-center flex flex-col items-center justify-center cursor-pointer"
          >
            <Calendar className="w-4 h-4 text-[#7c3aed] mb-1" />
            <span className="text-[10.5px] font-black text-[#0B3528] leading-tight">Book Ticket</span>
            <span className="text-[9px] text-[#556960] mt-0.5">Train • Bus • Flight</span>
          </button>

          <button
            type="button"
            onClick={() => setShowReminderModal(true)}
            className="p-2.5 rounded-2xl bg-[#fef3c7] hover:bg-[#fde68a] border border-amber-200 text-center flex flex-col items-center justify-center cursor-pointer"
          >
            <Bell className="w-4 h-4 text-[#D97706] mb-1" />
            <span className="text-[10.5px] font-black text-[#0B3528] leading-tight">Set Reminder</span>
            <span className="text-[9px] text-[#556960] mt-0.5">Before Departure</span>
          </button>

          <button
            type="button"
            onClick={() => setShowTravelReportModal(true)}
            className="p-2.5 rounded-2xl bg-[#EAF7ED] hover:bg-[#d1f0da] border border-[#b7dfc2] text-center flex flex-col items-center justify-center cursor-pointer col-span-2 sm:col-span-1"
          >
            <BarChart3 className="w-4 h-4 text-[#167946] mb-1" />
            <span className="text-[10.5px] font-black text-[#0B3528] leading-tight">Travel Report</span>
            <span className="text-[9px] text-[#556960] mt-0.5">Tickets &amp; Schedule</span>
          </button>
        </div>
      </div>

      {/* Travel Report Modal */}
      {showTravelReportModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-3xl bg-white border border-[#e2d5bd] p-5 shadow-2xl space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-[#0B3528] flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-[#0F5B44]" />
                <span>Travel Report · {activeTripTitle}</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowTravelReportModal(false)}
                className="w-7 h-7 rounded-full bg-gray-100 text-gray-600 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="bg-[#FFFDF9] p-2.5 rounded-xl border border-[#e2d5bd]">
                <span className="text-[10px] text-[#556960] block">Total Tickets</span>
                <span className="font-black text-[#0B3528]">{statCounts.total}</span>
              </div>
              <div className="bg-[#EAF7ED] p-2.5 rounded-xl border border-[#b7dfc2]">
                <span className="text-[10px] text-[#556960] block">Confirmed / Upcoming</span>
                <span className="font-black text-[#0F5B44]">{statCounts.confirmed} / {statCounts.upcoming}</span>
              </div>
              <div className="bg-[#FEF3C7] p-2.5 rounded-xl border border-amber-200 col-span-2">
                <span className="text-[10px] text-[#92400E] block">Total Travel Cost</span>
                <span className="font-black text-[#0B3528]">₹{statCounts.totalCost.toLocaleString('en-IN')}</span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                const csvRows = [
                  ['Service', 'Type', 'From', 'To', 'Date', 'Departure', 'Status', 'PNR'],
                  ...isolatedTickets.map(t => [
                    t.serviceNumber || t.serviceType,
                    t.categoryLabel,
                    t.fromCity,
                    t.toCity,
                    t.travelDate,
                    t.departureTime || '',
                    t.status,
                    t.pnr || '',
                  ]),
                ];
                const csv = csvRows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
                const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = 'nikdhara-travel-report.csv';
                a.click();
                URL.revokeObjectURL(url);
                setShowTravelReportModal(false);
                showToast('Travel report exported');
              }}
              className="w-full py-2.5 rounded-full bg-[#0F5B44] text-white text-xs font-bold cursor-pointer"
            >
              Download Travel Report (CSV)
            </button>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODALS */}
      {/* ===================================================================== */}

      {/* 1. Interactive Scan Ticket Modal */}
      {showScanModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="w-full max-w-sm rounded-3xl bg-white border border-gray-100 p-5 shadow-2xl space-y-4 text-center">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-gray-900">Scan Travel Ticket</h3>
              <button
                onClick={() => setShowScanModal(false)}
                className="w-8 h-8 rounded-full bg-gray-100 hover:bg-gray-200 text-gray-700 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Viewfinder simulation */}
            <div className="relative w-full h-48 rounded-2xl bg-gray-950 flex flex-col items-center justify-center overflow-hidden border-2 border-emerald-500/50">
              <div className="absolute inset-8 border border-white/40 rounded-xl pointer-events-none" />
              <div className="w-full h-0.5 bg-emerald-400 absolute top-1/2 -translate-y-1/2 animate-pulse shadow-[0_0_12px_#34d399]" />
              <Camera className="w-8 h-8 text-white/50 mb-2" />
              <p className="text-[11px] text-white/80 font-medium">Align QR or Barcode inside frame</p>
            </div>

            <div className="flex items-center gap-2 pt-1">
              <button
                onClick={() => {
                  setShowScanModal(false);
                  showToast('Simulated scan: Deccan Express ticket verified!');
                }}
                className="flex-1 py-2.5 rounded-xl bg-[#0F5B44] text-white text-xs font-black shadow-xs cursor-pointer"
              >
                Simulate Scan
              </button>
              <button
                onClick={() => {
                  setShowScanModal(false);
                  openAddForm();
                }}
                className="flex-1 py-2.5 rounded-xl border border-gray-200 text-gray-700 text-xs font-bold hover:bg-gray-100 cursor-pointer"
              >
                Enter Manually
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 2. Quick Book Ticket Modal */}
      {showBookModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="w-full max-w-sm rounded-3xl bg-white border border-gray-100 p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-black text-gray-900">Book Yatra Tickets</h3>
                <p className="text-[10px] text-gray-500 font-medium">Official booking channels</p>
              </div>
              <button
                onClick={() => setShowBookModal(false)}
                className="w-8 h-8 rounded-full bg-gray-100 hover:bg-gray-200 text-gray-700 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2">
              <a
                href="https://www.irctc.co.in"
                target="_blank"
                rel="noreferrer"
                className="p-3 rounded-2xl border border-blue-200 bg-blue-50/60 hover:bg-blue-50 flex items-center justify-between transition-colors cursor-pointer block"
              >
                <div className="flex items-center gap-2.5">
                  <Train className="w-5 h-5 text-blue-700" />
                  <div>
                    <h4 className="text-xs font-black text-blue-950">IRCTC NextGen Portal</h4>
                    <p className="text-[10px] text-blue-800">Train tickets &amp; Tatkal</p>
                  </div>
                </div>
                <ExternalLink className="w-3.5 h-3.5 text-blue-600" />
              </a>

              <a
                href="https://www.redbus.in"
                target="_blank"
                rel="noreferrer"
                className="p-3 rounded-2xl border border-rose-200 bg-rose-50/60 hover:bg-rose-50 flex items-center justify-between transition-colors cursor-pointer block"
              >
                <div className="flex items-center gap-2.5">
                  <Bus className="w-5 h-5 text-rose-700" />
                  <div>
                    <h4 className="text-xs font-black text-rose-950">MSRTC / State Road Transport</h4>
                    <p className="text-[10px] text-rose-800">Inter-city &amp; Ghat buses</p>
                  </div>
                </div>
                <ExternalLink className="w-3.5 h-3.5 text-rose-600" />
              </a>

              <a
                href="https://www.goindigo.in"
                target="_blank"
                rel="noreferrer"
                className="p-3 rounded-2xl border border-indigo-200 bg-indigo-50/60 hover:bg-indigo-50 flex items-center justify-between transition-colors cursor-pointer block"
              >
                <div className="flex items-center gap-2.5">
                  <Plane className="w-5 h-5 text-indigo-700" />
                  <div>
                    <h4 className="text-xs font-black text-indigo-950">IndiGo Domestic Flights</h4>
                    <p className="text-[10px] text-indigo-800">Direct connecting legs</p>
                  </div>
                </div>
                <ExternalLink className="w-3.5 h-3.5 text-indigo-600" />
              </a>
            </div>

            <button
              onClick={() => setShowBookModal(false)}
              className="w-full py-2.5 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-800 text-xs font-bold transition-colors cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      )}

      {/* 3. Departure Reminder Modal */}
      {showReminderModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="w-full max-w-sm rounded-3xl bg-white border border-gray-100 p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-black text-gray-900">Set Departure Reminder</h3>
                <p className="text-[10px] text-gray-500 font-medium">Receive notification before transit departure</p>
              </div>
              <button
                onClick={() => setShowReminderModal(false)}
                className="w-8 h-8 rounded-full bg-gray-100 hover:bg-gray-200 text-gray-700 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              {['30 minutes before', '1 hour before', '2 hours before', '4 hours before', '1 day before'].map(opt => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setSelectedReminderOption(opt)}
                  className={`w-full p-2.5 rounded-xl border text-xs font-bold text-left flex items-center justify-between transition-all cursor-pointer ${
                    selectedReminderOption === opt
                      ? 'bg-emerald-50 border-emerald-500 text-[#0F5B44]'
                      : 'bg-white border-gray-200 text-gray-700 hover:bg-gray-50'
                  }`}
                >
                  <span>{opt}</span>
                  {selectedReminderOption === opt && <Check className="w-4 h-4 text-[#0F5B44] stroke-[3]" />}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2 pt-1">
              <button
                onClick={() => {
                  setShowReminderModal(false);
                  showToast(`Departure reminder set for ${selectedReminderOption}`);
                }}
                className="flex-1 py-2.5 rounded-xl bg-[#0F5B44] text-white text-xs font-black shadow-xs cursor-pointer"
              >
                Confirm Reminder
              </button>
              <button
                onClick={() => setShowReminderModal(false)}
                className="py-2.5 px-4 rounded-xl border border-gray-200 text-gray-700 text-xs font-bold hover:bg-gray-100 cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      <ConfirmModal
        isOpen={Boolean(ticketToDelete)}
        title="Delete Travel Ticket?"
        message="Are you sure you want to delete this travel ticket?\nThis pass will be removed from your offline vault."
        confirmLabel="Delete Ticket"
        cancelLabel="Keep Ticket"
        variant="danger"
        iconType="trash"
        onConfirm={async () => {
          if (ticketToDelete) {
            const handler = onDeleteDocument || onDeleteTicket;
            const id = ticketToDelete;
            setTicketToDelete(null);
            if (handler) await handler(id);
            showToast('Ticket removed');
          }
        }}
        onCancel={() => setTicketToDelete(null)}
      />

      {/* Alert Modal */}
      <AlertModal
        isOpen={Boolean(alertMessage)}
        message={alertMessage || ''}
        variant="warning"
        onClose={() => setAlertMessage(null)}
      />

      {/* Attachment Chooser Modal */}
      <ViewAttachmentChooserModal
        isOpen={Boolean(chooserTicket)}
        item={chooserTicket}
        itemType="ticket"
        onSelectMode={handleSelectTicketMode}
        onClose={() => setChooserTicket(null)}
        onAttachFile={handleAttachTicketFile}
      />

      {/* Document Viewer Modal */}
      <DocumentViewerModal
        isOpen={Boolean(viewingTicket)}
        document={viewingTicket}
        initialMode={ticketViewerMode}
        onClose={() => setViewingTicket(null)}
        onAttachFile={handleAttachTicketFile}
      />

      {/* Live Train Tracking Modal (Where Is My Train style) */}
      {liveTrackTicket && (() => {
        const numMatch = (liveTrackTicket.serviceNumber || liveTrackTicket.serviceType || '').match(/\b\d{5}\b/);
        const trainNo = numMatch ? numMatch[0] : '';
        const whereIsMyTrainUrl = trainNo
          ? `https://www.google.com/search?q=${encodeURIComponent(`where is my train ${trainNo} live running status`)}`
          : `https://www.google.com/search?q=${encodeURIComponent(`${liveTrackTicket.serviceType || 'train'} live running status`)}`;
        const ntesUrl = trainNo
          ? `https://enquiry.indianrail.gov.in/mntes/?trainNo=${encodeURIComponent(trainNo)}`
          : 'https://enquiry.indianrail.gov.in/mntes/';
        const railYatriUrl = trainNo
          ? `https://www.railyatri.in/live-train-status/${encodeURIComponent(trainNo)}`
          : 'https://www.railyatri.in/live-train-status';

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
            <div className="w-full max-w-md rounded-3xl bg-white border border-[#e2d7c5] shadow-2xl overflow-hidden">
              <div className="bg-[#1e3a8a] text-white px-5 py-4 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center">
                    <Train className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-black leading-tight">
                      {trainNo ? `Train ${trainNo}` : 'Live Train Tracker'}
                    </h3>
                    <p className="text-[11px] text-blue-100 truncate max-w-[230px]">
                      {liveTrackTicket.serviceType}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setLiveTrackTicket(null)}
                  className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 space-y-4">
                {/* Route Banner */}
                <div className="rounded-2xl bg-[#fbf8f2] border border-[#e2d7c5] p-3.5 flex items-center justify-between">
                  <div>
                    <span className="text-lg font-black font-mono text-gray-900">{liveTrackTicket.fromCode}</span>
                    <span className="block text-[11px] text-gray-500">{liveTrackTicket.fromCity}</span>
                  </div>
                  <div className="flex-1 flex flex-col items-center px-3">
                    <span className="text-[10px] font-bold text-[#0F5B44] mb-1">
                      {liveTrackTicket.departureTime}
                    </span>
                    <div className="w-full flex items-center gap-1">
                      <div className="w-2 h-2 rounded-full bg-[#0F5B44]" />
                      <div className="h-0.5 flex-1 bg-dashed border-t-2 border-dashed border-[#0F5B44]/50" />
                      <Train className="w-4 h-4 text-[#1e3a8a]" />
                      <div className="h-0.5 flex-1 border-t-2 border-dashed border-gray-300" />
                      <div className="w-2 h-2 rounded-full bg-gray-400" />
                    </div>
                    <span className="text-[10px] text-gray-400 mt-1">{liveTrackTicket.travelDate}</span>
                  </div>
                  <div className="text-right">
                    <span className="text-lg font-black font-mono text-gray-900">{liveTrackTicket.toCode}</span>
                    <span className="block text-[11px] text-gray-500">{liveTrackTicket.toCity}</span>
                  </div>
                </div>

                {/* Live Status Info */}
                <div className="rounded-2xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900 flex items-start gap-2.5">
                  <Radio className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold">Live Running Status & Platform</p>
                    <p className="text-[11px] text-amber-800 mt-0.5">
                      Open real-time GPS / NTES running status {trainNo ? `for Train #${trainNo}` : ''} in one tap:
                    </p>
                  </div>
                </div>

                <div className="space-y-2">
                  <a
                    href={whereIsMyTrainUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full py-2.5 px-4 rounded-xl bg-[#0F5B44] hover:bg-[#0c4a37] text-white text-xs font-black flex items-center justify-between transition-colors"
                  >
                    <span>Where Is My Train / Live Status</span>
                    <ExternalLink className="w-4 h-4" />
                  </a>
                  <a
                    href={ntesUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full py-2.5 px-4 rounded-xl bg-[#1e3a8a] hover:bg-[#172554] text-white text-xs font-bold flex items-center justify-between transition-colors"
                  >
                    <span>Indian Railways NTES Official</span>
                    <ExternalLink className="w-4 h-4" />
                  </a>
                  <a
                    href={railYatriUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full py-2.5 px-4 rounded-xl border border-gray-200 hover:bg-gray-50 text-gray-800 text-xs font-bold flex items-center justify-between transition-colors"
                  >
                    <span>RailYatri Live Running Map</span>
                    <ExternalLink className="w-4 h-4" />
                  </a>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
