import { useState, useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { X, ReceiptText, CheckCircle2, Sparkles, AlertTriangle } from 'lucide-react';
import { db, importReceiptPriceLines } from '../db/database';
import { formatRupiah, formatDateShort } from '../utils/format';
import {
  ALL_UNIT_OPTIONS, canonicalUnit, extractPackInfo, suggestItemMatches,
  formatQtyId, normalizeName,
} from '../utils/priceAnalytics';

/**
 * Layar tinjau untuk mengimpor baris barang dari receipts.scan.items lama ke priceRecords.
 * Aman dijalankan berulang kali (idempoten berdasarkan importKey & txId).
 */
export default function ReceiptImportModal({ isOpen, onClose }) {
  const receiptsQuery = useLiveQuery(() => db.receipts.toArray(), []);
  const txQuery = useLiveQuery(() => db.transactions.toArray(), []);
  const itemsQuery = useLiveQuery(() => db.items.toArray(), []);
  const recordsQuery = useLiveQuery(() => db.priceRecords.toArray(), []);

  const [overrides, setOverrides] = useState({});
  const [isImporting, setIsImporting] = useState(false);
  const [resultMsg, setResultMsg] = useState('');

  const items = useMemo(() => (itemsQuery || []).filter((it) => !it.archived), [itemsQuery]);
  const itemMap = useMemo(
    () => Object.fromEntries(items.map((it) => [Number(it.id), it])),
    [items]
  );

  // Kumpulkan baris dari receipts.scan.items yang belum pernah diimpor
  const candidates = useMemo(() => {
    const receipts = receiptsQuery || [];
    const txMap = Object.fromEntries((txQuery || []).map((t) => [Number(t.id), t]));
    const existingImportKeys = new Set();
    const txWithScanRecords = new Set();
    for (const r of recordsQuery || []) {
      if (r.importKey) existingImportKeys.add(r.importKey);
      if (r.txId !== null && r.txId !== undefined && r.source === 'scan') {
        txWithScanRecords.add(Number(r.txId));
      }
    }

    const list = [];
    for (const rec of receipts) {
      const scanItems = rec?.scan?.items;
      if (!Array.isArray(scanItems) || scanItems.length === 0) continue;
      const txId = Number(rec.txId);
      if (txWithScanRecords.has(txId)) continue;
      const tx = txMap[txId];
      const date = tx?.date || rec.scan?.date || '';
      const merchant = rec.scan?.merchant || tx?.note || '';
      const categoryId = tx?.categoryId || null;

      scanItems.forEach((si, idx) => {
        const importKey = `receipt:${txId}:${idx}`;
        if (existingImportKeys.has(importKey)) return;
        const price = Math.round(Number(si.price) || 0);
        if (price <= 0) return;

        const rawName = String(si.name || '').trim() || 'Barang';
        const pack = extractPackInfo(rawName);
        const matches = suggestItemMatches(rawName, items);
        const autoMatch =
          matches[0] && (matches[0].confidence === 'exact' || matches[0].confidence === 'high')
            ? matches[0]
            : null;

        list.push({
          importKey,
          txId,
          date,
          merchant,
          categoryId,
          rawName,
          qty: Number(si.qty) > 0 ? Number(si.qty) : 1,
          price,
          defaultPackSize: pack ? String(pack.packSize) : '',
          defaultUnit: pack ? pack.unit : autoMatch?.item?.unit || 'pcs',
          defaultMode: autoMatch ? 'existing' : 'new',
          defaultItemId: autoMatch ? String(autoMatch.item.id) : '',
          bestSuggestion: matches[0] || null,
        });
      });
    }

    return list.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
  }, [receiptsQuery, txQuery, recordsQuery, items]);

  if (!isOpen) return null;

  const getRowState = (cand) => {
    const ov = overrides[cand.importKey] || {};
    const selected = ov.selected !== undefined ? ov.selected : true;
    const mode = ov.mode || cand.defaultMode;
    const itemId = ov.itemId !== undefined ? ov.itemId : cand.defaultItemId;
    const newItemName = ov.newItemName !== undefined ? ov.newItemName : cand.rawName;
    const packSize = ov.packSize !== undefined ? ov.packSize : cand.defaultPackSize;
    const unit = ov.unit || cand.defaultUnit;
    const linked = mode === 'existing' && itemId ? itemMap[Number(itemId)] : null;
    const saveAlias =
      ov.saveAlias !== undefined
        ? ov.saveAlias
        : Boolean(linked && normalizeName(cand.rawName) !== normalizeName(linked.name));

    return { selected, mode, itemId, newItemName, packSize, unit, saveAlias, linked };
  };

  const patchRow = (key, patch) => {
    setOverrides((prev) => ({
      ...prev,
      [key]: { ...(prev[key] || {}), ...patch },
    }));
  };

  const selectedCount = candidates.filter((c) => getRowState(c).selected).length;

  const handleImport = async () => {
    const entries = [];
    for (const cand of candidates) {
      const st = getRowState(cand);
      if (!st.selected) continue;
      const ps = Number(String(st.packSize || '').replace(',', '.')) || 0;
      const effQty = ps > 0 ? cand.qty * ps : cand.qty;
      const effUnit = canonicalUnit(st.unit || 'pcs');
      entries.push({
        importKey: cand.importKey,
        txId: cand.txId,
        date: cand.date,
        merchant: cand.merchant,
        categoryId: cand.categoryId,
        itemId: st.mode === 'existing' && st.itemId ? Number(st.itemId) : null,
        newItemName: st.mode === 'new' ? st.newItemName.trim() || cand.rawName : '',
        rawLineName: cand.rawName,
        saveAlias: st.saveAlias,
        qty: effQty,
        packSize: ps > 0 ? ps : null,
        packCount: ps > 0 ? cand.qty : null,
        unit: effUnit,
        unitPrice: effQty > 0 ? cand.price / effQty : cand.price,
        total: cand.price,
      });
    }

    if (entries.length === 0) return;
    setIsImporting(true);
    try {
      const { imported, skipped } = await importReceiptPriceLines(entries);
      setResultMsg(
        `Berhasil mengimpor ${imported} baris ke riwayat harga${
          skipped > 0 ? ` (${skipped} dilewati karena sudah ada)` : ''
        }.`
      );
      setOverrides({});
    } finally {
      setIsImporting(false);
    }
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
        <div className="flex items-center justify-between gap-2 px-5 pt-5 pb-3 border-b border-indigo-100 shrink-0">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-1.5">
              <ReceiptText className="w-4 h-4 text-violet-600" /> Impor Struk Lama
            </h2>
            <p className="text-[10px] text-slate-600">
              Tinjau rincian barang dari foto struk lama sebelum disimpan ke riwayat harga.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-indigo-50 text-slate-600 hover:text-slate-900 shrink-0"
            aria-label="Tutup"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="overflow-y-auto px-5 py-4 space-y-3">
          {resultMsg && (
            <div className="flex items-start gap-2 rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs font-semibold text-emerald-700">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{resultMsg}</span>
            </div>
          )}

          <p className="text-[10px] text-slate-600 bg-slate-50 border border-indigo-100 rounded-xl px-3 py-2 leading-relaxed">
            Harga satuan diambil dari harga per baris struk (diskon total struk & pajak tidak
            dibagi ke barang). Impor ini aman dijalankan ulang tanpa membuat data ganda.
          </p>

          {candidates.length === 0 ? (
            <div className="rounded-2xl bg-slate-50 border border-indigo-100 p-6 text-center space-y-1.5">
              <p className="text-xs font-bold text-slate-900">
                Tidak ada baris struk lama yang perlu diimpor
              </p>
              <p className="text-[11px] text-slate-600">
                Semua hasil scan struk sudah masuk ke riwayat harga, atau belum ada foto struk
                dengan rincian barang.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {candidates.map((cand) => {
                const st = getRowState(cand);
                const ps = Number(String(st.packSize || '').replace(',', '.')) || 0;
                const effQty = ps > 0 ? cand.qty * ps : cand.qty;
                const effUnit = canonicalUnit(st.unit || 'pcs');
                const effUnitPrice = effQty > 0 ? cand.price / effQty : cand.price;

                return (
                  <div
                    key={cand.importKey}
                    className={`rounded-2xl border p-3 space-y-2 ${
                      st.selected
                        ? 'bg-white border-indigo-100'
                        : 'bg-slate-50 border-indigo-100 opacity-60'
                    }`}
                  >
                    <label className="flex items-start gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={st.selected}
                        onChange={(e) => patchRow(cand.importKey, { selected: e.target.checked })}
                        className="accent-violet-600 mt-0.5"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-slate-900 truncate">
                            {cand.rawName}
                          </span>
                          <span className="text-xs font-bold text-slate-900 num-tabular shrink-0">
                            {formatRupiah(cand.price)}
                          </span>
                        </div>
                        <p className="text-[10px] text-slate-600 truncate">
                          {cand.date ? formatDateShort(cand.date) : 'Tanpa tanggal'}
                          {cand.merchant ? ` • ${cand.merchant}` : ''}
                        </p>
                      </div>
                    </label>

                    {st.selected && (
                      <div className="space-y-1.5 pl-5">
                        <select
                          value={st.mode === 'existing' ? String(st.itemId || '') : '__new__'}
                          onChange={(e) => {
                            const val = e.target.value;
                            if (val === '__new__') {
                              patchRow(cand.importKey, {
                                mode: 'new',
                                itemId: '',
                                saveAlias: false,
                              });
                            } else {
                              const target = itemMap[Number(val)];
                              patchRow(cand.importKey, {
                                mode: 'existing',
                                itemId: val,
                                unit: st.packSize ? effUnit : target?.unit || effUnit,
                                saveAlias:
                                  Boolean(target) &&
                                  normalizeName(cand.rawName) !== normalizeName(target.name),
                              });
                            }
                          }}
                          className="w-full rounded-lg bg-slate-50 border border-indigo-100 px-2 py-1 text-[11px] text-slate-900"
                        >
                          <option value="__new__">+ Buat barang baru</option>
                          {items.map((it) => (
                            <option key={it.id} value={it.id}>
                              Hubungkan ke: {it.name} ({it.unit})
                            </option>
                          ))}
                        </select>

                        {st.mode === 'new' && (
                          <input
                            type="text"
                            value={st.newItemName}
                            onChange={(e) =>
                              patchRow(cand.importKey, { newItemName: e.target.value })
                            }
                            placeholder="Nama barang master"
                            className="w-full rounded-lg bg-slate-50 border border-indigo-100 px-2 py-1 text-[11px] text-slate-900"
                          />
                        )}

                        {cand.bestSuggestion?.packMismatch && (
                          <p className="text-[10px] text-amber-700 flex items-center gap-1">
                            <AlertTriangle className="w-3 h-3 shrink-0" />
                            Mirip &ldquo;{cand.bestSuggestion.item.name}&rdquo;, tapi ukuran/merek
                            mungkin berbeda.
                          </p>
                        )}

                        {st.mode === 'existing' &&
                          st.linked &&
                          normalizeName(cand.rawName) !== normalizeName(st.linked.name) && (
                            <label className="flex items-center gap-1.5 text-[10px] text-slate-700">
                              <input
                                type="checkbox"
                                checked={st.saveAlias}
                                onChange={(e) =>
                                  patchRow(cand.importKey, { saveAlias: e.target.checked })
                                }
                                className="accent-violet-600"
                              />
                              <Sparkles className="w-3 h-3 text-violet-600 shrink-0" />
                              Simpan &ldquo;{cand.rawName}&rdquo; sebagai alias
                            </label>
                          )}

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
                              placeholder="mis. 5"
                              value={st.packSize}
                              onChange={(e) =>
                                patchRow(cand.importKey, { packSize: e.target.value })
                              }
                              className="w-full rounded-lg bg-slate-50 border border-indigo-100 px-2 py-1 text-[10px] text-slate-900 num-tabular"
                            />
                          </div>
                          <div>
                            <label className="text-[9px] text-slate-600 block mb-0.5">Satuan</label>
                            <select
                              value={effUnit}
                              onChange={(e) => patchRow(cand.importKey, { unit: e.target.value })}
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

                        <p className="text-[10px] text-slate-600 num-tabular">
                          Efektif: {formatQtyId(effQty)} {effUnit} @{' '}
                          <strong className="text-slate-800">
                            {formatRupiah(Math.round(effUnitPrice))}/{effUnit}
                          </strong>
                        </p>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {candidates.length > 0 && (
          <div className="px-5 py-3 border-t border-indigo-100 bg-white shrink-0">
            <button
              type="button"
              disabled={isImporting || selectedCount === 0}
              onClick={handleImport}
              className="w-full py-3 rounded-2xl bg-gradient-to-r from-violet-600 to-indigo-600 text-white text-xs font-bold disabled:opacity-50"
            >
              {isImporting
                ? 'Mengimpor...'
                : `Impor ${selectedCount} Baris ke Riwayat Harga`}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
