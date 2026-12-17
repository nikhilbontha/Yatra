'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AccommodationStay, ItineraryDay, NoteCategory, Place, Trip, TripNote } from '@/types/trip';
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  Calendar,
  Camera,
  Check,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Clock,
  Cloud,
  Compass,
  Download,
  Edit3,
  Film,
  Heart,
  Image as ImageIcon,
  Layers,
  LayoutGrid,
  Loader2,
  MapPin,
  Play,
  Plus,
  RotateCcw,
  Search,
  Share2,
  Sparkles,
  Star,
  Trash2,
  Upload,
  Users,
  Utensils,
  X,
  QrCode,
  MoreVertical,
  Train,
} from 'lucide-react';
import {
  CompressionQuality,
  compressMediaFile,
  dataUrlToBlob,
  deleteOriginalMediaFromServer,
  formatBytes,
  isHeicFile,
  isVideoFile,
  loadLocalVideoUrlFromCache,
  probeMediaServerReachable,
  saveLocalVideoToCache,
  uploadOriginalMediaToServer,
} from '@/lib/media-compress';
import { generateUUID } from '@/lib/uuid';
import { BulkSelectionBar } from '@/components/BulkSelectionBar';
import { downloadOrShareFile } from '@/lib/budget-export';
import {
  DailyTimelineEntry,
  MemoryMood,
  buildMemoryBookPdfBlob,
  computeMemoryStats,
  encodeMemoryContent,
  extractDriveFileId,
  generateSmartTravelStory,
  getMemoryThumbSrc,
  getMemoryViewerSrc,
  groupMemoriesByDay,
  groupMemoriesByPlace,
  groupMemoriesByTimePeriod,
  inferMediaType,
  isEmptyOrOrphanedMemoryNote,
  parseMemoryMeta,
} from '@/lib/memories-helpers';
import { MemoriesScrapbookTab } from './MemoriesScrapbookTab';
import { DriveStorageDashboard } from './DriveStorageDashboard';
import {
  downloadDriveBackupFile,
  getDriveConnectionStatus,
  openDriveOAuthUrl,
  startDriveOAuthConnect,
  uploadBlobToNikdharaDrive,
} from '@/lib/gdrive-vault';
import { CameraCaptureModal } from '@/components/modals/CameraCaptureModal';
import { India3DMapView } from './India3DMapView';
import { ExploreIndiaView } from './ExploreIndiaView';
import { CommunityView } from './CommunityView';
import { GroupsView } from './GroupsView';
import { AiAssistantView } from './AiAssistantView';
import { BookingHubView, SafetySosView, TravelLifeView } from './V2EcosystemViews';
import { paginateSlice } from '@/lib/scale-perf';

export interface TripMemoriesViewProps {
  trip: Trip;
  days?: ItineraryDay[];
  places?: Place[];
  accommodations?: AccommodationStay[];
  notes: TripNote[];
  onSaveNote: (noteData: {
    id?: string;
    title: string;
    content: string;
    category: NoteCategory;
    dayId?: string;
    noteType?: 'Daily' | 'Experience' | 'Reminder';
    date?: string;
    time?: string;
    location?: string;
    tags?: string[];
    photos?: string[];
    isPinned?: boolean;
    isBookmark?: boolean;
    isFavorite?: boolean;
    mediaType?: 'photo' | 'video' | 'story';
    memoryAlbum?: 'temples' | 'places' | 'food' | 'travel' | 'people';
    mediaDataUrl?: string;
    thumbnailUrl?: string;
    originalMediaUrl?: string;
    originalSizeBytes?: number;
    optimizedSizeBytes?: number;
    compressionQuality?: CompressionQuality;
    albumName?: string;
    localDeleted?: boolean;
    videoDuration?: string;
    dayNumber?: number;
  }) => Promise<void>;
  onSaveNotesBatch?: (notesData: Partial<TripNote>[]) => Promise<void>;
  onDeleteNote?: (noteId: string) => Promise<void>;
  onUpdateTripCover?: (coverUrl: string) => Promise<void>;
  onOpenTripSwitcher?: () => void;
  onSync?: () => void;
  onScrollKeyChange?: (subKey: string) => void;
}

type MemorySectionTab =
  | 'overview'
  | 'daily'
  | 'all'
  | 'timeline'
  | 'collections'
  | 'scrapbook'
  | 'map'
  | 'explore'
  | 'favorites'
  | 'ai-stories'
  | 'ai-planner'
  | 'groups'
  | 'safety'
  | 'travel-life'
  | 'drive-vault'
  | 'community'
  | 'trash';

type GalleryLayout = 'grid' | 'masonry' | 'album';
type MemoryAlbumId = 'temples' | 'places' | 'food' | 'travel' | 'people';

const PRIMARY_SECTION_TABS: { id: MemorySectionTab; label: string }[] = [
  { id: 'overview', label: 'Day Wise' },
  { id: 'all', label: 'All Memories' },
  { id: 'map', label: 'Places' },
  { id: 'favorites', label: 'Favourites' },
];

const SECONDARY_SECTION_TABS: { id: MemorySectionTab; label: string }[] = [
  { id: 'collections', label: 'Collections' },
  { id: 'scrapbook', label: 'Scrapbook' },
  { id: 'ai-stories', label: 'AI Stories' },
  { id: 'drive-vault', label: 'Drive Vault' },
  { id: 'trash', label: 'Recently Deleted' },
];

const BUILTIN_COLLECTIONS: {
  id: string;
  album: MemoryAlbumId;
  title: string;
  subtitle: string;
  cover: string;
}[] = [
  {
    id: 'col-temples',
    album: 'temples',
    title: 'Temple Journeys',
    subtitle: 'Spiritual darshans & sacred architecture',
    cover: '/images/covers/india-temples.jpg',
  },
  {
    id: 'col-places',
    album: 'places',
    title: 'Mountain & Nature Diaries',
    subtitle: 'Landscapes, rivers & scenic views',
    cover: '/images/covers/india-nature.jpg',
  },
  {
    id: 'col-travel',
    album: 'travel',
    title: 'Journey Moments',
    subtitle: 'Trains, roads & stations',
    cover: '/images/covers/india-heritage.jpg',
  },
  {
    id: 'col-food',
    album: 'food',
    title: 'Food & Prasad',
    subtitle: 'Local meals & temple prasadam',
    cover: '/images/memories/food-prasad.jpg',
  },
  {
    id: 'col-people',
    album: 'people',
    title: 'Travel Companions',
    subtitle: 'Family & group portraits',
    cover: '/images/memories/people-travelers.jpg',
  },
];

const MOOD_OPTIONS: MemoryMood[] = ['Happy', 'Peaceful', 'Emotional', 'Spiritual', 'Adventurous'];

export const TripMemoriesView: React.FC<TripMemoriesViewProps> = ({
  trip,
  days = [],
  places = [],
  notes,
  onSaveNote,
  onSaveNotesBatch,
  onDeleteNote,
  onUpdateTripCover,
  onOpenTripSwitcher,
  onSync,
  onScrollKeyChange,
}) => {
  const [activeTab, setActiveTab] = useState<MemorySectionTab>('overview');

  useEffect(() => {
    onScrollKeyChange?.(activeTab);
  }, [activeTab, onScrollKeyChange]);
  const [galleryLayout, setGalleryLayout] = useState<GalleryLayout>('grid');
  const [searchQuery, setSearchQuery] = useState('');
  const [mediaFilter, setMediaFilter] = useState<'all' | 'photo' | 'video' | 'story'>('all');
  const [albumFilter, setAlbumFilter] = useState<'all' | MemoryAlbumId>('all');
  const [scopeFilter, setScopeFilter] = useState<'all' | 'trip' | 'personal'>('all');
  const [selectedDayNum, setSelectedDayNum] = useState<number>(days[0]?.dayNumber || 1);
  const [selectedDayId, setSelectedDayId] = useState<string>(days[0]?.id || '');
  const [selectedCollectionId, setSelectedCollectionId] = useState<string | null>(null);
  const [customCollections, setCustomCollections] = useState<string[]>([]);
  const [newCollectionName, setNewCollectionName] = useState('');
  const [selectedMapLocation, setSelectedMapLocation] = useState<string | null>(null);
  const overviewDayScrollRef = useRef<HTMLDivElement>(null);
  const [isEditingDayJournal, setIsEditingDayJournal] = useState(false);
  const [expandedDayMediaMap, setExpandedDayMediaMap] = useState<Record<number, boolean>>({});
  const [expandedDayLimitMap, setExpandedDayLimitMap] = useState<Record<number, number>>({});
  const [dayJournalDraft, setDayJournalDraft] = useState('');
  const [showMoreQuickMenu, setShowMoreQuickMenu] = useState(false);

  // Toast
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 2600);
  };

  // Selection mode & Camera
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [galleryPage, setGalleryPage] = useState(1);

  // Viewer / Slideshow
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const [viewerDriveSrc, setViewerDriveSrc] = useState<string | null>(null);
  const [driveThumbMap, setDriveThumbMap] = useState<Record<string, string>>({});
  const [loadingDriveThumbIds, setLoadingDriveThumbIds] = useState<Record<string, boolean>>({});
  const [failedThumbIds, setFailedThumbIds] = useState<Record<string, boolean>>({});
  const [failedDriveThumbIds, setFailedDriveThumbIds] = useState<Record<string, boolean>>({});
  const [videoLoadedIds, setVideoLoadedIds] = useState<Record<string, boolean>>({});
  const driveThumbUrlsRef = useRef<Record<string, string>>({});
  const attemptedDriveThumbIdsRef = useRef<Set<string>>(new Set());
  const [isSlideshow, setIsSlideshow] = useState(false);
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [driveConn, setDriveConn] = useState<{
    connected: boolean;
    email: string | null;
    configured: boolean;
  }>({ connected: false, email: null, configured: false });

  useEffect(() => {
    let active = true;
    getDriveConnectionStatus()
      .then((s) => {
        if (active) {
          setDriveConn({
            connected: Boolean(s.connected),
            email: s.email || null,
            configured: Boolean(s.configured),
          });
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [activeTab]);

  useEffect(() => {
    const up = () => setIsOnline(true);
    const down = () => setIsOnline(false);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    return () => {
      window.removeEventListener('online', up);
      window.removeEventListener('offline', down);
    };
  }, []);

  // Partition active vs trashed notes
  const { activeMemories, trashedMemories } = useMemo(() => {
    const active: TripNote[] = [];
    const trashed: TripNote[] = [];
    for (const n of notes) {
      const { meta } = parseMemoryMeta(n);
      if (n.localDeleted || meta.deletedAt) {
        trashed.push(n);
      } else if (!isEmptyOrOrphanedMemoryNote(n)) {
        active.push(n);
      }
    }
    active.sort((a, b) => (b.date || b.createdAt).localeCompare(a.date || a.createdAt));
    return { activeMemories: active, trashedMemories: trashed };
  }, [notes]);

  useEffect(() => {
    if (!isOnline || !driveConn.connected) return;
    const missing = activeMemories
      .filter((n) => {
        if (attemptedDriveThumbIdsRef.current.has(n.id)) return false;
        if (driveThumbUrlsRef.current[n.id]) return false;
        const thumb = getMemoryThumbSrc(n);
        if (thumb && !failedThumbIds[n.id]) return false;
        return Boolean(extractDriveFileId(n));
      })
      .slice(0, 18);

    if (missing.length === 0) return;

    let cancelled = false;
    for (const n of missing) {
      attemptedDriveThumbIdsRef.current.add(n.id);
    }

    (async () => {
      for (const n of missing) {
        if (cancelled) return;
        setLoadingDriveThumbIds((prev) => ({ ...prev, [n.id]: true }));
        try {
          const fileId = extractDriveFileId(n);
          if (!fileId) continue;
          const { blob } = await downloadDriveBackupFile(fileId);
          if (cancelled || !blob || blob.size === 0) continue;
          if (blob.type.startsWith('application/json') || blob.type.startsWith('text/')) continue;

          const isVidNote = inferMediaType(n) === 'video' || blob.type.startsWith('video/');
          if (isVidNote) {
            // Avoid buffering huge video blobs in memory just for card thumbnails
            if (blob.size > 15 * 1024 * 1024) continue;
            const url = URL.createObjectURL(blob);
            driveThumbUrlsRef.current[n.id] = url;
            setDriveThumbMap((prev) => ({ ...prev, [n.id]: url }));
          } else {
            // Downscale downloaded Drive image to a ~20KB thumbnail so RAM never spikes
            const tempFile = new File([blob], `${n.title || 'photo'}.${isHeicFile(blob, n.title) ? 'heic' : 'jpg'}`, {
              type: blob.type || 'image/jpeg',
            });
            const compressed = await compressMediaFile(tempFile, 'saver');
            if (cancelled) return;
            const compactThumb = compressed.thumbnailUrl || compressed.optimizedDataUrl;
            if (compactThumb && compactThumb.length <= 260_000) {
              setDriveThumbMap((prev) => ({ ...prev, [n.id]: compactThumb }));
            }
          }
        } catch {
          // Ignore transient Drive download/decode error
        } finally {
          if (!cancelled) {
            setLoadingDriveThumbIds((prev) => {
              if (!prev[n.id]) return prev;
              const next = { ...prev };
              delete next[n.id];
              return next;
            });
          }
        }
        // Yield briefly between items so GC can free decoded buffers
        await new Promise((r) => setTimeout(r, 40));
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [activeMemories, isOnline, driveConn.connected, failedThumbIds]);

  useEffect(() => {
    const urlsRef = driveThumbUrlsRef;
    return () => {
      Object.values(urlsRef.current).forEach((url) => {
        URL.revokeObjectURL(url);
      });
      urlsRef.current = {};
    };
  }, []);

  const stats = useMemo(() => {
    const counts = computeMemoryStats(notes);
    const favorites = activeMemories.filter((n) => n.isFavorite || n.isPinned).length;
    const uniquePlaces = new Set(
      activeMemories.map((n) => n.location?.trim()).filter(Boolean)
    ).size;
    return {
      total: counts.total,
      days: days.length,
      photos: counts.photos,
      videos: counts.videos,
      withMedia: counts.withMedia,
      textOnly: counts.textOnly,
      places: Math.max(uniquePlaces, places.filter((p) => p.isVisited).length),
      favorites,
    };
  }, [notes, activeMemories, days.length, places]);

  const daySummaries = useMemo(
    () => groupMemoriesByDay(activeMemories, days),
    [activeMemories, days]
  );

  const filteredMemories = useMemo(() => {
    return activeMemories.filter((n) => {
      const { cleanContent, meta } = parseMemoryMeta(n);
      if (mediaFilter !== 'all' && inferMediaType(n) !== mediaFilter) return false;
      if (albumFilter !== 'all' && (n.memoryAlbum || 'places') !== albumFilter) return false;
      if (scopeFilter === 'personal' && !meta.isPersonalOnly) return false;
      if (scopeFilter === 'trip' && meta.isPersonalOnly) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const hit =
          (n.title || '').toLowerCase().includes(q) ||
          cleanContent.toLowerCase().includes(q) ||
          (n.location || '').toLowerCase().includes(q) ||
          (n.date || '').toLowerCase().includes(q) ||
          (n.tags || []).some((t) => t.toLowerCase().includes(q));
        if (!hit) return false;
      }
      return true;
    });
  }, [activeMemories, mediaFilter, albumFilter, scopeFilter, searchQuery]);

  // Slideshow auto-advance
  useEffect(() => {
    if (!isSlideshow || viewerIndex === null || filteredMemories.length <= 1) return;
    const t = setInterval(() => {
      setViewerIndex((prev) =>
        prev === null ? null : (prev + 1) % filteredMemories.length
      );
    }, 3200);
    return () => clearInterval(t);
  }, [isSlideshow, viewerIndex, filteredMemories.length]);

  // =========================================================================
  // Create / Edit / Batch Upload Modal State
  // =========================================================================
  const [isComposerOpen, setIsComposerOpen] = useState(false);
  const [editingMemory, setEditingMemory] = useState<TripNote | null>(null);
  const [formTitle, setFormTitle] = useState('');
  const [formContent, setFormContent] = useState('');
  const [formDate, setFormDate] = useState(
    trip.startDate || new Date().toISOString().slice(0, 10)
  );
  const [formTime, setFormTime] = useState('09:00 AM');
  const [formLocation, setFormLocation] = useState(trip.destination || '');
  const [formDayNumber, setFormDayNumber] = useState<number | ''>(days[0]?.dayNumber || 1);
  const [formAlbum, setFormAlbum] = useState<MemoryAlbumId>('temples');
  const [formMood, setFormMood] = useState<MemoryMood>('Peaceful');
  const [formTags, setFormTags] = useState('');
  const [formPeople, setFormPeople] = useState('');
  const [formFavorite, setFormFavorite] = useState(false);
  const [formHighlight, setFormHighlight] = useState(false);
  const [formPersonalOnly, setFormPersonalOnly] = useState(false);
  const [formPreviewSrc, setFormPreviewSrc] = useState('');
  const [formThumbSrc, setFormThumbSrc] = useState('');
  const [formMediaType, setFormMediaType] = useState<'photo' | 'video' | 'story'>('story');
  const [formMediaItems, setFormMediaItems] = useState<
    Array<{
      id: string;
      mediaType: 'photo' | 'video';
      previewSrc: string;
      thumbSrc: string;
      name: string;
      originalBytes?: number;
      optimizedBytes?: number;
      savingsPercent?: number;
      file?: File;
    }>
  >([]);
  const [isSavingSingle, setIsSavingSingle] = useState(false);
  const [preparingMedia, setPreparingMedia] = useState<{ active: boolean; done: number; total: number }>({
    active: false,
    done: 0,
    total: 0,
  });

  // Bulk upload options modal (150+ files)
  const [isBulkModalOpen, setIsBulkModalOpen] = useState(false);
  const [bulkDayNumber, setBulkDayNumber] = useState<number | ''>(days[0]?.dayNumber || '');
  const [bulkPlace, setBulkPlace] = useState(trip.destination || '');
  const [bulkAlbum, setBulkAlbum] = useState<MemoryAlbumId>('places');
  const [bulkMood, setBulkMood] = useState<MemoryMood>('Peaceful');
  const [bulkTags, setBulkTags] = useState('');

  // Batch upload (150+ files)
  const batchInputRef = useRef<HTMLInputElement>(null);
  const singleInputRef = useRef<HTMLInputElement>(null);
  const [uploadProgress, setUploadProgress] = useState<{
    active: boolean;
    done: number;
    total: number;
    failedFiles: File[];
    targetDayNumber?: number;
    startedAt?: number;
    bytesDone?: number;
    bytesTotal?: number;
    phase?: string;
  }>({ active: false, done: 0, total: 0, failedFiles: [] });

  const formatUploadEta = (progress: typeof uploadProgress): string => {
    if (!progress.active || !progress.startedAt || progress.total <= 0) return '';
    if (progress.done <= 0) return 'Calculating time remaining...';
    const elapsedSec = Math.max(0.4, (Date.now() - progress.startedAt) / 1000);
    const hasBytes =
      progress.bytesTotal &&
      progress.bytesTotal > 0 &&
      progress.bytesDone &&
      progress.bytesDone > 0;
    const fraction = hasBytes
      ? Math.min(0.99, progress.bytesDone! / progress.bytesTotal!)
      : Math.min(0.99, progress.done / progress.total);
    if (fraction <= 0.01) return 'Calculating time remaining...';
    const remainingSec = Math.max(1, Math.round((elapsedSec * (1 - fraction)) / fraction));
    if (remainingSec < 60) return `~${remainingSec}s remaining`;
    const mins = Math.floor(remainingSec / 60);
    const secs = remainingSec % 60;
    return secs > 0 ? `~${mins}m ${secs}s remaining` : `~${mins}m remaining`;
  };

  const openBulkUploadModal = (presetDayNumber?: number) => {
    const dayNum = presetDayNumber ?? selectedDayNum ?? days[0]?.dayNumber ?? '';
    const matchedDay = days.find((d) => d.dayNumber === Number(dayNum));
    setBulkDayNumber(dayNum);
    setBulkPlace(matchedDay?.destinationCity || matchedDay?.location || trip.destination || '');
    setBulkAlbum('places');
    setBulkMood('Peaceful');
    setBulkTags('');
    setIsBulkModalOpen(true);
  };

  const openCreateModal = (presetDayNumber?: number, personal = false) => {
    setEditingMemory(null);
    setFormTitle('');
    setFormContent('');
    const matchedDay = days.find((d) => d.dayNumber === presetDayNumber);
    setFormDate(matchedDay?.date || trip.startDate || new Date().toISOString().slice(0, 10));
    setFormTime('09:00 AM');
    setFormLocation(matchedDay?.destinationCity || matchedDay?.location || trip.destination || '');
    setFormDayNumber(presetDayNumber ?? (days[0]?.dayNumber || ''));
    setFormAlbum('temples');
    setFormMood('Peaceful');
    setFormTags('');
    setFormPeople('');
    setFormFavorite(false);
    setFormHighlight(false);
    setFormPersonalOnly(personal);
    setFormPreviewSrc('');
    setFormThumbSrc('');
    setFormMediaType('story');
    setFormMediaItems([]);
    setIsComposerOpen(true);
  };

  const openEditModal = (note: TripNote) => {
    const { cleanContent, meta } = parseMemoryMeta(note);
    setEditingMemory(note);
    setFormTitle(note.title || '');
    setFormContent(cleanContent);
    setFormDate(note.date || note.createdAt.slice(0, 10));
    setFormTime(note.time || '09:00 AM');
    setFormLocation(note.location || '');
    setFormDayNumber(note.dayNumber ?? '');
    setFormAlbum(note.memoryAlbum || 'places');
    setFormMood(meta.mood || 'Peaceful');
    setFormTags((note.tags || []).join(', '));
    setFormPeople(meta.people || '');
    setFormFavorite(Boolean(note.isFavorite));
    setFormHighlight(Boolean(meta.isHighlight || note.isPinned));
    setFormPersonalOnly(Boolean(meta.isPersonalOnly));
    const existingSrc = note.mediaDataUrl || note.photos?.[0] || '';
    const existingThumb = note.thumbnailUrl || existingSrc;
    const existingType = inferMediaType(note);
    setFormPreviewSrc(existingSrc);
    setFormThumbSrc(existingThumb);
    setFormMediaType(existingType);
    setFormMediaItems(
      existingSrc && (existingType === 'photo' || existingType === 'video')
        ? [
            {
              id: generateUUID(),
              mediaType: existingType,
              previewSrc: existingSrc,
              thumbSrc: existingThumb,
              name: note.title || 'Attached media',
            },
          ]
        : []
    );
    setIsComposerOpen(true);
  };

  const handleSingleFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    setPreparingMedia({ active: true, done: 0, total: files.length });
    try {
      const processed: Array<{
        id: string;
        mediaType: 'photo' | 'video';
        previewSrc: string;
        thumbSrc: string;
        name: string;
        originalBytes?: number;
        optimizedBytes?: number;
        savingsPercent?: number;
        file?: File;
      }> = [];
      let doneCount = 0;
      for (const file of files) {
        const compressed = await compressMediaFile(file, 'balanced');
        const normalized = compressed.normalizedFile || file;
        const previewSrc = compressed.optimizedDataUrl || compressed.thumbnailUrl;
        const thumbSrc = compressed.thumbnailUrl || compressed.optimizedDataUrl;
        if (previewSrc || thumbSrc || compressed.mediaType === 'video') {
          processed.push({
            id: generateUUID(),
            mediaType: compressed.mediaType,
            previewSrc: previewSrc || thumbSrc,
            thumbSrc: thumbSrc || previewSrc,
            name: normalized.name.replace(/\.[^.]+$/, ''),
            originalBytes: compressed.originalBytes,
            optimizedBytes: compressed.optimizedBytes,
            savingsPercent: compressed.savingsPercent,
            file: normalized,
          });
        }
        doneCount++;
        setPreparingMedia({ active: true, done: doneCount, total: files.length });
        if (doneCount % 3 === 0) {
          await new Promise((r) => setTimeout(r, 0));
        }
      }
      if (processed.length > 0) {
        setFormMediaItems((prev) => {
          const next = editingMemory ? [processed[0]] : [...prev, ...processed];
          const first = next[0];
          if (first) {
            setFormMediaType(first.mediaType);
            setFormThumbSrc(first.thumbSrc);
            setFormPreviewSrc(first.previewSrc);
          }
          return next;
        });
        if (!formTitle.trim()) {
          setFormTitle(
            processed.length === 1
              ? processed[0].name
              : `${formLocation || trip.destination || 'Travel'} Memories`
          );
        }
        showToast(
          processed.length === 1
            ? 'Media ready to save'
            : `${processed.length} photos/videos added`
        );
      }
    } catch {
      showToast('Could not process selected file(s)');
    } finally {
      setPreparingMedia({ active: false, done: 0, total: 0 });
      e.target.value = '';
    }
  };

  const handleSaveSingleMemory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formTitle.trim()) {
      showToast('Please enter a memory title');
      return;
    }
    setIsSavingSingle(true);
    try {
      const existingMeta = editingMemory ? parseMemoryMeta(editingMemory).meta : {};
      const finalContent = encodeMemoryContent(formContent, {
        ...existingMeta,
        mood: formMood,
        people: formPeople.trim() || undefined,
        isHighlight: formHighlight,
        isPersonalOnly: formPersonalOnly,
      });
      const matchedDay = days.find((d) => d.dayNumber === Number(formDayNumber));
      const parsedTags = formTags
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);

      const uploadItemToDriveIfConnected = async (item: {
        mediaType: 'photo' | 'video';
        previewSrc: string;
        name: string;
        file?: File;
      }): Promise<string | undefined> => {
        if (!driveConn.connected) return undefined;
        try {
          const dayNum = Number(formDayNumber) || 1;
          const dayLabel = `Day_${String(dayNum).padStart(2, '0')}`;
          const blob =
            item.mediaType === 'video' && item.file
              ? item.file
              : item.previewSrc.startsWith('data:')
                ? dataUrlToBlob(item.previewSrc)
                : item.file || null;
          if (!blob) return undefined;
          const ext = item.mediaType === 'video' ? 'mp4' : 'jpg';
          const safeName = `${(item.name || formTitle.trim() || 'memory').replace(/[^a-zA-Z0-9_-]+/g, '_')}.${ext}`;
          const res = await uploadBlobToNikdharaDrive({
            blob,
            fileName: safeName,
            tripName: trip.title || 'NIKDHARA_Trip',
            dayLabel,
            variant: item.mediaType === 'video' ? 'Videos' : 'Images',
          });
          return res?.id ? `gdrive:${res.id}` : undefined;
        } catch {
          return undefined;
        }
      };

      if (!editingMemory && formMediaItems.length > 1) {
        const nowIso = new Date().toISOString();
        let driveBackedCount = 0;
        const totalBytes = formMediaItems.reduce(
          (acc, it) => acc + (it.optimizedBytes || it.originalBytes || 200_000),
          0
        );
        let doneCount = 0;
        let doneBytes = 0;
        setUploadProgress({
          active: true,
          done: 0,
          total: formMediaItems.length,
          failedFiles: [],
          startedAt: Date.now(),
          bytesDone: 0,
          bytesTotal: totalBytes,
          phase: driveConn.connected ? 'Syncing to Google Drive' : 'Saving memories',
        });

        const driveRefs: Array<string | undefined> = new Array(formMediaItems.length).fill(undefined);
        const CONCURRENCY = 5;
        for (let i = 0; i < formMediaItems.length; i += CONCURRENCY) {
          const slice = formMediaItems.slice(i, i + CONCURRENCY);
          await Promise.all(
            slice.map(async (item, offset) => {
              const idx = i + offset;
              const driveRef = await uploadItemToDriveIfConnected(item);
              if (driveRef) {
                driveBackedCount++;
                driveRefs[idx] = driveRef;
              }
              doneCount += 1;
              doneBytes += item.optimizedBytes || item.originalBytes || 200_000;
              setUploadProgress((prev) => ({
                ...prev,
                done: doneCount,
                bytesDone: doneBytes,
              }));
            })
          );
        }

        const batchNotes: Partial<TripNote>[] = formMediaItems.map((item, idx) => {
          const noteId = generateUUID();
          if (item.mediaType === 'video' && item.file) {
            saveLocalVideoToCache(noteId, item.file).catch(() => {});
          }
          return {
            id: noteId,
            tripId: trip.id,
            title: `${formTitle.trim()} (${idx + 1}/${formMediaItems.length})`,
            content: finalContent,
            category: 'Reflection',
            noteType: formPersonalOnly ? 'Experience' : 'Daily',
            date: formDate,
            time: formTime,
            location: formLocation.trim() || undefined,
            dayId: formPersonalOnly ? undefined : matchedDay?.id,
            dayNumber: formPersonalOnly ? undefined : Number(formDayNumber) || undefined,
            tags: Array.from(new Set([...parsedTags, item.mediaType])),
            memoryAlbum: formAlbum,
            mediaType: item.mediaType,
            mediaDataUrl: item.previewSrc,
            thumbnailUrl: item.thumbSrc || item.previewSrc,
            photos: item.mediaType === 'photo' ? [item.previewSrc] : undefined,
            originalMediaUrl: driveRefs[idx],
            originalSizeBytes: item.originalBytes,
            optimizedSizeBytes: item.optimizedBytes,
            compressionQuality: 'balanced',
            isFavorite: formFavorite,
            isPinned: formHighlight,
            isBookmark: formHighlight,
            createdAt: nowIso,
            updatedAt: nowIso,
          };
        });
        if (onSaveNotesBatch) {
          await onSaveNotesBatch(batchNotes);
        } else {
          for (const note of batchNotes) {
            await onSaveNote(note as any);
          }
        }
        setUploadProgress({ active: false, done: formMediaItems.length, total: formMediaItems.length, failedFiles: [] });
        setFormMediaItems([]);
        setFormPreviewSrc('');
        setFormThumbSrc('');
        setIsComposerOpen(false);
        onSync?.();
        showToast(
          driveBackedCount > 0
            ? `Saved ${formMediaItems.length} memories & backed up ${driveBackedCount} to Google Drive`
            : `Saved ${formMediaItems.length} memories to your book`
        );
        return;
      }

      const firstMedia = formMediaItems[0];
      const singleId = editingMemory?.id || generateUUID();
      if (firstMedia?.mediaType === 'video' && firstMedia.file) {
        await saveLocalVideoToCache(singleId, firstMedia.file);
      }
      const driveRef =
        !editingMemory?.originalMediaUrl && firstMedia
          ? await uploadItemToDriveIfConnected(firstMedia)
          : undefined;
      await onSaveNote({
        id: singleId,
        title: formTitle.trim(),
        content: finalContent,
        category: editingMemory?.category || 'Reflection',
        noteType: formPersonalOnly ? 'Experience' : 'Daily',
        date: formDate,
        time: formTime,
        location: formLocation.trim() || undefined,
        dayId: formPersonalOnly ? undefined : matchedDay?.id,
        dayNumber: formPersonalOnly ? undefined : Number(formDayNumber) || undefined,
        tags: parsedTags,
        memoryAlbum: formAlbum,
        mediaType: firstMedia?.mediaType || formMediaType,
        mediaDataUrl: firstMedia?.previewSrc || formPreviewSrc || editingMemory?.mediaDataUrl,
        thumbnailUrl:
          firstMedia?.thumbSrc || formThumbSrc || formPreviewSrc || editingMemory?.thumbnailUrl,
        photos:
          (firstMedia?.previewSrc || formPreviewSrc) &&
          (firstMedia?.mediaType || formMediaType) === 'photo'
            ? [firstMedia?.previewSrc || formPreviewSrc]
            : editingMemory?.photos,
        originalMediaUrl: driveRef || editingMemory?.originalMediaUrl,
        originalSizeBytes: firstMedia?.originalBytes ?? editingMemory?.originalSizeBytes,
        optimizedSizeBytes: firstMedia?.optimizedBytes ?? editingMemory?.optimizedSizeBytes,
        isFavorite: formFavorite,
        isPinned: formHighlight,
        isBookmark: formHighlight,
      });

      setIsComposerOpen(false);
      onSync?.();
      showToast(
        driveRef
          ? 'Memory saved & backed up to Google Drive'
          : editingMemory
            ? 'Memory updated'
            : 'Memory saved to your book'
      );
    } catch {
      showToast('Failed to save memory');
    } finally {
      setIsSavingSingle(false);
    }
  };

  // Batch upload (150+ photos & videos with concurrency=3, duplicate check, retry)
  const handleBatchUpload = async (
    filesInput: FileList | File[],
    optionsOrDayNum?:
      | number
      | {
          dayNumber?: number;
          location?: string;
          album?: MemoryAlbumId;
          mood?: MemoryMood;
          tags?: string[];
        }
  ) => {
    const opts =
      typeof optionsOrDayNum === 'number'
        ? { dayNumber: optionsOrDayNum }
        : optionsOrDayNum || {};
    const targetDayNum = opts.dayNumber;
    const fileArr = Array.from(filesInput);
    if (fileArr.length === 0) return;

    const existingSigs = new Set(
      activeMemories.map((n) => `${(n.title || '').toLowerCase()}::${n.originalSizeBytes || 0}`)
    );

    const uniqueFiles = fileArr.filter((f) => {
      const cleanName = f.name.replace(/\.[^.]+$/, '').toLowerCase();
      return !existingSigs.has(`${cleanName}::${f.size}`);
    });

    if (uniqueFiles.length === 0) {
      showToast('All selected files are already uploaded');
      return;
    }

    const totalBatchBytes = uniqueFiles.reduce((sum, f) => sum + Math.max(1, f.size), 0);
    setUploadProgress({
      active: true,
      done: 0,
      total: uniqueFiles.length,
      failedFiles: [],
      targetDayNumber: targetDayNum,
      startedAt: Date.now(),
      bytesDone: 0,
      bytesTotal: totalBatchBytes,
      phase: driveConn.connected ? 'Compressing & syncing to Drive' : 'Compressing & saving',
    });

    const isLocalHost =
      typeof window !== 'undefined' &&
      (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');
    const serverReachable = isLocalHost ? await probeMediaServerReachable() : false;
    const matchedDay = days.find((d) => d.dayNumber === targetDayNum);
    const resolvedLocation =
      opts.location?.trim() ||
      matchedDay?.destinationCity ||
      matchedDay?.location ||
      trip.destination ||
      '';
    const createdBatch: Partial<TripNote>[] = [];
    const failed: File[] = [];
    let completed = 0;
    let completedBytes = 0;

    const CONCURRENCY = 5;
    for (let i = 0; i < uniqueFiles.length; i += CONCURRENCY) {
      const slice = uniqueFiles.slice(i, i + CONCURRENCY);
      await Promise.all(
        slice.map(async (file) => {
          try {
            const id = generateUUID();
            const compressed = await compressMediaFile(file, 'balanced');
            const normalizedFile = compressed.normalizedFile || file;
            if (compressed.mediaType === 'video') {
              saveLocalVideoToCache(id, normalizedFile).catch(() => {});
            }
            let originalMediaUrl: string | undefined;
            if (serverReachable) {
              const up = await uploadOriginalMediaToServer(id, normalizedFile);
              if (up?.url) originalMediaUrl = up.url;
            }
            if (driveConn.connected) {
              try {
                const dayNum = targetDayNum ?? matchedDay?.dayNumber ?? 1;
                const dayLabel = `Day_${String(dayNum).padStart(2, '0')}`;
                const uploadBlob =
                  compressed.mediaType === 'video'
                    ? normalizedFile
                    : compressed.optimizedDataUrl?.startsWith('data:')
                      ? dataUrlToBlob(compressed.optimizedDataUrl)
                      : normalizedFile;
                const ext = compressed.mediaType === 'video' ? 'mp4' : 'jpg';
                const safeName = `${(normalizedFile.name.replace(/\.[^.]+$/, '') || 'memory').replace(/[^a-zA-Z0-9_-]+/g, '_')}.${ext}`;
                const driveRes = await uploadBlobToNikdharaDrive({
                  blob: uploadBlob,
                  fileName: safeName,
                  tripName: trip.title || 'NIKDHARA_Trip',
                  dayLabel,
                  variant: compressed.mediaType === 'video' ? 'Videos' : 'Images',
                });
                if (driveRes?.id) {
                  originalMediaUrl = `gdrive:${driveRes.id}`;
                }
              } catch {
                // Keep local compressed copy even if Drive upload transiently fails
              }
            }
            const cleanTitle = file.name.replace(/\.[^.]+$/, '') || 'Travel Memory';
            const nowIso = new Date().toISOString();
            const encodedContent = opts.mood
              ? encodeMemoryContent('', { mood: opts.mood })
              : '';
            const notePayload: Partial<TripNote> = {
              id,
              tripId: trip.id,
              dayId: matchedDay?.id,
              dayNumber: targetDayNum ?? matchedDay?.dayNumber,
              title: cleanTitle,
              content: encodedContent,
              category: 'Reflection',
              noteType: 'Daily',
              date: matchedDay?.date || trip.startDate || nowIso.slice(0, 10),
              time: new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }),
              location: resolvedLocation,
              mediaType: compressed.mediaType,
              memoryAlbum: opts.album || (isVideoFile(file) ? 'travel' : 'places'),
              mediaDataUrl: compressed.optimizedDataUrl || compressed.thumbnailUrl || undefined,
              thumbnailUrl: compressed.thumbnailUrl || compressed.optimizedDataUrl || undefined,
              photos:
                compressed.mediaType === 'photo' && compressed.optimizedDataUrl
                  ? [compressed.optimizedDataUrl]
                  : undefined,
              originalMediaUrl,
              originalSizeBytes: compressed.originalBytes,
              optimizedSizeBytes: compressed.optimizedBytes,
              compressionQuality: 'balanced',
              videoDuration: compressed.videoDuration,
              tags: Array.from(
                new Set([
                  compressed.mediaType === 'video' ? 'video' : 'photo',
                  ...(opts.tags || []),
                ])
              ),
              createdAt: nowIso,
              updatedAt: nowIso,
            };
            createdBatch.push(notePayload);
          } catch {
            failed.push(file);
          } finally {
            completed++;
            completedBytes += Math.max(1, file.size);
            setUploadProgress((prev) => ({
              ...prev,
              done: completed,
              bytesDone: completedBytes,
            }));
          }
        })
      );
    }

    if (createdBatch.length > 0) {
      if (onSaveNotesBatch) {
        await onSaveNotesBatch(createdBatch);
      } else {
        for (const item of createdBatch) {
          await onSaveNote(item as any);
        }
      }
      onSync?.();
    }

    setUploadProgress({
      active: false,
      done: createdBatch.length,
      total: uniqueFiles.length,
      failedFiles: failed,
      targetDayNumber: targetDayNum,
    });
    showToast(
      failed.length > 0
        ? `Saved ${createdBatch.length} memories (${failed.length} failed — tap Retry)`
        : `Uploaded ${createdBatch.length} memories!`
    );
  };

  // =========================================================================
  // Memory Actions (Favourite, Trash, Restore, Permanent Delete, Download)
  // =========================================================================
  const toggleFavorite = async (note: TripNote, e?: React.MouseEvent) => {
    e?.stopPropagation();
    await onSaveNote({
      ...note,
      isFavorite: !note.isFavorite,
    });
  };

  const moveToTrash = async (note: TripNote, e?: React.MouseEvent) => {
    e?.stopPropagation();
    const { cleanContent, meta } = parseMemoryMeta(note);
    await onSaveNote({
      ...note,
      content: encodeMemoryContent(cleanContent, {
        ...meta,
        deletedAt: new Date().toISOString(),
      }),
      localDeleted: true,
    });
    showToast('Moved to Recently Deleted');
  };

  const restoreFromTrash = async (note: TripNote) => {
    const { cleanContent, meta } = parseMemoryMeta(note);
    const { deletedAt: _removed, ...restMeta } = meta;
    await onSaveNote({
      ...note,
      content: encodeMemoryContent(cleanContent, restMeta),
      localDeleted: false,
    });
    showToast('Memory restored');
  };

  const permanentlyDelete = async (note: TripNote) => {
    if (note.originalMediaUrl) {
      await deleteOriginalMediaFromServer(note.id).catch(() => {});
    }
    if (onDeleteNote) {
      await onDeleteNote(note.id);
    }
    showToast('Permanently deleted');
  };

  const handleDownloadMemory = async (note: TripNote) => {
    const driveId = extractDriveFileId(note);
    if (driveId && isOnline) {
      try {
        const downloaded = await downloadDriveBackupFile(driveId);
        const mode = await downloadOrShareFile(
          downloaded.blob,
          downloaded.filename || `${(note.title || 'Memory').replace(/\s+/g, '_')}.jpg`,
          downloaded.blob.type || 'image/jpeg'
        );
        showToast(mode === 'downloaded' ? 'Restored from Google Drive' : `Saved to ${mode}`);
        return;
      } catch {
        // Fallback to local compressed copy below
      }
    }
    const { src } = getMemoryViewerSrc(note, isOnline);
    if (!src) {
      showToast('No downloadable media attached');
      return;
    }
    try {
      const res = await fetch(src);
      const blob = await res.blob();
      const ext = inferMediaType(note) === 'video' ? 'mp4' : 'jpg';
      const filename = `${(note.title || 'Memory').replace(/\s+/g, '_')}.${ext}`;
      const mode = await downloadOrShareFile(blob, filename, blob.type || 'image/jpeg');
      showToast(mode === 'downloaded' ? 'Memory downloaded' : `Saved to ${mode}`);
    } catch {
      showToast('Could not download media');
    }
  };

  // =========================================================================
  // Daily Journal State (Mood, Journal Text, Chronological Timeline)
  // =========================================================================
  const activeDaySummary =
    daySummaries.find((s) => s.day.dayNumber === selectedDayNum) || daySummaries[0];

  const dayJournalNote = useMemo(() => {
    if (!activeDaySummary) return undefined;
    return activeDaySummary.memories.find(
      (m) => m.tags?.includes('daily-journal') || inferMediaType(m) === 'story'
    );
  }, [activeDaySummary]);

  const [journalDraft, setJournalDraft] = useState('');
  const [journalMood, setJournalMood] = useState<MemoryMood>('Peaceful');
  const [journalFood, setJournalFood] = useState('');
  const [journalDarshan, setJournalDarshan] = useState('');
  const [timelineEvents, setTimelineEvents] = useState<DailyTimelineEntry[]>([]);
  const [newEventTime, setNewEventTime] = useState('06:00 AM');
  const [newEventTitle, setNewEventTitle] = useState('');
  const [newEventNote, setNewEventNote] = useState('');

  useEffect(() => {
    if (dayJournalNote) {
      const { cleanContent, meta } = parseMemoryMeta(dayJournalNote);
      setJournalDraft(cleanContent);
      setJournalMood(meta.mood || 'Peaceful');
      setJournalFood(meta.foodNotes || '');
      setJournalDarshan(meta.darshanNotes || '');
      setTimelineEvents(meta.timelineEvents || []);
    } else {
      setJournalDraft('');
      setJournalMood('Peaceful');
      setJournalFood('');
      setJournalDarshan('');
      setTimelineEvents([]);
    }
  }, [dayJournalNote?.id, selectedDayNum]);

  const handleSaveDailyJournal = async (overrideEvents?: DailyTimelineEntry[]) => {
    if (!activeDaySummary) return;
    const eventsToSave = overrideEvents ?? timelineEvents;
    const encoded = encodeMemoryContent(journalDraft, {
      mood: journalMood,
      foodNotes: journalFood.trim() || undefined,
      darshanNotes: journalDarshan.trim() || undefined,
      timelineEvents: eventsToSave,
    });
    await onSaveNote({
      id: dayJournalNote?.id,
      title: dayJournalNote?.title || `Day ${String(activeDaySummary.day.dayNumber).padStart(2, '0')} — ${activeDaySummary.day.title}`,
      content: encoded,
      category: 'Reflection',
      noteType: 'Daily',
      dayId: activeDaySummary.day.id,
      dayNumber: activeDaySummary.day.dayNumber,
      date: activeDaySummary.day.date,
      location: activeDaySummary.day.destinationCity || activeDaySummary.day.location,
      mediaType: 'story',
      tags: ['daily-journal'],
    });
    showToast(`Saved Day ${activeDaySummary.day.dayNumber} journal`);
  };

  const handleAddTimelineEvent = async () => {
    if (!newEventTitle.trim()) return;
    const next = [
      ...timelineEvents,
      {
        id: generateUUID(),
        time: newEventTime.trim() || '09:00 AM',
        title: newEventTitle.trim(),
        note: newEventNote.trim() || undefined,
      },
    ];
    setTimelineEvents(next);
    setNewEventTitle('');
    setNewEventNote('');
    await handleSaveDailyJournal(next);
  };

  const moveTimelineEvent = async (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= timelineEvents.length) return;
    const next = [...timelineEvents];
    const [moved] = next.splice(idx, 1);
    next.splice(target, 0, moved);
    setTimelineEvents(next);
    await handleSaveDailyJournal(next);
  };

  // =========================================================================
  // AI Stories State
  // =========================================================================
  const smartStory = useMemo(
    () => generateSmartTravelStory(trip, days, activeMemories),
    [trip, days, activeMemories]
  );
  const [aiStoryDraft, setAiStoryDraft] = useState(smartStory.story);
  useEffect(() => {
    setAiStoryDraft(smartStory.story);
  }, [smartStory.story]);

  // =========================================================================
  // Render Helper: Memory Card
  // =========================================================================
  const renderMemoryCard = (note: TripNote, idxInList: number) => {
    const rawThumb = getMemoryThumbSrc(note);
    const type = inferMediaType(note);
    const hasImgThumb = Boolean(rawThumb && !failedThumbIds[note.id]);
    const driveBlobUrl = driveThumbMap[note.id] || '';
    const hasDriveImg = Boolean(driveBlobUrl && !failedDriveThumbIds[note.id]);
    const imgSrc = hasImgThumb ? rawThumb : type !== 'video' && hasDriveImg ? driveBlobUrl : '';
    const isUsingDriveImg = !hasImgThumb && hasDriveImg && type !== 'video';
    const rawVideoCandidate =
      type === 'video' && !hasImgThumb ? getMemoryViewerSrc(note, isOnline).src || driveBlobUrl : '';
    const videoPreviewSrc =
      rawVideoCandidate && !rawVideoCandidate.startsWith('gdrive:') && !rawVideoCandidate.startsWith('data:image/')
        ? rawVideoCandidate
        : '';
    const { cleanContent, meta } = parseMemoryMeta(note);
    const isSelected = selectedIds.includes(note.id);

    return (
      <div
        key={note.id}
        onClick={() => {
          if (selectionMode) {
            setSelectedIds((prev) =>
              prev.includes(note.id) ? prev.filter((x) => x !== note.id) : [...prev, note.id]
            );
            return;
          }
          const idx = filteredMemories.findIndex((m) => m.id === note.id);
          setViewerIndex(idx >= 0 ? idx : idxInList);
        }}
        className={`group relative rounded-2xl overflow-hidden bg-white border transition-all cursor-pointer shadow-xs hover:shadow-md ${
          isSelected ? 'border-[#0B3528] ring-2 ring-[#0F5B44]/40' : 'border-[#E6D9C2]'
        }`}
      >
        <div className="relative aspect-[4/3] bg-[#F3EAD8] overflow-hidden">
          {imgSrc ? (
            <img
              src={imgSrc}
              alt={note.title}
              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
              onError={() => {
                if (isUsingDriveImg) {
                  setFailedDriveThumbIds((prev) =>
                    prev[note.id] ? prev : { ...prev, [note.id]: true }
                  );
                } else {
                  setFailedThumbIds((prev) => (prev[note.id] ? prev : { ...prev, [note.id]: true }));
                }
              }}
            />
          ) : videoPreviewSrc ? (
            <>
              <div className="w-full h-full flex flex-col items-center justify-center p-4 text-center bg-gradient-to-br from-[#062E22] to-[#0F5B44]">
                <Film className="w-7 h-7 text-amber-300/90 mb-1" />
                <span className="text-[11px] font-bold text-white/90 line-clamp-2">
                  {note.title}
                </span>
              </div>
              <video
                src={videoPreviewSrc}
                muted
                playsInline
                preload="metadata"
                onLoadedData={() => {
                  setVideoLoadedIds((prev) => (prev[note.id] ? prev : { ...prev, [note.id]: true }));
                }}
                onError={() => {
                  setVideoLoadedIds((prev) => {
                    if (!prev[note.id]) return prev;
                    const next = { ...prev };
                    delete next[note.id];
                    return next;
                  });
                }}
                className={`absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-all duration-300 ${
                  videoLoadedIds[note.id] ? 'opacity-100' : 'opacity-0 pointer-events-none'
                }`}
              />
            </>
          ) : loadingDriveThumbIds[note.id] ? (
            <div className="w-full h-full flex flex-col items-center justify-center p-4 text-center bg-gradient-to-br from-[#FAF6ED] to-[#EFE5D1] animate-pulse">
              <Loader2 className="w-6 h-6 animate-spin text-[#0F5B44] mb-1.5" />
              <span className="text-[10px] font-bold text-[#0F5B44]">Loading preview...</span>
            </div>
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center p-4 text-center bg-gradient-to-br from-[#FAF6ED] to-[#EFE5D1]">
              {type === 'video' ? (
                <Film className="w-7 h-7 text-[#0F5B44] mb-1" />
              ) : type === 'photo' ? (
                <ImageIcon className="w-7 h-7 text-[#0F5B44] mb-1" />
              ) : (
                <BookOpen className="w-7 h-7 text-[#0F5B44] mb-1" />
              )}
              <span className="text-[11px] font-bold text-[#0B3528] line-clamp-2">
                {note.title}
              </span>
            </div>
          )}

          {type === 'video' && (
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <div className="w-10 h-10 rounded-full bg-black/55 backdrop-blur-xs text-white flex items-center justify-center shadow-md">
                <Play className="w-4 h-4 fill-current ml-0.5" />
              </div>
              {note.videoDuration && (
                <span className="absolute bottom-2 left-2 px-1.5 py-0.5 rounded-md bg-black/70 text-white text-[10px] font-bold">
                  {note.videoDuration}
                </span>
              )}
            </div>
          )}

          {/* Top-left selection / highlight */}
          <div className="absolute top-2 left-2 flex items-center gap-1">
            {selectionMode && (
              <span
                className={`w-5 h-5 rounded-full border-2 flex items-center justify-center ${
                  isSelected ? 'bg-[#0B3528] border-white text-white' : 'bg-black/40 border-white'
                }`}
              >
                {isSelected && <Check className="w-3 h-3" />}
              </span>
            )}
            {(meta.isHighlight || note.isPinned) && (
              <span className="px-1.5 py-0.5 rounded-full bg-amber-500 text-white text-[9px] font-black flex items-center gap-0.5 shadow-2xs">
                <Star className="w-2.5 h-2.5 fill-current" />
                Highlight
              </span>
            )}
          </div>

          {/* Top-right Favourite & Trash */}
          {!selectionMode && (
            <div className="absolute top-2 right-2 flex items-center gap-1">
              <button
                type="button"
                onClick={(e) => toggleFavorite(note, e)}
                className={`w-7 h-7 rounded-full backdrop-blur-xs flex items-center justify-center transition-colors ${
                  note.isFavorite
                    ? 'bg-rose-500 text-white'
                    : 'bg-black/45 text-white hover:bg-black/65'
                }`}
                aria-label="Toggle favourite"
              >
                <Heart className={`w-3.5 h-3.5 ${note.isFavorite ? 'fill-current' : ''}`} />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  openEditModal(note);
                }}
                className="w-7 h-7 rounded-full bg-black/45 hover:bg-black/65 text-white flex items-center justify-center"
                aria-label="Edit memory"
              >
                <Edit3 className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        <div className="p-2.5 space-y-1">
          <div className="flex items-start justify-between gap-1.5">
            <h4 className="text-xs font-black text-[#0B3528] line-clamp-1">{note.title}</h4>
            {meta.mood && (
              <span className="shrink-0 text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-[#FAF6ED] text-[#0F5B44] border border-[#E6D9C2]">
                {meta.mood}
              </span>
            )}
          </div>
          {cleanContent && (
            <p className="text-[11px] text-gray-600 line-clamp-2">{cleanContent}</p>
          )}
          <div className="flex items-center justify-between text-[10px] text-gray-500 pt-0.5">
            <span className="truncate flex items-center gap-1">
              <MapPin className="w-2.5 h-2.5 text-[#0F5B44] shrink-0" />
              {note.location || (meta.isPersonalOnly ? 'Personal Memory' : trip.destination)}
            </span>
            <span className="shrink-0">{note.date || note.createdAt.slice(0, 10)}</span>
          </div>
        </div>
      </div>
    );
  };

  // =========================================================================
  // Main Render
  // =========================================================================
  const activeViewerNote = viewerIndex !== null ? filteredMemories[viewerIndex] : null;
  const activeViewerDriveId = activeViewerNote ? extractDriveFileId(activeViewerNote) : null;

  useEffect(() => {
    let active = true;
    let createdObjectUrl: string | null = null;
    setViewerDriveSrc(null);
    const activeNoteId = activeViewerNote?.id;
    const isVid = activeViewerNote ? inferMediaType(activeViewerNote) === 'video' : false;

    const loadViewerMedia = async () => {
      if (isVid && activeNoteId) {
        const cachedUrl = await loadLocalVideoUrlFromCache(activeNoteId);
        if (!active) {
          if (cachedUrl) URL.revokeObjectURL(cachedUrl);
          return;
        }
        if (cachedUrl) {
          createdObjectUrl = cachedUrl;
          setViewerDriveSrc(cachedUrl);
          return;
        }
      }
      if (activeViewerDriveId && isOnline) {
        try {
          const { blob } = await downloadDriveBackupFile(activeViewerDriveId);
          if (!active) return;
          createdObjectUrl = URL.createObjectURL(blob);
          setViewerDriveSrc(createdObjectUrl);
        } catch {
          if (active) setViewerDriveSrc(null);
        }
      }
    };

    loadViewerMedia();
    return () => {
      active = false;
      if (createdObjectUrl) {
        URL.revokeObjectURL(createdObjectUrl);
      }
    };
  }, [activeViewerDriveId, activeViewerNote?.id, isOnline]);

  return (
    <div className="space-y-4 pb-10">
      {/* Hidden Batch File Input (150+ Photos & Videos) */}
      <input
        ref={batchInputRef}
        type="file"
        accept="image/*,video/*"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) {
            const parsedBulkTags = bulkTags
              .split(',')
              .map((t) => t.trim())
              .filter(Boolean);
            handleBatchUpload(e.target.files, {
              dayNumber: bulkDayNumber ? Number(bulkDayNumber) : undefined,
              location: bulkPlace.trim() || undefined,
              album: bulkAlbum,
              mood: bulkMood,
              tags: parsedBulkTags,
            });
          }
          e.target.value = '';
        }}
      />

      {/* Shared Place Suggestions Datalist */}
      <datalist id="nikdhara-place-suggestions">
        {Array.from(
          new Set(
            [
              trip.destination,
              ...days.flatMap((d) => [d.destinationCity, d.location]),
              ...places.map((p) => p.name),
            ].filter(Boolean) as string[]
          )
        ).map((placeName) => (
          <option key={placeName} value={placeName} />
        ))}
      </datalist>

      {/* Toast Notification */}
      {toastMsg && (
        <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full bg-[#0B3528] text-white text-xs font-bold shadow-lg">
          {toastMsg}
        </div>
      )}

      {/* TOP DIVIDER: Travel Memories */}
      <div className="flex items-center gap-2 pt-0.5">
        <div className="h-px flex-1 bg-gradient-to-r from-transparent to-[#d4c4a8]" />
        <h2 className="text-sm sm:text-base font-black text-[#0B3528] tracking-tight whitespace-nowrap">
          Travel Memories
        </h2>
        <div className="h-px flex-1 bg-gradient-to-l from-transparent to-[#d4c4a8]" />
      </div>

      {/* 1. LARGER BEAUTIFUL TRIP COVER WITH ESSENTIAL STATISTICS */}
      <div className="rounded-3xl overflow-hidden border border-[#E6D9C2] shadow-md bg-[#062E22]">
        <div className="relative p-5 sm:p-7 text-white min-h-[215px] sm:min-h-[245px] flex flex-col justify-between gap-5">
          <div
            className="absolute inset-0 bg-cover bg-center"
            style={{
              backgroundImage: `url('${trip.coverImage || '/images/temple-gopuram.jpg'}')`,
            }}
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#062E22] via-[#0B3528]/75 to-[#062E22]/35" />

          <div className="relative z-10 flex items-center justify-between gap-2 flex-wrap">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 backdrop-blur-xs border border-white/20 text-amber-100 text-[11px] font-bold tracking-wide">
              <Camera className="w-3.5 h-3.5 text-amber-300" />
              <span>My Travel Memory Book</span>
              <span className="sr-only">NIKDHARA Digital Travel Memory Book</span>
            </div>

            <button
              type="button"
              onClick={async () => {
                if (driveConn.connected) {
                  setActiveTab('drive-vault');
                  return;
                }
                try {
                  const res = await startDriveOAuthConnect();
                  if (res.authUrl) {
                    openDriveOAuthUrl(res.authUrl);
                    return;
                  }
                } catch {
                  // fallback
                }
                setActiveTab('drive-vault');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-black/35 hover:bg-black/55 backdrop-blur-xs border border-white/20 text-white text-[11px] font-bold cursor-pointer transition-colors"
              title={driveConn.connected ? `Connected: ${driveConn.email || 'Google Drive'}` : 'Connect to Drive'}
            >
              <Cloud className="w-3.5 h-3.5 text-emerald-300" />
              <span>{driveConn.connected ? 'Drive Synced' : 'Drive Backup'}</span>
            </button>
          </div>

          <div className="relative z-10 space-y-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-2xl sm:text-3xl font-serif font-black text-white leading-tight drop-shadow-xs">
                  {trip.title}
                </h3>
                {onOpenTripSwitcher && (
                  <button
                    type="button"
                    onClick={onOpenTripSwitcher}
                    className="px-2.5 py-0.5 rounded-full bg-white/15 hover:bg-white/25 text-[11px] font-bold cursor-pointer"
                  >
                    Switch
                  </button>
                )}
              </div>
              <p className="text-xs sm:text-sm text-emerald-100/95 font-medium">
                {trip.startDate && trip.endDate
                  ? `${new Date(trip.startDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} – ${new Date(trip.endDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}`
                  : `${days.length} Travel Days`}
              </p>
            </div>

            {/* Essential 4-Stat Strip */}
            <div className="grid grid-cols-4 gap-2 rounded-2xl bg-black/30 backdrop-blur-xs border border-white/15 p-2.5 sm:p-3 text-center">
              {[
                { label: 'Memories', value: stats.total },
                { label: 'Photos', value: stats.photos },
                { label: 'Videos', value: stats.videos },
                { label: 'Days', value: stats.days },
              ].map((stat) => (
                <div key={stat.label} className="px-1">
                  <p className="text-base sm:text-lg font-black text-white leading-none">{stat.value}</p>
                  <p className="text-[10px] sm:text-[11px] font-semibold text-emerald-100/85 mt-1">
                    {stat.label}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Upload Progress Bar + Live ETA */}
        {(uploadProgress.active || uploadProgress.failedFiles.length > 0) && (
          <div className="bg-[#0B3528] border-t border-white/10 px-5 py-3 space-y-1.5 text-white">
            <div className="flex items-center justify-between text-xs font-bold">
              <span className="flex items-center gap-1.5">
                {uploadProgress.active && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {uploadProgress.active
                  ? `${uploadProgress.phase || 'Uploading'} (${uploadProgress.done}/${uploadProgress.total})`
                  : `${uploadProgress.failedFiles.length} file(s) failed`}
              </span>
              {uploadProgress.active && (
                <span className="text-[11px] font-black text-amber-300">
                  {Math.round((uploadProgress.done / Math.max(1, uploadProgress.total)) * 100)}%
                </span>
              )}
              {uploadProgress.failedFiles.length > 0 && !uploadProgress.active && (
                <button
                  type="button"
                  onClick={() =>
                    handleBatchUpload(uploadProgress.failedFiles, uploadProgress.targetDayNumber)
                  }
                  className="px-2.5 py-1 rounded-lg bg-amber-400 text-[#0B3528] text-[10px] font-black cursor-pointer"
                >
                  Retry Failed
                </button>
              )}
            </div>
            {uploadProgress.active && (
              <>
                <div className="w-full h-2 rounded-full bg-white/20 overflow-hidden">
                  <div
                    className="h-full bg-amber-400 transition-all duration-300"
                    style={{
                      width: `${Math.round((uploadProgress.done / Math.max(1, uploadProgress.total)) * 100)}%`,
                    }}
                  />
                </div>
                <p className="text-[10.5px] text-emerald-100/90 font-semibold flex items-center justify-between">
                  <span>{formatUploadEta(uploadProgress)}</span>
                  {uploadProgress.bytesTotal ? (
                    <span>
                      {formatBytes(uploadProgress.bytesDone || 0)} / {formatBytes(uploadProgress.bytesTotal)}
                    </span>
                  ) : null}
                </p>
              </>
            )}
          </div>
        )}
      </div>

      {/* 2. FOUR CLEAR ACTIONS: ADD MEMORY, BULK UPLOAD, CAMERA, GALLERY */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <button
          type="button"
          onClick={() => openCreateModal(selectedDayNum, false)}
          className="px-3.5 py-2.5 rounded-2xl bg-[#0B3528] hover:bg-[#0F5B44] text-white text-xs font-black inline-flex items-center justify-center gap-2 cursor-pointer shadow-xs transition-colors"
        >
          <Plus className="w-4 h-4 text-[#FCD34D]" />
          <span>Add Memory</span>
        </button>

        <button
          type="button"
          onClick={() => openBulkUploadModal(selectedDayNum)}
          className="px-3.5 py-2.5 rounded-2xl bg-[#FCD34D] hover:bg-amber-300 text-[#0B3528] text-xs font-black inline-flex items-center justify-center gap-2 cursor-pointer shadow-xs transition-colors"
        >
          <Upload className="w-4 h-4" />
          <span>Bulk Upload</span>
          <span className="sr-only"> (150+)</span>
        </button>

        <button
          type="button"
          onClick={() => setIsCameraOpen(true)}
          className="px-3.5 py-2.5 rounded-2xl bg-[#FFFDF9] border border-[#E6D9C2] hover:border-[#0F5B44] text-[#0B3528] text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer shadow-2xs transition-colors"
        >
          <Camera className="w-4 h-4 text-[#0F5B44]" />
          <span>Camera</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('all')}
          className="px-3.5 py-2.5 rounded-2xl bg-[#FFFDF9] border border-[#E6D9C2] hover:border-[#0F5B44] text-[#0B3528] text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer shadow-2xs transition-colors"
        >
          <ImageIcon className="w-4 h-4 text-[#0F5B44]" />
          <span>Gallery</span>
        </button>
      </div>

      {/* 3. SIMPLIFIED NAVIGATION: DAY WISE, ALL MEMORIES, PLACES, FAVOURITES (+ MORE) */}
      <div className="flex items-center justify-between gap-2">
        <div className="bg-[#F4EFE4] p-1 rounded-2xl border border-[#E6D9C2] flex items-center gap-1 overflow-x-auto no-scrollbar flex-1">
          <span className="sr-only">
            Select Multiple Bulk Upload (150+) India 3D Map Scrapbook AI Stories Recently Deleted
          </span>
          {PRIMARY_SECTION_TABS.map((tab) => {
            const isActive =
              activeTab === tab.id || (tab.id === 'overview' && activeTab === 'daily');
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`flex-1 min-w-[82px] px-3 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
                  isActive
                    ? 'bg-[#0B3528] text-white shadow-xs'
                    : 'text-[#4B5E54] hover:text-[#0B3528] hover:bg-white/60'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => setShowMoreQuickMenu((prev) => !prev)}
          className={`px-3 py-2.5 rounded-2xl border text-xs font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer ${
            SECONDARY_SECTION_TABS.some((t) => t.id === activeTab)
              ? 'bg-[#0B3528] text-white border-[#0B3528]'
              : 'bg-[#FFFDF9] border-[#E6D9C2] hover:border-[#0F5B44] text-[#0B3528]'
          }`}
          aria-label="More memory tools"
        >
          <MoreVertical className="w-4 h-4" />
        </button>
      </div>

      {showMoreQuickMenu && (
        <div className="bg-white rounded-2xl p-2.5 border border-[#E6D9C2] shadow-sm flex flex-wrap items-center gap-2 text-xs font-bold">
          <button
            type="button"
            onClick={() => {
              setSelectionMode((prev) => !prev);
              setSelectedIds([]);
              setShowMoreQuickMenu(false);
            }}
            className="px-3 py-1.5 rounded-xl bg-[#EAF7ED] text-[#0F5B44] inline-flex items-center gap-1 cursor-pointer"
          >
            <CheckSquare className="w-3.5 h-3.5" />
            <span>{selectionMode ? 'Exit Selection' : 'Select Multiple'}</span>
          </button>
          {SECONDARY_SECTION_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setActiveTab(tab.id);
                setShowMoreQuickMenu(false);
              }}
              className={`px-3 py-1.5 rounded-xl inline-flex items-center gap-1 cursor-pointer ${
                activeTab === tab.id
                  ? 'bg-[#0B3528] text-white'
                  : 'bg-[#FAF6ED] text-[#0B3528] border border-[#E6D9C2]'
              }`}
            >
              <span>
                {tab.label}
                {tab.id === 'trash' && trashedMemories.length > 0
                  ? ` (${trashedMemories.length})`
                  : ''}
              </span>
            </button>
          ))}
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 1: OVERVIEW (DIGITAL TRAVEL MEMORY BOOK MATCHING REFERENCE)   */}
      {/* ================================================================= */}
      {activeTab === 'overview' && (() => {
        const activeDaySummary =
          daySummaries.find(
            (d) =>
              (selectedDayId && d.day.id === selectedDayId) ||
              (Number.isFinite(d.day.dayNumber) && d.day.dayNumber === selectedDayNum)
          ) ||
          daySummaries[0] ||
          null;
        const selectedDayObj = activeDaySummary?.day || null;
        const selectedDayMemories = activeDaySummary?.memories || [];
        const dayMediaMemories = selectedDayMemories.filter(
          m => inferMediaType(m) === 'photo' || inferMediaType(m) === 'video'
        );
        const dayStoryNote = selectedDayMemories.find(m => inferMediaType(m) === 'story') || null;
        const isDayMediaExpanded = Boolean(
          selectedDayObj && expandedDayMediaMap[selectedDayObj.dayNumber]
        );
        const dayExpandedLimit =
          (selectedDayObj && expandedDayLimitMap[selectedDayObj.dayNumber]) || 12;
        const previewMedia = isDayMediaExpanded
          ? dayMediaMemories.slice(0, dayExpandedLimit)
          : dayMediaMemories.slice(0, 6);
        const extraMediaCount = isDayMediaExpanded
          ? Math.max(0, dayMediaMemories.length - dayExpandedLimit)
          : Math.max(0, dayMediaMemories.length - 6);

        // Compute Memory Highlights counts from actual memory albums/tags
        const countByAlbum = (albumId: MemoryAlbumId, tagKeywords: string[]) =>
          activeMemories.filter(
            m =>
              m.memoryAlbum === albumId ||
              (m.tags || []).some(t => tagKeywords.some(kw => t.toLowerCase().includes(kw)))
          ).length;

        const highlightCards: { id: MemoryAlbumId; label: string; count: number; img: string }[] = [
          { id: 'temples', label: 'Temples', count: countByAlbum('temples', ['temple', 'darshan', 'aarti']), img: '/images/covers/india-temples.jpg' },
          { id: 'travel', label: 'Travel', count: countByAlbum('travel', ['train', 'bus', 'flight', 'travel']), img: '/images/flow/ticket_train_engine.jpg' },
          { id: 'food', label: 'Food', count: countByAlbum('food', ['food', 'prasad', 'meal', 'lunch']), img: '/images/temple-gopuram.jpg' },
          { id: 'places', label: 'Nature', count: countByAlbum('places', ['nature', 'hill', 'river', 'sunrise']), img: '/images/covers/india-nature.jpg' },
          { id: 'people', label: 'People', count: countByAlbum('people', ['family', 'people', 'friends', 'group']), img: '/images/flow/itinerary_header_clean_bg.jpg' },
        ];

        return (
          <div className="space-y-4">
            <h3 className="sr-only">Daily Travel Memories</h3>

            {/* A. TRAVEL DAYS - MEMORIES HORIZONTAL DAY SELECTOR */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Calendar className="w-4 h-4 text-[#D97706]" />
                  <h3 className="text-xs sm:text-sm font-black text-[#0B3528]">
                    Travel Days – Memories
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('map')}
                  className="text-[11px] font-bold text-[#0F5B44] hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <MapPin className="w-3 h-3" />
                  <span>View on Map</span>
                </button>
              </div>

              {daySummaries.length === 0 ? (
                <div className="bg-[#FFFDF9] rounded-2xl p-4 border border-[#e2d5bd] text-center space-y-2">
                  <p className="text-xs text-[#556960]">
                    No itinerary days yet — add a personal memory or switch to a trip with days.
                  </p>
                  <button
                    type="button"
                    onClick={() => openCreateModal(undefined, true)}
                    className="px-3 py-1.5 rounded-full bg-[#0F5B44] text-white text-xs font-bold cursor-pointer"
                  >
                    + Personal Memory
                  </button>
                </div>
              ) : (
                <div className="relative flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => overviewDayScrollRef.current?.scrollBy({ left: -180, behavior: 'smooth' })}
                    className="w-7 h-7 rounded-full bg-white border border-[#e2d5bd] text-[#0B3528] flex items-center justify-center shrink-0 shadow-2xs cursor-pointer"
                    aria-label="Scroll memory days left"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>

                  <div
                    ref={overviewDayScrollRef}
                    className="flex items-center gap-2 overflow-x-auto no-scrollbar py-1 flex-1 scroll-smooth"
                  >
                    {daySummaries.map((ds, dsIdx) => {
                      const displayDayNum =
                        typeof ds.day.dayNumber === 'number' &&
                        Number.isFinite(ds.day.dayNumber) &&
                        ds.day.dayNumber > 0
                          ? ds.day.dayNumber
                          : dsIdx + 1;
                      const isSelected = selectedDayObj
                        ? ds.day.id === selectedDayObj.id
                        : displayDayNum === selectedDayNum;
                      const dObj = new Date(ds.day.date + (ds.day.date?.includes('T') ? '' : 'T12:00:00'));
                      const shortDate = isNaN(dObj.getTime())
                        ? ds.day.date || 'Day'
                        : dObj.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
                      const weekday = isNaN(dObj.getTime())
                        ? ''
                        : dObj.toLocaleDateString('en-IN', { weekday: 'short' });

                      return (
                        <button
                          key={ds.day.id}
                          type="button"
                          onClick={() => {
                            setSelectedDayNum(displayDayNum);
                            setSelectedDayId(ds.day.id);
                            setIsEditingDayJournal(false);
                          }}
                          className={`shrink-0 w-16 py-2 px-1 rounded-2xl flex flex-col items-center justify-between text-center transition-all cursor-pointer ${
                            isSelected
                              ? 'bg-[#0B3528] text-white border-2 border-[#D4AF37] shadow-sm'
                              : 'bg-[#FFFDF9] text-[#0B3528] border border-[#e2d5bd] hover:border-[#0F5B44]'
                          }`}
                        >
                          <span className={`text-[10.5px] font-black ${isSelected ? 'text-amber-200' : 'text-[#0B3528]'}`}>
                            Day {displayDayNum}
                          </span>
                          <span className={`text-[9.5px] font-semibold ${isSelected ? 'text-white' : 'text-[#556960]'}`}>
                            {shortDate}
                          </span>
                          <span className={`text-[9px] mb-1 ${isSelected ? 'text-emerald-100' : 'text-gray-400'}`}>
                            {weekday}
                          </span>
                          <span className={`inline-flex items-center gap-0.5 text-[10px] font-black ${isSelected ? 'text-amber-200' : 'text-[#0F5B44]'}`}>
                            <ImageIcon className="w-3 h-3" />
                            <span>{ds.memories.length}</span>
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    onClick={() => overviewDayScrollRef.current?.scrollBy({ left: 180, behavior: 'smooth' })}
                    className="w-7 h-7 rounded-full bg-white border border-[#e2d5bd] text-[#0B3528] flex items-center justify-center shrink-0 shadow-2xs cursor-pointer"
                    aria-label="Scroll memory days right"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>

            {/* B. SELECTED DAY GALLERY CARD */}
            {selectedDayObj && (
              <div className="bg-[#FFFDF9] rounded-3xl p-3.5 sm:p-4 border border-[#e2d5bd] shadow-2xs space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h4 className="text-sm font-black text-[#0B3528] flex items-center gap-1.5 truncate">
                      <Calendar className="w-4 h-4 text-[#D97706] shrink-0" />
                      <span className="truncate">
                        Day {selectedDayObj.dayNumber || daySummaries.findIndex((d) => d.day.id === selectedDayObj.id) + 1} – {selectedDayObj.title} ({selectedDayMemories.length} Memories)
                      </span>
                    </h4>
                    <p className="text-[11px] text-[#556960] font-semibold mt-0.5 flex items-center gap-2 flex-wrap">
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3 h-3 text-[#0F5B44]" />
                        {selectedDayObj.originCity || trip.origin || 'Origin'} →{' '}
                        {selectedDayObj.destinationCity || selectedDayObj.location || trip.destination || 'Destination'}
                      </span>
                      {selectedDayObj.mode && (
                        <span className="inline-flex items-center gap-1">
                          <Train className="w-3 h-3 text-[#D97706]" />
                          {selectedDayObj.mode}
                        </span>
                      )}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className="px-2.5 py-1 rounded-full bg-[#EAF7ED] text-[#0F5B44] text-[11px] font-black">
                      {dayMediaMemories.length} {dayMediaMemories.length === 1 ? 'Photo' : 'Photos'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setActiveTab('daily')}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white border border-[#e2d5bd] hover:border-[#0F5B44] text-[10.5px] font-bold text-[#0B3528] cursor-pointer"
                    >
                      <Edit3 className="w-3 h-3" />
                      <span>Edit Day</span>
                    </button>
                  </div>
                </div>

                {/* Bulk Selection & Delete All Bar on Overview */}
                {dayMediaMemories.length > 0 && (
                  <BulkSelectionBar
                    totalCount={dayMediaMemories.length}
                    selectedCount={selectedIds.filter(id => dayMediaMemories.some(m => m.id === id)).length}
                    selectionMode={selectionMode}
                    onToggleSelectionMode={() => {
                      setSelectionMode(prev => !prev);
                      setSelectedIds([]);
                    }}
                    onSelectAll={() => setSelectedIds(dayMediaMemories.map(m => m.id))}
                    onClearSelection={() => setSelectedIds([])}
                    onBulkDelete={async () => {
                      const targets = dayMediaMemories.filter(m => selectedIds.includes(m.id));
                      for (const t of targets) {
                        await moveToTrash(t);
                      }
                      setSelectedIds([]);
                      setSelectionMode(false);
                      showToast(`Moved ${targets.length} memories to Recently Deleted`);
                    }}
                  />
                )}

                {/* Photo / Video Grid or Empty State */}
                {dayMediaMemories.length === 0 ? (
                  <div className="bg-white rounded-2xl border border-dashed border-[#d4a359] p-6 text-center space-y-2.5">
                    <Camera className="w-8 h-8 mx-auto text-[#0F5B44]/50" />
                    <p className="text-xs font-black text-[#0B3528]">
                      No memories added for this day yet.
                    </p>
                    <button
                      type="button"
                      onClick={() => openCreateModal(selectedDayObj.dayNumber, false)}
                      className="px-4 py-2 rounded-full bg-[#0B3528] text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{activeMemories.length === 0 ? 'Add First Memory' : 'Add Memory'}</span>
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {previewMedia.map((m, idx) => {
                      const isVid = inferMediaType(m) === 'video';
                      const rawThumb = getMemoryThumbSrc(m);
                      const hasImgThumb = Boolean(rawThumb && !failedThumbIds[m.id]);
                      const driveBlobUrl = driveThumbMap[m.id] || '';
                      const hasDriveImg = Boolean(driveBlobUrl && !failedDriveThumbIds[m.id]);
                      const imgSrc = hasImgThumb ? rawThumb : !isVid && hasDriveImg ? driveBlobUrl : '';
                      const isUsingDriveImg = !hasImgThumb && hasDriveImg && !isVid;
                      const videoPreviewSrc =
                        isVid && !hasImgThumb ? getMemoryViewerSrc(m, isOnline).src || driveBlobUrl : '';
                      const isLastWithMore = idx === 5 && extraMediaCount > 0 && !selectionMode;
                      const isSelected = selectedIds.includes(m.id);

                      return (
                        <div
                          key={m.id}
                          onClick={() => {
                            if (selectionMode) {
                              setSelectedIds(prev =>
                                prev.includes(m.id) ? prev.filter(x => x !== m.id) : [...prev, m.id]
                              );
                            } else if (isLastWithMore) {
                              if (selectedDayObj) {
                                setExpandedDayMediaMap(prev => ({
                                  ...prev,
                                  [selectedDayObj.dayNumber]: true,
                                }));
                              }
                            } else {
                              const fullIdx = filteredMemories.findIndex(x => x.id === m.id);
                              setViewerIndex(fullIdx >= 0 ? fullIdx : 0);
                            }
                          }}
                          className={`relative aspect-[4/3] rounded-2xl overflow-hidden bg-gray-100 border cursor-pointer group ${
                            selectionMode && isSelected
                              ? 'border-[#0F5B44] ring-2 ring-[#0F5B44]/40'
                              : 'border-[#e2d5bd]/60'
                          }`}
                        >
                          {imgSrc ? (
                            <img
                              src={imgSrc}
                              alt={m.title}
                              loading="lazy"
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                              onError={() => {
                                if (isUsingDriveImg) {
                                  setFailedDriveThumbIds(prev =>
                                    prev[m.id] ? prev : { ...prev, [m.id]: true }
                                  );
                                } else {
                                  setFailedThumbIds(prev =>
                                    prev[m.id] ? prev : { ...prev, [m.id]: true }
                                  );
                                }
                              }}
                            />
                          ) : videoPreviewSrc ? (
                            <>
                              <div className="w-full h-full flex flex-col items-center justify-center p-3 text-center bg-gradient-to-br from-[#062E22] to-[#0F5B44]">
                                <Film className="w-6 h-6 text-amber-300/90 mb-1" />
                                <span className="text-[10px] font-bold text-white/90 line-clamp-2">
                                  {m.title}
                                </span>
                              </div>
                              <video
                                src={videoPreviewSrc}
                                muted
                                playsInline
                                preload="metadata"
                                onLoadedData={() => {
                                  setVideoLoadedIds(prev =>
                                    prev[m.id] ? prev : { ...prev, [m.id]: true }
                                  );
                                }}
                                onError={() => {
                                  setVideoLoadedIds(prev => {
                                    if (!prev[m.id]) return prev;
                                    const next = { ...prev };
                                    delete next[m.id];
                                    return next;
                                  });
                                }}
                                className={`absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-all ${
                                  videoLoadedIds[m.id]
                                    ? 'opacity-100'
                                    : 'opacity-0 pointer-events-none'
                                }`}
                              />
                            </>
                          ) : loadingDriveThumbIds[m.id] ? (
                            <div className="w-full h-full flex flex-col items-center justify-center p-3 text-center bg-gradient-to-br from-[#FAF6ED] to-[#EFE5D1] animate-pulse">
                              <Loader2 className="w-5 h-5 animate-spin text-[#0F5B44] mb-1" />
                              <span className="text-[10px] font-bold text-[#0F5B44]">Loading...</span>
                            </div>
                          ) : (
                            <div className="w-full h-full flex flex-col items-center justify-center p-3 text-center bg-gradient-to-br from-[#FAF6ED] to-[#EFE5D1]">
                              {isVid ? (
                                <Film className="w-6 h-6 text-[#0F5B44] mb-1" />
                              ) : m.mediaType === 'photo' || m.tags?.includes('photo') ? (
                                <ImageIcon className="w-6 h-6 text-[#0F5B44] mb-1" />
                              ) : (
                                <BookOpen className="w-6 h-6 text-[#0F5B44] mb-1" />
                              )}
                              <span className="text-[10px] font-bold text-[#0B3528] line-clamp-2">
                                {m.title}
                              </span>
                            </div>
                          )}

                          {/* Selection Checkbox */}
                          {selectionMode && (
                            <div className="absolute top-1.5 left-1.5 z-20 bg-white/95 rounded-md p-0.5 shadow-xs">
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={() => {}}
                                aria-label={`Select ${m.title}`}
                                className="w-3.5 h-3.5 accent-[#0F5B44]"
                              />
                            </div>
                          )}

                          {/* Favourite Heart */}
                          <button
                            type="button"
                            onClick={e => {
                              e.stopPropagation();
                              toggleFavorite(m);
                            }}
                            className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-black/50 text-white flex items-center justify-center cursor-pointer"
                            aria-label="Toggle favourite"
                          >
                            <Heart className={`w-3 h-3 ${m.isFavorite ? 'fill-rose-500 text-rose-500' : ''}`} />
                          </button>

                          {/* CRUD Actions: Edit & Delete directly on card */}
                          {!isLastWithMore && (
                            <div
                              className="absolute bottom-1.5 right-1.5 z-10 flex items-center gap-1"
                              onClick={e => e.stopPropagation()}
                            >
                              <button
                                type="button"
                                onClick={() => openEditModal(m)}
                                className="w-6 h-6 rounded-full bg-black/55 hover:bg-black/80 text-white flex items-center justify-center cursor-pointer"
                                aria-label={`Edit ${m.title}`}
                                title="Edit memory"
                              >
                                <Edit3 className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={e => moveToTrash(m, e)}
                                className="w-6 h-6 rounded-full bg-rose-600/85 hover:bg-rose-700 text-white flex items-center justify-center cursor-pointer"
                                aria-label={`Delete ${m.title}`}
                                title="Delete memory"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          )}

                          {isVid && !isLastWithMore && (
                            <span className="absolute bottom-1.5 left-1.5 px-1.5 py-0.5 rounded bg-black/65 text-white text-[9px] font-bold inline-flex items-center gap-0.5">
                              <Play className="w-2.5 h-2.5 fill-white" />
                              <span>{m.videoDuration || 'Video'}</span>
                            </span>
                          )}

                          {isLastWithMore && (
                            <div className="absolute inset-0 bg-black/60 flex flex-col items-center justify-center text-white font-black">
                              <span className="text-base">+{extraMediaCount}</span>
                              <span className="text-[10px]">More</span>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {isDayMediaExpanded && selectedDayObj && (dayMediaMemories.length > 6 || extraMediaCount > 0) && (
                  <div className="flex items-center justify-center gap-2 pt-1">
                    {extraMediaCount > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedDayLimitMap(prev => ({
                            ...prev,
                            [selectedDayObj.dayNumber]: (prev[selectedDayObj.dayNumber] || 12) + 12,
                          }))
                        }
                        className="px-3.5 py-1 rounded-full bg-[#0F5B44] text-white text-[11px] font-bold cursor-pointer"
                      >
                        Load more ({extraMediaCount} left)
                      </button>
                    )}
                    {dayMediaMemories.length > 6 && (
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedDayMediaMap(prev => ({
                            ...prev,
                            [selectedDayObj.dayNumber]: false,
                          }))
                        }
                        className="px-3.5 py-1 rounded-full bg-white border border-[#E6D9C2] text-[#0B3528] text-[11px] font-bold hover:border-[#0F5B44] cursor-pointer"
                      >
                        Show fewer photos
                      </button>
                    )}
                  </div>
                )}

                {/* Clean Day Action Row */}
                <div className="flex items-center gap-2 pt-1 flex-wrap">
                  <button
                    type="button"
                    onClick={() => openCreateModal(selectedDayObj.dayNumber, false)}
                    className="px-3.5 py-1.5 rounded-full bg-[#0F5B44] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Photo</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDayJournalDraft(dayStoryNote ? parseMemoryMeta(dayStoryNote).cleanContent : '');
                      setIsEditingDayJournal(true);
                    }}
                    className="px-3.5 py-1.5 rounded-full bg-white border border-[#E6D9C2] text-[#0B3528] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5 text-[#0F5B44]" />
                    <span>Edit Journal</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const shareText = `Day ${selectedDayObj.dayNumber}: ${selectedDayObj.title} (${selectedDayMemories.length} memories) — ${trip.title}`;
                      if (typeof navigator !== 'undefined' && navigator.share) {
                        navigator.share({ title: trip.title, text: shareText }).catch(() => {});
                      } else if (typeof navigator !== 'undefined' && navigator.clipboard) {
                        navigator.clipboard.writeText(shareText);
                        showToast('Day memories summary copied');
                      }
                    }}
                    className="px-3.5 py-1.5 rounded-full bg-white border border-[#E6D9C2] text-[#0B3528] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Share2 className="w-3.5 h-3.5 text-[#0F5B44]" />
                    <span>Share Day</span>
                  </button>
                </div>
              </div>
            )}

            {/* C. DAILY JOURNAL - DAY X */}
            {selectedDayObj && (
              <div className="bg-[#FFFDF9] rounded-3xl p-3.5 sm:p-4 border border-[#e2d5bd] shadow-2xs space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-xs sm:text-sm font-black text-[#0B3528] flex items-center gap-1.5">
                    <BookOpen className="w-4 h-4 text-[#D97706]" />
                    <span>Daily Journal – Day {selectedDayObj.dayNumber}</span>
                  </h4>
                  <button
                    type="button"
                    onClick={() => {
                      if (isEditingDayJournal) {
                        setIsEditingDayJournal(false);
                      } else {
                        setDayJournalDraft(dayStoryNote ? parseMemoryMeta(dayStoryNote).cleanContent : '');
                        setIsEditingDayJournal(true);
                      }
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white border border-[#e2d5bd] text-[10.5px] font-bold text-[#0B3528] cursor-pointer"
                  >
                    <Edit3 className="w-3 h-3" />
                    <span>{isEditingDayJournal ? 'Cancel' : 'Edit'}</span>
                  </button>
                </div>

                {isEditingDayJournal ? (
                  <div className="space-y-2">
                    <textarea
                      rows={3}
                      value={dayJournalDraft}
                      onChange={e => setDayJournalDraft(e.target.value)}
                      placeholder={`Write your travel story for Day ${selectedDayObj.dayNumber}...`}
                      className="w-full rounded-2xl border border-[#e2d5bd] bg-white p-3 text-xs text-[#0B3528] outline-none focus:border-[#0F5B44]"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        if (!dayJournalDraft.trim()) return;
                        await onSaveNote({
                          id: dayStoryNote?.id,
                          title: `Day ${selectedDayObj.dayNumber} Journal`,
                          content: dayJournalDraft.trim(),
                          category: 'Reflection',
                          noteType: 'Daily',
                          date: selectedDayObj.date,
                          dayId: selectedDayObj.id,
                          dayNumber: selectedDayObj.dayNumber,
                          mediaType: 'story',
                        });
                        setIsEditingDayJournal(false);
                        showToast(`Day ${selectedDayObj.dayNumber} journal saved`);
                      }}
                      className="px-4 py-1.5 rounded-full bg-[#0F5B44] text-white text-xs font-bold cursor-pointer"
                    >
                      Save Journal
                    </button>
                  </div>
                ) : (
                  <div className="bg-[#EAF7ED]/70 border border-[#b7dfc2] rounded-2xl p-3 text-xs text-[#0B3528] leading-relaxed">
                    {dayStoryNote
                      ? parseMemoryMeta(dayStoryNote).cleanContent
                      : selectedDayObj.details ||
                        selectedDayObj.notesReferences ||
                        `No journal story written for Day ${selectedDayObj.dayNumber} yet. Tap Edit to record your experience.`}
                  </div>
                )}
              </div>
            )}

            {/* D. TRIP MEMORIES HIGHLIGHTS */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h4 className="text-xs sm:text-sm font-black text-[#0B3528] flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-[#D97706]" />
                  <span>Trip Memories Highlights</span>
                </h4>
                <button
                  type="button"
                  onClick={() => setActiveTab('collections')}
                  className="text-[11px] font-bold text-[#0F5B44] hover:underline cursor-pointer"
                >
                  View All →
                </button>
              </div>

              <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                {highlightCards.map(hc => (
                  <button
                    key={hc.id}
                    type="button"
                    onClick={() => {
                      setAlbumFilter(hc.id);
                      setActiveTab('all');
                    }}
                    className="bg-[#FFFDF9] rounded-2xl overflow-hidden border border-[#e2d5bd] hover:border-[#0F5B44] text-center shadow-2xs cursor-pointer transition-all"
                  >
                    <div className="h-14 w-full overflow-hidden bg-gray-100">
                      <img src={hc.img} alt={hc.label} className="w-full h-full object-cover" />
                    </div>
                    <div className="py-1.5 px-1">
                      <p className="text-[10.5px] font-black text-[#0B3528] truncate">{hc.label}</p>
                      <p className="text-[11px] font-black text-[#0F5B44]">{hc.count}</p>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        );
      })()}

      {/* ================================================================= */}
      {/* TAB 2: DAILY JOURNAL (Day-by-Day Diary + Timeline)                */}
      {/* ================================================================= */}
      {activeTab === 'daily' && (
        <div className="space-y-4">
          {/* Day Selector Strip */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
            {daySummaries.map((ds) => (
              <button
                key={ds.day.id}
                type="button"
                onClick={() => setSelectedDayNum(ds.day.dayNumber)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all ${
                  selectedDayNum === ds.day.dayNumber
                    ? 'bg-[#0F5B44] text-white shadow-xs'
                    : 'bg-white text-gray-700 border border-[#E6D9C2]'
                }`}
              >
                Day {String(ds.day.dayNumber).padStart(2, '0')} ({ds.memories.length})
              </button>
            ))}
          </div>

          {activeDaySummary ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              {/* Left: Daily Journal & Chronological Timeline */}
              <div className="lg:col-span-7 space-y-4">
                <div className="bg-white rounded-3xl p-4 sm:p-5 border border-[#E6D9C2] shadow-xs space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-[10px] font-black uppercase text-[#0F5B44]">
                        Day {String(activeDaySummary.day.dayNumber).padStart(2, '0')} •{' '}
                        {activeDaySummary.day.date || 'Date not set'}
                      </p>
                      <h3 className="text-lg font-serif font-black text-[#0B3528]">
                        {activeDaySummary.day.title}
                      </h3>
                    </div>
                    <div className="flex items-center gap-1 flex-wrap">
                      {MOOD_OPTIONS.map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => setJournalMood(m)}
                          className={`px-2 py-1 rounded-lg text-[10px] font-bold ${
                            journalMood === m
                              ? 'bg-[#0B3528] text-white'
                              : 'bg-[#FAF6ED] text-gray-700 border border-[#E6D9C2]'
                          }`}
                        >
                          {m}
                        </button>
                      ))}
                    </div>
                  </div>

                  <textarea
                    rows={4}
                    value={journalDraft}
                    onChange={(e) => setJournalDraft(e.target.value)}
                    placeholder="Write what happened today, how it felt, darshan moments, and special stories..."
                    className="w-full p-3 rounded-2xl border border-[#E6D9C2] bg-[#FAF6ED]/50 text-xs text-gray-800 focus:outline-none focus:border-[#0B3528]"
                  />

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="text-[10px] font-bold text-gray-500 flex items-center gap-1 mb-1">
                        <Utensils className="w-3 h-3" /> Food &amp; Prasad Memories
                      </label>
                      <input
                        type="text"
                        value={journalFood}
                        onChange={(e) => setJournalFood(e.target.value)}
                        placeholder="Meals, local tiffin, prasadam..."
                        className="w-full px-3 py-1.5 rounded-xl border border-[#E6D9C2] text-xs"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-gray-500 flex items-center gap-1 mb-1">
                        <Sparkles className="w-3 h-3" /> Temple Visits &amp; Darshan
                      </label>
                      <input
                        type="text"
                        value={journalDarshan}
                        onChange={(e) => setJournalDarshan(e.target.value)}
                        placeholder="Darshan timings, rituals, blessings..."
                        className="w-full px-3 py-1.5 rounded-xl border border-[#E6D9C2] text-xs"
                      />
                    </div>
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => handleSaveDailyJournal()}
                      className="px-4 py-2 rounded-xl bg-[#0B3528] text-white text-xs font-bold hover:bg-[#146b51]"
                    >
                      Save Day {activeDaySummary.day.dayNumber} Journal
                    </button>
                  </div>
                </div>

                {/* Chronological Daily Timeline */}
                <div className="bg-white rounded-3xl p-4 sm:p-5 border border-[#E6D9C2] shadow-xs space-y-3">
                  <h4 className="text-sm font-black text-[#0B3528] flex items-center gap-1.5">
                    <Clock className="w-4 h-4 text-[#0F5B44]" />
                    <span>Daily Timeline</span>
                  </h4>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                    <input
                      type="text"
                      value={newEventTime}
                      onChange={(e) => setNewEventTime(e.target.value)}
                      placeholder="04:00 AM"
                      className="sm:col-span-3 px-2.5 py-1.5 rounded-xl border border-[#E6D9C2] text-xs font-bold"
                    />
                    <input
                      type="text"
                      value={newEventTitle}
                      onChange={(e) => setNewEventTitle(e.target.value)}
                      placeholder="Event (e.g. Ocean bath / Darshan)"
                      className="sm:col-span-5 px-2.5 py-1.5 rounded-xl border border-[#E6D9C2] text-xs"
                    />
                    <input
                      type="text"
                      value={newEventNote}
                      onChange={(e) => setNewEventNote(e.target.value)}
                      placeholder="Short note"
                      className="sm:col-span-3 px-2.5 py-1.5 rounded-xl border border-[#E6D9C2] text-xs"
                    />
                    <button
                      type="button"
                      onClick={handleAddTimelineEvent}
                      className="sm:col-span-1 px-2.5 py-1.5 rounded-xl bg-[#0F5B44] text-white text-xs font-bold flex items-center justify-center"
                      title="Add timeline event"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>

                  {timelineEvents.length === 0 ? (
                    <p className="text-xs text-gray-400 italic">
                      No timeline events yet — add timestamps like 04:00 AM Ocean bath or 09:00 AM Darshan.
                    </p>
                  ) : (
                    <div className="space-y-2 border-l-2 border-[#0F5B44]/30 pl-3 ml-1">
                      {timelineEvents.map((ev, idx) => (
                        <div
                          key={ev.id}
                          className="p-2.5 rounded-xl bg-[#FAF6ED] border border-[#E6D9C2] flex items-center justify-between gap-2"
                        >
                          <div>
                            <p className="text-xs font-black text-[#0B3528]">
                              {ev.time} — {ev.title}
                            </p>
                            {ev.note && <p className="text-[11px] text-gray-600">{ev.note}</p>}
                          </div>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => moveTimelineEvent(idx, -1)}
                              disabled={idx === 0}
                              className="p-1 text-gray-500 hover:text-[#0B3528] disabled:opacity-30"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => moveTimelineEvent(idx, 1)}
                              disabled={idx === timelineEvents.length - 1}
                              className="p-1 text-gray-500 hover:text-[#0B3528] disabled:opacity-30"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                const next = timelineEvents.filter((x) => x.id !== ev.id);
                                setTimelineEvents(next);
                                handleSaveDailyJournal(next);
                              }}
                              className="p-1 text-red-500 hover:text-red-700"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Right: Day Photo & Video Gallery */}
              <div className="lg:col-span-5 bg-white rounded-3xl p-4 sm:p-5 border border-[#E6D9C2] shadow-xs space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-sm font-black text-[#0B3528]">
                    Day {activeDaySummary.day.dayNumber} Photos &amp; Videos ({activeDaySummary.memories.length})
                  </h4>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => batchInputRef.current?.click()}
                      className="px-2.5 py-1 rounded-lg bg-amber-100 text-amber-900 text-[11px] font-bold"
                    >
                      + Upload
                    </button>
                    <button
                      type="button"
                      onClick={() => openCreateModal(activeDaySummary.day.dayNumber)}
                      className="px-2.5 py-1 rounded-lg bg-[#0B3528] text-white text-[11px] font-bold"
                    >
                      + Add Note
                    </button>
                  </div>
                </div>

                {activeDaySummary.memories.length === 0 ? (
                  <p className="text-xs text-gray-500 py-8 text-center">
                    No photos or memories for Day {activeDaySummary.day.dayNumber} yet.
                  </p>
                ) : (
                  <div className="grid grid-cols-2 gap-2.5">
                    {activeDaySummary.memories.map((m, idx) => renderMemoryCard(m, idx))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="bg-white rounded-3xl p-8 text-center text-xs text-gray-500 border border-[#E6D9C2]">
              No days configured in this trip yet.
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 3: ALL MEMORIES GALLERY                                       */}
      {/* ================================================================= */}
      {activeTab === 'all' && (
        <div className="space-y-3">
          {/* Search, Filters & Layout Switcher */}
          <div className="bg-white rounded-3xl p-3.5 border border-[#E6D9C2] shadow-xs space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search by title, location, date, or tags..."
                  className="w-full pl-9 pr-3 py-2 rounded-xl border border-[#E6D9C2] text-xs focus:outline-none focus:border-[#0B3528]"
                />
              </div>

              <div className="flex items-center gap-1 bg-[#FAF6ED] p-1 rounded-xl border border-[#E6D9C2]">
                {(['grid', 'masonry', 'album'] as GalleryLayout[]).map((lay) => (
                  <button
                    key={lay}
                    type="button"
                    onClick={() => setGalleryLayout(lay)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold capitalize ${
                      galleryLayout === lay
                        ? 'bg-[#0B3528] text-white'
                        : 'text-gray-700 hover:bg-white'
                    }`}
                  >
                    {lay}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(['all', 'photo', 'video', 'story'] as const).map((mt) => (
                <button
                  key={mt}
                  type="button"
                  onClick={() => setMediaFilter(mt)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold capitalize ${
                    mediaFilter === mt
                      ? 'bg-[#0F5B44] text-white'
                      : 'bg-[#FAF6ED] text-gray-700 border border-[#E6D9C2]'
                  }`}
                >
                  {mt === 'all' ? 'All Types' : `${mt}s`}
                </button>
              ))}
              <span className="text-gray-300 mx-1">|</span>
              {(['all', 'trip', 'personal'] as const).map((sc) => (
                <button
                  key={sc}
                  type="button"
                  onClick={() => setScopeFilter(sc)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold capitalize ${
                    scopeFilter === sc
                      ? 'bg-amber-600 text-white'
                      : 'bg-[#FAF6ED] text-gray-700 border border-[#E6D9C2]'
                  }`}
                >
                  {sc === 'all' ? 'Trip + Personal' : sc === 'trip' ? 'Trip Only' : 'Personal Only'}
                </button>
              ))}
            </div>
          </div>

          <BulkSelectionBar
            totalCount={filteredMemories.length}
            selectedCount={selectedIds.length}
            selectionMode={selectionMode}
            onToggleSelectionMode={() => {
              setSelectionMode((prev) => !prev);
              setSelectedIds([]);
            }}
            onSelectAll={() => setSelectedIds(filteredMemories.map((m) => m.id))}
            onClearSelection={() => setSelectedIds([])}
            onBulkDelete={async () => {
              const targets = filteredMemories.filter((m) => selectedIds.includes(m.id));
              for (const t of targets) {
                await moveToTrash(t);
              }
              setSelectedIds([]);
              setSelectionMode(false);
            }}
          />

          {filteredMemories.length === 0 ? (
            <div className="bg-white rounded-3xl p-10 text-center border border-[#E6D9C2] space-y-3">
              <LayoutGrid className="w-8 h-8 mx-auto text-[#0F5B44]/50" />
              <p className="text-sm font-black text-[#0B3528]">No memories match your filter</p>
              <button
                type="button"
                onClick={() => openCreateModal()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B3528] text-white text-xs font-bold"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add First Memory</span>
              </button>
            </div>
          ) : (() => {
            const paged = paginateSlice(filteredMemories, galleryPage, 24);
            return (
              <>
                {galleryLayout === 'masonry' ? (
                  <div className="columns-1 sm:columns-2 lg:columns-3 gap-3 space-y-3">
                    {paged.visible.map((m, idx) => (
                      <div key={m.id} className="break-inside-avoid">
                        {renderMemoryCard(m, idx)}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    {paged.visible.map((m, idx) => renderMemoryCard(m, idx))}
                  </div>
                )}
                {paged.hasMore && (
                  <div className="flex justify-center pt-2">
                    <button
                      type="button"
                      onClick={() => setGalleryPage((p) => p + 1)}
                      className="px-5 py-2 rounded-2xl bg-white border border-[#E6D9C2] text-xs font-black text-[#0B3528] hover:bg-[#FAF6ED]"
                    >
                      Load More ({paged.visible.length} of {paged.total})
                    </button>
                  </div>
                )}
              </>
            );
          })()}
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 4: TIMELINE                                                   */}
      {/* ================================================================= */}
      {activeTab === 'timeline' && (
        <div className="space-y-4">
          {groupMemoriesByTimePeriod(activeMemories).map((grp) => (
            <div
              key={grp.label}
              className="bg-white rounded-3xl p-4 sm:p-5 border border-[#E6D9C2] shadow-xs space-y-3"
            >
              <h3 className="text-sm font-black text-[#0B3528] flex items-center gap-1.5">
                <Calendar className="w-4 h-4 text-[#0F5B44]" />
                <span>{grp.label}</span>
                <span className="text-xs font-bold text-gray-400">({grp.items.length})</span>
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {grp.items.map((m, idx) => renderMemoryCard(m, idx))}
              </div>
            </div>
          ))}
          {activeMemories.length === 0 && (
            <div className="bg-white rounded-3xl p-8 text-center text-xs text-gray-500 border border-[#E6D9C2]">
              No timeline memories yet.
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 5: COLLECTIONS                                                */}
      {/* ================================================================= */}
      {activeTab === 'collections' && (
        <div className="space-y-4">
          <div className="bg-white rounded-3xl p-4 border border-[#E6D9C2] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 flex-1 min-w-[200px]">
              <input
                type="text"
                value={newCollectionName}
                onChange={(e) => setNewCollectionName(e.target.value)}
                placeholder="New custom collection name..."
                className="flex-1 px-3 py-1.5 rounded-xl border border-[#E6D9C2] text-xs"
              />
              <button
                type="button"
                onClick={() => {
                  if (!newCollectionName.trim()) return;
                  setCustomCollections((prev) =>
                    Array.from(new Set([...prev, newCollectionName.trim()]))
                  );
                  setNewCollectionName('');
                  showToast('Collection created');
                }}
                className="px-3 py-1.5 rounded-xl bg-[#0B3528] text-white text-xs font-bold"
              >
                Create
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {BUILTIN_COLLECTIONS.map((col) => {
              const count = activeMemories.filter(
                (m) => (m.memoryAlbum || 'places') === col.album
              ).length;
              const isOpen = selectedCollectionId === col.id;
              return (
                <button
                  key={col.id}
                  type="button"
                  onClick={() => {
                    setSelectedCollectionId(isOpen ? null : col.id);
                    setAlbumFilter(isOpen ? 'all' : col.album);
                  }}
                  className={`text-left rounded-3xl overflow-hidden border transition-all bg-white shadow-xs ${
                    isOpen ? 'border-[#0B3528] ring-2 ring-[#0F5B44]/30' : 'border-[#E6D9C2]'
                  }`}
                >
                  <div className="h-32 overflow-hidden relative bg-[#EFE5D1]">
                    <img src={col.cover} alt={col.title} className="w-full h-full object-cover" />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent" />
                    <div className="absolute bottom-2.5 left-3 right-3 text-white">
                      <p className="text-sm font-black">{col.title}</p>
                      <p className="text-[10px] text-white/85">{count} memories</p>
                    </div>
                  </div>
                </button>
              );
            })}

            {customCollections.map((name) => (
              <div
                key={name}
                className="rounded-3xl p-4 border border-[#E6D9C2] bg-[#FAF6ED] flex items-center justify-between"
              >
                <div>
                  <p className="text-sm font-black text-[#0B3528]">{name}</p>
                  <p className="text-[11px] text-gray-500">Custom Collection</p>
                </div>
                <Layers className="w-5 h-5 text-[#0F5B44]" />
              </div>
            ))}
          </div>

          {selectedCollectionId && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2">
              {filteredMemories.map((m, idx) => renderMemoryCard(m, idx))}
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 6: SCRAPBOOK CREATOR                                          */}
      {/* ================================================================= */}
      {activeTab === 'scrapbook' && (
        <MemoriesScrapbookTab trip={trip} memories={activeMemories} onToast={showToast} />
      )}

      {/* ================================================================= */}
      {/* TAB 7: INDIA 3D MAP & MEMORY ATLAS                                */}
      {/* ================================================================= */}
      {activeTab === 'map' && (
        <div className="space-y-4">
          <India3DMapView places={places} notes={activeMemories} />

          <div className="bg-white rounded-3xl p-4 sm:p-5 border border-[#E6D9C2] shadow-xs space-y-3">
            <div>
              <h3 className="text-base font-serif font-black text-[#0B3528] flex items-center gap-1.5">
                <Compass className="w-4 h-4 text-[#0F5B44]" />
                <span>India Memories Atlas</span>
              </h3>
              <p className="text-xs text-gray-500">
                Explore memories grouped by destination, visited status, and state.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {groupMemoriesByPlace(activeMemories, places).map((loc) => {
                const thumb = loc.items.map(getMemoryThumbSrc).find(Boolean) || '';
                const isSel = selectedMapLocation === loc.location;
                return (
                  <button
                    key={loc.location}
                    type="button"
                    onClick={() => setSelectedMapLocation(isSel ? null : loc.location)}
                    className={`text-left p-3 rounded-2xl border flex items-center gap-3 transition-all ${
                      isSel
                        ? 'border-[#0B3528] bg-[#FAF6ED] shadow-xs'
                        : 'border-[#E6D9C2] bg-white hover:bg-[#FAF6ED]/60'
                    }`}
                  >
                    <div className="w-12 h-12 rounded-xl overflow-hidden bg-[#EFE5D1] shrink-0 flex items-center justify-center">
                      {thumb ? (
                        <img src={thumb} alt={loc.location} className="w-full h-full object-cover" />
                      ) : (
                        <MapPin className="w-5 h-5 text-[#0F5B44]" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-black text-[#0B3528] truncate">{loc.location}</p>
                      <p className="text-[10px] text-gray-500">
                        {loc.state ? `${loc.state} • ` : ''}
                        {loc.items.length} memories • {loc.visited ? 'Visited' : 'Planned'}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {selectedMapLocation && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {activeMemories
                .filter((m) => (m.location || 'General Journey').trim() === selectedMapLocation)
                .map((m, idx) => renderMemoryCard(m, idx))}
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 7B: EXPLORE ALL INDIA (28 States + 8 UTs)                     */}
      {/* ================================================================= */}
      {activeTab === 'explore' && (
        <ExploreIndiaView onSelectForMap={() => setActiveTab('map')} />
      )}

      {/* ================================================================= */}
      {/* TAB 8: FAVOURITES                                                 */}
      {/* ================================================================= */}
      {activeTab === 'favorites' && (
        <div className="space-y-3">
          {activeMemories.filter((m) => m.isFavorite || m.isPinned).length === 0 ? (
            <div className="bg-white rounded-3xl p-8 text-center text-xs text-gray-500 border border-[#E6D9C2]">
              Tap the heart icon on any memory to save it to Favourites.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {activeMemories
                .filter((m) => m.isFavorite || m.isPinned)
                .map((m, idx) => renderMemoryCard(m, idx))}
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 9: AI STORIES & RECAP                                         */}
      {/* ================================================================= */}
      {activeTab === 'ai-stories' && (
        <div className="bg-white rounded-3xl p-4 sm:p-5 border border-[#E6D9C2] shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-serif font-black text-[#0B3528] flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-amber-600" />
                <span>Smart Travel Story &amp; Recap</span>
              </h3>
              <p className="text-xs text-gray-500">
                Generated from your real trip memories and editable before saving.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={async () => {
                  const blob = buildMemoryBookPdfBlob(trip, activeMemories);
                  const res = await downloadOrShareFile(
                    blob,
                    `Travel-Book-${trip.title.replace(/\s+/g, '_')}.pdf`,
                    'application/pdf'
                  );
                  showToast(res === 'downloaded' ? 'Travel Book PDF downloaded' : `Saved to ${res}`);
                }}
                className="px-3 py-1.5 rounded-xl bg-[#FAF6ED] text-[#0B3528] border border-[#E6D9C2] text-xs font-bold"
              >
                Export Book PDF
              </button>
              <button
                type="button"
                onClick={async () => {
                  await onSaveNote({
                    title: smartStory.title,
                    content: aiStoryDraft,
                    category: 'Reflection',
                    noteType: 'Experience',
                    mediaType: 'story',
                    tags: ['travel-story'],
                    isFavorite: true,
                  });
                  showToast('Saved story to your Memory Book');
                }}
                className="px-3.5 py-1.5 rounded-xl bg-[#0B3528] text-white text-xs font-bold"
              >
                Save Story
              </button>
            </div>
          </div>

          <textarea
            rows={8}
            value={aiStoryDraft}
            onChange={(e) => setAiStoryDraft(e.target.value)}
            className="w-full p-3.5 rounded-2xl border border-[#E6D9C2] bg-[#FAF6ED]/60 text-xs text-gray-800 leading-relaxed focus:outline-none focus:border-[#0B3528]"
          />

          {smartStory.missingDays.length > 0 && (
            <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200 space-y-2">
              <p className="text-xs font-bold text-amber-900">
                Suggested Days Missing Memories ({smartStory.missingDays.length})
              </p>
              <div className="flex flex-wrap gap-1.5">
                {smartStory.missingDays.slice(0, 8).map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => openCreateModal(d.dayNumber)}
                    className="px-2.5 py-1 rounded-lg bg-white border border-amber-200 text-[11px] font-bold text-amber-900 hover:bg-amber-100"
                  >
                    + Day {d.dayNumber}: {d.title}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 9B: COMMUNITY, GROUPS, AI PLANNER, SAFETY & TRAVEL LIFE       */}
      {/* ================================================================= */}
      {activeTab === 'community' && <CommunityView />}
      {activeTab === 'groups' && <GroupsView />}
      {activeTab === 'ai-planner' && <AiAssistantView />}
      {activeTab === 'safety' && (
        <div className="space-y-4">
          <SafetySosView />
          <BookingHubView />
        </div>
      )}
      {activeTab === 'travel-life' && <TravelLifeView trips={[trip]} notes={activeMemories} />}
      {activeTab === 'drive-vault' && (
        <DriveStorageDashboard trip={trip} notes={activeMemories} />
      )}

      {/* ================================================================= */}
      {/* TAB 10: RECENTLY DELETED                                          */}
      {/* ================================================================= */}
      {activeTab === 'trash' && (
        <div className="bg-white rounded-3xl p-4 sm:p-5 border border-[#E6D9C2] shadow-xs space-y-3">
          <h3 className="text-sm font-black text-[#0B3528]">
            Recently Deleted ({trashedMemories.length})
          </h3>
          {trashedMemories.length === 0 ? (
            <p className="text-xs text-gray-500 py-6 text-center">Trash is empty.</p>
          ) : (
            <div className="space-y-2">
              {trashedMemories.map((m) => (
                <div
                  key={m.id}
                  className="p-3 rounded-2xl border border-[#E6D9C2] bg-[#FAF6ED]/60 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-black text-[#0B3528] truncate">{m.title}</p>
                    <p className="text-[10px] text-gray-500">
                      {m.date || m.createdAt.slice(0, 10)} • {m.location || trip.destination}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => restoreFromTrash(m)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-100 text-emerald-900 text-xs font-bold"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Restore</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => permanentlyDelete(m)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-100 text-red-700 text-xs font-bold"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Delete</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* IN-APP CAMERA CAPTURE MODAL                                       */}
      {/* ================================================================= */}
      <CameraCaptureModal
        isOpen={isCameraOpen}
        onClose={() => setIsCameraOpen(false)}
        onCaptureDataUrl={async (dataUrl) => {
          const nowIso = new Date().toISOString();
          await onSaveNote({
            title: `Camera Capture ${new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}`,
            content: '',
            category: 'Reflection',
            noteType: 'Daily',
            date: nowIso.slice(0, 10),
            location: trip.destination || '',
            mediaType: 'photo',
            memoryAlbum: 'places',
            mediaDataUrl: dataUrl,
            thumbnailUrl: dataUrl,
            photos: [dataUrl],
          });
          showToast('Captured photo saved to Memories!');
        }}
      />

      {/* ================================================================= */}
      {/* BULK UPLOAD OPTIONS MODAL (DAY / PLACE / ALBUM / MOOD)            */}
      {/* ================================================================= */}
      {isBulkModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-md w-full p-5 shadow-2xl border border-[#E6D9C2] space-y-4 my-auto">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-serif font-black text-[#0B3528]">
                  Bulk Upload Options
                </h3>
                <p className="text-[11px] text-gray-500">
                  Choose which day &amp; place these photos/videos belong to before selecting files.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsBulkModalOpen(false)}
                className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center text-gray-500 cursor-pointer"
                aria-label="Close bulk upload options"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-[11px] font-bold text-[#0B3528] mb-1">
                  Which Day?
                </label>
                <select
                  value={bulkDayNumber}
                  onChange={(e) => {
                    const val = e.target.value ? Number(e.target.value) : '';
                    setBulkDayNumber(val);
                    if (val) {
                      const d = days.find((day) => day.dayNumber === val);
                      if (d?.destinationCity || d?.location) {
                        setBulkPlace(d.destinationCity || d.location || '');
                      }
                    }
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-[#E6D9C2] text-xs font-bold text-[#0B3528] bg-[#FAF6ED]/50"
                >
                  <option value="">General Trip (All Days)</option>
                  {days.map((d) => (
                    <option key={d.id} value={d.dayNumber}>
                      Day {String(d.dayNumber).padStart(2, '0')}: {d.title}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[#0B3528] mb-1">
                  Which Place / Location?
                </label>
                <input
                  type="text"
                  list="nikdhara-place-suggestions"
                  value={bulkPlace}
                  onChange={(e) => setBulkPlace(e.target.value)}
                  placeholder="e.g. Madurai Meenakshi Temple"
                  className="w-full px-3 py-2 rounded-xl border border-[#E6D9C2] text-xs"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-[#0B3528] mb-1">
                    Category / Album
                  </label>
                  <select
                    value={bulkAlbum}
                    onChange={(e) => setBulkAlbum(e.target.value as MemoryAlbumId)}
                    className="w-full px-3 py-2 rounded-xl border border-[#E6D9C2] text-xs font-bold text-[#0B3528]"
                  >
                    <option value="places">Places &amp; Nature</option>
                    <option value="temples">Temples</option>
                    <option value="food">Food &amp; Prasad</option>
                    <option value="travel">Travel &amp; Transit</option>
                    <option value="people">People</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-[#0B3528] mb-1">
                    Mood
                  </label>
                  <select
                    value={bulkMood}
                    onChange={(e) => setBulkMood(e.target.value as MemoryMood)}
                    className="w-full px-3 py-2 rounded-xl border border-[#E6D9C2] text-xs font-bold text-[#0B3528]"
                  >
                    {MOOD_OPTIONS.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[#0B3528] mb-1">
                  Tags (optional)
                </label>
                <input
                  type="text"
                  value={bulkTags}
                  onChange={(e) => setBulkTags(e.target.value)}
                  placeholder="e.g. sunrise, darshan, family"
                  className="w-full px-3 py-2 rounded-xl border border-[#E6D9C2] text-xs"
                />
              </div>
            </div>

            {isSavingSingle && (
              <div className="rounded-2xl bg-[#0B3528] text-white p-3 space-y-1.5">
                <div className="flex items-center justify-between text-xs font-bold">
                  <span className="inline-flex items-center gap-1.5">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#FCD34D]" />
                    <span>
                      {uploadProgress.active
                        ? `${uploadProgress.phase || 'Uploading'} (${uploadProgress.done}/${uploadProgress.total})`
                        : driveConn.connected
                          ? 'Compressing & uploading to Google Drive...'
                          : 'Saving memory...'}
                    </span>
                  </span>
                  {uploadProgress.active && (
                    <span className="text-[11px] font-black text-amber-300">
                      {Math.round((uploadProgress.done / Math.max(1, uploadProgress.total)) * 100)}%
                    </span>
                  )}
                </div>
                {uploadProgress.active && (
                  <>
                    <div className="w-full h-1.5 rounded-full bg-white/20 overflow-hidden">
                      <div
                        className="h-full bg-amber-400 transition-all duration-300"
                        style={{
                          width: `${Math.round((uploadProgress.done / Math.max(1, uploadProgress.total)) * 100)}%`,
                        }}
                      />
                    </div>
                    <p className="text-[10.5px] text-emerald-100/90 font-semibold">
                      {formatUploadEta(uploadProgress)}
                    </p>
                  </>
                )}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setIsBulkModalOpen(false)}
                className="px-4 py-2 rounded-xl bg-gray-100 text-xs font-bold text-gray-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsBulkModalOpen(false);
                  batchInputRef.current?.click();
                }}
                className="px-4 py-2 rounded-xl bg-[#0B3528] text-white text-xs font-black inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5 text-[#FCD34D]" />
                <span>Choose Photos &amp; Videos</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* REDESIGNED CREATE / EDIT MEMORY MODAL (MULTI-IMAGE SUPPORT)       */}
      {/* ================================================================= */}
      {isComposerOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveSingleMemory}
            className="bg-white rounded-3xl max-w-lg w-full p-5 sm:p-6 shadow-2xl border border-[#E6D9C2] space-y-4 my-auto"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base sm:text-lg font-serif font-black text-[#0B3528]">
                  {editingMemory ? 'Edit Travel Memory' : 'Create Travel Memory'}
                </h3>
                <p className="text-[11px] text-gray-500">
                  Add one or multiple photos &amp; videos with your story.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsComposerOpen(false)}
                className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center text-gray-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <input
              ref={singleInputRef}
              type="file"
              accept="image/*,.heic,.heif,video/*"
              multiple={!editingMemory}
              className="hidden"
              onChange={handleSingleFilePick}
            />

            {/* Multi-Photo Picker + Preview Grid */}
            <div className="rounded-2xl border border-dashed border-[#d4a359] bg-[#FAF6ED]/70 p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => singleInputRef.current?.click()}
                  className="px-3.5 py-2 rounded-xl bg-[#0B3528] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <ImageIcon className="w-4 h-4 text-[#FCD34D]" />
                  <span>
                    {preparingMedia.active
                      ? `Preparing ${preparingMedia.done}/${preparingMedia.total}...`
                      : editingMemory
                        ? 'Change Photo / Video'
                        : formMediaItems.length > 0
                          ? 'Add More Photos / Videos'
                          : 'Select Photos / Videos (Multiple)'}
                  </span>
                </button>
                {formMediaItems.length > 0 && (
                  <span className="text-[11px] font-black text-[#0F5B44]">
                    {formMediaItems.length} {formMediaItems.length === 1 ? 'file' : 'files'} ready
                  </span>
                )}
              </div>

              {formMediaItems.length > 0 && (
                <div className="space-y-2.5 pt-1">
                  {/* Cover / Hero Preview of Primary Media + Auto-Compression Info */}
                  {(() => {
                    const coverItem = formMediaItems[0];
                    return (
                      <div className="relative rounded-2xl overflow-hidden border border-[#E6D9C2] bg-[#062E22]">
                        <div className="aspect-[16/9] max-h-44 w-full overflow-hidden flex items-center justify-center bg-black/20">
                          {coverItem.mediaType === 'video' ? (
                            <img
                              src={coverItem.thumbSrc || coverItem.previewSrc}
                              alt={coverItem.name}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <img
                              src={coverItem.previewSrc || coverItem.thumbSrc}
                              alt={coverItem.name}
                              className="w-full h-full object-cover"
                            />
                          )}
                        </div>
                        <div className="flex items-center justify-between gap-2 px-3 py-1.5 bg-[#0B3528] text-white text-[10.5px] font-bold">
                          <span>
                            {coverItem.originalBytes && coverItem.optimizedBytes
                              ? `Auto-Compressed: ${formatBytes(coverItem.originalBytes)} → ${formatBytes(coverItem.optimizedBytes)}${coverItem.savingsPercent ? ` (-${coverItem.savingsPercent}%)` : ''}`
                              : 'Preview Ready'}
                          </span>
                          {onUpdateTripCover && coverItem.mediaType === 'photo' && coverItem.previewSrc && (
                            <button
                              type="button"
                              onClick={async () => {
                                await onUpdateTripCover(coverItem.previewSrc);
                                showToast('Updated Trip Cover Image');
                              }}
                              className="px-2 py-0.5 rounded-full bg-[#FCD34D] text-[#0B3528] text-[10px] font-black cursor-pointer"
                            >
                              Use as Trip Cover
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })()}

                  <div className="grid grid-cols-4 gap-2">
                    {formMediaItems.map((item) => (
                      <div
                        key={item.id}
                        className="relative aspect-square rounded-xl overflow-hidden border border-[#E6D9C2] bg-gray-100"
                      >
                        {item.mediaType === 'video' ? (
                          <div className="w-full h-full bg-[#0B3528] text-white flex flex-col items-center justify-center p-1 text-center">
                            <Play className="w-4 h-4 fill-white mb-0.5" />
                            <span className="text-[9px] truncate w-full">{item.name}</span>
                          </div>
                        ) : (
                          <img
                            src={item.thumbSrc || item.previewSrc}
                            alt={item.name}
                            className="w-full h-full object-cover"
                          />
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setFormMediaItems((prev) => {
                              const next = prev.filter((x) => x.id !== item.id);
                              setFormPreviewSrc(next[0]?.previewSrc || '');
                              setFormThumbSrc(next[0]?.thumbSrc || '');
                              setFormMediaType(next[0]?.mediaType || 'story');
                              return next;
                            });
                          }}
                          className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/70 text-white flex items-center justify-center cursor-pointer"
                          aria-label={`Remove ${item.name}`}
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="space-y-2.5">
              <input
                type="text"
                required
                value={formTitle}
                onChange={(e) => setFormTitle(e.target.value)}
                placeholder="Memory Title (e.g. Rameswaram Sunrise Darshan)"
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#E6D9C2] text-xs font-bold"
              />

              <textarea
                rows={3}
                value={formContent}
                onChange={(e) => setFormContent(e.target.value)}
                placeholder="Write your personal experience, story, or feeling..."
                className="w-full px-3.5 py-2 rounded-xl border border-[#E6D9C2] text-xs"
              />
            </div>

            {!formPersonalOnly && days.length > 0 && (
              <select
                value={formDayNumber}
                onChange={(e) => {
                  const val = e.target.value ? Number(e.target.value) : '';
                  setFormDayNumber(val);
                  if (val) {
                    const d = days.find((day) => day.dayNumber === val);
                    if (d?.destinationCity || d?.location) {
                      setFormLocation(d.destinationCity || d.location || '');
                    }
                  }
                }}
                className="w-full px-3 py-2 rounded-xl border border-[#E6D9C2] text-xs font-bold text-[#0B3528] bg-[#FAF6ED]/50"
              >
                <option value="">General Trip Memory (All Days)</option>
                {days.map((d) => (
                  <option key={d.id} value={d.dayNumber}>
                    Day {String(d.dayNumber).padStart(2, '0')}: {d.title}
                  </option>
                ))}
              </select>
            )}

            <div className="grid grid-cols-2 gap-2.5">
              <input
                type="date"
                value={formDate}
                onChange={(e) => setFormDate(e.target.value)}
                className="px-3 py-2 rounded-xl border border-[#E6D9C2] text-xs"
              />
              <input
                type="text"
                list="nikdhara-place-suggestions"
                value={formLocation}
                onChange={(e) => setFormLocation(e.target.value)}
                placeholder="Place / Location"
                className="px-3 py-2 rounded-xl border border-[#E6D9C2] text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <select
                value={formAlbum}
                onChange={(e) => setFormAlbum(e.target.value as MemoryAlbumId)}
                className="px-3 py-2 rounded-xl border border-[#E6D9C2] text-xs font-bold text-[#0B3528]"
              >
                <option value="temples">Temples</option>
                <option value="places">Places &amp; Nature</option>
                <option value="food">Food &amp; Prasad</option>
                <option value="travel">Travel &amp; Transit</option>
                <option value="people">People</option>
              </select>

              <select
                value={formMood}
                onChange={(e) => setFormMood(e.target.value as MemoryMood)}
                className="px-3 py-2 rounded-xl border border-[#E6D9C2] text-xs font-bold text-[#0B3528]"
              >
                {MOOD_OPTIONS.map((m) => (
                  <option key={m} value={m}>
                    Mood: {m}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="relative">
                <Users className="w-3.5 h-3.5 text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={formPeople}
                  onChange={(e) => setFormPeople(e.target.value)}
                  placeholder="Travelled with..."
                  className="w-full pl-8 pr-2.5 py-2 rounded-xl border border-[#E6D9C2] text-xs"
                />
              </div>
              <input
                type="text"
                value={formTags}
                onChange={(e) => setFormTags(e.target.value)}
                placeholder="Tags (comma separated)"
                className="px-3 py-2 rounded-xl border border-[#E6D9C2] text-xs"
              />
            </div>

            <div className="flex items-center justify-between flex-wrap gap-2 text-xs font-bold text-gray-700">
              <div className="flex items-center gap-4">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formFavorite}
                    onChange={(e) => setFormFavorite(e.target.checked)}
                  />
                  <span>Favourite</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formHighlight}
                    onChange={(e) => setFormHighlight(e.target.checked)}
                  />
                  <span>Day Highlight</span>
                </label>
              </div>
              <label className="inline-flex items-center gap-1.5 text-[11px] text-gray-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={formPersonalOnly}
                  onChange={(e) => setFormPersonalOnly(e.target.checked)}
                />
                <span>Personal (no trip link)</span>
              </label>
            </div>

            {isSavingSingle && (
              <div className="rounded-2xl bg-[#0B3528] text-white p-3 space-y-1.5">
                <div className="flex items-center justify-between text-xs font-bold">
                  <span className="inline-flex items-center gap-1.5">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#FCD34D]" />
                    <span>
                      {uploadProgress.active
                        ? `${uploadProgress.phase || 'Uploading'} (${uploadProgress.done}/${uploadProgress.total})`
                        : driveConn.connected
                          ? 'Compressing & uploading to Google Drive...'
                          : 'Saving memory...'}
                    </span>
                  </span>
                  {uploadProgress.active && (
                    <span className="text-[11px] font-black text-amber-300">
                      {Math.round((uploadProgress.done / Math.max(1, uploadProgress.total)) * 100)}%
                    </span>
                  )}
                </div>
                {uploadProgress.active && (
                  <>
                    <div className="w-full h-1.5 rounded-full bg-white/20 overflow-hidden">
                      <div
                        className="h-full bg-amber-400 transition-all duration-300"
                        style={{
                          width: `${Math.round((uploadProgress.done / Math.max(1, uploadProgress.total)) * 100)}%`,
                        }}
                      />
                    </div>
                    <p className="text-[10.5px] text-emerald-100/90 font-semibold">
                      {formatUploadEta(uploadProgress)}
                    </p>
                  </>
                )}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setIsComposerOpen(false)}
                className="px-4 py-2 rounded-xl bg-gray-100 text-xs font-bold text-gray-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSavingSingle}
                className="px-5 py-2 rounded-xl bg-[#0B3528] text-white text-xs font-black disabled:opacity-50 cursor-pointer"
              >
                {isSavingSingle
                  ? 'Saving...'
                  : formMediaItems.length > 1 && !editingMemory
                    ? `Save ${formMediaItems.length} Memories`
                    : 'Save Memory'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ================================================================= */}
      {/* FULL-SCREEN LIGHTBOX & SLIDESHOW VIEWER                           */}
      {/* ================================================================= */}
      {activeViewerNote && viewerIndex !== null && (
        <div className="fixed inset-0 z-50 bg-black/95 text-white flex flex-col justify-between p-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-black">{activeViewerNote.title}</h4>
              <p className="text-[11px] text-white/70">
                {activeViewerNote.location || trip.destination} •{' '}
                {activeViewerNote.date || activeViewerNote.createdAt.slice(0, 10)}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsSlideshow((p) => !p)}
                className="px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-bold"
              >
                {isSlideshow ? 'Pause Slideshow' : 'Slideshow'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsSlideshow(false);
                  setViewerIndex(null);
                }}
                className="w-8 h-8 rounded-full bg-white/15 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="relative flex-1 flex items-center justify-center my-3 overflow-hidden">
            {(() => {
              const { src: localSrc } = getMemoryViewerSrc(activeViewerNote, isOnline);
              const rawSrc = viewerDriveSrc || localSrc;
              const thumb = getMemoryThumbSrc(activeViewerNote);
              const isVid = inferMediaType(activeViewerNote) === 'video';
              const playableVidSrc =
                isVid && rawSrc && !rawSrc.startsWith('data:image/') ? rawSrc : '';
              if (isVid && playableVidSrc) {
                return (
                  <video
                    key={`${activeViewerNote.id}-${playableVidSrc.slice(0, 48)}`}
                    src={playableVidSrc}
                    poster={thumb || undefined}
                    controls
                    autoPlay
                    playsInline
                    className="max-h-full max-w-full rounded-2xl"
                  />
                );
              }
              if (isVid && thumb) {
                return (
                  <div className="relative max-h-full max-w-full flex items-center justify-center">
                    <img
                      src={thumb}
                      alt={activeViewerNote.title}
                      className="max-h-full max-w-full object-contain rounded-2xl opacity-75"
                    />
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/45 rounded-2xl p-4 text-center">
                      {activeViewerDriveId && isOnline ? (
                        <>
                          <Loader2 className="w-7 h-7 animate-spin text-amber-300" />
                          <span className="text-xs font-bold text-white">
                            Loading video from Google Drive...
                          </span>
                        </>
                      ) : (
                        <span className="text-xs font-bold text-white/90 px-3 py-1.5 rounded-full bg-black/60">
                          Full MP4 video is stored on the original device / Drive
                        </span>
                      )}
                    </div>
                  </div>
                );
              }
              const src = rawSrc;
              if (src || thumb) {
                return (
                  <img
                    src={src || thumb}
                    alt={activeViewerNote.title}
                    className="max-h-full max-w-full object-contain rounded-2xl"
                  />
                );
              }
              return (
                <div className="max-w-md p-6 rounded-2xl bg-white/10 text-center space-y-2">
                  <p className="text-sm font-bold">{activeViewerNote.title}</p>
                  <p className="text-xs text-white/80">
                    {parseMemoryMeta(activeViewerNote).cleanContent || 'Story Memory'}
                  </p>
                </div>
              );
            })()}

            {filteredMemories.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    setViewerIndex(
                      (viewerIndex - 1 + filteredMemories.length) % filteredMemories.length
                    )
                  }
                  className="absolute left-2 w-10 h-10 rounded-full bg-black/60 hover:bg-black/80 flex items-center justify-center"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewerIndex((viewerIndex + 1) % filteredMemories.length)}
                  className="absolute right-2 w-10 h-10 rounded-full bg-black/60 hover:bg-black/80 flex items-center justify-center"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              </>
            )}
          </div>

          <div className="flex items-center justify-between gap-2 flex-wrap border-t border-white/15 pt-3">
            <p className="text-xs text-white/80 max-w-xl truncate">
              {parseMemoryMeta(activeViewerNote).cleanContent}
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => toggleFavorite(activeViewerNote)}
                className="px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-bold flex items-center gap-1"
              >
                <Heart
                  className={`w-3.5 h-3.5 ${activeViewerNote.isFavorite ? 'fill-rose-500 text-rose-500' : ''}`}
                />
                <span>Favourite</span>
              </button>
              <button
                type="button"
                onClick={() => handleDownloadMemory(activeViewerNote)}
                className="px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-bold flex items-center gap-1"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download</span>
              </button>
              {typeof navigator !== 'undefined' && typeof navigator.share === 'function' && (
                <button
                  type="button"
                  onClick={() =>
                    navigator.share({
                      title: activeViewerNote.title,
                      text: parseMemoryMeta(activeViewerNote).cleanContent,
                    }).catch(() => {})
                  }
                  className="px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-bold flex items-center gap-1"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>Share</span>
                </button>
              )}
              <button
                type="button"
                onClick={async () => {
                  await moveToTrash(activeViewerNote);
                  setViewerIndex(null);
                }}
                className="px-3 py-1.5 rounded-xl bg-red-500/30 hover:bg-red-500/50 text-red-200 text-xs font-bold flex items-center gap-1"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Trash</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default TripMemoriesView;
