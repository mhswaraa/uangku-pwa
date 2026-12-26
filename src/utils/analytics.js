// Utilitas analitik: tren periode, pengingat tagihan rutin & hutang, backup.
import {
  getPeriodRange,
  getPeriodKeyForDate,
  getDaysInMonth,
  shiftMonthKey,
  getTodayStr,
} from './period';

export const WEEKDAY_NAMES = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
export const MONTH_NAMES = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];

function pad2(n) {
  return String(n).padStart(2, '0');
}

export function addDaysStr(dateStr, days) {
  const d = new Date(`${dateStr}T00:00:00`);
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

// Selisih hari: toStr - fromStr (positif = toStr di masa depan)
export function diffDays(fromStr, toStr) {
  if (!fromStr || !toStr) return 0;
  const a = new Date(`${fromStr}T00:00:00`).getTime();
  const b = new Date(`${toStr}T00:00:00`).getTime();
  return Math.round((b - a) / 86400000);
}

export function formatDaysUntil(days) {
  if (days === 0) return 'Hari ini';
  if (days === 1) return 'Besok';
  if (days === -1) return 'Terlambat 1 hari';
  if (days > 1) return `${days} hari lagi`;
  return `Terlambat ${Math.abs(days)} hari`;
}

// ==========================================
// TOTAL PERIODE & TREN
// ==========================================
export function getPeriodTotals(transactions, periodKey, startDay = 1) {
  const { start, end } = getPeriodRange(periodKey, startDay);
  let income = 0;
  let expense = 0;
  for (const tx of transactions) {
    if (!tx.date || tx.date < start || tx.date > end) continue;
    const amount = Number(tx.amount) || 0;
    if (tx.type === 'income') income += amount;
    else if (tx.type === 'expense') expense += amount;
  }
  const net = income - expense;
  const savingRate = income > 0 ? Math.round((net / income) * 100) : 0;
  return { income, expense, net, savingRate, range: { start, end } };
}

export function getYearTotals(transactions, year, startDay = 1) {
  let income = 0;
  let expense = 0;
  const yearStr = String(year);
  for (const tx of transactions) {
    if (!tx.date) continue;
    if (getPeriodKeyForDate(tx.date, startDay).slice(0, 4) !== yearStr) continue;
    const amount = Number(tx.amount) || 0;
    if (tx.type === 'income') income += amount;
    else if (tx.type === 'expense') expense += amount;
  }
  const net = income - expense;
  const savingRate = income > 0 ? Math.round((net / income) * 100) : 0;
  return { income, expense, net, savingRate };
}

export function isDateInYearPeriod(dateStr, year, startDay = 1) {
  if (!dateStr) return false;
  return getPeriodKeyForDate(dateStr, startDay).slice(0, 4) === String(year);
}

// Perubahan persentase current dibanding previous
export function percentChange(current, previous) {
  const cur = Number(current) || 0;
  const prev = Number(previous) || 0;
  if (prev === 0) {
    if (cur === 0) return { pct: 0, direction: 'flat', hasComparison: true };
    return { pct: null, direction: 'new', hasComparison: false };
  }
  const pct = Math.round(((cur - prev) / prev) * 100);
  return {
    pct,
    direction: pct > 0 ? 'up' : pct < 0 ? 'down' : 'flat',
    hasComparison: true,
  };
}

// Tren pengeluaran: naik = buruk (rose), turun = baik (emerald)
export function getExpenseTrend(currentExpense, previousExpense) {
  const info = percentChange(currentExpense, previousExpense);
  if (!info.hasComparison) {
    return {
      ...info,
      tone: 'neutral',
      text:
        currentExpense > 0
          ? 'Belum ada pembanding pengeluaran periode lalu'
          : 'Belum ada pengeluaran di periode ini',
    };
  }
  if (info.direction === 'up') {
    return { ...info, tone: 'bad', text: `Pengeluaran naik ${Math.abs(info.pct)}% dari periode lalu` };
  }
  if (info.direction === 'down') {
    return { ...info, tone: 'good', text: `Pengeluaran turun ${Math.abs(info.pct)}% dari periode lalu` };
  }
  return { ...info, tone: 'neutral', text: 'Pengeluaran sama dengan periode lalu' };
}

// Tren saving rate (selisih poin persentase)
export function getSavingRateTrend(currentRate, previousRate, hasPreviousIncome) {
  if (!hasPreviousIncome) {
    return {
      diff: null,
      tone: 'neutral',
      text: 'Belum ada pembanding saving rate periode lalu',
    };
  }
  const diff = Math.round((Number(currentRate) || 0) - (Number(previousRate) || 0));
  if (diff > 0) {
    return { diff, tone: 'good', text: `Saving rate naik ${diff}% dari periode lalu` };
  }
  if (diff < 0) {
    return { diff, tone: 'bad', text: `Saving rate turun ${Math.abs(diff)}% dari periode lalu` };
  }
  return { diff: 0, tone: 'neutral', text: 'Saving rate stabil dari periode lalu' };
}

// ==========================================
// TAGIHAN RUTIN (bulanan / mingguan / tahunan)
// ==========================================
export function normalizeRecurring(item) {
  return {
    cycle: item?.cycle || 'monthly',
    dueDay: Math.min(31, Math.max(1, Number(item?.dueDay) || 1)),
    dueMonth: Math.min(12, Math.max(1, Number(item?.dueMonth) || 1)),
    dueWeekday: Math.min(6, Math.max(0, Number(item?.dueWeekday ?? 1))),
  };
}

// Senin sebagai awal minggu
export function getWeekStartStr(dateStr) {
  const d = new Date(`${dateStr}T00:00:00`);
  const offset = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - offset);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function getRecurringPeriodKey(item, dateStr) {
  const { cycle } = normalizeRecurring(item);
  if (cycle === 'yearly') return dateStr.slice(0, 4);
  if (cycle === 'weekly') return getWeekStartStr(dateStr);
  return dateStr.slice(0, 7);
}

export function isRecurringPaid(item, dateStr) {
  const { cycle } = normalizeRecurring(item);
  const key = getRecurringPeriodKey(item, dateStr);
  if (cycle === 'monthly') {
    return item.lastPaidPeriod === key || item.lastPaidMonth === key;
  }
  return item.lastPaidPeriod === key;
}

export function getRecurringDueDate(item, dateStr) {
  const { cycle, dueDay, dueMonth, dueWeekday } = normalizeRecurring(item);
  const [y, m] = dateStr.split('-').map(Number);

  if (cycle === 'weekly') {
    const weekStart = getWeekStartStr(dateStr);
    const offset = (dueWeekday + 6) % 7; // Senin=0 ... Minggu=6
    return addDaysStr(weekStart, offset);
  }

  if (cycle === 'yearly') {
    const day = Math.min(dueDay, getDaysInMonth(y, dueMonth));
    return `${y}-${pad2(dueMonth)}-${pad2(day)}`;
  }

  const day = Math.min(dueDay, getDaysInMonth(y, m));
  return `${y}-${pad2(m)}-${pad2(day)}`;
}

export function getRecurringNextDue(item, todayStr = getTodayStr()) {
  const { cycle } = normalizeRecurring(item);
  const paid = isRecurringPaid(item, todayStr);
  let refDate = todayStr;

  if (paid) {
    if (cycle === 'weekly') {
      refDate = addDaysStr(todayStr, 7);
    } else if (cycle === 'yearly') {
      const [y, m, d] = todayStr.split('-').map(Number);
      const ny = y + 1;
      const day = Math.min(d, getDaysInMonth(ny, m));
      refDate = `${ny}-${pad2(m)}-${pad2(day)}`;
    } else {
      const nextKey = shiftMonthKey(todayStr.slice(0, 7), 1);
      const [ny, nm] = nextKey.split('-').map(Number);
      const day = Math.min(Number(todayStr.slice(8, 10)), getDaysInMonth(ny, nm));
      refDate = `${ny}-${pad2(nm)}-${pad2(day)}`;
    }
  }

  const dueDate = getRecurringDueDate(item, refDate);
  return {
    dueDate,
    daysUntil: diffDays(todayStr, dueDate),
    periodKey: getRecurringPeriodKey(item, todayStr),
    isPaid: paid,
  };
}

export function getRecurringScheduleLabel(item) {
  const { cycle, dueDay, dueMonth, dueWeekday } = normalizeRecurring(item);
  if (cycle === 'weekly') return `SETIAP ${WEEKDAY_NAMES[dueWeekday].toUpperCase()}`;
  if (cycle === 'yearly') {
    return `${MONTH_NAMES[dueMonth - 1].slice(0, 3).toUpperCase()} TGL ${dueDay}`;
  }
  return `TGL ${dueDay}`;
}

export function getRecurringReminders(recurring, todayStr = getTodayStr(), withinDays = 7) {
  const list = [];
  for (const item of recurring || []) {
    const info = getRecurringNextDue(item, todayStr);
    if (info.daysUntil > withinDays) continue;
    // Jika sudah dibayar untuk periode berjalan, hanya ingatkan bila periode berikutnya sangat dekat
    if (info.isPaid && info.daysUntil > 3) continue;
    list.push({ item, ...info });
  }
  return list.sort((a, b) => a.daysUntil - b.daysUntil);
}

// ==========================================
// PENGINGAT HUTANG / PIUTANG
// ==========================================
export function getDebtReminders(debts, todayStr = getTodayStr(), withinDays = 7) {
  const list = [];
  for (const debt of debts || []) {
    if (debt.status === 'paid' || !debt.dueDate) continue;
    const daysUntil = diffDays(todayStr, debt.dueDate);
    if (daysUntil > withinDays) continue;
    list.push({ debt, dueDate: debt.dueDate, daysUntil });
  }
  return list.sort((a, b) => a.daysUntil - b.daysUntil);
}

// ==========================================
// BACKUP REMINDER
// ==========================================
export function getBackupAgeInfo(lastBackupAt) {
  if (!lastBackupAt) {
    return { days: null, label: 'Belum pernah backup', tone: 'bad' };
  }
  const then = new Date(lastBackupAt);
  if (Number.isNaN(then.getTime())) {
    return { days: null, label: 'Belum pernah backup', tone: 'bad' };
  }
  const now = new Date();
  const startThen = new Date(then.getFullYear(), then.getMonth(), then.getDate());
  const startNow = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const days = Math.max(0, Math.round((startNow - startThen) / 86400000));
  if (days === 0) return { days, label: 'Terakhir backup: hari ini', tone: 'good' };
  return {
    days,
    label: `Terakhir backup: ${days} hari lalu`,
    tone: days >= 7 ? 'bad' : days >= 3 ? 'warn' : 'good',
  };
}
