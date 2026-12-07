'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  Calendar,
  CheckCircle2,
  Compass,
  History,
  IndianRupee,
  Loader2,
  MapPin,
  MessageSquare,
  Mic,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldAlert,
  Sparkles,
  Trash2,
  Users,
  Wallet,
  ArrowRight,
  Check,
  AlertTriangle,
  Backpack,
} from 'lucide-react';
import {
  AiChatMessage,
  AiHistoryEntry,
  applyConversationalModification,
  deleteAiHistoryEntry,
  extractRequirementsFromQuery,
  loadAiHistory,
  ProposedAiTripPlan,
  regenerateSingleAiDay,
  researchAndGeneratePlan,
  saveAiHistoryEntry,
} from '@/lib/ai-planner';
import {
  AiPlannerAnswers,
  AiPlannerDraftService,
  createDefaultAiPlannerAnswers,
  getAiPlannerReadiness,
} from '@/lib/ai-planner-types';
import { getEffectiveDestinationImageUrl } from '@/lib/destination-image-engine';
import { createCustomTrip } from '@/lib/db';
import { AiPlannerWizard } from './AiPlannerWizard';

export interface AiAssistantViewProps {
  onTripCreated?: (tripId: string) => void;
}

type AiTab = 'chat' | 'wizard' | 'plan' | 'history';

const SUGGESTED_PROMPTS = [
  'Plan a 5-day temple trip from Hyderabad to Tamil Nadu under ₹8,000 using sleeper trains',
  'Plan a 4-day family trip to Tirupati & Srisailam from Hyderabad',
  'Suggest a 6-day Kerala nature & backwaters trip for 2 adults',
  'Plan a 3-day solo heritage trip to Hampi under ₹6,000',
];

export const AiAssistantView: React.FC<AiAssistantViewProps> = ({ onTripCreated }) => {
  const [activeTab, setActiveTab] = useState<AiTab>('chat');
  const [answers, setAnswers] = useState<AiPlannerAnswers>(() => {
    return AiPlannerDraftService.load() || createDefaultAiPlannerAnswers();
  });
  const [chatInput, setChatInput] = useState('');
  const [messages, setMessages] = useState<AiChatMessage[]>([
    {
      id: 'welcome-msg',
      role: 'assistant',
      text: 'Namaste! I am NIKDHARA AI Travel Assistant. Tell me where you want to travel, your starting city, days, and budget — I will ask only what is missing and then build a real-data itinerary using verified temple timings, live road distances, and weather.',
      timestamp: new Date().toISOString(),
    },
  ]);
  const [currentPlan, setCurrentPlan] = useState<ProposedAiTripPlan | null>(null);
  const [history, setHistory] = useState<AiHistoryEntry[]>([]);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [confirmSaveOpen, setConfirmSaveOpen] = useState(false);
  const [saveSuccessMsg, setSaveSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isListening, setIsListening] = useState(false);
  const [sessionId, setSessionId] = useState<string>(() => `ai-session-${Date.now()}`);

  const chatEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setHistory(loadAiHistory());
  }, []);

  useEffect(() => {
    AiPlannerDraftService.save(answers);
  }, [answers]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const readiness = useMemo(() => getAiPlannerReadiness(answers), [answers]);

  const handlePatchAnswers = (patch: Partial<AiPlannerAnswers>) => {
    setAnswers((prev) => ({
      ...prev,
      ...patch,
      updatedAt: new Date().toISOString(),
    }));
  };

  const handleGenerateFromAnswers = async (overrideAnswers?: AiPlannerAnswers) => {
    const target = overrideAnswers || answers;
    setIsGenerating(true);
    setErrorMsg(null);
    setSaveSuccessMsg(null);
    try {
      const plan = await researchAndGeneratePlan(target);
      setCurrentPlan(plan);
      setActiveTab('plan');
      const nextHistory = saveAiHistoryEntry({
        id: sessionId,
        title: plan.title,
        createdAt: new Date().toISOString(),
        messages,
        plan,
      });
      setHistory(nextHistory);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to generate itinerary.');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleSendChat = async (customText?: string) => {
    const text = (customText ?? chatInput).trim();
    if (!text || isGenerating) return;
    setChatInput('');
    setErrorMsg(null);

    const userMsg: AiChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text,
      timestamp: new Date().toISOString(),
    };

    // Check if user is asking to modify an already-generated plan
    const isModification =
      currentPlan &&
      /\b(reduce|extend|make it|budget|below|under|add |remove |replace|switch|change|relax|slower|faster)\b/i.test(text);

    if (isModification && currentPlan) {
      const modified = applyConversationalModification(currentPlan, text);
      setCurrentPlan(modified);
      const botMsg: AiChatMessage = {
        id: `a-${Date.now() + 1}`,
        role: 'assistant',
        text: `Updated your plan "${modified.title}" (${modified.durationDays} days · ${modified.transportMode} · Est. ₹${modified.estimatedBudget.toLocaleString('en-IN')}). Switch to Generated Plan to inspect the updated day cards.`,
        timestamp: new Date().toISOString(),
        attachedPlanId: modified.id,
      };
      const nextMsgs = [...messages, userMsg, botMsg];
      setMessages(nextMsgs);
      setHistory(
        saveAiHistoryEntry({
          id: sessionId,
          title: modified.title,
          createdAt: new Date().toISOString(),
          messages: nextMsgs,
          plan: modified,
        })
      );
      return;
    }

    // Extract requirements from natural language
    const { updated, extractedFields, missingQuestions } = extractRequirementsFromQuery(text, answers);
    setAnswers(updated);

    const updatedReadiness = getAiPlannerReadiness(updated);
    const hasCoreRoute =
      Boolean(updated.startingFrom.trim()) &&
      (updated.destinations.length > 0 || Boolean(updated.targetStateOrRegion.trim()));

    if (hasCoreRoute && updatedReadiness.ready && missingQuestions.length === 0) {
      const ackMsg: AiChatMessage = {
        id: `a-${Date.now() + 1}`,
        role: 'assistant',
        text: `Got it! Researching real road routes, weather & verified temple timings for your ${updated.durationDays}-day trip from ${updated.startingFrom}...`,
        timestamp: new Date().toISOString(),
        extractedFields,
      };
      const nextMsgs = [...messages, userMsg, ackMsg];
      setMessages(nextMsgs);
      await handleGenerateFromAnswers(updated);
    } else {
      const summaryLine =
        extractedFields.length > 0
          ? `Understood: ${extractedFields.join(' · ')}.`
          : 'Thanks! Let us narrow down a few trip details before I build the plan.';
      const askLine =
        missingQuestions.length > 0
          ? `Before I generate the itinerary, please clarify:\n• ${missingQuestions.join('\n• ')}`
          : 'You can click "Generate Plan Now" below or fill remaining steps in the 9-Step Planner.';

      const botMsg: AiChatMessage = {
        id: `a-${Date.now() + 1}`,
        role: 'assistant',
        text: `${summaryLine}\n\n${askLine}`,
        timestamp: new Date().toISOString(),
        extractedFields,
        missingQuestions,
      };
      setMessages((prev) => [...prev, userMsg, botMsg]);
    }
  };

  const handleVoiceInput = () => {
    if (typeof window === 'undefined') return;
    const SpeechRecognition =
      (window as unknown as { SpeechRecognition?: new () => any; webkitSpeechRecognition?: new () => any })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => any }).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setErrorMsg('Voice input is not supported in this browser. Please type your request.');
      return;
    }
    const recognition = new SpeechRecognition();
    recognition.lang = 'en-IN';
    recognition.interimResults = false;
    setIsListening(true);
    recognition.onresult = (event: any) => {
      const transcript = event?.results?.[0]?.[0]?.transcript;
      if (transcript) setChatInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
      setIsListening(false);
    };
    recognition.onerror = () => setIsListening(false);
    recognition.onend = () => setIsListening(false);
    recognition.start();
  };

  const handleRegenerateDay = (dayNumber: number) => {
    if (!currentPlan) return;
    const refreshed = regenerateSingleAiDay(currentPlan, dayNumber);
    setCurrentPlan(refreshed);
    setHistory(
      saveAiHistoryEntry({
        id: sessionId,
        title: refreshed.title,
        createdAt: new Date().toISOString(),
        messages,
        plan: refreshed,
      })
    );
  };

  const handleSaveToMyTrips = async () => {
    if (!currentPlan || isSaving) return;
    setIsSaving(true);
    setErrorMsg(null);
    try {
      const primaryDest = currentPlan.days[0]?.primaryDestination;
      const coverImage = primaryDest ? getEffectiveDestinationImageUrl(primaryDest) : undefined;
      const uniqueStops = Array.from(
        new Map(currentPlan.days.map((d) => [d.primaryDestination.id, d.primaryDestination])).values()
      );
      const created = await createCustomTrip({
        title: currentPlan.title,
        origin: currentPlan.origin,
        destination: currentPlan.destinationSummary,
        startDate: currentPlan.startDate,
        endDate: currentPlan.endDate,
        totalBudget: currentPlan.budgetBreakdown.userBudget,
        emergencyReserve: currentPlan.budgetBreakdown.reserve,
        travelStyle: currentPlan.travelStyle,
        tripType: currentPlan.tripType,
        description: currentPlan.rationale,
        coverImage,
        tripSource: 'yatra',
        status: 'planning',
        selectedDestinations: uniqueStops.map((d) => ({
          id: d.id,
          name: d.name,
          state: d.state,
          district: d.district || d.state,
          category: d.category,
          coordinates: d.coordinates,
        })),
        wizardMeta: {
          generatedBy: 'nikdhara-ai-assistant',
          routeDistanceKm: currentPlan.routeDistanceKm,
          routeSource: currentPlan.routeSource,
          weatherSource: currentPlan.weatherSource,
          estimatedBudget: currentPlan.estimatedBudget,
        },
        generateAiItinerary: true,
      });
      setConfirmSaveOpen(false);
      setSaveSuccessMsg(`Saved "${created.title}" to My Trips!`);
      if (onTripCreated) {
        onTripCreated(created.id);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save trip to My Trips.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleResetAll = () => {
    const fresh = createDefaultAiPlannerAnswers();
    AiPlannerDraftService.clear();
    setAnswers(fresh);
    setCurrentPlan(null);
    setSaveSuccessMsg(null);
    setErrorMsg(null);
    setSessionId(`ai-session-${Date.now()}`);
    setMessages([
      {
        id: `welcome-${Date.now()}`,
        role: 'assistant',
        text: 'Started a fresh planning session. Tell me where you want to go or use the 9-Step Planner!',
        timestamp: new Date().toISOString(),
      },
    ]);
    setActiveTab('chat');
  };

  return (
    <div className="min-h-screen bg-[#FAF6ED] text-[#0B3528] pb-24">
      {/* Top Hero Banner */}
      <div className="bg-gradient-to-r from-[#0B3528] via-[#0F5B44] to-[#0B3528] text-white px-4 sm:px-6 py-5 shadow-md">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-[#D4AF37]/20 border border-[#D4AF37]/50 flex items-center justify-center shrink-0">
              <Bot className="w-6 h-6 text-[#D4AF37]" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl sm:text-2xl font-bold tracking-tight">NIKDHARA AI Travel Assistant</h1>
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#D4AF37] text-[#0B3528]">
                  Real Data
                </span>
              </div>
              <p className="text-xs sm:text-sm text-emerald-100/90 mt-0.5">
                Ask-before-planning companion · Live OSRM routes, Open-Meteo weather & verified temple timings
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 self-start sm:self-auto">
            <button
              type="button"
              onClick={handleResetAll}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-medium transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              New Chat
            </button>
          </div>
        </div>

        {/* 4 Integrated Navigation Tabs */}
        <div className="max-w-6xl mx-auto mt-4 flex flex-wrap gap-2">
          {(
            [
              { id: 'chat', label: 'AI Chat', icon: MessageSquare },
              { id: 'wizard', label: `9-Step Planner (${answers.currentStep}/9)`, icon: Compass },
              {
                id: 'plan',
                label: currentPlan ? `Generated Plan (${currentPlan.durationDays}d)` : 'Generated Plan',
                icon: Sparkles,
              },
              { id: 'history', label: `My AI History (${history.length})`, icon: History },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all ${
                  active
                    ? 'bg-[#FAF6ED] text-[#0B3528] shadow-sm'
                    : 'bg-white/10 text-emerald-50 hover:bg-white/20'
                }`}
              >
                <Icon className="w-4 h-4" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Content Area */}
      <div className="max-w-6xl mx-auto px-3 sm:px-6 pt-5">
        {errorMsg && (
          <div className="mb-4 rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800 flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {saveSuccessMsg && (
          <div className="mb-4 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 flex items-center justify-between gap-2">
            <span className="flex items-center gap-2 font-medium">
              <CheckCircle2 className="w-4 h-4 text-emerald-700" />
              {saveSuccessMsg}
            </span>
          </div>
        )}

        {/* TAB 1: AI CHAT */}
        {activeTab === 'chat' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            {/* Left/Main Chat Column */}
            <div className="lg:col-span-2 bg-white rounded-2xl border border-[#E5DEC9] shadow-sm flex flex-col min-h-[520px]">
              <div className="p-4 border-b border-[#EFE8D6] flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-bold text-base text-[#0B3528]">Conversational Trip Planner</h2>
                  <p className="text-xs text-[#5B6D65]">
                    Share what you know — I remember your answers and ask only missing details.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleGenerateFromAnswers()}
                  disabled={isGenerating}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0F5B44] hover:bg-[#0B3528] text-white text-xs font-semibold disabled:opacity-60"
                >
                  {isGenerating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                  Generate Plan Now
                </button>
              </div>

              {/* Messages */}
              <div className="flex-1 overflow-y-auto p-4 space-y-3 max-h-[420px]">
                {messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm whitespace-pre-line ${
                        msg.role === 'user'
                          ? 'bg-[#0F5B44] text-white rounded-br-sm'
                          : 'bg-[#FAF6ED] border border-[#E5DEC9] text-[#0B3528] rounded-bl-sm'
                      }`}
                    >
                      {msg.text}
                      {msg.extractedFields && msg.extractedFields.length > 0 && (
                        <div className="mt-2 pt-2 border-t border-[#E5DEC9]/70 flex flex-wrap gap-1.5">
                          {msg.extractedFields.map((f) => (
                            <span
                              key={f}
                              className="text-[11px] px-2 py-0.5 rounded-full bg-emerald-100 text-[#0B3528] font-medium"
                            >
                              ✓ {f}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
                <div ref={chatEndRef} />
              </div>

              {/* Suggested Prompts */}
              <div className="px-4 py-2 border-t border-[#F4EFE2] flex gap-2 overflow-x-auto">
                {SUGGESTED_PROMPTS.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => handleSendChat(p)}
                    className="shrink-0 text-xs px-3 py-1.5 rounded-full bg-[#FAF6ED] hover:bg-[#EFE7D4] border border-[#E5DEC9] text-[#0B3528] transition-colors"
                  >
                    {p}
                  </button>
                ))}
              </div>

              {/* Input Bar */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSendChat();
                }}
                className="p-3 border-t border-[#EFE8D6] flex items-center gap-2"
              >
                <input
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder={
                    currentPlan
                      ? 'Ask to modify plan (e.g. "reduce to 3 days", "add Madurai", "budget below ₹6,000")...'
                      : 'e.g. Plan a 5-day temple trip from Hyderabad to Tamil Nadu under ₹8,000...'
                  }
                  className="flex-1 rounded-xl border border-[#D8CEB8] bg-[#FAF6ED] px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#0F5B44]"
                />
                <button
                  type="button"
                  onClick={handleVoiceInput}
                  title="Voice input"
                  className={`p-2.5 rounded-xl border transition-colors ${
                    isListening
                      ? 'bg-red-100 border-red-400 text-red-700'
                      : 'bg-[#FAF6ED] border-[#D8CEB8] text-[#0B3528] hover:bg-[#EFE7D4]'
                  }`}
                >
                  <Mic className="w-4 h-4" />
                </button>
                <button
                  type="submit"
                  disabled={!chatInput.trim() || isGenerating}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#0B3528] hover:bg-[#0F5B44] text-white text-sm font-semibold disabled:opacity-50"
                >
                  <Send className="w-4 h-4" />
                  Send
                </button>
              </form>
            </div>

            {/* Right Sidebar: Live Extracted Context & Readiness */}
            <div className="bg-white rounded-2xl border border-[#E5DEC9] shadow-sm p-4 space-y-4 h-fit">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-sm text-[#0B3528]">Understood Trip Context</h3>
                <button
                  type="button"
                  onClick={() => setActiveTab('wizard')}
                  className="text-xs font-semibold text-[#0F5B44] hover:underline"
                >
                  Edit in 9-Step →
                </button>
              </div>

              <div className="space-y-2.5 text-xs">
                <div className="flex items-start gap-2">
                  <MapPin className="w-4 h-4 text-[#0F5B44] shrink-0 mt-0.5" />
                  <div>
                    <span className="text-[#5B6D65]">From:</span>{' '}
                    <span className="font-semibold">{answers.startingFrom || 'Not set'}</span>
                  </div>
                </div>
                <div className="flex items-start gap-2">
                  <Compass className="w-4 h-4 text-[#0F5B44] shrink-0 mt-0.5" />
                  <div>
                    <span className="text-[#5B6D65]">Destinations:</span>{' '}
                    <span className="font-semibold">
                      {answers.destinations.length > 0
                        ? answers.destinations.map((d) => d.name).join(', ')
                        : answers.targetStateOrRegion || 'AI Suggestion'}
                    </span>
                  </div>
                </div>
                <div className="flex items-start gap-2">
                  <Calendar className="w-4 h-4 text-[#0F5B44] shrink-0 mt-0.5" />
                  <div>
                    <span className="text-[#5B6D65]">Duration:</span>{' '}
                    <span className="font-semibold">
                      {readiness.computedDays} Days ({answers.startDate} → {answers.endDate})
                    </span>
                  </div>
                </div>
                <div className="flex items-start gap-2">
                  <Users className="w-4 h-4 text-[#0F5B44] shrink-0 mt-0.5" />
                  <div>
                    <span className="text-[#5B6D65]">Travellers:</span>{' '}
                    <span className="font-semibold">{readiness.totalTravellers}</span>
                  </div>
                </div>
                <div className="flex items-start gap-2">
                  <Wallet className="w-4 h-4 text-[#0F5B44] shrink-0 mt-0.5" />
                  <div>
                    <span className="text-[#5B6D65]">Budget:</span>{' '}
                    <span className="font-semibold">₹{answers.totalBudget.toLocaleString('en-IN')}</span>{' '}
                    <span className="text-[#5B6D65]">({answers.transportModes.join(', ')})</span>
                  </div>
                </div>
              </div>

              <div className="pt-3 border-t border-[#EFE8D6] space-y-2.5">
                {readiness.ready ? (
                  <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-900 flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                    <span>All core details ready! Click Generate Plan Now to research routes & timings.</span>
                  </div>
                ) : (
                  <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900 space-y-1">
                    <div className="font-semibold flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      Still needed for best plan:
                    </div>
                    <ul className="list-disc pl-4 space-y-0.5">
                      {readiness.missing.map((m) => (
                        <li key={m}>{m}</li>
                      ))}
                    </ul>
                  </div>
                )}

                <button
                  type="button"
                  disabled={!currentPlan}
                  onClick={() => {
                    if (currentPlan) setActiveTab('plan');
                  }}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-[#D8CEB8] text-xs font-semibold text-[#0B3528] bg-[#FAF6ED] disabled:opacity-50"
                >
                  <Check className="w-3.5 h-3.5" />
                  Save to My Trips
                </button>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: 9-STEP WIZARD */}
        {activeTab === 'wizard' && (
          <AiPlannerWizard
            answers={answers}
            onChange={handlePatchAnswers}
            onGeneratePlan={() => handleGenerateFromAnswers()}
            isGenerating={isGenerating}
          />
        )}

        {/* TAB 3: GENERATED PLAN */}
        {activeTab === 'plan' && (
          <div className="space-y-5">
            {!currentPlan ? (
              <div className="bg-white rounded-2xl border border-[#E5DEC9] p-8 text-center space-y-3">
                <Sparkles className="w-10 h-10 text-[#D4AF37] mx-auto" />
                <h2 className="text-lg font-bold">No AI Plan Generated Yet</h2>
                <p className="text-sm text-[#5B6D65] max-w-md mx-auto">
                  Start a conversation in AI Chat or complete the 9-Step Planner to generate a real-data itinerary.
                </p>
                <div className="flex justify-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setActiveTab('chat')}
                    className="px-4 py-2 rounded-xl bg-[#0F5B44] text-white text-sm font-semibold"
                  >
                    Open AI Chat
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('wizard')}
                    className="px-4 py-2 rounded-xl border border-[#0F5B44] text-[#0F5B44] text-sm font-semibold"
                  >
                    Open 9-Step Planner
                  </button>
                </div>
              </div>
            ) : (
              <>
                {/* Plan Header & Save Action */}
                <div className="bg-white rounded-2xl border border-[#E5DEC9] p-5 shadow-sm flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-xl font-bold text-[#0B3528]">{currentPlan.title}</h2>
                      <span className="text-xs px-2.5 py-0.5 rounded-full bg-emerald-100 text-[#0B3528] font-semibold">
                        {currentPlan.durationDays} Days
                      </span>
                      <span className="text-xs px-2.5 py-0.5 rounded-full bg-[#FAF6ED] border border-[#E5DEC9] font-medium">
                        {currentPlan.transportMode}
                      </span>
                    </div>
                    <p className="text-sm text-[#5B6D65] mt-1">
                      {currentPlan.origin} <ArrowRight className="inline w-3.5 h-3.5 mx-1" />{' '}
                      {currentPlan.destinationSummary} · {currentPlan.startDate} to {currentPlan.endDate}
                    </p>
                    <p className="text-xs text-[#5B6D65] mt-1">
                      Route: <strong>{currentPlan.routeDistanceKm} km</strong> ({currentPlan.routeDurationText}) ·{' '}
                      <span className="text-[#0F5B44] font-medium">{currentPlan.routeSource}</span>
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setActiveTab('chat')}
                      className="px-3.5 py-2 rounded-xl border border-[#D8CEB8] text-xs sm:text-sm font-semibold hover:bg-[#FAF6ED]"
                    >
                      Modify in Chat
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmSaveOpen(true)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B3528] hover:bg-[#0F5B44] text-white text-xs sm:text-sm font-semibold shadow-sm"
                    >
                      <Check className="w-4 h-4" />
                      Save to My Trips
                    </button>
                  </div>
                </div>

                {/* Confirmation Modal before writing to My Trips */}
                {confirmSaveOpen && (
                  <div className="rounded-2xl border-2 border-[#0F5B44] bg-emerald-50/90 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                    <div className="text-sm">
                      <p className="font-bold text-[#0B3528]">Confirm saving "{currentPlan.title}" to My Trips?</p>
                      <p className="text-xs text-[#5B6D65]">
                        This will create an active trip in your Trips database with {currentPlan.durationDays} itinerary days.
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setConfirmSaveOpen(false)}
                        className="px-3 py-1.5 rounded-lg border border-[#D8CEB8] bg-white text-xs font-semibold"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={handleSaveToMyTrips}
                        disabled={isSaving}
                        className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-[#0F5B44] text-white text-xs font-semibold disabled:opacity-60"
                      >
                        {isSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                        Confirm Save
                      </button>
                    </div>
                  </div>
                )}

                {/* Feasibility Warnings */}
                {currentPlan.feasibilityWarnings.length > 0 && (
                  <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 space-y-1 text-xs sm:text-sm text-amber-900">
                    <div className="font-bold flex items-center gap-1.5">
                      <AlertTriangle className="w-4 h-4" />
                      Practicality & Budget Notes
                    </div>
                    {currentPlan.feasibilityWarnings.map((w, idx) => (
                      <p key={idx}>• {w}</p>
                    ))}
                  </div>
                )}

                {/* Weather + Estimated Budget + Sources Grid */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="bg-white rounded-2xl border border-[#E5DEC9] p-4 space-y-2">
                    <div className="flex items-center justify-between">
                      <h3 className="font-bold text-sm">Estimated Cost Breakdown</h3>
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 font-semibold">
                        Estimated
                      </span>
                    </div>
                    <div className="text-xs space-y-1">
                      <div className="flex justify-between">
                        <span>Transport ({currentPlan.transportMode})</span>
                        <span className="font-semibold">₹{currentPlan.budgetBreakdown.transport.toLocaleString('en-IN')}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>Stay ({currentPlan.accommodationTier})</span>
                        <span className="font-semibold">₹{currentPlan.budgetBreakdown.stay.toLocaleString('en-IN')}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>Food & Water</span>
                        <span className="font-semibold">₹{currentPlan.budgetBreakdown.food.toLocaleString('en-IN')}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>Entry / Darshan & Local</span>
                        <span className="font-semibold">
                          ₹{(currentPlan.budgetBreakdown.entryAndDarshan + currentPlan.budgetBreakdown.misc).toLocaleString('en-IN')}
                        </span>
                      </div>
                      <div className="pt-1.5 border-t border-[#EFE8D6] flex justify-between text-sm font-bold">
                        <span>Estimated Total</span>
                        <span className={currentPlan.budgetBreakdown.withinBudget ? 'text-emerald-700' : 'text-red-700'}>
                          ₹{currentPlan.budgetBreakdown.totalEstimated.toLocaleString('en-IN')}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="bg-white rounded-2xl border border-[#E5DEC9] p-4 space-y-2">
                    <div className="flex items-center justify-between">
                      <h3 className="font-bold text-sm">Weather & Packing</h3>
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-sky-100 text-sky-900 font-semibold">
                        {currentPlan.weatherSource === 'Open-Meteo Live Forecast' ? 'Live API' : 'Seasonal'}
                      </span>
                    </div>
                    <p className="text-xs text-[#3F4E47]">{currentPlan.weatherSummary}</p>
                    <div className="pt-2 border-t border-[#EFE8D6]">
                      <div className="text-xs font-semibold flex items-center gap-1 mb-1">
                        <Backpack className="w-3.5 h-3.5 text-[#0F5B44]" />
                        Smart Packing Checklist
                      </div>
                      <ul className="text-[11px] text-[#5B6D65] space-y-0.5 list-disc pl-4">
                        {currentPlan.packingChecklist.slice(0, 4).map((item) => (
                          <li key={item}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  <div className="bg-white rounded-2xl border border-[#E5DEC9] p-4 space-y-2">
                    <h3 className="font-bold text-sm">Data Sources & Transparency</h3>
                    <div className="space-y-1.5 text-[11px]">
                      {currentPlan.sources.map((src, i) => (
                        <div key={i} className="rounded-lg bg-[#FAF6ED] p-2 border border-[#EFE8D6]">
                          <div className="flex items-center justify-between font-semibold">
                            <span>{src.label}</span>
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] ${
                                src.kind === 'verified'
                                  ? 'bg-emerald-100 text-emerald-900'
                                  : src.kind === 'live_api'
                                    ? 'bg-sky-100 text-sky-900'
                                    : 'bg-amber-100 text-amber-900'
                              }`}
                            >
                              {src.kind === 'verified' ? 'Verified' : src.kind === 'live_api' ? 'Live' : 'Estimated'}
                            </span>
                          </div>
                          <p className="text-[#5B6D65] mt-0.5">{src.detail}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Day-wise Itinerary Cards */}
                <div className="space-y-3">
                  <h3 className="font-bold text-base text-[#0B3528]">Day-Wise Itinerary</h3>
                  {currentPlan.days.map((day) => (
                    <div
                      key={day.dayNumber}
                      className="bg-white rounded-2xl border border-[#E5DEC9] p-4 shadow-sm space-y-3"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="px-2.5 py-0.5 rounded-full bg-[#0B3528] text-white text-xs font-bold">
                              Day {day.dayNumber}
                            </span>
                            <h4 className="font-bold text-base">{day.title}</h4>
                          </div>
                          <p className="text-xs text-[#5B6D65] mt-0.5">
                            {day.date} · Stay: {day.stayCity}
                            {day.transitKm ? ` · ~${day.transitKm} km (${day.transitDurationText})` : ''}
                            {day.estimatedDayCost ? ` · Est. ₹${day.estimatedDayCost.toLocaleString('en-IN')}` : ''}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRegenerateDay(day.dayNumber)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#D8CEB8] hover:bg-[#FAF6ED] text-xs font-semibold self-start sm:self-auto"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          Regenerate Day
                        </button>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-xs">
                        <div className="rounded-xl bg-[#FAF6ED] p-3 border border-[#EFE8D6]">
                          <div className="font-bold text-[#0F5B44] mb-1">Morning</div>
                          <p className="text-[#2C3A34]">{day.morningActivity}</p>
                        </div>
                        <div className="rounded-xl bg-[#FAF6ED] p-3 border border-[#EFE8D6]">
                          <div className="font-bold text-[#0F5B44] mb-1">Afternoon</div>
                          <p className="text-[#2C3A34]">{day.afternoonActivity}</p>
                        </div>
                        <div className="rounded-xl bg-[#FAF6ED] p-3 border border-[#EFE8D6]">
                          <div className="font-bold text-[#0F5B44] mb-1">Evening</div>
                          <p className="text-[#2C3A34]">{day.eveningActivity}</p>
                        </div>
                      </div>

                      {day.templeInfo && (
                        <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-950 space-y-1">
                          <div className="font-bold flex items-center justify-between">
                            <span>Verified Temple Info: {day.templeInfo.officialName}</span>
                            <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-200 text-emerald-900">
                              {day.templeInfo.sourceStatus}
                            </span>
                          </div>
                          <p>
                            <strong>Darshan:</strong> {day.templeInfo.darshanTimings} ·{' '}
                            <strong>Wait:</strong> {day.templeInfo.estimatedWaitTime}
                          </p>
                          <p>
                            <strong>Rules:</strong> {day.templeInfo.dressCodeRules} ({day.templeInfo.sourceReference})
                          </p>
                        </div>
                      )}

                      <p className="text-xs text-[#5B6D65]">
                        <strong>Tip:</strong> {day.travelTip}
                      </p>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        )}

        {/* TAB 4: MY AI HISTORY */}
        {activeTab === 'history' && (
          <div className="bg-white rounded-2xl border border-[#E5DEC9] p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-bold text-lg">Saved AI Conversations & Plans</h2>
                <p className="text-xs text-[#5B6D65]">Stored privately for your current account.</p>
              </div>
            </div>

            {history.length === 0 ? (
              <p className="text-sm text-[#5B6D65] py-6 text-center">
                No saved AI plans yet. Generate a plan in AI Chat or the 9-Step Planner to see it here.
              </p>
            ) : (
              <div className="space-y-3">
                {history.map((entry) => (
                  <div
                    key={entry.id}
                    className="rounded-xl border border-[#E5DEC9] bg-[#FAF6ED] p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                  >
                    <div>
                      <h3 className="font-bold text-sm">{entry.title}</h3>
                      <p className="text-xs text-[#5B6D65]">
                        {new Date(entry.createdAt).toLocaleString()} · {entry.messages.length} messages
                        {entry.plan ? ` · ${entry.plan.durationDays} days · ₹${entry.plan.estimatedBudget.toLocaleString('en-IN')}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      {entry.plan && (
                        <button
                          type="button"
                          onClick={() => {
                            setCurrentPlan(entry.plan!);
                            setMessages(entry.messages);
                            setSessionId(entry.id);
                            setActiveTab('plan');
                          }}
                          className="px-3 py-1.5 rounded-lg bg-[#0F5B44] text-white text-xs font-semibold"
                        >
                          Open Plan
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setHistory(deleteAiHistoryEntry(entry.id))}
                        className="p-1.5 rounded-lg border border-red-200 text-red-700 hover:bg-red-50"
                        title="Delete"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
