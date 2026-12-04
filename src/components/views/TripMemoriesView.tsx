'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AccommodationStay, ItineraryDay, NoteCategory, Place, Trip, TripNote } from '@/types/trip';
import {
  Camera,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Cloud,
  Download,
  Edit3,
  Film,
  HardDrive,
  Heart,
  Image as ImageIcon,
  Layers,
  Loader2,
  MapPin,
  MoreHorizontal,
  Play,
  Plus,
  Search,
  Share2,
  SlidersHorizontal,
  Sparkles,
  Star,
  Trash2,
  Upload,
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
import { resolveLocalMediaUrl } from '@/lib/local-sync';
import { BulkSelectionBar } from '@/components/BulkSelectionBar';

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

type MemoryFilterTab =
  | 'all'
  | 'photos'
  | 'videos'
  | 'places'
  | 'trip-images'
  | 'albums'
  | 'highlights'
  | 'favorites'
  | 'timeline';

type MemoryAlbumId = 'all' | 'temples' | 'places' | 'food' | 'travel' | 'people';
type SortMode = 'newest' | 'oldest' | 'day' | 'favorites';

const ALBUM_CARDS: {
  id: MemoryAlbumId;
  label: string;
  image: string;
}[] = [
  { id: 'all', label: 'All Memories', image: '/images/flow/card1-photo.jpg' },
  { id: 'temples', label: 'Temples', image: '/images/places/tn-rameswaram-ramanathaswamy.jpg' },
  { id: 'places', label: 'Places', image: '/images/memories/places-scenic.jpg' },
  { id: 'food', label: 'Food', image: '/images/memories/food-prasad.jpg' },
  { id: 'travel', label: 'Travel', image: '/images/flow/ticket_train_engine.jpg' },
  { id: 'people', label: 'People', image: '/images/memories/people-travelers.jpg' },
];

const SAMPLE_MEMORIES = [
  '/images/places/somnath-jyotirlinga.jpg',
  '/images/places/mahakaleshwar-jyotirlinga.jpg',
  '/images/places/trimbakeshwar-jyotirlinga.jpg',
  '/images/places/bhimashankar-jyotirlinga.jpg',
  '/images/places/dwarka-gomti-ghat.jpg',
  '/images/flow/recent-kedarnath-clean.jpg',
];

function inferAlbum(note: TripNote): Exclude<MemoryAlbumId, 'all'> {
  if (note.memoryAlbum) return note.memoryAlbum;
  const text = `${note.title} ${note.content} ${note.location || ''} ${note.category || ''}`.toLowerCase();
  if (text.includes('temple') || text.includes('jyotirlinga') || text.includes('darshan') || text.includes('aarti')) {
    return 'temples';
  }
  if (text.includes('food') || text.includes('prasad') || text.includes('meal') || text.includes('dinner')) {
    return 'food';
  }
  if (text.includes('train') || text.includes('bus') || text.includes('flight') || text.includes('travel') || text.includes('route')) {
    return 'travel';
  }
  if (text.includes('family') || text.includes('group') || text.includes('friend') || text.includes('people')) {
    return 'people';
  }
  return 'places';
}

function inferMediaType(note: TripNote): 'photo' | 'video' | 'story' {
  if (note.mediaType) return note.mediaType;
  if (note.mediaDataUrl?.startsWith('data:video/') || note.videoDuration || note.tags?.includes('video')) {
    return 'video';
  }
  if ((note.photos && note.photos.length > 0) || note.mediaDataUrl || note.thumbnailUrl) return 'photo';
  return 'story';
}

function isStockPlaceImage(url?: string): boolean {
  if (!url) return false;
  return (
    url.startsWith('/images/places/') ||
    url.startsWith('/images/flow/') ||
    url.startsWith('/images/memories/') ||
    url.includes('temple-hero')
  );
}

function resolveGalleryThumb(note: TripNote, _index: number): string {
  const isVid = inferMediaType(note) === 'video';
  if (
    note.mediaDataUrl &&
    !note.mediaDataUrl.startsWith('data:video/') &&
    !note.localDeleted &&
    !(isVid && isStockPlaceImage(note.mediaDataUrl))
  ) {
    return note.mediaDataUrl;
  }
  if (note.photos && note.photos.length > 0 && !note.localDeleted) {
    return note.photos[0];
  }
  if (note.thumbnailUrl && !(isVid && isStockPlaceImage(note.thumbnailUrl))) {
    return note.thumbnailUrl;
  }
  if (!isVid && note.originalMediaUrl && !note.originalMediaUrl.startsWith('data:video/')) {
    return resolveLocalMediaUrl(note.originalMediaUrl);
  }
  return '';
}

function resolveViewerMedia(note: TripNote, index: number): { src: string; isOriginal: boolean } {
  const isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
  if (isOnline && note.originalMediaUrl) {
    return { src: resolveLocalMediaUrl(note.originalMediaUrl), isOriginal: true };
  }
  if (note.mediaDataUrl && !note.localDeleted) {
    return { src: note.mediaDataUrl, isOriginal: false };
  }
  if (note.photos && note.photos.length > 0 && !note.localDeleted) {
    return { src: note.photos[0], isOriginal: false };
  }
  return { src: resolveGalleryThumb(note, index), isOriginal: false };
}

const videoThumbCache = new Map<string, string>();
let videoThumbQueue: Promise<void> = Promise.resolve();

function enqueueVideoThumbnail(videoUrl: string): Promise<string> {
  if (!videoUrl || typeof document === 'undefined') return Promise.resolve('');
  const cached = videoThumbCache.get(videoUrl);
  if (cached !== undefined) return Promise.resolve(cached);

  return new Promise<string>((resolve) => {
    videoThumbQueue = videoThumbQueue
      .then(
        () =>
          new Promise<void>((done) => {
            const again = videoThumbCache.get(videoUrl);
            if (again !== undefined) {
              resolve(again);
              done();
              return;
            }
            const video = document.createElement('video');
            let settled = false;
            const finish = (dataUrl: string) => {
              if (settled) return;
              settled = true;
              clearTimeout(timer);
              video.onloadeddata = null;
              video.onseeked = null;
              video.onerror = null;
              try {
                video.pause();
                video.removeAttribute('src');
                video.load();
              } catch {}
              if (videoThumbCache.size > 200) {
                const firstKey = videoThumbCache.keys().next().value;
                if (firstKey) videoThumbCache.delete(firstKey);
              }
              videoThumbCache.set(videoUrl, dataUrl);
              resolve(dataUrl);
              setTimeout(done, 30);
            };

            const timer = setTimeout(() => finish(''), 3500);
            video.preload = 'metadata';
            video.muted = true;
            video.playsInline = true;
            video.crossOrigin = 'anonymous';
            video.src = videoUrl;

            video.onloadedmetadata = () => {
              const target = Math.min(0.8, Math.max(0.1, (video.duration || 1) * 0.1));
              try {
                video.currentTime = target;
              } catch {
                finish('');
              }
            };

            video.onseeked = () => {
              try {
                const w = video.videoWidth || 320;
                const h = video.videoHeight || 180;
                const scale = Math.min(1, 320 / Math.max(w, h));
                const cw = Math.max(1, Math.round(w * scale));
                const ch = Math.max(1, Math.round(h * scale));
                const canvas = document.createElement('canvas');
                canvas.width = cw;
                canvas.height = ch;
                const ctx = canvas.getContext('2d');
                if (ctx) {
                  ctx.drawImage(video, 0, 0, cw, ch);
                  finish(canvas.toDataURL('image/jpeg', 0.65));
                  return;
                }
              } catch {}
              finish('');
            };

            video.onerror = () => finish('');
          })
      )
      .catch(() => resolve(''));
  });
}

const MemoryCardThumb: React.FC<{
  note: TripNote;
  index: number;
  showTitlePlaceholder?: boolean;
}> = ({ note, index, showTitlePlaceholder = false }) => {
  const initialSrc = resolveGalleryThumb(note, index);
  const isVid = inferMediaType(note) === 'video';
  const [src, setSrc] = useState<string>(initialSrc);
  const [triedOriginal, setTriedOriginal] = useState(false);
  const [failed, setFailed] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setSrc(resolveGalleryThumb(note, index));
    setTriedOriginal(false);
    setFailed(false);
  }, [note.id, note.mediaDataUrl, note.thumbnailUrl, note.originalMediaUrl, index]);

  useEffect(() => {
    const videoSourceUrl = note.originalMediaUrl
      ? resolveLocalMediaUrl(note.originalMediaUrl)
      : note.mediaDataUrl?.startsWith('data:video/')
      ? note.mediaDataUrl
      : '';
    if (!isVid || src || !videoSourceUrl || typeof IntersectionObserver === 'undefined') {
      return;
    }
    const cached = videoThumbCache.get(videoSourceUrl);
    if (cached) {
      setSrc(cached);
      return;
    }
    const el = containerRef.current;
    if (!el) return;
    let active = true;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          observer.disconnect();
          enqueueVideoThumbnail(videoSourceUrl).then((captured) => {
            if (active && captured) setSrc(captured);
          });
        }
      },
      { rootMargin: '120px' }
    );
    observer.observe(el);
    return () => {
      active = false;
      observer.disconnect();
    };
  }, [isVid, src, note.originalMediaUrl, note.mediaDataUrl]);

  return (
    <div ref={containerRef} className="w-full h-full">
      {src && !failed ? (
        <img
          src={src}
          alt={note.title}
          loading="lazy"
          decoding="async"
          onError={() => {
            const resolvedOrig = resolveLocalMediaUrl(note.originalMediaUrl);
            if (!isVid && !triedOriginal && resolvedOrig && resolvedOrig !== src) {
              setTriedOriginal(true);
              setSrc(resolvedOrig);
            } else {
              setFailed(true);
            }
          }}
          className="w-full h-full object-cover"
        />
      ) : (
        <div className="w-full h-full bg-gradient-to-br from-[#0c4030] via-[#133b2e] to-stone-900 flex flex-col items-center justify-center p-2 text-center">
          {isVid ? (
            <Film className="w-5 h-5 text-amber-300/80" />
          ) : (
            <ImageIcon className="w-5 h-5 text-amber-300/70" />
          )}
          {showTitlePlaceholder && (
            <span className="text-[10px] font-bold text-white/80 line-clamp-1 px-2 mt-1">
              {note.title}
            </span>
          )}
        </div>
      )}
    </div>
  );
};

export const TripMemoriesView: React.FC<TripMemoriesViewProps> = ({
  trip,
  days = [],
  places = [],
  accommodations = [],
  notes = [],
  onSaveNote,
  onSaveNotesBatch,
  onDeleteNote,
  onUpdateTripCover,
  onOpenTripSwitcher,
  onSync,
}) => {
  const [activeTab, setActiveTab] = useState<MemoryFilterTab>('all');
  const [activeAlbum, setActiveAlbum] = useState<MemoryAlbumId>('all');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterOpen, setFilterOpen] = useState(false);
  const [sortMode, setSortMode] = useState<SortMode>('newest');
  const [customAlbums, setCustomAlbums] = useState<string[]>([]);
  const [selectedCustomAlbum, setSelectedCustomAlbum] = useState<string>('all');
  const [newAlbumName, setNewAlbumName] = useState('');
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Add / Edit Modal
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [editingMemory, setEditingMemory] = useState<TripNote | null>(null);
  const [formTitle, setFormTitle] = useState('');
  const [formContent, setFormContent] = useState('');
  const [formMediaType, setFormMediaType] = useState<'photo' | 'video' | 'story'>('photo');
  const [formAlbum, setFormAlbum] = useState<Exclude<MemoryAlbumId, 'all'>>('temples');
  const [formCustomAlbum, setFormCustomAlbum] = useState('');
  const [formDayId, setFormDayId] = useState<string>('');
  const [formDate, setFormDate] = useState<string>('');
  const [formLocation, setFormLocation] = useState('');
  const [formTags, setFormTags] = useState('');
  const [formQuality, setFormQuality] = useState<CompressionQuality>('balanced');
  const [formRawFile, setFormRawFile] = useState<File | null>(null);
  const [formMediaUrl, setFormMediaUrl] = useState('');
  const [formThumbUrl, setFormThumbUrl] = useState('');
  const [formOriginalBytes, setFormOriginalBytes] = useState(0);
  const [formOptimizedBytes, setFormOptimizedBytes] = useState(0);
  const [formSavingsPercent, setFormSavingsPercent] = useState(0);
  const [formVideoDuration, setFormVideoDuration] = useState('01:30');
  const [formHighlight, setFormHighlight] = useState(false);
  const [formFavorite, setFormFavorite] = useState(false);
  const [formSetAsCover, setFormSetAsCover] = useState(false);
  const [batchPhotos, setBatchPhotos] = useState<File[]>([]);
  const [batchVideos, setBatchVideos] = useState<File[]>([]);
  const [pendingRetryBatch, setPendingRetryBatch] = useState<
    Record<
      string,
      {
        dayId: string;
        dayNumber: number;
        location: string;
        date: string;
        album: Exclude<MemoryAlbumId, 'all'>;
        photos: File[];
        videos: File[];
      }
    >
  >({});
  const [oversizedWarnings, setOversizedWarnings] = useState<{ name: string; size: number }[]>([]);
  const [queuePreviewItem, setQueuePreviewItem] = useState<{
    url: string;
    kind: 'photo' | 'video';
    name: string;
  } | null>(null);
  const [isCompressing, setIsCompressing] = useState(false);

  const batchPhotoPreviews = useMemo(
    () => batchPhotos.slice(0, 8).map((file) => ({ file, url: URL.createObjectURL(file) })),
    [batchPhotos]
  );
  const batchVideoPreviews = useMemo(
    () => batchVideos.map((file) => ({ file, url: URL.createObjectURL(file) })),
    [batchVideos]
  );
  const singleVideoPreviewUrl = useMemo(
    () => (formRawFile && formMediaType === 'video' ? URL.createObjectURL(formRawFile) : ''),
    [formRawFile, formMediaType]
  );

  useEffect(() => {
    return () => {
      batchPhotoPreviews.forEach((p) => URL.revokeObjectURL(p.url));
    };
  }, [batchPhotoPreviews]);

  useEffect(() => {
    return () => {
      batchVideoPreviews.forEach((v) => URL.revokeObjectURL(v.url));
    };
  }, [batchVideoPreviews]);

  useEffect(() => {
    return () => {
      if (singleVideoPreviewUrl) URL.revokeObjectURL(singleVideoPreviewUrl);
    };
  }, [singleVideoPreviewUrl]);
  const [isSaving, setIsSaving] = useState(false);
  const [saveProgress, setSaveProgress] = useState<{
    completed: number;
    total: number;
    completedBytes: number;
    totalBytes: number;
    currentFile: string;
    startedAt: number;
  } | null>(null);

  // Viewer, Safe Delete, Storage Manager
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const [viewerFallbackSrc, setViewerFallbackSrc] = useState<Record<string, string>>({});
  const [viewerMediaFailed, setViewerMediaFailed] = useState<Record<string, boolean>>({});
  const [collapsedDayKeys, setCollapsedDayKeys] = useState<Set<string>>(new Set());
  const toggleDayCollapsed = (key: string) => {
    setCollapsedDayKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedMemoryIds, setSelectedMemoryIds] = useState<Set<string>>(new Set());
  const [bulkEditTarget, setBulkEditTarget] = useState<TripNote[] | null>(null);
  const [bulkEditDayId, setBulkEditDayId] = useState('');
  const [bulkEditAlbum, setBulkEditAlbum] = useState<'' | 'temples' | 'places' | 'food' | 'travel' | 'people'>('');
  const [bulkEditLocation, setBulkEditLocation] = useState('');
  const [bulkDeleteTargets, setBulkDeleteTargets] = useState<TripNote[] | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<TripNote | null>(null);
  const [deleteDayTarget, setDeleteDayTarget] = useState<{
    dayNumber: number;
    title: string;
    items: TripNote[];
  } | null>(null);
  const [deleteMode, setDeleteMode] = useState<'local' | 'permanent'>('permanent');
  const [isStorageOpen, setIsStorageOpen] = useState(false);
  const [downloadMenuMemory, setDownloadMenuMemory] = useState<TripNote | null>(null);
  const [dayMenuKey, setDayMenuKey] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 2600);
  };

  // Strictly isolate memories to the active trip
  const tripMemories = useMemo(
    () => notes.filter((n) => !n.tripId || n.tripId === trip.id),
    [notes, trip.id]
  );

  // Storage & Counts Statistics
  const stats = useMemo(() => {
    const photosCount = tripMemories.filter((m) => inferMediaType(m) === 'photo').length;
    const videosCount = tripMemories.filter((m) => inferMediaType(m) === 'video').length;
    const highlightsCount = tripMemories.filter((m) => m.isPinned || m.isBookmark || m.isImportant).length;
    const favoritesCount = tripMemories.filter((m) => m.isFavorite).length;
    const uniquePlaces = new Set(tripMemories.map((m) => (m.location || '').trim()).filter(Boolean));
    const originalTotal = tripMemories.reduce((sum, m) => sum + (m.originalSizeBytes || 0), 0);
    const localTotal = tripMemories.reduce(
      (sum, m) => sum + (m.localDeleted ? 0 : m.optimizedSizeBytes || (m.mediaDataUrl?.length || 0)),
      0
    );
    return {
      total: tripMemories.length,
      photos: photosCount,
      videos: videosCount,
      places: Math.max(uniquePlaces.size, trip.placesCount || 0),
      days: days.length || 1,
      highlights: highlightsCount,
      favorites: favoritesCount,
      originalTotal,
      localTotal,
    };
  }, [tripMemories, trip.placesCount, days.length]);

  const albumCounts = useMemo(() => {
    const counts: Record<MemoryAlbumId, number> = {
      all: tripMemories.length,
      temples: 0,
      places: 0,
      food: 0,
      travel: 0,
      people: 0,
    };
    for (const m of tripMemories) {
      counts[inferAlbum(m)] += 1;
    }
    return counts;
  }, [tripMemories]);

  // Discovered custom albums from memories + created albums
  const allCustomAlbums = useMemo(() => {
    const set = new Set<string>(customAlbums);
    tripMemories.forEach((m) => {
      if (m.albumName) set.add(m.albumName);
    });
    return Array.from(set);
  }, [customAlbums, tripMemories]);

  // Filtered & sorted memories
  const filteredMemories = useMemo(() => {
    const list = tripMemories.filter((m) => {
      const mType = inferMediaType(m);
      const mAlbum = inferAlbum(m);

      if (activeTab === 'photos' && mType !== 'photo') return false;
      if (activeTab === 'videos' && mType !== 'video') return false;
      if (activeTab === 'places' && mAlbum !== 'places' && mAlbum !== 'temples') return false;
      if (activeTab === 'highlights' && !m.isPinned && !m.isBookmark && !m.isImportant) return false;
      if (activeTab === 'favorites' && !m.isFavorite) return false;
      if (activeAlbum !== 'all' && mAlbum !== activeAlbum) return false;
      if (selectedCustomAlbum !== 'all' && m.albumName !== selectedCustomAlbum) return false;

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          m.title.toLowerCase().includes(q) ||
          m.content.toLowerCase().includes(q) ||
          (m.location && m.location.toLowerCase().includes(q)) ||
          (m.date && m.date.toLowerCase().includes(q)) ||
          (m.albumName && m.albumName.toLowerCase().includes(q)) ||
          (m.tags && m.tags.some((t) => t.toLowerCase().includes(q))) ||
          mAlbum.includes(q)
        );
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortMode === 'oldest') {
        return new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime();
      }
      if (sortMode === 'day') {
        return (a.dayNumber || 1) - (b.dayNumber || 1);
      }
      if (sortMode === 'favorites') {
        return Number(Boolean(b.isFavorite)) - Number(Boolean(a.isFavorite));
      }
      return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
    });
  }, [tripMemories, activeTab, activeAlbum, selectedCustomAlbum, searchQuery, sortMode]);

  // Group by Day for Timeline
  const dayGroups = useMemo(() => {
    const groups: {
      key: string;
      dayNumber: number;
      title: string;
      dateLabel: string;
      items: TripNote[];
    }[] = [];

    const dayMap = new Map<string, ItineraryDay>();
    const dayByNumber = new Map<number, ItineraryDay>();
    days.forEach((d) => {
      dayMap.set(d.id, d);
      if (d.dayNumber && !dayByNumber.has(d.dayNumber)) {
        dayByNumber.set(d.dayNumber, d);
      }
    });

    const bucket = new Map<string, TripNote[]>();
    filteredMemories.forEach((m) => {
      const matchedDay =
        (m.dayId ? dayMap.get(m.dayId) : undefined) ||
        (m.dayNumber ? dayByNumber.get(m.dayNumber) : undefined);
      const key = matchedDay ? matchedDay.id : `day-${m.dayNumber || 1}`;
      if (!bucket.has(key)) bucket.set(key, []);
      bucket.get(key)!.push(m);
    });

    bucket.forEach((items, key) => {
      const d = dayMap.get(key);
      const dayNumber = d?.dayNumber || items[0]?.dayNumber || 1;
      const itemLocation = items.find(
        (x) => x.location && !/^day\s*\d+$/i.test(x.location.trim())
      )?.location;
      const dayTitleClean =
        d?.title && !/^day\s*\d+$/i.test(d.title.trim()) ? d.title : undefined;
      const title =
        itemLocation || dayTitleClean || d?.title || trip.destination || trip.title;
      const rawDate = d?.date || items.find((x) => x.date)?.date;
      let dateLabel = 'Trip Moment';
      if (rawDate) {
        try {
          dateLabel = new Date(rawDate + 'T12:00:00').toLocaleDateString('en-IN', {
            month: 'short',
            day: 'numeric',
            year: 'numeric',
          });
        } catch {
          dateLabel = rawDate;
        }
      }
      groups.push({ key, dayNumber, title, dateLabel, items });
    });

    groups.sort((a, b) => a.dayNumber - b.dayNumber);
    return groups;
  }, [filteredMemories, days, trip.destination, trip.title]);

  const openAddModal = (preset?: TripNote) => {
    setFormRawFile(null);
    setBatchPhotos([]);
    setBatchVideos([]);
    setOversizedWarnings([]);
    if (preset) {
      setEditingMemory(preset);
      setFormTitle(preset.title || '');
      setFormContent(preset.content || '');
      setFormMediaType(inferMediaType(preset));
      setFormAlbum(inferAlbum(preset));
      setFormCustomAlbum(preset.albumName || '');
      const matchedPresetDay =
        (preset.dayId ? days.find((d) => d.id === preset.dayId) : undefined) ||
        (preset.dayNumber ? days.find((d) => d.dayNumber === preset.dayNumber) : undefined);
      setFormDayId(preset.dayId || matchedPresetDay?.id || '');
      setFormDate(preset.date || trip.startDate || '');
      setFormLocation(preset.location || '');
      setFormTags((preset.tags || []).join(' '));
      setFormQuality(preset.compressionQuality || 'balanced');
      setFormMediaUrl(preset.mediaDataUrl || preset.photos?.[0] || '');
      setFormThumbUrl(preset.thumbnailUrl || '');
      setFormOriginalBytes(preset.originalSizeBytes || 0);
      setFormOptimizedBytes(preset.optimizedSizeBytes || 0);
      setFormSavingsPercent(
        preset.originalSizeBytes && preset.optimizedSizeBytes
          ? Math.max(0, Math.round(((preset.originalSizeBytes - preset.optimizedSizeBytes) / preset.originalSizeBytes) * 100))
          : 0
      );
      setFormVideoDuration(preset.videoDuration || '01:30');
      setFormHighlight(Boolean(preset.isPinned || preset.isBookmark));
      setFormFavorite(Boolean(preset.isFavorite));
      setFormSetAsCover(false);
    } else {
      setEditingMemory(null);
      setFormTitle('');
      setFormContent('');
      setFormMediaType(activeTab === 'videos' ? 'video' : 'photo');
      setFormAlbum(activeAlbum !== 'all' ? activeAlbum : 'temples');
      setFormCustomAlbum(selectedCustomAlbum !== 'all' ? selectedCustomAlbum : '');
      setFormDayId(days[0]?.id || '');
      setFormDate(days[0]?.date || trip.startDate || '');
      setFormLocation(days[0]?.title || trip.destination || '');
      setFormTags('#NIKDHARA');
      setFormQuality('balanced');
      setFormMediaUrl('');
      setFormThumbUrl('');
      setFormOriginalBytes(0);
      setFormOptimizedBytes(0);
      setFormSavingsPercent(0);
      setFormVideoDuration('01:30');
      setFormHighlight(false);
      setFormFavorite(false);
      setFormSetAsCover(false);
    }
    setIsAddOpen(true);
  };

  // Automatic Trip-Day & Place linking when Date changes
  const handleDateAutoLink = (newDate: string) => {
    setFormDate(newDate);
    if (!newDate) return;
    const matchedDay = days.find((d) => d.date === newDate);
    if (matchedDay) {
      setFormDayId(matchedDay.id);
      if (!formLocation.trim() || days.some((d) => d.title === formLocation)) {
        setFormLocation(matchedDay.title);
      }
      showToast(`Auto-linked to Day ${matchedDay.dayNumber} — ${matchedDay.title}`);
    }
  };

  const isAlreadySavedFile = (f: File) => {
    const baseName = f.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim().toLowerCase();
    return tripMemories.some((m) => {
      const mTitle = (m.title || '').toLowerCase();
      const sameName = mTitle === baseName || mTitle.endsWith(`— ${baseName}`) || mTitle.endsWith(`- ${baseName}`);
      if (!sameName) return false;
      return !m.originalSizeBytes || m.originalSizeBytes === f.size;
    });
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const MAX_MEDIA_BYTES = 200 * 1024 * 1024; // 200 MB limit with safe 2 MB chunked streaming
    const files = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    if (files.length === 0) return;

    const nonOversized = files.filter((f) => f.size <= MAX_MEDIA_BYTES);
    const oversized = files
      .filter((f) => f.size > MAX_MEDIA_BYTES)
      .map((f) => ({ name: f.name, size: f.size }));

    // Deduplicate: never re-upload already saved images/videos
    const validFiles = nonOversized.filter((f) => !isAlreadySavedFile(f));
    const alreadySavedCount = nonOversized.length - validFiles.length;

    if (oversized.length > 0) {
      setOversizedWarnings((prev) => [...prev, ...oversized]);
      showToast(
        `${oversized.length} file(s) over 200 MB skipped — please compress & re-upload`
      );
    } else if (alreadySavedCount > 0 && validFiles.length === 0) {
      showToast(`Skipped ${alreadySavedCount} already-saved file(s) — no duplicate upload needed`);
      return;
    } else if (alreadySavedCount > 0) {
      showToast(`Skipped ${alreadySavedCount} already-saved file(s); queued ${validFiles.length} new file(s)`);
    }

    if (validFiles.length === 0) {
      return;
    }

    // Multi-file selection (or appending to an existing batch): separate into Photos & Videos without auto-saving
    if (!editingMemory && (validFiles.length > 1 || files.length > 1 || batchPhotos.length + batchVideos.length > 0)) {
      const photos = validFiles.filter((f) => !isVideoFile(f));
      const videos = validFiles.filter((f) => isVideoFile(f));
      setBatchPhotos((prev) => [...prev, ...photos]);
      setBatchVideos((prev) => [...prev, ...videos]);
      setFormRawFile(null);
      setFormMediaUrl('');
      setFormThumbUrl('');
      if (oversized.length === 0) {
        showToast(`Separated ${photos.length} photo(s) & ${videos.length} video(s) — ready to save`);
      }
      return;
    }

    setBatchPhotos([]);
    setBatchVideos([]);
    const file = validFiles[0];
    setFormRawFile(file);
    setIsCompressing(true);
    try {
      const result = await compressMediaFile(file, formQuality);
      setFormMediaType(result.mediaType);
      setFormMediaUrl(result.optimizedDataUrl);
      setFormThumbUrl(result.thumbnailUrl);
      setFormOriginalBytes(result.originalBytes);
      setFormOptimizedBytes(result.optimizedBytes);
      setFormSavingsPercent(result.savingsPercent);
      if (result.videoDuration) setFormVideoDuration(result.videoDuration);
      if (!formTitle.trim()) {
        setFormTitle(file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' '));
      }
    } finally {
      setIsCompressing(false);
    }
  };

  const handleRecompressQuality = async (q: CompressionQuality) => {
    setFormQuality(q);
    if (formRawFile) {
      setIsCompressing(true);
      try {
        const result = await compressMediaFile(formRawFile, q);
        setFormMediaUrl(result.optimizedDataUrl);
        setFormThumbUrl(result.thumbnailUrl);
        setFormOriginalBytes(result.originalBytes);
        setFormOptimizedBytes(result.optimizedBytes);
        setFormSavingsPercent(result.savingsPercent);
      } finally {
        setIsCompressing(false);
      }
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const hasBatch = !editingMemory && (batchPhotos.length > 0 || batchVideos.length > 0);
    if (!hasBatch && !formTitle.trim()) return;
    setIsSaving(true);
    try {
      const chosenDay = days.find((d) => d.id === formDayId);
      const parsedTags = formTags
        .split(/[\s,]+/)
        .map((t) => t.trim())
        .filter(Boolean);

      if (hasBatch) {
        const readAsDataUrl = (f: File) =>
          new Promise<string>((resolve) => {
            const reader = new FileReader();
            reader.onload = (ev) => resolve((ev.target?.result as string) || '');
            reader.onerror = () => resolve('');
            reader.readAsDataURL(f);
          });

        const allFiles: { file: File; kind: 'photo' | 'video' }[] = [
          ...batchPhotos.map((file) => ({ file, kind: 'photo' as const })),
          ...batchVideos.map((file) => ({ file, kind: 'video' as const })),
        ];

        const totalBytes = allFiles.reduce((acc, item) => acc + (item.file.size || 0), 0);
        const startedAt = Date.now();
        let completedBytes = 0;
        let completedCount = 0;
        setSaveProgress({
          completed: 0,
          total: allFiles.length,
          completedBytes: 0,
          totalBytes,
          currentFile: allFiles[0]?.file.name || '',
          startedAt,
        });

        let coverSet = false;
        let savedPhotos = 0;
        let savedVideos = 0;
        const failedPhotos: File[] = [];
        const failedVideos: File[] = [];
        const retryKey = chosenDay?.id || `day-${chosenDay?.dayNumber || 1}`;
        // Fast 1.5s reachability probe once before fanning out 150+ files
        let mediaServerReachable = await probeMediaServerReachable();

        const pendingBatch: Partial<TripNote>[] = [];
        const flushBatch = async (force = false) => {
          if (pendingBatch.length === 0) return;
          if (!force && pendingBatch.length < 16) return;
          const chunk = pendingBatch.splice(0, pendingBatch.length);
          if (onSaveNotesBatch) {
            await onSaveNotesBatch(chunk);
          } else {
            for (const item of chunk) {
              await onSaveNote(item as any);
            }
          }
        };

        const processOneEntry = async (entry: { file: File; kind: 'photo' | 'video' }) => {
          const f = entry.file;
          if (f.size > 200 * 1024 * 1024 || isAlreadySavedFile(f)) {
            completedCount++;
            return;
          }
          try {
            const pre = (entry as any).__preUploaded;
            const memoryId = pre?.id || generateUUID();
            const result = await compressMediaFile(f, formQuality);
            let originalMediaUrl: string | undefined = pre?.url;
            let originalSizeBytes = pre?.sizeBytes || result.originalBytes;
            let localMediaDataUrl = result.optimizedDataUrl;

            if (!originalMediaUrl) {
              const uploaded = mediaServerReachable ? await uploadOriginalMediaToServer(memoryId, f) : null;
              if (uploaded) {
                originalMediaUrl = uploaded.url;
                originalSizeBytes = uploaded.sizeBytes;
              } else {
                mediaServerReachable = false;
                if (entry.kind === 'video' && !localMediaDataUrl && f.size <= 12 * 1024 * 1024) {
                  localMediaDataUrl = await new Promise<string>((resolve) => {
                    const reader = new FileReader();
                    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
                    reader.onerror = () => resolve('');
                    reader.readAsDataURL(f);
                  });
                }
              }
            }

            const baseName = f.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');
            const itemTitle = formTitle.trim() ? `${formTitle.trim()} — ${baseName}` : baseName;

            pendingBatch.push({
              id: memoryId,
              title: itemTitle || `${entry.kind === 'video' ? 'Video' : 'Photo'} Memory`,
              content: formContent.trim() || `${itemTitle} from ${formLocation || trip.title}`,
              category: 'General',
              noteType: 'Experience',
              dayId: formDayId || undefined,
              dayNumber: chosenDay?.dayNumber || 1,
              date: formDate || chosenDay?.date || trip.startDate,
              location: formLocation.trim() || chosenDay?.title || trip.destination,
              photos: [],
              mediaType: entry.kind,
              memoryAlbum: formAlbum,
              albumName: formCustomAlbum.trim() || undefined,
              mediaDataUrl: localMediaDataUrl,
              thumbnailUrl: result.thumbnailUrl,
              originalMediaUrl,
              originalSizeBytes,
              optimizedSizeBytes: result.optimizedBytes,
              compressionQuality: formQuality,
              localDeleted: false,
              videoDuration: entry.kind === 'video' ? result.videoDuration : undefined,
              isPinned: formHighlight,
              isBookmark: formHighlight,
              isFavorite: formFavorite,
              tags: parsedTags.length > 0 ? parsedTags : [formAlbum, entry.kind],
            });

            if (!coverSet && formSetAsCover && onUpdateTripCover && entry.kind === 'photo' && result.optimizedDataUrl) {
              coverSet = true;
              onUpdateTripCover(result.optimizedDataUrl).catch(() => {});
            }
            if (entry.kind === 'photo') savedPhotos++;
            else savedVideos++;
          } catch {
            if (entry.kind === 'photo') failedPhotos.push(f);
            else failedVideos.push(f);
          }

          completedCount++;
          completedBytes += f.size || 0;
          setSaveProgress({
            completed: completedCount,
            total: allFiles.length,
            completedBytes,
            totalBytes,
            currentFile: `${f.name} (${formatBytes(f.size)})`,
            startedAt,
          });
        };

        // 4-worker concurrent pool for 150+ photos/videos without freezing UI or exhausting RAM
        const CONCURRENCY = 4;
        for (let i = 0; i < allFiles.length; i += CONCURRENCY) {
          const slice = allFiles.slice(i, i + CONCURRENCY);
          await Promise.all(slice.map((entry) => processOneEntry(entry)));
          await flushBatch(false);
        }
        await flushBatch(true);

        const totalFailed = failedPhotos.length + failedVideos.length;
        if (totalFailed > 0) {
          setPendingRetryBatch((prev) => ({
            ...prev,
            [retryKey]: {
              dayId: formDayId,
              dayNumber: chosenDay?.dayNumber || 1,
              location: formLocation,
              date: formDate,
              album: formAlbum,
              photos: failedPhotos,
              videos: failedVideos,
            },
          }));
        } else {
          setPendingRetryBatch((prev) => {
            const next = { ...prev };
            delete next[retryKey];
            return next;
          });
        }

        setBatchPhotos([]);
        setBatchVideos([]);
        setIsAddOpen(false);
        showToast(
          totalFailed > 0
            ? `Saved ${savedPhotos} photo(s) & ${savedVideos} video(s). ${totalFailed} failed — tap 3 dots → Continue Upload`
            : `Saved ${savedPhotos} photo(s) & ${savedVideos} video(s) separately${coverSet ? ' + Cover set!' : '!'}`
        );
        return;
      }

      const memoryId = editingMemory?.id || generateUUID();
      setSaveProgress({
        completed: 0,
        total: 1,
        completedBytes: 0,
        totalBytes: formRawFile?.size || 0,
        currentFile: formRawFile ? `${formRawFile.name} (${formatBytes(formRawFile.size)})` : formTitle.trim(),
        startedAt: Date.now(),
      });

      let originalMediaUrl = editingMemory?.originalMediaUrl;
      let originalSizeBytes = formOriginalBytes || editingMemory?.originalSizeBytes;
      let fallbackVideoDataUrl = '';
      if (formRawFile) {
        const uploaded = await uploadOriginalMediaToServer(memoryId, formRawFile);
        if (uploaded) {
          originalMediaUrl = uploaded.url;
          originalSizeBytes = uploaded.sizeBytes;
        } else if (isVideoFile(formRawFile) && !formMediaUrl && formRawFile.size <= 25 * 1024 * 1024) {
          fallbackVideoDataUrl = await new Promise<string>((resolve) => {
            const reader = new FileReader();
            reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
            reader.onerror = () => resolve('');
            reader.readAsDataURL(formRawFile);
          });
        }
      }

      const finalMediaUrl = fallbackVideoDataUrl || formMediaUrl || undefined;

      await onSaveNote({
        id: memoryId,
        title: formTitle.trim(),
        content: formContent.trim() || `${formAlbum.toUpperCase()} memory from ${trip.title}`,
        category: 'General',
        noteType: 'Experience',
        dayId: formDayId || undefined,
        dayNumber: chosenDay?.dayNumber || editingMemory?.dayNumber || 1,
        date: formDate || chosenDay?.date || trip.startDate,
        location: formLocation.trim() || chosenDay?.title || trip.destination,
        photos: finalMediaUrl && formMediaType === 'photo' ? [finalMediaUrl] : [],
        mediaType: formMediaType,
        memoryAlbum: formAlbum,
        albumName: formCustomAlbum.trim() || undefined,
        mediaDataUrl: finalMediaUrl,
        thumbnailUrl: formThumbUrl || finalMediaUrl,
        originalMediaUrl,
        originalSizeBytes,
        optimizedSizeBytes: formOptimizedBytes || editingMemory?.optimizedSizeBytes,
        compressionQuality: formQuality,
        localDeleted: false,
        videoDuration: formMediaType === 'video' ? formVideoDuration : undefined,
        isPinned: formHighlight,
        isBookmark: formHighlight,
        isFavorite: formFavorite,
        tags: parsedTags.length > 0 ? parsedTags : [formAlbum, formMediaType],
      });
      if (formSetAsCover && onUpdateTripCover && finalMediaUrl && formMediaType !== 'video') {
        await onUpdateTripCover(finalMediaUrl);
      }
      setIsAddOpen(false);
      showToast(
        formSetAsCover && formMediaType !== 'video'
          ? 'Memory saved & set as Trip Cover!'
          : editingMemory
          ? 'Memory updated'
          : 'Memory saved & optimized'
      );
    } finally {
      setIsSaving(false);
      setSaveProgress(null);
    }
  };

  const handleToggleFavorite = async (m: TripNote) => {
    await onSaveNote({
      id: m.id,
      title: m.title,
      content: m.content,
      category: m.category,
      isFavorite: !m.isFavorite,
    });
    showToast(!m.isFavorite ? 'Added to Favorites' : 'Removed from Favorites');
  };

  const handleToggleHighlight = async (m: TripNote) => {
    const next = !(m.isPinned || m.isBookmark);
    await onSaveNote({
      id: m.id,
      title: m.title,
      content: m.content,
      category: m.category,
      isPinned: next,
      isBookmark: next,
    });
    showToast(next ? 'Added to Highlights' : 'Removed from Highlights');
  };

  const handleDownload = (m: TripNote, quality: 'optimized' | 'original') => {
    const idx = Math.max(0, filteredMemories.findIndex((x) => x.id === m.id));
    const origUrl = m.originalMediaUrl || '';
    const href =
      quality === 'original' && origUrl
        ? origUrl.startsWith('/api/media')
          ? `${origUrl}&download=1`
          : origUrl
        : resolveViewerMedia(m, idx).src;
    const link = document.createElement('a');
    link.href = href;
    link.download = `${m.title.replace(/[^a-zA-Z0-9_-]/g, '_')}.${inferMediaType(m) === 'video' ? 'mp4' : 'jpg'}`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setDownloadMenuMemory(null);
    showToast(`Downloading ${quality} file...`);
  };

  const handleShare = async (m: TripNote) => {
    const shareText = `${m.title}${m.location ? ` — ${m.location}` : ''} (${trip.title})`;
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: m.title,
          text: shareText,
        });
        return;
      } catch {
        // User cancelled or share failed; fall back to clipboard
      }
    }
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(shareText);
        showToast('Copied memory details to clipboard!');
        return;
      } catch {}
    }
    showToast('Memory details ready to share');
  };

  const handleExecuteDelete = async () => {
    if (!deleteTarget) return;
    if (deleteMode === 'local') {
      await onSaveNote({
        id: deleteTarget.id,
        title: deleteTarget.title,
        content: deleteTarget.content,
        category: deleteTarget.category,
        mediaDataUrl: undefined,
        photos: [],
        localDeleted: true,
      });
      setDeleteTarget(null);
      setViewerIndex(null);
      showToast('Local copy removed — original kept safely in server vault');
    } else {
      if (deleteTarget.originalMediaUrl) {
        await deleteOriginalMediaFromServer(deleteTarget.id);
      }
      if (onDeleteNote) {
        await onDeleteNote(deleteTarget.id);
      }
      setDeleteTarget(null);
      setViewerIndex(null);
      showToast('Memory permanently deleted');
    }
  };

  const handleFreeAllLocalSpace = async () => {
    let freed = 0;
    for (const m of tripMemories) {
      if (m.originalMediaUrl && !m.localDeleted && m.mediaDataUrl) {
        freed += m.optimizedSizeBytes || m.mediaDataUrl.length;
        await onSaveNote({
          id: m.id,
          title: m.title,
          content: m.content,
          category: m.category,
          mediaDataUrl: undefined,
          photos: [],
          localDeleted: true,
        });
      }
    }
    setIsStorageOpen(false);
    showToast(freed > 0 ? `Freed ${formatBytes(freed)} on device!` : 'All local copies already optimized');
  };

  const formatTripDates = () => {
    if (!trip.startDate || !trip.endDate) return 'Dates to be decided';
    try {
      const s = new Date(trip.startDate + 'T12:00:00').toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'short',
      });
      const e = new Date(trip.endDate + 'T12:00:00').toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });
      return `${s} – ${e}`;
    } catch {
      return `${trip.startDate} – ${trip.endDate}`;
    }
  };

  const activeViewerMemory =
    viewerIndex !== null && filteredMemories[viewerIndex] ? filteredMemories[viewerIndex] : null;

  return (
    <div className="bg-[#FAF5EA] text-[#192722] space-y-5 pb-32 overflow-x-hidden select-none">
      {/* Toast */}
      {toastMsg && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[120] bg-[#0c4030] text-white px-4 py-2 rounded-full text-xs font-bold shadow-xl border border-amber-300/40 flex items-center gap-2">
          <Check className="w-3.5 h-3.5 text-emerald-300" />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* ===================================================================== */}
      {/* 1. MOCKUP-INSPIRED 3D HERO HEADER (Memories + 6-Stat Glass Bar)       */}
      {/* ===================================================================== */}
      <div className="relative rounded-3xl overflow-hidden text-white min-h-[215px] sm:min-h-[240px] flex flex-col justify-between p-4 sm:p-5 bg-stone-900 border border-amber-400/30 shadow-[0_18px_42px_-12px_rgba(12,64,48,0.42),0_6px_18px_-4px_rgba(217,119,6,0.2)] card-3d shimmer-sheen">
        <div
          className="absolute inset-0 bg-cover bg-center"
          style={{ backgroundImage: `url('/images/flow/itinerary_header_clean_bg.jpg')` }}
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#07261d]/75 via-[#092e23]/45 to-[#062018]/90" />

        {/* Top Row: Trip Switcher Pill & Circular Glass Actions */}
        <div className="relative z-10 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onOpenTripSwitcher}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-black/40 hover:bg-black/60 backdrop-blur-md border border-white/25 text-xs font-bold text-white transition-all cursor-pointer max-w-[60%] truncate"
          >
            <span className="text-amber-300 shrink-0">📅</span>
            <span className="truncate">{trip.title}</span>
            <ChevronDown className="w-3.5 h-3.5 text-amber-200 shrink-0" />
          </button>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSearchOpen((prev) => !prev)}
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-black/40 hover:bg-black/60 backdrop-blur-md text-white flex items-center justify-center border border-white/25 shadow-sm transition-all card-press-3d cursor-pointer"
              title="Search Memories"
              aria-label="Search Memories"
            >
              <Search className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                if (onSync) onSync();
                showToast('Trip memories synced & backed up');
              }}
              className="relative w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-black/40 hover:bg-black/60 backdrop-blur-md text-white flex items-center justify-center border border-white/25 shadow-sm transition-all card-press-3d cursor-pointer"
              title="Cloud Sync"
              aria-label="Sync Memories"
            >
              <Cloud className="w-4 h-4 text-emerald-200" />
              <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 bg-emerald-500 rounded-full border border-black flex items-center justify-center">
                <Check className="w-2 h-2 text-white stroke-[3]" />
              </span>
            </button>
            <button
              type="button"
              onClick={() => setFilterOpen((prev) => !prev)}
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-black/40 hover:bg-black/60 backdrop-blur-md text-white flex items-center justify-center border border-white/25 shadow-sm transition-all card-press-3d cursor-pointer"
              title="Filter & Sort"
              aria-label="Filter Memories"
            >
              <SlidersHorizontal className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setIsStorageOpen(true)}
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-black/40 hover:bg-black/60 backdrop-blur-md text-white flex items-center justify-center border border-white/25 shadow-sm transition-all card-press-3d cursor-pointer"
              title="Storage Manager"
              aria-label="Storage Manager"
            >
              <HardDrive className="w-4 h-4 text-amber-200" />
            </button>
          </div>
        </div>

        {/* Middle Hero: Layered Photo Badge + Memories Title */}
        <div className="relative z-10 flex items-center justify-between gap-3 py-2.5">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-white/15 backdrop-blur-md border border-white/30 flex items-center justify-center shadow-lg shrink-0">
              <Camera className="w-6 h-6 text-amber-200" />
            </div>
            <div>
              <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight leading-none drop-shadow-sm">
                Memories
              </h1>
              <p className="text-[11px] text-amber-100/90 font-semibold mt-1">
                Photos • Videos • Places • Experiences
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => openAddModal()}
            className="px-3.5 py-2 rounded-full bg-gradient-to-r from-[#0F5B44] to-emerald-600 hover:brightness-110 text-white text-xs font-extrabold shadow-lg border border-emerald-300/40 flex items-center gap-1.5 card-press-3d cursor-pointer shrink-0"
          >
            <Plus className="w-3.5 h-3.5 stroke-[2.8]" />
            <span>Add</span>
          </button>
        </div>

        {/* Bottom 6-Tile Glass Stats Bar with Colored Icon Pills */}
        <div className="relative z-10 grid grid-cols-3 sm:grid-cols-6 gap-1.5 bg-black/40 backdrop-blur-md rounded-2xl p-2 border border-white/15">
          <div className="flex items-center gap-1.5 px-2 py-1 rounded-xl bg-white/10">
            <span className="w-6 h-6 rounded-lg bg-violet-500/80 flex items-center justify-center shrink-0">
              <ImageIcon className="w-3.5 h-3.5 text-white" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-black text-white leading-none">{stats.photos}</p>
              <p className="text-[9px] font-bold text-violet-200 mt-0.5">Photos</p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 px-2 py-1 rounded-xl bg-white/10">
            <span className="w-6 h-6 rounded-lg bg-rose-500/80 flex items-center justify-center shrink-0">
              <Film className="w-3.5 h-3.5 text-white" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-black text-white leading-none">{stats.videos}</p>
              <p className="text-[9px] font-bold text-rose-200 mt-0.5">Videos</p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 px-2 py-1 rounded-xl bg-white/10">
            <span className="w-6 h-6 rounded-lg bg-amber-500/80 flex items-center justify-center shrink-0">
              <MapPin className="w-3.5 h-3.5 text-white" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-black text-white leading-none">{stats.places}</p>
              <p className="text-[9px] font-bold text-amber-200 mt-0.5">Places</p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 px-2 py-1 rounded-xl bg-white/10">
            <span className="w-6 h-6 rounded-lg bg-sky-500/80 flex items-center justify-center shrink-0">
              <Clock className="w-3.5 h-3.5 text-white" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-black text-white leading-none">{stats.days}</p>
              <p className="text-[9px] font-bold text-sky-200 mt-0.5">Days</p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 px-2 py-1 rounded-xl bg-white/10">
            <span className="w-6 h-6 rounded-lg bg-yellow-500/85 flex items-center justify-center shrink-0">
              <Star className="w-3.5 h-3.5 text-white fill-white" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-black text-white leading-none">{stats.highlights}</p>
              <p className="text-[9px] font-bold text-yellow-200 mt-0.5">Highlights</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setIsStorageOpen(true)}
            className="flex items-center gap-1.5 px-2 py-1 rounded-xl bg-white/10 hover:bg-white/20 transition-colors cursor-pointer text-left"
          >
            <span className="w-6 h-6 rounded-lg bg-emerald-500/80 flex items-center justify-center shrink-0">
              <HardDrive className="w-3.5 h-3.5 text-white" />
            </span>
            <div className="min-w-0">
              <p className="text-[11px] font-black text-white leading-none truncate">
                {formatBytes(stats.localTotal)}
              </p>
              <p className="text-[9px] font-bold text-emerald-200 mt-0.5">Storage</p>
            </div>
          </button>
        </div>
      </div>

      {/* Search Bar */}
      {searchOpen && (
        <div className="animate-in fade-in duration-150">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search memories by place, temple, album, date, #tag, or caption..."
            className="w-full px-4 py-2.5 rounded-2xl bg-white border border-[#d4a359]/60 text-xs sm:text-sm text-gray-900 outline-none focus:ring-2 focus:ring-[#0c4030]"
            autoFocus
          />
        </div>
      )}

      {/* Filter & Sort Panel */}
      {filterOpen && (
        <div className="bg-white rounded-2xl p-3.5 border border-[#e2d5bd] shadow-sm space-y-2.5 animate-in fade-in duration-150 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-black text-[#0c4030]">Sort &amp; Albums</span>
            <button
              type="button"
              onClick={() => {
                setActiveTab('all');
                setActiveAlbum('all');
                setSelectedCustomAlbum('all');
                setSortMode('newest');
                setSearchQuery('');
              }}
              className="text-[11px] font-bold text-amber-700 hover:underline cursor-pointer"
            >
              Reset Filters
            </button>
          </div>
          <div className="flex items-center gap-1.5 flex-wrap">
            {(
              [
                { id: 'newest', label: 'Newest First' },
                { id: 'oldest', label: 'Oldest First' },
                { id: 'day', label: 'By Trip Day' },
                { id: 'favorites', label: 'Favorites First' },
              ] as { id: SortMode; label: string }[]
            ).map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setSortMode(s.id)}
                className={`px-3 py-1 rounded-full font-bold cursor-pointer ${
                  sortMode === s.id
                    ? 'bg-[#0c4030] text-white'
                    : 'bg-[#FAF5EA] text-[#0c4030] border border-[#e2d5bd]'
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>

          {/* Custom Albums Row */}
          <div className="pt-1 border-t border-[#e2d5bd]/60 flex items-center gap-2 flex-wrap">
            <input
              type="text"
              value={newAlbumName}
              onChange={(e) => setNewAlbumName(e.target.value)}
              placeholder="New album name..."
              className="px-3 py-1.5 rounded-xl border border-[#e2d5bd] text-xs outline-none flex-1 min-w-[140px]"
            />
            <button
              type="button"
              onClick={() => {
                const trimmed = newAlbumName.trim();
                if (!trimmed) return;
                setCustomAlbums((prev) => Array.from(new Set([...prev, trimmed])));
                setSelectedCustomAlbum(trimmed);
                setNewAlbumName('');
                showToast(`Created album "${trimmed}"`);
              }}
              className="px-3 py-1.5 rounded-xl bg-[#0c4030] text-white font-bold text-xs cursor-pointer"
            >
              + Create Album
            </button>
          </div>
          {allCustomAlbums.length > 0 && (
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => setSelectedCustomAlbum('all')}
                className={`px-2.5 py-1 rounded-full text-[11px] font-bold cursor-pointer ${
                  selectedCustomAlbum === 'all' ? 'bg-amber-600 text-white' : 'bg-gray-100 text-gray-700'
                }`}
              >
                All Albums
              </button>
              {allCustomAlbums.map((alb) => (
                <button
                  key={alb}
                  type="button"
                  onClick={() => setSelectedCustomAlbum(alb)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-bold cursor-pointer ${
                    selectedCustomAlbum === alb ? 'bg-amber-600 text-white' : 'bg-gray-100 text-gray-700'
                  }`}
                >
                  {alb}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* 2. FILTER PILLS (Isolated Memory Views)                               */}
      {/* ===================================================================== */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar text-xs">
        {(
          [
            { id: 'all', label: 'All Memories', icon: Layers },
            { id: 'photos', label: 'Photos', icon: ImageIcon },
            { id: 'videos', label: 'Videos', icon: Film },
            { id: 'places', label: 'Places', icon: MapPin },
            { id: 'trip-images', label: 'Trip Images', icon: Camera },
            { id: 'highlights', label: 'Highlights', icon: Star },
            { id: 'favorites', label: 'Favorites', icon: Heart },
            { id: 'timeline', label: 'Timeline', icon: Clock },
          ] as { id: MemoryFilterTab; label: string; icon: any }[]
        ).map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-3.5 py-2 rounded-full font-bold shrink-0 flex items-center gap-1.5 transition-all card-press-3d cursor-pointer ${
                isActive
                  ? 'bg-[#0c4030] text-white shadow-sm'
                  : 'bg-white border border-[#e2d5bd] text-[#0c4030] hover:bg-amber-50'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
        {filteredMemories.length > 0 && (
          <button
            type="button"
            onClick={() => {
              setSelectionMode((prev) => {
                if (prev) setSelectedMemoryIds(new Set());
                return !prev;
              });
            }}
            className={`px-3.5 py-2 rounded-full font-bold shrink-0 flex items-center gap-1.5 transition-all card-press-3d cursor-pointer ${
              selectionMode
                ? 'bg-rose-600 text-white shadow-sm'
                : 'bg-white border border-[#e2d5bd] text-[#0c4030] hover:bg-amber-50'
            }`}
          >
            <CheckSquare className="w-3.5 h-3.5" />
            <span>{selectionMode ? 'Cancel Select' : 'Select Multiple'}</span>
          </button>
        )}
      </div>

      {selectionMode && (
        <BulkSelectionBar
          selectedCount={selectedMemoryIds.size}
          totalCount={filteredMemories.length}
          selectionMode={selectionMode}
          onToggleSelectionMode={() => {
            setSelectionMode(false);
            setSelectedMemoryIds(new Set());
          }}
          onSelectAll={() => setSelectedMemoryIds(new Set(filteredMemories.map((m) => m.id)))}
          onClearSelection={() => setSelectedMemoryIds(new Set())}
          onBulkDelete={() => {
            const targets = filteredMemories.filter((m) => selectedMemoryIds.has(m.id));
            if (targets.length === 0) {
              showToast('Tap memories to select them first');
              return;
            }
            setBulkDeleteTargets(targets);
          }}
        />
      )}

      {/* ===================================================================== */}
      {/* 3. 3D ALBUM CATEGORY CARDS (All, Temples, Places, Food, Travel, People) */}
      {/* ===================================================================== */}
      <div className="flex items-center gap-2.5 overflow-x-auto pb-1 no-scrollbar">
        {ALBUM_CARDS.map((alb) => {
          const isSelected = activeAlbum === alb.id;
          return (
            <button
              key={alb.id}
              type="button"
              onClick={() => setActiveAlbum(alb.id)}
              className={`relative w-28 sm:w-32 h-20 sm:h-22 rounded-2xl overflow-hidden shrink-0 text-left transition-all card-press-3d cursor-pointer border-2 ${
                isSelected
                  ? 'border-[#0c4030] ring-2 ring-[#0c4030]/30 shadow-md scale-[1.02]'
                  : 'border-white/80 opacity-90 hover:opacity-100 shadow-xs'
              }`}
            >
              <img src={alb.image} alt={alb.label} className="w-full h-full object-cover" />
              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent" />
              <div className="absolute bottom-2 inset-x-2 text-white">
                <p className="text-[11px] font-black leading-tight truncate">{alb.label}</p>
                <p className="text-[9.5px] font-semibold text-amber-200">
                  {albumCounts[alb.id]} {albumCounts[alb.id] === 1 ? 'item' : 'items'}
                </p>
              </div>
            </button>
          );
        })}
      </div>

      {/* ===================================================================== */}
      {/* 4. TRIP IMAGES VAULT OR DAY-WISE 3D MEMORY TIMELINE FEED              */}
      {/* ===================================================================== */}
      {activeTab === 'trip-images' ? (() => {
        const storedUrls = new Set(
          notes
            .filter((n) => !n.tripId || n.tripId === trip.id)
            .flatMap((n) => [n.mediaDataUrl, n.thumbnailUrl, ...(n.photos || [])])
            .filter(Boolean) as string[]
        );
        const catalog: { id: string; url: string; title: string; subtitle: string; source: string; location?: string; dayNumber?: number }[] = [];
        const seen = new Set<string>();
        const pushImg = (id: string, url: string | undefined, title: string, subtitle: string, source: string, location?: string, dayNumber?: number) => {
          if (!url || seen.has(url)) return;
          seen.add(url);
          catalog.push({ id, url, title, subtitle, source, location, dayNumber });
        };

        pushImg(`cover-${trip.id}`, trip.coverImage, trip.title, 'Trip Cover Image', 'Trip Cover', trip.destination);
        for (const p of places) {
          if (!p.tripId || p.tripId === trip.id) {
            pushImg(`place-${p.id}`, p.imageUrl, p.name, p.city || 'Place', 'Place', p.city, p.dayNumber);
          }
        }
        for (const d of days) {
          if (!d.tripId || d.tripId === trip.id) {
            pushImg(`day-${d.id}`, d.imageUrl, `Day ${d.dayNumber}: ${d.title}`, d.date, 'Itinerary', d.location, d.dayNumber);
          }
        }
        for (const s of accommodations) {
          if (!s.tripId || s.tripId === trip.id) {
            pushImg(`stay-${s.id}`, s.imageUrl, s.name, s.city, 'Stay', s.city);
          }
        }
        for (const n of notes) {
          if ((!n.tripId || n.tripId === trip.id) && !n.localDeleted) {
            const url = (n.mediaDataUrl && !n.mediaDataUrl.startsWith('data:video/') ? n.mediaDataUrl : undefined) || n.photos?.[0] || n.thumbnailUrl;
            pushImg(`note-${n.id}`, url, n.title, n.location || 'Saved Memory', 'Memory', n.location, n.dayNumber);
          }
        }

        return catalog.length === 0 ? (
          <div className="bg-[#FFFDF9] rounded-3xl p-8 border-2 border-dashed border-[#d4a359]/60 text-center space-y-2 card-3d">
            <Camera className="w-8 h-8 mx-auto text-[#0c4030]" />
            <h3 className="text-base font-black text-[#0c4030] font-serif">No Trip Images Found</h3>
            <p className="text-xs text-gray-500">Add place photos, stays, or upload memories for {trip.title}.</p>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center justify-between px-1">
              <p className="text-xs font-bold text-[#0c4030]">
                {catalog.length} Trip Image{catalog.length !== 1 ? 's' : ''} for {trip.title}
              </p>
              <span className="text-[11px] text-gray-500 font-medium">Store any trip image into Memories</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {catalog.map((item) => {
                const isStored = storedUrls.has(item.url);
                return (
                  <div
                    key={item.id}
                    className="bg-[#FFFDF9] rounded-3xl border border-[#e2d5bd] overflow-hidden shadow-sm hover:shadow-md transition-all card-3d flex flex-col"
                  >
                    <div className="relative h-44 bg-emerald-950 overflow-hidden">
                      <img src={resolveLocalMediaUrl(item.url)} alt={item.title} className="w-full h-full object-cover" />
                      <span className="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-full bg-black/55 backdrop-blur-xs text-white text-[10px] font-bold">
                        {item.source}
                      </span>
                    </div>
                    <div className="p-3 flex-1 flex flex-col justify-between gap-2">
                      <div>
                        <h4 className="text-sm font-black text-[#0c4030] font-serif truncate">{item.title}</h4>
                        <p className="text-[11px] text-[#556960] truncate">{item.subtitle}</p>
                      </div>
                      <button
                        type="button"
                        disabled={isStored}
                        onClick={async () => {
                          await onSaveNote({
                            title: item.title,
                            content: `${item.source} image from ${trip.title}${item.subtitle ? ` — ${item.subtitle}` : ''}`,
                            category: 'General',
                            noteType: 'Experience',
                            mediaType: 'photo',
                            memoryAlbum: item.source === 'Place' ? 'places' : 'temples',
                            mediaDataUrl: item.url,
                            thumbnailUrl: item.url,
                            photos: [item.url],
                            location: item.location,
                            dayNumber: item.dayNumber,
                            tags: [item.source, 'TripImage'],
                          });
                          showToast(`Stored "${item.title}" in Memories`);
                        }}
                        className={`w-full py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                          isStored
                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200 cursor-default'
                            : 'bg-[#0c4030] hover:bg-[#0f543f] text-white shadow-xs'
                        }`}
                      >
                        {isStored ? (
                          <>
                            <Check className="w-3.5 h-3.5" />
                            <span>Stored in Memories</span>
                          </>
                        ) : (
                          <>
                            <Plus className="w-3.5 h-3.5" />
                            <span>Store in Memories</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })() : dayGroups.length === 0 ? (
        <div className="bg-[#FFFDF9] rounded-3xl p-8 border-2 border-dashed border-[#d4a359]/60 text-center space-y-3 card-3d">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-emerald-50 text-[#0c4030] flex items-center justify-center border border-emerald-200">
            <Camera className="w-7 h-7" />
          </div>
          <div className="space-y-1">
            <h3 className="text-base font-black text-[#0c4030] font-serif">
              No {activeAlbum !== 'all' ? activeAlbum : ''} memories yet for {trip.title}
            </h3>
            <p className="text-xs text-gray-500 max-w-xs mx-auto">
              Capture photos, videos, temple darshan moments, and travel stories with automatic storage optimization.
            </p>
          </div>
          <button
            type="button"
            onClick={() => openAddModal()}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#0c4030] text-white text-xs font-bold shadow-md hover:bg-[#0f543f] cursor-pointer card-press-3d"
          >
            <Plus className="w-4 h-4" />
            <span>Add First Memory</span>
          </button>
        </div>
      ) : (
        <div className="space-y-3.5 relative pl-4 sm:pl-5 border-l-2 border-[#d4a359]/45 ml-1.5">
          {dayGroups.map((group) => {
            const primary = group.items[0];
            const secondary = group.items.slice(1, 4);
            const extraCount = Math.max(0, group.items.length - 4);
            const showAllInGroup = group.items.length > 1 && !collapsedDayKeys.has(group.key);

            const openInViewer = (target: TripNote) => {
              const idx = filteredMemories.findIndex((m) => m.id === target.id);
              setViewerIndex(idx >= 0 ? idx : 0);
            };

            return (
              <div
                key={group.key}
                className="relative bg-[#FFFDF9] rounded-3xl border border-[#e2d5bd] p-3 sm:p-3.5 shadow-sm hover:shadow-md transition-all card-3d space-y-2.5"
              >
                {/* Timeline Node Dot */}
                <span className="absolute -left-[23px] sm:-left-[27px] top-1/2 -translate-y-1/2 w-3.5 h-3.5 rounded-full bg-[#0c4030] border-2 border-[#FAF5EA] ring-2 ring-[#d4a359]/60" />

                {/* Mockup-Matched Compact 2-Column Row + 3-Dots */}
                <div className="flex items-center gap-2.5 sm:gap-3">
                  {/* Left Day & Place Details */}
                  <div className="w-[44%] sm:w-[38%] shrink-0 space-y-1">
                    <span className="inline-block px-2.5 py-0.5 rounded-full bg-[#E2F5EA] text-[#0c4030] text-[11px] font-black">
                      Day {group.dayNumber}
                    </span>
                    <div className="flex items-center gap-1 text-[10.5px] font-semibold text-gray-500">
                      <span>📅</span>
                      <span className="truncate">{group.dateLabel}</span>
                    </div>
                    <p className="text-xs font-extrabold text-[#192722] flex items-start gap-1 leading-snug">
                      <MapPin className="w-3.5 h-3.5 text-rose-600 shrink-0 mt-0.5" />
                      <span className="line-clamp-2">{group.title}</span>
                    </p>
                    <div className="flex items-center gap-1 flex-wrap pt-0.5">
                      <button
                        type="button"
                        onClick={() => setActiveTab('photos')}
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-[#0c4030] text-[9.5px] font-bold cursor-pointer transition-colors"
                        title="Filter to Photos"
                      >
                        <ImageIcon className="w-2.5 h-2.5" />
                        <span>
                          {group.items.filter((x) => inferMediaType(x) !== 'video').length} Photos
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveTab('videos')}
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-[9.5px] font-bold cursor-pointer transition-colors"
                        title="Filter to Videos"
                      >
                        <Film className="w-2.5 h-2.5" />
                        <span>
                          {group.items.filter((x) => inferMediaType(x) === 'video').length} Videos
                        </span>
                      </button>
                    </div>
                  </div>

                  {/* Right Hero Preview Image */}
                  <div className="flex-1 min-w-0">
                    {primary && (
                      <div
                        onClick={() => {
                          if (selectionMode) {
                            setSelectedMemoryIds((prev) => {
                              const next = new Set(prev);
                              if (next.has(primary.id)) next.delete(primary.id);
                              else next.add(primary.id);
                              return next;
                            });
                            return;
                          }
                          openInViewer(primary);
                        }}
                        className={`relative h-28 sm:h-32 rounded-2xl overflow-hidden bg-stone-900 cursor-pointer group shadow-xs ${
                          selectionMode && selectedMemoryIds.has(primary.id) ? 'ring-3 ring-[#0F5B44]' : ''
                        }`}
                      >
                        {selectionMode && (
                          <span
                            className={`absolute top-2 left-2 z-20 w-6 h-6 rounded-full flex items-center justify-center border-2 shadow-sm ${
                              selectedMemoryIds.has(primary.id)
                                ? 'bg-[#0F5B44] border-white text-white'
                                : 'bg-black/50 border-white/80 text-transparent'
                            }`}
                          >
                            <Check className="w-3.5 h-3.5 stroke-[3]" />
                          </span>
                        )}
                        <MemoryCardThumb note={primary} index={0} showTitlePlaceholder />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-black/15" />

                        <div className="absolute top-1.5 right-1.5 flex items-center gap-1">
                          {(primary.isPinned || primary.isBookmark) && (
                            <span className="w-6 h-6 rounded-full bg-amber-400 text-white flex items-center justify-center shadow-xs">
                              <Star className="w-3 h-3 fill-white" />
                            </span>
                          )}
                          {primary.isFavorite && (
                            <span className="w-6 h-6 rounded-full bg-rose-500 text-white flex items-center justify-center shadow-xs">
                              <Heart className="w-3 h-3 fill-white" />
                            </span>
                          )}
                        </div>

                        {inferMediaType(primary) === 'video' && (
                          <span className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/55 backdrop-blur-md text-white flex items-center justify-center border border-white/40">
                            <Play className="w-4 h-4 fill-white ml-0.5" />
                          </span>
                        )}

                        {group.items.length > 1 && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleDayCollapsed(group.key);
                            }}
                            className={`absolute bottom-1.5 right-1.5 px-2 py-0.5 rounded-full text-[10px] font-black shadow-sm cursor-pointer transition-colors ${
                              showAllInGroup
                                ? 'bg-amber-500 text-white'
                                : 'bg-black/70 hover:bg-[#0c4030] text-white border border-white/25'
                            }`}
                          >
                            {showAllInGroup ? '▲ Close' : `+${group.items.length - 1} more`}
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Far-Right 3-Dots Options Button */}
                  {primary && (
                    <div className="shrink-0">
                      <button
                        type="button"
                        onClick={() => setDayMenuKey(dayMenuKey === group.key ? null : group.key)}
                        className="w-7 h-7 rounded-full hover:bg-amber-50 text-gray-500 flex items-center justify-center cursor-pointer"
                        aria-label="Memory options"
                      >
                        <MoreHorizontal className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>

                {/* Expanded list when "+N more" clicked */}
                {showAllInGroup && (
                  <div className="pt-2.5 border-t border-[#e2d5bd]/70 space-y-2 animate-in fade-in duration-150">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="text-[11px] font-extrabold text-[#0c4030]">
                        All {group.items.length} Memories — Day {group.dayNumber}
                      </span>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <button
                          type="button"
                          onClick={() => {
                            openAddModal();
                            const matchedDay = days.find((d) => d.id === group.key || d.dayNumber === group.dayNumber);
                            if (matchedDay) {
                              setFormDayId(matchedDay.id);
                              if (matchedDay.date) setFormDate(matchedDay.date);
                              if (matchedDay.title) setFormLocation(matchedDay.title);
                            }
                          }}
                          className="px-2.5 py-1 rounded-full bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-[#0c4030] text-[10.5px] font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                          <span>Add</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (selectionMode) {
                              setSelectionMode(false);
                              setSelectedMemoryIds(new Set());
                            } else {
                              setSelectionMode(true);
                              setSelectedMemoryIds(new Set());
                            }
                          }}
                          className={`px-2.5 py-1 rounded-full border text-[10.5px] font-bold flex items-center gap-1 cursor-pointer transition-colors ${
                            selectionMode
                              ? 'bg-[#0c4030] text-white border-[#0c4030]'
                              : 'bg-white hover:bg-emerald-50 border-[#e2d5bd] text-[#0c4030]'
                          }`}
                        >
                          <CheckSquare className="w-3 h-3" />
                          <span>{selectionMode ? 'Done' : 'Select'}</span>
                        </button>
                        {selectionMode && (
                          <button
                            type="button"
                            onClick={() => {
                              const allSelected = group.items.every((i) => selectedMemoryIds.has(i.id));
                              setSelectedMemoryIds((prev) => {
                                const next = new Set(prev);
                                if (allSelected) {
                                  group.items.forEach((i) => next.delete(i.id));
                                } else {
                                  group.items.forEach((i) => next.add(i.id));
                                }
                                return next;
                              });
                            }}
                            className="px-2.5 py-1 rounded-full bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 text-[10.5px] font-bold cursor-pointer"
                          >
                            {group.items.every((i) => selectedMemoryIds.has(i.id)) ? 'Deselect All' : 'Select All'}
                          </button>
                        )}
                        {onDeleteNote && group.items.length > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              setDeleteDayTarget({
                                dayNumber: group.dayNumber,
                                title: group.title,
                                items: group.items,
                              })
                            }
                            className="px-2.5 py-1 rounded-full bg-red-50 hover:bg-red-100 border border-red-200 text-red-700 text-[10.5px] font-bold flex items-center gap-1 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Delete All</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            toggleDayCollapsed(group.key);
                            setSelectionMode(false);
                            setSelectedMemoryIds(new Set());
                          }}
                          className="px-2.5 py-1 rounded-full bg-amber-100 hover:bg-amber-200 text-amber-900 text-[10.5px] font-bold cursor-pointer"
                        >
                          ▲ Close
                        </button>
                      </div>
                    </div>

                    {selectionMode && (() => {
                      const selectedItems = group.items.filter((i) => selectedMemoryIds.has(i.id));
                      return (
                        <div className="rounded-2xl bg-[#0c4030] text-white p-2.5 flex items-center justify-between gap-2 flex-wrap shadow-sm">
                          <span className="text-[11px] font-extrabold px-1">
                            {selectedItems.length} selected
                          </span>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <button
                              type="button"
                              disabled={selectedItems.length === 0}
                              onClick={() => {
                                if (selectedItems.length === 1) {
                                  openAddModal(selectedItems[0]);
                                } else {
                                  setBulkEditDayId('');
                                  setBulkEditAlbum('');
                                  setBulkEditLocation('');
                                  setBulkEditTarget(selectedItems);
                                }
                              }}
                              className="px-2.5 py-1 rounded-full bg-white/15 hover:bg-white/25 disabled:opacity-40 text-[10.5px] font-bold flex items-center gap-1 cursor-pointer"
                            >
                              <Edit3 className="w-3 h-3" />
                              <span>Edit</span>
                            </button>
                            <button
                              type="button"
                              disabled={selectedItems.length === 0}
                              onClick={async () => {
                                for (const item of selectedItems) {
                                  await handleToggleHighlight(item);
                                }
                                showToast(`Updated Highlights for ${selectedItems.length} item(s)`);
                              }}
                              className="px-2.5 py-1 rounded-full bg-amber-500/90 hover:bg-amber-500 disabled:opacity-40 text-white text-[10.5px] font-bold flex items-center gap-1 cursor-pointer"
                            >
                              <Star className="w-3 h-3" />
                              <span>Highlight</span>
                            </button>
                            <button
                              type="button"
                              disabled={selectedItems.length === 0}
                              onClick={async () => {
                                for (const item of selectedItems) {
                                  await handleToggleFavorite(item);
                                }
                                showToast(`Updated Favorites for ${selectedItems.length} item(s)`);
                              }}
                              className="px-2.5 py-1 rounded-full bg-rose-500/90 hover:bg-rose-500 disabled:opacity-40 text-white text-[10.5px] font-bold flex items-center gap-1 cursor-pointer"
                            >
                              <Heart className="w-3 h-3" />
                              <span>Favorite</span>
                            </button>
                            {onDeleteNote && (
                              <button
                                type="button"
                                disabled={selectedItems.length === 0}
                                onClick={() => setBulkDeleteTargets(selectedItems)}
                                className="px-2.5 py-1 rounded-full bg-red-600 hover:bg-red-700 disabled:opacity-40 text-white text-[10.5px] font-bold flex items-center gap-1 cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                                <span>Delete ({selectedItems.length})</span>
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })()}

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {group.items.map((item, idx) => {
                        const isSelected = selectedMemoryIds.has(item.id);
                        return (
                          <div
                            key={item.id}
                            onClick={() => {
                              if (selectionMode) {
                                setSelectedMemoryIds((prev) => {
                                  const next = new Set(prev);
                                  if (next.has(item.id)) next.delete(item.id);
                                  else next.add(item.id);
                                  return next;
                                });
                              } else {
                                openInViewer(item);
                              }
                            }}
                            className={`relative h-24 rounded-xl overflow-hidden bg-stone-900 cursor-pointer group ${
                              selectionMode && isSelected ? 'ring-2 ring-emerald-500 ring-offset-1' : ''
                            }`}
                          >
                            <MemoryCardThumb note={item} index={idx} />
                            {selectionMode ? (
                              <span
                                className={`absolute top-1.5 left-1.5 z-10 w-5 h-5 rounded-full flex items-center justify-center border-2 transition-colors ${
                                  isSelected
                                    ? 'bg-emerald-600 border-emerald-600 text-white'
                                    : 'bg-black/45 border-white text-transparent'
                                }`}
                              >
                                <Check className="w-3 h-3" />
                              </span>
                            ) : (
                              <div className="absolute top-1.5 right-1.5 z-10 flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    openAddModal(item);
                                  }}
                                  aria-label={`Edit ${item.title}`}
                                  className="w-6 h-6 rounded-full bg-black/65 hover:bg-amber-600 text-white flex items-center justify-center shadow-xs cursor-pointer transition-colors"
                                >
                                  <Edit3 className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setDeleteMode(item.originalMediaUrl ? 'local' : 'permanent');
                                    setDeleteTarget(item);
                                  }}
                                  aria-label={`Delete ${item.title}`}
                                  className="w-6 h-6 rounded-full bg-black/65 hover:bg-red-600 text-white flex items-center justify-center shadow-xs cursor-pointer transition-colors"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                            )}
                            {inferMediaType(item) === 'video' && (
                              <span className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-black/60 text-white flex items-center justify-center">
                                <Play className="w-3.5 h-3.5 fill-white ml-0.5" />
                              </span>
                            )}
                            <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent" />
                            <p className="absolute bottom-1.5 inset-x-2 text-[10px] font-bold text-white truncate">
                              {item.title}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                    <button
                      type="button"
                      onClick={() => toggleDayCollapsed(group.key)}
                      className="w-full py-2 rounded-xl bg-[#FAF5EA] hover:bg-amber-100 border border-[#e2d5bd] text-[#0c4030] text-xs font-extrabold cursor-pointer transition-colors"
                    >
                      ▲ Show Less (Close Day {group.dayNumber})
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* ===================================================================== */}
      {/* 4b. STORAGE & SYNC SUMMARY + PROMINENT ADD MEMORY CTA                 */}
      {/* ===================================================================== */}
      <div className="space-y-3 pt-1 pb-24 sm:pb-4">
        <div className="rounded-2xl bg-[#FFFDF9] border border-[#e2d5bd] shadow-xs p-3 flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-700 shrink-0">
              <Cloud className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-black text-[#0c4030]">Storage &amp; Sync</p>
              <p className="text-[10.5px] text-gray-500 font-semibold truncate">
                {formatBytes(stats.localTotal)} device • {formatBytes(stats.originalTotal)} vault
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 text-[10.5px] font-bold text-emerald-700">
              <Check className="w-3.5 h-3.5 bg-emerald-600 text-white rounded-full p-0.5" />
              <span>Ready</span>
            </span>
            <button
              type="button"
              onClick={() => setIsStorageOpen(true)}
              className="px-2.5 py-1.5 rounded-xl bg-sky-50 hover:bg-sky-100 border border-sky-200 text-sky-800 text-[10.5px] font-bold cursor-pointer transition-colors"
            >
              Free Up
            </button>
          </div>
        </div>

        <div className="flex justify-center">
          <button
            type="button"
            onClick={() => openAddModal()}
            className="w-full sm:w-auto sm:min-w-[240px] py-3 px-6 rounded-full bg-gradient-to-r from-[#094031] via-[#136c52] to-[#094031] hover:brightness-110 text-white text-sm font-black shadow-[0_8px_24px_rgba(12,64,48,0.32)] border border-emerald-300/40 flex items-center justify-center gap-2 card-press-3d cursor-pointer"
          >
            <Camera className="w-4 h-4" />
            <span>Add Memory</span>
          </button>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* 5. ADD / EDIT MEMORY MODAL WITH SMART COMPRESSION PREVIEW             */}
      {/* ===================================================================== */}
      {isAddOpen && (
        <div className="fixed inset-0 z-[95] bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <form
            onSubmit={handleSave}
            className="bg-[#FFFDF9] w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl border border-[#e2d5bd] shadow-2xl p-4 sm:p-5 space-y-3.5 max-h-[92dvh] overflow-y-auto"
          >
            <div className="flex items-center justify-between pb-2 border-b border-[#e2d5bd]">
              <h3 className="text-base font-black text-[#0c4030] font-serif flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#C06206]" />
                <span>{editingMemory ? 'Edit Memory' : 'Add Trip Memory'}</span>
              </h3>
              <button
                type="button"
                onClick={() => setIsAddOpen(false)}
                className="w-8 h-8 rounded-full bg-gray-100 hover:bg-gray-200 flex items-center justify-center text-gray-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Memory Type Selector */}
            <div className="grid grid-cols-3 gap-2">
              {(['photo', 'video', 'story'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setFormMediaType(t)}
                  className={`py-2 rounded-xl text-xs font-bold capitalize border transition-all cursor-pointer ${
                    formMediaType === t
                      ? 'bg-[#0c4030] text-white border-[#0c4030]'
                      : 'bg-white text-gray-700 border-[#e2d5bd]'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>

            {/* Upload Photo / Video + Compression Quality */}
            <div className="space-y-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*,video/*"
                multiple={!editingMemory}
                onChange={handleFileChange}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full py-2.5 px-3 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-[#0c4030] text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
              >
                <Upload className="w-4 h-4" />
                <span>
                  {isCompressing
                    ? 'Optimizing media...'
                    : formMediaUrl
                    ? 'Change Uploaded Photo / Video'
                    : 'Upload Photo(s) / Video(s) (Max 200 MB each)'}
                </span>
              </button>

              {oversizedWarnings.length > 0 && (
                <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-[11px] space-y-1">
                  <div className="flex items-center justify-between gap-2 font-extrabold">
                    <span>
                      ⚠️ {oversizedWarnings.length} oversized file(s) (&gt;200 MB) skipped
                    </span>
                    <button
                      type="button"
                      onClick={() => setOversizedWarnings([])}
                      className="text-amber-700 hover:text-amber-950 cursor-pointer"
                      aria-label="Dismiss warning"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <p className="text-[10.5px] text-amber-800">
                    Please compress and re-upload them. Remaining photos/videos will continue saving normally:
                  </p>
                  <div className="max-h-16 overflow-y-auto space-y-0.5 text-[10px] font-semibold">
                    {oversizedWarnings.map((w, i) => (
                      <div key={`${w.name}-${i}`} className="flex justify-between gap-2">
                        <span className="truncate">{w.name}</span>
                        <span className="shrink-0 text-amber-700">{formatBytes(w.size)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {places.length > 0 && (
                <div>
                  <label className="block text-[10px] font-bold text-gray-600 uppercase tracking-wider px-1 mb-1">
                    Destination / Place
                  </label>
                  <select
                    value={places.some((p) => p.name === formLocation) ? formLocation : ''}
                    onChange={(e) => {
                      if (e.target.value) setFormLocation(e.target.value);
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-[#e2d5bd] bg-white text-xs font-bold text-[#0c4030] outline-none focus:border-[#0c4030]"
                  >
                    <option value="">Select destination / place (optional)...</option>
                    {places.map((p) => (
                      <option key={p.id} value={p.name}>
                        {p.name} ({p.city})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Smart Compression Quality & Savings Preview (Single & Batch) */}
              {(formOriginalBytes > 0 || formRawFile || batchPhotos.length > 0 || batchVideos.length > 0) && (() => {
                const isBatch = batchPhotos.length > 0 || batchVideos.length > 0;
                const batchTotalBytes = [...batchPhotos, ...batchVideos].reduce((s, f) => s + (f.size || 0), 0);
                const estRatio = formQuality === 'saver' ? 0.15 : formQuality === 'balanced' ? 0.28 : 0.48;
                const estBatchOptimized = Math.round(
                  batchPhotos.reduce((s, f) => s + f.size * estRatio, 0) + batchVideos.length * 45000
                );
                const estBatchSavings =
                  batchTotalBytes > 0
                    ? Math.max(0, Math.min(99, Math.round(((batchTotalBytes - estBatchOptimized) / batchTotalBytes) * 100)))
                    : 0;

                const shownOriginal = isBatch ? batchTotalBytes : formOriginalBytes;
                const shownOptimized = isBatch ? estBatchOptimized : formOptimizedBytes;
                const shownSavings = isBatch ? estBatchSavings : formSavingsPercent;

                return (
                  <div className="p-3 rounded-2xl bg-[#FAF5EA] border border-[#e2d5bd] space-y-2 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[#0c4030]">Smart Storage Optimization</span>
                      <span className="px-2 py-0.5 rounded-full bg-emerald-700 text-white text-[10px] font-black">
                        {isBatch ? `Est. Save ${shownSavings}%` : `Saved ${shownSavings}%`}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-[11px]">
                      <div>
                        <span className="text-gray-500 block">Original (Server Vault)</span>
                        <span className="font-bold text-gray-900">{formatBytes(shownOriginal)}</span>
                      </div>
                      <div>
                        <span className="text-gray-500 block">
                          {isBatch ? 'Est. Device Size' : 'Optimized (Device)'}
                        </span>
                        <span className="font-bold text-[#0c4030]">{formatBytes(shownOptimized)}</span>
                      </div>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5 pt-1">
                      {(
                        [
                          { key: 'saver', label: 'Low (Saver)' },
                          { key: 'balanced', label: 'Medium' },
                          { key: 'high', label: 'High' },
                        ] as { key: CompressionQuality; label: string }[]
                      ).map((opt) => (
                        <button
                          key={opt.key}
                          type="button"
                          onClick={() => handleRecompressQuality(opt.key)}
                          className={`py-1.5 rounded-lg text-[10.5px] font-bold cursor-pointer transition-colors ${
                            formQuality === opt.key
                              ? 'bg-[#0c4030] text-white shadow-xs'
                              : 'bg-white border border-[#e2d5bd] text-gray-700 hover:bg-amber-50'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })()}

              {singleVideoPreviewUrl ? (
                <div className="rounded-xl overflow-hidden border border-[#e2d5bd] bg-black">
                  <video
                    src={singleVideoPreviewUrl}
                    poster={formThumbUrl || undefined}
                    controls
                    playsInline
                    preload="metadata"
                    className="w-full h-40 object-contain"
                  />
                </div>
              ) : (
                formThumbUrl &&
                !formThumbUrl.startsWith('data:video/') && (
                  <div className="h-28 rounded-xl overflow-hidden border border-[#e2d5bd]">
                    <img src={formThumbUrl} alt="Preview" className="w-full h-full object-cover" />
                  </div>
                )
              )}

              {/* Separated Batch Queue: Photos & Videos with Visual Previews */}
              {(batchPhotos.length > 0 || batchVideos.length > 0) && (
                <div className="p-3 rounded-2xl bg-[#FAF5EA] border border-[#e2d5bd] space-y-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-black text-[#0c4030]">
                      Separated Media Queue ({batchPhotos.length + batchVideos.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setBatchPhotos([]);
                        setBatchVideos([]);
                      }}
                      className="text-[10.5px] font-bold text-red-600 hover:underline cursor-pointer"
                    >
                      Clear All
                    </button>
                  </div>

                  {batchPhotoPreviews.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="text-[10.5px] font-extrabold text-emerald-800 flex items-center gap-1">
                        <ImageIcon className="w-3.5 h-3.5" />
                        <span>Photos ({batchPhotoPreviews.length}) — tap to preview</span>
                      </p>
                      <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 max-h-44 overflow-y-auto pr-0.5">
                        {batchPhotoPreviews.map((item, idx) => (
                          <div
                            key={`${item.file.name}-${idx}`}
                            onClick={() =>
                              setQueuePreviewItem({
                                url: item.url,
                                kind: 'photo',
                                name: item.file.name,
                              })
                            }
                            className="relative aspect-square rounded-xl overflow-hidden bg-stone-900 border border-emerald-300/70 cursor-pointer group"
                          >
                            <img
                              src={item.url}
                              alt={item.file.name}
                              loading="lazy"
                              decoding="async"
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                            />
                            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent p-1 text-white">
                              <p className="text-[9px] font-bold truncate">{item.file.name}</p>
                              <p className="text-[8px] text-emerald-200">{formatBytes(item.file.size)}</p>
                            </div>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setBatchPhotos((prev) => prev.filter((_, i) => i !== idx));
                              }}
                              className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/70 hover:bg-red-600 text-white flex items-center justify-center cursor-pointer"
                              aria-label="Remove photo"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {batchVideoPreviews.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="text-[10.5px] font-extrabold text-rose-700 flex items-center gap-1">
                        <Film className="w-3.5 h-3.5" />
                        <span>Videos ({batchVideoPreviews.length}) — tap to play preview</span>
                      </p>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-44 overflow-y-auto pr-0.5">
                        {batchVideoPreviews.map((item, idx) => (
                          <div
                            key={`${item.file.name}-${idx}`}
                            onClick={() =>
                              setQueuePreviewItem({
                                url: item.url,
                                kind: 'video',
                                name: item.file.name,
                              })
                            }
                            className="relative aspect-video rounded-xl overflow-hidden bg-black border border-rose-300/70 cursor-pointer group"
                          >
                            <div className="w-full h-full bg-gradient-to-br from-stone-900 via-stone-800 to-rose-950 flex flex-col items-center justify-center p-2">
                              <Film className="w-6 h-6 text-rose-300/80 mb-1" />
                              <span className="w-7 h-7 rounded-full bg-black/65 text-white flex items-center justify-center border border-white/40">
                                <Play className="w-3 h-3 fill-white ml-0.5" />
                              </span>
                            </div>
                            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent p-1 text-white">
                              <p className="text-[9px] font-bold truncate">{item.file.name}</p>
                              <p className="text-[8px] text-rose-200">{formatBytes(item.file.size)}</p>
                            </div>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setBatchVideos((prev) => prev.filter((_, i) => i !== idx));
                              }}
                              className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/70 hover:bg-red-600 text-white flex items-center justify-center cursor-pointer"
                              aria-label="Remove video"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Lightbox Preview for Queued Photo / Video */}
              {queuePreviewItem && (
                <div
                  className="fixed inset-0 z-[105] bg-black/90 backdrop-blur-sm flex flex-col items-center justify-center p-4"
                  onClick={() => setQueuePreviewItem(null)}
                >
                  <div
                    className="w-full max-w-lg flex items-center justify-between text-white mb-2"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <p className="text-xs font-bold truncate">{queuePreviewItem.name}</p>
                    <button
                      type="button"
                      onClick={() => setQueuePreviewItem(null)}
                      className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"
                      aria-label="Close Preview"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <div
                    className="max-w-lg w-full flex items-center justify-center"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {queuePreviewItem.kind === 'video' ? (
                      <video
                        src={queuePreviewItem.url}
                        controls
                        autoPlay
                        playsInline
                        className="max-h-[70vh] w-full rounded-2xl bg-black shadow-2xl"
                      />
                    ) : (
                      <img
                        src={queuePreviewItem.url}
                        alt={queuePreviewItem.name}
                        className="max-h-[70vh] max-w-full rounded-2xl object-contain shadow-2xl"
                      />
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold text-[#0c4030]">
                Memory Title {batchPhotos.length + batchVideos.length > 0 ? '(optional prefix for batch)' : ''}
              </label>
              <input
                type="text"
                required={batchPhotos.length + batchVideos.length === 0}
                value={formTitle}
                onChange={(e) => setFormTitle(e.target.value)}
                placeholder="e.g., Trimbakeshwar Morning Darshan"
                className="w-full px-3 py-2 rounded-xl border border-[#e2d5bd] bg-white text-xs sm:text-sm text-gray-900 outline-none focus:border-[#0c4030]"
              />
            </div>

            {/* Album Category */}
            <div className="space-y-1">
              <label className="text-xs font-bold text-[#0c4030]">Category</label>
              <div className="grid grid-cols-5 gap-1.5">
                {(['temples', 'places', 'food', 'travel', 'people'] as const).map((alb) => (
                  <button
                    key={alb}
                    type="button"
                    onClick={() => setFormAlbum(alb)}
                    className={`py-1.5 rounded-lg text-[11px] font-bold capitalize border cursor-pointer ${
                      formAlbum === alb
                        ? 'bg-amber-600 text-white border-amber-600'
                        : 'bg-white text-gray-700 border-[#e2d5bd]'
                    }`}
                  >
                    {alb}
                  </button>
                ))}
              </div>
            </div>

            {/* Date (Auto-links Trip Day & Place) + Trip Day */}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-bold text-[#0c4030]">Date (Auto-links Day)</label>
                <input
                  type="date"
                  value={formDate}
                  onChange={(e) => handleDateAutoLink(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#e2d5bd] bg-white text-xs text-gray-900 outline-none"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-bold text-[#0c4030]">Trip Day</label>
                <select
                  value={formDayId}
                  onChange={(e) => {
                    const d = days.find((x) => x.id === e.target.value);
                    setFormDayId(e.target.value);
                    if (d?.date) setFormDate(d.date);
                    if (d?.title) setFormLocation(d.title);
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-[#e2d5bd] bg-white text-xs text-gray-900 outline-none"
                >
                  {days.map((d) => (
                    <option key={d.id} value={d.id}>
                      Day {d.dayNumber} — {d.title}
                    </option>
                  ))}
                  {days.length === 0 && <option value="">Day 1</option>}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-bold text-[#0c4030]">Place / Temple</label>
                <input
                  type="text"
                  value={formLocation}
                  onChange={(e) => setFormLocation(e.target.value)}
                  placeholder="Temple or city"
                  className="w-full px-3 py-2 rounded-xl border border-[#e2d5bd] bg-white text-xs text-gray-900 outline-none"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-bold text-[#0c4030]">Tags</label>
                <input
                  type="text"
                  value={formTags}
                  onChange={(e) => setFormTags(e.target.value)}
                  placeholder="#Jyotirlinga #Darshan"
                  className="w-full px-3 py-2 rounded-xl border border-[#e2d5bd] bg-white text-xs text-gray-900 outline-none"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold text-[#0c4030]">Description / Experience</label>
              <textarea
                rows={2}
                value={formContent}
                onChange={(e) => setFormContent(e.target.value)}
                placeholder="Write what made this moment special..."
                className="w-full px-3 py-2 rounded-xl border border-[#e2d5bd] bg-white text-xs text-gray-900 outline-none resize-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-4">
              <label className="flex items-center gap-1.5 text-xs font-bold text-[#0c4030] cursor-pointer">
                <input
                  type="checkbox"
                  checked={formFavorite}
                  onChange={(e) => setFormFavorite(e.target.checked)}
                  className="rounded accent-rose-600"
                />
                <Heart className="w-3.5 h-3.5 text-rose-500" />
                <span>Favorite</span>
              </label>
              <label className="flex items-center gap-1.5 text-xs font-bold text-[#0c4030] cursor-pointer">
                <input
                  type="checkbox"
                  checked={formHighlight}
                  onChange={(e) => setFormHighlight(e.target.checked)}
                  className="rounded accent-amber-600"
                />
                <Star className="w-3.5 h-3.5 text-amber-500" />
                <span>Highlight</span>
              </label>
              {formMediaType !== 'video' && onUpdateTripCover && (
                <label className="flex items-center gap-1.5 text-xs font-bold text-[#0c4030] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formSetAsCover}
                    onChange={(e) => setFormSetAsCover(e.target.checked)}
                    className="rounded accent-emerald-700"
                  />
                  <ImageIcon className="w-3.5 h-3.5 text-emerald-700" />
                  <span>Set as Trip Cover Image</span>
                </label>
              )}
            </div>

            {/* Live Processing & Upload Progress Panel */}
            {isSaving && saveProgress && (() => {
              const pending = Math.max(0, saveProgress.total - saveProgress.completed);
              const pct =
                saveProgress.totalBytes > 0
                  ? Math.min(99, Math.round((saveProgress.completedBytes / saveProgress.totalBytes) * 100))
                  : saveProgress.total > 0
                  ? Math.min(99, Math.round((saveProgress.completed / saveProgress.total) * 100))
                  : 0;
              const elapsedSec = Math.max(1, Math.round((Date.now() - saveProgress.startedAt) / 1000));
              const ratio =
                saveProgress.totalBytes > 0 && saveProgress.completedBytes > 0
                  ? saveProgress.completedBytes / saveProgress.totalBytes
                  : saveProgress.completed > 0
                  ? saveProgress.completed / saveProgress.total
                  : 0;
              const etaSec = ratio > 0 ? Math.max(1, Math.round((elapsedSec / ratio) - elapsedSec)) : null;

              const formatTime = (s: number) =>
                s >= 60 ? `${Math.floor(s / 60)}m ${s % 60}s` : `${s}s`;

              return (
                <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-black text-[#0c4030]">
                      <Loader2 className="w-4 h-4 animate-spin text-emerald-700 shrink-0" />
                      <span>Processing &amp; Saving Memories...</span>
                    </div>
                    <span className="px-2 py-0.5 rounded-full bg-[#0c4030] text-white text-[10px] font-black">
                      {pct}%
                    </span>
                  </div>

                  <div className="w-full h-2 rounded-full bg-emerald-200/70 overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-[#0c4030] to-emerald-500 transition-all duration-300"
                      style={{ width: `${Math.max(4, pct)}%` }}
                    />
                  </div>

                  <div className="flex items-center justify-between text-[11px] font-bold text-[#0c4030]">
                    <span>
                      Completed: <strong className="text-emerald-700">{saveProgress.completed}</strong> • Pending:{' '}
                      <strong className="text-amber-700">{pending}</strong> ({saveProgress.completed}/{saveProgress.total})
                    </span>
                    <span className="text-[10.5px] text-gray-600">
                      {formatTime(elapsedSec)}
                      {etaSec !== null ? ` • ~${formatTime(etaSec)} left` : ' • Calculating ETA...'}
                    </span>
                  </div>

                  {saveProgress.currentFile && (
                    <p className="text-[10.5px] text-gray-600 truncate">
                      Current: <span className="font-semibold text-gray-800">{saveProgress.currentFile}</span>
                    </p>
                  )}
                </div>
              );
            })()}

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                disabled={isSaving}
                onClick={() => setIsAddOpen(false)}
                className="flex-1 py-2.5 rounded-xl bg-gray-100 text-gray-700 text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSaving || isCompressing}
                className="flex-1 py-2.5 rounded-xl bg-[#0c4030] text-white text-xs font-bold shadow-sm cursor-pointer disabled:opacity-70 flex items-center justify-center gap-1.5"
              >
                {isSaving ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>
                      {saveProgress
                        ? `Saving ${saveProgress.completed}/${saveProgress.total}...`
                        : 'Saving...'}
                    </span>
                  </>
                ) : editingMemory ? (
                  'Update Memory'
                ) : batchPhotos.length + batchVideos.length > 0 ? (
                  `Save ${batchPhotos.length} Photos & ${batchVideos.length} Videos`
                ) : (
                  'Save Memory'
                )}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ===================================================================== */}
      {/* 6. FULL-SCREEN PHOTO / VIDEO VIEWER (Loads Original Online)           */}
      {/* ===================================================================== */}
      {activeViewerMemory && viewerIndex !== null && (
        <div className="fixed inset-0 z-[80] bg-black/95 backdrop-blur-md flex flex-col justify-between text-white">
          {/* Top Viewer Bar */}
          <div className="flex items-center justify-between p-4">
            <button
              type="button"
              onClick={() => setViewerIndex(null)}
              className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"
              aria-label="Close Viewer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="text-center">
              <p className="text-xs font-black truncate max-w-[200px]">{activeViewerMemory.title}</p>
              <p className="text-[10px] text-amber-200">
                {resolveViewerMedia(activeViewerMemory, viewerIndex).isOriginal
                  ? '☁ Original Quality'
                  : '📱 Offline Optimized Copy'}
              </p>
            </div>

            <div className="text-[11px] font-bold text-white/75">
              {viewerIndex + 1} / {filteredMemories.length}
            </div>
          </div>

          {/* Center Media + Prev/Next */}
          <div className="relative flex-1 flex items-center justify-center px-3 min-h-0">
            {viewerIndex > 0 && (
              <button
                type="button"
                onClick={() => setViewerIndex(viewerIndex - 1)}
                className="absolute left-3 z-10 w-9 h-9 rounded-full bg-black/60 hover:bg-black/80 text-white flex items-center justify-center cursor-pointer"
                aria-label="Previous Memory"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
            )}

            {inferMediaType(activeViewerMemory) === 'video' &&
            (activeViewerMemory.originalMediaUrl || activeViewerMemory.mediaDataUrl?.startsWith('data:video/')) &&
            !viewerMediaFailed[activeViewerMemory.id] ? (
              <video
                key={`${activeViewerMemory.id}-${viewerFallbackSrc[activeViewerMemory.id] || 'primary'}`}
                src={viewerFallbackSrc[activeViewerMemory.id] || resolveViewerMedia(activeViewerMemory, viewerIndex).src}
                poster={resolveGalleryThumb(activeViewerMemory, viewerIndex) || undefined}
                controls
                autoPlay
                playsInline
                preload="metadata"
                onError={() => {
                  const localVid = activeViewerMemory.mediaDataUrl?.startsWith('data:video/')
                    ? activeViewerMemory.mediaDataUrl
                    : '';
                  const currentSrc =
                    viewerFallbackSrc[activeViewerMemory.id] ||
                    resolveViewerMedia(activeViewerMemory, viewerIndex).src;
                  if (localVid && currentSrc !== localVid) {
                    setViewerFallbackSrc((prev) => ({ ...prev, [activeViewerMemory.id]: localVid }));
                  } else {
                    setViewerMediaFailed((prev) => ({ ...prev, [activeViewerMemory.id]: true }));
                  }
                }}
                className="max-h-full max-w-full rounded-2xl shadow-2xl bg-black"
              />
            ) : inferMediaType(activeViewerMemory) === 'video' ? (
              <div className="flex flex-col items-center justify-center gap-3 text-center max-w-sm p-4">
                {resolveGalleryThumb(activeViewerMemory, viewerIndex) ? (
                  <img
                    src={resolveGalleryThumb(activeViewerMemory, viewerIndex)}
                    alt={activeViewerMemory.title}
                    className="max-h-[55vh] rounded-2xl shadow-2xl object-contain opacity-80"
                  />
                ) : (
                  <div className="w-48 h-36 rounded-2xl bg-gradient-to-br from-[#0c4030] to-stone-900 border border-white/15 flex items-center justify-center">
                    <Film className="w-10 h-10 text-amber-300/80" />
                  </div>
                )}
                <p className="text-xs text-amber-200 font-semibold">
                  {viewerMediaFailed[activeViewerMemory.id]
                    ? 'Video stream unavailable — ensure your phone is on the same Wi-Fi as the NIKDHARA server or re-upload on this device.'
                    : 'Video preview thumbnail only — re-upload video to play full stream.'}
                </p>
              </div>
            ) : (viewerFallbackSrc[activeViewerMemory.id] || resolveViewerMedia(activeViewerMemory, viewerIndex).src) &&
              !viewerMediaFailed[activeViewerMemory.id] ? (
              <img
                src={viewerFallbackSrc[activeViewerMemory.id] || resolveViewerMedia(activeViewerMemory, viewerIndex).src}
                alt={activeViewerMemory.title}
                onError={() => {
                  const currentSrc =
                    viewerFallbackSrc[activeViewerMemory.id] ||
                    resolveViewerMedia(activeViewerMemory, viewerIndex).src;
                  const fallback =
                    activeViewerMemory.mediaDataUrl ||
                    activeViewerMemory.photos?.[0] ||
                    activeViewerMemory.thumbnailUrl ||
                    '';
                  if (fallback && currentSrc !== fallback) {
                    setViewerFallbackSrc((prev) => ({ ...prev, [activeViewerMemory.id]: fallback }));
                  } else {
                    setViewerMediaFailed((prev) => ({ ...prev, [activeViewerMemory.id]: true }));
                  }
                }}
                className="max-h-full max-w-full object-contain rounded-2xl shadow-2xl"
              />
            ) : (
              <div className="w-56 h-40 rounded-2xl bg-gradient-to-br from-[#0c4030] to-stone-900 border border-white/15 flex flex-col items-center justify-center p-4 text-center">
                <ImageIcon className="w-10 h-10 text-amber-300/75 mb-2" />
                <p className="text-xs text-white/80 font-bold">{activeViewerMemory.title}</p>
              </div>
            )}

            {viewerIndex < filteredMemories.length - 1 && (
              <button
                type="button"
                onClick={() => setViewerIndex(viewerIndex + 1)}
                className="absolute right-3 z-10 w-9 h-9 rounded-full bg-black/60 hover:bg-black/80 text-white flex items-center justify-center cursor-pointer"
                aria-label="Next Memory"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            )}
          </div>

          {/* Bottom Metadata & Action Bar */}
          <div className="p-4 bg-gradient-to-t from-black via-black/85 to-transparent space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-black truncate">{activeViewerMemory.title}</p>
                <p className="text-[11px] text-amber-200 font-semibold">
                  {activeViewerMemory.location || trip.destination} • Day {activeViewerMemory.dayNumber || 1}
                  {activeViewerMemory.date ? ` • ${activeViewerMemory.date}` : ''}
                </p>
                <p className="text-xs text-white/80 mt-1 line-clamp-2">{activeViewerMemory.content}</p>
              </div>
              {activeViewerMemory.originalSizeBytes && (
                <span className="text-[10px] font-bold bg-white/15 px-2 py-1 rounded-lg shrink-0">
                  {formatBytes(activeViewerMemory.originalSizeBytes)}
                </span>
              )}
            </div>

            <div className="grid grid-cols-6 gap-1.5 text-[10px] font-bold">
              <button
                type="button"
                onClick={() => handleToggleFavorite(activeViewerMemory)}
                className="py-2 rounded-xl bg-white/10 hover:bg-white/20 flex flex-col items-center gap-1 cursor-pointer"
              >
                <Heart
                  className={`w-4 h-4 ${activeViewerMemory.isFavorite ? 'text-rose-400 fill-rose-400' : ''}`}
                />
                <span>Favorite</span>
              </button>
              <button
                type="button"
                onClick={() => handleToggleHighlight(activeViewerMemory)}
                className="py-2 rounded-xl bg-white/10 hover:bg-white/20 flex flex-col items-center gap-1 cursor-pointer"
              >
                <Star
                  className={`w-4 h-4 ${
                    activeViewerMemory.isPinned || activeViewerMemory.isBookmark
                      ? 'text-amber-400 fill-amber-400'
                      : ''
                  }`}
                />
                <span>Highlight</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = activeViewerMemory;
                  setViewerIndex(null);
                  openAddModal(target);
                }}
                className="py-2 rounded-xl bg-white/10 hover:bg-white/20 flex flex-col items-center gap-1 cursor-pointer"
              >
                <Edit3 className="w-4 h-4" />
                <span>Edit</span>
              </button>
              <button
                type="button"
                onClick={() => setDownloadMenuMemory(activeViewerMemory)}
                className="py-2 rounded-xl bg-white/10 hover:bg-white/20 flex flex-col items-center gap-1 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>Download</span>
              </button>
              {onUpdateTripCover && inferMediaType(activeViewerMemory) === 'photo' && (
                <button
                  type="button"
                  onClick={async () => {
                    const url = resolveViewerMedia(activeViewerMemory, viewerIndex).src;
                    await onUpdateTripCover(url);
                    showToast('Set as Trip Cover!');
                  }}
                  className="py-2 rounded-xl bg-white/10 hover:bg-emerald-600/80 flex flex-col items-center gap-1 cursor-pointer"
                >
                  <Camera className="w-4 h-4" />
                  <span>Set Cover</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => handleShare(activeViewerMemory)}
                className="py-2 rounded-xl bg-white/10 hover:bg-white/20 flex flex-col items-center gap-1 cursor-pointer"
              >
                <Share2 className="w-4 h-4" />
                <span>Share</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setDeleteMode(activeViewerMemory.originalMediaUrl ? 'local' : 'permanent');
                  setDeleteTarget(activeViewerMemory);
                }}
                className="py-2 rounded-xl bg-red-500/25 hover:bg-red-500/40 text-red-200 flex flex-col items-center gap-1 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                <span>Delete</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Download Quality Choice Modal */}
      {downloadMenuMemory && (
        <div className="fixed inset-0 z-[95] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white text-gray-900 w-full max-w-xs rounded-3xl p-5 shadow-2xl space-y-3">
            <h3 className="text-sm font-black text-[#0c4030] font-serif">Download Quality</h3>
            <button
              type="button"
              onClick={() => handleDownload(downloadMenuMemory, 'optimized')}
              className="w-full py-2.5 px-3 rounded-xl bg-[#FAF5EA] border border-[#e2d5bd] text-left text-xs font-bold text-[#0c4030] cursor-pointer"
            >
              Optimized Copy {downloadMenuMemory.optimizedSizeBytes ? `(${formatBytes(downloadMenuMemory.optimizedSizeBytes)})` : ''}
            </button>
            {downloadMenuMemory.originalMediaUrl && (
              <button
                type="button"
                onClick={() => handleDownload(downloadMenuMemory, 'original')}
                className="w-full py-2.5 px-3 rounded-xl bg-[#0c4030] text-white text-left text-xs font-bold cursor-pointer"
              >
                Original Quality {downloadMenuMemory.originalSizeBytes ? `(${formatBytes(downloadMenuMemory.originalSizeBytes)})` : ''}
              </button>
            )}
            <button
              type="button"
              onClick={() => setDownloadMenuMemory(null)}
              className="w-full py-2 rounded-xl bg-gray-100 text-gray-700 text-xs font-bold cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Top-Level Day 3-Dots Options Modal (outside card-3d stacking context) */}
      {dayMenuKey && (() => {
        const group = dayGroups.find((g) => g.key === dayMenuKey);
        const primary = group?.items[0];
        if (!group || !primary) return null;
        const retryEntry =
          pendingRetryBatch[group.key] ||
          pendingRetryBatch[`day-${group.dayNumber}`] ||
          Object.values(pendingRetryBatch)[0];
        const pendingCount = retryEntry
          ? retryEntry.photos.length + retryEntry.videos.length
          : 0;
        return (
          <div
            className="fixed inset-0 z-[100] bg-black/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
            onClick={() => setDayMenuKey(null)}
          >
            <div
              className="w-full sm:max-w-sm max-h-[85vh] overflow-y-auto bg-[#FFFDF9] rounded-t-3xl sm:rounded-3xl border-t sm:border border-[#e2d5bd] shadow-2xl p-4 pb-6 sm:pb-4 space-y-1.5 text-xs font-bold text-gray-800 animate-in fade-in duration-150"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between pb-2 mb-1 border-b border-[#e2d5bd]/70">
                <div className="min-w-0">
                  <p className="text-sm font-black text-[#0c4030] font-serif truncate">
                    Day {group.dayNumber} — {group.title}
                  </p>
                  <p className="text-[10.5px] text-gray-500 font-semibold">
                    {group.items.length} Memories ({group.items.filter((x) => inferMediaType(x) !== 'video').length} Photos • {group.items.filter((x) => inferMediaType(x) === 'video').length} Videos)
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setDayMenuKey(null)}
                  className="w-8 h-8 rounded-full bg-gray-100 hover:bg-gray-200 flex items-center justify-center text-gray-600 cursor-pointer shrink-0"
                  aria-label="Close options"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  setDayMenuKey(null);
                  const idx = filteredMemories.findIndex((m) => m.id === primary.id);
                  setViewerIndex(idx >= 0 ? idx : 0);
                }}
                className="w-full text-left px-3 py-2 rounded-xl bg-white hover:bg-emerald-50 border border-[#e2d5bd]/60 flex items-center gap-2.5 cursor-pointer"
              >
                <ImageIcon className="w-4 h-4 text-[#0c4030]" />
                <span>View All Media</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setDayMenuKey(null);
                  openAddModal();
                  const matchedDay = days.find((d) => d.id === group.key || d.dayNumber === group.dayNumber);
                  if (matchedDay) {
                    setFormDayId(matchedDay.id);
                    if (matchedDay.date) setFormDate(matchedDay.date);
                    if (matchedDay.title) setFormLocation(matchedDay.title);
                  }
                }}
                className="w-full text-left px-3 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-[#0c4030] flex items-center gap-2.5 cursor-pointer"
              >
                <Plus className="w-4 h-4 text-emerald-700" />
                <span>Add Photos / Videos to Day {group.dayNumber}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setDayMenuKey(null);
                  openAddModal();
                  if (retryEntry && pendingCount > 0) {
                    setFormDayId(retryEntry.dayId);
                    setFormDate(retryEntry.date);
                    setFormLocation(retryEntry.location);
                    setFormAlbum(retryEntry.album);
                    setBatchPhotos(retryEntry.photos);
                    setBatchVideos(retryEntry.videos);
                    showToast(`Loaded ${pendingCount} remaining file(s) — tap Save to continue`);
                  } else {
                    const matchedDay = days.find(
                      (d) => d.id === group.key || d.dayNumber === group.dayNumber
                    );
                    if (matchedDay) {
                      setFormDayId(matchedDay.id);
                      if (matchedDay.date) setFormDate(matchedDay.date);
                      if (matchedDay.title) setFormLocation(matchedDay.title);
                    }
                    setTimeout(() => fileInputRef.current?.click(), 120);
                  }
                }}
                className="w-full text-left px-3 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-900 font-extrabold flex items-center justify-between gap-2 cursor-pointer"
              >
                <span className="flex items-center gap-2.5">
                  <Upload className="w-4 h-4 text-amber-700" />
                  <span>
                    {pendingCount > 0
                      ? `Continue Remaining Upload (${pendingCount})`
                      : 'Continue Upload Remaining Media'}
                  </span>
                </span>
                {pendingCount > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-amber-600 text-white text-[10px]">
                    Retry
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  setDayMenuKey(null);
                  openAddModal(primary);
                }}
                className="w-full text-left px-3 py-2 rounded-xl bg-white hover:bg-emerald-50 border border-[#e2d5bd]/60 flex items-center gap-2.5 cursor-pointer"
              >
                <Edit3 className="w-4 h-4 text-amber-700" />
                <span>Edit Memory</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setDayMenuKey(null);
                  handleToggleHighlight(primary);
                }}
                className="w-full text-left px-3 py-2 rounded-xl bg-white hover:bg-amber-50 border border-[#e2d5bd]/60 flex items-center gap-2.5 cursor-pointer"
              >
                <Star className="w-4 h-4 text-amber-500" />
                <span>Add to Highlights</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setDayMenuKey(null);
                  setDownloadMenuMemory(primary);
                }}
                className="w-full text-left px-3 py-2 rounded-xl bg-white hover:bg-emerald-50 border border-[#e2d5bd]/60 flex items-center gap-2.5 cursor-pointer"
              >
                <Download className="w-4 h-4 text-[#0c4030]" />
                <span>Download</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setDayMenuKey(null);
                  setIsStorageOpen(true);
                }}
                className="w-full text-left px-3 py-2 rounded-xl bg-white hover:bg-emerald-50 border border-[#e2d5bd]/60 flex items-center gap-2.5 cursor-pointer"
              >
                <HardDrive className="w-4 h-4 text-sky-700" />
                <span>Optimize Storage</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setDayMenuKey(null);
                  setDeleteMode(primary.originalMediaUrl ? 'local' : 'permanent');
                  setDeleteTarget(primary);
                }}
                className="w-full text-left px-3 py-2 rounded-xl bg-white hover:bg-red-50 border border-red-200/70 text-red-600 flex items-center gap-2.5 cursor-pointer"
              >
                <Trash2 className="w-4 h-4 text-red-600" />
                <span>Delete This Memory</span>
              </button>
              {onDeleteNote && group.items.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setDayMenuKey(null);
                    setDeleteDayTarget({
                      dayNumber: group.dayNumber,
                      title: group.title,
                      items: group.items,
                    });
                  }}
                  className="w-full text-left px-3 py-2 rounded-xl bg-red-50 hover:bg-red-100 border border-red-200 text-red-700 font-extrabold flex items-center gap-2.5 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4 text-red-700" />
                  <span>Delete All Day {group.dayNumber} Media ({group.items.length})</span>
                </button>
              )}
            </div>
          </div>
        );
      })()}

      {/* Safe Delete Modal (Local Copy vs Permanent) */}
      {deleteTarget && (
        <div className="fixed inset-0 z-[95] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white text-gray-900 w-full max-w-sm rounded-3xl p-5 shadow-2xl space-y-4">
            <div>
              <h3 className="text-base font-black text-red-700 font-serif">Delete Memory?</h3>
              <p className="text-xs text-gray-600 mt-1">{deleteTarget.title}</p>
            </div>
            <div className="space-y-2 text-xs">
              {deleteTarget.originalMediaUrl && (
                <label className="flex items-start gap-2 p-2.5 rounded-xl border border-[#e2d5bd] bg-[#FAF5EA] cursor-pointer">
                  <input
                    type="radio"
                    name="delMode"
                    checked={deleteMode === 'local'}
                    onChange={() => setDeleteMode('local')}
                    className="mt-0.5 accent-[#0c4030]"
                  />
                  <div>
                    <span className="font-bold text-[#0c4030] block">Delete Local Copy Only</span>
                    <span className="text-[11px] text-gray-500">
                      Frees phone storage while keeping the original safely in server vault.
                    </span>
                  </div>
                </label>
              )}
              <label className="flex items-start gap-2 p-2.5 rounded-xl border border-red-200 bg-red-50/50 cursor-pointer">
                <input
                  type="radio"
                  name="delMode"
                  checked={deleteMode === 'permanent'}
                  onChange={() => setDeleteMode('permanent')}
                  className="mt-0.5 accent-red-600"
                />
                <div>
                  <span className="font-bold text-red-700 block">Delete Permanently</span>
                  <span className="text-[11px] text-gray-500">
                    Removes this memory from {trip.title} and deletes the original file.
                  </span>
                </div>
              </label>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="flex-1 py-2.5 rounded-xl bg-gray-100 text-gray-700 text-xs font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleExecuteDelete}
                className="flex-1 py-2.5 rounded-xl bg-red-600 text-white text-xs font-bold cursor-pointer"
              >
                Confirm Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete All Day Media Modal */}
      {deleteDayTarget && (
        <div className="fixed inset-0 z-[70] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white text-gray-900 w-full max-w-sm rounded-3xl p-5 shadow-2xl space-y-4">
            <div>
              <h3 className="text-base font-black text-red-700 font-serif">
                Delete All Day {deleteDayTarget.dayNumber} Media?
              </h3>
              <p className="text-xs text-gray-600 mt-1">
                This will permanently remove all {deleteDayTarget.items.length} photos/videos from{' '}
                <span className="font-bold">{deleteDayTarget.title}</span>.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setDeleteDayTarget(null)}
                className="flex-1 py-2.5 rounded-xl bg-gray-100 text-gray-700 text-xs font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  const itemsToDelete = deleteDayTarget.items;
                  setDeleteDayTarget(null);
                  for (const item of itemsToDelete) {
                    if (item.originalMediaUrl) {
                      await deleteOriginalMediaFromServer(item.id);
                    }
                    if (onDeleteNote) await onDeleteNote(item.id);
                  }
                  showToast(`Deleted ${itemsToDelete.length} memories from Day ${deleteDayTarget.dayNumber}`);
                }}
                className="flex-1 py-2.5 rounded-xl bg-red-600 text-white text-xs font-bold cursor-pointer"
              >
                Delete All ({deleteDayTarget.items.length})
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bulk Edit Selected Memories Modal */}
      {bulkEditTarget && bulkEditTarget.length > 0 && (
        <div className="fixed inset-0 z-[105] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white text-gray-900 w-full max-w-sm rounded-3xl p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-[#0c4030] font-serif">
                Edit {bulkEditTarget.length} Selected Memories
              </h3>
              <button
                type="button"
                onClick={() => setBulkEditTarget(null)}
                className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3 text-xs">
              <div className="space-y-1">
                <label className="font-bold text-[#0c4030]">Move to Day (optional)</label>
                <select
                  value={bulkEditDayId}
                  onChange={(e) => setBulkEditDayId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#e2d5bd] bg-[#FAF5EA] font-semibold"
                >
                  <option value="">Keep current day</option>
                  {days.map((d) => (
                    <option key={d.id} value={d.id}>
                      Day {d.dayNumber} — {d.title}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="font-bold text-[#0c4030]">Album Category (optional)</label>
                <select
                  value={bulkEditAlbum}
                  onChange={(e) => setBulkEditAlbum(e.target.value as any)}
                  className="w-full px-3 py-2 rounded-xl border border-[#e2d5bd] bg-[#FAF5EA] font-semibold"
                >
                  <option value="">Keep current album</option>
                  <option value="temples">Temples</option>
                  <option value="places">Places</option>
                  <option value="food">Food</option>
                  <option value="travel">Travel</option>
                  <option value="people">People</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="font-bold text-[#0c4030]">Location / Place (optional)</label>
                <input
                  type="text"
                  value={bulkEditLocation}
                  onChange={(e) => setBulkEditLocation(e.target.value)}
                  placeholder="Leave blank to keep existing"
                  className="w-full px-3 py-2 rounded-xl border border-[#e2d5bd] bg-[#FAF5EA] font-semibold"
                />
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setBulkEditTarget(null)}
                className="flex-1 py-2.5 rounded-xl bg-gray-100 text-gray-700 text-xs font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  const targets = bulkEditTarget;
                  const chosenDay = bulkEditDayId ? days.find((d) => d.id === bulkEditDayId) : undefined;
                  setBulkEditTarget(null);
                  for (const item of targets) {
                    await onSaveNote({
                      id: item.id,
                      title: item.title,
                      content: item.content,
                      category: item.category,
                      dayId: chosenDay ? chosenDay.id : item.dayId,
                      dayNumber: chosenDay ? chosenDay.dayNumber : item.dayNumber,
                      date: chosenDay?.date || item.date,
                      location: bulkEditLocation.trim() || item.location,
                      memoryAlbum: (bulkEditAlbum || item.memoryAlbum) as any,
                    });
                  }
                  setSelectionMode(false);
                  setSelectedMemoryIds(new Set());
                  showToast(`Updated ${targets.length} selected memories`);
                }}
                className="flex-1 py-2.5 rounded-xl bg-[#0c4030] text-white text-xs font-bold cursor-pointer"
              >
                Apply to {bulkEditTarget.length}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bulk Delete Selected Memories Modal */}
      {bulkDeleteTargets && bulkDeleteTargets.length > 0 && (
        <div className="fixed inset-0 z-[105] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white text-gray-900 w-full max-w-sm rounded-3xl p-5 shadow-2xl space-y-4">
            <div>
              <h3 className="text-base font-black text-red-700 font-serif">
                Delete {bulkDeleteTargets.length} Selected Memories?
              </h3>
              <p className="text-xs text-gray-600 mt-1">
                This will permanently remove the {bulkDeleteTargets.length} selected photo(s)/video(s).
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setBulkDeleteTargets(null)}
                className="flex-1 py-2.5 rounded-xl bg-gray-100 text-gray-700 text-xs font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  const targets = bulkDeleteTargets;
                  setBulkDeleteTargets(null);
                  for (const item of targets) {
                    if (item.originalMediaUrl) {
                      await deleteOriginalMediaFromServer(item.id);
                    }
                    if (onDeleteNote) await onDeleteNote(item.id);
                  }
                  setSelectionMode(false);
                  setSelectedMemoryIds(new Set());
                  showToast(`Deleted ${targets.length} selected memories`);
                }}
                className="flex-1 py-2.5 rounded-xl bg-red-600 text-white text-xs font-bold cursor-pointer"
              >
                Delete ({bulkDeleteTargets.length})
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Storage Manager Modal */}
      {isStorageOpen && (
        <div className="fixed inset-0 z-[95] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[#FFFDF9] w-full max-w-sm rounded-3xl p-5 shadow-2xl border border-[#e2d5bd] space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-[#0c4030] font-serif flex items-center gap-2">
                <HardDrive className="w-4 h-4 text-[#C06206]" />
                <span>NIKDHARA Media Storage</span>
              </h3>
              <button
                type="button"
                onClick={() => setIsStorageOpen(false)}
                className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2 text-xs">
              <div className="p-3 rounded-2xl bg-white border border-[#e2d5bd] flex justify-between">
                <span className="font-bold text-gray-600">Original Vault (Server)</span>
                <span className="font-black text-[#0c4030]">{formatBytes(stats.originalTotal)}</span>
              </div>
              <div className="p-3 rounded-2xl bg-white border border-[#e2d5bd] flex justify-between">
                <span className="font-bold text-gray-600">Local Optimized Copies</span>
                <span className="font-black text-amber-700">{formatBytes(stats.localTotal)}</span>
              </div>
            </div>
            <button
              type="button"
              onClick={handleFreeAllLocalSpace}
              className="w-full py-2.5 rounded-xl bg-[#0c4030] text-white text-xs font-bold cursor-pointer"
            >
              Free Device Space (Keep Originals)
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
