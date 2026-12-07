'use client';

import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Backpack,
  Calendar,
  Camera,
  CheckCircle2,
  Copy,
  Download,
  FileText,
  Globe,
  Heart,
  Lock,
  MapPin,
  MessageSquare,
  Pin,
  Plus,
  Printer,
  RefreshCw,
  Send,
  ShieldAlert,
  Ticket,
  ThumbsUp,
  Vote,
} from 'lucide-react';
import {
  buildGroupTextReport,
  GroupBooking,
  GroupDocument,
  GroupItineraryItem,
  GroupMapPin,
  GroupMemory,
  GroupMessage,
  GroupPoll,
  GroupTabId,
  GroupTask,
  ItineraryProposal,
  TravelGroupWorkspace,
} from '@/lib/group-trips-engine';
import { generateUUID } from '@/lib/uuid';

interface GroupsOperationsModulesProps {
  tab: Exclude<GroupTabId, 'overview' | 'members' | 'expenses'>;
  group: TravelGroupWorkspace;
  currentUserName: string;
  onUpdateGroup: (updater: (g: TravelGroupWorkspace) => TravelGroupWorkspace) => void;
  onDuplicateGroup: (group: TravelGroupWorkspace) => void;
}

export const GroupsOperationsModules: React.FC<GroupsOperationsModulesProps> = ({
  tab,
  group,
  currentUserName,
  onUpdateGroup,
  onDuplicateGroup,
}) => {
  const currentMember = group.members.find((m) => m.name === currentUserName) || group.members[0];

  // Local form states
  const [itDay, setItDay] = useState('1');
  const [itTitle, setItTitle] = useState('');
  const [itLocation, setItLocation] = useState('');
  const [itStay, setItStay] = useState('');
  const [changeNote, setChangeNote] = useState('');

  const [propTitle, setPropTitle] = useState('');
  const [propDest, setPropDest] = useState('');
  const [propCost, setPropCost] = useState('');

  const [bkTitle, setBkTitle] = useState('');
  const [bkType, setBkType] = useState<GroupBooking['type']>('Train');
  const [bkPnr, setBkPnr] = useState('');
  const [bkAssignee, setBkAssignee] = useState(group.members[0]?.id || 'm1');
  const [bkAmount, setBkAmount] = useState('');

  const [taskTitle, setTaskTitle] = useState('');
  const [taskType, setTaskType] = useState<GroupTask['listType']>('task');
  const [taskAssignee, setTaskAssignee] = useState(currentUserName);

  const [pollQuestion, setPollQuestion] = useState('');
  const [pollKind, setPollKind] = useState<GroupPoll['kind']>('Destination');
  const [pollOpts, setPollOpts] = useState('');
  const [availDateInput, setAvailDateInput] = useState('2026-12-10');

  const [chatBody, setChatBody] = useState('');
  const [chatKind, setChatKind] = useState<GroupMessage['kind']>('chat');

  const [pinLabel, setPinLabel] = useState('');
  const [pinKind, setPinKind] = useState<GroupMapPin['kind']>('Meeting Point');

  const [memTitle, setMemTitle] = useState('');
  const [memCaption, setMemCaption] = useState('');
  const [memDay, setMemDay] = useState('1');

  const [docTitle, setDocTitle] = useState('');
  const [docCat, setDocCat] = useState<GroupDocument['category']>('Ticket');
  const [docAccess, setDocAccess] = useState<GroupDocument['access']>('All Members');

  const [sosNotice, setSosNotice] = useState<string | null>(null);

  // Availability overlap calculation
  const availabilitySummary = useMemo(() => {
    const counts = new Map<string, string[]>();
    for (const m of group.members) {
      for (const d of m.availabilityDates || []) {
        const list = counts.get(d) || [];
        if (!list.includes(m.name)) list.push(m.name);
        counts.set(d, list);
      }
    }
    return Array.from(counts.entries()).sort((a, b) => b[1].length - a[1].length);
  }, [group.members]);

  if (tab === 'itinerary') {
    const items = group.itinerary || [];
    const proposals = group.proposals || [];
    const logs = group.changeLogs || [];

    return (
      <div className="space-y-5">
        {/* Shared Day-wise Timeline + Add Day Item */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="lg:col-span-2 bg-white rounded-2xl border border-[#E5DEC9] p-4 shadow-sm space-y-3">
            <h3 className="font-bold text-base">Shared Day-Wise Itinerary ({items.length})</h3>
            {items.map((item) => (
              <div key={item.id} className="rounded-xl bg-[#FAF6ED] border border-[#EFE8D6] p-3 text-xs space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-sm text-[#0B3528]">
                    Day {item.dayNumber}: {item.title}
                  </span>
                  <span className="text-[11px] text-[#5B6D65]">Updated by {item.updatedBy}</span>
                </div>
                <p className="text-[#5B6D65]">
                  <MapPin className="inline w-3 h-3 mr-1" />
                  {item.location} · Stay: {item.stay} · Transit: {item.transport}
                </p>
                {item.notes && <p>{item.notes}</p>}
              </div>
            ))}

            {/* Change of Plans Manager */}
            <div className="pt-3 border-t border-[#EFE8D6] space-y-2">
              <h4 className="font-bold text-xs text-amber-900">Change of Plans Manager (Broadcast & History)</h4>
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="Announce change (e.g. Hotel shifted near East Tower)"
                  value={changeNote}
                  onChange={(e) => setChangeNote(e.target.value)}
                  className="flex-1 rounded-xl border border-[#D8CEB8] bg-[#FAF6ED] px-3 py-1.5 text-xs"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!changeNote.trim()) return;
                    const text = changeNote.trim();
                    onUpdateGroup((g) => ({
                      ...g,
                      changeLogs: [
                        { id: `cl-${generateUUID().slice(0, 6)}`, summary: text, changedBy: currentUserName, changedAt: new Date().toISOString() },
                        ...(g.changeLogs || []),
                      ],
                      messages: [
                        { id: `msg-${generateUUID().slice(0, 6)}`, author: currentUserName, body: `PLAN UPDATE: ${text}`, time: 'Just now', kind: 'announcement', pinned: true },
                        ...g.messages,
                      ],
                    }));
                    setChangeNote('');
                  }}
                  className="px-3 py-1.5 rounded-xl bg-amber-700 text-white text-xs font-semibold"
                >
                  Notify Group
                </button>
              </div>
              <div className="space-y-1 max-h-28 overflow-y-auto text-[11px] text-[#5B6D65]">
                {logs.map((l) => (
                  <div key={l.id}>
                    • <strong>{l.changedBy}</strong>: {l.summary}
                  </div>
                ))}
              </div>
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!itTitle.trim()) return;
              const newItem: GroupItineraryItem = {
                id: `it-${generateUUID().slice(0, 6)}`,
                dayNumber: parseInt(itDay, 10) || 1,
                date: group.startDate || 'TBD',
                title: itTitle.trim(),
                location: itLocation.trim() || group.destinations,
                stay: itStay.trim() || 'TBD',
                transport: 'Group Transit',
                notes: '',
                updatedBy: currentUserName,
              };
              onUpdateGroup((g) => ({ ...g, itinerary: [...(g.itinerary || []), newItem] }));
              setItTitle('');
              setItLocation('');
              setItStay('');
            }}
            className="bg-white rounded-2xl border border-[#E5DEC9] p-4 shadow-sm space-y-2.5 h-fit"
          >
            <h4 className="font-bold text-sm">Add Itinerary Day</h4>
            <input
              type="number"
              min="1"
              value={itDay}
              onChange={(e) => setItDay(e.target.value)}
              placeholder="Day #"
              className="w-full rounded-xl border border-[#D8CEB8] bg-[#FAF6ED] px-3 py-2 text-xs"
            />
            <input
              type="text"
              required
              value={itTitle}
              onChange={(e) => setItTitle(e.target.value)}
              placeholder="Day title (e.g. Rameshwaram Darshan)"
              className="w-full rounded-xl border border-[#D8CEB8] bg-[#FAF6ED] px-3 py-2 text-xs"
            />
            <input
              type="text"
              value={itLocation}
              onChange={(e) => setItLocation(e.target.value)}
              placeholder="Location"
              className="w-full rounded-xl border border-[#D8CEB8] bg-[#FAF6ED] px-3 py-2 text-xs"
            />
            <input
              type="text"
              value={itStay}
              onChange={(e) => setItStay(e.target.value)}
              placeholder="Stay / Hotel"
              className="w-full rounded-xl border border-[#D8CEB8] bg-[#FAF6ED] px-3 py-2 text-xs"
            />
            <button type="submit" className="w-full py-2 rounded-xl bg-[#0B3528] text-white text-xs font-semibold">
              Add to Shared Timeline
            </button>
          </form>
        </div>

        {/* Multiple Itinerary Proposals Comparison & Voting */}
        <div className="bg-white rounded-2xl border border-[#E5DEC9] p-4 shadow-sm space-y-3">
          <h3 className="font-bold text-sm">Compare Route Proposals & Vote</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {proposals.map((p) => {
              const voted = currentMember ? p.voterIds.includes(currentMember.id) : false;
              return (
                <div key={p.id} className="rounded-xl border border-[#E5DEC9] bg-[#FAF6ED] p-3 text-xs space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-sm">{p.title}</span>
                    <button
                      type="button"
                      onClick={() => {
                        if (!currentMember) return;
                        onUpdateGroup((g) => ({
                          ...g,
                          proposals: (g.proposals || []).map((pr) =>
                            pr.id !== p.id
                              ? pr
                              : {
                                  ...pr,
                                  voterIds: voted
                                    ? pr.voterIds.filter((id) => id !== currentMember.id)
                                    : [...pr.voterIds, currentMember.id],
                                }
                          ),
                        }));
                      }}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-semibold ${
                        voted ? 'bg-[#0F5B44] text-white' : 'bg-white border border-[#D8CEB8]'
                      }`}
                    >
                      <ThumbsUp className="w-3 h-3" />
                      {p.voterIds.length} Votes
                    </button>
                  </div>
                  <p className="text-[#5B6D65]">
                    By {p.authorName} · {p.durationDays} days · {p.distanceKm} km · Est. ₹{p.estimatedCost.toLocaleString('en-IN')}/person
                  </p>
                  <p>{p.destinationsSummary}</p>
                </div>
              );
            })}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 pt-2">
            <input
              type="text"
              placeholder="New route proposal title"
              value={propTitle}
              onChange={(e) => setPropTitle(e.target.value)}
              className="rounded-xl border border-[#D8CEB8] bg-[#FAF6ED] px-3 py-1.5 text-xs"
            />
            <input
              type="text"
              placeholder="Destinations"
              value={propDest}
              onChange={(e) => setPropDest(e.target.value)}
              className="rounded-xl border border-[#D8CEB8] bg-[#FAF6ED] px-3 py-1.5 text-xs"
            />
            <input
              type="number"
              placeholder="Est. cost/person (₹)"
              value={propCost}
              onChange={(e) => setPropCost(e.target.value)}
              className="rounded-xl border border-[#D8CEB8] bg-[#FAF6ED] px-3 py-1.5 text-xs"
            />
            <button
              type="button"
              onClick={() => {
                if (!propTitle.trim()) return;
                const np: ItineraryProposal = {
                  id: `prop-${generateUUID().slice(0, 6)}`,
                  title: propTitle.trim(),
                  authorName: currentUserName,
                  durationDays: 5,
                  distanceKm: 950,
                  estimatedCost: parseFloat(propCost) || 8000,
                  destinationsSummary: propDest.trim() || group.destinations,
                  voterIds: currentMember ? [currentMember.id] : [],
                };
                onUpdateGroup((g) => ({ ...g, proposals: [...(g.proposals || []), np] }));
                setPropTitle('');
                setPropDest('');
                setPropCost('');
              }}
              className="rounded-xl bg-[#0F5B44] text-white text-xs font-semibold py-1.5"
            >
              + Propose Route
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (tab === 'bookings') {
    const bookings = group.bookings || [];
    return (
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 bg-white rounded-2xl border border-[#E5DEC9] p-4 shadow-sm space-y-3">
          <h3 className="font-bold text-base flex items-center gap-2">
            <Ticket className="w-4 h-4 text-[#0F5B44]" />
            Booking Responsibility Tracker & PNR Vault ({bookings.length})
          </h3>
          <div className="space-y-2">
            {bookings.map((b) => {
              const assignee = group.members.find((m) => m.id === b.assignedToId)?.name || 'Member';
              return (
                <div
                  key={b.id}
                  className="rounded-xl border border-[#EFE8D6] bg-[#FAF6ED] p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs"
                >
                  <div>
                    <div className="font-bold text-sm">
                      [{b.type}] {b.title}
                    </div>
                    <p className="text-[#5B6D65]">
                      Ref: <strong>{b.pnrOrRef}</strong> · Assigned to <strong>{assignee}</strong> · ₹
                      {b.amount.toLocaleString('en-IN')}
                    </p>
                  </div>
                  <select
                    value={b.status}
                    onChange={(e) => {
                      const nextStatus = e.target.value as GroupBooking['status'];
                      onUpdateGroup((g) => ({
                        ...g,
                        bookings: (g.bookings || []).map((x) => (x.id === b.id ? { ...x, status: nextStatus } : x)),
                      }));
                    }}
                    className="rounded-lg border border-[#D8CEB8] bg-white px-2.5 py-1 text-xs font-semibold"
                  >
                    {(['Pending', 'Booked', 'Confirmed', 'Cancelled', 'Refunded'] as const).map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
              );
            })}
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!bkTitle.trim()) return;
            const nb: GroupBooking = {
              id: `bk-${generateUUID().slice(0, 6)}`,
              type: bkType,
              title: bkTitle.trim(),
              pnrOrRef: bkPnr.trim() || 'PENDING-REF',
              assignedToId: bkAssignee,
              status: 'Pending',
              amount: parseFloat(bkAmount) || 0,
            };
            onUpdateGroup((g) => ({ ...g, bookings: [nb, ...(g.bookings || [])] }));
            setBkTitle('');
            setBkPnr('');
            setBkAmount('');
          }}
          className="bg-white rounded-2xl border border-[#E5DEC9] p-4 shadow-sm space-y-2.5 h-fit"
        >
          <h4 className="font-bold text-sm">Assign Booking</h4>
          <select
            value={bkType}
            onChange={(e) => setBkType(e.target.value as GroupBooking['type'])}
            className="w-full rounded-xl border border-[#D8CEB8] bg-[#FAF6ED] px-3 py-2 text-xs"
          >
            {(['Train', 'Bus', 'Flight', 'Hotel', 'Cab', 'Pass'] as const).map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
          <input
            type="text"
            required
            placeholder="Booking title"
            value={bkTitle}
            onChange={(e) => setBkTitle(e.target.value)}
            className="w-full rounded-xl border border-[#D8CEB8] bg-[#FAF6ED] px-3 py-2 text-xs"
          />
          <input
            type="text"
            placeholder="PNR / Reference #"
            value={bkPnr}
            onChange={(e) => setBkPnr(e.target.value)}
            className="w-full rounded-xl border border-[#D8CEB8] bg-[#FAF6ED] px-3 py-2 text-xs"
          />
          <select
            value={bkAssignee}
            onChange={(e) => setBkAssignee(e.target.value)}
            className="w-full rounded-xl border border-[#D8CEB8] bg-[#FAF6ED] px-3 py-2 text-xs"
          >
            {group.members.map((m) => (
              <option key={m.id} value={m.id}>
                Assign to: {m.name}
              </option>
            ))}
          </select>
          <input
            type="number"
            placeholder="Amount (₹)"
            value={bkAmount}
            onChange={(e) => setBkAmount(e.target.value)}
            className="w-full rounded-xl border border-[#D8CEB8] bg-[#FAF6ED] px-3 py-2 text-xs"
          />
          <button type="submit" className="w-full py-2 rounded-xl bg-[#0B3528] text-white text-xs font-semibold">
            + Add Booking Tracker
          </button>
        </form>
      </div>
    );
  }

  if (tab === 'tasks') {
    const sections: { key: GroupTask['listType']; label: string }[] = [
      { key: 'task', label: 'Group Responsibilities & Deadlines' },
      { key: 'shared_packing', label: 'Shared Group Equipment (Avoid Duplicates)' },
      { key: 'personal_packing', label: 'Personal Packing Checklist' },
    ];
    return (
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 space-y-4">
          {sections.map((sec) => {
            const list = group.tasks.filter((t) => (t.listType || 'task') === sec.key);
            return (
              <div key={sec.key} className="bg-white rounded-2xl border border-[#E5DEC9] p-4 shadow-sm space-y-2">
                <h3 className="font-bold text-sm flex items-center gap-1.5">
                  <Backpack className="w-4 h-4 text-[#0F5B44]" />
                  {sec.label} ({list.filter((x) => x.done).length}/{list.length})
                </h3>
                {list.length === 0 ? (
                  <p className="text-xs text-[#5B6D65]">No items yet.</p>
                ) : (
                  list.map((t) => (
                    <label
                      key={t.id}
                      className="flex items-center justify-between gap-2 rounded-xl bg-[#FAF6ED] border border-[#EFE8D6] px-3 py-2 text-xs cursor-pointer"
                    >
                      <span className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={t.done}
                          onChange={() =>
                            onUpdateGroup((g) => ({
                              ...g,
                              tasks: g.tasks.map((x) => (x.id === t.id ? { ...x, done: !x.done } : x)),
                            }))
                          }
                        />
                        <span className={t.done ? 'line-through text-[#5B6D65]' : 'font-medium'}>{t.title}</span>
                      </span>
                      <span className="text-[11px] text-[#5B6D65]">{t.assignedTo}</span>
                    </label>
                  ))
                )}
              </div>
            );
          })}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!taskTitle.trim()) return;
            const nt: GroupTask = {
              id: `t-${generateUUID().slice(0, 6)}`,
              title: taskTitle.trim(),
              assignedTo: taskAssignee,
              done: false,
              listType: taskType,
            };
            onUpdateGroup((g) => ({ ...g, tasks: [nt, ...g.tasks] }));
            setTaskTitle('');
          }}
          className="bg-white rounded-2xl border border-[#E5DEC9] p-4 shadow-sm space-y-2.5 h-fit"
        >
          <h4 className="font-bold text-sm">Add Task or Packing Item</h4>
          <select
            value={taskType}
            onChange={(e) => setTaskType(e.target.value as GroupTask['listType'])}
            className="w-full rounded-xl border border-[#D8CEB8] bg-[#FAF6ED] px-3 py-2 text-xs"
          >
            <option value="task">Group Task</option>
            <option value="shared_packing">Shared Group Equipment</option>
            <option value="personal_packing">Personal Packing Item</option>
          </select>
          <input
            type="text"
            required
            placeholder="Item or task title"
            value={taskTitle}
            onChange={(e) => setTaskTitle(e.target.value)}
            className="w-full rounded-xl border border-[#D8CEB8] bg-[#FAF6ED] px-3 py-2 text-xs"
          />
          <select
            value={taskAssignee}
            onChange={(e) => setTaskAssignee(e.target.value)}
            className="w-full rounded-xl border border-[#D8CEB8] bg-[#FAF6ED] px-3 py-2 text-xs"
          >
            {group.members.map((m) => (
              <option key={m.id} value={m.name}>
                Assigned: {m.name}
              </option>
            ))}
          </select>
          <button type="submit" className="w-full py-2 rounded-xl bg-[#0B3528] text-white text-xs font-semibold">
            + Add Item
          </button>
        </form>
      </div>
    );
  }

  if (tab === 'polls') {
    const polls = group.polls || [];
    return (
      <div className="space-y-5">
        {/* Member Availability Calendar Finder */}
        <div className="bg-white rounded-2xl border border-[#E5DEC9] p-4 shadow-sm space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-bold text-sm flex items-center gap-1.5">
              <Calendar className="w-4 h-4 text-[#0F5B44]" />
              Member Availability Calendar (Best Overlap Dates)
            </h3>
            <div className="flex items-center gap-2">
              <input
                type="date"
                value={availDateInput}
                onChange={(e) => setAvailDateInput(e.target.value)}
                className="rounded-lg border border-[#D8CEB8] bg-[#FAF6ED] px-2 py-1 text-xs"
              />
              <button
                type="button"
                onClick={() => {
                  if (!currentMember || !availDateInput) return;
                  onUpdateGroup((g) => ({
                    ...g,
                    members: g.members.map((m) =>
                      m.id !== currentMember.id
                        ? m
                        : {
                            ...m,
                            availabilityDates: Array.from(new Set([...(m.availabilityDates || []), availDateInput])),
                          }
                    ),
                  }));
                }}
                className="px-3 py-1 rounded-lg bg-[#0F5B44] text-white text-xs font-semibold"
              >
                Mark I'm Free
              </button>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {availabilitySummary.map(([date, names]) => (
              <div
                key={date}
                className={`px-3 py-1.5 rounded-xl border text-xs ${
                  names.length === group.members.length
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-900 font-semibold'
                    : 'bg-[#FAF6ED] border-[#E5DEC9]'
                }`}
              >
                {date}: {names.length}/{group.members.length} ({names.join(', ')})
              </div>
            ))}
          </div>
        </div>

        {/* Polls */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="lg:col-span-2 space-y-3">
            {polls.map((poll) => (
              <div key={poll.id} className="bg-white rounded-2xl border border-[#E5DEC9] p-4 shadow-sm space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-sm">{poll.question}</span>
                  <span className="text-[11px] px-2 py-0.5 rounded-full bg-[#FAF6ED] border border-[#E5DEC9]">
                    {poll.kind}
                  </span>
                </div>
                <div className="space-y-1.5">
                  {poll.options.map((opt) => {
                    const voted = currentMember ? opt.voterIds.includes(currentMember.id) : false;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          if (!currentMember) return;
                          onUpdateGroup((g) => ({
                            ...g,
                            polls: (g.polls || []).map((pl) =>
                              pl.id !== poll.id
                                ? pl
                                : {
                                    ...pl,
                                    options: pl.options.map((o) =>
                                      o.id === opt.id
                                        ? {
                                            ...o,
                                            voterIds: voted
                                              ? o.voterIds.filter((x) => x !== currentMember.id)
                                              : [...o.voterIds, currentMember.id],
                                          }
                                        : o
                                    ),
                                  }
                            ),
                          }));
                        }}
                        className={`w-full flex items-center justify-between px-3 py-2 rounded-xl border text-xs font-medium ${
                          voted ? 'bg-emerald-50 border-[#0F5B44] font-bold' : 'bg-[#FAF6ED] border-[#EFE8D6]'
                        }`}
                      >
                        <span>{opt.label}</span>
                        <span>{opt.voterIds.length} vote(s)</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              const opts = pollOpts
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean);
              if (!pollQuestion.trim() || opts.length < 2) return;
              const np: GroupPoll = {
                id: `poll-${generateUUID().slice(0, 6)}`,
                kind: pollKind,
                question: pollQuestion.trim(),
                options: opts.map((label, idx) => ({ id: `o-${idx}`, label, voterIds: [] })),
              };
              onUpdateGroup((g) => ({ ...g, polls: [np, ...(g.polls || [])] }));
              setPollQuestion('');
              setPollOpts('');
            }}
            className="bg-white rounded-2xl border border-[#E5DEC9] p-4 shadow-sm space-y-2.5 h-fit"
          >
            <h4 className="font-bold text-sm flex items-center gap-1.5">
              <Vote className="w-4 h-4 text-[#0F5B44]" />
              Create Group Poll
            </h4>
            <select
              value={pollKind}
              onChange={(e) => setPollKind(e.target.value as GroupPoll['kind'])}
              className="w-full rounded-xl border border-[#D8CEB8] bg-[#FAF6ED] px-3 py-2 text-xs"
            >
              {(['Destination', 'Dates', 'Stay', 'Activity', 'Budget'] as const).map((k) => (
                <option key={k} value={k}>
                  {k} Poll
                </option>
              ))}
            </select>
            <input
              type="text"
              required
              placeholder="Poll question"
              value={pollQuestion}
              onChange={(e) => setPollQuestion(e.target.value)}
              className="w-full rounded-xl border border-[#D8CEB8] bg-[#FAF6ED] px-3 py-2 text-xs"
            />
            <input
              type="text"
              required
              placeholder="Options (comma-separated)"
              value={pollOpts}
              onChange={(e) => setPollOpts(e.target.value)}
              className="w-full rounded-xl border border-[#D8CEB8] bg-[#FAF6ED] px-3 py-2 text-xs"
            />
            <button type="submit" className="w-full py-2 rounded-xl bg-[#0B3528] text-white text-xs font-semibold">
              Launch Poll
            </button>
          </form>
        </div>
      </div>
    );
  }

  if (tab === 'chat') {
    const pinned = group.messages.filter((m) => m.pinned);
    return (
      <div className="bg-white rounded-2xl border border-[#E5DEC9] p-4 shadow-sm space-y-4">
        <h3 className="font-bold text-base flex items-center gap-2">
          <MessageSquare className="w-4 h-4 text-[#0F5B44]" />
          Private Group Chat & Pinned Announcements
        </h3>

        {pinned.length > 0 && (
          <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 space-y-1 text-xs">
            <div className="font-bold text-amber-900 flex items-center gap-1">
              <Pin className="w-3.5 h-3.5" />
              Pinned Info
            </div>
            {pinned.map((m) => (
              <p key={m.id}>
                <strong>{m.author}:</strong> {m.body}
              </p>
            ))}
          </div>
        )}

        <div className="space-y-2 max-h-80 overflow-y-auto">
          {group.messages.map((m) => (
            <div key={m.id} className="rounded-xl bg-[#FAF6ED] border border-[#EFE8D6] p-3 text-xs">
              <div className="flex items-center justify-between text-[#5B6D65] mb-1">
                <span className="font-bold text-[#0B3528]">{m.author}</span>
                <span>{m.time}</span>
              </div>
              <p>{m.body}</p>
            </div>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!chatBody.trim()) return;
            const msg: GroupMessage = {
              id: `msg-${generateUUID().slice(0, 6)}`,
              author: currentUserName,
              body: chatBody.trim(),
              time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
              kind: chatKind,
              pinned: chatKind === 'announcement',
            };
            onUpdateGroup((g) => ({ ...g, messages: [...g.messages, msg] }));
            setChatBody('');
          }}
          className="flex flex-wrap gap-2"
        >
          <select
            value={chatKind}
            onChange={(e) => setChatKind(e.target.value as GroupMessage['kind'])}
            className="rounded-xl border border-[#D8CEB8] bg-[#FAF6ED] px-2.5 py-2 text-xs"
          >
            <option value="chat">Message</option>
            <option value="announcement">Pinned Announcement</option>
            <option value="location">Location Check-in</option>
          </select>
          <input
            type="text"
            placeholder="Write a message or announcement..."
            value={chatBody}
            onChange={(e) => setChatBody(e.target.value)}
            className="flex-1 min-w-[200px] rounded-xl border border-[#D8CEB8] bg-[#FAF6ED] px-3 py-2 text-xs"
          />
          <button type="submit" className="inline-flex items-center gap-1 px-4 py-2 rounded-xl bg-[#0B3528] text-white text-xs font-semibold">
            <Send className="w-3.5 h-3.5" />
            Send
          </button>
        </form>
      </div>
    );
  }

  if (tab === 'map') {
    const pins = group.mapPins || [];
    return (
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white rounded-2xl border border-[#E5DEC9] p-4 shadow-sm space-y-3">
          <h3 className="font-bold text-sm flex items-center gap-1.5">
            <MapPin className="w-4 h-4 text-[#0F5B44]" />
            Group Meeting Points, Hotels & Stops ({pins.length})
          </h3>
          <div className="space-y-2">
            {pins.map((pin) => (
              <div key={pin.id} className="rounded-xl bg-[#FAF6ED] border border-[#EFE8D6] p-3 text-xs flex justify-between items-center">
                <div>
                  <span className="font-bold">{pin.label}</span>
                  <p className="text-[#5B6D65]">
                    {pin.kind} · {pin.notes || `${pin.lat.toFixed(3)}, ${pin.lng.toFixed(3)}`}
                  </p>
                </div>
              </div>
            ))}
          </div>
          <div className="flex gap-2 pt-2">
            <select
              value={pinKind}
              onChange={(e) => setPinKind(e.target.value as GroupMapPin['kind'])}
              className="rounded-xl border border-[#D8CEB8] bg-[#FAF6ED] px-2 py-1.5 text-xs"
            >
              {(['Meeting Point', 'Hotel', 'Transport Stop', 'Emergency'] as const).map((k) => (
                <option key={k} value={k}>
                  {k}
                </option>
              ))}
            </select>
            <input
              type="text"
              placeholder="Add meeting point or hotel..."
              value={pinLabel}
              onChange={(e) => setPinLabel(e.target.value)}
              className="flex-1 rounded-xl border border-[#D8CEB8] bg-[#FAF6ED] px-3 py-1.5 text-xs"
            />
            <button
              type="button"
              onClick={() => {
                if (!pinLabel.trim()) return;
                onUpdateGroup((g) => ({
                  ...g,
                  mapPins: [...(g.mapPins || []), { id: `pin-${generateUUID().slice(0, 6)}`, label: pinLabel.trim(), kind: pinKind, lat: 13.08, lng: 80.27 }],
                }));
                setPinLabel('');
              }}
              className="px-3 py-1.5 rounded-xl bg-[#0F5B44] text-white text-xs font-semibold"
            >
              + Pin
            </button>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#E5DEC9] p-4 shadow-sm space-y-3">
          <h3 className="font-bold text-sm">Member Check-In & Explicit-Consent Location Sharing</h3>
          <p className="text-[11px] text-[#5B6D65]">
            Location sharing is strictly opt-in and can be turned off by each member anytime.
          </p>
          <div className="space-y-2">
            {group.members.map((m) => (
              <div key={m.id} className="rounded-xl bg-[#FAF6ED] border border-[#EFE8D6] p-3 text-xs flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-bold">{m.name}</span>
                  <div className="text-[11px] text-[#5B6D65]">
                    Location sharing: {m.locationConsent ? 'Enabled (Opt-in)' : 'Private (Off)'}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={m.checkInStatus || 'Not Started'}
                    onChange={(e) => {
                      const next = e.target.value as typeof m.checkInStatus;
                      onUpdateGroup((g) => ({
                        ...g,
                        members: g.members.map((x) => (x.id === m.id ? { ...x, checkInStatus: next } : x)),
                      }));
                    }}
                    className="rounded-lg border border-[#D8CEB8] bg-white px-2 py-1 text-xs font-semibold"
                  >
                    {(['Not Started', 'Travelling', 'Boarded', 'Reached Hotel', 'At Activity'] as const).map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateGroup((g) => ({
                        ...g,
                        members: g.members.map((x) => (x.id === m.id ? { ...x, locationConsent: !x.locationConsent } : x)),
                      }))
                    }
                    className="px-2 py-1 rounded-lg border border-[#D8CEB8] bg-white text-[11px]"
                  >
                    {m.locationConsent ? 'Pause Share' : 'Share'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (tab === 'safety') {
    return (
      <div className="space-y-4">
        <div className="rounded-2xl border border-red-300 bg-red-50 p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h3 className="font-bold text-base text-red-900 flex items-center gap-2">
              <ShieldAlert className="w-5 h-5" />
              One-Tap Group Emergency Coordination
            </h3>
            <p className="text-xs text-red-800 mt-1">
              Sends an urgent pinned alert to Group Chat with your designated meeting point and emergency card. National Helpline: 112.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              const meetingPoint = group.mapPins?.[0]?.label || 'Hotel Lobby';
              onUpdateGroup((g) => ({
                ...g,
                messages: [
                  {
                    id: `sos-${generateUUID().slice(0, 6)}`,
                    author: currentUserName,
                    body: `EMERGENCY SOS ALERT from ${currentUserName}! Designated meeting point: ${meetingPoint}. Please check in immediately.`,
                    time: 'SOS NOW',
                    kind: 'announcement',
                    pinned: true,
                  },
                  ...g.messages,
                ],
              }));
              setSosNotice(`Emergency alert posted to ${group.name} chat! Meeting point: ${meetingPoint}`);
            }}
            className="px-4 py-2.5 rounded-xl bg-red-700 hover:bg-red-800 text-white text-xs font-bold shrink-0"
          >
            Trigger Group SOS Alert
          </button>
        </div>

        {sosNotice && (
          <div className="rounded-xl bg-amber-50 border border-amber-300 p-3 text-xs text-amber-900 font-semibold">
            {sosNotice}
          </div>
        )}

        <div className="bg-white rounded-2xl border border-[#E5DEC9] p-4 shadow-sm space-y-3">
          <h4 className="font-bold text-sm">Offline Member Emergency Cards</h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {group.members.map((m) => (
              <div key={m.id} className="rounded-xl bg-[#FAF6ED] border border-[#EFE8D6] p-3 text-xs space-y-1">
                <div className="font-bold text-sm">{m.name}</div>
                <p>Blood Group: <strong>{m.bloodGroup || 'Not set'}</strong></p>
                <p>Emergency Contact: <strong>{m.emergencyContact || 'Not set'}</strong></p>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (tab === 'memories') {
    const memories = group.memories || [];
    return (
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 bg-white rounded-2xl border border-[#E5DEC9] p-4 shadow-sm space-y-3">
          <h3 className="font-bold text-base flex items-center gap-2">
            <Camera className="w-4 h-4 text-[#0F5B44]" />
            Shared Group Album & Scrapbook ({memories.length})
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {memories.map((mem) => (
              <div key={mem.id} className="rounded-xl bg-[#FAF6ED] border border-[#EFE8D6] p-3 text-xs space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="px-2 py-0.5 rounded-full bg-[#0B3528] text-white text-[10px] font-bold">
                    Day {mem.dayNumber}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateGroup((g) => ({
                        ...g,
                        memories: (g.memories || []).map((x) =>
                          x.id === mem.id ? { ...x, reactions: x.reactions + 1 } : x
                        ),
                      }))
                    }
                    className="inline-flex items-center gap-1 text-rose-700 font-semibold"
                  >
                    <Heart className="w-3.5 h-3.5" />
                    {mem.reactions}
                  </button>
                </div>
                <div className="font-bold text-sm">{mem.title}</div>
                <p className="text-[#5B6D65]">{mem.caption}</p>
                <p className="text-[11px] text-[#5B6D65]">Added by {mem.authorName}</p>
              </div>
            ))}
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!memTitle.trim()) return;
            const nm: GroupMemory = {
              id: `mem-${generateUUID().slice(0, 6)}`,
              dayNumber: parseInt(memDay, 10) || 1,
              title: memTitle.trim(),
              caption: memCaption.trim(),
              authorName: currentUserName,
              reactions: 1,
              createdAt: new Date().toISOString(),
            };
            onUpdateGroup((g) => ({ ...g, memories: [nm, ...(g.memories || [])] }));
            setMemTitle('');
            setMemCaption('');
          }}
          className="bg-white rounded-2xl border border-[#E5DEC9] p-4 shadow-sm space-y-2.5 h-fit"
        >
          <h4 className="font-bold text-sm">Add Group Memory</h4>
          <input
            type="number"
            min="1"
            value={memDay}
            onChange={(e) => setMemDay(e.target.value)}
            placeholder="Day #"
            className="w-full rounded-xl border border-[#D8CEB8] bg-[#FAF6ED] px-3 py-2 text-xs"
          />
          <input
            type="text"
            required
            placeholder="Moment title"
            value={memTitle}
            onChange={(e) => setMemTitle(e.target.value)}
            className="w-full rounded-xl border border-[#D8CEB8] bg-[#FAF6ED] px-3 py-2 text-xs"
          />
          <textarea
            placeholder="Caption / story..."
            value={memCaption}
            onChange={(e) => setMemCaption(e.target.value)}
            className="w-full rounded-xl border border-[#D8CEB8] bg-[#FAF6ED] px-3 py-2 text-xs"
            rows={3}
          />
          <button type="submit" className="w-full py-2 rounded-xl bg-[#0B3528] text-white text-xs font-semibold">
            + Add to Scrapbook
          </button>
        </form>
      </div>
    );
  }

  if (tab === 'documents') {
    const docs = group.documents || [];
    return (
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 bg-white rounded-2xl border border-[#E5DEC9] p-4 shadow-sm space-y-3">
          <h3 className="font-bold text-base flex items-center gap-2">
            <Lock className="w-4 h-4 text-[#0F5B44]" />
            Permission-Based Group Documents Vault ({docs.length})
          </h3>
          <div className="space-y-2">
            {docs.map((doc) => (
              <div key={doc.id} className="rounded-xl bg-[#FAF6ED] border border-[#EFE8D6] p-3 text-xs flex items-center justify-between gap-2">
                <div>
                  <div className="font-bold">{doc.title}</div>
                  <p className="text-[#5B6D65]">
                    {doc.category} · Access: <strong>{doc.revoked ? 'Revoked' : doc.access}</strong> · By {doc.addedBy}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateGroup((g) => ({
                      ...g,
                      documents: (g.documents || []).map((x) => (x.id === doc.id ? { ...x, revoked: !x.revoked } : x)),
                    }))
                  }
                  className="px-2.5 py-1 rounded-lg border border-[#D8CEB8] bg-white font-semibold"
                >
                  {doc.revoked ? 'Restore' : 'Revoke Access'}
                </button>
              </div>
            ))}
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!docTitle.trim()) return;
            const nd: GroupDocument = {
              id: `doc-${generateUUID().slice(0, 6)}`,
              title: docTitle.trim(),
              category: docCat,
              access: docAccess,
              addedBy: currentUserName,
            };
            onUpdateGroup((g) => ({ ...g, documents: [nd, ...(g.documents || [])] }));
            setDocTitle('');
          }}
          className="bg-white rounded-2xl border border-[#E5DEC9] p-4 shadow-sm space-y-2.5 h-fit"
        >
          <h4 className="font-bold text-sm">Add Document Reference</h4>
          <input
            type="text"
            required
            placeholder="Document title"
            value={docTitle}
            onChange={(e) => setDocTitle(e.target.value)}
            className="w-full rounded-xl border border-[#D8CEB8] bg-[#FAF6ED] px-3 py-2 text-xs"
          />
          <select
            value={docCat}
            onChange={(e) => setDocCat(e.target.value as GroupDocument['category'])}
            className="w-full rounded-xl border border-[#D8CEB8] bg-[#FAF6ED] px-3 py-2 text-xs"
          >
            {(['Ticket', 'ID', 'Voucher', 'Permit'] as const).map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <select
            value={docAccess}
            onChange={(e) => setDocAccess(e.target.value as GroupDocument['access'])}
            className="w-full rounded-xl border border-[#D8CEB8] bg-[#FAF6ED] px-3 py-2 text-xs"
          >
            {(['All Members', 'Admins Only', 'Private'] as const).map((a) => (
              <option key={a} value={a}>
                Access: {a}
              </option>
            ))}
          </select>
          <button type="submit" className="w-full py-2 rounded-xl bg-[#0B3528] text-white text-xs font-semibold">
            + Add to Vault
          </button>
        </form>
      </div>
    );
  }

  if (tab === 'reports') {
    const reportText = buildGroupTextReport(group);
    const handleDownloadReport = () => {
      const blob = new Blob([reportText], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${group.name.toLowerCase().replace(/\s+/g, '-')}-report.txt`;
      a.click();
      URL.revokeObjectURL(url);
    };

    return (
      <div className="space-y-5">
        <div className="bg-white rounded-2xl border border-[#E5DEC9] p-5 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-bold text-base flex items-center gap-2">
                <FileText className="w-4 h-4 text-[#0F5B44]" />
                Trip Closure, Settlement Report & Export
              </h3>
              <p className="text-xs text-[#5B6D65]">Print to PDF or download full reconciliation summary.</p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => typeof window !== 'undefined' && window.print()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#D8CEB8] text-xs font-semibold"
              >
                <Printer className="w-3.5 h-3.5" />
                Print / Save PDF
              </button>
              <button
                type="button"
                onClick={handleDownloadReport}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#0B3528] text-white text-xs font-semibold"
              >
                <Download className="w-3.5 h-3.5" />
                Download Report
              </button>
            </div>
          </div>

          <pre className="rounded-xl bg-[#FAF6ED] border border-[#EFE8D6] p-4 text-xs whitespace-pre-wrap font-mono overflow-x-auto">
            {reportText}
          </pre>
        </div>

        {/* International Travel Helper */}
        <div className="bg-white rounded-2xl border border-[#E5DEC9] p-4 shadow-sm space-y-2 text-xs">
          <h4 className="font-bold text-sm flex items-center gap-1.5">
            <Globe className="w-4 h-4 text-[#0F5B44]" />
            International Travel & Multi-Currency Reference
          </h4>
          <p className="text-[#5B6D65]">
            Multi-currency expenses in Expenses tab automatically convert using cached INR rates (USD ~84, EUR ~91, AED ~22.8, SGD ~63, THB ~2.45). Tipping customs vary by country (India 5–10% optional, US 15–20%, Japan no tipping).
          </p>
        </div>
      </div>
    );
  }

  // SETTINGS TAB
  return (
    <div className="bg-white rounded-2xl border border-[#E5DEC9] p-5 shadow-sm space-y-4">
      <h3 className="font-bold text-base">Group Settings, Offline Sync & Lifecycle</h3>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
        <div className="space-y-2">
          <label className="font-semibold block">Trip Status</label>
          <select
            value={group.status || 'Active'}
            onChange={(e) =>
              onUpdateGroup((g) => ({ ...g, status: e.target.value as TravelGroupWorkspace['status'] }))
            }
            className="w-full rounded-xl border border-[#D8CEB8] bg-[#FAF6ED] px-3 py-2"
          >
            {(['Active', 'Upcoming', 'Completed', 'Archived'] as const).map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-2">
          <label className="font-semibold block">Total Group Budget (₹)</label>
          <input
            type="number"
            value={group.totalBudget || 40000}
            onChange={(e) =>
              onUpdateGroup((g) => ({ ...g, totalBudget: parseFloat(e.target.value) || 0 }))
            }
            className="w-full rounded-xl border border-[#D8CEB8] bg-[#FAF6ED] px-3 py-2"
          />
        </div>
      </div>

      <div className="flex flex-wrap gap-3 pt-2">
        <button
          type="button"
          onClick={() =>
            onUpdateGroup((g) => ({
              ...g,
              offlineQueuedUpdates: 0,
              lastSyncedAt: new Date().toISOString(),
            }))
          }
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#D8CEB8] text-xs font-semibold"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Sync Offline Queue ({group.offlineQueuedUpdates || 0} pending)
        </button>

        <button
          type="button"
          onClick={() => onDuplicateGroup(group)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0F5B44] text-white text-xs font-semibold"
        >
          <Copy className="w-3.5 h-3.5" />
          Duplicate Group Trip
        </button>

        <button
          type="button"
          onClick={() => onUpdateGroup((g) => ({ ...g, status: 'Archived' }))}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-amber-400 text-amber-900 bg-amber-50 text-xs font-semibold"
        >
          <Archive className="w-3.5 h-3.5" />
          Archive Trip
        </button>
      </div>
    </div>
  );
};
