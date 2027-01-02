import { useState, useMemo } from 'react';
import {
  ChevronDown, ChevronUp, Plus, Trash2, AlertTriangle, Package, Link2, Sparkles, Store,
} from 'lucide-react';
import { formatRupiah } from '../utils/format';
import {
  ALL_UNIT_OPTIONS, canonicalUnit, convertQty, extractPackInfo, suggestItemMatches,
  getLatestComparablePrice, calcPercentChange, formatPercentId, formatQtyId, normalizeName,
} from '../utils/priceAnalytics';

function computeLineAlert({ item, qty, unit, total, priceRecords, excludeTxId, thresholdPct }) {
  if (!item || !(qty > 0) || !(total > 0)) return null;
  const latest = getLatestComparablePrice(item, priceRecords, { excludeTxId });
  if (!latest || !(latest.unitPrice > 0)) return null;
  const convQty = convertQty(qty, unit || item.unit, latest.unit);
  if (convQty === null || !(convQty > 0)) return null;
  const currentUnitPrice = total / convQty;
  const pct = calcPercentChange(currentUnitPrice, latest.unitPrice);
  if (pct === null || pct <= (Number(thresholdPct) || 10)) return null;
  return {
    pct,
    latestUnitPrice: latest.unitPrice,
    unit: latest.unit,
    label: item.priceTrackingMode === 'variable_bill' ? 'Tagihan naik' : 'Harga satuan naik',
  };
}

/**
 * Bagian opsional "Rincian barang/jasa" untuk input manual di TransactionModal.
 */
export function ManualPriceLinesSection({
  lines,
  onChangeLines,
  merchant,
  onChangeMerchant,
  items,
  priceRecords,
  excludeTxId = null,
  thresholdPct = 10,
  currentTxAmount = 0,
  onApplyTotal,
  defaultOpen = false,
}) {
  const [isOpen, setIsOpen] = useState(defaultOpen || lines.length > 0);
  const expanded = isOpen || lines.length > 0;

  const activeItems = useMemo(
    () =>
      (items || [])
        .filter((it) => !it.archived)
        .sort((a, b) => String(a.name).localeCompare(String(b.name))),
    [items]
  );
  const itemMap = useMemo(
    () => Object.fromEntries((items || []).map((it) => [Number(it.id), it])),
    [items]
  );

  const linesTotal = useMemo(
    () => lines.reduce((sum, l) => sum + (Math.round(Number(l.total) || 0)), 0),
    [lines]
  );

  const addEmptyLine = () => {
    setIsOpen(true);
    onChangeLines([
      ...lines,
      {
        uid: `line-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        itemId: '',
        newName: '',
        itemType: 'goods',
        qty: '1',
        packSize: '',
        unit: 'pcs',
        unitPrice: '',
        total: '',
        saveAlias: false,
      },
    ]);
  };

  const updateLine = (idx, patch) => {
    const next = lines.map((l, i) => (i === idx ? { ...l, ...patch } : l));
    onChangeLines(next);
  };

  const removeLine = (idx) => {
    onChangeLines(lines.filter((_, i) => i !== idx));
  };

  const handleSelectExistingItem = (idx, rawId) => {
    if (!rawId) {
      updateLine(idx, { itemId: '', saveAlias: false });
      return;
    }
    const chosen = itemMap[Number(rawId)];
    if (!chosen) return;
    const latest = getLatestComparablePrice(chosen, priceRecords, { excludeTxId });
    const line = lines[idx];
    const effQty = getEffectiveQty(line);
    const nextUnitPrice = line.unitPrice || (latest ? String(Math.round(latest.unitPrice)) : '');
    const nextTotal =
      line.total ||
      (nextUnitPrice && effQty > 0 ? String(Math.round(Number(nextUnitPrice) * effQty)) : '');

    updateLine(idx, {
      itemId: String(chosen.id),
      newName: '',
      itemType: chosen.type || 'goods',
      unit: chosen.unit || 'pcs',
      unitPrice: nextUnitPrice,
      total: nextTotal,
    });
  };

  const getEffectiveQty = (line) => {
    const q = Number(String(line.qty || '0').replace(',', '.')) || 0;
    const ps = Number(String(line.packSize || '0').replace(',', '.')) || 0;
    if (ps > 0 && q > 0) return q * ps;
    return q;
  };

  const handleQtyOrPackChange = (idx, field, value) => {
    const line = { ...lines[idx], [field]: value };
    const effQty = getEffectiveQty(line);
    const uPrice = Number(line.unitPrice) || 0;
    const tot = Number(line.total) || 0;
    if (effQty > 0) {
      if (uPrice > 0) {
        line.total = String(Math.round(uPrice * effQty));
      } else if (tot > 0) {
        const calc = tot / effQty;
        line.unitPrice = String(
          Math.abs(calc - Math.round(calc)) < 0.01 ? Math.round(calc) : Math.round(calc * 100) / 100
        );
      }
    }
    updateLine(idx, line);
  };

  const handleUnitPriceChange = (idx, rawVal) => {
    const cleaned = rawVal.replace(/\D/g, '');
    const line = lines[idx];
    const effQty = getEffectiveQty(line);
    const u = Number(cleaned) || 0;
    updateLine(idx, {
      unitPrice: cleaned,
      total: u > 0 && effQty > 0 ? String(Math.round(u * effQty)) : '',
    });
  };

  const handleTotalChange = (idx, rawVal) => {
    const cleaned = rawVal.replace(/\D/g, '');
    const line = lines[idx];
    const effQty = getEffectiveQty(line);
    const t = Number(cleaned) || 0;
    let nextUnitPrice = '';
    if (t > 0 && effQty > 0) {
      const calc = t / effQty;
      nextUnitPrice = String(
        Math.abs(calc - Math.round(calc)) < 0.01 ? Math.round(calc) : Math.round(calc * 100) / 100
      );
    }
    updateLine(idx, { total: cleaned, unitPrice: nextUnitPrice });
  };

  const handleNewNameChange = (idx, value) => {
    const pack = extractPackInfo(value);
    const patch = { newName: value, itemId: '' };
    if (pack && !lines[idx].packSize) {
      patch.packSize = String(pack.packSize);
      patch.unit = pack.unit;
    }
    updateLine(idx, patch);
  };

  return (
    <div className="rounded-2xl bg-slate-50 border border-indigo-100 overflow-hidden">
      <button
        type="button"
        onClick={() => setIsOpen((v) => !v)}
        className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left"
      >
        <span className="flex items-center gap-2 min-w-0">
          <Package className="w-4 h-4 text-violet-600 shrink-0" />
          <span className="min-w-0">
            <span className="block text-xs font-bold text-slate-900">
              Rincian barang/jasa{' '}
              <span className="font-medium text-slate-500">(Opsional)</span>
            </span>
            <span className="block text-[10px] text-slate-600 truncate">
              {lines.length > 0
                ? `${lines.length} rincian • Total ${formatRupiah(linesTotal)}`
                : 'Catat harga barang untuk pantau kenaikan & realisasi anggaran'}
            </span>
          </span>
        </span>
        {expanded ? (
          <ChevronUp className="w-4 h-4 text-slate-600 shrink-0" />
        ) : (
          <ChevronDown className="w-4 h-4 text-slate-600 shrink-0" />
        )}
      </button>

      {expanded && (
        <div className="px-3.5 pb-3.5 pt-1 space-y-2.5 border-t border-indigo-100">
          {/* Toko / Penyedia */}
          <div>
            <label className="text-[10px] font-semibold text-slate-600 flex items-center gap-1 mb-1">
              <Store className="w-3 h-3" /> Toko / Penyedia (Opsional)
            </label>
            <input
              type="text"
              placeholder="Contoh: Pasar, Indomaret, Superindo"
              value={merchant}
              onChange={(e) => onChangeMerchant(e.target.value)}
              className="w-full rounded-xl bg-white border border-indigo-100 px-2.5 py-1.5 text-xs text-slate-900 focus:outline-none focus:border-violet-500"
            />
          </div>

          {lines.map((line, idx) => {
            const linkedItem = line.itemId ? itemMap[Number(line.itemId)] : null;
            const suggestions =
              !linkedItem && line.newName.trim().length >= 2
                ? suggestItemMatches(line.newName, activeItems).slice(0, 3)
                : [];
            const effQty = getEffectiveQty(line);
            const totalNum = Number(line.total) || 0;
            const effUnitPrice = effQty > 0 && totalNum > 0 ? totalNum / effQty : 0;
            const alert = computeLineAlert({
              item: linkedItem,
              qty: effQty,
              unit: line.unit,
              total: totalNum,
              priceRecords,
              excludeTxId,
              thresholdPct,
            });

            return (
              <div
                key={line.uid || idx}
                className="rounded-xl bg-white border border-indigo-100 p-2.5 space-y-2"
              >
                <div className="flex items-center justify-between gap-1.5">
                  <select
                    value={line.itemId}
                    onChange={(e) => handleSelectExistingItem(idx, e.target.value)}
                    aria-label="Pilih barang dari master"
                    className="flex-1 min-w-0 rounded-lg bg-slate-50 border border-indigo-100 px-2 py-1.5 text-[11px] font-semibold text-slate-900 focus:outline-none focus:border-violet-500"
                  >
                    <option value="">+ Buat barang/jasa baru...</option>
                    {activeItems.map((it) => (
                      <option key={it.id} value={it.id}>
                        {it.name} ({it.unit})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => removeLine(idx)}
                    className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 shrink-0"
                    aria-label="Hapus rincian"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                {!line.itemId && (
                  <div className="space-y-1.5">
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        placeholder="Nama barang/jasa (mis. Beras 5 kg)"
                        value={line.newName}
                        onChange={(e) => handleNewNameChange(idx, e.target.value)}
                        className="flex-1 min-w-0 rounded-lg bg-slate-50 border border-indigo-100 px-2.5 py-1.5 text-[11px] text-slate-900 focus:outline-none focus:border-violet-500"
                      />
                      <select
                        value={line.itemType}
                        onChange={(e) => updateLine(idx, { itemType: e.target.value })}
                        aria-label="Jenis"
                        className="rounded-lg bg-slate-50 border border-indigo-100 px-2 py-1.5 text-[10px] font-semibold text-slate-700"
                      >
                        <option value="goods">Barang</option>
                        <option value="service">Jasa</option>
                      </select>
                    </div>

                    {suggestions.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1">
                        <span className="text-[10px] text-slate-600">Mirip master:</span>
                        {suggestions.map((s) => (
                          <button
                            key={s.item.id}
                            type="button"
                            onClick={() =>
                              updateLine(idx, {
                                itemId: String(s.item.id),
                                unit: s.item.unit || line.unit,
                                saveAlias:
                                  normalizeName(line.newName) !== normalizeName(s.item.name),
                              })
                            }
                            className="px-2 py-0.5 rounded-md bg-violet-50 border border-violet-200 text-[10px] font-semibold text-violet-700"
                          >
                            {s.item.name}
                            {s.packMismatch ? ' (cek ukuran)' : ''}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Jumlah, Ukuran kemasan (opsional), Satuan */}
                <div className="grid grid-cols-3 gap-1.5">
                  <div>
                    <label className="text-[9px] text-slate-600 block mb-0.5">Jumlah</label>
                    <input
                      type="number"
                      inputMode="decimal"
                      step="any"
                      min="0"
                      value={line.qty}
                      onChange={(e) => handleQtyOrPackChange(idx, 'qty', e.target.value)}
                      className="w-full rounded-lg bg-slate-50 border border-indigo-100 px-2 py-1 text-[11px] font-bold text-slate-900 num-tabular focus:outline-none focus:border-violet-500"
                    />
                  </div>
                  <div>
                    <label className="text-[9px] text-slate-600 block mb-0.5">
                      Isi/kemasan (ops)
                    </label>
                    <input
                      type="number"
                      inputMode="decimal"
                      step="any"
                      min="0"
                      placeholder="mis. 5"
                      value={line.packSize}
                      onChange={(e) => handleQtyOrPackChange(idx, 'packSize', e.target.value)}
                      className="w-full rounded-lg bg-slate-50 border border-indigo-100 px-2 py-1 text-[11px] text-slate-900 num-tabular focus:outline-none focus:border-violet-500"
                    />
                  </div>
                  <div>
                    <label className="text-[9px] text-slate-600 block mb-0.5">Satuan</label>
                    <select
                      value={canonicalUnit(line.unit)}
                      onChange={(e) => updateLine(idx, { unit: e.target.value })}
                      className="w-full rounded-lg bg-slate-50 border border-indigo-100 px-1.5 py-1 text-[11px] text-slate-900 focus:outline-none focus:border-violet-500"
                    >
                      {ALL_UNIT_OPTIONS.map((u) => (
                        <option key={u} value={u}>
                          {u}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Harga Satuan & Total Baris */}
                <div className="grid grid-cols-2 gap-1.5">
                  <div>
                    <label className="text-[9px] text-slate-600 block mb-0.5">
                      Harga / {canonicalUnit(line.unit)} (Rp)
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      placeholder="0"
                      value={line.unitPrice ? Number(line.unitPrice).toLocaleString('id-ID') : ''}
                      onChange={(e) => handleUnitPriceChange(idx, e.target.value)}
                      className="w-full rounded-lg bg-slate-50 border border-indigo-100 px-2 py-1 text-[11px] text-slate-900 num-tabular focus:outline-none focus:border-violet-500"
                    />
                  </div>
                  <div>
                    <label className="text-[9px] text-slate-600 block mb-0.5">
                      Total Baris (Rp)
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      placeholder="0"
                      value={line.total ? Number(line.total).toLocaleString('id-ID') : ''}
                      onChange={(e) => handleTotalChange(idx, e.target.value)}
                      className="w-full rounded-lg bg-slate-50 border border-indigo-100 px-2 py-1 text-[11px] font-bold text-slate-900 num-tabular focus:outline-none focus:border-violet-500"
                    />
                  </div>
                </div>

                {effQty > 0 && effUnitPrice > 0 && (
                  <p className="text-[10px] text-slate-600 text-right num-tabular">
                    Efektif: {formatQtyId(effQty)} {canonicalUnit(line.unit)} @{' '}
                    <strong className="text-slate-800">
                      {formatRupiah(Math.round(effUnitPrice))}/{canonicalUnit(line.unit)}
                    </strong>
                  </p>
                )}

                {alert && (
                  <div className="flex items-start gap-1.5 rounded-lg bg-rose-50 border border-rose-200 px-2 py-1.5 text-[10px] text-rose-600 font-semibold">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>
                      {alert.label} {formatPercentId(alert.pct)} dari terakhir (
                      {formatRupiah(Math.round(alert.latestUnitPrice))}/{alert.unit}).
                    </span>
                  </div>
                )}
              </div>
            );
          })}

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={addEmptyLine}
              className="flex-1 py-2 rounded-xl border border-dashed border-violet-300 text-violet-700 text-[11px] font-bold flex items-center justify-center gap-1 hover:bg-violet-50 transition"
            >
              <Plus className="w-3.5 h-3.5" /> Tambah Barang / Jasa
            </button>
            {linesTotal > 0 && linesTotal !== Number(currentTxAmount) && onApplyTotal && (
              <button
                type="button"
                onClick={() => onApplyTotal(linesTotal)}
                className="px-2.5 py-2 rounded-xl bg-violet-100 text-violet-700 text-[10px] font-bold shrink-0"
              >
                Pakai {formatRupiah(linesTotal)}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Panel pemetaan baris hasil scan struk ke master barang (muncul saat ada scan.items).
 */
export function ScanItemsLinkPanel({
  scanItems,
  mappings,
  onChangeMappings,
  items,
  priceRecords,
  excludeTxId = null,
  thresholdPct = 10,
}) {
  const activeItems = useMemo(
    () =>
      (items || [])
        .filter((it) => !it.archived)
        .sort((a, b) => String(a.name).localeCompare(String(b.name))),
    [items]
  );
  const itemMap = useMemo(
    () => Object.fromEntries((items || []).map((it) => [Number(it.id), it])),
    [items]
  );

  if (!Array.isArray(scanItems) || scanItems.length === 0) return null;

  const updateMap = (idx, patch) => {
    const next = scanItems.map((_, i) => {
      const cur = mappings[i] || {};
      return i === idx ? { ...cur, ...patch } : cur;
    });
    onChangeMappings(next);
  };

  return (
    <div className="rounded-xl bg-indigo-50/70 border border-indigo-100 p-2.5 space-y-2">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-[11px] font-bold text-slate-900 flex items-center gap-1">
            <Link2 className="w-3.5 h-3.5 text-violet-600" /> Sambungkan ke Pantau Harga
          </p>
          <p className="text-[10px] text-slate-600 leading-snug mt-0.5">
            Konfirmasi barang agar riwayat harganya tetap tersimpan meski foto struk dihapus. Harga
            satuan diambil dari harga per baris (diskon total struk & pajak tidak dibagi ke barang).
          </p>
        </div>
      </div>

      <div className="space-y-2">
        {scanItems.map((scanItem, idx) => {
          const m = mappings[idx] || {};
          const rawName = String(scanItem.name || '').trim();
          const suggestions = suggestItemMatches(rawName, activeItems);
          const best = suggestions[0] || null;
          const mode = m.mode || 'new'; // 'existing' | 'new' | 'skip'
          const selectedItem =
            mode === 'existing' && m.itemId ? itemMap[Number(m.itemId)] : null;

          const packSize = Number(String(m.packSize || '').replace(',', '.')) || 0;
          const lineQty = Number(scanItem.qty) > 0 ? Number(scanItem.qty) : 1;
          const effQty = packSize > 0 ? lineQty * packSize : lineQty;
          const lineTotal = Number(scanItem.price) || 0;
          const effUnit = canonicalUnit(m.unit || selectedItem?.unit || 'pcs');
          const effUnitPrice = effQty > 0 && lineTotal > 0 ? lineTotal / effQty : 0;

          const alert = computeLineAlert({
            item: selectedItem,
            qty: effQty,
            unit: effUnit,
            total: lineTotal,
            priceRecords,
            excludeTxId,
            thresholdPct,
          });

          const showAliasOption =
            mode === 'existing' &&
            selectedItem &&
            rawName &&
            normalizeName(rawName) !== normalizeName(selectedItem.name);

          return (
            <div
              key={idx}
              className={`rounded-xl border p-2 space-y-1.5 ${
                mode === 'skip'
                  ? 'bg-slate-50 border-indigo-100 opacity-65'
                  : 'bg-white border-indigo-100'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-bold text-slate-900 truncate">
                  {rawName || `Barang #${idx + 1}`}
                </p>
                <span className="text-[10px] font-bold text-slate-700 num-tabular shrink-0">
                  {formatRupiah(lineTotal)}
                </span>
              </div>

              <select
                value={mode === 'skip' ? '__skip__' : mode === 'existing' ? String(m.itemId || '') : '__new__'}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === '__skip__') {
                    updateMap(idx, { mode: 'skip', itemId: '' });
                  } else if (val === '__new__') {
                    updateMap(idx, { mode: 'new', itemId: '', saveAlias: false });
                  } else {
                    const target = itemMap[Number(val)];
                    updateMap(idx, {
                      mode: 'existing',
                      itemId: val,
                      unit: m.packSize ? effUnit : target?.unit || effUnit,
                      saveAlias:
                        Boolean(target) &&
                        normalizeName(rawName) !== normalizeName(target.name),
                    });
                  }
                }}
                className="w-full rounded-lg bg-slate-50 border border-indigo-100 px-2 py-1 text-[11px] text-slate-900 focus:outline-none focus:border-violet-500"
              >
                <option value="__new__">+ Buat barang baru: {rawName || 'Barang'}</option>
                <option value="__skip__">Lewati (jangan catat ke Pantau Harga)</option>
                {activeItems.map((it) => (
                  <option key={it.id} value={it.id}>
                    Hubungkan ke: {it.name} ({it.unit})
                  </option>
                ))}
              </select>

              {/* Saran kecocokan bila belum dipilih */}
              {mode !== 'skip' && best && String(m.itemId) !== String(best.item.id) && (
                <div className="flex items-center justify-between gap-2 rounded-lg bg-violet-50 border border-violet-200 px-2 py-1">
                  <span className="text-[10px] text-violet-700 flex items-center gap-1 min-w-0">
                    <Sparkles className="w-3 h-3 shrink-0" />
                    <span className="truncate">
                      Mirip <strong>{best.item.name}</strong>
                      {best.packMismatch ? ' (cek ukuran/merek!)' : ''}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      updateMap(idx, {
                        mode: 'existing',
                        itemId: String(best.item.id),
                        unit: m.packSize ? effUnit : best.item.unit || effUnit,
                        saveAlias: normalizeName(rawName) !== normalizeName(best.item.name),
                      })
                    }
                    className="px-2 py-0.5 rounded bg-violet-600 text-white text-[10px] font-bold shrink-0"
                  >
                    Cocokkan
                  </button>
                </div>
              )}

              {mode !== 'skip' && (
                <>
                  <div className="grid grid-cols-2 gap-1.5">
                    <div>
                      <label className="text-[9px] text-slate-600 block mb-0.5">
                        Isi kemasan (opsional)
                      </label>
                      <input
                        type="number"
                        inputMode="decimal"
                        step="any"
                        min="0"
                        placeholder="mis. 5 untuk 5kg"
                        value={m.packSize ?? ''}
                        onChange={(e) => updateMap(idx, { packSize: e.target.value })}
                        className="w-full rounded-lg bg-slate-50 border border-indigo-100 px-2 py-1 text-[10px] text-slate-900 num-tabular"
                      />
                    </div>
                    <div>
                      <label className="text-[9px] text-slate-600 block mb-0.5">Satuan</label>
                      <select
                        value={effUnit}
                        onChange={(e) => updateMap(idx, { unit: e.target.value })}
                        className="w-full rounded-lg bg-slate-50 border border-indigo-100 px-1.5 py-1 text-[10px] text-slate-900"
                      >
                        {ALL_UNIT_OPTIONS.map((u) => (
                          <option key={u} value={u}>
                            {u}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {effQty > 0 && effUnitPrice > 0 && (
                    <p className="text-[9px] text-slate-600 num-tabular">
                      Tercatat: {formatQtyId(effQty)} {effUnit} @{' '}
                      <strong className="text-slate-800">
                        {formatRupiah(Math.round(effUnitPrice))}/{effUnit}
                      </strong>
                    </p>
                  )}

                  {showAliasOption && (
                    <label className="flex items-center gap-1.5 text-[10px] text-slate-700">
                      <input
                        type="checkbox"
                        checked={Boolean(m.saveAlias)}
                        onChange={(e) => updateMap(idx, { saveAlias: e.target.checked })}
                        className="accent-violet-600"
                      />
                      Simpan &ldquo;{rawName}&rdquo; sebagai alias {selectedItem.name}
                    </label>
                  )}

                  {alert && (
                    <div className="flex items-start gap-1.5 rounded-lg bg-rose-50 border border-rose-200 px-2 py-1 text-[10px] text-rose-600 font-semibold">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <span>
                        {alert.label} {formatPercentId(alert.pct)} dari terakhir (
                        {formatRupiah(Math.round(alert.latestUnitPrice))}/{alert.unit}).
                      </span>
                    </div>
                  )}
                </>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
