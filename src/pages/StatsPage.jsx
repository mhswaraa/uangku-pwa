import { useState, useMemo, useEffect } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ChevronLeft, ChevronRight, Plus, Check, X, Trash2, TrendingUp, TrendingDown, Minus,
  Copy, ListOrdered, ArrowDownLeft, ArrowUpRight,
} from 'lucide-react';
import {
  db, setCategoryBudget, copyCategoryBudgets, deleteCategoryWithBudgets,
} from '../db/database';
import {
  formatRupiah, getIcon, CATEGORY_ICON_OPTIONS,
} from '../utils/format';
import {
  getCurrentPeriodKey, shiftMonthKey, getPeriodRange, normalizeStartDay,
  formatPeriodPickerLabel, formatPeriodRangeLabel,
} from '../utils/period';
import {
  getPeriodTotals, getYearTotals, getExpenseTrend, getSavingRateTrend, MONTH_NAMES,
  isDateInYearPeriod,
} from '../utils/analytics';

const TONE_BADGE = {
  good: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  bad: 'bg-rose-50 text-rose-600 border-rose-200',
  neutral: 'bg-indigo-50 text-slate-600 border-indigo-100',
};

export default function StatsPage() {
  const categories = useLiveQuery(() => db.categories.toArray()) || [];
  const transactions = useLiveQuery(() => db.transactions.toArray()) || [];
  const hideSetting = useLiveQuery(() => db.settings.get('hideBalance'));
  const paydaySetting = useLiveQuery(() => db.settings.get('paydayDay'));

  const hideBalance = hideSetting?.value || false;
  const startDay = normalizeStartDay(paydaySetting?.value ?? 1);

  const currentPeriod = getCurrentPeriodKey(startDay);
  const [selectedMonth, setSelectedMonth] = useState(() => getCurrentPeriodKey(1));
  const [periodMode, setPeriodMode] = useState('monthly'); // 'monthly' | 'yearly'
  const [selectedYear, setSelectedYear] = useState(() => Number(getCurrentPeriodKey(1).slice(0, 4)));
  const [viewType, setViewType] = useState('expense');
  const [budgetNotice, setBudgetNotice] = useState('');

  // Saat Tanggal Awal Buku berubah, kembali ke periode berjalan
  useEffect(() => {
    const key = getCurrentPeriodKey(startDay);
    setSelectedMonth(key);
    setSelectedYear(Number(key.slice(0, 4)));
  }, [startDay]);

  const changePeriodMode = (mode) => {
    if (mode === periodMode) return;
    if (mode === 'yearly') {
      setSelectedYear(Number(selectedMonth.slice(0, 4)));
      setEditingBudgetId(null);
      setIsAddingBudget(false);
    } else {
      setSelectedMonth(`${selectedYear}-${selectedMonth.slice(5)}`);
    }
    setPeriodMode(mode);
  };

  const periodRange = useMemo(
    () => getPeriodRange(selectedMonth, startDay),
    [selectedMonth, startDay]
  );

  const inSelectedPeriod = (dateStr) => {
    if (!dateStr) return false;
    if (periodMode === 'monthly') {
      return dateStr >= periodRange.start && dateStr <= periodRange.end;
    }
    return isDateInYearPeriod(dateStr, selectedYear, startDay);
  };

  const periodQuery = periodMode === 'monthly' ? selectedMonth : null;
  const categoryBudgetRows = useLiveQuery(
    () =>
      periodQuery
        ? db.categoryBudgets.where('month').equals(periodQuery).toArray()
        : Promise.resolve([]),
    [periodQuery]
  ) || [];

  const budgetMap = useMemo(() => {
    const map = {};
    for (const row of categoryBudgetRows) {
      map[Number(row.categoryId)] = Number(row.amount) || 0;
    }
    return map;
  }, [categoryBudgetRows]);

  // State Edit Anggaran
  const [editingBudgetId, setEditingBudgetId] = useState(null);
  const [nameInput, setNameInput] = useState('');
  const [budgetInput, setBudgetInput] = useState('');
  const [iconInput, setIconInput] = useState('ShoppingBag');
  const [editError, setEditError] = useState('');

  // State Tambah Anggaran Baru
  const [isAddingBudget, setIsAddingBudget] = useState(false);
  const [newName, setNewName] = useState('');
  const [newBudget, setNewBudget] = useState('');
  const [newIcon, setNewIcon] = useState('ShoppingBag');
  const [addError, setAddError] = useState('');

  // Ringkasan pemasukan, pengeluaran, dan selisih periode terpilih
  const {
    periodIncome, periodExpense, savingRate,
    prevIncome, prevExpense, prevSavingRate,
  } = useMemo(() => {
    if (periodMode === 'monthly') {
      const cur = getPeriodTotals(transactions, selectedMonth, startDay);
      const prev = getPeriodTotals(transactions, shiftMonthKey(selectedMonth, -1), startDay);
      return {
        periodIncome: cur.income,
        periodExpense: cur.expense,
        savingRate: cur.savingRate,
        prevIncome: prev.income,
        prevExpense: prev.expense,
        prevSavingRate: prev.savingRate,
      };
    }
    const cur = getYearTotals(transactions, selectedYear, startDay);
    const prev = getYearTotals(transactions, selectedYear - 1, startDay);
    return {
      periodIncome: cur.income,
      periodExpense: cur.expense,
      savingRate: cur.savingRate,
      prevIncome: prev.income,
      prevExpense: prev.expense,
      prevSavingRate: prev.savingRate,
    };
  }, [transactions, selectedMonth, selectedYear, periodMode, startDay]);

  const periodNet = periodIncome - periodExpense;
  const expenseTrend = getExpenseTrend(periodExpense, prevExpense);
  const savingTrend = getSavingRateTrend(savingRate, prevSavingRate, prevIncome > 0);

  const { totalAmount, breakdown } = useMemo(() => {
    const periodTx = transactions.filter(
      (t) => t.type === viewType && inSelectedPeriod(t.date)
    );

    const totalsByCat = {};
    let total = 0;
    for (const tx of periodTx) {
      const amount = Number(tx.amount) || 0;
      totalsByCat[tx.categoryId] = (totalsByCat[tx.categoryId] || 0) + amount;
      total += amount;
    }

    const relevantCats = categories.filter((c) => c.type === viewType);
    const items = relevantCats
      .map((cat) => {
        const spent = totalsByCat[cat.id] || 0;
        const pct = total > 0 ? (spent / total) * 100 : 0;
        return { ...cat, spent, pct };
      })
      .filter(
        (item) =>
          item.spent > 0 ||
          (viewType === 'expense' && periodMode === 'monthly' && (budgetMap[item.id] || 0) > 0)
      )
      .sort((a, b) => b.spent - a.spent);

    // Transaksi tanpa kategori (mis. bayar hutang, setor target) tetap dihitung di total
    const relevantIds = new Set(relevantCats.map((c) => c.id));
    let uncategorized = 0;
    for (const key of Object.keys(totalsByCat)) {
      const id = key === 'null' || key === 'undefined' ? null : Number(key);
      if (id === null || !relevantIds.has(id)) uncategorized += totalsByCat[key];
    }
    if (uncategorized > 0) {
      items.push({
        id: 'uncategorized',
        name: 'Tanpa Kategori',
        color: '#64748b',
        icon: 'MoreHorizontal',
        spent: uncategorized,
        pct: total > 0 ? (uncategorized / total) * 100 : 0,
      });
      items.sort((a, b) => b.spent - a.spent);
    }

    return { totalAmount: total, breakdown: items };
  }, [transactions, categories, periodMode, selectedMonth, selectedYear, startDay, viewType, budgetMap]);

  // Seri arus kas: 6 periode terakhir (bulanan) atau 12 bulan (tahunan)
  const cashFlowSeries = useMemo(() => {
    if (periodMode === 'monthly') {
      const keys = [];
      for (let i = -5; i <= 0; i++) keys.push(shiftMonthKey(selectedMonth, i));
      return keys.map((key) => {
        const t = getPeriodTotals(transactions, key, startDay);
        const label = new Date(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1, 1)
          .toLocaleDateString('id-ID', { month: 'short' });
        return { key, label, income: t.income, expense: t.expense, isSelected: key === selectedMonth };
      });
    }
    return Array.from({ length: 12 }, (_, idx) => {
      const key = `${selectedYear}-${String(idx + 1).padStart(2, '0')}`;
      const t = getPeriodTotals(transactions, key, startDay);
      return {
        key,
        label: MONTH_NAMES[idx].slice(0, 3),
        income: t.income,
        expense: t.expense,
        isSelected: false,
      };
    });
  }, [periodMode, selectedMonth, selectedYear, transactions, startDay]);

  const cashFlowMax = cashFlowSeries.reduce(
    (max, row) => Math.max(max, row.income, row.expense),
    0
  );

  // Top 5 pengeluaran terbesar di periode terpilih
  const topExpenses = useMemo(() => {
    const categoryMap = Object.fromEntries(categories.map((c) => [c.id, c]));
    return transactions
      .filter((tx) => tx.type === 'expense' && inSelectedPeriod(tx.date))
      .sort((a, b) => (Number(b.amount) || 0) - (Number(a.amount) || 0))
      .slice(0, 5)
      .map((tx) => ({
        id: tx.id,
        date: tx.date,
        amount: Number(tx.amount) || 0,
        categoryName: categoryMap[tx.categoryId]?.name || 'Lainnya',
        categoryColor: categoryMap[tx.categoryId]?.color || '#64748b',
        categoryIcon: categoryMap[tx.categoryId]?.icon,
        note: tx.note || '',
      }));
  }, [transactions, categories, periodMode, selectedMonth, selectedYear, startDay]);

  const expenseCategories = useMemo(
    () => categories.filter((c) => c.type === 'expense'),
    [categories]
  );

  const radius = 64;
  const circumference = 2 * Math.PI * radius;
  const chartSegments = useMemo(() => {
    const active = breakdown.filter((b) => b.spent > 0);
    return active.map((item, index) => {
      const length = (item.pct / 100) * circumference;
      const accumulated = active
        .slice(0, index)
        .reduce((sum, prev) => sum + (prev.pct / 100) * circumference, 0);
      return {
        id: item.id,
        color: item.color || '#10b981',
        strokeDasharray: `${length} ${circumference - length}`,
        strokeDashoffset: -accumulated,
      };
    });
  }, [breakdown, circumference]);

  const startEditBudget = (cat) => {
    setIsAddingBudget(false);
    setEditingBudgetId(cat.id);
    setNameInput(cat.name || '');
    setBudgetInput(cat.budget ? String(cat.budget) : '');
    setIconInput(cat.icon || 'ShoppingBag');
    setEditError('');
  };

  const saveBudget = async (catId) => {
    const trimmedName = nameInput.trim();
    if (!trimmedName) {
      setEditError('Nama anggaran tidak boleh kosong.');
      return;
    }
    const numeric = Number(budgetInput.replace(/\D/g, '')) || 0;
    await db.categories.update(catId, {
      name: trimmedName,
      icon: iconInput || 'ShoppingBag',
    });
    await setCategoryBudget(selectedMonth, catId, numeric);
    setEditingBudgetId(null);
    setNameInput('');
    setBudgetInput('');
    setEditError('');
  };

  const deleteCategory = async (catId) => {
    const usedCount = await db.transactions.where('categoryId').equals(catId).count();
    if (usedCount > 0) {
      setEditError(`Tidak bisa dihapus karena masih dipakai di ${usedCount} transaksi.`);
      return;
    }
    await deleteCategoryWithBudgets(catId);
    setEditingBudgetId(null);
    setEditError('');
  };

  const handleAddBudget = async (e) => {
    e.preventDefault();
    if (!newName.trim()) {
      setAddError('Nama anggaran wajib diisi.');
      return;
    }
    const numeric = Number(newBudget.replace(/\D/g, '')) || 0;
    const newId = await db.categories.add({
      name: newName.trim(),
      type: 'expense',
      color: '#06b6d4',
      icon: newIcon || 'ShoppingBag',
      budget: numeric,
    });
    if (numeric > 0) await setCategoryBudget(selectedMonth, newId, numeric);
    setNewName('');
    setNewBudget('');
    setNewIcon('ShoppingBag');
    setAddError('');
    setIsAddingBudget(false);
  };

  const handleCopyPreviousBudgets = async () => {
    const prevPeriod = shiftMonthKey(selectedMonth, -1);
    const count = await copyCategoryBudgets(prevPeriod, selectedMonth);
    setBudgetNotice(
      count > 0
        ? `Berhasil menyalin ${count} alokasi dari periode sebelumnya.`
        : 'Tidak ada alokasi di periode sebelumnya untuk disalin.'
    );
    setTimeout(() => setBudgetNotice(''), 3500);
  };

  const renderIconPicker = (selectedIcon, accentColor, onSelect) => (
    <div>
      <label className="text-[10px] text-slate-600 block mb-1">Pilih Ikon</label>
      <div className="grid grid-cols-6 gap-1.5 max-h-28 overflow-y-auto p-1 rounded-xl bg-slate-50 border border-indigo-100">
        {CATEGORY_ICON_OPTIONS.map((iconName) => {
          const IconComp = getIcon(iconName);
          const isSelected = selectedIcon === iconName;
          return (
            <button
              key={iconName}
              type="button"
              onClick={() => onSelect(iconName)}
              className={`h-8 rounded-lg flex items-center justify-center transition ${
                isSelected
                  ? 'ring-2 ring-violet-500 bg-indigo-50'
                  : 'bg-white text-slate-600 hover:text-slate-800'
              }`}
              style={
                isSelected
                  ? { backgroundColor: `${accentColor}25`, color: accentColor }
                  : undefined
              }
              aria-label={iconName}
            >
              <IconComp className="w-3.5 h-3.5" />
            </button>
          );
        })}
      </div>
    </div>
  );

  const periodTitle =
    periodMode === 'monthly'
      ? formatPeriodPickerLabel(selectedMonth, startDay)
      : `Tahun ${selectedYear}`;

  const prevLabel = periodMode === 'monthly' ? 'periode lalu' : 'tahun lalu';

  return (
    <div className="space-y-5 pb-4 animate-page">
      {/* Header */}
      <header className="pt-2">
        <p className="text-[11px] uppercase tracking-wider text-violet-600 font-semibold">
          Statistik
        </p>
        <h1 className="text-xl font-bold text-slate-900">Laporan Keuangan</h1>
      </header>

      {/* Mode Laporan & Pemilih Periode */}
      <section className="glass-card rounded-2xl p-1.5 space-y-1.5">
        <div className="grid grid-cols-2 gap-1">
          <button
            onClick={() => changePeriodMode('monthly')}
            className={`py-2 rounded-xl text-xs font-bold transition ${
              periodMode === 'monthly' ? 'bg-violet-600 text-white shadow-sm' : 'text-slate-600'
            }`}
          >
            Bulanan
          </button>
          <button
            onClick={() => changePeriodMode('yearly')}
            className={`py-2 rounded-xl text-xs font-bold transition ${
              periodMode === 'yearly' ? 'bg-violet-600 text-white shadow-sm' : 'text-slate-600'
            }`}
          >
            Tahunan
          </button>
        </div>

        <div className="flex items-center justify-between gap-1 rounded-xl bg-slate-50 border border-indigo-100 p-1">
          <button
            onClick={() =>
              periodMode === 'monthly'
                ? setSelectedMonth((m) => shiftMonthKey(m, -1))
                : setSelectedYear((y) => y - 1)
            }
            className="p-1.5 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-indigo-50"
            aria-label={periodMode === 'monthly' ? 'Periode sebelumnya' : 'Tahun sebelumnya'}
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="text-xs font-semibold text-slate-900 px-2 text-center num-tabular">
            {periodTitle}
          </span>
          <button
            onClick={() =>
              periodMode === 'monthly'
                ? setSelectedMonth((m) => shiftMonthKey(m, 1))
                : setSelectedYear((y) => y + 1)
            }
            className="p-1.5 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-indigo-50"
            aria-label={periodMode === 'monthly' ? 'Periode berikutnya' : 'Tahun berikutnya'}
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        {periodMode === 'monthly' && (
          <p className="text-[10px] text-slate-600 font-medium px-1.5 pb-1">
            Periode: {formatPeriodRangeLabel(selectedMonth, startDay)}
            {startDay > 1 ? ` (awal buku tgl ${startDay})` : ''}
          </p>
        )}
      </section>

      {/* Ringkasan Periode + Tren */}
      <section className="glass-card rounded-2xl p-4 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xs font-bold text-slate-900">
            Ringkasan {periodMode === 'monthly' ? 'Bulanan' : 'Tahunan'}
          </h2>
          <span className="text-[10px] font-semibold text-violet-700 bg-violet-100 px-2 py-0.5 rounded-full">
            {periodTitle}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2.5">
            <p className="text-[10px] text-emerald-700 font-semibold flex items-center gap-1">
              <ArrowDownLeft className="w-3 h-3" /> Pemasukan
            </p>
            <p className="text-sm font-extrabold text-emerald-700 mt-0.5 num-tabular truncate">
              {formatRupiah(periodIncome, hideBalance)}
            </p>
          </div>
          <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2.5">
            <p className="text-[10px] text-rose-600 font-semibold flex items-center gap-1">
              <ArrowUpRight className="w-3 h-3" /> Pengeluaran
            </p>
            <p className="text-sm font-extrabold text-rose-600 mt-0.5 num-tabular truncate">
              {formatRupiah(periodExpense, hideBalance)}
            </p>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 text-xs pt-2 border-t border-indigo-50">
          <span className="text-slate-600 font-medium">Selisih (Net)</span>
          <span
            className={`font-bold num-tabular text-right ${
              periodNet >= 0 ? 'text-violet-700' : 'text-rose-600'
            }`}
          >
            {formatRupiah(periodNet, hideBalance)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-2 text-xs pt-2 border-t border-indigo-50">
          <span className="text-slate-600 font-medium">Saving Rate</span>
          <span
            className={`font-bold num-tabular text-right ${
              savingRate >= 20 ? 'text-emerald-700' : savingRate >= 0 ? 'text-amber-700' : 'text-rose-600'
            }`}
          >
            {periodIncome > 0 ? `${savingRate}%` : '-'}
          </span>
        </div>

        {/* Indikator Tren */}
        <div className="flex flex-wrap gap-1.5 pt-1">
          <span
            className={`text-[10px] font-semibold px-2.5 py-1 rounded-full border flex items-center gap-1 ${
              TONE_BADGE[expenseTrend.tone]
            }`}
          >
            {expenseTrend.direction === 'up' ? (
              <TrendingUp className="w-3 h-3" />
            ) : expenseTrend.direction === 'down' ? (
              <TrendingDown className="w-3 h-3" />
            ) : (
              <Minus className="w-3 h-3" />
            )}
            {expenseTrend.hasComparison
              ? `Pengeluaran ${expenseTrend.direction === 'up' ? 'naik' : expenseTrend.direction === 'down' ? 'turun' : 'tetap'}${
                  expenseTrend.direction === 'flat' ? '' : ` ${Math.abs(expenseTrend.pct)}%`
                } dari ${prevLabel}`
              : expenseTrend.text}
          </span>
          <span
            className={`text-[10px] font-semibold px-2.5 py-1 rounded-full border flex items-center gap-1 ${
              TONE_BADGE[savingTrend.tone]
            }`}
          >
            {savingTrend.tone === 'good' ? (
              <TrendingUp className="w-3 h-3" />
            ) : savingTrend.tone === 'bad' ? (
              <TrendingDown className="w-3 h-3" />
            ) : (
              <Minus className="w-3 h-3" />
            )}
            {savingTrend.diff === null
              ? savingTrend.text
              : savingTrend.diff === 0
              ? `Saving rate stabil dari ${prevLabel}`
              : `Saving rate ${savingTrend.diff > 0 ? 'naik' : 'turun'} ${Math.abs(savingTrend.diff)}% dari ${prevLabel}`}
          </span>
        </div>
      </section>

      {/* Grafik Arus Kas: Pemasukan vs Pengeluaran */}
      <section className="glass-card rounded-2xl p-4 space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900">Arus Kas</h2>
            <p className="text-[11px] text-slate-600">
              {periodMode === 'monthly'
                ? 'Perbandingan pemasukan & pengeluaran 6 periode (termasuk periode terpilih)'
                : `Perbandingan pemasukan & pengeluaran tiap bulan tahun ${selectedYear}`}
            </p>
          </div>
          <div className="flex items-center gap-2 text-[10px] font-semibold shrink-0">
            <span className="flex items-center gap-1 text-emerald-700">
              <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500 inline-block" /> Masuk
            </span>
            <span className="flex items-center gap-1 text-rose-600">
              <span className="w-2.5 h-2.5 rounded-sm bg-rose-500 inline-block" /> Keluar
            </span>
          </div>
        </div>

        {cashFlowMax === 0 ? (
          <p className="text-xs text-slate-600 py-6 text-center">
            Belum ada data pemasukan atau pengeluaran pada rentang ini.
          </p>
        ) : (
          <div className="overflow-x-auto pb-1 [scrollbar-width:thin]">
            <div className={periodMode === 'yearly' ? 'min-w-[520px]' : 'min-w-[300px]'}>
              <div className="flex items-end gap-1.5 h-36 px-1">
                {cashFlowSeries.map((row) => {
                  const incH = cashFlowMax > 0 ? (row.income / cashFlowMax) * 100 : 0;
                  const expH = cashFlowMax > 0 ? (row.expense / cashFlowMax) * 100 : 0;
                  return (
                    <div
                      key={row.key}
                      className={`flex-1 flex items-end justify-center gap-[3px] h-full border-b-2 pb-0 ${
                        row.isSelected ? 'border-violet-500' : 'border-indigo-100'
                      }`}
                      title={`${row.label}: Masuk ${formatRupiah(row.income)} • Keluar ${formatRupiah(row.expense)}`}
                    >
                      <div
                        className="w-1/2 max-w-[16px] rounded-t-md bg-emerald-500 transition-all duration-300"
                        style={{ height: row.income > 0 ? `${Math.max(incH, 3)}%` : '0%' }}
                      />
                      <div
                        className="w-1/2 max-w-[16px] rounded-t-md bg-rose-500 transition-all duration-300"
                        style={{ height: row.expense > 0 ? `${Math.max(expH, 3)}%` : '0%' }}
                      />
                    </div>
                  );
                })}
              </div>
              <div className="flex gap-1.5 px-1 mt-1.5">
                {cashFlowSeries.map((row) => (
                  <span
                    key={row.key}
                    className={`flex-1 text-center text-[10px] capitalize truncate ${
                      row.isSelected ? 'font-bold text-violet-700' : 'font-medium text-slate-600'
                    }`}
                  >
                    {row.label}
                  </span>
                ))}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Switcher Pengeluaran / Pemasukan */}
      <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl glass-card">
        <button
          onClick={() => setViewType('expense')}
          className={`py-2 rounded-xl text-xs font-bold transition ${
            viewType === 'expense' ? 'bg-rose-600 text-white' : 'text-slate-600'
          }`}
        >
          Pengeluaran
        </button>
        <button
          onClick={() => setViewType('income')}
          className={`py-2 rounded-xl text-xs font-bold transition ${
            viewType === 'income' ? 'bg-emerald-700 text-white' : 'text-slate-600'
          }`}
        >
          Pemasukan
        </button>
      </div>

      {/* Kartu Grafik Donat */}
      <section className="rounded-3xl glass-card p-5 flex flex-col items-center">
        <div className="relative w-44 h-44 flex items-center justify-center">
          <svg className="w-44 h-44 -rotate-90" viewBox="0 0 160 160">
            <circle
              cx="80"
              cy="80"
              r={radius}
              fill="transparent"
              stroke="#ecebff"
              strokeWidth="18"
            />
            {chartSegments.map((seg) => (
              <circle
                key={seg.id}
                cx="80"
                cy="80"
                r={radius}
                fill="transparent"
                stroke={seg.color}
                strokeWidth="18"
                strokeDasharray={seg.strokeDasharray}
                strokeDashoffset={seg.strokeDashoffset}
                className="transition-all duration-300"
              />
            ))}
          </svg>

          <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-4">
            <span className="text-[10px] text-slate-600 uppercase tracking-wider">
              Total {viewType === 'expense' ? 'Keluar' : 'Masuk'}
            </span>
            <span className="text-sm font-bold text-slate-900 mt-0.5 truncate max-w-[115px] num-tabular">
              {formatRupiah(totalAmount, hideBalance)}
            </span>
          </div>
        </div>

        {breakdown.length === 0 ? (
          <p className="text-xs text-slate-600 mt-4 text-center">
            Belum ada data {viewType === 'expense' ? 'pengeluaran' : 'pemasukan'} di {periodTitle}.
          </p>
        ) : (
          <div className="w-full mt-5 space-y-3">
            {breakdown.map((item) => {
              const Icon = getIcon(item.icon);
              return (
                <div key={item.id} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0"
                        style={{ backgroundColor: `${item.color}20`, color: item.color }}
                      >
                        <Icon className="w-3.5 h-3.5" />
                      </span>
                      <span className="font-medium text-slate-800 truncate">{item.name}</span>
                    </div>
                    <div className="text-right shrink-0 ml-2 num-tabular">
                      <span className="font-semibold text-slate-900">
                        {formatRupiah(item.spent, hideBalance)}
                      </span>
                      <span className="text-slate-600 ml-1.5">({item.pct.toFixed(0)}%)</span>
                    </div>
                  </div>
                  <div className="h-1.5 rounded-full bg-indigo-50 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${Math.min(item.pct, 100)}%`,
                        backgroundColor: item.color,
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Rincian per Bulan (khusus laporan tahunan) */}
      {periodMode === 'yearly' && (
        <section className="glass-card rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-slate-900">
              Rincian {viewType === 'expense' ? 'Pengeluaran' : 'Pemasukan'} per Bulan
            </h2>
            <span className="text-[10px] font-semibold text-violet-700 bg-violet-100 px-2 py-0.5 rounded-full">
              {selectedYear}
            </span>
          </div>
          {(() => {
            const rows = cashFlowSeries.map((row) => ({
              prefix: row.key,
              label: row.label,
              total: viewType === 'expense' ? row.expense : row.income,
            }));
            const maxRow = rows.reduce((max, r) => Math.max(max, r.total), 0);
            return (
              <div className="space-y-2.5">
                {rows.map((m) => {
                  const pct = maxRow > 0 ? (m.total / maxRow) * 100 : 0;
                  return (
                    <div key={m.prefix} className="grid grid-cols-[36px_1fr_auto] items-center gap-2">
                      <span
                        className={`text-[11px] font-semibold capitalize ${
                          m.total > 0 ? 'text-slate-800' : 'text-slate-600'
                        }`}
                      >
                        {m.label}
                      </span>
                      <div className="h-1.5 rounded-full bg-indigo-50 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${
                            viewType === 'expense' ? 'bg-rose-600' : 'bg-emerald-700'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span
                        className={`text-[11px] font-bold num-tabular text-right min-w-[68px] ${
                          m.total > 0 ? 'text-slate-900' : 'text-slate-600'
                        }`}
                      >
                        {m.total > 0 ? formatRupiah(m.total, hideBalance) : '-'}
                      </span>
                    </div>
                  );
                })}
              </div>
            );
          })()}
        </section>
      )}

      {/* Top 5 Pengeluaran Terbesar */}
      <section className="glass-card rounded-2xl p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="w-7 h-7 rounded-xl bg-rose-100 text-rose-600 flex items-center justify-center">
              <ListOrdered className="w-4 h-4" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-slate-900">5 Pengeluaran Terbesar</h2>
              <p className="text-[10px] text-slate-600">{periodTitle}</p>
            </div>
          </div>
        </div>

        {topExpenses.length === 0 ? (
          <p className="text-xs text-slate-600 text-center py-3">
            Belum ada pengeluaran di periode ini.
          </p>
        ) : (
          <div className="space-y-1.5">
            {topExpenses.map((tx, idx) => {
              const Icon = getIcon(tx.categoryIcon);
              return (
                <div
                  key={tx.id}
                  className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 border border-indigo-100 px-3 py-2"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-6 h-6 rounded-lg bg-violet-100 text-violet-700 text-[10px] font-bold flex items-center justify-center shrink-0 num-tabular">
                      {idx + 1}
                    </span>
                    <span
                      className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
                      style={{ backgroundColor: `${tx.categoryColor}20`, color: tx.categoryColor }}
                    >
                      <Icon className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 truncate">
                        {tx.categoryName}
                      </p>
                      <p className="text-[10px] text-slate-600 truncate">
                        {tx.date}
                        {tx.note ? ` • ${tx.note}` : ''}
                      </p>
                    </div>
                  </div>
                  <span className="text-xs font-extrabold text-rose-600 num-tabular shrink-0">
                    {formatRupiah(tx.amount, hideBalance)}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Anggaran per Periode (hanya mode bulanan) */}
      {periodMode === 'monthly' && viewType === 'expense' && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div>
              <h2 className="text-sm font-bold text-slate-800">Anggaran Periode</h2>
              <p className="text-[10px] text-slate-600">{periodTitle}</p>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                onClick={handleCopyPreviousBudgets}
                className="px-2.5 py-1 rounded-lg bg-white border border-indigo-100 text-slate-700 text-[11px] font-semibold flex items-center gap-1 shadow-sm"
                title="Salin alokasi dari periode sebelumnya"
              >
                <Copy className="w-3.5 h-3.5" /> Salin Lalu
              </button>
              <button
                onClick={() => {
                  setEditingBudgetId(null);
                  setIsAddingBudget((v) => !v);
                  setAddError('');
                }}
                className="px-2.5 py-1 rounded-lg bg-violet-100 border border-violet-200 text-violet-600 text-xs font-semibold flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" /> Tambah
              </button>
            </div>
          </div>

          {budgetNotice && (
            <p className="text-[11px] font-medium text-violet-700 bg-violet-50 border border-violet-200 rounded-xl px-3 py-2">
              {budgetNotice}
            </p>
          )}

          {selectedMonth !== currentPeriod && (
            <p className="text-[10px] text-slate-600 font-medium px-0.5 -mt-1">
              Kamu sedang melihat anggaran periode lain (bukan periode berjalan).
            </p>
          )}

          {isAddingBudget && (
            <form onSubmit={handleAddBudget} className="p-3.5 rounded-2xl glass-card border-violet-200 space-y-2.5">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] text-slate-600 block mb-1">Nama Anggaran</label>
                  <input
                    type="text"
                    placeholder="Contoh: Bensin"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    className="w-full rounded-xl bg-slate-50 border border-indigo-200 px-3 py-1.5 text-xs text-slate-900 focus:outline-none focus:border-violet-500"
                    autoFocus
                  />
                </div>
                <div>
                  <label className="text-[10px] text-slate-600 block mb-1">Batas Periode (Rp)</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    placeholder="0"
                    value={newBudget ? Number(newBudget).toLocaleString('id-ID') : ''}
                    onChange={(e) => setNewBudget(e.target.value.replace(/\D/g, ''))}
                    className="w-full rounded-xl bg-slate-50 border border-indigo-200 px-3 py-1.5 text-xs font-bold text-slate-900 num-tabular focus:outline-none focus:border-violet-500"
                  />
                </div>
              </div>

              {renderIconPicker(newIcon, '#06b6d4', setNewIcon)}

              {addError && <p className="text-[11px] text-rose-600">{addError}</p>}
              <div className="flex justify-end gap-1.5">
                <button
                  type="button"
                  onClick={() => setIsAddingBudget(false)}
                  className="px-3 py-1.5 rounded-lg bg-indigo-50 text-xs text-slate-600"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-bold"
                >
                  Simpan Baru
                </button>
              </div>
            </form>
          )}

          <div className="space-y-2.5">
            {expenseCategories.map((cat) => {
              const spent = breakdown.find((b) => b.id === cat.id)?.spent || 0;
              const budget = budgetMap[cat.id] || 0;
              const ratio = budget > 0 ? (spent / budget) * 100 : 0;
              const isOver = budget > 0 && spent > budget;
              const isWarn = budget > 0 && ratio >= 80 && !isOver;
              const barColor = isOver
                ? 'bg-rose-600'
                : isWarn
                ? 'bg-amber-400'
                : 'bg-emerald-600';
              const Icon = getIcon(cat.icon);
              const isEditing = editingBudgetId === cat.id;

              return (
                <div key={cat.id} className="p-3.5 rounded-2xl glass-card space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
                        style={{ backgroundColor: `${cat.color}20`, color: cat.color }}
                      >
                        <Icon className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 truncate">{cat.name}</p>
                        <p className="text-[11px] text-slate-600 num-tabular">
                          {budget > 0
                            ? `${formatRupiah(spent, hideBalance)} / ${formatRupiah(budget, hideBalance)}`
                            : `Terpakai ${formatRupiah(spent, hideBalance)} • Belum diatur`}
                        </p>
                      </div>
                    </div>

                    {!isEditing && (
                      <button
                        onClick={() => startEditBudget({ ...cat, budget })}
                        className="px-2.5 py-1 rounded-lg bg-indigo-50 text-[11px] font-semibold text-violet-600 hover:bg-indigo-100 shrink-0"
                      >
                        Edit
                      </button>
                    )}
                  </div>

                  {isEditing && (
                    <div className="space-y-2.5 pt-1.5 border-t border-indigo-100">
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="text-[10px] text-slate-600 block mb-1">
                            Nama Anggaran
                          </label>
                          <input
                            type="text"
                            placeholder="Nama anggaran"
                            value={nameInput}
                            onChange={(e) => setNameInput(e.target.value)}
                            className="w-full rounded-xl bg-slate-50 border border-indigo-200 px-3 py-1.5 text-xs text-slate-900 focus:outline-none focus:border-violet-500"
                            autoFocus
                          />
                        </div>
                        <div>
                          <label className="text-[10px] text-slate-600 block mb-1">
                            Batas Periode (Rp)
                          </label>
                          <input
                            type="text"
                            inputMode="numeric"
                            placeholder="0"
                            value={budgetInput ? Number(budgetInput).toLocaleString('id-ID') : ''}
                            onChange={(e) => setBudgetInput(e.target.value.replace(/\D/g, ''))}
                            className="w-full rounded-xl bg-slate-50 border border-indigo-200 px-3 py-1.5 text-xs font-bold text-slate-900 num-tabular focus:outline-none focus:border-violet-500"
                          />
                        </div>
                      </div>

                      {renderIconPicker(iconInput, cat.color || '#06b6d4', setIconInput)}

                      {editError && <p className="text-[11px] text-rose-600">{editError}</p>}

                      <div className="flex items-center justify-between pt-0.5">
                        <button
                          type="button"
                          onClick={() => deleteCategory(cat.id)}
                          className="px-2.5 py-1.5 rounded-lg bg-rose-50 text-rose-600 text-[11px] font-semibold flex items-center gap-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" /> Hapus
                        </button>
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => setEditingBudgetId(null)}
                            className="px-3 py-1.5 rounded-lg bg-indigo-50 text-xs text-slate-600 flex items-center gap-1"
                          >
                            <X className="w-3.5 h-3.5" /> Batal
                          </button>
                          <button
                            type="button"
                            onClick={() => saveBudget(cat.id)}
                            className="px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-bold flex items-center gap-1"
                          >
                            <Check className="w-3.5 h-3.5" /> Update
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {budget > 0 && (
                    <div className="space-y-1">
                      <div className="h-1.5 rounded-full bg-indigo-50 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${barColor}`}
                          style={{ width: `${Math.min(ratio, 100)}%` }}
                        />
                      </div>
                      {isOver && (
                        <p className="text-[10px] text-rose-600 font-medium num-tabular">
                          Melebihi anggaran sebesar {formatRupiah(spent - budget, hideBalance)}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
