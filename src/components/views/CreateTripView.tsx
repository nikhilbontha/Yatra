'use client';

import React, { useState, useRef } from 'react';
import {
  Calendar,
  MapPin,
  FileText,
  Image as ImageIcon,
  Plus,
  Sparkles,
  Check,
  Upload,
  X,
  Wallet,
  Compass,
  ShieldCheck,
} from 'lucide-react';
import { CreateCustomTripParams } from '@/lib/db';

interface CreateTripViewProps {
  onBack: () => void;
  onCreateTrip: (params: CreateCustomTripParams) => void;
}

const PRESET_COVERS = [
  { label: 'Tamil Nadu Gopuram', url: '/images/flow/card2-photo.jpg' },
  { label: 'Jyotirlinga Temple', url: '/images/flow/card1-photo.jpg' },
  { label: 'Kedarnath Snow Shrine', url: '/images/flow/recent-kedarnath-clean.jpg' },
  { label: 'Lush Valley Waterfall', url: '/images/flow/recent-lonavala-clean.jpg' },
  { label: 'Rameswaram Temple', url: '/images/places/tn-rameswaram-ramanathaswamy.jpg' },
  { label: 'Coastal Temple & Sea', url: '/images/places/dwarka-gomti-ghat.jpg' },
];

const BUDGET_PRESETS = [10000, 25000, 50000, 100000];

export const CreateTripView: React.FC<CreateTripViewProps> = ({
  onBack,
  onCreateTrip,
}) => {
  const [tripName, setTripName] = useState('');
  const [origin, setOrigin] = useState('');
  const [destination, setDestination] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [totalBudget, setTotalBudget] = useState('10000');
  const [emergencyReserve, setEmergencyReserve] = useState('1500');
  const [openingCash, setOpeningCash] = useState('1500');
  const [description, setDescription] = useState('');
  const [selectedCover, setSelectedCover] = useState<string | null>(null);
  const [isCoverPickerOpen, setIsCoverPickerOpen] = useState(false);
  const [errors, setErrors] = useState<{ name?: string; dates?: string }>({});

  const fileInputRef = useRef<HTMLInputElement>(null);
  const startDateRef = useRef<HTMLInputElement>(null);
  const endDateRef = useRef<HTMLInputElement>(null);

  const openDatePicker = (ref: React.RefObject<HTMLInputElement | null>) => {
    const el = ref.current;
    if (!el) return;
    if (typeof (el as any).showPicker === 'function') {
      try {
        (el as any).showPicker();
      } catch {
        el.focus();
      }
    } else {
      el.focus();
    }
  };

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

    const parsedBudget = Math.max(0, Number(totalBudget) || 0);
    const parsedReserve = Math.max(0, Number(emergencyReserve) || 0);
    const parsedCash = Math.max(0, Number(openingCash) || 0);

    onCreateTrip({
      title: tripName.trim(),
      startDate,
      endDate,
      origin: origin.trim() || 'Hyderabad',
      destination: destination.trim() || tripName.trim(),
      totalBudget: parsedBudget,
      emergencyReserve: parsedReserve,
      openingCash: parsedCash,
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
        {/* Top NIKDHARA Navbar + Create New Trip Hero Banner */}
        <header className="w-full sm:max-w-xl mx-auto px-3 sm:px-4 pt-3 pb-2 space-y-3 select-none">
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={onBack}
              className="w-10 h-10 rounded-full bg-white/95 border border-[#e2d5bd] shadow-xs flex items-center justify-center text-[#0c4030] hover:bg-amber-50 active:scale-95 transition-all cursor-pointer touch-manipulation shrink-0"
              aria-label="Go Back"
              title="Go Back to My Trips"
            >
              <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                <path d="m12 19-7-7 7-7" />
                <path d="M19 12H5" />
              </svg>
            </button>

            <div className="flex flex-col items-center">
              <div className="flex items-center gap-1.5">
                <svg className="w-7 h-4 text-[#0c4030]" viewBox="0 0 100 45" fill="none">
                  <path
                    d="M10 40 L35 15 L50 28 L72 8 L95 40 Z"
                    stroke="#0c4030"
                    strokeWidth="4"
                    fill="none"
                  />
                  <path d="M72 8 L72 2" stroke="#d97706" strokeWidth="3" />
                  <path d="M72 2 Q78 4 82 2 Q78 8 72 7 Z" fill="#ea580c" />
                </svg>
                <span className="text-xl font-black text-[#0c4030] tracking-wider font-serif leading-none">
                  NIKDHARA
                </span>
              </div>
              <span className="text-[8.5px] font-semibold text-[#556960] tracking-wider uppercase mt-0.5 text-center">
                The Journey Through Every Landscape of Bharat
              </span>
            </div>

            <div className="w-10 shrink-0" aria-hidden="true" />
          </div>

          <div className="rounded-3xl bg-gradient-to-r from-[#094031] via-[#0F5B44] to-[#136c52] text-white px-5 py-4 shadow-md border border-emerald-300/30 flex items-center justify-between gap-3">
            <div>
              <p className="text-[10px] font-extrabold uppercase tracking-widest text-amber-300">
                Plan a New Journey
              </p>
              <h1 className="text-xl sm:text-2xl font-black font-serif tracking-tight leading-snug">
                Create New Trip
              </h1>
              <p className="text-[11px] text-emerald-100/85 mt-0.5">
                Keep your itinerary, budget, stays, tickets &amp; memories in one place.
              </p>
            </div>
            <div className="w-12 h-12 rounded-2xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0 text-2xl">
              🧭
            </div>
          </div>
        </header>

        {/* Main Form Section */}
        <main className="w-full sm:max-w-xl mx-auto px-3 sm:px-4 pt-2 pb-6">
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

            {/* 1b. Starting City & Main Destination */}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="flex items-center gap-1.5 text-xs font-black text-[#0B3528] font-serif">
                  <Compass className="w-4 h-4 text-[#C06206]" />
                  <span className="text-[13px] tracking-tight">Starting City</span>
                </label>
                <input
                  type="text"
                  value={origin}
                  onChange={(e) => setOrigin(e.target.value)}
                  placeholder="e.g., Hyderabad"
                  className="w-full px-3 py-2.5 rounded-xl border border-[#e2d5bd] bg-[#FFFDF9] focus:bg-white focus:border-[#0c4030] focus:ring-1 focus:ring-[#0c4030] text-xs text-gray-900 placeholder:text-gray-400 outline-none transition-all"
                />
              </div>
              <div className="space-y-1.5">
                <label className="flex items-center gap-1.5 text-xs font-black text-[#0B3528] font-serif">
                  <MapPin className="w-4 h-4 text-[#C06206]" />
                  <span className="text-[13px] tracking-tight">Destination</span>
                </label>
                <input
                  type="text"
                  value={destination}
                  onChange={(e) => setDestination(e.target.value)}
                  placeholder="e.g., Kerala / Tirupati"
                  className="w-full px-3 py-2.5 rounded-xl border border-[#e2d5bd] bg-[#FFFDF9] focus:bg-white focus:border-[#0c4030] focus:ring-1 focus:ring-[#0c4030] text-xs text-gray-900 placeholder:text-gray-400 outline-none transition-all"
                />
              </div>
            </div>

            {/* 2. Start Date & End Date (Single clean working orange calendar icon) */}
            <div className="grid grid-cols-2 gap-3">
              {/* Start Date */}
              <div className="space-y-1.5">
                <label className="flex items-center gap-1.5 text-xs font-black text-[#0B3528] font-serif">
                  <Calendar className="w-4 h-4 text-[#C06206]" />
                  <span className="text-[13px] tracking-tight">Start Date</span>
                </label>
                <div className="relative">
                  <input
                    ref={startDateRef}
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full px-3 py-2.5 pr-9 rounded-xl border border-[#e2d5bd] bg-[#FFFDF9] focus:bg-white focus:border-[#0c4030] focus:ring-1 focus:ring-[#0c4030] text-xs text-gray-900 outline-none transition-all [&::-webkit-calendar-picker-indicator]:opacity-0 [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:inset-0 [&::-webkit-calendar-picker-indicator]:w-full [&::-webkit-calendar-picker-indicator]:h-full [&::-webkit-calendar-picker-indicator]:cursor-pointer"
                  />
                  <button
                    type="button"
                    onClick={() => openDatePicker(startDateRef)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#C06206] hover:text-[#9a4d04] cursor-pointer p-0.5"
                    aria-label="Pick Start Date"
                  >
                    <Calendar className="w-4 h-4" />
                  </button>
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
                    ref={endDateRef}
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full px-3 py-2.5 pr-9 rounded-xl border border-[#e2d5bd] bg-[#FFFDF9] focus:bg-white focus:border-[#0c4030] focus:ring-1 focus:ring-[#0c4030] text-xs text-gray-900 outline-none transition-all [&::-webkit-calendar-picker-indicator]:opacity-0 [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:inset-0 [&::-webkit-calendar-picker-indicator]:w-full [&::-webkit-calendar-picker-indicator]:h-full [&::-webkit-calendar-picker-indicator]:cursor-pointer"
                  />
                  <button
                    type="button"
                    onClick={() => openDatePicker(endDateRef)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#C06206] hover:text-[#9a4d04] cursor-pointer p-0.5"
                    aria-label="Pick End Date"
                  >
                    <Calendar className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
            {errors.dates && (
              <p className="text-[11px] font-bold text-red-600 pl-1">{errors.dates}</p>
            )}

            {/* 2b. Budget, Emergency Reserve & Opening Cash */}
            <div className="space-y-2.5 p-3 rounded-2xl bg-[#FAF5EA]/70 border border-[#e2d5bd]/80">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-1.5 text-xs font-black text-[#0B3528] font-serif">
                    <Wallet className="w-4 h-4 text-[#C06206]" />
                    <span className="text-[13px] tracking-tight">Total Budget (₹)</span>
                  </label>
                  <div className="flex items-center gap-1">
                    {BUDGET_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setTotalBudget(String(preset))}
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold transition-all cursor-pointer ${
                          Number(totalBudget) === preset
                            ? 'bg-[#0c4030] text-white'
                            : 'bg-white border border-[#e2d5bd] text-[#0B3528] hover:bg-amber-50'
                        }`}
                      >
                        ₹{(preset / 1000).toFixed(0)}k
                      </button>
                    ))}
                  </div>
                </div>
                <input
                  type="number"
                  min={0}
                  value={totalBudget}
                  onChange={(e) => setTotalBudget(e.target.value)}
                  placeholder="Enter total trip budget (e.g., 15000)"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#e2d5bd] bg-white focus:border-[#0c4030] focus:ring-1 focus:ring-[#0c4030] text-xs sm:text-sm font-bold text-gray-900 outline-none transition-all"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="flex items-center gap-1 text-[11px] font-bold text-[#0B3528]">
                    <ShieldCheck className="w-3.5 h-3.5 text-[#C06206]" />
                    <span>Emergency Reserve (₹)</span>
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={emergencyReserve}
                    onChange={(e) => setEmergencyReserve(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#e2d5bd] bg-white focus:border-[#0c4030] text-xs font-semibold text-gray-900 outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="flex items-center gap-1 text-[11px] font-bold text-[#0B3528]">
                    <Wallet className="w-3.5 h-3.5 text-[#C06206]" />
                    <span>Opening Cash (₹)</span>
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={openingCash}
                    onChange={(e) => setOpeningCash(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#e2d5bd] bg-white focus:border-[#0c4030] text-xs font-semibold text-gray-900 outline-none"
                  />
                </div>
              </div>
            </div>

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

            {/* 5. Submit Button: + CREATE TRIP */}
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

      {/* Clean Misty Mountains & Temples Silhouette along bottom edge */}
      <footer className="relative w-full sm:max-w-xl mx-auto aspect-[682/58] overflow-hidden pointer-events-none mt-auto">
        <img
          src="/images/flow/page03-bottom-art.jpg"
          alt=""
          className="w-full h-full object-cover object-bottom"
        />
      </footer>
    </div>
  );
};
