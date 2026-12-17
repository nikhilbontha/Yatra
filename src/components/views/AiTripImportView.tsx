'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowLeft,
  BedDouble,
  BookOpen,
  Bot,
  Brain,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCopy,
  ClipboardList,
  ClipboardPaste,
  Clock,
  Eraser,
  ExternalLink,
  FileText,
  History,
  Info,
  ListChecks,
  ListTodo,
  Loader2,
  MapPin,
  PauseCircle,
  Plus,
  Route,
  Sparkles,
  Target,
  Ticket,
  Train,
  Trash2,
  Wallet,
} from 'lucide-react';
import {
  AiImportHistoryEntry,
  AiTripDiffSummary,
  AiTripImportDraft,
  compareDraftWithExistingTrip,
  computeImportCompleteness,
  createTripFromAiImport,
  deleteTripImport,
  EXTRACTION_STAGES,
  ExtractionProgressEvent,
  extractTripWithProgress,
  FieldOrigin,
  findDuplicateImport,
  loadAiImportHistory,
  listTripImports,
  NikdharaJsonImportError,
  SavedTripImportRecord,
  saveTripImportDraft,
} from '@/lib/ai-trip-import';
import {
  NIKDHARA_MASTER_PROMPT,
  NIKDHARA_MASTER_PROMPT_VERSION,
} from '@/lib/ai-trip-import-prompt';
import type { Trip } from '@/types/trip';

interface AiTripImportViewProps {
  onBack?: () => void;
  onTripCreated: (tripId: string) => Promise<void> | void;
  existingTrips?: Trip[];
}

const EXAMPLE_PLAN = `Trip Name: Tirupati & Srisailam Pilgrimage Yatra
Origin: Hyderabad
Destinations: Tirupati, Tirumala, Srisailam
Start Date: 2026-11-27
End Date: 2026-12-01
Travelers: 2 adults
Total Budget: ₹12,000
Transport: ₹3,500
Accommodation: ₹4,000
Food: ₹2,500
Temple: ₹2,000

Day 1 (2026-11-27): Hyderabad to Tirupati
- Board Narayanadri Express Train 12734 from Secunderabad to Tirupati (₹850)
- Check in at TTD Srinivasam Complex Hotel, Tirupati (₹1,000)

Day 2 (2026-11-28): Tirumala Balaji Darshan
- Morning Suprabhatam & Venkateswara Swamy Darshan at Tirumala Temple
- Visit Padmavathi Temple in Tiruchanur
- Overnight at Tirupati

Day 3 (2026-11-29): Tirupati to Srisailam
- APSRTC Bus from Tirupati to Srisailam (₹750)
- Stay at Mallikarjuna Bhakta Niwas Dharamshala (₹1,200)

Day 4 (2026-11-30): Srisailam Mallikarjuna Jyotirlinga
- Early morning Mallikarjuna Swamy & Bhramaramba Devi Darshan
- Visit Sakshi Ganapati Temple & Patala Ganga

Day 5 (2026-12-01): Return to Hyderabad
- Morning bus back to Hyderabad
- Pack Aadhaar ID, darshan tickets, and traditional attire
- Note: Follow temple dress code (dhoti/kurta or saree)`;

const ORIGIN_BADGE: Record<FieldOrigin, { label: string; cls: string }> = {
  explicit: { label: 'Provided', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  inferred: { label: 'AI-Inferred', cls: 'bg-sky-50 text-sky-700 border-sky-200' },
  suggested: { label: 'AI-Suggested', cls: 'bg-violet-50 text-violet-700 border-violet-200' },
  missing: { label: 'Missing', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
};

export const AiTripImportView: React.FC<AiTripImportViewProps> = ({
  onBack,
  onTripCreated,
  existingTrips = [],
}) => {
  const [step, setStep] = useState<'paste' | 'analyzing' | 'review' | 'creating'>('paste');
  const pasteTextareaRef = React.useRef<HTMLTextAreaElement | null>(null);
  const [rawText, setRawText] = useState('');
  const [draft, setDraft] = useState<AiTripImportDraft | null>(null);
  const [activeImportId, setActiveImportId] = useState<string | undefined>(undefined);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [showPromptFallback, setShowPromptFallback] = useState(false);
  const [showSavedImports, setShowSavedImports] = useState(false);
  const [savedTab, setSavedTab] = useState<'held' | 'archived_for_later' | 'added_to_trip'>('held');
  const [savedImports, setSavedImports] = useState<SavedTripImportRecord[]>([]);
  const [confirmDeleteImportId, setConfirmDeleteImportId] = useState<string | null>(null);
  const [confirmAddTripOpen, setConfirmAddTripOpen] = useState(false);
  const [progressEvent, setProgressEvent] = useState<ExtractionProgressEvent | null>(null);
  const [duplicateWarning, setDuplicateWarning] = useState<{
    kind: 'trip' | 'import';
    title: string;
    status?: string;
    id: string;
  } | null>(null);
  const [historyItems, setHistoryItems] = useState<AiImportHistoryEntry[]>(() => loadAiImportHistory());
  const [saveSourcePlan, setSaveSourcePlan] = useState(true);
  const [targetExistingTripId, setTargetExistingTripId] = useState<string>('');
  const [diffSummary, setDiffSummary] = useState<AiTripDiffSummary | null>(null);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({
    overview: true,
    itinerary: true,
    places: false,
    transport: false,
    accommodation: false,
    budget: true,
    bookings: false,
    checklist: false,
    notes: false,
  });

  const refreshSavedImports = async () => {
    const list = await listTripImports();
    setSavedImports(list);
  };

  useEffect(() => {
    void refreshSavedImports();
  }, []);

  const completeness = useMemo(
    () => (draft ? computeImportCompleteness(draft) : null),
    [draft]
  );

  const activeStepNumber = useMemo(() => {
    if (step === 'paste') return 1;
    if (step === 'analyzing') return 2;
    if (step === 'review') return 3;
    return 4;
  }, [step]);

  const handleCopyMasterPrompt = async () => {
    setErrorMsg(null);
    try {
      const nativeBridge = typeof window !== 'undefined' ? (window as any).NikdharaNativeDownloader : null;
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(NIKDHARA_MASTER_PROMPT);
        setCopiedPrompt(true);
        setShowPromptFallback(false);
        setTimeout(() => setCopiedPrompt(false), 4000);
        return;
      }
      if (nativeBridge?.writeClipboardText?.(NIKDHARA_MASTER_PROMPT)) {
        setCopiedPrompt(true);
        setShowPromptFallback(false);
        setTimeout(() => setCopiedPrompt(false), 4000);
        return;
      }
      setShowPromptFallback(true);
    } catch {
      const nativeBridge = typeof window !== 'undefined' ? (window as any).NikdharaNativeDownloader : null;
      if (nativeBridge?.writeClipboardText?.(NIKDHARA_MASTER_PROMPT)) {
        setCopiedPrompt(true);
        setShowPromptFallback(false);
        setTimeout(() => setCopiedPrompt(false), 4000);
        return;
      }
      setShowPromptFallback(true);
    }
  };

  const handleOpenChatGpt = () => {
    if (typeof window !== 'undefined') {
      window.open('https://chatgpt.com/', '_blank', 'noopener,noreferrer');
    }
  };

  const handlePasteClipboard = async () => {
    setErrorMsg(null);
    try {
      // 1. Android APK native ClipboardManager bridge (bypasses WebView clipboard-read restriction)
      const nativeBridge = typeof window !== 'undefined' ? (window as any).NikdharaNativeDownloader : null;
      if (nativeBridge && typeof nativeBridge.readClipboardText === 'function') {
        const nativeTxt = String(nativeBridge.readClipboardText() || '');
        if (nativeTxt.trim()) {
          setRawText(nativeTxt.slice(0, 60000));
          return;
        }
      }
      // 2. Standard Web Clipboard API
      if (typeof navigator !== 'undefined' && navigator.clipboard?.readText) {
        const txt = await navigator.clipboard.readText();
        if (txt) {
          setRawText(txt.slice(0, 60000));
          return;
        }
      }
      // 3. Focus textarea and attempt execCommand('paste') fallback
      if (pasteTextareaRef.current) {
        pasteTextareaRef.current.focus();
        try {
          if (document.execCommand?.('paste') && pasteTextareaRef.current.value) {
            setRawText(pasteTextareaRef.current.value.slice(0, 60000));
            return;
          }
        } catch {}
      }
      setErrorMsg('Clipboard is empty or blocked. Long-press inside the text box above and tap Paste.');
    } catch {
      if (pasteTextareaRef.current) {
        pasteTextareaRef.current.focus();
      }
      setErrorMsg('Clipboard permission denied. Long-press inside the text box above and tap Paste.');
    }
  };

  const handleAnalyze = async () => {
    setErrorMsg(null);
    setStatusNotice(null);
    setDuplicateWarning(null);
    if (!rawText.trim()) {
      setErrorMsg('Please paste your ChatGPT travel plan or prompt first.');
      return;
    }
    setStep('analyzing');
    try {
      const extracted = await extractTripWithProgress(rawText, (ev) => {
        setProgressEvent(ev);
      });
      setDraft(extracted);
      setActiveImportId(undefined);
      setHistoryItems(loadAiImportHistory());
      const dup = await findDuplicateImport(extracted);
      setDuplicateWarning(dup);
      setStep('review');
    } catch (err: any) {
      if (err instanceof NikdharaJsonImportError) {
        setErrorMsg(`${err.message} ${err.recoveryHint}`);
      } else {
        setErrorMsg(err?.message || 'Could not extract trip details. Please check your text.');
      }
      setStep('paste');
    }
  };

  const handleSaveStatus = async (status: 'held' | 'archived_for_later') => {
    if (!draft) return;
    setErrorMsg(null);
    try {
      const saved = await saveTripImportDraft(draft, status, activeImportId);
      setActiveImportId(saved.id);
      await refreshSavedImports();
      setStatusNotice(
        status === 'held'
          ? `Saved "${saved.title}" to Held Imports. You can resume editing anytime.`
          : `Saved "${saved.title}" to Archive Later without adding it to Active Trips.`
      );
      setShowSavedImports(true);
      setSavedTab(status);
      setStep('paste');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not save draft.');
    }
  };

  const handleResumeImport = (rec: SavedTripImportRecord) => {
    setErrorMsg(null);
    setStatusNotice(null);
    setRawText(rec.sourceContent);
    setDraft(rec.draft);
    setActiveImportId(rec.id);
    setDuplicateWarning(null);
    setShowSavedImports(false);
    setStep('review');
  };

  const handleDeleteSavedImport = async (id: string) => {
    await deleteTripImport(id);
    setConfirmDeleteImportId(null);
    if (activeImportId === id) setActiveImportId(undefined);
    await refreshSavedImports();
  };

  const handleCompareTargetChange = async (tripId: string) => {
    setTargetExistingTripId(tripId);
    if (!tripId || !draft) {
      setDiffSummary(null);
      return;
    }
    const diff = await compareDraftWithExistingTrip(draft, tripId);
    setDiffSummary(diff);
  };

  const handleCreateTrip = async () => {
    if (!draft) return;
    setErrorMsg(null);
    setConfirmAddTripOpen(false);
    setStep('creating');
    try {
      const res = await createTripFromAiImport(draft, {
        saveSourcePlan,
        targetTripId: targetExistingTripId || undefined,
        importId: activeImportId,
      });
      await refreshSavedImports();
      await onTripCreated(res.tripId);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to save imported trip.');
      setStep('review');
    }
  };

  const toggleSection = (key: string) => {
    setExpanded((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const whatWillBeCreatedCards = [
    { icon: Calendar, label: 'Trip Overview', sub: '', color: 'text-amber-600' },
    { icon: Route, label: 'Itinerary', sub: '(Day-wise)', color: 'text-rose-600' },
    { icon: Train, label: 'Transport', sub: '(Trains, Buses)', color: 'text-orange-600' },
    { icon: BedDouble, label: 'Accommodation', sub: '(Stays)', color: 'text-rose-700' },
    { icon: Wallet, label: 'Budget & Expenses', sub: '', color: 'text-amber-700' },
    { icon: MapPin, label: 'Places & Activities', sub: '', color: 'text-emerald-700' },
    { icon: ListChecks, label: 'Checklist & Packing', sub: '', color: 'text-amber-600' },
    { icon: BookOpen, label: 'Notes & Tips', sub: '', color: 'text-orange-700' },
  ];

  return (
    <div className="min-h-screen bg-[#FAF7EE] flex flex-col justify-between">
      <div>
        {/* HERO HEADER WITH CLEAN TEXT-FREE WATERCOLOR TRAVELER + TEMPLE ARTWORK */}
        <div
          className="relative overflow-hidden px-4 pt-4 pb-7 border-b border-[#E5DEC9]/70 bg-no-repeat"
          style={{
            backgroundImage:
              "linear-gradient(180deg, rgba(250,247,238,0.42) 0%, rgba(250,247,238,0.22) 55%, rgba(250,247,238,0.92) 100%), url('/images/flow/ai-trip-import-hero.jpg')",
            backgroundSize: '100% 100%',
            backgroundPosition: 'center top',
          }}
        >
          <div className="max-w-2xl mx-auto relative z-10">
            {onBack && (
              <div className="flex items-center justify-between mb-1">
                <button
                  type="button"
                  onClick={onBack}
                  className="p-2 rounded-full bg-white/85 border border-[#E5DEC9] text-[#0B3528] hover:bg-white cursor-pointer shadow-2xs"
                  aria-label="Back"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <span className="text-[11px] font-black tracking-widest uppercase text-[#0F5B44] drop-shadow-2xs">
                  NIKDHARA
                </span>
                <span className="w-8" />
              </div>
            )}

            <div className="text-center space-y-1.5 pt-1">
              <div className="inline-flex items-center justify-center">
                <Sparkles className="w-6 h-6 text-[#7C3AED] drop-shadow-xs" />
              </div>
              <h1 className="text-[26px] sm:text-3xl font-serif font-black text-[#0B3528] tracking-tight leading-tight">
                Create Your Trip with AI
              </h1>
              <div className="pt-0.5">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/90 border border-[#DFD2FA] text-[#5B21B6] text-[11px] font-bold shadow-2xs">
                  <Bot className="w-3.5 h-3.5 text-[#7C3AED]" />
                  <span>AI Trip Import • {NIKDHARA_MASTER_PROMPT_VERSION}</span>
                </span>
              </div>
              <p className="text-xs font-medium text-[#2E463C] max-w-[290px] mx-auto leading-snug pt-0.5">
                Let ChatGPT organize your travel ideas into a complete NIKDHARA trip.
              </p>
              <div className="flex items-center justify-center gap-3 pt-1">
                <span className="h-[1px] w-12 bg-[#C8B99B]" />
                <span className="text-sm leading-none" aria-hidden="true">🪷</span>
                <span className="h-[1px] w-12 bg-[#C8B99B]" />
              </div>
            </div>

            {/* 4-STEP CONNECTED WORKFLOW STEPPER */}
            <div className="relative mt-4 px-2">
              <div
                className="absolute top-4 left-10 right-10 border-t-2 border-dashed border-[#B7C7BE]"
                aria-hidden="true"
              />
              <div className="relative z-10 grid grid-cols-4 gap-1 text-center">
                {[
                  { n: 1, label: 'Paste Plan', Icon: FileText },
                  { n: 2, label: 'Analyze', Icon: Brain },
                  { n: 3, label: 'Organize', Icon: ListTodo },
                  { n: 4, label: 'Create Trip', Icon: Check },
                ].map(({ n, label, Icon }) => {
                  const active = activeStepNumber === n;
                  const done = activeStepNumber > n;
                  return (
                    <div key={n} className="flex flex-col items-center gap-1.5">
                      <div
                        className={`w-9 h-9 rounded-full flex items-center justify-center border transition-colors shadow-2xs ${
                          active
                            ? 'bg-[#0F5B44] text-white border-[#0F5B44]'
                            : done
                              ? 'bg-emerald-100 text-[#0F5B44] border-emerald-300'
                              : 'bg-white text-[#52655D] border-[#D8D1BE]'
                        }`}
                      >
                        {done ? <Check className="w-4 h-4" /> : <Icon className="w-4 h-4" />}
                      </div>
                      <span
                        className={`text-[10.5px] font-bold ${
                          active ? 'text-[#0B3528]' : 'text-[#52655D]'
                        }`}
                      >
                        {label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        <div className="max-w-2xl mx-auto px-3.5 -mt-2 relative z-20 space-y-4 pb-6">
        {errorMsg && (
          <div className="rounded-2xl bg-rose-50 border border-rose-200 p-3 flex items-start gap-2 text-xs text-rose-800">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
            <span>{errorMsg}</span>
          </div>
        )}
        {statusNotice && (
          <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-3 flex items-start justify-between gap-2 text-xs text-emerald-900">
            <div className="flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
              <span>{statusNotice}</span>
            </div>
            <button
              type="button"
              onClick={() => setStatusNotice(null)}
              className="text-[10px] font-bold text-emerald-700 underline cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* SAVED IMPORTS TOGGLE & PANEL */}
        {step === 'paste' && (
          <div className="bg-white rounded-2xl border border-[#E5DEC9] p-3 shadow-2xs space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-[#0F5B44]" />
                <span className="text-xs font-black text-[#0B3528]">Saved Imports &amp; Drafts</span>
                <span className="px-2 py-0.5 rounded-full bg-[#EFF5F1] text-[#0F5B44] text-[10px] font-black">
                  {savedImports.length}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  void refreshSavedImports();
                  setShowSavedImports((v) => !v);
                }}
                className="px-2.5 py-1 rounded-full bg-[#FAF7EE] border border-[#E5DEC9] text-[11px] font-bold text-[#0B3528] cursor-pointer"
              >
                {showSavedImports ? 'Hide' : 'Manage Saved'}
              </button>
            </div>

            {showSavedImports && (
              <div className="space-y-2.5 pt-1 border-t border-[#ECE6D6]">
                <div className="grid grid-cols-3 gap-1.5 text-[10.5px]">
                  {[
                    { id: 'held' as const, label: 'Held Imports' },
                    { id: 'archived_for_later' as const, label: 'Archive Later' },
                    { id: 'added_to_trip' as const, label: 'Added Trips' },
                  ].map((tab) => {
                    const count = savedImports.filter((i) => i.status === tab.id).length;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setSavedTab(tab.id)}
                        className={`py-1.5 px-2 rounded-xl font-bold border cursor-pointer ${
                          savedTab === tab.id
                            ? 'bg-[#0F5B44] text-white border-[#0F5B44]'
                            : 'bg-[#FAF7EE] text-[#0B3528] border-[#E5DEC9]'
                        }`}
                      >
                        {tab.label} ({count})
                      </button>
                    );
                  })}
                </div>

                {savedImports.filter((i) => i.status === savedTab).length === 0 ? (
                  <p className="text-[11px] text-gray-500 py-2 text-center">
                    No items in this category yet.
                  </p>
                ) : (
                  <div className="space-y-1.5 max-h-60 overflow-y-auto">
                    {savedImports
                      .filter((i) => i.status === savedTab)
                      .map((rec) => (
                        <div
                          key={rec.id}
                          className="rounded-xl bg-[#FCFBF7] border border-[#E5DEC9] p-2.5 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="font-black text-[#0B3528] truncate">{rec.title}</div>
                            <div className="text-[10px] text-gray-500">
                              {rec.draft.days.length} days • {rec.completenessPct}% complete •{' '}
                              {new Date(rec.updatedAt).toLocaleDateString()}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleResumeImport(rec)}
                              className="px-2.5 py-1 rounded-lg bg-[#0F5B44] text-white text-[10px] font-bold cursor-pointer"
                            >
                              {rec.status === 'added_to_trip' ? 'View' : 'Continue'}
                            </button>
                            {confirmDeleteImportId === rec.id ? (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteSavedImport(rec.id)}
                                  className="px-2 py-1 rounded-lg bg-rose-600 text-white text-[10px] font-bold cursor-pointer"
                                >
                                  Confirm
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteImportId(null)}
                                  className="px-2 py-1 rounded-lg bg-gray-100 text-gray-700 text-[10px] font-bold cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteImportId(rec.id)}
                                className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 cursor-pointer"
                                aria-label="Delete saved import"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* STEP 2: 6-STAGE EXTRACTION PROGRESS */}
        {step === 'analyzing' && (
          <div className="bg-white rounded-3xl border border-[#E5DEC9] p-4 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Loader2 className="w-4 h-4 text-[#0F5B44] animate-spin" />
                <h2 className="text-sm font-black text-[#0B3528]">Extracting Your Trip...</h2>
              </div>
              <span className="text-xs font-black text-[#0F5B44]">{progressEvent?.percent ?? 15}%</span>
            </div>
            <div className="w-full h-2 rounded-full bg-[#EFF5F1] overflow-hidden">
              <div
                className="h-full bg-[#0F5B44] transition-all duration-200"
                style={{ width: `${progressEvent?.percent ?? 15}%` }}
              />
            </div>
            <div className="space-y-1.5">
              {EXTRACTION_STAGES.map((st, idx) => {
                const curIdx = (progressEvent?.index ?? 1) - 1;
                const done = idx < curIdx;
                const active = idx === curIdx;
                return (
                  <div
                    key={st.id}
                    className={`flex items-center gap-2 text-xs px-2.5 py-1.5 rounded-xl ${
                      active
                        ? 'bg-[#EFF5F1] text-[#0B3528] font-bold'
                        : done
                          ? 'text-emerald-700'
                          : 'text-gray-400'
                    }`}
                  >
                    {done ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    ) : active ? (
                      <Loader2 className="w-3.5 h-3.5 text-[#0F5B44] animate-spin shrink-0" />
                    ) : (
                      <span className="w-3.5 h-3.5 rounded-full border border-gray-300 shrink-0" />
                    )}
                    <span>{st.label}</span>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* STEP 1 & 2: SMART TRIP PROMPT + PASTE PLAN */}
        {(step === 'paste' || step === 'analyzing') && (
          <>
            {/* NIKDHARA SMART TRIP PROMPT CARD */}
            <div className="bg-white rounded-3xl border border-[#D4E5DA] p-4 shadow-sm space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="inline-block text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-[#EFF5F1] text-[#0F5B44] mb-1">
                    Recommended Workflow
                  </span>
                  <h2 className="text-[15px] font-black text-[#0B3528]">NIKDHARA Smart Trip Prompt</h2>
                  <p className="text-[11.5px] text-[#4b6057] leading-snug mt-0.5">
                    Copy our prepared travel-planning prompt, use it in ChatGPT and bring your completed plan back here.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopyMasterPrompt()}
                  className="py-2.5 px-3 rounded-full bg-[#0F5B44] hover:bg-[#0B4634] text-white text-xs font-black inline-flex items-center justify-center gap-1.5 shadow-xs cursor-pointer"
                >
                  {copiedPrompt ? (
                    <>
                      <CheckCircle2 className="w-4 h-4 text-amber-300 shrink-0" />
                      <span>PROMPT COPIED!</span>
                    </>
                  ) : (
                    <>
                      <ClipboardCopy className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                      <span>COPY SAMPLE PROMPT</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleOpenChatGpt}
                  className="py-2.5 px-3 rounded-full bg-[#FAF7EE] border border-[#E5DEC9] hover:border-[#0F5B44] text-[#0B3528] text-xs font-black inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <ExternalLink className="w-3.5 h-3.5 text-[#0F5B44] shrink-0" />
                  <span>OPEN CHATGPT</span>
                </button>
              </div>

              {copiedPrompt && (
                <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-[11px] text-emerald-900 font-medium">
                  Universal master prompt copied! Open ChatGPT, paste and send it, then paste ChatGPT&rsquo;s final response below.
                </div>
              )}

              {showPromptFallback && (
                <div className="rounded-2xl bg-[#FAF7EE] border border-[#E5DEC9] p-2.5 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-bold text-[#0B3528]">
                    <span>Clipboard unavailable — select &amp; copy the prompt manually:</span>
                    <button
                      type="button"
                      onClick={() => setShowPromptFallback(false)}
                      className="text-[10px] underline cursor-pointer"
                    >
                      Close
                    </button>
                  </div>
                  <textarea
                    readOnly
                    value={NIKDHARA_MASTER_PROMPT}
                    rows={4}
                    onFocus={(e) => e.currentTarget.select()}
                    className="w-full rounded-xl bg-white border border-[#E5DEC9] p-2 text-[10px] font-mono text-[#0B3528]"
                  />
                </div>
              )}

              <div className="grid grid-cols-4 gap-1.5 pt-1 border-t border-[#ECE6D6] text-center">
                {[
                  { n: '01', title: 'Copy prompt', sub: 'Get instructions' },
                  { n: '02', title: 'Ask ChatGPT', sub: 'Share trip details' },
                  { n: '03', title: 'Copy final plan', sub: 'Get JSON plan' },
                  { n: '04', title: 'Import here', sub: 'Review & save' },
                ].map((s) => (
                  <div key={s.n} className="rounded-xl bg-[#FCFBF7] border border-[#ECE6D6] px-1 py-2">
                    <div className="text-[10px] font-black text-[#0F5B44]">{s.n}</div>
                    <div className="text-[10px] font-black text-[#0B3528] leading-tight mt-0.5">{s.title}</div>
                    <div className="text-[8.5px] text-gray-500 leading-tight mt-0.5">{s.sub}</div>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white rounded-3xl border border-[#E5DEC9] p-4 shadow-sm space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ClipboardList className="w-4 h-4 text-[#0F5B44]" />
                  <h2 className="text-[15px] font-black text-[#0B3528]">Paste Your Completed Travel Plan</h2>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setRawText(EXAMPLE_PLAN);
                    setErrorMsg(null);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#F5F0FF] border border-[#DFD2FA] text-[#6D28D9] text-[11px] font-bold cursor-pointer"
                >
                  <Sparkles className="w-3 h-3" />
                  <span>Examples</span>
                </button>
              </div>

              <p className="text-[11.5px] text-[#4b6057] leading-snug">
                Copy the final NIKDHARA-formatted response from ChatGPT (or paste any existing travel plan) and import it below.
              </p>

              <div className="relative">
                <textarea
                  ref={pasteTextareaRef}
                  value={rawText}
                  onChange={(e) => setRawText(e.target.value.slice(0, 60000))}
                  placeholder={'Paste your travel plan here...\ne.g., "15-day Jyotirlinga trip from Hyderabad..."'}
                  rows={6}
                  autoComplete="off"
                  spellCheck={false}
                  style={{ userSelect: 'text', WebkitUserSelect: 'text', WebkitTouchCallout: 'default' }}
                  className="w-full select-text rounded-2xl bg-[#FCFBF7] border border-[#E5DEC9] p-3 text-xs text-[#0B3528] placeholder:italic placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-[#0F5B44]/30 resize-y"
                />
                <span className="absolute bottom-2.5 right-3 text-[10px] font-bold text-gray-400 pointer-events-none">
                  {rawText.length.toLocaleString('en-IN')} / 60,000
                </span>
              </div>

              <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
                <button
                  type="button"
                  onClick={handlePasteClipboard}
                  className="py-2 px-2 rounded-full bg-[#FAF7EE] border border-[#E5DEC9] text-[#0B3528] text-[10.5px] sm:text-[11px] font-bold inline-flex items-center justify-center gap-1 whitespace-nowrap cursor-pointer hover:bg-[#F3EDE0]"
                >
                  <ClipboardPaste className="w-3.5 h-3.5 text-[#0F5B44] shrink-0" />
                  <span>Paste</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRawText('');
                    setErrorMsg(null);
                  }}
                  className="py-2 px-2 rounded-full bg-[#FAF7EE] border border-[#E5DEC9] text-[#0B3528] text-[10.5px] sm:text-[11px] font-bold inline-flex items-center justify-center gap-1 whitespace-nowrap cursor-pointer hover:bg-[#F3EDE0]"
                >
                  <Eraser className="w-3.5 h-3.5 text-[#0F5B44] shrink-0" />
                  <span>Clear</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setHistoryItems(loadAiImportHistory());
                    setShowHistory((v) => !v);
                  }}
                  className="py-2 px-2 rounded-full bg-[#FAF7EE] border border-[#E5DEC9] text-[#0B3528] text-[10.5px] sm:text-[11px] font-bold inline-flex items-center justify-center gap-1 whitespace-nowrap cursor-pointer hover:bg-[#F3EDE0]"
                >
                  <History className="w-3.5 h-3.5 text-[#0F5B44] shrink-0" />
                  <span>From History</span>
                </button>
              </div>

              {showHistory && (
                <div className="rounded-2xl bg-[#FAF7EE] border border-[#E5DEC9] p-3 space-y-2">
                  <p className="text-[11px] font-black text-[#0B3528]">Recent Imported Plans</p>
                  {historyItems.length === 0 ? (
                    <p className="text-[11px] text-gray-500">No previous AI imports on this account yet.</p>
                  ) : (
                    historyItems.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setRawText(item.sourceText);
                          setShowHistory(false);
                        }}
                        className="w-full text-left p-2 rounded-xl bg-white border border-[#E5DEC9] hover:border-[#0F5B44] text-xs cursor-pointer"
                      >
                        <div className="font-bold text-[#0B3528]">{item.title}</div>
                        <div className="text-[10px] text-gray-500">
                          {item.daysCount} days • {item.destinationsCount} places
                        </div>
                      </button>
                    ))
                  )}
                </div>
              )}

              <button
                type="button"
                disabled={step === 'analyzing'}
                onClick={handleAnalyze}
                className="w-full py-3 rounded-full bg-[#0F5B44] hover:bg-[#0B4634] text-white text-sm font-black inline-flex items-center justify-center gap-2 shadow-sm disabled:opacity-60 cursor-pointer"
              >
                {step === 'analyzing' ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Analyzing Travel Plan...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4 text-amber-300" />
                    <span>IMPORT MY TRIP PLAN →</span>
                  </>
                )}
              </button>
            </div>

            {/* WHAT WILL BE CREATED 4x2 GRID */}
            <div className="space-y-2.5 pt-1">
              <h3 className="text-[15px] font-black text-[#0B3528] flex items-center gap-2">
                <Target className="w-4 h-4 text-[#0F5B44]" />
                <span>What will be created?</span>
              </h3>
              <div className="grid grid-cols-4 gap-1.5 sm:gap-2">
                {whatWillBeCreatedCards.map((c) => {
                  const Icon = c.icon;
                  return (
                    <div
                      key={c.label}
                      className="relative bg-white rounded-2xl border border-[#E5DEC9] px-1.5 py-2.5 text-center space-y-1 shadow-2xs"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#16A34A] absolute top-1.5 right-1.5" />
                      <Icon className={`w-5 h-5 mx-auto ${c.color}`} />
                      <p className="text-[9.5px] sm:text-[11px] font-black text-[#0B3528] leading-tight tracking-tight">
                        {c.label}
                      </p>
                      {c.sub && <p className="text-[9px] text-gray-500 leading-tight">{c.sub}</p>}
                    </div>
                  );
                })}
              </div>

              <div className="rounded-2xl bg-[#EFF5F1] border border-[#D4E5DA] p-3 flex items-start gap-2.5 text-[11px] text-[#0B3528]">
                <Info className="w-4 h-4 text-[#0F5B44] shrink-0 mt-0.5" />
                <span>
                  You can review, edit and confirm all details before the trip is created in your NIKDHARA account.
                </span>
              </div>
            </div>
          </>
        )}

        {/* STEP 3 & 4: REVIEW & EDIT EXTRACTED TRIP */}
        {(step === 'review' || step === 'creating') && draft && (
          <div className="space-y-3">
            <div className="bg-white rounded-2xl border border-[#E5DEC9] p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-black text-[#0B3528]">Your Trip Is Ready!</h2>
                  <p className="text-[11px] text-gray-500">
                    {draft.days.length} days • {draft.places.length} places • {draft.transport.length} transport •{' '}
                    {draft.accommodations.length} stays • {(draft.bookings || []).length} bookings
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setStep('paste')}
                  className="px-3 py-1.5 rounded-xl bg-[#FAF7EE] border border-[#E5DEC9] text-[11px] font-bold text-[#0B3528] cursor-pointer"
                >
                  Edit Source Text
                </button>
              </div>
              {completeness && (
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-bold text-[#0B3528]">
                      Completeness: {completeness.explanation}
                    </span>
                    <span className="font-black text-[#0F5B44]">{completeness.percentage}%</span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-[#EFF5F1] overflow-hidden">
                    <div
                      className="h-full bg-[#0F5B44]"
                      style={{ width: `${completeness.percentage}%` }}
                    />
                  </div>
                </div>
              )}
            </div>

            {duplicateWarning && (
              <div className="rounded-2xl bg-sky-50 border border-sky-200 p-3 flex items-start gap-2 text-xs text-sky-900">
                <Info className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
                <div>
                  <span className="font-black">Possible Duplicate Plan Detected:</span>{' '}
                  {duplicateWarning.kind === 'trip'
                    ? `Active trip "${duplicateWarning.title}" already matches this plan. You can compare & update it below or save a new copy.`
                    : `Saved import "${duplicateWarning.title}" (${duplicateWarning.status}) already matches this plan.`}
                </div>
              </div>
            )}

            {(draft.warnings.length > 0 || draft.missingFields.length > 0) && (
              <div className="rounded-2xl bg-amber-50 border border-amber-200 p-3 space-y-1.5 text-xs text-amber-900">
                <div className="font-black flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 text-amber-600" />
                  <span>Review Warnings &amp; Missing Information</span>
                </div>
                {draft.warnings.map((w, idx) => (
                  <p key={`w-${idx}`} className="text-[11px]">• {w}</p>
                ))}
                {draft.missingFields.length > 0 && (
                  <p className="text-[11px]">
                    <span className="font-bold">Missing (not fabricated):</span> {draft.missingFields.join(', ')}
                  </p>
                )}
              </div>
            )}

            {/* TRIP OVERVIEW */}
            <div className="bg-white rounded-2xl border border-[#E5DEC9] p-3.5 space-y-2.5">
              <button
                type="button"
                onClick={() => toggleSection('overview')}
                className="w-full flex items-center justify-between text-left cursor-pointer"
              >
                <span className="text-xs font-black text-[#0B3528]">1. Trip Overview</span>
                {expanded.overview ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>
              {expanded.overview && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-[10px] font-bold text-gray-500">Trip Title</label>
                      <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded border ${ORIGIN_BADGE[draft.title.origin].cls}`}>
                        {ORIGIN_BADGE[draft.title.origin].label}
                      </span>
                    </div>
                    <input
                      type="text"
                      value={draft.title.value}
                      onChange={(e) =>
                        setDraft({ ...draft, title: { value: e.target.value, origin: 'explicit' } })
                      }
                      className="w-full px-2.5 py-1.5 rounded-xl border border-[#E5DEC9] bg-[#FCFBF7]"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-[10px] font-bold text-gray-500">Origin City</label>
                      <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded border ${ORIGIN_BADGE[draft.origin.origin].cls}`}>
                        {ORIGIN_BADGE[draft.origin.origin].label}
                      </span>
                    </div>
                    <input
                      type="text"
                      value={draft.origin.value}
                      placeholder="Enter origin city"
                      onChange={(e) =>
                        setDraft({ ...draft, origin: { value: e.target.value, origin: e.target.value.trim() ? 'explicit' : 'missing' } })
                      }
                      className="w-full px-2.5 py-1.5 rounded-xl border border-[#E5DEC9] bg-[#FCFBF7]"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-[10px] font-bold text-gray-500">Start Date</label>
                      <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded border ${ORIGIN_BADGE[draft.startDate.origin].cls}`}>
                        {ORIGIN_BADGE[draft.startDate.origin].label}
                      </span>
                    </div>
                    <input
                      type="date"
                      value={draft.startDate.value}
                      onChange={(e) =>
                        setDraft({ ...draft, startDate: { value: e.target.value, origin: 'explicit' } })
                      }
                      className="w-full px-2.5 py-1.5 rounded-xl border border-[#E5DEC9] bg-[#FCFBF7]"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-[10px] font-bold text-gray-500">End Date</label>
                      <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded border ${ORIGIN_BADGE[draft.endDate.origin].cls}`}>
                        {ORIGIN_BADGE[draft.endDate.origin].label}
                      </span>
                    </div>
                    <input
                      type="date"
                      value={draft.endDate.value}
                      onChange={(e) =>
                        setDraft({ ...draft, endDate: { value: e.target.value, origin: 'explicit' } })
                      }
                      className="w-full px-2.5 py-1.5 rounded-xl border border-[#E5DEC9] bg-[#FCFBF7]"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* BUDGET */}
            <div className="bg-white rounded-2xl border border-[#E5DEC9] p-3.5 space-y-2.5">
              <button
                type="button"
                onClick={() => toggleSection('budget')}
                className="w-full flex items-center justify-between text-left cursor-pointer"
              >
                <span className="text-xs font-black text-[#0B3528]">
                  2. Budget ({draft.budget.totalBudget.value > 0 ? `₹${draft.budget.totalBudget.value.toLocaleString('en-IN')}` : 'Not provided'})
                </span>
                {expanded.budget ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>
              {expanded.budget && (
                <div className="space-y-2 text-xs">
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      value={draft.budget.totalBudget.value}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          budget: {
                            ...draft.budget,
                            totalBudget: { value: Number(e.target.value || 0), origin: 'explicit' },
                          },
                        })
                      }
                      className="w-40 px-2.5 py-1.5 rounded-xl border border-[#E5DEC9] bg-[#FCFBF7]"
                    />
                    <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded border ${ORIGIN_BADGE[draft.budget.totalBudget.origin].cls}`}>
                      {ORIGIN_BADGE[draft.budget.totalBudget.origin].label}
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* DAY-WISE ITINERARY */}
            <div className="bg-white rounded-2xl border border-[#E5DEC9] p-3.5 space-y-2.5">
              <button
                type="button"
                onClick={() => toggleSection('itinerary')}
                className="w-full flex items-center justify-between text-left cursor-pointer"
              >
                <span className="text-xs font-black text-[#0B3528]">
                  3. Day-wise Itinerary ({draft.days.length} Days)
                </span>
                {expanded.itinerary ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>
              {expanded.itinerary && (
                <div className="space-y-2">
                  {draft.days.length === 0 && (
                    <p className="text-[11px] text-gray-500 bg-[#FCFBF7] border border-[#E5DEC9] rounded-xl p-2.5">
                      No day-wise itinerary was identified in your plan. Add a day below or edit your source text.
                    </p>
                  )}
                  {draft.days.map((d, dIdx) => (
                    <div key={d.dayNumber} className="rounded-xl bg-[#FCFBF7] border border-[#E5DEC9] p-2.5 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-black text-[#0F5B44]">
                          Day {d.dayNumber} {d.date ? `(${d.date})` : ''}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setDraft({
                              ...draft,
                              days: draft.days.filter((_, idx) => idx !== dIdx),
                            })
                          }
                          className="text-rose-600 p-1 cursor-pointer"
                          aria-label={`Remove Day ${d.dayNumber}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <input
                        type="text"
                        value={d.title}
                        onChange={(e) => {
                          const next = [...draft.days];
                          next[dIdx] = { ...d, title: e.target.value };
                          setDraft({ ...draft, days: next });
                        }}
                        className="w-full px-2 py-1 rounded-lg border border-[#E5DEC9] bg-white text-xs font-bold"
                      />
                      <ul className="space-y-1 pl-2">
                        {d.activities.map((a, aIdx) => (
                          <li key={aIdx} className="text-[11px] text-gray-700 flex items-center justify-between gap-2">
                            <span>• {a.title}</span>
                            <button
                              type="button"
                              onClick={() => {
                                const next = [...draft.days];
                                next[dIdx] = {
                                  ...d,
                                  activities: d.activities.filter((_, i) => i !== aIdx),
                                };
                                setDraft({ ...draft, days: next });
                              }}
                              className="text-gray-400 hover:text-rose-600 cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() =>
                      setDraft({
                        ...draft,
                        days: [
                          ...draft.days,
                          {
                            dayNumber: (draft.days[draft.days.length - 1]?.dayNumber || 0) + 1,
                            dateOrigin: 'missing',
                            title: `Day ${(draft.days[draft.days.length - 1]?.dayNumber || 0) + 1}`,
                            destinations: [],
                            activities: [],
                            origin: 'explicit',
                          },
                        ],
                      })
                    }
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-[#0F5B44] cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Day</span>
                  </button>
                </div>
              )}
            </div>

            {/* 4. PLACES */}
            <div className="bg-white rounded-2xl border border-[#E5DEC9] p-3.5 space-y-2.5 text-xs">
              <button
                type="button"
                onClick={() => toggleSection('places')}
                className="w-full flex items-center justify-between text-left cursor-pointer"
              >
                <span className="font-black text-[#0B3528]">4. Places &amp; Destinations ({draft.places.length})</span>
                {expanded.places ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>
              {expanded.places && (
                <div className="space-y-2">
                  {draft.places.length === 0 && (
                    <p className="text-[11px] text-gray-500 bg-[#FCFBF7] border border-[#E5DEC9] rounded-xl p-2.5">
                      No destinations identified yet. Add a destination below.
                    </p>
                  )}
                  {draft.places.map((p, idx) => (
                    <div key={p.id} className="flex items-center gap-2 rounded-xl bg-[#FCFBF7] border border-[#E5DEC9] p-2">
                      <input
                        type="text"
                        value={p.name}
                        onChange={(e) => {
                          const next = [...draft.places];
                          next[idx] = { ...p, name: e.target.value, origin: 'explicit' };
                          setDraft({ ...draft, places: next });
                        }}
                        className="flex-1 px-2 py-1 rounded-lg border border-[#E5DEC9] bg-white font-bold"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setDraft({ ...draft, places: draft.places.filter((_, i) => i !== idx) })
                        }
                        className="text-rose-500 p-1 cursor-pointer"
                        aria-label="Remove place"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() =>
                      setDraft({
                        ...draft,
                        places: [
                          ...draft.places,
                          {
                            id: `pl-${Date.now()}`,
                            name: 'New Place',
                            placeType: 'Sightseeing',
                            origin: 'explicit',
                          },
                        ],
                      })
                    }
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-[#0F5B44] cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Place</span>
                  </button>
                </div>
              )}
            </div>

            {/* 5. TRANSPORT */}
            <div className="bg-white rounded-2xl border border-[#E5DEC9] p-3.5 space-y-2.5 text-xs">
              <button
                type="button"
                onClick={() => toggleSection('transport')}
                className="w-full flex items-center justify-between text-left cursor-pointer"
              >
                <span className="font-black text-[#0B3528]">5. Transport ({draft.transport.length})</span>
                {expanded.transport ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>
              {expanded.transport && (
                <div className="space-y-2">
                  {draft.transport.length === 0 && (
                    <p className="text-[11px] text-gray-500 bg-[#FCFBF7] border border-[#E5DEC9] rounded-xl p-2.5">
                      No transport journeys were identified in your travel plan.
                    </p>
                  )}
                  {draft.transport.map((t, idx) => (
                    <div key={t.id} className="rounded-xl bg-[#FCFBF7] border border-[#E5DEC9] p-2 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <input
                          type="text"
                          value={t.fromLocation || t.toLocation ? `${t.fromLocation || '?'} → ${t.toLocation || '?'}` : t.serviceName || 'Transport Leg'}
                          onChange={(e) => {
                            const parts = e.target.value.split('→').map((s) => s.trim());
                            const next = [...draft.transport];
                            next[idx] = {
                              ...t,
                              fromLocation: parts[0] || t.fromLocation,
                              toLocation: parts[1] || t.toLocation,
                            };
                            setDraft({ ...draft, transport: next });
                          }}
                          className="flex-1 px-2 py-1 rounded-lg border border-[#E5DEC9] bg-white font-bold"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setDraft({ ...draft, transport: draft.transport.filter((_, i) => i !== idx) })
                          }
                          className="text-rose-500 p-1 cursor-pointer"
                          aria-label="Remove transport"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-gray-600">
                        <span>Mode: {t.mode}</span>
                        {t.serviceName && <span>• {t.serviceName}</span>}
                        {t.serviceNumber && <span>• #{t.serviceNumber}</span>}
                        {t.date && <span>• {t.date}</span>}
                        <span>• Status: {t.bookingStatus}</span>
                      </div>
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() =>
                      setDraft({
                        ...draft,
                        transport: [
                          ...draft.transport,
                          {
                            id: `tr-${Date.now()}`,
                            mode: 'Train',
                            serviceNumberOrigin: 'missing',
                            fromLocation: draft.origin.value || 'Origin',
                            toLocation: draft.destinations.value[0] || 'Destination',
                            bookingStatus: 'Needs verification',
                            origin: 'explicit',
                          },
                        ],
                      })
                    }
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-[#0F5B44] cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Transport</span>
                  </button>
                </div>
              )}
            </div>

            {/* 6. ACCOMMODATION */}
            <div className="bg-white rounded-2xl border border-[#E5DEC9] p-3.5 space-y-2.5 text-xs">
              <button
                type="button"
                onClick={() => toggleSection('accommodation')}
                className="w-full flex items-center justify-between text-left cursor-pointer"
              >
                <span className="font-black text-[#0B3528]">6. Accommodation ({draft.accommodations.length})</span>
                {expanded.accommodation ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>
              {expanded.accommodation && (
                <div className="space-y-2">
                  {draft.accommodations.length === 0 && (
                    <p className="text-[11px] text-gray-500 bg-[#FCFBF7] border border-[#E5DEC9] rounded-xl p-2.5">
                      Accommodation not specified in your travel plan.
                    </p>
                  )}
                  {draft.accommodations.map((s, idx) => (
                    <div key={s.id} className="flex items-center gap-2 rounded-xl bg-[#FCFBF7] border border-[#E5DEC9] p-2">
                      <input
                        type="text"
                        value={s.name}
                        onChange={(e) => {
                          const next = [...draft.accommodations];
                          next[idx] = { ...s, name: e.target.value, origin: 'explicit' };
                          setDraft({ ...draft, accommodations: next });
                        }}
                        className="flex-1 px-2 py-1 rounded-lg border border-[#E5DEC9] bg-white font-bold"
                      />
                      <span className="text-[10px] text-gray-500">{s.city}</span>
                      <button
                        type="button"
                        onClick={() =>
                          setDraft({
                            ...draft,
                            accommodations: draft.accommodations.filter((_, i) => i !== idx),
                          })
                        }
                        className="text-rose-500 p-1 cursor-pointer"
                        aria-label="Remove stay"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() =>
                      setDraft({
                        ...draft,
                        accommodations: [
                          ...draft.accommodations,
                          {
                            id: `st-${Date.now()}`,
                            name: 'New Stay / Hotel',
                            stayType: 'Hotel',
                            city: draft.destinations.value[0] || 'City',
                            bookingStatus: 'Booking pending',
                            origin: 'explicit',
                          },
                        ],
                      })
                    }
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-[#0F5B44] cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Stay</span>
                  </button>
                </div>
              )}
            </div>

            {/* 7. BOOKINGS */}
            <div className="bg-white rounded-2xl border border-[#E5DEC9] p-3.5 space-y-2.5 text-xs">
              <button
                type="button"
                onClick={() => toggleSection('bookings')}
                className="w-full flex items-center justify-between text-left cursor-pointer"
              >
                <span className="font-black text-[#0B3528] inline-flex items-center gap-1.5">
                  <Ticket className="w-3.5 h-3.5 text-[#0F5B44]" />
                  <span>7. Bookings &amp; Tickets ({(draft.bookings || []).length})</span>
                </span>
                {expanded.bookings ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>
              {expanded.bookings && (
                <div className="space-y-2">
                  {(draft.bookings || []).length === 0 && (
                    <p className="text-[11px] text-gray-500 bg-[#FCFBF7] border border-[#E5DEC9] rounded-xl p-2.5">
                      No bookings were identified in your travel plan.
                    </p>
                  )}
                  {(draft.bookings || []).map((b, idx) => (
                    <div key={b.id} className="flex items-center gap-2 rounded-xl bg-[#FCFBF7] border border-[#E5DEC9] p-2">
                      <input
                        type="text"
                        value={b.title}
                        onChange={(e) => {
                          const next = [...(draft.bookings || [])];
                          next[idx] = { ...b, title: e.target.value };
                          setDraft({ ...draft, bookings: next });
                        }}
                        className="flex-1 px-2 py-1 rounded-lg border border-[#E5DEC9] bg-white font-bold"
                      />
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">
                        {b.status}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setDraft({
                            ...draft,
                            bookings: (draft.bookings || []).filter((_, i) => i !== idx),
                          })
                        }
                        className="text-rose-500 p-1 cursor-pointer"
                        aria-label="Remove booking"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() =>
                      setDraft({
                        ...draft,
                        bookings: [
                          ...(draft.bookings || []),
                          {
                            id: `bk-${Date.now()}`,
                            title: 'New Ticket / Booking (Verify)',
                            bookingType: 'Other',
                            status: 'Needs verification',
                            origin: 'explicit',
                          },
                        ],
                      })
                    }
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-[#0F5B44] cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Booking</span>
                  </button>
                </div>
              )}
            </div>

            {/* 8. CHECKLIST */}
            <div className="bg-white rounded-2xl border border-[#E5DEC9] p-3.5 space-y-2.5 text-xs">
              <button
                type="button"
                onClick={() => toggleSection('checklist')}
                className="w-full flex items-center justify-between text-left cursor-pointer"
              >
                <span className="font-black text-[#0B3528]">8. Checklist &amp; Packing ({draft.checklist.length})</span>
                {expanded.checklist ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>
              {expanded.checklist && (
                <div className="space-y-2">
                  {draft.checklist.map((c, idx) => (
                    <div key={`chk-${idx}`} className="flex items-center gap-2 rounded-xl bg-[#FCFBF7] border border-[#E5DEC9] p-2">
                      <input
                        type="text"
                        value={c.title}
                        onChange={(e) => {
                          const next = [...draft.checklist];
                          next[idx] = { ...c, title: e.target.value };
                          setDraft({ ...draft, checklist: next });
                        }}
                        className="flex-1 px-2 py-1 rounded-lg border border-[#E5DEC9] bg-white"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setDraft({
                            ...draft,
                            checklist: draft.checklist.filter((_, i) => i !== idx),
                          })
                        }
                        className="text-rose-500 p-1 cursor-pointer"
                        aria-label="Remove checklist item"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() =>
                      setDraft({
                        ...draft,
                        checklist: [
                          ...draft.checklist,
                          { title: 'Carry ID & travel documents', category: 'Packing', origin: 'explicit' },
                        ],
                      })
                    }
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-[#0F5B44] cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Checklist Item</span>
                  </button>
                </div>
              )}
            </div>

            {/* 9. NOTES */}
            <div className="bg-white rounded-2xl border border-[#E5DEC9] p-3.5 space-y-2.5 text-xs">
              <button
                type="button"
                onClick={() => toggleSection('notes')}
                className="w-full flex items-center justify-between text-left cursor-pointer"
              >
                <span className="font-black text-[#0B3528]">9. Notes &amp; Tips ({draft.notes.length})</span>
                {expanded.notes ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>
              {expanded.notes && (
                <div className="space-y-2">
                  {draft.notes.map((n, idx) => (
                    <div key={`note-${idx}`} className="flex items-center gap-2 rounded-xl bg-[#FCFBF7] border border-[#E5DEC9] p-2">
                      <input
                        type="text"
                        value={n.content}
                        onChange={(e) => {
                          const next = [...draft.notes];
                          next[idx] = { ...n, content: e.target.value };
                          setDraft({ ...draft, notes: next });
                        }}
                        className="flex-1 px-2 py-1 rounded-lg border border-[#E5DEC9] bg-white"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setDraft({
                            ...draft,
                            notes: draft.notes.filter((_, i) => i !== idx),
                          })
                        }
                        className="text-rose-500 p-1 cursor-pointer"
                        aria-label="Remove note"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() =>
                      setDraft({
                        ...draft,
                        notes: [
                          ...draft.notes,
                          { title: 'Travel Note', content: 'Add travel tip or note', category: 'Travel Tip', origin: 'explicit' },
                        ],
                      })
                    }
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-[#0F5B44] cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Note</span>
                  </button>
                </div>
              )}
            </div>

            {/* SOURCE PLAN & OPTIONAL RE-IMPORT COMPARE */}
            <div className="bg-white rounded-2xl border border-[#E5DEC9] p-3.5 space-y-2.5 text-xs">
              <label className="flex items-center gap-2 font-bold text-[#0B3528] cursor-pointer">
                <input
                  type="checkbox"
                  checked={saveSourcePlan}
                  onChange={(e) => setSaveSourcePlan(e.target.checked)}
                />
                <span>Save original ChatGPT text as &ldquo;Source Plan&rdquo; note inside trip</span>
              </label>

              {existingTrips.length > 0 && (
                <div className="space-y-1.5 pt-1 border-t border-[#ECE6D6]">
                  <label className="text-[10px] font-bold text-gray-500">
                    Optional: Re-import &amp; compare against an existing trip
                  </label>
                  <select
                    value={targetExistingTripId}
                    onChange={(e) => handleCompareTargetChange(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-xl border border-[#E5DEC9] bg-[#FCFBF7] text-xs"
                  >
                    <option value="">Create as a brand new trip (Recommended)</option>
                    {existingTrips.map((t) => (
                      <option key={t.id} value={t.id}>
                        Update &ldquo;{t.title}&rdquo; ({t.startDate})
                      </option>
                    ))}
                  </select>
                  {diffSummary && (
                    <div className="rounded-xl bg-sky-50 border border-sky-200 p-2 text-[11px] text-sky-900">
                      Comparing against <strong>{diffSummary.existingTitle}</strong>: {diffSummary.existingDays} →{' '}
                      {diffSummary.incomingDays} days ({diffSummary.newDaysCount} new), Budget ₹
                      {diffSummary.existingBudget.toLocaleString('en-IN')} → ₹
                      {diffSummary.incomingBudget.toLocaleString('en-IN')}.
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* STAGE 3: THREE DISTINCT USER ACTIONS */}
            {confirmAddTripOpen ? (
              <div className="bg-white rounded-2xl border-2 border-[#0F5B44] p-4 space-y-3 text-xs shadow-sm">
                <div className="font-black text-sm text-[#0B3528]">
                  Confirm Adding &ldquo;{draft.title.value}&rdquo; to Your Trips?
                </div>
                <p className="text-[11px] text-gray-600">
                  This will create an active trip with {draft.days.length} days, {draft.places.length} places,{' '}
                  {draft.transport.length} transport legs, {draft.accommodations.length} stays, and{' '}
                  {(draft.bookings || []).length} bookings in your NIKDHARA account.
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmAddTripOpen(false)}
                    className="py-2.5 rounded-xl bg-[#FAF7EE] border border-[#E5DEC9] text-[#0B3528] font-bold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={step === 'creating'}
                    onClick={() => void handleCreateTrip()}
                    className="py-2.5 rounded-xl bg-[#0F5B44] text-white font-black inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4 text-amber-300" />
                    <span>Confirm &amp; Add Trip</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                <button
                  type="button"
                  disabled={step === 'creating'}
                  onClick={() => setConfirmAddTripOpen(true)}
                  className="w-full py-3.5 rounded-2xl bg-[#0F5B44] hover:bg-[#0B4634] text-white text-sm font-black inline-flex items-center justify-center gap-2 shadow-sm disabled:opacity-60 cursor-pointer"
                >
                  {step === 'creating' ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Creating Trip in NIKDHARA...</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-4 h-4 text-amber-300" />
                      <span>{targetExistingTripId ? 'Update Existing Trip' : 'ADD TRIP'}</span>
                    </>
                  )}
                </button>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={step === 'creating'}
                    onClick={() => void handleSaveStatus('archived_for_later')}
                    className="py-2.5 px-3 rounded-2xl bg-white border border-[#E5DEC9] hover:border-[#0F5B44] text-[#0B3528] text-xs font-black inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Archive className="w-3.5 h-3.5 text-[#0F5B44]" />
                    <span>SAVE FOR ARCHIVE LATER</span>
                  </button>
                  <button
                    type="button"
                    disabled={step === 'creating'}
                    onClick={() => void handleSaveStatus('held')}
                    className="py-2.5 px-3 rounded-2xl bg-[#FAF7EE] border border-[#E5DEC9] hover:border-amber-500 text-[#0B3528] text-xs font-black inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <PauseCircle className="w-3.5 h-3.5 text-amber-600" />
                    <span>HOLD</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
      </div>

      {/* BOTTOM MISTY LANDSCAPE ACCENT */}
      <div
        className="h-14 w-full bg-cover bg-bottom opacity-80 pointer-events-none"
        style={{
          backgroundImage:
            "linear-gradient(180deg, rgba(250,247,238,0.95) 0%, rgba(250,247,238,0.1) 100%), url('/images/flow/bottom_landscape_clean_nobutton.jpg')",
        }}
        aria-hidden="true"
      />
    </div>
  );
};
