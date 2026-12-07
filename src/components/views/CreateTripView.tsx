'use client';

import React, { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, Bookmark, Check, Trash2 } from 'lucide-react';
import type { CreateCustomTripParams } from '@/lib/db';
import {
  createDefaultTripDraft,
  DraftPersistenceService,
  validateWizardStep,
  type TripDraft,
  type WizardStepNumber,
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

const TOTAL_STEPS: WizardStepNumber[] = [1, 2, 3, 4, 5, 6, 7];

export const CreateTripView: React.FC<CreateTripViewProps> = ({ onBack, onCreateTrip }) => {
  const [draft, setDraft] = useState<TripDraft>(() => createDefaultTripDraft());
  const [hasSavedDraftBanner, setHasSavedDraftBanner] = useState(false);
  const [stepErrors, setStepErrors] = useState<string[]>([]);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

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
    setSaveNotice(`Draft saved at ${new Date(saved.updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`);
    setTimeout(() => setSaveNotice(null), 2600);
  };

  const handleDiscardDraft = () => {
    DraftPersistenceService.clear();
    setDraft(createDefaultTripDraft());
    setHasSavedDraftBanner(false);
    setStepErrors([]);
  };

  const goToStep = (nextStep: WizardStepNumber) => {
    setStepErrors([]);
    updateDraft({ currentStep: nextStep });
    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleContinue = () => {
    const errs = validateWizardStep(draft.currentStep, draft);
    if (errs.length > 0) {
      setStepErrors(errs);
      return;
    }
    if (draft.currentStep < 7) {
      goToStep((draft.currentStep + 1) as WizardStepNumber);
    }
  };

  const handleBackStep = () => {
    if (draft.currentStep > 1) {
      goToStep((draft.currentStep - 1) as WizardStepNumber);
    } else {
      onBack();
    }
  };

  const handleFinalCreate = async () => {
    if (isSubmitting) return;
    const errs = validateWizardStep(7, draft);
    if (errs.length > 0) {
      setStepErrors(errs);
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

  return (
    <div className="relative min-h-screen bg-[#FAF5EA] text-[#192722] flex flex-col justify-between overflow-x-hidden">
      {/* Top NIKDHARA 7-Step Header */}
      <header className="w-full max-w-xl mx-auto px-4 pt-3 pb-2 space-y-2.5">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={handleBackStep}
            aria-label="Back"
            className="w-9 h-9 rounded-full bg-white border border-[#E6D9C2] flex items-center justify-center text-[#0B3528] shadow-2xs cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="text-center">
            <span className="text-[11px] font-black tracking-widest text-[#0B3528] uppercase block">
              NIKDHARA
            </span>
            <h1 className="text-sm font-serif font-black text-[#0B3528]">Create New Trip</h1>
          </div>
          <button
            type="button"
            onClick={handleSaveDraftExplicit}
            className="px-2.5 py-1.5 rounded-full bg-white border border-[#E6D9C2] text-[10.5px] font-bold text-[#0B3528] flex items-center gap-1 cursor-pointer"
          >
            <Bookmark className="w-3 h-3 text-[#0F5B44]" />
            <span>Draft</span>
          </button>
        </div>

        {/* 7-Step Progress Indicator */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-1 px-2">
            {TOTAL_STEPS.map((s) => {
              const done = s < draft.currentStep;
              const current = s === draft.currentStep;
              return (
                <React.Fragment key={s}>
                  <button
                    type="button"
                    onClick={() => {
                      if (s <= draft.currentStep) goToStep(s);
                    }}
                    aria-label={`Step ${s}`}
                    className={`w-6 h-6 rounded-full text-[10px] font-black flex items-center justify-center transition-all ${
                      current
                        ? 'bg-[#0B3528] text-white ring-2 ring-[#D4AF37]'
                        : done
                        ? 'bg-[#0F5B44] text-white cursor-pointer'
                        : 'bg-white border border-[#E6D9C2] text-gray-400'
                    }`}
                  >
                    {done ? <Check className="w-3 h-3" /> : s}
                  </button>
                  {s < 7 && (
                    <div
                      className={`flex-1 h-0.5 rounded-full ${
                        s < draft.currentStep ? 'bg-[#0F5B44]' : 'bg-[#E6D9C2]'
                      }`}
                    />
                  )}
                </React.Fragment>
              );
            })}
          </div>
          <p className="text-center text-[11px] font-bold text-[#4A5A52]">
            Step {draft.currentStep} of 7
            {saveNotice && <span className="ml-2 text-[#0F5B44]">• {saveNotice}</span>}
          </p>
        </div>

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
      </header>

      {/* Active Step Content */}
      <main className="w-full max-w-xl mx-auto px-4 py-2 flex-1">
        {draft.currentStep === 1 && (
          <TripEssentialsStep draft={draft} onChange={updateDraft} errors={stepErrors} />
        )}
        {draft.currentStep === 2 && (
          <DestinationSelectionStep draft={draft} onChange={updateDraft} />
        )}
        {draft.currentStep === 3 && (
          <TravellerPreferencesStep draft={draft} onChange={updateDraft} />
        )}
        {draft.currentStep === 4 && (
          <BudgetPlanningStep draft={draft} onChange={updateDraft} errors={stepErrors} />
        )}
        {draft.currentStep === 5 && <TripCoverStep draft={draft} onChange={updateDraft} />}
        {draft.currentStep === 6 && <AdvancedSettingsStep draft={draft} onChange={updateDraft} />}
        {draft.currentStep === 7 && (
          <TripReviewStep
            draft={draft}
            onChange={updateDraft}
            onJumpToStep={goToStep}
            errors={stepErrors}
          />
        )}
      </main>

      {/* Bottom Wizard Navigation */}
      <footer className="sticky bottom-0 z-20 w-full bg-[#FAF5EA]/95 backdrop-blur border-t border-[#E6D9C2] py-3 px-4">
        <div className="max-w-xl mx-auto space-y-2">
          {draft.currentStep < 7 ? (
            <div className="flex items-center gap-2.5">
              {draft.currentStep === 1 ? (
                <button
                  type="button"
                  onClick={handleSaveDraftExplicit}
                  className="px-4 py-3 rounded-2xl bg-white border border-[#E6D9C2] text-xs font-black text-[#0B3528] flex items-center gap-1.5 cursor-pointer"
                >
                  <Bookmark className="w-3.5 h-3.5 text-[#0F5B44]" />
                  <span>Save Draft</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleBackStep}
                  className="px-5 py-3 rounded-2xl bg-white border border-[#E6D9C2] text-xs font-black text-[#0B3528] flex items-center gap-1.5 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back</span>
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
            <div className="space-y-2">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={handleFinalCreate}
                className="w-full py-3.5 px-5 rounded-2xl bg-[#D97706] hover:bg-[#B45309] text-white text-sm font-black flex items-center justify-center gap-2 shadow-md cursor-pointer disabled:opacity-60"
              >
                <Check className="w-4 h-4" />
                <span>{isSubmitting ? 'Creating Your Journey...' : 'Create Trip'}</span>
              </button>
              <div className="flex items-center justify-center gap-6 text-xs font-bold text-[#0B3528]">
                <button type="button" onClick={handleBackStep} className="hover:underline cursor-pointer">
                  ← Go Back
                </button>
                <button type="button" onClick={handleSaveDraftExplicit} className="hover:underline cursor-pointer">
                  Save as Draft
                </button>
              </div>
            </div>
          )}
        </div>
      </footer>
    </div>
  );
};

export default CreateTripView;
