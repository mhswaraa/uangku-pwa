// Utilitas periode keuangan dengan dukungan "Tanggal Awal Buku" / siklus gajian.
// startDay = 1 berarti bulan kalender biasa (tanggal 1 s/d akhir bulan).
// startDay = 25 berarti periode 25 bulan ini s/d 24 bulan berikutnya.
// Kunci periode (periodKey) selalu memakai bulan saat periode DIMULAI (format YYYY-MM).

function pad2(n) {
  return String(n).padStart(2, '0');
}

export function getTodayStr() {
  const now = new Date();
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
}

export function getDaysInMonth(year, monthNumber) {
  return new Date(year, monthNumber, 0).getDate();
}

export function normalizeStartDay(startDay) {
  const n = Number(startDay);
  if (!Number.isFinite(n) || n < 1) return 1;
  return Math.min(31, Math.floor(n));
}

export function monthKeyFromDate(date) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}`;
}

export function toDateStr(date) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function shiftMonthKey(monthStr, delta) {
  const [y, m] = String(monthStr).split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
}

// Tanggal mulai efektif untuk sebuah kunci periode (clamp ke akhir bulan)
function effectiveStartDate(year, monthNumber, startDay) {
  const day = Math.min(startDay, getDaysInMonth(year, monthNumber));
  return new Date(year, monthNumber - 1, day);
}

// Rentang tanggal { start, end } inklusif untuk sebuah periode
export function getPeriodRange(periodKey, startDay = 1) {
  const [y, m] = String(periodKey).split('-').map(Number);
  const day = normalizeStartDay(startDay);
  const start = effectiveStartDate(y, m, day);
  const nextMonthDate = new Date(y, m, 1);
  const nextStart = effectiveStartDate(
    nextMonthDate.getFullYear(),
    nextMonthDate.getMonth() + 1,
    day
  );
  const end = new Date(nextStart);
  end.setDate(end.getDate() - 1);
  return { start: toDateStr(start), end: toDateStr(end) };
}

// Menentukan periode (kunci YYYY-MM) yang memuat sebuah tanggal YYYY-MM-DD
export function getPeriodKeyForDate(dateStr, startDay = 1) {
  if (!dateStr) return '';
  const day = normalizeStartDay(startDay);
  if (day <= 1) return dateStr.slice(0, 7);
  const [y, m, d] = dateStr.split('-').map(Number);
  const effStart = Math.min(day, getDaysInMonth(y, m));
  if (d >= effStart) return `${y}-${pad2(m)}`;
  // Sebelum tanggal mulai -> masih masuk periode bulan sebelumnya
  return shiftMonthKey(`${y}-${pad2(m)}`, -1);
}

export function isDateInPeriod(dateStr, periodKey, startDay = 1) {
  if (!dateStr) return false;
  return getPeriodKeyForDate(dateStr, startDay) === periodKey;
}

export function getCurrentPeriodKey(startDay = 1) {
  return getPeriodKeyForDate(getTodayStr(), startDay);
}

function formatDayMonth(date, withYear = false) {
  return date.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    ...(withYear ? { year: 'numeric' } : {}),
  });
}

// Label ringkas untuk navigator periode (mis. "Desember 2026" atau "25 Des – 24 Jan 2027")
export function formatPeriodPickerLabel(periodKey, startDay = 1) {
  const day = normalizeStartDay(startDay);
  const [y, m] = String(periodKey).split('-').map(Number);
  if (day <= 1) {
    return new Date(y, m - 1, 1).toLocaleDateString('id-ID', {
      month: 'long',
      year: 'numeric',
    });
  }
  const { start, end } = getPeriodRange(periodKey, day);
  const s = new Date(`${start}T00:00:00`);
  const e = new Date(`${end}T00:00:00`);
  return `${formatDayMonth(s)} – ${formatDayMonth(e, true)}`;
}

// Label rentang lengkap untuk keterangan periode
export function formatPeriodRangeLabel(periodKey, startDay = 1) {
  const { start, end } = getPeriodRange(periodKey, startDay);
  const s = new Date(`${start}T00:00:00`);
  const e = new Date(`${end}T00:00:00`);
  return `${s.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })} – ${e.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })}`;
}
