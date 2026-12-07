'use client';

import React, { useState, useEffect } from 'react';
import {
  Calendar,
  Clock,
  Compass,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  X,
  ChevronDown,
  ChevronUp,
  Sparkles,
  MapPin,
  IndianRupee,
  Bed,
  FileText,
  Layers,
  ArrowRight,
  Info,
  Eye,
} from 'lucide-react';
import { BharatOneYatraTripExportV1 } from '@/lib/bharatone-import';

export interface BharatOneImportModalProps {
  isOpen: boolean;
  exportData: BharatOneYatraTripExportV1 | null;
  isDuplicate?: boolean; // Same exportId already imported
  duplicateMeta?: {
    existingTripId?: string;
    existingTitle?: string;
    importedAt?: string;
  };
  hasTitleCollision?: boolean; // Different exportId, title collides with existing trip
  collidingTripTitle?: string;
  suggestedTitle?: string;
  onClose: () => void;
  onConfirmImport: () => Promise<void> | void;
  onViewExistingTrip?: (tripId: string) => void;
  isImporting?: boolean;
}

export const BharatOneImportModal: React.FC<BharatOneImportModalProps> = ({
  isOpen,
  exportData,
  isDuplicate = false,
  duplicateMeta,
  hasTitleCollision = false,
  collidingTripTitle,
  suggestedTitle,
  onClose,
  onConfirmImport,
  onViewExistingTrip,
  isImporting = false,
}) => {
  const [expandedDay, setExpandedDay] = useState<number>(1);

  // Handle Escape key
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isImporting) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isImporting, onClose]);

  if (!isOpen || !exportData) return null;

  const { trip, days, budget, grounding, generator } = exportData;
  const totalTasks = days.reduce((sum, d) => sum + d.tasks.length, 0);

  const formattedStartDate = trip.startDate || 'Day 1';
  const formattedEndDate = trip.endDate || `Day ${trip.durationDays}`;

  const generatorLabel =
    generator === 'ai-grounded-engine'
      ? 'Grounded AI Engine'
      : generator === 'ai-provider'
      ? 'AI Provider'
      : 'Deterministic Engine';

  const handleConfirm = () => {
    if (isImporting || isDuplicate) return;
    onConfirmImport();
  };

  const handleViewTrip = () => {
    if (duplicateMeta?.existingTripId && onViewExistingTrip) {
      onViewExistingTrip(duplicateMeta.existingTripId);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
      aria-labelledby="bharatone-import-title"
    >
      <div className="relative w-full max-w-2xl max-h-[92vh] flex flex-col bg-white rounded-3xl shadow-2xl border border-gray-100 overflow-hidden text-gray-900">
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-gray-100 bg-linear-to-r from-amber-50 via-orange-50 to-emerald-50 flex items-start justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-linear-to-tr from-[#0F5B44] to-emerald-500 text-white flex items-center justify-center shadow-md shadow-emerald-500/20 shrink-0">
              <Sparkles className="w-5 h-5 text-amber-300" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold tracking-wider uppercase bg-amber-100 text-amber-800 border border-amber-200">
                  BharatOne Itinerary
                </span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-emerald-100 text-emerald-800">
                  {generatorLabel}
                </span>
              </div>
              <h2
                id="bharatone-import-title"
                className="text-base sm:text-lg font-bold text-gray-900 mt-1 leading-snug"
              >
                {suggestedTitle && hasTitleCollision ? suggestedTitle : trip.title}
              </h2>
            </div>
          </div>
          <button
            onClick={onClose}
            disabled={isImporting}
            className="w-8 h-8 rounded-full bg-white/80 hover:bg-white text-gray-400 hover:text-gray-700 flex items-center justify-center transition-colors border border-gray-200/50 shadow-xs"
            aria-label="Close preview"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="overflow-y-auto px-4 sm:px-6 py-4 space-y-4 flex-1">
          {/* Same Export Duplicate Alert (Blocked Re-import) */}
          {isDuplicate && (
            <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 space-y-2">
              <div className="flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <h3 className="text-xs sm:text-sm font-bold text-amber-900">
                    Itinerary Already in Vault
                  </h3>
                  <p className="text-xs text-amber-800 leading-relaxed">
                    This exact itinerary export was already imported into your vault
                    {duplicateMeta?.importedAt ? ` on ${new Date(duplicateMeta.importedAt).toLocaleDateString()}` : ''}
                    {duplicateMeta?.existingTitle ? ` as "${duplicateMeta.existingTitle}"` : ''}.
                    To prevent duplicate itineraries, re-importing the same export file is blocked.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Title Collision Warning (Different exportId, separate trip) */}
          {!isDuplicate && hasTitleCollision && (
            <div className="p-3.5 rounded-2xl bg-teal-50/70 border border-teal-200 space-y-1.5">
              <div className="flex items-center gap-2">
                <Info className="w-4 h-4 text-teal-700 shrink-0" />
                <h3 className="text-xs font-bold text-teal-950">Separate Vault Trip</h3>
              </div>
              <p className="text-[11px] text-teal-800 leading-relaxed">
                A trip titled &ldquo;{collidingTripTitle || trip.title}&rdquo; already exists in your vault.
                This plan will be safely added as a separate trip: &ldquo;{suggestedTitle}&rdquo;.
                Your existing trip remains completely untouched.
              </p>
            </div>
          )}

          {/* Trip Summary Metrics Card */}
          <div className="p-4 rounded-2xl bg-gray-50 border border-gray-100 grid grid-cols-2 sm:grid-cols-4 gap-3 text-center sm:text-left">
            <div>
              <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block">
                Route
              </span>
              <div className="flex items-center justify-center sm:justify-start gap-1.5 text-xs sm:text-sm font-bold text-gray-900 mt-0.5">
                <span className="truncate max-w-[80px]">{trip.origin}</span>
                <ArrowRight className="w-3 h-3 text-gray-400 shrink-0" />
                <span className="truncate max-w-[80px]">{trip.destination}</span>
              </div>
            </div>

            <div>
              <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block">
                Duration &amp; Dates
              </span>
              <div className="text-xs sm:text-sm font-bold text-gray-900 mt-0.5">
                {trip.durationDays} Days
                <span className="block text-[11px] font-normal text-gray-500 truncate">
                  {formattedStartDate}
                </span>
              </div>
            </div>

            <div>
              <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block">
                Est. Budget
              </span>
              <div className="text-xs sm:text-sm font-bold text-emerald-700 mt-0.5 flex items-center justify-center sm:justify-start gap-0.5">
                <IndianRupee className="w-3.5 h-3.5" />
                <span>{trip.estimatedBudgetINR.toLocaleString('en-IN')}</span>
              </div>
            </div>

            <div>
              <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block">
                Activities
              </span>
              <div className="text-xs sm:text-sm font-bold text-gray-900 mt-0.5">
                {totalTasks} Plan Items
                <span className="block text-[11px] font-normal text-gray-500">
                  Across {days.length} Days
                </span>
              </div>
            </div>
          </div>

          {/* Day-by-Day Accordion Preview */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold text-gray-900 uppercase tracking-wider">
                Daily Schedule Preview ({days.length} Days)
              </h3>
              <span className="text-[11px] text-gray-500">Click a day to view details</span>
            </div>

            <div className="space-y-2">
              {days.map(day => {
                const isExpanded = expandedDay === day.dayNumber;
                return (
                  <div
                    key={day.dayNumber}
                    className="border border-gray-100 rounded-2xl overflow-hidden bg-white shadow-2xs"
                  >
                    <button
                      type="button"
                      onClick={() => setExpandedDay(isExpanded ? 0 : day.dayNumber)}
                      className="w-full p-3.5 flex items-center justify-between text-left hover:bg-gray-50/80 transition-colors"
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-xl bg-amber-100/70 text-amber-800 flex items-center justify-center text-xs font-bold shrink-0">
                          D{day.dayNumber}
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <h4 className="text-xs sm:text-sm font-bold text-gray-900">
                              {day.title}
                            </h4>
                            <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-gray-100 text-gray-600">
                              {day.themeType}
                            </span>
                          </div>
                          <p className="text-[11px] text-gray-500 mt-0.5 flex items-center gap-1">
                            <MapPin className="w-3 h-3 text-gray-400 shrink-0" />
                            <span>{day.location}</span>
                            {day.date && <span>• {day.date}</span>}
                            <span>• {day.tasks.length} activities</span>
                          </p>
                        </div>
                      </div>
                      {isExpanded ? (
                        <ChevronUp className="w-4 h-4 text-gray-400" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-gray-400" />
                      )}
                    </button>

                    {isExpanded && (
                      <div className="px-3.5 pb-3.5 pt-1 border-t border-gray-50 space-y-3 bg-gray-50/40">
                        {day.details && (
                          <p className="text-xs text-gray-600 italic bg-white p-2.5 rounded-xl border border-gray-100">
                            {day.details}
                          </p>
                        )}

                        {/* Stay Recommendation */}
                        {day.stayRecommendation && (
                          <div className="p-2.5 rounded-xl bg-amber-50/60 border border-amber-100 flex items-start gap-2.5">
                            <Bed className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                            <div className="text-xs">
                              <span className="font-bold text-amber-950">
                                {day.stayRecommendation.name}
                              </span>{' '}
                              <span className="text-amber-800">
                                ({day.stayRecommendation.category}) • ₹
                                {day.stayRecommendation.estimatedTariffINR.toLocaleString('en-IN')}/night
                              </span>
                              {day.stayRecommendation.bookingGuidance && (
                                <p className="text-[11px] text-amber-700 mt-0.5">
                                  {day.stayRecommendation.bookingGuidance}
                                </p>
                              )}
                            </div>
                          </div>
                        )}

                        {/* Tasks List */}
                        <div className="space-y-2">
                          {day.tasks.map((task, idx) => (
                            <div
                              key={idx}
                              className="p-2.5 rounded-xl bg-white border border-gray-100 space-y-1"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-teal-50 text-teal-800 border border-teal-100">
                                    {task.itemType}
                                  </span>
                                  {task.timeEstimate && (
                                    <span className="text-[11px] text-gray-500 flex items-center gap-0.5">
                                      <Clock className="w-3 h-3 text-gray-400" />
                                      {task.timeEstimate}
                                    </span>
                                  )}
                                  <h5 className="text-xs font-bold text-gray-900">{task.title}</h5>
                                </div>
                                {task.estimatedCost !== undefined && (
                                  <span className="text-[11px] font-semibold text-emerald-700 shrink-0">
                                    ₹{task.estimatedCost.toLocaleString('en-IN')}
                                  </span>
                                )}
                              </div>

                              {task.location && (
                                <p className="text-[11px] text-gray-500 flex items-center gap-1">
                                  <MapPin className="w-3 h-3 text-gray-400 shrink-0" />
                                  <span>{task.location}</span>
                                </p>
                              )}

                              {task.notes && (
                                <p className="text-[11px] text-gray-600">{task.notes}</p>
                              )}

                              {task.isMandatoryDarshan && (
                                <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-800 bg-amber-100 px-2 py-0.5 rounded-full">
                                  Mandatory Darshan • Needs Verification
                                </span>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Privacy & Safety Invariant Callout */}
          <div className="p-3.5 rounded-2xl bg-emerald-50/60 border border-emerald-100 space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-bold text-[#0F5B44]">
              <ShieldCheck className="w-4 h-4 text-[#0F5B44]" />
              <span>Offline Vault Protection Guarantee</span>
            </div>
            <p className="text-[11px] text-gray-600 leading-relaxed">
              Importing an itinerary operates strictly on your device. It never alters, overwrites,
              or deletes your personal recorded expenses, uploaded ticket files, saved receipts,
              or personal notes.
            </p>
          </div>

          {/* Grounding Disclaimer */}
          {grounding?.disclaimer && (
            <p className="text-[10px] text-gray-500 leading-normal bg-gray-50 p-2.5 rounded-xl border border-gray-100">
              <span className="font-semibold text-gray-600">Travel Disclaimer:</span>{' '}
              {grounding.disclaimer}
            </p>
          )}
        </div>

        {/* Footer Actions */}
        <div className="p-4 sm:p-5 border-t border-gray-100 bg-gray-50/70 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onClose}
            disabled={isImporting}
            className="px-4 py-2.5 rounded-xl border border-gray-200 text-xs font-bold text-gray-700 bg-white hover:bg-gray-50 hover:border-gray-300 transition-colors disabled:opacity-50"
          >
            {isDuplicate ? 'Close' : 'Cancel'}
          </button>

          {isDuplicate ? (
            <button
              type="button"
              onClick={handleViewTrip}
              className="flex-1 sm:flex-initial px-5 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold shadow-md shadow-amber-600/20 hover:shadow-lg transition-all flex items-center justify-center gap-2"
            >
              <Eye className="w-4 h-4" />
              <span>View Trip in Vault</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleConfirm}
              disabled={isImporting}
              className="flex-1 sm:flex-initial px-5 py-2.5 rounded-xl bg-gradient-to-tr from-[#0F5B44] via-[#146b51] to-teal-600 text-white text-xs font-bold shadow-md shadow-emerald-500/20 hover:shadow-lg hover:shadow-emerald-500/30 hover:brightness-105 active:scale-[0.99] transition-all disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {isImporting ? (
                <>
                  <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  <span>Importing into Vault...</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Confirm &amp; Add to My Vault</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
