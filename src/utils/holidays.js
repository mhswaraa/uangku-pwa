// Hari libur nasional & cuti bersama Indonesia (SKB 3 Menteri).
// Data ini dipakai untuk menandai "tanggal merah" di kalender pengeluaran makan.
const NATIONAL_HOLIDAYS = {
  // 2025
  '2025-01-01': 'Tahun Baru 2025',
  '2025-01-27': 'Isra Mikraj Nabi Muhammad SAW',
  '2025-01-29': 'Tahun Baru Imlek 2576',
  '2025-03-29': 'Hari Suci Nyepi',
  '2025-03-31': 'Idul Fitri 1446 H',
  '2025-04-01': 'Idul Fitri 1446 H',
  '2025-04-18': 'Wafat Yesus Kristus',
  '2025-04-20': 'Kebangkitan Yesus Kristus (Paskah)',
  '2025-05-01': 'Hari Buruh Internasional',
  '2025-05-12': 'Hari Raya Waisak',
  '2025-05-29': 'Kenaikan Yesus Kristus',
  '2025-06-01': 'Hari Lahir Pancasila',
  '2025-06-06': 'Idul Adha 1446 H',
  '2025-06-27': 'Tahun Baru Islam 1447 H',
  '2025-08-17': 'Proklamasi Kemerdekaan RI',
  '2025-09-05': 'Maulid Nabi Muhammad SAW',
  '2025-12-25': 'Kelahiran Yesus Kristus (Natal)',

  // 2026
  '2026-01-01': 'Tahun Baru 2026',
  '2026-01-16': 'Isra Mikraj Nabi Muhammad SAW',
  '2026-02-17': 'Tahun Baru Imlek 2577',
  '2026-03-19': 'Hari Suci Nyepi',
  '2026-03-21': 'Idul Fitri 1447 H',
  '2026-03-22': 'Idul Fitri 1447 H',
  '2026-04-03': 'Wafat Yesus Kristus',
  '2026-04-05': 'Kebangkitan Yesus Kristus (Paskah)',
  '2026-05-01': 'Hari Buruh Internasional',
  '2026-05-14': 'Kenaikan Yesus Kristus',
  '2026-05-27': 'Idul Adha 1447 H',
  '2026-05-31': 'Hari Raya Waisak 2570 BE',
  '2026-06-01': 'Hari Lahir Pancasila',
  '2026-06-16': 'Tahun Baru Islam 1448 H',
  '2026-08-17': 'Proklamasi Kemerdekaan RI',
  '2026-08-25': 'Maulid Nabi Muhammad SAW',
  '2026-12-25': 'Kelahiran Yesus Kristus (Natal)',

  // 2027
  '2027-01-01': 'Tahun Baru 2027',
  '2027-01-05': 'Isra Mikraj Nabi Muhammad SAW',
  '2027-02-06': 'Tahun Baru Imlek 2578',
  '2027-03-08': 'Hari Suci Nyepi',
  '2027-03-10': 'Idul Fitri 1448 H',
  '2027-03-11': 'Idul Fitri 1448 H',
  '2027-03-26': 'Wafat Yesus Kristus',
  '2027-03-28': 'Kebangkitan Yesus Kristus (Paskah)',
  '2027-05-01': 'Hari Buruh Internasional',
  '2027-05-06': 'Kenaikan Yesus Kristus',
  '2027-05-17': 'Idul Adha 1448 H',
  '2027-05-20': 'Hari Raya Waisak 2571 BE',
  '2027-06-01': 'Hari Lahir Pancasila',
  '2027-06-06': 'Tahun Baru Islam 1449 H',
  '2027-08-15': 'Maulid Nabi Muhammad SAW',
  '2027-08-17': 'Proklamasi Kemerdekaan RI',
  '2027-12-25': 'Kelahiran Yesus Kristus (Natal)',
  '2027-12-26': 'Isra Mikraj Nabi Muhammad SAW',
};

const COLLECTIVE_LEAVE = {
  // 2025
  '2025-01-28': 'Cuti Bersama Tahun Baru Imlek',
  '2025-03-28': 'Cuti Bersama Hari Suci Nyepi',
  '2025-04-02': 'Cuti Bersama Idul Fitri',
  '2025-04-03': 'Cuti Bersama Idul Fitri',
  '2025-04-04': 'Cuti Bersama Idul Fitri',
  '2025-04-07': 'Cuti Bersama Idul Fitri',
  '2025-05-13': 'Cuti Bersama Hari Raya Waisak',
  '2025-05-30': 'Cuti Bersama Kenaikan Yesus Kristus',
  '2025-06-09': 'Cuti Bersama Idul Adha',
  '2025-08-18': 'Cuti Bersama Kemerdekaan RI',
  '2025-12-26': 'Cuti Bersama Natal',

  // 2026
  '2026-02-16': 'Cuti Bersama Tahun Baru Imlek',
  '2026-03-18': 'Cuti Bersama Hari Suci Nyepi',
  '2026-03-20': 'Cuti Bersama Idul Fitri',
  '2026-03-23': 'Cuti Bersama Idul Fitri',
  '2026-03-24': 'Cuti Bersama Idul Fitri',
  '2026-05-15': 'Cuti Bersama Kenaikan Yesus Kristus',
  '2026-05-28': 'Cuti Bersama Idul Adha',
  '2026-12-24': 'Cuti Bersama Natal',

  // 2027
  '2027-02-05': 'Cuti Bersama Tahun Baru Imlek',
  '2027-03-09': 'Cuti Bersama Idul Fitri',
  '2027-03-12': 'Cuti Bersama Idul Fitri',
  '2027-03-15': 'Cuti Bersama Idul Fitri',
  '2027-03-25': 'Cuti Bersama Wafat Yesus Kristus',
  '2027-05-18': 'Cuti Bersama Idul Adha',
  '2027-05-19': 'Cuti Bersama Hari Raya Waisak',
  '2027-12-24': 'Cuti Bersama Natal',
};

export function getHolidayInfo(dateStr) {
  if (NATIONAL_HOLIDAYS[dateStr]) {
    return { name: NATIONAL_HOLIDAYS[dateStr], type: 'nasional' };
  }
  if (COLLECTIVE_LEAVE[dateStr]) {
    return { name: COLLECTIVE_LEAVE[dateStr], type: 'cuti bersama' };
  }
  return null;
}

export function isWeekendDate(dateStr) {
  const day = new Date(`${dateStr}T00:00:00`).getDay();
  return day === 0 || day === 6;
}

export function isRedDate(dateStr) {
  return isWeekendDate(dateStr) || Boolean(getHolidayInfo(dateStr));
}
