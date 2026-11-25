'use client';

import React, { useState, useRef } from 'react';
import {
  ArrowLeft,
  Calendar,
  MapPin,
  FileText,
  Image as ImageIcon,
  Plus,
  Sparkles,
  Check,
  Upload,
  X,
  Camera,
} from 'lucide-react';
import { CreateCustomTripParams } from '@/lib/db';

interface CreateTripViewProps {
  onBack: () => void;
  onCreateTrip: (params: CreateCustomTripParams) => void;
}

const PRESET_COVERS = [
  { label: 'Tamil Nadu Gopuram', url: '/images/flow/card2-photo.jpg' },
  { label: 'Jyotirlinga Temple', url: '/images/flow/card1-photo.jpg' },
  { label: 'Kedarnath Snow Shrine', url: '/images/flow/recent-kedarnath.jpg' },
  { label: 'Shirdi Golden Darshan', url: '/images/flow/recent-shirdi.jpg' },
  { label: 'Lonavala Lush Valley', url: '/images/flow/recent-lonavala.jpg' },
  { label: 'Coastal Temple & Sea', url: '/images/places/dwarka-gomti-ghat.jpg' },
];

export const CreateTripView: React.FC<CreateTripViewProps> = ({
  onBack,
  onCreateTrip,
}) => {
  const [tripName, setTripName] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [description, setDescription] = useState('');
  const [selectedCover, setSelectedCover] = useState<string | null>(null);
  const [isCoverPickerOpen, setIsCoverPickerOpen] = useState(false);
  const [errors, setErrors] = useState<{ name?: string; dates?: string }>({});

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Handle local file upload (Device storage / Camera / Gallery)
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      console.warn('Please select a valid image file (JPEG, PNG, WEBP).');
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      const result = event.target?.result as string;
      if (result) {
        setSelectedCover(result);
        setIsCoverPickerOpen(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const newErrors: { name?: string; dates?: string } = {};

    if (!tripName.trim()) {
      newErrors.name = 'Please enter a trip name.';
    }
    if (!startDate || !endDate) {
      newErrors.dates = 'Please select both start and end dates.';
    } else if (new Date(startDate) > new Date(endDate)) {
      newErrors.dates = 'End date cannot be earlier than start date.';
    }

    if (Object.keys(newErrors).length > 0) {
      setErrors(newErrors);
      return;
    }

    onCreateTrip({
      title: tripName.trim(),
      startDate,
      endDate,
      origin: 'Start Location',
      destination: tripName.trim(),
      totalBudget: 10000,
      emergencyReserve: 1500,
      openingCash: 1500,
      description: description.trim(),
      coverImage: selectedCover || PRESET_COVERS[0].url,
    });
  };

  return (
    <div className="relative min-h-screen bg-[#FAF5EA] text-[#192722] flex flex-col justify-between select-none overflow-x-hidden">
      {/* Corner Mandalas matching design system */}
      <div className="absolute top-0 left-0 w-28 h-28 opacity-25 pointer-events-none rotate-12 z-0">
        <img
          src="/images/mandala-left-wing.png"
          alt=""
          className="w-full h-full object-contain"
        />
      </div>
      <div className="absolute top-0 right-0 w-28 h-28 opacity-25 pointer-events-none -rotate-12 z-0">
        <img
          src="/images/mandala-right-wing.png"
          alt=""
          className="w-full h-full object-contain"
        />
      </div>

      <div className="relative w-full z-10 flex-1 flex flex-col">
        {/* Top Header Section: Full Panoramic Artwork with Flag, Mountain Peak & Illustrated Back Button */}
        <header className="relative w-full max-w-md mx-auto aspect-[682/305] overflow-hidden select-none">
          <img
            src="/images/flow/page03-header-complete.jpg"
            alt="Create New Trip — Plan a new journey and keep all your travel details in one place."
            className="w-full h-full object-cover object-top pointer-events-none"
            loading="eager"
          />

          {/* Precision interactive touch target positioned directly over the illustrated back button */}
          <button
            type="button"
            onClick={onBack}
            style={{ left: '6.6%', top: '13.4%', transform: 'translate(-50%, -50%)' }}
            className="absolute w-12 h-12 rounded-full cursor-pointer touch-manipulation hover:bg-black/5 active:scale-95 transition-all z-20"
            aria-label="Go Back"
            title="Go Back to My Trips"
          >
            <span className="sr-only">Go Back</span>
          </button>
        </header>

        {/* Main Form Section */}
        <main className="max-w-md mx-auto w-full px-3.5 pt-2 pb-6">
          <form
            onSubmit={handleSubmit}
            className="bg-[#FFFDF9] rounded-[28px] border border-[#e2d5bd] shadow-[0_4px_24px_rgba(0,0,0,0.03)] p-4 sm:p-5 space-y-4"
          >
            {/* 1. Trip Name */}
            <div className="space-y-1.5">
              <label className="flex items-center gap-1.5 text-xs font-black text-[#0B3528] font-serif">
                <MapPin className="w-4 h-4 text-[#C06206]" />
                <span className="text-[13px] tracking-tight">Trip Name</span>
              </label>
              <input
                type="text"
                value={tripName}
                onChange={(e) => setTripName(e.target.value)}
                placeholder="Enter trip name (e.g., Tamil Nadu Yatra)"
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#e2d5bd] bg-[#FFFDF9] focus:bg-white focus:border-[#0c4030] focus:ring-1 focus:ring-[#0c4030] text-xs sm:text-sm text-gray-900 placeholder:text-gray-400 outline-none transition-all"
              />
              {errors.name && (
                <p className="text-[11px] font-bold text-red-600 pl-1">{errors.name}</p>
              )}
            </div>

            {/* 2. Start Date & End Date */}
            <div className="grid grid-cols-2 gap-3">
              {/* Start Date */}
              <div className="space-y-1.5">
                <label className="flex items-center gap-1.5 text-xs font-black text-[#0B3528] font-serif">
                  <Calendar className="w-4 h-4 text-[#C06206]" />
                  <span className="text-[13px] tracking-tight">Start Date</span>
                </label>
                <div className="relative">
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-[#e2d5bd] bg-[#FFFDF9] focus:bg-white focus:border-[#0c4030] focus:ring-1 focus:ring-[#0c4030] text-xs text-gray-900 outline-none transition-all pr-8"
                  />
                  <Calendar className="w-4 h-4 text-[#C06206] absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
              </div>

              {/* End Date */}
              <div className="space-y-1.5">
                <label className="flex items-center gap-1.5 text-xs font-black text-[#0B3528] font-serif">
                  <Calendar className="w-4 h-4 text-[#C06206]" />
                  <span className="text-[13px] tracking-tight">End Date</span>
                </label>
                <div className="relative">
                  <input
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-[#e2d5bd] bg-[#FFFDF9] focus:bg-white focus:border-[#0c4030] focus:ring-1 focus:ring-[#0c4030] text-xs text-gray-900 outline-none transition-all pr-8"
                  />
                  <Calendar className="w-4 h-4 text-[#C06206] absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
              </div>
            </div>
            {errors.dates && (
              <p className="text-[11px] font-bold text-red-600 pl-1">{errors.dates}</p>
            )}

            {/* 3. Description */}
            <div className="space-y-1.5">
              <label className="flex items-center gap-1.5 text-xs font-black text-[#0B3528] font-serif">
                <FileText className="w-4 h-4 text-[#C06206]" />
                <span className="text-[13px] tracking-tight">Description</span>
              </label>
              <div className="relative">
                <textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value.slice(0, 300))}
                  rows={3}
                  placeholder="Write a short description about this trip (e.g., main places, purpose, notes, etc.)"
                  className="w-full px-3.5 py-2.5 pb-6 rounded-xl border border-[#e2d5bd] bg-[#FFFDF9] focus:bg-white focus:border-[#0c4030] focus:ring-1 focus:ring-[#0c4030] text-xs sm:text-sm text-gray-900 placeholder:text-gray-400 outline-none transition-all resize-none"
                />
                <span className="absolute bottom-2 right-3 text-[10px] text-gray-400 select-none">
                  {description.length} / 300
                </span>
              </div>
            </div>

            {/* 4. Cover Image with Local Upload + Presets */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="flex items-center gap-1.5 text-xs font-black text-[#0B3528] font-serif">
                  <ImageIcon className="w-4 h-4 text-[#C06206]" />
                  <span className="text-[13px] tracking-tight">Cover Image</span>
                </label>
                {selectedCover && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedCover(null);
                      setIsCoverPickerOpen(false);
                    }}
                    className="text-[11px] font-bold text-red-600 hover:text-red-700 flex items-center gap-0.5 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                    <span>Reset</span>
                  </button>
                )}
              </div>

              {/* Hidden file input for uploading from device / system */}
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleFileUpload}
                className="hidden"
                aria-label="Upload custom cover from device"
              />

              {/* Dashed Selection Box matching mockup */}
              <div
                onClick={() => setIsCoverPickerOpen((prev) => !prev)}
                className="relative w-full aspect-[574/128] rounded-2xl overflow-hidden border-2 border-dashed border-[#d4a359]/70 bg-gradient-to-r from-[#FFFDF8] via-[#FDF7EC] to-[#FAF2E2] cursor-pointer hover:border-[#0c4030] transition-all card-press-3d shadow-2xs group"
                role="button"
                tabIndex={0}
                aria-label="Tap to select a cover image"
              >
                {selectedCover ? (
                  <div className="relative w-full h-full">
                    <img
                      src={selectedCover}
                      alt="Selected Cover"
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute inset-0 bg-black/30 flex items-center justify-center text-white text-xs font-bold gap-1.5 backdrop-blur-[1px] group-hover:bg-black/40 transition-colors">
                      <Sparkles className="w-4 h-4 text-amber-300" />
                      <span>Tap to change cover</span>
                    </div>
                  </div>
                ) : (
                  <img
                    src="/images/flow/page03-cover-placeholder.jpg"
                    alt="Tap to select a cover image (e.g., temple, mountains, beach, etc.)"
                    className="w-full h-full object-cover pointer-events-none group-hover:scale-[1.01] transition-transform"
                  />
                )}
              </div>

              {/* Upload from Local Device + Preset Gallery */}
              {isCoverPickerOpen && (
                <div className="pt-2 pb-1 space-y-2.5 animate-in fade-in duration-200 bg-white/70 backdrop-blur-xs p-3 rounded-2xl border border-[#e2d5bd]">
                  {/* Option A: Upload from local files */}
                  <div>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="w-full py-2.5 px-3 rounded-xl bg-emerald-50 hover:bg-emerald-100/80 border border-emerald-200 text-[#0c4030] text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors shadow-2xs"
                    >
                      <Upload className="w-4 h-4 stroke-[2.2] text-[#0c4030]" />
                      <span>Upload from Device / Gallery</span>
                    </button>
                  </div>

                  {/* Option B: Choose from Presets */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <p className="text-[11px] font-bold text-[#0B3528]">Or Choose Preset Cover:</p>
                      <span className="text-[10px] text-gray-500">6 sacred places</span>
                    </div>
                    <div className="grid grid-cols-6 gap-1.5">
                      {PRESET_COVERS.map((cover) => {
                        const isCurrent = selectedCover === cover.url;
                        return (
                          <button
                            key={cover.url}
                            type="button"
                            onClick={() => {
                              setSelectedCover(cover.url);
                              setIsCoverPickerOpen(false);
                            }}
                            className={`relative aspect-square rounded-xl overflow-hidden border-2 transition-all cursor-pointer ${
                              isCurrent
                                ? 'border-[#0c4030] ring-2 ring-[#0c4030]/30 scale-104 shadow-xs'
                                : 'border-transparent opacity-85 hover:opacity-100 hover:scale-102'
                            }`}
                            title={cover.label}
                          >
                            <img
                              src={cover.url}
                              alt={cover.label}
                              className="w-full h-full object-cover"
                            />
                            {isCurrent && (
                              <div className="absolute inset-0 bg-[#0c4030]/40 flex items-center justify-center">
                                <Check className="w-3.5 h-3.5 text-white stroke-[3]" />
                              </div>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* 5. Submit Button: + CREATE TRIP (Clean single plus) */}
            <div className="pt-2">
              <button
                type="submit"
                className="w-full py-3.5 px-6 rounded-full bg-gradient-to-r from-[#e5590c] via-[#dd6b0b] to-[#c24f00] hover:brightness-105 active:scale-[0.99] text-white text-sm sm:text-base font-black tracking-wide flex items-center justify-center gap-2 shadow-md shadow-orange-950/20 border border-orange-300/30 transition-all card-press-3d cursor-pointer touch-manipulation"
              >
                <Plus className="w-5 h-5 stroke-[3]" />
                <span>CREATE TRIP</span>
              </button>
            </div>
          </form>
        </main>
      </div>

      {/* Clean Misty Mountains & Temples Silhouette along bottom edge (starts at y=966, zero button artifact) */}
      <footer className="relative w-full max-w-md mx-auto aspect-[682/58] overflow-hidden pointer-events-none mt-auto">
        <img
          src="/images/flow/page03-bottom-art.jpg"
          alt=""
          className="w-full h-full object-cover object-bottom"
        />
      </footer>
    </div>
  );
};
