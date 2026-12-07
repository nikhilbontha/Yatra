'use client';

import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  IndianRupee,
  Plus,
  Receipt,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Wallet,
} from 'lucide-react';
import {
  buildUpiPaymentUri,
  computeGroupSettlements,
  computeKittyStats,
  computeMinimumTransfers,
  GroupExpense,
  KittyTransaction,
  SettlementRecord,
  SplitMode,
  TravelGroupWorkspace,
} from '@/lib/group-trips-engine';
import { generateUUID } from '@/lib/uuid';

interface GroupsExpenseModulesProps {
  group: TravelGroupWorkspace;
  currentUserName: string;
  onUpdateGroup: (updater: (g: TravelGroupWorkspace) => TravelGroupWorkspace) => void;
}

const CURRENCY_FX: Record<string, number> = {
  INR: 1,
  USD: 84,
  EUR: 91,
  AED: 22.8,
  SGD: 63,
  THB: 2.45,
};

export const GroupsExpenseModules: React.FC<GroupsExpenseModulesProps> = ({
  group,
  currentUserName,
  onUpdateGroup,
}) => {
  const [title, setTitle] = useState('');
  const [amountStr, setAmountStr] = useState('');
  const [category, setCategory] = useState('Food');
  const [paidById, setPaidById] = useState(group.members[0]?.id || 'm1');
  const [splitMode, setSplitMode] = useState<SplitMode>('equal');
  const [selectedIds, setSelectedIds] = useState<string[]>(() => group.members.map((m) => m.id));
  const [splitValues, setSplitValues] = useState<Record<string, string>>({});
  const [gstStr, setGstStr] = useState('');
  const [tipStr, setTipStr] = useState('');
  const [currency, setCurrency] = useState('INR');
  const [isRefund, setIsRefund] = useState(false);

  // Multiple payers toggle
  const [useMultiPayer, setUseMultiPayer] = useState(false);
  const [payerAmounts, setPayerAmounts] = useState<Record<string, string>>({});

  // Kitty form
  const [kittyType, setKittyType] = useState<'contribution' | 'withdrawal'>('contribution');
  const [kittyMemberId, setKittyMemberId] = useState(group.members[0]?.id || 'm1');
  const [kittyAmount, setKittyAmount] = useState('');
  const [kittyNote, setKittyNote] = useState('');

  // Active sub-section inside Expenses
  const [subView, setSubView] = useState<'expenses' | 'kitty' | 'analytics'>('expenses');

  const settlements = group.settlements || [];
  const balances = useMemo(
    () => computeGroupSettlements(group.members, group.expenses, settlements),
    [group.members, group.expenses, settlements]
  );
  const minTransfers = useMemo(
    () => computeMinimumTransfers(balances, group.members),
    [balances, group.members]
  );
  const kittyStats = useMemo(
    () => computeKittyStats(group.kittyTransactions || []),
    [group.kittyTransactions]
  );

  const totalSpentInr = useMemo(() => {
    return group.expenses.reduce((sum, e) => {
      const fx = e.fxRateToInr || 1;
      const amt = (e.amount + (e.gstAmount || 0) + (e.tipAmount || 0)) * fx;
      return sum + (e.isRefund ? -amt : amt);
    }, 0);
  }, [group.expenses]);

  const categoryTotals = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of group.expenses) {
      const cat = e.category || 'General';
      const amt = (e.amount + (e.gstAmount || 0) + (e.tipAmount || 0)) * (e.fxRateToInr || 1);
      map.set(cat, (map.get(cat) || 0) + (e.isRefund ? -amt : amt));
    }
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [group.expenses]);

  const toggleParticipant = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleAddExpense = (e: React.FormEvent) => {
    e.preventDefault();
    const baseAmount = parseFloat(amountStr);
    if (!title.trim() || Number.isNaN(baseAmount) || baseAmount <= 0 || selectedIds.length === 0) return;

    const payers = useMultiPayer
      ? group.members
          .map((m) => ({ memberId: m.id, amount: parseFloat(payerAmounts[m.id] || '0') || 0 }))
          .filter((p) => p.amount > 0)
      : undefined;

    const splitDetails =
      splitMode === 'equal'
        ? undefined
        : selectedIds.map((id) => {
            const val = parseFloat(splitValues[id] || '0') || 0;
            if (splitMode === 'percentage') return { memberId: id, percentage: val };
            if (splitMode === 'shares') return { memberId: id, shares: val || 1 };
            return { memberId: id, amount: val };
          });

    const newExp: GroupExpense = {
      id: `exp-${generateUUID().slice(0, 8)}`,
      title: title.trim(),
      amount: baseAmount,
      paidById,
      splitMemberIds: selectedIds,
      splitMode,
      splitDetails,
      payers: payers && payers.length > 0 ? payers : undefined,
      category,
      currency,
      fxRateToInr: CURRENCY_FX[currency] || 1,
      gstAmount: parseFloat(gstStr) || 0,
      tipAmount: parseFloat(tipStr) || 0,
      isRefund,
      settled: false,
      createdAt: new Date().toISOString(),
      createdBy: currentUserName,
    };

    onUpdateGroup((g) => ({
      ...g,
      expenses: [newExp, ...g.expenses],
    }));

    setTitle('');
    setAmountStr('');
    setGstStr('');
    setTipStr('');
    setIsRefund(false);
    setSplitValues({});
    setPayerAmounts({});
  };

  const handleReverseExpense = (exp: GroupExpense) => {
    const reversal: GroupExpense = {
      id: `rev-${generateUUID().slice(0, 8)}`,
      title: `Reversal: ${exp.title}`,
      amount: exp.amount,
      paidById: exp.paidById,
      splitMemberIds: exp.splitMemberIds,
      splitMode: exp.splitMode,
      splitDetails: exp.splitDetails,
      payers: exp.payers,
      category: exp.category,
      currency: exp.currency,
      fxRateToInr: exp.fxRateToInr,
      gstAmount: exp.gstAmount,
      tipAmount: exp.tipAmount,
      isRefund: !exp.isRefund,
      settled: false,
      createdAt: new Date().toISOString(),
      createdBy: currentUserName,
    };
    onUpdateGroup((g) => ({ ...g, expenses: [reversal, ...g.expenses] }));
  };

  const handleConfirmSettlement = (fromId: string, toId: string, amount: number, method: SettlementRecord['method']) => {
    const rec: SettlementRecord = {
      id: `stl-${generateUUID().slice(0, 8)}`,
      fromId,
      toId,
      amount,
      method,
      status: 'confirmed',
      note: 'Confirmed by member',
      createdAt: new Date().toISOString(),
    };
    onUpdateGroup((g) => ({
      ...g,
      settlements: [rec, ...(g.settlements || [])],
    }));
  };

  const handleAddKittyTx = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = parseFloat(kittyAmount);
    if (Number.isNaN(amt) || amt <= 0) return;
    const tx: KittyTransaction = {
      id: `ktx-${generateUUID().slice(0, 8)}`,
      type: kittyType,
      memberId: kittyMemberId,
      amount: amt,
      note: kittyNote.trim() || (kittyType === 'contribution' ? 'Pool contribution' : 'Pool expense'),
      createdAt: new Date().toISOString(),
    };
    onUpdateGroup((g) => ({
      ...g,
      kittyTransactions: [tx, ...(g.kittyTransactions || [])],
    }));
    setKittyAmount('');
    setKittyNote('');
  };

  const perPersonAvg = group.members.length > 0 ? totalSpentInr / group.members.length : 0;
  const budgetCap = group.totalBudget || 40000;
  const budgetPct = Math.min(100, Math.round((totalSpentInr / Math.max(1, budgetCap)) * 100));

  return (
    <div className="space-y-5">
      {/* Sub-navigation inside Expenses */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-white rounded-2xl border border-[#E5DEC9] p-3">
        <div className="flex flex-wrap gap-2">
          {(
            [
              { id: 'expenses', label: 'Shared Expense Split & Ledger' },
              { id: 'kitty', label: 'Group Kitty / Pool Wallet' },
              { id: 'analytics', label: 'Budget & Analytics' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubView(t.id)}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                subView === t.id ? 'bg-[#0B3528] text-white' : 'bg-[#FAF6ED] text-[#0B3528] hover:bg-[#EFE7D4]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <span className="text-xs text-[#5B6D65]">
          Total Spent: <strong className="text-[#0B3528]">₹{Math.round(totalSpentInr).toLocaleString('en-IN')}</strong>
        </span>
      </div>

      {subView === 'expenses' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* Left: Add Expense Form */}
          <form
            onSubmit={handleAddExpense}
            className="bg-white rounded-2xl border border-[#E5DEC9] p-4 shadow-sm space-y-3 h-fit"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-sm text-[#0B3528] flex items-center gap-1.5">
                <Receipt className="w-4 h-4 text-[#0F5B44]" />
                Add Group Expense
              </h3>
              <label className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-800">
                <input type="checkbox" checked={isRefund} onChange={(e) => setIsRefund(e.target.checked)} />
                Refund / Reversal
              </label>
            </div>

            <input
              type="text"
              required
              placeholder="Expense title (e.g. Madurai Hotel, Fuel, Dinner)"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full rounded-xl border border-[#D8CEB8] bg-[#FAF6ED] px-3 py-2 text-xs"
            />

            <div className="grid grid-cols-3 gap-2">
              <input
                type="number"
                required
                min="1"
                step="0.01"
                placeholder="Amount"
                value={amountStr}
                onChange={(e) => setAmountStr(e.target.value)}
                className="col-span-2 rounded-xl border border-[#D8CEB8] bg-[#FAF6ED] px-3 py-2 text-xs"
              />
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
                className="rounded-xl border border-[#D8CEB8] bg-[#FAF6ED] px-2 py-2 text-xs font-semibold"
              >
                {Object.keys(CURRENCY_FX).map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                min="0"
                placeholder="GST / Tax (optional)"
                value={gstStr}
                onChange={(e) => setGstStr(e.target.value)}
                className="rounded-xl border border-[#D8CEB8] bg-[#FAF6ED] px-3 py-1.5 text-xs"
              />
              <input
                type="number"
                min="0"
                placeholder="Tip (optional)"
                value={tipStr}
                onChange={(e) => setTipStr(e.target.value)}
                className="rounded-xl border border-[#D8CEB8] bg-[#FAF6ED] px-3 py-1.5 text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="rounded-xl border border-[#D8CEB8] bg-[#FAF6ED] px-2.5 py-2 text-xs"
              >
                {['Stay', 'Transport', 'Food', 'Tickets & Darshan', 'Shopping', 'Misc'].map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <select
                value={splitMode}
                onChange={(e) => setSplitMode(e.target.value as SplitMode)}
                className="rounded-xl border border-[#D8CEB8] bg-[#FAF6ED] px-2.5 py-2 text-xs font-semibold"
              >
                <option value="equal">Equal Split</option>
                <option value="exact">Exact Amounts</option>
                <option value="percentage">Percentage (%)</option>
                <option value="shares">Share-Based</option>
                <option value="itemized">Itemized Split</option>
              </select>
            </div>

            {/* Payer(s) */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold">Paid By</span>
                <button
                  type="button"
                  onClick={() => setUseMultiPayer(!useMultiPayer)}
                  className="text-[11px] text-[#0F5B44] font-semibold hover:underline"
                >
                  {useMultiPayer ? 'Single Payer' : '+ Multiple Payers'}
                </button>
              </div>
              {!useMultiPayer ? (
                <select
                  value={paidById}
                  onChange={(e) => setPaidById(e.target.value)}
                  className="w-full rounded-xl border border-[#D8CEB8] bg-[#FAF6ED] px-3 py-2 text-xs"
                >
                  {group.members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              ) : (
                <div className="space-y-1 bg-[#FAF6ED] p-2 rounded-xl border border-[#EFE8D6]">
                  {group.members.map((m) => (
                    <div key={m.id} className="flex items-center justify-between gap-2 text-xs">
                      <span>{m.name}</span>
                      <input
                        type="number"
                        min="0"
                        placeholder="₹0"
                        value={payerAmounts[m.id] || ''}
                        onChange={(e) => setPayerAmounts((p) => ({ ...p, [m.id]: e.target.value }))}
                        className="w-24 rounded-lg border border-[#D8CEB8] bg-white px-2 py-1 text-xs"
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Split Among */}
            <div className="space-y-1.5">
              <span className="text-xs font-semibold">Split Among ({selectedIds.length})</span>
              <div className="space-y-1 max-h-44 overflow-y-auto bg-[#FAF6ED] p-2 rounded-xl border border-[#EFE8D6]">
                {group.members.map((m) => {
                  const checked = selectedIds.includes(m.id);
                  return (
                    <div key={m.id} className="flex items-center justify-between gap-2 text-xs">
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input type="checkbox" checked={checked} onChange={() => toggleParticipant(m.id)} />
                        <span>{m.name}</span>
                      </label>
                      {checked && splitMode !== 'equal' && (
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          placeholder={splitMode === 'percentage' ? '%' : splitMode === 'shares' ? 'shares' : '₹'}
                          value={splitValues[m.id] || ''}
                          onChange={(e) => setSplitValues((p) => ({ ...p, [m.id]: e.target.value }))}
                          className="w-20 rounded-lg border border-[#D8CEB8] bg-white px-2 py-1 text-xs"
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-[#0B3528] hover:bg-[#0F5B44] text-white text-xs font-semibold"
            >
              <Plus className="w-4 h-4" />
              Save Expense Entry
            </button>
          </form>

          {/* Right 2 Cols: Settlements + Ledger */}
          <div className="lg:col-span-2 space-y-5">
            {/* Minimum Practical Transfers + UPI Handoff */}
            <div className="bg-white rounded-2xl border border-[#E5DEC9] p-4 shadow-sm space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-bold text-sm text-[#0B3528] flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4 text-[#D4AF37]" />
                    Simplified Settlements (Minimum Transfers)
                  </h3>
                  <p className="text-[11px] text-[#5B6D65]">
                    External UPI app handoff — NIKDHARA never claims payment succeeded until you confirm.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {balances.map((b) => (
                  <div key={b.memberId} className="rounded-xl bg-[#FAF6ED] border border-[#EFE8D6] p-2.5 text-xs">
                    <div className="font-semibold truncate">{b.name}</div>
                    <div
                      className={`font-bold mt-0.5 ${
                        b.netBalance > 0 ? 'text-emerald-700' : b.netBalance < 0 ? 'text-red-700' : 'text-[#5B6D65]'
                      }`}
                    >
                      {b.netBalance >= 0
                        ? `+₹${b.netBalance.toLocaleString('en-IN')}`
                        : `-₹${Math.abs(b.netBalance).toLocaleString('en-IN')}`}
                    </div>
                  </div>
                ))}
              </div>

              {minTransfers.length === 0 ? (
                <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-900 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                  All group balances are currently settled!
                </div>
              ) : (
                <div className="space-y-2">
                  {minTransfers.map((tr) => {
                    const upiHref = buildUpiPaymentUri({
                      upiId: tr.upiId,
                      payeeName: tr.toName,
                      amount: tr.amount,
                      note: `${group.name} settlement`,
                    });
                    return (
                      <div
                        key={`${tr.fromId}-${tr.toId}`}
                        className="rounded-xl border border-[#E5DEC9] bg-[#FAF6ED] p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs"
                      >
                        <div className="flex items-center gap-1.5 font-semibold">
                          <span>{tr.fromName}</span>
                          <ArrowRight className="w-3.5 h-3.5 text-[#0F5B44]" />
                          <span>{tr.toName}</span>
                          <span className="ml-1 px-2 py-0.5 rounded-full bg-white border border-[#D8CEB8] font-bold">
                            ₹{tr.amount.toLocaleString('en-IN')}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <a
                            href={upiHref}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#0F5B44] text-white font-semibold hover:bg-[#0B3528]"
                          >
                            <ExternalLink className="w-3 h-3" />
                            Pay via UPI App
                          </a>
                          <button
                            type="button"
                            onClick={() => handleConfirmSettlement(tr.fromId, tr.toId, tr.amount, 'UPI Handoff')}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-emerald-600 text-emerald-800 bg-emerald-50 font-semibold hover:bg-emerald-100"
                          >
                            <CheckCircle2 className="w-3 h-3" />
                            Mark Confirmed
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Immutable Audit Ledger */}
            <div className="bg-white rounded-2xl border border-[#E5DEC9] p-4 shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-sm text-[#0B3528]">Immutable Expense Ledger ({group.expenses.length})</h3>
                <span className="text-[11px] text-[#5B6D65]">Use Reversal to preserve full audit trail</span>
              </div>
              <div className="space-y-2 max-h-96 overflow-y-auto">
                {group.expenses.map((exp) => {
                  const payerName = group.members.find((m) => m.id === exp.paidById)?.name || 'Member';
                  const total = (exp.amount + (exp.gstAmount || 0) + (exp.tipAmount || 0)) * (exp.fxRateToInr || 1);
                  return (
                    <div
                      key={exp.id}
                      className="rounded-xl border border-[#EFE8D6] bg-[#FAF6ED] p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-[#0B3528]">{exp.title}</span>
                          <span className="px-2 py-0.5 rounded-full bg-white border border-[#E5DEC9] text-[10px]">
                            {exp.category || 'General'} · {exp.splitMode || 'equal'}
                          </span>
                          {exp.isRefund && (
                            <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[10px] font-semibold">
                              Refund/Reversal
                            </span>
                          )}
                        </div>
                        <p className="text-[#5B6D65] mt-0.5">
                          Paid by {exp.payers && exp.payers.length > 1 ? `${exp.payers.length} payers` : payerName} · Split among{' '}
                          {exp.splitMemberIds.length} member(s)
                          {exp.currency && exp.currency !== 'INR' ? ` (${exp.currency} ${exp.amount})` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="font-bold text-sm">
                          {exp.isRefund ? '-' : ''}₹{Math.round(total).toLocaleString('en-IN')}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleReverseExpense(exp)}
                          title="Create reversal entry"
                          className="p-1.5 rounded-lg border border-[#D8CEB8] bg-white hover:bg-amber-50 text-[#5B6D65]"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {subView === 'kitty' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="lg:col-span-2 bg-white rounded-2xl border border-[#E5DEC9] p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-bold text-base flex items-center gap-2">
                  <Wallet className="w-5 h-5 text-[#0F5B44]" />
                  Group Kitty / Shared Pool Ledger
                </h3>
                <p className="text-xs text-[#5B6D65]">
                  This is a tracking ledger, not a real bank or stored-value wallet.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="rounded-xl bg-[#FAF6ED] border border-[#E5DEC9] p-3">
                <div className="text-xs text-[#5B6D65]">Total Contributions</div>
                <div className="text-xl font-bold text-[#0B3528]">
                  ₹{kittyStats.totalContributions.toLocaleString('en-IN')}
                </div>
                <div className="text-[11px] text-[#5B6D65]">{kittyStats.contributorCount} contributors</div>
              </div>
              <div className="rounded-xl bg-[#FAF6ED] border border-[#E5DEC9] p-3">
                <div className="text-xs text-[#5B6D65]">Spent from Pool</div>
                <div className="text-xl font-bold text-amber-800">
                  ₹{kittyStats.totalSpent.toLocaleString('en-IN')}
                </div>
                <div className="text-[11px] text-[#5B6D65]">{kittyStats.transactionCount} transactions</div>
              </div>
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3">
                <div className="text-xs text-emerald-900">Remaining Pool</div>
                <div className="text-xl font-bold text-emerald-800">
                  ₹{kittyStats.remainingPool.toLocaleString('en-IN')}
                </div>
                <div className="text-[11px] text-emerald-800">Tracked balance</div>
              </div>
            </div>

            <div className="space-y-2 max-h-72 overflow-y-auto">
              {(group.kittyTransactions || []).map((tx) => {
                const name = group.members.find((m) => m.id === tx.memberId)?.name || 'Member';
                return (
                  <div
                    key={tx.id}
                    className="rounded-xl bg-[#FAF6ED] border border-[#EFE8D6] px-3 py-2 flex items-center justify-between text-xs"
                  >
                    <div>
                      <span className="font-bold">{name}</span> · {tx.note}
                    </div>
                    <span className={`font-bold ${tx.type === 'contribution' ? 'text-emerald-700' : 'text-red-700'}`}>
                      {tx.type === 'contribution' ? '+' : '-'}₹{tx.amount.toLocaleString('en-IN')}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <form
            onSubmit={handleAddKittyTx}
            className="bg-white rounded-2xl border border-[#E5DEC9] p-4 shadow-sm space-y-3 h-fit"
          >
            <h4 className="font-bold text-sm">Record Kitty Entry</h4>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setKittyType('contribution')}
                className={`py-2 rounded-xl text-xs font-semibold ${
                  kittyType === 'contribution' ? 'bg-[#0F5B44] text-white' : 'bg-[#FAF6ED]'
                }`}
              >
                + Contribution
              </button>
              <button
                type="button"
                onClick={() => setKittyType('withdrawal')}
                className={`py-2 rounded-xl text-xs font-semibold ${
                  kittyType === 'withdrawal' ? 'bg-amber-700 text-white' : 'bg-[#FAF6ED]'
                }`}
              >
                - Withdrawal
              </button>
            </div>
            <select
              value={kittyMemberId}
              onChange={(e) => setKittyMemberId(e.target.value)}
              className="w-full rounded-xl border border-[#D8CEB8] bg-[#FAF6ED] px-3 py-2 text-xs"
            >
              {group.members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
            <input
              type="number"
              required
              min="1"
              placeholder="Amount (₹)"
              value={kittyAmount}
              onChange={(e) => setKittyAmount(e.target.value)}
              className="w-full rounded-xl border border-[#D8CEB8] bg-[#FAF6ED] px-3 py-2 text-xs"
            />
            <input
              type="text"
              placeholder="Note (e.g. Water & prasad pool)"
              value={kittyNote}
              onChange={(e) => setKittyNote(e.target.value)}
              className="w-full rounded-xl border border-[#D8CEB8] bg-[#FAF6ED] px-3 py-2 text-xs"
            />
            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-[#0B3528] text-white text-xs font-semibold"
            >
              Save Kitty Entry
            </button>
          </form>
        </div>
      )}

      {subView === 'analytics' && (
        <div className="bg-white rounded-2xl border border-[#E5DEC9] p-5 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-bold text-base flex items-center gap-2">
              <IndianRupee className="w-5 h-5 text-[#0F5B44]" />
              Group Budget & Category Analytics
            </h3>
            {budgetPct >= 85 && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-100 text-amber-900 text-xs font-semibold">
                <ShieldAlert className="w-3.5 h-3.5" />
                {budgetPct}% of Group Budget Used
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="rounded-xl bg-[#FAF6ED] p-3 border border-[#E5DEC9]">
              <div className="text-xs text-[#5B6D65]">Group Budget Cap</div>
              <div className="text-xl font-bold">₹{budgetCap.toLocaleString('en-IN')}</div>
            </div>
            <div className="rounded-xl bg-[#FAF6ED] p-3 border border-[#E5DEC9]">
              <div className="text-xs text-[#5B6D65]">Average Per Person</div>
              <div className="text-xl font-bold">₹{Math.round(perPersonAvg).toLocaleString('en-IN')}</div>
              <div className="text-[11px] text-[#5B6D65]">
                Limit: ₹{(group.perPersonLimit || 10000).toLocaleString('en-IN')}
              </div>
            </div>
            <div className="rounded-xl bg-[#FAF6ED] p-3 border border-[#E5DEC9]">
              <div className="text-xs text-[#5B6D65]">Daily Burn Rate</div>
              <div className="text-xl font-bold">
                ₹{Math.round(totalSpentInr / Math.max(1, group.itinerary?.length || 1)).toLocaleString('en-IN')} / day
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex justify-between text-xs font-semibold">
              <span>Budget Utilization</span>
              <span>{budgetPct}%</span>
            </div>
            <div className="h-3 rounded-full bg-[#EFE8D6] overflow-hidden">
              <div
                className={`h-full rounded-full ${budgetPct > 95 ? 'bg-red-600' : 'bg-[#0F5B44]'}`}
                style={{ width: `${budgetPct}%` }}
              />
            </div>
          </div>

          <div className="space-y-2">
            <h4 className="font-bold text-sm">Spending by Category</h4>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {categoryTotals.map(([cat, amt]) => (
                <div key={cat} className="rounded-xl bg-[#FAF6ED] border border-[#EFE8D6] p-3 text-xs">
                  <div className="text-[#5B6D65]">{cat}</div>
                  <div className="font-bold text-sm mt-0.5">₹{Math.round(amt).toLocaleString('en-IN')}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
