import { generateUUID } from './uuid';
import { scopeStorageKey } from './user-isolation';

export type GroupRole = 'Owner' | 'Admin' | 'Editor' | 'Member' | 'Viewer';

export type GroupTabId =
  | 'overview'
  | 'members'
  | 'itinerary'
  | 'expenses'
  | 'bookings'
  | 'chat'
  | 'tasks'
  | 'polls'
  | 'map'
  | 'safety'
  | 'memories'
  | 'reports'
  | 'documents'
  | 'settings';

export type SplitMode = 'equal' | 'exact' | 'percentage' | 'shares' | 'itemized';

export interface ExpensePayer {
  memberId: string;
  amount: number;
}

export interface ExpenseSplitDetail {
  memberId: string;
  amount?: number;
  percentage?: number;
  shares?: number;
}

export interface GroupMember {
  id: string;
  name: string;
  email: string;
  role: GroupRole;
  phone?: string;
  upiId?: string;
  availabilityDates?: string[];
  checkInStatus?: 'Not Started' | 'Travelling' | 'Boarded' | 'Reached Hotel' | 'At Activity';
  locationConsent?: boolean;
  lastLocationNote?: string;
  emergencyContact?: string;
  bloodGroup?: string;
}

export interface GroupExpense {
  id: string;
  title: string;
  amount: number;
  paidById: string;
  splitMemberIds: string[];
  settled: boolean;
  payers?: ExpensePayer[];
  splitMode?: SplitMode;
  splitDetails?: ExpenseSplitDetail[];
  category?: string;
  currency?: string;
  fxRateToInr?: number;
  gstAmount?: number;
  tipAmount?: number;
  isRefund?: boolean;
  receiptNote?: string;
  createdAt?: string;
  createdBy?: string;
}

export interface KittyTransaction {
  id: string;
  type: 'contribution' | 'withdrawal';
  memberId: string;
  amount: number;
  note: string;
  createdAt: string;
}

export interface SettlementRecord {
  id: string;
  fromId: string;
  toId: string;
  amount: number;
  method: 'UPI Handoff' | 'Cash' | 'Bank Transfer';
  status: 'pending_verification' | 'confirmed';
  note?: string;
  createdAt: string;
}

export interface SettlementTransfer {
  fromId: string;
  fromName: string;
  toId: string;
  toName: string;
  amount: number;
  upiId?: string;
}

export interface GroupTask {
  id: string;
  title: string;
  assignedTo: string;
  done: boolean;
  deadline?: string;
  listType?: 'task' | 'shared_packing' | 'personal_packing';
}

export interface GroupMessage {
  id: string;
  author: string;
  body: string;
  time: string;
  kind?: 'chat' | 'announcement' | 'location';
  pinned?: boolean;
}

export interface GroupItineraryItem {
  id: string;
  dayNumber: number;
  date: string;
  title: string;
  location: string;
  stay: string;
  transport: string;
  notes: string;
  updatedBy: string;
}

export interface ItineraryProposal {
  id: string;
  title: string;
  authorName: string;
  durationDays: number;
  distanceKm: number;
  estimatedCost: number;
  destinationsSummary: string;
  voterIds: string[];
}

export interface PlanChangeLog {
  id: string;
  summary: string;
  changedBy: string;
  changedAt: string;
}

export interface GroupBooking {
  id: string;
  type: 'Train' | 'Bus' | 'Flight' | 'Hotel' | 'Cab' | 'Pass';
  title: string;
  pnrOrRef: string;
  assignedToId: string;
  status: 'Pending' | 'Booked' | 'Confirmed' | 'Cancelled' | 'Refunded';
  amount: number;
  refundAmount?: number;
  notes?: string;
}

export interface GroupPoll {
  id: string;
  kind: 'Destination' | 'Dates' | 'Stay' | 'Activity' | 'Budget';
  question: string;
  options: { id: string; label: string; voterIds: string[] }[];
  closed?: boolean;
}

export interface GroupMapPin {
  id: string;
  label: string;
  kind: 'Meeting Point' | 'Hotel' | 'Transport Stop' | 'Emergency';
  lat: number;
  lng: number;
  notes?: string;
}

export interface GroupMemory {
  id: string;
  dayNumber: number;
  title: string;
  caption: string;
  authorName: string;
  reactions: number;
  createdAt: string;
}

export interface GroupDocument {
  id: string;
  title: string;
  category: 'Ticket' | 'ID' | 'Voucher' | 'Permit';
  access: 'All Members' | 'Admins Only' | 'Private';
  addedBy: string;
  revoked?: boolean;
}

export interface TravelGroupWorkspace {
  id: string;
  name: string;
  description: string;
  destinations: string;
  inviteCode: string;
  status?: 'Active' | 'Upcoming' | 'Completed' | 'Archived';
  startDate?: string;
  endDate?: string;
  totalBudget?: number;
  perPersonLimit?: number;
  baseCurrency?: string;
  offlineQueuedUpdates?: number;
  lastSyncedAt?: string;
  members: GroupMember[];
  expenses: GroupExpense[];
  kittyTransactions?: KittyTransaction[];
  settlements?: SettlementRecord[];
  tasks: GroupTask[];
  messages: GroupMessage[];
  itinerary?: GroupItineraryItem[];
  proposals?: ItineraryProposal[];
  changeLogs?: PlanChangeLog[];
  bookings?: GroupBooking[];
  polls?: GroupPoll[];
  mapPins?: GroupMapPin[];
  memories?: GroupMemory[];
  documents?: GroupDocument[];
}

/**
 * Computes net balance for each member across simple and advanced expenses
 * (multiple payers, exact/percentage/shares/itemized splits, GST/tip, FX rate, refunds,
 * plus confirmed settlements). Positive = owed money; Negative = owes money.
 */
export function computeGroupSettlements(
  members: GroupMember[],
  expenses: GroupExpense[],
  settlements: SettlementRecord[] = []
): { memberId: string; name: string; netBalance: number }[] {
  const balances = new Map<string, number>();
  for (const m of members) balances.set(m.id, 0);

  for (const exp of expenses) {
    if (exp.settled) continue;
    const fx = exp.fxRateToInr && exp.fxRateToInr > 0 ? exp.fxRateToInr : 1;
    const baseTotal = exp.amount + (exp.gstAmount || 0) + (exp.tipAmount || 0);
    const signedTotal = (exp.isRefund ? -baseTotal : baseTotal) * fx;

    // 1. Credit payers
    const payers: ExpensePayer[] =
      exp.payers && exp.payers.length > 0
        ? exp.payers
        : [{ memberId: exp.paidById, amount: baseTotal }];

    const payerSum = payers.reduce((acc, p) => acc + p.amount, 0) || baseTotal;
    for (const p of payers) {
      const ratio = payerSum > 0 ? p.amount / payerSum : 0;
      balances.set(p.memberId, (balances.get(p.memberId) || 0) + signedTotal * ratio);
    }

    // 2. Debit participants according to splitMode
    const participantIds = exp.splitMemberIds;
    if (participantIds.length === 0) continue;

    const mode: SplitMode = exp.splitMode || 'equal';
    const details = exp.splitDetails || [];

    if ((mode === 'exact' || mode === 'itemized') && details.length > 0) {
      const detailSum = details.reduce((s, d) => s + (d.amount || 0), 0);
      for (const d of details) {
        const shareAmt =
          detailSum > 0 ? (d.amount || 0) * (signedTotal / detailSum) : signedTotal / participantIds.length;
        balances.set(d.memberId, (balances.get(d.memberId) || 0) - shareAmt);
      }
    } else if (mode === 'percentage' && details.length > 0) {
      for (const d of details) {
        const pct = (d.percentage || 0) / 100;
        balances.set(d.memberId, (balances.get(d.memberId) || 0) - signedTotal * pct);
      }
    } else if (mode === 'shares' && details.length > 0) {
      const totalShares = details.reduce((s, d) => s + (d.shares || 0), 0) || participantIds.length;
      for (const d of details) {
        const weight = (d.shares || 0) / totalShares;
        balances.set(d.memberId, (balances.get(d.memberId) || 0) - signedTotal * weight);
      }
    } else {
      const equalShare = signedTotal / participantIds.length;
      for (const mid of participantIds) {
        balances.set(mid, (balances.get(mid) || 0) - equalShare);
      }
    }
  }

  // Apply confirmed partial/full settlements
  for (const s of settlements) {
    if (s.status !== 'confirmed') continue;
    balances.set(s.fromId, (balances.get(s.fromId) || 0) + s.amount);
    balances.set(s.toId, (balances.get(s.toId) || 0) - s.amount);
  }

  return members.map((m) => ({
    memberId: m.id,
    name: m.name,
    netBalance: Math.round((balances.get(m.id) || 0) * 100) / 100,
  }));
}

/**
 * Greedy debt simplification producing the minimum practical set of transfers.
 */
export function computeMinimumTransfers(
  balances: { memberId: string; name: string; netBalance: number }[],
  members: GroupMember[]
): SettlementTransfer[] {
  const debtors = balances
    .filter((b) => b.netBalance < -0.5)
    .map((b) => ({ ...b, remaining: Math.abs(b.netBalance) }))
    .sort((a, b) => b.remaining - a.remaining);
  const creditors = balances
    .filter((b) => b.netBalance > 0.5)
    .map((b) => ({ ...b, remaining: b.netBalance }))
    .sort((a, b) => b.remaining - a.remaining);

  const transfers: SettlementTransfer[] = [];
  let i = 0;
  let j = 0;
  while (i < debtors.length && j < creditors.length) {
    const d = debtors[i];
    const c = creditors[j];
    const amt = Math.min(d.remaining, c.remaining);
    if (amt >= 1) {
      const creditorMember = members.find((m) => m.id === c.memberId);
      transfers.push({
        fromId: d.memberId,
        fromName: d.name,
        toId: c.memberId,
        toName: c.name,
        amount: Math.round(amt * 100) / 100,
        upiId: creditorMember?.upiId,
      });
    }
    d.remaining -= amt;
    c.remaining -= amt;
    if (d.remaining < 0.5) i++;
    if (c.remaining < 0.5) j++;
  }
  return transfers;
}

export function computeKittyStats(transactions: KittyTransaction[] = []): {
  totalContributions: number;
  totalSpent: number;
  remainingPool: number;
  contributorCount: number;
  transactionCount: number;
} {
  let totalContributions = 0;
  let totalSpent = 0;
  const contributors = new Set<string>();
  for (const tx of transactions) {
    if (tx.type === 'contribution') {
      totalContributions += tx.amount;
      contributors.add(tx.memberId);
    } else {
      totalSpent += tx.amount;
    }
  }
  return {
    totalContributions: Math.round(totalContributions * 100) / 100,
    totalSpent: Math.round(totalSpent * 100) / 100,
    remainingPool: Math.round((totalContributions - totalSpent) * 100) / 100,
    contributorCount: contributors.size,
    transactionCount: transactions.length,
  };
}

export function buildUpiPaymentUri(params: {
  upiId?: string;
  payeeName: string;
  amount: number;
  note: string;
}): string {
  const pa = encodeURIComponent(params.upiId?.trim() || 'payee@upi');
  const pn = encodeURIComponent(params.payeeName);
  const am = params.amount.toFixed(2);
  const tn = encodeURIComponent(params.note);
  return `upi://pay?pa=${pa}&pn=${pn}&am=${am}&cu=INR&tn=${tn}`;
}

export function createDefaultGroupWorkspaces(currentUserName = 'You'): TravelGroupWorkspace[] {
  return [
    {
      id: 'grp-demo-1',
      name: 'South India Friends Yatra',
      description: 'Collaborative 7-day temple, heritage & coastal trip across Tamil Nadu.',
      destinations: 'Chennai · Mahabalipuram · Madurai · Rameshwaram',
      inviteCode: 'NIK-SIF-2026',
      status: 'Active',
      startDate: '2026-11-27',
      endDate: '2026-12-03',
      totalBudget: 40000,
      perPersonLimit: 10000,
      baseCurrency: 'INR',
      offlineQueuedUpdates: 0,
      lastSyncedAt: new Date().toISOString(),
      members: [
        {
          id: 'm1',
          name: currentUserName,
          email: 'you@nikdhara.app',
          role: 'Owner',
          upiId: 'nikhil@okaxis',
          availabilityDates: ['2026-11-27', '2026-11-28', '2026-11-29'],
          checkInStatus: 'Boarded',
          locationConsent: true,
          emergencyContact: '+91-9876543210',
          bloodGroup: 'O+',
        },
        {
          id: 'm2',
          name: 'Aarav',
          email: 'aarav@nikdhara.app',
          role: 'Admin',
          upiId: 'aarav@ybl',
          availabilityDates: ['2026-11-27', '2026-11-28', '2026-11-29'],
          checkInStatus: 'Reached Hotel',
          locationConsent: true,
          emergencyContact: '+91-9811122233',
          bloodGroup: 'B+',
        },
        {
          id: 'm3',
          name: 'Meera',
          email: 'meera@nikdhara.app',
          role: 'Editor',
          upiId: 'meera@okicici',
          availabilityDates: ['2026-11-28', '2026-11-29'],
          checkInStatus: 'Travelling',
          locationConsent: false,
          emergencyContact: '+91-9822233344',
          bloodGroup: 'A+',
        },
        {
          id: 'm4',
          name: 'Karthik',
          email: 'karthik@nikdhara.app',
          role: 'Member',
          upiId: 'karthik@paytm',
          availabilityDates: ['2026-11-27', '2026-11-28'],
          checkInStatus: 'Boarded',
          locationConsent: true,
          emergencyContact: '+91-9833344455',
          bloodGroup: 'AB+',
        },
      ],
      expenses: [
        {
          id: 'exp-1',
          title: 'Madurai Heritage Hotel (2 Rooms)',
          amount: 5000,
          paidById: 'm1',
          splitMemberIds: ['m1', 'm2', 'm3', 'm4'],
          splitMode: 'equal',
          category: 'Stay',
          settled: false,
          createdAt: new Date().toISOString(),
          createdBy: currentUserName,
        },
        {
          id: 'exp-2',
          title: 'Highway Fuel & Toll',
          amount: 2000,
          paidById: 'm2',
          splitMemberIds: ['m1', 'm2', 'm3', 'm4'],
          splitMode: 'equal',
          category: 'Transport',
          settled: false,
          createdAt: new Date().toISOString(),
          createdBy: 'Aarav',
        },
        {
          id: 'exp-3',
          title: 'Filter Coffee & Chettinad Dinner',
          amount: 1500,
          paidById: 'm3',
          splitMemberIds: ['m1', 'm2', 'm3'],
          splitMode: 'equal',
          category: 'Food',
          settled: false,
          createdAt: new Date().toISOString(),
          createdBy: 'Meera',
        },
      ],
      kittyTransactions: [
        { id: 'k1', type: 'contribution', memberId: 'm1', amount: 2500, note: 'Initial pool deposit', createdAt: new Date().toISOString() },
        { id: 'k2', type: 'contribution', memberId: 'm2', amount: 2500, note: 'Initial pool deposit', createdAt: new Date().toISOString() },
        { id: 'k3', type: 'contribution', memberId: 'm3', amount: 2500, note: 'Initial pool deposit', createdAt: new Date().toISOString() },
        { id: 'k4', type: 'contribution', memberId: 'm4', amount: 2500, note: 'Initial pool deposit', createdAt: new Date().toISOString() },
        { id: 'k5', type: 'withdrawal', memberId: 'm2', amount: 3500, note: 'Temple darshan passes & water', createdAt: new Date().toISOString() },
      ],
      settlements: [],
      tasks: [
        { id: 't1', title: 'Book Vande Bharat / Sleeper train tickets', assignedTo: 'Aarav', done: true, deadline: '2026-11-15', listType: 'task' },
        { id: 't2', title: 'Confirm Madurai & Rameshwaram stays', assignedTo: currentUserName, done: false, deadline: '2026-11-20', listType: 'task' },
        { id: 't3', title: 'Group First-Aid Kit & ORS packets', assignedTo: 'Meera', done: true, listType: 'shared_packing' },
        { id: 't4', title: '20,000 mAh Power Bank + Multi-plug', assignedTo: 'Karthik', done: false, listType: 'shared_packing' },
        { id: 't5', title: 'Original Aadhaar ID & Temple Traditional Attire', assignedTo: currentUserName, done: true, listType: 'personal_packing' },
      ],
      messages: [
        { id: 'msg-1', author: 'Aarav', body: 'Train coach B3 confirmed for all 4 of us! Meet at Secunderabad Gate 2 at 05:30 AM.', time: '09:15 AM', kind: 'announcement', pinned: true },
        { id: 'msg-2', author: 'Meera', body: 'Added Madurai hotel receipt to Expenses.', time: '11:40 AM', kind: 'chat' },
      ],
      itinerary: [
        { id: 'it-1', dayNumber: 1, date: '2026-11-27', title: 'Chennai → Mahabalipuram Shore Temple', location: 'Mahabalipuram, TN', stay: 'Mahabalipuram Beach Resort', transport: 'Tempo Traveller', notes: 'Sunset at Shore Temple & Pancha Rathas', updatedBy: currentUserName },
        { id: 'it-2', dayNumber: 2, date: '2026-11-28', title: 'Madurai Meenakshi Amman Darshan', location: 'Madurai, TN', stay: 'Madurai Heritage Inn', transport: 'NH38 Road', notes: 'Morning darshan; evening Teppakulam walk', updatedBy: 'Aarav' },
      ],
      proposals: [
        { id: 'prop-1', title: 'Coastal + Heritage Loop (Mahabalipuram → Pondicherry → Madurai)', authorName: 'Aarav', durationDays: 7, distanceKm: 1180, estimatedCost: 9200, destinationsSummary: 'Chennai · Mahabalipuram · Pondicherry · Madurai', voterIds: ['m1', 'm2'] },
        { id: 'prop-2', title: 'Temple Express (Trichy → Madurai → Rameshwaram → Kanyakumari)', authorName: 'Meera', durationDays: 7, distanceKm: 1320, estimatedCost: 8500, destinationsSummary: 'Trichy · Madurai · Rameshwaram · Kanyakumari', voterIds: ['m3', 'm4'] },
      ],
      changeLogs: [
        { id: 'cl-1', summary: 'Updated Day 1 meeting point to Secunderabad Railway Station Gate 2 (05:30 AM).', changedBy: 'Aarav', changedAt: new Date().toISOString() },
      ],
      bookings: [
        { id: 'bk-1', type: 'Train', title: 'Charminar Express (12760) Hyd → Chennai', pnrOrRef: 'PNR-4521890312', assignedToId: 'm2', status: 'Confirmed', amount: 3400, notes: 'Coach B3, Berths 12-15' },
        { id: 'bk-2', type: 'Hotel', title: 'Madurai Heritage Inn (2 Deluxe Rooms)', pnrOrRef: 'HTL-MDU-8891', assignedToId: 'm1', status: 'Booked', amount: 5000, notes: 'Check-in 12:00 PM' },
      ],
      polls: [
        {
          id: 'poll-1',
          kind: 'Stay',
          question: 'Which stay style do we prefer in Rameshwaram?',
          options: [
            { id: 'o1', label: 'Near Agni Theertham Temple (Walkable)', voterIds: ['m1', 'm3'] },
            { id: 'o2', label: 'Sea-facing Budget Resort', voterIds: ['m2'] },
          ],
        },
      ],
      mapPins: [
        { id: 'pin-1', label: 'Group Meeting Point — Shore Temple Gate', kind: 'Meeting Point', lat: 12.6165, lng: 80.1993, notes: 'Meet at 04:30 PM sharp' },
        { id: 'pin-2', label: 'Madurai Heritage Inn', kind: 'Hotel', lat: 9.9195, lng: 78.1193, notes: 'Base hotel for Day 2-3' },
      ],
      memories: [
        { id: 'mem-1', dayNumber: 1, title: 'Sunrise at Mahabalipuram Coast', caption: 'All 4 together before morning darshan!', authorName: 'Aarav', reactions: 4, createdAt: new Date().toISOString() },
      ],
      documents: [
        { id: 'doc-1', title: 'Charminar Express E-Ticket PDF', category: 'Ticket', access: 'All Members', addedBy: 'Aarav' },
        { id: 'doc-2', title: 'Madurai Hotel GST Voucher', category: 'Voucher', access: 'Admins Only', addedBy: currentUserName },
      ],
    },
  ];
}

let inMemoryGroups: TravelGroupWorkspace[] | null = null;

export function loadGroupWorkspaces(currentUserName = 'You'): TravelGroupWorkspace[] {
  const key = scopeStorageKey('nikdhara_private_groups');
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    }
  } catch {
    // ignore
  }
  if (inMemoryGroups && inMemoryGroups.length > 0) return inMemoryGroups;
  return createDefaultGroupWorkspaces(currentUserName);
}

export function saveGroupWorkspaces(groups: TravelGroupWorkspace[]): void {
  inMemoryGroups = groups;
  const key = scopeStorageKey('nikdhara_private_groups');
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(key, JSON.stringify(groups));
    }
  } catch {
    // ignore
  }
}

export function duplicateGroupWorkspace(group: TravelGroupWorkspace): TravelGroupWorkspace {
  return {
    ...group,
    id: `grp-${generateUUID().slice(0, 8)}`,
    name: `${group.name} (Copy)`,
    inviteCode: `NIK-${Math.random().toString(36).slice(2, 7).toUpperCase()}`,
    status: 'Upcoming',
    expenses: [],
    settlements: [],
    kittyTransactions: [],
    memories: [],
    tasks: group.tasks.map((t) => ({ ...t, id: `t-${generateUUID().slice(0, 6)}`, done: false })),
  };
}

export function buildGroupTextReport(group: TravelGroupWorkspace): string {
  const balances = computeGroupSettlements(group.members, group.expenses, group.settlements || []);
  const transfers = computeMinimumTransfers(balances, group.members);
  const kitty = computeKittyStats(group.kittyTransactions || []);
  const totalSpent = group.expenses
    .filter((e) => !e.isRefund)
    .reduce((sum, e) => sum + (e.amount + (e.gstAmount || 0) + (e.tipAmount || 0)) * (e.fxRateToInr || 1), 0);

  const lines = [
    `NIKDHARA GROUP TRIP REPORT`,
    `========================================`,
    `Group: ${group.name} (${group.status || 'Active'})`,
    `Destinations: ${group.destinations}`,
    `Dates: ${group.startDate || 'TBD'} to ${group.endDate || 'TBD'}`,
    `Members (${group.members.length}): ${group.members.map((m) => `${m.name} (${m.role})`).join(', ')}`,
    ``,
    `FINANCIAL SUMMARY`,
    `Total Group Spending: ₹${totalSpent.toLocaleString('en-IN')}`,
    `Group Kitty Pool: Contributions ₹${kitty.totalContributions.toLocaleString('en-IN')} | Spent ₹${kitty.totalSpent.toLocaleString('en-IN')} | Remaining ₹${kitty.remainingPool.toLocaleString('en-IN')}`,
    ``,
    `MEMBER NET BALANCES`,
    ...balances.map((b) => `- ${b.name}: ${b.netBalance >= 0 ? `+₹${b.netBalance}` : `-₹${Math.abs(b.netBalance)}`}`),
    ``,
    `SUGGESTED MINIMUM SETTLEMENT TRANSFERS`,
    ...(transfers.length > 0
      ? transfers.map((tr) => `- ${tr.fromName} -> ${tr.toName}: ₹${tr.amount.toLocaleString('en-IN')}`)
      : ['- All balances settled!']),
    ``,
    `EXPENSE LEDGER (${group.expenses.length} entries)`,
    ...group.expenses.map((e) => `- ${e.title}: ₹${e.amount} (${e.category || 'General'}, ${e.splitMode || 'equal'})`),
  ];

  return lines.join('\n');
}
