import { useState, useMemo, createElement } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  X, Plus, Package, Pencil, Trash2, Archive, ArchiveRestore, AlertTriangle, Copy, Check,
} from 'lucide-react';
import {
  db, createItem, updateItem, addBudgetItem, updateBudgetItem, deleteBudgetItem, copyBudgetItems,
  normalizeItemName,
} from '../db/database';
import { formatRupiah, getIcon } from '../utils/format';
import {
  getPeriodRange, shiftMonthKey, formatPeriodPickerLabel, formatPeriodRangeLabel,
} from '../utils/period';
import {
  GOODS_UNIT_OPTIONS, SERVICE_UNIT_OPTIONS, convertQty, canonicalUnit, formatQtyId,
} from '../utils/priceAnalytics';

function formatNumInput(v) {
  return v ? Number(v).toLocaleString('id-ID') : '';
}

export default function BudgetItemsSheet({
  isOpen,
  onClose,
  category,
  budgetAmount = 0,
  budgetSpent = 0,
  periodKey,
  startDay = 1,
  hideBalance = false,
}) {
  const categoryId = category?.id ? Number(category.id) : null;
  const periodRange = useMemo(
    () => (periodKey ? getPeriodRange(periodKey, startDay) : { start: '', end: '' }),
    [periodKey, startDay]
  );
  const prevPeriod = useMemo(
    () => (periodKey ? shiftMonthKey(periodKey, -1) : ''),
    [periodKey]
  );

  const itemsQuery = useLiveQuery(() => db.items.toArray(), []);
  const budgetItemsQuery = useLiveQuery(
    () =>
      categoryId && periodKey
        ? db.budgetItems.where('[month+categoryId]').equals([periodKey, categoryId]).toArray()
        : Promise.resolve([]),
    [periodKey, categoryId]
  );
  const periodPriceRecordsQuery = useLiveQuery(
    () =>
      periodRange.start && periodRange.end
        ? db.priceRecords
            .where('date')
            .between(periodRange.start, periodRange.end, true, true)
            .toArray()
        : Promise.resolve([]),
    [periodRange.start, periodRange.end]
  );
  const allPriceRecordsQuery = useLiveQuery(() => db.priceRecords.toArray(), []);
  const prevBudgetItemsCount = useLiveQuery(
    () =>
      categoryId && prevPeriod
        ? db.budgetItems
            .where('[month+categoryId]')
            .equals([prevPeriod, categoryId])
            .filter((bi) => !bi.archived)
            .count()
        : Promise.resolve(0),
    [prevPeriod, categoryId]
  );

  const [showArchived, setShowArchived] = useState(false);
  const [formMode, setFormMode] = useState(null); // null | 'add' | 'edit'
  const [editingRow, setEditingRow] = useState(null);
  const [addSource, setAddSource] = useState('new'); // 'new' | 'existing'
  const [selectedMasterId, setSelectedMasterId] = useState('');
  const [nameInput, setNameInput] = useState('');
  const [typeInput, setTypeInput] = useState('goods');
  const [unitInput, setUnitInput] = useState('pcs');
  const [qtyInput, setQtyInput] = useState('1');
  const [priceInput, setPriceInput] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);

  const items = useMemo(() => itemsQuery || [], [itemsQuery]);
  const budgetItems = useMemo(() => budgetItemsQuery || [], [budgetItemsQuery]);
  const periodPriceRecords = useMemo(
    () => periodPriceRecordsQuery || [],
    [periodPriceRecordsQuery]
  );
  const allPriceRecords = useMemo(() => allPriceRecordsQuery || [], [allPriceRecordsQuery]);

  const itemMap = useMemo(
    () => Object.fromEntries(items.map((it) => [Number(it.id), it])),
    [items]
  );

  // Harga satuan terbaru per master item (untuk prefill perkiraan harga saat pilih barang)
  const latestUnitPriceByItem = useMemo(() => {
    const map = {};
    const sorted = [...allPriceRecords].sort(
      (a, b) =>
        String(b.date || '').localeCompare(String(a.date || '')) ||
        String(b.createdAt || '').localeCompare(String(a.createdAt || ''))
    );
    for (const rec of sorted) {
      const id = Number(rec.itemId);
      if (map[id]) continue;
      const master = itemMap[id];
      const targetUnit = master?.unit || rec.unit || 'pcs';
      const converted = convertQty(rec.qty, rec.unit, targetUnit);
      if (converted && converted > 0 && Number(rec.total) > 0) {
        map[id] = Math.round(Number(rec.total) / converted);
      } else if (Number(rec.unitPrice) > 0) {
        map[id] = Math.round(Number(rec.unitPrice));
      }
    }
    return map;
  }, [allPriceRecords, itemMap]);

  // Hitung realisasi periode ini per itemId dari priceRecords
  const rowsWithRealization = useMemo(() => {
    const recordsByItem = {};
    for (const rec of periodPriceRecords) {
      const id = Number(rec.itemId);
      if (!recordsByItem[id]) recordsByItem[id] = [];
      recordsByItem[id].push(rec);
    }

    return budgetItems
      .map((bi) => {
        const master = itemMap[Number(bi.itemId)];
        const planUnit = bi.unit || master?.unit || 'pcs';
        const plannedQty = Number(bi.plannedQty) || 0;
        const estUnitPrice = Number(bi.estimatedUnitPrice) || 0;
        const plannedTotal = Math.round(plannedQty * estUnitPrice);
        const recs = recordsByItem[Number(bi.itemId)] || [];

        let realizedTotal = 0;
        let realizedQty = 0;
        let hasIncompatibleUnit = false;
        for (const r of recs) {
          realizedTotal += Number(r.total) || 0;
          const conv = convertQty(r.qty, r.unit, planUnit);
          if (conv !== null) {
            realizedQty += conv;
          } else {
            hasIncompatibleUnit = true;
          }
        }

        const pctRupiah = plannedTotal > 0 ? (realizedTotal / plannedTotal) * 100 : 0;
        const pctQty = plannedQty > 0 && !hasIncompatibleUnit ? (realizedQty / plannedQty) * 100 : 0;

        return {
          ...bi,
          master,
          name: master?.name || 'Barang terhapus',
          type: master?.type || 'goods',
          planUnit,
          plannedQty,
          estUnitPrice,
          plannedTotal,
          realizedTotal,
          realizedQty,
          realizedCount: recs.length,
          hasIncompatibleUnit,
          pctRupiah,
          pctQty,
        };
      })
      .sort((a, b) => {
        if (Boolean(a.archived) !== Boolean(b.archived)) return a.archived ? 1 : -1;
        return String(a.name).localeCompare(String(b.name));
      });
  }, [budgetItems, itemMap, periodPriceRecords]);

  const activeRows = useMemo(
    () => rowsWithRealization.filter((r) => !r.archived),
    [rowsWithRealization]
  );
  const archivedRows = useMemo(
    () => rowsWithRealization.filter((r) => r.archived),
    [rowsWithRealization]
  );
  const visibleRows = showArchived ? rowsWithRealization : activeRows;

  // Master barang yang tersedia (belum aktif di anggaran kategori+periode ini)
  const existingItemIdsInBudget = useMemo(
    () => new Set(activeRows.map((r) => Number(r.itemId))),
    [activeRows]
  );
  const availableMasterItems = useMemo(
    () =>
      items
        .filter((it) => !it.archived && !existingItemIdsInBudget.has(Number(it.id)))
        .sort((a, b) => {
          const aSameCat = Number(a.categoryId) === categoryId ? 0 : 1;
          const bSameCat = Number(b.categoryId) === categoryId ? 0 : 1;
          return aSameCat - bSameCat || String(a.name).localeCompare(String(b.name));
        }),
    [items, existingItemIdsInBudget, categoryId]
  );

  // Saran master barang saat mengetik nama baru (hindari duplikat tidak sengaja)
  const matchingMasters = useMemo(() => {
    const q = normalizeItemName(nameInput);
    if (!q || q.length < 2) return [];
    return items
      .filter((it) => !it.archived)
      .filter((it) => {
        const norm = it.normalizedName || normalizeItemName(it.name);
        if (norm.includes(q) || q.includes(norm)) return true;
        return (it.aliases || []).some((al) => normalizeItemName(al).includes(q));
      })
      .slice(0, 4);
  }, [items, nameInput]);

  if (!isOpen || !category) return null;

  const totalPlanned = activeRows.reduce((s, r) => s + r.plannedTotal, 0);
  const totalRealizedItems = activeRows.reduce((s, r) => s + r.realizedTotal, 0);
  const exceedsBudget = budgetAmount > 0 && totalPlanned > budgetAmount;
  const budgetRemaining = budgetAmount - budgetSpent;

  const resetForm = () => {
    setFormMode(null);
    setEditingRow(null);
    setError('');
  };

  const openAddForm = () => {
    setEditingRow(null);
    setError('');
    setConfirmDeleteId(null);
    if (availableMasterItems.length > 0) {
      setAddSource('new');
      const first = availableMasterItems[0];
      setSelectedMasterId(String(first.id));
    } else {
      setAddSource('new');
      setSelectedMasterId('');
    }
    setNameInput('');
    setTypeInput('goods');
    setUnitInput('pcs');
    setQtyInput('1');
    setPriceInput('');
    setFormMode('add');
  };

  const switchAddSource = (nextSource) => {
    setAddSource(nextSource);
    setError('');
    if (nextSource === 'existing' && availableMasterItems.length > 0) {
      const chosen =
        availableMasterItems.find((it) => String(it.id) === String(selectedMasterId)) ||
        availableMasterItems[0];
      if (chosen) {
        setSelectedMasterId(String(chosen.id));
        setUnitInput(chosen.unit || 'pcs');
        setTypeInput(chosen.type || 'goods');
        const latest = latestUnitPriceByItem[Number(chosen.id)];
        if (latest) setPriceInput(String(latest));
      }
    }
  };

  const handleSelectMaster = (masterId) => {
    setSelectedMasterId(masterId);
    const chosen = itemMap[Number(masterId)];
    if (chosen) {
      setUnitInput(chosen.unit || 'pcs');
      setTypeInput(chosen.type || 'goods');
      const latest = latestUnitPriceByItem[Number(chosen.id)];
      setPriceInput(latest ? String(latest) : '');
    }
  };

  const pickSuggestedMaster = (master) => {
    setAddSource('existing');
    setSelectedMasterId(String(master.id));
    setUnitInput(master.unit || 'pcs');
    setTypeInput(master.type || 'goods');
    const latest = latestUnitPriceByItem[Number(master.id)];
    if (latest && !priceInput) setPriceInput(String(latest));
    setError('');
  };

  const openEditForm = (row) => {
    setFormMode('edit');
    setEditingRow(row);
    setNameInput(row.name || '');
    setTypeInput(row.type || 'goods');
    setUnitInput(row.planUnit || 'pcs');
    setQtyInput(String(row.plannedQty || 1));
    setPriceInput(row.estUnitPrice ? String(row.estUnitPrice) : '');
    setError('');
    setConfirmDeleteId(null);
  };

  const handleSubmitForm = async (e) => {
    e.preventDefault();
    setError('');
    const qty = Number(String(qtyInput).replace(',', '.'));
    if (!(qty > 0)) {
      setError('Jumlah rencana harus lebih dari 0.');
      return;
    }
    const estPrice = Math.max(0, Number(String(priceInput).replace(/\D/g, '')) || 0);
    const cleanUnit = canonicalUnit(unitInput || 'pcs');

    try {
      if (formMode === 'edit' && editingRow) {
        const trimmedName = nameInput.trim();
        if (!trimmedName) {
          setError('Nama barang/jasa wajib diisi.');
          return;
        }
        if (editingRow.master) {
          await updateItem(editingRow.master.id, {
            name: trimmedName,
            type: typeInput,
            unit: cleanUnit,
          });
        }
        await updateBudgetItem(editingRow.id, {
          plannedQty: qty,
          unit: cleanUnit,
          estimatedUnitPrice: estPrice,
        });
        resetForm();
        return;
      }

      // Mode tambah
      let targetItemId = null;
      if (addSource === 'existing') {
        if (!selectedMasterId) {
          setError('Pilih barang/jasa dari daftar master terlebih dahulu.');
          return;
        }
        targetItemId = Number(selectedMasterId);
      } else {
        const trimmedName = nameInput.trim();
        if (!trimmedName) {
          setError('Nama barang/jasa wajib diisi.');
          return;
        }
        const norm = normalizeItemName(trimmedName);
        const exactExisting = items.find(
          (it) => (it.normalizedName || normalizeItemName(it.name)) === norm
        );
        if (exactExisting) {
          targetItemId = Number(exactExisting.id);
          if (exactExisting.archived) {
            await updateItem(exactExisting.id, { archived: false });
          }
        } else {
          targetItemId = await createItem({
            name: trimmedName,
            type: typeInput,
            unit: cleanUnit,
            categoryId,
            priceTrackingMode: typeInput === 'service' ? 'unit_price' : 'unit_price',
          });
        }
      }

      await addBudgetItem({
        month: periodKey,
        categoryId,
        itemId: targetItemId,
        plannedQty: qty,
        unit: cleanUnit,
        estimatedUnitPrice: estPrice,
      });
      resetForm();
    } catch (err) {
      setError(err.message || 'Gagal menyimpan barang anggaran.');
    }
  };

  const handleToggleArchive = async (row) => {
    await updateBudgetItem(row.id, { archived: !row.archived });
  };

  const handleDeleteRow = async (id) => {
    await deleteBudgetItem(id);
    setConfirmDeleteId(null);
  };

  const handleCopyPrevItems = async () => {
    const count = await copyBudgetItems(prevPeriod, periodKey, categoryId);
    setNotice(
      count > 0
        ? `Berhasil menyalin ${count} barang dari periode sebelumnya.`
        : 'Tidak ada barang baru untuk disalin dari periode sebelumnya.'
    );
    setTimeout(() => setNotice(''), 3500);
  };

  const unitPresets = typeInput === 'service' ? SERVICE_UNIT_OPTIONS : GOODS_UNIT_OPTIONS;
  const formSubtotal = Math.round(
    (Number(String(qtyInput).replace(',', '.')) || 0) *
      (Number(String(priceInput).replace(/\D/g, '')) || 0)
  );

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
        <div className="flex items-center justify-between gap-2 px-5 pt-5 pb-3 border-b border-indigo-100 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
              style={{ backgroundColor: `${category.color}20`, color: category.color }}
            >
              {createElement(getIcon(category.icon), { className: 'w-5 h-5' })}
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-slate-900 truncate">
                Barang: {category.name}
              </h2>
              <p className="text-[10px] text-slate-600 truncate">
                {formatPeriodPickerLabel(periodKey, startDay)} •{' '}
                {formatPeriodRangeLabel(periodKey, startDay)}
              </p>
            </div>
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

        {/* Body */}
        <div className="overflow-y-auto px-5 py-4 space-y-4">
          {/* Ringkasan Anggaran vs Rencana Barang vs Realisasi */}
          <div className="rounded-2xl bg-slate-50 border border-indigo-100 p-3.5 space-y-2.5">
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <p className="text-[10px] text-slate-600">Total Rencana Barang</p>
                <p
                  className={`text-sm font-extrabold num-tabular truncate mt-0.5 ${
                    exceedsBudget ? 'text-rose-600' : 'text-slate-900'
                  }`}
                >
                  {formatRupiah(totalPlanned, hideBalance)}
                </p>
              </div>
              <div>
                <p className="text-[10px] text-slate-600">Nominal Anggaran</p>
                <p className="text-sm font-extrabold text-violet-700 num-tabular truncate mt-0.5">
                  {budgetAmount > 0 ? formatRupiah(budgetAmount, hideBalance) : 'Belum diatur'}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-indigo-100">
              <div>
                <p className="text-[10px] text-slate-600">Realisasi Barang Tercatat</p>
                <p className="text-xs font-bold text-slate-900 num-tabular truncate mt-0.5">
                  {formatRupiah(totalRealizedItems, hideBalance)}
                </p>
              </div>
              <div>
                <p className="text-[10px] text-slate-600">
                  {budgetAmount > 0 && budgetRemaining < 0 ? 'Anggaran Terlampaui' : 'Sisa Anggaran'}
                </p>
                <p
                  className={`text-xs font-bold num-tabular truncate mt-0.5 ${
                    budgetAmount <= 0
                      ? 'text-slate-600'
                      : budgetRemaining < 0
                      ? 'text-rose-600'
                      : 'text-emerald-700'
                  }`}
                >
                  {budgetAmount > 0
                    ? formatRupiah(Math.abs(budgetRemaining), hideBalance)
                    : '-'}
                </p>
              </div>
            </div>

            {exceedsBudget && (
              <div className="flex items-start gap-2 rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-[11px] text-rose-600 font-medium">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  Total rencana barang melebihi nominal anggaran sebesar{' '}
                  <strong className="num-tabular">
                    {formatRupiah(totalPlanned - budgetAmount, hideBalance)}
                  </strong>
                  . Sesuaikan jumlah/perkiraan barang atau naikkan batas anggaran.
                </span>
              </div>
            )}

            {budgetAmount === 0 && totalPlanned > 0 && (
              <p className="text-[10px] text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-2.5 py-1.5">
                Nominal anggaran kategori ini masih Rp 0. Atur batas anggaran lewat tombol Edit di
                kartu kategori untuk membandingkan sisa anggaran.
              </p>
            )}
          </div>

          {notice && (
            <p className="text-[11px] font-medium text-violet-700 bg-violet-50 border border-violet-200 rounded-xl px-3 py-2">
              {notice}
            </p>
          )}

          {/* Tombol Aksi Utama */}
          {!formMode && (
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={openAddForm}
                className="flex-1 py-2.5 px-3 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm active:scale-[0.99] transition"
              >
                <Plus className="w-4 h-4" /> Tambah Barang / Jasa
              </button>
              {archivedRows.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowArchived((v) => !v)}
                  className={`px-3 py-2.5 rounded-xl text-xs font-semibold border transition shrink-0 ${
                    showArchived
                      ? 'bg-violet-100 border-violet-200 text-violet-700'
                      : 'bg-slate-50 border-indigo-100 text-slate-600'
                  }`}
                >
                  Arsip ({archivedRows.length})
                </button>
              )}
            </div>
          )}

          {/* Form Tambah / Edit Barang */}
          {formMode && (
            <form
              onSubmit={handleSubmitForm}
              className="rounded-2xl bg-slate-50 border border-violet-200 p-3.5 space-y-3"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-slate-900">
                  {formMode === 'edit' ? 'Edit Barang Anggaran' : 'Tambah Barang / Jasa'}
                </h3>
                <button
                  type="button"
                  onClick={resetForm}
                  className="text-[11px] font-semibold text-slate-600 hover:text-slate-900"
                >
                  Batal
                </button>
              </div>

              {formMode === 'add' && availableMasterItems.length > 0 && (
                <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-white border border-indigo-100">
                  <button
                    type="button"
                    onClick={() => switchAddSource('new')}
                    className={`py-1.5 rounded-lg text-[11px] font-bold transition ${
                      addSource === 'new' ? 'bg-violet-600 text-white' : 'text-slate-600'
                    }`}
                  >
                    Buat Baru
                  </button>
                  <button
                    type="button"
                    onClick={() => switchAddSource('existing')}
                    className={`py-1.5 rounded-lg text-[11px] font-bold transition ${
                      addSource === 'existing' ? 'bg-violet-600 text-white' : 'text-slate-600'
                    }`}
                  >
                    Pilih Master ({availableMasterItems.length})
                  </button>
                </div>
              )}

              {formMode === 'add' && addSource === 'existing' ? (
                <div>
                  <label className="text-[10px] font-semibold text-slate-600 block mb-1">
                    Pilih dari Master Barang / Jasa
                  </label>
                  <select
                    value={selectedMasterId}
                    onChange={(e) => handleSelectMaster(e.target.value)}
                    className="w-full rounded-xl bg-white border border-indigo-100 px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-violet-500"
                  >
                    {availableMasterItems.map((it) => (
                      <option key={it.id} value={it.id}>
                        {it.name} ({it.type === 'service' ? 'Jasa' : 'Barang'} • {it.unit})
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <>
                  <div>
                    <label className="text-[10px] font-semibold text-slate-600 block mb-1">
                      Nama Barang / Jasa / Tagihan
                    </label>
                    <input
                      type="text"
                      placeholder="Contoh: Beras, Minyak Goreng, WiFi"
                      value={nameInput}
                      onChange={(e) => {
                        setNameInput(e.target.value);
                        setError('');
                      }}
                      className="w-full rounded-xl bg-white border border-indigo-100 px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-violet-500"
                      autoFocus
                    />
                    {formMode === 'add' && matchingMasters.length > 0 && (
                      <div className="mt-1.5 space-y-1">
                        <p className="text-[10px] text-slate-600">
                          Sudah ada di master (ketuk untuk pakai):
                        </p>
                        <div className="flex flex-wrap gap-1">
                          {matchingMasters.map((m) => (
                            <button
                              key={m.id}
                              type="button"
                              onClick={() => pickSuggestedMaster(m)}
                              className="px-2 py-1 rounded-lg bg-violet-50 border border-violet-200 text-[10px] font-semibold text-violet-700"
                            >
                              {m.name} ({m.unit})
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="text-[10px] font-semibold text-slate-600 block mb-1">
                      Jenis
                    </label>
                    <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-white border border-indigo-100">
                      <button
                        type="button"
                        onClick={() => {
                          setTypeInput('goods');
                          if (SERVICE_UNIT_OPTIONS.includes(unitInput)) setUnitInput('pcs');
                        }}
                        className={`py-1.5 rounded-lg text-[11px] font-bold ${
                          typeInput === 'goods' ? 'bg-violet-600 text-white' : 'text-slate-600'
                        }`}
                      >
                        Barang
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setTypeInput('service');
                          if (GOODS_UNIT_OPTIONS.includes(unitInput)) setUnitInput('bulan');
                        }}
                        className={`py-1.5 rounded-lg text-[11px] font-bold ${
                          typeInput === 'service' ? 'bg-violet-600 text-white' : 'text-slate-600'
                        }`}
                      >
                        Jasa / Tagihan
                      </button>
                    </div>
                  </div>
                </>
              )}

              {/* Satuan */}
              <div>
                <label className="text-[10px] font-semibold text-slate-600 block mb-1">
                  Satuan
                </label>
                <input
                  type="text"
                  value={unitInput}
                  onChange={(e) => setUnitInput(e.target.value)}
                  placeholder="pcs, kg, liter, bulan, kali..."
                  className="w-full rounded-xl bg-white border border-indigo-100 px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-violet-500"
                />
                <div className="flex flex-wrap gap-1 mt-1.5">
                  {unitPresets.slice(0, 8).map((u) => (
                    <button
                      key={u}
                      type="button"
                      onClick={() => setUnitInput(u)}
                      className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border transition ${
                        canonicalUnit(unitInput) === u
                          ? 'bg-violet-100 border-violet-300 text-violet-700'
                          : 'bg-white border-indigo-100 text-slate-600'
                      }`}
                    >
                      {u}
                    </button>
                  ))}
                </div>
              </div>

              {/* Jumlah & Perkiraan Harga Satuan */}
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] font-semibold text-slate-600 block mb-1">
                    Rencana ({unitInput || 'satuan'})
                  </label>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="any"
                    min="0.01"
                    value={qtyInput}
                    onChange={(e) => setQtyInput(e.target.value)}
                    className="w-full rounded-xl bg-white border border-indigo-100 px-3 py-2 text-xs font-bold text-slate-900 num-tabular focus:outline-none focus:border-violet-500"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-semibold text-slate-600 block mb-1">
                    Perkiraan Harga / {unitInput || 'satuan'}
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    placeholder="0"
                    value={formatNumInput(priceInput)}
                    onChange={(e) => setPriceInput(e.target.value.replace(/\D/g, ''))}
                    className="w-full rounded-xl bg-white border border-indigo-100 px-3 py-2 text-xs font-bold text-slate-900 num-tabular focus:outline-none focus:border-violet-500"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between text-[11px] bg-white rounded-xl border border-indigo-100 px-3 py-2">
                <span className="text-slate-600">Total rencana barang ini</span>
                <span className="font-bold text-slate-900 num-tabular">
                  {formatRupiah(formSubtotal, hideBalance)}
                </span>
              </div>

              {error && (
                <p className="text-[11px] text-rose-600 bg-rose-50 border border-rose-200 rounded-xl px-2.5 py-1.5">
                  {error}
                </p>
              )}

              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5"
              >
                <Check className="w-4 h-4" />
                {formMode === 'edit' ? 'Simpan Perubahan' : 'Simpan ke Anggaran'}
              </button>
            </form>
          )}

          {/* Daftar Barang / Empty State */}
          {visibleRows.length === 0 ? (
            <div className="rounded-2xl bg-slate-50 border border-indigo-100 p-6 text-center space-y-2.5">
              <div className="w-11 h-11 rounded-2xl bg-violet-100 text-violet-600 flex items-center justify-center mx-auto">
                <Package className="w-5 h-5" />
              </div>
              <p className="text-xs font-bold text-slate-900">
                Belum ada barang/jasa di anggaran ini
              </p>
              <p className="text-[11px] text-slate-600 leading-relaxed">
                Tambahkan kebutuhan rutin (mis. beras, minyak, sabun, atau tagihan) untuk memantau
                rencana vs realisasi jumlah dan rupiah pada periode ini.
              </p>
              {prevBudgetItemsCount > 0 && (
                <button
                  type="button"
                  onClick={handleCopyPrevItems}
                  className="mt-1 px-3.5 py-2 rounded-xl bg-indigo-100 text-violet-700 text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Copy className="w-3.5 h-3.5" /> Salin {prevBudgetItemsCount} barang dari periode
                  lalu
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-2.5">
              {visibleRows.map((row) => {
                const isOverPlan = row.plannedTotal > 0 && row.realizedTotal > row.plannedTotal;
                const progressPct = Math.min(
                  100,
                  row.plannedTotal > 0 ? row.pctRupiah : row.pctQty
                );
                const isConfirming = confirmDeleteId === row.id;

                return (
                  <div
                    key={row.id}
                    className={`rounded-2xl border p-3.5 space-y-2 ${
                      row.archived
                        ? 'bg-slate-50 border-indigo-100 opacity-75'
                        : 'bg-white border-indigo-100'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <h4 className="text-xs font-bold text-slate-900 truncate">{row.name}</h4>
                          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-indigo-50 text-violet-700">
                            {row.type === 'service' ? 'Jasa' : 'Barang'}
                          </span>
                          {row.archived && (
                            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                              Arsip
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-600 num-tabular mt-0.5">
                          Rencana: {formatQtyId(row.plannedQty)} {row.planUnit} ×{' '}
                          {formatRupiah(row.estUnitPrice, hideBalance)} ={' '}
                          <span className="font-bold text-slate-800">
                            {formatRupiah(row.plannedTotal, hideBalance)}
                          </span>
                        </p>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEditForm(row)}
                          className="p-1.5 rounded-lg bg-indigo-50 text-slate-600 hover:text-violet-700"
                          aria-label={`Edit ${row.name}`}
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleArchive(row)}
                          className="p-1.5 rounded-lg bg-indigo-50 text-slate-600 hover:text-amber-700"
                          aria-label={row.archived ? `Aktifkan ${row.name}` : `Arsipkan ${row.name}`}
                          title={row.archived ? 'Aktifkan kembali' : 'Arsipkan'}
                        >
                          {row.archived ? (
                            <ArchiveRestore className="w-3.5 h-3.5" />
                          ) : (
                            <Archive className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(isConfirming ? null : row.id)}
                          className="p-1.5 rounded-lg bg-indigo-50 text-slate-600 hover:text-rose-600"
                          aria-label={`Hapus ${row.name}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Realisasi */}
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-[10px] num-tabular">
                        <span className="text-slate-600">
                          {row.realizedCount > 0 ? (
                            <>
                              Realisasi:{' '}
                              <strong className="text-slate-800">
                                {row.hasIncompatibleUnit
                                  ? `${row.realizedCount}x catat`
                                  : `${formatQtyId(row.realizedQty)} ${row.planUnit}`}
                              </strong>
                            </>
                          ) : (
                            'Belum ada realisasi periode ini'
                          )}
                        </span>
                        <span
                          className={`font-bold ${
                            isOverPlan
                              ? 'text-rose-600'
                              : row.realizedTotal > 0
                              ? 'text-emerald-700'
                              : 'text-slate-500'
                          }`}
                        >
                          {formatRupiah(row.realizedTotal, hideBalance)}
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-indigo-50 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${
                            isOverPlan
                              ? 'bg-rose-600'
                              : progressPct >= 80
                              ? 'bg-amber-400'
                              : 'bg-emerald-500'
                          }`}
                          style={{ width: `${progressPct}%` }}
                        />
                      </div>
                    </div>

                    {isConfirming && (
                      <div className="pt-2 border-t border-indigo-100 flex items-center justify-between gap-2">
                        <p className="text-[10px] text-rose-600 leading-snug">
                          Hapus dari anggaran? Riwayat harga barang tetap aman.
                        </p>
                        <div className="flex gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2.5 py-1 rounded-lg bg-indigo-50 text-[11px] text-slate-600"
                          >
                            Batal
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteRow(row.id)}
                            className="px-2.5 py-1 rounded-lg bg-rose-600 text-[11px] font-semibold text-white"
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
          )}
        </div>
      </div>
    </div>
  );
}
