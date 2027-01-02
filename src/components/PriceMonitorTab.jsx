import { useState, useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Search, TrendingUp, TrendingDown, Minus, AlertTriangle, ChevronLeft, ChevronRight,
  ReceiptText, GitMerge, X, Check, Info,
} from 'lucide-react';
import { db, mergeItems } from '../db/database';
import { formatRupiah } from '../utils/format';
import {
  getCurrentPeriodKey, shiftMonthKey, formatPeriodPickerLabel, formatPeriodRangeLabel,
} from '../utils/period';
import {
  analyzeItemPrices, calcPersonalInflation, formatPercentId,
} from '../utils/priceAnalytics';
import PriceItemDetailModal from './PriceItemDetailModal';
import ReceiptImportModal from './ReceiptImportModal';

function shortMonth(periodKey) {
  if (!periodKey || periodKey.length < 7) return periodKey || '-';
  const [y, m] = periodKey.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('id-ID', {
    month: 'short',
    year: 'numeric',
  });
}

export default function PriceMonitorTab({ startDay = 1, hideBalance = false }) {
  const itemsQuery = useLiveQuery(() => db.items.toArray(), []);
  const recordsQuery = useLiveQuery(() => db.priceRecords.toArray(), []);
  const categoriesQuery = useLiveQuery(() => db.categories.toArray(), []);
  const receiptsQuery = useLiveQuery(() => db.receipts.toArray(), []);
  const thresholdSetting = useLiveQuery(() => db.settings.get('priceAlertThresholdPct'), []);

  const currentPeriod = getCurrentPeriodKey(startDay);
  const [periodOverride, setPeriodOverride] = useState(null);
  const selectedPeriod = periodOverride || currentPeriod;

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'up' | 'alert' | 'archived'
  const [sortBy, setSortBy] = useState('rise_desc'); // 'rise_desc' | 'drop_desc' | 'latest' | 'name'
  const [selectedItemId, setSelectedItemId] = useState(null);
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [isMergeOpen, setIsMergeOpen] = useState(false);
  const [mergeSourceId, setMergeSourceId] = useState('');
  const [mergeTargetId, setMergeTargetId] = useState('');
  const [mergeMsg, setMergeMsg] = useState('');
  const [mergeError, setMergeError] = useState('');

  const items = useMemo(() => itemsQuery || [], [itemsQuery]);
  const priceRecords = useMemo(() => recordsQuery || [], [recordsQuery]);
  const categories = useMemo(() => categoriesQuery || [], [categoriesQuery]);
  const receipts = useMemo(() => receiptsQuery || [], [receiptsQuery]);
  const thresholdPct = Math.max(1, Number(thresholdSetting?.value ?? 10) || 10);

  const expenseCategories = useMemo(
    () => categories.filter((c) => c.type === 'expense'),
    [categories]
  );
  const categoryMap = useMemo(
    () => Object.fromEntries(categories.map((c) => [Number(c.id), c])),
    [categories]
  );

  // Hitung jumlah baris struk lama yang belum diimpor ke priceRecords
  const pendingImportCount = useMemo(() => {
    const existingKeys = new Set();
    const txWithScan = new Set();
    for (const r of priceRecords) {
      if (r.importKey) existingKeys.add(r.importKey);
      if (r.txId !== null && r.txId !== undefined && r.source === 'scan') {
        txWithScan.add(Number(r.txId));
      }
    }
    let count = 0;
    for (const rec of receipts) {
      const scanItems = rec?.scan?.items;
      if (!Array.isArray(scanItems) || scanItems.length === 0) continue;
      const txId = Number(rec.txId);
      if (txWithScan.has(txId)) continue;
      scanItems.forEach((si, idx) => {
        if ((Number(si.price) || 0) > 0 && !existingKeys.has(`receipt:${txId}:${idx}`)) {
          count += 1;
        }
      });
    }
    return count;
  }, [receipts, priceRecords]);

  // Analisa seluruh barang
  const analyzedItems = useMemo(
    () =>
      items.map((item) =>
        analyzeItemPrices(item, priceRecords, {
          referencePeriod: selectedPeriod,
          startDay,
          thresholdPct,
        })
      ),
    [items, priceRecords, selectedPeriod, startDay, thresholdPct]
  );

  // Inflasi pribadi bulanan (periode terpilih vs periode sebelumnya) & tahunan (tahun terpilih vs tahun lalu)
  const prevPeriod = shiftMonthKey(selectedPeriod, -1);
  const selectedYear = Number(selectedPeriod.slice(0, 4));
  const monthlyInflation = useMemo(
    () =>
      calcPersonalInflation(items, priceRecords, {
        currentPeriod: selectedPeriod,
        baselinePeriod: prevPeriod,
        mode: 'monthly',
        startDay,
      }),
    [items, priceRecords, selectedPeriod, prevPeriod, startDay]
  );

  const yearlyInflation = useMemo(
    () =>
      calcPersonalInflation(items, priceRecords, {
        currentPeriod: String(selectedYear),
        baselinePeriod: String(selectedYear - 1),
        mode: 'yearly',
        startDay,
      }),
    [items, priceRecords, selectedYear, startDay]
  );

  const activeAnalyses = useMemo(
    () => analyzedItems.filter((a) => !a.item.archived),
    [analyzedItems]
  );
  const archivedCount = analyzedItems.length - activeAnalyses.length;
  const alertCount = useMemo(
    () => activeAnalyses.filter((a) => a.isAlert).length,
    [activeAnalyses]
  );

  const filteredList = useMemo(() => {
    const q = search.trim().toLowerCase();
    const base =
      statusFilter === 'archived'
        ? analyzedItems.filter((a) => a.item.archived)
        : activeAnalyses.filter((a) => {
            if (statusFilter === 'up') return a.prevComparison.hasComparison && a.prevComparison.pct > 0;
            if (statusFilter === 'alert') return a.isAlert;
            return true;
          });

    const filtered = base.filter((a) => {
      if (categoryFilter !== 'all' && String(a.item.categoryId ?? '') !== String(categoryFilter)) {
        return false;
      }
      if (!q) return true;
      const inName = String(a.item.name || '').toLowerCase().includes(q);
      const inAliases = (a.item.aliases || []).some((al) => String(al).toLowerCase().includes(q));
      const inMerchant = String(a.latestMerchant || '').toLowerCase().includes(q);
      return inName || inAliases || inMerchant;
    });

    return [...filtered].sort((a, b) => {
      if (sortBy === 'rise_desc') {
        const pa = a.prevComparison.hasComparison ? a.prevComparison.pct : -999999;
        const pb = b.prevComparison.hasComparison ? b.prevComparison.pct : -999999;
        return pb - pa || String(a.item.name).localeCompare(String(b.item.name));
      }
      if (sortBy === 'drop_desc') {
        const pa = a.prevComparison.hasComparison ? a.prevComparison.pct : 999999;
        const pb = b.prevComparison.hasComparison ? b.prevComparison.pct : 999999;
        return pa - pb || String(a.item.name).localeCompare(String(b.item.name));
      }
      if (sortBy === 'latest') {
        return (
          String(b.latestDate || '').localeCompare(String(a.latestDate || '')) ||
          String(a.item.name).localeCompare(String(b.item.name))
        );
      }
      return String(a.item.name).localeCompare(String(b.item.name));
    });
  }, [analyzedItems, activeAnalyses, statusFilter, categoryFilter, search, sortBy]);

  const selectedAnalysis = useMemo(
    () => analyzedItems.find((a) => Number(a.item.id) === Number(selectedItemId)) || null,
    [analyzedItems, selectedItemId]
  );

  const handleConfirmMerge = async (e) => {
    e.preventDefault();
    setMergeError('');
    setMergeMsg('');
    if (!mergeSourceId || !mergeTargetId || mergeSourceId === mergeTargetId) {
      setMergeError('Pilih dua barang berbeda untuk digabungkan.');
      return;
    }
    try {
      await mergeItems(Number(mergeSourceId), Number(mergeTargetId));
      setMergeMsg('Barang berhasil digabungkan beserta alias dan seluruh riwayat harganya.');
      setMergeSourceId('');
      setMergeTargetId('');
    } catch (err) {
      setMergeError(err.message || 'Gagal menggabungkan barang.');
    }
  };

  const renderInflationValue = (inf) => {
    if (inf.pct === null || inf.itemCount === 0) {
      return (
        <p className="text-xs font-semibold text-slate-500 mt-1">Belum ada pembanding</p>
      );
    }
    const isUp = inf.pct > 0;
    const isDown = inf.pct < 0;
    return (
      <p
        className={`text-base font-extrabold num-tabular flex items-center gap-1 mt-0.5 ${
          isUp ? 'text-rose-600' : isDown ? 'text-emerald-700' : 'text-slate-800'
        }`}
      >
        {isUp ? (
          <TrendingUp className="w-4 h-4 shrink-0" />
        ) : isDown ? (
          <TrendingDown className="w-4 h-4 shrink-0" />
        ) : (
          <Minus className="w-4 h-4 shrink-0" />
        )}
        {formatPercentId(inf.pct)}
      </p>
    );
  };

  return (
    <div className="space-y-4">
      {/* Pemilih Periode Pantauan */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div>
          <span className="text-xs font-semibold text-slate-600 block">Periode Pantauan</span>
          <span className="text-[10px] text-slate-600">
            {formatPeriodRangeLabel(selectedPeriod, startDay)}
          </span>
        </div>
        <div className="flex items-center gap-1 glass-card rounded-xl p-1">
          <button
            type="button"
            onClick={() => setPeriodOverride(shiftMonthKey(selectedPeriod, -1))}
            className="p-1 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-indigo-50"
            aria-label="Periode Sebelumnya"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="text-xs font-semibold text-slate-800 px-2 min-w-[110px] text-center num-tabular">
            {formatPeriodPickerLabel(selectedPeriod, startDay)}
          </span>
          <button
            type="button"
            onClick={() => setPeriodOverride(shiftMonthKey(selectedPeriod, 1))}
            className="p-1 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-indigo-50"
            aria-label="Periode Berikutnya"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {selectedPeriod !== currentPeriod && (
        <div className="flex items-center justify-between gap-2 rounded-xl bg-violet-50 border border-violet-200 px-3 py-2">
          <p className="text-[11px] text-violet-700 font-medium">
            Melihat data pantauan periode lain.
          </p>
          <button
            type="button"
            onClick={() => setPeriodOverride(null)}
            className="text-[11px] font-bold text-violet-700 underline underline-offset-2 shrink-0"
          >
            Periode Ini
          </button>
        </div>
      )}

      {/* Kartu Ringkasan Inflasi Pribadi */}
      <section className="glass-card rounded-2xl p-4 space-y-3 border-violet-200">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-slate-900">Inflasi Pribadi</h2>
          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-violet-100 text-violet-700">
            Batas peringatan {thresholdPct}%
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div className="rounded-xl bg-slate-50 border border-indigo-100 p-3">
            <p className="text-[10px] font-semibold text-slate-600">Bulanan (MoM)</p>
            {renderInflationValue(monthlyInflation)}
            <p className="text-[10px] text-slate-500 mt-0.5">
              {monthlyInflation.itemCount > 0
                ? `${monthlyInflation.itemCount} barang • vs ${shortMonth(prevPeriod)}`
                : `vs ${shortMonth(prevPeriod)}`}
            </p>
          </div>
          <div className="rounded-xl bg-slate-50 border border-indigo-100 p-3">
            <p className="text-[10px] font-semibold text-slate-600">
              Tahunan ({selectedYear} vs {selectedYear - 1})
            </p>
            {renderInflationValue(yearlyInflation)}
            <p className="text-[10px] text-slate-500 mt-0.5">
              {yearlyInflation.itemCount > 0
                ? `${yearlyInflation.itemCount} barang dihitung`
                : 'Butuh data di kedua tahun'}
            </p>
          </div>
        </div>

        {alertCount > 0 && (
          <button
            type="button"
            onClick={() => setStatusFilter(statusFilter === 'alert' ? 'all' : 'alert')}
            className="w-full flex items-center justify-between gap-2 rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-left text-xs font-semibold text-rose-600"
          >
            <span className="flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              {alertCount} barang/jasa naik melebihi batas {thresholdPct}%
            </span>
            <span className="text-[10px] underline shrink-0">
              {statusFilter === 'alert' ? 'Tampilkan semua' : 'Lihat'}
            </span>
          </button>
        )}

        <p className="text-[10px] text-slate-600 flex items-start gap-1.5 leading-snug">
          <Info className="w-3.5 h-3.5 text-violet-600 shrink-0 mt-0.5" />
          <span>
            Harga satuan diambil dari harga per baris barang (diskon total struk & pajak tidak
            dibagi ke barang).
          </span>
        </p>
      </section>

      {/* Banner Impor Struk Lama (jika ada) */}
      {pendingImportCount > 0 && (
        <div className="rounded-2xl bg-violet-50 border border-violet-200 p-3.5 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs font-bold text-violet-700 flex items-center gap-1.5">
              <ReceiptText className="w-4 h-4 shrink-0" /> {pendingImportCount} baris struk lama siap
              diimpor
            </p>
            <p className="text-[10px] text-slate-600 mt-0.5">
              Tinjau hasil scan struk lama sebelum dimasukkan ke riwayat harga.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setIsImportOpen(true)}
            className="px-3 py-1.5 rounded-xl bg-violet-600 text-white text-[11px] font-bold shrink-0"
          >
            Tinjau
          </button>
        </div>
      )}

      {/* Pencarian, Filter Kategori, Urutkan & Utilitas */}
      <div className="space-y-2.5">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Cari barang, jasa, alias, atau toko..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-10 pr-4 py-2.5 rounded-xl glass-card text-xs text-slate-900 placeholder:text-slate-500 focus:outline-none focus:border-violet-500"
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="Filter Kategori"
            className="rounded-xl glass-card px-2.5 py-2 text-xs text-slate-900 focus:outline-none focus:border-violet-500"
          >
            <option value="all">Semua Kategori</option>
            {expenseCategories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            aria-label="Urutkan Daftar"
            className="rounded-xl glass-card px-2.5 py-2 text-xs text-slate-900 focus:outline-none focus:border-violet-500"
          >
            <option value="rise_desc">Kenaikan Terbesar</option>
            <option value="drop_desc">Penurunan Terbesar</option>
            <option value="latest">Catatan Terbaru</option>
            <option value="name">Nama A–Z</option>
          </select>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {[
            { id: 'all', label: `Semua (${activeAnalyses.length})` },
            {
              id: 'up',
              label: `Naik (${activeAnalyses.filter((a) => a.prevComparison.hasComparison && a.prevComparison.pct > 0).length})`,
            },
            { id: 'alert', label: `Peringatan (${alertCount})` },
            ...(archivedCount > 0 ? [{ id: 'archived', label: `Arsip (${archivedCount})` }] : []),
          ].map((chip) => (
            <button
              key={chip.id}
              type="button"
              onClick={() => setStatusFilter(chip.id)}
              className={`px-3 py-1.5 rounded-full text-[11px] font-semibold shrink-0 transition ${
                statusFilter === chip.id
                  ? 'bg-indigo-100 text-violet-700'
                  : 'glass-card text-slate-600'
              }`}
            >
              {chip.label}
            </button>
          ))}
        </div>

        {/* Tombol Utilitas: Gabung Alias & Impor Struk */}
        <div className="flex items-center gap-2 flex-wrap">
          {activeAnalyses.length >= 2 && (
            <button
              type="button"
              onClick={() => {
                setIsMergeOpen((v) => !v);
                setMergeError('');
                setMergeMsg('');
              }}
              className="px-3 py-1.5 rounded-xl bg-indigo-50 text-violet-700 text-[11px] font-semibold inline-flex items-center gap-1"
            >
              <GitMerge className="w-3.5 h-3.5" /> Gabung Barang / Alias
            </button>
          )}
          <button
            type="button"
            onClick={() => setIsImportOpen(true)}
            className="px-3 py-1.5 rounded-xl bg-indigo-50 text-violet-700 text-[11px] font-semibold inline-flex items-center gap-1"
          >
            <ReceiptText className="w-3.5 h-3.5" /> Impor Struk Lama
            {pendingImportCount > 0 ? ` (${pendingImportCount})` : ''}
          </button>
        </div>

        {/* Panel Gabung Barang via Alias */}
        {isMergeOpen && (
          <form
            onSubmit={handleConfirmMerge}
            className="rounded-2xl bg-slate-50 border border-violet-200 p-3.5 space-y-2.5"
          >
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold text-slate-900">Gabungkan Duplikat lewat Alias</p>
              <button
                type="button"
                onClick={() => setIsMergeOpen(false)}
                className="text-slate-500"
                aria-label="Tutup panel gabung"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-[10px] text-slate-600 leading-snug">
              Gabungkan nama yang mirip (mis. &ldquo;MINYAK GRG 2L&rdquo; ke &ldquo;Minyak Goreng 2
              L&rdquo;). Pastikan ukuran kemasan & mereknya sama. Seluruh riwayat harga akan
              dipindahkan ke barang tujuan.
            </p>
            <div className="space-y-2">
              <select
                value={mergeSourceId}
                onChange={(e) => setMergeSourceId(e.target.value)}
                className="w-full rounded-xl bg-white border border-indigo-100 px-2.5 py-2 text-xs text-slate-900"
              >
                <option value="">Barang yang akan digabung (jadi alias)...</option>
                {activeAnalyses.map((a) => (
                  <option key={a.item.id} value={a.item.id}>
                    {a.item.name} ({a.unit})
                  </option>
                ))}
              </select>
              <select
                value={mergeTargetId}
                onChange={(e) => setMergeTargetId(e.target.value)}
                className="w-full rounded-xl bg-white border border-indigo-100 px-2.5 py-2 text-xs text-slate-900"
              >
                <option value="">Ke barang utama...</option>
                {activeAnalyses.map((a) => (
                  <option key={a.item.id} value={a.item.id}>
                    {a.item.name} ({a.unit})
                  </option>
                ))}
              </select>
            </div>
            {mergeError && <p className="text-[11px] text-rose-600">{mergeError}</p>}
            {mergeMsg && <p className="text-[11px] text-emerald-700 font-semibold">{mergeMsg}</p>}
            <button
              type="submit"
              className="w-full py-2 rounded-xl bg-violet-600 text-white text-xs font-bold flex items-center justify-center gap-1"
            >
              <Check className="w-3.5 h-3.5" /> Gabungkan Sekarang
            </button>
          </form>
        )}
      </div>

      {/* Daftar Barang / Empty State */}
      {items.length === 0 ? (
        <div className="glass-card rounded-2xl p-6 text-center space-y-2.5">
          <div className="w-12 h-12 rounded-2xl bg-violet-100 text-violet-600 flex items-center justify-center mx-auto">
            <TrendingUp className="w-6 h-6" />
          </div>
          <h3 className="text-sm font-bold text-slate-900">Belum ada barang yang dipantau</h3>
          <p className="text-xs text-slate-600 leading-relaxed">
            Mulai pantau kenaikan harga dengan salah satu cara berikut:
          </p>
          <ul className="text-[11px] text-slate-600 text-left space-y-1.5 bg-slate-50 border border-indigo-100 rounded-xl p-3">
            <li>• Tambahkan daftar barang di tombol <strong>Barang</strong> pada tab Alokasi.</li>
            <li>• Isi bagian <strong>Rincian barang/jasa</strong> saat mencatat pengeluaran atau scan struk.</li>
            <li>• Catat pembayaran tagihan listrik/WiFi/langganan dari tab <strong>Rutin</strong>.</li>
          </ul>
        </div>
      ) : filteredList.length === 0 ? (
        <div className="glass-card rounded-2xl p-6 text-center space-y-1">
          <p className="text-xs font-bold text-slate-800">Tidak ada barang yang cocok</p>
          <p className="text-[11px] text-slate-600">
            Coba ubah kata kunci pencarian atau filter kategori/status.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {filteredList.map((a) => {
            const cat = a.item.categoryId ? categoryMap[Number(a.item.categoryId)] : null;
            const hasComp = a.prevComparison.hasComparison && a.prevComparison.pct !== null;
            const isUp = hasComp && a.prevComparison.pct > 0;
            const isDown = hasComp && a.prevComparison.pct < 0;

            return (
              <button
                key={a.item.id}
                type="button"
                onClick={() => setSelectedItemId(a.item.id)}
                className="w-full glass-card rounded-2xl p-3.5 text-left space-y-2 active:scale-[0.99] transition"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <h3 className="text-sm font-bold text-slate-900 truncate">{a.item.name}</h3>
                      {a.isAlert && (
                        <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-rose-100 text-rose-600 inline-flex items-center gap-0.5">
                          <AlertTriangle className="w-2.5 h-2.5" /> &gt;{thresholdPct}%
                        </span>
                      )}
                      {a.isVariableBill && (
                        <span className="text-[9px] font-semibold px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200">
                          Tagihan
                        </span>
                      )}
                    </div>
                    <p className="text-[10px] text-slate-600 truncate mt-0.5">
                      {cat?.name || (a.item.type === 'service' ? 'Jasa / Tagihan' : 'Barang')}
                      {a.latestMerchant ? ` • ${a.latestMerchant}` : ''}
                      {a.stats.recordCount > 0 ? ` • ${a.stats.recordCount} catatan` : ''}
                    </p>
                  </div>

                  <div className="text-right shrink-0">
                    <p className="text-sm font-extrabold text-slate-900 num-tabular">
                      {a.latestUnitPrice !== null
                        ? formatRupiah(Math.round(a.latestUnitPrice), hideBalance)
                        : '-'}
                    </p>
                    <p className="text-[10px] text-slate-500">per {a.unit}</p>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 flex-wrap pt-1.5 border-t border-indigo-50">
                  {hasComp ? (
                    <span
                      className={`inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-lg num-tabular ${
                        isUp
                          ? 'bg-rose-50 text-rose-600 border border-rose-200'
                          : isDown
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-slate-50 text-slate-600 border border-indigo-100'
                      }`}
                    >
                      {isUp ? (
                        <TrendingUp className="w-3 h-3" />
                      ) : isDown ? (
                        <TrendingDown className="w-3 h-3" />
                      ) : (
                        <Minus className="w-3 h-3" />
                      )}
                      {isUp
                        ? a.isVariableBill
                          ? 'Tagihan naik'
                          : 'Naik'
                        : isDown
                        ? a.isVariableBill
                          ? 'Tagihan turun'
                          : 'Turun'
                        : 'Tetap'}{' '}
                      {formatPercentId(a.prevComparison.pct, { withSign: false })}
                    </span>
                  ) : (
                    <span className="text-[10px] font-semibold text-slate-500">
                      Belum ada pembanding
                    </span>
                  )}

                  <span className="text-[10px] text-slate-500 num-tabular">
                    {hasComp
                      ? `vs ${shortMonth(a.prevComparison.baselinePeriod)}`
                      : a.latestPeriod
                      ? shortMonth(a.latestPeriod)
                      : 'Belum dibeli'}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Detail Barang Modal */}
      <PriceItemDetailModal
        isOpen={Boolean(selectedAnalysis)}
        onClose={() => setSelectedItemId(null)}
        analysis={selectedAnalysis}
        categories={categories}
        referencePeriod={selectedPeriod}
        thresholdPct={thresholdPct}
        hideBalance={hideBalance}
      />

      {/* Impor Struk Lama Modal */}
      <ReceiptImportModal isOpen={isImportOpen} onClose={() => setIsImportOpen(false)} />
    </div>
  );
}
