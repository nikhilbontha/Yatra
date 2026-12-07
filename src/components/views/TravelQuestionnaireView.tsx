'use client';

import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Sparkles,
} from 'lucide-react';
import {
  TRAVEL_QUESTIONNAIRE_SECTIONS,
} from '@/data/travel-questionnaire';
import {
  UserQuestionnaire,
  deriveQuestionnaireFromProfileAnswers,
  getActiveQuestionnaireSync,
  saveActiveQuestionnaire,
} from '@/lib/auth';
import { getActiveUserId } from '@/lib/user-isolation';

interface TravelQuestionnaireViewProps {
  userId?: string;
  userName?: string;
  onComplete: (questionnaire: UserQuestionnaire) => void;
  onSkip?: () => void;
}

const PREFER_NOT_TO_SAY = 'Prefer not to say';

export const TravelQuestionnaireView: React.FC<TravelQuestionnaireViewProps> = ({
  userId,
  userName,
  onComplete,
  onSkip,
}) => {
  const effectiveUserId = userId || getActiveUserId();
  const totalSteps = TRAVEL_QUESTIONNAIRE_SECTIONS.length;

  const [currentStep, setCurrentStep] = useState<number>(1);
  const [answers, setAnswers] = useState<Record<string, string | string[]>>(() => {
    const existing = getActiveQuestionnaireSync(effectiveUserId);
    return existing?.profileAnswers ? { ...existing.profileAnswers } : {};
  });
  const [completedSteps, setCompletedSteps] = useState<number[]>(() => {
    const existing = getActiveQuestionnaireSync(effectiveUserId);
    return existing?.completedSteps ? [...existing.completedSteps] : [];
  });
  const [stateFilter, setStateFilter] = useState<Record<string, string>>({});
  const [saveBadge, setSaveBadge] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const section =
    TRAVEL_QUESTIONNAIRE_SECTIONS.find((s) => s.step === currentStep) ||
    TRAVEL_QUESTIONNAIRE_SECTIONS[0];

  const persistProgress = async (
    nextAnswers: Record<string, string | string[]>,
    nextCompletedSteps: number[],
    showSavedToast = true
  ): Promise<UserQuestionnaire> => {
    const existing = getActiveQuestionnaireSync(effectiveUserId);
    const derived = deriveQuestionnaireFromProfileAnswers(nextAnswers, existing);
    derived.completedSteps = Array.from(new Set(nextCompletedSteps)).sort((a, b) => a - b);
    await saveActiveQuestionnaire(derived, effectiveUserId);
    if (showSavedToast) {
      setSaveBadge('Progress saved');
      setTimeout(() => setSaveBadge(null), 1800);
    }
    return derived;
  };

  // Auto-save when switching steps
  useEffect(() => {
    const timer = setTimeout(() => {
      persistProgress(answers, completedSteps, false).catch(() => {});
    }, 350);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [answers]);

  const handleSingleSelect = (qId: string, option: string) => {
    setAnswers((prev) => {
      const current = prev[qId];
      if (current === option) {
        const next = { ...prev };
        delete next[qId];
        return next;
      }
      return { ...prev, [qId]: option };
    });
  };

  const handleMultiSelect = (qId: string, option: string) => {
    setAnswers((prev) => {
      if (option === PREFER_NOT_TO_SAY) {
        return prev[qId] === PREFER_NOT_TO_SAY
          ? (() => {
              const next = { ...prev };
              delete next[qId];
              return next;
            })()
          : { ...prev, [qId]: PREFER_NOT_TO_SAY };
      }

      const existing = Array.isArray(prev[qId]) ? (prev[qId] as string[]) : [];
      const exists = existing.includes(option);
      const updated = exists
        ? existing.filter((item) => item !== option)
        : [...existing, option];

      if (updated.length === 0) {
        const next = { ...prev };
        delete next[qId];
        return next;
      }
      return { ...prev, [qId]: updated };
    });
  };

  const handleTextChange = (qId: string, value: string) => {
    setAnswers((prev) => ({
      ...prev,
      [qId]: value,
    }));
  };

  const handleContinue = async () => {
    setIsSaving(true);
    try {
      const nextCompleted = Array.from(new Set([...completedSteps, currentStep]));
      setCompletedSteps(nextCompleted);
      const saved = await persistProgress(answers, nextCompleted, true);
      if (currentStep < totalSteps) {
        setCurrentStep((s) => s + 1);
      } else {
        onComplete(saved);
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleBack = async () => {
    await persistProgress(answers, completedSteps, false);
    if (currentStep > 1) {
      setCurrentStep((s) => s - 1);
    } else if (onSkip) {
      onSkip();
    }
  };

  const handleSkipAll = async () => {
    setIsSaving(true);
    try {
      const saved = await persistProgress(answers, completedSteps, false);
      if (onSkip) {
        onSkip();
      } else {
        onComplete(saved);
      }
    } finally {
      setIsSaving(false);
    }
  };

  const answeredCountInSection = section.questions.filter((q) => {
    const val = answers[q.id];
    if (Array.isArray(val)) return val.length > 0;
    return typeof val === 'string' && val.trim().length > 0;
  }).length;

  return (
    <div className="min-h-[92vh] flex items-center justify-center p-2.5 sm:p-5 bg-[#FAF5EA]/80">
      <div className="w-full max-w-[480px] rounded-[28px] border border-[#d4a359]/60 bg-[#FFFBF2] shadow-[0_24px_60px_-15px_rgba(11,53,40,0.28)] overflow-hidden flex flex-col">
        {/* Top Scenic NIKDHARA Hero Header */}
        <div className="relative h-40 sm:h-44 overflow-hidden bg-[#0B3528]">
          <img
            src="/images/temple-hero.jpg"
            alt="NIKDHARA Sacred Bharat Landscape"
            className="absolute inset-0 w-full h-full object-cover object-center opacity-60 scale-105"
          />
          <div
            className="absolute inset-0"
            style={{
              background:
                'linear-gradient(180deg, rgba(250,245,234,0.92) 0%, rgba(250,245,234,0.74) 50%, rgba(11,53,40,0.6) 100%)',
            }}
          />

          {/* Top Bar Controls: Back & Skip */}
          <div className="relative z-20 flex items-center justify-between px-4 pt-3.5">
            <button
              type="button"
              onClick={handleBack}
              aria-label="Back"
              className="w-8 h-8 rounded-full bg-[#0B3528] text-white flex items-center justify-center shadow-sm hover:bg-[#134e3c] cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2">
              {saveBadge && (
                <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-[#0B3528] text-[10px] font-bold">
                  {saveBadge}
                </span>
              )}
              <button
                type="button"
                onClick={handleSkipAll}
                className="px-3 py-1 rounded-full bg-white/85 hover:bg-white text-[#0B3528] text-xs font-black border border-[#d4a359]/50 shadow-2xs cursor-pointer"
              >
                Skip
              </button>
            </div>
          </div>

          {/* Center Brand */}
          <div className="relative z-10 flex flex-col items-center text-center -mt-2 px-4">
            <svg className="w-9 h-5 text-[#0c4030]" viewBox="0 0 100 45" fill="none" aria-hidden="true">
              <path
                d="M10 40 L35 15 L50 28 L72 8 L95 40 Z"
                stroke="#0c4030"
                strokeWidth="4.5"
                fill="none"
              />
              <path d="M72 8 L72 2" stroke="#d97706" strokeWidth="3" />
              <path d="M72 2 Q78 4 82 2 Q78 8 72 7 Z" fill="#ea580c" />
            </svg>
            <h1 className="text-2xl font-black text-[#0B3528] tracking-[0.12em] font-serif leading-none mt-0.5">
              NIKDHARA
            </h1>
            <p className="text-[10px] font-bold text-[#2b4c3f] tracking-[0.09em] uppercase mt-1">
              The Journey Through Every Landscape of Bharat
            </p>
            <div className="flex items-center gap-2 mt-1.5">
              <span className="w-6 h-[1px] bg-[#d4a359]" />
              <span className="text-[11px] leading-none text-[#b47b18]">🪷</span>
              <span className="w-6 h-[1px] bg-[#d4a359]" />
            </div>
          </div>
        </div>

        {/* Cream Questionnaire Card */}
        <div className="relative -mt-5 z-20 bg-[#FFFBF2] rounded-t-[26px] border-t border-[#e6d9c2] px-4 sm:px-5 pt-4 pb-3 space-y-3.5">
          {/* Step Progress Header */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-[11px] font-bold text-[#4b6057]">
              <span>
                Step {currentStep} of {totalSteps}
              </span>
              <span>
                {answeredCountInSection}/{section.questions.length} answered (Optional)
              </span>
            </div>

            {/* 8-Step Segmented Progress Bar */}
            <div className="grid grid-cols-8 gap-1.5" role="tablist" aria-label="Questionnaire Steps">
              {TRAVEL_QUESTIONNAIRE_SECTIONS.map((sec) => {
                const isActive = sec.step === currentStep;
                const isDone = completedSteps.includes(sec.step);
                return (
                  <button
                    key={sec.id}
                    type="button"
                    onClick={() => setCurrentStep(sec.step)}
                    title={`Step ${sec.step}: ${sec.title}`}
                    aria-label={`Step ${sec.step}: ${sec.title}`}
                    className={`h-2 rounded-full transition-all cursor-pointer ${
                      isActive
                        ? 'bg-[#0B3528] ring-2 ring-[#d4a359]/60'
                        : isDone
                        ? 'bg-[#167946]'
                        : 'bg-[#E6D9C2] hover:bg-[#d4c3a3]'
                    }`}
                  />
                );
              })}
            </div>
          </div>

          {/* Section Title */}
          <div className="text-center space-y-0.5">
            <h2 className="text-xl font-serif font-black text-[#0B3528]">{section.title}</h2>
            <p className="text-xs text-[#4b6057] font-medium">
              {userName && currentStep === 1
                ? `Welcome ${userName.split(' ')[0]}! ${section.subtitle}`
                : section.subtitle}
            </p>
          </div>

          {/* Section Questions List */}
          <div className="space-y-3 max-h-[52vh] overflow-y-auto pr-1">
            {section.questions.map((q) => {
              const currentVal = answers[q.id];
              const isMulti = q.mode === 'multi';
              const isStateQuestion =
                q.id === 'q51_visited_states' || q.id === 'q52_wishlist_states';
              const query = (stateFilter[q.id] || '').trim().toLowerCase();
              const visibleOptions = (q.options || []).filter((opt) =>
                query ? opt.toLowerCase().includes(query) : true
              );

              return (
                <div
                  key={q.id}
                  className="rounded-2xl border border-[#e6d9c2] bg-white/90 p-3 space-y-2 shadow-2xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs font-black text-[#0B3528] leading-snug">
                      {q.number}. {q.prompt}
                    </p>
                    <span
                      className={`shrink-0 px-2 py-0.5 rounded-full text-[9.5px] font-bold ${
                        isMulti
                          ? 'bg-emerald-50 text-[#0F5B44] border border-emerald-200'
                          : 'bg-[#FAF6ED] text-[#5f7268] border border-[#E6D9C2]'
                      }`}
                    >
                      {isMulti ? 'Select all that apply' : 'Optional'}
                    </span>
                  </div>

                  {/* TEXT INPUT */}
                  {q.mode === 'text' && (
                    <div className="space-y-1.5">
                      <input
                        type="text"
                        value={
                          typeof currentVal === 'string' && currentVal !== PREFER_NOT_TO_SAY
                            ? currentVal
                            : ''
                        }
                        onChange={(e) => handleTextChange(q.id, e.target.value)}
                        placeholder={q.placeholder || 'Type your answer...'}
                        className="w-full px-3 py-2 rounded-xl border border-[#dfd2ba] bg-[#FFFDF9] text-xs font-medium text-[#192722] focus:outline-none focus:ring-2 focus:ring-[#0B3528]/20"
                      />
                    </div>
                  )}

                  {/* STATE FILTER FOR 36 STATES/UTS */}
                  {isStateQuestion && (
                    <input
                      type="text"
                      value={stateFilter[q.id] || ''}
                      onChange={(e) =>
                        setStateFilter((prev) => ({ ...prev, [q.id]: e.target.value }))
                      }
                      placeholder="Filter states / UTs..."
                      className="w-full px-2.5 py-1.5 rounded-lg border border-[#E6D9C2] bg-[#FAF6ED]/60 text-[11px]"
                    />
                  )}

                  {/* MULTI-SELECT OPTIONS */}
                  {isMulti && (
                    <div
                      className={`grid gap-1.5 ${
                        isStateQuestion
                          ? 'grid-cols-2 max-h-36 overflow-y-auto pr-0.5'
                          : 'grid-cols-1 sm:grid-cols-2'
                      }`}
                    >
                      {visibleOptions.map((opt) => {
                        const selected =
                          Array.isArray(currentVal) && currentVal.includes(opt);
                        return (
                          <button
                            key={opt}
                            type="button"
                            onClick={() => handleMultiSelect(q.id, opt)}
                            className={`px-2.5 py-2 rounded-xl border text-left text-[11px] font-bold flex items-center justify-between gap-2 transition-all cursor-pointer ${
                              selected
                                ? 'bg-[#E8F5EF] text-[#0B3528] border-[#0F5B44] shadow-2xs'
                                : 'bg-[#FAF6ED]/60 text-[#2b4c3f] border-[#E6D9C2] hover:bg-[#FAF6ED]'
                            }`}
                          >
                            <span className="leading-tight">{opt}</span>
                            <span
                              className={`w-4 h-4 rounded-md flex items-center justify-center shrink-0 border ${
                                selected
                                  ? 'bg-[#0B3528] border-[#0B3528] text-white'
                                  : 'bg-white border-[#cbb998]'
                              }`}
                            >
                              {selected && <Check className="w-3 h-3 stroke-[2.5]" />}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* SINGLE-SELECT OPTIONS */}
                  {q.mode === 'single' && (
                    <div className="space-y-1.5">
                      {visibleOptions.map((opt) => {
                        const selected = currentVal === opt;
                        return (
                          <button
                            key={opt}
                            type="button"
                            onClick={() => handleSingleSelect(q.id, opt)}
                            className={`w-full px-3 py-2 rounded-xl border text-left text-[11px] font-bold flex items-center justify-between gap-2 transition-all cursor-pointer ${
                              selected
                                ? 'bg-[#E8F5EF] text-[#0B3528] border-[#0F5B44]'
                                : 'bg-[#FAF6ED]/50 text-[#2b4c3f] border-[#E6D9C2] hover:bg-[#FAF6ED]'
                            }`}
                          >
                            <span>{opt}</span>
                            <span
                              className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                                selected ? 'border-[#0B3528]' : 'border-[#cbb998]'
                              }`}
                            >
                              {selected && <span className="w-2 h-2 rounded-full bg-[#0B3528]" />}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* PREFER NOT TO SAY */}
                  {q.allowPreferNotToSay && (
                    <div className="pt-0.5 flex justify-end">
                      <button
                        type="button"
                        onClick={() =>
                          isMulti
                            ? handleMultiSelect(q.id, PREFER_NOT_TO_SAY)
                            : handleSingleSelect(q.id, PREFER_NOT_TO_SAY)
                        }
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full border transition-all cursor-pointer ${
                          currentVal === PREFER_NOT_TO_SAY
                            ? 'bg-[#0B3528] text-white border-[#0B3528]'
                            : 'text-[#5f7268] border-transparent hover:border-[#E6D9C2]'
                        }`}
                      >
                        {PREFER_NOT_TO_SAY}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Bottom Navigation Bar */}
          <div className="flex items-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={handleBack}
              className="px-4 py-2.5 rounded-xl bg-white hover:bg-[#FAF6ED] border border-[#dfd2ba] text-[#0B3528] text-xs font-black flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back</span>
            </button>
            <button
              type="button"
              onClick={handleContinue}
              disabled={isSaving}
              className="flex-1 py-2.5 rounded-xl bg-[#0B3528] hover:bg-[#114a38] text-white text-xs font-black shadow-md shadow-[#0B3528]/20 flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
            >
              {currentStep === totalSteps ? (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Complete Profile</span>
                </>
              ) : (
                <>
                  <span>Continue</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </div>
        </div>

        {/* Bottom Heritage Silhouette */}
        <div className="relative h-12 w-full overflow-hidden bg-[#FFFBF2] pointer-events-none select-none">
          <img
            src="/images/temple-silhouette-clean.png"
            alt=""
            aria-hidden="true"
            className="w-full h-full object-cover object-bottom opacity-45"
          />
          <div className="absolute inset-x-0 top-0 h-4 bg-gradient-to-b from-[#FFFBF2] to-transparent" />
        </div>
      </div>
    </div>
  );
};

export default TravelQuestionnaireView;
