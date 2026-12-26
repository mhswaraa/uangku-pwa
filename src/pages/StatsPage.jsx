import { useState, useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ChevronLeft, ChevronRight, Plus, Check, X, Trash2 } from 'lucide-react';
import { db } from '../db/database';
import {
  formatRupiah, getCurrentMonthPrefix, getIcon, CATEGORY_ICON_OPTIONS,
  shiftMonth, formatMonthLabel
} from '../utils/format';

export default function StatsPage() {
  const categories = useLiveQuery(() => db.categories.toArray()) || [];
  const transactions = useLiveQuery(() => db.transactions.toArray()) || [];
  const hideSetting = useLiveQuery(() => db.settings.get('hideBalance'));

  const hideBalance = hideSetting?.value || false;

  const currentMonth = getCurrentMonthPrefix();
  const [selectedMonth, setSelectedMonth] = useState(currentMonth);
  const [periodMode, setPeriodMode] = useState('monthly'); // 'monthly' | 'yearly'
  const [selectedYear, setSelectedYear] = useState(Number(currentMonth.slice(0, 4)));
  const [viewType, setViewType] = useState('expense');

  const periodPrefix = periodMode === 'monthly' ? selectedMonth : String(selectedYear);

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

  const { totalAmount, breakdown } = useMemo(() => {
    const periodTx = transactions.filter(
      (t) => t.type === viewType && t.date?.startsWith(periodPrefix)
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
          (viewType === 'expense' && periodMode === 'monthly' && Number(item.budget) > 0)
      )
      .sort((a, b) => b.spent - a.spent);

    return { totalAmount: total, breakdown: items };
  }, [transactions, categories, periodPrefix, periodMode, viewType]);

  // Ringkasan pemasukan, pengeluaran, dan selisih untuk periode terpilih
  const { periodIncome, periodExpense } = useMemo(() => {
    let inc = 0;
    let exp = 0;
    for (const tx of transactions) {
      if (!tx.date?.startsWith(periodPrefix)) continue;
      const amount = Number(tx.amount) || 0;
      if (tx.type === 'income') inc += amount;
      else if (tx.type === 'expense') exp += amount;
    }
    return { periodIncome: inc, periodExpense: exp };
  }, [transactions, periodPrefix]);

  const periodNet = periodIncome - periodExpense;

  // Rincian 12 bulan untuk laporan tahunan
  const monthlyYearBreakdown = useMemo(() => {
    if (periodMode !== 'yearly') return [];
    return Array.from({ length: 12 }, (_, idx) => {
      const monthNum = idx + 1;
      const prefix = `${selectedYear}-${String(monthNum).padStart(2, '0')}`;
      let total = 0;
      for (const tx of transactions) {
        if (tx.type === viewType && tx.date?.startsWith(prefix)) {
          total += Number(tx.amount) || 0;
        }
      }
      const label = new Date(selectedYear, idx, 1).toLocaleDateString('id-ID', {
        month: 'short',
      });
      return { monthNum, prefix, label, total };
    });
  }, [transactions, selectedYear, viewType, periodMode]);

  const maxMonthlyYear = monthlyYearBreakdown.reduce(
    (max, m) => Math.max(max, m.total),
    0
  );

  const expenseCategories = useMemo(
    () => categories.filter((c) => c.type === 'expense'),
    [categories]
  );

  const radius = 64;
  const circumference = 2 * Math.PI * radius;
  const chartSegments = useMemo(() => {
    let accumulated = 0;
    return breakdown
      .filter((b) => b.spent > 0)
      .map((item) => {
        const length = (item.pct / 100) * circumference;
        const segment = {
          id: item.id,
          color: item.color || '#10b981',
          strokeDasharray: `${length} ${circumference - length}`,
          strokeDashoffset: -accumulated,
        };
        accumulated += length;
        return segment;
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
      budget: numeric,
      icon: iconInput || 'ShoppingBag',
    });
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
    await db.categories.delete(catId);
    setEditingBudgetId(null);
    setEditError('');
  };

  const handleAddBudget = async (e) => {
    e.preventDefault();
    if (!newName.trim()) {
      setAddError('Nama anggaran wajib diisi.');
      return;
    }
    await db.categories.add({
      name: newName.trim(),
      type: 'expense',
      color: '#06b6d4',
      icon: newIcon || 'ShoppingBag',
      budget: Number(newBudget.replace(/\D/g, '')) || 0,
    });
    setNewName('');
    setNewBudget('');
    setNewIcon('ShoppingBag');
    setAddError('');
    setIsAddingBudget(false);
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
                ? setSelectedMonth((m) => shiftMonth(m, -1))
                : setSelectedYear((y) => y - 1)
            }
            className="p-1.5 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-indigo-50"
            aria-label={periodMode === 'monthly' ? 'Bulan sebelumnya' : 'Tahun sebelumnya'}
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="text-xs font-semibold text-slate-900 px-2 text-center num-tabular">
            {periodMode === 'monthly'
              ? formatMonthLabel(selectedMonth)
              : `Tahun ${selectedYear}`}
          </span>
          <button
            onClick={() =>
              periodMode === 'monthly'
                ? setSelectedMonth((m) => shiftMonth(m, 1))
                : setSelectedYear((y) => y + 1)
            }
            className="p-1.5 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-indigo-50"
            aria-label={periodMode === 'monthly' ? 'Bulan berikutnya' : 'Tahun berikutnya'}
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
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
            Belum ada data {viewType === 'expense' ? 'pengeluaran' : 'pemasukan'} di{' '}
            {periodMode === 'monthly' ? 'bulan ini' : `tahun ${selectedYear}`}.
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

      {/* Ringkasan Periode */}
      <section className="glass-card rounded-2xl p-4 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xs font-bold text-slate-900">
            Ringkasan {periodMode === 'monthly' ? 'Bulanan' : 'Tahunan'}
          </h2>
          <span className="text-[10px] font-semibold text-violet-700 bg-violet-100 px-2 py-0.5 rounded-full">
            {periodMode === 'monthly' ? formatMonthLabel(selectedMonth) : `Tahun ${selectedYear}`}
          </span>
        </div>

        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="text-slate-600 font-medium">Total Pemasukan</span>
          <span className="font-bold text-emerald-700 num-tabular text-right">
            {formatRupiah(periodIncome, hideBalance)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-2 text-xs pt-2 border-t border-indigo-50">
          <span className="text-slate-600 font-medium">Total Pengeluaran</span>
          <span className="font-bold text-rose-600 num-tabular text-right">
            {formatRupiah(periodExpense, hideBalance)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-2 text-xs pt-2 border-t border-indigo-50">
          <span className="text-slate-600 font-medium">Selisih (Pemasukan − Pengeluaran)</span>
          <span
            className={`font-bold num-tabular text-right ${
              periodNet >= 0 ? 'text-violet-700' : 'text-rose-600'
            }`}
          >
            {formatRupiah(periodNet, hideBalance)}
          </span>
        </div>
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
          <div className="space-y-2.5">
            {monthlyYearBreakdown.map((m) => {
              const pct = maxMonthlyYear > 0 ? (m.total / maxMonthlyYear) * 100 : 0;
              return (
                <div
                  key={m.prefix}
                  className="grid grid-cols-[36px_1fr_auto] items-center gap-2"
                >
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
        </section>
      )}

      {/* Anggaran Bulanan (hanya mode bulanan) */}
      {periodMode === 'monthly' && viewType === 'expense' && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-800">Anggaran Bulanan</h2>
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
                  <label className="text-[10px] text-slate-600 block mb-1">Batas Bulanan (Rp)</label>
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
              const budget = Number(cat.budget) || 0;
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
                            : 'Belum diatur'}
                        </p>
                      </div>
                    </div>

                    {!isEditing && (
                      <button
                        onClick={() => startEditBudget(cat)}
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
                            Batas Bulanan (Rp)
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