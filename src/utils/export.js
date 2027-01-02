// Export laporan: CSV (transaksi & rekap makan) dan PDF ringkasan arus kas.
// PDF dibuat manual tanpa dependensi eksternal (font standar Helvetica).
import { formatRupiah } from './format';

// ==========================================
// DOWNLOAD & CSV
// ==========================================
export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  // Jangan revoke langsung; sebagian browser mobile membatalkan unduhan jika URL dicabut terlalu cepat
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function csvCell(value) {
  const s = String(value ?? '');
  if (/[",\r\n;]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function toCsv(rows) {
  return '\uFEFF' + rows.map((row) => row.map(csvCell).join(',')).join('\r\n');
}

const TX_TYPE_LABEL = {
  income: 'Pemasukan',
  expense: 'Pengeluaran',
  transfer: 'Transfer',
};

export function buildTransactionsCsv({ transactions, wallets, categories }) {
  const walletMap = Object.fromEntries((wallets || []).map((w) => [w.id, w]));
  const categoryMap = Object.fromEntries((categories || []).map((c) => [c.id, c]));
  const rows = [
    ['Tanggal', 'Jenis', 'Kategori', 'Dompet', 'Dompet Tujuan', 'Nominal', 'Catatan', 'Sumber'],
  ];
  const sorted = [...(transactions || [])].sort((a, b) =>
    String(a.date || '').localeCompare(String(b.date || ''))
  );
  for (const tx of sorted) {
    const cat = categoryMap[tx.categoryId];
    rows.push([
      tx.date || '',
      TX_TYPE_LABEL[tx.type] || tx.type || '',
      tx.type === 'transfer' ? '-' : cat?.name || '-',
      walletMap[tx.walletId]?.name || '-',
      tx.type === 'transfer' ? walletMap[tx.toWalletId]?.name || '-' : '-',
      Number(tx.amount) || 0,
      tx.note || '',
      tx.systemTag ? `Sistem: ${tx.systemTag}` : 'Manual',
    ]);
  }
  return toCsv(rows);
}

export function buildMealsCsv({ meals, monthLabel = '' }) {
  const rows = [
    ['Tanggal', 'Hari', 'Makan Pagi', 'Makan Siang', 'Makan Malam', 'Lain-lain', 'Total', 'Catatan', 'Sinkron ke Transaksi'],
  ];
  const sorted = [...(meals || [])].sort((a, b) =>
    String(a.date || '').localeCompare(String(b.date || ''))
  );
  for (const m of sorted) {
    const morning = Number(m.morning) || 0;
    const lunch = Number(m.lunch) || 0;
    const dinner = Number(m.dinner) || 0;
    const other = Number(m.other) || 0;
    const total = morning + lunch + dinner + other;
    if (total <= 0 && !m.note) continue;
    const d = new Date(`${m.date}T00:00:00`);
    const dayName = Number.isNaN(d.getTime())
      ? ''
      : d.toLocaleDateString('id-ID', { weekday: 'long' });
    rows.push([
      m.date || '',
      dayName,
      morning,
      lunch,
      dinner,
      other,
      total,
      m.note || '',
      m.syncEnabled ? 'Ya' : 'Tidak',
    ]);
  }
  if (rows.length === 1) {
    rows.push([`Tidak ada catatan makan untuk ${monthLabel || 'periode ini'}`, '', '', '', '', '', '', '', '']);
  }
  return toCsv(rows);
}

const PRICE_SOURCE_LABEL = {
  manual: 'Manual',
  scan: 'Scan Struk',
  recurring: 'Tagihan Rutin',
};

export function buildPriceHistoryCsv({ priceRecords, items, categories, periodLabel = '' }) {
  const itemMap = Object.fromEntries((items || []).map((it) => [Number(it.id), it]));
  const categoryMap = Object.fromEntries((categories || []).map((c) => [Number(c.id), c]));
  const rows = [
    [
      'Tanggal',
      'Nama Barang/Jasa',
      'Jenis',
      'Kategori',
      'Jumlah',
      'Satuan',
      'Harga Satuan',
      'Total',
      'Toko/Penyedia',
      'Sumber',
      'Mode Pantauan',
    ],
  ];

  const sorted = [...(priceRecords || [])].sort(
    (a, b) =>
      String(a.date || '').localeCompare(String(b.date || '')) ||
      String(a.createdAt || '').localeCompare(String(b.createdAt || ''))
  );

  for (const r of sorted) {
    const item = itemMap[Number(r.itemId)];
    const cat = item?.categoryId ? categoryMap[Number(item.categoryId)] : null;
    const isVar =
      r.trackingKind === 'variable_bill' || item?.priceTrackingMode === 'variable_bill';
    rows.push([
      r.date || '',
      item?.name || r.rawLineName || 'Barang',
      item?.type === 'service' ? 'Jasa/Tagihan' : 'Barang',
      cat?.name || '-',
      Number(r.qty) || 0,
      r.unit || item?.unit || 'pcs',
      Math.round((Number(r.unitPrice) || 0) * 100) / 100,
      Math.round(Number(r.total) || 0),
      r.merchant || '-',
      PRICE_SOURCE_LABEL[r.source] || r.source || 'Manual',
      isVar ? 'Tagihan Variabel' : 'Harga Satuan',
    ]);
  }

  if (rows.length === 1) {
    rows.push([
      `Tidak ada riwayat harga untuk ${periodLabel || 'periode ini'}`,
      '', '', '', '', '', '', '', '', '', '',
    ]);
  }
  return toCsv(rows);
}

// ==========================================
// MINI PDF BUILDER
// ==========================================
const A4_W = 595;
const A4_H = 842;

function pdfSafeText(value) {
  return String(value ?? '')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[\u2022]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u00A0/g, ' ')
    .replace(/[^\x20-\x7E]/g, '');
}

function pdfEscape(value) {
  return pdfSafeText(value).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

class PdfDoc {
  constructor() {
    this.pages = [];
  }

  addPage() {
    this.pages.push([]);
    return this.pages.length - 1;
  }

  measure(text, size, bold = false) {
    return pdfSafeText(text).length * size * (bold ? 0.54 : 0.5);
  }

  text(page, x, y, text, opts = {}) {
    const { size = 10, bold = false, color = [0.12, 0.11, 0.23], align = 'left' } = opts;
    let tx = x;
    if (align === 'right') tx = x - this.measure(text, size, bold);
    else if (align === 'center') tx = x - this.measure(text, size, bold) / 2;
    this.pages[page].push(
      `BT /${bold ? 'F2' : 'F1'} ${size} Tf ${color[0]} ${color[1]} ${color[2]} rg 1 0 0 1 ${tx.toFixed(
        2
      )} ${y.toFixed(2)} Tm (${pdfEscape(text)}) Tj ET`
    );
  }

  rect(page, x, y, w, h, color) {
    this.pages[page].push(
      `q ${color[0]} ${color[1]} ${color[2]} rg ${x.toFixed(2)} ${y.toFixed(2)} ${w.toFixed(
        2
      )} ${h.toFixed(2)} re f Q`
    );
  }

  line(page, x1, y1, x2, y2, color = [0.88, 0.87, 0.95], width = 0.7) {
    this.pages[page].push(
      `q ${color[0]} ${color[1]} ${color[2]} RG ${width} w ${x1.toFixed(2)} ${y1.toFixed(
        2
      )} m ${x2.toFixed(2)} ${y2.toFixed(2)} l S Q`
    );
  }

  toBlob() {
    const n = this.pages.length;
    const pageIds = [];
    for (let i = 0; i < n; i++) pageIds.push(5 + i * 2);

    const objects = [];
    objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
    objects[2] = `<< /Type /Pages /Kids [${pageIds
      .map((id) => `${id} 0 R`)
      .join(' ')}] /Count ${n} >>`;
    objects[3] =
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
    objects[4] =
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';

    for (let i = 0; i < n; i++) {
      const content = this.pages[i].join('\n');
      const pageId = 5 + i * 2;
      const contentId = pageId + 1;
      objects[pageId] =
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${A4_W} ${A4_H}] ` +
        `/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentId} 0 R >>`;
      objects[contentId] = `<< /Length ${content.length} >>\nstream\n${content}\nendstream`;
    }

    const total = 4 + n * 2;
    let pdf = '%PDF-1.4\n';
    const offsets = [0];
    for (let i = 1; i <= total; i++) {
      offsets[i] = pdf.length;
      pdf += `${i} 0 obj\n${objects[i]}\nendobj\n`;
    }
    const xrefPos = pdf.length;
    pdf += `xref\n0 ${total + 1}\n0000000000 65535 f \n`;
    for (let i = 1; i <= total; i++) {
      pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
    }
    pdf += `trailer\n<< /Size ${total + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF`;
    return new Blob([pdf], { type: 'application/pdf' });
  }
}

const COLOR = {
  ink: [0.12, 0.11, 0.23],
  muted: [0.39, 0.4, 0.55],
  violet: [0.36, 0.24, 0.96],
  emerald: [0.02, 0.47, 0.34],
  rose: [0.88, 0.12, 0.28],
  white: [1, 1, 1],
  soft: [0.96, 0.95, 1],
  softAlt: [0.985, 0.98, 1],
  border: [0.88, 0.87, 0.95],
};

/**
 * Membuat PDF ringkasan arus kas bulanan / tahunan.
 */
export function buildCashFlowPdf({
  title = 'Laporan Arus Kas',
  periodLabel = '',
  generatedAt = '',
  summary = { income: 0, expense: 0, net: 0, savingRate: 0 },
  monthlyRows = [],
  categoryRows = [],
  budgetRows = [],
  topExpenses = [],
  priceSummary = null,
}) {
  const doc = new PdfDoc();
  let page = doc.addPage();
  let y = A4_H - 56;
  const marginX = 48;
  const contentW = A4_W - marginX * 2;
  const bottomLimit = 58;

  const ensureSpace = (needed) => {
    if (y - needed < bottomLimit) {
      page = doc.addPage();
      y = A4_H - 56;
    }
  };

  // Header band
  doc.rect(page, 0, A4_H - 96, A4_W, 96, [0.36, 0.24, 0.96]);
  doc.rect(page, 0, A4_H - 100, A4_W, 4, [0.25, 0.39, 0.91]);
  doc.text(page, marginX, A4_H - 46, 'UangKu', { size: 20, bold: true, color: COLOR.white });
  doc.text(page, marginX, A4_H - 66, title, { size: 11, color: [0.92, 0.9, 1] });
  doc.text(page, A4_W - marginX, A4_H - 46, periodLabel, {
    size: 11,
    bold: true,
    color: COLOR.white,
    align: 'right',
  });
  if (generatedAt) {
    doc.text(page, A4_W - marginX, A4_H - 66, `Dibuat: ${generatedAt}`, {
      size: 8.5,
      color: [0.92, 0.9, 1],
      align: 'right',
    });
  }
  y = A4_H - 126;

  // Summary cards
  const cards = [
    { label: 'Total Pemasukan', value: formatRupiah(summary.income), color: COLOR.emerald },
    { label: 'Total Pengeluaran', value: formatRupiah(summary.expense), color: COLOR.rose },
    {
      label: 'Selisih (Net)',
      value: formatRupiah(summary.net),
      color: summary.net >= 0 ? COLOR.violet : COLOR.rose,
    },
    { label: 'Saving Rate', value: `${summary.savingRate ?? 0}%`, color: COLOR.violet },
  ];
  const gap = 10;
  const cardW = (contentW - gap * 3) / 4;
  const cardH = 56;
  cards.forEach((card, idx) => {
    const x = marginX + idx * (cardW + gap);
    doc.rect(page, x, y - cardH, cardW, cardH, COLOR.soft);
    doc.rect(page, x, y - cardH, 3, cardH, card.color);
    doc.text(page, x + 10, y - 18, card.label, { size: 7.5, color: COLOR.muted });
    doc.text(page, x + 10, y - 38, card.value, { size: 10.5, bold: true, color: COLOR.ink });
  });
  y -= cardH + 26;

  // Section title helper
  const sectionTitle = (text) => {
    ensureSpace(34);
    doc.text(page, marginX, y, text, { size: 12, bold: true, color: COLOR.ink });
    y -= 8;
    doc.line(page, marginX, y, marginX + contentW, y, COLOR.border, 0.8);
    y -= 16;
  };

  // Table helper
  const drawTable = (columns, rows, { totalRow = false } = {}) => {
    const headerH = 22;
    const rowH = 19;
    const drawHeader = () => {
      doc.rect(page, marginX, y - headerH, contentW, headerH, COLOR.soft);
      let x = marginX;
      columns.forEach((col) => {
        const tx =
          col.align === 'right' ? x + col.width - 6 : col.align === 'center' ? x + col.width / 2 : x + 6;
        doc.text(page, tx, y - 14.5, col.label, {
          size: 8,
          bold: true,
          color: COLOR.muted,
          align: col.align || 'left',
        });
        x += col.width;
      });
      y -= headerH;
    };

    ensureSpace(headerH + rowH + 4);
    drawHeader();

    rows.forEach((row, rowIdx) => {
      if (y - rowH < bottomLimit) {
        page = doc.addPage();
        y = A4_H - 56;
        drawHeader();
      }
      const isTotal = totalRow && rowIdx === rows.length - 1;
      if (isTotal) {
        doc.rect(page, marginX, y - rowH, contentW, rowH, COLOR.soft);
      } else if (rowIdx % 2 === 1) {
        doc.rect(page, marginX, y - rowH, contentW, rowH, COLOR.softAlt);
      }
      let x = marginX;
      columns.forEach((col, colIdx) => {
        const raw = row[colIdx];
        const value = raw && typeof raw === 'object' ? raw.text : raw;
        const color = raw && typeof raw === 'object' && raw.color ? raw.color : COLOR.ink;
        const tx =
          col.align === 'right' ? x + col.width - 6 : col.align === 'center' ? x + col.width / 2 : x + 6;
        doc.text(page, tx, y - 13, value, {
          size: 8.5,
          bold: isTotal || Boolean(col.bold),
          color,
          align: col.align || 'left',
        });
        x += col.width;
      });
      y -= rowH;
    });
    y -= 14;
  };

  // Rincian per bulan (laporan tahunan)
  if (monthlyRows.length > 0) {
    sectionTitle('Rincian Arus Kas per Bulan');
    const colW = contentW / 5;
    drawTable(
      [
        { label: 'Bulan', width: colW * 1.2 },
        { label: 'Pemasukan', width: colW * 0.95, align: 'right' },
        { label: 'Pengeluaran', width: colW * 0.95, align: 'right' },
        { label: 'Selisih', width: colW * 0.95, align: 'right' },
        { label: 'Saving Rate', width: colW * 0.95, align: 'right' },
      ],
      monthlyRows.map((m) => [
        m.label,
        { text: formatRupiah(m.income), color: COLOR.emerald },
        { text: formatRupiah(m.expense), color: COLOR.rose },
        { text: formatRupiah(m.net), color: m.net >= 0 ? COLOR.violet : COLOR.rose },
        `${m.savingRate ?? 0}%`,
      ])
    );
  }

  // Rincian kategori
  if (categoryRows.length > 0) {
    sectionTitle('Rincian Pengeluaran per Kategori');
    const colW = contentW / 3;
    drawTable(
      [
        { label: 'Kategori', width: colW * 1.4 },
        { label: 'Total', width: colW * 0.9, align: 'right' },
        { label: 'Porsi', width: colW * 0.7, align: 'right' },
      ],
      categoryRows.map((c) => [
        c.name,
        { text: formatRupiah(c.amount), color: COLOR.rose },
        `${c.pct}%`,
      ])
    );
  }

  // Anggaran vs realisasi
  if (budgetRows.length > 0) {
    sectionTitle('Anggaran vs Realisasi');
    const colW = contentW / 4;
    drawTable(
      [
        { label: 'Kategori', width: colW * 1.3 },
        { label: 'Anggaran', width: colW * 0.9, align: 'right' },
        { label: 'Terpakai', width: colW * 0.9, align: 'right' },
        { label: 'Status', width: colW * 0.9, align: 'right' },
      ],
      budgetRows.map((b) => [
        b.name,
        formatRupiah(b.budget),
        { text: formatRupiah(b.spent), color: b.over ? COLOR.rose : COLOR.ink },
        {
          text: b.over ? `Lebih ${formatRupiah(b.spent - b.budget)}` : `Sisa ${formatRupiah(b.budget - b.spent)}`,
          color: b.over ? COLOR.rose : COLOR.emerald,
        },
      ])
    );
  }

  // Top 5 pengeluaran terbesar
  if (topExpenses.length > 0) {
    sectionTitle('5 Pengeluaran Terbesar');
    const colW = contentW / 6;
    drawTable(
      [
        { label: 'No', width: colW * 0.4, align: 'center' },
        { label: 'Tanggal', width: colW * 0.9 },
        { label: 'Kategori', width: colW * 1.3 },
        { label: 'Catatan', width: colW * 2.1 },
        { label: 'Nominal', width: colW * 1.3, align: 'right' },
      ],
      topExpenses.map((t, idx) => [
        String(idx + 1),
        t.date || '-',
        t.categoryName || '-',
        t.note || '-',
        { text: formatRupiah(t.amount), color: COLOR.rose },
      ])
    );
  }

  // Ringkasan Kenaikan Harga & Inflasi Pribadi (laporan tahunan)
  if (priceSummary) {
    sectionTitle(`Ringkasan Kenaikan Harga (${priceSummary.year} vs ${priceSummary.prevYear})`);
    const hasInflation =
      priceSummary.itemCount > 0 &&
      priceSummary.inflationPct !== null &&
      priceSummary.inflationPct !== undefined;
    const infPctStr = hasInflation
      ? `${priceSummary.inflationPct > 0 ? '+' : ''}${Number(priceSummary.inflationPct)
          .toFixed(1)
          .replace('.', ',')}%`
      : 'Belum ada pembanding';
    const summaryLine = hasInflation
      ? `Inflasi pribadi tahunan: ${infPctStr} (berdasarkan ${priceSummary.itemCount} barang/jasa yang dibeli di kedua tahun).`
      : `Belum ada barang/jasa dengan catatan harga di kedua tahun (${priceSummary.prevYear} dan ${priceSummary.year}).`;
    ensureSpace(28);
    doc.text(page, marginX, y, summaryLine, {
      size: 9,
      bold: hasInflation,
      color: hasInflation && priceSummary.inflationPct > 0 ? COLOR.rose : COLOR.ink,
    });
    y -= 16;

    if (Array.isArray(priceSummary.items) && priceSummary.items.length > 0) {
      const colW = contentW / 5;
      drawTable(
        [
          { label: 'Barang / Jasa', width: colW * 1.6 },
          { label: 'Satuan', width: colW * 0.6, align: 'center' },
          { label: `Harga ${priceSummary.prevYear}`, width: colW * 0.95, align: 'right' },
          { label: `Harga ${priceSummary.year}`, width: colW * 0.95, align: 'right' },
          { label: 'Perubahan', width: colW * 0.9, align: 'right' },
        ],
        priceSummary.items.map((it) => {
          const pct = Number(it.pct) || 0;
          const pctText = `${pct > 0 ? '+' : ''}${pct.toFixed(1).replace('.', ',')}%`;
          const label = it.isVariableBill ? `${it.name} (Tagihan)` : it.name;
          return [
            label.slice(0, 32),
            it.unit || '-',
            formatRupiah(Math.round(it.oldPrice)),
            formatRupiah(Math.round(it.newPrice)),
            {
              text: pct > 0 ? `Naik ${pctText}` : pct < 0 ? `Turun ${pctText}` : 'Tetap 0,0%',
              color: pct > 0 ? COLOR.rose : pct < 0 ? COLOR.emerald : COLOR.muted,
            },
          ];
        })
      );
      ensureSpace(16);
      doc.text(
        page,
        marginX,
        y + 4,
        'Catatan: Harga satuan dihitung dari harga per baris (diskon total struk & pajak tidak dibagi ke barang).',
        { size: 7.5, color: COLOR.muted }
      );
      y -= 14;
    }
  }

  if (
    monthlyRows.length === 0 &&
    categoryRows.length === 0 &&
    budgetRows.length === 0 &&
    topExpenses.length === 0 &&
    !priceSummary
  ) {
    doc.text(page, marginX, y, 'Belum ada data transaksi pada periode ini.', {
      size: 10,
      color: COLOR.muted,
    });
  }

  // Footer di setiap halaman
  const totalPages = doc.pages.length;
  for (let i = 0; i < totalPages; i++) {
    doc.line(i, marginX, 44, A4_W - marginX, 44, COLOR.border, 0.6);
    doc.text(i, marginX, 30, 'UangKu - Laporan Keuangan', { size: 8, color: COLOR.muted });
    doc.text(i, A4_W - marginX, 30, `Halaman ${i + 1} dari ${totalPages}`, {
      size: 8,
      color: COLOR.muted,
      align: 'right',
    });
  }

  return doc.toBlob();
}
