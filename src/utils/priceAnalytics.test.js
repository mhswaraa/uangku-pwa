import { describe, it, expect } from 'vitest';
import {
  canonicalUnit,
  areUnitsCompatible,
  convertQty,
  extractPackInfo,
  suggestItemMatches,
  calcPercentChange,
  formatPercentId,
  calcWeightedUnitPrice,
  buildMonthlyPriceMap,
  buildMonthlyChartSeries,
  buildYearlyChartSeries,
  analyzeItemPrices,
  calcPersonalInflation,
} from './priceAnalytics';

describe('priceAnalytics: satuan & konversi', () => {
  it('menormalisasi alias satuan umum Indonesia', () => {
    expect(canonicalUnit('gr')).toBe('g');
    expect(canonicalUnit('Gram')).toBe('g');
    expect(canonicalUnit('L')).toBe('liter');
    expect(canonicalUnit('ltr')).toBe('liter');
    expect(canonicalUnit('bks')).toBe('bungkus');
  });

  it('mengonversi g <-> kg dan ml <-> liter secara akurat', () => {
    expect(convertQty(500, 'g', 'kg')).toBeCloseTo(0.5, 6);
    expect(convertQty(2, 'kg', 'g')).toBeCloseTo(2000, 6);
    expect(convertQty(250, 'ml', 'liter')).toBeCloseTo(0.25, 6);
    expect(convertQty(1.5, 'liter', 'ml')).toBeCloseTo(1500, 6);
  });

  it('menolak konversi satuan yang tidak setara (pcs vs kg, botol vs liter)', () => {
    expect(areUnitsCompatible('pcs', 'kg')).toBe(false);
    expect(convertQty(2, 'pcs', 'kg')).toBeNull();
    expect(convertQty(1, 'botol', 'liter')).toBeNull();
  });

  it('mendeteksi ukuran kemasan dari nama barang', () => {
    const beras = extractPackInfo('BERAS PANDAN WANGI 5KG');
    expect(beras).toMatchObject({ packSize: 5, unit: 'kg', baseGroup: 'mass', baseAmount: 5000 });

    const minyak = extractPackInfo('MINYAK GRG 2L');
    expect(minyak).toMatchObject({ packSize: 2, unit: 'liter', baseGroup: 'volume', baseAmount: 2000 });

    const sabun = extractPackInfo('Sabun Cair 500 ml');
    expect(sabun).toMatchObject({ packSize: 500, unit: 'ml', baseGroup: 'volume', baseAmount: 500 });
  });
});

describe('priceAnalytics: rata-rata tertimbang & perubahan %', () => {
  it('menghitung harga satuan rata-rata tertimbang: 1@10.000 + 3@12.000 = 11.500', () => {
    const res = calcWeightedUnitPrice(
      [
        { qty: 1, unit: 'pcs', total: 10000 },
        { qty: 3, unit: 'pcs', total: 36000 },
      ],
      'pcs'
    );
    expect(res.unitPrice).toBe(11500);
    expect(res.totalRupiah).toBe(46000);
    expect(res.totalQty).toBe(4);
    expect(res.incompatibleCount).toBe(0);
  });

  it('menghitung konversi kemasan & satuan: beras 5 kg Rp70.000 dan 500 g Rp7.500', () => {
    const res = calcWeightedUnitPrice(
      [
        { qty: 5, unit: 'kg', total: 70000 }, // 14.000/kg
        { qty: 500, unit: 'g', total: 7500 }, // 0.5 kg @ 15.000/kg
      ],
      'kg'
    );
    expect(res.totalQty).toBeCloseTo(5.5, 6);
    expect(res.unitPrice).toBeCloseTo(77500 / 5.5, 4);
  });

  it('mengabaikan catatan bersatuan tidak kompatibel agar tidak merusak perbandingan', () => {
    const res = calcWeightedUnitPrice(
      [
        { qty: 2, unit: 'kg', total: 28000 },
        { qty: 1, unit: 'pcs', total: 50000 },
      ],
      'kg'
    );
    expect(res.unitPrice).toBe(14000);
    expect(res.count).toBe(1);
    expect(res.incompatibleCount).toBe(1);
  });

  it('menghitung Beras Rp14.000/kg (Jan) -> Rp15.000/kg (Feb) = naik 7,1%', () => {
    const pct = calcPercentChange(15000, 14000);
    expect(pct).toBe(7.1);
    expect(formatPercentId(pct)).toBe('+7,1%');
  });

  it('mengembalikan null jika harga pembanding tidak valid (0 atau null)', () => {
    expect(calcPercentChange(15000, 0)).toBeNull();
    expect(calcPercentChange(15000, null)).toBeNull();
  });
});

describe('priceAnalytics: periode, celah grafik, YoY, & startDay', () => {
  const berasItem = { id: 1, name: 'Beras', unit: 'kg', type: 'goods', priceTrackingMode: 'unit_price' };

  it('membandingkan Januari 2027 dengan Januari 2026 untuk YoY dan menampilkan celah untuk bulan kosong', () => {
    const records = [
      { id: 1, itemId: 1, date: '2026-01-10', qty: 5, unit: 'kg', total: 70000, merchant: 'Pasar' }, // 14.000/kg
      { id: 2, itemId: 1, date: '2026-02-12', qty: 5, unit: 'kg', total: 75000, merchant: 'Pasar' }, // 15.000/kg (+7.1%)
      // 2026-03 s/d 2026-12 kosong (celah!)
      { id: 3, itemId: 1, date: '2027-01-05', qty: 5, unit: 'kg', total: 77000, merchant: 'Superindo' }, // 15.400/kg
    ];

    const febAnalysis = analyzeItemPrices(berasItem, records, {
      referencePeriod: '2026-02',
      startDay: 1,
      thresholdPct: 10,
    });
    expect(febAnalysis.latestUnitPrice).toBe(15000);
    expect(febAnalysis.prevComparison.pct).toBe(7.1);
    expect(febAnalysis.prevComparison.isImmediatePrev).toBe(true);
    expect(febAnalysis.isAlert).toBe(false);

    const jan27Analysis = analyzeItemPrices(berasItem, records, {
      referencePeriod: '2027-01',
      startDay: 1,
      thresholdPct: 10,
    });
    expect(jan27Analysis.latestPeriod).toBe('2027-01');
    expect(jan27Analysis.latestUnitPrice).toBe(15400);
    // YoY: Jan 2027 (15.400) vs Jan 2026 (14.000) = +10,0%
    expect(jan27Analysis.yoyComparison.hasComparison).toBe(true);
    expect(jan27Analysis.yoyComparison.baselinePeriod).toBe('2026-01');
    expect(jan27Analysis.yoyComparison.pct).toBe(10);
    // Bulan tepat sebelumnya (2026-12) kosong -> bandingkan ke periode data terakhir (2026-02) & sebutkan periodenya
    expect(jan27Analysis.prevComparison.isImmediatePrev).toBe(false);
    expect(jan27Analysis.prevComparison.baselinePeriod).toBe('2026-02');
    expect(jan27Analysis.prevComparison.pct).toBe(2.7);

    // Grafik bulanan tidak mengisi 0 untuk bulan kosong (harus null)
    const series = buildMonthlyChartSeries(jan27Analysis.byPeriod, '2027-01', 12);
    expect(series).toHaveLength(12);
    const decPoint = series.find((p) => p.key === '2026-12');
    expect(decPoint.value).toBeNull();
    const febPoint = series.find((p) => p.key === '2026-02');
    expect(febPoint.value).toBe(15000);

    // Perbandingan toko terurut dari termurah
    expect(jan27Analysis.merchantStats[0].merchant).toBe('Pasar');
    expect(jan27Analysis.merchantStats[1].merchant).toBe('Superindo');
  });

  it('mengikuti startDay gajian (mis. tanggal 25)', () => {
    const records = [
      { id: 1, itemId: 1, date: '2026-01-26', qty: 1, unit: 'kg', total: 14000 }, // masuk periode 2026-01
      { id: 2, itemId: 1, date: '2026-02-20', qty: 1, unit: 'kg', total: 14000 }, // masih periode 2026-01
      { id: 3, itemId: 1, date: '2026-02-25', qty: 1, unit: 'kg', total: 15000 }, // masuk periode 2026-02
    ];
    const { byPeriod } = buildMonthlyPriceMap(records, 'kg', 25);
    expect(byPeriod['2026-01'].totalQty).toBe(2);
    expect(byPeriod['2026-01'].unitPrice).toBe(14000);
    expect(byPeriod['2026-02'].totalQty).toBe(1);
    expect(byPeriod['2026-02'].unitPrice).toBe(15000);
  });

  it('menandai variable_bill dengan label "kenaikan tagihan" dan memicu peringatan bila > batas', () => {
    const listrik = {
      id: 2,
      name: 'Listrik PLN',
      unit: 'bulan',
      type: 'service',
      priceTrackingMode: 'variable_bill',
    };
    const records = [
      { id: 1, itemId: 2, date: '2026-01-05', qty: 1, unit: 'bulan', total: 300000 },
      { id: 2, itemId: 2, date: '2026-02-05', qty: 1, unit: 'bulan', total: 360000 }, // +20%
    ];
    const res = analyzeItemPrices(listrik, records, {
      referencePeriod: '2026-02',
      thresholdPct: 10,
    });
    expect(res.isVariableBill).toBe(true);
    expect(res.changeLabel).toBe('kenaikan tagihan');
    expect(res.prevComparison.pct).toBe(20);
    expect(res.isAlert).toBe(true);
  });

  it('membangun seri tahunan dengan celah null untuk tahun kosong di tengah', () => {
    const series = buildYearlyChartSeries(
      {
        2024: { unitPrice: 12000, count: 1, totalQty: 1, totalRupiah: 12000 },
        2026: { unitPrice: 15000, count: 1, totalQty: 1, totalRupiah: 15000 },
      },
      ['2024', '2026']
    );
    expect(series.map((s) => [s.key, s.value])).toEqual([
      ['2024', 12000],
      ['2025', null],
      ['2026', 15000],
    ]);
  });
});

describe('priceAnalytics: inflasi pribadi (Laspeyres)', () => {
  it('menghitung Σ(P_now * Q_old) / Σ(P_old * Q_old) - 1 dan hanya memakai barang di kedua periode', () => {
    const items = [
      { id: 1, name: 'Beras', unit: 'kg' },
      { id: 2, name: 'Minyak', unit: 'liter' },
      { id: 3, name: 'Gula (hanya Feb)', unit: 'kg' },
    ];
    const records = [
      // Jan: Beras 5 kg @14.000 (70.000), Minyak 2 L @18.000 (36.000) -> basketOld = 106.000
      { id: 1, itemId: 1, date: '2026-01-10', qty: 5, unit: 'kg', total: 70000 },
      { id: 2, itemId: 2, date: '2026-01-10', qty: 2, unit: 'liter', total: 36000 },
      // Feb: Beras 10 kg @15.000, Minyak 1 L @20.000, Gula 1 kg @17.000 (harus dikecualikan)
      // basketNew = (15.000 * 5) + (20.000 * 2) = 75.000 + 40.000 = 115.000
      // inflasi = (115.000 / 106.000 - 1) * 100 = 8.4905... -> 8.5%
      { id: 3, itemId: 1, date: '2026-02-10', qty: 10, unit: 'kg', total: 150000 },
      { id: 4, itemId: 2, date: '2026-02-10', qty: 1, unit: 'liter', total: 20000 },
      { id: 5, itemId: 3, date: '2026-02-10', qty: 1, unit: 'kg', total: 17000 },
    ];

    const res = calcPersonalInflation(items, records, {
      currentPeriod: '2026-02',
      baselinePeriod: '2026-01',
      mode: 'monthly',
      startDay: 1,
    });
    expect(res.itemCount).toBe(2);
    expect(res.basketOld).toBe(106000);
    expect(res.basketNew).toBe(115000);
    expect(res.pct).toBe(8.5);
  });
});

describe('priceAnalytics: saran kecocokan nama & proteksi alias', () => {
  const items = [
    { id: 1, name: 'Minyak Goreng 2 L', aliases: [], archived: false },
    { id: 2, name: 'Minyak Bimoli 2 L', aliases: [], archived: false },
  ];

  it('menyarankan kecocokan kuat untuk "MINYAK GRG 2L" -> "Minyak Goreng 2 L"', () => {
    const matches = suggestItemMatches('MINYAK GRG 2L', items);
    expect(matches.length).toBeGreaterThan(0);
    expect(matches[0].item.id).toBe(1);
    expect(matches[0].confidence).toBe('high');
    expect(matches[0].packMismatch).toBe(false);
  });

  it('menandai ketidakcocokan ukuran jika "MINYAK GRG 1L" dibandingkan dengan "Minyak Goreng 2 L"', () => {
    const matches = suggestItemMatches('MINYAK GRG 1L', items);
    const match2L = matches.find((m) => m.item.id === 1);
    expect(match2L).toBeDefined();
    expect(match2L.packMismatch).toBe(true);
    expect(match2L.confidence).toBe('medium');
  });

  it('tidak menganggap beda merek sebagai kecocokan kuat ("Minyak Sania 2 L" vs "Minyak Bimoli 2 L")', () => {
    const matches = suggestItemMatches('Minyak Sania 2 L', [items[1]]);
    if (matches.length > 0) {
      expect(matches[0].packMismatch).toBe(true);
      expect(matches[0].confidence).not.toBe('high');
      expect(matches[0].confidence).not.toBe('exact');
    }
  });
});
