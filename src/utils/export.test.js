import { describe, it, expect } from 'vitest';
import { buildPriceHistoryCsv, buildCashFlowPdf } from './export';

describe('export: CSV riwayat harga & PDF tahunan dengan ringkasan harga', () => {
  it('membangun CSV riwayat harga dengan kolom lengkap dan format rapi', () => {
    const csv = buildPriceHistoryCsv({
      items: [
        { id: 1, name: 'Beras', type: 'goods', unit: 'kg', categoryId: 3, priceTrackingMode: 'unit_price' },
        { id: 2, name: 'Listrik PLN', type: 'service', unit: 'bulan', categoryId: 4, priceTrackingMode: 'variable_bill' },
      ],
      categories: [
        { id: 3, name: 'Belanja' },
        { id: 4, name: 'Tagihan & Utilitas' },
      ],
      priceRecords: [
        {
          id: 10,
          itemId: 1,
          date: '2027-01-02',
          qty: 5,
          unit: 'kg',
          unitPrice: 14000,
          total: 70000,
          merchant: 'Pasar Pagi',
          source: 'manual',
          trackingKind: 'unit_price',
        },
        {
          id: 11,
          itemId: 2,
          date: '2027-01-03',
          qty: 1,
          unit: 'bulan',
          unitPrice: 300000,
          total: 300000,
          merchant: 'Listrik PLN',
          source: 'recurring',
          trackingKind: 'variable_bill',
        },
      ],
    });

    expect(csv).toContain('Tanggal,Nama Barang/Jasa,Jenis,Kategori,Jumlah,Satuan,Harga Satuan,Total,Toko/Penyedia,Sumber,Mode Pantauan');
    expect(csv).toContain('2027-01-02,Beras,Barang,Belanja,5,kg,14000,70000,Pasar Pagi,Manual,Harga Satuan');
    expect(csv).toContain('2027-01-03,Listrik PLN,Jasa/Tagihan,Tagihan & Utilitas,1,bulan,300000,300000,Listrik PLN,Tagihan Rutin,Tagihan Variabel');
  });

  it('menyertakan seksi Ringkasan Kenaikan Harga pada PDF tahunan', async () => {
    const blob = buildCashFlowPdf({
      title: 'Laporan Arus Kas Tahunan',
      periodLabel: 'Tahun 2027',
      generatedAt: '2 Januari 2027',
      summary: { income: 5000000, expense: 1000000, net: 4000000, savingRate: 80 },
      priceSummary: {
        year: 2027,
        prevYear: 2026,
        inflationPct: 7.1,
        itemCount: 1,
        items: [
          {
            name: 'Beras',
            unit: 'kg',
            oldPrice: 14000,
            newPrice: 15000,
            pct: 7.1,
            isVariableBill: false,
          },
        ],
      },
    });

    expect(blob.type).toBe('application/pdf');
    const text = await blob.text();
    expect(text).toContain('%PDF-1.4');
    expect(text).toContain('Ringkasan Kenaikan Harga \\(2027 vs 2026\\)');
    expect(text).toContain('Inflasi pribadi tahunan: +7,1%');
    expect(text).toContain('Naik +7,1%');
  });
});
