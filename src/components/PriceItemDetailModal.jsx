import { useState, useMemo } from 'react';
import {
  X, TrendingUp, TrendingDown, Minus, Store, History, Pencil, Archive, ArchiveRestore,
  AlertTriangle, Tag, Check, Plus,
} from 'lucide-react';
import { updateItem } from '../db/database';
import { formatRupiah, formatDateShort, formatMonthLabel } from '../utils/format';
import {
  ALL_UNIT_OPTIONS, canonicalUnit, formatPercentId, formatQtyId,
  buildMonthlyChartSeries, buildYearlyChartSeries,
} from '../utils/priceAnalytics';

const SOURCE_LABELS = {
  manual: 'Manual',
  scan: 'Scan Struk',
  recurring: 'Tagihan Rutin',
};

function shortMonthLabel(periodKey) {
  if (!periodKey || periodKey.length < 7) return periodKey || '-';
  const [y, m] = periodKey.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('id-ID', {
    month: 'short',
    year: '2-digit',
  });
}

function ChangeBadge({ pct, hasComparison, compact = false }) {
  if (!hasComparison || pct === null || pct === undefined) {
    return (
      <span className="text-[10px] font-semibold text-slate-500">
        Belum ada pembanding
      </span>
    );
  }
  const isUp = pct > 0;
  const isDown = pct < 0;
  return (
    <span
      className={`inline-flex items-center gap-0.5 font-bold num-tabular ${
        compact ? 'text-[11px]' : 'text-xs'
      } ${isUp ? 'text-rose-600' : isDown ? 'text-emerald-700' : 'text-slate-600'}`}
    >
      {isUp ? (
        <TrendingUp className="w-3.5 h-3.5 shrink-0" />
      ) : isDown ? (
        <TrendingDown className="w-3.5 h-3.5 shrink-0" />
      ) : (
        <Minus className="w-3.5 h-3.5 shrink-0" />
      )}
      {isUp ? 'Naik ' : isDown ? 'Turun ' : 'Tetap '}
      {formatPercentId(pct, { withSign: false })}
    </span>
  );
}

/**
 * Grafik harga SVG buatan sendiri dengan celah nyata untuk periode tanpa data (bukan 0).
 */
function PriceSvgChart({ series, unit, hideBalance, chartMode }) {
  const [activeKey, setActiveKey] = useState(null);

  const validValues = series.filter((s) => s.value !== null && s.value > 0).map((s) => s.value);
  const hasAny = validValues.length > 0;
  const hasGaps = series.some((s) => s.value === null);

  const W = 320;
  const H = 128;
  const padX = 16;
  const padTop = 16;
  const padBottom = 24;
  const plotW = W - padX * 2;
  const plotH = H - padTop - padBottom;

  const minVal = hasAny ? Math.min(...validValues) : 0;
  const maxVal = hasAny ? Math.max(...validValues) : 0;
  const range = maxVal - minVal;
  // Tambahkan sedikit margin vertikal agar titik datar berada di tengah grafik
  const yMin = range > 0 ? Math.max(0, minVal - range * 0.12) : Math.max(0, minVal * 0.85);
  const yMax = range > 0 ? maxVal + range * 0.12 : maxVal * 1.15 || 1;
  const span = yMax - yMin || 1;

  const points = series.map((pt, idx) => {
    const x =
      series.length <= 1 ? W / 2 : padX + (idx * plotW) / (series.length - 1);
    const y =
      pt.value === null
        ? null
        : padTop + (1 - (pt.value - yMin) / span) * plotH;
    return { ...pt, x, y, idx };
  });

  // Pisahkan segmen garis setiap kali ada periode kosong (null) agar muncul celah
  const segments = [];
  let currentSeg = [];
  for (const pt of points) {
    if (pt.y === null) {
      if (currentSeg.length >= 2) segments.push(currentSeg);
      currentSeg = [];
    } else {
      currentSeg.push(pt);
    }
  }
  if (currentSeg.length >= 2) segments.push(currentSeg);

  const defaultSelected = [...points].reverse().find((p) => p.value !== null) || null;
  const selectedPoint =
    (activeKey ? points.find((p) => p.key === activeKey && p.value !== null) : null) ||
    defaultSelected;

  if (!hasAny) {
    return (
      <div className="rounded-xl bg-slate-50 border border-indigo-100 p-4 text-center text-xs text-slate-600">
        Belum ada data harga untuk ditampilkan pada grafik ini.
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {/* Info titik aktif */}
      {selectedPoint && (
        <div className="flex items-center justify-between gap-2 rounded-xl bg-indigo-50/70 border border-indigo-100 px-3 py-1.5 text-[11px]">
          <span className="font-semibold text-slate-700">
            {chartMode === 'yearly'
              ? `Tahun ${selectedPoint.key}`
              : formatMonthLabel(selectedPoint.key)}
          </span>
          <span className="font-bold text-violet-700 num-tabular">
            {formatRupiah(Math.round(selectedPoint.value), hideBalance)}/{unit}
            <span className="text-[10px] font-medium text-slate-600 ml-1">
              ({selectedPoint.count}x)
            </span>
          </span>
        </div>
      )}

      {/* Rentang label atas/bawah */}
      <div className="flex items-center justify-between text-[10px] text-slate-500 num-tabular px-0.5">
        <span>Tertinggi: {formatRupiah(Math.round(maxVal), hideBalance)}</span>
        <span>Terendah: {formatRupiah(Math.round(minVal), hideBalance)}</span>
      </div>

      <div className="rounded-xl bg-slate-50 border border-indigo-100 p-2">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-32 overflow-visible">
          {/* Garis bantu horizontal */}
          <line
            x1={padX}
            y1={padTop}
            x2={W - padX}
            y2={padTop}
            stroke="currentColor"
            className="text-indigo-200"
            strokeDasharray="3 3"
            strokeWidth="1"
          />
          <line
            x1={padX}
            y1={padTop + plotH / 2}
            x2={W - padX}
            y2={padTop + plotH / 2}
            stroke="currentColor"
            className="text-indigo-200"
            strokeDasharray="3 3"
            strokeWidth="1"
          />
          <line
            x1={padX}
            y1={padTop + plotH}
            x2={W - padX}
            y2={padTop + plotH}
            stroke="currentColor"
            className="text-indigo-200"
            strokeWidth="1"
          />

          {/* Segmen garis terputus untuk celah */}
          {segments.map((seg, sIdx) => (
            <polyline
              key={sIdx}
              points={seg.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}
              fill="none"
              stroke="#7c5cff"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ))}

          {/* Titik data (hanya untuk periode yang punya data) */}
          {points.map((pt) => {
            if (pt.y === null) return null;
            const isSel = selectedPoint?.key === pt.key;
            return (
              <g
                key={pt.key}
                onClick={() => setActiveKey(pt.key)}
                className="cursor-pointer"
              >
                <circle cx={pt.x} cy={pt.y} r="10" fill="transparent" />
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={isSel ? '5' : '3.5'}
                  fill={isSel ? '#7c5cff' : '#ffffff'}
                  stroke="#7c5cff"
                  strokeWidth="2.2"
                />
              </g>
            );
          })}

          {/* Label sumbu X */}
          {points.map((pt, idx) => {
            const showLabel =
              series.length <= 6 ||
              idx === 0 ||
              idx === series.length - 1 ||
              idx % 3 === 0;
            if (!showLabel) return null;
            const label =
              chartMode === 'yearly'
                ? pt.key
                : new Date(Number(pt.key.slice(0, 4)), Number(pt.key.slice(5, 7)) - 1, 1)
                    .toLocaleDateString('id-ID', { month: 'short' });
            return (
              <text
                key={`lbl-${pt.key}`}
                x={pt.x}
                y={H - 5}
                textAnchor="middle"
                fontSize="9"
                fill="currentColor"
                className="text-slate-500"
              >
                {label}
              </text>
            );
          })}
        </svg>
      </div>

      {hasGaps && (
        <p className="text-[10px] text-slate-600">
          Celah pada grafik menandakan periode tanpa data pembelian (bukan Rp 0). Ketuk titik untuk
          melihat rinciannya.
        </p>
      )}
    </div>
  );
}

export default function PriceItemDetailModal({
  isOpen,
  onClose,
  analysis,
  categories = [],
  referencePeriod,
  thresholdPct = 10,
  hideBalance = false,
}) {
  const [chartMode, setChartMode] = useState('monthly'); // 'monthly' | 'yearly'
  const [isEditing, setIsEditing] = useState(false);
  const [editName, setEditName] = useState('');
  const [editType, setEditType] = useState('goods');
  const [editUnit, setEditUnit] = useState('pcs');
  const [editCategoryId, setEditCategoryId] = useState('');
  const [editTrackingMode, setEditTrackingMode] = useState('unit_price');
  const [editAliases, setEditAliases] = useState([]);
  const [newAliasInput, setNewAliasInput] = useState('');
  const [editError, setEditError] = useState('');

  const item = analysis?.item || null;
  const expenseCategories = useMemo(
    () => categories.filter((c) => c.type === 'expense'),
    [categories]
  );
  const categoryName = useMemo(() => {
    if (!item?.categoryId) return 'Tanpa kategori';
    return categories.find((c) => Number(c.id) === Number(item.categoryId))?.name || 'Tanpa kategori';
  }, [categories, item]);

  const monthlySeries = useMemo(() => {
    if (!analysis) return [];
    const endKey = referencePeriod || analysis.latestPeriod;
    return buildMonthlyChartSeries(analysis.byPeriod, endKey, 12);
  }, [analysis, referencePeriod]);

  const yearlySeries = useMemo(() => {
    if (!analysis) return [];
    return buildYearlyChartSeries(analysis.byYear, analysis.sortedYears);
  }, [analysis]);

  if (!isOpen || !analysis || !item) return null;

  const openEdit = () => {
    setEditName(item.name || '');
    setEditType(item.type || 'goods');
    setEditUnit(item.unit || 'pcs');
    setEditCategoryId(item.categoryId ? String(item.categoryId) : '');
    setEditTrackingMode(item.priceTrackingMode || 'unit_price');
    setEditAliases(Array.isArray(item.aliases) ? [...item.aliases] : []);
    setNewAliasInput('');
    setEditError('');
    setIsEditing(true);
  };

  const handleAddAliasChip = () => {
    const val = newAliasInput.trim();
    if (!val) return;
    if (!editAliases.some((a) => a.toLowerCase() === val.toLowerCase())) {
      setEditAliases([...editAliases, val]);
    }
    setNewAliasInput('');
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editName.trim()) {
      setEditError('Nama barang/jasa wajib diisi.');
      return;
    }
    try {
      await updateItem(item.id, {
        name: editName.trim(),
        type: editType,
        unit: canonicalUnit(editUnit || 'pcs'),
        categoryId: editCategoryId ? Number(editCategoryId) : null,
        priceTrackingMode: editTrackingMode,
        aliases: editAliases,
      });
      setIsEditing(false);
    } catch (err) {
      setEditError(err.message || 'Gagal memperbarui data barang.');
    }
  };

  const handleToggleArchive = async () => {
    await updateItem(item.id, { archived: !item.archived });
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-sm flex items-end md:items-center justify-center"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-white rounded-t-3xl md:rounded-3xl border-t md:border border-indigo-100 max-h-[92vh] flex flex-col animate-sheet overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-2 px-5 pt-5 pb-3 border-b border-indigo-100 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <h2 className="text-base font-bold text-slate-900 truncate">{item.name}</h2>
              <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-indigo-50 text-violet-700">
                {item.type === 'service' ? 'Jasa' : 'Barang'}
              </span>
              {analysis.isVariableBill && (
                <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200">
                  Tagihan Variabel
                </span>
              )}
            </div>
            <p className="text-[10px] text-slate-600 mt-0.5">
              {categoryName} • Satuan: {analysis.unit}
              {item.archived ? ' • Diarsipkan' : ''}
            </p>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={openEdit}
              className="p-2 rounded-xl bg-indigo-50 text-violet-700 hover:bg-indigo-100"
              aria-label="Edit Barang"
            >
              <Pencil className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleToggleArchive}
              className="p-2 rounded-xl bg-indigo-50 text-slate-600 hover:text-amber-700"
              aria-label={item.archived ? 'Aktifkan' : 'Arsipkan'}
              title={item.archived ? 'Aktifkan kembali' : 'Arsipkan'}
            >
              {item.archived ? (
                <ArchiveRestore className="w-4 h-4" />
              ) : (
                <Archive className="w-4 h-4" />
              )}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl bg-indigo-50 text-slate-600 hover:text-slate-900"
              aria-label="Tutup"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="overflow-y-auto px-5 py-4 space-y-4">
          {/* Form Edit Master & Alias */}
          {isEditing && (
            <form
              onSubmit={handleSaveEdit}
              className="rounded-2xl bg-slate-50 border border-violet-200 p-3.5 space-y-3"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-slate-900">Edit Master Barang & Alias</h3>
                <button
                  type="button"
                  onClick={() => setIsEditing(false)}
                  className="text-[11px] font-semibold text-slate-600"
                >
                  Batal
                </button>
              </div>

              <div>
                <label className="text-[10px] font-semibold text-slate-600 block mb-1">Nama</label>
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full rounded-xl bg-white border border-indigo-100 px-3 py-2 text-xs text-slate-900"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] font-semibold text-slate-600 block mb-1">Jenis</label>
                  <select
                    value={editType}
                    onChange={(e) => setEditType(e.target.value)}
                    className="w-full rounded-xl bg-white border border-indigo-100 px-2.5 py-2 text-xs text-slate-900"
                  >
                    <option value="goods">Barang</option>
                    <option value="service">Jasa / Tagihan</option>
                  </select>
                </div>
                <div>
                  <label className="text-[10px] font-semibold text-slate-600 block mb-1">Satuan</label>
                  <select
                    value={canonicalUnit(editUnit)}
                    onChange={(e) => setEditUnit(e.target.value)}
                    className="w-full rounded-xl bg-white border border-indigo-100 px-2.5 py-2 text-xs text-slate-900"
                  >
                    {ALL_UNIT_OPTIONS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] font-semibold text-slate-600 block mb-1">
                    Kategori
                  </label>
                  <select
                    value={editCategoryId}
                    onChange={(e) => setEditCategoryId(e.target.value)}
                    className="w-full rounded-xl bg-white border border-indigo-100 px-2.5 py-2 text-xs text-slate-900"
                  >
                    <option value="">Tanpa kategori</option>
                    {expenseCategories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-[10px] font-semibold text-slate-600 block mb-1">
                    Mode Pantauan
                  </label>
                  <select
                    value={editTrackingMode}
                    onChange={(e) => setEditTrackingMode(e.target.value)}
                    className="w-full rounded-xl bg-white border border-indigo-100 px-2.5 py-2 text-xs text-slate-900"
                  >
                    <option value="unit_price">Harga Satuan</option>
                    <option value="variable_bill">Tagihan Variabel</option>
                  </select>
                </div>
              </div>

              {/* Kelola Alias */}
              <div className="space-y-1.5">
                <label className="text-[10px] font-semibold text-slate-600 block">
                  Alias Struk / Nama Lain
                </label>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    placeholder="Contoh: MINYAK GRG 2L"
                    value={newAliasInput}
                    onChange={(e) => setNewAliasInput(e.target.value)}
                    className="flex-1 rounded-xl bg-white border border-indigo-100 px-2.5 py-1.5 text-xs text-slate-900"
                  />
                  <button
                    type="button"
                    onClick={handleAddAliasChip}
                    className="px-2.5 py-1.5 rounded-xl bg-violet-100 text-violet-700 text-xs font-bold flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" /> Tambah
                  </button>
                </div>
                {editAliases.length > 0 && (
                  <div className="flex flex-wrap gap-1 pt-0.5">
                    {editAliases.map((al, i) => (
                      <span
                        key={`${al}-${i}`}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white border border-indigo-100 text-[10px] text-slate-700"
                      >
                        {al}
                        <button
                          type="button"
                          onClick={() => setEditAliases(editAliases.filter((_, idx) => idx !== i))}
                          className="text-rose-500 hover:text-rose-700"
                          aria-label={`Hapus alias ${al}`}
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {editError && <p className="text-[11px] text-rose-600">{editError}</p>}

              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1"
              >
                <Check className="w-4 h-4" /> Simpan Perubahan
              </button>
            </form>
          )}

          {/* Harga Terakhir + Peringatan */}
          <div className="rounded-2xl bg-slate-50 border border-indigo-100 p-4 space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-[10px] text-slate-600">
                  {analysis.isVariableBill ? 'Nominal Tagihan Terakhir' : 'Harga Satuan Terakhir'}
                </p>
                <p className="text-xl font-extrabold text-slate-900 num-tabular mt-0.5">
                  {analysis.latestUnitPrice !== null
                    ? `${formatRupiah(Math.round(analysis.latestUnitPrice), hideBalance)}/${analysis.unit}`
                    : 'Belum ada data'}
                </p>
                {analysis.latestPeriod && (
                  <p className="text-[10px] text-slate-600 mt-0.5">
                    Periode {formatMonthLabel(analysis.latestPeriod)}
                    {analysis.latestMerchant ? ` • ${analysis.latestMerchant}` : ''}
                  </p>
                )}
              </div>
              {analysis.isAlert && (
                <span className="text-[10px] font-bold px-2 py-1 rounded-xl bg-rose-100 text-rose-600 border border-rose-200 inline-flex items-center gap-1 shrink-0">
                  <AlertTriangle className="w-3 h-3" /> &gt;{thresholdPct}%
                </span>
              )}
            </div>

            {analysis.isAlert && (
              <p className="text-[11px] text-rose-600 bg-rose-50 border border-rose-200 rounded-xl px-3 py-1.5 font-medium">
                Terjadi <strong>{analysis.changeLabel}</strong>{' '}
                {formatPercentId(analysis.prevComparison.pct)} dibanding{' '}
                {shortMonthLabel(analysis.prevComparison.baselinePeriod)}, melebihi batas peringatan{' '}
                {thresholdPct}%.
              </p>
            )}

            {Array.isArray(item.aliases) && item.aliases.length > 0 && (
              <div className="flex items-center gap-1 flex-wrap pt-1">
                <Tag className="w-3 h-3 text-slate-500 shrink-0" />
                {item.aliases.map((al, i) => (
                  <span
                    key={`${al}-${i}`}
                    className="text-[10px] px-1.5 py-0.5 rounded bg-white border border-indigo-100 text-slate-600"
                  >
                    {al}
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* 3 Kartu Perbandingan */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div className="rounded-xl bg-white border border-indigo-100 p-2.5 space-y-1">
              <p className="text-[10px] font-semibold text-slate-600">
                {analysis.prevComparison.hasComparison
                  ? analysis.prevComparison.isImmediatePrev
                    ? 'vs Bulan Lalu'
                    : `vs ${shortMonthLabel(analysis.prevComparison.baselinePeriod)}`
                  : 'vs Bulan Lalu'}
              </p>
              <ChangeBadge
                pct={analysis.prevComparison.pct}
                hasComparison={analysis.prevComparison.hasComparison}
                compact
              />
              {analysis.prevComparison.hasComparison && (
                <p className="text-[10px] text-slate-500 num-tabular">
                  {formatRupiah(Math.round(analysis.prevComparison.baselinePrice), hideBalance)}/
                  {analysis.unit}
                </p>
              )}
            </div>

            <div className="rounded-xl bg-white border border-indigo-100 p-2.5 space-y-1">
              <p className="text-[10px] font-semibold text-slate-600">
                {analysis.yoyComparison.hasComparison
                  ? `vs ${shortMonthLabel(analysis.yoyComparison.baselinePeriod)}`
                  : 'vs Tahun Lalu'}
              </p>
              <ChangeBadge
                pct={analysis.yoyComparison.pct}
                hasComparison={analysis.yoyComparison.hasComparison}
                compact
              />
              {analysis.yoyComparison.hasComparison && (
                <p className="text-[10px] text-slate-500 num-tabular">
                  {formatRupiah(Math.round(analysis.yoyComparison.baselinePrice), hideBalance)}/
                  {analysis.unit}
                </p>
              )}
            </div>

            <div className="rounded-xl bg-white border border-indigo-100 p-2.5 space-y-1">
              <p className="text-[10px] font-semibold text-slate-600">
                {analysis.sinceFirstComparison.hasComparison
                  ? `Sejak ${shortMonthLabel(analysis.sinceFirstComparison.baselinePeriod)}`
                  : 'Sejak Awal'}
              </p>
              <ChangeBadge
                pct={analysis.sinceFirstComparison.pct}
                hasComparison={analysis.sinceFirstComparison.hasComparison}
                compact
              />
              {analysis.sinceFirstComparison.hasComparison && (
                <p className="text-[10px] text-slate-500 num-tabular">
                  {formatRupiah(Math.round(analysis.sinceFirstComparison.baselinePrice), hideBalance)}
                  /{analysis.unit}
                </p>
              )}
            </div>
          </div>

          {/* Grafik Harga Bulanan & Tahunan */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold text-slate-900">
                Grafik {analysis.isVariableBill ? 'Tagihan' : 'Harga'}
              </h3>
              <div className="grid grid-cols-2 gap-1 p-0.5 rounded-xl bg-slate-50 border border-indigo-100">
                <button
                  type="button"
                  onClick={() => setChartMode('monthly')}
                  className={`px-2.5 py-1 rounded-lg text-[10px] font-bold transition ${
                    chartMode === 'monthly' ? 'bg-violet-600 text-white' : 'text-slate-600'
                  }`}
                >
                  Bulanan
                </button>
                <button
                  type="button"
                  onClick={() => setChartMode('yearly')}
                  className={`px-2.5 py-1 rounded-lg text-[10px] font-bold transition ${
                    chartMode === 'yearly' ? 'bg-violet-600 text-white' : 'text-slate-600'
                  }`}
                >
                  Tahunan
                </button>
              </div>
            </div>

            <PriceSvgChart
              series={chartMode === 'yearly' ? yearlySeries : monthlySeries}
              unit={analysis.unit}
              hideBalance={hideBalance}
              chartMode={chartMode}
            />

            {analysis.stats.incompatibleCount > 0 && (
              <p className="text-[10px] text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-2.5 py-1.5">
                {analysis.stats.incompatibleCount} catatan bersatuan berbeda (tidak setara dengan{' '}
                {analysis.unit}) tidak dimasukkan ke perbandingan agar tetap akurat.
              </p>
            )}
          </section>

          {/* Statistik Terendah / Rata-rata / Tertinggi */}
          <div className="grid grid-cols-3 gap-1.5">
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-2">
              <p className="text-[10px] font-semibold text-emerald-700">Terendah</p>
              <p className="text-[11px] font-extrabold text-emerald-700 num-tabular mt-0.5 break-all">
                {analysis.stats.minPrice !== null
                  ? formatRupiah(Math.round(analysis.stats.minPrice), hideBalance)
                  : '-'}
              </p>
            </div>
            <div className="rounded-xl bg-indigo-50 border border-indigo-100 p-2">
              <p className="text-[10px] font-semibold text-violet-700">Rata-rata</p>
              <p className="text-[11px] font-extrabold text-slate-900 num-tabular mt-0.5 break-all">
                {analysis.stats.avgPrice !== null
                  ? formatRupiah(Math.round(analysis.stats.avgPrice), hideBalance)
                  : '-'}
              </p>
            </div>
            <div className="rounded-xl bg-rose-50 border border-rose-200 p-2">
              <p className="text-[10px] font-semibold text-rose-600">Tertinggi</p>
              <p className="text-[11px] font-extrabold text-rose-600 num-tabular mt-0.5 break-all">
                {analysis.stats.maxPrice !== null
                  ? formatRupiah(Math.round(analysis.stats.maxPrice), hideBalance)
                  : '-'}
              </p>
            </div>
          </div>

          {/* Perbandingan Antar Toko */}
          {analysis.merchantStats.length > 0 && (
            <section className="space-y-2">
              <h3 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                <Store className="w-3.5 h-3.5 text-violet-600" /> Perbandingan Antar Toko
              </h3>
              <div className="space-y-1.5">
                {analysis.merchantStats.map((ms, idx) => (
                  <div
                    key={ms.merchant}
                    className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 border border-indigo-100 px-3 py-2"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <p className="text-xs font-bold text-slate-900">{ms.merchant}</p>
                        {idx === 0 && analysis.merchantStats.length >= 2 && (
                          <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700 shrink-0">
                            Termurah
                          </span>
                        )}
                      </div>
                      <p className="text-[10px] text-slate-600">
                        {ms.count}x catatan • Terakhir {formatDateShort(ms.latestDate)}
                      </p>
                    </div>
                    <div className="text-right shrink-0 num-tabular">
                      <p className="text-xs font-bold text-slate-900">
                        {formatRupiah(Math.round(ms.avgUnitPrice), hideBalance)}/{analysis.unit}
                      </p>
                      <p className="text-[10px] text-slate-600">
                        Terakhir {formatRupiah(Math.round(ms.latestPrice), hideBalance)}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Riwayat Pembelian */}
          <section className="space-y-2">
            <h3 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
              <History className="w-3.5 h-3.5 text-violet-600" /> Riwayat Pembelian (
              {analysis.records.length})
            </h3>
            {analysis.records.length === 0 ? (
              <p className="text-xs text-slate-600 rounded-xl bg-slate-50 border border-indigo-100 p-3 text-center">
                Belum ada riwayat pembelian tercatat untuk barang ini.
              </p>
            ) : (
              <div className="space-y-1.5">
                {analysis.records.map((rec) => (
                  <div
                    key={rec.id}
                    className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 border border-indigo-100 px-3 py-2"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 num-tabular">
                        {formatRupiah(Math.round(rec.normalizedUnitPrice), hideBalance)}/
                        {analysis.unit}
                      </p>
                      <p className="text-[10px] text-slate-600 truncate">
                        {formatDateShort(rec.date)} • {formatQtyId(rec.qty)} {rec.unit}
                        {rec.merchant ? ` • ${rec.merchant}` : ''}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-xs font-bold text-slate-800 num-tabular">
                        {formatRupiah(rec.total, hideBalance)}
                      </p>
                      <span className="text-[9px] font-semibold px-1.5 py-0.5 rounded bg-white border border-indigo-100 text-slate-600">
                        {SOURCE_LABELS[rec.source] || 'Manual'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
