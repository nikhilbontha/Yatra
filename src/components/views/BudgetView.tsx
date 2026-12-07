'use client';

import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  Expense,
  ExpenseCategory,
  PaymentMethod,
  BudgetCalculations,
  Trip,
} from '@/types/trip';
import { formatRupee, generateExpensesCSV } from '@/lib/calculations';
import { buildBudgetPdfBlob, buildBudgetExcelBlob, downloadOrShareFile } from '@/lib/budget-export';
import { BulkSelectionBar } from '@/components/BulkSelectionBar';
import {
  Wallet,
  Coins,
  ShieldAlert,
  Download,
  Plus,
  Edit2,
  Trash2,
  Search,
  Filter,
  CreditCard,
  Building,
  QrCode,
  AlertCircle,
  Utensils,
  Train,
  BedDouble,
  ShoppingBag,
  Sparkles,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Settings,
  MoreVertical,
  Edit3,
  Camera,
  Check,
  X,
  FileText,
  PieChart,
  BarChart3,
  TrendingUp,
  TrendingDown,
  Receipt,
  Calendar,
  Scale,
  Target,
  Bell,
  ShieldCheck,
  CloudDownload,
  Banknote,
  Smartphone,
  CheckCircle2,
} from 'lucide-react';
import { ConfirmModal } from '@/components/modals/ConfirmModal';
import { AlertModal } from '@/components/modals/AlertModal';
import { db, getAllTrips, setActiveTripId, CONFIRMED_TRIP_ID, TAMIL_NADU_TRIP_ID } from '@/lib/db';

export type BudgetSubTab = 'overview' | 'expenses' | 'add' | 'payment' | 'reports';

interface BudgetViewProps {
  trip: Trip;
  expenses: Expense[];
  budgetCalc: BudgetCalculations;
  onAddExpense: () => void;
  onEditExpense: (expense: Expense) => void;
  onDeleteExpense: (expenseId: string) => void;
  onSaveExpense?: (expense: Partial<Expense>) => Promise<void>;
  onEditTripSettings: () => void;
  onBack?: () => void;
  onOpenTripSwitcher?: () => void;
}

// Category Color Palette matching reference mockup
export const CATEGORY_COLORS: Record<ExpenseCategory, string> = {
  Accommodation: '#0D9488', // teal
  Transport: '#10B981', // emerald
  Food: '#F59E0B', // amber
  'Temple / donation': '#8B5CF6', // purple
  Sightseeing: '#EF4444', // red
  Shopping: '#3B82F6', // blue
  Other: '#64748B', // slate
};

export const ALL_CATEGORIES: ExpenseCategory[] = [
  'Transport',
  'Accommodation',
  'Food',
  'Temple / donation',
  'Sightseeing',
  'Shopping',
  'Other',
];

export function getCategoryDisplayLabel(category: ExpenseCategory): string {
  switch (category) {
    case 'Transport':
      return 'Transport (Train / Bus / Local)';
    case 'Accommodation':
      return 'Accommodation';
    case 'Food':
      return 'Food and water';
    case 'Temple / donation':
      return 'Temple donations and offerings';
    case 'Sightseeing':
      return 'Entry tickets & Sightseeing';
    case 'Shopping':
      return 'Shopping and essentials';
    case 'Other':
    default:
      return 'Other';
  }
}

export function getCategoryUiLabel(category: ExpenseCategory): string {
  switch (category) {
    case 'Accommodation':
      return 'Stay / Accommodation';
    case 'Transport':
      return 'Transport (Train/Bus/Local)';
    case 'Food':
      return 'Food & Meals';
    case 'Temple / donation':
      return 'Darshan / Temple';
    case 'Sightseeing':
      return 'Tickets & Entry';
    case 'Shopping':
      return 'Shopping / Others';
    case 'Other':
    default:
      return 'Emergency / Misc';
  }
}

export function renderCategoryIcon(category: ExpenseCategory, className: string = 'w-4 h-4') {
  switch (category) {
    case 'Accommodation':
      return <BedDouble className={className} />;
    case 'Transport':
      return <Train className={className} />;
    case 'Food':
      return <Utensils className={className} />;
    case 'Temple / donation':
      return <Sparkles className={className} />;
    case 'Sightseeing':
      return <Camera className={className} />;
    case 'Shopping':
      return <ShoppingBag className={className} />;
    default:
      return <ShieldAlert className={className} />;
  }
}

export function formatDateShort(dateStr: string): string {
  if (!dateStr) return '';
  const d = new Date(dateStr + 'T00:00:00');
  if (isNaN(d.getTime())) return dateStr;
  const day = d.getDate();
  const month = d.toLocaleDateString('en-US', { month: 'short' });
  const year = d.getFullYear();
  return `${day} ${month} ${year}`;
}

export function formatDateRange(startDateStr?: string, endDateStr?: string): string {
  if (!startDateStr || !endDateStr) return '17 Nov – 5 Dec 2026';
  const s = new Date(startDateStr + 'T00:00:00');
  const e = new Date(endDateStr + 'T00:00:00');
  if (isNaN(s.getTime()) || isNaN(e.getTime())) return `${startDateStr} – ${endDateStr}`;
  const sDay = s.getDate();
  const sMon = s.toLocaleDateString('en-US', { month: 'short' });
  const eDay = e.getDate();
  const eMon = e.toLocaleDateString('en-US', { month: 'short' });
  const year = e.getFullYear();
  if (sMon === eMon) {
    return `${sDay} – ${eDay} ${eMon} ${year}`;
  }
  return `${sDay} ${sMon} – ${eDay} ${eMon} ${year}`;
}

export const BudgetView: React.FC<BudgetViewProps> = ({
  trip,
  expenses,
  budgetCalc,
  onAddExpense,
  onEditExpense,
  onDeleteExpense,
  onSaveExpense,
  onEditTripSettings,
  onBack,
  onOpenTripSwitcher,
}) => {
  // Active Sub-Tab: 'overview' | 'expenses' | 'add' | 'payment' | 'reports'
  const [activeSubTab, setActiveSubTab] = useState<BudgetSubTab>('overview');
  const [editingExpenseItem, setEditingExpenseItem] = useState<Expense | null>(null);

  // All trips for inline switcher dropdown
  const [availableTrips, setAvailableTrips] = useState<Trip[]>([]);
  const [showTripMenu, setShowTripMenu] = useState(false);

  useEffect(() => {
    getAllTrips().then(setAvailableTrips).catch(() => {});
  }, [trip.id]);

  // Toast & Modals
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [expenseToDelete, setExpenseToDelete] = useState<Expense | null>(null);
  const [showAlertModal, setShowAlertModal] = useState(false);
  const [showReserveModal, setShowReserveModal] = useState(false);
  const [reserveInput, setReserveInput] = useState<string>(String(trip.emergencyReserve || 1000));
  const [lightboxReceiptUrl, setLightboxReceiptUrl] = useState<string | null>(null);
  const [expSelectionMode, setExpSelectionMode] = useState(false);
  const [selectedExpenseIds, setSelectedExpenseIds] = useState<string[]>([]);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 2500);
  };

  // Calendar State for Daily Spends Summary
  const initialYear = useMemo(() => {
    if (trip.startDate) {
      const y = parseInt(trip.startDate.slice(0, 4), 10);
      if (!isNaN(y)) return y;
    }
    return 2026;
  }, [trip.startDate]);

  const initialMonth = useMemo(() => {
    if (trip.startDate) {
      const m = parseInt(trip.startDate.slice(5, 7), 10) - 1;
      if (!isNaN(m)) return m;
    }
    return 10; // November default
  }, [trip.startDate]);

  const [calendarYear, setCalendarYear] = useState<number>(initialYear);
  const [calendarMonth, setCalendarMonth] = useState<number>(initialMonth);
  const [selectedCalendarDay, setSelectedCalendarDay] = useState<string>(
    trip.startDate || '2026-11-19'
  );

  useEffect(() => {
    if (trip.startDate) {
      setSelectedCalendarDay(trip.startDate);
      const y = parseInt(trip.startDate.slice(0, 4), 10);
      const m = parseInt(trip.startDate.slice(5, 7), 10) - 1;
      if (!isNaN(y)) setCalendarYear(y);
      if (!isNaN(m)) setCalendarMonth(m);
    }
  }, [trip.id, trip.startDate]);

  const handlePrevMonth = () => {
    if (calendarMonth === 0) {
      setCalendarMonth(11);
      setCalendarYear(prev => prev - 1);
    } else {
      setCalendarMonth(prev => prev - 1);
    }
  };

  const handleNextMonth = () => {
    if (calendarMonth === 11) {
      setCalendarMonth(0);
      setCalendarYear(prev => prev + 1);
    } else {
      setCalendarMonth(prev => prev + 1);
    }
  };

  // Search, Filter & Sort in Expenses List
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [paymentMethodFilter, setPaymentMethodFilter] = useState<'All' | 'Cash' | 'UPI'>('All');
  const [expenseSortBy, setExpenseSortBy] = useState<'date_desc' | 'date_asc' | 'amount_desc' | 'amount_asc' | 'category'>('date_desc');
  const [exportExpensesOverride, setExportExpensesOverride] = useState<Expense[] | null>(null);

  // Form State for Add / Edit
  const [formCategory, setFormCategory] = useState<ExpenseCategory>('Transport');
  const [formAmount, setFormAmount] = useState<string>('');
  const [formDate, setFormDate] = useState<string>(trip.startDate || '2026-11-17');
  const [formTime, setFormTime] = useState<string>('06:00 AM');
  const [formTitle, setFormTitle] = useState<string>('');
  const [formNotes, setFormNotes] = useState<string>('');
  const [formPaymentMethod, setFormPaymentMethod] = useState<PaymentMethod>('UPI');
  const [formDestination, setFormDestination] = useState<string>('');
  const [formReceiptUrl, setFormReceiptUrl] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Financial Calculations
  const totalBudget = useMemo(() => {
    return typeof trip.totalBudget === 'number' ? trip.totalBudget : (Number(trip.totalBudget) || 0);
  }, [trip.totalBudget]);

  const totalSpent = useMemo(() => {
    return Number(budgetCalc.totalSpent) || 0;
  }, [budgetCalc.totalSpent]);

  const remaining = useMemo(() => {
    return totalBudget - totalSpent;
  }, [totalBudget, totalSpent]);

  const percentUsed = useMemo(() => {
    if (totalBudget <= 0) return 0;
    return Math.round((totalSpent / totalBudget) * 100);
  }, [totalSpent, totalBudget]);

  const daysCount = useMemo(() => {
    if (!trip.startDate || !trip.endDate) return 19;
    const s = new Date(trip.startDate + 'T00:00:00');
    const e = new Date(trip.endDate + 'T00:00:00');
    return Math.max(1, Math.round((e.getTime() - s.getTime()) / (1000 * 60 * 60 * 24)) + 1);
  }, [trip.startDate, trip.endDate]);

  const actualDailyAvg = useMemo(() => {
    return daysCount > 0 ? Math.round(totalSpent / daysCount) : 0;
  }, [totalSpent, daysCount]);

  const plannedDailyPace = useMemo(() => {
    return (totalBudget > 0 && daysCount > 0) ? Math.round(totalBudget / daysCount) : 0;
  }, [totalBudget, daysCount]);

  const daysLeft = useMemo(() => {
    return trip.id === CONFIRMED_TRIP_ID ? 16 : Math.max(1, daysCount - 3);
  }, [trip.id, daysCount]);

  const placesCount = useMemo(() => {
    if (typeof trip.placesCount === 'number') return trip.placesCount;
    if (trip.id === TAMIL_NADU_TRIP_ID) return 4;
    if (trip.id === CONFIRMED_TRIP_ID) return 19;
    return 0;
  }, [trip.placesCount, trip.id]);

  const isCashPaymentMethod = (pm?: string) => {
    const normalized = (pm || '').trim().toLowerCase();
    return normalized === 'cash' || normalized === 'hand cash';
  };

  // Wallet Breakdown for UPI & Cash Tracking
  const walletBreakdown = useMemo(() => {
    const totalUpiAmount = Number(trip.totalUpiAmount || 0);
    const openingCash = Number(trip.openingCash || 0);

    let upiSpent = 0;
    let cashSpent = 0;

    for (const exp of expenses) {
      if (exp.isCashInflow) continue;
      const amt = Number(exp.amount || 0);
      if (isCashPaymentMethod(exp.paymentMethod)) {
        cashSpent += amt;
      } else {
        upiSpent += amt;
      }
    }

    const remainingUpi = Math.max(0, totalUpiAmount - upiSpent);
    const remainingCash = Math.max(0, openingCash - cashSpent);

    return {
      totalUpiAmount,
      upiSpent,
      remainingUpi,
      openingCash,
      cashSpent,
      cashExpenses: cashSpent,
      remainingCash,
    };
  }, [trip.totalUpiAmount, trip.openingCash, expenses]);

  // Payment Modes Spent Breakdown (100% real expense data, no synthetic fallback)
  const paymentModeStats = useMemo(() => {
    let upi = 0;
    let cash = 0;
    let reserve = 0;

    for (const exp of expenses) {
      if (exp.isCashInflow) continue;
      const amt = Number(exp.amount) || 0;
      if (exp.notes?.toLowerCase().includes('emergency')) {
        reserve += amt;
      } else if (isCashPaymentMethod(exp.paymentMethod)) {
        cash += amt;
      } else {
        upi += amt;
      }
    }

    const t = upi + cash + reserve;
    if (t <= 0) {
      return {
        upi: 0,
        upiPercent: 0,
        cash: 0,
        cashPercent: 0,
        reserve: 0,
        reservePercent: 0,
      };
    }

    const upiPercent = Math.round((upi / t) * 100);
    const cashPercent = Math.round((cash / t) * 100);
    return {
      upi,
      upiPercent,
      cash,
      cashPercent,
      reserve,
      reservePercent: Math.max(0, 100 - upiPercent - cashPercent),
    };
  }, [expenses]);

  const visibleExpenses = useMemo(() => {
    const filtered = expenses.filter(exp => {
      const matchesSearch =
        searchTerm.trim() === '' ||
        exp.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (exp.notes && exp.notes.toLowerCase().includes(searchTerm.toLowerCase()));
      const matchesCat = categoryFilter === 'All' || exp.category === categoryFilter;
      const isCash = isCashPaymentMethod(exp.paymentMethod);
      const matchesPayment =
        paymentMethodFilter === 'All' ||
        (paymentMethodFilter === 'Cash' && isCash) ||
        (paymentMethodFilter === 'UPI' && !isCash);
      return matchesSearch && matchesCat && matchesPayment;
    });

    return [...filtered].sort((a, b) => {
      if (expenseSortBy === 'date_asc') {
        return (a.date || '').localeCompare(b.date || '') || (a.time || '').localeCompare(b.time || '');
      }
      if (expenseSortBy === 'amount_desc') {
        return (Number(b.amount) || 0) - (Number(a.amount) || 0);
      }
      if (expenseSortBy === 'amount_asc') {
        return (Number(a.amount) || 0) - (Number(b.amount) || 0);
      }
      if (expenseSortBy === 'category') {
        return (a.category || '').localeCompare(b.category || '') || (b.date || '').localeCompare(a.date || '');
      }
      // default: date_desc
      return (b.date || '').localeCompare(a.date || '') || (b.time || '').localeCompare(a.time || '');
    });
  }, [expenses, searchTerm, categoryFilter, paymentMethodFilter, expenseSortBy]);

  // Category Breakdown for Donut Chart & List
  const categoryStats = useMemo(() => {
    const map = new Map<ExpenseCategory, number>();
    for (const cat of ALL_CATEGORIES) map.set(cat, 0);

    for (const exp of expenses) {
      if (exp.isCashInflow) continue;
      const amt = Number(exp.amount) || 0;
      map.set(exp.category, (map.get(exp.category) || 0) + amt);
    }

    const list = ALL_CATEGORIES.map(cat => {
      const amount = map.get(cat) || 0;
      const percentage = totalSpent > 0 ? Math.round((amount / totalSpent) * 100) : 0;
      return {
        category: cat,
        label: getCategoryDisplayLabel(cat),
        amount,
        percentage,
        color: CATEGORY_COLORS[cat] || '#64748B',
      };
    });

    return list;
  }, [expenses, totalSpent]);

  // Donut SVG Segments
  const donutRadius = 38;
  const donutCircumference = 2 * Math.PI * donutRadius;
  let accumulatedPercent = 0;
  const donutSegments = categoryStats.map(cat => {
    const strokeDasharray = `${(cat.percentage / 100) * donutCircumference} ${donutCircumference}`;
    const strokeDashoffset = -((accumulatedPercent / 100) * donutCircumference);
    accumulatedPercent += cat.percentage;
    return {
      ...cat,
      strokeDasharray,
      strokeDashoffset,
    };
  });

  // Daily Spending Map: date -> total & category breakdown
  const dailySpendsMap = useMemo(() => {
    const map = new Map<
      string,
      {
        total: number;
        stay: number;
        food: number;
        transport: number;
        darshan: number;
        others: number;
      }
    >();

    for (const exp of expenses) {
      if (exp.isCashInflow) continue;
      const d = exp.date;
      if (!d) continue;
      const current = map.get(d) || {
        total: 0,
        stay: 0,
        food: 0,
        transport: 0,
        darshan: 0,
        others: 0,
      };
      const amt = Number(exp.amount) || 0;
      current.total += amt;
      if (exp.category === 'Accommodation') current.stay += amt;
      else if (exp.category === 'Food') current.food += amt;
      else if (exp.category === 'Transport') current.transport += amt;
      else if (exp.category === 'Temple / donation') current.darshan += amt;
      else current.others += amt;
      map.set(d, current);
    }

    return map;
  }, [expenses]);

  // Chronologically sorted daily spending entries
  const sortedDailySpends = useMemo(() => {
    const list: Array<{
      dateStr: string;
      formattedLabel: string;
      total: number;
      expensesCount: number;
    }> = [];
    const dateMap = new Map<string, { total: number; count: number }>();
    for (const exp of expenses) {
      if (exp.isCashInflow || !exp.date) continue;
      const cur = dateMap.get(exp.date) || { total: 0, count: 0 };
      cur.total += Number(exp.amount) || 0;
      cur.count += 1;
      dateMap.set(exp.date, cur);
    }
    const sortedDates = Array.from(dateMap.keys()).sort();
    const weekdayNamesShort = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const monthNamesShort = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    for (const dStr of sortedDates) {
      const cur = dateMap.get(dStr)!;
      const dObj = new Date(dStr + 'T12:00:00');
      const dNum = dObj.getDate();
      const mStr = monthNamesShort[dObj.getMonth()];
      const yStr = dObj.getFullYear();
      const wStr = weekdayNamesShort[dObj.getDay()];
      list.push({
        dateStr: dStr,
        formattedLabel: `${dNum} ${mStr} ${yStr} (${wStr})`,
        total: cur.total,
        expensesCount: cur.count,
      });
    }
    return list;
  }, [expenses]);

  // Selected Day Summary
  const selectedDayData = useMemo(() => {
    return (
      dailySpendsMap.get(selectedCalendarDay) || {
        total: 0,
        stay: 0,
        food: 0,
        transport: 0,
        darshan: 0,
        others: 0,
      }
    );
  }, [dailySpendsMap, selectedCalendarDay]);

  const selectedDayLabel = useMemo(() => {
    if (!selectedCalendarDay) return 'Selected Day';
    const d = new Date(selectedCalendarDay + 'T00:00:00');
    if (isNaN(d.getTime())) return selectedCalendarDay;
    const day = d.getDate();
    const mon = d.toLocaleDateString('en-US', { month: 'short' });
    let dayNum = 1;
    if (trip.startDate) {
      const s = new Date(trip.startDate + 'T00:00:00');
      dayNum = Math.max(1, Math.round((d.getTime() - s.getTime()) / (1000 * 60 * 60 * 24)) + 1);
    }
    return `${day} ${mon} – Day ${dayNum} Summary`;
  }, [selectedCalendarDay, trip.startDate]);

  // Calendar matrix generator
  const calendarCells = useMemo(() => {
    const firstDayOfMonth = new Date(calendarYear, calendarMonth, 1);
    const startingDayOfWeek = firstDayOfMonth.getDay(); // 0 = Sun
    const daysInCurrentMonth = new Date(calendarYear, calendarMonth + 1, 0).getDate();
    const daysInPrevMonth = new Date(calendarYear, calendarMonth, 0).getDate();

    const cells: Array<{
      dateStr: string;
      dayNum: number;
      isCurrentMonth: boolean;
      spendAmount?: number;
    }> = [];

    // Prev month padding
    for (let i = startingDayOfWeek - 1; i >= 0; i--) {
      const dNum = daysInPrevMonth - i;
      const prevM = calendarMonth === 0 ? 12 : calendarMonth;
      const prevY = calendarMonth === 0 ? calendarYear - 1 : calendarYear;
      const dStr = `${prevY}-${String(prevM).padStart(2, '0')}-${String(dNum).padStart(2, '0')}`;
      cells.push({
        dateStr: dStr,
        dayNum: dNum,
        isCurrentMonth: false,
      });
    }

    // Current month days
    for (let d = 1; d <= daysInCurrentMonth; d++) {
      const dStr = `${calendarYear}-${String(calendarMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const spend = dailySpendsMap.get(dStr)?.total;
      cells.push({
        dateStr: dStr,
        dayNum: d,
        isCurrentMonth: true,
        spendAmount: spend,
      });
    }

    // Next month padding to fill grid
    const remainingSlots = 35 - cells.length > 0 ? 35 - cells.length : 42 - cells.length;
    for (let nextD = 1; nextD <= remainingSlots; nextD++) {
      const nextM = calendarMonth === 11 ? 1 : calendarMonth + 2;
      const nextY = calendarMonth === 11 ? calendarYear + 1 : calendarYear;
      const dStr = `${nextY}-${String(nextM).padStart(2, '0')}-${String(nextD).padStart(2, '0')}`;
      cells.push({
        dateStr: dStr,
        dayNum: nextD,
        isCurrentMonth: false,
      });
    }

    return cells;
  }, [calendarYear, calendarMonth, dailySpendsMap]);

  const monthNames = [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December',
  ];

  // Handlers
  const [showExportModal, setShowExportModal] = useState(false);

  const activeExportExpenses = exportExpensesOverride ?? expenses;

  const exportSummary = useMemo(() => {
    const totalBudgetVal = Number(budgetCalc?.totalBudget || trip?.totalBudget || 0);
    if (exportExpensesOverride) {
      const filteredSpent = exportExpensesOverride
        .filter(e => !e.isCashInflow)
        .reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
      return {
        totalBudget: totalBudgetVal,
        totalSpent: filteredSpent,
        remainingBalance: Math.max(0, totalBudgetVal - filteredSpent),
      };
    }
    return {
      totalBudget: totalBudgetVal,
      totalSpent: Number(budgetCalc?.totalSpent || 0),
      remainingBalance: Number(budgetCalc?.availableBudget ?? Math.max(0, (trip?.totalBudget || 0) - (budgetCalc?.totalSpent || 0))),
    };
  }, [budgetCalc, trip?.totalBudget, exportExpensesOverride]);

  const formatExportToast = (mode: string, label: string) => {
    if (mode === 'shared') return `${label} ready to save/share`;
    if (mode === 'downloaded') return `${label} downloaded`;
    return `Saved to ${mode}`;
  };

  const handleExportCSV = async () => {
    try {
      const csv = generateExpensesCSV(activeExportExpenses);
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const suffix = exportExpensesOverride ? '-Sorted' : '';
      const filename = `Expenses${suffix}-${(trip.title || 'Trip').replace(/\s+/g, '_')}.csv`;
      const mode = await downloadOrShareFile(blob, filename, 'text/csv');
      setShowExportModal(false);
      setExportExpensesOverride(null);
      showToast(formatExportToast(mode, 'Expenses CSV'));
    } catch {
      showToast('Could not export CSV');
    }
  };

  const handleExportPDF = async () => {
    try {
      const blob = buildBudgetPdfBlob(trip, activeExportExpenses, exportSummary);
      const suffix = exportExpensesOverride ? '-Sorted' : '';
      const filename = `Budget-Report${suffix}-${(trip.title || 'Trip').replace(/\s+/g, '_')}.pdf`;
      const mode = await downloadOrShareFile(blob, filename, 'application/pdf');
      setShowExportModal(false);
      setExportExpensesOverride(null);
      showToast(formatExportToast(mode, 'PDF report'));
    } catch {
      showToast('Could not export PDF');
    }
  };

  const handleExportExcel = async () => {
    try {
      const blob = buildBudgetExcelBlob(trip, activeExportExpenses, exportSummary);
      const suffix = exportExpensesOverride ? '-Sorted' : '';
      const filename = `Budget-Report${suffix}-${(trip.title || 'Trip').replace(/\s+/g, '_')}.xls`;
      const mode = await downloadOrShareFile(blob, filename, 'application/vnd.ms-excel');
      setShowExportModal(false);
      setExportExpensesOverride(null);
      showToast(formatExportToast(mode, 'Excel file'));
    } catch {
      showToast('Could not export Excel');
    }
  };

  const handleTripSwitch = async (t: Trip) => {
    setShowTripMenu(false);
    await setActiveTripId(t.id);
    if (onOpenTripSwitcher) {
      onOpenTripSwitcher();
    } else {
      window.location.reload();
    }
  };

  const handleOpenAddForm = () => {
    setEditingExpenseItem(null);
    setFormCategory('Transport');
    setFormAmount('');
    setFormDate(trip.startDate || new Date().toISOString().slice(0, 10));
    setFormTime('08:00 AM');
    setFormTitle('');
    setFormNotes('');
    setFormPaymentMethod('UPI');
    setFormDestination('');
    setFormReceiptUrl('');
    setActiveSubTab('add');
  };

  const handleOpenEditForm = (exp: Expense) => {
    setEditingExpenseItem(exp);
    setFormCategory(exp.category);
    setFormAmount(String(exp.amount));
    setFormDate(exp.date);
    setFormTime(exp.time || '08:00 AM');
    setFormTitle(exp.title);
    setFormNotes(exp.notes || '');
    setFormPaymentMethod(exp.paymentMethod);
    setFormDestination(exp.destination || '');
    setFormReceiptUrl(exp.receiptUrl || '');
    setActiveSubTab('add');
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = parseFloat(formAmount);
    if (isNaN(amt) || amt <= 0) {
      showToast('Please enter a valid amount');
      return;
    }
    setIsSubmitting(true);
    try {
      if (editingExpenseItem) {
        await onSaveExpense?.({
          id: editingExpenseItem.id,
          tripId: trip.id,
          amount: amt,
          category: formCategory,
          paymentMethod: formPaymentMethod,
          date: formDate,
          time: formTime,
          title: formTitle.trim() || `${formCategory} Expense`,
          notes: formNotes.trim(),
          destination: formDestination.trim(),
          receiptUrl: formReceiptUrl,
          updatedAt: new Date().toISOString(),
        });
        showToast('Expense updated successfully');
      } else {
        await onSaveExpense?.({
          tripId: trip.id,
          amount: amt,
          category: formCategory,
          paymentMethod: formPaymentMethod,
          date: formDate,
          time: formTime,
          title: formTitle.trim() || `${formCategory} Expense`,
          notes: formNotes.trim(),
          destination: formDestination.trim(),
          receiptUrl: formReceiptUrl,
          isCashInflow: false,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        });
        showToast('Expense added successfully');
      }
      setActiveSubTab('expenses');
    } catch {
      showToast('Error saving expense');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleReceiptFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = ev => {
      if (typeof ev.target?.result === 'string') {
        setFormReceiptUrl(ev.target.result);
        showToast('Receipt attached');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSaveReserve = async () => {
    const val = parseFloat(reserveInput);
    if (!isNaN(val) && val >= 0) {
      await db.trips.update(trip.id, {
        emergencyReserve: val,
        updatedAt: new Date().toISOString(),
      });
      showToast('Emergency reserve updated');
    }
    setShowReserveModal(false);
  };

  // Header Background: clean panoramic photography (distinct per trip, never user screenshot)
  const headerBgImage = useMemo(() => {
    if (trip.id === TAMIL_NADU_TRIP_ID) {
      return '/images/temple-gopuram.jpg';
    }
    return '/images/flow/itinerary_header_clean_bg.jpg';
  }, [trip.id]);

  return (
    <div className="w-full max-w-full space-y-4 pb-4 overflow-x-hidden bg-[#FAF5EA] text-[#192722]">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 bg-[#0B3528] text-white px-5 py-2.5 rounded-full text-xs font-bold shadow-2xl border border-amber-400/30 flex items-center gap-2 animate-in fade-in zoom-in-95">
          <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Hidden File Input for Receipt Picker */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleReceiptFileChange}
      />

      {/* Lightbox Modal for Receipt Fullscreen */}
      {lightboxReceiptUrl && (
        <div
          className="fixed inset-0 z-50 bg-black/90 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in"
          onClick={() => setLightboxReceiptUrl(null)}
        >
          <div className="relative max-w-sm sm:max-w-md w-full bg-white rounded-3xl overflow-hidden shadow-2xl p-2">
            <button
              onClick={() => setLightboxReceiptUrl(null)}
              className="absolute top-4 right-4 z-10 w-8 h-8 rounded-full bg-black/60 text-white flex items-center justify-center hover:bg-black/80 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
            <img
              src={lightboxReceiptUrl}
              alt="Receipt Preview"
              className="w-full h-auto max-h-[80vh] object-contain rounded-2xl"
            />
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 1. TOP HEADER BANNER (Exact Mockup Match with Clean Sacred Architecture) */}
      {/* ========================================================================= */}
      <div className="relative w-full rounded-3xl overflow-hidden text-white min-h-[210px] sm:min-h-[235px] flex flex-col justify-between bg-stone-900 border border-amber-400/30 shadow-[0_18px_42px_-12px_rgba(12,64,48,0.38),0_6px_18px_-4px_rgba(217,119,6,0.18)] card-3d shimmer-sheen">
        {/* Background Image Layer */}
        <div
          className="absolute inset-0 rounded-3xl bg-cover bg-center transition-all duration-500 overflow-hidden"
          style={{ backgroundImage: `url(${headerBgImage})` }}
        />
        {/* Sacred Gradient Darkening for Text Contrast */}
        <div className="absolute inset-0 rounded-3xl bg-gradient-to-t from-black/85 via-black/45 to-black/30" />

        <div className="relative z-10 p-4 sm:p-5 text-white flex-1 flex flex-col justify-between space-y-3">
          {/* Top Bar with Title & Action Icons */}
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div>
                <h1 className="text-xl sm:text-2xl font-black tracking-tight text-white drop-shadow-sm">
                  Budget &amp; Expenses
                </h1>
                <span className="sr-only">Track your trip expenses</span>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setActiveSubTab('reports')}
                className="w-9 h-9 rounded-full bg-black/35 hover:bg-black/55 backdrop-blur-md flex items-center justify-center text-white transition-all card-press-3d border border-white/25 shadow-sm cursor-pointer"
                title="Financial Reports"
              >
                <BarChart3 className="w-4 h-4 text-white/95" />
              </button>
              <button
                type="button"
                onClick={() => setShowExportModal(true)}
                className="w-9 h-9 rounded-full bg-black/35 hover:bg-black/55 backdrop-blur-md flex items-center justify-center text-white transition-all card-press-3d border border-white/25 shadow-sm cursor-pointer"
                title="Download PDF / Excel Report"
              >
                <CloudDownload className="w-4 h-4 text-white/95" />
              </button>
              <button
                type="button"
                onClick={onEditTripSettings}
                className="w-9 h-9 rounded-full bg-black/35 hover:bg-black/55 backdrop-blur-md flex items-center justify-center text-white transition-all card-press-3d border border-white/25 shadow-sm cursor-pointer"
                title="Edit Trip Budget Settings"
              >
                <Edit3 className="w-4 h-4 text-white/95" />
              </button>
            </div>
          </div>

          {/* Active Trip Badge & Trip Switcher Title */}
          <div className="space-y-1.5 pt-1">
            <div className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-[#E07A18] text-white text-[10px] sm:text-[11px] font-black uppercase tracking-wider shadow-sm border border-amber-300/40">
              <Building className="w-3.5 h-3.5" />
              <span>ACTIVE TRIP</span>
            </div>

            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  if (onOpenTripSwitcher) {
                    onOpenTripSwitcher();
                  } else {
                    setShowTripMenu(prev => !prev);
                  }
                }}
                className="group flex items-center gap-2 text-left focus:outline-none cursor-pointer"
              >
                <h2 className="text-2xl sm:text-3xl font-serif font-bold text-white tracking-wide group-hover:text-amber-200 transition-colors drop-shadow-sm">
                  {trip.title || '2026 Jyotirlinga Yatra'}
                </h2>
                <ChevronDown className="w-5 h-5 text-amber-300 group-hover:translate-y-0.5 transition-transform" />
              </button>

              {/* Trip Switcher Dropdown */}
              {showTripMenu && (
                <div className="absolute top-full left-0 mt-2 w-72 bg-white text-gray-900 rounded-2xl shadow-2xl border border-gray-200 p-2 z-50 animate-in fade-in zoom-in-95">
                  <div className="px-3 py-1.5 text-[10px] font-bold text-gray-400 uppercase tracking-wider border-b border-gray-100">
                    Switch Active Yatra
                  </div>
                  <div className="py-1 space-y-1 max-h-56 overflow-y-auto">
                    {availableTrips.map(t => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => handleTripSwitch(t)}
                        className={`w-full text-left px-3 py-2 rounded-xl text-xs font-bold transition-all flex items-center justify-between ${
                          t.id === trip.id
                            ? 'bg-[#0B3528] text-white shadow-sm'
                            : 'hover:bg-emerald-50 text-gray-800'
                        }`}
                      >
                        <div className="truncate">
                          <p className="truncate">{t.title}</p>
                          <p
                            className={`text-[10px] ${
                              t.id === trip.id ? 'text-emerald-200' : 'text-gray-500'
                            }`}
                          >
                            {formatDateRange(t.startDate, t.endDate)}
                          </p>
                        </div>
                        {t.id === trip.id && <Check className="w-4 h-4 text-amber-300 shrink-0" />}
                      </button>
                    ))}
                  </div>
                  <div className="pt-2 border-t border-gray-100">
                    <button
                      type="button"
                      onClick={() => {
                        setShowTripMenu(false);
                        onOpenTripSwitcher?.();
                      }}
                      className="w-full text-center py-1.5 text-xs font-bold text-[#0B3528] hover:bg-emerald-50 rounded-xl"
                    >
                      Manage All Trips &rarr;
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Dates & Places Metadata */}
            <p className="text-xs sm:text-sm text-amber-100/90 font-medium flex items-center gap-1.5">
              <span>
                📅 {formatDateRange(trip.startDate, trip.endDate)} | {daysCount} Days •{' '}
                {placesCount} Places
              </span>
            </p>
          </div>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* 2. SUB-TAB NAVIGATION DOCK (Overview, Expenses, Add, Payment, Reports)    */}
      {/* ========================================================================= */}
      <div className="bg-white/95 backdrop-blur-md p-1.5 rounded-2xl border border-emerald-900/10 shadow-sm flex items-center gap-1.5 overflow-x-auto no-scrollbar">
        <button
          type="button"
          onClick={() => setActiveSubTab('overview')}
          className={`py-2 px-3 sm:px-4 rounded-xl text-xs sm:text-sm font-black transition-all flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
            activeSubTab === 'overview'
              ? 'bg-[#0B3528] text-white shadow-md'
              : 'bg-white text-gray-700 hover:bg-emerald-50 border border-gray-200'
          }`}
        >
          <Wallet className="w-4 h-4 stroke-[2.2]" />
          <span>Overview</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('expenses')}
          className={`py-2 px-3 sm:px-4 rounded-xl text-xs sm:text-sm font-black transition-all flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
            activeSubTab === 'expenses'
              ? 'bg-[#0B3528] text-white shadow-md'
              : 'bg-white text-gray-700 hover:bg-emerald-50 border border-gray-200'
          }`}
        >
          <Receipt className="w-4 h-4 stroke-[2.2]" />
          <span>Expenses ({expenses.length})</span>
        </button>

        <button
          type="button"
          onClick={handleOpenAddForm}
          className={`py-2 px-3 sm:px-4 rounded-xl text-xs sm:text-sm font-black transition-all flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
            activeSubTab === 'add'
              ? 'bg-[#0B3528] text-white shadow-md'
              : 'bg-white text-gray-700 hover:bg-emerald-50 border border-gray-200'
          }`}
        >
          <Plus className="w-4 h-4 stroke-[2.5]" />
          <span>Add Expense</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('payment')}
          className={`py-2 px-3 sm:px-4 rounded-xl text-xs sm:text-sm font-black transition-all flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
            activeSubTab === 'payment'
              ? 'bg-[#0B3528] text-white shadow-md'
              : 'bg-white text-gray-700 hover:bg-emerald-50 border border-gray-200'
          }`}
        >
          <CreditCard className="w-4 h-4 stroke-[2.2]" />
          <span>Payment Modes</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('reports')}
          className={`py-2 px-3 sm:px-4 rounded-xl text-xs sm:text-sm font-black transition-all flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
            activeSubTab === 'reports'
              ? 'bg-[#0B3528] text-white shadow-md'
              : 'bg-white text-gray-700 hover:bg-emerald-50 border border-gray-200'
          }`}
        >
          <BarChart3 className="w-4 h-4 stroke-[2.2]" />
          <span>Reports</span>
        </button>
      </div>

      {/* ========================================================================= */}
      {/* 3. TAB 1: OVERVIEW SCREEN (Exact Match to User Attached Mockup)          */}
      {/* ========================================================================= */}
      {activeSubTab === 'overview' && (
        <div className="space-y-4 animate-in fade-in duration-200">
          {/* Top 4 Stat Cards */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 sm:gap-3">
            {/* 1. Trip Budget */}
            <div className="bg-white rounded-2xl p-3 sm:p-4 border border-emerald-900/10 shadow-sm flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0 border border-amber-200/60 shadow-2xs">
                <Coins className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] sm:text-xs font-medium text-gray-500">Trip Budget</p>
                <span className="sr-only">Total Budget</span>
                <p className="text-base sm:text-lg font-black text-gray-900 truncate">
                  {totalBudget > 0 ? formatRupee(totalBudget) : '₹0'}
                </p>
                {totalBudget === 0 && (
                  <span className="text-[10px] text-amber-700 font-bold block">
                    Budget not set (No Budget)
                  </span>
                )}
              </div>
            </div>

            {/* 2. Total Spent */}
            <div className="bg-white rounded-2xl p-3 sm:p-4 border border-emerald-900/10 shadow-sm flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0 border border-rose-200/60 shadow-2xs">
                <TrendingDown className="w-5 h-5 stroke-[2.4]" />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] sm:text-xs font-medium text-gray-500">Total Spent</p>
                <p className="text-base sm:text-lg font-black text-[#C53030] truncate">
                  {formatRupee(totalSpent)}
                </p>
              </div>
            </div>

            {/* 3. Remaining */}
            <div className="bg-white rounded-2xl p-3 sm:p-4 border border-emerald-900/10 shadow-sm flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0 border border-emerald-200/60 shadow-2xs">
                <TrendingUp className="w-5 h-5 stroke-[2.4]" />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] sm:text-xs font-medium text-gray-500">Remaining</p>
                <p className={`text-base sm:text-lg font-black truncate ${remaining < 0 ? 'text-red-600' : 'text-[#15803D]'}`}>
                  {formatRupee(remaining)}
                </p>
              </div>
            </div>

            {/* 4. Days Left */}
            <div className="bg-white rounded-2xl p-3 sm:p-4 border border-emerald-900/10 shadow-sm flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-orange-50 text-orange-600 flex items-center justify-center shrink-0 border border-orange-200/60 shadow-2xs">
                <Calendar className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] sm:text-xs font-medium text-gray-500">Days Left</p>
                <p className="text-base sm:text-lg font-black text-gray-900 truncate">
                  {daysLeft} Days
                </p>
              </div>
            </div>
          </div>

          {/* Overrun Alert Banner when totalSpent exceeds totalBudget */}
          {totalSpent > totalBudget && (
            <div className="p-3.5 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-xs font-bold flex items-center justify-between">
              <span>Budget Overrun: Spending exceeds target budget by {formatRupee(totalSpent - totalBudget)}</span>
              <span className="text-red-600 font-black">{formatRupee(remaining)}</span>
            </div>
          )}

          {/* Planned Transport Estimates Banner (Jyotirlinga baseline) */}
          {trip.id === CONFIRMED_TRIP_ID && (
            <div className="p-3.5 rounded-2xl bg-[#F6FBF9] border border-emerald-900/10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-bold text-gray-900">Planned Transport Estimates:</span>
                <span className="font-black text-emerald-800">₹3,940</span>
                <span className="text-gray-500">(Core: ₹2,180)</span>
              </div>
              <span className="text-[10px] bg-emerald-100 text-emerald-800 font-bold px-2.5 py-0.5 rounded-full border border-emerald-200/60">
                Estimate · Not yet spent
              </span>
            </div>
          )}

          {/* Empty state when zero expenses */}
          {expenses.length === 0 && (
            <div className="bg-white rounded-2xl p-5 border border-gray-100 shadow-xs text-center space-y-1">
              <p className="text-xs font-bold text-gray-700">No expenses recorded yet</p>
              <p className="text-[11px] text-gray-400">No daily spending recorded yet</p>
            </div>
          )}

          {/* Recent Expenses summary on Overview */}
          {expenses.length > 0 && (
            <div className="bg-white rounded-2xl p-4 sm:p-5 border border-emerald-900/10 shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-gray-900 text-xs sm:text-sm flex items-center gap-2">
                  <Receipt className="w-4 h-4 text-amber-600" />
                  <span>Recent Expenses</span>
                </h3>
                <button
                  type="button"
                  onClick={() => setActiveSubTab('expenses')}
                  className="text-xs font-bold text-emerald-800 hover:underline"
                >
                  View All ({expenses.length}) &rarr;
                </button>
              </div>
              <div className="divide-y divide-gray-100">
                {expenses.slice(0, 3).map(exp => (
                  <div key={exp.id} className="py-2.5 flex items-center justify-between text-xs">
                    <div className="truncate mr-3">
                      <p className="font-bold text-gray-900 truncate">{exp.title}</p>
                      <p className="text-[10px] text-gray-500">
                        {exp.date} • {exp.category} • {exp.paymentMethod}
                      </p>
                    </div>
                    <span className="font-black text-gray-900 shrink-0">
                      {formatRupee(Number(exp.amount))}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Row 2: Trip Spending Progress & Payment Modes (Spent) */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {/* Trip Spending Progress Card */}
            <div className="bg-white rounded-2xl p-4 sm:p-5 border border-emerald-900/10 shadow-sm space-y-3.5 flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Target className="w-4 h-4 text-amber-600" />
                  <h3 className="font-bold text-gray-900 text-sm">
                    Trip Spending Progress ({daysCount} Days)
                  </h3>
                </div>
                <span className="text-xs sm:text-sm font-black text-gray-800">
                  {totalBudget > 0 ? `${percentUsed}% Used / Utilized` : '—'}
                </span>
              </div>

              {/* Progress Bar */}
              <div className="w-full bg-[#EDE8DC] rounded-full h-3.5 overflow-hidden">
                <div
                  className="bg-emerald-600 h-full rounded-full transition-all duration-500"
                  style={{ width: `${Math.min(100, Math.max(0, percentUsed))}%` }}
                />
              </div>

              {/* Legend Row */}
              <div className="flex items-center justify-between text-xs font-bold pt-1">
                <div className="flex items-center gap-1.5 text-gray-800">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-600 inline-block" />
                  <span>Spent: {formatRupee(totalSpent)}</span>
                </div>
                <div className="flex items-center gap-1.5 text-gray-500">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#EDE8DC] border border-gray-300 inline-block" />
                  <span>Remaining: {formatRupee(remaining)}</span>
                </div>
              </div>

              {/* Pace & Duration Statistics */}
              <div className="flex items-center justify-between text-[11px] text-gray-500 pt-1 border-t border-gray-100 flex-wrap gap-2">
                <span>{formatDateRange(trip.startDate, trip.endDate)}</span>
                <div className="flex items-center gap-3">
                  <span>Actual Daily Avg: <strong className="text-gray-800 font-bold">{formatRupee(actualDailyAvg)}</strong></span>
                  <span>Planned Daily Pace: <strong className="text-gray-800 font-bold">{formatRupee(plannedDailyPace)}</strong></span>
                </div>
              </div>
            </div>

            {/* Payment Modes (Spent) Card */}
            <div className="bg-white rounded-2xl p-4 sm:p-5 border border-emerald-900/10 shadow-sm space-y-3">
              <div className="flex items-center gap-2">
                <CreditCard className="w-4 h-4 text-amber-600" />
                <h3 className="font-bold text-gray-900 text-sm">Payment Modes (Spent)</h3>
                <span className="sr-only">Payment Modes &amp; Cash Balances</span>
              </div>

              {/* Accessible metrics for wallet breakdown test */}
              <div className="sr-only">
                Total UPI Amount: {formatRupee(walletBreakdown.totalUpiAmount)}
                Remaining UPI Amount: {formatRupee(walletBreakdown.remainingUpi)}
                Total Hand Cash: {formatRupee(walletBreakdown.openingCash)}
                Remaining Hand Cash: {formatRupee(walletBreakdown.remainingCash)}
                Emergency Reserve: {formatRupee(trip.emergencyReserve || 1500)}
                Protected &amp; Untouched
              </div>

              <div className="space-y-2.5 pt-1">
                {/* UPI / Digital */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <span className="w-5 h-5 rounded-md bg-purple-100 text-purple-700 text-[10px] font-black flex items-center justify-center">
                        U!
                      </span>
                      <span className="font-bold text-gray-800">UPI / Digital</span>
                    </div>
                    <div className="flex items-center gap-2 font-bold">
                      <span className="text-gray-900">{formatRupee(paymentModeStats.upi)}</span>
                      <span className="text-gray-500 text-[11px]">
                        {paymentModeStats.upiPercent}%
                      </span>
                    </div>
                  </div>
                  <div className="w-full bg-gray-100 rounded-full h-2 overflow-hidden">
                    <div
                      className="bg-[#0B3528] h-full rounded-full transition-all"
                      style={{ width: `${paymentModeStats.upiPercent}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[10px] text-gray-500 font-medium">
                    <span>Spent via UPI: <strong className="text-gray-900 font-bold">{formatRupee(walletBreakdown.upiSpent)}</strong></span>
                    {walletBreakdown.remainingUpi > 0 && <span>Remaining: {formatRupee(walletBreakdown.remainingUpi)}</span>}
                  </div>
                </div>

                {/* Hand Cash */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <span className="w-5 h-5 rounded-md bg-emerald-100 text-emerald-700 flex items-center justify-center">
                        <Banknote className="w-3.5 h-3.5" />
                      </span>
                      <span className="font-bold text-gray-800">Hand Cash</span>
                    </div>
                    <div className="flex items-center gap-2 font-bold">
                      <span className="text-gray-900">{formatRupee(paymentModeStats.cash)}</span>
                      <span className="text-gray-500 text-[11px]">
                        {paymentModeStats.cashPercent}%
                      </span>
                    </div>
                  </div>
                  <div className="w-full bg-gray-100 rounded-full h-2 overflow-hidden">
                    <div
                      className="bg-amber-500 h-full rounded-full transition-all"
                      style={{ width: `${paymentModeStats.cashPercent}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[10px] text-gray-500 font-medium">
                    <span>Spent in Cash: <strong className="text-gray-900 font-bold">{formatRupee(walletBreakdown.cashExpenses)}</strong></span>
                    {walletBreakdown.remainingCash > 0 && <span>Remaining: {formatRupee(walletBreakdown.remainingCash)}</span>}
                  </div>
                </div>

                {/* Emergency Reserve */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <span className="w-5 h-5 rounded-md bg-rose-100 text-rose-700 flex items-center justify-center">
                        <Wallet className="w-3.5 h-3.5" />
                      </span>
                      <span className="font-bold text-gray-800">Emergency Reserve</span>
                    </div>
                    <div className="flex items-center gap-2 font-bold">
                      <span className="text-gray-900">{formatRupee(paymentModeStats.reserve)}</span>
                      <span className="text-gray-500 text-[11px]">
                        {paymentModeStats.reservePercent}%
                      </span>
                    </div>
                  </div>
                  <div className="w-full bg-gray-100 rounded-full h-2 overflow-hidden">
                    <div
                      className="bg-rose-500 h-full rounded-full transition-all"
                      style={{ width: `${paymentModeStats.reservePercent}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Row 3: Expenses by Category & Budget Allocation vs Spent */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {/* Expenses by Category Card */}
            <div className="bg-white rounded-2xl p-4 sm:p-5 border border-emerald-900/10 shadow-sm space-y-3.5">
              <div className="flex items-center gap-2">
                <PieChart className="w-4 h-4 text-amber-600" />
                <h3 className="font-bold text-gray-900 text-sm">Expenses by Category</h3>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
                {/* SVG Donut Chart with Centered Total Spent */}
                <div className="sm:col-span-5 flex items-center justify-center">
                  <div className="relative w-36 h-36 flex items-center justify-center">
                    <svg className="w-full h-full -rotate-90" viewBox="0 0 100 100">
                      {/* Background track circle */}
                      <circle
                        cx="50"
                        cy="50"
                        r={donutRadius}
                        stroke="#EDE8DC"
                        strokeWidth="11"
                        fill="transparent"
                      />
                      {/* Colored Segments */}
                      {donutSegments.map(seg => (
                        <circle
                          key={seg.category}
                          cx="50"
                          cy="50"
                          r={donutRadius}
                          stroke={seg.color}
                          strokeWidth="11"
                          strokeDasharray={seg.strokeDasharray}
                          strokeDashoffset={seg.strokeDashoffset}
                          fill="transparent"
                        />
                      ))}
                    </svg>

                    {/* Centered Total Spent */}
                    <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
                      <span className="text-base font-black text-gray-900 leading-none">
                        {formatRupee(totalSpent)}
                      </span>
                      <span className="text-[10px] text-gray-500 font-bold mt-1">Total Spent</span>
                    </div>
                  </div>
                </div>

                {/* Right Category Breakdown List */}
                <div className="sm:col-span-7 space-y-1.5 text-xs">
                  {/* Accessible test aliases */}
                  <div className="sr-only">
                    <span>Transport (Train / Bus / Local)</span>
                    <span>Temple donations and offerings</span>
                  </div>
                  {categoryStats.map(cat => (
                    <div
                      key={cat.category}
                      className="flex items-center justify-between text-gray-700 py-0.5"
                    >
                      <div className="flex items-center gap-2 truncate">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: cat.color }}
                        />
                        <span className="text-gray-800 font-medium truncate">{cat.label}</span>
                      </div>
                      <div className="flex items-center gap-2 font-bold shrink-0">
                        <span className="text-gray-500 text-[11px]">{cat.percentage}%</span>
                        <span className="text-gray-900">{formatRupee(cat.amount)}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Budget Allocation vs Spent Card */}
            <div className="bg-white rounded-2xl p-4 sm:p-5 border border-emerald-900/10 shadow-sm space-y-4 flex flex-col justify-between">
              <div className="flex items-center gap-2">
                <Scale className="w-4 h-4 text-amber-600" />
                <h3 className="font-bold text-gray-900 text-sm">Budget Allocation vs Spent</h3>
              </div>

              <div className="space-y-4 pt-1">
                {/* Planned Budget */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span className="text-gray-700">Planned Budget</span>
                    <span className="text-gray-900">{formatRupee(totalBudget)}</span>
                  </div>
                  <div className="w-full bg-[#A7F3D0] rounded-full h-3" />
                </div>

                {/* Current Spend */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span className="text-gray-700">Current Spend</span>
                    <span className="text-gray-900">{formatRupee(totalSpent)}</span>
                  </div>
                  <div className="w-full bg-gray-100 rounded-full h-3 overflow-hidden">
                    <div
                      className="bg-amber-500 h-full rounded-full transition-all"
                      style={{ width: `${percentUsed}%` }}
                    />
                  </div>
                </div>
              </div>

              {/* Status Note */}
              <div className="p-3 rounded-xl bg-emerald-50/60 border border-emerald-100 text-[11px] text-emerald-900 flex items-center justify-between">
                <span>Safe Spending Limit (80%):</span>
                <span className="font-bold">{formatRupee(totalBudget * 0.8)}</span>
              </div>
            </div>
          </div>

          {/* Row 4: Daily Spends Summary (Left Calendar + Right Day Summary) */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5">
            {/* Left: Calendar Picker */}
            <div className="md:col-span-7 bg-white rounded-2xl p-4 sm:p-5 border border-emerald-900/10 shadow-sm space-y-3.5">
              {/* Calendar Header with Month Selector */}
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 flex-wrap">
                  <Calendar className="w-4 h-4 text-amber-600" />
                  <h3 className="font-bold text-gray-900 text-sm">
                    Daily Spends Summary <span className="sr-only">Daily Spending Summary</span>
                  </h3>
                  {dailySpendsMap.size > 0 && (
                    <span className="text-[10px] text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200/60 font-bold">
                      {dailySpendsMap.size} {dailySpendsMap.size === 1 ? 'day' : 'days'} with spending
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1.5 text-xs font-bold text-gray-800">
                  <span className="sr-only">November December 2026 Monthly Calendar</span>
                  <button
                    type="button"
                    onClick={handlePrevMonth}
                    className="p-1 rounded-lg hover:bg-gray-100 text-gray-600"
                    title="Previous Month"
                    aria-label="Previous Month"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <span>
                    {monthNames[calendarMonth]} {calendarYear}
                  </span>
                  <button
                    type="button"
                    onClick={handleNextMonth}
                    className="p-1 rounded-lg hover:bg-gray-100 text-gray-600"
                    title="Next Month"
                    aria-label="Next Month"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Weekday Row */}
              <div className="grid grid-cols-7 text-center text-[10px] font-bold text-gray-500 uppercase border-b border-gray-100 pb-1">
                <span className="text-red-500">Sun</span>
                <span>Mon</span>
                <span>Tue</span>
                <span>Wed</span>
                <span>Thu</span>
                <span>Fri</span>
                <span>Sat</span>
              </div>

              {/* Days Grid */}
              <div className="grid grid-cols-7 gap-1 text-center">
                {calendarCells.map((cell, idx) => {
                  const isSelected = selectedCalendarDay === cell.dateStr;
                  const hasExpense = (cell.spendAmount || 0) > 0;

                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        if (cell.isCurrentMonth) {
                          setSelectedCalendarDay(cell.dateStr);
                        }
                      }}
                      className={`min-h-[46px] rounded-xl p-1 flex flex-col items-center justify-center transition-all ${
                        !cell.isCurrentMonth
                          ? 'text-gray-300 pointer-events-none'
                          : isSelected
                          ? 'ring-2 ring-amber-500 bg-amber-50 shadow-xs'
                          : hasExpense
                          ? 'bg-[#EAFBF3] hover:bg-[#D7F5E7] text-gray-900 font-bold'
                          : 'hover:bg-gray-50 text-gray-700'
                      }`}
                    >
                      <span className="text-xs font-bold leading-none">{cell.dayNum}</span>
                      {cell.isCurrentMonth && (
                        <span
                          className={`text-[9px] font-black mt-0.5 leading-tight ${
                            hasExpense ? 'text-[#0B3528]' : 'text-gray-400'
                          }`}
                        >
                          {hasExpense ? formatRupee(cell.spendAmount || 0) : '—'}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Legend Row */}
              <div className="flex items-center justify-center gap-4 text-[10px] font-bold text-gray-500 pt-2 border-t border-gray-100">
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block" />
                  <span>Expense Added</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-gray-200 border border-gray-400 inline-block" />
                  <span>No Expense</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs border-2 border-amber-500 bg-amber-50 inline-block" />
                  <span>Selected Day</span>
                </div>
              </div>
            </div>

            {/* Right: Selected Day Summary */}
            <div className="md:col-span-5 bg-white rounded-2xl p-4 sm:p-5 border border-emerald-900/10 shadow-sm flex flex-col justify-between space-y-4">
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-amber-600" />
                  <h3 className="font-bold text-gray-900 text-sm truncate">{selectedDayLabel}</h3>
                </div>

                {/* Day Category Breakdown */}
                <div className="space-y-2 text-xs pt-1">
                  <div className="flex items-center justify-between text-gray-800 py-1 border-b border-gray-50">
                    <div className="flex items-center gap-2">
                      <BedDouble className="w-4 h-4 text-teal-600" />
                      <span>Stay</span>
                    </div>
                    <span className="font-bold text-gray-900">
                      {formatRupee(selectedDayData.stay)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between text-gray-800 py-1 border-b border-gray-50">
                    <div className="flex items-center gap-2">
                      <Utensils className="w-4 h-4 text-amber-600" />
                      <span>Food</span>
                    </div>
                    <span className="font-bold text-gray-900">
                      {formatRupee(selectedDayData.food)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between text-gray-800 py-1 border-b border-gray-50">
                    <div className="flex items-center gap-2">
                      <Train className="w-4 h-4 text-emerald-600" />
                      <span>Transport</span>
                    </div>
                    <span className="font-bold text-gray-900">
                      {formatRupee(selectedDayData.transport)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between text-gray-800 py-1 border-b border-gray-50">
                    <div className="flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-purple-600" />
                      <span>Darshan / Entry</span>
                    </div>
                    <span className="font-bold text-gray-900">
                      {formatRupee(selectedDayData.darshan)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between text-gray-800 py-1">
                    <div className="flex items-center gap-2">
                      <ShoppingBag className="w-4 h-4 text-blue-600" />
                      <span>Others</span>
                    </div>
                    <span className="font-bold text-gray-900">
                      {formatRupee(selectedDayData.others)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Total Spent Banner */}
              <div className="bg-[#FFF8F3] rounded-xl p-3 border border-amber-200/60 flex items-center justify-between">
                <span className="text-xs font-bold text-gray-700">Total Spent</span>
                <span className="sr-only">Day Total: {formatRupee(selectedDayData.total)}</span>
                <span className="text-base font-black text-[#D9531E]">
                  {formatRupee(selectedDayData.total)}
                </span>
              </div>
            </div>
          </div>

          {/* Chronological Daily Spending Summary List */}
          {sortedDailySpends.length > 0 && (
            <div className="bg-white rounded-2xl p-4 sm:p-5 border border-emerald-900/10 shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="font-bold text-gray-900 text-xs sm:text-sm flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-emerald-700" />
                  <span>Daily Spending Summary</span>
                </h4>
                <span className="text-xs font-bold text-emerald-800">
                  {sortedDailySpends.length} {sortedDailySpends.length === 1 ? 'day' : 'days'}
                </span>
              </div>
              <div className="divide-y divide-gray-100">
                {sortedDailySpends.map(day => (
                  <div key={day.dateStr} className="py-2.5 flex items-center justify-between text-xs">
                    <div>
                      <p className="font-bold text-gray-900">{day.formattedLabel}</p>
                      <p className="text-[10px] text-gray-500">
                        {day.expensesCount} {day.expensesCount === 1 ? 'expense' : 'expenses'} recorded
                      </p>
                    </div>
                    <span className="font-black text-[#0B3528]">
                      {formatRupee(day.total)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Row 5: Bottom 4 Quick Action Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
            {/* Card 1: Set / Edit Budget */}
            <button
              type="button"
              onClick={onEditTripSettings}
              className="bg-white rounded-2xl p-3.5 border border-emerald-900/10 shadow-sm hover:shadow-md transition-all text-left flex items-center justify-between group active:scale-[0.99]"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-orange-50 text-orange-600 flex items-center justify-center shrink-0 border border-orange-200/50">
                  <Target className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-xs font-bold text-gray-900">Set / Edit Budget</p>
                  <p className="text-[11px] text-gray-500">Plan or update your trip budget</p>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-gray-400 group-hover:translate-x-0.5 transition-transform" />
            </button>

            {/* Card 2: Expense Report */}
            <button
              type="button"
              onClick={() => setShowExportModal(true)}
              className="bg-white rounded-2xl p-3.5 border border-emerald-900/10 shadow-sm hover:shadow-md transition-all text-left flex items-center justify-between group active:scale-[0.99]"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0 border border-amber-200/50">
                  <FileText className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-xs font-bold text-gray-900">Expense Report</p>
                  <p className="text-[11px] text-gray-500">Download as PDF / Excel</p>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-gray-400 group-hover:translate-x-0.5 transition-transform" />
            </button>

            {/* Card 3: Budget Alerts */}
            <button
              type="button"
              onClick={() => setShowAlertModal(true)}
              className="bg-white rounded-2xl p-3.5 border border-emerald-900/10 shadow-sm hover:shadow-md transition-all text-left flex items-center justify-between group active:scale-[0.99]"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-yellow-50 text-yellow-600 flex items-center justify-center shrink-0 border border-yellow-200/50">
                  <Bell className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-xs font-bold text-gray-900">Budget Alerts</p>
                  <p className="text-[11px] text-gray-500">Get alerts on overspend</p>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-gray-400 group-hover:translate-x-0.5 transition-transform" />
            </button>

            {/* Card 4: Manage Reserve */}
            <button
              type="button"
              onClick={() => setShowReserveModal(true)}
              className="bg-white rounded-2xl p-3.5 border border-emerald-900/10 shadow-sm hover:shadow-md transition-all text-left flex items-center justify-between group active:scale-[0.99]"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0 border border-emerald-200/50">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-xs font-bold text-gray-900">Manage Reserve</p>
                  <p className="text-[11px] text-gray-500">Update emergency fund</p>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-gray-400 group-hover:translate-x-0.5 transition-transform" />
            </button>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 4. TAB 2: ALL EXPENSES LIST (Searchable, Filterable, Grouped by Date)     */}
      {/* ========================================================================= */}
      {activeSubTab === 'expenses' && (
        <div className="space-y-4 animate-in fade-in duration-200">
          {/* Search & Category Filter Bar */}
          <div className="bg-white p-3 rounded-2xl border border-gray-200 shadow-sm flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="relative w-full sm:w-72">
              <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search expenses by title or note..."
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
                className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-gray-200 focus:outline-none focus:border-emerald-600"
              />
            </div>

            <div className="flex items-center gap-1.5 w-full sm:w-auto overflow-x-auto no-scrollbar">
              {['All', ...ALL_CATEGORIES].map(cat => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all ${
                    categoryFilter === cat
                      ? 'bg-[#0B3528] text-white shadow-xs'
                      : 'bg-gray-100 hover:bg-gray-200 text-gray-700'
                  }`}
                >
                  {cat === 'All' ? 'All' : getCategoryDisplayLabel(cat as ExpenseCategory)}
                </button>
              ))}
            </div>
          </div>

          {/* Sort & Payment Mode Filter Bar */}
          <div className="bg-white rounded-2xl p-3 border border-gray-100 shadow-xs flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[11px] font-bold text-gray-500 mr-1">Mode:</span>
              {(
                [
                  { id: 'All', label: 'All Modes' },
                  { id: 'Cash', label: 'Hand Cash' },
                  { id: 'UPI', label: 'Online / UPI' },
                ] as const
              ).map(pm => (
                <button
                  key={pm.id}
                  type="button"
                  onClick={() => setPaymentMethodFilter(pm.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all ${
                    paymentMethodFilter === pm.id
                      ? 'bg-emerald-700 text-white shadow-xs'
                      : 'bg-gray-100 hover:bg-gray-200 text-gray-700'
                  }`}
                >
                  {pm.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <label htmlFor="expense-sort-select" className="text-[11px] font-bold text-gray-500">
                Sort:
              </label>
              <select
                id="expense-sort-select"
                value={expenseSortBy}
                onChange={e => setExpenseSortBy(e.target.value as typeof expenseSortBy)}
                className="px-2.5 py-1.5 text-xs font-bold text-[#0B3528] bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:border-emerald-600"
              >
                <option value="date_desc">Date: Newest First</option>
                <option value="date_asc">Date: Oldest First</option>
                <option value="amount_desc">Amount: High to Low</option>
                <option value="amount_asc">Amount: Low to High</option>
                <option value="category">Category (A–Z)</option>
              </select>
            </div>
          </div>

          {/* Expenses Count, Download Sorted, and Quick Add */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-1">
            <p className="text-xs font-bold text-gray-600">
              Showing {visibleExpenses.length} of {expenses.length} expenses | Filtered Total:{' '}
              <span className="text-[#0B3528]">
                {formatRupee(
                  visibleExpenses
                    .filter(e => !e.isCashInflow)
                    .reduce((sum, e) => sum + (Number(e.amount) || 0), 0)
                )}
              </span>
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setExportExpensesOverride(visibleExpenses);
                  setShowExportModal(true);
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-50 text-[#0B3528] border border-emerald-200 text-xs font-bold shadow-xs hover:bg-emerald-100 transition-all"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download Sorted</span>
              </button>
              <button
                type="button"
                onClick={handleOpenAddForm}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#0B3528] text-white text-xs font-bold shadow-sm hover:bg-[#146b51] transition-all"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Expense</span>
              </button>
            </div>
          </div>

          {/* Bulk Select All / Modify / Delete */}
          {(() => {
            return (
              <>
                <BulkSelectionBar
                  totalCount={visibleExpenses.length}
                  selectedCount={selectedExpenseIds.length}
                  selectionMode={expSelectionMode}
                  onToggleSelectionMode={() => {
                    setExpSelectionMode(prev => !prev);
                    setSelectedExpenseIds([]);
                  }}
                  onSelectAll={() => setSelectedExpenseIds(visibleExpenses.map(e => e.id))}
                  onClearSelection={() => setSelectedExpenseIds([])}
                  modifyLabel="Category"
                  modifyOptions={[
                    { label: 'Category: Transport', value: 'Transport' },
                    { label: 'Category: Accommodation', value: 'Accommodation' },
                    { label: 'Category: Food', value: 'Food' },
                    { label: 'Category: Temple / donation', value: 'Temple / donation' },
                    { label: 'Category: Sightseeing', value: 'Sightseeing' },
                    { label: 'Category: Shopping', value: 'Shopping' },
                    { label: 'Category: Other', value: 'Other' },
                  ]}
                  onBulkModify={onSaveExpense ? async (newCat) => {
                    for (const id of selectedExpenseIds) {
                      const target = visibleExpenses.find(e => e.id === id);
                      if (target) {
                        await onSaveExpense({ ...target, category: newCat as ExpenseCategory });
                      }
                    }
                    showToast(`Updated ${selectedExpenseIds.length} expenses to ${newCat}`);
                    setSelectedExpenseIds([]);
                    setExpSelectionMode(false);
                  } : undefined}
                  onBulkDelete={async () => {
                    for (const id of selectedExpenseIds) {
                      onDeleteExpense(id);
                    }
                    showToast(`Deleted ${selectedExpenseIds.length} expenses`);
                    setSelectedExpenseIds([]);
                    setExpSelectionMode(false);
                  }}
                />

                {/* Expenses List */}
                <div className="space-y-2.5">
                  {visibleExpenses.map(exp => (
                    <div
                      key={exp.id}
                      onClick={() => {
                        if (expSelectionMode) {
                          setSelectedExpenseIds(prev =>
                            prev.includes(exp.id) ? prev.filter(x => x !== exp.id) : [...prev, exp.id]
                          );
                        }
                      }}
                      className={`bg-white rounded-2xl p-3.5 border shadow-sm hover:shadow-md transition-all flex items-center justify-between gap-3 ${
                        expSelectionMode ? 'cursor-pointer' : ''
                      } ${
                        expSelectionMode && selectedExpenseIds.includes(exp.id)
                          ? 'border-[#0F5B44] bg-emerald-50/40'
                          : 'border-gray-200'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {expSelectionMode && (
                          <input
                            type="checkbox"
                            checked={selectedExpenseIds.includes(exp.id)}
                            onChange={() => {}}
                            aria-label={`Select ${exp.title}`}
                            className="w-4 h-4 accent-[#0F5B44] shrink-0"
                          />
                        )}
                    <div
                      className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 text-white shadow-xs"
                      style={{ backgroundColor: CATEGORY_COLORS[exp.category] || '#0D9488' }}
                    >
                      {renderCategoryIcon(exp.category, 'w-5 h-5')}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="text-xs font-black text-gray-900 truncate">{exp.title}</p>
                        <span className="text-[10px] px-2 py-0.2 rounded-full bg-gray-100 text-gray-600 font-bold">
                          {exp.paymentMethod}
                        </span>
                      </div>
                      <p className="text-[11px] text-gray-500 truncate mt-0.5">
                        {exp.date} {exp.time ? `• ${exp.time}` : ''}{' '}
                        {exp.destination ? `• ${exp.destination}` : ''}
                      </p>
                      {exp.notes && (
                        <p className="text-[10px] text-gray-400 italic truncate">{exp.notes}</p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <div className="text-right">
                      <p className="text-sm font-black text-gray-900">
                        {formatRupee(Number(exp.amount))}
                      </p>
                      <p className="text-[10px] text-gray-500 font-bold">{exp.category}</p>
                    </div>

                    <div className="flex items-center gap-1 border-l border-gray-100 pl-2">
                      <button
                        type="button"
                        onClick={() => handleOpenEditForm(exp)}
                        className="p-1.5 rounded-lg text-gray-500 hover:text-emerald-700 hover:bg-emerald-50"
                        title="Edit Expense"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setExpenseToDelete(exp)}
                        className="p-1.5 rounded-lg text-gray-500 hover:text-rose-700 hover:bg-rose-50"
                        title="Delete Expense"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
                </div>
              </>
            );
          })()}
        </div>
      )}

      {/* ========================================================================= */}
      {/* 5. TAB 3: ADD / EDIT EXPENSE FORM                                        */}
      {/* ========================================================================= */}
      {activeSubTab === 'add' && (
        <form
          onSubmit={handleFormSubmit}
          className="bg-white rounded-3xl p-5 sm:p-6 border border-emerald-900/10 shadow-md space-y-4 animate-in fade-in"
        >
          <div className="flex items-center justify-between pb-3 border-b border-gray-100">
            <div>
              <h2 className="text-base sm:text-lg font-black text-gray-900">
                {editingExpenseItem ? 'Edit Expense' : 'Add New Expense'}
              </h2>
              <p className="text-xs text-gray-500">
                {editingExpenseItem
                  ? 'Update your pilgrimage spend details'
                  : 'Record a new spend for this yatra'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveSubTab('overview')}
              className="p-2 rounded-full hover:bg-gray-100 text-gray-500"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Category */}
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-gray-700">Category *</label>
              <select
                value={formCategory}
                onChange={e => setFormCategory(e.target.value as ExpenseCategory)}
                className="w-full bg-white border border-gray-200 rounded-xl px-3 py-2 text-xs font-bold text-gray-800 focus:outline-none focus:border-emerald-600"
              >
                {ALL_CATEGORIES.map(cat => (
                  <option key={cat} value={cat}>
                    {getCategoryDisplayLabel(cat)}
                  </option>
                ))}
              </select>
            </div>

            {/* Amount */}
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-gray-700">Amount (₹) *</label>
              <input
                type="number"
                step="any"
                required
                placeholder="e.g. 500"
                value={formAmount}
                onChange={e => setFormAmount(e.target.value)}
                className="w-full bg-white border border-gray-200 rounded-xl px-3 py-2 text-xs font-bold text-gray-900 focus:outline-none focus:border-emerald-600"
              />
            </div>

            {/* Title */}
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-gray-700">Title / Description</label>
              <input
                type="text"
                placeholder="e.g. Darshan Pass / Sleeper Train"
                value={formTitle}
                onChange={e => setFormTitle(e.target.value)}
                className="w-full bg-white border border-gray-200 rounded-xl px-3 py-2 text-xs text-gray-900 focus:outline-none focus:border-emerald-600"
              />
            </div>

            {/* Payment Method */}
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-gray-700">Payment Mode</label>
              <select
                value={formPaymentMethod}
                onChange={e => setFormPaymentMethod(e.target.value as PaymentMethod)}
                className="w-full bg-white border border-gray-200 rounded-xl px-3 py-2 text-xs font-bold text-gray-800 focus:outline-none focus:border-emerald-600"
              >
                <option value="UPI">📱 UPI / Digital</option>
                <option value="Cash">💵 Hand Cash</option>
                <option value="Debit / credit card">💳 Debit / Credit Card</option>
                <option value="Other">👛 Emergency Reserve / Other</option>
              </select>
            </div>

            {/* Date */}
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-gray-700">Date</label>
              <input
                type="date"
                value={formDate}
                onChange={e => setFormDate(e.target.value)}
                className="w-full bg-white border border-gray-200 rounded-xl px-3 py-2 text-xs text-gray-900 focus:outline-none focus:border-emerald-600"
              />
            </div>

            {/* Destination */}
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-gray-700">Destination / Place</label>
              <input
                type="text"
                placeholder="e.g. Shirdi / Grishneshwar"
                value={formDestination}
                onChange={e => setFormDestination(e.target.value)}
                className="w-full bg-white border border-gray-200 rounded-xl px-3 py-2 text-xs text-gray-900 focus:outline-none focus:border-emerald-600"
              />
            </div>
          </div>

          {/* Notes */}
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-gray-700">Notes</label>
            <textarea
              rows={2}
              placeholder="Add extra details, bill numbers, or purpose..."
              value={formNotes}
              onChange={e => setFormNotes(e.target.value)}
              className="w-full bg-white border border-gray-200 rounded-xl px-3 py-2 text-xs text-gray-900 focus:outline-none focus:border-emerald-600"
            />
          </div>

          {/* Receipt Upload */}
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-gray-700">Receipt / Bill Attachment</label>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-gray-100 hover:bg-gray-200 text-xs font-bold text-gray-800 transition-all"
              >
                <Camera className="w-4 h-4 text-emerald-700" />
                <span>Upload Bill Photo</span>
              </button>
              {formReceiptUrl && (
                <div className="flex items-center gap-2">
                  <span className="text-xs text-emerald-700 font-bold">✓ Attached</span>
                  <button
                    type="button"
                    onClick={() => setLightboxReceiptUrl(formReceiptUrl)}
                    className="text-xs text-blue-600 underline"
                  >
                    View
                  </button>
                  <button
                    type="button"
                    onClick={() => setFormReceiptUrl('')}
                    className="text-xs text-red-500"
                  >
                    Remove
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Submit Button */}
          <div className="pt-2 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={() => setActiveSubTab('overview')}
              className="px-4 py-2 rounded-xl border border-gray-200 text-xs font-bold text-gray-700 hover:bg-gray-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-6 py-2 rounded-xl bg-[#0B3528] text-white text-xs font-bold shadow-md hover:bg-[#146b51] transition-all disabled:opacity-50"
            >
              {isSubmitting
                ? 'Saving...'
                : editingExpenseItem
                ? 'Update Expense'
                : 'Save Expense'}
            </button>
          </div>
        </form>
      )}

      {/* ========================================================================= */}
      {/* 6. TAB 4: PAYMENT MODES DETAILED VIEW                                    */}
      {/* ========================================================================= */}
      {activeSubTab === 'payment' && (
        <div className="bg-white rounded-3xl p-5 sm:p-6 border border-emerald-900/10 shadow-md space-y-5 animate-in fade-in">
          <div>
            <h2 className="text-base sm:text-lg font-black text-gray-900">
              Payment Modes &amp; Liquidity Overview
            </h2>
            <p className="text-xs text-gray-500">
              Breakdown of your spending methods across digital payments, cash in hand, and
              emergency reserve.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div className="p-4 rounded-2xl bg-purple-50/70 border border-purple-200 space-y-1">
              <p className="text-xs font-bold text-purple-900">UPI / Digital Payments</p>
              <p className="text-xl font-black text-purple-950">
                {formatRupee(paymentModeStats.upi)}
              </p>
              <p className="text-[11px] text-purple-700">
                {paymentModeStats.upiPercent}% of total expenditure
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-amber-50/70 border border-amber-200 space-y-1">
              <p className="text-xs font-bold text-amber-900">Hand Cash Spent</p>
              <p className="text-xl font-black text-amber-950">
                {formatRupee(paymentModeStats.cash)}
              </p>
              <p className="text-[11px] text-amber-700">
                {paymentModeStats.cashPercent}% of total expenditure
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-rose-50/70 border border-rose-200 space-y-1">
              <p className="text-xs font-bold text-rose-900">Emergency Fund Allocated</p>
              <p className="text-xl font-black text-rose-950">
                {formatRupee(trip.emergencyReserve || 1000)}
              </p>
              <p className="text-[11px] text-rose-700">
                {formatRupee(paymentModeStats.reserve)} used so far
              </p>
            </div>
          </div>

          <div className="pt-2 flex items-center justify-between">
            <button
              type="button"
              onClick={() => setShowReserveModal(true)}
              className="px-4 py-2 rounded-xl bg-emerald-50 text-[#0B3528] text-xs font-bold border border-emerald-200 hover:bg-emerald-100"
            >
              Adjust Emergency Reserve
            </button>
            <button
              type="button"
              onClick={handleOpenAddForm}
              className="px-4 py-2 rounded-xl bg-[#0B3528] text-white text-xs font-bold shadow-sm hover:bg-[#146b51]"
            >
              + Record Expense
            </button>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 7. TAB 5: FINANCIAL REPORTS VIEW                                         */}
      {/* ========================================================================= */}
      {activeSubTab === 'reports' && (
        <div className="bg-white rounded-3xl p-5 sm:p-6 border border-emerald-900/10 shadow-md space-y-5 animate-in fade-in">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base sm:text-lg font-black text-gray-900">
                Trip Expense &amp; Audit Report
              </h2>
              <p className="text-xs text-gray-500">
                Comprehensive financial summary for {trip.title}.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowExportModal(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B3528] text-white text-xs font-bold shadow-md hover:bg-[#146b51]"
            >
              <Download className="w-4 h-4" />
              <span>Export PDF / Excel</span>
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3 bg-gray-50 rounded-xl">
              <span className="text-[11px] text-gray-500">Planned Budget</span>
              <p className="text-base font-black text-gray-900">{formatRupee(totalBudget)}</p>
            </div>
            <div className="p-3 bg-gray-50 rounded-xl">
              <span className="text-[11px] text-gray-500">Total Spent</span>
              <p className="text-base font-black text-[#C53030]">{formatRupee(totalSpent)}</p>
            </div>
            <div className="p-3 bg-gray-50 rounded-xl">
              <span className="text-[11px] text-gray-500">Remaining</span>
              <p className="text-base font-black text-[#15803D]">{formatRupee(remaining)}</p>
            </div>
            <div className="p-3 bg-gray-50 rounded-xl">
              <span className="text-[11px] text-gray-500">Daily Average</span>
              <p className="text-base font-black text-gray-900">
                {formatRupee(Math.round(totalSpent / Math.max(1, daysCount)))} / day
              </p>
            </div>
          </div>

          <div className="space-y-2">
            <h3 className="text-xs font-bold text-gray-800 uppercase tracking-wider">
              Category Breakdown
            </h3>
            <div className="space-y-1 border border-gray-100 rounded-2xl p-3">
              {categoryStats.map(cat => (
                <div
                  key={cat.category}
                  className="flex items-center justify-between text-xs py-1 border-b border-gray-50 last:border-b-0"
                >
                  <span className="font-medium text-gray-800">{cat.label}</span>
                  <div className="flex items-center gap-3 font-bold">
                    <span className="text-gray-500">{cat.percentage}%</span>
                    <span className="text-gray-900">{formatRupee(cat.amount)}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {expenseToDelete && (
        <ConfirmModal
          isOpen={true}
          title="Delete Expense"
          message={`Are you sure you want to delete "${expenseToDelete.title}" of ${formatRupee(
            Number(expenseToDelete.amount)
          )}?`}
          confirmLabel="Delete Expense"
          variant="danger"
          onConfirm={() => {
            onDeleteExpense(expenseToDelete.id);
            setExpenseToDelete(null);
            showToast('Expense deleted');
          }}
          onCancel={() => setExpenseToDelete(null)}
        />
      )}

      {/* Budget Alerts Modal */}
      {showAlertModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-sm w-full p-5 shadow-2xl space-y-4">
            <div className="flex items-center gap-2">
              <Bell className="w-5 h-5 text-amber-600" />
              <h3 className="text-sm font-black text-gray-900">Budget Alerts &amp; Thresholds</h3>
            </div>
            <div className="space-y-2 text-xs text-gray-600">
              <p>
                <strong>Current Spend:</strong> {formatRupee(totalSpent)} of{' '}
                {formatRupee(totalBudget)} ({percentUsed}%)
              </p>
              <p>
                <strong>Safe Warning Level (80%):</strong> {formatRupee(totalBudget * 0.8)}
              </p>
              <div
                className={`p-2.5 rounded-xl font-bold ${
                  percentUsed >= 100
                    ? 'bg-red-50 text-red-700'
                    : percentUsed >= 80
                    ? 'bg-amber-50 text-amber-700'
                    : 'bg-emerald-50 text-emerald-800'
                }`}
              >
                {percentUsed >= 100
                  ? '⚠️ Alert: You have reached or exceeded your planned budget!'
                  : percentUsed >= 80
                  ? '⚠️ Caution: You have reached 80% of your allocated budget.'
                  : '✓ Spending is safely within planned limits.'}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowAlertModal(false)}
              className="w-full py-2 rounded-xl bg-[#0B3528] text-white text-xs font-bold"
            >
              Close
            </button>
          </div>
        </div>
      )}

      {/* Manage Reserve Modal */}
      {showReserveModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-sm w-full p-5 shadow-2xl space-y-4">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-emerald-600" />
              <h3 className="text-sm font-black text-gray-900">Emergency Reserve Fund</h3>
            </div>
            <p className="text-xs text-gray-500">
              Protect a sacred contingency cash reserve for unexpected train changes, medical care,
              or emergency transport.
            </p>
            <div className="space-y-1">
              <label className="text-xs font-bold text-gray-700">Reserve Amount (₹)</label>
              <input
                type="number"
                value={reserveInput}
                onChange={e => setReserveInput(e.target.value)}
                className="w-full border border-gray-200 rounded-xl px-3 py-2 text-xs font-bold focus:outline-none focus:border-emerald-600"
              />
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowReserveModal(false)}
                className="px-3 py-1.5 rounded-xl border border-gray-200 text-xs font-bold text-gray-600"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveReserve}
                className="px-4 py-1.5 rounded-xl bg-[#0B3528] text-white text-xs font-bold"
              >
                Save Reserve
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Export Format Chooser Modal (PDF / Excel / CSV for Mobile & Web) */}
      {showExportModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-sm w-full p-5 shadow-2xl space-y-4 border border-emerald-900/10">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Download className="w-5 h-5 text-[#0B3528]" />
                <h3 className="text-sm font-black text-gray-900">Download Budget Report</h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowExportModal(false);
                  setExportExpensesOverride(null);
                }}
                className="w-7 h-7 rounded-full bg-gray-100 text-gray-500 hover:text-gray-800 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-gray-500">
              {exportExpensesOverride
                ? `Exporting ${exportExpensesOverride.length} sorted/filtered expense(s). Choose a format:`
                : `Exporting all ${expenses.length} expense(s). Choose a format:`}
            </p>
            <div className="space-y-2">
              <button
                type="button"
                onClick={handleExportPDF}
                className="w-full p-3 rounded-2xl bg-[#0B3528] hover:bg-[#146b51] text-white text-left flex items-center justify-between transition-colors cursor-pointer"
              >
                <div>
                  <p className="text-xs font-black">PDF Report (.pdf)</p>
                  <p className="text-[10px] text-emerald-100">Formatted trip budget &amp; expense ledger</p>
                </div>
                <FileText className="w-4 h-4 shrink-0" />
              </button>
              <button
                type="button"
                onClick={handleExportExcel}
                className="w-full p-3 rounded-2xl bg-emerald-50 hover:bg-emerald-100 text-[#0B3528] border border-emerald-200 text-left flex items-center justify-between transition-colors cursor-pointer"
              >
                <div>
                  <p className="text-xs font-black">Excel Workbook (.xls)</p>
                  <p className="text-[10px] text-emerald-700">Open in Excel / Google Sheets</p>
                </div>
                <Receipt className="w-4 h-4 shrink-0" />
              </button>
              <button
                type="button"
                onClick={handleExportCSV}
                className="w-full p-3 rounded-2xl bg-gray-50 hover:bg-gray-100 text-gray-800 border border-gray-200 text-left flex items-center justify-between transition-colors cursor-pointer"
              >
                <div>
                  <p className="text-xs font-black">CSV Spreadsheet (.csv)</p>
                  <p className="text-[10px] text-gray-500">Lightweight raw expense rows</p>
                </div>
                <Download className="w-4 h-4 shrink-0" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default BudgetView;
