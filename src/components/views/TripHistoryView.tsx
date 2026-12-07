'use client';

import React, { useMemo, useRef, useState } from 'react';
import { Trip, TripLifecycleStatus } from '@/types/trip';
import { resolveTripCoverImage } from '@/lib/destination-image-engine';
import {
  Archive,
  ArrowLeft,
  ArrowRight,
  Calendar,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  Cloud,
  Copy,
  Download,
  Edit3,
  FileText,
  Film,
  Grid,
  Layers,
  List,
  MapPin,
  MoreHorizontal,
  Plus,
  RotateCcw,
  Search,
  Share2,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { formatRupee } from '@/lib/calculations';
import { CONFIRMED_TRIP_ID, CreateCustomTripParams, TripHistoryStatsEntry } from '@/lib/db';

export interface ManualTripCreationPayload {
  trip: CreateCustomTripParams;
  places: { name: string; location: string; category: string; notes: string }[];
  memories: { title: string; content: string; mediaType: 'photo' | 'video' | 'story'; mediaDataUrl?: string }[];
}

interface TripHistoryViewProps {
  trips: Trip[];
  tripStats?: Record<string, TripHistoryStatsEntry>;
  onBack: () => void;
  onSelectTrip: (tripId: string) => void;
  onOpenTripOverview: (tripId: string) => void;
  onOpenTripMemories?: (tripId: string) => void;
  onOpenCreateTrip?: () => void;
  onCreateManualTrip?: (payload: ManualTripCreationPayload) => Promise<void>;
  onBulkCreateManualTrips?: (items: CreateCustomTripParams[]) => Promise<void>;
  onUpdateTrip?: (tripId: string, updates: Partial<Trip>) => Promise<void>;
  onDeleteTrip?: (tripId: string) => Promise<void>;
  onDuplicateTrip?: (tripId: string) => Promise<void>;
  onChangeStatus?: (tripId: string, status: TripLifecycleStatus) => Promise<void>;
  onExportTrip?: (tripId: string) => Promise<void>;
  onImportBackup?: (file: File) => Promise<void>;
  onSync?: () => void;
}

type PrimarySectionTab = 'all' | 'current' | 'completed' | 'added' | 'archived';
type SortKey = 'latest' | 'oldest' | 'name' | 'duration' | 'memories' | 'places';

const TRIP_TYPES = [
  'Pilgrimage',
  'Temple Tour',
  'Family Trip',
  'Solo Trip',
  'Road Trip',
  'Adventure',
  'Vacation',
  'Other',
];

const PRESET_COVERS = [
  { label: 'Indian Temples & Gopurams', url: '/images/covers/india-temples.jpg' },
  { label: 'Himalayas & Mountains', url: '/images/covers/india-himalayas.jpg' },
  { label: 'Sacred River Ghats', url: '/images/covers/india-ghats.jpg' },
  { label: 'Indian Heritage & Forts', url: '/images/covers/india-heritage.jpg' },
  { label: 'Backwaters & Nature', url: '/images/covers/india-nature.jpg' },
  { label: 'Indian Coast & Beaches', url: '/images/covers/india-beaches.jpg' },
];

export const TripHistoryView: React.FC<TripHistoryViewProps> = ({
  trips,
  tripStats = {},
  onBack,
  onSelectTrip,
  onOpenTripOverview,
  onOpenTripMemories,
  onOpenCreateTrip,
  onCreateManualTrip,
  onBulkCreateManualTrips,
  onUpdateTrip,
  onDeleteTrip,
  onDuplicateTrip,
  onChangeStatus,
  onExportTrip,
  onImportBackup,
  onSync,
}) => {
  const [activeTab, setActiveTab] = useState<PrimarySectionTab>('all');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterOpen, setFilterOpen] = useState(false);
  const [sortBy, setSortBy] = useState<SortKey>('latest');
  const [filterType, setFilterType] = useState<string>('all');
  const [filterYear, setFilterYear] = useState<string>('all');
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [moreMenuTripId, setMoreMenuTripId] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Edit Modal State
  const [editingTrip, setEditingTrip] = useState<Trip | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editOrigin, setEditOrigin] = useState('');
  const [editDestination, setEditDestination] = useState('');
  const [editStartDate, setEditStartDate] = useState('');
  const [editEndDate, setEditEndDate] = useState('');
  const [editBudget, setEditBudget] = useState('');
  const [editType, setEditType] = useState('Pilgrimage');
  const [editStatus, setEditStatus] = useState<TripLifecycleStatus>('planning');
  const [editDescription, setEditDescription] = useState('');
  const [editCover, setEditCover] = useState('');
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  // Safe Delete Modal State
  const [deletingTrip, setDeletingTrip] = useState<Trip | null>(null);
  const [deleteMode, setDeleteMode] = useState<'archive' | 'delete'>('archive');
  const [isDeleting, setIsDeleting] = useState(false);

  // 5-Step Manual Previous Trip Creation Wizard
  const [isManualOpen, setIsManualOpen] = useState(false);
  const [manualStep, setManualStep] = useState<1 | 2 | 3 | 4 | 5>(1);
  const [mTitle, setMTitle] = useState('');
  const [mStartDate, setMStartDate] = useState('');
  const [mEndDate, setMEndDate] = useState('');
  const [mDestination, setMDestination] = useState('');
  const [mTripType, setMTripType] = useState('Pilgrimage');
  const [mDescription, setMDescription] = useState('');
  const [mCover, setMCover] = useState(PRESET_COVERS[0].url);
  const [mPlaces, setMPlaces] = useState<{ name: string; location: string; category: string; notes: string }[]>([]);
  const [newPlaceName, setNewPlaceName] = useState('');
  const [newPlaceLoc, setNewPlaceLoc] = useState('');
  const [mMemories, setMMemories] = useState<
    { title: string; content: string; mediaType: 'photo' | 'video' | 'story'; mediaDataUrl?: string }[]
  >([]);
  const [newMemTitle, setNewMemTitle] = useState('');
  const [newMemType, setNewMemType] = useState<'photo' | 'video' | 'story'>('photo');
  const [newMemData, setNewMemData] = useState('');
  const [isSavingManual, setIsSavingManual] = useState(false);

  // Bulk Add Historical Trips Modal
  const [isBulkOpen, setIsBulkOpen] = useState(false);
  const [bulkRows, setBulkRows] = useState([
    { title: '', destination: '', startDate: '', endDate: '', tripType: 'Pilgrimage' },
    { title: '', destination: '', startDate: '', endDate: '', tripType: 'Temple Tour' },
  ]);

  const editCoverInputRef = useRef<HTMLInputElement>(null);
  const manualCoverInputRef = useRef<HTMLInputElement>(null);
  const manualMemInputRef = useRef<HTMLInputElement>(null);
  const backupInputRef = useRef<HTMLInputElement>(null);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 2600);
  };

  const calculateDaysCount = (start?: string, end?: string): number => {
    if (!start || !end) return 1;
    try {
      const p1 = start.split('-').map(Number);
      const p2 = end.split('-').map(Number);
      const d1 = Date.UTC(p1[0], p1[1] - 1, p1[2]);
      const d2 = Date.UTC(p2[0], p2[1] - 1, p2[2]);
      return Math.max(1, Math.round((d2 - d1) / (1000 * 60 * 60 * 24)) + 1);
    } catch {
      return 1;
    }
  };

  const formatDateDisplay = (start?: string, end?: string) => {
    if (!start) return 'Dates recorded';
    try {
      const s = new Date(start + 'T12:00:00');
      const sFmt = s.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
      if (!end) return sFmt;
      const e = new Date(end + 'T12:00:00');
      const eFmt = e.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
      return `${sFmt} – ${eFmt}`;
    } catch {
      return `${start} to ${end || ''}`;
    }
  };

  const getStats = (t: Trip) => {
    const live = tripStats[t.id];
    const photos = live?.photos ?? t.memoriesCount ?? 0;
    const videos = live?.videos ?? t.videosCount ?? 0;
    const places = Math.max(live?.places ?? 0, t.placesCount ?? 0);
    const notes = live?.notes ?? t.notesCount ?? 0;
    const daysTotal = live?.daysTotal || calculateDaysCount(t.startDate, t.endDate);
    const daysCompleted = live?.daysCompleted || 0;
    const progress =
      t.status === 'completed'
        ? 100
        : daysTotal > 0 && daysCompleted > 0
        ? Math.min(99, Math.round((daysCompleted / daysTotal) * 100))
        : t.status === 'active'
        ? 65
        : t.status === 'preparing'
        ? 40
        : 25;
    return { photos, videos, places, notes, daysTotal, progress };
  };

  // Partition trips cleanly into Current, Completed, Added (Manual), and Archived
  const archivedTrips = useMemo(
    () => trips.filter((t) => t.isArchived || t.status === 'archived'),
    [trips]
  );

  const nonArchivedTrips = useMemo(
    () => trips.filter((t) => !t.isArchived && t.status !== 'archived'),
    [trips]
  );

  const currentTrips = useMemo(
    () =>
      nonArchivedTrips.filter(
        (t) => t.tripSource !== 'manual' && t.status !== 'completed'
      ),
    [nonArchivedTrips]
  );

  const completedTrips = useMemo(
    () =>
      nonArchivedTrips.filter(
        (t) => t.tripSource !== 'manual' && t.status === 'completed'
      ),
    [nonArchivedTrips]
  );

  const addedTrips = useMemo(
    () => nonArchivedTrips.filter((t) => t.tripSource === 'manual'),
    [nonArchivedTrips]
  );

  const availableYears = useMemo(() => {
    const years = new Set<string>();
    trips.forEach((t) => {
      if (t.startDate && t.startDate.length >= 4) years.add(t.startDate.slice(0, 4));
    });
    return Array.from(years).sort((a, b) => b.localeCompare(a));
  }, [trips]);

  const applyFilterAndSort = (list: Trip[]) => {
    const filtered = list.filter((t) => {
      if (filterType !== 'all' && (t.tripType || 'Pilgrimage') !== filterType) return false;
      if (filterYear !== 'all' && (!t.startDate || !t.startDate.startsWith(filterYear))) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          t.title.toLowerCase().includes(q) ||
          (t.destination && t.destination.toLowerCase().includes(q)) ||
          (t.origin && t.origin.toLowerCase().includes(q)) ||
          (t.tripType && t.tripType.toLowerCase().includes(q)) ||
          (t.startDate && t.startDate.includes(q))
        );
      }
      return true;
    });

    return [...filtered].sort((a, b) => {
      if (sortBy === 'oldest') {
        return (a.startDate || '').localeCompare(b.startDate || '');
      }
      if (sortBy === 'name') {
        return a.title.localeCompare(b.title);
      }
      if (sortBy === 'duration') {
        return calculateDaysCount(b.startDate, b.endDate) - calculateDaysCount(a.startDate, a.endDate);
      }
      if (sortBy === 'memories') {
        return getStats(b).photos - getStats(a).photos;
      }
      if (sortBy === 'places') {
        return getStats(b).places - getStats(a).places;
      }
      return (b.startDate || b.createdAt || '').localeCompare(a.startDate || a.createdAt || '');
    });
  };

  const visibleCurrent = useMemo(() => applyFilterAndSort(currentTrips), [currentTrips, filterType, filterYear, searchQuery, sortBy]);
  const visibleCompleted = useMemo(() => applyFilterAndSort(completedTrips), [completedTrips, filterType, filterYear, searchQuery, sortBy]);
  const visibleAdded = useMemo(() => applyFilterAndSort(addedTrips), [addedTrips, filterType, filterYear, searchQuery, sortBy]);
  const visibleArchived = useMemo(() => applyFilterAndSort(archivedTrips), [archivedTrips, filterType, filterYear, searchQuery, sortBy]);

  const openEditModal = (t: Trip) => {
    setEditingTrip(t);
    setEditTitle(t.title || '');
    setEditOrigin(t.origin || '');
    setEditDestination(t.destination || '');
    setEditStartDate(t.startDate || '');
    setEditEndDate(t.endDate || '');
    setEditBudget(String(t.totalBudget ?? 0));
    setEditType(t.tripType || 'Pilgrimage');
    setEditStatus(t.status || 'planning');
    setEditDescription(t.description || '');
    setEditCover(t.coverImage || '/images/places/somnath-jyotirlinga.jpg');
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTrip || !onUpdateTrip || !editTitle.trim()) return;
    setIsSavingEdit(true);
    try {
      await onUpdateTrip(editingTrip.id, {
        title: editTitle.trim(),
        origin: editOrigin.trim() || editingTrip.origin,
        destination: editDestination.trim() || editingTrip.destination,
        startDate: editStartDate || editingTrip.startDate,
        endDate: editEndDate || editingTrip.endDate,
        totalBudget: Math.max(0, Number(editBudget) || 0),
        tripType: editType,
        status: editStatus,
        isArchived: editStatus === 'archived',
        description: editDescription.trim(),
        coverImage: editCover || editingTrip.coverImage,
      });
      setEditingTrip(null);
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleShareTrip = async (t: Trip) => {
    const st = getStats(t);
    const text = `${t.title}\n${formatDateDisplay(t.startDate, t.endDate)}\n📍 ${t.destination || t.origin}\n📷 ${st.photos} Photos • 🎥 ${st.videos} Videos • 📍 ${st.places} Places`;
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({ title: t.title, text });
        return;
      } catch {}
    }
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      try {
        await navigator.clipboard.writeText(text);
        showToast('Trip summary copied to clipboard!');
        return;
      } catch {}
    }
    showToast('Trip summary ready to share');
  };

  const handleExecuteDeleteOrArchive = async () => {
    if (!deletingTrip) return;
    setIsDeleting(true);
    try {
      if (deleteMode === 'archive' && onUpdateTrip) {
        await onUpdateTrip(deletingTrip.id, { isArchived: true, status: 'archived' });
        showToast(`Archived "${deletingTrip.title}"`);
      } else if (deleteMode === 'delete' && onDeleteTrip) {
        await onDeleteTrip(deletingTrip.id);
      }
      setDeletingTrip(null);
    } finally {
      setIsDeleting(false);
    }
  };

  const resetManualWizard = () => {
    setManualStep(1);
    setMTitle('');
    setMStartDate('');
    setMEndDate('');
    setMDestination('');
    setMTripType('Pilgrimage');
    setMDescription('');
    setMCover(PRESET_COVERS[0].url);
    setMPlaces([]);
    setMMemories([]);
    setIsManualOpen(true);
  };

  const handleCreateManualSubmit = async () => {
    if (!mTitle.trim() || !mStartDate || !mEndDate || !onCreateManualTrip) return;
    setIsSavingManual(true);
    try {
      await onCreateManualTrip({
        trip: {
          title: mTitle.trim(),
          startDate: mStartDate,
          endDate: mEndDate,
          origin: 'Home',
          destination: mDestination.trim() || mTitle.trim(),
          totalBudget: 0,
          description: mDescription.trim(),
          coverImage: mCover,
          tripSource: 'manual',
          tripType: mTripType,
          status: 'completed',
        },
        places: mPlaces,
        memories: mMemories,
      });
      setIsManualOpen(false);
      setActiveTab('added');
      showToast(`Added historical trip "${mTitle.trim()}"`);
    } finally {
      setIsSavingManual(false);
    }
  };

  const renderTripCard = (t: Trip, category: 'current' | 'completed' | 'added' | 'archived') => {
    const st = getStats(t);
    const isProtected = t.id === CONFIRMED_TRIP_ID;
    const isManual = category === 'added' || t.tripSource === 'manual';

    return (
      <div
        key={t.id}
        className={`relative rounded-3xl overflow-hidden bg-[#FFFDF9] border transition-all card-3d shadow-sm hover:shadow-md flex flex-col ${
          isManual
            ? 'border-purple-200/90'
            : category === 'completed'
            ? 'border-sky-200/80'
            : 'border-[#e2d5bd]'
        }`}
      >
        <div className="p-3.5 sm:p-4 flex flex-col sm:flex-row gap-3.5 items-stretch">
          {/* Cover Image (automatically resolved if missing, with Change/Add Trip Cover action) */}
          <div className="relative w-full sm:w-44 md:w-48 h-40 sm:h-auto sm:min-h-[140px] rounded-2xl overflow-hidden bg-emerald-950 shrink-0">
            <img
              src={resolveTripCoverImage(t)}
              alt={t.title}
              className="w-full h-full object-cover"
            />
            {!t.coverImage && (
              <button
                type="button"
                onClick={() => openEditModal(t)}
                className="absolute bottom-2 right-2 z-10 px-2 py-1 rounded-full bg-black/65 hover:bg-black/80 text-amber-100 text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <Camera className="w-3 h-3 text-amber-300" />
                <span>Add Trip Cover</span>
              </button>
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-black/20 pointer-events-none" />
            <div className="absolute top-2.5 left-2.5 flex items-center gap-1 flex-wrap">
              <span
                className={`px-2.5 py-0.5 rounded-full text-[10px] font-black shadow-xs ${
                  isManual
                    ? 'bg-purple-600 text-white'
                    : category === 'completed'
                    ? 'bg-emerald-600 text-white'
                    : category === 'archived'
                    ? 'bg-gray-700 text-white'
                    : 'bg-amber-500 text-amber-950'
                }`}
              >
                {isManual
                  ? 'Added Manually'
                  : category === 'completed'
                  ? 'Completed'
                  : category === 'archived'
                  ? 'Archived'
                  : t.status === 'active'
                  ? 'In Progress'
                  : 'Upcoming'}
              </span>
              {(t.tags?.includes('Historical') || t.tripType?.toLowerCase().includes('legacy')) && (
                <span className="px-2 py-0.5 rounded-full text-[9.5px] font-black bg-purple-700/95 text-white shadow-xs">
                  Historical
                </span>
              )}
            </div>
            {isProtected && (
              <span className="absolute top-2.5 right-2.5 w-6 h-6 rounded-full bg-amber-500 text-white flex items-center justify-center shadow-xs">
                <Star className="w-3.5 h-3.5 fill-white" />
              </span>
            )}
          </div>

          {/* Middle Info + Stats + Actions */}
          <div className="flex-1 min-w-0 flex flex-col justify-between gap-2.5">
            <div className="flex flex-col md:flex-row md:items-start justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-base sm:text-lg font-black text-[#0c4030] font-serif leading-snug truncate">
                  {t.title}
                </h3>
                <p className="text-xs text-[#556960] font-semibold flex items-center gap-1.5 mt-0.5 flex-wrap">
                  <Calendar className="w-3.5 h-3.5 text-[#b47b18] shrink-0" />
                  <span>
                    {t.startDate
                      ? formatDateDisplay(t.startDate, t.endDate)
                      : t.tags?.includes('June 2026')
                      ? 'June 2026'
                      : 'Dates recorded'}
                  </span>
                  <span>•</span>
                  <span>{st.daysTotal} Days</span>
                </p>
                <p className="text-xs text-[#192722] font-bold flex items-center gap-1 mt-0.5 truncate">
                  <MapPin className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                  <span className="truncate">{t.destination || t.origin}</span>
                  {t.tripType && (
                    <span className="ml-1 px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-[10px] font-bold text-amber-900">
                      {t.tripType}
                    </span>
                  )}
                </p>
              </div>

              {/* 4 Stats Mini Grid */}
              <div className="grid grid-cols-4 sm:grid-cols-2 gap-1.5 text-[11px] bg-[#FAF5EA] p-2 rounded-2xl border border-[#e2d5bd]/70 shrink-0">
                <div className="flex items-center gap-1">
                  <Camera className="w-3 h-3 text-[#0c4030]" />
                  <span className="font-black text-[#0c4030]">{st.photos}</span>
                  <span className="text-[10px] text-gray-500 hidden sm:inline">Photos</span>
                </div>
                <div className="flex items-center gap-1">
                  <Film className="w-3 h-3 text-rose-600" />
                  <span className="font-black text-[#0c4030]">{st.videos}</span>
                  <span className="text-[10px] text-gray-500 hidden sm:inline">Videos</span>
                </div>
                <div className="flex items-center gap-1">
                  <MapPin className="w-3 h-3 text-amber-600" />
                  <span className="font-black text-[#0c4030]">{st.places}</span>
                  <span className="text-[10px] text-gray-500 hidden sm:inline">Places</span>
                </div>
                <div className="flex items-center gap-1">
                  <FileText className="w-3 h-3 text-sky-700" />
                  <span className="font-black text-[#0c4030]">{st.notes}</span>
                  <span className="text-[10px] text-gray-500 hidden sm:inline">Notes</span>
                </div>
              </div>
            </div>

            {/* Progress Bar (Current) or Completed/Manual Pill */}
            {category === 'current' ? (
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px] font-bold text-[#0c4030]">
                  <span>Trip Progress</span>
                  <span>{st.progress}% Completed</span>
                </div>
                <div className="w-full h-2 rounded-full bg-emerald-100 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#0c4030] to-emerald-500 transition-all duration-500"
                    style={{ width: `${st.progress}%` }}
                  />
                </div>
              </div>
            ) : null}

            {/* Primary & Secondary Action Row */}
            <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
              {category === 'archived' ? (
                <button
                  type="button"
                  onClick={() => onUpdateTrip && onUpdateTrip(t.id, { isArchived: false, status: 'planning' })}
                  className="px-3.5 py-2 rounded-xl bg-[#0c4030] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Restore Trip</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    onSelectTrip(t.id);
                    onOpenTripOverview(t.id);
                  }}
                  className={`px-4 py-2 rounded-xl text-white text-xs font-bold flex items-center gap-1.5 shadow-xs card-press-3d cursor-pointer ${
                    isManual ? 'bg-purple-700 hover:bg-purple-800' : 'bg-[#0c4030] hover:bg-[#0f543f]'
                  }`}
                >
                  <span>{category === 'completed' ? 'View Journey' : 'View Trip'}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}

              {onOpenTripMemories && (
                <button
                  type="button"
                  onClick={() => onOpenTripMemories(t.id)}
                  className="px-3 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 border border-[#d4a359]/70 text-[#9a6312] text-xs font-bold flex items-center gap-1 cursor-pointer"
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>Memories</span>
                </button>
              )}

              {onUpdateTrip && (
                <button
                  type="button"
                  onClick={() => openEditModal(t)}
                  className="px-2.5 py-2 rounded-xl bg-white hover:bg-gray-50 border border-[#e2d5bd] text-[#0c4030] text-xs font-bold flex items-center gap-1 cursor-pointer"
                  title="Edit"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Edit</span>
                </button>
              )}

              {onExportTrip && (
                <button
                  type="button"
                  onClick={() => onExportTrip(t.id)}
                  className="px-2.5 py-2 rounded-xl bg-white hover:bg-gray-50 border border-[#e2d5bd] text-[#0c4030] text-xs font-bold flex items-center gap-1 cursor-pointer"
                  title="Download / Export"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Download</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => handleShareTrip(t)}
                className="px-2.5 py-2 rounded-xl bg-white hover:bg-gray-50 border border-[#e2d5bd] text-[#0c4030] text-xs font-bold flex items-center gap-1 cursor-pointer"
                title="Share"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Share</span>
              </button>

              {!isProtected && (
                <button
                  type="button"
                  onClick={() => {
                    setDeleteMode('archive');
                    setDeletingTrip(t);
                  }}
                  className="px-2.5 py-2 rounded-xl bg-red-50 hover:bg-red-100 border border-red-200 text-red-700 text-xs font-bold flex items-center gap-1 cursor-pointer"
                  title="Delete / Archive"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}

              {/* More Menu */}
              <div className="relative ml-auto">
                <button
                  type="button"
                  onClick={() => setMoreMenuTripId(moreMenuTripId === t.id ? null : t.id)}
                  className="w-8 h-8 rounded-xl bg-white hover:bg-gray-50 border border-[#e2d5bd] text-gray-700 flex items-center justify-center cursor-pointer"
                  aria-label="More trip actions"
                >
                  <MoreHorizontal className="w-4 h-4" />
                </button>
                {moreMenuTripId === t.id && (
                  <div className="absolute right-0 bottom-10 z-30 w-44 bg-white rounded-2xl shadow-xl border border-[#e2d5bd] p-1.5 text-xs font-bold text-gray-800 space-y-0.5">
                    {onDuplicateTrip && (
                      <button
                        type="button"
                        onClick={async () => {
                          setMoreMenuTripId(null);
                          await onDuplicateTrip(t.id);
                          showToast(`Duplicated "${t.title}"`);
                        }}
                        className="w-full text-left px-2.5 py-1.5 rounded-xl hover:bg-emerald-50 flex items-center gap-2 cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        <span>Duplicate Trip</span>
                      </button>
                    )}
                    {onChangeStatus && t.status !== 'completed' && (
                      <button
                        type="button"
                        onClick={async () => {
                          setMoreMenuTripId(null);
                          await onChangeStatus(t.id, 'completed');
                        }}
                        className="w-full text-left px-2.5 py-1.5 rounded-xl hover:bg-emerald-50 flex items-center gap-2 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
                        <span>Mark Completed</span>
                      </button>
                    )}
                    {onUpdateTrip && t.tripSource !== 'manual' && (
                      <button
                        type="button"
                        onClick={async () => {
                          setMoreMenuTripId(null);
                          await onUpdateTrip(t.id, { tripSource: 'manual', status: 'completed' });
                        }}
                        className="w-full text-left px-2.5 py-1.5 rounded-xl hover:bg-purple-50 text-purple-700 flex items-center gap-2 cursor-pointer"
                      >
                        <Layers className="w-3.5 h-3.5" />
                        <span>Move to Added Trips</span>
                      </button>
                    )}
                    {onUpdateTrip && !isProtected && (
                      <button
                        type="button"
                        onClick={async () => {
                          setMoreMenuTripId(null);
                          await onUpdateTrip(t.id, { isArchived: true, status: 'archived' });
                        }}
                        className="w-full text-left px-2.5 py-1.5 rounded-xl hover:bg-gray-100 flex items-center gap-2 cursor-pointer"
                      >
                        <Archive className="w-3.5 h-3.5" />
                        <span>Archive Trip</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-[#FAF5EA] text-[#192722] flex flex-col pb-16 select-none">
      {/* Toast */}
      {toastMsg && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 bg-[#0c4030] text-white px-4 py-2 rounded-full text-xs font-bold shadow-xl border border-amber-300/40 flex items-center gap-2">
          <Check className="w-3.5 h-3.5 text-emerald-300" />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* Hidden Backup Import Input */}
      <input
        ref={backupInputRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          if (f && onImportBackup) {
            await onImportBackup(f);
            showToast('Backup imported into Trip History');
          }
          e.target.value = '';
        }}
      />

      {/* ===================================================================== */}
      {/* 1. PREMIUM HEADER                                                     */}
      {/* ===================================================================== */}
      <header className="sticky top-0 z-30 bg-[#FAF5EA]/95 backdrop-blur-md border-b border-[#d4a359]/35 px-3.5 sm:px-6 py-2.5">
        <div className="w-full sm:max-w-3xl lg:max-w-5xl mx-auto flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onBack}
              className="w-9 h-9 rounded-full bg-white/95 border border-[#e2d5bd] shadow-xs hover:border-[#d4a359] text-[#0c4030] flex items-center justify-center transition-all active:scale-90 cursor-pointer"
              aria-label="Back"
            >
              <ArrowLeft className="w-5 h-5 stroke-[2.4]" />
            </button>
            <div>
              <h1 className="text-base sm:text-xl font-black text-[#0c4030] font-serif leading-none">
                Trip History
              </h1>
              <p className="text-[10.5px] text-[#556960] font-medium">
                My past, present &amp; future journeys
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSearchOpen((prev) => !prev)}
              className="w-9 h-9 rounded-full bg-white/95 border border-[#e2d5bd] text-[#0c4030] flex items-center justify-center cursor-pointer"
              aria-label="Search Trips"
            >
              <Search className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setFilterOpen((prev) => !prev)}
              className="w-9 h-9 rounded-full bg-white/95 border border-[#e2d5bd] text-[#0c4030] flex items-center justify-center cursor-pointer"
              aria-label="Filter Trips"
            >
              <SlidersHorizontal className="w-4 h-4" />
            </button>
            {onSync && (
              <button
                type="button"
                onClick={onSync}
                className="w-9 h-9 rounded-full bg-white/95 border border-[#e2d5bd] text-[#0c4030] flex items-center justify-center cursor-pointer"
                aria-label="Sync Trips"
              >
                <Cloud className="w-4 h-4 text-emerald-700" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setActiveTab(activeTab === 'archived' ? 'all' : 'archived')}
              className={`w-9 h-9 rounded-full border flex items-center justify-center cursor-pointer ${
                activeTab === 'archived'
                  ? 'bg-[#0c4030] text-white border-[#0c4030]'
                  : 'bg-white/95 border-[#e2d5bd] text-[#0c4030]'
              }`}
              title={`Archived Trips (${archivedTrips.length})`}
              aria-label="Archived Trips"
            >
              <Archive className="w-4 h-4" />
            </button>
          </div>
        </div>

        {searchOpen && (
          <div className="w-full sm:max-w-3xl lg:max-w-5xl mx-auto pt-2">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by trip name, destination, year, or type..."
              className="w-full px-3.5 py-2 rounded-xl bg-white border border-[#d4a359]/70 text-xs text-gray-900 outline-none focus:ring-1 focus:ring-[#0c4030]"
              autoFocus
            />
          </div>
        )}
      </header>

      {/* ===================================================================== */}
      {/* 2. MAIN CONTENT                                                       */}
      {/* ===================================================================== */}
      <main className="w-full sm:max-w-3xl lg:max-w-5xl mx-auto px-3 sm:px-6 pt-3 space-y-4">
        {/* Three Large Selectable Section Cards + Add Trip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          <button
            type="button"
            onClick={() => setActiveTab(activeTab === 'current' ? 'all' : 'current')}
            className={`rounded-2xl p-3 text-left border-2 transition-all card-press-3d cursor-pointer flex items-center justify-between gap-2 ${
              activeTab === 'current'
                ? 'bg-[#0c4030] text-white border-[#0c4030] shadow-md'
                : 'bg-white text-[#0c4030] border-emerald-200 hover:border-emerald-400'
            }`}
          >
            <div>
              <p className="text-xs font-black">Current Trips</p>
              <p className={`text-[10px] ${activeTab === 'current' ? 'text-emerald-200' : 'text-gray-500'}`}>
                Ongoing &amp; Upcoming
              </p>
            </div>
            <span
              className={`px-2 py-0.5 rounded-full text-xs font-black ${
                activeTab === 'current' ? 'bg-amber-400 text-amber-950' : 'bg-emerald-100 text-emerald-900'
              }`}
            >
              {String(currentTrips.length).padStart(2, '0')}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab(activeTab === 'completed' ? 'all' : 'completed')}
            className={`rounded-2xl p-3 text-left border-2 transition-all card-press-3d cursor-pointer flex items-center justify-between gap-2 ${
              activeTab === 'completed'
                ? 'bg-sky-700 text-white border-sky-700 shadow-md'
                : 'bg-white text-[#0c4030] border-sky-200 hover:border-sky-400'
            }`}
          >
            <div>
              <p className="text-xs font-black">Completed Trips</p>
              <p className={`text-[10px] ${activeTab === 'completed' ? 'text-sky-100' : 'text-gray-500'}`}>
                Finished Journeys
              </p>
            </div>
            <span
              className={`px-2 py-0.5 rounded-full text-xs font-black ${
                activeTab === 'completed' ? 'bg-white text-sky-900' : 'bg-sky-100 text-sky-900'
              }`}
            >
              {String(completedTrips.length).padStart(2, '0')}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab(activeTab === 'added' ? 'all' : 'added')}
            className={`rounded-2xl p-3 text-left border-2 transition-all card-press-3d cursor-pointer flex items-center justify-between gap-2 ${
              activeTab === 'added'
                ? 'bg-purple-700 text-white border-purple-700 shadow-md'
                : 'bg-white text-[#0c4030] border-purple-200 hover:border-purple-400'
            }`}
          >
            <div>
              <p className="text-xs font-black">Added Trips</p>
              <p className={`text-[10px] ${activeTab === 'added' ? 'text-purple-100' : 'text-gray-500'}`}>
                Past Trips (Manual)
              </p>
            </div>
            <span
              className={`px-2 py-0.5 rounded-full text-xs font-black ${
                activeTab === 'added' ? 'bg-white text-purple-900' : 'bg-purple-100 text-purple-900'
              }`}
            >
              {String(addedTrips.length).padStart(2, '0')}
            </span>
          </button>

          {/* + Add Trip Dropdown */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setAddMenuOpen((prev) => !prev)}
              className="w-full h-full rounded-2xl p-3 bg-gradient-to-r from-[#0F5B44] to-emerald-700 text-white font-black text-xs flex items-center justify-center gap-1.5 shadow-md card-press-3d cursor-pointer"
            >
              <Plus className="w-4 h-4 stroke-[2.8]" />
              <span>Add Trip</span>
              <ChevronDown className="w-3.5 h-3.5" />
            </button>
            {addMenuOpen && (
              <div className="absolute right-0 top-14 z-30 w-56 bg-white rounded-2xl shadow-2xl border border-[#e2d5bd] p-2 space-y-1 text-xs font-bold text-gray-800">
                {onOpenCreateTrip && (
                  <button
                    type="button"
                    onClick={() => {
                      setAddMenuOpen(false);
                      onOpenCreateTrip();
                    }}
                    className="w-full text-left px-3 py-2 rounded-xl hover:bg-emerald-50 flex items-center gap-2 cursor-pointer"
                  >
                    <Plus className="w-4 h-4 text-[#0c4030]" />
                    <span>Create New Trip</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setAddMenuOpen(false);
                    resetManualWizard();
                  }}
                  className="w-full text-left px-3 py-2 rounded-xl hover:bg-purple-50 text-purple-800 flex items-center gap-2 cursor-pointer"
                >
                  <Edit3 className="w-4 h-4" />
                  <span>Add Completed Trip (Manual)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAddMenuOpen(false);
                    setIsBulkOpen(true);
                  }}
                  className="w-full text-left px-3 py-2 rounded-xl hover:bg-purple-50 text-purple-800 flex items-center gap-2 cursor-pointer"
                >
                  <Layers className="w-4 h-4" />
                  <span>Bulk Add Past Trips</span>
                </button>
                {onImportBackup && (
                  <button
                    type="button"
                    onClick={() => {
                      setAddMenuOpen(false);
                      backupInputRef.current?.click();
                    }}
                    className="w-full text-left px-3 py-2 rounded-xl hover:bg-amber-50 text-amber-900 flex items-center gap-2 cursor-pointer"
                  >
                    <Upload className="w-4 h-4" />
                    <span>Import from Backup (JSON)</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Compact Filter / Sort Bar */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar text-xs">
          <button
            type="button"
            onClick={() => setActiveTab('all')}
            className={`px-3 py-1.5 rounded-full font-bold shrink-0 cursor-pointer ${
              activeTab === 'all' ? 'bg-[#0c4030] text-white' : 'bg-white border border-[#e2d5bd] text-[#0c4030]'
            }`}
          >
            All Trips ({nonArchivedTrips.length})
          </button>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortKey)}
            className="px-3 py-1.5 rounded-full bg-white border border-[#e2d5bd] font-bold text-[#0c4030] outline-none cursor-pointer"
          >
            <option value="latest">Sort: Latest</option>
            <option value="oldest">Sort: Oldest</option>
            <option value="name">Sort: Trip Name</option>
            <option value="duration">Sort: Duration</option>
            <option value="memories">Sort: Most Memories</option>
            <option value="places">Sort: Most Places</option>
          </select>
          <select
            value={filterType}
            onChange={(e) => setFilterType(e.target.value)}
            className="px-3 py-1.5 rounded-full bg-white border border-[#e2d5bd] font-bold text-[#0c4030] outline-none cursor-pointer"
          >
            <option value="all">Trip Type: All</option>
            {TRIP_TYPES.map((tp) => (
              <option key={tp} value={tp}>
                {tp}
              </option>
            ))}
          </select>
          <select
            value={filterYear}
            onChange={(e) => setFilterYear(e.target.value)}
            className="px-3 py-1.5 rounded-full bg-white border border-[#e2d5bd] font-bold text-[#0c4030] outline-none cursor-pointer"
          >
            <option value="all">Year: All</option>
            {availableYears.map((yr) => (
              <option key={yr} value={yr}>
                {yr}
              </option>
            ))}
          </select>
          <div className="hidden sm:flex items-center gap-1 ml-auto bg-white border border-[#e2d5bd] rounded-full p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`p-1.5 rounded-full cursor-pointer ${viewMode === 'list' ? 'bg-[#0c4030] text-white' : 'text-gray-600'}`}
              aria-label="List view"
            >
              <List className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              className={`p-1.5 rounded-full cursor-pointer ${viewMode === 'grid' ? 'bg-[#0c4030] text-white' : 'text-gray-600'}`}
              aria-label="Grid view"
            >
              <Grid className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* SECTION A: CURRENT TRIPS */}
        {(activeTab === 'all' || activeTab === 'current') && (
          <section className="space-y-2.5">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm sm:text-base font-black text-[#0c4030] font-serif flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                  <span>Current Trips ({visibleCurrent.length})</span>
                </h2>
                <p className="text-[11px] text-[#556960]">Trips that are in progress or upcoming</p>
              </div>
            </div>
            <div className={viewMode === 'grid' ? 'grid grid-cols-1 md:grid-cols-2 gap-3' : 'space-y-3'}>
              {visibleCurrent.map((t) => renderTripCard(t, 'current'))}
            </div>
          </section>
        )}

        {/* SECTION B: COMPLETED TRIPS */}
        {(activeTab === 'all' || activeTab === 'completed') && (
          <section className="space-y-2.5 pt-2">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm sm:text-base font-black text-[#0c4030] font-serif flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-sky-600" />
                  <span>Completed Trips ({visibleCompleted.length})</span>
                </h2>
                <p className="text-[11px] text-[#556960]">Your finished NIKDHARA journeys with all memories</p>
              </div>
            </div>
            {visibleCompleted.length === 0 ? (
              <div className="bg-white/80 rounded-2xl p-5 border border-[#e2d5bd] text-center text-xs text-gray-500">
                No completed NIKDHARA trips yet. Mark a current trip as Completed anytime.
              </div>
            ) : (
              <div className={viewMode === 'grid' ? 'grid grid-cols-1 md:grid-cols-2 gap-3' : 'space-y-3'}>
                {visibleCompleted.map((t) => renderTripCard(t, 'completed'))}
              </div>
            )}
          </section>
        )}

        {/* SECTION C: ADDED PREVIOUS TRIPS (MANUAL) */}
        {(activeTab === 'all' || activeTab === 'added') && (
          <section className="space-y-3 pt-2">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm sm:text-base font-black text-purple-900 font-serif flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-purple-600" />
                  <span>Added Trips ({visibleAdded.length})</span>
                </h2>
                <p className="text-[11px] text-[#556960]">
                  Trips you completed before NIKDHARA — add them manually to keep all memories in one place
                </p>
              </div>
            </div>

            {visibleAdded.length > 0 && (
              <div className={viewMode === 'grid' ? 'grid grid-cols-1 md:grid-cols-2 gap-3' : 'space-y-3'}>
                {visibleAdded.map((t) => renderTripCard(t, 'added'))}
              </div>
            )}

            {/* Prominent Add Your Past Trips Banner */}
            <div className="rounded-3xl bg-gradient-to-r from-purple-50 via-[#FFFDF9] to-amber-50 border-2 border-dashed border-purple-300 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-black text-purple-950 font-serif">Add Your Past Trips</h3>
                <p className="text-[11px] text-purple-800/80">
                  Bring your previous journeys, places &amp; memories into NIKDHARA
                </p>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={resetManualWizard}
                  className="px-3.5 py-2 rounded-xl bg-purple-700 hover:bg-purple-800 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>+ Add Completed Trip</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsBulkOpen(true)}
                  className="px-3 py-2 rounded-xl bg-white border border-purple-300 text-purple-800 text-xs font-bold cursor-pointer"
                >
                  Bulk Add Trips
                </button>
              </div>
            </div>
          </section>
        )}

        {/* ARCHIVED TRIPS */}
        {activeTab === 'archived' && (
          <section className="space-y-2.5 pt-2">
            <h2 className="text-sm sm:text-base font-black text-gray-800 font-serif">
              Archived Trips ({visibleArchived.length})
            </h2>
            {visibleArchived.length === 0 ? (
              <div className="bg-white rounded-2xl p-6 text-center text-xs text-gray-500 border border-[#e2d5bd]">
                No archived trips.
              </div>
            ) : (
              <div className="space-y-3">{visibleArchived.map((t) => renderTripCard(t, 'archived'))}</div>
            )}
          </section>
        )}
      </main>

      {/* ===================================================================== */}
      {/* 3. 5-STEP MANUAL HISTORICAL TRIP CREATION WIZARD                      */}
      {/* ===================================================================== */}
      {isManualOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-[#FFFDF9] w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl border border-purple-200 shadow-2xl p-4 sm:p-5 space-y-4 max-h-[92dvh] overflow-y-auto">
            <div className="flex items-center justify-between pb-2 border-b border-[#e2d5bd]">
              <div>
                <h3 className="text-base font-black text-purple-950 font-serif">Add Previous Trip (Manual)</h3>
                <p className="text-[11px] text-gray-500">Step {manualStep} of 5</p>
              </div>
              <button
                type="button"
                onClick={() => setIsManualOpen(false)}
                className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {manualStep === 1 && (
              <div className="space-y-3 text-xs">
                <div>
                  <label className="font-bold text-[#0c4030]">Trip Name *</label>
                  <input
                    type="text"
                    value={mTitle}
                    onChange={(e) => setMTitle(e.target.value)}
                    placeholder="e.g., Shirdi – Ellora Trip 2023"
                    className="w-full mt-1 px-3 py-2 rounded-xl border border-[#e2d5bd] bg-white"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="font-bold text-[#0c4030]">Start Date *</label>
                    <input
                      type="date"
                      value={mStartDate}
                      onChange={(e) => setMStartDate(e.target.value)}
                      className="w-full mt-1 px-3 py-2 rounded-xl border border-[#e2d5bd] bg-white"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-[#0c4030]">End Date *</label>
                    <input
                      type="date"
                      value={mEndDate}
                      onChange={(e) => setMEndDate(e.target.value)}
                      className="w-full mt-1 px-3 py-2 rounded-xl border border-[#e2d5bd] bg-white"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="font-bold text-[#0c4030]">Destination</label>
                    <input
                      type="text"
                      value={mDestination}
                      onChange={(e) => setMDestination(e.target.value)}
                      placeholder="e.g., Maharashtra"
                      className="w-full mt-1 px-3 py-2 rounded-xl border border-[#e2d5bd] bg-white"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-[#0c4030]">Trip Type</label>
                    <select
                      value={mTripType}
                      onChange={(e) => setMTripType(e.target.value)}
                      className="w-full mt-1 px-3 py-2 rounded-xl border border-[#e2d5bd] bg-white"
                    >
                      {TRIP_TYPES.map((tp) => (
                        <option key={tp} value={tp}>
                          {tp}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div>
                  <label className="font-bold text-[#0c4030]">Description</label>
                  <textarea
                    rows={2}
                    value={mDescription}
                    onChange={(e) => setMDescription(e.target.value)}
                    placeholder="Highlights of this journey..."
                    className="w-full mt-1 px-3 py-2 rounded-xl border border-[#e2d5bd] bg-white resize-none"
                  />
                </div>
              </div>
            )}

            {manualStep === 2 && (
              <div className="space-y-3 text-xs">
                <div className="h-36 rounded-2xl overflow-hidden border border-[#e2d5bd]">
                  <img src={mCover} alt="Cover" className="w-full h-full object-cover" />
                </div>
                <input
                  ref={manualCoverInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    const r = new FileReader();
                    r.onload = (ev) => {
                      if (ev.target?.result) setMCover(ev.target.result as string);
                    };
                    r.readAsDataURL(f);
                  }}
                />
                <button
                  type="button"
                  onClick={() => manualCoverInputRef.current?.click()}
                  className="w-full py-2 rounded-xl bg-purple-50 border border-purple-200 text-purple-900 font-bold flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Upload className="w-4 h-4" />
                  <span>Upload Cover Image</span>
                </button>
                <div className="grid grid-cols-6 gap-1.5">
                  {PRESET_COVERS.map((c) => (
                    <button
                      key={c.url}
                      type="button"
                      onClick={() => setMCover(c.url)}
                      className={`aspect-square rounded-xl overflow-hidden border-2 cursor-pointer ${
                        mCover === c.url ? 'border-purple-700' : 'border-transparent'
                      }`}
                    >
                      <img src={c.url} alt={c.label} className="w-full h-full object-cover" />
                    </button>
                  ))}
                </div>
              </div>
            )}

            {manualStep === 3 && (
              <div className="space-y-3 text-xs">
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newPlaceName}
                    onChange={(e) => setNewPlaceName(e.target.value)}
                    placeholder="Place / Temple name"
                    className="flex-1 px-3 py-2 rounded-xl border border-[#e2d5bd] bg-white"
                  />
                  <input
                    type="text"
                    value={newPlaceLoc}
                    onChange={(e) => setNewPlaceLoc(e.target.value)}
                    placeholder="City"
                    className="w-28 px-3 py-2 rounded-xl border border-[#e2d5bd] bg-white"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!newPlaceName.trim()) return;
                      setMPlaces((prev) => [
                        ...prev,
                        { name: newPlaceName.trim(), location: newPlaceLoc.trim() || mDestination, category: 'Temple', notes: '' },
                      ]);
                      setNewPlaceName('');
                      setNewPlaceLoc('');
                    }}
                    className="px-3 py-2 rounded-xl bg-purple-700 text-white font-bold cursor-pointer"
                  >
                    + Add
                  </button>
                </div>
                <div className="space-y-1.5 max-h-40 overflow-y-auto">
                  {mPlaces.map((p, idx) => (
                    <div key={idx} className="flex items-center justify-between p-2 rounded-xl bg-white border border-[#e2d5bd]">
                      <span className="font-bold text-[#0c4030]">
                        {p.name} {p.location ? `• ${p.location}` : ''}
                      </span>
                      <button
                        type="button"
                        onClick={() => setMPlaces((prev) => prev.filter((_, i) => i !== idx))}
                        className="text-red-600 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                  {mPlaces.length === 0 && <p className="text-gray-500 text-center py-4">Optional: add places visited</p>}
                </div>
              </div>
            )}

            {manualStep === 4 && (
              <div className="space-y-3 text-xs">
                <input
                  ref={manualMemInputRef}
                  type="file"
                  accept="image/*,video/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    setNewMemType(f.type.startsWith('video/') ? 'video' : 'photo');
                    const r = new FileReader();
                    r.onload = (ev) => {
                      if (ev.target?.result) setNewMemData(ev.target.result as string);
                    };
                    r.readAsDataURL(f);
                  }}
                />
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newMemTitle}
                    onChange={(e) => setNewMemTitle(e.target.value)}
                    placeholder="Memory title (optional)"
                    className="flex-1 px-3 py-2 rounded-xl border border-[#e2d5bd] bg-white"
                  />
                  <button
                    type="button"
                    onClick={() => manualMemInputRef.current?.click()}
                    className="px-3 py-2 rounded-xl bg-purple-50 border border-purple-200 text-purple-900 font-bold cursor-pointer"
                  >
                    {newMemData ? 'Attached ✓' : 'Media'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (!newMemTitle.trim() && !newMemData) return;
                      setMMemories((prev) => [
                        ...prev,
                        {
                          title: newMemTitle.trim() || 'Trip Memory',
                          content: `Memory from ${mTitle}`,
                          mediaType: newMemType,
                          mediaDataUrl: newMemData || undefined,
                        },
                      ]);
                      setNewMemTitle('');
                      setNewMemData('');
                    }}
                    className="px-3 py-2 rounded-xl bg-purple-700 text-white font-bold cursor-pointer"
                  >
                    + Add
                  </button>
                </div>
                <div className="space-y-1.5 max-h-40 overflow-y-auto">
                  {mMemories.map((m, idx) => (
                    <div key={idx} className="flex items-center justify-between p-2 rounded-xl bg-white border border-[#e2d5bd]">
                      <span className="font-bold text-[#0c4030]">
                        {m.title} ({m.mediaType})
                      </span>
                      <button
                        type="button"
                        onClick={() => setMMemories((prev) => prev.filter((_, i) => i !== idx))}
                        className="text-red-600 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                  {mMemories.length === 0 && <p className="text-gray-500 text-center py-4">Optional: add photos or notes</p>}
                </div>
              </div>
            )}

            {manualStep === 5 && (
              <div className="p-3.5 rounded-2xl bg-purple-50 border border-purple-200 space-y-2 text-xs">
                <p className="text-sm font-black text-purple-950 font-serif">{mTitle || 'Untitled Trip'}</p>
                <p className="font-semibold text-purple-800">
                  {formatDateDisplay(mStartDate, mEndDate)} • {calculateDaysCount(mStartDate, mEndDate)} Days
                </p>
                <p className="text-gray-700">
                  📍 {mDestination || 'India'} • {mTripType} • 🟣 Added Manually
                </p>
                <p className="font-bold text-[#0c4030]">
                  {mPlaces.length} Places • {mMemories.length} Memories
                </p>
              </div>
            )}

            <div className="flex items-center gap-2 pt-2">
              {manualStep > 1 && (
                <button
                  type="button"
                  onClick={() => setManualStep((s) => (s - 1) as any)}
                  className="px-4 py-2.5 rounded-xl bg-gray-100 text-gray-700 text-xs font-bold cursor-pointer"
                >
                  Back
                </button>
              )}
              {manualStep < 5 ? (
                <button
                  type="button"
                  onClick={() => {
                    if (manualStep === 1 && (!mTitle.trim() || !mStartDate || !mEndDate)) {
                      showToast('Please enter Trip Name, Start Date, and End Date');
                      return;
                    }
                    setManualStep((s) => (s + 1) as any);
                  }}
                  className="flex-1 py-2.5 rounded-xl bg-purple-700 text-white text-xs font-bold cursor-pointer"
                >
                  Next Step →
                </button>
              ) : (
                <button
                  type="button"
                  disabled={isSavingManual}
                  onClick={handleCreateManualSubmit}
                  className="flex-1 py-2.5 rounded-xl bg-[#0c4030] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                >
                  {isSavingManual ? 'Creating...' : 'Create Historical Trip'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Bulk Add Historical Trips Modal */}
      {isBulkOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[#FFFDF9] w-full max-w-lg rounded-3xl p-5 shadow-2xl border border-purple-200 space-y-3 max-h-[90dvh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-purple-950 font-serif">Bulk Add Previous Trips</h3>
              <button type="button" onClick={() => setIsBulkOpen(false)} className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2.5 text-xs">
              {bulkRows.map((row, idx) => (
                <div key={idx} className="p-3 rounded-2xl bg-white border border-[#e2d5bd] space-y-2">
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={row.title}
                      onChange={(e) =>
                        setBulkRows((prev) => prev.map((r, i) => (i === idx ? { ...r, title: e.target.value } : r)))
                      }
                      placeholder={`Trip ${idx + 1} Name`}
                      className="px-2.5 py-1.5 rounded-lg border border-[#e2d5bd]"
                    />
                    <input
                      type="text"
                      value={row.destination}
                      onChange={(e) =>
                        setBulkRows((prev) => prev.map((r, i) => (i === idx ? { ...r, destination: e.target.value } : r)))
                      }
                      placeholder="Destination"
                      className="px-2.5 py-1.5 rounded-lg border border-[#e2d5bd]"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="date"
                      value={row.startDate}
                      onChange={(e) =>
                        setBulkRows((prev) => prev.map((r, i) => (i === idx ? { ...r, startDate: e.target.value } : r)))
                      }
                      className="px-2.5 py-1.5 rounded-lg border border-[#e2d5bd]"
                    />
                    <input
                      type="date"
                      value={row.endDate}
                      onChange={(e) =>
                        setBulkRows((prev) => prev.map((r, i) => (i === idx ? { ...r, endDate: e.target.value } : r)))
                      }
                      className="px-2.5 py-1.5 rounded-lg border border-[#e2d5bd]"
                    />
                  </div>
                </div>
              ))}
              <button
                type="button"
                onClick={() =>
                  setBulkRows((prev) => [
                    ...prev,
                    { title: '', destination: '', startDate: '', endDate: '', tripType: 'Pilgrimage' },
                  ])
                }
                className="text-purple-700 font-bold cursor-pointer"
              >
                + Add another row
              </button>
            </div>
            <button
              type="button"
              onClick={async () => {
                const valid = bulkRows.filter((r) => r.title.trim() && r.startDate && r.endDate);
                if (valid.length === 0 || !onBulkCreateManualTrips) return;
                await onBulkCreateManualTrips(
                  valid.map((r) => ({
                    title: r.title.trim(),
                    origin: 'Home',
                    destination: r.destination.trim() || r.title.trim(),
                    startDate: r.startDate,
                    endDate: r.endDate,
                    tripSource: 'manual',
                    tripType: r.tripType,
                    status: 'completed',
                  }))
                );
                setIsBulkOpen(false);
                setActiveTab('added');
                showToast(`Created ${valid.length} historical trips`);
              }}
              className="w-full py-2.5 rounded-xl bg-purple-700 text-white text-xs font-bold cursor-pointer"
            >
              Create Historical Trips
            </button>
          </div>
        </div>
      )}

      {/* Edit Trip Modal */}
      {editingTrip && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <form
            onSubmit={handleSaveEdit}
            className="bg-[#FFFDF9] w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl border border-[#e2d5bd] shadow-2xl p-4 sm:p-5 space-y-3.5 max-h-[90dvh] overflow-y-auto"
          >
            <div className="flex items-center justify-between pb-2 border-b border-[#e2d5bd]">
              <h3 className="text-base font-black text-[#0c4030] font-serif">Edit Trip Details</h3>
              <button
                type="button"
                onClick={() => setEditingTrip(null)}
                className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1 text-xs">
              <label className="font-bold text-[#0c4030]">Trip Name</label>
              <input
                type="text"
                required
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#e2d5bd] bg-white font-semibold"
              />
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="font-bold text-[#0c4030]">Origin</label>
                <input
                  type="text"
                  value={editOrigin}
                  onChange={(e) => setEditOrigin(e.target.value)}
                  className="w-full mt-1 px-3 py-2 rounded-xl border border-[#e2d5bd] bg-white"
                />
              </div>
              <div>
                <label className="font-bold text-[#0c4030]">Destination</label>
                <input
                  type="text"
                  value={editDestination}
                  onChange={(e) => setEditDestination(e.target.value)}
                  className="w-full mt-1 px-3 py-2 rounded-xl border border-[#e2d5bd] bg-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="font-bold text-[#0c4030]">Start Date</label>
                <input
                  type="date"
                  value={editStartDate}
                  onChange={(e) => setEditStartDate(e.target.value)}
                  className="w-full mt-1 px-3 py-2 rounded-xl border border-[#e2d5bd] bg-white"
                />
              </div>
              <div>
                <label className="font-bold text-[#0c4030]">End Date</label>
                <input
                  type="date"
                  value={editEndDate}
                  onChange={(e) => setEditEndDate(e.target.value)}
                  className="w-full mt-1 px-3 py-2 rounded-xl border border-[#e2d5bd] bg-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 text-xs">
              <div>
                <label className="font-bold text-[#0c4030]">Budget (₹)</label>
                <input
                  type="number"
                  min={0}
                  value={editBudget}
                  onChange={(e) => setEditBudget(e.target.value)}
                  className="w-full mt-1 px-2.5 py-2 rounded-xl border border-[#e2d5bd] bg-white font-bold"
                />
              </div>
              <div>
                <label className="font-bold text-[#0c4030]">Trip Type</label>
                <select
                  value={editType}
                  onChange={(e) => setEditType(e.target.value)}
                  className="w-full mt-1 px-2 py-2 rounded-xl border border-[#e2d5bd] bg-white"
                >
                  {TRIP_TYPES.map((tp) => (
                    <option key={tp} value={tp}>
                      {tp}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="font-bold text-[#0c4030]">Status</label>
                <select
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value as TripLifecycleStatus)}
                  className="w-full mt-1 px-2 py-2 rounded-xl border border-[#e2d5bd] bg-white font-bold"
                >
                  <option value="planning">Planning</option>
                  <option value="preparing">Preparing</option>
                  <option value="active">Active</option>
                  <option value="upcoming">Upcoming</option>
                  <option value="completed">Completed</option>
                  <option value="archived">Archived</option>
                </select>
              </div>
            </div>

            <div className="space-y-1 text-xs">
              <label className="font-bold text-[#0c4030]">Description</label>
              <textarea
                rows={2}
                value={editDescription}
                onChange={(e) => setEditDescription(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#e2d5bd] bg-white resize-none"
              />
            </div>

            <div className="space-y-1.5 text-xs">
              <div className="flex items-center justify-between">
                <label className="font-bold text-[#0c4030]">Cover Photo</label>
                <button
                  type="button"
                  onClick={() => editCoverInputRef.current?.click()}
                  className="text-[11px] font-bold text-[#0c4030] px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 cursor-pointer"
                >
                  Upload
                </button>
                <input
                  ref={editCoverInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    const r = new FileReader();
                    r.onload = (ev) => {
                      if (ev.target?.result) setEditCover(ev.target.result as string);
                    };
                    r.readAsDataURL(f);
                  }}
                />
              </div>
              <div className="grid grid-cols-6 gap-1.5">
                {PRESET_COVERS.map((c) => (
                  <button
                    key={c.url}
                    type="button"
                    onClick={() => setEditCover(c.url)}
                    className={`aspect-square rounded-xl overflow-hidden border-2 cursor-pointer ${
                      editCover === c.url ? 'border-[#0c4030]' : 'border-transparent opacity-80'
                    }`}
                  >
                    <img src={c.url} alt={c.label} className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingTrip(null)}
                className="flex-1 py-2.5 rounded-xl bg-gray-100 text-gray-700 text-xs font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSavingEdit}
                className="flex-1 py-2.5 rounded-xl bg-[#0c4030] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                {isSavingEdit ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Safe Delete / Archive Modal */}
      {deletingTrip && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-sm rounded-3xl p-5 shadow-2xl border border-red-100 space-y-4">
            <div>
              <h3 className="text-base font-black text-red-700 font-serif">
                Delete &ldquo;{deletingTrip.title}&rdquo;?
              </h3>
              <p className="text-xs text-gray-600 mt-1">
                {getStats(deletingTrip).photos} Photos • {getStats(deletingTrip).videos} Videos •{' '}
                {getStats(deletingTrip).places} Places • {getStats(deletingTrip).notes} Notes
              </p>
            </div>
            <div className="space-y-2 text-xs">
              <label className="flex items-center gap-2 p-2.5 rounded-xl border border-[#e2d5bd] bg-[#FAF5EA] cursor-pointer">
                <input
                  type="radio"
                  name="tripDelMode"
                  checked={deleteMode === 'archive'}
                  onChange={() => setDeleteMode('archive')}
                />
                <span className="font-bold text-[#0c4030]">Archive trip (keep recoverable)</span>
              </label>
              <label className="flex items-center gap-2 p-2.5 rounded-xl border border-red-200 bg-red-50/50 cursor-pointer">
                <input
                  type="radio"
                  name="tripDelMode"
                  checked={deleteMode === 'delete'}
                  onChange={() => setDeleteMode('delete')}
                />
                <span className="font-bold text-red-700">Delete trip and all associated data</span>
              </label>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setDeletingTrip(null)}
                className="flex-1 py-2.5 rounded-xl bg-gray-100 text-gray-700 text-xs font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={handleExecuteDeleteOrArchive}
                className="flex-1 py-2.5 rounded-xl bg-red-600 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                {isDeleting ? 'Processing...' : deleteMode === 'archive' ? 'Archive' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
