'use client';

import React, { useMemo, useState } from 'react';
import { Trip, TripNote } from '@/types/trip';
import { ArrowDown, ArrowUp, Download, FileText, Image as ImageIcon, Sparkles, Stamp } from 'lucide-react';
import { buildMemoryBookPdfBlob, getMemoryThumbSrc, parseMemoryMeta, renderScrapbookPngBlob } from '@/lib/memories-helpers';
import { downloadOrShareFile } from '@/lib/budget-export';

const TEMPLATES = [
  { id: 'classic', name: 'Classic Scrapbook' },
  { id: 'minimal', name: 'Minimal Photo Journal' },
  { id: 'polaroid', name: 'Polaroid Memories' },
  { id: 'magazine', name: 'Travel Magazine' },
  { id: 'temple', name: 'Temple Pilgrimage Journal' },
  { id: 'cinematic', name: 'Cinematic Travel Diary' },
  { id: 'map', name: 'Map Journey Scrapbook' },
];

const BACKGROUNDS = [
  { id: 'cream', label: 'Warm Cream', hex: '#FAF6ED' },
  { id: 'parchment', label: 'Vintage Parchment', hex: '#F3EAD8' },
  { id: 'sage', label: 'Forest Mist', hex: '#ECF4EE' },
  { id: 'sunset', label: 'Golden Dusk', hex: '#FDF1E6' },
];

const STAMPS = ['SACRED', 'BLESSED', 'YATRA 2026', 'TEMPLE', 'MEMORIES', ''];

interface MemoriesScrapbookTabProps {
  trip: Trip;
  memories: TripNote[];
  onToast: (msg: string) => void;
}

export const MemoriesScrapbookTab: React.FC<MemoriesScrapbookTabProps> = ({
  trip,
  memories,
  onToast,
}) => {
  const photoMemories = useMemo(
    () => memories.filter((m) => Boolean(getMemoryThumbSrc(m))),
    [memories]
  );

  const [template, setTemplate] = useState(TEMPLATES[0].name);
  const [bgHex, setBgHex] = useState(BACKGROUNDS[0].hex);
  const [stamp, setStamp] = useState(STAMPS[0]);
  const [scrapTitle, setScrapTitle] = useState(`${trip.title} — Scrapbook`);
  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    photoMemories.slice(0, 4).map((m) => m.id)
  );
  const [captions, setCaptions] = useState<Record<string, string>>({});
  const [isExporting, setIsExporting] = useState(false);

  const selectedItems = useMemo(() => {
    const map = new Map(photoMemories.map((m) => [m.id, m]));
    const resolved = selectedIds.map((id) => map.get(id)).filter((x): x is TripNote => Boolean(x));
    return resolved.length > 0 ? resolved : photoMemories.slice(0, 4);
  }, [selectedIds, photoMemories]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 6) {
        onToast('Up to 6 photos per scrapbook page');
        return prev;
      }
      return [...prev, id];
    });
  };

  const moveItem = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= selectedItems.length) return;
    const nextIds = selectedItems.map((m) => m.id);
    const [moved] = nextIds.splice(idx, 1);
    nextIds.splice(target, 0, moved);
    setSelectedIds(nextIds);
  };

  const handleExportPng = async () => {
    if (selectedItems.length === 0) {
      onToast('Add at least one photo memory first');
      return;
    }
    setIsExporting(true);
    try {
      const blob = await renderScrapbookPngBlob({
        title: scrapTitle || trip.title,
        subtitle: trip.destination || trip.title,
        template,
        bgHex,
        stamp,
        items: selectedItems.map((m) => ({
          src: getMemoryThumbSrc(m),
          caption: captions[m.id] || m.title || parseMemoryMeta(m).cleanContent,
          date: m.date,
          location: m.location,
        })),
      });
      const filename = `Scrapbook-${(trip.title || 'Trip').replace(/\s+/g, '_')}.png`;
      const res = await downloadOrShareFile(blob, filename, 'image/png');
      onToast(res === 'downloaded' ? 'Scrapbook PNG downloaded' : `Saved to ${res}`);
    } catch {
      onToast('Could not export scrapbook PNG');
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportPdf = async () => {
    setIsExporting(true);
    try {
      const blob = buildMemoryBookPdfBlob(trip, selectedItems.length ? selectedItems : memories);
      const filename = `Memory-Book-${(trip.title || 'Trip').replace(/\s+/g, '_')}.pdf`;
      const res = await downloadOrShareFile(blob, filename, 'application/pdf');
      onToast(res === 'downloaded' ? 'Memory Book PDF downloaded' : `Saved to ${res}`);
    } catch {
      onToast('Could not export Memory Book PDF');
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Controls */}
      <div className="bg-white rounded-3xl p-4 border border-[#E6D9C2] shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-black text-[#0B3528] flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-amber-600" />
              <span>Scrapbook Creator</span>
            </h3>
            <p className="text-[11px] text-gray-500">
              Pick a template, arrange up to 6 photos, add handwritten captions &amp; stamps, and export.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isExporting}
              onClick={handleExportPng}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#0B3528] text-white text-xs font-bold shadow-xs hover:bg-[#146b51] disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export PNG</span>
            </button>
            <button
              type="button"
              disabled={isExporting}
              onClick={handleExportPdf}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FAF6ED] text-[#0B3528] border border-[#D4AF37]/50 text-xs font-bold hover:bg-[#F3EAD8] disabled:opacity-50"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Export PDF</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div>
            <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">
              Scrapbook Title
            </label>
            <input
              type="text"
              value={scrapTitle}
              onChange={(e) => setScrapTitle(e.target.value)}
              className="w-full px-3 py-1.5 rounded-xl border border-[#E6D9C2] text-xs font-semibold text-gray-800"
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">
              Template Style
            </label>
            <select
              value={template}
              onChange={(e) => setTemplate(e.target.value)}
              className="w-full px-3 py-1.5 rounded-xl border border-[#E6D9C2] text-xs font-semibold text-[#0B3528] bg-[#FAF6ED]"
            >
              {TEMPLATES.map((t) => (
                <option key={t.id} value={t.name}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase text-gray-500 mb-1">
              Background &amp; Stamp
            </label>
            <div className="flex items-center gap-2">
              {BACKGROUNDS.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  title={b.label}
                  onClick={() => setBgHex(b.hex)}
                  className={`w-6 h-6 rounded-full border-2 ${
                    bgHex === b.hex ? 'border-[#0B3528] scale-110' : 'border-gray-300'
                  }`}
                  style={{ backgroundColor: b.hex }}
                />
              ))}
              <select
                value={stamp}
                onChange={(e) => setStamp(e.target.value)}
                className="ml-auto px-2 py-1 rounded-lg border border-[#E6D9C2] text-[11px] font-bold text-[#0B3528]"
              >
                {STAMPS.map((s) => (
                  <option key={s || 'none'} value={s}>
                    {s || 'No Stamp'}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      </div>

      {/* Live Scrapbook Canvas Preview */}
      <div
        className="rounded-3xl p-5 sm:p-6 border-2 border-[#0B3528]/80 shadow-md space-y-4 transition-colors"
        style={{ backgroundColor: bgHex }}
      >
        <div className="flex items-start justify-between gap-2 border-b border-[#0B3528]/15 pb-3">
          <div>
            <p className="text-[10px] font-black uppercase tracking-widest text-[#0F5B44]">
              {template}
            </p>
            <h4 className="text-lg sm:text-xl font-serif font-black text-[#0B3528]">
              {scrapTitle}
            </h4>
          </div>
          {stamp && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#0B3528] text-white text-[10px] font-black tracking-wider uppercase -rotate-2 shadow-xs">
              <Stamp className="w-3 h-3" />
              {stamp}
            </span>
          )}
        </div>

        {selectedItems.length === 0 ? (
          <div className="py-12 text-center text-xs text-gray-500 space-y-2">
            <ImageIcon className="w-8 h-8 mx-auto text-[#0F5B44]/40" />
            <p>Upload photo memories first to design your scrapbook page.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {selectedItems.map((item, idx) => {
              const src = getMemoryThumbSrc(item);
              const cap = captions[item.id] ?? item.title;
              return (
                <div
                  key={item.id}
                  className={`bg-white p-3 rounded-2xl border border-[#E6D9C2] shadow-sm space-y-2 ${
                    template.includes('Polaroid') && idx % 2 === 1 ? 'sm:rotate-1' : ''
                  }`}
                >
                  <div className="relative aspect-[4/3] rounded-xl overflow-hidden bg-[#F5EFE4]">
                    {src && <img src={src} alt={item.title} className="w-full h-full object-cover" />}
                    <div className="absolute top-2 right-2 flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => moveItem(idx, -1)}
                        disabled={idx === 0}
                        className="w-6 h-6 rounded-full bg-black/60 text-white flex items-center justify-center disabled:opacity-30"
                        title="Move up"
                      >
                        <ArrowUp className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveItem(idx, 1)}
                        disabled={idx === selectedItems.length - 1}
                        className="w-6 h-6 rounded-full bg-black/60 text-white flex items-center justify-center disabled:opacity-30"
                        title="Move down"
                      >
                        <ArrowDown className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                  <input
                    type="text"
                    value={cap}
                    onChange={(e) => setCaptions((prev) => ({ ...prev, [item.id]: e.target.value }))}
                    placeholder="Write handwritten caption..."
                    className="w-full text-xs font-serif italic text-gray-800 bg-transparent border-b border-dashed border-[#E6D9C2] focus:outline-none focus:border-[#0B3528] py-0.5"
                  />
                  <div className="flex items-center justify-between text-[10px] text-gray-500">
                    <span>{item.location || trip.destination}</span>
                    <span>{item.date || item.createdAt.slice(0, 10)}</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Photo Picker Strip */}
      {photoMemories.length > 0 && (
        <div className="bg-white rounded-3xl p-4 border border-[#E6D9C2] space-y-2">
          <p className="text-xs font-bold text-[#0B3528]">
            Select Photos for This Page ({selectedItems.length}/6 selected)
          </p>
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {photoMemories.slice(0, 40).map((m) => {
              const active = selectedIds.includes(m.id);
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => toggleSelect(m.id)}
                  className={`relative w-16 h-16 rounded-xl overflow-hidden shrink-0 border-2 transition-all ${
                    active ? 'border-[#0B3528] ring-2 ring-[#0F5B44]/30 scale-95' : 'border-transparent opacity-75 hover:opacity-100'
                  }`}
                >
                  <img src={getMemoryThumbSrc(m)} alt={m.title} className="w-full h-full object-cover" />
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

export default MemoriesScrapbookTab;
