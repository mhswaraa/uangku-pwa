import { useState, useEffect, useRef } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  X, ArrowRight, Camera, Trash2, Loader2, ReceiptText, Link2, AlertTriangle,
} from 'lucide-react';
import { db, addTransaction, updateTransaction } from '../db/database';
import { getIcon } from '../utils/format';
import { compressImageToWebp, formatBytes } from '../utils/image';

function getTodayString() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

const QUICK_AMOUNTS = [
  { label: '+10rb', value: 10000 },
  { label: '+50rb', value: 50000 },
  { label: '+100rb', value: 100000 },
  { label: '+500rb', value: 500000 },
];

export default function TransactionModal({
  isOpen,
  onClose,
  editingTx = null,
  defaultType = 'expense',
}) {
  const wallets = useLiveQuery(() => db.wallets.toArray()) || [];
  const categories = useLiveQuery(() => db.categories.toArray()) || [];

  const isEdit = Boolean(editingTx);

  const [type, setType] = useState('expense');
  const [rawAmount, setRawAmount] = useState('');
  const [walletId, setWalletId] = useState('');
  const [toWalletId, setToWalletId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [date, setDate] = useState(getTodayString());
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  // State lampiran struk
  const [receiptBlob, setReceiptBlob] = useState(null);
  const [receiptName, setReceiptName] = useState('');
  const [existingReceipt, setExistingReceipt] = useState(null);
  const [receiptRemoved, setReceiptRemoved] = useState(false);
  const [previewUrl, setPreviewUrl] = useState('');
  const [isProcessingReceipt, setIsProcessingReceipt] = useState(false);
  const [receiptError, setReceiptError] = useState('');
  const receiptInputRef = useRef(null);

  const filteredCategories = categories.filter((c) => c.type === type);

  // Inisialisasi data saat modal dibuka (Mode Tambah vs Mode Edit)
  useEffect(() => {
    if (!isOpen) return;
    setError('');

    if (editingTx) {
      setType(editingTx.type || 'expense');
      setRawAmount(String(editingTx.amount || ''));
      setWalletId(String(editingTx.walletId || wallets[0]?.id || ''));
      setToWalletId(String(editingTx.toWalletId || wallets[1]?.id || wallets[0]?.id || ''));
      setCategoryId(editingTx.categoryId ? String(editingTx.categoryId) : '');
      setDate(editingTx.date || getTodayString());
      setNote(editingTx.note || '');
    } else {
      setType(defaultType || 'expense');
      setRawAmount('');
      setWalletId(wallets[0]?.id ? String(wallets[0].id) : '');
      setToWalletId(wallets[1]?.id ? String(wallets[1].id) : wallets[0]?.id ? String(wallets[0].id) : '');
      setCategoryId('');
      setDate(getTodayString());
      setNote('');
    }
  }, [isOpen, editingTx, defaultType, wallets]);

  // Muat struk yang sudah tersimpan saat edit
  useEffect(() => {
    if (!isOpen) {
      setPreviewUrl('');
      return;
    }
    let cancelled = false;
    setReceiptBlob(null);
    setReceiptName('');
    setExistingReceipt(null);
    setReceiptRemoved(false);
    setReceiptError('');
    setPreviewUrl('');

    if (editingTx?.id) {
      db.receipts
        .get(editingTx.id)
        .then((row) => {
          if (cancelled || !row?.blob) return;
          setExistingReceipt(row);
          setPreviewUrl(URL.createObjectURL(row.blob));
        })
        .catch(() => {});
    }
    return () => {
      cancelled = true;
    };
  }, [isOpen, editingTx]);

  // Revoke object URL saat preview berubah / modal ditutup
  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  // Pastikan kategori terpilih cocok dengan tipe transaksi
  useEffect(() => {
    if (!isOpen || type === 'transfer' || filteredCategories.length === 0) return;
    const exists = filteredCategories.some((c) => String(c.id) === String(categoryId));
    if (!exists) setCategoryId(String(filteredCategories[0].id));
  }, [isOpen, type, filteredCategories, categoryId]);

  if (!isOpen) return null;

  const handleAmountChange = (e) => {
    setRawAmount(e.target.value.replace(/\D/g, ''));
    setError('');
  };

  const handleAddQuickAmount = (val) => {
    const current = Number(rawAmount) || 0;
    setRawAmount(String(current + val));
    setError('');
  };

  const handleReceiptChange = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      setReceiptError('');
      setIsProcessingReceipt(true);
      const { blob } = await compressImageToWebp(file, { maxSize: 1280, quality: 0.72 });
      setReceiptBlob(blob);
      setReceiptName(file.name || 'struk.webp');
      setReceiptRemoved(false);
      setPreviewUrl(URL.createObjectURL(blob));
    } catch (err) {
      setReceiptError(err.message || 'Gagal memproses foto struk.');
    } finally {
      setIsProcessingReceipt(false);
    }
  };

  const handleRemoveReceipt = () => {
    setReceiptBlob(null);
    setReceiptName('');
    setPreviewUrl('');
    if (existingReceipt) setReceiptRemoved(true);
  };

  const formattedAmount = rawAmount ? Number(rawAmount).toLocaleString('id-ID') : '';

  const handleSubmit = async (e) => {
    e.preventDefault();
    const numericAmount = Number(rawAmount);

    if (!numericAmount || numericAmount <= 0) {
      setError('Masukkan nominal lebih dari 0.');
      return;
    }
    if (!walletId) {
      setError('Pilih dompet terlebih dahulu.');
      return;
    }
    if (type === 'transfer') {
      if (!toWalletId || walletId === toWalletId) {
        setError('Dompet tujuan harus berbeda dari dompet asal.');
        return;
      }
    } else if (!categoryId) {
      setError('Pilih kategori terlebih dahulu.');
      return;
    }

    const payload = {
      type,
      amount: numericAmount,
      categoryId: type === 'transfer' ? null : Number(categoryId),
      walletId: Number(walletId),
      toWalletId: type === 'transfer' ? Number(toWalletId) : null,
      date,
      note,
    };

    try {
      setIsSaving(true);
      let txId;
      if (isEdit) {
        await updateTransaction(editingTx.id, payload);
        txId = editingTx.id;
      } else {
        txId = await addTransaction(payload);
      }

      // Simpan / hapus lampiran struk
      if (receiptBlob) {
        await db.receipts.put({
          txId,
          blob: receiptBlob,
          mime: receiptBlob.type || 'image/webp',
          name: receiptName || 'struk.webp',
          size: receiptBlob.size,
          createdAt: new Date().toISOString(),
        });
      } else if (receiptRemoved && txId) {
        await db.receipts.delete(txId);
      }

      onClose();
    } catch (err) {
      setError(err.message || 'Gagal menyimpan transaksi.');
    } finally {
      setIsSaving(false);
    }
  };

  const tabs = [
    { id: 'expense', label: 'Keluar', activeClass: 'bg-rose-600 text-white shadow-lg shadow-rose-500/25' },
    { id: 'income', label: 'Masuk', activeClass: 'bg-emerald-700 text-white shadow-lg shadow-violet-500/25' },
    { id: 'transfer', label: 'Transfer', activeClass: 'bg-violet-600 text-white shadow-lg shadow-indigo-500/25' },
  ];

  const hasReceipt = Boolean(previewUrl);

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-end md:items-center justify-center">
      <div className="w-full max-w-md bg-white backdrop-blur-xl rounded-t-3xl md:rounded-3xl border-t md:border border-indigo-100 max-h-[92vh] flex flex-col animate-sheet">
        <div className="flex items-center justify-between px-5 pt-5 pb-3">
          <h2 className="text-base font-bold text-slate-900">
            {isEdit ? 'Edit Transaksi' : 'Catat Transaksi'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-indigo-50 text-slate-600 hover:text-slate-900"
            aria-label="Tutup"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto px-5 pb-6 space-y-4">
          {editingTx?.systemTag === 'dailyMeal' && (
            <div className="flex items-start gap-2 rounded-xl bg-violet-50 border border-violet-200 px-3 py-2 text-[11px] text-violet-700">
              <Link2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                Transaksi ini tersinkron dari catatan makan harian. Untuk mengubah rincian makan, edit dari halaman Makan atau kartu Input Makan di Beranda.
              </span>
            </div>
          )}

          {/* Switcher Tipe */}
          <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-slate-50 border border-indigo-100">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setType(tab.id);
                  setError('');
                }}
                className={`py-2 rounded-xl text-xs font-bold transition ${
                  type === tab.id ? tab.activeClass : 'text-slate-600 hover:text-slate-800'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Input Nominal + Tombol Cepat */}
          <div className="rounded-2xl bg-slate-50 border border-indigo-100 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-[11px] font-medium text-slate-600">Nominal</label>
              {rawAmount && (
                <button
                  type="button"
                  onClick={() => setRawAmount('')}
                  className="text-[10px] text-slate-600 hover:text-rose-700"
                >
                  Hapus angka
                </button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xl font-bold text-slate-600">Rp</span>
              <input
                type="text"
                inputMode="numeric"
                placeholder="0"
                value={formattedAmount}
                onChange={handleAmountChange}
                className="w-full bg-transparent text-3xl font-bold text-slate-900 num-tabular focus:outline-none placeholder:text-slate-500"
                autoFocus={!isEdit}
              />
            </div>
            <div className="flex gap-1.5 pt-1">
              {QUICK_AMOUNTS.map((q) => (
                <button
                  key={q.value}
                  type="button"
                  onClick={() => handleAddQuickAmount(q.value)}
                  className="flex-1 py-1.5 rounded-lg bg-white border border-indigo-100 hover:border-violet-300 text-[11px] font-semibold text-violet-600 active:scale-95 transition"
                >
                  {q.label}
                </button>
              ))}
            </div>
          </div>

          {/* Pilihan Dompet */}
          {type === 'transfer' ? (
            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
              <div>
                <label className="text-[11px] font-medium text-slate-600 block mb-1.5">
                  Dari Kartu
                </label>
                <select
                  value={walletId}
                  onChange={(e) => setWalletId(e.target.value)}
                  className="w-full rounded-xl bg-slate-50 border border-indigo-100 px-3 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-violet-500"
                >
                  {wallets.map((w) => (
                    <option key={w.id} value={w.id}>{w.name}</option>
                  ))}
                </select>
              </div>
              <ArrowRight className="w-4 h-4 text-violet-600 mt-5" />
              <div>
                <label className="text-[11px] font-medium text-slate-600 block mb-1.5">
                  Ke Kartu
                </label>
                <select
                  value={toWalletId}
                  onChange={(e) => setToWalletId(e.target.value)}
                  className="w-full rounded-xl bg-slate-50 border border-indigo-100 px-3 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-violet-500"
                >
                  {wallets.map((w) => (
                    <option key={w.id} value={w.id}>{w.name}</option>
                  ))}
                </select>
              </div>
            </div>
          ) : (
            <div>
              <label className="text-[11px] font-medium text-slate-600 block mb-1.5">
                Kartu / Dompet
              </label>
              <div className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {wallets.map((w) => {
                  const selected = String(w.id) === String(walletId);
                  return (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => setWalletId(String(w.id))}
                      className={`px-3.5 py-2.5 rounded-xl border text-left shrink-0 transition ${
                        selected
                          ? 'bg-violet-100 border-violet-500 text-slate-900'
                          : 'bg-slate-50 border-indigo-100 text-slate-600'
                      }`}
                    >
                      <p className="text-xs font-semibold">{w.name}</p>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Pilihan Kategori */}
          {type !== 'transfer' && (
            <div>
              <label className="text-[11px] font-medium text-slate-600 block mb-1.5">
                Kategori
              </label>
              <div className="grid grid-cols-4 gap-2">
                {filteredCategories.map((cat) => {
                  const Icon = getIcon(cat.icon);
                  const selected = String(cat.id) === String(categoryId);
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setCategoryId(String(cat.id))}
                      className={`flex flex-col items-center gap-1.5 p-2.5 rounded-xl border transition ${
                        selected
                          ? 'bg-indigo-50 border-violet-500 text-slate-900'
                          : 'bg-slate-50 border-indigo-100 text-slate-600'
                      }`}
                    >
                      <div
                        className="w-8 h-8 rounded-lg flex items-center justify-center"
                        style={{ backgroundColor: `${cat.color}20`, color: cat.color }}
                      >
                        <Icon className="w-4 h-4" />
                      </div>
                      <span className="text-[10px] font-medium truncate w-full text-center">
                        {cat.name}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Tanggal & Catatan */}
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="text-[11px] font-medium text-slate-600 block mb-1.5">
                Tanggal
              </label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full rounded-xl bg-slate-50 border border-indigo-100 px-3 py-2.5 text-xs text-slate-900 focus:outline-none focus:border-violet-500"
              />
            </div>
            <div>
              <label className="text-[11px] font-medium text-slate-600 block mb-1.5">
                Catatan
              </label>
              <input
                type="text"
                placeholder="Contoh: Kopi"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                className="w-full rounded-xl bg-slate-50 border border-indigo-100 px-3 py-2.5 text-xs text-slate-900 focus:outline-none focus:border-violet-500 placeholder:text-slate-500"
              />
            </div>
          </div>

          {/* Lampiran Foto Struk (Offline, WebP terkompresi) */}
          <div className="rounded-2xl bg-slate-50 border border-indigo-100 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                  <ReceiptText className="w-4 h-4 text-violet-600" /> Foto Struk (Opsional)
                </p>
                <p className="text-[10px] text-slate-600 mt-0.5">
                  Dikompres otomatis ke WebP & disimpan offline di perangkat.
                </p>
              </div>
              {hasReceipt && (
                <button
                  type="button"
                  onClick={handleRemoveReceipt}
                  className="p-2 rounded-xl bg-rose-50 text-rose-600 hover:bg-rose-100 shrink-0"
                  aria-label="Hapus Foto Struk"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>

            {hasReceipt ? (
              <div className="space-y-2">
                <div className="rounded-xl overflow-hidden border border-indigo-100 bg-white">
                  <img
                    src={previewUrl}
                    alt="Pratinjau struk"
                    className="w-full max-h-44 object-contain"
                  />
                </div>
                <p className="text-[10px] text-slate-600 truncate">
                  {receiptBlob
                    ? `${receiptName || 'struk.webp'} • ${formatBytes(receiptBlob.size)} (WebP terkompresi)`
                    : existingReceipt?.name
                    ? `${existingReceipt.name} • ${formatBytes(existingReceipt.size || existingReceipt.blob?.size || 0)}`
                    : 'Struk tersimpan'}
                </p>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => receiptInputRef.current?.click()}
                disabled={isProcessingReceipt}
                className="w-full py-2.5 rounded-xl bg-white border border-dashed border-indigo-200 text-xs font-semibold text-violet-600 hover:border-violet-400 flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {isProcessingReceipt ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" /> Mengompres gambar...
                  </>
                ) : (
                  <>
                    <Camera className="w-4 h-4" /> Lampirkan Foto Struk
                  </>
                )}
              </button>
            )}

            <input
              ref={receiptInputRef}
              type="file"
              accept="image/*"
              onChange={handleReceiptChange}
              className="hidden"
            />

            {receiptError && (
              <p className="flex items-start gap-1.5 text-[11px] text-rose-600">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" /> {receiptError}
              </p>
            )}
          </div>

          {error && (
            <p className="text-xs text-rose-600 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={isSaving || isProcessingReceipt}
            className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-violet-600 to-indigo-600 text-white font-bold text-sm shadow-lg shadow-violet-500/25 active:scale-[0.99] transition disabled:opacity-50"
          >
            {isSaving ? 'Menyimpan...' : isEdit ? 'Simpan Perubahan' : 'Simpan Transaksi'}
          </button>
        </form>
      </div>
    </div>
  );
}
