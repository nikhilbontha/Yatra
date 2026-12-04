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
} from 'lucide-react';
import {
  CompressionQuality,
  compressMediaFile,
  deleteOriginalMediaFromServer,
  formatBytes,
  isVideoFile,
  probeMediaServerReachable,
  uploadOriginalMediaToServer,
} from '@/lib/media-compress';
import { generateUUID } from '@/lib/uuid';
import { BulkSelectionBar } from '@/components/BulkSelectionBar';
import { downloadOrShareFile } from '@/lib/budget-export';
import {
  DailyTimelineEntry,
  MemoryMood,
  buildMemoryBookPdfBlob,
  encodeMemoryContent,
  generateSmartTravelStory,
  getMemoryThumbSrc,
  getMemoryViewerSrc,
  groupMemoriesByDay,
  groupMemoriesByPlace,
  groupMemoriesByTimePeriod,
  inferMediaType,
  parseMemoryMeta,
} from '@/lib/memories-helpers';
import { MemoriesScrapbookTab } from './MemoriesScrapbookTab';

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
}

type MemorySectionTab =
  | 'overview'
  | 'daily'
  | 'all'
  | 'timeline'
  | 'collections'
  | 'scrapbook'
  | 'map'
  | 'favorites'
  | 'ai-stories'
  | 'trash';

type GalleryLayout = 'grid' | 'masonry' | 'album';
type MemoryAlbumId = 'temples' | 'places' | 'food' | 'travel' | 'people';

const SECTION_TABS: { id: MemorySectionTab; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'daily', label: 'Daily Journal' },
  { id: 'all', label: 'All Memories' },
  { id: 'timeline', label: 'Timeline' },
  { id: 'collections', label: 'Collections' },
  { id: 'scrapbook', label: 'Scrapbook' },
  { id: 'map', label: 'India Map' },
  { id: 'favorites', label: 'Favourites' },
  { id: 'ai-stories', label: 'AI Stories' },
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
  onOpenTripSwitcher,
}) => {
  const [activeTab, setActiveTab] = useState<MemorySectionTab>('overview');
  const [galleryLayout, setGalleryLayout] = useState<GalleryLayout>('grid');
  const [searchQuery, setSearchQuery] = useState('');
  const [mediaFilter, setMediaFilter] = useState<'all' | 'photo' | 'video' | 'story'>('all');
  const [albumFilter, setAlbumFilter] = useState<'all' | MemoryAlbumId>('all');
  const [scopeFilter, setScopeFilter] = useState<'all' | 'trip' | 'personal'>('all');
  const [selectedDayNum, setSelectedDayNum] = useState<number>(days[0]?.dayNumber || 1);
  const [selectedCollectionId, setSelectedCollectionId] = useState<string | null>(null);
  const [customCollections, setCustomCollections] = useState<string[]>([]);
  const [newCollectionName, setNewCollectionName] = useState('');
  const [selectedMapLocation, setSelectedMapLocation] = useState<string | null>(null);

  // Toast
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 2600);
  };

  // Selection mode
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  // Viewer / Slideshow
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const [isSlideshow, setIsSlideshow] = useState(false);
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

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
      } else {
        active.push(n);
      }
    }
    active.sort((a, b) => (b.date || b.createdAt).localeCompare(a.date || a.createdAt));
    return { activeMemories: active, trashedMemories: trashed };
  }, [notes]);

  const stats = useMemo(() => {
    const photos = activeMemories.filter((n) => inferMediaType(n) === 'photo').length;
    const videos = activeMemories.filter((n) => inferMediaType(n) === 'video').length;
    const favorites = activeMemories.filter((n) => n.isFavorite || n.isPinned).length;
    const uniquePlaces = new Set(
      activeMemories.map((n) => n.location?.trim()).filter(Boolean)
    ).size;
    return {
      total: activeMemories.length,
      days: days.length,
      photos,
      videos,
      places: Math.max(uniquePlaces, places.filter((p) => p.isVisited).length),
      favorites,
    };
  }, [activeMemories, days.length, places]);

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
  const [isSavingSingle, setIsSavingSingle] = useState(false);

  // Batch upload (150+ files)
  const batchInputRef = useRef<HTMLInputElement>(null);
  const singleInputRef = useRef<HTMLInputElement>(null);
  const [uploadProgress, setUploadProgress] = useState<{
    active: boolean;
    done: number;
    total: number;
    failedFiles: File[];
    targetDayNumber?: number;
  }>({ active: false, done: 0, total: 0, failedFiles: [] });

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
    setFormPreviewSrc(note.mediaDataUrl || note.photos?.[0] || '');
    setFormThumbSrc(note.thumbnailUrl || '');
    setFormMediaType(inferMediaType(note));
    setIsComposerOpen(true);
  };

  const handleSingleFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressMediaFile(file, 'balanced');
      setFormMediaType(compressed.mediaType);
      setFormThumbSrc(compressed.thumbnailUrl || compressed.optimizedDataUrl);
      setFormPreviewSrc(compressed.optimizedDataUrl || compressed.thumbnailUrl);
      if (!formTitle.trim()) {
        setFormTitle(file.name.replace(/\.[^.]+$/, ''));
      }
      showToast(
        compressed.mediaType === 'video'
          ? `Video ready (${formatBytes(compressed.originalBytes)})`
          : `Photo optimized (${formatBytes(compressed.optimizedBytes)})`
      );
    } catch {
      showToast('Could not process selected file');
    } finally {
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

      await onSaveNote({
        id: editingMemory?.id,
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
        mediaType: formMediaType,
        mediaDataUrl: formPreviewSrc || editingMemory?.mediaDataUrl,
        thumbnailUrl: formThumbSrc || formPreviewSrc || editingMemory?.thumbnailUrl,
        photos: formPreviewSrc && formMediaType === 'photo' ? [formPreviewSrc] : editingMemory?.photos,
        originalMediaUrl: editingMemory?.originalMediaUrl,
        isFavorite: formFavorite,
        isPinned: formHighlight,
        isBookmark: formHighlight,
      });

      setIsComposerOpen(false);
      showToast(editingMemory ? 'Memory updated' : 'Memory saved to your book');
    } catch {
      showToast('Failed to save memory');
    } finally {
      setIsSavingSingle(false);
    }
  };

  // Batch upload (150+ photos & videos with concurrency=3, duplicate check, retry)
  const handleBatchUpload = async (filesInput: FileList | File[], targetDayNum?: number) => {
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

    setUploadProgress({
      active: true,
      done: 0,
      total: uniqueFiles.length,
      failedFiles: [],
      targetDayNumber: targetDayNum,
    });

    const serverReachable = await probeMediaServerReachable();
    const matchedDay = days.find((d) => d.dayNumber === targetDayNum);
    const createdBatch: Partial<TripNote>[] = [];
    const failed: File[] = [];
    let completed = 0;

    const CONCURRENCY = 3;
    for (let i = 0; i < uniqueFiles.length; i += CONCURRENCY) {
      const slice = uniqueFiles.slice(i, i + CONCURRENCY);
      await Promise.all(
        slice.map(async (file) => {
          try {
            const id = generateUUID();
            const compressed = await compressMediaFile(file, 'balanced');
            let originalMediaUrl: string | undefined;
            if (serverReachable) {
              const up = await uploadOriginalMediaToServer(id, file);
              if (up?.url) originalMediaUrl = up.url;
            }
            const cleanTitle = file.name.replace(/\.[^.]+$/, '') || 'Travel Memory';
            const nowIso = new Date().toISOString();
            const notePayload: Partial<TripNote> = {
              id,
              tripId: trip.id,
              dayId: matchedDay?.id,
              dayNumber: targetDayNum ?? matchedDay?.dayNumber,
              title: cleanTitle,
              content: '',
              category: 'Reflection',
              noteType: 'Daily',
              date: matchedDay?.date || trip.startDate || nowIso.slice(0, 10),
              time: new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }),
              location: matchedDay?.destinationCity || matchedDay?.location || trip.destination || '',
              mediaType: compressed.mediaType,
              memoryAlbum: isVideoFile(file) ? 'travel' : 'places',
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
              tags: compressed.mediaType === 'video' ? ['video'] : ['photo'],
              createdAt: nowIso,
              updatedAt: nowIso,
            };
            createdBatch.push(notePayload);
          } catch {
            failed.push(file);
          } finally {
            completed++;
            setUploadProgress((prev) => ({ ...prev, done: completed }));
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
    const thumb = getMemoryThumbSrc(note);
    const type = inferMediaType(note);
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
          {thumb ? (
            <img
              src={thumb}
              alt={note.title}
              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
              onError={(e) => {
                e.currentTarget.style.display = 'none';
              }}
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center p-4 text-center bg-gradient-to-br from-[#FAF6ED] to-[#EFE5D1]">
              {type === 'video' ? (
                <Film className="w-7 h-7 text-[#0F5B44] mb-1" />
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
            handleBatchUpload(
              e.target.files,
              activeTab === 'daily' ? selectedDayNum : undefined
            );
          }
          e.target.value = '';
        }}
      />

      {/* Toast Notification */}
      {toastMsg && (
        <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full bg-[#0B3528] text-white text-xs font-bold shadow-lg">
          {toastMsg}
        </div>
      )}

      {/* Hero Header — Forest Green & Cream Scrapbook Aesthetic */}
      <div className="rounded-3xl bg-gradient-to-br from-[#0B3528] via-[#0F4C3A] to-[#146B51] text-white p-5 sm:p-6 shadow-md border border-[#D4AF37]/30 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/15 text-[10px] font-black uppercase tracking-wider text-amber-200">
              <Sparkles className="w-3 h-3" />
              <span>NIKDHARA Digital Travel Memory Book</span>
            </div>
            <h2 className="text-xl sm:text-2xl font-serif font-black tracking-tight">
              Every place. Every day. Every feeling.
            </h2>
            <div className="flex items-center gap-2 text-xs text-emerald-100 flex-wrap">
              <span className="font-bold">{trip.title}</span>
              {onOpenTripSwitcher && (
                <button
                  type="button"
                  onClick={onOpenTripSwitcher}
                  className="px-2 py-0.5 rounded-full bg-white/15 hover:bg-white/25 text-[10px] font-bold"
                >
                  Switch Trip
                </button>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => openCreateModal(undefined, false)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#FAF6ED] text-[#0B3528] text-xs font-black shadow-sm hover:bg-white transition-all"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Memory</span>
            </button>
            <button
              type="button"
              onClick={() => batchInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-[#0B3528] text-xs font-black shadow-sm transition-all"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Bulk Upload (150+)</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setSelectionMode((prev) => !prev);
                setSelectedIds([]);
                if (activeTab === 'overview') setActiveTab('all');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-bold"
            >
              <CheckSquare className="w-3.5 h-3.5" />
              <span>Select Multiple</span>
            </button>
          </div>
        </div>

        {/* Upload Progress Bar */}
        {(uploadProgress.active || uploadProgress.failedFiles.length > 0) && (
          <div className="rounded-2xl bg-black/25 p-3 space-y-1.5">
            <div className="flex items-center justify-between text-xs font-bold">
              <span className="flex items-center gap-1.5">
                {uploadProgress.active && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {uploadProgress.active
                  ? `Uploading ${uploadProgress.done} of ${uploadProgress.total}...`
                  : `${uploadProgress.failedFiles.length} file(s) failed`}
              </span>
              {uploadProgress.failedFiles.length > 0 && !uploadProgress.active && (
                <button
                  type="button"
                  onClick={() =>
                    handleBatchUpload(uploadProgress.failedFiles, uploadProgress.targetDayNumber)
                  }
                  className="px-2.5 py-1 rounded-lg bg-amber-400 text-[#0B3528] text-[10px] font-black"
                >
                  Retry Failed
                </button>
              )}
            </div>
            {uploadProgress.active && (
              <div className="w-full h-1.5 rounded-full bg-white/20 overflow-hidden">
                <div
                  className="h-full bg-amber-400 transition-all"
                  style={{
                    width: `${Math.round((uploadProgress.done / Math.max(1, uploadProgress.total)) * 100)}%`,
                  }}
                />
              </div>
            )}
          </div>
        )}

        {/* Stats Strip */}
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 pt-1">
          {[
            { label: 'Memories', value: stats.total },
            { label: 'Travel Days', value: stats.days },
            { label: 'Photos', value: stats.photos },
            { label: 'Videos', value: stats.videos },
            { label: 'Places', value: stats.places },
            { label: 'Favourites', value: stats.favorites },
          ].map((s) => (
            <div key={s.label} className="rounded-2xl bg-white/10 px-3 py-2 text-center">
              <p className="text-base sm:text-lg font-black">{s.value}</p>
              <p className="text-[10px] text-emerald-100 font-semibold">{s.label}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Section Navigation Bar */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
        {SECTION_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`px-3.5 py-2 rounded-2xl text-xs font-bold whitespace-nowrap transition-all ${
              activeTab === tab.id
                ? 'bg-[#0B3528] text-white shadow-sm'
                : 'bg-white text-[#0B3528] border border-[#E6D9C2] hover:bg-[#FAF6ED]'
            }`}
          >
            {tab.label}
            {tab.id === 'trash' && trashedMemories.length > 0 ? ` (${trashedMemories.length})` : ''}
          </button>
        ))}
      </div>

      {/* ================================================================= */}
      {/* TAB 1: OVERVIEW                                                   */}
      {/* ================================================================= */}
      {activeTab === 'overview' && (
        <div className="space-y-5">
          {/* Daily Travel Memories Strip */}
          <div className="bg-white rounded-3xl p-4 sm:p-5 border border-[#E6D9C2] shadow-xs space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-serif font-black text-[#0B3528]">
                  Daily Travel Memories
                </h3>
                <p className="text-xs text-gray-500">
                  Day-by-day memory diary for {trip.title}
                </p>
              </div>
              <button
                type="button"
                onClick={() => openCreateModal(undefined, true)}
                className="px-3 py-1.5 rounded-xl bg-[#FAF6ED] text-[#0B3528] border border-[#E6D9C2] text-xs font-bold hover:bg-[#F3EAD8]"
              >
                + Personal Memory
              </button>
            </div>

            {daySummaries.length === 0 ? (
              <p className="text-xs text-gray-500 py-4 text-center">
                No itinerary days yet — add a personal memory or switch to a trip with days.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {daySummaries.map((ds) => (
                  <button
                    key={ds.day.id}
                    type="button"
                    onClick={() => {
                      setSelectedDayNum(ds.day.dayNumber);
                      setActiveTab('daily');
                    }}
                    className="text-left rounded-2xl p-3 border border-[#E6D9C2] bg-[#FAF6ED]/60 hover:bg-[#FAF6ED] transition-all flex items-center gap-3 group"
                  >
                    <div className="w-16 h-16 rounded-xl overflow-hidden bg-[#EFE5D1] shrink-0 flex items-center justify-center">
                      {ds.coverSrc ? (
                        <img
                          src={ds.coverSrc}
                          alt={ds.day.title}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                        />
                      ) : (
                        <Calendar className="w-5 h-5 text-[#0F5B44]" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[10px] font-black uppercase text-[#0F5B44]">
                          Day {String(ds.day.dayNumber).padStart(2, '0')}
                        </span>
                        <span
                          className={`text-[9px] font-bold px-1.5 py-0.5 rounded-full ${
                            ds.hasMemories
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {ds.hasMemories ? `${ds.memories.length} saved` : 'Empty'}
                        </span>
                      </div>
                      <p className="text-xs font-black text-[#0B3528] truncate">{ds.day.title}</p>
                      <p className="text-[10px] text-gray-500 truncate">
                        {ds.day.date || 'Flexible Date'} • {ds.photosCount} photos • {ds.videosCount} videos
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Recently Remembered */}
          <div className="bg-white rounded-3xl p-4 sm:p-5 border border-[#E6D9C2] shadow-xs space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-serif font-black text-[#0B3528]">
                Recently Remembered
              </h3>
              {activeMemories.length > 0 && (
                <button
                  type="button"
                  onClick={() => setActiveTab('all')}
                  className="text-xs font-bold text-[#0F5B44] hover:underline"
                >
                  View All ({activeMemories.length})
                </button>
              )}
            </div>

            {activeMemories.length === 0 ? (
              <div className="py-10 text-center space-y-3 bg-[#FAF6ED] rounded-2xl border border-dashed border-[#D4AF37]/50">
                <Camera className="w-9 h-9 mx-auto text-[#0F5B44]" />
                <div>
                  <p className="text-sm font-black text-[#0B3528]">Your Memory Book Awaits</p>
                  <p className="text-xs text-gray-500 max-w-sm mx-auto mt-1">
                    Preserve photos, videos, temple visits, and daily stories from {trip.title}.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => openCreateModal()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B3528] text-white text-xs font-bold shadow-xs"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add First Memory</span>
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {activeMemories.slice(0, 8).map((m, idx) => renderMemoryCard(m, idx))}
              </div>
            )}
          </div>
        </div>
      )}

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
          ) : galleryLayout === 'masonry' ? (
            <div className="columns-1 sm:columns-2 lg:columns-3 gap-3 space-y-3">
              {filteredMemories.map((m, idx) => (
                <div key={m.id} className="break-inside-avoid">
                  {renderMemoryCard(m, idx)}
                </div>
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {filteredMemories.map((m, idx) => renderMemoryCard(m, idx))}
            </div>
          )}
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
      {/* TAB 7: INDIA MEMORIES MAP                                         */}
      {/* ================================================================= */}
      {activeTab === 'map' && (
        <div className="space-y-4">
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
      {/* CREATE / EDIT MEMORY MODAL                                        */}
      {/* ================================================================= */}
      {isComposerOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveSingleMemory}
            className="bg-white rounded-3xl max-w-lg w-full p-5 shadow-2xl border border-[#E6D9C2] space-y-3 my-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-serif font-black text-[#0B3528]">
                {editingMemory ? 'Edit Memory' : 'Create Travel Memory'}
              </h3>
              <button
                type="button"
                onClick={() => setIsComposerOpen(false)}
                className="w-7 h-7 rounded-full bg-gray-100 flex items-center justify-center text-gray-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <input
              ref={singleInputRef}
              type="file"
              accept="image/*,video/*"
              className="hidden"
              onChange={handleSingleFilePick}
            />

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => singleInputRef.current?.click()}
                className="px-3.5 py-2 rounded-xl bg-[#FAF6ED] border border-[#E6D9C2] text-xs font-bold text-[#0B3528] flex items-center gap-1.5"
              >
                <ImageIcon className="w-4 h-4 text-[#0F5B44]" />
                <span>{formPreviewSrc ? 'Change Photo / Video' : 'Attach Photo / Video'}</span>
              </button>
              <label className="inline-flex items-center gap-1.5 text-xs font-bold text-gray-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={formPersonalOnly}
                  onChange={(e) => setFormPersonalOnly(e.target.checked)}
                />
                <span>Personal Memory (no trip link)</span>
              </label>
            </div>

            <input
              type="text"
              required
              value={formTitle}
              onChange={(e) => setFormTitle(e.target.value)}
              placeholder="Memory Title (e.g. Rameswaram Sunrise Darshan)"
              className="w-full px-3 py-2 rounded-xl border border-[#E6D9C2] text-xs font-bold"
            />

            <textarea
              rows={3}
              value={formContent}
              onChange={(e) => setFormContent(e.target.value)}
              placeholder="Write your personal experience, story, or feeling..."
              className="w-full px-3 py-2 rounded-xl border border-[#E6D9C2] text-xs"
            />

            <div className="grid grid-cols-2 gap-2">
              <input
                type="date"
                value={formDate}
                onChange={(e) => setFormDate(e.target.value)}
                className="px-3 py-1.5 rounded-xl border border-[#E6D9C2] text-xs"
              />
              <input
                type="text"
                value={formLocation}
                onChange={(e) => setFormLocation(e.target.value)}
                placeholder="Place / Location"
                className="px-3 py-1.5 rounded-xl border border-[#E6D9C2] text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <select
                value={formAlbum}
                onChange={(e) => setFormAlbum(e.target.value as MemoryAlbumId)}
                className="px-3 py-1.5 rounded-xl border border-[#E6D9C2] text-xs font-bold text-[#0B3528]"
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
                className="px-3 py-1.5 rounded-xl border border-[#E6D9C2] text-xs font-bold text-[#0B3528]"
              >
                {MOOD_OPTIONS.map((m) => (
                  <option key={m} value={m}>
                    Mood: {m}
                  </option>
                ))}
              </select>
            </div>

            {!formPersonalOnly && days.length > 0 && (
              <select
                value={formDayNumber}
                onChange={(e) => setFormDayNumber(e.target.value ? Number(e.target.value) : '')}
                className="w-full px-3 py-1.5 rounded-xl border border-[#E6D9C2] text-xs font-bold text-[#0B3528]"
              >
                <option value="">General Trip Memory (All Days)</option>
                {days.map((d) => (
                  <option key={d.id} value={d.dayNumber}>
                    Day {d.dayNumber}: {d.title}
                  </option>
                ))}
              </select>
            )}

            <div className="grid grid-cols-2 gap-2">
              <div className="relative">
                <Users className="w-3.5 h-3.5 text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={formPeople}
                  onChange={(e) => setFormPeople(e.target.value)}
                  placeholder="Travelled with..."
                  className="w-full pl-8 pr-2.5 py-1.5 rounded-xl border border-[#E6D9C2] text-xs"
                />
              </div>
              <input
                type="text"
                value={formTags}
                onChange={(e) => setFormTags(e.target.value)}
                placeholder="Tags (comma separated)"
                className="px-3 py-1.5 rounded-xl border border-[#E6D9C2] text-xs"
              />
            </div>

            <div className="flex items-center gap-4 text-xs font-bold text-gray-700">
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

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setIsComposerOpen(false)}
                className="px-4 py-2 rounded-xl bg-gray-100 text-xs font-bold text-gray-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSavingSingle}
                className="px-4 py-2 rounded-xl bg-[#0B3528] text-white text-xs font-bold disabled:opacity-50"
              >
                {isSavingSingle ? 'Saving...' : 'Save Memory'}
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
              const { src } = getMemoryViewerSrc(activeViewerNote, isOnline);
              const thumb = getMemoryThumbSrc(activeViewerNote);
              const isVid = inferMediaType(activeViewerNote) === 'video';
              if (isVid && src) {
                return (
                  <video
                    key={activeViewerNote.id}
                    src={src}
                    poster={thumb || undefined}
                    controls
                    autoPlay
                    className="max-h-full max-w-full rounded-2xl"
                  />
                );
              }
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
