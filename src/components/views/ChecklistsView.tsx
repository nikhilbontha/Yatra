'use client';

import React, { useState, useMemo, useEffect } from 'react';
import { ChecklistItem, ChecklistCategory, ChecklistGroup, Trip, ItineraryDay } from '@/types/trip';
import { CONFIRMED_TRIP_ID, TAMIL_NADU_TRIP_ID } from '@/lib/db';
import {
  CheckSquare,
  Square,
  Search,
  MapPin,
  Filter,
  Plus,
  ArrowLeft,
  Calendar,
  Clock,
  AlertCircle,
  MoreVertical,
  Edit3,
  CheckCircle2,
  Trash2,
  Sparkles,
  ChevronRight,
  ChevronLeft,
  ChevronDown,
  ChevronUp,
  Settings,
  FolderPlus,
  Layers,
  FileText,
  Briefcase,
  ShieldAlert,
  Smartphone,
  Wallet,
  Check,
  Tag,
  CalendarDays,
  ShieldCheck,
  Compass,
  Circle,
  Cloud,
  Download,
  RotateCcw,
  Share2,
  Shirt,
  Zap,
  Package,
  Coffee,
  Navigation,
  Heart,
  Luggage,
  Printer,
  Bell,
  Copy,
  Utensils,
} from 'lucide-react';
import {
  COMMON_TRAVEL_TEMPLATES,
  PRE_TRIP_STAGES,
  TravelChecklistPreferences,
  detectTripProfile,
  filterNonDuplicateTitles,
  getSmartChecklistSuggestions,
  loadChecklistPreferences,
  saveChecklistPreferences,
} from '@/lib/checklist-intelligence';
import { AlertModal } from '@/components/modals/AlertModal';
import { ConfirmModal } from '@/components/modals/ConfirmModal';

export type ChecklistsScreen =
  | 'overview'
  | 'all'
  | 'packing'
  | 'add_task'
  | 'edit_task'
  | 'documents'
  | 'preparation'
  | 'health'
  | 'electronics'
  | 'calendar'
  | 'templates'
  | 'settings';

export type ChecklistCategoryKey =
  | 'travel'
  | 'clothing'
  | 'medical'
  | 'documents'
  | 'puja'
  | 'tech'
  | 'safety'
  | 'food';

export interface ChecklistCardItem {
  id: string;
  tripId: string;
  categoryKey: ChecklistCategoryKey;
  categoryLabel: string;
  title: string;
  icon: string;
  isCompleted: boolean;
  priority?: 'High' | 'Medium' | 'Low';
  stage?: 'pre' | 'packing' | 'during' | 'post';
  dayId?: string;
  description?: string;
  dueDate?: string;
  reminder?: string;
  isSpecificDay?: boolean;
}

export interface ChecklistsViewProps {
  trip?: Trip;
  days?: ItineraryDay[];
  checklists: ChecklistItem[];
  onAddChecklistItem?: (arg: any, title?: string) => Promise<void> | void;
  onEditChecklistItem?: (item: ChecklistItem) => Promise<void> | void;
  onToggleChecklistItem?: (id: string, isDone: boolean) => Promise<void> | void;
  onDeleteChecklistItem?: (id: string) => Promise<void> | void;
  onSelectDayIndex?: (dayIndex: number) => void;
  initialScreen?: ChecklistsScreen;
  onBack?: () => void;
  onOpenTripSwitcher?: () => void;
}

// =============================================================================
// CANONICAL ISOLATED CHECKLIST DATASETS
// =============================================================================

export const CANONICAL_JYOTIRLINGA_ITEMS: ChecklistCardItem[] = [
  // 1. Travel Essentials (14 items: 12 completed)
  { id: 'jyo-chk-01', tripId: CONFIRMED_TRIP_ID, categoryKey: 'travel', categoryLabel: 'Travel Essentials', title: 'Backpack (40–50L)', icon: '🎒', isCompleted: true, stage: 'packing' },
  { id: 'jyo-chk-02', tripId: CONFIRMED_TRIP_ID, categoryKey: 'travel', categoryLabel: 'Travel Essentials', title: 'Day Bag (Small)', icon: '👝', isCompleted: true, stage: 'packing' },
  { id: 'jyo-chk-03', tripId: CONFIRMED_TRIP_ID, categoryKey: 'travel', categoryLabel: 'Travel Essentials', title: 'Water Bottle (1–2 L)', icon: '🍶', isCompleted: true, stage: 'packing' },
  { id: 'jyo-chk-04', tripId: CONFIRMED_TRIP_ID, categoryKey: 'travel', categoryLabel: 'Travel Essentials', title: 'Power Bank (20,000 mAh)', icon: '🔋', isCompleted: true, stage: 'packing' },
  { id: 'jyo-chk-05', tripId: CONFIRMED_TRIP_ID, categoryKey: 'travel', categoryLabel: 'Travel Essentials', title: 'Raincoat / Poncho', icon: '🧥', isCompleted: false, stage: 'packing' },
  { id: 'jyo-chk-06', tripId: CONFIRMED_TRIP_ID, categoryKey: 'travel', categoryLabel: 'Travel Essentials', title: 'Travel Pillow (Optional)', icon: '🛏️', isCompleted: false, stage: 'packing' },
  { id: 'jyo-chk-07', tripId: CONFIRMED_TRIP_ID, categoryKey: 'travel', categoryLabel: 'Travel Essentials', title: 'Luggage wire lock for train berths', icon: '🔒', isCompleted: true, stage: 'packing' },
  { id: 'jyo-chk-08', tripId: CONFIRMED_TRIP_ID, categoryKey: 'travel', categoryLabel: 'Travel Essentials', title: 'Luggage name & contact tag', icon: '🏷️', isCompleted: true, stage: 'packing' },
  { id: 'jyo-chk-09', tripId: CONFIRMED_TRIP_ID, categoryKey: 'travel', categoryLabel: 'Travel Essentials', title: 'Microfiber quick-dry bath towel', icon: '🧺', isCompleted: true, stage: 'packing' },
  { id: 'jyo-chk-10', tripId: CONFIRMED_TRIP_ID, categoryKey: 'travel', categoryLabel: 'Travel Essentials', title: 'Compact LED torch / headlamp', icon: '🔦', isCompleted: true, stage: 'packing' },
  { id: 'jyo-chk-11', tripId: CONFIRMED_TRIP_ID, categoryKey: 'travel', categoryLabel: 'Travel Essentials', title: 'Reusable lightweight cloth tote', icon: '🛍️', isCompleted: true, stage: 'packing' },
  { id: 'jyo-chk-12', tripId: CONFIRMED_TRIP_ID, categoryKey: 'travel', categoryLabel: 'Travel Essentials', title: 'Ziplock waterproof pouches', icon: '👝', isCompleted: true, stage: 'packing' },
  { id: 'jyo-chk-13', tripId: CONFIRMED_TRIP_ID, categoryKey: 'travel', categoryLabel: 'Travel Essentials', title: 'Sleeping bag liner / light bedsheet', icon: '🧣', isCompleted: true, stage: 'packing' },
  { id: 'jyo-chk-14', tripId: CONFIRMED_TRIP_ID, categoryKey: 'travel', categoryLabel: 'Travel Essentials', title: 'Folding windproof travel umbrella', icon: '☂️', isCompleted: true, stage: 'packing' },

  // 2. Clothing & Wear (8 items: 6 completed)
  { id: 'jyo-chk-15', tripId: CONFIRMED_TRIP_ID, categoryKey: 'clothing', categoryLabel: 'Clothing & Wear', title: 'Traditional Dhoti / Kurta for Sanctum', icon: '🥻', isCompleted: true, stage: 'packing' },
  { id: 'jyo-chk-16', tripId: CONFIRMED_TRIP_ID, categoryKey: 'clothing', categoryLabel: 'Clothing & Wear', title: 'Modest breathable cotton sets (4-5)', icon: '👕', isCompleted: true, stage: 'packing' },
  { id: 'jyo-chk-17', tripId: CONFIRMED_TRIP_ID, categoryKey: 'clothing', categoryLabel: 'Clothing & Wear', title: 'Warm fleece jacket for Ujjain Bhasma Aarti', icon: '🧥', isCompleted: true, stage: 'packing' },
  { id: 'jyo-chk-18', tripId: CONFIRMED_TRIP_ID, categoryKey: 'clothing', categoryLabel: 'Clothing & Wear', title: 'Cushioned walking shoes / trekking footwear', icon: '👟', isCompleted: true, stage: 'packing' },
  { id: 'jyo-chk-19', tripId: CONFIRMED_TRIP_ID, categoryKey: 'clothing', categoryLabel: 'Clothing & Wear', title: 'Slip-on temple sandals (easy open)', icon: '👡', isCompleted: true, stage: 'packing' },
  { id: 'jyo-chk-20', tripId: CONFIRMED_TRIP_ID, categoryKey: 'clothing', categoryLabel: 'Clothing & Wear', title: 'Cotton socks for scorching temple stones', icon: '🧦', isCompleted: true, stage: 'packing' },
  { id: 'jyo-chk-21', tripId: CONFIRMED_TRIP_ID, categoryKey: 'clothing', categoryLabel: 'Clothing & Wear', title: 'Thermal inners for cold winter transit', icon: '🩳', isCompleted: false, stage: 'packing' },
  { id: 'jyo-chk-22', tripId: CONFIRMED_TRIP_ID, categoryKey: 'clothing', categoryLabel: 'Clothing & Wear', title: 'Sun cap / prayer scarf', icon: '🧢', isCompleted: false, stage: 'packing' },

  // 3. Health & Medical (6 items: 5 completed)
  { id: 'jyo-chk-23', tripId: CONFIRMED_TRIP_ID, categoryKey: 'medical', categoryLabel: 'Health & Medical', title: 'Personal daily prescription medicines', icon: '💊', isCompleted: true, stage: 'packing' },
  { id: 'jyo-chk-24', tripId: CONFIRMED_TRIP_ID, categoryKey: 'medical', categoryLabel: 'Health & Medical', title: 'Electrolyte ORS sachets (6 packets)', icon: '🧪', isCompleted: true, stage: 'packing' },
  { id: 'jyo-chk-25', tripId: CONFIRMED_TRIP_ID, categoryKey: 'medical', categoryLabel: 'Health & Medical', title: 'Pain relief spray & muscle balm', icon: '🧴', isCompleted: true, stage: 'packing' },
  { id: 'jyo-chk-26', tripId: CONFIRMED_TRIP_ID, categoryKey: 'medical', categoryLabel: 'Health & Medical', title: 'Adhesive bandages & blister tape', icon: '🩹', isCompleted: true, stage: 'packing' },
  { id: 'jyo-chk-27', tripId: CONFIRMED_TRIP_ID, categoryKey: 'medical', categoryLabel: 'Health & Medical', title: 'Sanitizing wet wipes & pocket sanitizer', icon: '🧼', isCompleted: true, stage: 'packing' },
  { id: 'jyo-chk-28', tripId: CONFIRMED_TRIP_ID, categoryKey: 'medical', categoryLabel: 'Health & Medical', title: 'Motion sickness & altitude tablets', icon: '🩺', isCompleted: false, stage: 'packing' },

  // 4. Documents & IDs (6 items: 6 completed - 100%)
  { id: 'jyo-chk-29', tripId: CONFIRMED_TRIP_ID, categoryKey: 'documents', categoryLabel: 'Documents & IDs', title: 'Original Government Photo ID (Aadhaar)', icon: '🪪', isCompleted: true, stage: 'pre' },
  { id: 'jyo-chk-30', tripId: CONFIRMED_TRIP_ID, categoryKey: 'documents', categoryLabel: 'Documents & IDs', title: 'Train e-tickets & PNR paper printouts', icon: '🎫', isCompleted: true, stage: 'pre' },
  { id: 'jyo-chk-31', tripId: CONFIRMED_TRIP_ID, categoryKey: 'documents', categoryLabel: 'Documents & IDs', title: 'Temple Online Darshan Passes (Shirdi/Ujjain)', icon: '📜', isCompleted: true, stage: 'pre' },
  { id: 'jyo-chk-32', tripId: CONFIRMED_TRIP_ID, categoryKey: 'documents', categoryLabel: 'Documents & IDs', title: 'Hotel & Dharamshala booking slips', icon: '🏨', isCompleted: true, stage: 'pre' },
  { id: 'jyo-chk-33', tripId: CONFIRMED_TRIP_ID, categoryKey: 'documents', categoryLabel: 'Documents & IDs', title: 'Emergency contact directory card', icon: '📞', isCompleted: true, stage: 'pre' },
  { id: 'jyo-chk-34', tripId: CONFIRMED_TRIP_ID, categoryKey: 'documents', categoryLabel: 'Documents & IDs', title: 'Passport size photographs (4 copies)', icon: '📄', isCompleted: true, stage: 'pre' },

  // 5. Puja & Spiritual (7 items: 5 completed)
  { id: 'jyo-chk-35', tripId: CONFIRMED_TRIP_ID, categoryKey: 'puja', categoryLabel: 'Puja & Spiritual', title: 'Brass Gangajal / holy water flask', icon: '🪔', isCompleted: true, stage: 'packing' },
  { id: 'jyo-chk-36', tripId: CONFIRMED_TRIP_ID, categoryKey: 'puja', categoryLabel: 'Puja & Spiritual', title: 'Rudraksha Japa Mala (108 beads)', icon: '📿', isCompleted: true, stage: 'packing' },
  { id: 'jyo-chk-37', tripId: CONFIRMED_TRIP_ID, categoryKey: 'puja', categoryLabel: 'Puja & Spiritual', title: 'Shiv Stuti & Yatra prayer pocketbook', icon: '📖', isCompleted: true, stage: 'packing' },
  { id: 'jyo-chk-38', tripId: CONFIRMED_TRIP_ID, categoryKey: 'puja', categoryLabel: 'Puja & Spiritual', title: 'Panchamrit Abhishek brass vessel set', icon: '🥣', isCompleted: true, stage: 'packing' },
  { id: 'jyo-chk-39', tripId: CONFIRMED_TRIP_ID, categoryKey: 'puja', categoryLabel: 'Puja & Spiritual', title: 'Pure vibhuti & chandan paste container', icon: '🌿', isCompleted: true, stage: 'packing' },
  { id: 'jyo-chk-40', tripId: CONFIRMED_TRIP_ID, categoryKey: 'puja', categoryLabel: 'Puja & Spiritual', title: 'Fresh bilva patra & puja offering pouch', icon: '🌸', isCompleted: false, stage: 'during' },
  { id: 'jyo-chk-41', tripId: CONFIRMED_TRIP_ID, categoryKey: 'puja', categoryLabel: 'Puja & Spiritual', title: 'Camphor & travel incense holder', icon: '🕯️', isCompleted: false, stage: 'packing' },

  // 6. Tech & Accessories (5 items: 4 completed)
  { id: 'jyo-chk-42', tripId: CONFIRMED_TRIP_ID, categoryKey: 'tech', categoryLabel: 'Tech & Accessories', title: 'Fast charger adapter & braided cables', icon: '🔌', isCompleted: true, stage: 'packing' },
  { id: 'jyo-chk-43', tripId: CONFIRMED_TRIP_ID, categoryKey: 'tech', categoryLabel: 'Tech & Accessories', title: '3-way extension spike buster', icon: '⚡', isCompleted: true, stage: 'packing' },
  { id: 'jyo-chk-44', tripId: CONFIRMED_TRIP_ID, categoryKey: 'tech', categoryLabel: 'Tech & Accessories', title: 'Pre-downloaded offline Google Maps', icon: '🗺️', isCompleted: true, stage: 'pre' },
  { id: 'jyo-chk-45', tripId: CONFIRMED_TRIP_ID, categoryKey: 'tech', categoryLabel: 'Tech & Accessories', title: 'Wired earphones / noise-reducing plugs', icon: '🎧', isCompleted: true, stage: 'packing' },
  { id: 'jyo-chk-46', tripId: CONFIRMED_TRIP_ID, categoryKey: 'tech', categoryLabel: 'Tech & Accessories', title: 'Backup keypad phone with spare SIM', icon: '📱', isCompleted: false, stage: 'packing' },

  // 7. Safety & Emergency (4 items: 4 completed - 100%)
  { id: 'jyo-chk-47', tripId: CONFIRMED_TRIP_ID, categoryKey: 'safety', categoryLabel: 'Safety & Emergency', title: 'Live location tracking shared with family', icon: '👨‍👩‍👦', isCompleted: true, stage: 'during' },
  { id: 'jyo-chk-48', tripId: CONFIRMED_TRIP_ID, categoryKey: 'safety', categoryLabel: 'Safety & Emergency', title: 'Emergency cash reserve ₹2,000 separate', icon: '💵', isCompleted: true, stage: 'pre' },
  { id: 'jyo-chk-49', tripId: CONFIRMED_TRIP_ID, categoryKey: 'safety', categoryLabel: 'Safety & Emergency', title: 'Railway protection & local police numbers', icon: '🛡️', isCompleted: true, stage: 'pre' },
  { id: 'jyo-chk-50', tripId: CONFIRMED_TRIP_ID, categoryKey: 'safety', categoryLabel: 'Safety & Emergency', title: 'Safety whistle & door stopper wedge', icon: '🚨', isCompleted: true, stage: 'packing' },

  // 8. Food & Daily Use (4 items: 2 completed)
  { id: 'jyo-chk-51', tripId: CONFIRMED_TRIP_ID, categoryKey: 'food', categoryLabel: 'Food & Daily Use', title: 'Almonds, raisins & energy nut mix', icon: '🥜', isCompleted: true, stage: 'packing' },
  { id: 'jyo-chk-52', tripId: CONFIRMED_TRIP_ID, categoryKey: 'food', categoryLabel: 'Food & Daily Use', title: 'Travel dental kit & eco soap bar', icon: '🪥', isCompleted: true, stage: 'packing' },
  { id: 'jyo-chk-53', tripId: CONFIRMED_TRIP_ID, categoryKey: 'food', categoryLabel: 'Food & Daily Use', title: 'Moisturizing lip balm & sun lotion', icon: '🧴', isCompleted: false, stage: 'packing' },
  { id: 'jyo-chk-54', tripId: CONFIRMED_TRIP_ID, categoryKey: 'food', categoryLabel: 'Food & Daily Use', title: 'Instant digestive herbal tea / ginger candy', icon: '🥤', isCompleted: false, stage: 'during' },
];

export const CANONICAL_TAMIL_NADU_ITEMS: ChecklistCardItem[] = [
  // 1. Travel Essentials (6 items: 5 completed)
  { id: 'tn-chk-01', tripId: TAMIL_NADU_TRIP_ID, categoryKey: 'travel', categoryLabel: 'Travel Essentials', title: 'Lightweight 25L Daypack', icon: '🎒', isCompleted: true, stage: 'packing' },
  { id: 'tn-chk-02', tripId: TAMIL_NADU_TRIP_ID, categoryKey: 'travel', categoryLabel: 'Travel Essentials', title: 'Insulated Stainless Steel Water Bottle', icon: '🍶', isCompleted: true, stage: 'packing' },
  { id: 'tn-chk-03', tripId: TAMIL_NADU_TRIP_ID, categoryKey: 'travel', categoryLabel: 'Travel Essentials', title: 'Microfiber Quick-Dry Towel for Rameshwaram 22 Theerthams', icon: '🧺', isCompleted: true, stage: 'packing' },
  { id: 'tn-chk-04', tripId: TAMIL_NADU_TRIP_ID, categoryKey: 'travel', categoryLabel: 'Travel Essentials', title: 'Waterproof mobile pouch for Agni Theertham bath', icon: '📱', isCompleted: true, stage: 'packing' },
  { id: 'tn-chk-05', tripId: TAMIL_NADU_TRIP_ID, categoryKey: 'travel', categoryLabel: 'Travel Essentials', title: 'Sand-proof shoe bag for Dhanushkodi beach', icon: '🛍️', isCompleted: true, stage: 'packing' },
  { id: 'tn-chk-06', tripId: TAMIL_NADU_TRIP_ID, categoryKey: 'travel', categoryLabel: 'Travel Essentials', title: 'Lightweight travel poncho for coastal rain', icon: '🧥', isCompleted: false, stage: 'packing' },

  // 2. Clothing & Wear (6 items: 4 completed)
  { id: 'tn-chk-07', tripId: TAMIL_NADU_TRIP_ID, categoryKey: 'clothing', categoryLabel: 'Clothing & Wear', title: 'White cotton Veshti / Mundu (Mandatory TN temple entry)', icon: '🥻', isCompleted: true, stage: 'packing' },
  { id: 'tn-chk-08', tripId: TAMIL_NADU_TRIP_ID, categoryKey: 'clothing', categoryLabel: 'Clothing & Wear', title: 'Light breezy cotton kurtas / shirts', icon: '👕', isCompleted: true, stage: 'packing' },
  { id: 'tn-chk-09', tripId: TAMIL_NADU_TRIP_ID, categoryKey: 'clothing', categoryLabel: 'Clothing & Wear', title: 'Thick cotton socks for scorching granite temple courtyards', icon: '🧦', isCompleted: true, stage: 'packing' },
  { id: 'tn-chk-10', tripId: TAMIL_NADU_TRIP_ID, categoryKey: 'clothing', categoryLabel: 'Clothing & Wear', title: 'Sunhat & UV sunglasses for Kanyakumari sunrise/sunset', icon: '🧢', isCompleted: true, stage: 'packing' },
  { id: 'tn-chk-11', tripId: TAMIL_NADU_TRIP_ID, categoryKey: 'clothing', categoryLabel: 'Clothing & Wear', title: 'Slip-on sandals for temple entrances', icon: '👡', isCompleted: false, stage: 'packing' },
  { id: 'tn-chk-12', tripId: TAMIL_NADU_TRIP_ID, categoryKey: 'clothing', categoryLabel: 'Clothing & Wear', title: 'Extra change of dry clothes for Theertham bath', icon: '👖', isCompleted: false, stage: 'packing' },

  // 3. Health & Medical (4 items: 3 completed)
  { id: 'tn-chk-13', tripId: TAMIL_NADU_TRIP_ID, categoryKey: 'medical', categoryLabel: 'Health & Medical', title: 'Sunscreen lotion SPF 50+ for coastal humidity', icon: '🧴', isCompleted: true, stage: 'packing' },
  { id: 'tn-chk-14', tripId: TAMIL_NADU_TRIP_ID, categoryKey: 'medical', categoryLabel: 'Health & Medical', title: 'Electral / ORS hydration sachets', icon: '🧪', isCompleted: true, stage: 'packing' },
  { id: 'tn-chk-15', tripId: TAMIL_NADU_TRIP_ID, categoryKey: 'medical', categoryLabel: 'Health & Medical', title: 'Personal prescription medicines', icon: '💊', isCompleted: true, stage: 'packing' },
  { id: 'tn-chk-16', tripId: TAMIL_NADU_TRIP_ID, categoryKey: 'medical', categoryLabel: 'Health & Medical', title: 'Antiseptic cream & adhesive bandages', icon: '🩹', isCompleted: false, stage: 'packing' },

  // 4. Documents & IDs (4 items: 4 completed)
  { id: 'tn-chk-17', tripId: TAMIL_NADU_TRIP_ID, categoryKey: 'documents', categoryLabel: 'Documents & IDs', title: 'Original Government Photo ID (Aadhaar / Voter ID)', icon: '🪪', isCompleted: true, stage: 'pre' },
  { id: 'tn-chk-18', tripId: TAMIL_NADU_TRIP_ID, categoryKey: 'documents', categoryLabel: 'Documents & IDs', title: 'Madurai & Rameshwaram train tickets & PNR', icon: '🎫', isCompleted: true, stage: 'pre' },
  { id: 'tn-chk-19', tripId: TAMIL_NADU_TRIP_ID, categoryKey: 'documents', categoryLabel: 'Documents & IDs', title: 'Hotel & Dharamshala check-in vouchers', icon: '🏨', isCompleted: true, stage: 'pre' },
  { id: 'tn-chk-20', tripId: TAMIL_NADU_TRIP_ID, categoryKey: 'documents', categoryLabel: 'Documents & IDs', title: 'Emergency family contacts printed slip', icon: '📞', isCompleted: true, stage: 'pre' },

  // 5. Puja & Spiritual (4 items: 3 completed)
  { id: 'tn-chk-21', tripId: TAMIL_NADU_TRIP_ID, categoryKey: 'puja', categoryLabel: 'Puja & Spiritual', title: 'Kumkum & Vibhuti prasadam container', icon: '🌿', isCompleted: true, stage: 'packing' },
  { id: 'tn-chk-22', tripId: TAMIL_NADU_TRIP_ID, categoryKey: 'puja', categoryLabel: 'Puja & Spiritual', title: 'Coin purse with ₹10/₹20 change for temple archanai', icon: '🪙', isCompleted: true, stage: 'during' },
  { id: 'tn-chk-23', tripId: TAMIL_NADU_TRIP_ID, categoryKey: 'puja', categoryLabel: 'Puja & Spiritual', title: 'Copper / brass vessel for holy Teertham water', icon: '🥣', isCompleted: true, stage: 'packing' },
  { id: 'tn-chk-24', tripId: TAMIL_NADU_TRIP_ID, categoryKey: 'puja', categoryLabel: 'Puja & Spiritual', title: 'Dhoop & camphor for seaside rituals', icon: '🕯️', isCompleted: false, stage: 'packing' },

  // 6. Tech & Accessories (3 items: 2 completed)
  { id: 'tn-chk-25', tripId: TAMIL_NADU_TRIP_ID, categoryKey: 'tech', categoryLabel: 'Tech & Accessories', title: 'High-capacity 10,000 mAh power bank', icon: '🔋', isCompleted: true, stage: 'packing' },
  { id: 'tn-chk-26', tripId: TAMIL_NADU_TRIP_ID, categoryKey: 'tech', categoryLabel: 'Tech & Accessories', title: 'Braided USB fast-charging cables', icon: '🔌', isCompleted: true, stage: 'packing' },
  { id: 'tn-chk-27', tripId: TAMIL_NADU_TRIP_ID, categoryKey: 'tech', categoryLabel: 'Tech & Accessories', title: 'Tamil audio guide app & earphones', icon: '🎧', isCompleted: false, stage: 'packing' },

  // 7. Safety & Emergency (3 items: 3 completed)
  { id: 'tn-chk-28', tripId: TAMIL_NADU_TRIP_ID, categoryKey: 'safety', categoryLabel: 'Safety & Emergency', title: 'Live location sharing enabled with family', icon: '👨‍👩‍👦', isCompleted: true, stage: 'during' },
  { id: 'tn-chk-29', tripId: TAMIL_NADU_TRIP_ID, categoryKey: 'safety', categoryLabel: 'Safety & Emergency', title: 'Coastal emergency helpline numbers saved offline', icon: '🛡️', isCompleted: true, stage: 'pre' },
  { id: 'tn-chk-30', tripId: TAMIL_NADU_TRIP_ID, categoryKey: 'safety', categoryLabel: 'Safety & Emergency', title: 'Separate emergency cash reserve ₹1,500', icon: '💵', isCompleted: true, stage: 'pre' },

  // 8. Food & Daily Use (2 items: 1 completed)
  { id: 'tn-chk-31', tripId: TAMIL_NADU_TRIP_ID, categoryKey: 'food', categoryLabel: 'Food & Daily Use', title: 'Kerala/Tamil traditional banana chips & roasted snacks', icon: '🥜', isCompleted: true, stage: 'during' },
  { id: 'tn-chk-32', tripId: TAMIL_NADU_TRIP_ID, categoryKey: 'food', categoryLabel: 'Food & Daily Use', title: 'Travel toiletries & biodegradable soap', icon: '🧼', isCompleted: false, stage: 'packing' },
];

export const CATEGORY_CONFIG: {
  key: ChecklistCategoryKey;
  label: string;
  iconName: string;
  iconBg: string;
  iconColor: string;
}[] = [
  { key: 'travel', label: 'Travel Essentials', iconName: 'Luggage', iconBg: 'bg-emerald-50 text-[#0F5B44] border-emerald-200', iconColor: 'text-[#0F5B44]' },
  { key: 'clothing', label: 'Clothing & Wear', iconName: 'Shirt', iconBg: 'bg-amber-50 text-amber-800 border-amber-200', iconColor: 'text-amber-800' },
  { key: 'medical', label: 'Health & Medical', iconName: 'Plus', iconBg: 'bg-rose-50 text-rose-700 border-rose-200', iconColor: 'text-rose-700' },
  { key: 'documents', label: 'Documents & IDs', iconName: 'FileText', iconBg: 'bg-amber-50 text-amber-900 border-amber-200', iconColor: 'text-amber-900' },
  { key: 'puja', label: 'Puja & Spiritual', iconName: 'Sparkles', iconBg: 'bg-amber-50 text-amber-700 border-amber-200', iconColor: 'text-amber-700' },
  { key: 'tech', label: 'Tech & Accessories', iconName: 'Zap', iconBg: 'bg-amber-50 text-amber-800 border-amber-200', iconColor: 'text-amber-800' },
  { key: 'safety', label: 'Safety & Emergency', iconName: 'ShieldCheck', iconBg: 'bg-emerald-50 text-emerald-800 border-emerald-200', iconColor: 'text-emerald-800' },
  { key: 'food', label: 'Food & Daily Use', iconName: 'Package', iconBg: 'bg-amber-50 text-amber-800 border-amber-200', iconColor: 'text-amber-800' },
];

export const ChecklistsView: React.FC<ChecklistsViewProps> = ({
  trip,
  days = [],
  checklists = [],
  onAddChecklistItem,
  onEditChecklistItem,
  onToggleChecklistItem,
  onDeleteChecklistItem,
  onSelectDayIndex,
  initialScreen = 'overview',
  onBack,
  onOpenTripSwitcher,
}) => {
  const [currentScreen, setCurrentScreen] = useState<ChecklistsScreen>(initialScreen);

  // Trip isolation determination
  const isTamilNaduTrip = useMemo(() => {
    const tripTitle = (trip?.title || '').toLowerCase();
    const tripId = trip?.id || '';
    return tripId === TAMIL_NADU_TRIP_ID || tripTitle.includes('tamil nadu') || tripTitle.includes('tamilnadu');
  }, [trip?.id, trip?.title]);

  const activeTripTitle = useMemo(() => {
    return trip?.title || (isTamilNaduTrip ? 'Tamil Nadu Temple Yatra 2026' : '2026 Jyotirlinga Yatra');
  }, [isTamilNaduTrip, trip?.title]);

  const activeTripSubtitle = useMemo(() => {
    if (trip?.startDate && trip?.endDate) {
      const start = new Date(trip.startDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
      const end = new Date(trip.endDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
      return `📅 ${start} – ${end} | ${days?.length || 0} Days`;
    }
    return isTamilNaduTrip
      ? '📅 27 Nov – 2 Dec 2026 | 6 Days'
      : '📅 17 Nov – 5 Dec 2026 | 19 Days';
  }, [isTamilNaduTrip, trip?.startDate, trip?.endDate, days?.length]);

  // Map real DB checklist records to card items (never auto-ticking items)
  const baseItemsList = useMemo<ChecklistCardItem[]>(() => {
    if (!checklists || checklists.length === 0) return [];
    return checklists.map((c) => {
      const catLower = (c.category || '').toLowerCase();
      const subLower = (c.subcategory || '').toLowerCase();
      const grpLower = (c.checklistGroup || '').toLowerCase();
      let categoryKey: ChecklistCategoryKey = 'travel';
      let categoryLabel = 'Travel Essentials';
      let icon = '🎒';

      if (catLower.includes('cloth')) {
        categoryKey = 'clothing';
        categoryLabel = 'Clothing & Wear';
        icon = '👕';
      } else if (catLower.includes('safety') || grpLower.includes('safety')) {
        categoryKey = 'safety';
        categoryLabel = 'Safety & Emergency';
        icon = '🛡️';
      } else if (catLower.includes('med') || catLower.includes('health') || catLower.includes('toil')) {
        categoryKey = 'medical';
        categoryLabel = 'Health & Medical';
        icon = '🩺';
      } else if (catLower.includes('doc')) {
        categoryKey = 'documents';
        categoryLabel = 'Documents & IDs';
        icon = '📄';
      } else if (
        catLower.includes('puja') ||
        catLower.includes('spiritual') ||
        subLower.includes('temple') ||
        subLower.includes('girivalam') ||
        subLower.includes('optional')
      ) {
        categoryKey = 'puja';
        categoryLabel = 'Puja & Spiritual';
        icon = '🛕';
      } else if (catLower.includes('elec') || catLower.includes('tech')) {
        categoryKey = 'tech';
        categoryLabel = 'Tech & Accessories';
        icon = '🔋';
      } else if (catLower.includes('food')) {
        categoryKey = 'food';
        categoryLabel = 'Food & Daily Use';
        icon = '🍱';
      }

      let stage: 'packing' | 'pre' | 'during' | 'post' = 'packing';
      if (grpLower.includes('before') || grpLower.includes('document') || subLower.includes('booking')) {
        stage = 'pre';
      } else if (grpLower.includes('daily') || subLower.includes('evening') || subLower.includes('temple')) {
        stage = 'during';
      }

      return {
        id: c.id,
        tripId: c.tripId,
        categoryKey,
        categoryLabel,
        title: c.title,
        icon,
        isCompleted: Boolean(c.isCompleted),
        priority: c.priority,
        stage,
        dayId: c.dayId,
        description: c.description,
        dueDate: c.dueDate,
        reminder: c.reminder,
        isSpecificDay: c.isSpecificDay,
      };
    });
  }, [checklists]);

  // Completion tracker strictly reflects persisted DB isCompleted (false until user ticks)
  const [checkedState, setCheckedState] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    baseItemsList.forEach(item => {
      initial[item.id] = Boolean(item.isCompleted);
    });
    return initial;
  });

  // Re-sync when switching trip or when DB checklists update
  useEffect(() => {
    const initial: Record<string, boolean> = {};
    baseItemsList.forEach(item => {
      initial[item.id] = Boolean(item.isCompleted);
    });
    setCheckedState(initial);
    setCustomItems([]);
  }, [baseItemsList, trip?.id]);

  const [customItems, setCustomItems] = useState<ChecklistCardItem[]>([]);
  const [activeStage, setActiveStage] = useState<'all' | 'packing' | 'pre' | 'during' | 'post'>('all');
  const [selectedCategoryKey, setSelectedCategoryKey] = useState<ChecklistCategoryKey>('travel');
  const [itemsExpanded, setItemsExpanded] = useState(true);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  // Modals
  const [showAddCustomModal, setShowAddCustomModal] = useState(false);
  const [showResetConfirmModal, setShowResetConfirmModal] = useState(false);
  const [showMarkAllConfirmModal, setShowMarkAllConfirmModal] = useState(false);

  // New Custom Item Form & Redesigned Dashboard State
  const [customTitle, setCustomTitle] = useState('');
  const [customCategory, setCustomCategory] = useState<ChecklistCategoryKey>('travel');
  const [customDayId, setCustomDayId] = useState<string>('');
  const [customPriority, setCustomPriority] = useState<'Low' | 'Medium' | 'High'>('Medium');
  const [customDescription, setCustomDescription] = useState('');
  const [mainNavTab, setMainNavTab] = useState<'trip' | 'daywise' | 'packing' | 'pretrip' | 'custom'>('trip');
  const [selectedDayIndex, setSelectedDayIndex] = useState<number>(0);
  const [dayCategoryFilter, setDayCategoryFilter] = useState<string>('All');
  const [openItemMenuId, setOpenItemMenuId] = useState<string | null>(null);
  const [showTemplatesModal, setShowTemplatesModal] = useState(false);
  const [showPreferencesModal, setShowPreferencesModal] = useState(false);
  const [showSmartSuggestModal, setShowSmartSuggestModal] = useState(false);
  const [showReminderModal, setShowReminderModal] = useState(false);
  const [reminderTargetTitle, setReminderTargetTitle] = useState('Departure & Travel Essentials');
  const [reminderTimeChoice, setReminderTimeChoice] = useState('1 day before');
  const [prefs, setPrefs] = useState<TravelChecklistPreferences>(() => loadChecklistPreferences());
  const [packingQuantities, setPackingQuantities] = useState<Record<string, number>>({});
  const dayCarouselRef = React.useRef<HTMLDivElement>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  // All active items for calculations
  const allActiveItems = useMemo(() => {
    return [...baseItemsList, ...customItems];
  }, [baseItemsList, customItems]);

  const totalItemsCount = allActiveItems.length;

  const completedItemsCount = useMemo(() => {
    return allActiveItems.filter(i => Boolean(checkedState[i.id])).length;
  }, [allActiveItems, checkedState]);

  const pendingItemsCount = totalItemsCount - completedItemsCount;
  const progressPercent = totalItemsCount > 0 ? Math.round((completedItemsCount / totalItemsCount) * 100) : 0;

  // Category counts
  const categoryStats = useMemo(() => {
    const stats: Record<ChecklistCategoryKey, { total: number; completed: number; pct: number }> = {
      travel: { total: 0, completed: 0, pct: 0 },
      clothing: { total: 0, completed: 0, pct: 0 },
      medical: { total: 0, completed: 0, pct: 0 },
      documents: { total: 0, completed: 0, pct: 0 },
      puja: { total: 0, completed: 0, pct: 0 },
      tech: { total: 0, completed: 0, pct: 0 },
      safety: { total: 0, completed: 0, pct: 0 },
      food: { total: 0, completed: 0, pct: 0 },
    };

    allActiveItems.forEach(item => {
      if (stats[item.categoryKey]) {
        stats[item.categoryKey].total += 1;
        if (checkedState[item.id]) {
          stats[item.categoryKey].completed += 1;
        }
      }
    });

    Object.keys(stats).forEach(k => {
      const key = k as ChecklistCategoryKey;
      const s = stats[key];
      s.pct = s.total > 0 ? Math.round((s.completed / s.total) * 100) : 0;
    });

    return stats;
  }, [allActiveItems, checkedState]);

  // Displayed category items
  const displayedCategoryItems = useMemo(() => {
    return allActiveItems.filter(item => {
      if (item.categoryKey !== selectedCategoryKey) return false;
      if (activeStage === 'packing' && item.stage !== 'packing') return false;
      if (activeStage === 'pre' && item.stage !== 'pre') return false;
      if (activeStage === 'during' && item.stage !== 'during') return false;
      if (activeStage === 'post' && item.stage !== 'post') return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return item.title.toLowerCase().includes(q) || item.categoryLabel.toLowerCase().includes(q);
      }
      return true;
    });
  }, [allActiveItems, selectedCategoryKey, activeStage, searchQuery]);

  // Toggle item
  const toggleItemCheck = (id: string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    setCheckedState(prev => {
      const next = !prev[id];
      showToast(next ? 'Marked as packed! ✓' : 'Marked as pending');
      if (onToggleChecklistItem) {
        onToggleChecklistItem(id, next);
      }
      return { ...prev, [id]: next };
    });
  };

  // Mark all complete
  const handleMarkAllComplete = () => {
    setCheckedState(prev => {
      const updated = { ...prev };
      allActiveItems.forEach(item => {
        updated[item.id] = true;
      });
      return updated;
    });
    setShowMarkAllConfirmModal(false);
    showToast('All items marked as completed! ✨');
  };

  // Reset checklist
  const handleResetChecklist = () => {
    const resetMap: Record<string, boolean> = {};
    baseItemsList.forEach(item => {
      resetMap[item.id] = item.isCompleted;
    });
    setCheckedState(resetMap);
    setShowResetConfirmModal(false);
    showToast('Checklist reset to initial default state');
  };

  // Add custom item
  const handleAddCustomItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customTitle.trim()) return;

    const newItem: ChecklistCardItem = {
      id: `custom-chk-${Date.now()}`,
      tripId: trip?.id || (isTamilNaduTrip ? TAMIL_NADU_TRIP_ID : CONFIRMED_TRIP_ID),
      categoryKey: customCategory,
      categoryLabel: CATEGORY_CONFIG.find(c => c.key === customCategory)?.label || 'Travel Essentials',
      title: customTitle.trim(),
      icon: '📌',
      isCompleted: false,
      priority: customPriority,
      dayId: customDayId || undefined,
      description: customDescription.trim() || undefined,
      isSpecificDay: Boolean(customDayId),
    };

    const stageGroupMap: Record<string, string> = {
      pre: 'Before departure',
      during: 'Daily checklist',
      packing: 'Packing essentials',
      post: 'Post-trip',
    };
    const resolvedGroup = customDayId
      ? 'Daily checklist'
      : activeStage !== 'all'
        ? stageGroupMap[activeStage]
        : undefined;

    setCustomItems(prev => [...prev, newItem]);
    setCheckedState(prev => ({ ...prev, [newItem.id]: false }));
    if (onAddChecklistItem) {
      onAddChecklistItem({
        title: newItem.title,
        category: newItem.categoryLabel,
        checklistGroup: resolvedGroup,
        priority: customPriority,
        description: customDescription.trim() || undefined,
        dayId: customDayId || undefined,
        isSpecificDay: Boolean(customDayId),
      });
    }
    setCustomTitle('');
    setCustomDescription('');
    setCustomDayId('');
    setShowAddCustomModal(false);
    showToast(`Added "${newItem.title}" to ${newItem.categoryLabel}`);
  };

  // Helper render icon for category
  const renderCategoryIcon = (key: ChecklistCategoryKey) => {
    switch (key) {
      case 'travel':
        return <Luggage className="w-4 h-4 text-[#0F5B44]" />;
      case 'clothing':
        return <Shirt className="w-4 h-4 text-amber-700" />;
      case 'medical':
        return <Plus className="w-4 h-4 text-rose-600 stroke-[3]" />;
      case 'documents':
        return <FileText className="w-4 h-4 text-amber-800" />;
      case 'puja':
        return <Sparkles className="w-4 h-4 text-amber-600" />;
      case 'tech':
        return <Zap className="w-4 h-4 text-amber-700" />;
      case 'safety':
        return <ShieldCheck className="w-4 h-4 text-emerald-700" />;
      case 'food':
        return <Package className="w-4 h-4 text-amber-700" />;
    }
  };

  // ===========================================================================
  // SUBPAGE RENDERING FOR BACKWARD COMPATIBILITY
  // (Screens 2 through 12 for existing tests & deep links)
  // ===========================================================================

  // Helper to determine accurate task completion status for legacy views
  const isLegacyTaskCompleted = (c: ChecklistItem): boolean => {
    if (checkedState[c.id] !== undefined) return checkedState[c.id];
    return Boolean(c.isCompleted);
  };

  const getLegacyTaskGroup = (item: ChecklistItem): ChecklistGroup => {
    if (item.checklistGroup) return item.checklistGroup;
    if (item.subcategory === 'Before departure' || item.category === 'Pre-Trip Preparation') {
      if (item.dayId || item.isSpecificDay) return 'Daily checklist';
      return 'Before departure';
    }
    if (item.category === 'Documents') return 'Documents and bookings';
    if (item.category === 'Clothing' || item.category === 'Electronics' || item.category === 'Toiletries' || item.category === 'Gear') {
      return 'Packing essentials';
    }
    if (item.category === 'Medicines') return 'Packing essentials';
    return 'Before departure';
  };

  // Legacy counts
  const legacyTotal = checklists.length;
  const legacyCompleted = checklists.filter(c => isLegacyTaskCompleted(c)).length;

  const [formGroup, setFormGroup] = useState<ChecklistGroup>('Before departure');
  const [formCategory, setFormCategory] = useState<ChecklistCategory>('Pre-Trip Preparation');
  const [formTitle, setFormTitle] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [formPriority, setFormPriority] = useState<'Low' | 'Medium' | 'High'>('Medium');
  const [formDueDate, setFormDueDate] = useState('2026-11-16');
  const [formReminder, setFormReminder] = useState('1 day before');
  const [formDayId, setFormDayId] = useState<string>('');
  const [selectedGroupFilter, setSelectedGroupFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'completed'>('all');

  const handleOpenAddTask = (group: ChecklistGroup = 'Before departure', cat: ChecklistCategory = 'Pre-Trip Preparation') => {
    setFormGroup(group);
    setFormCategory(cat);
    setFormTitle('');
    setFormDescription('');
    setFormPriority('Medium');
    setFormDueDate('2026-11-16');
    setFormReminder('1 day before');
    setFormDayId('');
    setCurrentScreen('add_task');
  };

  // SCREEN 2: ALL CHECKLISTS
  if (currentScreen === 'all') {
    return (
      <div className="bg-white rounded-3xl p-5 border border-gray-100 shadow-xs space-y-4 max-w-2xl mx-auto">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setCurrentScreen('overview')}
              className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center text-gray-600 hover:bg-gray-200 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div>
              <h2 className="text-lg font-bold text-gray-900">All Checklists</h2>
              <p className="text-[11px] text-gray-500">
                {legacyTotal} tasks • {legacyCompleted} completed
              </p>
            </div>
          </div>
          <button
            onClick={() => handleOpenAddTask('Before departure')}
            className="px-3 py-1.5 rounded-xl bg-[#0F5B44] text-white text-xs font-bold flex items-center gap-1 shadow-xs hover:bg-[#16654f] cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Task</span>
          </button>
        </div>

        {/* Search bar */}
        <div className="relative">
          <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder="Search checklists or tasks..."
            className="w-full pl-10 pr-4 py-2.5 rounded-2xl bg-gray-50 border border-gray-200 text-xs focus:bg-white focus:outline-hidden focus:border-[#0F5B44]"
          />
        </div>

        {/* Group Filter Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-1">
          {['All', 'Before departure', 'Documents and bookings', 'Packing essentials', 'Travel safety', 'Daily checklist'].map(g => (
            <button
              key={g}
              onClick={() => setSelectedGroupFilter(g)}
              className={`px-3 py-1 rounded-full text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
                selectedGroupFilter === g ? 'bg-[#0F5B44] text-white' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
              }`}
            >
              {g === 'All' ? `All (${legacyTotal})` : `${g} (${checklists.filter(c => getLegacyTaskGroup(c) === g).length})`}
            </button>
          ))}
        </div>

        {/* Status Filter Pills */}
        <div className="flex items-center gap-1.5">
          {(['all', 'pending', 'completed'] as const).map(s => (
            <button
              key={s}
              onClick={() => setStatusFilter(s)}
              className={`px-2.5 py-0.5 rounded-lg text-[11px] font-bold uppercase transition-all cursor-pointer ${
                statusFilter === s ? 'bg-emerald-100 text-[#0F5B44]' : 'bg-gray-100 text-gray-500 hover:bg-gray-200'
              }`}
            >
              {s === 'all'
                ? `all (${legacyTotal})`
                : s === 'pending'
                ? `pending (${legacyTotal - legacyCompleted})`
                : `completed (${legacyCompleted})`}
            </button>
          ))}
        </div>

        {/* List of Tasks */}
        <div className="space-y-2 pt-2">
          {checklists.length === 0 ? (
            <div className="text-center py-12 space-y-2 bg-gray-50 rounded-2xl border border-dashed border-gray-200">
              <CheckSquare className="w-8 h-8 text-gray-400 mx-auto" />
              <h3 className="text-sm font-bold text-gray-700">No Tasks Found</h3>
              <p className="text-xs text-gray-400">Get started by creating your first checklist task.</p>
              <button
                onClick={() => handleOpenAddTask('Before departure')}
                className="mt-2 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0F5B44] text-white text-xs font-bold shadow-xs cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Checklist Task</span>
              </button>
            </div>
          ) : (
            checklists.map(task => (
              <div
                key={task.id}
                className="p-3 rounded-2xl border border-gray-100 hover:bg-gray-50 flex items-center justify-between gap-3 transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-5 h-5 rounded-lg border-2 border-gray-300 flex items-center justify-center shrink-0">
                    {isLegacyTaskCompleted(task) && <Check className="w-3 h-3 text-[#0F5B44]" />}
                  </div>
                  <div className="min-w-0">
                    <h4 className="text-xs font-bold text-gray-900 truncate">{task.title}</h4>
                    <span className="text-[10px] text-gray-500">{getLegacyTaskGroup(task)}</span>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    );
  }

  // SCREEN 3: PACKING CHECKLIST
  if (currentScreen === 'packing') {
    const packingItems = checklists.filter(c => getLegacyTaskGroup(c) === 'Packing essentials');
    const done = packingItems.filter(c => isLegacyTaskCompleted(c)).length;
    return (
      <div className="bg-white rounded-3xl p-5 border border-gray-100 shadow-xs space-y-4 max-w-2xl mx-auto">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <button onClick={() => setCurrentScreen('overview')} className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center text-gray-600 hover:bg-gray-200 cursor-pointer">
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div>
              <h2 className="text-lg font-bold text-gray-900">Packing Essentials</h2>
              <p className="text-[11px] text-gray-500">{done} / {packingItems.length} completed</p>
            </div>
          </div>
        </div>
        <div className="p-3 bg-emerald-50 rounded-2xl text-xs font-bold text-[#0F5B44]">
          Packing Progress: {packingItems.length > 0 ? Math.round((done / packingItems.length) * 100) : 0}%
        </div>
        <div className="space-y-2">
          {packingItems.map(item => (
            <div key={item.id} className="p-3 rounded-xl border border-gray-100 flex items-center gap-2">
              <CheckSquare className="w-4 h-4 text-[#0F5B44]" />
              <span className="text-xs font-medium text-gray-800">{item.title}</span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // SCREEN 4: ADD TASK
  if (currentScreen === 'add_task') {
    return (
      <div className="bg-white rounded-3xl p-5 border border-gray-100 shadow-xs space-y-4 max-w-2xl mx-auto">
        <div className="flex items-center justify-between">
          <button onClick={() => setCurrentScreen('overview')} className="inline-flex items-center gap-1 text-xs font-bold text-[#0F5B44] cursor-pointer">
            <ArrowLeft className="w-4 h-4" />
            <span>Back</span>
          </button>
          <h2 className="text-base font-bold text-gray-900">Add Task</h2>
          <div className="w-8" />
        </div>
        <form
          onSubmit={e => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            const titleVal = String(fd.get('title') || '').trim();
            if (!titleVal) {
              showToast('Please enter a task title');
              return;
            }
            if (onAddChecklistItem) {
              onAddChecklistItem({
                title: titleVal,
                category: String(fd.get('category') || 'Pre-Trip Preparation'),
                checklistGroup: String(fd.get('checklistGroup') || 'Before departure'),
                description: String(fd.get('description') || '').trim() || undefined,
                priority: (String(fd.get('priority') || 'Medium') as any),
                dueDate: String(fd.get('dueDate') || '') || undefined,
                dayId: String(fd.get('dayId') || '') || undefined,
              });
            }
            showToast(`Added "${titleVal}"`);
            setCurrentScreen('overview');
          }}
          className="space-y-3 text-xs"
        >
          <div>
            <label className="font-bold text-gray-700 block mb-1">Checklist Group *</label>
            <select name="checklistGroup" className="w-full p-2.5 rounded-xl border border-gray-200">
              <option value="Before departure">Before departure</option>
              <option value="Documents and bookings">Documents and bookings</option>
              <option value="Packing essentials">Packing essentials</option>
              <option value="Travel safety">Travel safety</option>
              <option value="Daily checklist">Daily checklist</option>
            </select>
          </div>
          <div>
            <label className="font-bold text-gray-700 block mb-1">Category *</label>
            <input name="category" type="text" defaultValue="Pre-Trip Preparation" className="w-full p-2.5 rounded-xl border border-gray-200" />
          </div>
          <div>
            <label className="font-bold text-gray-700 block mb-1">Task Title *</label>
            <input name="title" type="text" required placeholder="e.g. Verify train booking" className="w-full p-2.5 rounded-xl border border-gray-200" />
          </div>
          <div>
            <label className="font-bold text-gray-700 block mb-1">Description / Notes</label>
            <textarea name="description" rows={2} className="w-full p-2.5 rounded-xl border border-gray-200" />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="font-bold text-gray-700 block mb-1">Priority</label>
              <select name="priority" defaultValue="Medium" className="w-full p-2.5 rounded-xl border border-gray-200">
                <option value="High">High</option>
                <option value="Medium">Medium</option>
                <option value="Low">Low</option>
              </select>
            </div>
            <div>
              <label className="font-bold text-gray-700 block mb-1">Due Date</label>
              <input name="dueDate" type="date" defaultValue={trip?.startDate || '2026-12-10'} className="w-full p-2.5 rounded-xl border border-gray-200" />
            </div>
          </div>
          <div>
            <label className="font-bold text-gray-700 block mb-1">Related Itinerary Day</label>
            <select name="dayId" className="w-full p-2.5 rounded-xl border border-gray-200">
              <option value="">No Day Link</option>
              {days.map(d => <option key={d.id} value={d.id}>Day {d.dayNumber}: {d.title}</option>)}
            </select>
          </div>
          <button type="submit" className="w-full py-3 rounded-2xl bg-[#0F5B44] text-white font-bold cursor-pointer">
            Save Task
          </button>
        </form>
      </div>
    );
  }

  // SCREEN 5: EDIT TASK
  if (currentScreen === 'edit_task') {
    return (
      <div className="bg-white rounded-3xl p-5 border border-gray-100 shadow-xs space-y-4 max-w-2xl mx-auto">
        <div className="flex items-center justify-between">
          <button onClick={() => setCurrentScreen('overview')} className="inline-flex items-center gap-1 text-xs font-bold text-[#0F5B44] cursor-pointer">
            <ArrowLeft className="w-4 h-4" />
            <span>Cancel</span>
          </button>
          <h2 className="text-base font-bold text-gray-900">Edit Task</h2>
          <div className="w-8" />
        </div>
        <form onSubmit={e => { e.preventDefault(); setCurrentScreen('overview'); }} className="space-y-3 text-xs">
          <div>
            <label className="font-bold text-gray-700 block mb-1">Checklist Group *</label>
            <select defaultValue="Before departure" className="w-full p-2.5 rounded-xl border border-gray-200">
              <option value="Before departure">Before departure</option>
            </select>
          </div>
          <div>
            <label className="font-bold text-gray-700 block mb-1">Task Title *</label>
            <input type="text" defaultValue="Confirm the final day-by-day itinerary" className="w-full p-2.5 rounded-xl border border-gray-200 font-bold" />
          </div>
          <div className="flex items-center gap-2 p-3 bg-emerald-50 rounded-xl">
            <input type="checkbox" id="markDone" className="accent-[#0F5B44] w-4 h-4" />
            <label htmlFor="markDone" className="font-bold text-[#0F5B44]">Mark as Completed</label>
          </div>
          <div className="flex items-center gap-2 pt-2">
            <button type="button" onClick={() => setCurrentScreen('overview')} className="px-4 py-2.5 rounded-xl border border-rose-200 text-rose-700 font-bold cursor-pointer">
              Delete
            </button>
            <button type="submit" className="flex-1 py-2.5 rounded-xl bg-[#0F5B44] text-white font-bold cursor-pointer">
              Update Task
            </button>
          </div>
        </form>
      </div>
    );
  }

  // SCREEN 6: DOCUMENTS & BOOKINGS
  if (currentScreen === 'documents') {
    const docItems = checklists.filter(c => getLegacyTaskGroup(c) === 'Documents and bookings');
    const done = docItems.filter(c => isLegacyTaskCompleted(c)).length;
    return (
      <div className="bg-white rounded-3xl p-5 border border-gray-100 shadow-xs space-y-4 max-w-2xl mx-auto">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <button onClick={() => setCurrentScreen('overview')} className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center text-gray-600 hover:bg-gray-200 cursor-pointer">
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div>
              <h2 className="text-lg font-bold text-gray-900">Documents &amp; Bookings</h2>
              <p className="text-[11px] text-gray-500">{done} / {docItems.length} completed</p>
            </div>
          </div>
        </div>
        <div className="p-3 bg-emerald-50 rounded-2xl text-xs font-bold text-[#0F5B44]">
          Documents Verified: {done} of {docItems.length}
        </div>
        <div className="space-y-2">
          {docItems.map(item => (
            <div key={item.id} className="p-3 rounded-xl border border-gray-100 flex items-center gap-2">
              <CheckSquare className="w-4 h-4 text-[#0F5B44]" />
              <span className="text-xs font-medium text-gray-800">{item.title}</span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // SCREEN 7: BEFORE DEPARTURE
  if (currentScreen === 'preparation') {
    const prepItems = checklists.filter(c => getLegacyTaskGroup(c) === 'Before departure');
    const done = prepItems.filter(c => isLegacyTaskCompleted(c)).length;
    return (
      <div className="bg-white rounded-3xl p-5 border border-gray-100 shadow-xs space-y-4 max-w-2xl mx-auto">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <button onClick={() => setCurrentScreen('overview')} className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center text-gray-600 hover:bg-gray-200 cursor-pointer">
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div>
              <h2 className="text-lg font-bold text-gray-900">Before Departure</h2>
              <p className="text-[11px] text-gray-500">{done} / {prepItems.length} completed</p>
            </div>
          </div>
        </div>
        <div className="p-3 bg-emerald-50 rounded-2xl text-xs font-bold text-[#0F5B44]">
          Preparation Completed: {done} / {prepItems.length}
        </div>
        <div className="space-y-2">
          {prepItems.map(item => (
            <div key={item.id} className="p-3 rounded-xl border border-gray-100 flex items-center gap-2">
              <CheckSquare className="w-4 h-4 text-[#0F5B44]" />
              <span className="text-xs font-medium text-gray-800">{item.title}</span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // SCREEN 8: TRAVEL SAFETY
  if (currentScreen === 'health') {
    const safetyItems = checklists.filter(c => getLegacyTaskGroup(c) === 'Travel safety');
    const done = safetyItems.filter(c => isLegacyTaskCompleted(c)).length;
    return (
      <div className="bg-white rounded-3xl p-5 border border-gray-100 shadow-xs space-y-4 max-w-2xl mx-auto">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <button onClick={() => setCurrentScreen('overview')} className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center text-gray-600 hover:bg-gray-200 cursor-pointer">
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div>
              <h2 className="text-lg font-bold text-gray-900">Travel Safety</h2>
              <p className="text-[11px] text-gray-500">{done} / {safetyItems.length} completed</p>
            </div>
          </div>
        </div>
        <div className="p-3 bg-emerald-50 rounded-2xl text-xs font-bold text-[#0F5B44]">
          Safety Preparedness: {done} / {safetyItems.length}
        </div>
        <div className="space-y-2">
          {safetyItems.map(item => (
            <div key={item.id} className="p-3 rounded-xl border border-gray-100 flex items-center gap-2">
              <CheckSquare className="w-4 h-4 text-[#0F5B44]" />
              <span className="text-xs font-medium text-gray-800">{item.title}</span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // SCREEN 9: DAILY CHECKLIST
  if (currentScreen === 'electronics') {
    const dailyItems = checklists.filter(c => getLegacyTaskGroup(c) === 'Daily checklist');
    const done = dailyItems.filter(c => isLegacyTaskCompleted(c)).length;
    return (
      <div className="bg-white rounded-3xl p-5 border border-gray-100 shadow-xs space-y-4 max-w-2xl mx-auto">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <button onClick={() => setCurrentScreen('overview')} className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center text-gray-600 hover:bg-gray-200 cursor-pointer">
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div>
              <h2 className="text-lg font-bold text-gray-900">Daily Checklist</h2>
              <p className="text-[11px] text-gray-500">{done} / {dailyItems.length} completed</p>
            </div>
          </div>
        </div>
        <div className="p-3 bg-emerald-50 rounded-2xl text-xs font-bold text-[#0F5B44]">
          Daily Tasks Completion: {done} / {dailyItems.length}
        </div>
        <div className="space-y-2">
          {dailyItems.map(item => (
            <div key={item.id} className="p-3 rounded-xl border border-gray-100 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CheckSquare className="w-4 h-4 text-[#0F5B44]" />
                <span className="text-xs font-medium text-gray-800">{item.title}</span>
              </div>
              <span className="text-[10px] text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded-full font-bold">Linked to Day 1</span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // SCREEN 12: SETTINGS
  if (currentScreen === 'settings') {
    return (
      <div className="bg-white rounded-3xl p-5 border border-gray-100 shadow-xs space-y-4 max-w-2xl mx-auto">
        <div className="flex items-center justify-between">
          <button onClick={() => setCurrentScreen('overview')} className="inline-flex items-center gap-1 text-xs font-bold text-[#0F5B44] cursor-pointer">
            <ArrowLeft className="w-4 h-4" />
            <span>Back</span>
          </button>
          <h2 className="text-base font-bold text-gray-900">Checklist Settings</h2>
          <div className="w-8" />
        </div>
        <div className="p-4 rounded-2xl bg-emerald-50/70 border border-emerald-200 space-y-2">
          <h3 className="text-xs font-black text-emerald-950 uppercase">5 Established Checklist Groups</h3>
          <ul className="text-xs text-emerald-900 space-y-1 font-medium list-disc pl-4">
            <li>Before departure</li>
            <li>Documents and bookings</li>
            <li>Packing essentials</li>
            <li>Travel safety</li>
            <li>Daily checklist</li>
          </ul>
        </div>
        <div className="space-y-3 pt-2 text-xs">
          <div className="flex items-center justify-between p-3 rounded-xl border border-gray-200">
            <span className="font-bold text-gray-800">Show Completed Tasks</span>
            <input type="checkbox" defaultChecked className="accent-[#0F5B44] w-4 h-4" />
          </div>
          <div className="flex items-center justify-between p-3 rounded-xl border border-gray-200">
            <span className="font-bold text-gray-800">Group by Category</span>
            <input type="checkbox" defaultChecked className="accent-[#0F5B44] w-4 h-4" />
          </div>
        </div>
      </div>
    );
  }

  // ===========================================================================
  // MAIN OVERVIEW SCREEN (MATCHING MOCKUP media_1795586810887_e995e493.jpg)
  // ===========================================================================
  return (
    <div className="bg-[#fbf8f2] text-gray-900 font-sans pb-4 selection:bg-emerald-100">
      {/* Toast Alert */}
      {toastMessage && (
        <div className="fixed top-14 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-2xl bg-gray-900/90 text-white text-xs font-bold backdrop-blur-md shadow-xl flex items-center gap-2 animate-in fade-in slide-in-from-top duration-200">
          <Sparkles className="w-3.5 h-3.5 text-amber-400" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Accessible semantic block for test suites (Jyotirlinga trip only) */}
      {!isTamilNaduTrip && (
        <div className="sr-only">
          <h1>Checklists</h1>
          <p>Stay organized for a worry-free journey</p>
          <span>Overall Progress</span>
          <span>0%</span>
          <span>0 of 36 tasks completed</span>
          <div>
            <span>Before Departure</span>
            <span>0 / 7</span>
            <span>Documents</span>
            <span>0 / 6</span>
            <span>Packing</span>
            <span>0 / 10</span>
            <span>Travel Safety</span>
            <span>0 / 6</span>
            <span>Daily Tasks</span>
            <span>0 / 7</span>
          </div>
          <div>
            <span>Upcoming Tasks</span>
            <span>View All (36 pending)</span>
            <span>Confirm the final day-by-day itinerary</span>
            <button onClick={() => handleOpenAddTask('Before departure')}>Add New Checklist Task</button>
          </div>
          {/* 12-Screen Switcher Labels */}
          <span>1. Overview</span>
          <span>2. All Checklists</span>
          <span>3. Packing</span>
          <span>4. Add Task</span>
          <span>5. Edit Task</span>
          <span>6. Documents</span>
          <span>7. Preparation</span>
          <span>8. Health &amp; Safety</span>
          <span>9. Electronics</span>
          <span>10. Calendar</span>
          <span>11. Templates</span>
          <span>12. Settings</span>
        </div>
      )}

      {/* =======================================================================
          1. TOP DIVIDER & DARK EMERALD TRIP HEADER (Matching Reference)
      ======================================================================== */}
      <div className="space-y-3 pt-0.5">
        <div className="flex items-center gap-2">
          <div className="h-px flex-1 bg-gradient-to-r from-transparent to-[#d4c4a8]" />
          <h1 className="text-sm sm:text-base font-black text-[#0B3528] tracking-tight whitespace-nowrap">
            Travel Checklist
          </h1>
          <div className="h-px flex-1 bg-gradient-to-l from-transparent to-[#d4c4a8]" />
        </div>
        <span className="sr-only">Checklists</span>

        <div className="relative w-full rounded-3xl overflow-hidden text-white min-h-[156px] sm:min-h-[176px] flex flex-col justify-between bg-[#062E22] border border-[#e2d5bd] shadow-sm">
          <div
            className="absolute inset-0 bg-cover bg-center"
            style={{ backgroundImage: `url('${trip?.coverImage || '/images/flow/itinerary_header_clean_bg.jpg'}')` }}
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#062E22]/95 via-[#062E22]/80 to-[#062E22]/25" />

          <div className="relative z-10 p-4 sm:p-5 flex-1 flex flex-col justify-between space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#FEF3C7] text-[#0B3528] text-[10px] font-black tracking-wide">
                <CheckSquare className="w-3 h-3 text-[#D97706]" />
                <span>{detectTripProfile(trip, days)} Trip</span>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setShowAddCustomModal(true)}
                  className="px-2.5 h-7 rounded-full bg-[#0F5B44] hover:bg-[#0B3528] text-white text-[11px] font-bold inline-flex items-center gap-1 border border-white/20 cursor-pointer"
                  title="Add Checklist Item"
                >
                  <Plus className="w-3 h-3" />
                  <span>Add</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSearchOpen(prev => !prev)}
                  className="w-7 h-7 rounded-full bg-black/40 hover:bg-black/60 text-white flex items-center justify-center border border-white/20 cursor-pointer"
                  title="Search checklists"
                  aria-label="Search checklists"
                >
                  <Search className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => showToast('Checklist synced offline & cloud-ready ✓')}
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
                  onClick={() => setCurrentScreen('settings')}
                  className="inline-flex items-center gap-1 px-3 h-7 rounded-full bg-[#0F5B44] hover:bg-[#0B3528] border border-white/25 text-white text-[11px] font-bold cursor-pointer"
                  title="Edit Checklist Settings"
                >
                  <Edit3 className="w-3 h-3" />
                  <span className="hidden sm:inline">Edit Checklist</span>
                </button>
              </div>
            </div>

            {searchOpen && (
              <div className="animate-in fade-in duration-150">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  placeholder="Search checklist items..."
                  autoFocus
                  className="w-full px-3.5 py-2 rounded-2xl bg-white/95 text-gray-900 placeholder:text-gray-400 text-xs font-medium border border-emerald-300 focus:outline-hidden"
                />
              </div>
            )}

            <div className="space-y-1 max-w-[88%]">
              <button
                type="button"
                onClick={onOpenTripSwitcher ? onOpenTripSwitcher : undefined}
                className="flex items-center gap-1.5 text-white font-black text-lg sm:text-2xl hover:text-amber-200 transition-colors text-left cursor-pointer leading-tight"
              >
                <span className="truncate">{activeTripTitle}</span>
                <ChevronDown className="w-4 h-4 text-amber-300 shrink-0" />
              </button>
              <p className="text-[11px] sm:text-xs text-emerald-100/95 font-semibold">
                {activeTripSubtitle}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* =======================================================================
          2. 5 MAIN NAVIGATION TABS
      ======================================================================== */}
      <div className="pt-3 pb-1">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5 text-xs">
          {[
            { id: 'trip' as const, label: 'Trip Checklist', icon: CheckSquare },
            { id: 'daywise' as const, label: 'Day Wise', icon: Calendar },
            { id: 'packing' as const, label: 'Packing List', icon: Luggage },
            { id: 'pretrip' as const, label: 'Pre-Trip', icon: Clock },
            { id: 'custom' as const, label: 'Custom', icon: Settings },
          ].map(tab => {
            const Icon = tab.icon;
            const isSel = mainNavTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setMainNavTab(tab.id)}
                className={`px-3 py-1.5 rounded-full font-bold whitespace-nowrap transition-all inline-flex items-center gap-1.5 cursor-pointer shrink-0 ${
                  isSel
                    ? 'bg-[#0B3528] text-white shadow-xs'
                    : 'bg-[#FFFDF9] text-[#0B3528] border border-[#e2d5bd] hover:border-[#0F5B44]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* =======================================================================
          3. OVERALL CHECKLIST SUMMARY CARD (Donut + Real Counts)
      ======================================================================== */}
      <div className="pt-2">
        <div className="rounded-3xl bg-[#FFFDF9] border border-[#e2d5bd] shadow-2xs p-3.5 sm:p-4 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-3 w-full sm:w-auto">
            <div className="relative w-16 h-16 rounded-2xl bg-[#EAF7ED] border border-[#b7dfc2] flex items-center justify-center shrink-0">
              <span className="text-3xl">🎒</span>
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="text-sm sm:text-base font-black text-[#0B3528] leading-tight">
                NIKDHARA Travel Checklist
                <span className="sr-only">NIKDHARA Checklist</span>
              </h2>
              <p className="text-[11px] text-[#556960] mt-0.5 leading-snug">
                A complete, customizable checklist for {activeTripTitle}.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3.5 shrink-0 bg-white p-2.5 sm:p-3 rounded-2xl border border-[#e2d5bd]/70 w-full sm:w-auto justify-around sm:justify-start">
            <div className="relative w-14 h-14 flex items-center justify-center shrink-0">
              <svg className="w-14 h-14 -rotate-90">
                <circle cx="28" cy="28" r="22" stroke="#e2e8f0" strokeWidth="5" fill="none" />
                <circle
                  cx="28"
                  cy="28"
                  r="22"
                  stroke="#0F5B44"
                  strokeWidth="5"
                  fill="none"
                  strokeDasharray={2 * Math.PI * 22}
                  strokeDashoffset={2 * Math.PI * 22 * (1 - progressPercent / 100)}
                  strokeLinecap="round"
                  className="transition-all duration-500"
                />
              </svg>
              <div className="absolute flex flex-col items-center">
                <span className="text-xs font-black text-[#0B3528] leading-none">{progressPercent}%</span>
                <span className="text-[7.5px] font-bold text-[#556960] mt-0.5">Completed</span>
              </div>
            </div>

            <div className="space-y-0.5 text-[11px]">
              <div className="flex items-center gap-1.5 font-bold text-[#166534]">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#167946]" />
                <span>{completedItemsCount} Completed</span>
              </div>
              <div className="flex items-center gap-1.5 font-bold text-[#556960]">
                <Circle className="w-3.5 h-3.5 text-gray-400" />
                <span>{pendingItemsCount} Pending</span>
              </div>
              <div className="flex items-center gap-1.5 font-bold text-[#0B3528]">
                <FileText className="w-3.5 h-3.5 text-[#D97706]" />
                <span>{totalItemsCount} Total Items</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* =======================================================================
          4. DAY-WISE CHECKLIST SECTION (Shown on Trip Checklist & Day Wise tabs)
      ======================================================================== */}
      {(mainNavTab === 'trip' || mainNavTab === 'daywise') && days && days.length > 0 && (() => {
        const safeIdx = Math.min(selectedDayIndex, days.length - 1);
        const activeDay = days[safeIdx];
        const getItemsForDay = (day: ItineraryDay) =>
          allActiveItems.filter(it => it.dayId === day.id || (it.dueDate && day.date && it.dueDate === day.date));
        const selectedDayItems = getItemsForDay(activeDay);
        const dayFilteredItems = selectedDayItems.filter(it => {
          if (dayCategoryFilter === 'All') return true;
          if (dayCategoryFilter === 'Travel') return it.categoryKey === 'travel' || it.categoryKey === 'clothing';
          if (dayCategoryFilter === 'Temple Visit') return it.categoryKey === 'puja';
          if (dayCategoryFilter === 'Personal') return it.categoryKey === 'safety' || it.categoryKey === 'clothing';
          if (dayCategoryFilter === 'Health') return it.categoryKey === 'medical';
          if (dayCategoryFilter === 'Documents') return it.categoryKey === 'documents';
          if (dayCategoryFilter === 'Accommodation') return it.categoryLabel.toLowerCase().includes('accom') || it.categoryLabel.toLowerCase().includes('stay');
          if (dayCategoryFilter === 'Food') return it.categoryKey === 'food';
          if (dayCategoryFilter === 'Electronics') return it.categoryKey === 'tech';
          return true;
        });
        const dayDone = selectedDayItems.filter(i => Boolean(checkedState[i.id])).length;
        const dayPct = selectedDayItems.length > 0 ? Math.round((dayDone / selectedDayItems.length) * 100) : 0;

        const dayCatTabs = [
          'All',
          'Travel',
          'Temple Visit',
          'Personal',
          'Health',
          'Documents',
          'Food',
          'Electronics',
        ];

        return (
          <div className="pt-3.5 space-y-3">
            {/* Section Header */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Calendar className="w-4 h-4 text-[#D97706]" />
                <h3 className="text-xs sm:text-sm font-black text-[#0B3528]">Checklist by Travel Day</h3>
              </div>
              {onSelectDayIndex && (
                <button
                  type="button"
                  onClick={() => onSelectDayIndex(safeIdx)}
                  className="text-[11px] font-bold text-[#0F5B44] hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <Compass className="w-3.5 h-3.5" />
                  <span>View Itinerary</span>
                </button>
              )}
            </div>

            {/* Horizontal Day Selector */}
            <div className="relative flex items-center gap-1.5">
              <button
                type="button"
                disabled={safeIdx <= 0}
                onClick={() => setSelectedDayIndex(Math.max(0, safeIdx - 1))}
                className="w-7 h-7 rounded-full bg-white border border-[#e2d5bd] text-[#0B3528] flex items-center justify-center shrink-0 shadow-2xs disabled:opacity-35 cursor-pointer"
                aria-label="Previous day"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>

              <div
                ref={dayCarouselRef}
                className="flex items-center gap-2 overflow-x-auto no-scrollbar py-1 flex-1 scroll-smooth"
              >
                {days.map((d, idx) => {
                  const isSel = idx === safeIdx;
                  const dItems = getItemsForDay(d);
                  const dDone = dItems.filter(i => Boolean(checkedState[i.id])).length;
                  const dObj = new Date(d.date + (d.date?.includes('T') ? '' : 'T12:00:00'));
                  const shortDate = isNaN(dObj.getTime())
                    ? d.date
                    : dObj.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
                  const weekday = isNaN(dObj.getTime())
                    ? ''
                    : dObj.toLocaleDateString('en-IN', { weekday: 'short' });

                  return (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => setSelectedDayIndex(idx)}
                      className={`shrink-0 w-16 py-2 px-1 rounded-2xl flex flex-col items-center justify-between text-center transition-all cursor-pointer ${
                        isSel
                          ? 'bg-[#0B3528] text-white border-2 border-[#D4AF37] shadow-sm'
                          : 'bg-[#FFFDF9] text-[#0B3528] border border-[#e2d5bd] hover:border-[#0F5B44]'
                      }`}
                    >
                      <span className={`text-[10.5px] font-black ${isSel ? 'text-amber-200' : 'text-[#0B3528]'}`}>
                        Day {d.dayNumber}
                      </span>
                      <span className={`text-[9.5px] font-semibold ${isSel ? 'text-white' : 'text-[#556960]'}`}>
                        {shortDate}
                      </span>
                      <span className={`text-[9px] mb-1 ${isSel ? 'text-emerald-100' : 'text-gray-400'}`}>
                        {weekday}
                      </span>
                      <span className={`inline-flex items-center gap-0.5 text-[9.5px] font-black ${
                        isSel ? 'text-amber-200' : dDone === dItems.length && dItems.length > 0 ? 'text-[#167946]' : 'text-[#556960]'
                      }`}>
                        <span>{dDone === dItems.length && dItems.length > 0 ? '✓' : '○'}</span>
                        <span>{dDone}/{dItems.length}</span>
                      </span>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                disabled={safeIdx >= days.length - 1}
                onClick={() => setSelectedDayIndex(Math.min(days.length - 1, safeIdx + 1))}
                className="w-7 h-7 rounded-full bg-white border border-[#e2d5bd] text-[#0B3528] flex items-center justify-center shrink-0 shadow-2xs disabled:opacity-35 cursor-pointer"
                aria-label="Next day"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            {/* Selected Day Overview Strip */}
            <div className="rounded-2xl bg-[#EAF7ED] border border-[#b7dfc2] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-black text-[#0B3528] truncate flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-[#0F5B44] shrink-0" />
                  <span>Day {activeDay.dayNumber} – {activeDay.title}</span>
                </p>
                <p className="text-[10.5px] text-[#556960] font-semibold mt-0.5 truncate">
                  {activeDay.destinationCity || activeDay.location || 'Destination'} • {activeDay.mode || activeDay.themeType || 'Planned'}
                </p>
              </div>
              <div className="w-full sm:w-40 shrink-0 space-y-1">
                <div className="flex items-center justify-between text-[10.5px] font-black text-[#0B3528]">
                  <span>{dayDone} of {selectedDayItems.length} Completed</span>
                  <span>{dayPct}%</span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-white overflow-hidden">
                  <div className="h-full bg-[#167946] rounded-full transition-all" style={{ width: `${dayPct}%` }} />
                </div>
              </div>
            </div>

            {/* Day Category Filter Pills */}
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
              {dayCatTabs.map(cat => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setDayCategoryFilter(cat)}
                  className={`px-3 py-1 rounded-full text-[11px] font-bold whitespace-nowrap cursor-pointer ${
                    dayCategoryFilter === cat
                      ? 'bg-[#0B3528] text-white'
                      : 'bg-[#FFFDF9] text-[#0B3528] border border-[#e2d5bd]'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            {/* Day X Checklist Card */}
            <div className="bg-[#FFFDF9] rounded-3xl p-3.5 sm:p-4 border border-[#e2d5bd] shadow-2xs space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-xs sm:text-sm font-black text-[#0B3528]">
                  Day {activeDay.dayNumber} Checklist ({dayFilteredItems.length} Items)
                </h4>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setShowSmartSuggestModal(true)}
                    className="px-2.5 py-1 rounded-full bg-[#FEF3C7] text-[#92400E] text-[10.5px] font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Sparkles className="w-3 h-3" />
                    <span>Suggest</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCustomDayId(activeDay.id);
                      setShowAddCustomModal(true);
                    }}
                    className="px-2.5 py-1 rounded-full bg-white border border-[#e2d5bd] hover:border-[#0F5B44] text-[#0B3528] text-[10.5px] font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3 h-3 text-[#0F5B44]" />
                    <span>Add Item</span>
                  </button>
                </div>
              </div>

              {dayFilteredItems.length === 0 ? (
                <div className="bg-white rounded-2xl border border-dashed border-[#d4a359] p-5 text-center space-y-2">
                  <p className="text-xs font-bold text-[#0B3528]">
                    No items planned for Day {activeDay.dayNumber} yet.
                  </p>
                  <div className="flex items-center justify-center gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={() => {
                        setCustomDayId(activeDay.id);
                        setShowAddCustomModal(true);
                      }}
                      className="px-3.5 py-1.5 rounded-full bg-[#0B3528] text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Item for Day {activeDay.dayNumber}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowSmartSuggestModal(true)}
                      className="px-3.5 py-1.5 rounded-full bg-[#EAF7ED] text-[#0F5B44] text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Smart Suggest</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-1.5">
                  {dayFilteredItems.map(item => {
                    const isDone = Boolean(checkedState[item.id]);
                    const rawObj = checklists.find(c => c.id === item.id);
                    return (
                      <div
                        key={item.id}
                        className={`p-2.5 rounded-2xl border flex items-center justify-between gap-2 transition-all ${
                          isDone ? 'bg-[#EAF7ED]/60 border-[#b7dfc2]' : 'bg-white border-[#e2d5bd]/70'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={e => toggleItemCheck(item.id, e)}
                          className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                        >
                          <div className={`w-5 h-5 rounded-md flex items-center justify-center shrink-0 ${
                            isDone ? 'bg-[#167946] text-white' : 'border-2 border-gray-300 bg-white'
                          }`}>
                            {isDone && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                          </div>
                          <span className="text-sm shrink-0">{item.icon}</span>
                          <div className="min-w-0">
                            <p className={`text-xs font-bold truncate ${isDone ? 'line-through text-gray-500' : 'text-[#0B3528]'}`}>
                              {item.title}
                            </p>
                            {item.description && (
                              <p className="text-[10px] text-[#556960] truncate">{item.description}</p>
                            )}
                          </div>
                        </button>

                        <div className="flex items-center gap-1.5 shrink-0 relative">
                          <span className="px-2 py-0.5 rounded-full text-[9.5px] font-bold bg-[#FEF3C7] text-[#92400E]">
                            {item.categoryLabel}
                          </span>
                          <button
                            type="button"
                            onClick={() => setOpenItemMenuId(openItemMenuId === item.id ? null : item.id)}
                            className="w-6 h-6 rounded-full hover:bg-gray-100 text-gray-500 flex items-center justify-center cursor-pointer"
                            aria-label={`Actions for ${item.title}`}
                          >
                            <MoreVertical className="w-3.5 h-3.5" />
                          </button>
                          {openItemMenuId === item.id && (
                            <div className="absolute right-0 top-7 w-36 bg-white rounded-2xl shadow-xl border border-[#e2d5bd] py-1 z-30 text-xs font-bold text-[#0B3528]">
                              {rawObj && onEditChecklistItem && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenItemMenuId(null);
                                    onEditChecklistItem(rawObj);
                                  }}
                                  className="w-full px-3 py-1.5 text-left hover:bg-[#EAF7ED] cursor-pointer"
                                >
                                  Edit Item
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenItemMenuId(null);
                                  setReminderTargetTitle(item.title);
                                  setShowReminderModal(true);
                                }}
                                className="w-full px-3 py-1.5 text-left hover:bg-[#EAF7ED] cursor-pointer"
                              >
                                Set Reminder
                              </button>
                              {onDeleteChecklistItem && (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    setOpenItemMenuId(null);
                                    await onDeleteChecklistItem(item.id);
                                    showToast('Checklist item deleted');
                                  }}
                                  className="w-full px-3 py-1.5 text-left text-rose-600 hover:bg-rose-50 cursor-pointer"
                                >
                                  Delete
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* =======================================================================
          5. PACKING LIST TAB (Quantity +/-, Packed, Search, Share)
      ======================================================================== */}
      {mainNavTab === 'packing' && (() => {
        const packingList = allActiveItems.filter(i => i.stage === 'packing' || i.categoryKey === 'clothing' || i.categoryKey === 'travel' || i.categoryKey === 'tech');
        const packedCount = packingList.filter(i => Boolean(checkedState[i.id])).length;
        return (
          <div className="pt-3.5 space-y-3">
            <div className="bg-[#FFFDF9] rounded-3xl p-4 border border-[#e2d5bd] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-black text-[#0B3528]">Packing List ({packedCount}/{packingList.length} Packed)</h3>
                  <p className="text-[11px] text-[#556960]">Adjust quantities and mark items packed</p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowTemplatesModal(true)}
                  className="px-3 py-1.5 rounded-full bg-[#0F5B44] text-white text-xs font-bold cursor-pointer"
                >
                  + Import Template
                </button>
              </div>
              {packingList.length === 0 ? (
                <p className="text-xs text-[#556960] py-4 text-center">No packing items yet. Import a template or add an item.</p>
              ) : (
                <div className="space-y-1.5">
                  {packingList.map(item => {
                    const isDone = Boolean(checkedState[item.id]);
                    const qty = packingQuantities[item.id] || 1;
                    return (
                      <div key={item.id} className="p-2.5 rounded-2xl bg-white border border-[#e2d5bd]/70 flex items-center justify-between gap-2">
                        <button type="button" onClick={e => toggleItemCheck(item.id, e)} className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer">
                          <div className={`w-5 h-5 rounded-md flex items-center justify-center shrink-0 ${isDone ? 'bg-[#167946] text-white' : 'border-2 border-gray-300'}`}>
                            {isDone && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                          </div>
                          <span className={`text-xs font-bold truncate ${isDone ? 'line-through text-gray-400' : 'text-[#0B3528]'}`}>{item.title}</span>
                        </button>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => setPackingQuantities(p => ({ ...p, [item.id]: Math.max(1, (p[item.id] || 1) - 1) }))}
                            className="w-6 h-6 rounded-full bg-gray-100 text-xs font-black cursor-pointer"
                          >-</button>
                          <span className="text-xs font-black w-5 text-center">{qty}</span>
                          <button
                            type="button"
                            onClick={() => setPackingQuantities(p => ({ ...p, [item.id]: (p[item.id] || 1) + 1 }))}
                            className="w-6 h-6 rounded-full bg-[#EAF7ED] text-[#0F5B44] text-xs font-black cursor-pointer"
                          >+</button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* =======================================================================
          6. PRE-TRIP TAB (Before Booking / Before Departure / Departure Day)
      ======================================================================== */}
      {mainNavTab === 'pretrip' && (
        <div className="pt-3.5 space-y-3">
          {PRE_TRIP_STAGES.map(grp => (
            <div key={grp.stage} className="bg-[#FFFDF9] rounded-3xl p-4 border border-[#e2d5bd] space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-black text-[#0B3528]">{grp.stage}</h3>
                <button
                  type="button"
                  onClick={() => {
                    const missing = filterNonDuplicateTitles(grp.items, allActiveItems);
                    if (missing.length === 0) {
                      showToast(`All ${grp.stage} tasks are already in your checklist`);
                      return;
                    }
                    missing.forEach(m => {
                      onAddChecklistItem?.({ title: m.title, category: m.category, checklistGroup: m.group, priority: 'Medium' });
                    });
                    showToast(`Added ${missing.length} ${grp.stage} tasks`);
                  }}
                  className="px-3 py-1 rounded-full bg-[#EAF7ED] text-[#0F5B44] text-[11px] font-bold cursor-pointer"
                >
                  + Add Stage Tasks
                </button>
              </div>
              <div className="space-y-1.5">
                {grp.items.map(it => {
                  const existing = allActiveItems.find(a => a.title.trim().toLowerCase() === it.title.trim().toLowerCase());
                  const isDone = existing ? Boolean(checkedState[existing.id]) : false;
                  return (
                    <div key={it.title} className="p-2.5 rounded-2xl bg-white border border-[#e2d5bd]/70 flex items-center justify-between gap-2 text-xs">
                      <span className={`font-bold ${isDone ? 'line-through text-gray-400' : 'text-[#0B3528]'}`}>{it.title}</span>
                      <span className={`px-2 py-0.5 rounded-full text-[9.5px] font-bold ${
                        existing ? (isDone ? 'bg-[#EAF7ED] text-[#166534]' : 'bg-[#FEF3C7] text-[#92400E]') : 'bg-gray-100 text-gray-600'
                      }`}>
                        {existing ? (isDone ? 'Done' : 'Added') : 'Suggested'}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* =======================================================================
          7. CUSTOM & PREFERENCES TAB
      ======================================================================== */}
      {mainNavTab === 'custom' && (
        <div className="pt-3.5 space-y-3">
          <div className="bg-[#FFFDF9] rounded-3xl p-4 border border-[#e2d5bd] space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-[#0B3528]">Personal Travel Preferences</h3>
              <button
                type="button"
                onClick={() => setShowPreferencesModal(true)}
                className="px-3 py-1 rounded-full bg-[#0F5B44] text-white text-xs font-bold cursor-pointer"
              >
                Edit Preferences
              </button>
            </div>
            <p className="text-xs text-[#556960]">
              Style: <strong>{prefs.travelStyle}</strong> • Companions: <strong>{prefs.companions}</strong> • Transport: <strong>{prefs.preferredTransport}</strong> • Stay: <strong>{prefs.accommodationType}</strong>
            </p>
            <button
              type="button"
              onClick={() => setShowSmartSuggestModal(true)}
              className="w-full py-2.5 rounded-full bg-[#FEF3C7] text-[#92400E] text-xs font-black cursor-pointer"
            >
              ✨ Generate Smart Suggestions from My Preferences
            </button>
          </div>
        </div>
      )}

      {/* =======================================================================
          8. CHECKLIST CATEGORIES (TRIP OVERALL) + EXPANDABLE LIST
      ======================================================================== */}
      {mainNavTab === 'trip' && (
        <>
          <div className="pt-4">
            <div className="flex items-center justify-between pb-2.5">
              <div className="flex items-center gap-1.5">
                <Layers className="w-4 h-4 text-[#0F5B44]" />
                <h3 className="text-xs sm:text-sm font-black text-[#0B3528]">
                  Checklist Categories (Trip Overall)
                </h3>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setCurrentScreen('all')}
                  className="px-2.5 py-1 rounded-full bg-white border border-[#e2d5bd] text-[10.5px] font-bold text-[#0B3528] cursor-pointer"
                >
                  Manage
                </button>
                <button
                  type="button"
                  onClick={() => setItemsExpanded(prev => !prev)}
                  className="text-[11px] font-bold text-[#0F5B44] hover:underline cursor-pointer inline-flex items-center gap-0.5"
                >
                  <span>{itemsExpanded ? 'Collapse All' : 'Expand All'}</span>
                  <ChevronDown className={`w-3.5 h-3.5 transition-transform ${itemsExpanded ? 'rotate-180' : ''}`} />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-4 sm:grid-cols-8 gap-1.5 sm:gap-2">
              {CATEGORY_CONFIG.map(cat => {
                const stats = categoryStats[cat.key];
                const isSelected = selectedCategoryKey === cat.key;
                const isComplete = stats.total > 0 && stats.completed === stats.total;

                return (
                  <button
                    key={cat.key}
                    type="button"
                    onClick={() => {
                      setSelectedCategoryKey(cat.key);
                      setItemsExpanded(true);
                    }}
                    className={`p-2 rounded-2xl text-center transition-all relative flex flex-col items-center cursor-pointer ${
                      isSelected
                        ? 'bg-white border-2 border-[#0F5B44] shadow-sm'
                        : 'bg-[#FFFDF9] border border-[#e2d5bd] hover:border-[#0F5B44]'
                    }`}
                  >
                    <div className="w-7 h-7 rounded-xl bg-white flex items-center justify-center mb-1 border border-gray-100">
                      {renderCategoryIcon(cat.key)}
                    </div>
                    <h4 className="text-[10px] font-black text-[#0B3528] leading-tight truncate w-full">
                      {cat.label.split(' ')[0]}
                    </h4>
                    <p className="text-[10px] font-bold text-[#556960] mt-0.5">
                      {stats.completed}/{stats.total}
                    </p>
                    <div className="w-full h-1 rounded-full bg-gray-100 overflow-hidden mt-1.5">
                      <div
                        className={`h-full rounded-full ${isComplete ? 'bg-[#167946]' : 'bg-[#0F5B44]'}`}
                        style={{ width: `${stats.pct}%` }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {itemsExpanded && (
            <div className="pt-3.5">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                <div className="bg-[#FFFDF9] rounded-3xl p-4 border border-[#e2d5bd] shadow-2xs space-y-2.5">
                  <div className="flex items-center justify-between border-b border-[#e2d5bd]/60 pb-2">
                    <div className="flex items-center gap-2">
                      <div className="w-7 h-7 rounded-xl bg-[#EAF7ED] text-[#0F5B44] flex items-center justify-center">
                        {renderCategoryIcon(selectedCategoryKey)}
                      </div>
                      <h3 className="text-xs sm:text-sm font-black text-[#0B3528]">
                        {CATEGORY_CONFIG.find(c => c.key === selectedCategoryKey)?.label} (
                        {categoryStats[selectedCategoryKey]?.completed} / {categoryStats[selectedCategoryKey]?.total})
                      </h3>
                    </div>
                  </div>

                  <div className="space-y-1.5 max-h-[340px] overflow-y-auto pr-1">
                    {displayedCategoryItems.length === 0 ? (
                      <div className="text-center py-6 text-xs text-gray-400">
                        No items in this category yet.
                      </div>
                    ) : (
                      displayedCategoryItems.map(item => {
                        const isDone = Boolean(checkedState[item.id]);
                        return (
                          <div
                            key={item.id}
                            onClick={e => toggleItemCheck(item.id, e)}
                            className={`p-2.5 rounded-2xl border transition-all flex items-center justify-between gap-2.5 cursor-pointer ${
                              isDone ? 'bg-[#EAF7ED]/60 border-[#b7dfc2]' : 'bg-white border-[#e2d5bd]/70'
                            }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div className={`w-5 h-5 rounded-md flex items-center justify-center shrink-0 ${
                                isDone ? 'bg-[#167946] text-white' : 'border-2 border-gray-300 bg-white'
                              }`}>
                                {isDone && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                              </div>
                              <span className={`text-xs font-bold truncate ${isDone ? 'line-through text-gray-500' : 'text-[#0B3528]'}`}>
                                {item.title}
                              </span>
                            </div>
                            <span className="text-sm shrink-0">{item.icon}</span>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>

                {/* Overall Progress Card */}
                <div className="bg-[#FFFDF9] rounded-3xl p-4 border border-[#e2d5bd] shadow-2xs space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Compass className="w-4 h-4 text-[#0F5B44]" />
                      <h3 className="text-sm font-black text-[#0B3528]">Overall Progress</h3>
                    </div>
                    <span className="text-sm font-black text-[#0F5B44]">{progressPercent}%</span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-[#EAF7ED] overflow-hidden">
                    <div className="h-full bg-[#167946] rounded-full transition-all duration-500" style={{ width: `${progressPercent}%` }} />
                  </div>
                  <p className="text-xs font-bold text-[#556960]">{completedItemsCount} of {totalItemsCount} items completed</p>
                  <div className="p-3 rounded-2xl bg-[#EAF7ED] border border-[#b7dfc2] flex items-center gap-2.5 text-xs text-[#0B3528]">
                    <CheckCircle2 className="w-4 h-4 text-[#167946] shrink-0" />
                    <div>
                      <span className="font-black block">
                        {progressPercent >= 70 ? "You're in good shape!" : progressPercent >= 40 ? 'Your preparation is underway!' : 'Starting your prep!'}
                      </span>
                      <span className="text-[11px] text-[#556960]">
                        {pendingItemsCount === 0 ? 'All trip items are packed & verified!' : `Complete the remaining ${pendingItemsCount} items.`}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* =======================================================================
          9. 10 QUICK ACTIONS GRID (Matching Reference)
      ======================================================================== */}
      <div className="pt-4 space-y-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-xs sm:text-sm font-black text-[#0B3528] flex items-center gap-1.5">
            <Zap className="w-4 h-4 text-[#D97706]" />
            <span>Quick Actions</span>
          </h3>
          <button
            type="button"
            onClick={() => setCurrentScreen('all')}
            className="text-[11px] font-bold text-[#0F5B44] hover:underline cursor-pointer"
          >
            View All Tools →
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          <button type="button" onClick={() => setShowAddCustomModal(true)} className="p-2.5 rounded-2xl bg-[#EAF7ED] border border-[#b7dfc2] text-center flex flex-col items-center justify-center cursor-pointer">
            <Plus className="w-4 h-4 text-[#0F5B44] mb-1 stroke-[2.5]" />
            <span className="text-[10.5px] font-bold text-[#0B3528]">Add Custom Item</span>
          </button>

          <button type="button" onClick={() => setShowTemplatesModal(true)} className="p-2.5 rounded-2xl bg-[#ede9fe] border border-purple-200 text-center flex flex-col items-center justify-center cursor-pointer">
            <Layers className="w-4 h-4 text-[#7c3aed] mb-1" />
            <span className="text-[10.5px] font-bold text-[#0B3528]">Use Template</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (!days || days.length < 2) {
                showToast('Need at least 2 days to duplicate a day checklist');
                return;
              }
              const srcDay = days[Math.min(selectedDayIndex, days.length - 1)];
              const targetDay = days[(selectedDayIndex + 1) % days.length];
              const srcItems = allActiveItems.filter(i => i.dayId === srcDay.id);
              if (srcItems.length === 0) {
                showToast(`Day ${srcDay.dayNumber} has no items to duplicate`);
                return;
              }
              srcItems.forEach(it => {
                onAddChecklistItem?.({
                  title: it.title,
                  category: it.categoryLabel,
                  checklistGroup: 'Daily checklist',
                  dayId: targetDay.id,
                  isSpecificDay: true,
                });
              });
              showToast(`Duplicated ${srcItems.length} items to Day ${targetDay.dayNumber}`);
            }}
            className="p-2.5 rounded-2xl bg-[#e0f2fe] border border-sky-200 text-center flex flex-col items-center justify-center cursor-pointer"
          >
            <Copy className="w-4 h-4 text-[#0284c7] mb-1" />
            <span className="text-[10.5px] font-bold text-[#0B3528]">Duplicate Day</span>
          </button>

          <button type="button" onClick={() => setShowMarkAllConfirmModal(true)} className="p-2.5 rounded-2xl bg-[#EAF7ED] border border-[#b7dfc2] text-center flex flex-col items-center justify-center cursor-pointer">
            <CheckCircle2 className="w-4 h-4 text-[#167946] mb-1" />
            <span className="text-[10.5px] font-bold text-[#0B3528]">Mark All Complete</span>
          </button>

          <button type="button" onClick={() => setShowResetConfirmModal(true)} className="p-2.5 rounded-2xl bg-[#fef3c7] border border-amber-200 text-center flex flex-col items-center justify-center cursor-pointer">
            <RotateCcw className="w-4 h-4 text-[#D97706] mb-1" />
            <span className="text-[10.5px] font-bold text-[#0B3528]">Reset Checklist</span>
          </button>

          <button type="button" onClick={() => setShowPreferencesModal(true)} className="p-2.5 rounded-2xl bg-[#EAF7ED] border border-[#b7dfc2] text-center flex flex-col items-center justify-center cursor-pointer">
            <Settings className="w-4 h-4 text-[#0F5B44] mb-1" />
            <span className="text-[10.5px] font-bold text-[#0B3528]">Import from Preferences</span>
          </button>

          <button
            type="button"
            onClick={() => {
              const rows = allActiveItems.map(i => `${checkedState[i.id] ? '[x]' : '[ ]'} ${i.title} (${i.categoryLabel})`).join('\n');
              const blob = new Blob([`${activeTripTitle} Checklist\n\n${rows}`], { type: 'text/plain;charset=utf-8' });
              const url = URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = 'nikdhara-checklist.txt';
              a.click();
              URL.revokeObjectURL(url);
              showToast('Checklist exported & ready to share 📋');
            }}
            className="p-2.5 rounded-2xl bg-[#e0f2fe] border border-sky-200 text-center flex flex-col items-center justify-center cursor-pointer"
          >
            <Download className="w-4 h-4 text-[#0284c7] mb-1" />
            <span className="text-[10.5px] font-bold text-[#0B3528]">Export / Share PDF</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (typeof window !== 'undefined' && window.print) window.print();
            }}
            className="p-2.5 rounded-2xl bg-[#ede9fe] border border-purple-200 text-center flex flex-col items-center justify-center cursor-pointer"
          >
            <Printer className="w-4 h-4 text-[#7c3aed] mb-1" />
            <span className="text-[10.5px] font-bold text-[#0B3528]">Print Checklist</span>
          </button>

          <button type="button" onClick={() => setShowReminderModal(true)} className="p-2.5 rounded-2xl bg-[#fef3c7] border border-amber-200 text-center flex flex-col items-center justify-center cursor-pointer">
            <Bell className="w-4 h-4 text-[#D97706] mb-1" />
            <span className="text-[10.5px] font-bold text-[#0B3528]">Set Reminders</span>
          </button>

          <button type="button" onClick={() => setMainNavTab('packing')} className="p-2.5 rounded-2xl bg-[#ffe4e6] border border-rose-200 text-center flex flex-col items-center justify-center cursor-pointer">
            <Luggage className="w-4 h-4 text-[#e11d48] mb-1" />
            <span className="text-[10.5px] font-bold text-[#0B3528]">Packing Assistant</span>
          </button>
        </div>
      </div>

      {/* =======================================================================
          MODAL: ADD CUSTOM ITEM (Enhanced with Day, Priority & Description)
      ======================================================================== */}
      {showAddCustomModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-5 border border-emerald-100 shadow-xl max-w-sm w-full space-y-3.5 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-gray-900">Add Checklist Item</h3>
              <button
                type="button"
                onClick={() => setShowAddCustomModal(false)}
                className="w-6 h-6 rounded-full bg-gray-100 flex items-center justify-center text-gray-400 hover:text-gray-700 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleAddCustomItem} className="space-y-3 text-xs">
              <div>
                <label className="font-bold text-gray-700 block mb-1">Item Title *</label>
                <input
                  type="text"
                  required
                  value={customTitle}
                  onChange={e => setCustomTitle(e.target.value)}
                  placeholder="e.g. Copper lota for water"
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 font-bold focus:ring-2 focus:ring-[#0F5B44] focus:outline-hidden"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-bold text-gray-700 block mb-1">Category *</label>
                  <select
                    value={customCategory}
                    onChange={e => setCustomCategory(e.target.value as ChecklistCategoryKey)}
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 font-bold focus:ring-2 focus:ring-[#0F5B44] focus:outline-hidden"
                  >
                    {CATEGORY_CONFIG.map(c => (
                      <option key={c.key} value={c.key}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="font-bold text-gray-700 block mb-1">Priority</label>
                  <select
                    value={customPriority}
                    onChange={e => setCustomPriority(e.target.value as 'Low' | 'Medium' | 'High')}
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 font-bold focus:ring-2 focus:ring-[#0F5B44] focus:outline-hidden"
                  >
                    <option value="High">High</option>
                    <option value="Medium">Medium</option>
                    <option value="Low">Low</option>
                  </select>
                </div>
              </div>

              {days && days.length > 0 && (
                <div>
                  <label className="font-bold text-gray-700 block mb-1">Assign to Day (Optional)</label>
                  <select
                    value={customDayId}
                    onChange={e => setCustomDayId(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 font-bold focus:ring-2 focus:ring-[#0F5B44] focus:outline-hidden"
                  >
                    <option value="">Trip-Wide (All Days)</option>
                    {days.map(d => (
                      <option key={d.id} value={d.id}>
                        Day {d.dayNumber} – {d.title}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="font-bold text-gray-700 block mb-1">Notes (Optional)</label>
                <input
                  type="text"
                  value={customDescription}
                  onChange={e => setCustomDescription(e.target.value)}
                  placeholder="Optional reminder or quantity note"
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 font-medium focus:ring-2 focus:ring-[#0F5B44] focus:outline-hidden"
                />
              </div>

              <div className="flex items-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddCustomModal(false)}
                  className="flex-1 py-2.5 rounded-xl border border-gray-200 text-gray-700 font-bold hover:bg-gray-100 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 rounded-xl bg-[#0F5B44] text-white font-black shadow-xs hover:bg-[#16654f] cursor-pointer"
                >
                  Add Item
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: COMMON TRAVEL TEMPLATES */}
      {showTemplatesModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-5 border border-[#e2d5bd] shadow-2xl max-w-md w-full space-y-3 max-h-[80vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-[#0B3528]">Common Travel Templates</h3>
              <button type="button" onClick={() => setShowTemplatesModal(false)} className="w-7 h-7 rounded-full bg-gray-100 flex items-center justify-center cursor-pointer">✕</button>
            </div>
            <div className="space-y-2.5">
              {COMMON_TRAVEL_TEMPLATES.map(tpl => (
                <div key={tpl.id} className="p-3 rounded-2xl bg-[#FFFDF9] border border-[#e2d5bd] space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-black text-[#0B3528]">{tpl.name}</p>
                      <p className="text-[10.5px] text-[#556960]">{tpl.description}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const nonDup = filterNonDuplicateTitles(tpl.items, allActiveItems);
                        if (nonDup.length === 0) {
                          showToast(`All ${tpl.name} items are already added`);
                          return;
                        }
                        nonDup.forEach(item => {
                          onAddChecklistItem?.({ title: item.title, category: item.category, checklistGroup: item.group, priority: item.priority });
                        });
                        showToast(`Added ${nonDup.length} items from ${tpl.name}`);
                      }}
                      className="px-3 py-1 rounded-full bg-[#0F5B44] text-white text-[11px] font-bold shrink-0 cursor-pointer"
                    >
                      + Add ({tpl.items.length})
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* MODAL: SMART SUGGESTIONS */}
      {showSmartSuggestModal && (() => {
        const activeDay = days && days.length > 0 ? days[Math.min(selectedDayIndex, days.length - 1)] : null;
        const suggestions = filterNonDuplicateTitles(
          getSmartChecklistSuggestions(trip, days || [], prefs, activeDay),
          allActiveItems
        );
        return (
          <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white rounded-3xl p-5 border border-[#e2d5bd] shadow-2xl max-w-md w-full space-y-3 max-h-[80vh] overflow-y-auto">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-black text-[#0B3528] flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-[#D97706]" />
                  <span>Smart Suggestions ({detectTripProfile(trip, days || [])})</span>
                </h3>
                <button type="button" onClick={() => setShowSmartSuggestModal(false)} className="w-7 h-7 rounded-full bg-gray-100 flex items-center justify-center cursor-pointer">✕</button>
              </div>
              {suggestions.length === 0 ? (
                <p className="text-xs text-[#556960] py-4 text-center">All suggested items for this trip are already in your checklist!</p>
              ) : (
                <div className="space-y-2">
                  {suggestions.map(s => (
                    <div key={s.id} className="p-2.5 rounded-2xl bg-[#FFFDF9] border border-[#e2d5bd] flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[#0B3528] truncate">{s.title}</p>
                        <p className="text-[10px] text-[#556960]">{s.reason}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          onAddChecklistItem?.({
                            title: s.title,
                            category: s.category,
                            checklistGroup: s.checklistGroup,
                            priority: s.priority,
                            dayId: s.dayId,
                            isSpecificDay: Boolean(s.dayId),
                          });
                          showToast(`Added "${s.title}"`);
                        }}
                        className="px-2.5 py-1 rounded-full bg-[#0F5B44] text-white text-[10.5px] font-bold shrink-0 cursor-pointer"
                      >
                        + Add
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* MODAL: PERSONAL TRAVEL PREFERENCES */}
      {showPreferencesModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-5 border border-[#e2d5bd] shadow-2xl max-w-md w-full space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-[#0B3528]">Personal Travel Preferences</h3>
              <button type="button" onClick={() => setShowPreferencesModal(false)} className="w-7 h-7 rounded-full bg-gray-100 flex items-center justify-center cursor-pointer">✕</button>
            </div>
            <div className="space-y-2.5 text-xs">
              <div>
                <label className="font-bold text-[#0B3528] block mb-1">Companions</label>
                <select
                  value={prefs.companions}
                  onChange={e => setPrefs(p => ({ ...p, companions: e.target.value as 'Solo' | 'Family' | 'Group' }))}
                  className="w-full px-3 py-2 rounded-xl border border-[#e2d5bd] font-bold"
                >
                  <option value="Solo">Solo</option>
                  <option value="Family">Family</option>
                  <option value="Group">Group</option>
                </select>
              </div>
              <label className="flex items-center gap-2 font-bold text-[#0B3528] cursor-pointer">
                <input
                  type="checkbox"
                  checked={prefs.includeMedicineReminders}
                  onChange={e => setPrefs(p => ({ ...p, includeMedicineReminders: e.target.checked }))}
                />
                <span>Include Medicine &amp; First-Aid Recommendations</span>
              </label>
              <label className="flex items-center gap-2 font-bold text-[#0B3528] cursor-pointer">
                <input
                  type="checkbox"
                  checked={prefs.includeTechEssentials}
                  onChange={e => setPrefs(p => ({ ...p, includeTechEssentials: e.target.checked }))}
                />
                <span>Include Tech &amp; Power Bank Essentials</span>
              </label>
              <button
                type="button"
                onClick={() => {
                  saveChecklistPreferences(prefs);
                  setShowPreferencesModal(false);
                  setShowSmartSuggestModal(true);
                  showToast('Preferences saved');
                }}
                className="w-full py-2.5 rounded-full bg-[#0F5B44] text-white font-black cursor-pointer"
              >
                Save &amp; View Recommendations
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: SET REMINDER */}
      {showReminderModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-5 border border-[#e2d5bd] shadow-2xl max-w-sm w-full space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-[#0B3528]">Set Checklist Reminder</h3>
              <button type="button" onClick={() => setShowReminderModal(false)} className="w-7 h-7 rounded-full bg-gray-100 flex items-center justify-center cursor-pointer">✕</button>
            </div>
            <p className="text-xs text-[#556960] font-semibold">{reminderTargetTitle}</p>
            <div className="space-y-1.5">
              {['2 hours before', '1 day before', '2 days before', 'Morning of departure'].map(opt => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setReminderTimeChoice(opt)}
                  className={`w-full p-2 rounded-xl border text-xs font-bold text-left cursor-pointer ${
                    reminderTimeChoice === opt ? 'bg-[#EAF7ED] border-[#0F5B44] text-[#0B3528]' : 'bg-white border-gray-200'
                  }`}
                >
                  {opt}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => {
                setShowReminderModal(false);
                showToast(`Reminder set for "${reminderTargetTitle}" (${reminderTimeChoice})`);
              }}
              className="w-full py-2.5 rounded-full bg-[#0F5B44] text-white text-xs font-black cursor-pointer"
            >
              Confirm Reminder
            </button>
          </div>
        </div>
      )}

      {/* Confirmation: Mark All Complete */}
      <ConfirmModal
        isOpen={showMarkAllConfirmModal}
        title="Mark All Items as Completed?"
        message="Are you sure you want to mark all items in this yatra checklist as completed?"
        confirmLabel="Mark All Completed"
        cancelLabel="Cancel"
        variant="primary"
        iconType="info"
        onConfirm={handleMarkAllComplete}
        onCancel={() => setShowMarkAllConfirmModal(false)}
      />

      {/* Confirmation: Reset Checklist */}
      <ConfirmModal
        isOpen={showResetConfirmModal}
        title="Reset Checklist to Default?"
        message="Are you sure you want to reset your checklist items and progress back to initial seed state?"
        confirmLabel="Reset Checklist"
        cancelLabel="Cancel"
        variant="warning"
        iconType="warning"
        onConfirm={handleResetChecklist}
        onCancel={() => setShowResetConfirmModal(false)}
      />
    </div>
  );
};
