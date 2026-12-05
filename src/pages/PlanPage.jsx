import { useState, useMemo, useEffect } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Handshake, Target, CalendarClock, Plus, Trash2, CheckCircle2,
  X, ArrowUpRight, ArrowDownLeft, Sparkles, Clock, PieChart,
  ChevronLeft, ChevronRight, Pencil, AlertTriangle
} from 'lucide-react';
import {
  db, addDebt, payDebtInstallment, addGoal, topupGoal, addTransaction
} from '../db/database';
import {
  formatRupiah, formatDateShort, getCurrentMonthPrefix, getIcon, CATEGORY_ICON_OPTIONS
} from '../utils/format';

const GOAL_COLORS = ['#06b6d4', '#10b981', '#8b5cf6', '#f59e0b', '#ec4899', '#3b82f6'];
const BUDGET_COLORS = ['#f43f5e', '#f59e0b', '#06b6d4', '#8b5cf6', '#10b981', '#ec4899'];
const BUDGET_QUICK_AMOUNTS = [
  { label: '+100rb', value: 100000 },
  { label: '+250rb', value: 250000 },
  { label: '+500rb', value: 500000 },
  { label: '+1jt', value: 1000000 },
];

function getTodayStr() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function shiftMonth(monthStr, delta) {
  const [y, m] = monthStr.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function formatMonthLabel(monthStr) {
  const [y, m] = monthStr.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('id-ID', {
    month: 'short',
    year: 'numeric',
  });
}

export default function PlanPage({ initialTab = 'budget' }) {
  const wallets = useLiveQuery(() => db.wallets.toArray()) || [];
  const categories = useLiveQuery(() => db.categories.toArray()) || [];
  const transactions = useLiveQuery(() => db.transactions.toArray()) || [];
  const debts = useLiveQuery(() => db.debts.orderBy('createdAt').reverse().toArray()) || [];
  const goals = useLiveQuery(() => db.goals.orderBy('createdAt').reverse().toArray()) || [];
  const recurring = useLiveQuery(() => db.recurring.orderBy('dueDay').toArray()) || [];
  const hideSetting = useLiveQuery(() => db.settings.get('hideBalance'));

  const hideBalance = hideSetting?.value || false;
  const currentMonth = getCurrentMonthPrefix();
  const todayStr = getTodayStr();

  const [subTab, setSubTab] = useState(initialTab);
  const [budgetMonth, setBudgetMonth] = useState(currentMonth);
  const [budgetFilter, setBudgetFilter] = useState('all');
  const [debtFilter, setDebtFilter] = useState('active');

  useEffect(() => {
    if (initialTab) setSubTab(initialTab);
  }, [initialTab]);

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
    type: 'payable', person: '', amount: '', dueDate: '', note: '', syncWallet: true, walletId: ''
  });
  const [payForm, setPayForm] = useState({ amount: '', syncWallet: true, walletId: '' });
  const [goalForm, setGoalForm] = useState({
    name: '', targetAmount: '', savedAmount: '', deadline: '', color: '#06b6d4'
  });
  const [topupForm, setTopupForm] = useState({ amount: '', syncWallet: true, walletId: '' });
  const [recForm, setRecForm] = useState({
    name: '', type: 'expense', amount: '', dueDay: '1', walletId: '', categoryId: ''
  });

  const defaultWalletId = wallets[0]?.id ? String(wallets[0].id) : '';
  const expenseCategories = useMemo(
    () => categories.filter((c) => c.type === 'expense'),
    [categories]
  );
  const defaultExpCatId = expenseCategories[0]?.id ? String(expenseCategories[0].id) : '';

  const {
    totalAllocated,
    totalBudgetedSpent,
    totalMonthIncome,
    unallocatedIncome,
    budgetItems,
    filteredBudgetItems,
    overBudgetCount,
  } = useMemo(() => {
    const spentByCat = {};
    let monthInc = 0;

    for (const tx of transactions) {
      if (!tx.date?.startsWith(budgetMonth)) continue;
      if (tx.type === 'expense' && tx.categoryId) {
        spentByCat[tx.categoryId] = (spentByCat[tx.categoryId] || 0) + (Number(tx.amount) || 0);
      } else if (tx.type === 'income') {
        monthInc += Number(tx.amount) || 0;
      }
    }

    let allocated = 0;
    let budgetedSpent = 0;
    let overCount = 0;

    const items = expenseCategories
      .map((cat) => {
        const budget = Number(cat.budget) || 0;
        const spent = spentByCat[cat.id] || 0;
        const ratio = budget > 0 ? (spent / budget) * 100 : 0;
        const isOver = budget > 0 && spent > budget;
        const isWarn = budget > 0 && ratio >= 80 && !isOver;

        if (budget > 0) {
          allocated += budget;
          budgetedSpent += spent;
        }
        if (isOver) overCount += 1;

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

    const filtered = items.filter((item) => {
      if (budgetFilter === 'active') return item.budget > 0;
      if (budgetFilter === 'warn') return item.isOver || item.isWarn;
      return true;
    });

    return {
      totalAllocated: allocated,
      totalBudgetedSpent: budgetedSpent,
      totalMonthIncome: monthInc,
      unallocatedIncome: monthInc - allocated,
      budgetItems: items,
      filteredBudgetItems: filtered,
      overBudgetCount: overCount,
    };
  }, [expenseCategories, transactions, budgetMonth, budgetFilter]);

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

  const closeModal = () => {
    setModalMode(null);
    setSelectedItem(null);
    setError('');
  };

  // --- HANDLERS ALOKASI BUDGET ---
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
    const unbudgeted = expenseCategories.find((c) => !(Number(c.budget) > 0));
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
      budget: numeric,
      color: budgetForm.color || selectedItem.color || '#f43f5e',
      icon: budgetForm.icon || selectedItem.icon || 'ShoppingBag',
    });
    closeModal();
  };

  const handleResetBudget = async () => {
    if (!selectedItem) return;
    await db.categories.update(selectedItem.id, { budget: 0 });
    closeModal();
  };

  const handleDeleteBudgetCategory = async () => {
    if (!selectedItem) return;
    const usedCount = await db.transactions
      .where('categoryId')
      .equals(selectedItem.id)
      .count();
    if (usedCount > 0) {
      setError(`Tidak bisa dihapus permanen karena masih dipakai di ${usedCount} transaksi. Gunakan "Reset Batas" jika hanya ingin menghapus alokasinya.`);
      return;
    }
    await db.categories.delete(selectedItem.id);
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
      await db.categories.update(Number(newBudgetCatForm.categoryId), { budget: numeric });
    } else {
      if (!newBudgetCatForm.name.trim()) {
        setError('Nama anggaran wajib diisi.');
        return;
      }
      await db.categories.add({
        name: newBudgetCatForm.name.trim(),
        type: 'expense',
        color: newBudgetCatForm.color || '#f43f5e',
        icon: newBudgetCatForm.icon || 'ShoppingBag',
        budget: numeric,
      });
    }
    closeModal();
  };

  // --- HANDLERS HUTANG ---
  const openAddDebt = () => {
    setDebtForm({
      type: 'payable', person: '', amount: '', dueDate: '', note: '',
      syncWallet: true, walletId: defaultWalletId
    });
    setError('');
    setModalMode('addDebt');
  };

  const openPayDebt = (debt) => {
    const rem = Math.max(0, debt.amount - (debt.paidAmount || 0));
    setSelectedItem(debt);
    setPayForm({ amount: String(rem), syncWallet: true, walletId: defaultWalletId });
    setError('');
    setModalMode('payDebt');
  };

  const handleSaveDebt = async (e) => {
    e.preventDefault();
    try {
      await addDebt({
        ...debtForm,
        amount: Number(debtForm.amount),
        walletId: debtForm.walletId || defaultWalletId,
      });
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
      });
      closeModal();
    } catch (err) {
      setError(err.message);
    }
  };

  // --- HANDLERS TARGET TABUNGAN ---
  const openAddGoal = () => {
    setGoalForm({ name: '', targetAmount: '', savedAmount: '', deadline: '', color: '#06b6d4' });
    setError('');
    setModalMode('addGoal');
  };

  const openTopupGoal = (goal) => {
    setSelectedItem(goal);
    setTopupForm({ amount: '', syncWallet: true, walletId: defaultWalletId });
    setError('');
    setModalMode('topupGoal');
  };

  const handleSaveGoal = async (e) => {
    e.preventDefault();
    try {
      await addGoal({
        ...goalForm,
        targetAmount: Number(goalForm.targetAmount),
        savedAmount: Number(goalForm.savedAmount || 0),
      });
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
      });
      closeModal();
    } catch (err) {
      setError(err.message);
    }
  };

  // --- HANDLERS TAGIHAN RUTIN ---
  const openAddRecurring = () => {
    setRecForm({
      name: '', type: 'expense', amount: '', dueDay: '1',
      walletId: defaultWalletId, categoryId: defaultExpCatId
    });
    setError('');
    setModalMode('addRecurring');
  };

  const handleSaveRecurring = async (e) => {
    e.preventDefault();
    if (!recForm.name.trim() || !Number(recForm.amount)) {
      setError('Nama dan nominal wajib diisi.');
      return;
    }
    await db.recurring.add({
      name: recForm.name.trim(),
      type: recForm.type,
      amount: Number(recForm.amount),
      dueDay: Math.min(31, Math.max(1, Number(recForm.dueDay) || 1)),
      walletId: Number(recForm.walletId || defaultWalletId),
      categoryId: recForm.categoryId ? Number(recForm.categoryId) : null,
      lastPaidMonth: '',
      createdAt: new Date().toISOString(),
    });
    closeModal();
  };

  const handlePayRecurring = async (item) => {
    await addTransaction({
      type: item.type,
      amount: item.amount,
      categoryId: item.categoryId,
      walletId: item.walletId || Number(defaultWalletId),
      date: todayStr,
      note: `Rutin: ${item.name}`,
      systemTag: 'recurring',
    });
    await db.recurring.update(item.id, { lastPaidMonth: currentMonth });
  };

  const formatNumInput = (val) => (val ? Number(val).toLocaleString('id-ID') : '');
  const totalBudgetPct =
    totalAllocated > 0 ? Math.min(100, (totalBudgetedSpent / totalAllocated) * 100) : 0;
  const isTotalOver = totalAllocated > 0 && totalBudgetedSpent > totalAllocated;

  // Komponen Pemilih Ikon
  const renderIconPicker = (selectedIcon, selectedColor, onSelect) => (
    <div>
      <label className="text-[11px] text-slate-400 block mb-1.5">Ikon</label>
      <div className="grid grid-cols-6 gap-1.5 max-h-32 overflow-y-auto p-1 rounded-xl bg-slate-950/70 border border-slate-800">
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
                  ? 'ring-2 ring-cyan-400 bg-slate-800'
                  : 'bg-slate-900/80 text-slate-400 hover:text-slate-200'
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
          <p className="text-[11px] uppercase tracking-widest text-cyan-400 font-semibold">
            Perencanaan
          </p>
          <h1 className="text-xl font-bold text-white">Rencana Keuangan</h1>
        </div>
        <button
          onClick={() => {
            if (subTab === 'budget') openAddBudgetModal();
            else if (subTab === 'debts') openAddDebt();
            else if (subTab === 'goals') openAddGoal();
            else openAddRecurring();
          }}
          className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 text-slate-950 text-xs font-bold flex items-center gap-1.5 shadow-lg shadow-emerald-500/20 active:scale-95 transition"
        >
          <Plus className="w-4 h-4" strokeWidth={2.5} /> Tambah
        </button>
      </header>

      {/* Sub-Tab Switcher (4 Tab) */}
      <div className="grid grid-cols-4 gap-1 p-1 rounded-2xl glass-card">
        {[
          { id: 'budget', label: 'Alokasi', icon: PieChart },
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
              className={`py-2.5 rounded-xl text-[11px] font-semibold flex flex-col items-center justify-center gap-1 transition ${
                active
                  ? 'bg-gradient-to-r from-emerald-500/20 to-cyan-500/20 text-cyan-300 border border-cyan-500/30'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* TAB 0: ALOKASI ANGGARAN */}
      {subTab === 'budget' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-300">Periode Realisasi</span>
            <div className="flex items-center gap-1 glass-card rounded-xl p-1">
              <button
                onClick={() => setBudgetMonth((m) => shiftMonth(m, -1))}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/70"
                aria-label="Bulan Sebelumnya"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="text-xs font-semibold text-slate-200 px-2 min-w-[88px] text-center">
                {formatMonthLabel(budgetMonth)}
              </span>
              <button
                onClick={() => setBudgetMonth((m) => shiftMonth(m, 1))}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/70"
                aria-label="Bulan Berikutnya"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="glass-card rounded-2xl p-4 space-y-3 border-cyan-500/20">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-[11px] text-slate-400">Terpakai dari Total Alokasi</p>
                <p className="text-xl font-extrabold text-white mt-0.5 num-tabular">
                  {formatRupiah(totalBudgetedSpent, hideBalance)}
                </p>
                <p className="text-xs text-slate-400 mt-0.5 num-tabular">
                  dari anggaran {formatRupiah(totalAllocated, hideBalance)}
                </p>
              </div>
              <span
                className={`text-sm font-black px-2.5 py-1 rounded-xl num-tabular ${
                  isTotalOver
                    ? 'bg-rose-500/20 text-rose-300'
                    : totalBudgetPct >= 80
                    ? 'bg-amber-500/20 text-amber-300'
                    : 'bg-emerald-500/20 text-emerald-300'
                }`}
              >
                {totalAllocated > 0 ? Math.round((totalBudgetedSpent / totalAllocated) * 100) : 0}%
              </span>
            </div>

            <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  isTotalOver
                    ? 'bg-rose-500'
                    : totalBudgetPct >= 80
                    ? 'bg-amber-400'
                    : 'bg-gradient-to-r from-emerald-400 to-cyan-400'
                }`}
                style={{ width: `${totalBudgetPct}%` }}
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-slate-800/80">
              <div>
                <p className="text-[10px] text-slate-400">
                  {isTotalOver ? 'Melebihi Anggaran' : 'Sisa Anggaran'}
                </p>
                <p
                  className={`text-xs font-bold mt-0.5 num-tabular truncate ${
                    isTotalOver ? 'text-rose-400' : 'text-emerald-400'
                  }`}
                >
                  {formatRupiah(Math.abs(totalAllocated - totalBudgetedSpent), hideBalance)}
                </p>
              </div>
              <div>
                <p className="text-[10px] text-slate-400">
                  {totalMonthIncome > 0 ? 'Pemasukan Blm Dialokasi' : 'Pemasukan Bulan Ini'}
                </p>
                <p
                  className={`text-xs font-bold mt-0.5 num-tabular truncate ${
                    totalMonthIncome > 0 && unallocatedIncome < 0
                      ? 'text-amber-400'
                      : 'text-cyan-300'
                  }`}
                >
                  {totalMonthIncome > 0
                    ? formatRupiah(unallocatedIncome, hideBalance)
                    : formatRupiah(0, hideBalance)}
                </p>
              </div>
            </div>

            {overBudgetCount > 0 && (
              <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-rose-500/15 border border-rose-500/25 text-rose-300 text-xs font-medium">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{overBudgetCount} kategori melebihi batas anggaran bulan ini.</span>
              </div>
            )}
          </div>

          <div className="flex gap-2">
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
                className={`px-3 py-1.5 rounded-full text-xs font-semibold transition ${
                  budgetFilter === f.id
                    ? 'bg-slate-100 text-slate-950'
                    : 'glass-card text-slate-400'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {filteredBudgetItems.length === 0 ? (
            <div className="glass-card rounded-2xl p-8 text-center">
              <p className="text-sm font-medium text-slate-300">Belum ada kategori di filter ini</p>
              <p className="text-xs text-slate-500 mt-1">
                Tekan tombol Tambah atau ketuk Edit pada kategori untuk menetapkan budget.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredBudgetItems.map((cat) => {
                const Icon = getIcon(cat.icon);
                const barColor = cat.isOver
                  ? 'bg-rose-500'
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
                            <h3 className="text-sm font-bold text-white truncate">{cat.name}</h3>
                            {cat.isOver && (
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300">
                                OVER
                              </span>
                            )}
                            {cat.isWarn && (
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300">
                                {Math.round(cat.ratio)}%
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-400 num-tabular truncate">
                            {cat.budget > 0
                              ? `${formatRupiah(cat.spent, hideBalance)} / ${formatRupiah(cat.budget, hideBalance)}`
                              : `Terpakai ${formatRupiah(cat.spent, hideBalance)} • Belum diatur`}
                          </p>
                        </div>
                      </div>

                      <button
                        onClick={() => openEditBudget(cat)}
                        className="px-3 py-1.5 rounded-xl bg-slate-800/90 hover:bg-slate-700 text-cyan-300 text-xs font-semibold flex items-center gap-1 shrink-0 transition"
                      >
                        <Pencil className="w-3 h-3" />
                        Edit
                      </button>
                    </div>

                    {cat.budget > 0 && (
                      <div className="space-y-1">
                        <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${barColor}`}
                            style={{ width: `${Math.min(cat.ratio, 100)}%` }}
                          />
                        </div>
                        <div className="flex items-center justify-between text-[11px] num-tabular">
                          <span className={cat.isOver ? 'text-rose-400 font-semibold' : 'text-slate-400'}>
                            {cat.isOver
                              ? `Lebih ${formatRupiah(Math.abs(cat.remaining), hideBalance)}`
                              : `Sisa ${formatRupiah(cat.remaining, hideBalance)}`}
                          </span>
                          <span className="text-slate-400 font-semibold">
                            {Math.round(cat.ratio)}%
                          </span>
                        </div>
                      </div>
                    )}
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
            <div className="glass-card rounded-2xl p-4 border-rose-500/20">
              <div className="flex items-center gap-1.5 text-rose-400 text-[11px] font-medium">
                <ArrowUpRight className="w-3.5 h-3.5" /> Total Hutang
              </div>
              <p className="text-base font-bold text-white mt-1 num-tabular truncate">
                {formatRupiah(totalPayable, hideBalance)}
              </p>
            </div>
            <div className="glass-card rounded-2xl p-4 border-cyan-500/20">
              <div className="flex items-center gap-1.5 text-cyan-400 text-[11px] font-medium">
                <ArrowDownLeft className="w-3.5 h-3.5" /> Total Piutang
              </div>
              <p className="text-base font-bold text-white mt-1 num-tabular truncate">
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
                    ? 'bg-slate-100 text-slate-950'
                    : 'glass-card text-slate-400'
                }`}
              >
                {st === 'active' ? 'Berjalan' : 'Lunas'}
              </button>
            ))}
          </div>

          {filteredDebts.length === 0 ? (
            <div className="glass-card rounded-2xl p-8 text-center">
              <p className="text-sm font-medium text-slate-300">
                {debtFilter === 'active' ? 'Tidak ada catatan berjalan' : 'Belum ada riwayat lunas'}
              </p>
              <p className="text-xs text-slate-500 mt-1">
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

                return (
                  <div key={d.id} className="glass-card rounded-2xl p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${
                              isPayable
                                ? 'bg-rose-500/20 text-rose-300'
                                : 'bg-cyan-500/20 text-cyan-300'
                            }`}
                          >
                            {isPayable ? 'HUTANG' : 'PIUTANG'}
                          </span>
                          {isOverdue && (
                            <span className="text-[10px] font-semibold text-amber-400 flex items-center gap-0.5">
                              <Clock className="w-3 h-3" /> Jatuh Tempo
                            </span>
                          )}
                        </div>
                        <h3 className="text-sm font-bold text-white mt-1.5 truncate">{d.person}</h3>
                        {(d.dueDate || d.note) && (
                          <p className="text-[11px] text-slate-400 truncate mt-0.5">
                            {d.dueDate ? `Tempo: ${formatDateShort(d.dueDate)}` : ''}
                            {d.dueDate && d.note ? ' • ' : ''}
                            {d.note}
                          </p>
                        )}
                      </div>

                      <div className="text-right shrink-0">
                        <p className="text-[10px] text-slate-400">
                          {d.status === 'paid' ? 'Total' : 'Sisa'}
                        </p>
                        <p className="text-sm font-bold text-white num-tabular">
                          {formatRupiah(d.status === 'paid' ? d.amount : rem, hideBalance)}
                        </p>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${
                            isPayable ? 'bg-rose-500' : 'bg-cyan-400'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <div className="flex justify-between text-[10px] text-slate-400 num-tabular">
                        <span>Terbayar {formatRupiah(paid, hideBalance)}</span>
                        <span>{pct.toFixed(0)}%</span>
                      </div>
                    </div>

                    <div className="flex items-center justify-end gap-2 pt-1">
                      <button
                        onClick={() => db.debts.delete(d.id)}
                        className="p-2 rounded-xl bg-slate-800/80 text-slate-400 hover:text-rose-400 transition"
                        aria-label="Hapus"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                      {d.status !== 'paid' && (
                        <button
                          onClick={() => openPayDebt(d)}
                          className={`px-3.5 py-2 rounded-xl text-xs font-bold transition ${
                            isPayable
                              ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30 hover:bg-rose-500/30'
                              : 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30 hover:bg-cyan-500/30'
                          }`}
                        >
                          {isPayable ? 'Bayar Cicilan' : 'Terima Bayar'}
                        </button>
                      )}
                    </div>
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
              <p className="text-[11px] text-slate-400 flex items-center gap-1">
                <Sparkles className="w-3.5 h-3.5 text-cyan-400" /> Total Tabungan Impian
              </p>
              <p className="text-xl font-bold text-white mt-0.5 num-tabular">
                {formatRupiah(totalSaved, hideBalance)}
              </p>
              <p className="text-[11px] text-slate-400 mt-0.5 num-tabular">
                dari target {formatRupiah(totalTarget, hideBalance)}
              </p>
            </div>
            <div className="text-right">
              <span className="text-2xl font-black bg-gradient-to-r from-emerald-400 to-cyan-400 bg-clip-text text-transparent num-tabular">
                {totalTarget > 0 ? Math.min(100, Math.round((totalSaved / totalTarget) * 100)) : 0}%
              </span>
            </div>
          </div>

          {goals.length === 0 ? (
            <div className="glass-card rounded-2xl p-8 text-center">
              <p className="text-sm font-medium text-slate-300">Belum ada target tabungan</p>
              <p className="text-xs text-slate-500 mt-1">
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

                return (
                  <div key={g.id} className="glass-card rounded-2xl p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: g.color || '#06b6d4' }}
                          />
                          <h3 className="text-sm font-bold text-white truncate">{g.name}</h3>
                        </div>
                        {g.deadline && (
                          <p className="text-[11px] text-slate-400 mt-0.5">
                            Target: {formatDateShort(g.deadline)}
                          </p>
                        )}
                      </div>
                      <span
                        className="text-xs font-bold px-2 py-0.5 rounded-lg num-tabular"
                        style={{
                          backgroundColor: `${g.color || '#06b6d4'}20`,
                          color: g.color || '#06b6d4',
                        }}
                      >
                        {pct.toFixed(0)}%
                      </span>
                    </div>

                    <div className="space-y-1.5">
                      <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{ width: `${pct}%`, backgroundColor: g.color || '#06b6d4' }}
                        />
                      </div>
                      <div className="flex justify-between text-xs num-tabular">
                        <span className="font-semibold text-white">
                          {formatRupiah(g.savedAmount, hideBalance)}
                        </span>
                        <span className="text-slate-400">
                          {formatRupiah(g.targetAmount, hideBalance)}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-end gap-2 pt-1">
                      <button
                        onClick={() => db.goals.delete(g.id)}
                        className="p-2 rounded-xl bg-slate-800/80 text-slate-400 hover:text-rose-400"
                        aria-label="Hapus Target"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                      {done ? (
                        <span className="px-3 py-1.5 rounded-xl bg-emerald-500/20 text-emerald-300 text-xs font-bold flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Tercapai
                        </span>
                      ) : (
                        <button
                          onClick={() => openTopupGoal(g)}
                          className="px-3.5 py-2 rounded-xl bg-emerald-500/20 border border-emerald-500/30 text-emerald-300 text-xs font-bold hover:bg-emerald-500/30 transition"
                        >
                          + Setor
                        </button>
                      )}
                    </div>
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
          {recurring.length === 0 ? (
            <div className="glass-card rounded-2xl p-8 text-center">
              <p className="text-sm font-medium text-slate-300">Belum ada tagihan rutin</p>
              <p className="text-xs text-slate-500 mt-1">
                Catat biaya bulanan seperti Listrik, WiFi, atau Cicilan agar bisa dibayar 1 klik.
              </p>
            </div>
          ) : (
            recurring.map((item) => {
              const isPaidThisMonth = item.lastPaidMonth === currentMonth;
              return (
                <div
                  key={item.id}
                  className="glass-card rounded-2xl p-4 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-violet-500/20 text-violet-300">
                        TGL {item.dueDay}
                      </span>
                      <h3 className="text-sm font-bold text-white truncate">{item.name}</h3>
                    </div>
                    <p
                      className={`text-sm font-bold mt-1 num-tabular ${
                        item.type === 'income' ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {item.type === 'income' ? '+' : '-'}
                      {formatRupiah(item.amount, hideBalance)}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={() => db.recurring.delete(item.id)}
                      className="p-2 rounded-xl bg-slate-800/80 text-slate-400 hover:text-rose-400"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                    {isPaidThisMonth ? (
                      <span className="px-3 py-2 rounded-xl bg-emerald-500/15 text-emerald-400 text-xs font-bold flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Lunas
                      </span>
                    ) : (
                      <button
                        onClick={() => handlePayRecurring(item)}
                        className="px-3.5 py-2 rounded-xl bg-cyan-500 text-slate-950 text-xs font-bold active:scale-95 transition"
                      >
                        Catat
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* MODAL MULTI-FUNGSI */}
      {modalMode && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end justify-center">
          <div className="w-full max-w-md bg-slate-900 rounded-t-3xl border-t border-slate-700/60 p-5 max-h-[90vh] overflow-y-auto animate-sheet">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-bold text-white">
                {modalMode === 'editBudget' && 'Edit Anggaran'}
                {modalMode === 'addBudgetCat' && 'Tambah Anggaran Baru'}
                {modalMode === 'addDebt' && 'Catat Hutang / Piutang'}
                {modalMode === 'payDebt' &&
                  (selectedItem?.type === 'payable' ? 'Bayar Cicilan Hutang' : 'Terima Pembayaran')}
                {modalMode === 'addGoal' && 'Buat Target Tabungan'}
                {modalMode === 'topupGoal' && `Setor ke ${selectedItem?.name}`}
                {modalMode === 'addRecurring' && 'Tambah Tagihan Rutin'}
              </h2>
              <button
                onClick={closeModal}
                className="p-2 rounded-xl bg-slate-800 text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* FORM EDIT / UPDATE / DELETE ANGGARAN */}
            {modalMode === 'editBudget' && (
              <form onSubmit={handleSaveEditBudget} className="space-y-3.5">
                <div>
                  <label className="text-[11px] text-slate-400 block mb-1.5">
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
                    className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-cyan-400"
                    autoFocus
                  />
                </div>

                <div>
                  <label className="text-[11px] text-slate-400 block mb-1.5">Warna</label>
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

                <div className="rounded-2xl bg-slate-950 border border-slate-800 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] text-slate-400">
                      Batas Anggaran Bulanan (Rp)
                    </label>
                    {selectedItem?.budget > 0 && (
                      <button
                        type="button"
                        onClick={handleResetBudget}
                        className="text-[11px] text-amber-400 hover:underline font-semibold"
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
                    className="w-full bg-transparent text-2xl font-bold text-white num-tabular focus:outline-none"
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
                        className="flex-1 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-[11px] font-semibold text-cyan-300"
                      >
                        {q.label}
                      </button>
                    ))}
                  </div>
                </div>

                {error && (
                  <p className="text-xs text-rose-400 bg-rose-500/10 border border-rose-500/20 rounded-xl px-3 py-2">
                    {error}
                  </p>
                )}

                <div className="flex gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleDeleteBudgetCategory}
                    className="px-4 py-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-400 hover:bg-rose-500/25 flex items-center justify-center gap-1.5 text-xs font-bold"
                    aria-label="Hapus Anggaran"
                  >
                    <Trash2 className="w-4 h-4" /> Hapus
                  </button>
                  <button
                    type="submit"
                    className="flex-1 py-3 rounded-xl bg-gradient-to-r from-emerald-400 to-cyan-400 text-slate-950 font-bold text-sm"
                  >
                    Update Anggaran
                  </button>
                </div>
              </form>
            )}

            {/* FORM TAMBAH ALOKASI / ANGGARAN BARU */}
            {modalMode === 'addBudgetCat' && (
              <form onSubmit={handleSaveAddBudget} className="space-y-3.5">
                <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-950 border border-slate-800">
                  <button
                    type="button"
                    onClick={() => {
                      setNewBudgetCatForm({ ...newBudgetCatForm, mode: 'new' });
                      setError('');
                    }}
                    className={`py-2 rounded-lg text-xs font-bold ${
                      newBudgetCatForm.mode === 'new'
                        ? 'bg-emerald-500 text-slate-950'
                        : 'text-slate-400'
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
                        ? 'bg-cyan-500 text-slate-950'
                        : 'text-slate-400'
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
                    className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3.5 py-2.5 text-sm text-white"
                  >
                    {expenseCategories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} {c.budget > 0 ? `(Saat ini: ${formatRupiah(c.budget)})` : ''}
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
                      className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-cyan-400"
                      autoFocus
                    />
                    <div>
                      <label className="text-[11px] text-slate-400 block mb-1.5">Warna Kategori</label>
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

                <div className="rounded-2xl bg-slate-950 border border-slate-800 p-3.5 space-y-2.5">
                  <label className="text-[11px] text-slate-400 block">
                    Nominal Alokasi Bulanan (Rp)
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
                    className="w-full bg-transparent text-2xl font-bold text-white num-tabular focus:outline-none"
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
                        className="flex-1 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-[11px] font-semibold text-cyan-300"
                      >
                        {q.label}
                      </button>
                    ))}
                  </div>
                </div>

                {error && <p className="text-xs text-rose-400">{error}</p>}
                <button
                  type="submit"
                  className="w-full py-3 rounded-xl bg-gradient-to-r from-emerald-400 to-cyan-400 text-slate-950 font-bold text-sm"
                >
                  Simpan Anggaran
                </button>
              </form>
            )}

            {/* FORM TAMBAH HUTANG / PIUTANG */}
            {modalMode === 'addDebt' && (
              <form onSubmit={handleSaveDebt} className="space-y-3.5">
                <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-950 border border-slate-800">
                  <button
                    type="button"
                    onClick={() => setDebtForm({ ...debtForm, type: 'payable' })}
                    className={`py-2 rounded-lg text-xs font-bold ${
                      debtForm.type === 'payable' ? 'bg-rose-500 text-white' : 'text-slate-400'
                    }`}
                  >
                    Saya Berhutang
                  </button>
                  <button
                    type="button"
                    onClick={() => setDebtForm({ ...debtForm, type: 'receivable' })}
                    className={`py-2 rounded-lg text-xs font-bold ${
                      debtForm.type === 'receivable' ? 'bg-cyan-500 text-slate-950' : 'text-slate-400'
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
                  className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-cyan-500"
                />

                <input
                  type="text"
                  inputMode="numeric"
                  placeholder="Nominal (Rp)"
                  value={formatNumInput(debtForm.amount)}
                  onChange={(e) =>
                    setDebtForm({ ...debtForm, amount: e.target.value.replace(/\D/g, '') })
                  }
                  className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3.5 py-2.5 text-sm font-bold text-white focus:outline-none focus:border-cyan-500"
                />

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="text-[11px] text-slate-400 block mb-1">Jatuh Tempo</label>
                    <input
                      type="date"
                      value={debtForm.dueDate}
                      onChange={(e) => setDebtForm({ ...debtForm, dueDate: e.target.value })}
                      className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-slate-400 block mb-1">Catatan</label>
                    <input
                      type="text"
                      placeholder="Opsional"
                      value={debtForm.note}
                      onChange={(e) => setDebtForm({ ...debtForm, note: e.target.value })}
                      className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-xs text-white"
                    />
                  </div>
                </div>

                <label className="flex items-center gap-2 text-xs text-slate-300 pt-1">
                  <input
                    type="checkbox"
                    checked={debtForm.syncWallet}
                    onChange={(e) => setDebtForm({ ...debtForm, syncWallet: e.target.checked })}
                    className="accent-emerald-500"
                  />
                  Sinkronkan langsung ke saldo dompet
                </label>

                {debtForm.syncWallet && (
                  <select
                    value={debtForm.walletId}
                    onChange={(e) => setDebtForm({ ...debtForm, walletId: e.target.value })}
                    className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2.5 text-xs text-white"
                  >
                    {wallets.map((w) => (
                      <option key={w.id} value={w.id}>{w.name}</option>
                    ))}
                  </select>
                )}

                {error && <p className="text-xs text-rose-400">{error}</p>}
                <button
                  type="submit"
                  className="w-full py-3 rounded-xl bg-emerald-500 text-slate-950 font-bold text-sm"
                >
                  Simpan
                </button>
              </form>
            )}

            {/* FORM BAYAR CICILAN HUTANG */}
            {modalMode === 'payDebt' && (
              <form onSubmit={handlePayDebt} className="space-y-3.5">
                <p className="text-xs text-slate-400">
                  Pihak: <span className="text-white font-semibold">{selectedItem?.person}</span>
                </p>
                <input
                  type="text"
                  inputMode="numeric"
                  placeholder="Nominal bayar (Rp)"
                  value={formatNumInput(payForm.amount)}
                  onChange={(e) =>
                    setPayForm({ ...payForm, amount: e.target.value.replace(/\D/g, '') })
                  }
                  className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3.5 py-2.5 text-base font-bold text-white"
                />
                <label className="flex items-center gap-2 text-xs text-slate-300">
                  <input
                    type="checkbox"
                    checked={payForm.syncWallet}
                    onChange={(e) => setPayForm({ ...payForm, syncWallet: e.target.checked })}
                    className="accent-emerald-500"
                  />
                  Potong / tambah saldo dompet otomatis
                </label>
                {payForm.syncWallet && (
                  <select
                    value={payForm.walletId}
                    onChange={(e) => setPayForm({ ...payForm, walletId: e.target.value })}
                    className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2.5 text-xs text-white"
                  >
                    {wallets.map((w) => (
                      <option key={w.id} value={w.id}>{w.name}</option>
                    ))}
                  </select>
                )}
                {error && <p className="text-xs text-rose-400">{error}</p>}
                <button
                  type="submit"
                  className="w-full py-3 rounded-xl bg-emerald-500 text-slate-950 font-bold text-sm"
                >
                  Konfirmasi Pembayaran
                </button>
              </form>
            )}

            {/* FORM TAMBAH TARGET TABUNGAN */}
            {modalMode === 'addGoal' && (
              <form onSubmit={handleSaveGoal} className="space-y-3.5">
                <input
                  type="text"
                  placeholder="Nama target (contoh: Dana Darurat)"
                  value={goalForm.name}
                  onChange={(e) => setGoalForm({ ...goalForm, name: e.target.value })}
                  className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3.5 py-2.5 text-sm text-white"
                />
                <input
                  type="text"
                  inputMode="numeric"
                  placeholder="Nominal Target (Rp)"
                  value={formatNumInput(goalForm.targetAmount)}
                  onChange={(e) =>
                    setGoalForm({ ...goalForm, targetAmount: e.target.value.replace(/\D/g, '') })
                  }
                  className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3.5 py-2.5 text-sm font-bold text-white"
                />
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="text-[11px] text-slate-400 block mb-1">Sudah Terkumpul</label>
                    <input
                      type="text"
                      inputMode="numeric"
                      placeholder="0"
                      value={formatNumInput(goalForm.savedAmount)}
                      onChange={(e) =>
                        setGoalForm({ ...goalForm, savedAmount: e.target.value.replace(/\D/g, '') })
                      }
                      className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-slate-400 block mb-1">Batas Waktu</label>
                    <input
                      type="date"
                      value={goalForm.deadline}
                      onChange={(e) => setGoalForm({ ...goalForm, deadline: e.target.value })}
                      className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-xs text-white"
                    />
                  </div>
                </div>
                <div>
                  <label className="text-[11px] text-slate-400 block mb-1.5">Warna Aksen</label>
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
                {error && <p className="text-xs text-rose-400">{error}</p>}
                <button
                  type="submit"
                  className="w-full py-3 rounded-xl bg-emerald-500 text-slate-950 font-bold text-sm"
                >
                  Simpan Target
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
                  className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3.5 py-2.5 text-base font-bold text-white"
                  autoFocus
                />
                <label className="flex items-center gap-2 text-xs text-slate-300">
                  <input
                    type="checkbox"
                    checked={topupForm.syncWallet}
                    onChange={(e) => setTopupForm({ ...topupForm, syncWallet: e.target.checked })}
                    className="accent-emerald-500"
                  />
                  Potong saldo dari dompet
                </label>
                {topupForm.syncWallet && (
                  <select
                    value={topupForm.walletId}
                    onChange={(e) => setTopupForm({ ...topupForm, walletId: e.target.value })}
                    className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2.5 text-xs text-white"
                  >
                    {wallets.map((w) => (
                      <option key={w.id} value={w.id}>{w.name}</option>
                    ))}
                  </select>
                )}
                {error && <p className="text-xs text-rose-400">{error}</p>}
                <button
                  type="submit"
                  className="w-full py-3 rounded-xl bg-emerald-500 text-slate-950 font-bold text-sm"
                >
                  Setor Sekarang
                </button>
              </form>
            )}

            {/* FORM TAMBAH TAGIHAN RUTIN */}
            {modalMode === 'addRecurring' && (
              <form onSubmit={handleSaveRecurring} className="space-y-3.5">
                <input
                  type="text"
                  placeholder="Nama tagihan (contoh: WiFi, Listrik, Kos)"
                  value={recForm.name}
                  onChange={(e) => setRecForm({ ...recForm, name: e.target.value })}
                  className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3.5 py-2.5 text-sm text-white"
                />
                <div className="grid grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    inputMode="numeric"
                    placeholder="Nominal (Rp)"
                    value={formatNumInput(recForm.amount)}
                    onChange={(e) =>
                      setRecForm({ ...recForm, amount: e.target.value.replace(/\D/g, '') })
                    }
                    className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3.5 py-2.5 text-sm font-bold text-white"
                  />
                  <input
                    type="number"
                    min={1}
                    max={31}
                    placeholder="Tgl (1-31)"
                    value={recForm.dueDay}
                    onChange={(e) => setRecForm({ ...recForm, dueDay: e.target.value })}
                    className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2.5 text-sm text-white"
                  />
                </div>
                <select
                  value={recForm.walletId}
                  onChange={(e) => setRecForm({ ...recForm, walletId: e.target.value })}
                  className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2.5 text-xs text-white"
                >
                  {wallets.map((w) => (
                    <option key={w.id} value={w.id}>Dompet: {w.name}</option>
                  ))}
                </select>
                {error && <p className="text-xs text-rose-400">{error}</p>}
                <button
                  type="submit"
                  className="w-full py-3 rounded-xl bg-emerald-500 text-slate-950 font-bold text-sm"
                >
                  Simpan Tagihan
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}