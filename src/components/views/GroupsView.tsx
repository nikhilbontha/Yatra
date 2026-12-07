'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Backpack,
  Calendar,
  Camera,
  Check,
  CheckCircle2,
  Compass,
  Copy,
  ExternalLink,
  FileText,
  IndianRupee,
  LayoutDashboard,
  Link2,
  Lock,
  MapPin,
  MessageSquare,
  MoreVertical,
  Plus,
  QrCode,
  Receipt,
  Settings,
  Share2,
  ShieldAlert,
  Sparkles,
  Target,
  Ticket,
  Trash2,
  UserPlus,
  Users,
  Vote,
  Wallet,
} from 'lucide-react';
import {
  computeGroupSettlements,
  computeKittyStats,
  createDefaultGroupWorkspaces,
  duplicateGroupWorkspace,
  GroupMember,
  GroupRole,
  GroupTabId,
  loadGroupWorkspaces,
  saveGroupWorkspaces,
  TravelGroupWorkspace,
} from '@/lib/group-trips-engine';
import { getCanonicalDestinations } from '@/lib/destination-classification';
import { getEffectiveDestinationImageUrl } from '@/lib/destination-image-engine';
import { generateUUID } from '@/lib/uuid';
import { GroupsExpenseModules } from './GroupsExpenseModules';
import { GroupsOperationsModules } from './GroupsOperationsModules';

export { computeGroupSettlements } from '@/lib/group-trips-engine';
export type {
  GroupRole,
  GroupMember,
  GroupExpense,
  GroupTask,
  GroupMessage,
  TravelGroupWorkspace,
} from '@/lib/group-trips-engine';

const WORKSPACE_TABS: {
  id: GroupTabId;
  label: string;
  mobileLabel?: string;
  icon: React.ComponentType<{ className?: string }>;
  badgeDot?: boolean;
}[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'members', label: 'Members', icon: Users },
  { id: 'itinerary', label: 'Itinerary', icon: Compass },
  { id: 'expenses', label: 'Expenses', icon: IndianRupee },
  { id: 'bookings', label: 'Bookings', icon: Ticket },
  { id: 'tasks', label: 'Tasks', icon: Backpack },
  { id: 'polls', label: 'Polls & Voting', mobileLabel: 'Polls', icon: Vote },
  { id: 'chat', label: 'Chat', icon: MessageSquare, badgeDot: true },
  { id: 'map', label: 'Live Map', icon: MapPin },
  { id: 'memories', label: 'Memories', icon: Camera },
  { id: 'documents', label: 'Documents', mobileLabel: 'Docs', icon: FileText },
  { id: 'safety', label: 'Safety & SOS', mobileLabel: 'Safety', icon: ShieldAlert },
  { id: 'reports', label: 'Reports', icon: Receipt },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export const GroupsView: React.FC<{ currentUserName?: string }> = ({
  currentUserName = 'You',
}) => {
  const [groups, setGroups] = useState<TravelGroupWorkspace[]>(() =>
    createDefaultGroupWorkspaces(currentUserName)
  );
  const [activeGroupId, setActiveGroupId] = useState<string>('grp-demo-1');
  const [activeTab, setActiveTab] = useState<GroupTabId>('overview');

  useEffect(() => {
    const loaded = loadGroupWorkspaces(currentUserName);
    if (loaded.length > 0) {
      setGroups(loaded);
      setActiveGroupId((prev) => (loaded.some((g) => g.id === prev) ? prev : loaded[0].id));
    }
  }, [currentUserName]);
  const [mobileTabPage, setMobileTabPage] = useState<0 | 1>(0);
  const [selectedDayIdx, setSelectedDayIdx] = useState(0);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [showQrModal, setShowQrModal] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Create group state
  const [newName, setNewName] = useState('');
  const [newDest, setNewDest] = useState('');
  const [newStart, setNewStart] = useState('2026-12-15');
  const [newEnd, setNewEnd] = useState('2026-12-20');
  const [newDesc, setNewDesc] = useState('');

  // Add member state
  const [memName, setMemName] = useState('');
  const [memEmail, setMemEmail] = useState('');
  const [memUpi, setMemUpi] = useState('');
  const [memRole, setMemRole] = useState<GroupRole>('Member');

  const activeGroup = useMemo(
    () => groups.find((g) => g.id === activeGroupId) || groups[0],
    [groups, activeGroupId]
  );

  const heroDestinationImage = useMemo(() => {
    if (!activeGroup) return '';
    const canonical = getCanonicalDestinations();
    const destLower = activeGroup.destinations.toLowerCase();
    const match =
      canonical.find((d) => destLower.includes(d.name.toLowerCase())) ||
      canonical.find((d) => d.state.toLowerCase().includes('tamil nadu')) ||
      canonical[0];
    return match ? getEffectiveDestinationImageUrl(match) : '';
  }, [activeGroup]);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 2600);
  };

  const persist = (next: TravelGroupWorkspace[]) => {
    setGroups(next);
    saveGroupWorkspaces(next);
  };

  const updateActive = (updater: (g: TravelGroupWorkspace) => TravelGroupWorkspace) => {
    if (!activeGroup) return;
    persist(groups.map((g) => (g.id === activeGroup.id ? updater(g) : g)));
  };

  const handleCreateGroup = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    const created: TravelGroupWorkspace = {
      id: `grp-${generateUUID().slice(0, 8)}`,
      name: newName.trim(),
      description: newDesc.trim() || 'Private collaborative group journey.',
      destinations: newDest.trim() || 'Bharat',
      inviteCode: `NIK-${Math.random().toString(36).slice(2, 7).toUpperCase()}`,
      status: 'Upcoming',
      startDate: newStart,
      endDate: newEnd,
      totalBudget: 30000,
      perPersonLimit: 10000,
      baseCurrency: 'INR',
      offlineQueuedUpdates: 0,
      lastSyncedAt: new Date().toISOString(),
      members: [
        {
          id: `m-${generateUUID().slice(0, 6)}`,
          name: currentUserName,
          email: 'owner@nikdhara.app',
          role: 'Owner',
          checkInStatus: 'Not Started',
          locationConsent: false,
        },
      ],
      expenses: [],
      kittyTransactions: [],
      settlements: [],
      tasks: [],
      messages: [
        {
          id: `msg-${generateUUID().slice(0, 6)}`,
          author: currentUserName,
          body: `Created "${newName.trim()}"! Invite everyone using code.`,
          time: 'Just now',
          kind: 'announcement',
          pinned: true,
        },
      ],
      itinerary: [],
      proposals: [],
      changeLogs: [],
      bookings: [],
      polls: [],
      mapPins: [],
      memories: [],
      documents: [],
    };
    const next = [created, ...groups];
    persist(next);
    setActiveGroupId(created.id);
    setShowCreateForm(false);
    setNewName('');
    setNewDest('');
    setNewDesc('');
    setActiveTab('overview');
  };

  const handleAddMember = (e: React.FormEvent) => {
    e.preventDefault();
    if (!memName.trim()) return;
    const m: GroupMember = {
      id: `m-${generateUUID().slice(0, 6)}`,
      name: memName.trim(),
      email: memEmail.trim() || `${memName.trim().toLowerCase().replace(/\s+/g, '')}@nikdhara.app`,
      upiId: memUpi.trim() || undefined,
      role: memRole,
      checkInStatus: 'Not Started',
      locationConsent: false,
    };
    updateActive((g) => ({ ...g, members: [...g.members, m] }));
    setMemName('');
    setMemEmail('');
    setMemUpi('');
  };

  const balances = useMemo(
    () =>
      activeGroup
        ? computeGroupSettlements(activeGroup.members, activeGroup.expenses, activeGroup.settlements || [])
        : [],
    [activeGroup]
  );

  const kittyStats = useMemo(
    () => computeKittyStats(activeGroup?.kittyTransactions || []),
    [activeGroup]
  );

  if (!activeGroup) return null;

  const totalSpent = activeGroup.expenses.reduce((s, e) => {
    const amt = (e.amount + (e.gstAmount || 0) + (e.tipAmount || 0)) * (e.fxRateToInr || 1);
    return s + (e.isRefund ? -amt : amt);
  }, 0);
  const budgetCap = activeGroup.totalBudget || 40000;
  const budgetPct = Math.min(100, Math.round((totalSpent / Math.max(1, budgetCap)) * 100));
  const confirmedBookings = (activeGroup.bookings || []).filter(
    (b) => b.status === 'Confirmed' || b.status === 'Booked'
  ).length;
  const pendingTasks = activeGroup.tasks.filter((t) => !t.done).length;
  const itineraryDays = activeGroup.itinerary || [];
  const activeDay = itineraryDays[selectedDayIdx] || itineraryDays[0];
  const stopsList = activeGroup.destinations
    .split('·')
    .map((s) => s.trim())
    .filter(Boolean);

  return (
    <div className="min-h-screen bg-[#FAF6ED] text-[#0B3528] pb-24">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 pt-4 space-y-4">
        {toastMsg && (
          <div className="rounded-xl bg-emerald-900 text-white px-4 py-2 text-xs font-semibold flex items-center gap-2 shadow-md">
            <CheckCircle2 className="w-4 h-4 text-[#D4AF37]" />
            {toastMsg}
          </div>
        )}

        {/* PAGE HEADER (Matches mobile reference) */}
        <div className="flex items-center justify-between gap-2 px-1">
          <div>
            <h2 className="text-lg sm:text-xl font-bold text-[#0B3528] leading-tight">
              Group Trips &amp; Expense Splitting
            </h2>
            <p className="text-[11px] sm:text-xs text-[#5B6D65]">
              Plan • Organize • Travel • Share • Settle Together
            </p>
          </div>
          <select
            value={activeGroup.id}
            onChange={(e) => {
              setActiveGroupId(e.target.value);
              setSelectedDayIdx(0);
            }}
            className="lg:hidden rounded-xl bg-white border border-[#D8CEB8] text-[#0B3528] text-xs px-2.5 py-1.5 font-semibold"
          >
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
        </div>

        {/* HERO BANNER CARD */}
        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-[#0B3528] via-[#0E4A38] to-[#0B3528] text-white shadow-lg border border-[#185A45]">
          {heroDestinationImage && (
            <div
              className="absolute inset-y-0 right-0 w-1/2 sm:w-2/5 opacity-45 pointer-events-none bg-cover bg-center"
              style={{
                backgroundImage: `url(${heroDestinationImage})`,
                maskImage: 'linear-gradient(to left, rgba(0,0,0,1) 30%, rgba(0,0,0,0) 100%)',
                WebkitMaskImage: 'linear-gradient(to left, rgba(0,0,0,1) 30%, rgba(0,0,0,0) 100%)',
              }}
            />
          )}

          <div className="relative z-10 p-4 sm:p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
            <div className="space-y-1 max-w-2xl">
              <div className="flex items-center gap-1.5 text-[10px] sm:text-[11px] uppercase tracking-wider text-[#D4AF37] font-bold">
                <Lock className="w-3 h-3" />
                PRIVATE GROUP TRIP · Private Travel Groups
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl sm:text-3xl font-bold tracking-tight">{activeGroup.name}</h1>
                <span className="px-2 py-0.5 rounded-full bg-emerald-500/25 border border-emerald-300/40 text-emerald-100 text-[10px] sm:text-[11px] font-semibold">
                  {activeGroup.status || 'Active'}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] sm:text-sm text-emerald-100">
                <span>{activeGroup.members.length} Members</span>
                <span>·</span>
                <span>
                  {activeGroup.startDate || 'TBD'} – {activeGroup.endDate || 'TBD'}
                </span>
              </div>
              <p className="text-[11px] sm:text-xs text-emerald-100/90 flex items-center gap-1 pt-0.5 truncate">
                <MapPin className="w-3 h-3 text-[#D4AF37] shrink-0" />
                <span className="truncate">{activeGroup.destinations}</span>
              </p>
            </div>

            <div className="hidden lg:flex flex-col sm:items-end gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={activeGroup.id}
                  onChange={(e) => {
                    setActiveGroupId(e.target.value);
                    setSelectedDayIdx(0);
                  }}
                  className="rounded-xl bg-[#0B3528]/80 border border-white/25 text-white text-xs px-3 py-2 font-semibold backdrop-blur-sm"
                >
                  {groups.map((g) => (
                    <option key={g.id} value={g.id} className="text-[#0B3528]">
                      {g.name} ({g.members.length})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => setShowCreateForm(!showCreateForm)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#F5E7C4] text-[#0B3528] text-xs font-bold hover:bg-[#D4AF37] transition-colors shadow-sm"
                >
                  <Plus className="w-4 h-4" />
                  Create Group
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setActiveTab('members')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/95 text-[#0B3528] text-xs font-semibold hover:bg-white"
                >
                  <UserPlus className="w-3.5 h-3.5 text-[#0F5B44]" />
                  Invite Members
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (typeof navigator !== 'undefined' && navigator.clipboard) {
                      navigator.clipboard.writeText(
                        `Join "${activeGroup.name}" on NIKDHARA using invite code: ${activeGroup.inviteCode}`
                      );
                    }
                    showToast(`Invite link & code (${activeGroup.inviteCode}) copied!`);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/95 text-[#0B3528] text-xs font-semibold hover:bg-white"
                >
                  <Link2 className="w-3.5 h-3.5 text-[#0F5B44]" />
                  Share Link
                </button>
                <button
                  type="button"
                  onClick={() => setShowQrModal(!showQrModal)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/95 text-[#0B3528] text-xs font-semibold hover:bg-white"
                >
                  <QrCode className="w-3.5 h-3.5 text-[#0F5B44]" />
                  QR Code
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('settings')}
                  title="Group Settings"
                  className="p-1.5 rounded-xl bg-white/90 text-[#0B3528] hover:bg-white"
                >
                  <MoreVertical className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* MOBILE ACTION ROW (Fits cleanly on 390px without clipping) */}
        <div className="flex lg:hidden items-center justify-between gap-1.5">
          <button
            type="button"
            onClick={() => setShowCreateForm(!showCreateForm)}
            className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[#0B3528] text-white text-[11px] font-bold shadow-xs"
          >
            <Plus className="w-3 h-3" />
            Create Group
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('members')}
            className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white border border-[#E5DEC9] text-[#0B3528] text-[11px] font-semibold"
          >
            <UserPlus className="w-3 h-3 text-[#0F5B44]" />
            Invite
          </button>
          <button
            type="button"
            onClick={() => {
              if (typeof navigator !== 'undefined' && navigator.clipboard) {
                navigator.clipboard.writeText(
                  `Join "${activeGroup.name}" on NIKDHARA using invite code: ${activeGroup.inviteCode}`
                );
              }
              showToast(`Invite link & code (${activeGroup.inviteCode}) copied!`);
            }}
            className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white border border-[#E5DEC9] text-[#0B3528] text-[11px] font-semibold"
          >
            <Link2 className="w-3 h-3 text-[#0F5B44]" />
            Share
          </button>
          <button
            type="button"
            onClick={() => setShowQrModal(!showQrModal)}
            className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white border border-[#E5DEC9] text-[#0B3528] text-[11px] font-semibold"
          >
            <QrCode className="w-3 h-3 text-[#0F5B44]" />
            QR
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('settings')}
            aria-label="More options"
            className="shrink-0 p-1.5 rounded-xl bg-white border border-[#E5DEC9] text-[#0B3528]"
          >
            <MoreVertical className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* QR Code Quick Panel */}
        {showQrModal && (
          <div className="bg-white rounded-2xl border border-[#E5DEC9] p-4 shadow-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-14 h-14 rounded-xl bg-[#FAF6ED] border border-[#D8CEB8] flex items-center justify-center">
                <QrCode className="w-9 h-9 text-[#0B3528]" />
              </div>
              <div>
                <h3 className="font-bold text-sm">Group Invite Code: {activeGroup.inviteCode}</h3>
                <p className="text-xs text-[#5B6D65]">
                  Share this code with friends to join {activeGroup.name}.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowQrModal(false)}
              className="px-3 py-1.5 rounded-xl border border-[#D8CEB8] text-xs font-semibold self-start sm:self-auto"
            >
              Close
            </button>
          </div>
        )}

        {/* Create Group Drawer */}
        {showCreateForm && (
          <form
            onSubmit={handleCreateGroup}
            className="bg-white rounded-2xl border-2 border-[#0F5B44] p-4 shadow-md grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3"
          >
            <input
              type="text"
              required
              placeholder="Group Name (e.g. Himalayan Trek)"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              className="rounded-xl border border-[#D8CEB8] bg-[#FAF6ED] px-3 py-2 text-xs"
            />
            <input
              type="text"
              placeholder="Destinations (e.g. Rishikesh · Kedarnath)"
              value={newDest}
              onChange={(e) => setNewDest(e.target.value)}
              className="rounded-xl border border-[#D8CEB8] bg-[#FAF6ED] px-3 py-2 text-xs"
            />
            <input
              type="date"
              value={newStart}
              onChange={(e) => setNewStart(e.target.value)}
              className="rounded-xl border border-[#D8CEB8] bg-[#FAF6ED] px-3 py-2 text-xs"
            />
            <input
              type="date"
              value={newEnd}
              onChange={(e) => setNewEnd(e.target.value)}
              className="rounded-xl border border-[#D8CEB8] bg-[#FAF6ED] px-3 py-2 text-xs"
            />
            <button type="submit" className="rounded-xl bg-[#0B3528] text-white text-xs font-bold py-2">
              Create Private Workspace
            </button>
          </form>
        )}

        {/* 14-TAB ICON + LABEL WORKSPACE NAVIGATION BAR */}
        <div className="bg-white rounded-2xl border border-[#E5DEC9] p-2 shadow-sm">
          {/* Desktop: all 14 tabs in one clean row */}
          <div className="hidden lg:grid lg:grid-cols-14 gap-1">
            {WORKSPACE_TABS.map((t) => {
              const Icon = t.icon;
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  className={`relative flex flex-col items-center justify-center gap-1 py-2 px-1.5 rounded-xl text-[11px] font-semibold transition-all ${
                    active
                      ? 'bg-[#0F5B44] text-white shadow-sm'
                      : 'text-[#2D443B] hover:bg-[#FAF6ED]'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate max-w-full leading-tight">{t.label}</span>
                  {t.badgeDot && activeGroup.messages.length > 0 && !active && (
                    <span className="absolute top-1.5 right-2 w-1.5 h-1.5 rounded-full bg-red-500" />
                  )}
                </button>
              );
            })}
          </div>

          {/* Mobile: 6-per-row paginated grid matching reference (12 on page 1, remaining on page 2) */}
          <div className="lg:hidden space-y-1.5">
            <div className="grid grid-cols-6 gap-1">
              {(mobileTabPage === 0 ? WORKSPACE_TABS.slice(0, 12) : WORKSPACE_TABS.slice(12)).map((t) => {
                const Icon = t.icon;
                const active = activeTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setActiveTab(t.id)}
                    className={`relative flex flex-col items-center justify-center gap-0.5 py-1.5 px-0.5 rounded-xl text-[9.5px] font-semibold transition-all ${
                      active
                        ? 'bg-[#0F5B44] text-white shadow-sm'
                        : 'text-[#2D443B] hover:bg-[#FAF6ED]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate max-w-full leading-tight">{t.mobileLabel || t.label}</span>
                    {t.badgeDot && activeGroup.messages.length > 0 && !active && (
                      <span className="absolute top-1 right-1.5 w-1.5 h-1.5 rounded-full bg-red-500" />
                    )}
                  </button>
                );
              })}
            </div>
            <div className="flex items-center justify-center gap-2 pt-0.5">
              <button
                type="button"
                aria-label="Tabs page 1"
                onClick={() => setMobileTabPage(0)}
                className={`h-2 rounded-full transition-all ${
                  mobileTabPage === 0 ? 'w-5 bg-[#0F5B44]' : 'w-2 bg-[#D8CEB8]'
                }`}
              />
              <button
                type="button"
                aria-label="Tabs page 2"
                onClick={() => setMobileTabPage(1)}
                className={`h-2 rounded-full transition-all ${
                  mobileTabPage === 1 ? 'w-5 bg-[#0F5B44]' : 'w-2 bg-[#D8CEB8]'
                }`}
              />
            </div>
          </div>
        </div>

        {/* OVERVIEW TAB — MATCHING REFERENCE BENTO DASHBOARD */}
        {activeTab === 'overview' && (
          <div className="space-y-4">
            {/* Row 1: 4/5 KPI Summary Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-2.5 sm:gap-3">
              <div className="bg-white rounded-2xl border border-[#E5DEC9] p-3 sm:p-4 shadow-sm flex flex-col justify-between">
                <div className="flex items-start gap-2">
                  <div className="w-8 h-8 rounded-xl bg-[#FAF6ED] border border-[#EFE8D6] flex items-center justify-center shrink-0">
                    <Wallet className="w-4 h-4 text-[#B8860B]" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[10px] sm:text-[11px] text-[#5B6D65] font-medium truncate">Total Spend</div>
                    <div className="text-base sm:text-xl font-bold text-[#0B3528]">
                      ₹{Math.round(totalSpent).toLocaleString('en-IN')}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('expenses')}
                  className="mt-1.5 text-[10px] sm:text-[11px] font-semibold text-[#0F5B44] hover:underline text-left"
                >
                  Shared Expense Split →
                </button>
              </div>

              <div className="bg-white rounded-2xl border border-[#E5DEC9] p-3 sm:p-4 shadow-sm flex flex-col justify-between">
                <div className="flex items-start gap-2">
                  <div className="w-8 h-8 rounded-xl bg-[#FAF6ED] border border-[#EFE8D6] flex items-center justify-center shrink-0">
                    <IndianRupee className="w-4 h-4 text-[#B8860B]" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[10px] sm:text-[11px] text-[#5B6D65] font-medium truncate">Group Kitty</div>
                    <div className="text-base sm:text-xl font-bold text-[#0B3528]">
                      ₹{kittyStats.remainingPool.toLocaleString('en-IN')}
                    </div>
                  </div>
                </div>
                <p className="mt-1.5 text-[10px] sm:text-[11px] text-[#5B6D65] truncate">
                  Pool: ₹{kittyStats.totalContributions.toLocaleString('en-IN')}
                </p>
              </div>

              <div className="bg-white rounded-2xl border border-[#E5DEC9] p-3 sm:p-4 shadow-sm flex flex-col justify-between">
                <div className="flex items-start gap-2">
                  <div className="w-8 h-8 rounded-xl bg-[#FAF6ED] border border-[#EFE8D6] flex items-center justify-center shrink-0">
                    <Ticket className="w-4 h-4 text-[#B8860B]" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[10px] sm:text-[11px] text-[#5B6D65] font-medium truncate">Bookings</div>
                    <div className="text-base sm:text-xl font-bold text-[#0B3528]">{confirmedBookings} Confirmed</div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('bookings')}
                  className="mt-1.5 text-[10px] sm:text-[11px] font-semibold text-[#0F5B44] hover:underline text-left"
                >
                  View Vault →
                </button>
              </div>

              <div className="hidden lg:block col-span-2 md:col-span-1 bg-white rounded-2xl border border-[#E5DEC9] p-4 shadow-sm flex flex-col justify-between">
                <div className="flex items-start gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-[#FAF6ED] border border-[#EFE8D6] flex items-center justify-center shrink-0">
                    <Backpack className="w-4 h-4 text-[#B8860B]" />
                  </div>
                  <div>
                    <div className="text-[11px] text-[#5B6D65] font-medium">Open Tasks</div>
                    <div className="text-xl font-bold text-[#0B3528]">{pendingTasks} Pending</div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('tasks')}
                  className="mt-2 text-[11px] font-semibold text-[#0F5B44] hover:underline text-left"
                >
                  View Task List →
                </button>
              </div>

              <div className="bg-white rounded-2xl border border-[#E5DEC9] p-3 sm:p-4 shadow-sm flex flex-col justify-between">
                <div className="flex items-start gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-[#FAF6ED] border border-[#EFE8D6] flex items-center justify-center shrink-0">
                    <Target className="w-4 h-4 text-[#B8860B]" />
                  </div>
                  <div className="flex-1">
                    <div className="text-[11px] text-[#5B6D65] font-medium">Trip Budget</div>
                    <div className="text-xl font-bold text-[#0B3528]">
                      ₹{budgetCap.toLocaleString('en-IN')}
                    </div>
                  </div>
                </div>
                <div className="mt-2 space-y-1">
                  <div className="flex justify-between text-[10px] text-[#5B6D65]">
                    <span>Per person: ₹{(activeGroup.perPersonLimit || 10000).toLocaleString('en-IN')}</span>
                    <span className="font-bold text-[#0F5B44]">{budgetPct}% Spent</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-[#EFE8D6] overflow-hidden">
                    <div className="h-full rounded-full bg-[#0F5B44]" style={{ width: `${budgetPct}%` }} />
                  </div>
                </div>
              </div>
            </div>

            {/* Row 2: 3-Column Bento Grid (Itinerary Timeline | Group Route & Map | Group Members) */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              {/* Trip Timeline & Itinerary */}
              <div className="lg:col-span-5 bg-white rounded-2xl border border-[#E5DEC9] p-4 shadow-sm space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="font-bold text-sm sm:text-base flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-[#0F5B44]" />
                    Trip Timeline & Itinerary
                  </h2>
                  <button
                    type="button"
                    onClick={() => setActiveTab('itinerary')}
                    className="text-xs font-semibold text-[#0F5B44] hover:underline"
                  >
                    View Full Itinerary →
                  </button>
                </div>

                {itineraryDays.length > 0 ? (
                  <>
                    <div className="flex gap-1.5 overflow-x-auto pb-1">
                      {itineraryDays.map((d, idx) => (
                        <button
                          key={d.id}
                          type="button"
                          onClick={() => setSelectedDayIdx(idx)}
                          className={`shrink-0 px-3 py-1.5 rounded-xl border text-left transition-colors ${
                            idx === selectedDayIdx
                              ? 'bg-[#0F5B44] border-[#0F5B44] text-white'
                              : 'bg-[#FAF6ED] border-[#E5DEC9] text-[#0B3528]'
                          }`}
                        >
                          <div className="text-xs font-bold">Day {d.dayNumber}</div>
                          <div className="text-[10px] opacity-80">{d.date}</div>
                        </button>
                      ))}
                    </div>

                    {activeDay && (
                      <div className="rounded-2xl bg-[#FAF6ED] border border-[#EFE8D6] p-3 flex flex-col sm:flex-row gap-3">
                        {heroDestinationImage && (
                          <img
                            src={heroDestinationImage}
                            alt={activeDay.title}
                            className="w-full sm:w-28 h-24 rounded-xl object-cover shrink-0"
                          />
                        )}
                        <div className="flex-1 space-y-1 text-xs">
                          <div className="font-bold text-sm">{activeDay.title}</div>
                          <p className="text-[#5B6D65]">
                            <strong>Location:</strong> {activeDay.location}
                          </p>
                          <p className="text-[#5B6D65]">
                            <strong>Stay:</strong> {activeDay.stay}
                          </p>
                          <p className="text-[#5B6D65]">
                            <strong>Notes:</strong> {activeDay.notes || activeDay.transport}
                          </p>
                          <div className="flex gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => setActiveTab('map')}
                              className="px-2.5 py-1 rounded-lg border border-[#D8CEB8] bg-white text-[11px] font-semibold"
                            >
                              Map
                            </button>
                            <button
                              type="button"
                              onClick={() => setActiveTab('itinerary')}
                              className="px-2.5 py-1 rounded-lg border border-[#D8CEB8] bg-white text-[11px] font-semibold"
                            >
                              Edit Day
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="rounded-xl bg-[#FAF6ED] p-4 text-xs text-[#5B6D65]">
                    No itinerary days added yet. Click &ldquo;View Full Itinerary&rdquo; to plan together.
                  </div>
                )}
              </div>

              {/* Group Route & Map */}
              <div className="lg:col-span-4 bg-white rounded-2xl border border-[#E5DEC9] p-4 shadow-sm flex flex-col justify-between space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="font-bold text-sm sm:text-base flex items-center gap-2">
                    <MapPin className="w-4 h-4 text-[#0F5B44]" />
                    Group Route & Map
                  </h2>
                  <button
                    type="button"
                    onClick={() => setActiveTab('map')}
                    className="text-xs font-semibold text-[#0F5B44] hover:underline inline-flex items-center gap-1"
                  >
                    Open Live Map
                    <ExternalLink className="w-3 h-3" />
                  </button>
                </div>

                <div className="relative rounded-2xl bg-gradient-to-br from-[#E6F2D9] via-[#DDF0E4] to-[#CBE6F2] border border-[#D6E4CC] p-4 min-h-[155px] flex flex-col justify-center">
                  <div className="space-y-2">
                    {stopsList.slice(0, 4).map((stop, idx) => (
                      <div key={stop} className="flex items-center gap-2.5 text-xs">
                        <span className="w-5 h-5 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center shrink-0 shadow-sm">
                          {idx + 1}
                        </span>
                        <span className="px-2.5 py-1 rounded-lg bg-white/95 border border-[#D8CEB8] font-bold text-[#0B3528] shadow-xs">
                          {stop}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Group Members (N) */}
              <div className="lg:col-span-3 bg-white rounded-2xl border border-[#E5DEC9] p-4 shadow-sm space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="font-bold text-sm sm:text-base flex items-center gap-2">
                    <Users className="w-4 h-4 text-[#0F5B44]" />
                    Group Members ({activeGroup.members.length})
                  </h2>
                  <button
                    type="button"
                    onClick={() => setActiveTab('members')}
                    className="text-xs font-semibold text-[#0F5B44] hover:underline"
                  >
                    Manage →
                  </button>
                </div>

                <div className="space-y-2">
                  {activeGroup.members.slice(0, 4).map((m) => (
                    <div
                      key={m.id}
                      className="flex items-center justify-between gap-2 rounded-xl bg-[#FAF6ED] border border-[#EFE8D6] px-2.5 py-2 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <div className="w-7 h-7 rounded-full bg-[#0F5B44] text-white font-bold flex items-center justify-center shrink-0 text-[11px]">
                          {m.name.slice(0, 2).toUpperCase()}
                        </div>
                        <span className="font-bold truncate">{m.name}</span>
                      </div>
                      <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-900 text-[10px] font-semibold shrink-0">
                        {m.role}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Row 3: 4-Column Operational Bento (Quick Actions | Recent Expenses | Tasks & Checklist | Pinned Updates) */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-4">
              {/* Quick Actions */}
              <div className="lg:col-span-3 bg-white rounded-2xl border border-[#E5DEC9] p-4 shadow-sm space-y-3">
                <h3 className="font-bold text-sm flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-[#0F5B44]" />
                  Quick Actions
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 gap-2 text-[11px] font-semibold">
                  {(
                    [
                      { label: 'Add Expense', tab: 'expenses' as GroupTabId, icon: IndianRupee },
                      { label: 'Add Booking', tab: 'bookings' as GroupTabId, icon: Ticket },
                      { label: 'Create Task', tab: 'tasks' as GroupTabId, icon: Check },
                      { label: 'Start Poll', tab: 'polls' as GroupTabId, icon: Vote },
                      { label: 'Upload Doc', tab: 'documents' as GroupTabId, icon: FileText },
                      { label: 'Add Itinerary', tab: 'itinerary' as GroupTabId, icon: Calendar },
                      { label: 'Share Location', tab: 'map' as GroupTabId, icon: MapPin },
                      { label: 'Add Photos', tab: 'memories' as GroupTabId, icon: Camera },
                    ] as const
                  ).map((act) => {
                    const Icon = act.icon;
                    return (
                      <button
                        key={act.label}
                        type="button"
                        onClick={() => setActiveTab(act.tab)}
                        className="flex flex-col items-center justify-center gap-1 p-2 rounded-xl bg-[#FAF6ED] hover:bg-[#EFE7D4] border border-[#EFE8D6] text-center transition-colors"
                      >
                        <Icon className="w-4 h-4 text-[#0F5B44]" />
                        <span>{act.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Recent Expenses */}
              <div className="lg:col-span-3 bg-white rounded-2xl border border-[#E5DEC9] p-4 shadow-sm space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-bold text-sm">Recent Expenses</h3>
                  <button
                    type="button"
                    onClick={() => setActiveTab('expenses')}
                    className="text-xs font-semibold text-[#0F5B44] hover:underline"
                  >
                    View All →
                  </button>
                </div>
                <div className="space-y-2">
                  {activeGroup.expenses.slice(0, 4).map((exp) => {
                    const payer = activeGroup.members.find((m) => m.id === exp.paidById)?.name || 'Member';
                    return (
                      <div
                        key={exp.id}
                        className="flex items-center justify-between gap-2 text-xs pb-1.5 border-b border-[#F4EFE2] last:border-b-0"
                      >
                        <div className="min-w-0">
                          <div className="font-bold truncate">{exp.title}</div>
                          <div className="text-[11px] text-[#5B6D65]">Paid by {payer}</div>
                        </div>
                        <span className="font-bold shrink-0">₹{exp.amount.toLocaleString('en-IN')}</span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Tasks & Checklist */}
              <div className="lg:col-span-3 bg-white rounded-2xl border border-[#E5DEC9] p-4 shadow-sm space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-bold text-sm">Tasks & Checklist</h3>
                  <button
                    type="button"
                    onClick={() => setActiveTab('tasks')}
                    className="text-xs font-semibold text-[#0F5B44] hover:underline"
                  >
                    View All →
                  </button>
                </div>
                <div className="space-y-2">
                  {activeGroup.tasks.slice(0, 4).map((t) => (
                    <label key={t.id} className="flex items-start gap-2 text-xs cursor-pointer">
                      <input
                        type="checkbox"
                        checked={t.done}
                        onChange={() =>
                          updateActive((g) => ({
                            ...g,
                            tasks: g.tasks.map((x) => (x.id === t.id ? { ...x, done: !x.done } : x)),
                          }))
                        }
                        className="mt-0.5"
                      />
                      <span className={t.done ? 'line-through text-[#5B6D65]' : 'font-medium'}>
                        {t.title} — <span className="text-[#5B6D65]">{t.assignedTo}</span>
                      </span>
                    </label>
                  ))}
                </div>
              </div>

              {/* Pinned Updates + Balances */}
              <div className="lg:col-span-3 bg-white rounded-2xl border border-[#E5DEC9] p-4 shadow-sm space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-bold text-sm">Pinned Updates</h3>
                  <button
                    type="button"
                    onClick={() => setActiveTab('chat')}
                    className="text-xs font-semibold text-[#0F5B44] hover:underline"
                  >
                    Chat →
                  </button>
                </div>
                <div className="space-y-2">
                  {activeGroup.messages.slice(0, 2).map((m) => (
                    <div key={m.id} className="rounded-xl bg-[#FAF6ED] border border-[#EFE8D6] p-2.5 text-xs">
                      <span className="font-bold">{m.author}:</span> {m.body}
                    </div>
                  ))}
                </div>
                <div className="pt-1 grid grid-cols-2 gap-1.5 text-[11px]">
                  {balances.slice(0, 4).map((b) => (
                    <div key={b.memberId} className="rounded-lg bg-[#FAF6ED] px-2 py-1 flex justify-between">
                      <span className="truncate">{b.name}</span>
                      <span className={`font-bold ${b.netBalance >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
                        {b.netBalance >= 0 ? `+₹${b.netBalance}` : `-₹${Math.abs(b.netBalance)}`}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Row 4: Plan & Manage Together (4 cards) + More Trip Tools (6 tiles) */}
            <div className="bg-white rounded-2xl border border-[#E5DEC9] p-4 shadow-sm space-y-3">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-[#0F5B44]" />
                <h3 className="text-sm font-bold text-[#0B3528]">Plan &amp; Manage Together</h3>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {(
                  [
                    { title: 'Group Polls', sub: 'Vote & decide', tab: 'polls' as GroupTabId, icon: Vote },
                    { title: 'Budget Tracker', sub: 'Keep spending in control', tab: 'expenses' as GroupTabId, icon: Wallet },
                    { title: 'Packing List', sub: 'Personal & group items', tab: 'tasks' as GroupTabId, icon: Backpack },
                    { title: 'Reports', sub: 'Expense & trip recap', tab: 'reports' as GroupTabId, icon: Receipt },
                  ] as const
                ).map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.title}
                      type="button"
                      onClick={() => setActiveTab(item.tab)}
                      className="flex flex-col items-center text-center gap-1.5 p-3 rounded-xl bg-[#FAF6ED] hover:bg-[#EFE7D4] border border-[#EFE8D6] transition-colors"
                    >
                      <Icon className="w-5 h-5 text-[#B8860B]" />
                      <div className="text-xs font-bold text-[#0B3528]">{item.title}</div>
                      <div className="text-[10px] text-[#5B6D65] leading-tight">{item.sub}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-[#E5DEC9] p-4 shadow-sm space-y-3">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#0F5B44]" />
                <h3 className="text-sm font-bold text-[#0B3528]">More Trip Tools</h3>
              </div>

              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                {(
                  [
                    { title: 'Member Availability', tab: 'polls' as GroupTabId, icon: Calendar },
                    { title: 'Change of Plans', tab: 'itinerary' as GroupTabId, icon: Compass },
                    { title: 'Trip Notes & Ideas', tab: 'chat' as GroupTabId, icon: FileText },
                    { title: 'Expense Settlement', tab: 'expenses' as GroupTabId, icon: IndianRupee },
                    { title: 'Multi-Currency (Intl)', tab: 'reports' as GroupTabId, icon: Sparkles },
                    { title: 'Export Trip (PDF)', tab: 'reports' as GroupTabId, icon: Receipt },
                  ] as const
                ).map((tool) => {
                  const Icon = tool.icon;
                  return (
                    <button
                      key={tool.title}
                      type="button"
                      onClick={() => setActiveTab(tool.tab)}
                      className="flex flex-col items-center justify-center text-center gap-1.5 p-2.5 rounded-xl bg-[#FAF6ED] hover:bg-[#EFE7D4] border border-[#EFE8D6] transition-colors"
                    >
                      <Icon className="w-4 h-4 text-[#0F5B44]" />
                      <span className="text-[10px] font-semibold text-[#0B3528] leading-tight">
                        {tool.title}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* MEMBERS TAB */}
        {activeTab === 'members' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className="lg:col-span-2 bg-white rounded-2xl border border-[#E5DEC9] p-4 shadow-sm space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-bold text-base flex items-center gap-2">
                  <Users className="w-4 h-4 text-[#0F5B44]" />
                  Members, Roles & Permissions ({activeGroup.members.length})
                </h3>
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-[#FAF6ED] border border-[#E5DEC9] text-xs font-semibold">
                  <QrCode className="w-3.5 h-3.5 text-[#0F5B44]" />
                  Invite: {activeGroup.inviteCode}
                </div>
              </div>

              <div className="space-y-2">
                {activeGroup.members.map((m) => (
                  <div
                    key={m.id}
                    className="rounded-xl bg-[#FAF6ED] border border-[#EFE8D6] p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs"
                  >
                    <div>
                      <div className="font-bold text-sm">{m.name}</div>
                      <p className="text-[#5B6D65]">
                        {m.email} {m.upiId ? `· UPI: ${m.upiId}` : ''} · Check-in: {m.checkInStatus || 'Not Started'}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <select
                        value={m.role}
                        onChange={(e) => {
                          const nextRole = e.target.value as GroupRole;
                          updateActive((g) => ({
                            ...g,
                            members: g.members.map((x) => (x.id === m.id ? { ...x, role: nextRole } : x)),
                          }));
                        }}
                        className="rounded-lg border border-[#D8CEB8] bg-white px-2 py-1 text-xs font-semibold"
                      >
                        {(['Owner', 'Admin', 'Editor', 'Member', 'Viewer'] as const).map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </select>
                      {m.role !== 'Owner' && (
                        <button
                          type="button"
                          onClick={() =>
                            updateActive((g) => ({
                              ...g,
                              members: g.members.filter((x) => x.id !== m.id),
                            }))
                          }
                          className="p-1.5 rounded-lg border border-red-200 text-red-700 hover:bg-red-50"
                          title="Remove member"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <form
              onSubmit={handleAddMember}
              className="bg-white rounded-2xl border border-[#E5DEC9] p-4 shadow-sm space-y-2.5 h-fit"
            >
              <h4 className="font-bold text-sm flex items-center gap-1.5">
                <UserPlus className="w-4 h-4 text-[#0F5B44]" />
                Invite / Add Member
              </h4>
              <input
                type="text"
                required
                placeholder="Member Name"
                value={memName}
                onChange={(e) => setMemName(e.target.value)}
                className="w-full rounded-xl border border-[#D8CEB8] bg-[#FAF6ED] px-3 py-2 text-xs"
              />
              <input
                type="email"
                placeholder="Email (optional)"
                value={memEmail}
                onChange={(e) => setMemEmail(e.target.value)}
                className="w-full rounded-xl border border-[#D8CEB8] bg-[#FAF6ED] px-3 py-2 text-xs"
              />
              <input
                type="text"
                placeholder="UPI ID (e.g. name@okaxis)"
                value={memUpi}
                onChange={(e) => setMemUpi(e.target.value)}
                className="w-full rounded-xl border border-[#D8CEB8] bg-[#FAF6ED] px-3 py-2 text-xs"
              />
              <select
                value={memRole}
                onChange={(e) => setMemRole(e.target.value as GroupRole)}
                className="w-full rounded-xl border border-[#D8CEB8] bg-[#FAF6ED] px-3 py-2 text-xs"
              >
                {(['Admin', 'Editor', 'Member', 'Viewer'] as const).map((r) => (
                  <option key={r} value={r}>
                    Role: {r}
                  </option>
                ))}
              </select>
              <button type="submit" className="w-full py-2 rounded-xl bg-[#0B3528] text-white text-xs font-semibold">
                + Add to Group
              </button>
            </form>
          </div>
        )}

        {/* EXPENSES TAB */}
        {activeTab === 'expenses' && (
          <GroupsExpenseModules
            group={activeGroup}
            currentUserName={currentUserName}
            onUpdateGroup={updateActive}
          />
        )}

        {/* OPERATIONAL / SAFETY / MEMORIES / REPORTS / SETTINGS TABS */}
        {activeTab !== 'overview' && activeTab !== 'members' && activeTab !== 'expenses' && (
          <GroupsOperationsModules
            tab={activeTab}
            group={activeGroup}
            currentUserName={currentUserName}
            onUpdateGroup={updateActive}
            onDuplicateGroup={(grp) => {
              const copy = duplicateGroupWorkspace(grp);
              const next = [copy, ...groups];
              persist(next);
              setActiveGroupId(copy.id);
              setActiveTab('overview');
            }}
          />
        )}
      </div>
    </div>
  );
};
