import { useState, useMemo, useEffect } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Handshake, Target, CalendarClock, Plus, Trash2, CheckCircle2,
  X, ArrowUpRight, ArrowDownLeft, Sparkles, Clock, PieChart,
  ChevronLeft, ChevronRight, Pencil, AlertTriangle, History, Copy, Package, TrendingUp,
} from 'lucide-react';
import {
  db, addDebt, updateDebt, deleteDebt, payDebtInstallment,
  addGoal, updateGoal, deleteGoal, topupGoal, addTransaction,
  setCategoryBudget, copyCategoryBudgets, deleteCategoryWithBudgets,
  payRecurringBill, normalizeItemName, createItem,
} from '../db/database';
import {
  formatRupiah, formatDateShort, getIcon, CATEGORY_ICON_OPTIONS,
} from '../utils/format';
import {
  getTodayStr, getCurrentPeriodKey, shiftMonthKey, getPeriodRange, normalizeStartDay,
  formatPeriodPickerLabel, formatPeriodRangeLabel,
} from '../utils/period';
import {
  normalizeRecurring, isRecurringPaid, getRecurringPeriodKey, getRecurringScheduleLabel,
  getRecurringNextDue, formatDaysUntil, WEEKDAY_NAMES, MONTH_NAMES,
} from '../utils/analytics';
import {
  getLatestComparablePrice, calcPercentChange, formatPercentId, SERVICE_UNIT_OPTIONS,
  ALL_UNIT_OPTIONS, canonicalUnit,
} from '../utils/priceAnalytics';
import BudgetItemsSheet from '../components/BudgetItemsSheet';
import PriceMonitorTab from '../components/PriceMonitorTab';

const GOAL_COLORS = ['#06b6d4', '#10b981', '#8b5cf6', '#f59e0b', '#ec4899', '#3b82f6'];
const BUDGET_COLORS = ['#f43f5e', '#f59e0b', '#06b6d4', '#8b5cf6', '#10b981', '#ec4899'];
const BUDGET_QUICK_AMOUNTS = [
  { label: '+100rb', value: 100000 },
  { label: '+250rb', value: 250000 },
  { label: '+500rb', value: 500000 },
  { label: '+1jt', value: 1000000 },
];
const WEEKDAY_OPTIONS = [1, 2, 3, 4, 5, 6, 0].map((v) => ({
  value: v,
  label: WEEKDAY_NAMES[v],
}));

export default function PlanPage({ initialTab = 'budget' }) {
  const wallets = useLiveQuery(() => db.wallets.toArray()) || [];
  const categories = useLiveQuery(() => db.categories.toArray()) || [];
  const transactions = useLiveQuery(() => db.transactions.toArray()) || [];
  const debts = useLiveQuery(() => db.debts.orderBy('createdAt').reverse().toArray()) || [];
  const goals = useLiveQuery(() => db.goals.orderBy('createdAt').reverse().toArray()) || [];
  const recurring = useLiveQuery(() => db.recurring.toArray()) || [];
  const debtPayments = useLiveQuery(() => db.debtPayments.toArray()) || [];
  const goalTopups = useLiveQuery(() => db.goalTopups.toArray()) || [];
  const hideSetting = useLiveQuery(() => db.settings.get('hideBalance'));
  const paydaySetting = useLiveQuery(() => db.settings.get('paydayDay'));
  const priceThresholdSetting = useLiveQuery(() => db.settings.get('priceAlertThresholdPct'), []);
  const masterItemsQuery = useLiveQuery(() => db.items.toArray(), []);
  const allPriceRecordsQuery = useLiveQuery(() => db.priceRecords.toArray(), []);

  const hideBalance = hideSetting?.value || false;
  const priceAlertThreshold = Math.max(1, Number(priceThresholdSetting?.value ?? 10) || 10);
  const masterItems = useMemo(() => masterItemsQuery || [], [masterItemsQuery]);
  const allPriceRecords = useMemo(() => allPriceRecordsQuery || [], [allPriceRecordsQuery]);
  const todayStr = getTodayStr();
  const startDay = normalizeStartDay(paydaySetting?.value ?? 1);
  const currentPeriod = getCurrentPeriodKey(startDay);

  const [subTab, setSubTab] = useState(initialTab);
  const [budgetPeriod, setBudgetPeriod] = useState(() => getCurrentPeriodKey(1));
  const [budgetFilter, setBudgetFilter] = useState('all');
  const [budgetNotice, setBudgetNotice] = useState('');
  const [debtFilter, setDebtFilter] = useState('active');
  const [expandedDebtHistory, setExpandedDebtHistory] = useState(null);
  const [expandedGoalHistory, setExpandedGoalHistory] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(null); // { kind, id }
  const [itemsSheetCatId, setItemsSheetCatId] = useState(null);

  useEffect(() => {
    if (initialTab) setSubTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    setBudgetPeriod(getCurrentPeriodKey(startDay));
  }, [startDay]);

  const budgetRows = useLiveQuery(
    () => db.categoryBudgets.where('month').equals(budgetPeriod).toArray(),
    [budgetPeriod]
  ) || [];

  const periodBudgetItemsQuery = useLiveQuery(
    () => db.budgetItems.where('month').equals(budgetPeriod).toArray(),
    [budgetPeriod]
  );

  const budgetItemSummaryByCat = useMemo(() => {
    const map = {};
    for (const bi of periodBudgetItemsQuery || []) {
      if (bi.archived) continue;
      const cid = Number(bi.categoryId);
      if (!map[cid]) map[cid] = { count: 0, plannedTotal: 0 };
      map[cid].count += 1;
      map[cid].plannedTotal += Math.round(
        (Number(bi.plannedQty) || 0) * (Number(bi.estimatedUnitPrice) || 0)
      );
    }
    return map;
  }, [periodBudgetItemsQuery]);

  const budgetMap = useMemo(() => {
    const map = {};
    for (const row of budgetRows) map[Number(row.categoryId)] = Number(row.amount) || 0;
    return map;
  }, [budgetRows]);

  // Modal state
  const [modalMode, setModalMode] = useState(null);
  const [selectedItem, setSelectedItem] = useState(null);
  const [error, setError] = useState('');

  // Form states
  const [budgetForm, setBudgetForm] = useState({
    categoryId: '',
    name: '',
    amount: '',
    color: '#f43f5e',
    icon: 'ShoppingBag',
  });
  const [newBudgetCatForm, setNewBudgetCatForm] = useState({
    mode: 'new',
    categoryId: '',
    name: '',
    amount: '',
    color: '#f43f5e',
    icon: 'ShoppingBag',
  });
  const [debtForm, setDebtForm] = useState({
    type: 'payable', person: '', amount: '', dueDate: '', note: '', syncWallet: true, walletId: '',
  });
  const [payForm, setPayForm] = useState({
    amount: '', syncWallet: true, walletId: '', date: '', note: '',
  });
  const [goalForm, setGoalForm] = useState({
    name: '', targetAmount: '', savedAmount: '', deadline: '', color: '#06b6d4',
  });
  const [topupForm, setTopupForm] = useState({
    amount: '', syncWallet: true, walletId: '', date: '', note: '',
  });
  const [recForm, setRecForm] = useState({
    name: '', type: 'expense', amount: '', cycle: 'monthly',
    dueDay: '1', dueMonth: '1', dueWeekday: '1',
    walletId: '', categoryId: '',
    priceTrackingMode: 'variable_bill',
    unit: 'bulan',
  });
  const [payRecForm, setPayRecForm] = useState({
    amount: '',
    date: '',
    recordPrice: true,
    trackingKind: 'variable_bill',
    qty: '1',
    unit: 'bulan',
  });
  const [masterItemForm, setMasterItemForm] = useState({
    name: '',
    type: 'goods',
    unit: 'pcs',
    categoryId: '',
    priceTrackingMode: 'unit_price',
  });

  const defaultWalletId = wallets[0]?.id ? String(wallets[0].id) : '';
  const expenseCategories = useMemo(
    () => categories.filter((c) => c.type === 'expense'),
    [categories]
  );
  const defaultExpCatId = expenseCategories[0]?.id ? String(expenseCategories[0].id) : '';

  const walletMap = useMemo(
    () => Object.fromEntries(wallets.map((w) => [w.id, w])),
    [wallets]
  );

  const debtPaymentsByDebt = useMemo(() => {
    const map = {};
    for (const p of debtPayments) {
      if (!map[p.debtId]) map[p.debtId] = [];
      map[p.debtId].push(p);
    }
    for (const key of Object.keys(map)) {
      map[key].sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
    }
    return map;
  }, [debtPayments]);

  const goalTopupsByGoal = useMemo(() => {
    const map = {};
    for (const p of goalTopups) {
      if (!map[p.goalId]) map[p.goalId] = [];
      map[p.goalId].push(p);
    }
    for (const key of Object.keys(map)) {
      map[key].sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
    }
    return map;
  }, [goalTopups]);

  const budgetRange = useMemo(
    () => getPeriodRange(budgetPeriod, startDay),
    [budgetPeriod, startDay]
  );

  const {
    totalAllocated,
    totalBudgetedSpent,
    totalPeriodIncome,
    unallocatedIncome,
    budgetItems,
    filteredBudgetItems,
    overBudgetCount,
  } = useMemo(() => {
    const spentByCat = {};
    let periodInc = 0;

    for (const tx of transactions) {
      if (!tx.date) continue;
      if (tx.date < budgetRange.start || tx.date > budgetRange.end) continue;
      if (tx.type === 'expense' && tx.categoryId) {
        spentByCat[tx.categoryId] = (spentByCat[tx.categoryId] || 0) + (Number(tx.amount) || 0);
      } else if (tx.type === 'income') {
        periodInc += Number(tx.amount) || 0;
      }
    }

    const items = expenseCategories
      .map((cat) => {
        const budget = budgetMap[cat.id] || 0;
        const spent = spentByCat[cat.id] || 0;
        const ratio = budget > 0 ? (spent / budget) * 100 : 0;
        const isOver = budget > 0 && spent > budget;
        const isWarn = budget > 0 && ratio >= 80 && !isOver;

        return {
          ...cat,
          budget,
          spent,
          remaining: budget - spent,
          ratio,
          isOver,
          isWarn,
        };
      })
      .sort((a, b) => {
        if (a.budget > 0 && b.budget === 0) return -1;
        if (a.budget === 0 && b.budget > 0) return 1;
        return b.ratio - a.ratio || b.budget - a.budget;
      });

    const allocated = items.reduce((sum, item) => sum + (item.budget > 0 ? item.budget : 0), 0);
    const budgetedSpent = items.reduce((sum, item) => sum + (item.budget > 0 ? item.spent : 0), 0);
    const overCount = items.filter((item) => item.isOver).length;

    const filtered = items.filter((item) => {
      if (budgetFilter === 'active') return item.budget > 0;
      if (budgetFilter === 'warn') return item.isOver || item.isWarn;
      return true;
    });

    return {
      totalAllocated: allocated,
      totalBudgetedSpent: budgetedSpent,
      totalPeriodIncome: periodInc,
      unallocatedIncome: periodInc - allocated,
      budgetItems: items,
      filteredBudgetItems: filtered,
      overBudgetCount: overCount,
    };
  }, [expenseCategories, transactions, budgetRange, budgetFilter, budgetMap]);

  const { totalPayable, totalReceivable, filteredDebts } = useMemo(() => {
    let payable = 0;
    let receivable = 0;
    for (const d of debts) {
      const rem = Math.max(0, d.amount - (d.paidAmount || 0));
      if (d.status !== 'paid') {
        if (d.type === 'payable') payable += rem;
        else receivable += rem;
      }
    }
    const list = debts.filter((d) =>
      debtFilter === 'active' ? d.status !== 'paid' : d.status === 'paid'
    );
    return { totalPayable: payable, totalReceivable: receivable, filteredDebts: list };
  }, [debts, debtFilter]);

  const { totalSaved, totalTarget } = useMemo(() => {
    return goals.reduce(
      (acc, g) => ({
        totalSaved: acc.totalSaved + (g.savedAmount || 0),
        totalTarget: acc.totalTarget + (g.targetAmount || 0),
      }),
      { totalSaved: 0, totalTarget: 0 }
    );
  }, [goals]);

  const sortedRecurring = useMemo(
    () =>
      [...recurring].sort((a, b) => {
        const da = Number(normalizeRecurring(a).dueDay) || 0;
        const db_ = Number(normalizeRecurring(b).dueDay) || 0;
        return da - db_ || String(a.name || '').localeCompare(String(b.name || ''));
      }),
    [recurring]
  );

  const closeModal = () => {
    setModalMode(null);
    setSelectedItem(null);
    setError('');
  };

  // --- HANDLERS ALOKASI BUDGET (PER PERIODE) ---
  const openEditBudget = (cat) => {
    setSelectedItem(cat);
    setBudgetForm({
      categoryId: String(cat.id),
      name: cat.name || '',
      amount: cat.budget ? String(cat.budget) : '',
      color: cat.color || '#f43f5e',
      icon: cat.icon || 'ShoppingBag',
    });
    setError('');
    setModalMode('editBudget');
  };

  const openAddBudgetModal = () => {
    const unbudgeted = expenseCategories.find((c) => !(budgetMap[c.id] > 0));
    setNewBudgetCatForm({
      mode: 'new',
      categoryId: unbudgeted ? String(unbudgeted.id) : defaultExpCatId,
      name: '',
      amount: '',
      color: '#f43f5e',
      icon: 'ShoppingBag',
    });
    setError('');
    setModalMode('addBudgetCat');
  };

  const handleSaveEditBudget = async (e) => {
    e.preventDefault();
    const trimmedName = budgetForm.name.trim();
    if (!trimmedName) {
      setError('Nama anggaran tidak boleh kosong.');
      return;
    }
    const numeric = Number(budgetForm.amount) || 0;
    await db.categories.update(selectedItem.id, {
      name: trimmedName,
      color: budgetForm.color || selectedItem.color || '#f43f5e',
      icon: budgetForm.icon || selectedItem.icon || 'ShoppingBag',
    });
    await setCategoryBudget(budgetPeriod, selectedItem.id, numeric);
    closeModal();
  };

  const handleResetBudget = async () => {
    if (!selectedItem) return;
    await setCategoryBudget(budgetPeriod, selectedItem.id, 0);
    closeModal();
  };

  const handleDeleteBudgetCategory = async () => {
    if (!selectedItem) return;
    const usedCount = await db.transactions
      .where('categoryId')
      .equals(selectedItem.id)
      .count();
    if (usedCount > 0) {
      setError(
        `Tidak bisa dihapus permanen karena masih dipakai di ${usedCount} transaksi. Gunakan "Reset Batas" jika hanya ingin menghapus alokasi periode ini.`
      );
      return;
    }
    await deleteCategoryWithBudgets(selectedItem.id);
    closeModal();
  };

  const handleSaveAddBudget = async (e) => {
    e.preventDefault();
    const numeric = Number(newBudgetCatForm.amount) || 0;

    if (newBudgetCatForm.mode === 'existing') {
      if (!newBudgetCatForm.categoryId) {
        setError('Pilih kategori terlebih dahulu.');
        return;
      }
      if (numeric <= 0) {
        setError('Masukkan nominal alokasi lebih dari 0.');
        return;
      }
      await setCategoryBudget(budgetPeriod, Number(newBudgetCatForm.categoryId), numeric);
    } else {
      if (!newBudgetCatForm.name.trim()) {
        setError('Nama anggaran wajib diisi.');
        return;
      }
      const newId = await db.categories.add({
        name: newBudgetCatForm.name.trim(),
        type: 'expense',
        color: newBudgetCatForm.color || '#f43f5e',
        icon: newBudgetCatForm.icon || 'ShoppingBag',
        budget: 0,
      });
      if (numeric > 0) await setCategoryBudget(budgetPeriod, newId, numeric);
    }
    closeModal();
  };

  const handleCopyPreviousBudgets = async () => {
    const prevPeriod = shiftMonthKey(budgetPeriod, -1);
    const count = await copyCategoryBudgets(prevPeriod, budgetPeriod);
    setBudgetNotice(
      count > 0
        ? `Berhasil menyalin ${count} alokasi dari periode sebelumnya.`
        : 'Tidak ada alokasi di periode sebelumnya untuk disalin.'
    );
    setTimeout(() => setBudgetNotice(''), 3500);
  };

  // --- HANDLERS HUTANG ---
  const openAddDebt = () => {
    setDebtForm({
      type: 'payable', person: '', amount: '', dueDate: '', note: '',
      syncWallet: true, walletId: defaultWalletId,
    });
    setError('');
    setModalMode('addDebt');
  };

  const openEditDebt = (debt) => {
    setSelectedItem(debt);
    setDebtForm({
      type: debt.type || 'payable',
      person: debt.person || '',
      amount: String(debt.amount || ''),
      dueDate: debt.dueDate || '',
      note: debt.note || '',
      syncWallet: false,
      walletId: defaultWalletId,
    });
    setError('');
    setModalMode('editDebt');
  };

  const openPayDebt = (debt) => {
    const rem = Math.max(0, debt.amount - (debt.paidAmount || 0));
    setSelectedItem(debt);
    setPayForm({
      amount: String(rem),
      syncWallet: true,
      walletId: defaultWalletId,
      date: todayStr,
      note: '',
    });
    setError('');
    setModalMode('payDebt');
  };

  const handleSaveDebt = async (e) => {
    e.preventDefault();
    try {
      if (modalMode === 'editDebt' && selectedItem) {
        await updateDebt(selectedItem.id, {
          type: debtForm.type,
          person: debtForm.person,
          amount: Number(debtForm.amount),
          dueDate: debtForm.dueDate,
          note: debtForm.note,
        });
      } else {
        await addDebt({
          ...debtForm,
          amount: Number(debtForm.amount),
          walletId: debtForm.walletId || defaultWalletId,
        });
      }
      closeModal();
    } catch (err) {
      setError(err.message);
    }
  };

  const handlePayDebt = async (e) => {
    e.preventDefault();
    try {
      await payDebtInstallment({
        debtId: selectedItem.id,
        amount: Number(payForm.amount),
        syncWallet: payForm.syncWallet,
        walletId: payForm.walletId || defaultWalletId,
        date: payForm.date || todayStr,
        note: payForm.note,
      });
      closeModal();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleDeleteDebt = async (id) => {
    await deleteDebt(id);
    if (expandedDebtHistory === id) setExpandedDebtHistory(null);
    setConfirmDelete(null);
  };

  // --- HANDLERS TARGET TABUNGAN ---
  const openAddGoal = () => {
    setGoalForm({ name: '', targetAmount: '', savedAmount: '', deadline: '', color: '#06b6d4' });
    setError('');
    setModalMode('addGoal');
  };

  const openEditGoal = (goal) => {
    setSelectedItem(goal);
    setGoalForm({
      name: goal.name || '',
      targetAmount: String(goal.targetAmount || ''),
      savedAmount: String(goal.savedAmount || ''),
      deadline: goal.deadline || '',
      color: goal.color || '#06b6d4',
    });
    setError('');
    setModalMode('editGoal');
  };

  const openTopupGoal = (goal) => {
    setSelectedItem(goal);
    setTopupForm({
      amount: '',
      syncWallet: true,
      walletId: defaultWalletId,
      date: todayStr,
      note: '',
    });
    setError('');
    setModalMode('topupGoal');
  };

  const handleSaveGoal = async (e) => {
    e.preventDefault();
    try {
      if (modalMode === 'editGoal' && selectedItem) {
        await updateGoal(selectedItem.id, {
          name: goalForm.name,
          targetAmount: Number(goalForm.targetAmount),
          deadline: goalForm.deadline,
          color: goalForm.color,
        });
      } else {
        await addGoal({
          ...goalForm,
          targetAmount: Number(goalForm.targetAmount),
          savedAmount: Number(goalForm.savedAmount || 0),
        });
      }
      closeModal();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleTopupGoal = async (e) => {
    e.preventDefault();
    try {
      await topupGoal({
        goalId: selectedItem.id,
        amount: Number(topupForm.amount),
        syncWallet: topupForm.syncWallet,
        walletId: topupForm.walletId || defaultWalletId,
        date: topupForm.date || todayStr,
        note: topupForm.note,
      });
      closeModal();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleDeleteGoal = async (id) => {
    await deleteGoal(id);
    if (expandedGoalHistory === id) setExpandedGoalHistory(null);
    setConfirmDelete(null);
  };

  // --- HANDLERS TAGIHAN RUTIN ---
  const openAddRecurring = () => {
    setRecForm({
      name: '', type: 'expense', amount: '', cycle: 'monthly',
      dueDay: '1', dueMonth: '1', dueWeekday: '1',
      walletId: defaultWalletId, categoryId: defaultExpCatId,
      priceTrackingMode: 'variable_bill',
      unit: 'bulan',
    });
    setError('');
    setModalMode('addRecurring');
  };

  const openEditRecurring = (item) => {
    const norm = normalizeRecurring(item);
    setSelectedItem(item);
    setRecForm({
      name: item.name || '',
      type: item.type || 'expense',
      amount: String(item.amount || ''),
      cycle: norm.cycle,
      dueDay: String(norm.dueDay),
      dueMonth: String(norm.dueMonth),
      dueWeekday: String(norm.dueWeekday),
      walletId: item.walletId ? String(item.walletId) : defaultWalletId,
      categoryId: item.categoryId ? String(item.categoryId) : '',
      priceTrackingMode: item.priceTrackingMode || 'variable_bill',
      unit: item.unit || (norm.cycle === 'yearly' ? 'tahun' : norm.cycle === 'weekly' ? 'minggu' : 'bulan'),
    });
    setError('');
    setModalMode('editRecurring');
  };

  const handleSaveRecurring = async (e) => {
    e.preventDefault();
    if (!recForm.name.trim() || !Number(recForm.amount)) {
      setError('Nama dan nominal wajib diisi.');
      return;
    }
    const defaultUnit =
      recForm.cycle === 'yearly' ? 'tahun' : recForm.cycle === 'weekly' ? 'minggu' : 'bulan';
    const payload = {
      name: recForm.name.trim(),
      type: recForm.type,
      amount: Number(recForm.amount),
      cycle: recForm.cycle,
      dueDay: Math.min(31, Math.max(1, Number(recForm.dueDay) || 1)),
      dueMonth: Math.min(12, Math.max(1, Number(recForm.dueMonth) || 1)),
      dueWeekday: Math.min(6, Math.max(0, Number(recForm.dueWeekday ?? 1))),
      walletId: Number(recForm.walletId || defaultWalletId),
      categoryId: recForm.categoryId ? Number(recForm.categoryId) : null,
      priceTrackingMode:
        recForm.type === 'expense'
          ? recForm.priceTrackingMode === 'unit_price'
            ? 'unit_price'
            : 'variable_bill'
          : null,
      unit: recForm.type === 'expense' ? String(recForm.unit || defaultUnit).trim() || defaultUnit : null,
    };

    if (modalMode === 'editRecurring' && selectedItem) {
      await db.recurring.update(selectedItem.id, payload);
    } else {
      await db.recurring.add({
        ...payload,
        lastPaidPeriod: '',
        lastPaidMonth: '',
        createdAt: new Date().toISOString(),
      });
    }
    closeModal();
  };

  const handlePayRecurring = async (item) => {
    const periodKey = getRecurringPeriodKey(item, todayStr);
    const norm = normalizeRecurring(item);

    // Pemasukan rutin tetap 1 klik langsung
    if (item.type === 'income') {
      await addTransaction({
        type: item.type,
        amount: item.amount,
        categoryId: item.categoryId,
        walletId: item.walletId || Number(defaultWalletId),
        date: todayStr,
        note: `Rutin: ${item.name}`,
        systemTag: 'recurring',
      });
      await db.recurring.update(item.id, {
        lastPaidPeriod: periodKey,
        ...(norm.cycle === 'monthly' ? { lastPaidMonth: periodKey } : {}),
      });
      return;
    }

    // Pengeluaran rutin: buka konfirmasi cepat agar nominal aktual & pantauan tagihan tercatat
    const defaultUnit =
      item.unit ||
      (norm.cycle === 'yearly' ? 'tahun' : norm.cycle === 'weekly' ? 'minggu' : 'bulan');
    setSelectedItem(item);
    setPayRecForm({
      amount: String(item.amount || ''),
      date: todayStr,
      recordPrice: true,
      trackingKind: item.priceTrackingMode || 'variable_bill',
      qty: '1',
      unit: defaultUnit,
    });
    setError('');
    setModalMode('payRecurring');
  };

  const handleConfirmPayRecurring = async (e) => {
    e.preventDefault();
    if (!selectedItem) return;
    const nominal = Number(payRecForm.amount);
    if (!nominal || nominal <= 0) {
      setError('Nominal pembayaran harus lebih dari 0.');
      return;
    }
    const qtyNum = Number(String(payRecForm.qty || '1').replace(',', '.')) || 1;
    const norm = normalizeRecurring(selectedItem);
    const payDate = payRecForm.date || todayStr;
    const periodKey = getRecurringPeriodKey(selectedItem, payDate);

    try {
      await payRecurringBill({
        recurringItem: selectedItem,
        amount: nominal,
        date: payDate,
        periodKey,
        cycle: norm.cycle,
        walletId: selectedItem.walletId || Number(defaultWalletId),
        categoryId: selectedItem.categoryId || null,
        recordPrice: Boolean(payRecForm.recordPrice),
        itemId: selectedItem.itemId || null,
        qty: payRecForm.trackingKind === 'variable_bill' ? 1 : qtyNum,
        unit: payRecForm.unit || 'bulan',
        trackingKind: payRecForm.trackingKind,
        merchant: selectedItem.name,
      });
      closeModal();
    } catch (err) {
      setError(err.message || 'Gagal mencatat pembayaran tagihan rutin.');
    }
  };

  const openAddMasterItem = () => {
    setMasterItemForm({
      name: '',
      type: 'goods',
      unit: 'pcs',
      categoryId: defaultExpCatId,
      priceTrackingMode: 'unit_price',
    });
    setError('');
    setModalMode('addMasterItem');
  };

  const handleSaveMasterItem = async (e) => {
    e.preventDefault();
    if (!masterItemForm.name.trim()) {
      setError('Nama barang/jasa wajib diisi.');
      return;
    }
    try {
      await createItem({
        name: masterItemForm.name.trim(),
        type: masterItemForm.type,
        unit: canonicalUnit(masterItemForm.unit || 'pcs'),
        categoryId: masterItemForm.categoryId ? Number(masterItemForm.categoryId) : null,
        priceTrackingMode: masterItemForm.priceTrackingMode,
      });
      closeModal();
    } catch (err) {
      setError(err.message || 'Gagal menambah barang/jasa.');
    }
  };

  const formatNumInput = (val) => (val ? Number(val).toLocaleString('id-ID') : '');
  const totalBudgetPct =
    totalAllocated > 0 ? Math.min(100, (totalBudgetedSpent / totalAllocated) * 100) : 0;
  const isTotalOver = totalAllocated > 0 && totalBudgetedSpent > totalAllocated;
  const recCategories = categories.filter((c) => c.type === recForm.type);

  const recSchedulePreview = getRecurringScheduleLabel({
    cycle: recForm.cycle,
    dueDay: Number(recForm.dueDay) || 1,
    dueMonth: Number(recForm.dueMonth) || 1,
    dueWeekday: Number(recForm.dueWeekday ?? 1),
  });

  const modalTitle =
    modalMode === 'editBudget'
      ? 'Edit Anggaran'
      : modalMode === 'addBudgetCat'
      ? 'Tambah Anggaran Baru'
      : modalMode === 'addDebt'
      ? 'Catat Hutang / Piutang'
      : modalMode === 'editDebt'
      ? 'Edit Hutang / Piutang'
      : modalMode === 'payDebt'
      ? selectedItem?.type === 'payable'
        ? 'Bayar Cicilan Hutang'
        : 'Terima Pembayaran'
      : modalMode === 'addGoal'
      ? 'Buat Target Tabungan'
      : modalMode === 'editGoal'
      ? 'Edit Target Tabungan'
      : modalMode === 'topupGoal'
      ? `Setor ke ${selectedItem?.name || ''}`
      : modalMode === 'addRecurring'
      ? 'Tambah Tagihan Rutin'
      : modalMode === 'editRecurring'
      ? 'Edit Tagihan Rutin'
      : modalMode === 'payRecurring'
      ? `Catat Tagihan: ${selectedItem?.name || ''}`
      : modalMode === 'addMasterItem'
      ? 'Tambah Barang / Jasa Pantauan'
      : '';

  // Komponen Pemilih Ikon
  const renderIconPicker = (selectedIcon, selectedColor, onSelect) => (
    <div>
      <label className="text-[11px] text-slate-600 block mb-1.5">Ikon</label>
      <div className="grid grid-cols-6 gap-1.5 max-h-32 overflow-y-auto p-1 rounded-xl bg-indigo-50/70 border border-indigo-100">
        {CATEGORY_ICON_OPTIONS.map((iconName) => {
          const IconComp = getIcon(iconName);
          const isSelected = selectedIcon === iconName;
          return (
            <button
              key={iconName}
              type="button"
              onClick={() => onSelect(iconName)}
              className={`h-9 rounded-lg flex items-center justify-center transition ${
                isSelected
                  ? 'ring-2 ring-violet-500 bg-indigo-50'
                  : 'bg-indigo-50/80 text-slate-600 hover:text-slate-800'
              }`}
              style={
                isSelected
                  ? { backgroundColor: `${selectedColor}25`, color: selectedColor }
                  : undefined
              }
              aria-label={iconName}
            >
              <IconComp className="w-4 h-4" />
            </button>
          );
        })}
      </div>
    </div>
  );

  return (
    <div className="space-y-5 pb-4 animate-page">
      {/* Header */}
      <header className="flex items-center justify-between pt-2">
        <div>
          <p className="text-[11px] uppercase tracking-widest text-violet-600 font-semibold">
            Perencanaan
          </p>
          <h1 className="text-xl font-bold text-slate-900">Rencana Keuangan</h1>
        </div>
        <button
          onClick={() => {
            if (subTab === 'budget') openAddBudgetModal();
            else if (subTab === 'prices') openAddMasterItem();
            else if (subTab === 'debts') openAddDebt();
            else if (subTab === 'goals') openAddGoal();
            else openAddRecurring();
          }}
          className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 text-white text-xs font-bold flex items-center gap-1.5 shadow-lg shadow-violet-500/25 active:scale-95 transition"
        >
          <Plus className="w-4 h-4" strokeWidth={2.5} /> Tambah
        </button>
      </header>

      {/* Sub-Tab Switcher (5 Tab di dalam Rencana) */}
      <div className="grid grid-cols-5 gap-1 p-1 rounded-2xl glass-card">
        {[
          { id: 'budget', label: 'Alokasi', icon: PieChart },
          { id: 'prices', label: 'Harga', icon: TrendingUp },
          { id: 'debts', label: 'Hutang', icon: Handshake },
          { id: 'goals', label: 'Target', icon: Target },
          { id: 'recurring', label: 'Rutin', icon: CalendarClock },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setSubTab(tab.id)}
              className={`py-2 px-0.5 rounded-xl text-[10px] font-semibold flex flex-col items-center justify-center gap-1 transition ${
                active
                  ? 'bg-gradient-to-r from-violet-100 to-indigo-100 text-violet-600 border border-violet-200'
                  : 'text-slate-600 hover:text-slate-800'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span className="truncate max-w-full">{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB PANTAU HARGA */}
      {subTab === 'prices' && (
        <PriceMonitorTab startDay={startDay} hideBalance={hideBalance} />
      )}

      {/* TAB 0: ALOKASI ANGGARAN */}
      {subTab === 'budget' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div>
              <span className="text-xs font-semibold text-slate-600 block">Periode Realisasi</span>
              <span className="text-[10px] text-slate-600">
                {formatPeriodRangeLabel(budgetPeriod, startDay)}
              </span>
            </div>
            <div className="flex items-center gap-1 glass-card rounded-xl p-1">
              <button
                onClick={() => setBudgetPeriod((m) => shiftMonthKey(m, -1))}
                className="p-1 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-indigo-50"
                aria-label="Periode Sebelumnya"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="text-xs font-semibold text-slate-800 px-2 min-w-[112px] text-center num-tabular">
                {formatPeriodPickerLabel(budgetPeriod, startDay)}
              </span>
              <button
                onClick={() => setBudgetPeriod((m) => shiftMonthKey(m, 1))}
                className="p-1 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-indigo-50"
                aria-label="Periode Berikutnya"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {budgetPeriod !== currentPeriod && (
            <div className="flex items-center justify-between gap-2 rounded-xl bg-violet-50 border border-violet-200 px-3 py-2">
              <p className="text-[11px] text-violet-700 font-medium">
                Melihat anggaran periode lain (bukan periode berjalan).
              </p>
              <button
                onClick={() => setBudgetPeriod(currentPeriod)}
                className="text-[11px] font-bold text-violet-700 underline underline-offset-2 shrink-0"
              >
                Periode Ini
              </button>
            </div>
          )}

          {budgetNotice && (
            <p className="text-[11px] font-medium text-violet-700 bg-violet-50 border border-violet-200 rounded-xl px-3 py-2">
              {budgetNotice}
            </p>
          )}

          <div className="glass-card rounded-2xl p-4 space-y-3 border-violet-200">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-[11px] text-slate-600">Terpakai dari Total Alokasi</p>
                <p className="text-xl font-extrabold text-slate-900 mt-0.5 num-tabular">
                  {formatRupiah(totalBudgetedSpent, hideBalance)}
                </p>
                <p className="text-xs text-slate-600 mt-0.5 num-tabular">
                  dari anggaran {formatRupiah(totalAllocated, hideBalance)}
                </p>
              </div>
              <span
                className={`text-sm font-black px-2.5 py-1 rounded-xl num-tabular ${
                  isTotalOver
                    ? 'bg-rose-100 text-rose-600'
                    : totalBudgetPct >= 80
                    ? 'bg-amber-100 text-amber-700'
                    : 'bg-emerald-100 text-emerald-700'
                }`}
              >
                {totalAllocated > 0 ? Math.round((totalBudgetedSpent / totalAllocated) * 100) : 0}%
              </span>
            </div>

            <div className="h-2 rounded-full bg-indigo-50 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  isTotalOver
                    ? 'bg-rose-600'
                    : totalBudgetPct >= 80
                    ? 'bg-amber-400'
                    : 'bg-gradient-to-r from-violet-600 to-indigo-600'
                }`}
                style={{ width: `${totalBudgetPct}%` }}
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-indigo-100">
              <div>
                <p className="text-[10px] text-slate-600">
                  {isTotalOver ? 'Melebihi Anggaran' : 'Sisa Anggaran'}
                </p>
                <p
                  className={`text-xs font-bold mt-0.5 num-tabular truncate ${
                    isTotalOver ? 'text-rose-600' : 'text-emerald-700'
                  }`}
                >
                  {formatRupiah(Math.abs(totalAllocated - totalBudgetedSpent), hideBalance)}
                </p>
              </div>
              <div>
                <p className="text-[10px] text-slate-600">
                  {totalPeriodIncome > 0 ? 'Pemasukan Blm Dialokasi' : 'Pemasukan Periode Ini'}
                </p>
                <p
                  className={`text-xs font-bold mt-0.5 num-tabular truncate ${
                    totalPeriodIncome > 0 && unallocatedIncome < 0
                      ? 'text-amber-700'
                      : 'text-violet-600'
                  }`}
                >
                  {totalPeriodIncome > 0
                    ? formatRupiah(unallocatedIncome, hideBalance)
                    : formatRupiah(0, hideBalance)}
                </p>
              </div>
            </div>

            {overBudgetCount > 0 && (
              <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-600 text-xs font-medium">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{overBudgetCount} kategori melebihi batas anggaran periode ini.</span>
              </div>
            )}

            <button
              onClick={handleCopyPreviousBudgets}
              className="w-full py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-violet-700 text-xs font-semibold flex items-center justify-center gap-1.5 transition"
            >
              <Copy className="w-3.5 h-3.5" /> Salin Alokasi dari Periode Sebelumnya
            </button>
          </div>

          <div className="flex gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {[
              { id: 'all', label: `Semua (${budgetItems.length})` },
              {
                id: 'active',
                label: `Dianggarkan (${budgetItems.filter((i) => i.budget > 0).length})`,
              },
              {
                id: 'warn',
                label: `Waspada (${budgetItems.filter((i) => i.isOver || i.isWarn).length})`,
              },
            ].map((f) => (
              <button
                key={f.id}
                onClick={() => setBudgetFilter(f.id)}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold transition shrink-0 ${
                  budgetFilter === f.id
                    ? 'bg-indigo-100 text-violet-700'
                    : 'glass-card text-slate-600'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {filteredBudgetItems.length === 0 ? (
            <div className="glass-card rounded-2xl p-8 text-center">
              <p className="text-sm font-medium text-slate-600">Belum ada kategori di filter ini</p>
              <p className="text-xs text-slate-600 mt-1">
                Tekan tombol Tambah atau ketuk Edit pada kategori untuk menetapkan budget periode ini.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredBudgetItems.map((cat) => {
                const Icon = getIcon(cat.icon);
                const barColor = cat.isOver
                  ? 'bg-rose-600'
                  : cat.isWarn
                  ? 'bg-amber-400'
                  : 'bg-emerald-400';

                return (
                  <div key={cat.id} className="glass-card rounded-2xl p-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                          style={{ backgroundColor: `${cat.color}20`, color: cat.color }}
                        >
                          <Icon className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <h3 className="text-sm font-bold text-slate-900 truncate">{cat.name}</h3>
                            {cat.isOver && (
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-100 text-rose-600">
                                OVER
                              </span>
                            )}
                            {cat.isWarn && (
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-700">
                                {Math.round(cat.ratio)}%
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-600 num-tabular truncate">
                            {cat.budget > 0
                              ? `${formatRupiah(cat.spent, hideBalance)} / ${formatRupiah(cat.budget, hideBalance)}`
                              : `Terpakai ${formatRupiah(cat.spent, hideBalance)} • Belum diatur`}
                          </p>
                        </div>
                      </div>

                      <button
                        onClick={() => openEditBudget(cat)}
                        className="px-2.5 py-1.5 rounded-xl bg-indigo-100 hover:bg-indigo-100 text-violet-600 text-xs font-semibold flex items-center gap-1 shrink-0 transition"
                      >
                        <Pencil className="w-3 h-3" />
                        Edit
                      </button>
                    </div>

                    {cat.budget > 0 && (
                      <div className="space-y-1">
                        <div className="h-1.5 rounded-full bg-indigo-50 overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${barColor}`}
                            style={{ width: `${Math.min(cat.ratio, 100)}%` }}
                          />
                        </div>
                        <div className="flex items-center justify-between text-[11px] num-tabular">
                          <span className={cat.isOver ? 'text-rose-600 font-semibold' : 'text-slate-600'}>
                            {cat.isOver
                              ? `Lebih ${formatRupiah(Math.abs(cat.remaining), hideBalance)}`
                              : `Sisa ${formatRupiah(cat.remaining, hideBalance)}`}
                          </span>
                          <span className="text-slate-600 font-semibold">
                            {Math.round(cat.ratio)}%
                          </span>
                        </div>
                      </div>
                    )}

                    {/* Baris ringkasan & tombol Barang per anggaran (rapi di layar 360px) */}
                    <div className="flex items-center justify-between gap-2 flex-wrap pt-1.5 border-t border-indigo-50">
                      <div className="min-w-0 text-[11px]">
                        {budgetItemSummaryByCat[cat.id]?.count > 0 ? (
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-slate-600 num-tabular">
                              Rencana {budgetItemSummaryByCat[cat.id].count} barang:{' '}
                              <strong
                                className={
                                  cat.budget > 0 &&
                                  budgetItemSummaryByCat[cat.id].plannedTotal > cat.budget
                                    ? 'text-rose-600'
                                    : 'text-slate-900'
                                }
                              >
                                {formatRupiah(
                                  budgetItemSummaryByCat[cat.id].plannedTotal,
                                  hideBalance
                                )}
                              </strong>
                            </span>
                            {cat.budget > 0 &&
                              budgetItemSummaryByCat[cat.id].plannedTotal > cat.budget && (
                                <span className="text-[10px] font-bold text-rose-600 inline-flex items-center gap-0.5">
                                  <AlertTriangle className="w-3 h-3" /> Melebihi
                                </span>
                              )}
                          </div>
                        ) : (
                          <span className="text-[10px] text-slate-500">
                            Belum ada daftar barang
                          </span>
                        )}
                      </div>
                      <button
                        onClick={() => setItemsSheetCatId(cat.id)}
                        className="px-2.5 py-1 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-violet-700 text-[11px] font-semibold flex items-center gap-1 shrink-0 transition"
                        aria-label={`Barang ${cat.name}`}
                      >
                        <Package className="w-3.5 h-3.5" />
                        Barang
                        {budgetItemSummaryByCat[cat.id]?.count > 0 && (
                          <span className="text-[10px] font-bold px-1 rounded bg-violet-100 text-violet-700 num-tabular">
                            {budgetItemSummaryByCat[cat.id].count}
                          </span>
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 1: HUTANG & PIUTANG */}
      {subTab === 'debts' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="glass-card rounded-2xl p-4 border-rose-200">
              <div className="flex items-center gap-1.5 text-rose-600 text-[11px] font-medium">
                <ArrowUpRight className="w-3.5 h-3.5" /> Total Hutang
              </div>
              <p className="text-base font-bold text-slate-900 mt-1 num-tabular truncate">
                {formatRupiah(totalPayable, hideBalance)}
              </p>
            </div>
            <div className="glass-card rounded-2xl p-4 border-violet-200">
              <div className="flex items-center gap-1.5 text-violet-600 text-[11px] font-medium">
                <ArrowDownLeft className="w-3.5 h-3.5" /> Total Piutang
              </div>
              <p className="text-base font-bold text-slate-900 mt-1 num-tabular truncate">
                {formatRupiah(totalReceivable, hideBalance)}
              </p>
            </div>
          </div>

          <div className="flex gap-2">
            {['active', 'paid'].map((st) => (
              <button
                key={st}
                onClick={() => setDebtFilter(st)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition ${
                  debtFilter === st
                    ? 'bg-indigo-100 text-violet-700'
                    : 'glass-card text-slate-600'
                }`}
              >
                {st === 'active' ? 'Berjalan' : 'Lunas'}
              </button>
            ))}
          </div>

          {filteredDebts.length === 0 ? (
            <div className="glass-card rounded-2xl p-8 text-center">
              <p className="text-sm font-medium text-slate-600">
                {debtFilter === 'active' ? 'Tidak ada catatan berjalan' : 'Belum ada riwayat lunas'}
              </p>
              <p className="text-xs text-slate-600 mt-1">
                Tekan tombol Tambah di kanan atas untuk mencatat hutang atau piutang.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredDebts.map((d) => {
                const paid = d.paidAmount || 0;
                const rem = Math.max(0, d.amount - paid);
                const pct = d.amount > 0 ? Math.min(100, (paid / d.amount) * 100) : 0;
                const isOverdue = d.dueDate && d.dueDate < todayStr && d.status !== 'paid';
                const isPayable = d.type === 'payable';
                const payments = debtPaymentsByDebt[d.id] || [];
                const showHistory = expandedDebtHistory === d.id;
                const isConfirming = confirmDelete?.kind === 'debt' && confirmDelete?.id === d.id;

                return (
                  <div key={d.id} className="glass-card rounded-2xl p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${
                              isPayable
                                ? 'bg-rose-100 text-rose-600'
                                : 'bg-violet-100 text-violet-600'
                            }`}
                          >
                            {isPayable ? 'HUTANG' : 'PIUTANG'}
                          </span>
                          {isOverdue && (
                            <span className="text-[10px] font-semibold text-amber-700 flex items-center gap-0.5">
                              <Clock className="w-3 h-3" /> Jatuh Tempo
                            </span>
                          )}
                        </div>
                        <h3 className="text-sm font-bold text-slate-900 mt-1.5 truncate">{d.person}</h3>
                        {(d.dueDate || d.note) && (
                          <p className="text-[11px] text-slate-600 truncate mt-0.5">
                            {d.dueDate ? `Tempo: ${formatDateShort(d.dueDate)}` : ''}
                            {d.dueDate && d.note ? ' • ' : ''}
                            {d.note}
                          </p>
                        )}
                      </div>

                      <div className="text-right shrink-0">
                        <p className="text-[10px] text-slate-600">
                          {d.status === 'paid' ? 'Total' : 'Sisa'}
                        </p>
                        <p className="text-sm font-bold text-slate-900 num-tabular">
                          {formatRupiah(d.status === 'paid' ? d.amount : rem, hideBalance)}
                        </p>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <div className="h-1.5 rounded-full bg-indigo-50 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${
                            isPayable ? 'bg-rose-600' : 'bg-violet-500'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <div className="flex justify-between text-[10px] text-slate-600 num-tabular">
                        <span>Terbayar {formatRupiah(paid, hideBalance)}</span>
                        <span>{pct.toFixed(0)}%</span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1 flex-wrap">
                      <button
                        onClick={() => setExpandedDebtHistory(showHistory ? null : d.id)}
                        className="px-2.5 py-1.5 rounded-xl bg-indigo-50 text-violet-700 text-[11px] font-semibold flex items-center gap-1"
                      >
                        <History className="w-3.5 h-3.5" /> Riwayat ({payments.length})
                      </button>
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => openEditDebt(d)}
                          className="p-2 rounded-xl bg-indigo-50 text-slate-600 hover:text-violet-700 transition"
                          aria-label="Edit"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() =>
                            setConfirmDelete(isConfirming ? null : { kind: 'debt', id: d.id })
                          }
                          className="p-2 rounded-xl bg-indigo-50 text-slate-600 hover:text-rose-700 transition"
                          aria-label="Hapus"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                        {d.status !== 'paid' && (
                          <button
                            onClick={() => openPayDebt(d)}
                            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition ${
                              isPayable
                                ? 'bg-rose-100 text-rose-600 border border-rose-200 hover:bg-rose-200'
                                : 'bg-violet-100 text-violet-600 border border-violet-200 hover:bg-violet-200'
                            }`}
                          >
                            {isPayable ? 'Bayar Cicilan' : 'Terima Bayar'}
                          </button>
                        )}
                      </div>
                    </div>

                    {isConfirming && (
                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-indigo-100">
                        <span className="text-[11px] text-rose-600">
                          Hapus catatan ini beserta riwayat pembayarannya?
                        </span>
                        <div className="flex gap-1.5 shrink-0">
                          <button
                            onClick={() => setConfirmDelete(null)}
                            className="px-2.5 py-1 rounded-lg bg-indigo-50 text-xs text-slate-600"
                          >
                            Batal
                          </button>
                          <button
                            onClick={() => handleDeleteDebt(d.id)}
                            className="px-2.5 py-1 rounded-lg bg-rose-600 text-xs font-semibold text-white"
                          >
                            Hapus
                          </button>
                        </div>
                      </div>
                    )}

                    {showHistory && (
                      <div className="rounded-xl bg-slate-50 border border-indigo-100 p-3 space-y-2">
                        <p className="text-[11px] font-bold text-slate-900 flex items-center gap-1.5">
                          <History className="w-3.5 h-3.5 text-violet-600" /> Riwayat Pembayaran
                        </p>
                        {payments.length === 0 ? (
                          <p className="text-[11px] text-slate-600">
                            Belum ada pembayaran tercatat.
                          </p>
                        ) : (
                          <div className="space-y-1.5">
                            {payments.map((p) => (
                              <div
                                key={p.id}
                                className="rounded-lg bg-white border border-indigo-100 px-2.5 py-2"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-[11px] font-semibold text-slate-900">
                                    {formatDateShort(p.date)}
                                  </span>
                                  <span className="text-[11px] font-bold text-emerald-700 num-tabular">
                                    {formatRupiah(p.amount, hideBalance)}
                                  </span>
                                </div>
                                <p className="text-[10px] text-slate-600 mt-0.5 truncate">
                                  {p.walletId
                                    ? `${p.syncWallet ? 'Sinkron dompet' : 'Tanpa sinkron'}: ${
                                        walletMap[p.walletId]?.name || 'Dompet'
                                      }`
                                    : 'Tanpa dompet'}
                                  {p.note ? ` • ${p.note}` : ''}
                                </p>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: TARGET TABUNGAN */}
      {subTab === 'goals' && (
        <div className="space-y-4">
          <div className="glass-card rounded-2xl p-4 flex items-center justify-between">
            <div>
              <p className="text-[11px] text-slate-600 flex items-center gap-1">
                <Sparkles className="w-3.5 h-3.5 text-violet-600" /> Total Tabungan Impian
              </p>
              <p className="text-xl font-bold text-slate-900 mt-0.5 num-tabular">
                {formatRupiah(totalSaved, hideBalance)}
              </p>
              <p className="text-[11px] text-slate-600 mt-0.5 num-tabular">
                dari target {formatRupiah(totalTarget, hideBalance)}
              </p>
            </div>
            <div className="text-right">
              <span className="text-2xl font-black bg-gradient-to-r from-violet-600 to-indigo-600 bg-clip-text text-transparent num-tabular">
                {totalTarget > 0 ? Math.min(100, Math.round((totalSaved / totalTarget) * 100)) : 0}%
              </span>
            </div>
          </div>

          {goals.length === 0 ? (
            <div className="glass-card rounded-2xl p-8 text-center">
              <p className="text-sm font-medium text-slate-600">Belum ada target tabungan</p>
              <p className="text-xs text-slate-600 mt-1">
                Buat target seperti Dana Darurat, HP Baru, atau Liburan.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {goals.map((g) => {
                const pct = g.targetAmount > 0
                  ? Math.min(100, (g.savedAmount / g.targetAmount) * 100)
                  : 0;
                const done = g.savedAmount >= g.targetAmount;
                const topups = goalTopupsByGoal[g.id] || [];
                const showHistory = expandedGoalHistory === g.id;
                const isConfirming = confirmDelete?.kind === 'goal' && confirmDelete?.id === g.id;

                return (
                  <div key={g.id} className="glass-card rounded-2xl p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: g.color || '#06b6d4' }}
                          />
                          <h3 className="text-sm font-bold text-slate-900 truncate">{g.name}</h3>
                        </div>
                        {g.deadline && (
                          <p className="text-[11px] text-slate-600 mt-0.5">
                            Target: {formatDateShort(g.deadline)}
                          </p>
                        )}
                      </div>
                      <span
                        className="text-xs font-bold px-2 py-0.5 rounded-lg num-tabular text-slate-900"
                        style={{
                          backgroundColor: `${g.color || '#06b6d4'}20`,
                        }}
                      >
                        {pct.toFixed(0)}%
                      </span>
                    </div>

                    <div className="space-y-1.5">
                      <div className="h-2 rounded-full bg-indigo-50 overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{ width: `${pct}%`, backgroundColor: g.color || '#06b6d4' }}
                        />
                      </div>
                      <div className="flex justify-between text-xs num-tabular">
                        <span className="font-semibold text-slate-900">
                          {formatRupiah(g.savedAmount, hideBalance)}
                        </span>
                        <span className="text-slate-600">
                          {formatRupiah(g.targetAmount, hideBalance)}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1 flex-wrap">
                      <button
                        onClick={() => setExpandedGoalHistory(showHistory ? null : g.id)}
                        className="px-2.5 py-1.5 rounded-xl bg-indigo-50 text-violet-700 text-[11px] font-semibold flex items-center gap-1"
                      >
                        <History className="w-3.5 h-3.5" /> Riwayat ({topups.length})
                      </button>
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => openEditGoal(g)}
                          className="p-2 rounded-xl bg-indigo-50 text-slate-600 hover:text-violet-700"
                          aria-label="Edit Target"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() =>
                            setConfirmDelete(isConfirming ? null : { kind: 'goal', id: g.id })
                          }
                          className="p-2 rounded-xl bg-indigo-50 text-slate-600 hover:text-rose-700"
                          aria-label="Hapus Target"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                        {done ? (
                          <span className="px-3 py-1.5 rounded-xl bg-emerald-100 text-emerald-700 text-xs font-bold flex items-center gap-1">
                            <CheckCircle2 className="w-3.5 h-3.5" /> Tercapai
                          </span>
                        ) : (
                          <button
                            onClick={() => openTopupGoal(g)}
                            className="px-3.5 py-2 rounded-xl bg-emerald-100 border border-emerald-200 text-emerald-700 text-xs font-bold hover:bg-emerald-200 transition"
                          >
                            + Setor
                          </button>
                        )}
                      </div>
                    </div>

                    {isConfirming && (
                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-indigo-100">
                        <span className="text-[11px] text-rose-600">
                          Hapus target ini beserta riwayat setorannya?
                        </span>
                        <div className="flex gap-1.5 shrink-0">
                          <button
                            onClick={() => setConfirmDelete(null)}
                            className="px-2.5 py-1 rounded-lg bg-indigo-50 text-xs text-slate-600"
                          >
                            Batal
                          </button>
                          <button
                            onClick={() => handleDeleteGoal(g.id)}
                            className="px-2.5 py-1 rounded-lg bg-rose-600 text-xs font-semibold text-white"
                          >
                            Hapus
                          </button>
                        </div>
                      </div>
                    )}

                    {showHistory && (
                      <div className="rounded-xl bg-slate-50 border border-indigo-100 p-3 space-y-2">
                        <p className="text-[11px] font-bold text-slate-900 flex items-center gap-1.5">
                          <History className="w-3.5 h-3.5 text-violet-600" /> Riwayat Setoran
                        </p>
                        {topups.length === 0 ? (
                          <p className="text-[11px] text-slate-600">
                            Belum ada setoran tercatat.
                          </p>
                        ) : (
                          <div className="space-y-1.5">
                            {topups.map((t) => (
                              <div
                                key={t.id}
                                className="rounded-lg bg-white border border-indigo-100 px-2.5 py-2"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-[11px] font-semibold text-slate-900">
                                    {formatDateShort(t.date)}
                                  </span>
                                  <span className="text-[11px] font-bold text-emerald-700 num-tabular">
                                    +{formatRupiah(t.amount, hideBalance)}
                                  </span>
                                </div>
                                <p className="text-[10px] text-slate-600 mt-0.5 truncate">
                                  {t.walletId
                                    ? `${t.syncWallet ? 'Potong dompet' : 'Tanpa sinkron'}: ${
                                        walletMap[t.walletId]?.name || 'Dompet'
                                      }`
                                    : 'Tanpa dompet'}
                                  {t.note ? ` • ${t.note}` : ''}
                                </p>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: TAGIHAN RUTIN */}
      {subTab === 'recurring' && (
        <div className="space-y-3">
          <p className="text-[11px] text-slate-600 px-1">
            Tagihan bulanan, mingguan, atau tahunan bisa dicatat sekali klik. Pengingat muncul di
            Beranda saat mendekati jatuh tempo.
          </p>
          {sortedRecurring.length === 0 ? (
            <div className="glass-card rounded-2xl p-8 text-center">
              <p className="text-sm font-medium text-slate-600">Belum ada tagihan rutin</p>
              <p className="text-xs text-slate-600 mt-1">
                Catat biaya bulanan seperti Listrik, WiFi, atau Cicilan agar bisa dibayar 1 klik.
              </p>
            </div>
          ) : (
            sortedRecurring.map((item) => {
              const paidPeriod = isRecurringPaid(item, todayStr);
              const nextDue = getRecurringNextDue(item, todayStr);
              const schedule = getRecurringScheduleLabel(item);
              const isConfirming =
                confirmDelete?.kind === 'recurring' && confirmDelete?.id === item.id;
              const daysLabel = formatDaysUntil(nextDue.daysUntil);

              return (
                <div key={item.id} className="glass-card rounded-2xl p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-violet-100 text-violet-600">
                          {schedule}
                        </span>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${
                            item.type === 'income'
                              ? 'bg-emerald-100 text-emerald-700'
                              : 'bg-rose-100 text-rose-600'
                          }`}
                        >
                          {item.type === 'income' ? 'MASUK' : 'KELUAR'}
                        </span>
                        <h3 className="text-sm font-bold text-slate-900 truncate">{item.name}</h3>
                      </div>
                      <p
                        className={`text-sm font-bold mt-1 num-tabular ${
                          item.type === 'income' ? 'text-emerald-700' : 'text-rose-600'
                        }`}
                      >
                        {item.type === 'income' ? '+' : '-'}
                        {formatRupiah(item.amount, hideBalance)}
                      </p>
                      <p
                        className={`text-[10px] font-semibold mt-0.5 ${
                          nextDue.daysUntil < 0 && !paidPeriod
                            ? 'text-rose-600'
                            : nextDue.daysUntil <= 3
                            ? 'text-amber-700'
                            : 'text-slate-600'
                        }`}
                      >
                        {paidPeriod
                          ? `Lunas periode ini • Berikutnya ${formatDateShort(nextDue.dueDate)} (${daysLabel})`
                          : `Jatuh tempo ${formatDateShort(nextDue.dueDate)} (${daysLabel})`}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        onClick={() => openEditRecurring(item)}
                        className="p-2 rounded-xl bg-indigo-50 text-slate-600 hover:text-violet-700"
                        aria-label="Edit Tagihan Rutin"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() =>
                          setConfirmDelete(
                            isConfirming ? null : { kind: 'recurring', id: item.id }
                          )
                        }
                        className="p-2 rounded-xl bg-indigo-50 text-slate-600 hover:text-rose-700"
                        aria-label="Hapus Tagihan Rutin"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                      {paidPeriod ? (
                        <span className="px-3 py-2 rounded-xl bg-emerald-50 text-emerald-700 text-xs font-bold flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Lunas
                        </span>
                      ) : (
                        <button
                          onClick={() => handlePayRecurring(item)}
                          className="px-3.5 py-2 rounded-xl bg-violet-600 text-white text-xs font-bold active:scale-95 transition"
                        >
                          Catat
                        </button>
                      )}
                    </div>
                  </div>

                  {isConfirming && (
                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-indigo-100">
                      <span className="text-[11px] text-rose-600">
                        Hapus tagihan rutin &ldquo;{item.name}&rdquo;?
                      </span>
                      <div className="flex gap-1.5 shrink-0">
                        <button
                          onClick={() => setConfirmDelete(null)}
                          className="px-2.5 py-1 rounded-lg bg-indigo-50 text-xs text-slate-600"
                        >
                          Batal
                        </button>
                        <button
                          onClick={async () => {
                            await db.recurring.delete(item.id);
                            setConfirmDelete(null);
                          }}
                          className="px-2.5 py-1 rounded-lg bg-rose-600 text-xs font-semibold text-white"
                        >
                          Hapus
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* MODAL MULTI-FUNGSI */}
      {modalMode && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-end md:items-center justify-center">
          <div className="w-full max-w-md bg-white rounded-t-3xl md:rounded-3xl border-t md:border border-indigo-100 p-5 max-h-[92vh] overflow-y-auto animate-sheet">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-bold text-slate-900">{modalTitle}</h2>
              <button
                onClick={closeModal}
                className="p-2 rounded-xl bg-indigo-50 text-slate-600 hover:text-slate-900"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* FORM EDIT / UPDATE / DELETE ANGGARAN */}
            {modalMode === 'editBudget' && (
              <form onSubmit={handleSaveEditBudget} className="space-y-3.5">
                <p className="text-[11px] text-slate-600">
                  Anggaran berlaku untuk periode{' '}
                  <span className="font-semibold text-slate-800">
                    {formatPeriodPickerLabel(budgetPeriod, startDay)}
                  </span>
                  .
                </p>
                <div>
                  <label className="text-[11px] text-slate-600 block mb-1.5">
                    Nama Anggaran
                  </label>
                  <input
                    type="text"
                    placeholder="Contoh: Makan & Minum, Bensin"
                    value={budgetForm.name}
                    onChange={(e) => {
                      setBudgetForm({ ...budgetForm, name: e.target.value });
                      setError('');
                    }}
                    className="w-full rounded-xl bg-slate-50 border border-indigo-100 px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-violet-500"
                    autoFocus
                  />
                </div>

                <div>
                  <label className="text-[11px] text-slate-600 block mb-1.5">Warna</label>
                  <div className="flex gap-2.5">
                    {BUDGET_COLORS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setBudgetForm({ ...budgetForm, color: c })}
                        className={`w-7 h-7 rounded-full transition ${
                          budgetForm.color === c ? 'ring-2 ring-white scale-110' : 'opacity-70'
                        }`}
                        style={{ backgroundColor: c }}
                      />
                    ))}
                  </div>
                </div>

                {renderIconPicker(budgetForm.icon, budgetForm.color, (iconName) =>
                  setBudgetForm({ ...budgetForm, icon: iconName })
                )}

                <div className="rounded-2xl bg-slate-50 border border-indigo-100 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] text-slate-600">
                      Batas Anggaran Periode (Rp)
                    </label>
                    {selectedItem?.budget > 0 && (
                      <button
                        type="button"
                        onClick={handleResetBudget}
                        className="text-[11px] text-amber-700 hover:underline font-semibold"
                      >
                        Reset Batas (Rp 0)
                      </button>
                    )}
                  </div>
                  <input
                    type="text"
                    inputMode="numeric"
                    placeholder="0"
                    value={formatNumInput(budgetForm.amount)}
                    onChange={(e) =>
                      setBudgetForm({ ...budgetForm, amount: e.target.value.replace(/\D/g, '') })
                    }
                    className="w-full bg-transparent text-2xl font-bold text-slate-900 num-tabular focus:outline-none"
                  />
                  <div className="flex gap-1.5">
                    {BUDGET_QUICK_AMOUNTS.map((q) => (
                      <button
                        key={q.value}
                        type="button"
                        onClick={() =>
                          setBudgetForm((prev) => ({
                            ...prev,
                            amount: String((Number(prev.amount) || 0) + q.value),
                          }))
                        }
                        className="flex-1 py-1.5 rounded-lg bg-white border border-indigo-100 text-[11px] font-semibold text-violet-600"
                      >
                        {q.label}
                      </button>
                    ))}
                  </div>
                </div>

                {error && (
                  <p className="text-xs text-rose-600 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
                    {error}
                  </p>
                )}

                <div className="flex gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleDeleteBudgetCategory}
                    className="px-4 py-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-600 hover:bg-rose-100 flex items-center justify-center gap-1.5 text-xs font-bold"
                    aria-label="Hapus Anggaran"
                  >
                    <Trash2 className="w-4 h-4" /> Hapus
                  </button>
                  <button
                    type="submit"
                    className="flex-1 py-3 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 text-white font-bold text-sm"
                  >
                    Update Anggaran
                  </button>
                </div>
              </form>
            )}

            {/* FORM TAMBAH ALOKASI / ANGGARAN BARU */}
            {modalMode === 'addBudgetCat' && (
              <form onSubmit={handleSaveAddBudget} className="space-y-3.5">
                <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-50 border border-indigo-100">
                  <button
                    type="button"
                    onClick={() => {
                      setNewBudgetCatForm({ ...newBudgetCatForm, mode: 'new' });
                      setError('');
                    }}
                    className={`py-2 rounded-lg text-xs font-bold ${
                      newBudgetCatForm.mode === 'new'
                        ? 'bg-emerald-700 text-white'
                        : 'text-slate-600'
                    }`}
                  >
                    Anggaran Baru
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setNewBudgetCatForm({ ...newBudgetCatForm, mode: 'existing' });
                      setError('');
                    }}
                    className={`py-2 rounded-lg text-xs font-bold ${
                      newBudgetCatForm.mode === 'existing'
                        ? 'bg-violet-600 text-white'
                        : 'text-slate-600'
                    }`}
                  >
                    Kategori Ada
                  </button>
                </div>

                {newBudgetCatForm.mode === 'existing' ? (
                  <select
                    value={newBudgetCatForm.categoryId}
                    onChange={(e) =>
                      setNewBudgetCatForm({ ...newBudgetCatForm, categoryId: e.target.value })
                    }
                    className="w-full rounded-xl bg-slate-50 border border-indigo-100 px-3.5 py-2.5 text-sm text-slate-900"
                  >
                    {expenseCategories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}{' '}
                        {budgetMap[c.id] > 0
                          ? `(Periode ini: ${formatRupiah(budgetMap[c.id])})`
                          : ''}
                      </option>
                    ))}
                  </select>
                ) : (
                  <>
                    <input
                      type="text"
                      placeholder="Nama anggaran (contoh: Bensin, Kopi, Skincare)"
                      value={newBudgetCatForm.name}
                      onChange={(e) =>
                        setNewBudgetCatForm({ ...newBudgetCatForm, name: e.target.value })
                      }
                      className="w-full rounded-xl bg-slate-50 border border-indigo-100 px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-violet-500"
                      autoFocus
                    />
                    <div>
                      <label className="text-[11px] text-slate-600 block mb-1.5">Warna Kategori</label>
                      <div className="flex gap-2.5">
                        {BUDGET_COLORS.map((c) => (
                          <button
                            key={c}
                            type="button"
                            onClick={() => setNewBudgetCatForm({ ...newBudgetCatForm, color: c })}
                            className={`w-7 h-7 rounded-full transition ${
                              newBudgetCatForm.color === c
                                ? 'ring-2 ring-white scale-110'
                                : 'opacity-70'
                            }`}
                            style={{ backgroundColor: c }}
                          />
                        ))}
                      </div>
                    </div>

                    {renderIconPicker(
                      newBudgetCatForm.icon,
                      newBudgetCatForm.color,
                      (iconName) => setNewBudgetCatForm({ ...newBudgetCatForm, icon: iconName })
                    )}
                  </>
                )}

                <div className="rounded-2xl bg-slate-50 border border-indigo-100 p-3.5 space-y-2.5">
                  <label className="text-[11px] text-slate-600 block">
                    Nominal Alokasi Periode (Rp) • {formatPeriodPickerLabel(budgetPeriod, startDay)}
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    placeholder="0"
                    value={formatNumInput(newBudgetCatForm.amount)}
                    onChange={(e) =>
                      setNewBudgetCatForm({
                        ...newBudgetCatForm,
                        amount: e.target.value.replace(/\D/g, ''),
                      })
                    }
                    className="w-full bg-transparent text-2xl font-bold text-slate-900 num-tabular focus:outline-none"
                  />
                  <div className="flex gap-1.5">
                    {BUDGET_QUICK_AMOUNTS.map((q) => (
                      <button
                        key={q.value}
                        type="button"
                        onClick={() =>
                          setNewBudgetCatForm((prev) => ({
                            ...prev,
                            amount: String((Number(prev.amount) || 0) + q.value),
                          }))
                        }
                        className="flex-1 py-1.5 rounded-lg bg-white border border-indigo-100 text-[11px] font-semibold text-violet-600"
                      >
                        {q.label}
                      </button>
                    ))}
                  </div>
                </div>

                {error && <p className="text-xs text-rose-600">{error}</p>}
                <button
                  type="submit"
                  className="w-full py-3 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 text-white font-bold text-sm"
                >
                  Simpan Anggaran
                </button>
              </form>
            )}

            {/* FORM TAMBAH / EDIT HUTANG / PIUTANG */}
            {(modalMode === 'addDebt' || modalMode === 'editDebt') && (
              <form onSubmit={handleSaveDebt} className="space-y-3.5">
                <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-50 border border-indigo-100">
                  <button
                    type="button"
                    onClick={() => setDebtForm({ ...debtForm, type: 'payable' })}
                    className={`py-2 rounded-lg text-xs font-bold ${
                      debtForm.type === 'payable' ? 'bg-rose-600 text-white' : 'text-slate-600'
                    }`}
                  >
                    Saya Berhutang
                  </button>
                  <button
                    type="button"
                    onClick={() => setDebtForm({ ...debtForm, type: 'receivable' })}
                    className={`py-2 rounded-lg text-xs font-bold ${
                      debtForm.type === 'receivable' ? 'bg-violet-600 text-white' : 'text-slate-600'
                    }`}
                  >
                    Piutang (Dipinjam)
                  </button>
                </div>

                <input
                  type="text"
                  placeholder="Nama orang / lembaga"
                  value={debtForm.person}
                  onChange={(e) => setDebtForm({ ...debtForm, person: e.target.value })}
                  className="w-full rounded-xl bg-slate-50 border border-indigo-100 px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-violet-500"
                />

                <input
                  type="text"
                  inputMode="numeric"
                  placeholder="Nominal (Rp)"
                  value={formatNumInput(debtForm.amount)}
                  onChange={(e) =>
                    setDebtForm({ ...debtForm, amount: e.target.value.replace(/\D/g, '') })
                  }
                  className="w-full rounded-xl bg-slate-50 border border-indigo-100 px-3.5 py-2.5 text-sm font-bold text-slate-900 focus:outline-none focus:border-violet-500"
                />

                {modalMode === 'editDebt' && (
                  <p className="text-[11px] text-slate-600">
                    Sudah terbayar:{' '}
                    <span className="font-semibold text-slate-800 num-tabular">
                      {formatRupiah(selectedItem?.paidAmount || 0, hideBalance)}
                    </span>
                    . Nominal total tidak boleh lebih kecil dari jumlah yang sudah terbayar.
                  </p>
                )}

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="text-[11px] text-slate-600 block mb-1">Jatuh Tempo</label>
                    <input
                      type="date"
                      value={debtForm.dueDate}
                      onChange={(e) => setDebtForm({ ...debtForm, dueDate: e.target.value })}
                      className="w-full rounded-xl bg-slate-50 border border-indigo-100 px-3 py-2 text-xs text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-slate-600 block mb-1">Catatan</label>
                    <input
                      type="text"
                      placeholder="Opsional"
                      value={debtForm.note}
                      onChange={(e) => setDebtForm({ ...debtForm, note: e.target.value })}
                      className="w-full rounded-xl bg-slate-50 border border-indigo-100 px-3 py-2 text-xs text-slate-900"
                    />
                  </div>
                </div>

                {modalMode === 'addDebt' && (
                  <>
                    <label className="flex items-center gap-2 text-xs text-slate-600 pt-1">
                      <input
                        type="checkbox"
                        checked={debtForm.syncWallet}
                        onChange={(e) => setDebtForm({ ...debtForm, syncWallet: e.target.checked })}
                        className="accent-violet-600"
                      />
                      Sinkronkan langsung ke saldo dompet
                    </label>

                    {debtForm.syncWallet && (
                      <select
                        value={debtForm.walletId}
                        onChange={(e) => setDebtForm({ ...debtForm, walletId: e.target.value })}
                        className="w-full rounded-xl bg-slate-50 border border-indigo-100 px-3 py-2.5 text-xs text-slate-900"
                      >
                        {wallets.map((w) => (
                          <option key={w.id} value={w.id}>{w.name}</option>
                        ))}
                      </select>
                    )}
                  </>
                )}

                {error && <p className="text-xs text-rose-600">{error}</p>}
                <button
                  type="submit"
                  className="w-full py-3 rounded-xl bg-emerald-700 text-white font-bold text-sm"
                >
                  {modalMode === 'editDebt' ? 'Simpan Perubahan' : 'Simpan'}
                </button>
              </form>
            )}

            {/* FORM BAYAR CICILAN HUTANG */}
            {modalMode === 'payDebt' && (
              <form onSubmit={handlePayDebt} className="space-y-3.5">
                <p className="text-xs text-slate-600">
                  Pihak: <span className="text-slate-900 font-semibold">{selectedItem?.person}</span>
                  {' • '}Sisa:{' '}
                  <span className="text-slate-900 font-semibold num-tabular">
                    {formatRupiah(
                      Math.max(0, (selectedItem?.amount || 0) - (selectedItem?.paidAmount || 0)),
                      hideBalance
                    )}
                  </span>
                </p>
                <input
                  type="text"
                  inputMode="numeric"
                  placeholder="Nominal bayar (Rp)"
                  value={formatNumInput(payForm.amount)}
                  onChange={(e) =>
                    setPayForm({ ...payForm, amount: e.target.value.replace(/\D/g, '') })
                  }
                  className="w-full rounded-xl bg-slate-50 border border-indigo-100 px-3.5 py-2.5 text-base font-bold text-slate-900"
                  autoFocus
                />
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="text-[11px] text-slate-600 block mb-1">Tanggal Bayar</label>
                    <input
                      type="date"
                      value={payForm.date}
                      onChange={(e) => setPayForm({ ...payForm, date: e.target.value })}
                      className="w-full rounded-xl bg-slate-50 border border-indigo-100 px-3 py-2 text-xs text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-slate-600 block mb-1">Catatan</label>
                    <input
                      type="text"
                      placeholder="Cicilan ke-1 (opsional)"
                      value={payForm.note}
                      onChange={(e) => setPayForm({ ...payForm, note: e.target.value })}
                      className="w-full rounded-xl bg-slate-50 border border-indigo-100 px-3 py-2 text-xs text-slate-900"
                    />
                  </div>
                </div>
                <label className="flex items-center gap-2 text-xs text-slate-600">
                  <input
                    type="checkbox"
                    checked={payForm.syncWallet}
                    onChange={(e) => setPayForm({ ...payForm, syncWallet: e.target.checked })}
                    className="accent-violet-600"
                  />
                  Potong / tambah saldo dompet otomatis
                </label>
                {payForm.syncWallet && (
                  <select
                    value={payForm.walletId}
                    onChange={(e) => setPayForm({ ...payForm, walletId: e.target.value })}
                    className="w-full rounded-xl bg-slate-50 border border-indigo-100 px-3 py-2.5 text-xs text-slate-900"
                  >
                    {wallets.map((w) => (
                      <option key={w.id} value={w.id}>{w.name}</option>
                    ))}
                  </select>
                )}
                {error && <p className="text-xs text-rose-600">{error}</p>}
                <button
                  type="submit"
                  className="w-full py-3 rounded-xl bg-emerald-700 text-white font-bold text-sm"
                >
                  Konfirmasi Pembayaran
                </button>
              </form>
            )}

            {/* FORM TAMBAH / EDIT TARGET TABUNGAN */}
            {(modalMode === 'addGoal' || modalMode === 'editGoal') && (
              <form onSubmit={handleSaveGoal} className="space-y-3.5">
                <input
                  type="text"
                  placeholder="Nama target (contoh: Dana Darurat)"
                  value={goalForm.name}
                  onChange={(e) => setGoalForm({ ...goalForm, name: e.target.value })}
                  className="w-full rounded-xl bg-slate-50 border border-indigo-100 px-3.5 py-2.5 text-sm text-slate-900"
                />
                <input
                  type="text"
                  inputMode="numeric"
                  placeholder="Nominal Target (Rp)"
                  value={formatNumInput(goalForm.targetAmount)}
                  onChange={(e) =>
                    setGoalForm({ ...goalForm, targetAmount: e.target.value.replace(/\D/g, '') })
                  }
                  className="w-full rounded-xl bg-slate-50 border border-indigo-100 px-3.5 py-2.5 text-sm font-bold text-slate-900"
                />
                <div className="grid grid-cols-2 gap-2.5">
                  {modalMode === 'addGoal' ? (
                    <div>
                      <label className="text-[11px] text-slate-600 block mb-1">Sudah Terkumpul</label>
                      <input
                        type="text"
                        inputMode="numeric"
                        placeholder="0"
                        value={formatNumInput(goalForm.savedAmount)}
                        onChange={(e) =>
                          setGoalForm({ ...goalForm, savedAmount: e.target.value.replace(/\D/g, '') })
                        }
                        className="w-full rounded-xl bg-slate-50 border border-indigo-100 px-3 py-2 text-xs text-slate-900"
                      />
                    </div>
                  ) : (
                    <div>
                      <label className="text-[11px] text-slate-600 block mb-1">Terkumpul Saat Ini</label>
                      <div className="rounded-xl bg-slate-100 px-3 py-2 text-xs font-bold text-slate-800 num-tabular">
                        {formatRupiah(selectedItem?.savedAmount || 0, hideBalance)}
                      </div>
                    </div>
                  )}
                  <div>
                    <label className="text-[11px] text-slate-600 block mb-1">Batas Waktu</label>
                    <input
                      type="date"
                      value={goalForm.deadline}
                      onChange={(e) => setGoalForm({ ...goalForm, deadline: e.target.value })}
                      className="w-full rounded-xl bg-slate-50 border border-indigo-100 px-3 py-2 text-xs text-slate-900"
                    />
                  </div>
                </div>
                <div>
                  <label className="text-[11px] text-slate-600 block mb-1.5">Warna Aksen</label>
                  <div className="flex gap-2.5">
                    {GOAL_COLORS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setGoalForm({ ...goalForm, color: c })}
                        className={`w-7 h-7 rounded-full transition ${
                          goalForm.color === c ? 'ring-2 ring-white scale-110' : 'opacity-70'
                        }`}
                        style={{ backgroundColor: c }}
                      />
                    ))}
                  </div>
                </div>
                {error && <p className="text-xs text-rose-600">{error}</p>}
                <button
                  type="submit"
                  className="w-full py-3 rounded-xl bg-emerald-700 text-white font-bold text-sm"
                >
                  {modalMode === 'editGoal' ? 'Simpan Perubahan' : 'Simpan Target'}
                </button>
              </form>
            )}

            {/* FORM SETOR TABUNGAN */}
            {modalMode === 'topupGoal' && (
              <form onSubmit={handleTopupGoal} className="space-y-3.5">
                <input
                  type="text"
                  inputMode="numeric"
                  placeholder="Nominal setor (Rp)"
                  value={formatNumInput(topupForm.amount)}
                  onChange={(e) =>
                    setTopupForm({ ...topupForm, amount: e.target.value.replace(/\D/g, '') })
                  }
                  className="w-full rounded-xl bg-slate-50 border border-indigo-100 px-3.5 py-2.5 text-base font-bold text-slate-900"
                  autoFocus
                />
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="text-[11px] text-slate-600 block mb-1">Tanggal Setor</label>
                    <input
                      type="date"
                      value={topupForm.date}
                      onChange={(e) => setTopupForm({ ...topupForm, date: e.target.value })}
                      className="w-full rounded-xl bg-slate-50 border border-indigo-100 px-3 py-2 text-xs text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-slate-600 block mb-1">Catatan</label>
                    <input
                      type="text"
                      placeholder="Setoran bulanan (opsional)"
                      value={topupForm.note}
                      onChange={(e) => setTopupForm({ ...topupForm, note: e.target.value })}
                      className="w-full rounded-xl bg-slate-50 border border-indigo-100 px-3 py-2 text-xs text-slate-900"
                    />
                  </div>
                </div>
                <label className="flex items-center gap-2 text-xs text-slate-600">
                  <input
                    type="checkbox"
                    checked={topupForm.syncWallet}
                    onChange={(e) => setTopupForm({ ...topupForm, syncWallet: e.target.checked })}
                    className="accent-violet-600"
                  />
                  Potong saldo dari dompet
                </label>
                {topupForm.syncWallet && (
                  <select
                    value={topupForm.walletId}
                    onChange={(e) => setTopupForm({ ...topupForm, walletId: e.target.value })}
                    className="w-full rounded-xl bg-slate-50 border border-indigo-100 px-3 py-2.5 text-xs text-slate-900"
                  >
                    {wallets.map((w) => (
                      <option key={w.id} value={w.id}>{w.name}</option>
                    ))}
                  </select>
                )}
                {error && <p className="text-xs text-rose-600">{error}</p>}
                <button
                  type="submit"
                  className="w-full py-3 rounded-xl bg-emerald-700 text-white font-bold text-sm"
                >
                  Setor Sekarang
                </button>
              </form>
            )}

            {/* FORM TAMBAH / EDIT TAGIHAN RUTIN */}
            {(modalMode === 'addRecurring' || modalMode === 'editRecurring') && (
              <form onSubmit={handleSaveRecurring} className="space-y-3.5">
                <input
                  type="text"
                  placeholder="Nama tagihan (contoh: WiFi, Listrik, Kos)"
                  value={recForm.name}
                  onChange={(e) => setRecForm({ ...recForm, name: e.target.value })}
                  className="w-full rounded-xl bg-slate-50 border border-indigo-100 px-3.5 py-2.5 text-sm text-slate-900"
                />

                <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-50 border border-indigo-100">
                  <button
                    type="button"
                    onClick={() =>
                      setRecForm({
                        ...recForm,
                        type: 'expense',
                        categoryId: recForm.type === 'expense' ? recForm.categoryId : defaultExpCatId,
                      })
                    }
                    className={`py-2 rounded-lg text-xs font-bold ${
                      recForm.type === 'expense' ? 'bg-rose-600 text-white' : 'text-slate-600'
                    }`}
                  >
                    Pengeluaran
                  </button>
                  <button
                    type="button"
                    onClick={() => setRecForm({ ...recForm, type: 'income', categoryId: '' })}
                    className={`py-2 rounded-lg text-xs font-bold ${
                      recForm.type === 'income' ? 'bg-emerald-700 text-white' : 'text-slate-600'
                    }`}
                  >
                    Pemasukan
                  </button>
                </div>

                <input
                  type="text"
                  inputMode="numeric"
                  placeholder="Nominal (Rp)"
                  value={formatNumInput(recForm.amount)}
                  onChange={(e) => setRecForm({ ...recForm, amount: e.target.value.replace(/\D/g, '') })}
                  className="w-full rounded-xl bg-slate-50 border border-indigo-100 px-3.5 py-2.5 text-sm font-bold text-slate-900"
                />

                <div>
                  <label className="text-[11px] text-slate-600 block mb-1.5">Siklus Tagihan</label>
                  <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-slate-50 border border-indigo-100">
                    {[
                      { id: 'monthly', label: 'Bulanan' },
                      { id: 'weekly', label: 'Mingguan' },
                      { id: 'yearly', label: 'Tahunan' },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setRecForm({ ...recForm, cycle: opt.id })}
                        className={`py-2 rounded-lg text-xs font-bold transition ${
                          recForm.cycle === opt.id
                            ? 'bg-violet-600 text-white'
                            : 'text-slate-600'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {recForm.cycle === 'weekly' && (
                  <div>
                    <label className="text-[11px] text-slate-600 block mb-1">Hari Jatuh Tempo</label>
                    <select
                      value={recForm.dueWeekday}
                      onChange={(e) => setRecForm({ ...recForm, dueWeekday: e.target.value })}
                      className="w-full rounded-xl bg-slate-50 border border-indigo-100 px-3 py-2.5 text-xs text-slate-900"
                    >
                      {WEEKDAY_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          Setiap {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {recForm.cycle === 'monthly' && (
                  <div>
                    <label className="text-[11px] text-slate-600 block mb-1">Tanggal Jatuh Tempo</label>
                    <input
                      type="number"
                      min={1}
                      max={31}
                      value={recForm.dueDay}
                      onChange={(e) => setRecForm({ ...recForm, dueDay: e.target.value })}
                      className="w-full rounded-xl bg-slate-50 border border-indigo-100 px-3 py-2.5 text-sm text-slate-900"
                    />
                  </div>
                )}

                {recForm.cycle === 'yearly' && (
                  <div className="grid grid-cols-[1.4fr_1fr] gap-2.5">
                    <div>
                      <label className="text-[11px] text-slate-600 block mb-1">Bulan</label>
                      <select
                        value={recForm.dueMonth}
                        onChange={(e) => setRecForm({ ...recForm, dueMonth: e.target.value })}
                        className="w-full rounded-xl bg-slate-50 border border-indigo-100 px-2.5 py-2.5 text-xs text-slate-900"
                      >
                        {MONTH_NAMES.map((name, idx) => (
                          <option key={name} value={idx + 1}>
                            {name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="text-[11px] text-slate-600 block mb-1">Tanggal</label>
                      <input
                        type="number"
                        min={1}
                        max={31}
                        value={recForm.dueDay}
                        onChange={(e) => setRecForm({ ...recForm, dueDay: e.target.value })}
                        className="w-full rounded-xl bg-slate-50 border border-indigo-100 px-3 py-2.5 text-sm text-slate-900"
                      />
                    </div>
                  </div>
                )}

                <div className="rounded-xl bg-violet-50 border border-violet-200 px-3 py-2 text-[11px] font-semibold text-violet-700">
                  Jadwal: {recSchedulePreview}
                </div>

                <select
                  value={recForm.walletId}
                  onChange={(e) => setRecForm({ ...recForm, walletId: e.target.value })}
                  className="w-full rounded-xl bg-slate-50 border border-indigo-100 px-3 py-2.5 text-xs text-slate-900"
                >
                  {wallets.map((w) => (
                    <option key={w.id} value={w.id}>Dompet: {w.name}</option>
                  ))}
                </select>

                <select
                  value={recForm.categoryId}
                  onChange={(e) => setRecForm({ ...recForm, categoryId: e.target.value })}
                  className="w-full rounded-xl bg-slate-50 border border-indigo-100 px-3 py-2.5 text-xs text-slate-900"
                >
                  <option value="">Kategori: Tanpa kategori</option>
                  {recCategories.map((c) => (
                    <option key={c.id} value={c.id}>Kategori: {c.name}</option>
                  ))}
                </select>

                {recForm.type === 'expense' && (
                  <div className="rounded-xl bg-slate-50 border border-indigo-100 p-3 space-y-2">
                    <p className="text-[11px] font-bold text-slate-900">
                      Mode Pantau Kenaikan
                    </p>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          setRecForm({ ...recForm, priceTrackingMode: 'variable_bill' })
                        }
                        className={`py-2 px-2 rounded-lg text-[10px] font-bold border transition ${
                          recForm.priceTrackingMode === 'variable_bill'
                            ? 'bg-violet-100 border-violet-300 text-violet-700'
                            : 'bg-white border-indigo-100 text-slate-600'
                        }`}
                      >
                        Tagihan Variabel
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setRecForm({ ...recForm, priceTrackingMode: 'unit_price' })
                        }
                        className={`py-2 px-2 rounded-lg text-[10px] font-bold border transition ${
                          recForm.priceTrackingMode === 'unit_price'
                            ? 'bg-violet-100 border-violet-300 text-violet-700'
                            : 'bg-white border-indigo-100 text-slate-600'
                        }`}
                      >
                        Tarif Tetap / Unit
                      </button>
                    </div>
                    <p className="text-[10px] text-slate-600 leading-snug">
                      {recForm.priceTrackingMode === 'variable_bill'
                        ? 'Cocok untuk listrik/air yang pemakaiannya berubah-ubah tanpa satuan jelas (dilabeli "kenaikan tagihan").'
                        : 'Cocok untuk WiFi, kos, atau langganan dengan tarif per periode/unit tetap (dilabeli "kenaikan harga").'}
                    </p>
                  </div>
                )}

                {error && <p className="text-xs text-rose-600">{error}</p>}
                <button
                  type="submit"
                  className="w-full py-3 rounded-xl bg-emerald-700 text-white font-bold text-sm"
                >
                  {modalMode === 'editRecurring' ? 'Simpan Perubahan' : 'Simpan Tagihan'}
                </button>
              </form>
            )}

            {/* FORM KONFIRMASI BAYAR TAGIHAN RUTIN + CATAT PANTAU HARGA/TAGIHAN */}
            {modalMode === 'payRecurring' && selectedItem && (() => {
              const linkedMaster =
                masterItems.find((it) => Number(it.id) === Number(selectedItem.itemId)) ||
                masterItems.find(
                  (it) =>
                    (it.normalizedName || normalizeItemName(it.name)) ===
                    normalizeItemName(selectedItem.name)
                ) ||
                null;
              const latestComp = linkedMaster
                ? getLatestComparablePrice(linkedMaster, allPriceRecords)
                : null;
              const payNum = Number(payRecForm.amount) || 0;
              const qtyNum =
                payRecForm.trackingKind === 'variable_bill'
                  ? 1
                  : Math.max(0.001, Number(String(payRecForm.qty || '1').replace(',', '.')) || 1);
              const effUnitPrice = payNum > 0 ? payNum / qtyNum : 0;
              const pctDiff =
                latestComp && effUnitPrice > 0
                  ? calcPercentChange(effUnitPrice, latestComp.unitPrice)
                  : null;
              const isHighRise = pctDiff !== null && pctDiff > priceAlertThreshold;
              const riseWord =
                payRecForm.trackingKind === 'variable_bill'
                  ? 'Kenaikan tagihan'
                  : 'Kenaikan harga';

              return (
                <form onSubmit={handleConfirmPayRecurring} className="space-y-3.5">
                  <div className="rounded-2xl bg-slate-50 border border-indigo-100 p-3.5 space-y-2">
                    <label className="text-[11px] text-slate-600 block">
                      Nominal Aktual Dibayar (Rp)
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={formatNumInput(payRecForm.amount)}
                      onChange={(e) => {
                        setPayRecForm({
                          ...payRecForm,
                          amount: e.target.value.replace(/\D/g, ''),
                        });
                        setError('');
                      }}
                      className="w-full bg-transparent text-2xl font-bold text-slate-900 num-tabular focus:outline-none"
                      autoFocus
                    />
                    <p className="text-[10px] text-slate-600">
                      Bisa diubah jika tagihan bulan ini berbeda dari nominal rutin (
                      {formatRupiah(selectedItem.amount, hideBalance)}).
                    </p>
                  </div>

                  <div>
                    <label className="text-[11px] text-slate-600 block mb-1">Tanggal Bayar</label>
                    <input
                      type="date"
                      value={payRecForm.date}
                      onChange={(e) => setPayRecForm({ ...payRecForm, date: e.target.value })}
                      className="w-full rounded-xl bg-slate-50 border border-indigo-100 px-3 py-2 text-xs text-slate-900"
                    />
                  </div>

                  <div className="rounded-xl bg-indigo-50/70 border border-indigo-100 p-3 space-y-2.5">
                    <label className="flex items-center gap-2 text-xs font-bold text-slate-900">
                      <input
                        type="checkbox"
                        checked={payRecForm.recordPrice}
                        onChange={(e) =>
                          setPayRecForm({ ...payRecForm, recordPrice: e.target.checked })
                        }
                        className="accent-violet-600"
                      />
                      Catat ke Pantau Harga / Tagihan
                    </label>

                    {payRecForm.recordPrice && (
                      <>
                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setPayRecForm({ ...payRecForm, trackingKind: 'variable_bill' })
                            }
                            className={`py-1.5 px-2 rounded-lg text-[10px] font-bold border ${
                              payRecForm.trackingKind === 'variable_bill'
                                ? 'bg-violet-600 border-violet-600 text-white'
                                : 'bg-white border-indigo-100 text-slate-600'
                            }`}
                          >
                            Tagihan Variabel
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setPayRecForm({ ...payRecForm, trackingKind: 'unit_price' })
                            }
                            className={`py-1.5 px-2 rounded-lg text-[10px] font-bold border ${
                              payRecForm.trackingKind === 'unit_price'
                                ? 'bg-violet-600 border-violet-600 text-white'
                                : 'bg-white border-indigo-100 text-slate-600'
                            }`}
                          >
                            Tarif Tetap / Unit
                          </button>
                        </div>

                        {payRecForm.trackingKind === 'unit_price' ? (
                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label className="text-[10px] text-slate-600 block mb-1">
                                Jumlah (mis. 1 atau kWh)
                              </label>
                              <input
                                type="number"
                                inputMode="decimal"
                                step="any"
                                min="0.01"
                                value={payRecForm.qty}
                                onChange={(e) =>
                                  setPayRecForm({ ...payRecForm, qty: e.target.value })
                                }
                                className="w-full rounded-lg bg-white border border-indigo-100 px-2.5 py-1.5 text-xs font-bold text-slate-900 num-tabular"
                              />
                            </div>
                            <div>
                              <label className="text-[10px] text-slate-600 block mb-1">Satuan</label>
                              <select
                                value={payRecForm.unit}
                                onChange={(e) =>
                                  setPayRecForm({ ...payRecForm, unit: e.target.value })
                                }
                                className="w-full rounded-lg bg-white border border-indigo-100 px-2 py-1.5 text-xs text-slate-900"
                              >
                                {SERVICE_UNIT_OPTIONS.map((u) => (
                                  <option key={u} value={u}>
                                    {u}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </div>
                        ) : (
                          <p className="text-[10px] text-slate-600 leading-snug">
                            Pemakaian berubah-ubah tanpa satuan jelas akan dilabeli{' '}
                            <strong>&ldquo;kenaikan tagihan&rdquo;</strong>, bukan &ldquo;kenaikan
                            harga&rdquo;.
                          </p>
                        )}
                      </>
                    )}
                  </div>

                  {payRecForm.recordPrice && isHighRise && (
                    <div className="flex items-start gap-2 rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-[11px] text-rose-600 font-semibold">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>
                        {riseWord} {formatPercentId(pctDiff)} dibanding pembayaran terakhir (
                        {formatRupiah(Math.round(latestComp.unitPrice), hideBalance)}).
                      </span>
                    </div>
                  )}

                  {error && <p className="text-xs text-rose-600">{error}</p>}

                  <button
                    type="submit"
                    className="w-full py-3 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 text-white font-bold text-sm"
                  >
                    Konfirmasi & Catat
                  </button>
                </form>
              );
            })()}

            {/* FORM TAMBAH MASTER BARANG / JASA */}
            {modalMode === 'addMasterItem' && (
              <form onSubmit={handleSaveMasterItem} className="space-y-3.5">
                <input
                  type="text"
                  placeholder="Nama barang/jasa (contoh: Beras, Minyak Goreng 2 L, WiFi)"
                  value={masterItemForm.name}
                  onChange={(e) => {
                    setMasterItemForm({ ...masterItemForm, name: e.target.value });
                    setError('');
                  }}
                  className="w-full rounded-xl bg-slate-50 border border-indigo-100 px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-violet-500"
                  autoFocus
                />

                <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-50 border border-indigo-100">
                  <button
                    type="button"
                    onClick={() =>
                      setMasterItemForm({
                        ...masterItemForm,
                        type: 'goods',
                        unit: masterItemForm.unit === 'bulan' ? 'pcs' : masterItemForm.unit,
                        priceTrackingMode: 'unit_price',
                      })
                    }
                    className={`py-2 rounded-lg text-xs font-bold ${
                      masterItemForm.type === 'goods'
                        ? 'bg-violet-600 text-white'
                        : 'text-slate-600'
                    }`}
                  >
                    Barang
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setMasterItemForm({
                        ...masterItemForm,
                        type: 'service',
                        unit: masterItemForm.unit === 'pcs' ? 'bulan' : masterItemForm.unit,
                      })
                    }
                    className={`py-2 rounded-lg text-xs font-bold ${
                      masterItemForm.type === 'service'
                        ? 'bg-violet-600 text-white'
                        : 'text-slate-600'
                    }`}
                  >
                    Jasa / Tagihan
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="text-[11px] text-slate-600 block mb-1">Satuan</label>
                    <select
                      value={canonicalUnit(masterItemForm.unit)}
                      onChange={(e) =>
                        setMasterItemForm({ ...masterItemForm, unit: e.target.value })
                      }
                      className="w-full rounded-xl bg-slate-50 border border-indigo-100 px-3 py-2.5 text-xs text-slate-900"
                    >
                      {ALL_UNIT_OPTIONS.map((u) => (
                        <option key={u} value={u}>
                          {u}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-[11px] text-slate-600 block mb-1">Kategori</label>
                    <select
                      value={masterItemForm.categoryId}
                      onChange={(e) =>
                        setMasterItemForm({ ...masterItemForm, categoryId: e.target.value })
                      }
                      className="w-full rounded-xl bg-slate-50 border border-indigo-100 px-3 py-2.5 text-xs text-slate-900"
                    >
                      <option value="">Tanpa kategori</option>
                      {expenseCategories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {masterItemForm.type === 'service' && (
                  <div className="rounded-xl bg-slate-50 border border-indigo-100 p-3 space-y-1.5">
                    <label className="text-[11px] font-bold text-slate-800 block">
                      Mode Pantauan
                    </label>
                    <select
                      value={masterItemForm.priceTrackingMode}
                      onChange={(e) =>
                        setMasterItemForm({ ...masterItemForm, priceTrackingMode: e.target.value })
                      }
                      className="w-full rounded-lg bg-white border border-indigo-100 px-2.5 py-2 text-xs text-slate-900"
                    >
                      <option value="unit_price">Tarif tetap / per satuan (kenaikan harga)</option>
                      <option value="variable_bill">
                        Tagihan pemakaian variabel (kenaikan tagihan)
                      </option>
                    </select>
                  </div>
                )}

                {error && <p className="text-xs text-rose-600">{error}</p>}
                <button
                  type="submit"
                  className="w-full py-3 rounded-xl bg-emerald-700 text-white font-bold text-sm"
                >
                  Simpan Barang / Jasa
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {/* SHEET DETAIL BARANG PER ANGGARAN */}
      {(() => {
        const activeSheetCat = itemsSheetCatId
          ? budgetItems.find((c) => Number(c.id) === Number(itemsSheetCatId)) || null
          : null;
        return (
          <BudgetItemsSheet
            isOpen={Boolean(activeSheetCat)}
            onClose={() => setItemsSheetCatId(null)}
            category={activeSheetCat}
            budgetAmount={activeSheetCat?.budget || 0}
            budgetSpent={activeSheetCat?.spent || 0}
            periodKey={budgetPeriod}
            startDay={startDay}
            hideBalance={hideBalance}
          />
        );
      })()}
    </div>
  );
}
