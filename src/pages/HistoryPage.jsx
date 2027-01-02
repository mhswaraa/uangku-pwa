import { useState, useMemo, useEffect } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Search, ChevronLeft, ChevronRight, Trash2, Pencil, ArrowLeftRight,
  X, ReceiptText, SlidersHorizontal, CalendarDays, RotateCcw, Flame,
  Sparkles, ScanLine, ChevronDown, ChevronUp, Package,
} from 'lucide-react';
import { db, deleteTransaction } from '../db/database';
import { formatRupiah, formatDateShort, getIcon } from '../utils/format';
import {
  getTodayStr, getCurrentPeriodKey, shiftMonthKey, getPeriodRange, normalizeStartDay,
  formatPeriodPickerLabel, formatPeriodRangeLabel,
} from '../utils/period';
import { addDaysStr } from '../utils/analytics';
import { formatBytes } from '../utils/image';

function formatGroupDate(dateStr) {
  const d = new Date(dateStr + 'T00:00:00');
  return d.toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
  });
}

const WEEKDAY_SHORT = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];

function ReceiptViewer({ receipt, onClose }) {
  const [url, setUrl] = useState('');
  const [showRaw, setShowRaw] = useState(false);
  const scan = receipt?.scan || null;
  const items = Array.isArray(scan?.items) ? scan.items : [];
  const rawText = String(scan?.rawText || '').trim();

  useEffect(() => {
    if (!receipt?.blob) return undefined;
    const objectUrl = URL.createObjectURL(receipt.blob);
    setUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [receipt]);

  const fmtQty = (qty) => {
    const n = Number(qty) || 0;
    return Number.isInteger(n) ? String(n) : String(Math.round(n * 1000) / 1000).replace('.', ',');
  };

  const scanDateLabel = scan?.date
    ? new Date(`${scan.date}T00:00:00`).toLocaleDateString('id-ID', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      })
    : '';

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-white rounded-3xl border border-indigo-100 flex flex-col max-h-[90vh] animate-sheet overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 p-4 pb-3 shrink-0">
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              {scan ? (
                <>
                  <ReceiptText className="w-4 h-4 text-violet-600" /> Struk Belanja
                </>
              ) : (
                <>
                  <ReceiptText className="w-4 h-4 text-violet-600" /> Foto Struk
                </>
              )}
            </h3>
            <p className="text-[11px] text-slate-600 truncate">
              {receipt?.name || 'struk.webp'}
              {receipt?.size ? ` • ${formatBytes(receipt.size)}` : ''}
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl bg-indigo-50 text-slate-600 hover:text-slate-900 shrink-0"
            aria-label="Tutup"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="overflow-y-auto px-4 pb-4 space-y-3">
          {scan && (
            <div className="rounded-2xl bg-slate-50 border border-indigo-100 p-3 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-bold text-slate-900 truncate">
                    {scan.merchant || 'Struk Belanja'}
                  </p>
                  <p className="text-[10px] text-slate-600">
                    {scanDateLabel || 'Tanggal tidak tercatat'}
                  </p>
                </div>
                <span
                  className={`text-[9px] font-bold px-2 py-0.5 rounded-full border shrink-0 flex items-center gap-1 ${
                    scan.source === 'ai'
                      ? 'bg-violet-50 border-violet-200 text-violet-700'
                      : 'bg-emerald-50 border-emerald-200 text-emerald-700'
                  }`}
                >
                  {scan.source === 'ai' ? (
                    <>
                      <Sparkles className="w-2.5 h-2.5" /> AI Vision
                    </>
                  ) : (
                    <>
                      <ScanLine className="w-2.5 h-2.5" /> OCR Offline
                    </>
                  )}
                </span>
              </div>

              {items.length > 0 && (
                <div className="rounded-xl bg-white border border-indigo-100 p-2.5 space-y-2">
                  {items.map((it, idx) => (
                    <div key={idx} className="flex items-start justify-between gap-2 text-[11px]">
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 break-words">
                          {it.name || 'Barang'}
                        </p>
                        <p className="text-[9px] text-slate-600 num-tabular">
                          {fmtQty(it.qty)} × {formatRupiah(Number(it.unitPrice) || 0)}
                        </p>
                      </div>
                      <span className="font-bold text-slate-900 num-tabular shrink-0">
                        {formatRupiah(Number(it.price) || 0)}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <div className="space-y-1 text-[10px]">
                {Number(scan.subtotal) > 0 && (
                  <div className="flex justify-between text-slate-600">
                    <span>Subtotal</span>
                    <span className="num-tabular">{formatRupiah(Number(scan.subtotal) || 0)}</span>
                  </div>
                )}
                {Number(scan.discount) > 0 && (
                  <div className="flex justify-between text-emerald-700">
                    <span>Diskon</span>
                    <span className="num-tabular">-{formatRupiah(Number(scan.discount) || 0)}</span>
                  </div>
                )}
                {Number(scan.tax) > 0 && (
                  <div className="flex justify-between text-slate-600">
                    <span>Pajak / PPN</span>
                    <span className="num-tabular">{formatRupiah(Number(scan.tax) || 0)}</span>
                  </div>
                )}
                <div className="flex justify-between text-xs font-bold text-slate-900 pt-1 border-t border-indigo-100">
                  <span>Total</span>
                  <span className="num-tabular">{formatRupiah(Number(scan.total) || 0)}</span>
                </div>
                {Number(scan.cash) > 0 && (
                  <div className="flex justify-between text-slate-600">
                    <span>Tunai / Dibayar</span>
                    <span className="num-tabular">{formatRupiah(Number(scan.cash) || 0)}</span>
                  </div>
                )}
                {Number(scan.change) > 0 && (
                  <div className="flex justify-between text-slate-600">
                    <span>Kembalian</span>
                    <span className="num-tabular">{formatRupiah(Number(scan.change) || 0)}</span>
                  </div>
                )}
                {scan.confidence !== null && scan.confidence !== undefined && (
                  <div className="flex justify-between text-slate-500">
                    <span>Perkiraan akurasi</span>
                    <span className="num-tabular">{Math.round(Number(scan.confidence))}%</span>
                  </div>
                )}
              </div>

              {rawText && (
                <div>
                  <button
                    type="button"
                    onClick={() => setShowRaw((v) => !v)}
                    className="w-full py-1.5 rounded-lg bg-white border border-indigo-100 text-[10px] font-semibold text-violet-600 flex items-center justify-center gap-1"
                  >
                    {showRaw ? (
                      <>
                        <ChevronUp className="w-3 h-3" /> Sembunyikan Teks OCR
                      </>
                    ) : (
                      <>
                        <ChevronDown className="w-3 h-3" /> Lihat Teks OCR
                      </>
                    )}
                  </button>
                  {showRaw && (
                    <pre className="mt-1.5 max-h-40 overflow-auto rounded-lg bg-white border border-indigo-100 p-2 text-[9px] leading-relaxed text-slate-700 whitespace-pre-wrap break-words font-mono">
                      {rawText}
                    </pre>
                  )}
                </div>
              )}
            </div>
          )}

          <div className="rounded-2xl overflow-hidden border border-indigo-100 bg-slate-50 flex items-center justify-center min-h-[140px]">
            {url ? (
              <img
                src={url}
                alt="Foto struk"
                className={`w-full object-contain ${scan ? 'max-h-[38vh]' : 'max-h-[62vh]'}`}
              />
            ) : (
              <p className="text-xs text-slate-600 py-10">Memuat gambar...</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function HistoryPage({ onEditTx }) {
  const wallets = useLiveQuery(() => db.wallets.toArray()) || [];
  const categories = useLiveQuery(() => db.categories.toArray()) || [];
  const transactions = useLiveQuery(() =>
    db.transactions.orderBy('date').reverse().toArray()
  ) || [];
  const receipts = useLiveQuery(() => db.receipts.toArray()) || [];
  const priceRecordsQuery = useLiveQuery(() => db.priceRecords.toArray(), []);
  const hideSetting = useLiveQuery(() => db.settings.get('hideBalance'));
  const paydaySetting = useLiveQuery(() => db.settings.get('paydayDay'));

  const hideBalance = hideSetting?.value || false;
  const startDay = normalizeStartDay(paydaySetting?.value ?? 1);

  const currentPeriod = getCurrentPeriodKey(startDay);
  const [selectedPeriod, setSelectedPeriod] = useState(() => getCurrentPeriodKey(1));

  useEffect(() => {
    setSelectedPeriod(getCurrentPeriodKey(startDay));
  }, [startDay]);

  // Mode tanggal: 'period' (periode buku / gajian) atau 'range' (rentang kustom)
  const [dateMode, setDateMode] = useState('period');
  const [rangeStart, setRangeStart] = useState(() => addDaysStr(getTodayStr(), -6));
  const [rangeEnd, setRangeEnd] = useState(() => getTodayStr());
  const [selectedDay, setSelectedDay] = useState(null);

  const [filterType, setFilterType] = useState('all');
  const [filterWallet, setFilterWallet] = useState('all');
  const [filterCategory, setFilterCategory] = useState('all');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [search, setSearch] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [viewReceipt, setViewReceipt] = useState(null);

  const walletMap = useMemo(
    () => Object.fromEntries(wallets.map((w) => [w.id, w])),
    [wallets]
  );
  const categoryMap = useMemo(
    () => Object.fromEntries(categories.map((c) => [c.id, c])),
    [categories]
  );
  const receiptMap = useMemo(
    () => Object.fromEntries(receipts.map((r) => [String(r.txId), r])),
    [receipts]
  );
  const priceCountByTx = useMemo(() => {
    const map = {};
    for (const r of priceRecordsQuery || []) {
      if (r.txId === null || r.txId === undefined) continue;
      const key = String(r.txId);
      map[key] = (map[key] || 0) + 1;
    }
    return map;
  }, [priceRecordsQuery]);

  // Rentang tanggal aktif
  const activeRange = useMemo(() => {
    if (dateMode === 'period') return getPeriodRange(selectedPeriod, startDay);
    const [s, e] = rangeStart <= rangeEnd ? [rangeStart, rangeEnd] : [rangeEnd, rangeStart];
    return { start: s, end: e };
  }, [dateMode, selectedPeriod, startDay, rangeStart, rangeEnd]);

  const switchToPeriodMode = () => {
    setDateMode('period');
    setSelectedDay(null);
  };

  const applyPresetDays = (days) => {
    const today = getTodayStr();
    setRangeStart(addDaysStr(today, -(days - 1)));
    setRangeEnd(today);
    setDateMode('range');
    setSelectedDay(null);
  };

  const matchesWalletAndCategory = (tx) => {
    if (filterWallet !== 'all') {
      const wid = Number(filterWallet);
      if (Number(tx.walletId) !== wid && Number(tx.toWalletId) !== wid) return false;
    }
    if (
      filterCategory !== 'all' &&
      String(tx.categoryId ?? '') !== String(filterCategory)
    ) {
      return false;
    }
    return true;
  };

  const filteredTx = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions.filter((tx) => {
      if (!tx.date) return false;
      if (tx.date < activeRange.start || tx.date > activeRange.end) return false;
      if (selectedDay && tx.date !== selectedDay) return false;
      if (filterType !== 'all' && tx.type !== filterType) return false;
      if (!matchesWalletAndCategory(tx)) return false;
      if (!q) return true;

      const catName = categoryMap[tx.categoryId]?.name?.toLowerCase() || '';
      const walletName = walletMap[tx.walletId]?.name?.toLowerCase() || '';
      const toWalletName = walletMap[tx.toWalletId]?.name?.toLowerCase() || '';
      const noteText = (tx.note || '').toLowerCase();

      return (
        catName.includes(q) ||
        walletName.includes(q) ||
        toWalletName.includes(q) ||
        noteText.includes(q)
      );
    });
  }, [
    transactions, activeRange, selectedDay, filterType, filterWallet, filterCategory,
    search, categoryMap, walletMap,
  ]);

  const periodIncome = filteredTx
    .filter((t) => t.type === 'income')
    .reduce((s, t) => s + (Number(t.amount) || 0), 0);
  const periodExpense = filteredTx
    .filter((t) => t.type === 'expense')
    .reduce((s, t) => s + (Number(t.amount) || 0), 0);

  const groupedByDate = useMemo(() => {
    const groups = {};
    for (const tx of filteredTx) {
      if (!groups[tx.date]) groups[tx.date] = [];
      groups[tx.date].push(tx);
    }
    return Object.entries(groups).sort((a, b) => b[0].localeCompare(a[0]));
  }, [filteredTx]);

  // Data kalender heatmap (mengikuti rentang aktif + filter dompet/kategori)
  const heatmap = useMemo(() => {
    const days = [];
    let cursor = activeRange.start;
    let guard = 0;
    while (cursor <= activeRange.end && guard < 62) {
      days.push(cursor);
      cursor = addDaysStr(cursor, 1);
      guard += 1;
    }

    const mapType = filterType === 'income' ? 'income' : 'expense';
    const totals = {};
    for (const tx of transactions) {
      if (!tx.date) continue;
      if (tx.date < activeRange.start || tx.date > activeRange.end) continue;
      if (tx.type !== mapType) continue;
      if (!matchesWalletAndCategory(tx)) continue;
      totals[tx.date] = (totals[tx.date] || 0) + (Number(tx.amount) || 0);
    }

    const activeValues = Object.values(totals).filter((v) => v > 0);
    const avg =
      activeValues.length > 0
        ? activeValues.reduce((a, b) => a + b, 0) / activeValues.length
        : 0;

    const firstDate = days[0] ? new Date(`${days[0]}T00:00:00`) : null;
    const leadingBlanks = firstDate ? (firstDate.getDay() + 6) % 7 : 0;

    return {
      days,
      totals,
      avg,
      leadingBlanks,
      mapType,
      truncated: cursor <= activeRange.end,
    };
  }, [transactions, activeRange, filterType, filterWallet, filterCategory]);

  const hasActiveFilters =
    filterType !== 'all' ||
    filterWallet !== 'all' ||
    filterCategory !== 'all' ||
    Boolean(search.trim()) ||
    Boolean(selectedDay) ||
    dateMode === 'range';

  const resetAllFilters = () => {
    setFilterType('all');
    setFilterWallet('all');
    setFilterCategory('all');
    setSearch('');
    setSelectedDay(null);
    setDateMode('period');
    setSelectedPeriod(currentPeriod);
  };

  const handleDelete = async (id) => {
    await deleteTransaction(id);
    setConfirmDeleteId(null);
  };

  const filters = [
    { id: 'all', label: 'Semua' },
    { id: 'expense', label: 'Keluar' },
    { id: 'income', label: 'Masuk' },
    { id: 'transfer', label: 'Transfer' },
  ];

  const rangeTitle =
    dateMode === 'period'
      ? formatPeriodPickerLabel(selectedPeriod, startDay)
      : selectedDay
      ? formatDateShort(selectedDay)
      : `${formatDateShort(activeRange.start)} – ${formatDateShort(activeRange.end)}`;

  return (
    <div className="space-y-4 pb-4 animate-page">
      <header className="flex items-center justify-between gap-2 pt-2 flex-wrap">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Riwayat</h1>
          <p className="text-[11px] text-slate-600 font-medium">
            {dateMode === 'period'
              ? formatPeriodRangeLabel(selectedPeriod, startDay)
              : `${activeRange.start} s/d ${activeRange.end}`}
          </p>
        </div>
        {dateMode === 'period' ? (
          <div className="flex items-center gap-1 glass-card rounded-xl p-1">
            <button
              onClick={() => {
                setSelectedPeriod((m) => shiftMonthKey(m, -1));
                setSelectedDay(null);
              }}
              className="p-1.5 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-indigo-50"
              aria-label="Periode Sebelumnya"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="text-xs font-semibold text-slate-800 px-2 min-w-[112px] text-center num-tabular">
              {formatPeriodPickerLabel(selectedPeriod, startDay)}
            </span>
            <button
              onClick={() => {
                setSelectedPeriod((m) => shiftMonthKey(m, 1));
                setSelectedDay(null);
              }}
              className="p-1.5 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-indigo-50"
              aria-label="Periode Berikutnya"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-violet-100 text-violet-700">
            Rentang Tanggal
          </span>
        )}
      </header>

      {/* Pemilih Mode Tanggal */}
      <section className="glass-card rounded-2xl p-2 space-y-2">
        <div className="grid grid-cols-2 gap-1">
          <button
            onClick={switchToPeriodMode}
            className={`py-2 rounded-xl text-xs font-bold transition ${
              dateMode === 'period'
                ? 'bg-violet-600 text-white shadow-sm'
                : 'text-slate-600 bg-slate-50'
            }`}
          >
            Periode Buku
          </button>
          <button
            onClick={() => {
              setDateMode('range');
              setSelectedDay(null);
            }}
            className={`py-2 rounded-xl text-xs font-bold transition ${
              dateMode === 'range'
                ? 'bg-violet-600 text-white shadow-sm'
                : 'text-slate-600 bg-slate-50'
            }`}
          >
            Rentang Tanggal
          </button>
        </div>

        {dateMode === 'range' && (
          <div className="space-y-2 pt-1">
            <div className="flex gap-1.5">
              {[
                { label: '7 Hari', days: 7 },
                { label: '30 Hari', days: 30 },
                { label: '14 Hari', days: 14 },
              ].map((preset) => (
                <button
                  key={preset.days}
                  onClick={() => applyPresetDays(preset.days)}
                  className="flex-1 py-1.5 rounded-lg bg-indigo-50 text-[11px] font-semibold text-violet-700 hover:bg-indigo-100 transition"
                >
                  {preset.label} Terakhir
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-2 items-center">
              <div>
                <label className="text-[10px] text-slate-600 block mb-1">Dari Tanggal</label>
                <input
                  type="date"
                  value={rangeStart}
                  max={rangeEnd}
                  onChange={(e) => {
                    setRangeStart(e.target.value);
                    setSelectedDay(null);
                  }}
                  className="w-full rounded-xl bg-slate-50 border border-indigo-100 px-2.5 py-2 text-xs text-slate-900 focus:outline-none focus:border-violet-500"
                />
              </div>
              <div>
                <label className="text-[10px] text-slate-600 block mb-1">Sampai Tanggal</label>
                <input
                  type="date"
                  value={rangeEnd}
                  min={rangeStart}
                  onChange={(e) => {
                    setRangeEnd(e.target.value);
                    setSelectedDay(null);
                  }}
                  className="w-full rounded-xl bg-slate-50 border border-indigo-100 px-2.5 py-2 text-xs text-slate-900 focus:outline-none focus:border-violet-500"
                />
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Ringkasan Periode */}
      <div className="grid grid-cols-3 gap-2">
        <div className="p-3 rounded-2xl glass-card">
          <p className="text-[10px] text-slate-600">Masuk</p>
          <p className="text-xs font-bold text-emerald-700 mt-0.5 truncate num-tabular">
            {formatRupiah(periodIncome, hideBalance)}
          </p>
        </div>
        <div className="p-3 rounded-2xl glass-card">
          <p className="text-[10px] text-slate-600">Keluar</p>
          <p className="text-xs font-bold text-rose-600 mt-0.5 truncate num-tabular">
            {formatRupiah(periodExpense, hideBalance)}
          </p>
        </div>
        <div className="p-3 rounded-2xl glass-card">
          <p className="text-[10px] text-slate-600">Selisih</p>
          <p className="text-xs font-bold text-slate-900 mt-0.5 truncate num-tabular">
            {formatRupiah(periodIncome - periodExpense, hideBalance)}
          </p>
        </div>
      </div>

      {/* Pencarian & Filter */}
      <div className="space-y-2.5">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-600 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Cari catatan, kategori, kartu..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-10 pr-4 py-2.5 rounded-xl glass-card text-xs text-slate-900 placeholder:text-slate-500 focus:outline-none focus:border-violet-500"
          />
        </div>

        <div className="flex gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {filters.map((f) => (
            <button
              key={f.id}
              onClick={() => setFilterType(f.id)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold shrink-0 transition ${
                filterType === f.id
                  ? 'bg-gradient-to-r from-violet-600 to-indigo-600 text-white'
                  : 'glass-card text-slate-600'
              }`}
            >
              {f.label}
            </button>
          ))}
          <button
            onClick={() => setShowAdvanced((v) => !v)}
            className={`px-3.5 py-1.5 rounded-full text-xs font-semibold shrink-0 transition flex items-center gap-1 ml-auto ${
              showAdvanced
                ? 'bg-violet-100 text-violet-700 border border-violet-200'
                : 'glass-card text-slate-600'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" /> Filter
          </button>
        </div>

        {showAdvanced && (
          <div className="glass-card rounded-2xl p-3 space-y-2.5">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[10px] font-semibold text-slate-600 block mb-1">
                  Kartu / Dompet
                </label>
                <select
                  value={filterWallet}
                  onChange={(e) => setFilterWallet(e.target.value)}
                  className="w-full rounded-xl bg-slate-50 border border-indigo-100 px-2.5 py-2 text-xs text-slate-900 focus:outline-none focus:border-violet-500"
                >
                  <option value="all">Semua Dompet</option>
                  {wallets.map((w) => (
                    <option key={w.id} value={w.id}>{w.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[10px] font-semibold text-slate-600 block mb-1">
                  Kategori
                </label>
                <select
                  value={filterCategory}
                  onChange={(e) => setFilterCategory(e.target.value)}
                  className="w-full rounded-xl bg-slate-50 border border-indigo-100 px-2.5 py-2 text-xs text-slate-900 focus:outline-none focus:border-violet-500"
                >
                  <option value="all">Semua Kategori</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.type === 'income' ? 'Masuk' : 'Keluar'})
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="flex items-center justify-between gap-2">
              <p className="text-[10px] text-slate-600">
                {filteredTx.length} transaksi ditemukan
              </p>
              {hasActiveFilters && (
                <button
                  onClick={resetAllFilters}
                  className="text-[11px] font-semibold text-violet-700 flex items-center gap-1"
                >
                  <RotateCcw className="w-3 h-3" /> Reset Filter
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Kalender Heatmap Harian */}
      <section className="glass-card rounded-2xl p-4 space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <Flame className="w-4 h-4 text-rose-500" /> Kalender Heatmap
            </h2>
            <p className="text-[11px] text-slate-600">
              Intensitas {heatmap.mapType === 'income' ? 'pemasukan' : 'pengeluaran'} harian • {rangeTitle}
            </p>
          </div>
          {selectedDay && (
            <button
              onClick={() => setSelectedDay(null)}
              className="text-[10px] font-bold px-2 py-1 rounded-full bg-violet-100 text-violet-700 flex items-center gap-1 shrink-0"
            >
              {formatDateShort(selectedDay)} <X className="w-3 h-3" />
            </button>
          )}
        </div>

        <div className="grid grid-cols-7 gap-1 text-center">
          {WEEKDAY_SHORT.map((d, i) => (
            <span
              key={d}
              className={`text-[10px] font-semibold ${i >= 5 ? 'text-rose-500' : 'text-slate-600'}`}
            >
              {d}
            </span>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-1">
          {Array.from({ length: heatmap.leadingBlanks }).map((_, i) => (
            <span key={`blank-${i}`} />
          ))}
          {heatmap.days.map((date) => {
            const total = heatmap.totals[date] || 0;
            const dayNum = Number(date.slice(8, 10));
            const isSelected = selectedDay === date;
            let toneClass = 'bg-slate-50 text-slate-500 border-indigo-100';
            if (total > 0) {
              if (total <= heatmap.avg) {
                toneClass = 'bg-emerald-100 text-emerald-700 border-emerald-200';
              } else if (total <= heatmap.avg * 1.5) {
                toneClass = 'bg-amber-100 text-amber-700 border-amber-200';
              } else {
                toneClass = 'bg-rose-100 text-rose-600 border-rose-200';
              }
            }
            return (
              <button
                key={date}
                onClick={() => setSelectedDay(isSelected ? null : date)}
                title={`${formatDateShort(date)}: ${
                  total > 0 ? formatRupiah(total, hideBalance) : 'Tidak ada transaksi'
                }`}
                className={`aspect-square rounded-lg border flex flex-col items-center justify-center transition active:scale-95 ${toneClass} ${
                  isSelected ? 'ring-2 ring-violet-500 ring-offset-1 ring-offset-white' : ''
                }`}
              >
                <span className="text-[11px] font-bold num-tabular leading-none">{dayNum}</span>
                {total > 0 && (
                  <span className="text-[8px] font-semibold num-tabular leading-tight mt-0.5 truncate max-w-full px-0.5">
                    {total >= 1000000
                      ? `${(total / 1000000).toFixed(1).replace('.', ',')}jt`
                      : `${Math.round(total / 1000)}rb`}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {heatmap.avg > 0 && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-slate-600 font-medium">
            <span className="flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded bg-emerald-400 inline-block" /> Hemat (≤ rata-rata{' '}
              {formatRupiah(Math.round(heatmap.avg), hideBalance)})
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded bg-amber-400 inline-block" /> Sedang
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded bg-rose-400 inline-block" /> Tinggi (&gt; 1,5× rata-rata)
            </span>
          </div>
        )}
        {heatmap.truncated && (
          <p className="text-[10px] text-slate-600">
            Heatmap dibatasi 62 hari pertama dari rentang yang dipilih.
          </p>
        )}
        <p className="text-[10px] text-slate-600 flex items-center gap-1">
          <CalendarDays className="w-3 h-3" /> Ketuk tanggal untuk memfilter transaksi hari tersebut.
        </p>
      </section>

      {/* Daftar Transaksi */}
      {groupedByDate.length === 0 ? (
        <div className="glass-card rounded-2xl p-10 text-center">
          <p className="text-sm font-medium text-slate-600">Tidak ada transaksi</p>
          <p className="text-xs text-slate-600 mt-1">
            Belum ada catatan untuk rentang atau filter ini.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {groupedByDate.map(([dateKey, items]) => (
            <div key={dateKey} className="space-y-2">
              <p className="text-xs font-semibold text-slate-600 px-1">
                {formatGroupDate(dateKey)}
              </p>

              {items.map((tx) => {
                const isTransfer = tx.type === 'transfer';
                const cat = categoryMap[tx.categoryId];
                const fromWallet = walletMap[tx.walletId];
                const toWallet = walletMap[tx.toWalletId];
                const receipt = receiptMap[String(tx.id)];
                const priceLineCount = priceCountByTx[String(tx.id)] || 0;
                const Icon = isTransfer ? ArrowLeftRight : getIcon(cat?.icon);
                const iconColor = isTransfer ? '#38bdf8' : cat?.color || '#64748b';
                const isConfirming = confirmDeleteId === tx.id;

                return (
                  <div key={tx.id} className="p-3.5 rounded-2xl glass-card space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                          style={{ backgroundColor: `${iconColor}20`, color: iconColor }}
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
                            {fromWallet?.name}
                            {tx.note ? ` • ${tx.note}` : ''}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <p
                          className={`text-sm font-bold mr-1 num-tabular ${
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
                        <button
                          onClick={() => onEditTx(tx)}
                          className="p-1.5 rounded-lg text-slate-600 hover:text-violet-700 hover:bg-violet-50 transition"
                          aria-label="Edit"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => setConfirmDeleteId(isConfirming ? null : tx.id)}
                          className="p-1.5 rounded-lg text-slate-600 hover:text-rose-700 hover:bg-rose-50 transition"
                          aria-label="Hapus"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {(receipt || priceLineCount > 0 || tx.systemTag === 'dailyMeal') && (
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {receipt && (
                          <button
                            onClick={() => setViewReceipt(receipt)}
                            className="text-[10px] font-semibold px-2 py-1 rounded-lg bg-violet-50 border border-violet-200 text-violet-700 flex items-center gap-1 active:scale-95 transition"
                          >
                            <ReceiptText className="w-3 h-3" /> Lihat Struk
                            {receipt.size ? ` • ${formatBytes(receipt.size)}` : ''}
                          </button>
                        )}
                        {priceLineCount > 0 && (
                          <span className="text-[10px] font-semibold px-2 py-1 rounded-lg bg-indigo-50 border border-indigo-100 text-violet-700 inline-flex items-center gap-1">
                            <Package className="w-3 h-3" /> {priceLineCount} rincian barang
                          </span>
                        )}
                        {tx.systemTag === 'dailyMeal' && (
                          <span className="text-[10px] font-semibold px-2 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700">
                            Makan harian tersinkron
                          </span>
                        )}
                      </div>
                    )}

                    {isConfirming && (
                      <div className="flex items-center justify-between pt-2 border-t border-indigo-100">
                        <span className="text-xs text-rose-600">
                          Hapus & kembalikan saldo?
                        </span>
                        <div className="flex gap-2">
                          <button
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2.5 py-1 rounded-lg bg-indigo-50 text-xs text-slate-600"
                          >
                            Batal
                          </button>
                          <button
                            onClick={() => handleDelete(tx.id)}
                            className="px-2.5 py-1 rounded-lg bg-rose-600 text-xs font-semibold text-white"
                          >
                            Hapus
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      )}

      {viewReceipt && (
        <ReceiptViewer receipt={viewReceipt} onClose={() => setViewReceipt(null)} />
      )}
    </div>
  );
}
