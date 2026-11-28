import { useState, useEffect } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { X, ArrowRight } from 'lucide-react';
import { db, addTransaction } from '../db/database';
import { getIcon } from '../utils/format';

function getTodayString() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export default function TransactionModal({ isOpen, onClose }) {
  const wallets = useLiveQuery(() => db.wallets.toArray()) || [];
  const categories = useLiveQuery(() => db.categories.toArray()) || [];

  const [type, setType] = useState('expense'); // 'expense' | 'income' | 'transfer'
  const [rawAmount, setRawAmount] = useState('');
  const [walletId, setWalletId] = useState('');
  const [toWalletId, setToWalletId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [date, setDate] = useState(getTodayString());
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const filteredCategories = categories.filter((c) => c.type === type);

  // Set default pilihan dompet & kategori saat modal dibuka atau tipe berubah
  useEffect(() => {
    if (!isOpen) return;
    setError('');
    if (wallets.length > 0 && !walletId) {
      setWalletId(String(wallets[0].id));
    }
    if (wallets.length > 1 && !toWalletId) {
      setToWalletId(String(wallets[1].id));
    }
  }, [isOpen, wallets, walletId, toWalletId]);

  useEffect(() => {
    if (type !== 'transfer' && filteredCategories.length > 0) {
      const exists = filteredCategories.some((c) => String(c.id) === String(categoryId));
      if (!exists) setCategoryId(String(filteredCategories[0].id));
    }
  }, [type, filteredCategories, categoryId]);

  if (!isOpen) return null;

  const handleAmountChange = (e) => {
    const digits = e.target.value.replace(/\D/g, '');
    setRawAmount(digits);
    setError('');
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

    try {
      setIsSaving(true);
      await addTransaction({
        type,
        amount: numericAmount,
        categoryId: type === 'transfer' ? null : Number(categoryId),
        walletId: Number(walletId),
        toWalletId: type === 'transfer' ? Number(toWalletId) : null,
        date,
        note,
      });

      // Reset form & tutup modal
      setRawAmount('');
      setNote('');
      setDate(getTodayString());
      setError('');
      onClose();
    } catch (err) {
      setError(err.message || 'Gagal menyimpan transaksi.');
    } finally {
      setIsSaving(false);
    }
  };

  const tabs = [
    { id: 'expense', label: 'Keluar', activeClass: 'bg-rose-500 text-white' },
    { id: 'income', label: 'Masuk', activeClass: 'bg-emerald-500 text-slate-950' },
    { id: 'transfer', label: 'Transfer', activeClass: 'bg-sky-500 text-slate-950' },
  ];

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end justify-center">
      <div className="w-full max-w-md bg-slate-900 rounded-t-3xl border-t border-slate-800 max-h-[92vh] flex flex-col">
        {/* Header Modal */}
        <div className="flex items-center justify-between px-5 pt-5 pb-3">
          <h2 className="text-base font-bold text-white">Catat Transaksi</h2>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-slate-800 text-slate-400 hover:text-white"
            aria-label="Tutup"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Scrollable */}
        <form onSubmit={handleSubmit} className="overflow-y-auto px-5 pb-6 space-y-4">
          {/* Switcher Tipe */}
          <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-slate-950 border border-slate-800">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setType(tab.id);
                  setError('');
                }}
                className={`py-2 rounded-xl text-xs font-semibold transition ${
                  type === tab.id ? tab.activeClass : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Input Nominal */}
          <div className="rounded-2xl bg-slate-950 border border-slate-800 p-4">
            <label className="text-[11px] font-medium text-slate-400 block mb-1">
              Nominal
            </label>
            <div className="flex items-center gap-2">
              <span className="text-xl font-bold text-slate-500">Rp</span>
              <input
                type="text"
                inputMode="numeric"
                placeholder="0"
                value={formattedAmount}
                onChange={handleAmountChange}
                className="w-full bg-transparent text-3xl font-bold text-white focus:outline-none placeholder:text-slate-700"
                autoFocus
              />
            </div>
          </div>

          {/* Pilihan Dompet */}
          {type === 'transfer' ? (
            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
              <div>
                <label className="text-[11px] font-medium text-slate-400 block mb-1.5">
                  Dari Dompet
                </label>
                <select
                  value={walletId}
                  onChange={(e) => setWalletId(e.target.value)}
                  className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2.5 text-sm text-white focus:outline-none focus:border-sky-500"
                >
                  {wallets.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </select>
              </div>
              <ArrowRight className="w-4 h-4 text-slate-500 mt-5" />
              <div>
                <label className="text-[11px] font-medium text-slate-400 block mb-1.5">
                  Ke Dompet
                </label>
                <select
                  value={toWalletId}
                  onChange={(e) => setToWalletId(e.target.value)}
                  className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2.5 text-sm text-white focus:outline-none focus:border-sky-500"
                >
                  {wallets.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          ) : (
            <div>
              <label className="text-[11px] font-medium text-slate-400 block mb-1.5">
                Dompet
              </label>
              <div className="grid grid-cols-3 gap-2">
                {wallets.map((w) => {
                  const selected = String(w.id) === String(walletId);
                  return (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => setWalletId(String(w.id))}
                      className={`p-2.5 rounded-xl border text-left transition ${
                        selected
                          ? 'bg-emerald-500/15 border-emerald-500 text-white'
                          : 'bg-slate-950 border-slate-800 text-slate-400'
                      }`}
                    >
                      <p className="text-xs font-semibold truncate">{w.name}</p>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Pilihan Kategori (Khusus Masuk & Keluar) */}
          {type !== 'transfer' && (
            <div>
              <label className="text-[11px] font-medium text-slate-400 block mb-1.5">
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
                          ? 'bg-slate-800 border-emerald-500 text-white'
                          : 'bg-slate-950 border-slate-800/80 text-slate-400'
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
              <label className="text-[11px] font-medium text-slate-400 block mb-1.5">
                Tanggal
              </label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2.5 text-xs text-white focus:outline-none focus:border-emerald-500"
              />
            </div>
            <div>
              <label className="text-[11px] font-medium text-slate-400 block mb-1.5">
                Catatan (Opsional)
              </label>
              <input
                type="text"
                placeholder="Contoh: Makan siang"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2.5 text-xs text-white focus:outline-none focus:border-emerald-500 placeholder:text-slate-600"
              />
            </div>
          </div>

          {error && (
            <p className="text-xs text-rose-400 bg-rose-500/10 border border-rose-500/20 rounded-xl px-3 py-2">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={isSaving}
            className="w-full py-3.5 rounded-2xl bg-emerald-500 hover:bg-emerald-400 active:scale-[0.99] text-slate-950 font-bold text-sm transition disabled:opacity-50"
          >
            {isSaving ? 'Menyimpan...' : 'Simpan Transaksi'}
          </button>
        </form>
      </div>
    </div>
  );
}