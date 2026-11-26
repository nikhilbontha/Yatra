'use client';

import React, { useRef } from 'react';
import { X, Upload, Check, Image as ImageIcon } from 'lucide-react';
import { PRESET_COVERS } from '@/lib/preset-covers';

interface CoverImagePickerModalProps {
  isOpen: boolean;
  title?: string;
  currentUrl?: string;
  onSelect: (url: string) => void | Promise<void>;
  onClose: () => void;
}

export const CoverImagePickerModal: React.FC<CoverImagePickerModalProps> = ({
  isOpen,
  title = 'Choose Cover Image',
  currentUrl,
  onSelect,
  onClose,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!isOpen) return null;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = async (ev) => {
      const result = ev.target?.result as string;
      if (result) {
        await onSelect(result);
        onClose();
      }
    };
    reader.readAsDataURL(file);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-md bg-[#FAF5EA] border border-[#e2d5bd] rounded-t-3xl sm:rounded-3xl p-4 sm:p-5 shadow-2xl space-y-4 max-h-[85vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-[#0c4030]/10 text-[#0c4030] flex items-center justify-center">
              <ImageIcon className="w-4 h-4" />
            </div>
            <h3 className="text-sm font-black text-[#0c4030] font-serif">{title}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white border border-[#e2d5bd] flex items-center justify-center text-[#0c4030] hover:bg-[#f2ebd9] cursor-pointer"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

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
          className="w-full py-2.5 px-3 rounded-xl border border-[#14533c]/25 bg-emerald-50/70 hover:bg-emerald-50 text-[#0c4030] text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
        >
          <Upload className="w-4 h-4 stroke-[2.2]" />
          <span>Upload from Device / Gallery</span>
        </button>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-bold text-[#0B3528]">Or Choose Sample Cover:</p>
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
                    await onSelect(cover.url);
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
      </div>
    </div>
  );
};
