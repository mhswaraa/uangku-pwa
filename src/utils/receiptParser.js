// Parser teks struk belanja Indonesia (hasil OCR offline maupun AI Vision).
// Mengubah teks mentah menjadi: merchant, tanggal, daftar barang, subtotal, diskon, pajak, total, tunai, kembali.

const DATE_KEYWORD_RE = /\b(TGL|TANGGAL|DATE|WAKTU)\b/i;

const MONTH_MAP = {
  JAN: 1, JANUARI: 1, JANUARY: 1,
  FEB: 2, FEBRUARI: 2, FEBRUARY: 2,
  MAR: 3, MARET: 3, MARCH: 3,
  APR: 4, APRIL: 4,
  MEI: 5, MAY: 5,
  JUN: 6, JUNI: 6, JUNE: 6,
  JUL: 7, JULI: 7, JULY: 7,
  AGU: 8, AGT: 8, AGS: 8, AGUSTUS: 8, AUG: 8, AUGUST: 8,
  SEP: 9, SEPT: 9, SEPTEMBER: 9,
  OKT: 10, OKTOBER: 10, OCT: 10, OCTOBER: 10,
  NOV: 11, NOM: 11, NOVEMBER: 11,
  DES: 12, DESEMBER: 12, DEC: 12, DECEMBER: 12,
};

// Baris ringkasan / non-barang — dipanjar di awal baris agar nama barang
// yang kebetulan mengandung kata "PROMO", "MEMBER", dll. tidak salah klasifikasi.
const RE_TOTAL_EXCLUDE = /^TOTAL\s*(ITEM|QTY|BARANG|PCS|DISKON|DISC|HEMAT|POTONGAN|POIN|POINT|BERAT)\b/i;
const RE_TOTAL_MAIN = /^(GRAND\s*TOTAL|TOTAL\b|JUMLAH\s*(BAYAR|TOTAL)?\b|NET\s*TOTAL|NETT?|TAGIHAN)\b/i;
const RE_SUBTOTAL = /^(SUB\s*TOTAL|SUBTOTAL|SUBTTL|DPP|JUMLAH\s*SEBELUM)\b/i;
const RE_DISCOUNT = /^(DISKON|DISCOUNT|DISC|POTONGAN(\s*HARGA|\s*MEMBER)?|VOUCHER|PROMO)\b/i;
const RE_TAX = /^(PPN|PB\s*1|PB1|PAJAK|TAX|SERVICE(\s*CHARGE)?|LAYANAN|SERVIS|BIAYA\s*LAYANAN)\b/i;
const RE_CASH = /^(TUNAI|CASH|BAYAR\s*TUNAI)\b/i;
const RE_CHANGE = /^(KEMBALI|KEMBALIAN|CHANGE|SUSUK)\b/i;

const SKIP_LINE_START_RE = new RegExp(
  [
    'TGL\\b', 'TANGGAL\\b', 'DATE\\b', 'WAKTU\\b', 'JAM\\b', 'SHIFT\\b',
    'KASIR\\b', 'CASHIER\\b', 'STRUK\\b', 'NOTA\\b', 'RECEIPT\\b', 'INVOICE\\b',
    'NO\\.?\\s*[:#]?\\s*\\d', 'TRX\\b', 'TRANSAKSI\\b', 'ORDER\\b', 'MEJA\\b', 'TABLE\\b',
    'PELANGGAN\\b', 'CUSTOMER\\b', 'ALAMAT\\b', 'JL\\.?\\b', 'JALAN\\b',
    'TELP\\b', 'TELEPON\\b', 'PHONE\\b', 'WA\\b', 'WHATSAPP\\b', 'HP\\b',
    'NPWP\\b', 'WWW\\.', 'HTTP', 'INSTAGRAM\\b', 'IG\\s*[:@]', 'TWITTER\\b',
    'TERIMA\\s*KASIH\\b', 'TERIMAKASIH\\b', 'THANK', 'SELAMAT\\b', 'DATANG\\b',
    'BARANG\\s*YANG\\b', 'TIDAK\\s*DAPAT\\b', 'DITUKAR\\b', 'LAYANAN\\s*KONSUMEN\\b',
    'CALL\\s*CENTER\\b', 'MEMBER\\b', 'POIN\\b', 'POINT\\b', 'ANDA\\s*HEMAT\\b',
    'TOTAL\\s*HEMAT\\b', 'HEMAT\\b', 'QRIS\\b', 'DEBIT\\b', 'KREDIT\\b', 'CREDIT\\b',
    'VISA\\b', 'MASTERCARD\\b', 'GOPAY\\b', 'OVO\\b', 'DANA\\b', 'SHOPEEPAY\\b',
    'LINKAJA\\b', 'KARTU\\b', 'CARD\\b', 'POS\\b', 'VERSION\\b', 'APLIKASI\\b',
    'RT\\s*\\d', 'RW\\s*\\d', 'KEC\\b', 'KEL\\b', 'KAB\\b', 'PROVINSI\\b', 'INDONESIA\\b',
    'JUMLAH\\s*(ITEM|QTY|BARANG)\\b',
    'LAYANAN\\b', 'SERVICE\\b', 'SUB\\s*TOTAL\\b', 'SUBTOTAL\\b', 'DPP\\b',
  ].join('|')
);
const SKIP_LINE_CONTAINS_RE = /\b(TERIMA\s*KASIH|TERIMAKASIH|WWW\.|NPWP|TELP|TELEPON)\b|https?:\/\/|@/i;

const NON_ITEM_WORD_RE = /\b(TOTAL|SUBTOTAL|DISKON|DISCOUNT|POTONGAN|PPN|PAJAK|TAX|TUNAI|KEMBALI|KEMBALIAN|CHANGE|QRIS|KASIR|STRUK|NOTA)\b/i;

// OCR sering tertukar antara huruf dan angka mirip (0↔O, 1↔I, 5↔S, 8↔B, 6↔G, 2↔Z)
const OCR_CONFUSABLES = { 0: 'O', 1: 'I', 2: 'Z', 5: 'S', 6: 'G', 8: 'B' };
function ocrKey(word) {
  return String(word || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .replace(/[012568]/g, (c) => OCR_CONFUSABLES[c]);
}

function editDistanceAtMostOne(a, b) {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i += 1;
      j += 1;
      continue;
    }
    edits += 1;
    if (edits > 1) return false;
    if (a.length > b.length) i += 1;
    else if (b.length > a.length) j += 1;
    else {
      i += 1;
      j += 1;
    }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}

const PAYMENT_WORDS = [
  'QRIS', 'DEBIT', 'KREDIT', 'CREDIT', 'BAYAR', 'BAYARAN', 'TRANSFER',
  'GOPAY', 'OVO', 'DANA', 'SHOPEEPAY', 'LINKAJA', 'VISA', 'MASTERCARD', 'KARTU', 'CARD',
];

// Klasifikasi cadangan untuk baris ringkasan/pembayaran yang salah baca OCR
// (mis. "T0TAL" dari "TOTAL" atau "ORIS 51.000" dari "QRIS 51.000").
function classifyOcrVariant(upper) {
  const words = upper
    .split(/\s+/)
    .map((w) => ocrKey(w))
    .filter(Boolean);
  if (words.length === 0) return null;
  const w0 = words[0];
  const w1 = words[1] || '';

  const is = (kw) =>
    w0 === kw ||
    (w0.length >= 4 && Math.abs(kw.length - w0.length) <= 1 && editDistanceAtMostOne(w0, kw));

  if (is('TOTAL')) {
    if (/^(ITEM|QTY|BARANG|PCS|DISKON|DISC|HEMAT|POTONGAN|POIN|POINT|BERAT)$/.test(w1)) return 'skip';
    return 'total';
  }
  if (is('GRANDTOTAL') || is('NETT') || is('NET') || is('TAGIHAN')) return 'total';
  if (is('JUMLAH') && /^(BAYAR|TOTAL|HARGA|TAGIHAN)$/.test(w1)) return 'total';
  if (is('SUBTOTAL') || is('SUBTTL') || is('DPP')) return 'subtotal';
  if (is('DISKON') || is('DISCOUNT') || is('DISC') || is('POTONGAN') || is('VOUCHER') || is('PROMO') || is('HEMAT')) {
    return 'discount';
  }
  if (is('PPN') || is('PAJAK') || is('TAX') || is('SERVICE') || is('LAYANAN')) return 'tax';
  if (is('TUNAI') || is('CASH')) return 'cash';
  if (is('KEMBALI') || is('KEMBALIAN') || is('CHANGE') || is('SUSUK')) return 'change';
  if (PAYMENT_WORDS.some((kw) => is(kw))) return 'skip';
  return null;
}

function round2(n) {
  return Math.round(n * 100) / 100;
}

/**
 * Mengubah string nominal (format Indonesia / internasional) menjadi angka.
 * Contoh: "Rp 12.500" -> 12500, "12,50" -> 12.5, "1.250.000,00" -> 1250000.
 */
export function parseMoney(raw) {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;

  let s = String(raw).trim();
  if (!s) return null;

  // Buang akhiran ",-" khas struk Indonesia sebelum mendeteksi tanda minus
  s = s.replace(/[,.]\s*-+\s*$/, '');

  let negative = false;
  if (/^\(.*\)$/.test(s)) {
    negative = true;
    s = s.slice(1, -1);
  }
  if (/^\s*-/.test(s)) {
    negative = true;
    s = s.replace(/^\s*-+/, '');
  }
  if (/-\s*$/.test(s)) {
    negative = true;
    s = s.replace(/-+\s*$/, '');
  }

  s = s.replace(/rp\.?/gi, '').replace(/\s+/g, '').replace(/[^0-9.,]/g, '');
  if (!s || !/\d/.test(s)) return null;

  const lastDot = s.lastIndexOf('.');
  const lastComma = s.lastIndexOf(',');

  let val;
  if (lastDot !== -1 && lastComma !== -1) {
    const decimalSep = lastDot > lastComma ? '.' : ',';
    const thousandSep = decimalSep === '.' ? ',' : '.';
    const decIdx = s.lastIndexOf(decimalSep);
    const intPart = s.slice(0, decIdx).split(thousandSep).join('');
    const decPart = s.slice(decIdx + 1);
    val = Number(`${intPart}.${decPart}`);
  } else if (lastDot !== -1 || lastComma !== -1) {
    const sep = lastDot !== -1 ? '.' : ',';
    const parts = s.split(sep);
    if (parts.length > 2) {
      // 1.250.000 -> pemisah ribuan
      val = Number(parts.join(''));
    } else {
      const [a, b] = parts;
      if (b.length === 3 && a.length >= 1) {
        val = Number(`${a}${b}`);
      } else if (b.length === 1 || b.length === 2) {
        val = Number(`${a}.${b}`);
      } else {
        val = Number(`${a}${b}`);
      }
    }
  } else {
    val = Number(s);
  }

  if (!Number.isFinite(val)) return null;
  return negative ? -val : val;
}

function formatIsoDate(y, m, d) {
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return '';
  let year = y;
  if (year < 100) year += 2000;
  if (m < 1 || m > 12) return '';
  const daysInMonth = new Date(year, m, 0).getDate();
  if (d < 1 || d > daysInMonth) return '';
  if (year < 2015 || year > 2100) return '';
  return `${year}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function parseDateFromText(text, todayStr) {
  const today = todayStr || '';
  const maxDate = today || '';
  const minDate = '2015-01-01';
  const lines = String(text || '').split('\n').map((l) => l.trim()).filter(Boolean);
  const keywordLines = [];
  const otherLines = [];
  for (const line of lines) {
    if (DATE_KEYWORD_RE.test(line)) keywordLines.push(line);
    else otherLines.push(line);
  }
  const tryLines = (arr) => {
    for (const line of arr) {
      // ISO YYYY-MM-DD
      let m = line.match(/\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b/);
      if (m) {
        const iso = formatIsoDate(Number(m[1]), Number(m[2]), Number(m[3]));
        if (iso && isValidReceiptDate(iso, minDate, maxDate)) return iso;
      }
      // dd/mm/yyyy atau dd-mm-yy
      m = line.match(/\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})\b/);
      if (m) {
        const a = Number(m[1]);
        const b = Number(m[2]);
        let day = a;
        let month = b;
        if (a > 12 && b <= 12) {
          day = a;
          month = b;
        } else if (b > 12 && a <= 12) {
          day = b;
          month = a;
        }
        const iso = formatIsoDate(Number(m[3]), month, day);
        if (iso && isValidReceiptDate(iso, minDate, maxDate)) return iso;
      }
      // 17 Jan 2026 / 17 JANUARI 2026
      m = line.match(/\b(\d{1,2})\s+([A-Za-z]{3,9})\s+(\d{2,4})\b/);
      if (m) {
        const mon = MONTH_MAP[m[2].toUpperCase()];
        if (mon) {
          const iso = formatIsoDate(Number(m[3]), mon, Number(m[1]));
          if (iso && isValidReceiptDate(iso, minDate, maxDate)) return iso;
        }
      }
      // 17-01-2026 already covered; "17/01/26" covered
    }
    return '';
  };
  return tryLines(keywordLines) || tryLines(otherLines);
}

function isValidReceiptDate(iso, minDate, maxDate) {
  if (iso < minDate) return false;
  if (!maxDate) return true;
  // Toleransi 1 hari untuk perbedaan zona waktu
  const max = new Date(`${maxDate}T00:00:00`);
  max.setDate(max.getDate() + 1);
  const limit = `${max.getFullYear()}-${String(max.getMonth() + 1).padStart(2, '0')}-${String(max.getDate()).padStart(2, '0')}`;
  return iso <= limit;
}

function extractMoneyTokens(line) {
  const cleaned = line.replace(/\bRp\.?\s*/gi, '');
  const re = /-?\d[\d.,]*(?:,-)?|\([\d.,]+\)/g;
  const out = [];
  let m;
  while ((m = re.exec(cleaned)) !== null) {
    const value = parseMoney(m[0]);
    if (value !== null) out.push({ raw: m[0], value, index: m.index });
  }
  return out;
}

function isMoneyToken(token) {
  return /^-?(?:rp\.?\s*)?\d[\d.,]*(?:,-)?$/i.test(token) || /^\([\d.,]+\)$/.test(token);
}

function isPureMoneyLine(line) {
  const cleaned = line.replace(/\bRp\.?\s*/gi, '').trim();
  if (!cleaned) return false;
  // Hanya berisi satu atau dua token nominal, opsional "=" atau ":"
  const tokens = cleaned.split(/\s+/).filter((t) => !/^[=:]$/.test(t));
  return tokens.length >= 1 && tokens.length <= 2 && tokens.every(isMoneyToken);
}

function classifyLine(line) {
  const upper = line.toUpperCase().replace(/^[\s*#•·.:=\-–—]+/, '');
  if (RE_TOTAL_EXCLUDE.test(upper)) return 'skip';
  if (RE_SUBTOTAL.test(upper)) return 'subtotal';
  if (RE_TOTAL_MAIN.test(upper)) return 'total';
  if (RE_DISCOUNT.test(upper)) return 'discount';
  if (RE_TAX.test(upper)) return 'tax';
  if (RE_CASH.test(upper)) return 'cash';
  if (RE_CHANGE.test(upper)) return 'change';
  if (SKIP_LINE_START_RE.test(upper) || SKIP_LINE_CONTAINS_RE.test(upper)) return 'skip';
  const ocrVariant = classifyOcrVariant(upper);
  if (ocrVariant) return ocrVariant;
  return 'item';
}

function cleanItemName(name) {
  return String(name || '')
    .replace(/\bRp\.?\s*/gi, ' ')
    .replace(/^[\s*#•·.:\-–—=]+/, '')
    .replace(/^\d{1,3}[.)]\s+/, '')
    .replace(/[\s:;=*#\-–—]+$/, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function isValidItemName(name) {
  if (!name) return false;
  const letters = (name.match(/[A-Za-z]/g) || []).length;
  if (letters < 2) return false;
  if (name.length > 70) return false;
  if (NON_ITEM_WORD_RE.test(name)) return false;
  if (/^(TOTAL|SUBTOTAL|DISKON|PPN|TUNAI|KEMBALI|CASH|CHANGE|QRIS|DEBIT|KREDIT)\b/i.test(name)) return false;
  // Hindari baris tanggal / nomor telepon / kode panjang
  if (/^\d{6,}$/.test(name.replace(/\s/g, ''))) return false;
  if (/\b\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b/.test(name)) return false;
  return true;
}

function makeItem(name, qty, unitPrice, price) {
  const cleanName = cleanItemName(name);
  if (!isValidItemName(cleanName)) return null;
  const q = Number(qty);
  const safeQty = Number.isFinite(q) && q > 0 ? round2(q) : 1;
  const lineTotal = Math.round(Number(price) || 0);
  if (lineTotal <= 0 || lineTotal > 1e9) return null;
  let unit = Number(unitPrice);
  if (!Number.isFinite(unit) || unit <= 0) unit = lineTotal / safeQty;
  // Bulatkan harga satuan bila hasil bagi pas; jika tidak, biarkan presisi 2 desimal
  const roundedUnit = Math.abs(unit - Math.round(unit)) < 0.01 ? Math.round(unit) : round2(unit);
  return {
    name: cleanName,
    qty: safeQty,
    unitPrice: roundedUnit,
    price: lineTotal,
  };
}

function parseQtyTimesPrice(line) {
  // Contoh: "2 x 12.500", "2x12.500 = 25.000", "0,5 x 20.000 10.000"
  const re = /(\d+(?:[.,]\d+)?)\s*[xX×*]\s*(?:Rp\.?\s*)?(\d[\d.,]*)(?:\s*[=:]?\s*(?:Rp\.?\s*)?(\d[\d.,]*))?/;
  const m = line.match(re);
  if (!m) return null;
  const qty = parseMoney(m[1]);
  const unit = parseMoney(m[2]);
  const total = m[3] ? parseMoney(m[3]) : null;
  if (qty === null || unit === null || qty <= 0 || unit <= 0) return null;
  const price = total !== null && total > 0 ? total : Math.round(qty * unit);
  const namePart = line.replace(m[0], ' ');
  return { qty, unitPrice: unit, price, namePart };
}

function parseTrailingNumbers(line) {
  const tokens = line.trim().split(/\s+/).filter(Boolean);
  const numeric = [];
  let i = tokens.length - 1;
  // Kumpulkan token nominal di ujung kanan (maks 4)
  while (i >= 0 && numeric.length < 4) {
    const t = tokens[i].replace(/^Rp\.?/i, '');
    if (!t || !isMoneyToken(t)) break;
    const val = parseMoney(t);
    if (val === null) break;
    numeric.unshift(val);
    i -= 1;
  }
  if (numeric.length === 0) return null;
  const name = tokens.slice(0, i + 1).join(' ');

  // Ada tanda negatif di angka terakhir -> bukan barang (diskon / potongan)
  if (numeric[numeric.length - 1] < 0) return null;

  const last = numeric[numeric.length - 1];
  if (last <= 0) return null;

  if (numeric.length === 1) {
    if (last < 100) return null;
    return { qty: 1, unitPrice: last, price: last, name };
  }

  if (numeric.length === 2) {
    const a = numeric[0];
    const b = numeric[1];
    if (a > 0 && a <= 200 && Number.isInteger(a) && b >= 100) {
      return { qty: a, unitPrice: b / a, price: Math.round(b), name };
    }
    if (a >= 100 && b >= 100 && b > a && b % a === 0 && b / a <= 200) {
      // kemungkinan: harga satuan lalu total baris tanpa qty
      return { qty: b / a, unitPrice: a, price: b, name };
    }
    if (b >= 100) {
      // fallback: anggap angka terakhir total baris
      return { qty: 1, unitPrice: b, price: b, name };
    }
    return null;
  }

  // 3 angka atau lebih: [qty, unitPrice, total]
  const qty = numeric[0];
  const unit = numeric[1];
  const total = numeric[numeric.length - 1];
  if (qty > 0 && qty <= 1000 && unit > 0 && total >= 100) {
    const expected = qty * unit;
    const diff = Math.abs(expected - total) / Math.max(1, total);
    if (diff <= 0.15) {
      return { qty, unitPrice: unit, price: Math.round(total), name };
    }
    // Coba qty bulat dari total/unit
    if (unit > 0 && total % unit === 0) {
      const q = total / unit;
      if (q > 0 && q <= 1000) {
        return { qty: q, unitPrice: unit, price: total, name };
      }
    }
  }
  return { qty: 1, unitPrice: last, price: last, name };
}

function cleanMerchant(lines) {
  const skipRe = /^(JL\.|JL\b|JALAN\b|TELP\b|TLP\b|WA\b|HP\b|NPWP\b|STRUK\b|NOTA\b|RECEIPT\b|INVOICE\b|BON\b|TGL\b|TANGGAL\b|DATE\b|KASIR\b|CASHIER\b|NO\.?\s*[:#]?\s*\d|TRX\b|TRANSAKSI\b|ORDER\b|MEJA\b|TABLE\b|COPY\b|REPRINT\b|PELANGGAN\b|CUSTOMER\b|ALAMAT\b|WWW\.|HTTP|IG\s*[:@]|@)/i;
  for (const raw of lines.slice(0, 10)) {
    const line = raw.trim();
    if (!line) continue;
    if (skipRe.test(line)) continue;
    if (line.length < 3) continue;
    if (/^\d/.test(line)) continue;
    if (/^[\d\s.,:/+#-]+$/.test(line)) continue;
    if (/\b(TOTAL|STRUK|NOTA|INVOICE|RECEIPT|TANGGAL|TGL|KASIR|NPWP|TELP|FAX|WWW|HTTP|JL\.|JALAN)\b/i.test(line)) continue;
    if (/\b\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b/.test(line)) continue;
    if (/\b\d{7,}\b/.test(line.replace(/\s/g, ''))) continue;
    const letters = (line.match(/[A-Za-z]/g) || []).length;
    if (letters < 3) continue;
    return titleCase(line.replace(/[|_~`"']/g, ' ').replace(/\s{2,}/g, ' ').trim()).slice(0, 60);
  }
  return '';
}

export function titleCase(str) {
  const s = String(str || '').trim();
  if (!s) return '';
  // Jika sudah mixed-case (mis. dari AI), pertahankan
  if (/[a-z]/.test(s) && /[A-Z]/.test(s.slice(1))) return s;
  return s
    .toLowerCase()
    .replace(/\b([a-z])/g, (m, c) => c.toUpperCase());
}

export function parseReceiptText(rawText, { todayStr = '' } = {}) {
  const text = String(rawText || '')
    .replace(/\r/g, '')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[—–]/g, '-');
  const rawLines = text.split('\n').map((l) => l.replace(/\s+$/, ''));
  const lines = rawLines.map((l) => l.trim()).filter(Boolean);

  const items = [];
  let merchant = cleanMerchant(lines);
  let subtotal = null;
  let discount = 0;
  let tax = 0;
  let total = null;
  let finalTotalPriority = 0;
  let cash = null;
  let change = null;
  let pendingName = '';
  let sawItem = false;

  const readValueFromLineOrNext = (line, idx) => {
    let tokens = extractMoneyTokens(line);
    if (tokens.length > 0) {
      // Jika ada angka kecil seperti "TOTAL 3 ITEM 125.000", ambil yang terbesar/terakhir
      return tokens[tokens.length - 1].value;
    }
    // Cek baris berikutnya jika hanya berisi nominal
    for (let j = idx + 1; j < Math.min(lines.length, idx + 3); j++) {
      const next = lines[j];
      if (!next) continue;
      if (isPureMoneyLine(next)) {
        tokens = extractMoneyTokens(next);
        if (tokens.length > 0) return tokens[tokens.length - 1].value;
      }
      break;
    }
    return null;
  };

  for (let idx = 0; idx < lines.length; idx++) {
    const line = lines[idx];
    const kind = classifyLine(line);

    if (kind !== 'item') {
      pendingName = '';
      if (kind === 'skip') continue;
      const value = readValueFromLineOrNext(line, idx);
      if (value === null) continue;

      if (kind === 'total') {
        const upper = line.toUpperCase().replace(/^[\s*#•·.:=\-–—]+/, '');
        const priority = /^(GRAND\s*TOTAL|TOTAL\s*(BELANJA|BAYAR|BAYARAN|PEMBELIAN|HARGA|TAGIHAN|AKHIR|KESELURUHAN|ALL)|JUMLAH\s*BAYAR|NET\s*TOTAL|NETT?|TAGIHAN)\b/.test(upper)
          ? 3
          : /^TOTAL\b/.test(upper)
          ? 2
          : 1;
        // Utamakan kandidat berprioritas; jika prioritas sama ambil yang terakhir
        if (value > 0 && (total === null || priority >= finalTotalPriority)) {
          total = value;
          finalTotalPriority = priority;
        }
      } else if (kind === 'subtotal') {
        if (value > 0) subtotal = value;
      } else if (kind === 'discount') {
        discount += Math.abs(value);
      } else if (kind === 'tax') {
        tax += Math.abs(value);
      } else if (kind === 'cash') {
        if (value >= 0) cash = value;
      } else if (kind === 'change') {
        if (value >= 0) change = value;
      }
      continue;
    }

    // Baris kandidat barang
    // 1. Pola "qty x harga [total]"
    const qtyMatch = parseQtyTimesPrice(line);
    if (qtyMatch) {
      // Nama bisa berasal dari teks sebelum pola atau baris sebelumnya
      let name = cleanItemName(qtyMatch.namePart);
      if (!isValidItemName(name)) name = pendingName;
      const item = makeItem(name, qtyMatch.qty, qtyMatch.unitPrice, qtyMatch.price);
      if (item) {
        items.push(item);
        sawItem = true;
      }
      pendingName = '';
      continue;
    }

    // 2. Baris hanya berisi nominal (harga di baris terpisah dari nama)
    if (isPureMoneyLine(line) && pendingName) {
      const parsed = parseTrailingNumbers(line);
      const item = parsed ? makeItem(pendingName, parsed.qty, parsed.unitPrice, parsed.price) : null;
      if (item) {
        items.push(item);
        sawItem = true;
      }
      pendingName = '';
      continue;
    }

    // 3. Angka di ujung kanan
    const parsed = parseTrailingNumbers(line);
    if (parsed) {
      const item = makeItem(parsed.name, parsed.qty, parsed.unitPrice, parsed.price);
      if (item) {
        items.push(item);
        sawItem = true;
        pendingName = '';
        continue;
      }
    }

    // 4. Baris tanpa harga: simpan sebagai kandidat nama untuk baris berikutnya
    if (!sawItem || pendingName === '') {
      const clean = cleanItemName(line);
      if (clean && isValidItemName(clean) && !/\b(RP|IDR)\b/i.test(line) && line.length <= 60) {
        const digitsOnly = line.replace(/[^0-9]/g, '');
        if (!(digitsOnly.length >= 6 && !/[A-Za-z]{3,}/.test(line))) {
          pendingName = clean;
        }
      }
    }
  }

  // Fallback total bila tidak eksplisit
  const itemsSum = items.reduce((sum, it) => sum + it.price, 0);
  if (subtotal === null && sawItem && itemsSum > 0) subtotal = itemsSum;
  if ((total === null || total <= 0) && (subtotal || itemsSum)) {
    const estimated = (subtotal || itemsSum) - discount + tax;
    if (estimated > 0) total = estimated;
  }

  // Merchant fallback: kadang baris pertama kosong / terlewat
  if (!merchant) merchant = cleanMerchant(rawLines);

  return {
    merchant,
    date: parseDateFromText(text, todayStr),
    items,
    subtotal: subtotal !== null ? Math.round(subtotal) : null,
    discount: Math.round(discount),
    tax: Math.round(tax),
    total: Math.round(total || 0),
    cash: cash !== null ? Math.round(cash) : null,
    change: change !== null ? Math.round(change) : null,
    category: '',
    confidence: null,
    rawText: text.trim(),
  };
}

// ==========================================
// NORMALISASI HASIL AI VISION
// ==========================================
function toNumber(value, fallback = 0) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : fallback;
  const n = parseMoney(value);
  return n === null ? fallback : n;
}

export function normalizeAiScan(data, categoryNames = []) {
  const src = data && typeof data === 'object' ? data : {};
  const rawItems = Array.isArray(src.items)
    ? src.items
    : Array.isArray(src.barang)
    ? src.barang
    : [];

  const items = [];
  for (const raw of rawItems) {
    if (!raw || typeof raw !== 'object') continue;
    const name = cleanItemName(String(raw.name ?? raw.nama ?? raw.item ?? '').trim()) || 'Barang';
    let qty = toNumber(raw.qty ?? raw.quantity ?? raw.jumlah ?? 1, 1);
    if (!(qty > 0)) qty = 1;
    qty = round2(qty);
    let price = Math.abs(Math.round(toNumber(raw.price ?? raw.total ?? raw.lineTotal ?? raw.subtotal ?? 0, 0)));
    let unitPrice = Math.abs(toNumber(raw.unitPrice ?? raw.unit_price ?? raw.hargaSatuan ?? raw.harga ?? 0, 0));
    if (!price && unitPrice > 0) price = Math.round(qty * unitPrice);
    if (!unitPrice && price > 0) unitPrice = price / qty;
    if (price <= 0 && unitPrice <= 0) continue;
    if (price > 1e9) continue;
    items.push({
      name: name.slice(0, 70),
      qty,
      unitPrice: Math.abs(unitPrice - Math.round(unitPrice)) < 0.01 ? Math.round(unitPrice) : round2(unitPrice),
      price,
    });
  }

  const itemsSum = items.reduce((sum, it) => sum + it.price, 0);
  const subtotalRaw = src.subtotal ?? src.subTotal ?? src.sub_total ?? null;
  let subtotal = subtotalRaw !== null && subtotalRaw !== undefined ? toNumber(subtotalRaw, null) : null;
  if (subtotal !== null) subtotal = Math.round(Math.abs(subtotal));
  const discount = Math.round(Math.abs(toNumber(src.discount ?? src.diskon ?? 0, 0)));
  const tax = Math.round(Math.abs(toNumber(src.tax ?? src.pajak ?? src.ppn ?? 0, 0)));
  let total = Math.round(Math.abs(toNumber(src.total ?? src.grandTotal ?? src.grand_total ?? 0, 0)));
  if (!total) {
    const est = (subtotal ?? itemsSum) - discount + tax;
    if (est > 0) total = est;
  }
  if (subtotal === null && items.length > 0) subtotal = itemsSum;

  let date = String(src.date ?? src.tanggal ?? '').trim();
  if (date) {
    const isoMatch = date.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (isoMatch) {
      date = formatIsoDate(Number(isoMatch[1]), Number(isoMatch[2]), Number(isoMatch[3]));
    } else {
      date = parseDateFromText(date, '');
    }
  }

  const cashRaw = src.cash ?? src.tunai ?? null;
  const changeRaw = src.change ?? src.kembalian ?? src.kembali ?? null;
  const confidenceRaw = toNumber(src.confidence ?? src.akurasi ?? NaN, NaN);

  const result = {
    merchant: titleCase(String(src.merchant ?? src.toko ?? src.store ?? '').trim()).slice(0, 60),
    date,
    items,
    subtotal,
    discount,
    tax,
    total,
    cash: cashRaw !== null && cashRaw !== undefined ? Math.round(Math.abs(toNumber(cashRaw, 0))) : null,
    change: changeRaw !== null && changeRaw !== undefined ? Math.round(Math.abs(toNumber(changeRaw, 0))) : null,
    rawText: '',
    confidence: Number.isFinite(confidenceRaw) ? Math.max(0, Math.min(100, Math.round(confidenceRaw))) : null,
    category: '',
  };
  result.category = matchCategory(src.category ?? src.kategori ?? '', categoryNames) || guessReceiptCategory(result, categoryNames);
  return result;
}

function matchCategory(name, categoryNames) {
  const wanted = String(name || '').trim().toLowerCase();
  if (!wanted || !Array.isArray(categoryNames)) return '';
  const exact = categoryNames.find((n) => String(n).toLowerCase() === wanted);
  if (exact) return exact;
  const partial = categoryNames.find(
    (n) => String(n).toLowerCase().includes(wanted) || wanted.includes(String(n).toLowerCase())
  );
  return partial || '';
}

// ==========================================
// TEBAK KATEGORI DARI NAMA TOKO / BARANG
// ==========================================
const MERCHANT_CATEGORY_RULES = [
  {
    category: 'Belanja',
    keywords: [
      'indomaret', 'alfamart', 'alfamidi', 'superindo', 'hypermart', 'transmart', 'lotte',
      'carrefour', 'ranch market', 'farmers market', 'hero', 'yogya', 'borma', 'hari hari',
      'tokopedia', 'shopee', 'blibli', 'lazada', 'ace hardware', 'informa', 'ikea', 'miniso',
      'toko', 'swalayan', 'supermarket', 'minimarket', 'mart', 'store', 'depo', 'bangunan',
    ],
  },
  {
    category: 'Makan & Minum',
    keywords: [
      'resto', 'restoran', 'restaurant', 'rumah makan', 'warung', 'warteg', 'cafe', 'caffe',
      'coffee', 'kopi', 'bakery', 'bread', 'donat', 'donut', 'pizza', 'ayam', 'geprek', 'mie',
      'bakso', 'soto', 'martabak', 'padang', 'kfc', 'mcd', 'mcdonald', 'hokben', 'hoka',
      'gacoan', 'starbucks', 'chatime', 'mixue', 'janji jiwa', 'kenangan', 'fore', 'teh',
      'juice', 'boba', 'es ', 'minuman', 'food', 'foodcourt', 'kitchen', 'dapur', 'saung',
      'sate', 'nasi', 'bebek', 'seafood', 'fish', 'steak', 'burger', 'dimsum', 'cimory',
    ],
  },
  {
    category: 'Kesehatan',
    keywords: [
      'apotek', 'apotik', 'kimia farma', 'k-24', 'k24', 'guardian', 'watsons', 'rumah sakit',
      'rs ', 'klinik', 'dokter', 'lab ', 'laboratorium', 'praktek', 'medika', 'farma', 'farmasi',
      'vitamin', 'herbal', 'optik',
    ],
  },
  {
    category: 'Transportasi',
    keywords: [
      'spbu', 'pertamina', 'shell', 'bp ', 'parkir', 'parking', 'tol ', 'e-toll', 'etoll',
      'kereta', 'kai ', 'bus', 'transjakarta', 'grab', 'gojek', 'maxim', 'bensin', 'pertalite',
      'pertamax', 'bengkel', 'oli', 'tiket', 'travel', 'bandara', 'terminal',
    ],
  },
  {
    category: 'Tagihan & Utilitas',
    keywords: [
      'pln', 'pdam', 'telkom', 'indihome', 'listrik', 'pulsa', 'token', 'internet', 'wifi',
      'bpjs', 'asuransi', 'first media', 'biznet', 'myrepublic',
    ],
  },
  {
    category: 'Hiburan',
    keywords: [
      'bioskop', 'cinepolis', 'xxi', 'cgv', 'cinema', 'karaoke', 'game', 'steam', 'spotify',
      'netflix', 'wisata', 'rekreasi', 'tiket masuk', 'bowling', 'billiard',
    ],
  },
];

export function guessReceiptCategory(scan, categoryNames = []) {
  const names = Array.isArray(categoryNames) ? categoryNames : [];
  const pick = (wanted) => matchCategory(wanted, names);
  const merchant = String(scan?.merchant || '').toLowerCase();
  const itemText = (scan?.items || []).map((it) => it.name || '').join(' ').toLowerCase();

  const findRule = (text) => {
    for (const rule of MERCHANT_CATEGORY_RULES) {
      for (const kw of rule.keywords) {
        if (text.includes(kw)) return rule.category;
      }
    }
    return '';
  };

  // 1. Dari nama toko dulu (lebih kontekstual)
  let found = findRule(merchant);
  // 2. Dari nama barang
  if (!found) found = findRule(itemText);
  if (found) {
    const matched = pick(found);
    if (matched) return matched;
  }
  // 3. Fallback ke kategori Belanja -> Lainnya -> kategori pertama
  return pick('Belanja') || pick('Lainnya') || names[0] || '';
}
