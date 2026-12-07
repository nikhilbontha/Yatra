'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  Check,
  CheckSquare,
  CloudSun,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Landmark,
  Lock,
  PhoneCall,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { db } from '@/lib/db';
import type { BookingDocument, DocumentType } from '@/types/trip';
import { generateUUID } from '@/lib/uuid';
import { getPilgrimageDestinations } from '@/lib/destination-classification';
import { getEffectiveDestinationImageUrl } from '@/lib/destination-image-engine';
import { VERIFIED_TEMPLE_DATABASE } from '@/lib/temple-knowledge';
import { SafetySosView } from './V2EcosystemViews';
import { ConfirmModal } from '@/components/modals/ConfirmModal';
import {
  generateSmartPackingSuggestions,
  loadPackingChecklists,
  loadSavedResourceLibrary,
  savePackingChecklists,
  toggleSavedResource,
  VERIFIED_BOOKING_PORTALS,
  VERIFIED_EMERGENCY_HELPLINES,
  type BookingPortalCategory,
  type PackingCategory,
  type PackingChecklist,
  type SavedResourceItem,
} from '@/lib/travel-resources-data';

/* ============================================================================
   1. VERIFIED TRAVEL BOOKING HUB SECTION
   ============================================================================ */
const BOOKING_CATEGORIES: ('All' | BookingPortalCategory)[] = [
  'All',
  'Trains',
  'Buses',
  'Flights',
  'Accommodation',
  'Local Transport',
  'Tourism & Activities',
  'Temple Booking',
];

export const BookingHubSection: React.FC<{
  savedIds: Set<string>;
  onToggleSave: (item: Omit<SavedResourceItem, 'savedAt'>) => void;
}> = ({ savedIds, onToggleSave }) => {
  const [search, setSearch] = useState('');
  const [cat, setCat] = useState<'All' | BookingPortalCategory>('All');
  const [recentIds, setRecentIds] = useState<string[]>([]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return VERIFIED_BOOKING_PORTALS.filter((p) => {
      if (cat !== 'All' && p.category !== cat) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        (p.regionTag || '').toLowerCase().includes(q)
      );
    });
  }, [search, cat]);

  return (
    <div className="space-y-3">
      <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200 text-[11px] font-semibold text-amber-950">
        External Booking Notice: Bookings are completed directly on the official provider&apos;s website. NIKDHARA never marks an external booking as confirmed until you import or upload your ticket.
      </div>

      <div className="relative">
        <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search IRCTC, redBus, TTD Tirupati, IndiGo, ASI..."
          className="w-full pl-9 pr-3 py-2 rounded-2xl border border-[#E6D9C2] bg-white text-xs text-[#0B3528]"
        />
      </div>

      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
        {BOOKING_CATEGORIES.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => setCat(c)}
            className={`px-3 py-1 rounded-full text-[11px] font-bold whitespace-nowrap cursor-pointer ${
              cat === c ? 'bg-[#0B3528] text-white' : 'bg-white border border-[#E6D9C2] text-[#0B3528]'
            }`}
          >
            {c}
          </button>
        ))}
      </div>

      {recentIds.length > 0 && (
        <div className="text-[11px] text-[#0F5B44] font-bold">
          Recently opened:{' '}
          {recentIds
            .map((id) => VERIFIED_BOOKING_PORTALS.find((p) => p.id === id)?.shortLabel)
            .filter(Boolean)
            .join(' · ')}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {filtered.map((p) => {
          const isSaved = savedIds.has(`portal:${p.id}`);
          return (
            <div
              key={p.id}
              className="p-3.5 rounded-2xl bg-white border border-[#E6D9C2] flex flex-col justify-between gap-2.5 shadow-2xs"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="text-[10px] font-black uppercase text-[#0F5B44]">
                      {p.category} {p.isOfficialGovOrTrust ? '• Official' : ''}
                    </span>
                    <h4 className="text-xs font-black text-[#0B3528] mt-0.5">{p.name}</h4>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onToggleSave({
                        id: `portal:${p.id}`,
                        kind: 'portal',
                        title: p.name,
                        subtitle: p.category,
                        url: p.url,
                      })
                    }
                    aria-label={`Save ${p.name}`}
                    className={`p-1.5 rounded-lg border cursor-pointer ${
                      isSaved
                        ? 'bg-amber-500 text-white border-amber-500'
                        : 'bg-[#FAF6ED] text-gray-500 border-[#E6D9C2]'
                    }`}
                  >
                    <Bookmark className="w-3.5 h-3.5" />
                  </button>
                </div>
                <p className="text-[11px] text-[#4A5A52] mt-1">{p.description}</p>
              </div>

              <div className="flex items-center justify-between pt-1 border-t border-[#FAF6ED]">
                <span className="text-[9.5px] text-gray-400">Verified {p.lastVerified}</span>
                <a
                  href={p.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setRecentIds((prev) => [p.id, ...prev.filter((x) => x !== p.id)].slice(0, 4))}
                  className="px-3 py-1 rounded-full bg-[#0B3528] hover:bg-[#0F5B44] text-white text-[11px] font-bold inline-flex items-center gap-1"
                >
                  <span>Open Portal</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

/* ============================================================================
   2. SMART PACKING GUIDANCE SECTION
   ============================================================================ */
const PACKING_CATEGORIES: PackingCategory[] = [
  'General Travel',
  'Solo Travel',
  'Family Travel',
  'Pilgrimage',
  'Temple Visits',
  'Trekking & Adventure',
  'Road Trips',
  'Beach Trips',
  'Winter Travel',
  'International Travel',
  'Business Travel',
];

export const PackingGuidanceSection: React.FC<{ activeTripId?: string }> = ({ activeTripId }) => {
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [checklists, setChecklists] = useState<PackingChecklist[]>(() => {
    const existing = loadPackingChecklists();
    if (existing.length > 0) return existing;
    const starter: PackingChecklist = {
      id: 'pack-default',
      title: 'Pilgrimage & Yatra Essentials',
      category: 'Pilgrimage',
      tripId: activeTripId,
      items: generateSmartPackingSuggestions('Pilgrimage', 5),
      updatedAt: new Date().toISOString(),
    };
    savePackingChecklists([starter]);
    return [starter];
  });
  const [activeListId, setActiveListId] = useState<string>(checklists[0]?.id || 'pack-default');
  const [newItemName, setNewItemName] = useState('');
  const [newItemQty, setNewItemQty] = useState(1);
  const [newCatToCreate, setNewCatToCreate] = useState<PackingCategory>('General Travel');

  const activeList = checklists.find((c) => c.id === activeListId) || checklists[0];

  const persist = (next: PackingChecklist[]) => {
    setChecklists(next);
    savePackingChecklists(next);
  };

  const updateActiveList = (updater: (l: PackingChecklist) => PackingChecklist) => {
    if (!activeList) return;
    persist(
      checklists.map((c) =>
        c.id === activeList.id ? { ...updater(c), updatedAt: new Date().toISOString() } : c
      )
    );
  };

  const packedCount = activeList ? activeList.items.filter((i) => i.packed).length : 0;
  const totalCount = activeList ? activeList.items.length : 0;
  const pct = totalCount > 0 ? Math.round((packedCount / totalCount) * 100) : 0;

  const createChecklistFromCategory = () => {
    const created: PackingChecklist = {
      id: `pack-${Date.now()}`,
      title: `${newCatToCreate} Checklist`,
      category: newCatToCreate,
      tripId: activeTripId,
      items: generateSmartPackingSuggestions(newCatToCreate, 4),
      updatedAt: new Date().toISOString(),
    };
    const next = [created, ...checklists];
    persist(next);
    setActiveListId(created.id);
  };

  const handleExportChecklist = () => {
    if (!activeList || typeof window === 'undefined') return;
    const lines = [
      `${activeList.title} (${activeList.category})`,
      ...activeList.items.map((i) => `[${i.packed ? 'x' : ' '}] ${i.name} (x${i.quantity}) [${i.priority}]`),
    ].join('\n');
    const blob = new Blob([lines], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeList.title.toLowerCase().replace(/\s+/g, '-')}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-3">
      {/* Switch / Create Checklist */}
      <div className="p-3 rounded-2xl bg-white border border-[#E6D9C2] space-y-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={activeList?.id || ''}
            onChange={(e) => setActiveListId(e.target.value)}
            className="flex-1 px-3 py-1.5 rounded-xl border border-[#E6D9C2] bg-[#FAF6ED] text-xs font-bold text-[#0B3528]"
          >
            {checklists.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title} ({c.items.filter((i) => i.packed).length}/{c.items.length})
              </option>
            ))}
          </select>
          <select
            value={newCatToCreate}
            onChange={(e) => setNewCatToCreate(e.target.value as PackingCategory)}
            className="px-2.5 py-1.5 rounded-xl border border-[#E6D9C2] bg-white text-xs text-[#0B3528]"
          >
            {PACKING_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={createChecklistFromCategory}
            className="px-3 py-1.5 rounded-xl bg-[#0B3528] text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>New Smart List</span>
          </button>
        </div>

        {/* Progress Bar */}
        {activeList && (
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="font-black text-[#0B3528]">
                {packedCount} of {totalCount} Packed ({totalCount - packedCount} remaining)
              </span>
              <span className="font-black text-[#0F5B44]">{pct}%</span>
            </div>
            <div className="w-full h-2 rounded-full bg-[#FAF6ED] overflow-hidden border border-[#E6D9C2]">
              <div className="h-full bg-[#0F5B44] transition-all" style={{ width: `${pct}%` }} />
            </div>
          </div>
        )}
      </div>

      {/* Add Item + Actions */}
      {activeList && (
        <>
          <div className="flex gap-1.5">
            <input
              type="text"
              value={newItemName}
              onChange={(e) => setNewItemName(e.target.value)}
              placeholder="Add custom packing item..."
              className="flex-1 px-3 py-2 rounded-xl border border-[#E6D9C2] bg-white text-xs"
            />
            <input
              type="number"
              min={1}
              value={newItemQty}
              onChange={(e) => setNewItemQty(Math.max(1, Number(e.target.value) || 1))}
              className="w-14 px-2 py-2 rounded-xl border border-[#E6D9C2] bg-white text-xs text-center font-bold"
            />
            <button
              type="button"
              onClick={() => {
                if (!newItemName.trim()) return;
                updateActiveList((l) => ({
                  ...l,
                  items: [
                    {
                      id: `pack-${Date.now()}`,
                      name: newItemName.trim(),
                      group: 'Custom',
                      quantity: newItemQty,
                      priority: 'Recommended',
                      packed: false,
                    },
                    ...l.items,
                  ],
                }));
                setNewItemName('');
                setNewItemQty(1);
              }}
              className="px-3.5 py-2 rounded-xl bg-[#0B3528] text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add</span>
            </button>
          </div>

          <div className="space-y-1.5">
            {activeList.items.map((item) => (
              <div
                key={item.id}
                className={`p-2.5 rounded-2xl border flex items-center justify-between gap-2 text-xs ${
                  item.packed ? 'bg-[#DDF3E4]/50 border-emerald-200' : 'bg-white border-[#E6D9C2]'
                }`}
              >
                <button
                  type="button"
                  onClick={() =>
                    updateActiveList((l) => ({
                      ...l,
                      items: l.items.map((x) => (x.id === item.id ? { ...x, packed: !x.packed } : x)),
                    }))
                  }
                  className="flex items-center gap-2.5 text-left flex-1 min-w-0 cursor-pointer"
                >
                  <span
                    className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                      item.packed
                        ? 'bg-[#0F5B44] border-[#0F5B44] text-white'
                        : 'bg-[#FAF6ED] border-[#E6D9C2]'
                    }`}
                  >
                    {item.packed && <Check className="w-3.5 h-3.5" />}
                  </span>
                  <div className="min-w-0">
                    <p className={`font-bold truncate ${item.packed ? 'line-through text-gray-500' : 'text-[#0B3528]'}`}>
                      {item.name}
                    </p>
                    <p className="text-[10px] text-gray-500">
                      {item.group} • Qty: {item.quantity} • {item.priority}
                    </p>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    updateActiveList((l) => ({
                      ...l,
                      items: l.items.filter((x) => x.id !== item.id),
                    }))
                  }
                  aria-label="Delete item"
                  className="p-1 text-rose-500 hover:bg-rose-50 rounded-lg cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              onClick={() => setShowResetConfirm(true)}
              className="px-3 py-1.5 rounded-xl bg-white border border-[#E6D9C2] text-[11px] font-bold text-[#0B3528] flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset Packed</span>
            </button>
            <button
              type="button"
              onClick={handleExportChecklist}
              className="px-3 py-1.5 rounded-xl bg-white border border-[#E6D9C2] text-[11px] font-bold text-[#0B3528] flex items-center gap-1 cursor-pointer"
            >
              <Download className="w-3 h-3" />
              <span>Export Checklist</span>
            </button>
          </div>
        </>
      )}
      <ConfirmModal
        isOpen={showResetConfirm}
        title="Reset Packed Items"
        message="Uncheck all packed items in this checklist?"
        confirmLabel="Reset All"
        variant="warning"
        iconType="reset"
        onConfirm={() => {
          updateActiveList((l) => ({
            ...l,
            items: l.items.map((i) => ({ ...i, packed: false })),
          }));
          setShowResetConfirm(false);
        }}
        onCancel={() => setShowResetConfirm(false)}
      />
    </div>
  );
};

/* ============================================================================
   3. TRAVEL DOCUMENTS SECTION (Connected to Private db.documents Vault)
   ============================================================================ */
const DOC_TYPES: DocumentType[] = [
  'ID Proof',
  'Train Ticket',
  'Bus Ticket',
  'Hotel Receipt',
  'Temple Pass',
  'Other',
];

export const TravelDocumentsSection: React.FC<{ activeTripId?: string }> = ({ activeTripId }) => {
  const [docs, setDocs] = useState<BookingDocument[]>([]);
  const [pendingDeleteDoc, setPendingDeleteDoc] = useState<BookingDocument | null>(null);
  const [search, setSearch] = useState('');
  const [docType, setDocType] = useState<DocumentType>('ID Proof');
  const fileRef = useRef<HTMLInputElement>(null);

  const loadDocs = async () => {
    try {
      const all = await db.documents.toArray();
      setDocs(activeTripId ? all.filter((d) => d.tripId === activeTripId || !d.tripId) : all);
    } catch {}
  };

  useEffect(() => {
    loadDocs();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTripId]);

  const handleUploadDoc = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (ev) => {
      const dataUrl = ev.target?.result as string;
      if (!dataUrl) return;
      const now = new Date().toISOString();
      const record: BookingDocument = {
        id: generateUUID(),
        tripId: activeTripId || 'global-vault',
        title: file.name.replace(/\.[^.]+$/, ''),
        docType,
        fileName: file.name,
        fileType: file.type,
        blobData: dataUrl,
        offlineCached: true,
        notes: 'Private document stored locally in NIKDHARA vault',
        createdAt: now,
        updatedAt: now,
      };
      await db.documents.put(record);
      await loadDocs();
    };
    reader.readAsDataURL(file);
  };

  const filtered = docs.filter((d) =>
    !search.trim()
      ? true
      : `${d.title} ${d.docType} ${d.fileName || ''}`.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="space-y-3">
      <div className="p-3 rounded-2xl bg-[#DDF3E4]/60 border border-[#0F5B44]/30 flex items-center gap-2 text-xs text-[#0B3528]">
        <Lock className="w-4 h-4 text-[#0F5B44] shrink-0" />
        <span>
          Connected to your private NIKDHARA Documents Vault. Documents stay private by default and offline-ready.
        </span>
      </div>

      <div className="flex flex-wrap gap-2">
        <div className="relative flex-1 min-w-[160px]">
          <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search tickets, Aadhaar, passport..."
            className="w-full pl-8 pr-3 py-2 rounded-xl border border-[#E6D9C2] bg-white text-xs"
          />
        </div>
        <select
          value={docType}
          onChange={(e) => setDocType(e.target.value as DocumentType)}
          className="px-2.5 py-2 rounded-xl border border-[#E6D9C2] bg-white text-xs font-bold text-[#0B3528]"
        >
          {DOC_TYPES.map((dt) => (
            <option key={dt} value={dt}>
              {dt}
            </option>
          ))}
        </select>
        <input ref={fileRef} type="file" accept="image/*,.pdf" onChange={handleUploadDoc} className="hidden" />
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="px-3.5 py-2 rounded-xl bg-[#0B3528] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
        >
          <Upload className="w-3.5 h-3.5" />
          <span>Add Document</span>
        </button>
      </div>

      {filtered.length === 0 ? (
        <div className="p-4 rounded-2xl bg-white border border-[#E6D9C2] text-xs text-gray-500 text-center">
          No documents in vault yet. Upload Aadhaar, Passport, Train/Flight tickets, or Temple Passes above.
        </div>
      ) : (
        <div className="space-y-2">
          {filtered.map((d) => (
            <div
              key={d.id}
              className="p-3 rounded-2xl bg-white border border-[#E6D9C2] flex items-center justify-between gap-2 text-xs"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <FileText className="w-4 h-4 text-[#0F5B44] shrink-0" />
                <div className="min-w-0">
                  <p className="font-black text-[#0B3528] truncate">{d.title}</p>
                  <p className="text-[10px] text-gray-500">
                    {d.docType} {d.offlineCached ? '• Offline Cached' : ''}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {(d.blobData || d.fileUrl) && (
                  <a
                    href={d.blobData || d.fileUrl}
                    download={d.fileName || `${d.title}.jpg`}
                    className="px-2.5 py-1 rounded-lg bg-[#FAF6ED] border border-[#E6D9C2] text-[10.5px] font-bold text-[#0B3528]"
                  >
                    Download
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => setPendingDeleteDoc(d)}
                  className="p-1 text-rose-500 hover:bg-rose-50 rounded-lg cursor-pointer"
                  aria-label="Delete document"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

/* ============================================================================
   4. SAFETY & EMERGENCY HELPLINES SECTION
   ============================================================================ */
export const SafetyEmergencySection: React.FC<{
  savedIds: Set<string>;
  onToggleSave: (item: Omit<SavedResourceItem, 'savedAt'>) => void;
}> = ({ savedIds, onToggleSave }) => {
  const [search, setSearch] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const filtered = VERIFIED_EMERGENCY_HELPLINES.filter((h) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      h.name.toLowerCase().includes(q) ||
      h.number.includes(q) ||
      h.category.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-4">
      <SafetySosView />

      <div className="bg-white rounded-3xl p-4 border border-[#E6D9C2] space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-sm font-black text-[#0B3528] flex items-center gap-1.5">
            <ShieldAlert className="w-4 h-4 text-rose-600" />
            <span>Verified Official Helplines</span>
          </h4>
          <span className="text-[10px] text-gray-500">Offline Available</span>
        </div>

        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search helpline (112, railway, women, tourist)..."
          className="w-full px-3 py-2 rounded-xl border border-[#E6D9C2] bg-[#FAF6ED] text-xs"
        />

        <div className="space-y-2">
          {filtered.map((h) => {
            const isSaved = savedIds.has(`helpline:${h.id}`);
            return (
              <div
                key={h.id}
                className="p-3 rounded-2xl bg-[#FAF6ED] border border-[#E6D9C2] flex items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-black text-[#0B3528]">{h.name}</p>
                  <p className="text-[10.5px] text-gray-600">{h.description}</p>
                  <p className="text-[9.5px] text-gray-400 mt-0.5">
                    Source: {h.source} • Verified {h.lastVerified}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <a
                    href={`tel:${h.number}`}
                    className="px-2.5 py-1.5 rounded-xl bg-[#0B3528] text-white font-black inline-flex items-center gap-1"
                  >
                    <PhoneCall className="w-3 h-3" />
                    <span>{h.number}</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => {
                      navigator?.clipboard?.writeText?.(h.number);
                      setCopiedId(h.id);
                      setTimeout(() => setCopiedId(null), 1500);
                    }}
                    className="p-1.5 rounded-xl bg-white border border-[#E6D9C2] text-[#0B3528] cursor-pointer"
                    title="Copy number"
                  >
                    {copiedId === h.id ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onToggleSave({
                        id: `helpline:${h.id}`,
                        kind: 'helpline',
                        title: `${h.name} (${h.number})`,
                        subtitle: h.source,
                      })
                    }
                    className={`p-1.5 rounded-xl border cursor-pointer ${
                      isSaved ? 'bg-amber-500 text-white border-amber-500' : 'bg-white border-[#E6D9C2] text-gray-500'
                    }`}
                  >
                    <Bookmark className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
   5. TRAVEL GUIDANCE SECTION (Advisory & Weather + Pilgrimage Temple Guide)
   ============================================================================ */
export const TravelGuidanceSection: React.FC<{
  initialSubTab?: 'advisory' | 'pilgrimage';
  savedIds: Set<string>;
  onToggleSave: (item: Omit<SavedResourceItem, 'savedAt'>) => void;
}> = ({ initialSubTab = 'advisory', savedIds, onToggleSave }) => {
  const [subTab, setSubTab] = useState<'advisory' | 'pilgrimage'>(initialSubTab);
  const pilgrimagePlaces = useMemo(() => getPilgrimageDestinations(), []);
  const [selectedDestId, setSelectedDestId] = useState<string>(pilgrimagePlaces[0]?.id || 'tirupati');
  const [weatherData, setWeatherData] = useState<{
    tempC: number;
    windKmh: number;
    updatedAt: string;
  } | null>(null);
  const [weatherError, setWeatherError] = useState<string | null>(null);
  const [loadingWeather, setLoadingWeather] = useState(false);
  const [templeSearch, setTempleSearch] = useState('');

  const selectedDest = pilgrimagePlaces.find((p) => p.id === selectedDestId) || pilgrimagePlaces[0];

  const fetchLiveWeather = async () => {
    if (!selectedDest) return;
    setLoadingWeather(true);
    setWeatherError(null);
    try {
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${selectedDest.coordinates.lat}&longitude=${selectedDest.coordinates.lng}&current_weather=true`;
      const res = await fetch(url);
      if (!res.ok) throw new Error('Weather unavailable');
      const data = await res.json();
      if (data?.current_weather) {
        setWeatherData({
          tempC: Number(data.current_weather.temperature),
          windKmh: Number(data.current_weather.windspeed),
          updatedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        });
      } else {
        setWeatherError('Live weather data currently unavailable.');
      }
    } catch {
      setWeatherError('Offline or weather service unavailable. Showing general seasonal guidance only.');
    } finally {
      setLoadingWeather(false);
    }
  };

  useEffect(() => {
    fetchLiveWeather();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedDestId]);

  const filteredTemples = useMemo(() => {
    const q = templeSearch.trim().toLowerCase();
    return pilgrimagePlaces
      .filter((d) =>
        !q
          ? true
          : d.name.toLowerCase().includes(q) ||
            d.state.toLowerCase().includes(q) ||
            (d.district || '').toLowerCase().includes(q)
      )
      .slice(0, 20);
  }, [pilgrimagePlaces, templeSearch]);

  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => setSubTab('advisory')}
          className={`flex-1 py-2 rounded-2xl text-xs font-bold border cursor-pointer ${
            subTab === 'advisory' ? 'bg-[#0B3528] text-white border-[#0B3528]' : 'bg-white border-[#E6D9C2] text-[#0B3528]'
          }`}
        >
          Travel Advisory &amp; Weather
        </button>
        <button
          type="button"
          onClick={() => setSubTab('pilgrimage')}
          className={`flex-1 py-2 rounded-2xl text-xs font-bold border cursor-pointer ${
            subTab === 'pilgrimage' ? 'bg-[#0B3528] text-white border-[#0B3528]' : 'bg-white border-[#E6D9C2] text-[#0B3528]'
          }`}
        >
          Pilgrimage &amp; Temple Guide
        </button>
      </div>

      {subTab === 'advisory' ? (
        <div className="space-y-3">
          <div className="p-4 rounded-3xl bg-white border border-[#E6D9C2] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <select
                value={selectedDestId}
                onChange={(e) => setSelectedDestId(e.target.value)}
                className="flex-1 px-3 py-2 rounded-xl border border-[#E6D9C2] bg-[#FAF6ED] text-xs font-bold text-[#0B3528]"
              >
                {pilgrimagePlaces.slice(0, 80).map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} ({d.state})
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={fetchLiveWeather}
                className="p-2 rounded-xl bg-[#FAF6ED] border border-[#E6D9C2] text-[#0B3528] cursor-pointer"
                title="Refresh weather"
              >
                <RefreshCw className={`w-4 h-4 ${loadingWeather ? 'animate-spin' : ''}`} />
              </button>
            </div>

            {weatherData ? (
              <div className="p-3 rounded-2xl bg-[#DDF3E4]/60 border border-[#0F5B44]/30 flex items-center justify-between text-xs">
                <div className="flex items-center gap-2.5">
                  <CloudSun className="w-6 h-6 text-[#0F5B44]" />
                  <div>
                    <p className="font-black text-[#0B3528] text-sm">{weatherData.tempC}°C</p>
                    <p className="text-[10.5px] text-gray-600">Wind: {weatherData.windKmh} km/h</p>
                  </div>
                </div>
                <div className="text-right text-[10px] text-gray-500">
                  <p className="font-bold text-[#0F5B44]">Live · Open-Meteo</p>
                  <p>Updated {weatherData.updatedAt}</p>
                </div>
              </div>
            ) : (
              <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
                {weatherError || 'Fetching live weather...'}
              </div>
            )}

            {selectedDest && (
              <div className="p-3 rounded-2xl bg-[#FAF6ED] border border-[#E6D9C2] text-xs space-y-1">
                <p className="font-black text-[#0B3528]">Seasonal Guidance · {selectedDest.name}</p>
                <p className="text-gray-600">
                  Best Season: <strong>{selectedDest.bestSeason || selectedDest.bestTimeToVisit || 'Year-round'}</strong>
                </p>
                {selectedDest.safetyAdvisory && (
                  <p className="text-amber-800 flex items-center gap-1 pt-1">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>{selectedDest.safetyAdvisory}</span>
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="relative">
            <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={templeSearch}
              onChange={(e) => setTempleSearch(e.target.value)}
              placeholder="Search temples, Jyotirlingas, Tirupati, Shirdi..."
              className="w-full pl-9 pr-3 py-2 rounded-2xl border border-[#E6D9C2] bg-white text-xs"
            />
          </div>

          <div className="space-y-2.5">
            {filteredTemples.map((d) => {
              const verified = VERIFIED_TEMPLE_DATABASE.find((t) =>
                t.matchPatterns.some((p) => d.name.toLowerCase().includes(p))
              );
              const isSaved = savedIds.has(`temple:${d.id}`);
              return (
                <div
                  key={d.id}
                  className="p-3 rounded-2xl bg-white border border-[#E6D9C2] flex gap-3 items-start text-xs"
                >
                  <img
                    src={getEffectiveDestinationImageUrl(d)}
                    alt={d.name}
                    className="w-16 h-16 rounded-xl object-cover shrink-0 bg-[#0B3528]"
                  />
                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-[10px] font-black uppercase text-[#0F5B44]">
                          {d.state} • {d.category}
                        </p>
                        <h4 className="font-black text-[#0B3528]">{d.name}</h4>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          onToggleSave({
                            id: `temple:${d.id}`,
                            kind: 'temple',
                            title: d.name,
                            subtitle: `${d.state} • ${d.category}`,
                          })
                        }
                        className={`p-1.5 rounded-lg border cursor-pointer ${
                          isSaved ? 'bg-amber-500 text-white border-amber-500' : 'bg-[#FAF6ED] border-[#E6D9C2] text-gray-500'
                        }`}
                      >
                        <Bookmark className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    {verified ? (
                      <div className="p-2 rounded-xl bg-[#FAF6ED] border border-[#D4AF37]/40 text-[10.5px] space-y-0.5">
                        <p className="font-bold text-[#0F5B44] flex items-center gap-1">
                          <ShieldCheck className="w-3 h-3" />
                          <span>Verified Official Timings</span>
                        </p>
                        <p><strong>Darshan:</strong> {verified.darshanTimings}</p>
                        <p><strong>Dress Code:</strong> {verified.dressCodeRules}</p>
                        <p><strong>Booking:</strong> {verified.bookingRequirement}</p>
                      </div>
                    ) : (
                      <p className="text-[10.5px] text-gray-500 line-clamp-2">{d.summary}</p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

/* ============================================================================
   6. PERSONAL TRAVEL RESOURCE LIBRARY SECTION
   ============================================================================ */
export const ResourceLibrarySection: React.FC<{
  savedItems: SavedResourceItem[];
  onToggleSave: (item: Omit<SavedResourceItem, 'savedAt'>) => void;
}> = ({ savedItems, onToggleSave }) => {
  const [noteTitle, setNoteTitle] = useState('');

  return (
    <div className="space-y-3">
      <div className="p-3.5 rounded-2xl bg-white border border-[#E6D9C2] space-y-2.5">
        <h4 className="text-sm font-black text-[#0B3528] flex items-center gap-1.5">
          <Landmark className="w-4 h-4 text-[#0F5B44]" />
          <span>My Travel Resource Library ({savedItems.length})</span>
        </h4>
        <div className="flex gap-1.5">
          <input
            type="text"
            value={noteTitle}
            onChange={(e) => setNoteTitle(e.target.value)}
            placeholder="Add a personal resource note or reminder..."
            className="flex-1 px-3 py-1.5 rounded-xl border border-[#E6D9C2] bg-[#FAF6ED] text-xs"
          />
          <button
            type="button"
            onClick={() => {
              if (!noteTitle.trim()) return;
              onToggleSave({
                id: `note:${Date.now()}`,
                kind: 'note',
                title: noteTitle.trim(),
                subtitle: 'Personal Travel Note',
              });
              setNoteTitle('');
            }}
            className="px-3 py-1.5 rounded-xl bg-[#0B3528] text-white text-xs font-bold cursor-pointer"
          >
            Save Note
          </button>
        </div>
      </div>

      {savedItems.length === 0 ? (
        <div className="p-4 rounded-2xl bg-white border border-[#E6D9C2] text-xs text-gray-500 text-center">
          Bookmark any booking portal, temple guide, or emergency helpline to build your offline resource library.
        </div>
      ) : (
        <div className="space-y-2">
          {savedItems.map((item) => (
            <div
              key={item.id}
              className="p-3 rounded-2xl bg-white border border-[#E6D9C2] flex items-center justify-between gap-2 text-xs"
            >
              <div className="min-w-0">
                <span className="text-[9.5px] font-black uppercase text-[#0F5B44]">{item.kind}</span>
                <p className="font-black text-[#0B3528] truncate">{item.title}</p>
                <p className="text-[10.5px] text-gray-500 truncate">{item.subtitle}</p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {item.url && (
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-2.5 py-1 rounded-lg bg-[#FAF6ED] border border-[#E6D9C2] text-[10.5px] font-bold text-[#0B3528]"
                  >
                    Open
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => onToggleSave(item)}
                  className="p-1 text-rose-500 hover:bg-rose-50 rounded-lg cursor-pointer"
                  aria-label="Remove saved item"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
