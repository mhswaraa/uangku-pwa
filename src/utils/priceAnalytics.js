// Fungsi murni untuk normalisasi satuan, konversi, pencocokan nama/alias, dan analitik pantau harga.
import { getPeriodKeyForDate, shiftMonthKey } from './period';

export const GOODS_UNIT_OPTIONS = [
  'pcs', 'kg', 'g', 'liter', 'ml', 'bungkus', 'botol', 'sachet', 'pak', 'dus', 'ikat', 'porsi',
];

export const SERVICE_UNIT_OPTIONS = [
  'bulan', 'kali', 'minggu', 'tahun', 'hari', 'kWh', 'm3', 'paket',
];

export const ALL_UNIT_OPTIONS = [...GOODS_UNIT_OPTIONS, ...SERVICE_UNIT_OPTIONS];

const UNIT_ALIASES = {
  kg: 'kg',
  kilogram: 'kg',
  kilo: 'kg',
  g: 'g',
  gr: 'g',
  grm: 'g',
  gram: 'g',
  ons: 'ons',
  l: 'liter',
  lt: 'liter',
  ltr: 'liter',
  liter: 'liter',
  ml: 'ml',
  mililiter: 'ml',
  cc: 'ml',
  pcs: 'pcs',
  pc: 'pcs',
  buah: 'pcs',
  bh: 'pcs',
  biji: 'pcs',
  unit: 'pcs',
  bks: 'bungkus',
  bungkus: 'bungkus',
  btl: 'botol',
  botol: 'botol',
  sct: 'sachet',
  sachet: 'sachet',
  pack: 'pak',
  pak: 'pak',
  dus: 'dus',
  karton: 'dus',
  box: 'dus',
  ikat: 'ikat',
  porsi: 'porsi',
  bln: 'bulan',
  bulan: 'bulan',
  mgg: 'minggu',
  minggu: 'minggu',
  thn: 'tahun',
  tahun: 'tahun',
  hari: 'hari',
  kali: 'kali',
  x: 'kali',
  kwh: 'kWh',
  m3: 'm3',
  paket: 'paket',
};

// Grup konversi eksak (faktor terhadap satuan dasar grup)
const UNIT_CONVERSION_GROUPS = {
  g: { group: 'mass', factor: 1 },
  ons: { group: 'mass', factor: 100 },
  kg: { group: 'mass', factor: 1000 },
  ml: { group: 'volume', factor: 1 },
  liter: { group: 'volume', factor: 1000 },
};

// Singkatan umum pada struk belanja Indonesia
const ABBREV_MAP = {
  grg: 'goreng',
  myk: 'minyak',
  min: 'minyak',
  brs: 'beras',
  psr: 'pasir',
  tpg: 'tepung',
  trgu: 'terigu',
  sbn: 'sabun',
  smpo: 'shampo',
  tlr: 'telur',
  kcp: 'kecap',
  syr: 'sayur',
  aym: 'ayam',
  dgng: 'daging',
  indm: 'indomie',
  bml: 'bimoli',
  gl: 'gula',
  grm: 'garam',
  krm: 'krim',
  kntal: 'kental',
  mns: 'manis',
  ptih: 'putih',
  mrh: 'merah',
  bsr: 'besar',
  kcl: 'kecil',
  bks: 'bungkus',
  btl: 'botol',
  pch: 'pouch',
  rf: 'refill',
  rfl: 'refill',
  air: 'air',
  mnrl: 'mineral',
  kopi: 'kopi',
  teh: 'teh',
  susu: 'susu',
  roti: 'roti',
  mie: 'mie',
};

export function canonicalUnit(rawUnit) {
  const cleaned = String(rawUnit || '').trim();
  if (!cleaned) return 'pcs';
  const key = cleaned.toLowerCase().replace(/\./g, '');
  return UNIT_ALIASES[key] || cleaned;
}

export function areUnitsCompatible(unitA, unitB) {
  const a = canonicalUnit(unitA);
  const b = canonicalUnit(unitB);
  if (a.toLowerCase() === b.toLowerCase()) return true;
  const ga = UNIT_CONVERSION_GROUPS[a];
  const gb = UNIT_CONVERSION_GROUPS[b];
  return Boolean(ga && gb && ga.group === gb.group);
}

/**
 * Mengonversi jumlah dari fromUnit ke toUnit.
 * Mengembalikan null bila satuan tidak setara (mis. pcs vs kg).
 */
export function convertQty(qty, fromUnit, toUnit) {
  const num = Number(qty);
  if (!Number.isFinite(num)) return null;
  const from = canonicalUnit(fromUnit);
  const to = canonicalUnit(toUnit);
  if (from.toLowerCase() === to.toLowerCase()) return num;
  const gFrom = UNIT_CONVERSION_GROUPS[from];
  const gTo = UNIT_CONVERSION_GROUPS[to];
  if (!gFrom || !gTo || gFrom.group !== gTo.group) return null;
  return (num * gFrom.factor) / gTo.factor;
}

export function formatQtyId(qty) {
  const n = Number(qty) || 0;
  if (Number.isInteger(n)) return n.toLocaleString('id-ID');
  const rounded = Math.round(n * 100) / 100;
  return rounded.toLocaleString('id-ID', { maximumFractionDigits: 2 });
}

export function normalizeName(name) {
  return String(name || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s.,]/g, ' ')
    .replace(/(\d),(\d)/g, '$1.$2')
    .replace(/[^\w.\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Mendeteksi ukuran kemasan di dalam teks nama barang (mis. "Beras 5kg", "Minyak 2 L", "Sabun 500ml").
 * Mengembalikan null jika tidak ada pola ukuran kemasan yang jelas.
 */
export function extractPackInfo(text) {
  const s = String(text || '')
    .replace(/(\d),(\d)/g, '$1.$2');
  const re = /\b(\d+(?:\.\d+)?)\s*(kg|kilogram|kilo|g|gr|gram|ons|l|lt|ltr|liter|ml|mililiter|cc)\b/i;
  const match = s.match(re);
  if (!match) return null;

  const packSize = Number(match[1]);
  if (!Number.isFinite(packSize) || packSize <= 0) return null;
  const unit = canonicalUnit(match[2]);
  const groupInfo = UNIT_CONVERSION_GROUPS[unit];
  const baseAmount = groupInfo ? Math.round(packSize * groupInfo.factor * 1000) / 1000 : packSize;
  const baseGroup = groupInfo ? groupInfo.group : unit.toLowerCase();

  return {
    packSize,
    unit,
    baseGroup,
    baseAmount,
    signature: `${baseGroup}:${baseAmount}`,
    matchedText: match[0],
  };
}

function tokenizeForMatch(text) {
  const stripped = normalizeName(text)
    // Buang pola ukuran kemasan dari token teks agar pencocokan kata fokus ke nama produk
    .replace(/\b\d+(?:\.\d+)?\s*(kg|kilogram|kilo|g|gr|gram|ons|l|lt|ltr|liter|ml|mililiter|cc)\b/gi, ' ')
    .replace(/\b\d+(?:\.\d+)?\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!stripped) return [];
  return stripped
    .split(' ')
    .filter((w) => w.length >= 2)
    .map((w) => ABBREV_MAP[w] || w);
}

function tokenSimilarity(tokensA, tokensB) {
  if (tokensA.length === 0 || tokensB.length === 0) return 0;
  const setA = new Set(tokensA);
  const setB = new Set(tokensB);
  let overlap = 0;
  for (const a of setA) {
    if (setB.has(a)) {
      overlap += 1;
      continue;
    }
    // Cek prefiks (mis. "minyak" vs "miny", "goreng" vs "goren")
    for (const b of setB) {
      if (a.length >= 4 && b.length >= 4 && (a.startsWith(b) || b.startsWith(a))) {
        overlap += 0.8;
        break;
      }
    }
  }
  const unionSize = new Set([...setA, ...setB]).size;
  return unionSize > 0 ? overlap / unionSize : 0;
}

/**
 * Menyarankan master barang yang cocok untuk sebuah nama baris (mis. dari struk atau input).
 * Tidak menyarankan gabung otomatis jika ukuran kemasan berbeda atau ada kata pembeda kuat.
 */
export function suggestItemMatches(rawName, items = []) {
  const cleanRaw = normalizeName(rawName);
  if (!cleanRaw) return [];

  const rawPack = extractPackInfo(rawName);
  const rawTokens = tokenizeForMatch(rawName);
  const results = [];

  for (const item of items) {
    if (!item || item.archived) continue;
    const candidates = [item.name, ...(Array.isArray(item.aliases) ? item.aliases : [])].filter(Boolean);

    let bestScore = 0;
    let isExact = false;
    let packMismatch = false;

    for (const cand of candidates) {
      const cleanCand = normalizeName(cand);
      if (cleanCand === cleanRaw) {
        bestScore = 1;
        isExact = true;
        packMismatch = false;
        break;
      }

      const candPack = extractPackInfo(cand);
      const hasPackConflict = Boolean(
        rawPack &&
          candPack &&
          (rawPack.baseGroup !== candPack.baseGroup ||
            Math.abs(rawPack.baseAmount - candPack.baseAmount) > 0.01)
      );

      const candTokens = tokenizeForMatch(cand);
      const sim = tokenSimilarity(rawTokens, candTokens);

      // Cek apakah ada kata pembeda (mis. beda merek: "Bimoli" vs "Sania")
      const setR = new Set(rawTokens);
      const setC = new Set(candTokens);
      const onlyInRaw = rawTokens.filter((t) => !setC.has(t));
      const onlyInCand = candTokens.filter((t) => !setR.has(t));
      const hasDistinctBrandHint = onlyInRaw.length > 0 && onlyInCand.length > 0 && sim < 0.75;

      let adjusted = sim;
      if (hasPackConflict) adjusted = Math.min(adjusted * 0.55, 0.54);
      if (hasDistinctBrandHint) adjusted = Math.min(adjusted * 0.75, 0.59);

      if (adjusted > bestScore) {
        bestScore = adjusted;
        packMismatch = hasPackConflict || hasDistinctBrandHint;
      }
    }

    if (bestScore >= 0.4) {
      const confidence = isExact
        ? 'exact'
        : bestScore >= 0.65 && !packMismatch
        ? 'high'
        : 'medium';
      results.push({
        item,
        score: Math.round(bestScore * 100) / 100,
        confidence,
        packMismatch,
      });
    }
  }

  return results
    .sort((a, b) => b.score - a.score || String(a.item.name).localeCompare(String(b.item.name)))
    .slice(0, 5);
}

/**
 * Mengonversi satu priceRecord ke satuan target (targetUnit).
 * Mengembalikan null bila satuannya tidak kompatibel atau angkanya tidak valid.
 */
export function normalizeRecordToUnit(record, targetUnit) {
  if (!record) return null;
  const total = Number(record.total);
  const qty = Number(record.qty);
  if (!Number.isFinite(total) || total <= 0 || !Number.isFinite(qty) || qty <= 0) return null;

  const target = canonicalUnit(targetUnit || record.unit || 'pcs');
  const convertedQty = convertQty(qty, record.unit || target, target);
  if (convertedQty === null || convertedQty <= 0) return null;

  return {
    ...record,
    convertedQty,
    normalizedUnit: target,
    normalizedUnitPrice: total / convertedQty,
    total,
  };
}

/**
 * Menghitung perubahan persentase dengan pembulatan 1 angka desimal.
 * Mengembalikan null bila pembanding tidak valid (<= 0).
 */
export function calcPercentChange(currentPrice, baselinePrice) {
  const cur = Number(currentPrice);
  const base = Number(baselinePrice);
  if (!Number.isFinite(cur) || !Number.isFinite(base) || base <= 0 || cur < 0) return null;
  const raw = ((cur - base) / base) * 100;
  const rounded = Math.round(raw * 10) / 10;
  return Object.is(rounded, -0) ? 0 : rounded;
}

export function formatPercentId(pct, { withSign = true } = {}) {
  if (pct === null || pct === undefined || !Number.isFinite(Number(pct))) return '-';
  const n = Math.round(Number(pct) * 10) / 10;
  const abs = Math.abs(n).toLocaleString('id-ID', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  if (n > 0) return `${withSign ? '+' : ''}${abs}%`;
  if (n < 0) return `-${abs}%`;
  return `0,0%`;
}

/**
 * Harga satuan rata-rata tertimbang: total rupiah / total jumlah.
 */
export function calcWeightedUnitPrice(records, targetUnit) {
  let sumTotal = 0;
  let sumQty = 0;
  let usedCount = 0;
  let incompatibleCount = 0;

  for (const rec of records || []) {
    const norm = normalizeRecordToUnit(rec, targetUnit);
    if (!norm) {
      incompatibleCount += 1;
      continue;
    }
    sumTotal += norm.total;
    sumQty += norm.convertedQty;
    usedCount += 1;
  }

  return {
    unitPrice: sumQty > 0 ? sumTotal / sumQty : null,
    totalRupiah: sumTotal,
    totalQty: sumQty,
    count: usedCount,
    incompatibleCount,
  };
}

/**
 * Mengambil harga satuan terakhir yang kompatibel untuk sebuah barang/jasa
 * (digunakan untuk peringatan langsung saat input transaksi atau tagihan rutin).
 */
export function getLatestComparablePrice(item, records, { excludeTxId = null, startDay = 1 } = {}) {
  if (!item || !Array.isArray(records)) return null;
  const targetUnit = canonicalUnit(item.unit || 'pcs');
  const filtered = records
    .filter((r) => Number(r.itemId) === Number(item.id))
    .filter((r) => (excludeTxId === null ? true : Number(r.txId) !== Number(excludeTxId)))
    .sort(
      (a, b) =>
        String(b.date || '').localeCompare(String(a.date || '')) ||
        String(b.createdAt || '').localeCompare(String(a.createdAt || ''))
    );

  for (const rec of filtered) {
    const norm = normalizeRecordToUnit(rec, targetUnit);
    if (norm) {
      return {
        unitPrice: norm.normalizedUnitPrice,
        unit: targetUnit,
        date: rec.date,
        periodKey: getPeriodKeyForDate(rec.date, startDay),
        merchant: rec.merchant || '',
        trackingKind: rec.trackingKind || item.priceTrackingMode || 'unit_price',
      };
    }
  }
  return null;
}

/**
 * Mengelompokkan riwayat harga per periode bulanan (mengikuti startDay)
 * dengan rata-rata tertimbang di setiap periode.
 */
export function buildMonthlyPriceMap(records, targetUnit, startDay = 1) {
  const grouped = {};
  let incompatibleCount = 0;

  for (const rec of records || []) {
    if (!rec?.date) continue;
    const norm = normalizeRecordToUnit(rec, targetUnit);
    if (!norm) {
      incompatibleCount += 1;
      continue;
    }
    const key = getPeriodKeyForDate(rec.date, startDay);
    if (!key) continue;
    if (!grouped[key]) grouped[key] = { sumTotal: 0, sumQty: 0, count: 0 };
    grouped[key].sumTotal += norm.total;
    grouped[key].sumQty += norm.convertedQty;
    grouped[key].count += 1;
  }

  const byPeriod = {};
  for (const [key, bucket] of Object.entries(grouped)) {
    byPeriod[key] = {
      periodKey: key,
      unitPrice: bucket.sumQty > 0 ? bucket.sumTotal / bucket.sumQty : null,
      totalRupiah: bucket.sumTotal,
      totalQty: bucket.sumQty,
      count: bucket.count,
    };
  }

  const sortedPeriods = Object.keys(byPeriod).sort();
  return { byPeriod, sortedPeriods, incompatibleCount };
}

/**
 * Mengelompokkan riwayat harga per tahun (mengikuti startDay).
 */
export function buildYearlyPriceMap(records, targetUnit, startDay = 1) {
  const grouped = {};
  for (const rec of records || []) {
    if (!rec?.date) continue;
    const norm = normalizeRecordToUnit(rec, targetUnit);
    if (!norm) continue;
    const periodKey = getPeriodKeyForDate(rec.date, startDay);
    const year = periodKey.slice(0, 4);
    if (!year) continue;
    if (!grouped[year]) grouped[year] = { sumTotal: 0, sumQty: 0, count: 0 };
    grouped[year].sumTotal += norm.total;
    grouped[year].sumQty += norm.convertedQty;
    grouped[year].count += 1;
  }

  const byYear = {};
  for (const [year, bucket] of Object.entries(grouped)) {
    byYear[year] = {
      year,
      unitPrice: bucket.sumQty > 0 ? bucket.sumTotal / bucket.sumQty : null,
      totalRupiah: bucket.sumTotal,
      totalQty: bucket.sumQty,
      count: bucket.count,
    };
  }
  return { byYear, sortedYears: Object.keys(byYear).sort() };
}

/**
 * Menganalisis satu barang/jasa: harga terakhir, perbandingan MoM, YoY, sejak pertama dicatat,
 * statistik min/max/avg, perbandingan toko, dan status peringatan.
 */
export function analyzeItemPrices(
  item,
  allItemRecords,
  { referencePeriod = '', startDay = 1, thresholdPct = 10 } = {}
) {
  const targetUnit = canonicalUnit(item?.unit || 'pcs');
  const records = (allItemRecords || []).filter((r) => Number(r.itemId) === Number(item?.id));
  const { byPeriod, sortedPeriods, incompatibleCount } = buildMonthlyPriceMap(
    records,
    targetUnit,
    startDay
  );
  const { byYear, sortedYears } = buildYearlyPriceMap(records, targetUnit, startDay);

  // Periode acuan terbaru: jika referencePeriod punya data pakai itu, jika tidak pakai periode terakhir <= referencePeriod (atau paling akhir)
  let latestPeriod = null;
  if (referencePeriod && byPeriod[referencePeriod]) {
    latestPeriod = referencePeriod;
  } else if (referencePeriod) {
    const upToRef = sortedPeriods.filter((p) => p <= referencePeriod);
    latestPeriod = upToRef.length > 0 ? upToRef[upToRef.length - 1] : sortedPeriods[sortedPeriods.length - 1] || null;
  } else {
    latestPeriod = sortedPeriods[sortedPeriods.length - 1] || null;
  }

  const latestData = latestPeriod ? byPeriod[latestPeriod] : null;
  const latestUnitPrice = latestData?.unitPrice ?? null;

  // 1. Perbandingan terhadap bulan sebelumnya (atau periode data terakhir sebelumnya jika bulan sebelumnya kosong)
  let prevComparison = {
    baselinePeriod: null,
    baselinePrice: null,
    pct: null,
    isImmediatePrev: false,
    hasComparison: false,
  };
  if (latestPeriod && latestUnitPrice !== null) {
    const exactPrev = shiftMonthKey(latestPeriod, -1);
    let baselineKey = null;
    let isImmediatePrev = false;
    if (byPeriod[exactPrev]) {
      baselineKey = exactPrev;
      isImmediatePrev = true;
    } else {
      const earlier = sortedPeriods.filter((p) => p < latestPeriod);
      if (earlier.length > 0) {
        baselineKey = earlier[earlier.length - 1];
      }
    }
    if (baselineKey && byPeriod[baselineKey]?.unitPrice > 0) {
      prevComparison = {
        baselinePeriod: baselineKey,
        baselinePrice: byPeriod[baselineKey].unitPrice,
        pct: calcPercentChange(latestUnitPrice, byPeriod[baselineKey].unitPrice),
        isImmediatePrev,
        hasComparison: true,
      };
    }
  }

  // 2. Perbandingan terhadap bulan yang sama tahun lalu (YoY: mis. 2027-01 vs 2026-01)
  let yoyComparison = {
    baselinePeriod: null,
    baselinePrice: null,
    pct: null,
    hasComparison: false,
  };
  if (latestPeriod && latestUnitPrice !== null) {
    const sameMonthLastYear = shiftMonthKey(latestPeriod, -12);
    if (byPeriod[sameMonthLastYear]?.unitPrice > 0) {
      yoyComparison = {
        baselinePeriod: sameMonthLastYear,
        baselinePrice: byPeriod[sameMonthLastYear].unitPrice,
        pct: calcPercentChange(latestUnitPrice, byPeriod[sameMonthLastYear].unitPrice),
        hasComparison: true,
      };
    }
  }

  // 3. Perbandingan sejak pertama dicatat
  let sinceFirstComparison = {
    baselinePeriod: null,
    baselinePrice: null,
    pct: null,
    hasComparison: false,
  };
  if (latestPeriod && latestUnitPrice !== null && sortedPeriods.length >= 2) {
    const firstKey = sortedPeriods[0];
    if (firstKey !== latestPeriod && byPeriod[firstKey]?.unitPrice > 0) {
      sinceFirstComparison = {
        baselinePeriod: firstKey,
        baselinePrice: byPeriod[firstKey].unitPrice,
        pct: calcPercentChange(latestUnitPrice, byPeriod[firstKey].unitPrice),
        hasComparison: true,
      };
    }
  }

  // Statistik sepanjang waktu (berdasarkan catatan yang kompatibel)
  const normalizedRecords = [];
  for (const r of records) {
    const norm = normalizeRecordToUnit(r, targetUnit);
    if (norm) normalizedRecords.push(norm);
  }
  normalizedRecords.sort(
    (a, b) =>
      String(b.date || '').localeCompare(String(a.date || '')) ||
      String(b.createdAt || '').localeCompare(String(a.createdAt || ''))
  );

  let minPrice = null;
  let maxPrice = null;
  for (const r of normalizedRecords) {
    if (minPrice === null || r.normalizedUnitPrice < minPrice) minPrice = r.normalizedUnitPrice;
    if (maxPrice === null || r.normalizedUnitPrice > maxPrice) maxPrice = r.normalizedUnitPrice;
  }
  const overallWeighted = calcWeightedUnitPrice(records, targetUnit);

  // Perbandingan antar toko
  const merchantBuckets = {};
  for (const r of normalizedRecords) {
    const mName = String(r.merchant || '').trim();
    if (!mName) continue;
    const mKey = mName.toLowerCase();
    if (!merchantBuckets[mKey]) {
      merchantBuckets[mKey] = {
        merchant: mName,
        sumTotal: 0,
        sumQty: 0,
        count: 0,
        latestPrice: r.normalizedUnitPrice,
        latestDate: r.date,
      };
    }
    merchantBuckets[mKey].sumTotal += r.total;
    merchantBuckets[mKey].sumQty += r.convertedQty;
    merchantBuckets[mKey].count += 1;
  }
  const merchantStats = Object.values(merchantBuckets)
    .map((b) => ({
      merchant: b.merchant,
      avgUnitPrice: b.sumQty > 0 ? b.sumTotal / b.sumQty : 0,
      latestPrice: b.latestPrice,
      latestDate: b.latestDate,
      count: b.count,
    }))
    .sort((a, b) => a.avgUnitPrice - b.avgUnitPrice);

  const isVariableBill = item?.priceTrackingMode === 'variable_bill';
  const alertLimit = Math.max(0, Number(thresholdPct) || 10);
  const isAlert =
    prevComparison.hasComparison &&
    prevComparison.pct !== null &&
    prevComparison.pct > alertLimit;

  return {
    item,
    unit: targetUnit,
    isVariableBill,
    changeLabel: isVariableBill ? 'kenaikan tagihan' : 'kenaikan harga',
    latestPeriod,
    latestUnitPrice,
    latestDate: normalizedRecords[0]?.date || null,
    latestMerchant: normalizedRecords[0]?.merchant || '',
    prevComparison,
    yoyComparison,
    sinceFirstComparison,
    isAlert,
    stats: {
      minPrice,
      maxPrice,
      avgPrice: overallWeighted.unitPrice,
      recordCount: normalizedRecords.length,
      incompatibleCount,
    },
    byPeriod,
    sortedPeriods,
    byYear,
    sortedYears,
    merchantStats,
    records: normalizedRecords,
  };
}

/**
 * Membangun deret 12 periode bulanan (dengan null untuk periode tanpa data -> celah di grafik).
 */
export function buildMonthlyChartSeries(byPeriod, endPeriod, monthsCount = 12) {
  if (!endPeriod) return [];
  const series = [];
  for (let i = -(monthsCount - 1); i <= 0; i++) {
    const key = shiftMonthKey(endPeriod, i);
    const entry = byPeriod[key] || null;
    series.push({
      key,
      value: entry ? entry.unitPrice : null,
      count: entry ? entry.count : 0,
      totalQty: entry ? entry.totalQty : 0,
      totalRupiah: entry ? entry.totalRupiah : 0,
    });
  }
  return series;
}

/**
 * Membangun deret tahunan (dengan null untuk tahun tanpa data di antara tahun awal & akhir).
 */
export function buildYearlyChartSeries(byYear, sortedYears) {
  if (!sortedYears || sortedYears.length === 0) return [];
  const minY = Number(sortedYears[0]);
  const maxY = Number(sortedYears[sortedYears.length - 1]);
  const series = [];
  for (let y = minY; y <= maxY; y++) {
    const key = String(y);
    const entry = byYear[key] || null;
    series.push({
      key,
      value: entry ? entry.unitPrice : null,
      count: entry ? entry.count : 0,
      totalQty: entry ? entry.totalQty : 0,
      totalRupiah: entry ? entry.totalRupiah : 0,
    });
  }
  return series;
}

/**
 * Menghitung Inflasi Pribadi (Laspeyres):
 * Σ(harga sekarang × jumlah periode lama) ÷ Σ(harga lama × jumlah periode lama) − 1
 * Hanya memakai barang/jasa yang memiliki data kompatibel di KEDUA periode.
 */
export function calcPersonalInflation(
  items,
  priceRecords,
  { currentPeriod, baselinePeriod, mode = 'monthly', startDay = 1 } = {}
) {
  if (!currentPeriod || !baselinePeriod) {
    return { pct: null, itemCount: 0, basketOld: 0, basketNew: 0, contributors: [] };
  }

  const recordsByItem = {};
  for (const r of priceRecords || []) {
    const id = Number(r.itemId);
    if (!recordsByItem[id]) recordsByItem[id] = [];
    recordsByItem[id].push(r);
  }

  let basketOld = 0;
  let basketNew = 0;
  let itemCount = 0;
  const contributors = [];

  for (const item of items || []) {
    if (!item) continue;
    const itemRecs = recordsByItem[Number(item.id)] || [];
    if (itemRecs.length === 0) continue;

    const targetUnit = canonicalUnit(item.unit || 'pcs');
    let curData;
    let baseData;

    if (mode === 'yearly') {
      const { byYear } = buildYearlyPriceMap(itemRecs, targetUnit, startDay);
      curData = byYear[String(currentPeriod)] || null;
      baseData = byYear[String(baselinePeriod)] || null;
    } else {
      const { byPeriod } = buildMonthlyPriceMap(itemRecs, targetUnit, startDay);
      curData = byPeriod[currentPeriod] || null;
      baseData = byPeriod[baselinePeriod] || null;
    }

    if (!curData || !baseData) continue;
    if (!(curData.unitPrice > 0) || !(baseData.unitPrice > 0) || !(baseData.totalQty > 0)) {
      continue;
    }

    const oldCost = baseData.unitPrice * baseData.totalQty;
    const newCost = curData.unitPrice * baseData.totalQty;
    basketOld += oldCost;
    basketNew += newCost;
    itemCount += 1;

    contributors.push({
      itemId: item.id,
      name: item.name,
      unit: targetUnit,
      isVariableBill: item.priceTrackingMode === 'variable_bill',
      oldPrice: baseData.unitPrice,
      newPrice: curData.unitPrice,
      oldQty: baseData.totalQty,
      pct: calcPercentChange(curData.unitPrice, baseData.unitPrice),
      impactRupiah: newCost - oldCost,
    });
  }

  if (itemCount === 0 || basketOld <= 0) {
    return { pct: null, itemCount: 0, basketOld: 0, basketNew: 0, contributors: [] };
  }

  const rawPct = (basketNew / basketOld - 1) * 100;
  const pct = Math.round(rawPct * 10) / 10;

  contributors.sort((a, b) => (b.pct ?? -Infinity) - (a.pct ?? -Infinity));

  return {
    pct: Object.is(pct, -0) ? 0 : pct,
    itemCount,
    basketOld,
    basketNew,
    contributors,
  };
}
