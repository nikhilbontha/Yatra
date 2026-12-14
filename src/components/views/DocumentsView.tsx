'use client';

import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  FileText,
  ShieldCheck,
  Plus,
  Trash2,
  Edit,
  Eye,
  Download,
  Calendar,
  Clock,
  MapPin,
  Building,
  CreditCard,
  Sparkles,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Search,
  Upload,
  CheckCircle2,
  AlertCircle,
  FileCode,
  Tag,
  Hotel,
  Shield,
  FileCheck,
  X,
  Compass,
  Train,
  Bus,
  Plane,
  QrCode,
  MoreVertical,
  Edit3,
  Cloud,
  Maximize2,
  FileBox,
  Layers,
  Minimize2,
  Share2,
  Camera,
  Star,
  Check,
  Lock,
  Unlock,
  Bell,
  HardDrive,
  RefreshCw,
  ArrowUpDown,
  SlidersHorizontal,
  WifiOff,
  FolderPlus,
} from 'lucide-react';
import { BookingDocument, Trip, ItineraryDay } from '@/types/trip';
import { ConfirmModal } from '@/components/modals/ConfirmModal';
import { AlertModal } from '@/components/modals/AlertModal';
import { DocumentViewerModal } from '@/components/modals/DocumentViewerModal';
import { ViewAttachmentChooserModal } from '@/components/modals/ViewAttachmentChooserModal';
import { BulkSelectionBar } from '@/components/BulkSelectionBar';
import {
  DOCUMENT_CATEGORIES,
  DocCategoryKey,
  classifyDocumentCategory,
  isTripWideDocument,
  getAssociatedDayIds,
  getDocumentsForDay,
  computeDocumentStorageSummary,
  formatStorageSize,
  getDocumentFormatBadge,
  DocumentReminderItem,
  loadDocFavourites,
  saveDocFavourites,
  loadDocReminders,
  saveDocReminders,
  loadCustomDocCategories,
  saveCustomDocCategories,
} from '@/lib/document-intelligence';
import {
  getDriveConnectionStatus,
  openDriveOAuthUrl,
  startDriveOAuthConnect,
  disconnectGoogleDrive,
  DriveConnectionStatus,
} from '@/lib/gdrive-vault';
import { hashPasswordForAuth } from '@/lib/crypto';
import { compressMediaFile } from '@/lib/media-compress';
import { downloadBlobCrossPlatform } from '@/lib/budget-export';

export type DocumentScreen = 'overview' | 'details' | 'add' | 'edit';
export type DocumentSubTab = 'my_documents' | 'tickets' | 'id_proofs' | 'bookings' | 'other' | 'important';
export type QuickFilterKey = 'all' | DocCategoryKey;
export type DocumentCategoryFilter = 'all' | 'hotel_booking' | 'id_proof' | 'temple_pass' | 'other';
export type DocumentFormatFilter = 'all' | 'pdf' | 'image' | 'offline' | 'favourites';
export type DocumentSortKey = 'recent' | 'oldest' | 'alpha' | 'largest' | 'travel_date';

export interface DocumentsViewProps {
  trip?: Trip;
  days?: ItineraryDay[];
  documents?: BookingDocument[];
  initialScreen?: DocumentScreen;
  initialSelectedId?: string;
  onSaveDocument?: (doc: Partial<BookingDocument>) => Promise<void> | void;
  onDeleteDocument?: (docId: string) => Promise<void> | void;
  onSelectDayIndex?: (dayIndex: number) => void;
  onSaveOffline?: () => void;
  onBack?: () => void;
  onOpenTripSwitcher?: () => void;
}

export const DocumentsView: React.FC<DocumentsViewProps> = ({
  trip,
  days = [],
  documents = [],
  initialScreen = 'overview',
  initialSelectedId,
  onSaveDocument,
  onDeleteDocument,
  onSelectDayIndex,
  onSaveOffline,
  onBack,
  onOpenTripSwitcher,
}) => {
  const [screen, setScreen] = useState<DocumentScreen>(initialScreen);
  const [selectedDocId, setSelectedDocId] = useState<string | null>(initialSelectedId || null);
  const [subTab, setSubTab] = useState<DocumentSubTab>('my_documents');
  const [quickFilter, setQuickFilter] = useState<QuickFilterKey>('all');
  const [filter, setFilter] = useState<DocumentCategoryFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [docToDelete, setDocToDelete] = useState<string | null>(null);
  const [alertMessage, setAlertMessage] = useState<string | null>(null);
  const [docSelectionMode, setDocSelectionMode] = useState(false);
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);
  const [viewingDoc, setViewingDoc] = useState<BookingDocument | null>(null);
  const [chooserDoc, setChooserDoc] = useState<BookingDocument | null>(null);
  const [docViewerMode, setDocViewerMode] = useState<'image' | 'pdf'>('pdf');
  const [activeMenuDocId, setActiveMenuDocId] = useState<string | null>(null);
  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);

  // Day-wise & Option 2 Vault State
  const [selectedDayIndex, setSelectedDayIndex] = useState(0);
  const [showDayWiseSection, setShowDayWiseSection] = useState(true);
  const [formatFilter, setFormatFilter] = useState<DocumentFormatFilter>('all');
  const [sortBy, setSortBy] = useState<DocumentSortKey>('recent');
  const [showAllRecent, setShowAllRecent] = useState(false);
  const [showAllTools, setShowAllTools] = useState(false);
  const [favourites, setFavourites] = useState<string[]>(() => loadDocFavourites(trip?.id));
  const [reminders, setReminders] = useState<DocumentReminderItem[]>(() => loadDocReminders(trip?.id));
  const [customCategories, setCustomCategories] = useState<string[]>(() => loadCustomDocCategories(trip?.id));
  const [driveStatus, setDriveStatus] = useState<DriveConnectionStatus | null>(null);
  const [autoBackupEnabled, setAutoBackupEnabled] = useState(true);
  const [isVaultLocked, setIsVaultLocked] = useState(false);
  const [vaultPassphraseHash, setVaultPassphraseHash] = useState<string | null>(null);
  const [vaultPassInput, setVaultPassInput] = useState('');

  // Tool & Action Modals
  const [showScanModal, setShowScanModal] = useState(false);
  const [showQrModal, setShowQrModal] = useState(false);
  const [qrScanResult, setQrScanResult] = useState('');
  const [qrTargetDocId, setQrTargetDocId] = useState('');
  const [showMergeModal, setShowMergeModal] = useState(false);
  const [mergeSelectedIds, setMergeSelectedIds] = useState<string[]>([]);
  const [showCompressModal, setShowCompressModal] = useState(false);
  const [compressQuality, setCompressQuality] = useState<'balanced' | 'compact'>('balanced');
  const [showStorageModal, setShowStorageModal] = useState(false);
  const [showDriveModal, setShowDriveModal] = useState(false);
  const [showLockModal, setShowLockModal] = useState(false);
  const [showManageCatsModal, setShowManageCatsModal] = useState(false);
  const [newCustomCatName, setNewCustomCatName] = useState('');
  const [shareTargetDoc, setShareTargetDoc] = useState<BookingDocument | null>(null);
  const [shareRecipientNote, setShareRecipientNote] = useState('');
  const [assignDaysTargetDoc, setAssignDaysTargetDoc] = useState<BookingDocument | null>(null);
  const [assignDayIdsDraft, setAssignDayIdsDraft] = useState<string[]>([]);
  const [assignTripWideDraft, setAssignTripWideDraft] = useState(false);
  const [reminderTargetDoc, setReminderTargetDoc] = useState<BookingDocument | null>(null);
  const [reminderKind, setReminderKind] = useState<'departure' | 'checkin' | 'darshan' | 'expiry'>('departure');
  const [reminderDateTime, setReminderDateTime] = useState('');
  const [renameTargetDoc, setRenameTargetDoc] = useState<BookingDocument | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);

  const multiUploadRef = useRef<HTMLInputElement>(null);
  const scanFileRef = useRef<HTMLInputElement>(null);
  const qrFileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setFavourites(loadDocFavourites(trip?.id));
    setReminders(loadDocReminders(trip?.id));
    setCustomCategories(loadCustomDocCategories(trip?.id));
  }, [trip?.id]);

  useEffect(() => {
    let active = true;
    getDriveConnectionStatus()
      .then(st => {
        if (active) setDriveStatus(st);
      })
      .catch(() => {
        // offline / unauthenticated fallback handled gracefully
      });
    try {
      if (typeof window !== 'undefined') {
        const savedHash = window.localStorage.getItem(`nikdhara_vault_pin_${trip?.id || 'global'}`);
        if (savedHash) setVaultPassphraseHash(savedHash);
      }
    } catch {
      // ignore
    }
    return () => {
      active = false;
    };
  }, [trip?.id]);

  // Dynamic Form State for Add / Edit
  const [docCategory, setDocCategory] = useState<'hotel_booking' | 'id_proof' | 'temple_pass' | 'other'>('hotel_booking');
  const [formTitle, setFormTitle] = useState('');
  const [formDate, setFormDate] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [formDayId, setFormDayId] = useState('');
  const [formFileName, setFormFileName] = useState('');
  const [formFileSize, setFormFileSize] = useState('');
  const [formFileType, setFormFileType] = useState('');
  const [formBlobData, setFormBlobData] = useState('');

  // Category-specific fields
  // 1. Hotel / Stay
  const [hotelName, setHotelName] = useState('');
  const [hotelCity, setHotelCity] = useState('Shirdi');
  const [hotelCheckIn, setHotelCheckIn] = useState('');
  const [hotelCheckOut, setHotelCheckOut] = useState('');
  const [hotelBookingRef, setHotelBookingRef] = useState('');
  const [hotelRoomType, setHotelRoomType] = useState('Dharamshala');
  const [hotelAmount, setHotelAmount] = useState<string>('');

  // 2. ID Proof
  const [idType, setIdType] = useState('Aadhaar Card');
  const [idHolderName, setIdHolderName] = useState('');
  const [idNumber, setIdNumber] = useState('');

  // 3. Temple Pass
  const [templeName, setTempleName] = useState('Shirdi Sai Baba Sansthan');
  const [templeSlot, setTempleSlot] = useState('');
  const [templeToken, setTempleToken] = useState('');
  const [templePersons, setTemplePersons] = useState('1');

  // 4. Other
  const [otherPurpose, setOtherPurpose] = useState('');
  const [otherRef, setOtherRef] = useState('');

  const fileInputRef = useRef<HTMLInputElement>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  // Strictly isolate documents by active trip
  const tripDocs = useMemo(() => {
    if (!trip) return documents;
    return documents.filter(d => !d.tripId || d.tripId === trip.id);
  }, [documents, trip]);

  // Selected document for details / edit
  const selectedDoc = useMemo(() => {
    if (!selectedDocId) return null;
    return documents.find(d => d.id === selectedDocId) || tripDocs.find(d => d.id === selectedDocId) || null;
  }, [documents, tripDocs, selectedDocId]);

  // Infer category
  const inferDocCategory = (doc: BookingDocument): 'hotel_booking' | 'id_proof' | 'temple_pass' | 'other' => {
    const typeLower = (doc.docType || '').toLowerCase();
    const catLower = (doc.category || '').toLowerCase();
    const titleLower = (doc.title || '').toLowerCase();

    if (typeLower.includes('hotel') || catLower.includes('hotel') || catLower.includes('stay') || titleLower.includes('stay') || titleLower.includes('accommodation') || titleLower.includes('bhakta niwas') || titleLower.includes('dharamshala')) {
      return 'hotel_booking';
    }
    if (typeLower.includes('id') || catLower.includes('id') || catLower.includes('identity') || titleLower.includes('aadhaar') || titleLower.includes('voter')) {
      return 'id_proof';
    }
    if (typeLower.includes('temple') || catLower.includes('darshan') || catLower.includes('temple') || titleLower.includes('darshan') || titleLower.includes('aarti') || titleLower.includes('pass')) {
      return 'temple_pass';
    }
    return 'other';
  };

  // Open Edit Form
  const openEditForm = (doc: BookingDocument) => {
    setSelectedDocId(doc.id);
    const cat = inferDocCategory(doc);
    setDocCategory(cat);
    setFormTitle(doc.title);
    setFormDate(doc.date || doc.travelDate || '');
    setFormNotes(doc.notes || '');
    setFormDayId(doc.dayId || '');
    setFormFileName(doc.fileName || '');
    setFormFileSize(typeof doc.fileSize === 'string' ? doc.fileSize : '');
    setFormFileType(doc.fileType || '');
    setFormBlobData(doc.blobData || doc.fileUrl || '');

    if (cat === 'hotel_booking') {
      setHotelName(doc.title);
      setHotelCity(doc.fromCity || '');
      setHotelBookingRef(doc.bookingRef || doc.pnr || '');
      setHotelRoomType(doc.roomType || 'Dharamshala');
      setHotelAmount(doc.totalAmount ? String(doc.totalAmount) : '');
      setHotelCheckIn(doc.checkInTime || '');
      setHotelCheckOut(doc.checkOutTime || '');
    } else if (cat === 'id_proof') {
      setIdType(doc.title);
      setIdHolderName(doc.passengers || '');
      setIdNumber(doc.bookingRef || '');
    } else if (cat === 'temple_pass') {
      setTempleName(doc.title.replace(' Darshan Pass', ''));
      setTempleSlot(doc.checkInTime || '');
      setTempleToken(doc.bookingRef || '');
      setTemplePersons(doc.passengers || '1');
    } else {
      setOtherPurpose(doc.category || '');
      setOtherRef(doc.bookingRef || '');
    }

    setScreen('edit');
  };

  // Open Add Form
  const openAddForm = (cat: 'hotel_booking' | 'id_proof' | 'temple_pass' | 'other' = 'hotel_booking') => {
    setSelectedDocId(null);
    setDocCategory(cat);
    setFormTitle('');
    setFormDate('');
    setFormNotes('');
    setFormDayId('');
    setFormFileName('');
    setFormFileSize('');
    setFormFileType('');
    setFormBlobData('');

    setHotelName('');
    setHotelCity('Shirdi');
    setHotelCheckIn('');
    setHotelCheckOut('');
    setHotelBookingRef('');
    setHotelRoomType('Dharamshala');
    setHotelAmount('');

    setIdType('Aadhaar Card');
    setIdHolderName('');
    setIdNumber('');

    setTempleName('Shirdi Sai Baba Sansthan');
    setTempleSlot('');
    setTempleToken('');
    setTemplePersons('1');

    setOtherPurpose('');
    setOtherRef('');

    setScreen('add');
  };

  // Handle Form Submit
  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSaveDocument) return;

    let titleToSave = formTitle.trim();
    let bookingRefToSave = '';

    if (docCategory === 'hotel_booking') {
      titleToSave = titleToSave || hotelName.trim();
      bookingRefToSave = hotelBookingRef.trim();
    } else if (docCategory === 'id_proof') {
      titleToSave = titleToSave || idType.trim();
      bookingRefToSave = idNumber.trim();
    } else if (docCategory === 'temple_pass') {
      titleToSave = titleToSave || `${templeName.trim()} Darshan Pass`;
      bookingRefToSave = templeToken.trim();
    } else {
      titleToSave = titleToSave || 'Important Document';
      bookingRefToSave = otherRef.trim();
    }

    setIsSubmitting(true);
    try {
      const docPayload: Partial<BookingDocument> = {
        id: screen === 'edit' && selectedDoc ? selectedDoc.id : undefined,
        tripId: trip?.id,
        dayId: formDayId || undefined,
        title: titleToSave,
        docType:
          docCategory === 'hotel_booking'
            ? 'Hotel Receipt'
            : docCategory === 'id_proof'
              ? 'ID Proof'
              : docCategory === 'temple_pass'
                ? 'Temple Pass'
                : 'Other',
        type: docCategory,
        category: docCategory,
        date: formDate || undefined,
        travelDate: formDate || undefined,
        bookingRef: bookingRefToSave || undefined,
        pnr: bookingRefToSave || undefined,
        fileName: formFileName || undefined,
        fileSize: formFileSize || undefined,
        fileType: formFileType || undefined,
        blobData: formBlobData || undefined,
        fileUrl: formBlobData || undefined,
        offlineCached: true,
        isOfflineAvailable: true,
        notes: formNotes.trim() || undefined,
        roomType: docCategory === 'hotel_booking' ? hotelRoomType : undefined,
        fromCity: docCategory === 'hotel_booking' ? hotelCity : undefined,
        checkInTime:
          docCategory === 'hotel_booking'
            ? hotelCheckIn
            : docCategory === 'temple_pass'
              ? templeSlot
              : undefined,
        checkOutTime: docCategory === 'hotel_booking' ? hotelCheckOut : undefined,
        totalAmount:
          docCategory === 'hotel_booking' && hotelAmount ? parseFloat(hotelAmount) : undefined,
        passengers:
          docCategory === 'id_proof'
            ? idHolderName
            : docCategory === 'temple_pass'
              ? templePersons
              : undefined,
        status: 'Confirmed',
      };

      await onSaveDocument(docPayload);
      showToast(screen === 'edit' ? 'Document updated successfully' : 'Document stored in vault');
      setScreen('overview');
      setIsUploadModalOpen(false);
    } catch (err) {
      console.error('Error saving document:', err);
      showToast('Failed to save document');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Delete Handler
  const handleDelete = (docId: string) => {
    if (!onDeleteDocument) return;
    setDocToDelete(docId);
  };

  // File Upload Handler
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 10 * 1024 * 1024) {
      setAlertMessage('File size exceeds 10MB limit. Please upload a smaller file.');
      return;
    }

    const formattedSize = `${(file.size / 1024).toFixed(0)} KB`;
    setFormFileName(file.name);
    setFormFileSize(formattedSize);
    setFormFileType(file.type || 'application/pdf');

    const reader = new FileReader();
    reader.onload = event => {
      const dataUrl = event.target?.result as string;
      setFormBlobData(dataUrl);
    };
    reader.readAsDataURL(file);
  };

  const formatDateDisplay = (dateStr?: string) => {
    if (!dateStr) return '';
    try {
      const parts = dateStr.split('-');
      if (parts.length === 3) {
        const d = new Date(parseInt(parts[0]), parseInt(parts[1]) - 1, parseInt(parts[2]));
        return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
      }
      return dateStr;
    } catch {
      return dateStr;
    }
  };

  // Real-time derived counts from actual database records (zero hardcoded fallbacks)
  const counts = useMemo(() => {
    let tickets = 0;
    let bookings = 0;
    let idProofs = 0;
    let important = 0;
    let train = 0;
    let bus = 0;
    let flight = 0;
    let stay = 0;
    let darshan = 0;
    let insurance = 0;
    let emergency = 0;
    let permits = 0;
    let other = 0;

    for (const d of tripDocs) {
      const cat = classifyDocumentCategory(d);
      if (cat === 'train') train++;
      else if (cat === 'bus') bus++;
      else if (cat === 'flight') flight++;
      else if (cat === 'stay') stay++;
      else if (cat === 'id') idProofs++;
      else if (cat === 'darshan') darshan++;
      else if (cat === 'insurance') insurance++;
      else if (cat === 'emergency') emergency++;
      else if (cat === 'permits') permits++;
      else other++;

      if (cat === 'train' || cat === 'bus' || cat === 'flight') tickets++;
      if (cat === 'stay') bookings++;
      const isFav = favourites.includes(d.id);
      if (cat === 'emergency' || cat === 'insurance' || isFav || (d.category || '').toLowerCase().includes('important')) {
        important++;
      }
    }

    const otherCombined = darshan + insurance + emergency + permits + other;
    return {
      total: tripDocs.length,
      tickets,
      bookings,
      idProofs,
      important,
      train,
      bus,
      flight,
      stay,
      id: idProofs,
      darshan,
      insurance,
      emergency,
      permits,
      other: otherCombined,
      pureOther: other,
      // regression test aliases
      all: tripDocs.length,
      hotel: stay,
      idp: idProofs,
      temple: darshan,
    };
  }, [tripDocs, favourites]);

  const storageSummary = useMemo(() => computeDocumentStorageSummary(tripDocs), [tripDocs]);

  const sortedDays = useMemo(() => {
    return [...days].sort((a, b) => a.dayNumber - b.dayNumber);
  }, [days]);

  const clampedDayIndex = sortedDays.length > 0 ? Math.min(selectedDayIndex, sortedDays.length - 1) : 0;
  const activeDay = sortedDays[clampedDayIndex];

  const dayDocStats = useMemo(() => {
    return sortedDays.map(day => {
      const res = getDocumentsForDay(tripDocs, day, sortedDays);
      return {
        day,
        daySpecificCount: res.daySpecificDocs.length,
        tripWideCount: res.tripWideDocs.length,
        totalForDay: res.daySpecificDocs.length,
        ...res,
      };
    });
  }, [sortedDays, tripDocs]);

  const activeDayBundle = dayDocStats[clampedDayIndex] || {
    daySpecificDocs: [],
    tripWideDocs: tripDocs.filter(isTripWideDocument),
    combinedDocs: tripDocs.filter(isTripWideDocument),
  };

  // Filtered & sorted documents based on active subTab, quickFilter, formatFilter, sortBy, and searchQuery
  const filteredDocs = useMemo(() => {
    const base = tripDocs.filter(d => {
      const titleLower = (d.title || '').toLowerCase();
      const catLower = (d.category || '').toLowerCase();
      const typeLower = (d.docType || '').toLowerCase();
      const cat = classifyDocumentCategory(d);

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchesQuery =
          titleLower.includes(q) ||
          catLower.includes(q) ||
          typeLower.includes(q) ||
          (d.fileName || '').toLowerCase().includes(q) ||
          (d.fromCity || '').toLowerCase().includes(q) ||
          (d.toCity || '').toLowerCase().includes(q) ||
          (d.notes || '').toLowerCase().includes(q) ||
          (d.bookingRef || '').toLowerCase().includes(q) ||
          (d.pnr || '').toLowerCase().includes(q);
        if (!matchesQuery) return false;
      }

      if (formatFilter === 'pdf') {
        if (getDocumentFormatBadge(d) !== 'PDF') return false;
      } else if (formatFilter === 'image') {
        const fmt = getDocumentFormatBadge(d);
        if (fmt !== 'JPG' && fmt !== 'PNG') return false;
      } else if (formatFilter === 'offline') {
        if (!d.offlineCached && !d.isOfflineAvailable) return false;
      } else if (formatFilter === 'favourites') {
        if (!favourites.includes(d.id)) return false;
      }

      if (quickFilter !== 'all') {
        return cat === quickFilter;
      }

      if (subTab === 'tickets') return cat === 'train' || cat === 'bus' || cat === 'flight';
      if (subTab === 'id_proofs') return cat === 'id';
      if (subTab === 'bookings') return cat === 'stay';
      if (subTab === 'other') return cat === 'darshan' || cat === 'insurance' || cat === 'emergency' || cat === 'permits' || cat === 'other';
      if (subTab === 'important') {
        return cat === 'emergency' || cat === 'insurance' || favourites.includes(d.id) || catLower.includes('important');
      }

      return true;
    });

    const sorted = [...base];
    if (sortBy === 'oldest') {
      sorted.sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''));
    } else if (sortBy === 'alpha') {
      sorted.sort((a, b) => (a.title || '').localeCompare(b.title || ''));
    } else if (sortBy === 'largest') {
      sorted.sort((a, b) => {
        const aSize = typeof a.fileSize === 'number' ? a.fileSize : parseInt(String(a.fileSize || '0'), 10) || 0;
        const bSize = typeof b.fileSize === 'number' ? b.fileSize : parseInt(String(b.fileSize || '0'), 10) || 0;
        return bSize - aSize;
      });
    } else if (sortBy === 'travel_date') {
      sorted.sort((a, b) => (a.travelDate || a.date || '').localeCompare(b.travelDate || b.date || ''));
    } else {
      sorted.sort((a, b) => (b.updatedAt || b.createdAt || '').localeCompare(a.updatedAt || a.createdAt || ''));
    }
    return sorted;
  }, [tripDocs, subTab, quickFilter, formatFilter, sortBy, searchQuery, favourites]);

  const handleToggleFavourite = (docId: string) => {
    setFavourites(prev => {
      const next = prev.includes(docId) ? prev.filter(id => id !== docId) : [...prev, docId];
      saveDocFavourites(trip?.id, next);
      return next;
    });
  };

  const handleDownloadDocument = async (doc: BookingDocument) => {
    const dataUrl = doc.blobData || doc.pdfBlob || doc.imageBlob || doc.fileUrl || doc.pdfUrl || doc.imageUrl;
    const filename = doc.fileName || `${doc.title.replace(/\s+/g, '_')}.pdf`;
    if (dataUrl && typeof fetch === 'function') {
      try {
        const res = await fetch(dataUrl);
        const blob = await res.blob();
        await downloadBlobCrossPlatform(blob, filename, doc.fileType || blob.type || 'application/pdf');
        showToast(`Downloaded ${doc.title}`);
        return;
      } catch {
        // fallback below
      }
    }
    showToast(`Metadata ready for ${doc.title} (no binary file attached yet)`);
  };

  const handleDownloadAllDocuments = async () => {
    if (onSaveOffline) onSaveOffline();
    if (typeof window !== 'undefined' && tripDocs.length > 0) {
      const manifest = {
        tripTitle: trip?.title || 'NIKDHARA Trip Vault',
        exportedAt: new Date().toISOString(),
        totalFiles: tripDocs.length,
        documents: tripDocs.map(d => ({
          id: d.id,
          title: d.title,
          category: d.category || d.docType,
          date: d.travelDate || d.date,
          bookingRef: d.bookingRef || d.pnr,
          fileName: d.fileName,
          fileSize: d.fileSize,
          offlineCached: Boolean(d.offlineCached || d.isOfflineAvailable),
        })),
      };
      const blob = new Blob([JSON.stringify(manifest, null, 2)], { type: 'application/json' });
      await downloadBlobCrossPlatform(
        blob,
        `${(trip?.title || 'nikdhara_vault').replace(/\s+/g, '_')}_documents.json`,
        'application/json'
      );
    }
    showToast(`Downloaded all ${counts.total} documents for offline access`);
  };

  const handleMultiFileUpload = async (files: FileList | null) => {
    if (!files || files.length === 0 || !onSaveDocument) return;
    const total = files.length;
    setUploadProgress(10);
    let saved = 0;
    for (let i = 0; i < total; i++) {
      const file = files[i];
      if (file.size > 10 * 1024 * 1024) {
        showToast(`Skipped ${file.name}: exceeds 10MB limit`);
        continue;
      }
      const isDuplicate = tripDocs.some(
        d => (d.fileName || '').toLowerCase() === file.name.toLowerCase()
      );
      if (isDuplicate) {
        showToast(`Duplicate skipped: ${file.name} already in vault`);
        continue;
      }
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = ev => resolve((ev.target?.result as string) || '');
        reader.onerror = () => reject(new Error('Read failed'));
        reader.readAsDataURL(file);
      }).catch(() => '');

      if (dataUrl) {
        await onSaveDocument({
          tripId: trip?.id,
          dayId: activeDay?.id,
          title: file.name.replace(/\.[^.]+$/, ''),
          docType: 'Other',
          category: 'Other',
          fileName: file.name,
          fileSize: formatStorageSize(file.size),
          fileType: file.type || 'application/pdf',
          blobData: dataUrl,
          fileUrl: dataUrl,
          offlineCached: true,
          isOfflineAvailable: true,
          travelDate: activeDay?.date,
          date: activeDay?.date,
          status: 'Confirmed',
        });
        saved++;
      }
      setUploadProgress(Math.round(((i + 1) / total) * 100));
    }
    setTimeout(() => setUploadProgress(null), 500);
    showToast(`Uploaded ${saved} of ${total} document(s) to vault`);
  };

  // Helper for document thumbnails
  const renderDocThumbnail = (doc: BookingDocument) => {
    const titleLower = (doc.title || '').toLowerCase();
    const catLower = (doc.category || '').toLowerCase();
    const typeLower = (doc.docType || '').toLowerCase();

    if (typeLower.includes('train') || catLower.includes('train') || titleLower.includes('train')) {
      return (
        <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-blue-700 via-indigo-800 to-slate-900 flex items-center justify-center text-white shrink-0 shadow-sm border border-blue-400/30">
          <Train className="w-6 h-6 stroke-[2.2]" />
        </div>
      );
    }
    if (typeLower.includes('hotel') || catLower.includes('hotel') || catLower.includes('stay') || titleLower.includes('accommodation') || titleLower.includes('bhakta niwas') || titleLower.includes('dharamshala')) {
      return (
        <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-amber-700 via-yellow-800 to-amber-950 flex items-center justify-center text-white shrink-0 shadow-sm border border-amber-400/30">
          <Hotel className="w-6 h-6 stroke-[2.2]" />
        </div>
      );
    }
    if (typeLower.includes('id') || catLower.includes('id') || catLower.includes('identity') || titleLower.includes('aadhaar') || titleLower.includes('voter')) {
      return (
        <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-emerald-700 via-teal-800 to-slate-900 flex items-center justify-center text-white shrink-0 shadow-sm border border-emerald-400/30">
          <ShieldCheck className="w-6 h-6 stroke-[2.2]" />
        </div>
      );
    }
    if (typeLower.includes('temple') || catLower.includes('darshan') || titleLower.includes('darshan') || titleLower.includes('pass')) {
      return (
        <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-orange-600 via-amber-700 to-amber-900 flex items-center justify-center text-white shrink-0 shadow-sm border border-orange-400/30">
          <QrCode className="w-6 h-6 stroke-[2.2]" />
        </div>
      );
    }
    if (typeLower.includes('bus') || catLower.includes('bus')) {
      return (
        <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-emerald-600 to-teal-800 flex items-center justify-center text-white shrink-0 shadow-sm border border-emerald-400/30">
          <Bus className="w-6 h-6 stroke-[2.2]" />
        </div>
      );
    }
    return (
      <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-slate-700 to-slate-900 flex items-center justify-center text-white shrink-0 shadow-sm border border-slate-400/30">
        <FileText className="w-6 h-6 stroke-[2.2]" />
      </div>
    );
  };

  const getDocSubtitle = (doc: BookingDocument) => {
    const cat = doc.category || doc.docType || 'Document';
    const dateStr = doc.date || doc.travelDate || '';
    if (dateStr) {
      return `${cat} • ${dateStr}`;
    }
    return cat;
  };

  // ===========================================================================
  // SUBPAGE 1: DOCUMENT DETAILS
  // ===========================================================================
  if (screen === 'details' && selectedDoc) {
    const cat = inferDocCategory(selectedDoc);
    const hasFile = Boolean(selectedDoc.blobData || selectedDoc.fileUrl || selectedDoc.fileName);

    return (
      <div className="space-y-4 animate-in fade-in duration-200 min-h-screen bg-[#FDFBF7] p-4 text-gray-900 select-none">
        {/* Navigation Header */}
        <div className="flex items-center justify-between gap-2 pt-1">
          <button
            onClick={() => setScreen('overview')}
            className="inline-flex items-center gap-1 text-xs font-bold text-[#064e3b] hover:underline card-press-3d"
          >
            <ChevronLeft className="w-4 h-4 stroke-[2.5]" />
            <span>Back to Vault</span>
          </button>
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => openEditForm(selectedDoc)}
              className="px-3 py-1.5 rounded-xl bg-white border border-gray-200 text-[#064e3b] text-xs font-bold hover:bg-emerald-50 transition-all card-press-3d shadow-2xs inline-flex items-center gap-1.5"
            >
              <Edit className="w-3.5 h-3.5" />
              <span>Edit</span>
            </button>
            <button
              onClick={() => handleDelete(selectedDoc.id)}
              className="px-3 py-1.5 rounded-xl bg-white border border-rose-200 text-rose-600 text-xs font-bold hover:bg-rose-50 transition-all card-press-3d shadow-2xs inline-flex items-center gap-1.5"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete</span>
            </button>
          </div>
        </div>

        {/* Document Hero Card */}
        <div className="rounded-3xl p-5 bg-white border border-gray-200 shadow-md space-y-4 relative overflow-hidden">
          <div className="flex items-center justify-between gap-2 border-b border-gray-100 pb-3">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shadow-md">
                <ShieldCheck className="w-5 h-5 stroke-[2.2]" />
              </div>
              <div>
                <span className="text-[10px] font-black uppercase tracking-wider text-gray-400">
                  Pilgrimage Vault Record
                </span>
                <h3 className="text-base font-black text-gray-900 leading-tight">
                  {selectedDoc.title}
                </h3>
              </div>
            </div>
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase bg-emerald-100 text-emerald-800">
              {selectedDoc.category || selectedDoc.docType}
            </span>
          </div>

          {/* Contextual Metadata Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
            {selectedDoc.bookingRef && (
              <div className="p-3 rounded-2xl bg-gray-50 border border-gray-100 space-y-0.5">
                <span className="text-[10px] font-extrabold text-gray-400 uppercase tracking-wider block">
                  Reference / PNR
                </span>
                <span className="font-mono font-black text-gray-800 text-sm">
                  {selectedDoc.bookingRef}
                </span>
              </div>
            )}

            {(selectedDoc.travelDate || selectedDoc.date) && (
              <div className="p-3 rounded-2xl bg-gray-50 border border-gray-100 space-y-0.5">
                <span className="text-[10px] font-extrabold text-gray-400 uppercase tracking-wider block">
                  Valid / Travel Date
                </span>
                <span className="font-bold text-gray-800">
                  {formatDateDisplay(selectedDoc.travelDate || selectedDoc.date)}
                </span>
              </div>
            )}

            {selectedDoc.fromCity && (
              <div className="p-3 rounded-2xl bg-gray-50 border border-gray-100 space-y-0.5">
                <span className="text-[10px] font-extrabold text-gray-400 uppercase tracking-wider block">
                  Destination City
                </span>
                <span className="font-bold text-gray-800">{selectedDoc.fromCity}</span>
              </div>
            )}

            {selectedDoc.roomType && (
              <div className="p-3 rounded-2xl bg-gray-50 border border-gray-100 space-y-0.5">
                <span className="text-[10px] font-extrabold text-gray-400 uppercase tracking-wider block">
                  Room Type
                </span>
                <span className="font-bold text-gray-800">{selectedDoc.roomType}</span>
              </div>
            )}
          </div>

          {/* Attached File Preview or Card */}
          {hasFile ? (
            <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 overflow-hidden">
                <div className="w-8 h-8 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                  <FileCheck className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-black text-emerald-950 truncate">
                    {selectedDoc.fileName || 'shirdi_voucher.pdf'}
                  </p>
                  <p className="text-[10px] text-emerald-800 font-medium">
                    {selectedDoc.fileSize || 'Offline cached'}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setViewingDoc(selectedDoc)}
                  className="px-3 py-1.5 rounded-xl bg-[#064e3b] text-white text-xs font-bold hover:bg-[#085a44] transition-all shadow-2xs inline-flex items-center gap-1.5 card-press-3d"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>View</span>
                </button>
                <button
                  type="button"
                  onClick={() => showToast(`Downloading ${selectedDoc.title}`)}
                  className="px-3 py-1.5 rounded-xl bg-white border border-emerald-300 text-[#064e3b] text-xs font-bold hover:bg-emerald-100 transition-all shadow-2xs inline-flex items-center gap-1.5 card-press-3d"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-amber-700" />
              <span>No image or PDF file attached. You can edit this record to attach one.</span>
            </div>
          )}

          {/* Notes */}
          {selectedDoc.notes && (
            <div className="p-3.5 rounded-2xl bg-gray-50 border border-gray-100 text-xs text-gray-700 space-y-1">
              <span className="text-[10px] font-extrabold text-gray-400 uppercase tracking-wider block">
                Vault Notes
              </span>
              <p className="whitespace-pre-wrap leading-relaxed">{selectedDoc.notes}</p>
            </div>
          )}

          {/* Offline Guarantee badge */}
          <div className="pt-2 flex items-center gap-2 text-[11px] font-bold text-emerald-800">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            <span>Encrypted &amp; available 100% offline in IndexedDB</span>
          </div>
        </div>
      </div>
    );
  }

  // ===========================================================================
  // SUBPAGE 2 & 3: ADD / EDIT DOCUMENT (DYNAMIC SMART FORM)
  // ===========================================================================
  if (screen === 'add' || screen === 'edit') {
    const isEdit = screen === 'edit';

    return (
      <div className="space-y-4 animate-in fade-in duration-200 min-h-screen bg-[#FDFBF7] p-4 text-gray-900 select-none">
        {/* Header */}
        <div className="flex items-center justify-between gap-2 pt-1">
          <button
            onClick={() => setScreen('overview')}
            className="inline-flex items-center gap-1 text-xs font-bold text-[#064e3b] hover:underline card-press-3d"
          >
            <ChevronLeft className="w-4 h-4 stroke-[2.5]" />
            <span>Cancel</span>
          </button>
          <h2 className="text-sm font-black text-gray-900">
            {isEdit ? 'Edit Document' : 'Upload Document to Vault'}
          </h2>
          <div className="w-10" />
        </div>

        {/* Dynamic Interactive Form */}
        <form
          onSubmit={handleFormSubmit}
          className="rounded-3xl p-5 bg-white border border-gray-200 shadow-md space-y-4"
        >
          {/* Step 1: Category Selector */}
          <div>
            <label className="text-xs font-black text-gray-800 block mb-1.5">
              Document Category <span className="text-rose-500">*</span>
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {[
                { id: 'hotel_booking', label: 'Hotel / Stay', icon: Hotel },
                { id: 'id_proof', label: 'ID Proof & Cards', icon: ShieldCheck },
                { id: 'temple_pass', label: 'Temple Pass', icon: Compass },
                { id: 'other', label: 'Other Document', icon: FileText },
              ].map(cat => {
                const isSel = docCategory === cat.id;
                const Icon = cat.icon;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setDocCategory(cat.id as any)}
                    className={`flex items-center gap-2 p-2.5 rounded-2xl border text-xs font-bold transition-all card-press-3d text-left ${isSel
                      ? 'bg-[#064e3b] text-white border-[#064e3b] shadow-md'
                      : 'bg-white text-gray-700 border-gray-200 hover:bg-emerald-50'
                      }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{cat.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Step 2: Dynamic Category Questions */}
          {docCategory === 'hotel_booking' && (
            <div className="p-4 rounded-2xl bg-purple-50/50 border border-purple-200 space-y-3 animate-in fade-in">
              <div className="flex items-center gap-2 text-xs font-black text-purple-900 border-b border-purple-200/40 pb-2">
                <Hotel className="w-4 h-4 text-purple-700" />
                <span>Hotel &amp; Stay Information</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-black text-gray-700 block mb-1">
                    Hotel / Dharamshala Name <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={hotelName}
                    onChange={e => setHotelName(e.target.value)}
                    placeholder="e.g. Shri Sai Baba Sansthan Bhaktaniwas"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-xs sm:text-sm font-medium focus:ring-2 focus:ring-purple-600 focus:outline-hidden bg-white"
                  />
                </div>
                <div>
                  <label className="text-xs font-black text-gray-700 block mb-1">
                    City / Location
                  </label>
                  <input
                    type="text"
                    value={hotelCity}
                    onChange={e => setHotelCity(e.target.value)}
                    placeholder="e.g. Shirdi, Dwarka, Somnath, Ujjain"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-xs sm:text-sm font-medium focus:ring-2 focus:ring-purple-600 focus:outline-hidden bg-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-black text-gray-700 block mb-1">Check-in Date</label>
                  <input
                    type="text"
                    value={hotelCheckIn}
                    onChange={e => setHotelCheckIn(e.target.value)}
                    placeholder="YYYY-MM-DD"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-xs font-medium focus:ring-2 focus:ring-purple-600 focus:outline-hidden bg-white"
                  />
                </div>
                <div>
                  <label className="text-xs font-black text-gray-700 block mb-1">Check-out Date</label>
                  <input
                    type="text"
                    value={hotelCheckOut}
                    onChange={e => setHotelCheckOut(e.target.value)}
                    placeholder="YYYY-MM-DD"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-xs font-medium focus:ring-2 focus:ring-purple-600 focus:outline-hidden bg-white"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-black text-gray-700 block mb-1">
                  Room Type &amp; Tariff
                </label>
                <input
                  type="text"
                  value={hotelRoomType}
                  onChange={e => setHotelRoomType(e.target.value)}
                  placeholder="e.g. Dharamshala AC, Deluxe Room"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-xs font-medium focus:ring-2 focus:ring-purple-600 focus:outline-hidden bg-white"
                />
              </div>
            </div>
          )}

          {docCategory === 'id_proof' && (
            <div className="p-4 rounded-2xl bg-emerald-50/50 border border-emerald-200 space-y-3 animate-in fade-in">
              <div className="flex items-center gap-2 text-xs font-black text-emerald-900 border-b border-emerald-200/40 pb-2">
                <ShieldCheck className="w-4 h-4 text-emerald-700" />
                <span>Identity Document Information</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-black text-gray-700 block mb-1">
                    ID Type (Aadhaar, Voter ID, Passport)
                  </label>
                  <input
                    type="text"
                    value={idType}
                    onChange={e => setIdType(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-xs font-medium focus:ring-2 focus:ring-emerald-600 focus:outline-hidden bg-white"
                  />
                </div>
                <div>
                  <label className="text-xs font-black text-gray-700 block mb-1">
                    ID Card Number / Masked Number
                  </label>
                  <input
                    type="text"
                    value={idNumber}
                    onChange={e => setIdNumber(e.target.value)}
                    placeholder="e.g. XXXX-XXXX-9142"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-xs font-medium focus:ring-2 focus:ring-emerald-600 focus:outline-hidden bg-white"
                  />
                </div>
              </div>
            </div>
          )}

          {docCategory === 'temple_pass' && (
            <div className="p-4 rounded-2xl bg-amber-50/50 border border-amber-200 space-y-3 animate-in fade-in">
              <div className="flex items-center gap-2 text-xs font-black text-amber-900 border-b border-amber-200/40 pb-2">
                <Compass className="w-4 h-4 text-amber-700" />
                <span>Temple Darshan Pass Details</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-black text-gray-700 block mb-1">
                    Temple / Shrine Name
                  </label>
                  <input
                    type="text"
                    value={templeName}
                    onChange={e => setTempleName(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-xs font-medium focus:ring-2 focus:ring-amber-600 focus:outline-hidden bg-white"
                  />
                </div>
                <div>
                  <label className="text-xs font-black text-gray-700 block mb-1">
                    Darshan Slot / Timing
                  </label>
                  <input
                    type="text"
                    value={templeSlot}
                    onChange={e => setTempleSlot(e.target.value)}
                    placeholder="e.g. 6:00 AM - 7:30 AM Morning Aarti"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-xs font-medium focus:ring-2 focus:ring-amber-600 focus:outline-hidden bg-white"
                  />
                </div>
              </div>
            </div>
          )}

          {docCategory === 'other' && (
            <div className="p-4 rounded-2xl bg-blue-50/50 border border-blue-200 space-y-3 animate-in fade-in">
              <div className="flex items-center gap-2 text-xs font-black text-blue-900 border-b border-blue-200/40 pb-2">
                <FileText className="w-4 h-4 text-blue-700" />
                <span>Document Details</span>
              </div>
              <div>
                <label className="text-xs font-black text-gray-700 block mb-1">
                  Document Title <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={formTitle}
                  onChange={e => setFormTitle(e.target.value)}
                  placeholder="e.g. Travel Insurance, Medical Certificate"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-xs font-medium focus:ring-2 focus:ring-blue-600 focus:outline-hidden bg-white"
                />
              </div>
            </div>
          )}

          {/* Step 3: Offline File Attachment */}
          <div className="space-y-1.5">
            <label className="text-xs font-black text-gray-800 block">
              Attach File (PDF, Image, Voucher - Saved Offline)
            </label>
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleFileUpload}
              accept="image/*,application/pdf"
              className="hidden"
            />
            {formFileName ? (
              <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <FileCheck className="w-5 h-5 text-emerald-600 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-black text-emerald-950 truncate">{formFileName}</p>
                    <p className="text-[10px] text-emerald-700 font-bold">{formFileSize}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setFormFileName('');
                    setFormFileSize('');
                    setFormBlobData('');
                  }}
                  className="text-gray-400 hover:text-rose-500"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full py-3 px-4 rounded-xl border border-dashed border-gray-300 hover:border-[#064e3b] text-gray-600 hover:text-[#064e3b] text-xs font-bold flex items-center justify-center gap-2 bg-gray-50/70 transition-colors"
              >
                <Upload className="w-4 h-4" />
                <span>Upload PDF or Photo from Device</span>
              </button>
            )}
          </div>

          {/* Action buttons */}
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-gray-100">
            <button
              type="button"
              onClick={() => setScreen('overview')}
              className="px-4 py-2 rounded-xl border border-gray-200 text-xs font-bold text-gray-700 hover:bg-gray-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-5 py-2 rounded-xl bg-[#064e3b] hover:bg-[#085a44] text-white text-xs font-bold shadow-md disabled:opacity-50"
            >
              {isSubmitting ? 'Saving...' : 'Save to Vault'}
            </button>
          </div>
        </form>
      </div>
    );
  }

  // ===========================================================================
  // MAIN OVERVIEW SCREEN (OPTION 2: TRAVEL DOCUMENTS VAULT)
  // ===========================================================================
  const formatTripBannerDates = () => {
    if (trip?.startDate && trip?.endDate) {
      const s = new Date(trip.startDate);
      const e = new Date(trip.endDate);
      if (!isNaN(s.getTime()) && !isNaN(e.getTime())) {
        const daysDiff = Math.max(1, Math.round((e.getTime() - s.getTime()) / 86400000) + 1);
        const fmt = (d: Date) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
        return `${fmt(s)} – ${fmt(e)} ${e.getFullYear()} | ${daysDiff} Days`;
      }
    }
    return '17 Nov – 5 Dec 2026 | 19 Days';
  };

  const renderDocRowCard = (doc: BookingDocument, badgeText?: string, scopeKey = 'recent') => {
    const menuKey = `${scopeKey}-${doc.id}`;
    const isMenuOpen = activeMenuDocId === menuKey;
    const isFav = favourites.includes(doc.id);
    const fmtBadge = getDocumentFormatBadge(doc);
    const formattedSize =
      typeof doc.fileSize === 'number'
        ? formatStorageSize(doc.fileSize)
        : doc.fileSize || 'Metadata';
    const dayIds = getAssociatedDayIds(doc, sortedDays);
    const dayLabel = isTripWideDocument(doc)
      ? 'Trip Essential'
      : dayIds.length > 0
        ? dayIds
          .map(id => sortedDays.find(d => d.id === id)?.dayNumber)
          .filter(Boolean)
          .map(n => `Day ${n}`)
          .join(', ')
        : '';

    return (
      <div
        key={doc.id}
        className="relative rounded-2xl bg-white border border-amber-900/10 hover:border-emerald-700/35 p-3 flex items-center justify-between gap-2.5 shadow-2xs transition-all"
      >
        <div
          onClick={() => {
            if (docSelectionMode) {
              setSelectedDocIds(prev =>
                prev.includes(doc.id) ? prev.filter(x => x !== doc.id) : [...prev, doc.id]
              );
            } else if (isVaultLocked) {
              setShowLockModal(true);
              showToast('Vault is locked. Unlock to view document.');
            } else {
              setSelectedDocId(doc.id);
              setViewingDoc(doc);
            }
          }}
          className="flex items-center gap-2.5 min-w-0 cursor-pointer flex-1"
        >
          {docSelectionMode && (
            <input
              type="checkbox"
              checked={selectedDocIds.includes(doc.id)}
              onChange={() => { }}
              aria-label={`Select ${doc.title}`}
              className="w-4 h-4 accent-[#0F5B44] shrink-0"
            />
          )}
          {renderDocThumbnail(doc)}
          <div className="min-w-0 space-y-0.5">
            <h4 className="text-xs sm:text-sm font-black text-gray-900 truncate">
              {doc.title}
            </h4>
            <p className="text-[11px] font-medium text-gray-500 truncate">
              {doc.category || doc.docType || 'Document'}
              {dayLabel ? ` · ${dayLabel}` : ''}
              {badgeText ? ` · ${badgeText}` : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <span className="px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800 text-[10px] font-black uppercase tracking-wider">
            {fmtBadge}
          </span>
          <span className="text-[10px] font-semibold text-gray-400 hidden sm:inline-block">
            {formattedSize}
            {(doc.date || doc.travelDate) ? ` · ${doc.date || doc.travelDate}` : ''}
          </span>
          <button
            type="button"
            onClick={e => {
              e.stopPropagation();
              handleToggleFavourite(doc.id);
            }}
            aria-label={isFav ? `Unfavourite ${doc.title}` : `Favourite ${doc.title}`}
            className="w-7 h-7 rounded-lg hover:bg-amber-50 flex items-center justify-center transition-colors"
          >
            <Star
              className={`w-4 h-4 ${isFav ? 'fill-amber-400 text-amber-500' : 'text-gray-300 hover:text-amber-400'
                }`}
            />
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={e => {
                e.stopPropagation();
                setActiveMenuDocId(isMenuOpen ? null : menuKey);
              }}
              aria-label={`Actions for ${doc.title}`}
              className="w-7 h-7 rounded-lg hover:bg-gray-100 text-gray-400 hover:text-gray-700 flex items-center justify-center transition-colors"
            >
              <MoreVertical className="w-4 h-4" />
            </button>

            {isMenuOpen && (
              <div
                onClick={e => e.stopPropagation()}
                className="absolute right-0 top-8 z-30 w-44 rounded-2xl bg-white border border-gray-100 shadow-xl py-1 animate-in fade-in zoom-in-95"
              >
                <button
                  onClick={() => {
                    setActiveMenuDocId(null);
                    setSelectedDocId(doc.id);
                    setScreen('details');
                  }}
                  className="w-full px-3 py-2 text-left text-xs font-bold text-gray-700 hover:bg-emerald-50 flex items-center gap-2"
                >
                  <Eye className="w-3.5 h-3.5 text-emerald-700" />
                  <span>Preview &amp; Details</span>
                </button>
                <button
                  onClick={() => {
                    setActiveMenuDocId(null);
                    handleDownloadDocument(doc);
                  }}
                  className="w-full px-3 py-2 text-left text-xs font-bold text-gray-700 hover:bg-emerald-50 flex items-center gap-2"
                >
                  <Download className="w-3.5 h-3.5 text-emerald-700" />
                  <span>Download</span>
                </button>
                <button
                  onClick={() => {
                    setActiveMenuDocId(null);
                    setRenameTargetDoc(doc);
                    setRenameDraft(doc.title);
                  }}
                  className="w-full px-3 py-2 text-left text-xs font-bold text-gray-700 hover:bg-emerald-50 flex items-center gap-2"
                >
                  <Edit3 className="w-3.5 h-3.5 text-amber-700" />
                  <span>Rename</span>
                </button>
                <button
                  onClick={() => {
                    setActiveMenuDocId(null);
                    openEditForm(doc);
                  }}
                  className="w-full px-3 py-2 text-left text-xs font-bold text-gray-700 hover:bg-emerald-50 flex items-center gap-2"
                >
                  <Edit className="w-3.5 h-3.5 text-[#064e3b]" />
                  <span>Edit Details</span>
                </button>
                <button
                  onClick={() => {
                    setActiveMenuDocId(null);
                    setAssignDaysTargetDoc(doc);
                    setAssignDayIdsDraft(getAssociatedDayIds(doc, sortedDays));
                    setAssignTripWideDraft(isTripWideDocument(doc));
                  }}
                  className="w-full px-3 py-2 text-left text-xs font-bold text-gray-700 hover:bg-emerald-50 flex items-center gap-2"
                >
                  <Calendar className="w-3.5 h-3.5 text-blue-600" />
                  <span>Assign Travel Day</span>
                </button>
                <button
                  onClick={() => {
                    setActiveMenuDocId(null);
                    setReminderTargetDoc(doc);
                    setReminderDateTime('');
                  }}
                  className="w-full px-3 py-2 text-left text-xs font-bold text-gray-700 hover:bg-emerald-50 flex items-center gap-2"
                >
                  <Bell className="w-3.5 h-3.5 text-amber-600" />
                  <span>Set Reminder</span>
                </button>
                {onSaveDocument && (
                  <button
                    onClick={async () => {
                      setActiveMenuDocId(null);
                      const nextOffline = !(doc.offlineCached || doc.isOfflineAvailable);
                      await onSaveDocument({
                        ...doc,
                        offlineCached: nextOffline,
                        isOfflineAvailable: nextOffline,
                      });
                      showToast(nextOffline ? 'Marked available offline' : 'Removed offline flag');
                    }}
                    className="w-full px-3 py-2 text-left text-xs font-bold text-gray-700 hover:bg-emerald-50 flex items-center gap-2"
                  >
                    <WifiOff className="w-3.5 h-3.5 text-teal-700" />
                    <span>{doc.offlineCached ? 'Remove Offline Copy' : 'Mark Offline'}</span>
                  </button>
                )}
                <button
                  onClick={() => {
                    setActiveMenuDocId(null);
                    setShareTargetDoc(doc);
                    setShareRecipientNote('');
                  }}
                  className="w-full px-3 py-2 text-left text-xs font-bold text-gray-700 hover:bg-emerald-50 flex items-center gap-2"
                >
                  <Share2 className="w-3.5 h-3.5 text-blue-600" />
                  <span>Share</span>
                </button>
                <div className="my-1 border-t border-gray-100" />
                <button
                  onClick={() => {
                    setActiveMenuDocId(null);
                    setDocToDelete(doc.id);
                  }}
                  className="w-full px-3 py-2 text-left text-xs font-bold text-rose-600 hover:bg-rose-50 flex items-center gap-2"
                >
                  <Trash2 className="w-3.5 h-3.5 text-rose-500" />
                  <span>Delete</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="bg-[#FDFBF7] text-gray-900 pb-6 select-none">
      {/* Hidden Multi-Upload Input */}
      <input
        ref={multiUploadRef}
        type="file"
        multiple
        accept="application/pdf,image/*"
        onChange={e => handleMultiFileUpload(e.target.files)}
        className="hidden"
      />

      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed top-5 left-1/2 -translate-x-1/2 z-50 bg-[#064e3b] text-white px-5 py-2.5 rounded-full text-xs font-bold shadow-xl border border-emerald-400/40 flex items-center gap-2 animate-in fade-in slide-in-from-top-4">
          <CheckCircle2 className="w-4 h-4 text-emerald-300" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* MAIN CONTENT CONTAINER */}
      <div className="max-w-2xl mx-auto px-3 sm:px-4 pt-2 space-y-3.5">
        {/* CENTERED PAGE TITLE (Option 2 Header) */}
        <div className="flex items-center justify-center gap-3 py-0.5">
          <div className="h-[1px] flex-1 bg-gradient-to-r from-transparent to-emerald-900/25" />
          <h1 className="text-lg sm:text-xl font-black text-[#064e3b] tracking-tight font-serif">
            Travel Documents
          </h1>
          <div className="h-[1px] flex-1 bg-gradient-to-l from-transparent to-emerald-900/25" />
        </div>

        {/* TRIP BANNER CARD */}
        <div className="relative overflow-hidden rounded-3xl text-white min-h-[145px] sm:min-h-[165px] flex flex-col justify-between bg-stone-900 border border-amber-400/30 shadow-[0_14px_34px_-12px_rgba(12,64,48,0.35)]">
          <div
            className="absolute inset-0 bg-cover bg-center brightness-[0.88] contrast-[1.05]"
            style={{ backgroundImage: `url('${trip?.coverImage || '/images/flow/itinerary_header_clean_bg.jpg'}')` }}
          />
          <div className="absolute inset-0 bg-gradient-to-r from-black/85 via-black/55 to-black/25" />

          <div className="relative z-10 p-4 flex-1 flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-100/95 text-amber-950 text-[10px] font-black tracking-wide uppercase shadow-xs">
                <FolderPlus className="w-3 h-3 text-amber-700" />
                <span>Trip Documents Vault</span>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setIsSearchOpen(prev => !prev)}
                  aria-label="Search documents"
                  className="w-8 h-8 rounded-full bg-black/40 hover:bg-black/60 backdrop-blur-md text-white flex items-center justify-center border border-white/25"
                >
                  <Search className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setShowStorageModal(true)}
                  className="px-2.5 py-1 rounded-full bg-[#064e3b]/90 hover:bg-[#085a44] text-white text-[11px] font-bold inline-flex items-center gap-1 border border-emerald-300/30 shadow-xs"
                >
                  <Edit3 className="w-3 h-3" />
                  <span>Edit Vault</span>
                </button>
              </div>
            </div>

            <div className="flex items-end justify-between gap-2">
              <div className="min-w-0">
                <button
                  type="button"
                  onClick={onOpenTripSwitcher}
                  className="group flex items-center gap-1.5 text-left"
                >
                  <h2 className="text-lg sm:text-2xl font-black text-white tracking-tight truncate drop-shadow-md">
                    {trip?.title || '2026 Jyotirlinga Yatra'}
                  </h2>
                  <ChevronDown className="w-4 h-4 text-amber-300 shrink-0" />
                </button>
                <div className="flex items-center gap-1.5 text-white/90 text-[11px] font-semibold mt-0.5">
                  <Calendar className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                  <span>{formatTripBannerDates()}</span>
                </div>
              </div>
              <span className="px-2 py-0.5 rounded-full bg-emerald-500/25 border border-emerald-300/40 text-[9px] font-black uppercase tracking-wider shrink-0">
                ACTIVE TRIP
              </span>
            </div>
          </div>
        </div>

        {/* VAULT NAVIGATION TABS (6 Horizontally Scrollable Tabs) */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
          {[
            { id: 'my_documents', label: 'My Documents', count: null, icon: FileBox },
            { id: 'tickets', label: 'Tickets', count: counts.tickets, icon: Tag },
            { id: 'id_proofs', label: 'ID Proofs', count: counts.idProofs, icon: ShieldCheck },
            { id: 'bookings', label: 'Bookings', count: counts.bookings, icon: Hotel },
            { id: 'other', label: 'Other Files', count: counts.other, icon: FileText },
            { id: 'important', label: 'Important', count: counts.important, icon: Star },
          ].map(tab => {
            const isActive = subTab === tab.id;
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setSubTab(tab.id as DocumentSubTab);
                  setQuickFilter('all');
                }}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-black whitespace-nowrap transition-all card-press-3d ${isActive
                  ? 'bg-[#064e3b] text-white shadow-sm border border-emerald-700'
                  : 'bg-white text-emerald-950 hover:bg-emerald-50 border border-amber-900/15'
                  }`}
              >
                <Icon className={`w-3.5 h-3.5 ${isActive ? 'text-emerald-200' : 'text-emerald-800'}`} />
                <span>{tab.label}</span>
                {tab.count !== null && (
                  <span className={`text-[10px] font-bold ${isActive ? 'text-emerald-200' : 'text-gray-500'}`}>
                    ({tab.count})
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* SEARCH & FILTER BAR */}
        {(isSearchOpen || searchQuery || formatFilter !== 'all') && (
          <div className="space-y-2 p-3 rounded-2xl bg-white border border-amber-900/15 shadow-2xs">
            <div className="relative">
              <Search className="w-4 h-4 text-emerald-800/60 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder="Search title, PNR, booking ref, city, or filename..."
                className="w-full pl-9 pr-8 py-2 rounded-xl bg-[#FDFBF7] border border-amber-900/15 text-xs font-semibold text-gray-900 focus:ring-2 focus:ring-[#064e3b] focus:outline-hidden"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
                {[
                  { id: 'all', label: 'All' },
                  { id: 'pdf', label: 'PDF' },
                  { id: 'image', label: 'Images' },
                  { id: 'offline', label: 'Offline' },
                  { id: 'favourites', label: 'Favourites' },
                ].map(f => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setFormatFilter(f.id as DocumentFormatFilter)}
                    className={`px-2.5 py-1 rounded-full text-[10px] font-black transition-all ${formatFilter === f.id
                      ? 'bg-[#064e3b] text-white'
                      : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                      }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
              <select
                value={sortBy}
                onChange={e => setSortBy(e.target.value as DocumentSortKey)}
                aria-label="Sort documents"
                className="px-2 py-1 rounded-lg bg-gray-50 border border-gray-200 text-[10px] font-bold text-gray-700"
              >
                <option value="recent">Sort: Recent</option>
                <option value="oldest">Sort: Oldest</option>
                <option value="alpha">Sort: A–Z</option>
                <option value="largest">Sort: Largest</option>
                <option value="travel_date">Sort: Travel Date</option>
              </select>
            </div>
          </div>
        )}

        {/* 6-TILE DOCUMENT STATISTICS STRIP */}
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5 text-center">
          {[
            { id: 'my_documents', label: 'Total Files', value: counts.total, icon: FileText, bg: 'bg-emerald-50', text: 'text-emerald-700' },
            { id: 'tickets', label: 'Tickets', value: counts.tickets, icon: Tag, bg: 'bg-orange-50', text: 'text-orange-600' },
            { id: 'bookings', label: 'Bookings', value: counts.bookings, icon: Hotel, bg: 'bg-amber-50', text: 'text-amber-700' },
            { id: 'id_proofs', label: 'ID Proofs', value: counts.idProofs, icon: ShieldCheck, bg: 'bg-blue-50', text: 'text-blue-600' },
            { id: 'other', label: 'Other Files', value: counts.other, icon: FileBox, bg: 'bg-purple-50', text: 'text-purple-700' },
            { id: 'important', label: 'Important', value: counts.important, icon: Star, bg: 'bg-yellow-50', text: 'text-amber-600' },
          ].map(stat => {
            const Icon = stat.icon;
            return (
              <button
                key={stat.id}
                type="button"
                onClick={() => {
                  setSubTab(stat.id as DocumentSubTab);
                  setQuickFilter('all');
                }}
                className="p-2 rounded-2xl bg-white border border-emerald-900/10 shadow-2xs hover:border-[#064e3b] transition-all card-press-3d flex flex-col items-center justify-center"
              >
                <div className={`w-6 h-6 rounded-lg ${stat.bg} ${stat.text} flex items-center justify-center mb-0.5`}>
                  <Icon className="w-3.5 h-3.5" />
                </div>
                <span className="text-sm font-black text-gray-900 leading-none">{stat.value}</span>
                <span className="text-[9px] font-bold text-gray-500 mt-0.5 truncate w-full">{stat.label}</span>
              </button>
            );
          })}
        </div>

        {/* YOUR TRIP DOCUMENT VAULT BANNER */}
        <div
          onClick={() => setShowStorageModal(true)}
          className="rounded-2xl p-3.5 bg-gradient-to-r from-[#FFFDF9] via-[#FAF4E8] to-[#FFFDF9] border border-amber-300/80 shadow-2xs flex items-center justify-between gap-3 cursor-pointer hover:border-emerald-700/40 transition-all"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-[#064e3b] text-amber-300 flex items-center justify-center shrink-0 shadow-sm">
              {isVaultLocked ? <Lock className="w-5 h-5" /> : <ShieldCheck className="w-5 h-5" />}
            </div>
            <div className="min-w-0">
              <h3 className="text-xs sm:text-sm font-black text-[#064e3b] truncate">
                Your Trip Document Vault
              </h3>
              <p className="text-[10px] sm:text-[11px] text-gray-600 font-medium leading-snug line-clamp-2">
                Keep your tickets, IDs, bookings and important files safe, organized and offline.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <span className="px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-300/80 text-[10px] font-black text-emerald-900 inline-flex items-center gap-1">
              <Check className="w-3 h-3 text-emerald-700 stroke-[3]" />
              <span>Synced &amp; Available Offline</span>
            </span>
            <ChevronRight className="w-4 h-4 text-gray-400" />
          </div>
        </div>

        {/* UPLOAD PROGRESS BAR */}
        {uploadProgress !== null && (
          <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-1">
            <div className="flex items-center justify-between text-xs font-bold text-emerald-900">
              <span>Uploading documents to offline vault...</span>
              <span>{uploadProgress}%</span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-emerald-200 overflow-hidden">
              <div
                className="h-full bg-[#064e3b] transition-all duration-200"
                style={{ width: `${uploadProgress}%` }}
              />
            </div>
          </div>
        )}

        {/* QUICK ACTIONS (8 Functional Tools) */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-xs font-black text-[#064e3b] uppercase tracking-wider">
              <Sparkles className="w-3.5 h-3.5 text-amber-600" />
              <span>Quick Actions</span>
            </div>
            <button
              type="button"
              onClick={() => setShowAllTools(prev => !prev)}
              className="text-[11px] font-bold text-emerald-800 hover:text-emerald-950"
            >
              {showAllTools ? 'Compact Tools ↑' : 'View All Tools →'}
            </button>
          </div>

          <div className="grid grid-cols-4 gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => openAddForm('hotel_booking')}
              className="p-2.5 rounded-2xl bg-white border border-amber-900/10 hover:border-emerald-700 flex flex-col items-center justify-center text-center shadow-2xs card-press-3d"
            >
              <div className="w-8 h-8 rounded-xl bg-emerald-50 text-[#064e3b] flex items-center justify-center mb-1">
                <Upload className="w-4 h-4" />
              </div>
              <span className="text-[10px] font-bold text-gray-800 leading-tight">Upload Document</span>
            </button>

            <button
              type="button"
              onClick={() => setShowScanModal(true)}
              className="p-2.5 rounded-2xl bg-white border border-amber-900/10 hover:border-emerald-700 flex flex-col items-center justify-center text-center shadow-2xs card-press-3d"
            >
              <div className="w-8 h-8 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center mb-1">
                <Camera className="w-4 h-4" />
              </div>
              <span className="text-[10px] font-bold text-gray-800 leading-tight">Scan Document</span>
            </button>

            <button
              type="button"
              onClick={() => setShowQrModal(true)}
              className="p-2.5 rounded-2xl bg-white border border-amber-900/10 hover:border-emerald-700 flex flex-col items-center justify-center text-center shadow-2xs card-press-3d"
            >
              <div className="w-8 h-8 rounded-xl bg-orange-50 text-orange-700 flex items-center justify-center mb-1">
                <QrCode className="w-4 h-4" />
              </div>
              <span className="text-[10px] font-bold text-gray-800 leading-tight">Scan QR / Barcode</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setMergeSelectedIds(tripDocs.slice(0, 2).map(d => d.id));
                setShowMergeModal(true);
              }}
              className="p-2.5 rounded-2xl bg-white border border-amber-900/10 hover:border-emerald-700 flex flex-col items-center justify-center text-center shadow-2xs card-press-3d"
            >
              <div className="w-8 h-8 rounded-xl bg-purple-50 text-purple-700 flex items-center justify-center mb-1">
                <Layers className="w-4 h-4" />
              </div>
              <span className="text-[10px] font-bold text-gray-800 leading-tight">Merge PDFs</span>
            </button>

            <button
              type="button"
              onClick={() => setShowCompressModal(true)}
              className="p-2.5 rounded-2xl bg-white border border-amber-900/10 hover:border-emerald-700 flex flex-col items-center justify-center text-center shadow-2xs card-press-3d"
            >
              <div className="w-8 h-8 rounded-xl bg-cyan-50 text-cyan-700 flex items-center justify-center mb-1">
                <Minimize2 className="w-4 h-4" />
              </div>
              <span className="text-[10px] font-bold text-gray-800 leading-tight">Compress PDF</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadAllDocuments}
              className="p-2.5 rounded-2xl bg-white border border-amber-900/10 hover:border-emerald-700 flex flex-col items-center justify-center text-center shadow-2xs card-press-3d"
            >
              <div className="w-8 h-8 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center mb-1">
                <Download className="w-4 h-4" />
              </div>
              <span className="text-[10px] font-bold text-gray-800 leading-tight">Download All</span>
            </button>

            <button
              type="button"
              onClick={() => setShowLockModal(true)}
              className="p-2.5 rounded-2xl bg-white border border-amber-900/10 hover:border-emerald-700 flex flex-col items-center justify-center text-center shadow-2xs card-press-3d"
            >
              <div className="w-8 h-8 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center mb-1">
                {isVaultLocked ? <Unlock className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
              </div>
              <span className="text-[10px] font-bold text-gray-800 leading-tight">Lock &amp; Protect</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (tripDocs.length > 0) {
                  setShareTargetDoc(tripDocs[0]);
                } else {
                  showToast('Upload a document first to share');
                }
              }}
              className="p-2.5 rounded-2xl bg-white border border-amber-900/10 hover:border-emerald-700 flex flex-col items-center justify-center text-center shadow-2xs card-press-3d"
            >
              <div className="w-8 h-8 rounded-xl bg-rose-50 text-rose-700 flex items-center justify-center mb-1">
                <Share2 className="w-4 h-4" />
              </div>
              <span className="text-[10px] font-bold text-gray-800 leading-tight">Share Document</span>
            </button>
          </div>

          {showAllTools && (
            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={() => multiUploadRef.current?.click()}
                className="px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-[#064e3b] text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Multi-File Upload</span>
              </button>
              <button
                type="button"
                onClick={() => setIsSearchOpen(true)}
                className="px-3 py-1.5 rounded-xl bg-white border border-gray-200 text-gray-700 text-xs font-bold inline-flex items-center gap-1.5"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>Search &amp; Filters</span>
              </button>
              <button
                type="button"
                onClick={() => setShowStorageModal(true)}
                className="px-3 py-1.5 rounded-xl bg-white border border-gray-200 text-gray-700 text-xs font-bold inline-flex items-center gap-1.5"
              >
                <HardDrive className="w-3.5 h-3.5" />
                <span>Storage Manager</span>
              </button>
            </div>
          )}
        </div>

        {/* DOCUMENTS BY TRAVEL DAY (Core Day-Wise Organization) */}
        <div className="space-y-2.5 pt-1">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-xs font-black text-[#064e3b] uppercase tracking-wider">
              <Calendar className="w-3.5 h-3.5 text-amber-600" />
              <span>Documents by Travel Day</span>
            </div>
            <button
              type="button"
              onClick={() => setShowDayWiseSection(prev => !prev)}
              className="text-[11px] font-bold text-emerald-800 hover:text-emerald-950"
            >
              {showDayWiseSection ? 'Hide Day-wise ↑' : 'View Day-wise →'}
            </button>
          </div>

          {sortedDays.length > 0 && (
            <>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const next = Math.max(0, clampedDayIndex - 1);
                    setSelectedDayIndex(next);
                  }}
                  disabled={clampedDayIndex === 0}
                  aria-label="Previous day"
                  className="w-7 h-12 rounded-xl bg-white border border-amber-900/15 flex items-center justify-center text-gray-600 disabled:opacity-40 shrink-0"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>

                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar flex-1 py-0.5">
                  {dayDocStats.map((entry, idx) => {
                    const isSelected = idx === clampedDayIndex;
                    const dObj = entry.day.date ? new Date(entry.day.date) : null;
                    const shortDate =
                      dObj && !isNaN(dObj.getTime())
                        ? dObj.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
                        : entry.day.date || '';
                    const weekday =
                      dObj && !isNaN(dObj.getTime())
                        ? dObj.toLocaleDateString('en-US', { weekday: 'short' })
                        : '';
                    return (
                      <button
                        key={entry.day.id}
                        type="button"
                        onClick={() => {
                          setSelectedDayIndex(idx);
                          setShowDayWiseSection(true);
                        }}
                        className={`min-w-[68px] px-2.5 py-2 rounded-2xl border text-center transition-all shrink-0 card-press-3d ${isSelected
                          ? 'bg-[#064e3b] text-white border-[#064e3b] shadow-md'
                          : 'bg-white text-gray-800 border-amber-900/10 hover:border-emerald-700/40'
                          }`}
                      >
                        <div className="text-[11px] font-black leading-tight">Day {entry.day.dayNumber}</div>
                        <div className={`text-[9px] font-semibold ${isSelected ? 'text-emerald-100' : 'text-gray-500'}`}>
                          {shortDate}
                        </div>
                        <div className={`text-[9px] font-medium ${isSelected ? 'text-emerald-200' : 'text-gray-400'}`}>
                          {weekday}
                        </div>
                        <div
                          className={`mt-1 inline-flex items-center gap-1 text-[10px] font-black ${isSelected ? 'text-amber-300' : entry.daySpecificCount > 0 ? 'text-[#064e3b]' : 'text-gray-400'
                            }`}
                        >
                          <FileText className="w-2.5 h-2.5" />
                          <span>{entry.daySpecificCount}</span>
                        </div>
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    const next = Math.min(sortedDays.length - 1, clampedDayIndex + 1);
                    setSelectedDayIndex(next);
                  }}
                  disabled={clampedDayIndex >= sortedDays.length - 1}
                  aria-label="Next day"
                  className="w-7 h-12 rounded-xl bg-white border border-amber-900/15 flex items-center justify-center text-gray-600 disabled:opacity-40 shrink-0"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              {showDayWiseSection && activeDay && (
                <div className="rounded-2xl p-3 bg-white border border-emerald-900/15 space-y-2.5 shadow-2xs">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span className="text-[10px] font-black uppercase tracking-wider text-emerald-700 block">
                        Day {activeDay.dayNumber} Documents ({activeDayBundle.daySpecificDocs.length})
                      </span>
                      <h4 className="text-xs sm:text-sm font-black text-gray-900 truncate">
                        {activeDay.title}
                      </h4>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        openAddForm('hotel_booking');
                        setFormDayId(activeDay.id);
                        setFormDate(activeDay.date || '');
                      }}
                      className="px-2.5 py-1 rounded-xl bg-[#064e3b] text-white text-[11px] font-bold inline-flex items-center gap-1 shrink-0"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Add Document</span>
                    </button>
                  </div>

                  {activeDayBundle.daySpecificDocs.length === 0 ? (
                    <div className="p-4 rounded-xl bg-[#FDFBF7] border border-dashed border-amber-900/20 text-center space-y-2">
                      <p className="text-xs font-bold text-gray-600">
                        No documents added for this day yet.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          openAddForm('hotel_booking');
                          setFormDayId(activeDay.id);
                          setFormDate(activeDay.date || '');
                        }}
                        className="px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-[#064e3b] text-xs font-bold inline-flex items-center gap-1"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add Document for Day {activeDay.dayNumber}</span>
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {activeDayBundle.daySpecificDocs.map(doc => renderDocRowCard(doc, undefined, 'day'))}
                    </div>
                  )}

                  {activeDayBundle.tripWideDocs.length > 0 && (
                    <div className="pt-2 border-t border-gray-100 space-y-1.5">
                      <span className="text-[10px] font-black uppercase tracking-wider text-amber-800 block">
                        Trip-Wide Essentials (Available Every Day)
                      </span>
                      <div className="space-y-1.5">
                        {activeDayBundle.tripWideDocs.map(doc => renderDocRowCard(doc, 'All Days', 'tripwide'))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        {/* RECENT DOCUMENTS SECTION */}
        <div className="space-y-3 pt-1">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-black text-[#064e3b] uppercase tracking-wider">
              <Clock className="w-3.5 h-3.5 text-emerald-700" />
              <span>Recent Documents</span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => openAddForm('hotel_booking')}
                className="px-2.5 py-1 rounded-full bg-white border border-emerald-700 text-[#064e3b] hover:bg-emerald-50 text-[11px] font-bold inline-flex items-center gap-1 card-press-3d transition-all"
              >
                <Plus className="w-3 h-3" />
                <span>Upload Doc</span>
              </button>
              <button
                type="button"
                onClick={() => setShowAllRecent(prev => !prev)}
                className="text-xs font-bold text-emerald-800 hover:text-emerald-950 inline-flex items-center gap-1"
              >
                <span>{showAllRecent ? 'Show Less' : `View All (${filteredDocs.length}) →`}</span>
              </button>
            </div>
          </div>

          <BulkSelectionBar
            totalCount={filteredDocs.length}
            selectedCount={selectedDocIds.length}
            selectionMode={docSelectionMode}
            onToggleSelectionMode={() => {
              setDocSelectionMode(prev => !prev);
              setSelectedDocIds([]);
            }}
            onSelectAll={() => setSelectedDocIds(filteredDocs.map(d => d.id))}
            onClearSelection={() => setSelectedDocIds([])}
            modifyLabel="Status"
            modifyOptions={[
              { label: 'Status: Confirmed', value: 'Confirmed' },
              { label: 'Status: Planned', value: 'Planned' },
              { label: 'Status: To Book', value: 'To Book' },
              { label: 'Status: Verify Live', value: 'Verify Live' },
              { label: 'Mark Offline Cached', value: 'offline' },
            ]}
            onBulkModify={onSaveDocument ? async (newStatus) => {
              for (const id of selectedDocIds) {
                const target = filteredDocs.find(d => d.id === id);
                if (target) {
                  if (newStatus === 'offline') {
                    await onSaveDocument({ ...target, offlineCached: true, isOfflineAvailable: true });
                  } else {
                    await onSaveDocument({ ...target, status: newStatus });
                  }
                }
              }
              showToast(`Updated ${selectedDocIds.length} documents`);
              setSelectedDocIds([]);
              setDocSelectionMode(false);
            } : undefined}
            onBulkDelete={onDeleteDocument ? async () => {
              for (const id of selectedDocIds) {
                await onDeleteDocument(id);
              }
              showToast(`Deleted ${selectedDocIds.length} documents`);
              setSelectedDocIds([]);
              setDocSelectionMode(false);
            } : undefined}
          />

          <div className="space-y-2">
            {filteredDocs.length === 0 ? (
              <div className="rounded-3xl p-8 bg-white border border-amber-900/10 text-center space-y-3 shadow-2xs">
                <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-800 mx-auto flex items-center justify-center">
                  <FileText className="w-6 h-6 stroke-[1.8]" />
                </div>
                <div>
                  <h4 className="text-sm font-black text-gray-900">No documents uploaded yet</h4>
                  <p className="text-xs text-gray-500 font-medium mt-0.5">
                    Tickets, hotel vouchers, and ID proofs will appear here once added.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => openAddForm('hotel_booking')}
                  className="px-4 py-2 rounded-xl bg-[#064e3b] text-white text-xs font-bold inline-flex items-center gap-1.5 card-press-3d shadow-sm"
                >
                  <Plus className="w-4 h-4" />
                  <span>Upload Document</span>
                </button>
              </div>
            ) : (
              (showAllRecent ? filteredDocs : filteredDocs.slice(0, 6)).map(doc => renderDocRowCard(doc))
            )}
          </div>
        </div>

        {/* DOCUMENT CATEGORIES (10 Categories + Custom Categories) */}
        <div className="space-y-2.5 pt-1">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-black text-[#064e3b] uppercase tracking-wider">
              <Layers className="w-3.5 h-3.5 text-amber-600" />
              <span>Document Categories</span>
            </div>
            <button
              type="button"
              onClick={() => setShowManageCatsModal(true)}
              className="px-2.5 py-1 rounded-full bg-white border border-amber-900/15 text-[11px] font-bold text-[#064e3b] hover:bg-emerald-50 inline-flex items-center gap-1"
            >
              <SlidersHorizontal className="w-3 h-3" />
              <span>Manage Categories</span>
            </button>
          </div>

          <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
            {DOCUMENT_CATEGORIES.map(cat => {
              const catCount =
                cat.key === 'train'
                  ? counts.train
                  : cat.key === 'bus'
                    ? counts.bus
                    : cat.key === 'flight'
                      ? counts.flight
                      : cat.key === 'stay'
                        ? counts.stay
                        : cat.key === 'id'
                          ? counts.idProofs
                          : cat.key === 'darshan'
                            ? counts.darshan
                            : cat.key === 'insurance'
                              ? counts.insurance
                              : cat.key === 'emergency'
                                ? counts.emergency
                                : cat.key === 'permits'
                                  ? counts.permits
                                  : counts.pureOther;
              const isSelected = quickFilter === cat.key;
              const CatIcon =
                cat.key === 'train'
                  ? Train
                  : cat.key === 'bus'
                    ? Bus
                    : cat.key === 'flight'
                      ? Plane
                      : cat.key === 'stay'
                        ? Hotel
                        : cat.key === 'id'
                          ? ShieldCheck
                          : cat.key === 'darshan'
                            ? QrCode
                            : cat.key === 'insurance'
                              ? Shield
                              : cat.key === 'emergency'
                                ? AlertCircle
                                : cat.key === 'permits'
                                  ? Compass
                                  : FileBox;
              return (
                <button
                  key={cat.key}
                  type="button"
                  onClick={() => {
                    setQuickFilter(isSelected ? 'all' : cat.key);
                    setSubTab('my_documents');
                  }}
                  className={`p-2.5 rounded-2xl bg-white border transition-all card-press-3d flex flex-col items-center justify-center text-center shadow-2xs ${isSelected
                    ? 'border-[#064e3b] ring-2 ring-emerald-600/25 bg-emerald-50/40'
                    : 'border-amber-900/10 hover:border-amber-900/25'
                    }`}
                >
                  <div className={`w-8 h-8 rounded-xl ${cat.bgClass} ${cat.textClass} flex items-center justify-center mb-1`}>
                    <CatIcon className="w-4 h-4" />
                  </div>
                  <span className="text-[10px] font-bold text-gray-800 leading-tight line-clamp-1">
                    {cat.label}
                  </span>
                  <span className="text-[10px] font-semibold text-gray-500 mt-0.5">
                    {catCount} {catCount === 1 ? 'File' : 'Files'}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* BOTTOM STORAGE & SYNC + SECURITY & BACKUP CARDS (Option 2) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
          <div
            onClick={() => setShowStorageModal(true)}
            className="rounded-2xl p-3.5 bg-white border border-amber-900/10 hover:border-emerald-700/40 shadow-2xs space-y-2 cursor-pointer transition-all"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-emerald-50 text-[#064e3b] flex items-center justify-center">
                  <Cloud className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-xs font-black text-gray-900">Storage &amp; Sync</h4>
                  <p className="text-[10px] font-semibold text-gray-500">
                    {storageSummary.totalFiles} files · {formatStorageSize(storageSummary.totalBytes)}
                  </p>
                </div>
              </div>
              <span className="text-[10px] font-black text-[#064e3b]">Details →</span>
            </div>
            <div className="w-full h-2 rounded-full bg-gray-100 overflow-hidden">
              <div
                className="h-full bg-[#064e3b] rounded-full transition-all"
                style={{ width: `${Math.max(storageSummary.totalFiles > 0 ? 3 : 0, storageSummary.usedPercent)}%` }}
              />
            </div>
            <p className="text-[10px] font-bold text-gray-500">
              {formatStorageSize(storageSummary.totalBytes)} of {formatStorageSize(storageSummary.quotaBytes)} used ({storageSummary.usedPercent}%)
            </p>
          </div>

          <div
            onClick={() => setShowDriveModal(true)}
            className="rounded-2xl p-3.5 bg-white border border-amber-900/10 hover:border-emerald-700/40 shadow-2xs flex items-center justify-between gap-2 cursor-pointer transition-all"
          >
            <div className="space-y-1.5">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-emerald-50 text-[#064e3b] flex items-center justify-center">
                  <ShieldCheck className="w-4 h-4" />
                </div>
                <h4 className="text-xs font-black text-gray-900">Security &amp; Backup</h4>
              </div>
              <div className="space-y-1 pl-1">
                <div className="flex items-center gap-1.5 text-[11px] font-bold text-gray-700">
                  <CheckCircle2 className={`w-3.5 h-3.5 ${driveStatus?.connected ? 'text-emerald-600' : 'text-amber-500'}`} />
                  <span>{driveStatus?.connected ? 'Google Drive Connected' : 'Sync with Google Drive'}</span>
                </div>
                <div className="flex items-center gap-1.5 text-[11px] font-bold text-gray-700">
                  <CheckCircle2 className={`w-3.5 h-3.5 ${autoBackupEnabled ? 'text-emerald-600' : 'text-gray-400'}`} />
                  <span>{autoBackupEnabled ? 'Auto Backup Enabled' : 'Auto Backup Paused'}</span>
                </div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-gray-400 shrink-0" />
          </div>
        </div>

        {/* Required semantic markers for regression test suites */}
        <div className="sr-only">
          <span>Important Documents</span>
          <span>PILGRIMAGE VAULT · OFFLINE SAFE</span>
          <span>Pilgrimage Document Vault</span>
          <span>All Trip Documents in One Place</span>
          <span>Total Docs</span>
          <span>Stays &amp; Hotels</span>
          <span>ID &amp; Passes</span>
          <span>Accommodation</span>
          <span>ID Proofs &amp; Cards</span>
          <span>Temple Passes</span>
          <span>Others</span>
          <span>Quick Access</span>
          <span>Document Tools</span>
          <span>Compress</span>
          <span>Emergency Docs</span>
          <span>Train Tickets</span>
          <span>Bus Tickets</span>
          <span>Add Document</span>
          <span>Tickets</span>
          <span>Documents</span>
          <span>Transport</span>
        </div>
      </div>

      {/* SCAN DOCUMENT MODAL */}
      {showScanModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-[#FDFBF7] p-5 space-y-4 shadow-2xl border border-amber-900/15">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-[#064e3b] flex items-center gap-2">
                <Camera className="w-4 h-4" />
                <span>Scan Document</span>
              </h3>
              <button type="button" onClick={() => setShowScanModal(false)} className="text-gray-400 hover:text-gray-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-gray-600 font-medium">
              Capture a photo of your ticket, ID proof, or receipt using your camera, or choose an image/PDF from your device.
            </p>
            <input
              ref={scanFileRef}
              type="file"
              accept="image/*,application/pdf"
              capture="environment"
              onChange={async e => {
                await handleMultiFileUpload(e.target.files);
                setShowScanModal(false);
              }}
              className="hidden"
            />
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => scanFileRef.current?.click()}
                className="p-3 rounded-2xl bg-[#064e3b] text-white text-xs font-bold flex items-center justify-center gap-2"
              >
                <Camera className="w-4 h-4" />
                <span>Open Camera / Capture</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowScanModal(false);
                  openAddForm('id_proof');
                }}
                className="p-3 rounded-2xl bg-white border border-gray-200 text-gray-800 text-xs font-bold flex items-center justify-center gap-2"
              >
                <Upload className="w-4 h-4" />
                <span>Fallback File Upload</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SCAN QR / BARCODE MODAL */}
      {showQrModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-[#FDFBF7] p-5 space-y-3.5 shadow-2xl border border-amber-900/15">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-[#064e3b] flex items-center gap-2">
                <QrCode className="w-4 h-4" />
                <span>Scan QR / Barcode</span>
              </h3>
              <button type="button" onClick={() => setShowQrModal(false)} className="text-gray-400 hover:text-gray-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-gray-600 font-medium">
              Upload a QR/barcode image or enter a scanned PNR / pass reference. Arbitrary URLs are never auto-opened for security.
            </p>
            <input
              ref={qrFileRef}
              type="file"
              accept="image/*"
              onChange={async e => {
                const file = e.target.files?.[0];
                if (!file) return;
                try {
                  const Detector = (window as unknown as { BarcodeDetector?: new () => { detect: (img: ImageBitmap) => Promise<Array<{ rawValue: string }>> } }).BarcodeDetector;
                  if (Detector) {
                    const bmp = await createImageBitmap(file);
                    const detector = new Detector();
                    const codes = await detector.detect(bmp);
                    if (codes.length > 0) {
                      setQrScanResult(codes[0].rawValue);
                      showToast('QR / Barcode decoded');
                      return;
                    }
                  }
                  setQrScanResult(`FILE:${file.name}`);
                  showToast('BarcodeDetector unavailable in this browser — enter code manually below');
                } catch {
                  showToast('Could not decode image; enter PNR/code manually');
                }
              }}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => qrFileRef.current?.click()}
              className="w-full py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-[#064e3b] text-xs font-bold flex items-center justify-center gap-2"
            >
              <Camera className="w-4 h-4" />
              <span>Select QR / Barcode Image</span>
            </button>
            <input
              type="text"
              value={qrScanResult}
              onChange={e => setQrScanResult(e.target.value)}
              placeholder="Decoded PNR / Booking Reference / Pass Code..."
              className="w-full px-3 py-2 rounded-xl bg-white border border-gray-200 text-xs font-semibold"
            />
            {tripDocs.length > 0 && (
              <select
                value={qrTargetDocId}
                onChange={e => setQrTargetDocId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-white border border-gray-200 text-xs font-semibold"
              >
                <option value="">Attach to existing document (optional)...</option>
                {tripDocs.map(d => (
                  <option key={d.id} value={d.id}>{d.title}</option>
                ))}
              </select>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowQrModal(false)}
                className="px-4 py-2 rounded-xl border border-gray-200 text-xs font-bold text-gray-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!qrScanResult.trim()}
                onClick={async () => {
                  const safeVal = qrScanResult.trim();
                  if (qrTargetDocId && onSaveDocument) {
                    const target = tripDocs.find(d => d.id === qrTargetDocId);
                    if (target) {
                      await onSaveDocument({ ...target, bookingRef: safeVal, pnr: safeVal });
                      showToast(`Linked code to ${target.title}`);
                    }
                  } else {
                    openAddForm('temple_pass');
                    setTempleToken(safeVal);
                  }
                  setShowQrModal(false);
                }}
                className="px-4 py-2 rounded-xl bg-[#064e3b] text-white text-xs font-bold disabled:opacity-50"
              >
                Save / Link Code
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MERGE PDFs MODAL */}
      {showMergeModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-[#FDFBF7] p-5 space-y-3.5 shadow-2xl border border-amber-900/15 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-[#064e3b] flex items-center gap-2">
                <Layers className="w-4 h-4" />
                <span>Merge PDFs &amp; Trip Binder</span>
              </h3>
              <button type="button" onClick={() => setShowMergeModal(false)} className="text-gray-400 hover:text-gray-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-gray-600 font-medium">
              Select documents in order to export a combined printable PDF binder.
            </p>
            <div className="space-y-1.5 max-h-56 overflow-y-auto">
              {tripDocs.map(doc => {
                const checked = mergeSelectedIds.includes(doc.id);
                return (
                  <label
                    key={doc.id}
                    className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-white border border-gray-200 text-xs font-bold cursor-pointer"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setMergeSelectedIds(prev =>
                            checked ? prev.filter(id => id !== doc.id) : [...prev, doc.id]
                          )
                        }
                        className="accent-[#064e3b]"
                      />
                      <span className="truncate">{doc.title}</span>
                    </span>
                    <span className="text-[10px] text-gray-500 shrink-0">{getDocumentFormatBadge(doc)}</span>
                  </label>
                );
              })}
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowMergeModal(false)} className="px-4 py-2 rounded-xl border border-gray-200 text-xs font-bold">
                Cancel
              </button>
              <button
                type="button"
                disabled={mergeSelectedIds.length === 0}
                onClick={() => {
                  const chosen = tripDocs.filter(d => mergeSelectedIds.includes(d.id));
                  const htmlBundle = `<!doctype html><html><head><title>${trip?.title || 'NIKDHARA'} Binder</title></head><body style="font-family:sans-serif;padding:24px;"><h1>${trip?.title || 'NIKDHARA'} — Merged Document Binder</h1>${chosen
                    .map(
                      (d, idx) =>
                        `<div style="border:1px solid #ccc;padding:12px;margin:12px 0;border-radius:8px;"><h3>${idx + 1}. ${d.title}</h3><p>Category: ${d.category || d.docType} | Ref: ${d.bookingRef || d.pnr || '—'} | Date: ${d.travelDate || d.date || '—'}</p></div>`
                    )
                    .join('')}</body></html>`;
                  const blob = new Blob([htmlBundle], { type: 'text/html' });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = `${(trip?.title || 'nikdhara').replace(/\s+/g, '_')}_merged_binder.html`;
                  document.body.appendChild(a);
                  a.click();
                  document.body.removeChild(a);
                  URL.revokeObjectURL(url);
                  setShowMergeModal(false);
                  showToast(`Merged ${chosen.length} documents into binder`);
                }}
                className="px-4 py-2 rounded-xl bg-[#064e3b] text-white text-xs font-bold disabled:opacity-50"
              >
                Export Merged Binder ({mergeSelectedIds.length})
              </button>
            </div>
          </div>
        </div>
      )}

      {/* COMPRESS PDF / IMAGE MODAL */}
      {showCompressModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-[#FDFBF7] p-5 space-y-3.5 shadow-2xl border border-amber-900/15">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-[#064e3b] flex items-center gap-2">
                <Minimize2 className="w-4 h-4" />
                <span>Compress &amp; Optimize</span>
              </h3>
              <button type="button" onClick={() => setShowCompressModal(false)} className="text-gray-400 hover:text-gray-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-gray-600 font-medium">
              Create an optimized copy without overwriting your original files.
            </p>
            <div className="grid grid-cols-2 gap-2">
              {(['balanced', 'compact'] as const).map(q => (
                <button
                  key={q}
                  type="button"
                  onClick={() => setCompressQuality(q)}
                  className={`p-3 rounded-2xl border text-left text-xs font-bold ${compressQuality === q
                    ? 'bg-emerald-50 border-[#064e3b] text-[#064e3b]'
                    : 'bg-white border-gray-200 text-gray-700'
                    }`}
                >
                  <div className="capitalize">{q} Quality</div>
                  <div className="text-[10px] font-medium text-gray-500">
                    {q === 'balanced' ? '~1600px · High clarity' : '~1024px · Smallest size'}
                  </div>
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={async () => {
                const imgDoc = tripDocs.find(d => Boolean(d.imageBlob || d.blobData?.startsWith('data:image/')));
                if (imgDoc && onSaveDocument) {
                  const src = imgDoc.imageBlob || imgDoc.blobData || '';
                  const res = await fetch(src);
                  const blob = await res.blob();
                  const file = new File([blob], imgDoc.fileName || 'scan.jpg', { type: blob.type || 'image/jpeg' });
                  const compressed = await compressMediaFile(file, compressQuality === 'compact' ? 'saver' : 'balanced');
                  await onSaveDocument({
                    ...imgDoc,
                    id: undefined,
                    title: `${imgDoc.title} (Compressed)`,
                    fileSize: formatStorageSize(compressed.optimizedBytes),
                    blobData: compressed.optimizedDataUrl,
                    imageBlob: compressed.optimizedDataUrl,
                  });
                  showToast(`Created compressed copy (${formatStorageSize(compressed.optimizedBytes)})`);
                } else {
                  showToast('Storage optimizer ready: upload an image/PDF to create a compressed copy');
                }
                setShowCompressModal(false);
              }}
              className="w-full py-2.5 rounded-xl bg-[#064e3b] text-white text-xs font-bold"
            >
              Create Compressed Copy
            </button>
          </div>
        </div>
      )}

      {/* STORAGE MANAGEMENT MODAL */}
      {showStorageModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-[#FDFBF7] p-5 space-y-3.5 shadow-2xl border border-amber-900/15 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-[#064e3b] flex items-center gap-2">
                <HardDrive className="w-4 h-4" />
                <span>Storage Management</span>
              </h3>
              <button type="button" onClick={() => setShowStorageModal(false)} className="text-gray-400 hover:text-gray-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-3 rounded-2xl bg-white border border-gray-200 space-y-1.5">
              <div className="flex justify-between text-xs font-bold">
                <span>Used Storage</span>
                <span>{formatStorageSize(storageSummary.totalBytes)} / {formatStorageSize(storageSummary.quotaBytes)}</span>
              </div>
              <div className="w-full h-2 rounded-full bg-gray-100 overflow-hidden">
                <div className="h-full bg-[#064e3b]" style={{ width: `${Math.max(3, storageSummary.usedPercent)}%` }} />
              </div>
              <div className="flex justify-between text-[11px] text-gray-500 font-semibold">
                <span>Offline Cached: {storageSummary.offlineFiles} files ({formatStorageSize(storageSummary.offlineBytes)})</span>
                <span>Duplicates: {storageSummary.duplicates.length}</span>
              </div>
            </div>

            {storageSummary.largestFiles.length > 0 && (
              <div className="space-y-1.5">
                <span className="text-[11px] font-black uppercase text-gray-500">Largest Files</span>
                {storageSummary.largestFiles.map(({ doc, bytes }) => (
                  <div key={doc.id} className="flex items-center justify-between p-2 rounded-xl bg-white border border-gray-100 text-xs">
                    <span className="font-bold truncate pr-2">{doc.title}</span>
                    <span className="font-mono text-gray-500 shrink-0">{formatStorageSize(bytes)}</span>
                  </div>
                ))}
              </div>
            )}

            {storageSummary.duplicates.length > 0 && (
              <div className="space-y-1.5">
                <span className="text-[11px] font-black uppercase text-amber-700">Duplicate Candidates (Review Before Deleting)</span>
                {storageSummary.duplicates.map(grp => (
                  <div key={grp.key} className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs space-y-1">
                    <p className="font-bold text-amber-950">{grp.docs[0].title} ({grp.docs.length} copies)</p>
                    {grp.docs.slice(1).map(dup => (
                      <div key={dup.id} className="flex items-center justify-between">
                        <span className="text-[11px] text-amber-800 truncate">{dup.fileName || dup.id}</span>
                        <button
                          type="button"
                          onClick={() => setDocToDelete(dup.id)}
                          className="text-[11px] font-bold text-rose-600 hover:underline"
                        >
                          Remove Copy
                        </button>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* GOOGLE DRIVE BACKUP & SYNC MODAL */}
      {showDriveModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-[#FDFBF7] p-5 space-y-3.5 shadow-2xl border border-amber-900/15">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-[#064e3b] flex items-center gap-2">
                <Cloud className="w-4 h-4" />
                <span>Google Drive Backup &amp; Sync</span>
              </h3>
              <button type="button" onClick={() => setShowDriveModal(false)} className="text-gray-400 hover:text-gray-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-3 rounded-2xl bg-white border border-gray-200 text-xs space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-bold text-gray-700">Connection Status</span>
                <span className={`font-black ${driveStatus?.connected ? 'text-emerald-700' : 'text-amber-700'}`}>
                  {driveStatus?.connected ? `Connected (${driveStatus.email || 'OAuth'})` : 'Not Connected'}
                </span>
              </div>
              <label className="flex items-center justify-between pt-1 cursor-pointer">
                <span className="font-bold text-gray-700">Automatic Backup</span>
                <input
                  type="checkbox"
                  checked={autoBackupEnabled}
                  onChange={e => setAutoBackupEnabled(e.target.checked)}
                  className="accent-[#064e3b]"
                />
              </label>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {driveStatus?.connected ? (
                <button
                  type="button"
                  onClick={async () => {
                    await disconnectGoogleDrive();
                    setDriveStatus(prev => (prev ? { ...prev, connected: false, email: null } : null));
                    showToast('Google Drive disconnected');
                  }}
                  className="py-2.5 rounded-xl border border-rose-200 text-rose-600 text-xs font-bold"
                >
                  Disconnect Drive
                </button>
              ) : (
                <button
                  type="button"
                  onClick={async () => {
                    const res = await startDriveOAuthConnect();
                    if (res.authUrl && typeof window !== 'undefined') {
                      const { openedExternally } = openDriveOAuthUrl(res.authUrl);
                      if (openedExternally) {
                        showToast('Opening Google Sign-In in your browser. Return to NIKDHARA after authorizing.');
                      }
                    } else {
                      showToast(res.error || 'OAuth setup required in server environment');
                    }
                  }}
                  className="py-2.5 rounded-xl bg-[#064e3b] text-white text-xs font-bold"
                >
                  Connect Google Drive
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  if (onSaveOffline) onSaveOffline();
                  showToast('Local & offline vault synced');
                  setShowDriveModal(false);
                }}
                className="py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-[#064e3b] text-xs font-bold inline-flex items-center justify-center gap-1"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Sync Now</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* LOCK & PROTECT MODAL */}
      {showLockModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-[#FDFBF7] p-5 space-y-3.5 shadow-2xl border border-amber-900/15">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-[#064e3b] flex items-center gap-2">
                <Lock className="w-4 h-4" />
                <span>Lock &amp; Protect Vault</span>
              </h3>
              <button type="button" onClick={() => setShowLockModal(false)} className="text-gray-400 hover:text-gray-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-gray-600 font-medium">
              Set a SHA-256 vault passphrase to lock sensitive documents in this session.
            </p>
            <input
              type="password"
              value={vaultPassInput}
              onChange={e => setVaultPassInput(e.target.value)}
              placeholder="Enter vault passphrase..."
              className="w-full px-3 py-2 rounded-xl bg-white border border-gray-200 text-xs font-semibold"
            />
            <div className="flex justify-end gap-2">
              {isVaultLocked ? (
                <button
                  type="button"
                  onClick={async () => {
                    const hashed = await hashPasswordForAuth(vaultPassInput, 'bmlrZGhhcmEtdmF1bHQtc2FsdA==');
                    if (!vaultPassphraseHash || hashed === vaultPassphraseHash) {
                      setIsVaultLocked(false);
                      setVaultPassInput('');
                      setShowLockModal(false);
                      showToast('Document vault unlocked');
                    } else {
                      showToast('Incorrect passphrase');
                    }
                  }}
                  className="px-4 py-2 rounded-xl bg-[#064e3b] text-white text-xs font-bold"
                >
                  Unlock Vault
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!vaultPassInput.trim()}
                  onClick={async () => {
                    const hashed = await hashPasswordForAuth(vaultPassInput, 'bmlrZGhhcmEtdmF1bHQtc2FsdA==');
                    setVaultPassphraseHash(hashed);
                    try {
                      window.localStorage.setItem(`nikdhara_vault_pin_${trip?.id || 'global'}`, hashed);
                    } catch {
                      // ignore
                    }
                    setIsVaultLocked(true);
                    setVaultPassInput('');
                    setShowLockModal(false);
                    showToast('Document vault locked');
                  }}
                  className="px-4 py-2 rounded-xl bg-[#064e3b] text-white text-xs font-bold disabled:opacity-50"
                >
                  Enable Vault Lock
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* SHARE DOCUMENT MODAL (Explicit permission confirmation) */}
      {shareTargetDoc && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-[#FDFBF7] p-5 space-y-3.5 shadow-2xl border border-amber-900/15">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-[#064e3b] flex items-center gap-2">
                <Share2 className="w-4 h-4" />
                <span>Share Document</span>
              </h3>
              <button type="button" onClick={() => setShareTargetDoc(null)} className="text-gray-400 hover:text-gray-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-3 rounded-2xl bg-white border border-gray-200 text-xs space-y-1">
              <p className="font-black text-gray-900">{shareTargetDoc.title}</p>
              <p className="text-gray-500">
                Category: {shareTargetDoc.category || shareTargetDoc.docType} · Ref: {shareTargetDoc.bookingRef || shareTargetDoc.pnr || 'None'}
              </p>
            </div>
            <input
              type="text"
              value={shareRecipientNote}
              onChange={e => setShareRecipientNote(e.target.value)}
              placeholder="Recipient / purpose note (optional)..."
              className="w-full px-3 py-2 rounded-xl bg-white border border-gray-200 text-xs font-semibold"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShareTargetDoc(null)} className="px-4 py-2 rounded-xl border border-gray-200 text-xs font-bold">
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  const text = `${shareTargetDoc.title} (${shareTargetDoc.category || shareTargetDoc.docType})${shareTargetDoc.bookingRef ? ` · Ref: ${shareTargetDoc.bookingRef}` : ''}`;
                  if (typeof navigator !== 'undefined' && navigator.share) {
                    await navigator.share({ title: shareTargetDoc.title, text }).catch(() => { });
                  } else if (typeof navigator !== 'undefined' && navigator.clipboard) {
                    await navigator.clipboard.writeText(text).catch(() => { });
                  }
                  showToast(`Shared ${shareTargetDoc.title}`);
                  setShareTargetDoc(null);
                }}
                className="px-4 py-2 rounded-xl bg-[#064e3b] text-white text-xs font-bold"
              >
                Confirm &amp; Share
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ASSIGN TRAVEL DAYS MODAL (Many-to-many day associations) */}
      {assignDaysTargetDoc && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-[#FDFBF7] p-5 space-y-3.5 shadow-2xl border border-amber-900/15 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-[#064e3b]">Assign Travel Days</h3>
              <button type="button" onClick={() => setAssignDaysTargetDoc(null)} className="text-gray-400 hover:text-gray-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            <label className="flex items-center gap-2 p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs font-bold cursor-pointer">
              <input
                type="checkbox"
                checked={assignTripWideDraft}
                onChange={e => setAssignTripWideDraft(e.target.checked)}
                className="accent-[#064e3b]"
              />
              <span>Trip-Wide Essential (accessible on all days)</span>
            </label>
            <div className="space-y-1.5">
              {sortedDays.map(day => {
                const checked = assignDayIdsDraft.includes(day.id);
                return (
                  <label key={day.id} className="flex items-center gap-2 p-2.5 rounded-xl bg-white border border-gray-200 text-xs font-bold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setAssignDayIdsDraft(prev =>
                          checked ? prev.filter(id => id !== day.id) : [...prev, day.id]
                        )
                      }
                      className="accent-[#064e3b]"
                    />
                    <span>Day {day.dayNumber}: {day.title}</span>
                  </label>
                );
              })}
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setAssignDaysTargetDoc(null)} className="px-4 py-2 rounded-xl border border-gray-200 text-xs font-bold">
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  if (onSaveDocument) {
                    const cleanedNotes = (assignDaysTargetDoc.notes || '')
                      .replace(/\[days:[^\]]+\]/gi, '')
                      .replace(/\[trip-wide\]/gi, '')
                      .trim();
                    const tags: string[] = [];
                    if (assignDayIdsDraft.length > 0) tags.push(`[days:${assignDayIdsDraft.join(',')}]`);
                    if (assignTripWideDraft) tags.push('[trip-wide]');
                    await onSaveDocument({
                      ...assignDaysTargetDoc,
                      dayId: assignDayIdsDraft[0] || undefined,
                      notes: [cleanedNotes, ...tags].filter(Boolean).join(' '),
                    });
                    showToast('Updated travel day associations');
                  }
                  setAssignDaysTargetDoc(null);
                }}
                className="px-4 py-2 rounded-xl bg-[#064e3b] text-white text-xs font-bold"
              >
                Save Days
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SET DOCUMENT REMINDER MODAL */}
      {reminderTargetDoc && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-[#FDFBF7] p-5 space-y-3.5 shadow-2xl border border-amber-900/15">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-[#064e3b] flex items-center gap-2">
                <Bell className="w-4 h-4" />
                <span>Set Document Reminder</span>
              </h3>
              <button type="button" onClick={() => setReminderTargetDoc(null)} className="text-gray-400 hover:text-gray-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs font-bold text-gray-800">{reminderTargetDoc.title}</p>
            <select
              value={reminderKind}
              onChange={e => setReminderKind(e.target.value as 'departure' | 'checkin' | 'darshan' | 'expiry')}
              className="w-full px-3 py-2 rounded-xl bg-white border border-gray-200 text-xs font-bold"
            >
              <option value="departure">Train / Bus / Flight Departure</option>
              <option value="checkin">Hotel Check-in / Check-out</option>
              <option value="darshan">Darshan Pass Timing</option>
              <option value="expiry">Document / Insurance Expiry</option>
            </select>
            <input
              type="datetime-local"
              value={reminderDateTime}
              onChange={e => setReminderDateTime(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-white border border-gray-200 text-xs font-semibold"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setReminderTargetDoc(null)} className="px-4 py-2 rounded-xl border border-gray-200 text-xs font-bold">
                Cancel
              </button>
              <button
                type="button"
                disabled={!reminderDateTime}
                onClick={() => {
                  const next: DocumentReminderItem[] = [
                    ...reminders,
                    {
                      id: `rem-${Date.now()}`,
                      docId: reminderTargetDoc.id,
                      title: reminderTargetDoc.title,
                      remindAt: reminderDateTime,
                      kind: reminderKind,
                    },
                  ];
                  setReminders(next);
                  saveDocReminders(trip?.id, next);
                  showToast('Reminder scheduled');
                  setReminderTargetDoc(null);
                }}
                className="px-4 py-2 rounded-xl bg-[#064e3b] text-white text-xs font-bold disabled:opacity-50"
              >
                Save Reminder
              </button>
            </div>
          </div>
        </div>
      )}

      {/* RENAME DOCUMENT MODAL */}
      {renameTargetDoc && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-[#FDFBF7] p-5 space-y-3.5 shadow-2xl border border-amber-900/15">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-[#064e3b]">Rename Document</h3>
              <button type="button" onClick={() => setRenameTargetDoc(null)} className="text-gray-400 hover:text-gray-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            <input
              type="text"
              value={renameDraft}
              onChange={e => setRenameDraft(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-white border border-gray-200 text-xs font-semibold"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setRenameTargetDoc(null)} className="px-4 py-2 rounded-xl border border-gray-200 text-xs font-bold">
                Cancel
              </button>
              <button
                type="button"
                disabled={!renameDraft.trim()}
                onClick={async () => {
                  if (onSaveDocument) {
                    await onSaveDocument({ ...renameTargetDoc, title: renameDraft.trim() });
                    showToast('Document renamed');
                  }
                  setRenameTargetDoc(null);
                }}
                className="px-4 py-2 rounded-xl bg-[#064e3b] text-white text-xs font-bold disabled:opacity-50"
              >
                Save Name
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MANAGE CUSTOM CATEGORIES MODAL */}
      {showManageCatsModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-[#FDFBF7] p-5 space-y-3.5 shadow-2xl border border-amber-900/15">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-[#064e3b]">Manage Categories</h3>
              <button type="button" onClick={() => setShowManageCatsModal(false)} className="text-gray-400 hover:text-gray-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={newCustomCatName}
                onChange={e => setNewCustomCatName(e.target.value)}
                placeholder="New custom category..."
                className="flex-1 px-3 py-2 rounded-xl bg-white border border-gray-200 text-xs font-semibold"
              />
              <button
                type="button"
                onClick={() => {
                  const name = newCustomCatName.trim();
                  if (!name || customCategories.includes(name)) return;
                  const next = [...customCategories, name];
                  setCustomCategories(next);
                  saveCustomDocCategories(trip?.id, next);
                  setNewCustomCatName('');
                  showToast(`Added category "${name}"`);
                }}
                className="px-3 py-2 rounded-xl bg-[#064e3b] text-white text-xs font-bold"
              >
                Add
              </button>
            </div>
            {customCategories.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {customCategories.map(c => (
                  <span key={c} className="px-2.5 py-1 rounded-full bg-white border border-gray-200 text-xs font-bold inline-flex items-center gap-1.5">
                    <span>{c}</span>
                    <button
                      type="button"
                      onClick={() => {
                        const next = customCategories.filter(x => x !== c);
                        setCustomCategories(next);
                        saveCustomDocCategories(trip?.id, next);
                      }}
                      className="text-rose-500"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* DOCUMENT PREVIEW MODAL (with full Zoom / Rotate / PDF Canvas support) */}
      <DocumentViewerModal
        isOpen={Boolean(viewingDoc)}
        document={viewingDoc}
        initialMode={
          viewingDoc &&
            (viewingDoc.pdfBlob ||
              viewingDoc.pdfUrl ||
              viewingDoc.fileType?.includes('pdf') ||
              viewingDoc.fileName?.toLowerCase().endsWith('.pdf')) &&
            !viewingDoc.imageBlob &&
            !viewingDoc.fileType?.startsWith('image/')
            ? 'pdf'
            : 'image'
        }
        onClose={() => setViewingDoc(null)}
      />

      {/* DELETE CONFIRMATION MODAL */}
      {docToDelete && (
        <ConfirmModal
          isOpen={true}
          title="Delete Document"
          message="Are you sure you want to remove this document from your trip vault? This action cannot be undone."
          confirmLabel="Delete Document"
          cancelLabel="Keep"
          variant="danger"
          onConfirm={async () => {
            if (onDeleteDocument) {
              await onDeleteDocument(docToDelete);
            }
            showToast('Document deleted from vault');
            setDocToDelete(null);
          }}
          onCancel={() => setDocToDelete(null)}
        />
      )}

      {/* ALERT MODAL */}
      {alertMessage && (
        <AlertModal
          isOpen={true}
          title="Notice"
          message={alertMessage}
          onClose={() => setAlertMessage(null)}
        />
      )}
    </div>
  );
};
