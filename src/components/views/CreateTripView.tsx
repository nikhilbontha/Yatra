'use client';

import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  Calendar,
  Check,
  ChevronDown,
  Compass,
  MapPin,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Wallet,
} from 'lucide-react';
import type { CreateCustomTripParams } from '@/lib/db';
import {
  computeTripDuration,
  createDefaultTripDraft,
  DraftPersistenceService,
  validateWizardStep,
  type TripDraft,
} from '@/lib/trip-wizard-types';
import {
  BudgetPlanningStep,
  DestinationSelectionStep,
  TravellerPreferencesStep,
  TripEssentialsStep,
} from '@/components/wizard/CreateTripWizardSteps1To4';
import {
  AdvancedSettingsStep,
  TripCoverStep,
  TripReviewStep,
} from '@/components/wizard/CreateTripWizardSteps5To7';

interface CreateTripViewProps {
  onBack: () => void;
  onCreateTrip: (params: CreateCustomTripParams) => void | Promise<void>;
}

type BuilderStage = 1 | 2 | 3;

const STAGES: Array<{ id: BuilderStage; label: string; shortLabel: string; subtitle: string; icon: React.ComponentType<any> }> = [
  { id: 1, label: 'Basics & Places', shortLabel: 'Basics', subtitle: 'Name, dates & stops', icon: MapPin },
  { id: 2, label: 'Budget & Style', shortLabel: 'Budget', subtitle: 'Budget, pace & cover', icon: Wallet },
  { id: 3, label: 'Review & Launch', shortLabel: 'Review', subtitle: 'Summary & extras', icon: Sparkles },
];

const QUICK_TEMPLATES: Array<{
  label: string;
  tripName: string;
  tripType: TripDraft['tripType'];
  travelPace: TripDraft['travelPace'];
  daysOffset: number;
  budget: number;
  coverImage: string;
}> = [
    {
      label: 'Sacred Pilgrimage',
      tripName: 'Sacred Bharat Yatra',
      tripType: 'Pilgrimage',
      travelPace: 'Moderate',
      daysOffset: 5,
      budget: 25000,
      coverImage: '/images/covers/india-temples.jpg',
    },
    {
      label: 'Mountain Escape',
      tripName: 'Himalayan Retreat',
      tripType: 'Adventure',
      travelPace: 'Relaxed',
      daysOffset: 4,
      budget: 30000,
      coverImage: '/images/covers/india-himalayas.jpg',
    },
    {
      label: 'Family Holiday',
      tripName: 'Bharat Heritage Tour',
      tripType: 'Family',
      travelPace: 'Moderate',
      daysOffset: 4,
      budget: 35000,
      coverImage: '/images/covers/india-heritage.jpg',
    },
    {
      label: 'Weekend Trip',
      tripName: 'Weekend Getaway',
      tripType: 'Weekend',
      travelPace: 'Fast',
      daysOffset: 2,
      budget: 12000,
      coverImage: '/images/covers/india-nature.jpg',
    },
  ];

export const CreateTripView: React.FC<CreateTripViewProps> = ({ onBack, onCreateTrip }) => {
  const [draft, setDraft] = useState<TripDraft>(() => createDefaultTripDraft());
  const [stage, setStage] = useState<BuilderStage>(1);
  const [hasSavedDraftBanner, setHasSavedDraftBanner] = useState(false);
  const [stepErrors, setStepErrors] = useState<string[]>([]);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showCoverSection, setShowCoverSection] = useState(false);
  const [showAdvancedSection, setShowAdvancedSection] = useState(false);

  // Restore saved draft on mount (user-isolated via scopeStorageKey)
  useEffect(() => {
    const saved = DraftPersistenceService.load();
    if (saved && (saved.tripName || saved.destinations.length > 0 || saved.startDate)) {
      setDraft(saved);
      setHasSavedDraftBanner(true);
    }
  }, []);

  const updateDraft = (patch: Partial<TripDraft>) => {
    setStepErrors([]);
    setDraft((prev) => {
      const next = { ...prev, ...patch };
      return DraftPersistenceService.save(next);
    });
  };

  const handleSaveDraftExplicit = () => {
    const saved = DraftPersistenceService.save(draft);
    setDraft(saved);
    setSaveNotice(
      `Draft saved at ${new Date(saved.updatedAt).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      })}`
    );
    setTimeout(() => setSaveNotice(null), 2600);
  };

  const handleDiscardDraft = () => {
    DraftPersistenceService.clear();
    setDraft(createDefaultTripDraft());
    setStage(1);
    setHasSavedDraftBanner(false);
    setStepErrors([]);
  };

  const applyQuickTemplate = (tpl: (typeof QUICK_TEMPLATES)[number]) => {
    const start = new Date();
    start.setDate(start.getDate() + 7);
    const end = new Date(start);
    end.setDate(end.getDate() + tpl.daysOffset);
    const toIso = (d: Date) => d.toISOString().slice(0, 10);
    updateDraft({
      tripName: draft.tripName.trim() ? draft.tripName : tpl.tripName,
      tripType: tpl.tripType,
      travelPace: tpl.travelPace,
      startDate: draft.startDate || toIso(start),
      endDate: draft.endDate || toIso(end),
      totalBudget: draft.totalBudget > 0 ? draft.totalBudget : tpl.budget,
      coverImage: tpl.coverImage,
    });
  };

  const goToStage = (nextStage: BuilderStage) => {
    setStepErrors([]);
    setStage(nextStage);
    updateDraft({ currentStep: nextStage === 1 ? 1 : nextStage === 2 ? 4 : 7 });
    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleContinue = () => {
    if (stage === 1) {
      const errs = validateWizardStep(1, draft);
      if (errs.length > 0) {
        setStepErrors(errs);
        return;
      }
      goToStage(2);
      return;
    }
    if (stage === 2) {
      const errs = validateWizardStep(4, draft);
      if (errs.length > 0) {
        setStepErrors(errs);
        return;
      }
      goToStage(3);
    }
  };

  const handleBackStep = () => {
    if (stage > 1) {
      goToStage((stage - 1) as BuilderStage);
    } else {
      onBack();
    }
  };

  const handleFinalCreate = async () => {
    if (isSubmitting) return;
    const errs = [...validateWizardStep(1, draft), ...validateWizardStep(4, draft)];
    if (errs.length > 0) {
      setStepErrors(errs);
      if (validateWizardStep(1, draft).length > 0) setStage(1);
      else setStage(2);
      return;
    }
    setIsSubmitting(true);
    try {
      const mainDest =
        draft.destinations.find((d) => d.id === draft.mainDestinationId) || draft.destinations[0];
      const destSummary =
        draft.destinations.length > 0
          ? draft.destinations.map((d) => d.name).join(' • ')
          : mainDest?.name || draft.tripName.trim();

      await onCreateTrip({
        title: draft.tripName.trim(),
        origin: draft.startingCity.trim(),
        destination: destSummary,
        startDate: draft.startDate,
        endDate: draft.endDate,
        totalBudget: draft.totalBudget,
        emergencyReserve: draft.emergencyReserve,
        openingCash: draft.openingCash,
        travelStyle: `${draft.travellerType} • ${draft.travelPace} pace • ${draft.accommodationPreference}`,
        description: draft.shortDescription.trim() || draft.purposeNotes.trim(),
        notes: draft.purposeNotes.trim(),
        coverImage: draft.coverImage || '/images/covers/india-temples.jpg',
        tripType: draft.tripType,
        tags: draft.tags,
        status: draft.tripStatus,
        selectedDestinations: draft.destinations,
        generateAiItinerary: draft.generateAiItinerary,
        wizardMeta: {
          travellersCount: draft.travellersCount,
          adultsCount: draft.adultsCount,
          childrenCount: draft.childrenCount,
          travellerType: draft.travellerType,
          transportPreferences: draft.transportPreferences,
          accommodationPreference: draft.accommodationPreference,
          foodPreference: draft.foodPreference,
          travelPace: draft.travelPace,
          budgetAllocations: draft.budgetAllocations,
          currency: draft.currency,
          imageSelectionMode: draft.imageSelectionMode,
          coverAttribution: draft.coverAttribution,
          visibility: draft.visibility,
          invitedMembers: draft.invitedMembers,
          offlineDownloadEnabled: draft.offlineDownloadEnabled,
          notificationsEnabled: draft.notificationsEnabled,
          emergencyContact: draft.emergencyContactName
            ? {
              name: draft.emergencyContactName,
              relation: draft.emergencyContactRelation,
              phone: draft.emergencyContactPhone,
            }
            : null,
        },
      });
      DraftPersistenceService.clear();
    } finally {
      setIsSubmitting(false);
    }
  };

  const duration = computeTripDuration(draft.startDate, draft.endDate);
  const canQuickCreate =
    draft.tripName.trim().length > 0 && Boolean(draft.startDate) && Boolean(draft.endDate) && duration.valid;

  return (
    <div className="relative min-h-screen bg-[#FAF5EA] text-[#192722] flex flex-col justify-between overflow-x-hidden">
      {/* Top Header & 3-Stage Stepper */}
      <header className="sticky top-0 z-30 bg-[#FAF5EA]/95 backdrop-blur-md border-b border-[#E6D9C2]/80">
        <div className="w-full max-w-xl mx-auto px-4 pt-3 pb-3 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={handleBackStep}
              aria-label="Back"
              className="w-9 h-9 rounded-full bg-white border border-[#E6D9C2] flex items-center justify-center text-[#0B3528] shadow-2xs cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="text-center min-w-0">
              <span className="text-[10px] font-black tracking-widest text-[#0F5B44] uppercase block">
                NIKDHARA Trip Builder
              </span>
              <h1 className="text-base font-serif font-black text-[#0B3528] leading-tight">
                Create New Trip
              </h1>
            </div>
            <button
              type="button"
              onClick={handleSaveDraftExplicit}
              className="px-3 py-1.5 rounded-full bg-white border border-[#E6D9C2] text-[11px] font-bold text-[#0B3528] flex items-center gap-1 cursor-pointer shrink-0"
            >
              <Bookmark className="w-3.5 h-3.5 text-[#0F5B44]" />
              <span>Save</span>
            </button>
          </div>

          {/* 3-Stage Pill Stepper */}
          <div className="grid grid-cols-3 gap-1.5">
            {STAGES.map((st) => {
              const isActive = stage === st.id;
              const isDone = st.id < stage;
              const Icon = st.icon;
              return (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => {
                    if (st.id <= stage || canQuickCreate) goToStage(st.id);
                  }}
                  aria-label={`Step ${st.id}: ${st.label}`}
                  className={`p-2 rounded-2xl border text-left transition-all cursor-pointer flex items-center gap-2 ${isActive
                      ? 'bg-[#0B3528] text-white border-[#0B3528] shadow-xs'
                      : isDone
                        ? 'bg-[#E8F5EF] text-[#0B3528] border-[#0F5B44]/30'
                        : 'bg-white text-[#4A5A52] border-[#E6D9C2]'
                    }`}
                >
                  <div
                    className={`w-6 h-6 rounded-xl flex items-center justify-center shrink-0 text-[10px] font-black ${isActive
                        ? 'bg-[#D4AF37] text-[#0B3528]'
                        : isDone
                          ? 'bg-[#0F5B44] text-white'
                          : 'bg-[#FAF6ED] text-[#0B3528]'
                      }`}
                  >
                    {isDone ? <Check className="w-3.5 h-3.5" /> : <Icon className="w-3.5 h-3.5" />}
                  </div>
                  <div className="min-w-0">
                    <p className="text-[11px] font-black truncate leading-tight sm:hidden">
                      {st.shortLabel}
                    </p>
                    <p className="text-[10.5px] font-black truncate leading-tight hidden sm:block">
                      {st.label}
                    </p>
                    <p
                      className={`text-[9px] truncate hidden sm:block ${isActive ? 'text-emerald-100/85' : 'text-[#556960]'
                        }`}
                    >
                      {st.subtitle}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          {saveNotice && (
            <p className="text-center text-[11px] font-bold text-[#0F5B44]">{saveNotice}</p>
          )}

          {hasSavedDraftBanner && (
            <div className="px-3 py-2 rounded-2xl bg-[#FAF1DE] border border-[#D4AF37]/50 flex items-center justify-between text-[11px]">
              <span className="font-bold text-[#0B3528]">Resumed your saved draft</span>
              <button
                type="button"
                onClick={handleDiscardDraft}
                className="text-rose-600 font-bold flex items-center gap-1 cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
                <span>Start Fresh</span>
              </button>
            </div>
          )}
        </div>
      </header>

      {/* Main Builder Content */}
      <main className="w-full max-w-xl mx-auto px-4 py-3 flex-1 space-y-4">
        {/* Live Trip Summary Strip */}
        {(draft.tripName || duration.valid || draft.destinations.length > 0) && (
          <div className="p-3 rounded-2xl bg-white border border-[#E6D9C2] shadow-2xs flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="flex items-center gap-2 min-w-0">
              <Compass className="w-4 h-4 text-[#0F5B44] shrink-0" />
              <span className="font-black text-[#0B3528] truncate">
                {draft.tripName.trim() || 'Untitled Journey'}
              </span>
            </div>
            <div className="flex items-center gap-2 text-[#0F5B44] font-bold shrink-0">
              {duration.valid && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FAF6ED] border border-[#E6D9C2]">
                  <Calendar className="w-3 h-3" />
                  {duration.days}D / {duration.nights}N
                </span>
              )}
              {draft.destinations.length > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-[#E8F5EF] text-[#0B3528]">
                  {draft.destinations.length} stop{draft.destinations.length > 1 ? 's' : ''}
                </span>
              )}
            </div>
          </div>
        )}

        {/* Stage 1: Quick Templates + Basics + Destinations */}
        {stage === 1 && (
          <div className="space-y-4">
            <div className="bg-white rounded-3xl p-3.5 border border-[#E6D9C2] shadow-2xs space-y-2">
              <p className="text-[10.5px] font-black uppercase tracking-wider text-[#0F5B44]">
                Quick Start Templates (Optional)
              </p>
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                {QUICK_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.label}
                    type="button"
                    onClick={() => applyQuickTemplate(tpl)}
                    className="px-3 py-1.5 rounded-xl bg-[#FAF6ED] hover:bg-[#F3EAD8] border border-[#E6D9C2] text-[11px] font-bold text-[#0B3528] whitespace-nowrap cursor-pointer shrink-0"
                  >
                    {tpl.label}
                  </button>
                ))}
              </div>
            </div>

            <TripEssentialsStep draft={draft} onChange={updateDraft} errors={stepErrors} />
            <DestinationSelectionStep draft={draft} onChange={updateDraft} />
          </div>
        )}

        {/* Stage 2: Budget, Style & Optional Cover */}
        {stage === 2 && (
          <div className="space-y-4">
            <BudgetPlanningStep draft={draft} onChange={updateDraft} errors={stepErrors} />
            <TravellerPreferencesStep draft={draft} onChange={updateDraft} />

            {/* Optional Cover & AI Itinerary Accordion */}
            <div className="bg-white rounded-3xl border border-[#E6D9C2] overflow-hidden">
              <button
                type="button"
                onClick={() => setShowCoverSection((v) => !v)}
                className="w-full px-4 py-3.5 flex items-center justify-between text-left cursor-pointer"
              >
                <div>
                  <p className="text-xs font-black text-[#0B3528]">Trip Cover Photo</p>
                  <p className="text-[10.5px] text-[#556960]">
                    Optional — choose a custom cover or keep the default theme
                  </p>
                </div>
                <ChevronDown
                  className={`w-4 h-4 text-[#0F5B44] transition-transform ${showCoverSection ? 'rotate-180' : ''
                    }`}
                />
              </button>
              {showCoverSection && (
                <div className="px-3 pb-3 border-t border-[#E6D9C2]/60 pt-3">
                  <TripCoverStep draft={draft} onChange={updateDraft} />
                </div>
              )}
            </div>
          </div>
        )}

        {/* Stage 3: Review & Optional Advanced Settings */}
        {stage === 3 && (
          <div className="space-y-4">
            <TripReviewStep
              draft={draft}
              onChange={updateDraft}
              onJumpToStep={(s) => goToStage(s <= 2 ? 1 : s <= 5 ? 2 : 3)}
              errors={stepErrors}
            />

            <div className="bg-white rounded-3xl border border-[#E6D9C2] overflow-hidden">
              <button
                type="button"
                onClick={() => setShowAdvancedSection((v) => !v)}
                className="w-full px-4 py-3.5 flex items-center justify-between text-left cursor-pointer"
              >
                <div className="flex items-center gap-2">
                  <SlidersHorizontal className="w-4 h-4 text-[#0F5B44]" />
                  <div>
                    <p className="text-xs font-black text-[#0B3528]">
                      Optional Safety, Offline &amp; Group Invites
                    </p>
                    <p className="text-[10.5px] text-[#556960]">
                      Emergency contact, offline mode &amp; co-travellers
                    </p>
                  </div>
                </div>
                <ChevronDown
                  className={`w-4 h-4 text-[#0F5B44] transition-transform ${showAdvancedSection ? 'rotate-180' : ''
                    }`}
                />
              </button>
              {showAdvancedSection && (
                <div className="px-3 pb-3 border-t border-[#E6D9C2]/60 pt-3">
                  <AdvancedSettingsStep draft={draft} onChange={updateDraft} />
                </div>
              )}
            </div>
          </div>
        )}
      </main>

      {/* Sticky Bottom Action Bar */}
      <footer className="sticky bottom-0 z-20 w-full bg-[#FAF5EA]/95 backdrop-blur border-t border-[#E6D9C2] py-3 px-4">
        <div className="max-w-xl mx-auto space-y-2">
          {stage < 3 ? (
            <div className="flex items-center gap-2">
              {stage > 1 && (
                <button
                  type="button"
                  onClick={handleBackStep}
                  className="px-4 py-3 rounded-2xl bg-white border border-[#E6D9C2] text-xs font-black text-[#0B3528] flex items-center gap-1.5 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back</span>
                </button>
              )}
              {canQuickCreate && (
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={handleFinalCreate}
                  className="px-4 py-3 rounded-2xl bg-[#D4AF37] text-[#0B3528] text-xs font-black flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Quick Create</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleContinue}
                className="flex-1 py-3 px-5 rounded-2xl bg-[#0B3528] hover:bg-[#0F5B44] text-white text-xs font-black flex items-center justify-center gap-1.5 shadow-sm cursor-pointer"
              >
                <span>Continue</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={isSubmitting}
              onClick={handleFinalCreate}
              className="w-full py-3.5 px-5 rounded-2xl bg-[#D97706] hover:bg-[#B45309] text-white text-sm font-black flex items-center justify-center gap-2 shadow-md cursor-pointer disabled:opacity-60"
            >
              <Check className="w-4 h-4" />
              <span>{isSubmitting ? 'Creating Your Journey...' : 'Create Trip'}</span>
            </button>
          )}
        </div>
      </footer>
    </div>
  );
};

export default CreateTripView;
