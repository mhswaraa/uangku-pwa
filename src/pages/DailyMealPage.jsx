import { useState, useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ChevronLeft, ChevronRight, Coffee, Sun, Moon,
  Package, Pencil, Check, X, TrendingDown, TrendingUp, Flame, ShieldCheck, Link2
} from 'lucide-react';
import { db } from '../db/database';
import { formatRupiah, getCurrentMonthPrefix } from '../utils/format';
import { getHolidayInfo } from '../utils/holidays';
import MealDayModal from '../components/MealDayModal';

function shiftMonth(monthStr, delta) {
  const [y, m] = monthStr.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function formatNum(v) {
  return v ? Number(v).toLocaleString('id-ID') : '';
}

function formatMonthLabel(monthStr) {
  const [y, m] = monthStr.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('id-ID', {
    month: 'long',
    year: 'numeric',
  });
}

function getDaysInMonth(monthStr) {
  const [y, m] = monthStr.split('-').map(Number);
  return new Date(y, m, 0).getDate();
}

function getDayNameId(dateStr) {
  const d = new Date(dateStr + 'T00:00:00');
  return d.toLocaleDateString('id-ID', { weekday: 'long' });
}

export default function DailyMealPage() {
  const [selectedMonth, setSelectedMonth] = useState(getCurrentMonthPrefix());
  const [isEditingBudget, setIsEditingBudget] = useState(false);
  const [budgetInput, setBudgetInput] = useState('');
  const [editingDate, setEditingDate] = useState(null);
  const [showAllDays, setShowAllDays] = useState(true);

  const hideSetting = useLiveQuery(() => db.settings.get('hideBalance'));
  const hideBalance = hideSetting?.value || false;

  const budgetRow = useLiveQuery(
    () => db.mealBudgets.get(selectedMonth),
    [selectedMonth]
  );
  const mealRows = useLiveQuery(
    () => db.dailyMeals.where('month').equals(selectedMonth).toArray(),
    [selectedMonth]
  ) || [];

  const monthlyBudget = budgetRow?.amount ?? 900000;
  const daysInMonth = getDaysInMonth(selectedMonth);
  const mealMap = useMemo(
    () => Object.fromEntries(mealRows.map((r) => [r.date, r])),
    [mealRows]
  );

  // Bangun daftar tanggal 01 s/d akhir bulan + hitung semua metrik Excel
  const { dailyList, stats } = useMemo(() => {
    const mapByDate = Object.fromEntries(mealRows.map((r) => [r.date, r]));
    const targetPerDay = daysInMonth > 0 ? monthlyBudget / daysInMonth : 0;

    let runningUsed = 0;
    let totalMorning = 0;
    let totalLunch = 0;
    let totalDinner = 0;
    let totalOther = 0;
    let filledDays = 0;
    let maxDay = 0;
    let minDay = Infinity;
    let overDays = 0;
    let safeDays = 0;

    const list = [];
    for (let day = 1; day <= daysInMonth; day++) {
      const dateStr = `${selectedMonth}-${String(day).padStart(2, '0')}`;
      const dayDate = new Date(`${dateStr}T00:00:00`);
      const dayOfWeek = dayDate.getDay();
      const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
      const holiday = getHolidayInfo(dateStr);
      const isRedDate = isWeekend || Boolean(holiday);
      const rec = mapByDate[dateStr];
      const morning = Number(rec?.morning) || 0;
      const lunch = Number(rec?.lunch) || 0;
      const dinner = Number(rec?.dinner) || 0;
      const other = Number(rec?.other) || 0;
      const subTotalMeal = morning + lunch + dinner;
      const totalDaily = subTotalMeal + other;
      const hasData = totalDaily > 0 || Boolean(rec?.note);

      if (totalDaily > 0) {
        runningUsed += totalDaily;
        totalMorning += morning;
        totalLunch += lunch;
        totalDinner += dinner;
        totalOther += other;
        filledDays += 1;
        if (totalDaily > maxDay) maxDay = totalDaily;
        if (totalDaily < minDay) minDay = totalDaily;
        if (totalDaily > targetPerDay) overDays += 1;
        else safeDays += 1;
      }

      list.push({
        day,
        date: dateStr,
        dayName: getDayNameId(dateStr),
        dayOfWeek,
        isWeekend,
        holiday,
        isHoliday: Boolean(holiday),
        isRedDate,
        morning,
        lunch,
        dinner,
        other,
        subTotalMeal,
        totalDaily,
        remainingBudget: monthlyBudget - runningUsed,
        note: rec?.note || '',
        hasData,
        isOver: totalDaily > targetPerDay,
        syncEnabled: Boolean(rec?.syncEnabled),
        transactionId: rec?.transactionId || null,
      });
    }

    const totalUsed = runningUsed;
    const remainingMoney = monthlyBudget - totalUsed;
    const avgActual = filledDays > 0 ? totalUsed / filledDays : 0;
    const remainingDays = Math.max(1, daysInMonth - filledDays);
    const safeLimit = remainingMoney > 0 ? remainingMoney / remainingDays : 0;
    const diffVsTarget = filledDays > 0 ? targetPerDay - avgActual : 0;

    const totalMeal = totalMorning + totalLunch + totalDinner;
    const mealPct = totalUsed > 0 ? Math.round((totalMeal / totalUsed) * 100) : 0;
    const otherPct = totalUsed > 0 ? 100 - mealPct : 0;

    // Tentukan waktu makan termahal
    let expensiveSlot = '-';
    const maxSlotVal = Math.max(totalMorning, totalLunch, totalDinner);
    if (maxSlotVal > 0) {
      if (totalLunch === maxSlotVal) expensiveSlot = 'Siang';
      else if (totalDinner === maxSlotVal) expensiveSlot = 'Malam';
      else expensiveSlot = 'Pagi';
    }

    let status = 'AMAN';
    if (remainingMoney < 0) status = 'OVER';
    else if (filledDays > 0 && avgActual > targetPerDay) status = 'WASPADA';

    return {
      dailyList: list,
      stats: {
        totalUsed,
        remainingMoney,
        avgActual,
        targetPerDay,
        safeLimit,
        diffVsTarget,
        status,
        totalMeal,
        totalOther,
        totalMorning,
        totalLunch,
        totalDinner,
        mealPct,
        otherPct,
        expensiveSlot,
        maxDay,
        minDay: minDay === Infinity ? 0 : minDay,
        overDays,
        safeDays,
        filledDays,
      },
    };
  }, [mealRows, monthlyBudget, daysInMonth, selectedMonth]);

  const openEditBudget = () => {
    setBudgetInput(String(monthlyBudget));
    setIsEditingBudget(true);
  };

  const saveBudget = async () => {
    const val = Number(budgetInput.replace(/\D/g, '')) || 0;
    if (val > 0) {
      await db.mealBudgets.put({ month: selectedMonth, amount: val });
    }
    setIsEditingBudget(false);
  };

  const openEditDay = (item) => {
    setEditingDate(item.date);
  };

  const editingItem = editingDate
    ? dailyList.find((d) => d.date === editingDate) || null
    : null;

  // Data untuk grafik batang harian (hanya tampilkan hingga tanggal terakhir yg terisi atau minimal 10 hari)
  const chartMax = Math.max(stats.targetPerDay * 1.35, stats.maxDay * 1.15, 35000);
  const targetLineBottomPct = Math.min(95, (stats.targetPerDay / chartMax) * 100);

  const visibleDays = showAllDays
    ? dailyList
    : dailyList.filter((d) => d.hasData);

  const statusColor =
    stats.status === 'AMAN'
      ? 'bg-emerald-400/30 text-white border-emerald-200/50'
      : stats.status === 'WASPADA'
      ? 'bg-amber-400/30 text-white border-amber-200/50'
      : 'bg-rose-400/30 text-white border-rose-200/50';

  return (
    <div className="space-y-5 pb-6 animate-page">
      {/* Header & Pemilih Bulan */}
      <header className="flex items-center justify-between gap-2 pt-2">
        <div>
          <p className="text-xs uppercase tracking-wider text-violet-600 font-semibold">
            Monitoring Harian
          </p>
          <h1 className="text-xl font-bold text-slate-900">Uang Makan 3x</h1>
        </div>

        <div className="flex items-center gap-1 glass-card rounded-xl p-1">
          <button
            onClick={() => setSelectedMonth((m) => shiftMonth(m, -1))}
            className="p-1.5 rounded-lg text-slate-600 hover:bg-indigo-50"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="text-xs font-semibold text-slate-900 px-2 min-w-[96px] text-center">
            {formatMonthLabel(selectedMonth)}
          </span>
          <button
            onClick={() => setSelectedMonth((m) => shiftMonth(m, 1))}
            className="p-1.5 rounded-lg text-slate-600 hover:bg-indigo-50"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Kartu Utama: Sisa Uang, Status AMAN, & Batas Aman Dinamis */}
      <section className="relative rounded-[28px] p-5 hero-gradient text-white overflow-hidden space-y-4">
        <div className="absolute -right-10 -top-12 w-40 h-40 rounded-full bg-white/10 pointer-events-none" />
        <div className="absolute -left-12 -bottom-16 w-40 h-40 rounded-full bg-indigo-900/20 pointer-events-none" />

        <div className="relative z-10 flex items-start justify-between gap-2">
          <div>
            <p className="text-xs font-medium text-white/90">Sisa Anggaran Makan</p>
            <h2 className="text-3xl font-extrabold text-white mt-1 tracking-tight num-tabular">
              {formatRupiah(stats.remainingMoney, hideBalance)}
            </h2>
          </div>
          <span className={`px-3 py-1 rounded-full text-xs font-bold border flex items-center gap-1 shrink-0 ${statusColor}`}>
            <ShieldCheck className="w-3.5 h-3.5" /> {stats.status}
          </span>
        </div>

        {/* Anggaran Bulanan (Bisa diedit 1 klik) */}
        <div className="relative z-10 flex items-center justify-between text-xs bg-white/15 rounded-2xl px-3.5 py-2.5 border border-white/20">
          {isEditingBudget ? (
            <div className="flex items-center gap-2 w-full">
              <input
                type="text"
                inputMode="numeric"
                value={formatNum(budgetInput)}
                onChange={(e) => setBudgetInput(e.target.value.replace(/\D/g, ''))}
                className="flex-1 bg-white border border-white/40 rounded-lg px-2.5 py-1 text-sm font-bold text-slate-900 focus:outline-none"
                autoFocus
              />
              <button onClick={saveBudget} className="p-1.5 rounded-lg bg-white text-violet-700">
                <Check className="w-4 h-4" />
              </button>
              <button onClick={() => setIsEditingBudget(false)} className="p-1.5 rounded-lg bg-white/20 text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <>
              <span className="text-white/90">
                Anggaran: <strong className="text-white num-tabular">{formatRupiah(monthlyBudget, hideBalance)}</strong>
              </span>
              <button
                onClick={openEditBudget}
                className="text-white font-bold flex items-center gap-1"
              >
                <Pencil className="w-3.5 h-3.5" /> Ubah
              </button>
            </>
          )}
        </div>

        {/* 3 Metrik Utama Harian */}
        <div className="relative z-10 grid grid-cols-3 gap-2 pt-1">
          <div className="bg-white/15 rounded-2xl p-2.5 border border-white/25">
            <p className="text-[11px] text-white/90">Terpakai</p>
            <p className="text-xs font-bold text-white mt-0.5 num-tabular truncate">
              {formatRupiah(stats.totalUsed, hideBalance)}
            </p>
          </div>
          <div className="bg-white/15 rounded-2xl p-2.5 border border-white/25">
            <p className="text-[11px] text-white/90">Batas Aman</p>
            <p className="text-xs font-bold text-white mt-0.5 num-tabular truncate">
              {formatRupiah(Math.round(stats.safeLimit), hideBalance)}
            </p>
          </div>
          <div className="bg-white/15 rounded-2xl p-2.5 border border-white/25">
            <p className="text-[11px] text-white/90">Rata-rata</p>
            <p className="text-xs font-bold text-white mt-0.5 num-tabular truncate">
              {formatRupiah(Math.round(stats.avgActual), hideBalance)}
            </p>
          </div>
        </div>
      </section>

      {/* Grafik 1: Tren Pengeluaran Harian vs Garis Target */}
      <section className="glass-card rounded-2xl p-4 space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Grafik Pengeluaran Harian</h3>
            <p className="text-xs text-slate-600">
              Target: {formatRupiah(Math.round(stats.targetPerDay), hideBalance)}/hari
            </p>
          </div>
          <div className="flex items-center gap-2 text-[11px] shrink-0">
            <span className="flex items-center gap-1 text-emerald-700">
              <span className="w-2 h-2 rounded-full bg-emerald-500" /> Aman ({stats.safeDays})
            </span>
            <span className="flex items-center gap-1 text-rose-600">
              <span className="w-2 h-2 rounded-full bg-rose-500" /> Over ({stats.overDays})
            </span>
          </div>
        </div>

        <div className="pt-3">
          {/* Area batang grafik: tinggi tetap, semua hari dibagi rata */}
          <div className="relative h-32">
            {/* Garis Target Harian (Putus-putus) */}
            <div
              className="absolute left-0 right-0 border-t border-dashed border-amber-400/70 pointer-events-none z-10"
              style={{ bottom: `${targetLineBottomPct}%` }}
            >
              <span className="absolute right-0 -top-4 text-[10px] font-semibold text-amber-700 bg-indigo-50/80 px-1.5 rounded">
                Target
              </span>
            </div>

            <div
              className="relative h-full grid items-end gap-[2px]"
              style={{ gridTemplateColumns: `repeat(${dailyList.length}, minmax(0, 1fr))` }}
            >
              {dailyList.map((d) => {
                const barPct = d.totalDaily > 0 ? Math.max(8, (d.totalDaily / chartMax) * 100) : 3;
                return (
                  <button
                    key={d.date}
                    onClick={() => openEditDay(d)}
                    className="h-full w-full min-w-0 flex items-end justify-center group"
                    title={`${d.day} ${formatMonthLabel(selectedMonth)}${
                      d.holiday ? ` • ${d.holiday.name}` : d.isWeekend ? ' • Weekend' : ''
                    }: ${formatRupiah(d.totalDaily)}`}
                  >
                    <div
                      className={`w-full rounded-t-md transition-all ${
                        d.totalDaily === 0
                          ? 'bg-indigo-100'
                          : d.isOver
                          ? 'bg-gradient-to-t from-rose-600 to-rose-400'
                          : 'bg-gradient-to-t from-emerald-600 to-emerald-400'
                      }`}
                      style={{ height: `${Math.min(100, barPct)}%` }}
                    />
                  </button>
                );
              })}
            </div>
          </div>

          {/* Label tanggal sejajar dengan batang */}
          <div
            className="grid gap-[2px] mt-1"
            style={{ gridTemplateColumns: `repeat(${dailyList.length}, minmax(0, 1fr))` }}
          >
            {dailyList.map((d) => (
              <span
                key={d.date}
                title={
                  d.holiday
                    ? `${d.dayName} • ${d.holiday.name}`
                    : d.isWeekend
                    ? `${d.dayName} • Weekend`
                    : d.dayName
                }
                className={`text-center text-[8px] sm:text-[9px] leading-none num-tabular overflow-visible whitespace-nowrap ${
                  d.isRedDate
                    ? 'text-rose-600 font-bold'
                    : 'text-slate-600 font-medium'
                }`}
              >
                {d.day}
              </span>
            ))}
          </div>

          <p className="mt-2.5 flex items-center gap-1.5 text-[10px] text-slate-600">
            <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" />
            Merah = weekend atau tanggal merah.
          </p>
        </div>
      </section>

      {/* Grafik 2: Analitik Komposisi Pagi / Siang / Malam / Lain-lain */}
      <section className="glass-card rounded-2xl p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900">Analitik Waktu Makan</h3>
          <span className="text-xs font-semibold text-violet-600">
            Makan {stats.mealPct}% : Lain {stats.otherPct}%
          </span>
        </div>

        <div className="space-y-2.5">
          {[
            { label: 'Makan Pagi', val: stats.totalMorning, color: '#f59e0b', icon: Coffee },
            { label: 'Makan Siang', val: stats.totalLunch, color: '#06b6d4', icon: Sun },
            { label: 'Makan Malam', val: stats.totalDinner, color: '#8b5cf6', icon: Moon },
            { label: 'Lain-lain', val: stats.totalOther, color: '#ec4899', icon: Package },
          ].map((slot) => {
            const Icon = slot.icon;
            const pct = stats.totalUsed > 0 ? (slot.val / stats.totalUsed) * 100 : 0;
            return (
              <div key={slot.label} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="flex items-center gap-2 text-slate-800 font-medium">
                    <Icon className="w-3.5 h-3.5" style={{ color: slot.color }} />
                    {slot.label}
                  </span>
                  <span className="font-bold text-slate-900 num-tabular">
                    {formatRupiah(slot.val, hideBalance)}{' '}
                    <span className="text-slate-600 font-normal">({pct.toFixed(0)}%)</span>
                  </span>
                </div>
                <div className="h-2 rounded-full bg-indigo-50 overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{ width: `${pct}%`, backgroundColor: slot.color }}
                  />
                </div>
              </div>
            );
          })}
        </div>

        {/* Ringkasan KPI Tambahan (Seperti Header Excel) */}
        <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-indigo-100">
          <div className="bg-indigo-50/60 rounded-xl p-3">
            <p className="text-[11px] text-slate-600 flex items-center gap-1">
              <Flame className="w-3.5 h-3.5 text-amber-700" /> Makan Termahal
            </p>
            <p className="text-sm font-bold text-slate-900 mt-0.5">{stats.expensiveSlot}</p>
          </div>
          <div className="bg-indigo-50/60 rounded-xl p-3">
            <p className="text-[11px] text-slate-600 flex items-center gap-1">
              {stats.diffVsTarget >= 0 ? (
                <TrendingDown className="w-3.5 h-3.5 text-emerald-700" />
              ) : (
                <TrendingUp className="w-3.5 h-3.5 text-rose-600" />
              )}
              Selisih vs Target
            </p>
            <p
              className={`text-sm font-bold mt-0.5 num-tabular ${
                stats.diffVsTarget >= 0 ? 'text-emerald-700' : 'text-rose-600'
              }`}
            >
              {stats.diffVsTarget >= 0 ? '+' : ''}
              {formatRupiah(Math.round(stats.diffVsTarget), hideBalance)}
            </p>
          </div>
          <div className="bg-indigo-50/60 rounded-xl p-3">
            <p className="text-[11px] text-slate-600">Hari Terboros</p>
            <p className="text-sm font-bold text-rose-600 mt-0.5 num-tabular">
              {formatRupiah(stats.maxDay, hideBalance)}
            </p>
          </div>
          <div className="bg-indigo-50/60 rounded-xl p-3">
            <p className="text-[11px] text-slate-600">Hari Terhemat</p>
            <p className="text-sm font-bold text-emerald-700 mt-0.5 num-tabular">
              {formatRupiah(stats.minDay, hideBalance)}
            </p>
          </div>
        </div>
      </section>

      {/* Daftar Catatan Harian (Tanggal 1 - 31) */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900">Catatan Harian</h3>
          <button
            onClick={() => setShowAllDays((v) => !v)}
            className="text-xs font-semibold text-violet-600"
          >
            {showAllDays ? 'Tampilkan Terisi Saja' : 'Tampilkan Semua Hari'}
          </button>
        </div>

        <div className="space-y-2.5">
          {visibleDays.length === 0 ? (
            <div className="glass-card rounded-2xl p-6 text-center text-xs text-slate-600">
              Belum ada catatan di bulan ini. Pilih "Tampilkan Semua Hari" untuk mulai mengisi.
            </div>
          ) : (
            visibleDays.map((item) => (
              <div
                key={item.date}
                onClick={() => openEditDay(item)}
                className={`glass-card rounded-2xl p-3.5 cursor-pointer active:scale-[0.99] transition border ${
                  item.totalDaily > 0
                    ? item.isOver
                      ? 'border-rose-300'
                      : 'border-emerald-200'
                    : 'border-indigo-100 opacity-80'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div
                      className={`w-10 h-10 rounded-xl flex flex-col items-center justify-center font-bold num-tabular ${
                        item.totalDaily > 0
                          ? item.isOver
                            ? 'bg-rose-100 text-rose-600'
                            : 'bg-emerald-100 text-emerald-700'
                          : 'bg-indigo-50 text-slate-600'
                      }`}
                    >
                      <span className="text-sm leading-none">{String(item.day).padStart(2, '0')}</span>
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <p
                          className={`text-sm font-bold ${
                            item.isRedDate ? 'text-rose-600' : 'text-slate-900'
                          }`}
                        >
                          {item.dayName}
                        </p>
                        {item.isHoliday && (
                          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-rose-50 text-rose-600 border border-rose-200">
                            {item.holiday?.type === 'cuti bersama' ? 'Cuti Bersama' : 'Tanggal Merah'}
                          </span>
                        )}
                        {!item.isHoliday && item.isWeekend && (
                          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-rose-50 text-rose-600 border border-rose-200">
                            Weekend
                          </span>
                        )}
                        {item.syncEnabled && (
                          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center gap-0.5">
                            <Link2 className="w-3 h-3" /> Tersinkron
                          </span>
                        )}
                      </div>
                      {item.holiday && (
                        <p className="text-[11px] font-medium text-rose-600 truncate">
                          {item.holiday.name}
                        </p>
                      )}
                      <p className="text-xs text-slate-600 num-tabular">
                        Sisa: {formatRupiah(item.remainingBudget, hideBalance)}
                      </p>
                    </div>
                  </div>

                  <div className="text-right">
                    <p
                      className={`text-sm font-bold num-tabular ${
                        item.totalDaily === 0
                          ? 'text-slate-600'
                          : item.isOver
                          ? 'text-rose-600'
                          : 'text-emerald-700'
                      }`}
                    >
                      {item.totalDaily > 0 ? formatRupiah(item.totalDaily, hideBalance) : 'Ketuk isi'}
                    </p>
                    {item.totalDaily > 0 && (
                      <p className="text-[11px] text-slate-600">
                        Sub Makan: {formatRupiah(item.subTotalMeal, hideBalance)}
                      </p>
                    )}
                  </div>
                </div>

                {/* Rincian 4 Slot (Pagi, Siang, Malam, Lain) jika sudah terisi */}
                {item.totalDaily > 0 && (
                  <div className="grid grid-cols-4 gap-1.5 mt-3 pt-2.5 border-t border-indigo-100 text-center">
                    <div className="bg-indigo-50/60 rounded-lg py-1 px-1">
                      <p className="text-[10px] font-semibold text-amber-700">Pagi</p>
                      <p className="text-[11px] font-semibold text-slate-900 num-tabular truncate">
                        {item.morning ? `${(item.morning / 1000).toFixed(0)}rb` : '-'}
                      </p>
                    </div>
                    <div className="bg-indigo-50/60 rounded-lg py-1 px-1">
                      <p className="text-[10px] font-semibold text-cyan-700">Siang</p>
                      <p className="text-[11px] font-semibold text-slate-900 num-tabular truncate">
                        {item.lunch ? `${(item.lunch / 1000).toFixed(0)}rb` : '-'}
                      </p>
                    </div>
                    <div className="bg-indigo-50/60 rounded-lg py-1 px-1">
                      <p className="text-[10px] font-semibold text-violet-700">Malam</p>
                      <p className="text-[11px] font-semibold text-slate-900 num-tabular truncate">
                        {item.dinner ? `${(item.dinner / 1000).toFixed(0)}rb` : '-'}
                      </p>
                    </div>
                    <div className="bg-indigo-50/60 rounded-lg py-1 px-1">
                      <p className="text-[10px] font-semibold text-pink-700">Lain</p>
                      <p className="text-[11px] font-semibold text-slate-900 num-tabular truncate">
                        {item.other ? `${(item.other / 1000).toFixed(0)}rb` : '-'}
                      </p>
                    </div>
                  </div>
                )}

                {item.note && (
                  <p className="text-xs text-slate-600 mt-2 truncate">Catatan: {item.note}</p>
                )}
              </div>
            ))
          )}
        </div>
      </section>

      {/* Modal Input Cepat Pagi / Siang / Malam / Lain-lain + Sinkronisasi */}
      {editingDate && (
        <MealDayModal
          date={editingDate}
          initialMeal={mealMap[editingDate] || null}
          dayInfo={
            editingItem
              ? {
                  dayName: editingItem.dayName,
                  isRedDate: editingItem.isRedDate,
                  holiday: editingItem.holiday,
                }
              : {}
          }
          onClose={() => setEditingDate(null)}
        />
      )}
    </div>
  );
}