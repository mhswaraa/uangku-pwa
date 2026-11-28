import { useState, useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ChevronLeft, ChevronRight, SlidersHorizontal, Check, X } from 'lucide-react';
import { db } from '../db/database';
import { formatRupiah, getCurrentMonthPrefix, getIcon } from '../utils/format';

function shiftMonth(monthStr, delta) {
  const [y, m] = monthStr.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function formatMonthLabel(monthStr) {
  const [y, m] = monthStr.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('id-ID', {
    month: 'long',
    year: 'numeric',
  });
}

export default function StatsPage() {
  const categories = useLiveQuery(() => db.categories.toArray()) || [];
  const transactions = useLiveQuery(() => db.transactions.toArray()) || [];
  const hideSetting = useLiveQuery(() => db.settings.get('hideBalance'));

  const hideBalance = hideSetting?.value || false;

  const [selectedMonth, setSelectedMonth] = useState(getCurrentMonthPrefix());
  const [viewType, setViewType] = useState('expense'); // 'expense' | 'income'
  const [editingBudgetId, setEditingBudgetId] = useState(null);
  const [budgetInput, setBudgetInput] = useState('');

  // Agregasi nominal per kategori pada bulan terpilih
  const { totalAmount, breakdown } = useMemo(() => {
    const monthlyTx = transactions.filter(
      (t) => t.type === viewType && t.date?.startsWith(selectedMonth)
    );

    const totalsByCat = {};
    let total = 0;
    for (const tx of monthlyTx) {
      totalsByCat[tx.categoryId] = (totalsByCat[tx.categoryId] || 0) + tx.amount;
      total += tx.amount;
    }

    const relevantCats = categories.filter((c) => c.type === viewType);
    const items = relevantCats
      .map((cat) => {
        const spent = totalsByCat[cat.id] || 0;
        const pct = total > 0 ? (spent / total) * 100 : 0;
        return { ...cat, spent, pct };
      })
      .filter((item) => item.spent > 0 || (viewType === 'expense' && item.budget > 0))
      .sort((a, b) => b.spent - a.spent);

    return { totalAmount: total, breakdown: items };
  }, [transactions, categories, selectedMonth, viewType]);

  // Daftar semua kategori pengeluaran untuk pengaturan budget
  const expenseCategories = useMemo(
    () => categories.filter((c) => c.type === 'expense'),
    [categories]
  );

  // Hitung segmen SVG Donut Chart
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
    setEditingBudgetId(cat.id);
    setBudgetInput(cat.budget ? String(cat.budget) : '');
  };

  const saveBudget = async (catId) => {
    const numeric = Number(budgetInput.replace(/\D/g, '')) || 0;
    await db.categories.update(catId, { budget: numeric });
    setEditingBudgetId(null);
    setBudgetInput('');
  };

  return (
    <div className="space-y-5 pb-4">
      {/* Header & Pemilih Bulan */}
      <header className="flex items-center justify-between pt-2">
        <h1 className="text-xl font-bold text-white">Statistik</h1>
        <div className="flex items-center gap-1 bg-slate-900 border border-slate-800 rounded-xl p-1">
          <button
            onClick={() => setSelectedMonth((m) => shiftMonth(m, -1))}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="text-xs font-semibold text-slate-200 px-2 min-w-[105px] text-center">
            {formatMonthLabel(selectedMonth)}
          </span>
          <button
            onClick={() => setSelectedMonth((m) => shiftMonth(m, 1))}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Switcher Pengeluaran / Pemasukan */}
      <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-slate-900 border border-slate-800">
        <button
          onClick={() => setViewType('expense')}
          className={`py-2 rounded-xl text-xs font-semibold transition ${
            viewType === 'expense' ? 'bg-rose-500 text-white' : 'text-slate-400'
          }`}
        >
          Pengeluaran
        </button>
        <button
          onClick={() => setViewType('income')}
          className={`py-2 rounded-xl text-xs font-semibold transition ${
            viewType === 'income' ? 'bg-emerald-500 text-slate-950' : 'text-slate-400'
          }`}
        >
          Pemasukan
        </button>
      </div>

      {/* Kartu Grafik Donat */}
      <section className="rounded-3xl bg-slate-900 border border-slate-800 p-5 flex flex-col items-center">
        <div className="relative w-44 h-44 flex items-center justify-center">
          <svg className="w-44 h-44 -rotate-90" viewBox="0 0 160 160">
            <circle
              cx="80"
              cy="80"
              r={radius}
              fill="transparent"
              stroke="#1e293b"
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
            <span className="text-[10px] text-slate-400 uppercase tracking-wider">
              Total {viewType === 'expense' ? 'Keluar' : 'Masuk'}
            </span>
            <span className="text-sm font-bold text-white mt-0.5 truncate max-w-[115px]">
              {formatRupiah(totalAmount, hideBalance)}
            </span>
          </div>
        </div>

        {/* Rincian Persentase */}
        {breakdown.length === 0 ? (
          <p className="text-xs text-slate-500 mt-4">
            Belum ada data {viewType === 'expense' ? 'pengeluaran' : 'pemasukan'} di bulan ini.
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
                      <span className="font-medium text-slate-200 truncate">{item.name}</span>
                    </div>
                    <div className="text-right shrink-0 ml-2">
                      <span className="font-semibold text-white">
                        {formatRupiah(item.spent, hideBalance)}
                      </span>
                      <span className="text-slate-400 ml-1.5">({item.pct.toFixed(0)}%)</span>
                    </div>
                  </div>
                  <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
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

      {/* Batas Anggaran Bulanan (Khusus Pengeluaran) */}
      {viewType === 'expense' && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-200">Anggaran Bulanan</h2>
            <span className="text-[11px] text-slate-500 flex items-center gap-1">
              <SlidersHorizontal className="w-3 h-3" /> Ketuk untuk atur batas
            </span>
          </div>

          <div className="space-y-2.5">
            {expenseCategories.map((cat) => {
              const spent =
                breakdown.find((b) => b.id === cat.id)?.spent || 0;
              const budget = Number(cat.budget) || 0;
              const ratio = budget > 0 ? (spent / budget) * 100 : 0;
              const isOver = budget > 0 && spent > budget;
              const isWarn = budget > 0 && ratio >= 80 && !isOver;
              const barColor = isOver
                ? 'bg-rose-500'
                : isWarn
                ? 'bg-amber-400'
                : 'bg-emerald-500';
              const Icon = getIcon(cat.icon);
              const isEditing = editingBudgetId === cat.id;

              return (
                <div
                  key={cat.id}
                  className="p-3.5 rounded-2xl bg-slate-900 border border-slate-800/80 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
                        style={{ backgroundColor: `${cat.color}20`, color: cat.color }}
                      >
                        <Icon className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-100 truncate">{cat.name}</p>
                        <p className="text-[11px] text-slate-400">
                          {budget > 0
                            ? `${formatRupiah(spent, hideBalance)} / ${formatRupiah(budget, hideBalance)}`
                            : 'Belum diatur'}
                        </p>
                      </div>
                    </div>

                    {!isEditing && (
                      <button
                        onClick={() => startEditBudget(cat)}
                        className="px-2.5 py-1 rounded-lg bg-slate-800 text-[11px] font-medium text-emerald-400 hover:bg-slate-700 shrink-0"
                      >
                        {budget > 0 ? 'Ubah' : 'Atur'}
                      </button>
                    )}
                  </div>

                  {isEditing && (
                    <div className="flex items-center gap-2 pt-1">
                      <input
                        type="text"
                        inputMode="numeric"
                        placeholder="Batas bulanan (Rp)"
                        value={budgetInput ? Number(budgetInput).toLocaleString('id-ID') : ''}
                        onChange={(e) => setBudgetInput(e.target.value.replace(/\D/g, ''))}
                        className="flex-1 rounded-xl bg-slate-950 border border-slate-700 px-3 py-1.5 text-xs text-white focus:outline-none focus:border-emerald-500"
                        autoFocus
                      />
                      <button
                        onClick={() => saveBudget(cat.id)}
                        className="p-2 rounded-xl bg-emerald-500 text-slate-950"
                        aria-label="Simpan"
                      >
                        <Check className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => setEditingBudgetId(null)}
                        className="p-2 rounded-xl bg-slate-800 text-slate-300"
                        aria-label="Batal"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  )}

                  {budget > 0 && (
                    <div className="space-y-1">
                      <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${barColor}`}
                          style={{ width: `${Math.min(ratio, 100)}%` }}
                        />
                      </div>
                      {isOver && (
                        <p className="text-[10px] text-rose-400 font-medium">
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