import { useState, useMemo, useEffect } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Eye, EyeOff, Settings, ArrowDownLeft, ArrowUpRight,
  ArrowLeftRight, Plus, Target, Handshake, Sparkles, PieChart, AlertTriangle, Wallet,
  ChevronLeft, ChevronRight, Utensils, Bell, Cloud, TrendingUp, TrendingDown, Minus,
  Link2, Clock, CheckCircle2, ScanLine,
} from 'lucide-react';
import { db, saveNetWorthSnapshot } from '../db/database';
import {
  formatRupiah, formatDateShort, getCurrentMonthPrefix, getIcon, formatMonthLabel,
} from '../utils/format';
import {
  getTodayStr, getPeriodRange, getCurrentPeriodKey, shiftMonthKey,
  normalizeStartDay, formatPeriodPickerLabel, formatPeriodRangeLabel,
} from '../utils/period';
import {
  getPeriodTotals, getExpenseTrend, getSavingRateTrend,
  getRecurringReminders, getDebtReminders, getBackupAgeInfo, formatDaysUntil,
} from '../utils/analytics';
import { getHolidayInfo } from '../utils/holidays';
import AtmCard from '../components/AtmCard';
import WalletModal from '../components/WalletModal';
import MealDayModal from '../components/MealDayModal';

const TONE_BADGE = {
  good: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  bad: 'bg-rose-50 text-rose-600 border-rose-200',
  warn: 'bg-amber-50 text-amber-700 border-amber-200',
  neutral: 'bg-indigo-50 text-slate-600 border-indigo-100',
};

function getDayInfo(dateStr) {
  const d = new Date(`${dateStr}T00:00:00`);
  const dayOfWeek = d.getDay();
  const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
  const holiday = getHolidayInfo(dateStr);
  return {
    dayName: d.toLocaleDateString('id-ID', { weekday: 'long' }),
    isRedDate: isWeekend || Boolean(holiday),
    holiday,
  };
}

export default function HomePage({
  onGoHistory,
  onGoMeals,
  onGoPlan,
  onGoBudget,
  onGoStats,
  onGoSettings,
  onQuickAdd,
  onQuickScan,
  onEditTx,
}) {
  const walletsQ = useLiveQuery(() => db.wallets.toArray());
  const wallets = walletsQ || [];
  const categories = useLiveQuery(() => db.categories.toArray()) || [];
  const transactions = useLiveQuery(() =>
    db.transactions.orderBy('date').reverse().toArray()
  ) || [];
  const debtsQ = useLiveQuery(() => db.debts.toArray());
  const debts = debtsQ || [];
  const goals = useLiveQuery(() => db.goals.toArray()) || [];
  const recurring = useLiveQuery(() => db.recurring.toArray()) || [];
  const hideSetting = useLiveQuery(() => db.settings.get('hideBalance'));
  const paydaySetting = useLiveQuery(() => db.settings.get('paydayDay'));
  const lastBackupSetting = useLiveQuery(() => db.settings.get('lastBackupAt'));
  const snapshots = useLiveQuery(() => db.netWorthSnapshots.orderBy('month').toArray()) || [];

  const todayStr = getTodayStr();
  const todayMeal = useLiveQuery(() => db.dailyMeals.get(todayStr), [todayStr]);

  const [isWalletModalOpen, setIsWalletModalOpen] = useState(false);
  const [editingWallet, setEditingWallet] = useState(null);
  const [mealModalDate, setMealModalDate] = useState(null);

  const hideBalance = hideSetting?.value || false;
  const startDay = normalizeStartDay(paydaySetting?.value ?? 1);
  const currentPeriod = getCurrentPeriodKey(startDay);
  const [selectedPeriod, setSelectedPeriod] = useState(() => getCurrentPeriodKey(1));

  // Saat pengaturan tanggal awal buku berubah, kembali ke periode berjalan
  useEffect(() => {
    setSelectedPeriod(getCurrentPeriodKey(startDay));
  }, [startDay]);

  const categoryBudgetRows = useLiveQuery(
    () => db.categoryBudgets.where('month').equals(selectedPeriod).toArray(),
    [selectedPeriod]
  ) || [];

  const toggleHideBalance = async () => {
    await db.settings.put({ key: 'hideBalance', value: !hideBalance });
  };

  const openAddWallet = () => {
    setEditingWallet(null);
    setIsWalletModalOpen(true);
  };

  const openEditWallet = (wallet) => {
    setEditingWallet(wallet);
    setIsWalletModalOpen(true);
  };

  const {
    totalCash, totalPayable, totalReceivable, netWorth,
    monthlyIncome, monthlyExpense, savingRate,
    expenseTrend, savingTrend,
  } = useMemo(() => {
    const cash = wallets.reduce((sum, w) => sum + (Number(w.balance) || 0), 0);
    let payable = 0;
    let receivable = 0;
    for (const d of debts) {
      if (d.status !== 'paid') {
        const rem = Math.max(0, d.amount - (d.paidAmount || 0));
        if (d.type === 'payable') payable += rem;
        else receivable += rem;
      }
    }

    const cur = getPeriodTotals(transactions, selectedPeriod, startDay);
    const prev = getPeriodTotals(transactions, shiftMonthKey(selectedPeriod, -1), startDay);

    return {
      totalCash: cash,
      totalPayable: payable,
      totalReceivable: receivable,
      netWorth: cash + receivable - payable,
      monthlyIncome: cur.income,
      monthlyExpense: cur.expense,
      savingRate: cur.savingRate,
      expenseTrend: getExpenseTrend(cur.expense, prev.expense),
      savingTrend: getSavingRateTrend(cur.savingRate, prev.savingRate, prev.income > 0),
    };
  }, [wallets, debts, transactions, selectedPeriod, startDay]);

  // Simpan snapshot kekayaan bersih bulan berjalan secara otomatis
  useEffect(() => {
    if (!walletsQ || !debtsQ) return;
    const month = getCurrentMonthPrefix();
    saveNetWorthSnapshot(month, {
      netWorth,
      totalCash,
      totalReceivable,
      totalPayable,
    }).catch(() => {});
  }, [walletsQ, debtsQ, netWorth, totalCash, totalReceivable, totalPayable]);

  const budgetSummary = useMemo(() => {
    const { start, end } = getPeriodRange(selectedPeriod, startDay);
    const spentByCat = {};
    for (const tx of transactions) {
      if (
        tx.type === 'expense' &&
        tx.categoryId &&
        tx.date &&
        tx.date >= start &&
        tx.date <= end
      ) {
        spentByCat[tx.categoryId] = (spentByCat[tx.categoryId] || 0) + (Number(tx.amount) || 0);
      }
    }

    const budgetMap = {};
    for (const row of categoryBudgetRows) {
      budgetMap[Number(row.categoryId)] = Number(row.amount) || 0;
    }

    let totalBudget = 0;
    let totalSpent = 0;
    let overCount = 0;
    let budgetedCount = 0;

    for (const c of categories) {
      if (c.type !== 'expense') continue;
      const b = budgetMap[c.id] || 0;
      if (b > 0) {
        const s = spentByCat[c.id] || 0;
        totalBudget += b;
        totalSpent += s;
        budgetedCount += 1;
        if (s > b) overCount += 1;
      }
    }

    const pct = totalBudget > 0 ? Math.min(100, (totalSpent / totalBudget) * 100) : 0;
    return { totalBudget, totalSpent, overCount, budgetedCount, pct };
  }, [categories, transactions, selectedPeriod, startDay, categoryBudgetRows]);

  // Pengingat tagihan rutin & hutang
  const reminders = useMemo(() => {
    const rec = getRecurringReminders(recurring, todayStr, 7).map((r) => ({
      key: `rec-${r.item.id}`,
      kind: 'recurring',
      name: r.item.name,
      amount: Number(r.item.amount) || 0,
      type: r.item.type,
      daysUntil: r.daysUntil,
      dueDate: r.dueDate,
      isPaid: r.isPaid,
    }));
    const dbt = getDebtReminders(debts, todayStr, 7).map((d) => ({
      key: `debt-${d.debt.id}`,
      kind: 'debt',
      name: d.debt.person,
      amount: Math.max(0, d.debt.amount - (d.debt.paidAmount || 0)),
      type: d.debt.type === 'payable' ? 'expense' : 'income',
      daysUntil: d.daysUntil,
      dueDate: d.dueDate,
      isPaid: false,
    }));
    return [...rec, ...dbt].sort((a, b) => a.daysUntil - b.daysUntil);
  }, [recurring, debts, todayStr]);

  const backupInfo = getBackupAgeInfo(lastBackupSetting?.value);

  // Data grafik kekayaan bersih (6 snapshot terakhir)
  const netWorthChart = useMemo(() => {
    const list = snapshots.slice(-6);
    if (list.length === 0) return null;
    const values = list.map((s) => Number(s.netWorth) || 0);
    const minVal = Math.min(...values, 0);
    const maxVal = Math.max(...values, 0);
    const span = maxVal - minVal || 1;
    const W = 300;
    const H = 96;
    const padX = 10;
    const padY = 12;
    const points = list.map((s, idx) => {
      const v = Number(s.netWorth) || 0;
      const x =
        list.length === 1
          ? W / 2
          : padX + (idx * (W - padX * 2)) / (list.length - 1);
      const y = padY + (1 - (v - minVal) / span) * (H - padY * 2);
      return { x, y, value: v, month: s.month };
    });
    const polyline = points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
    const areaPath = `M ${points[0].x.toFixed(1)} ${(H - padY).toFixed(1)} L ${points
      .map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
      .join(' L ')} L ${points[points.length - 1].x.toFixed(1)} ${(H - padY).toFixed(1)} Z`;
    const last = values[values.length - 1];
    const prev = values.length > 1 ? values[values.length - 2] : null;
    const diff = prev === null ? null : last - prev;
    const pct = prev !== null && prev !== 0 ? Math.round((diff / Math.abs(prev)) * 100) : null;
    return { list, points, polyline, areaPath, last, diff, pct };
  }, [snapshots]);

  const activeGoalsCount = goals.filter((g) => g.savedAmount < g.targetAmount).length;
  const recentTx = transactions.slice(0, 5);
  const categoryMap = Object.fromEntries(categories.map((c) => [c.id, c]));
  const walletMap = Object.fromEntries(wallets.map((w) => [w.id, w]));

  const todayMealTotal = todayMeal
    ? (Number(todayMeal.morning) || 0) +
      (Number(todayMeal.lunch) || 0) +
      (Number(todayMeal.dinner) || 0) +
      (Number(todayMeal.other) || 0)
    : 0;

  const healthLabel =
    monthlyIncome === 0
      ? 'Siap Mencatat'
      : savingRate >= 30
      ? `Sangat Sehat (${savingRate}%)`
      : savingRate >= 10
      ? `Sehat (${savingRate}%)`
      : savingRate >= 0
      ? `Waspada (${savingRate}%)`
      : `Defisit (${savingRate}%)`;

  const healthBadgeClass =
    monthlyIncome === 0
      ? 'bg-white/15 text-white border-white/30'
      : savingRate >= 20
      ? 'bg-emerald-400/30 text-white border-emerald-200/50'
      : savingRate >= 0
      ? 'bg-amber-400/30 text-white border-amber-200/50'
      : 'bg-rose-400/30 text-white border-rose-200/50';

  const periodLabel = formatPeriodPickerLabel(selectedPeriod, startDay);
  const rangeLabel = formatPeriodRangeLabel(selectedPeriod, startDay);

  return (
    <div className="space-y-5 pb-4 animate-page">
      {/* Header */}
      <header className="flex items-center justify-between pt-2">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-full bg-gradient-to-br from-violet-600 to-indigo-600 text-white flex items-center justify-center shadow-lg shadow-violet-500/25">
            <Wallet className="w-5 h-5" />
          </div>
          <div>
            <p className="text-[11px] text-slate-600 font-medium">Halo, selamat datang 👋</p>
            <h1 className="text-base font-extrabold tracking-tight text-slate-900">
              Kelola Uangmu
            </h1>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={onGoStats}
            className="p-2.5 rounded-2xl bg-white border border-indigo-100 text-slate-600 shadow-sm active:scale-95 transition"
            aria-label="Statistik"
          >
            <PieChart className="w-4 h-4" />
          </button>
          <button
            onClick={onGoSettings}
            className="p-2.5 rounded-2xl bg-white border border-indigo-100 text-slate-600 shadow-sm active:scale-95 transition"
            aria-label="Setelan"
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Hero Card: Saldo Utama */}
      <section className="relative rounded-[28px] p-5 overflow-hidden hero-gradient text-white">
        <div className="absolute -right-10 -top-12 w-40 h-40 rounded-full bg-white/10 pointer-events-none" />
        <div className="absolute -left-12 -bottom-16 w-40 h-40 rounded-full bg-indigo-900/20 pointer-events-none" />

        <div className="relative z-10">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <p className="text-xs font-medium text-white/90">Total Saldo</p>
                <button
                  onClick={toggleHideBalance}
                  className="p-1.5 rounded-lg bg-white/15 text-white active:scale-95 transition"
                  aria-label="Sembunyikan Saldo"
                >
                  {hideBalance ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                </button>
              </div>
              <h2 className="text-3xl font-extrabold text-white mt-1.5 tracking-tight num-tabular">
                {formatRupiah(totalCash, hideBalance)}
              </h2>
            </div>
            <div className="w-11 h-11 rounded-2xl bg-white/15 flex items-center justify-center shrink-0">
              <Wallet className="w-5 h-5 text-white" />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 mt-3">
            <span className={`text-[10px] font-semibold px-2.5 py-1 rounded-full border ${healthBadgeClass}`}>
              {healthLabel}
            </span>
            {(totalPayable > 0 || totalReceivable > 0) && (
              <span className="text-[10px] font-medium px-2.5 py-1 rounded-full bg-white/15 text-white/90 num-tabular">
                Bersih: {formatRupiah(netWorth, hideBalance)}
              </span>
            )}
          </div>

          <div className="flex gap-2 mt-4">
            <button
              onClick={() => onQuickAdd('income')}
              className="flex-1 py-2.5 rounded-2xl bg-white text-violet-700 text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm active:scale-95 transition"
            >
              <Plus className="w-4 h-4" strokeWidth={2.5} /> Tambah Uang
            </button>
            <button
              onClick={onGoHistory}
              className="flex-1 py-2.5 rounded-2xl bg-white/15 border border-white/20 text-white text-xs font-bold flex items-center justify-center gap-1.5 active:scale-95 transition"
            >
              <ArrowLeftRight className="w-4 h-4" /> Riwayat
            </button>
          </div>
        </div>
      </section>

      {/* Indikator Backup */}
      <button
        onClick={onGoSettings}
        className="w-full glass-card rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-2 text-left active:scale-[0.99] transition"
      >
        <span className="flex items-center gap-2 min-w-0">
          <span
            className={`w-7 h-7 rounded-xl flex items-center justify-center shrink-0 border ${TONE_BADGE[backupInfo.tone]}`}
          >
            <Cloud className="w-3.5 h-3.5" />
          </span>
          <span className="min-w-0">
            <span className="block text-[11px] font-semibold text-slate-900 truncate">
              {backupInfo.label}
            </span>
            <span className="block text-[10px] text-slate-600">
              Backup JSON rutin agar data aman saat ganti perangkat
            </span>
          </span>
        </span>
        <span className="text-[11px] font-bold text-violet-600 shrink-0">Backup</span>
      </button>

      {/* Banner Pengingat Tagihan & Hutang */}
      {reminders.length > 0 && (
        <section className="rounded-2xl bg-amber-50 border border-amber-200 p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-bold text-amber-700 flex items-center gap-1.5">
              <Bell className="w-4 h-4" /> Pengingat ({reminders.length})
            </h3>
            <button
              onClick={onGoPlan}
              className="text-[11px] font-bold text-amber-700 underline underline-offset-2"
            >
              Lihat Rencana
            </button>
          </div>
          <div className="space-y-1.5">
            {reminders.slice(0, 3).map((r) => {
              const overdue = r.daysUntil < 0;
              const soon = r.daysUntil <= 1;
              return (
                <div
                  key={r.key}
                  className="flex items-center justify-between gap-2 rounded-xl bg-white/70 border border-amber-200/70 px-3 py-2"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                        r.kind === 'debt'
                          ? 'bg-rose-100 text-rose-600'
                          : 'bg-violet-100 text-violet-600'
                      }`}
                    >
                      {r.kind === 'debt' ? (
                        <Handshake className="w-3.5 h-3.5" />
                      ) : (
                        <Clock className="w-3.5 h-3.5" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <p className="text-[11px] font-bold text-slate-900 truncate">
                        {r.kind === 'debt'
                          ? `${r.type === 'expense' ? 'Bayar hutang' : 'Tagih piutang'}: ${r.name}`
                          : `Tagihan rutin: ${r.name}`}
                      </p>
                      <p
                        className={`text-[10px] font-semibold ${
                          overdue ? 'text-rose-600' : soon ? 'text-amber-700' : 'text-slate-600'
                        }`}
                      >
                        {formatDateShort(r.dueDate)} • {formatDaysUntil(r.daysUntil)}
                        {r.isPaid ? ' (sudah dibayar)' : ''}
                      </p>
                    </div>
                  </div>
                  <span className="text-[11px] font-bold text-slate-900 num-tabular shrink-0">
                    {formatRupiah(r.amount, hideBalance)}
                  </span>
                </div>
              );
            })}
            {reminders.length > 3 && (
              <p className="text-[10px] text-amber-700 font-medium px-1">
                +{reminders.length - 3} pengingat lainnya di menu Rencana.
              </p>
            )}
          </div>
        </section>
      )}

      {/* Ringkasan Pemasukan & Pengeluaran (per periode) */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <h3 className="text-sm font-bold text-slate-900 shrink-0">Ringkasan Bulanan</h3>
            {selectedPeriod !== currentPeriod && (
              <button
                onClick={() => setSelectedPeriod(currentPeriod)}
                className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-violet-100 text-violet-700 shrink-0"
              >
                {startDay > 1 ? 'Periode ini' : 'Bulan ini'}
              </button>
            )}
          </div>
          <div className="flex items-center gap-0.5 glass-card rounded-xl p-1 shrink-0">
            <button
              onClick={() => setSelectedPeriod((m) => shiftMonthKey(m, -1))}
              className="p-1 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-indigo-50"
              aria-label="Periode sebelumnya"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <span className="text-[11px] font-semibold text-slate-900 px-1 min-w-[96px] text-center num-tabular">
              {periodLabel}
            </span>
            <button
              onClick={() => setSelectedPeriod((m) => shiftMonthKey(m, 1))}
              className="p-1 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-indigo-50"
              aria-label="Periode berikutnya"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <p className="text-[10px] text-slate-600 font-medium -mt-1 px-0.5">
          Periode: {rangeLabel}
        </p>

        <div className="grid grid-cols-2 gap-3">
          <div className="glass-card rounded-2xl p-3.5 flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
              <ArrowDownLeft className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-[10px] text-slate-600 font-medium">Pemasukan</p>
              <p className="text-xs font-bold text-slate-900 truncate num-tabular">
                {formatRupiah(monthlyIncome, hideBalance)}
              </p>
            </div>
          </div>

          <div className="glass-card rounded-2xl p-3.5 flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
              <ArrowUpRight className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-[10px] text-slate-600 font-medium">Pengeluaran</p>
              <p className="text-xs font-bold text-slate-900 truncate num-tabular">
                {formatRupiah(monthlyExpense, hideBalance)}
              </p>
            </div>
          </div>
        </div>

        {/* Indikator Tren */}
        <div className="flex flex-wrap gap-1.5">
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
            {expenseTrend.text}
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
            {savingTrend.text}
          </span>
        </div>

        <button
          onClick={onGoStats}
          className="w-full py-2 rounded-xl bg-white border border-indigo-100 text-[11px] font-semibold text-violet-700 shadow-sm flex items-center justify-center gap-1.5 active:scale-[0.99] transition"
        >
          <PieChart className="w-3.5 h-3.5" /> Lihat Laporan Bulanan & Tahunan
        </button>
      </section>

      {/* Aksi Cepat (Quick Actions) */}
      <section className="grid grid-cols-4 gap-2.5">
        {[
          { label: 'Keluar', icon: ArrowUpRight, color: 'bg-rose-100 text-rose-600', onClick: () => onQuickAdd('expense') },
          { label: 'Masuk', icon: ArrowDownLeft, color: 'bg-emerald-100 text-emerald-700', onClick: () => onQuickAdd('income') },
          { label: 'Transfer', icon: ArrowLeftRight, color: 'bg-violet-100 text-violet-600', onClick: () => onQuickAdd('transfer') },
          { label: 'Rencana', icon: Target, color: 'bg-sky-100 text-sky-700', onClick: onGoPlan },
        ].map((act) => {
          const Icon = act.icon;
          return (
            <button
              key={act.label}
              onClick={act.onClick}
              className="glass-card rounded-2xl py-3 flex flex-col items-center gap-1.5 active:scale-95 transition"
            >
              <div className={`w-10 h-10 rounded-2xl flex items-center justify-center ${act.color}`}>
                <Icon className="w-5 h-5" />
              </div>
              <span className="text-[11px] font-semibold text-slate-700">{act.label}</span>
            </button>
          );
        })}
      </section>

      {/* Aksi Cepat: Scan Struk Belanja */}
      <button
        type="button"
        onClick={onQuickScan || (() => onQuickAdd('expense'))}
        className="w-full rounded-2xl bg-gradient-to-r from-violet-600 to-indigo-600 text-white p-3.5 shadow-lg shadow-violet-500/20 flex items-center gap-3 text-left active:scale-[0.99] transition"
      >
        <span className="w-10 h-10 rounded-2xl bg-white/15 flex items-center justify-center shrink-0">
          <ScanLine className="w-5 h-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-bold">Scan Struk Belanja</span>
          <span className="block text-[11px] text-indigo-100/90 mt-0.5 leading-snug">
            Foto struk → rincian barang & total terisi otomatis (bisa offline)
          </span>
        </span>
        <ArrowUpRight className="w-4 h-4 text-indigo-100 shrink-0" />
      </button>

      {/* Kartu Quick Input: Input Makan Hari Ini */}
      <section className="glass-card rounded-2xl p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
              <Utensils className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-slate-900">Input Makan Hari Ini</h3>
              <p className="text-[11px] text-slate-600 flex items-center gap-1 flex-wrap">
                {formatDateShort(todayStr)}
                {todayMeal?.syncEnabled ? (
                  <span className="inline-flex items-center gap-0.5 text-emerald-700 font-semibold">
                    <Link2 className="w-3 h-3" /> Tersinkron ke dompet
                  </span>
                ) : (
                  <span className="text-slate-600">• Belum tersinkron</span>
                )}
              </p>
            </div>
          </div>
          <span className="text-sm font-extrabold text-slate-900 num-tabular shrink-0">
            {formatRupiah(todayMealTotal, hideBalance)}
          </span>
        </div>

        <div className="grid grid-cols-4 gap-1.5 text-center">
          {[
            { label: 'Pagi', val: todayMeal?.morning || 0, color: 'text-amber-700' },
            { label: 'Siang', val: todayMeal?.lunch || 0, color: 'text-cyan-700' },
            { label: 'Malam', val: todayMeal?.dinner || 0, color: 'text-violet-700' },
            { label: 'Lain', val: todayMeal?.other || 0, color: 'text-pink-700' },
          ].map((slot) => (
            <div key={slot.label} className="bg-indigo-50/60 rounded-xl py-1.5 px-1">
              <p className={`text-[10px] font-semibold ${slot.color}`}>{slot.label}</p>
              <p className="text-[11px] font-bold text-slate-900 num-tabular truncate">
                {slot.val ? formatRupiah(slot.val, hideBalance) : '-'}
              </p>
            </div>
          ))}
        </div>

        <div className="flex gap-2">
          <button
            onClick={() => setMealModalDate(todayStr)}
            className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm active:scale-[0.99] transition"
          >
            <Plus className="w-4 h-4" strokeWidth={2.5} />
            {todayMeal ? 'Ubah Makan Hari Ini' : 'Catat Makan Hari Ini'}
          </button>
          <button
            onClick={onGoMeals}
            className="px-3.5 py-2.5 rounded-xl bg-indigo-50 text-violet-700 text-xs font-bold active:scale-95 transition"
          >
            Detail
          </button>
        </div>
      </section>

      {/* Carousel Kartu ATM & Dompet */}
      <section>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-bold text-slate-900">Kartu & Dompet</h3>
          <button
            onClick={openAddWallet}
            className="flex items-center gap-1 text-xs font-bold text-violet-600 hover:text-violet-700"
          >
            <Plus className="w-3.5 h-3.5" /> Tambah
          </button>
        </div>

        <div className="flex gap-3 overflow-x-auto pb-2 -mx-4 px-4 snap-x snap-mandatory [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {wallets.map((w) => (
            <AtmCard
              key={w.id}
              wallet={w}
              hideBalance={hideBalance}
              onEdit={openEditWallet}
            />
          ))}

          <button
            onClick={openAddWallet}
            className="min-w-[120px] h-[155px] rounded-2xl border-2 border-dashed border-indigo-200 bg-white/70 text-slate-600 hover:text-violet-600 flex flex-col items-center justify-center gap-2 shrink-0 snap-center transition"
          >
            <div className="w-10 h-10 rounded-full bg-violet-100 flex items-center justify-center text-violet-600">
              <Plus className="w-5 h-5" />
            </div>
            <span className="text-xs font-medium">Tambah Kartu</span>
          </button>
        </div>
      </section>

      {/* Ringkasan Alokasi Anggaran Periode */}
      <section>
        <button
          onClick={onGoBudget || onGoPlan}
          className="w-full glass-card rounded-2xl p-4 text-left space-y-2.5 active:scale-[0.99] transition"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="w-7 h-7 rounded-xl bg-violet-100 text-violet-600 flex items-center justify-center">
                <PieChart className="w-4 h-4" />
              </span>
              <span className="text-xs font-bold text-slate-900">Alokasi Anggaran</span>
            </div>
            {budgetSummary.overCount > 0 ? (
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-100 text-rose-600 flex items-center gap-1">
                <AlertTriangle className="w-3 h-3" /> {budgetSummary.overCount} Over
              </span>
            ) : (
              <span className="text-[11px] font-bold text-violet-600">
                {budgetSummary.budgetedCount > 0 ? `${Math.round(budgetSummary.pct)}%` : 'Atur'}
              </span>
            )}
          </div>
          <p className="text-[11px] text-slate-600 font-medium -mt-1">
            Anggaran periode {rangeLabel}
          </p>

          {budgetSummary.totalBudget > 0 ? (
            <>
              <div className="h-1.5 rounded-full bg-indigo-100 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${
                    budgetSummary.totalSpent > budgetSummary.totalBudget
                      ? 'bg-rose-600'
                      : budgetSummary.pct >= 80
                      ? 'bg-amber-400'
                      : 'bg-gradient-to-r from-violet-600 to-indigo-600'
                  }`}
                  style={{ width: `${budgetSummary.pct}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] num-tabular">
                <span className="text-slate-900 font-bold">
                  {formatRupiah(budgetSummary.totalSpent, hideBalance)}
                </span>
                <span className="text-slate-600">
                  dari {formatRupiah(budgetSummary.totalBudget, hideBalance)}
                </span>
              </div>
            </>
          ) : (
            <p className="text-xs text-slate-600">
              Belum ada alokasi untuk periode ini. Ketuk untuk mengatur budget tiap kategori.
            </p>
          )}
        </button>
      </section>

      {/* Grafik Tren Kekayaan Bersih */}
      <section className="glass-card rounded-2xl p-4 space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Tren Kekayaan Bersih</h3>
            <p className="text-[11px] text-slate-600">
              Snapshot otomatis tiap bulan (kas + piutang − hutang)
            </p>
          </div>
          <div className="text-right shrink-0">
            <p className="text-sm font-extrabold text-slate-900 num-tabular">
              {formatRupiah(netWorth, hideBalance)}
            </p>
            {netWorthChart?.diff !== null && netWorthChart?.diff !== undefined && (
              <span
                className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full border mt-1 ${
                  netWorthChart.diff >= 0 ? TONE_BADGE.good : TONE_BADGE.bad
                }`}
              >
                {netWorthChart.diff >= 0 ? (
                  <TrendingUp className="w-3 h-3" />
                ) : (
                  <TrendingDown className="w-3 h-3" />
                )}
                {netWorthChart.diff >= 0 ? '+' : '-'}
                {formatRupiah(Math.abs(netWorthChart.diff), hideBalance)}
                {netWorthChart.pct !== null ? ` (${netWorthChart.pct >= 0 ? '+' : ''}${netWorthChart.pct}%)` : ''}
              </span>
            )}
          </div>
        </div>

        {netWorthChart ? (
          <>
            <div className="w-full">
              <svg viewBox="0 0 300 96" className="w-full h-24 overflow-visible" preserveAspectRatio="none">
                <defs>
                  <linearGradient id="netWorthFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#7c5cff" stopOpacity="0.35" />
                    <stop offset="100%" stopColor="#7c5cff" stopOpacity="0.02" />
                  </linearGradient>
                </defs>
                <path d={netWorthChart.areaPath} fill="url(#netWorthFill)" />
                <polyline
                  points={netWorthChart.polyline}
                  fill="none"
                  stroke="#6d4aff"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  vectorEffect="non-scaling-stroke"
                />
                {netWorthChart.points.map((p) => (
                  <circle
                    key={p.month}
                    cx={p.x}
                    cy={p.y}
                    r="3"
                    fill="#ffffff"
                    stroke="#6d4aff"
                    strokeWidth="2"
                    vectorEffect="non-scaling-stroke"
                  />
                ))}
              </svg>
            </div>
            <div className="flex justify-between gap-1">
              {netWorthChart.list.map((s) => (
                <div key={s.month} className="text-center flex-1 min-w-0">
                  <p className="text-[10px] font-semibold text-slate-600 capitalize truncate">
                    {formatMonthLabel(s.month).replace(/\s+\d{4}$/, '')}
                  </p>
                  <p className="text-[9px] text-slate-600 num-tabular truncate">
                    {formatRupiah(s.netWorth, hideBalance)}
                  </p>
                </div>
              ))}
            </div>
            {netWorthChart.list.length === 1 && (
              <p className="text-[10px] text-slate-600 flex items-center gap-1">
                <CheckCircle2 className="w-3 h-3 text-emerald-700" />
                Snapshot bulan ini tersimpan. Grafik pertumbuhan akan terisi bulan berikutnya.
              </p>
            )}
          </>
        ) : (
          <p className="text-xs text-slate-600">Belum ada snapshot kekayaan bersih.</p>
        )}
      </section>

      {/* Ringkasan Mini Hutang & Target */}
      <section className="grid grid-cols-2 gap-2.5">
        <button
          onClick={onGoPlan}
          className="glass-card rounded-2xl p-3.5 text-left active:scale-[0.98] transition"
        >
          <div className="flex items-center justify-between">
            <span className="w-8 h-8 rounded-xl bg-rose-100 text-rose-600 flex items-center justify-center">
              <Handshake className="w-4 h-4" />
            </span>
            <span className="text-[10px] font-semibold text-slate-600">Hutang Aktif</span>
          </div>
          <p className="text-sm font-extrabold text-slate-900 mt-2 num-tabular truncate">
            {formatRupiah(totalPayable, hideBalance)}
          </p>
        </button>

        <button
          onClick={onGoPlan}
          className="glass-card rounded-2xl p-3.5 text-left active:scale-[0.98] transition"
        >
          <div className="flex items-center justify-between">
            <span className="w-8 h-8 rounded-xl bg-violet-100 text-violet-600 flex items-center justify-center">
              <Sparkles className="w-4 h-4" />
            </span>
            <span className="text-[10px] font-semibold text-slate-600">Target Aktif</span>
          </div>
          <p className="text-sm font-extrabold text-slate-900 mt-2">
            {activeGoalsCount} Impian
          </p>
        </button>
      </section>

      {/* Transaksi Terakhir (Ketuk untuk Edit) */}
      <section>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-bold text-slate-900">Transaksi Terakhir</h3>
          {transactions.length > 0 && (
            <button
              onClick={onGoHistory}
              className="text-xs font-bold text-violet-600 hover:text-violet-700"
            >
              Lihat Semua
            </button>
          )}
        </div>

        {recentTx.length === 0 ? (
          <div className="glass-card rounded-2xl p-8 text-center">
            <p className="text-sm font-semibold text-slate-700">Belum ada transaksi</p>
            <p className="text-xs text-slate-600 mt-1">
              Tekan tombol + di bawah untuk mulai mencatat.
            </p>
          </div>
        ) : (
          <div className="glass-card rounded-2xl p-1.5 space-y-0.5">
            {recentTx.map((tx) => {
              const isTransfer = tx.type === 'transfer';
              const cat = categoryMap[tx.categoryId];
              const fromWallet = walletMap[tx.walletId];
              const toWallet = walletMap[tx.toWalletId];
              const Icon = isTransfer ? ArrowLeftRight : getIcon(cat?.icon);
              const iconColor = isTransfer ? '#6d4aff' : cat?.color || '#64748b';

              return (
                <div
                  key={tx.id}
                  onClick={() => onEditTx(tx)}
                  className="flex items-center justify-between p-2.5 rounded-xl cursor-pointer active:scale-[0.99] hover:bg-indigo-50/60 transition"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className="w-10 h-10 rounded-2xl flex items-center justify-center shrink-0"
                      style={{ backgroundColor: `${iconColor}1f`, color: iconColor }}
                    >
                      <Icon className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 truncate">
                        {isTransfer
                          ? `${fromWallet?.name || 'Dompet'} → ${toWallet?.name || 'Dompet'}`
                          : cat?.name || tx.note || 'Transaksi'}
                      </p>
                      <p className="text-xs text-slate-600 truncate">
                        {formatDateShort(tx.date)} • {tx.note || fromWallet?.name}
                        {tx.systemTag === 'dailyMeal' ? ' • Makan harian' : ''}
                      </p>
                    </div>
                  </div>

                  <p
                    className={`text-sm font-bold shrink-0 ml-2 num-tabular ${
                      tx.type === 'income'
                        ? 'text-emerald-700'
                        : tx.type === 'expense'
                        ? 'text-rose-600'
                        : 'text-violet-600'
                    }`}
                  >
                    {tx.type === 'income' ? '+' : tx.type === 'expense' ? '-' : ''}
                    {formatRupiah(tx.amount, hideBalance)}
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <WalletModal
        isOpen={isWalletModalOpen}
        onClose={() => setIsWalletModalOpen(false)}
        wallet={editingWallet}
        onAddIncome={() => {
          setIsWalletModalOpen(false);
          onQuickAdd('income');
        }}
      />

      {mealModalDate && (
        <MealDayModal
          date={mealModalDate}
          initialMeal={mealModalDate === todayStr ? todayMeal || null : null}
          dayInfo={getDayInfo(mealModalDate)}
          onClose={() => setMealModalDate(null)}
        />
      )}
    </div>
  );
}
