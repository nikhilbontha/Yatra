'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Check, Globe, Image as ImageIcon, RotateCcw, Search, Upload, X } from 'lucide-react';
import { PRESET_COVERS } from '@/lib/preset-covers';
import type { ProviderImageCandidate } from '@/lib/image-providers';
import {
  findCanonicalDestination,
  searchDestinationImagesOnline,
  setManualDestinationImage,
} from '@/lib/destination-image-engine';
import { compressMediaFile } from '@/lib/media-compress';

interface CoverImagePickerModalProps {
  isOpen: boolean;
  title?: string;
  currentUrl?: string;
  destinationName?: string;
  destinationId?: string;
  scopeKey?: string;
  onSelect: (url: string, meta?: { attribution?: string; license?: string; provider?: string }) => void | Promise<void>;
  onRestoreAutomatic?: () => void | Promise<void>;
  onClose: () => void;
}

export const CoverImagePickerModal: React.FC<CoverImagePickerModalProps> = ({
  isOpen,
  title = 'Choose Cover Image',
  currentUrl,
  destinationName,
  destinationId,
  scopeKey,
  onSelect,
  onRestoreAutomatic,
  onClose,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [tab, setTab] = useState<'online' | 'upload' | 'presets'>('online');
  const [searchQuery, setSearchQuery] = useState(destinationName || '');
  const [onlineResults, setOnlineResults] = useState<ProviderImageCandidate[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [previewUpload, setPreviewUpload] = useState<string | null>(null);
  const [uploadStatus, setUploadStatus] = useState<string | null>(null);

  const runOnlineSearch = async (q: string) => {
    const trimmed = q.trim();
    if (!trimmed) return;
    setIsSearching(true);
    setSearchError(null);
    try {
      const dest = findCanonicalDestination(destinationId || trimmed);
      const hits = await searchDestinationImagesOnline(trimmed, dest);
      setOnlineResults(hits);
      if (hits.length === 0) {
        setSearchError('No verified landmark photos found for this query. Try a more specific landmark name or upload your own.');
      }
    } catch {
      setSearchError('Unable to reach online image providers right now.');
    } finally {
      setIsSearching(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    setPreviewUpload(null);
    setUploadStatus(null);
    const initialQ = destinationName || '';
    setSearchQuery(initialQ);
    if (initialQ) {
      setTab('online');
      runOnlineSearch(initialQ);
    } else {
      setTab('presets');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, destinationName, destinationId]);

  if (!isOpen) return null;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !file.type.startsWith('image/')) return;
    setUploadStatus('Optimizing photo...');
    try {
      const compressed = await compressMediaFile(file, 'balanced');
      setPreviewUpload(compressed.optimizedDataUrl);
      setUploadStatus(`Ready (${Math.round(compressed.optimizedBytes / 1024)} KB)`);
    } catch {
      const reader = new FileReader();
      reader.onload = (ev) => {
        const result = ev.target?.result as string;
        if (result) {
          setPreviewUpload(result);
          setUploadStatus('Ready');
        }
      };
      reader.readAsDataURL(file);
    }
  };

  const confirmUpload = async () => {
    if (!previewUpload) return;
    if (destinationId) {
      setManualDestinationImage(destinationId, {
        url: previewUpload,
        provider: 'user-upload',
        scopeKey,
      });
    }
    await onSelect(previewUpload, { provider: 'user-upload', attribution: 'Uploaded by you' });
    onClose();
  };

  const selectOnlineCandidate = async (c: ProviderImageCandidate) => {
    if (destinationId) {
      setManualDestinationImage(destinationId, {
        url: c.displayImageUrl,
        thumbnailUrl: c.thumbnailUrl,
        provider: c.provider,
        providerImageId: c.providerImageId,
        photographerName: c.photographerName,
        sourcePageUrl: c.sourcePageUrl,
        licenseName: c.licenseName,
        attributionText: c.attributionText,
        scopeKey,
      });
    }
    await onSelect(c.displayImageUrl, {
      attribution: c.attributionText,
      license: c.licenseName,
      provider: c.provider,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg bg-[#FAF5EA] border border-[#e2d5bd] rounded-t-3xl sm:rounded-3xl p-4 sm:p-5 shadow-2xl space-y-3.5 max-h-[88vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-[#0c4030]/10 text-[#0c4030] flex items-center justify-center">
              <ImageIcon className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-black text-[#0c4030] font-serif">{title}</h3>
              {destinationName && (
                <p className="text-[10.5px] text-gray-500">Destination: {destinationName}</p>
              )}
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            {onRestoreAutomatic && (
              <button
                type="button"
                onClick={async () => {
                  await onRestoreAutomatic();
                  onClose();
                }}
                className="px-2.5 py-1 rounded-full bg-white border border-[#e2d5bd] text-[10.5px] font-bold text-[#0c4030] hover:bg-[#f2ebd9] flex items-center gap-1 cursor-pointer"
                title="Restore NIKDHARA Automatic Image"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Restore Auto</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-full bg-white border border-[#e2d5bd] flex items-center justify-center text-[#0c4030] hover:bg-[#f2ebd9] cursor-pointer"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Mode Tabs */}
        <div className="grid grid-cols-3 gap-1.5 bg-white/80 p-1 rounded-2xl border border-[#e2d5bd]">
          <button
            type="button"
            onClick={() => setTab('online')}
            className={`py-1.5 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer ${
              tab === 'online' ? 'bg-[#0B3528] text-white' : 'text-[#0B3528] hover:bg-[#FAF5EA]'
            }`}
          >
            <Globe className="w-3.5 h-3.5" />
            <span>Online Photos</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('upload')}
            className={`py-1.5 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer ${
              tab === 'upload' ? 'bg-[#0B3528] text-white' : 'text-[#0B3528] hover:bg-[#FAF5EA]'
            }`}
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Upload Mine</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('presets')}
            className={`py-1.5 rounded-xl text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer ${
              tab === 'presets' ? 'bg-[#0B3528] text-white' : 'text-[#0B3528] hover:bg-[#FAF5EA]'
            }`}
          >
            <ImageIcon className="w-3.5 h-3.5" />
            <span>NIKDHARA Covers</span>
          </button>
        </div>

        {/* TAB 1: ONLINE REAL PHOTOS */}
        {tab === 'online' && (
          <div className="space-y-3">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                runOnlineSearch(searchQuery);
              }}
              className="flex gap-1.5"
            >
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search exact landmark (e.g. Tirumala Temple)..."
                  className="w-full pl-8 pr-3 py-2 rounded-xl border border-[#e2d5bd] bg-white text-xs text-[#0B3528]"
                />
              </div>
              <button
                type="submit"
                disabled={isSearching}
                className="px-3.5 py-2 rounded-xl bg-[#0B3528] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                {isSearching ? 'Searching...' : 'Search'}
              </button>
            </form>

            {searchError && (
              <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-2.5">
                {searchError}
              </p>
            )}

            <div className="grid grid-cols-2 gap-2.5 max-h-72 overflow-y-auto pr-0.5">
              {onlineResults.map((c) => {
                const isSelected = currentUrl === c.displayImageUrl;
                return (
                  <button
                    key={c.providerImageId}
                    type="button"
                    onClick={() => selectOnlineCandidate(c)}
                    className={`group text-left rounded-2xl overflow-hidden border bg-white transition-all cursor-pointer ${
                      isSelected ? 'border-[#0B3528] ring-2 ring-[#0B3528]/30' : 'border-[#e2d5bd] hover:border-[#0F5B44]'
                    }`}
                  >
                    <div className="relative h-24 bg-[#0B3528]">
                      <img src={c.thumbnailUrl} alt={c.title} className="w-full h-full object-cover" />
                      <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-black/65 text-white text-[9px] font-bold uppercase">
                        {c.provider}
                      </span>
                      <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-[#0B3528]/85 text-[#FAF6ED] text-[9px] font-bold">
                        {c.matchConfidence}% match
                      </span>
                    </div>
                    <div className="p-2 space-y-0.5">
                      <p className="text-[10.5px] font-bold text-[#0B3528] line-clamp-1">{c.title}</p>
                      <p className="text-[9.5px] text-gray-500 line-clamp-1">{c.attributionText}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* TAB 2: UPLOAD MY IMAGE */}
        {tab === 'upload' && (
          <div className="space-y-3">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="w-full py-3 px-3 rounded-2xl border border-dashed border-[#0F5B44] bg-emerald-50/60 hover:bg-emerald-50 text-[#0c4030] text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
            >
              <Upload className="w-4 h-4 stroke-[2.2]" />
              <span>Choose Photo from Device / Gallery</span>
            </button>
            {uploadStatus && (
              <p className="text-[11px] font-bold text-[#0F5B44]">{uploadStatus}</p>
            )}
            {previewUpload && (
              <div className="space-y-2">
                <div className="h-40 rounded-2xl overflow-hidden border border-[#e2d5bd]">
                  <img src={previewUpload} alt="Upload preview" className="w-full h-full object-cover" />
                </div>
                <button
                  type="button"
                  onClick={confirmUpload}
                  className="w-full py-2.5 rounded-xl bg-[#0B3528] text-white text-xs font-black cursor-pointer"
                >
                  Use This Photo
                </button>
              </div>
            )}
          </div>
        )}

        {/* TAB 3: SAMPLE PRESET COVERS */}
        {tab === 'presets' && (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-bold text-[#0B3528]">Verified NIKDHARA Covers:</p>
              <span className="text-[10px] text-gray-500">{PRESET_COVERS.length} Indian destinations</span>
            </div>
            <div className="grid grid-cols-4 gap-2">
              {PRESET_COVERS.map((cover) => {
                const isCurrent = currentUrl === cover.url;
                return (
                  <button
                    key={cover.url}
                    type="button"
                    onClick={async () => {
                      await onSelect(cover.url, { provider: 'nikdhara-verified', attribution: cover.label });
                      onClose();
                    }}
                    title={cover.label}
                    className={`relative aspect-square rounded-xl overflow-hidden border-2 transition-all cursor-pointer ${
                      isCurrent
                        ? 'border-[#0c4030] ring-2 ring-[#0c4030]/30 shadow-xs'
                        : 'border-transparent opacity-90 hover:opacity-100'
                    }`}
                  >
                    <img src={cover.url} alt={cover.label} className="w-full h-full object-cover" />
                    {isCurrent && (
                      <div className="absolute inset-0 bg-[#0c4030]/40 flex items-center justify-center">
                        <Check className="w-4 h-4 text-white stroke-[3]" />
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
