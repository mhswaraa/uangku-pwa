import { useState, useEffect, useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  X, Utensils, Trash2, Link2, Wallet, CheckCircle2, AlertTriangle,
} from 'lucide-react';
import { db, saveMealDay, deleteMealDay } from '../db/database';
import { formatRupiah } from '../utils/format';

const QUICK_ADD = [5000, 10000, 15000, 20000];

const FIELDS = [
  { key: 'morning', label: 'Makan Pagi', focus: 'focus:border-amber-400' },
  { key: 'lunch', label: 'Makan Siang', focus: 'focus:border-violet-500' },
  { key: 'dinner', label: 'Makan Malam', focus: 'focus:border-violet-400' },
  { key: 'other', label: 'Lain-lain', focus: 'focus:border-pink-400' },
];

function formatNum(v) {
  return v ? Number(v).toLocaleString('id-ID') : '';
}

export default function MealDayModal({ date, initialMeal = null, dayInfo = {}, onClose }) {
  const wallets = useLiveQuery(() => db.wallets.toArray()) || [];
  const categories = useLiveQuery(() => db.categories.toArray()) || [];
  const hideSetting = useLiveQuery(() => db.settings.get('hideBalance'));
  const hideBalance = hideSetting?.value || false;

  const expenseCategories = useMemo(
    () => categories.filter((c) => c.type === 'expense'),
    [categories]
  );

  const [morning, setMorning] = useState(initialMeal?.morning ? String(initialMeal.morning) : '');
  const [lunch, setLunch] = useState(initialMeal?.lunch ? String(initialMeal.lunch) : '');
  const [dinner, setDinner] = useState(initialMeal?.dinner ? String(initialMeal.dinner) : '');
  const [other, setOther] = useState(initialMeal?.other ? String(initialMeal.other) : '');
  const [note, setNote] = useState(initialMeal?.note || '');
  const [syncEnabled, setSyncEnabled] = useState(
    initialMeal ? Boolean(initialMeal.syncEnabled) : true
  );
  const [walletId, setWalletId] = useState(
    initialMeal?.walletId ? String(initialMeal.walletId) : ''
  );
  const [categoryId, setCategoryId] = useState(
    initialMeal?.categoryId ? String(initialMeal.categoryId) : ''
  );
  const [activeField, setActiveField] = useState('morning');
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const values = { morning, lunch, dinner, other };
  const setters = { morning: setMorning, lunch: setLunch, dinner: setDinner, other: setOther };

  const total = useMemo(
    () =>
      (Number(morning) || 0) +
      (Number(lunch) || 0) +
      (Number(dinner) || 0) +
      (Number(other) || 0),
    [morning, lunch, dinner, other]
  );

  // Default dompet & kategori setelah data live query tersedia
  useEffect(() => {
    if (!walletId && wallets.length > 0) setWalletId(String(wallets[0].id));
  }, [walletId, wallets]);

  useEffect(() => {
    if (categoryId || expenseCategories.length === 0) return;
    const mealCat =
      expenseCategories.find((c) => /makan/i.test(c.name || '')) || expenseCategories[0];
    if (mealCat) setCategoryId(String(mealCat.id));
  }, [categoryId, expenseCategories]);

  const addQuick = (amount) => {
    const current = Number(values[activeField]) || 0;
    setters[activeField](String(current + amount));
    setError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (total <= 0 && !note.trim()) {
      setError('Isi minimal salah satu pengeluaran makan atau catatan.');
      return;
    }
    if (syncEnabled && total > 0 && !walletId) {
      setError('Pilih dompet untuk sinkronisasi.');
      return;
    }
    try {
      setIsSaving(true);
      await saveMealDay({
        date,
        month: date.slice(0, 7),
        morning: Number(morning) || 0,
        lunch: Number(lunch) || 0,
        dinner: Number(dinner) || 0,
        other: Number(other) || 0,
        note,
        syncEnabled,
        walletId: walletId || null,
        categoryId: categoryId || null,
      });
      onClose();
    } catch (err) {
      setError(err.message || 'Gagal menyimpan catatan makan.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async () => {
    try {
      setIsSaving(true);
      await deleteMealDay(date);
      onClose();
    } catch (err) {
      setError(err.message || 'Gagal menghapus catatan makan.');
      setIsSaving(false);
    }
  };

  const dayName = dayInfo.dayName || '';
  const isRedDate = Boolean(dayInfo.isRedDate);
  const holiday = dayInfo.holiday;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-end md:items-center justify-center">
      <div className="w-full max-w-md bg-white rounded-t-3xl md:rounded-3xl border-t md:border border-indigo-100 p-5 max-h-[92vh] overflow-y-auto animate-sheet">
        <div className="flex items-start justify-between gap-2 mb-4">
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2 flex-wrap">
              <Utensils className="w-4 h-4 text-violet-600" />
              <span className={isRedDate ? 'text-rose-600' : 'text-slate-900'}>
                {dayName ? `${dayName}, ` : ''}
                {date.slice(8, 10)}
              </span>
              {isRedDate && (
                <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-rose-50 text-rose-600 border border-rose-200">
                  {holiday
                    ? holiday.type === 'cuti bersama'
                      ? 'Cuti Bersama'
                      : 'Tanggal Merah'
                    : 'Weekend'}
                </span>
              )}
            </h2>
            {holiday && (
              <p className="text-[11px] font-medium text-rose-600 mt-0.5">{holiday.name}</p>
            )}
            <p className="text-xs text-slate-600 mt-0.5">
              {date.slice(0, 7)} • Isi pengeluaran makan & lainnya
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-indigo-50 text-slate-600 hover:text-slate-900"
            aria-label="Tutup"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div className="grid grid-cols-2 gap-2.5">
            {FIELDS.map((f) => (
              <div key={f.key}>
                <label className="text-xs font-medium text-slate-600 block mb-1">
                  {f.label}
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  placeholder="0"
                  value={formatNum(values[f.key])}
                  onFocus={() => setActiveField(f.key)}
                  onChange={(e) => {
                    setters[f.key](e.target.value.replace(/\D/g, ''));
                    setError('');
                  }}
                  className={`w-full rounded-xl bg-slate-50 border px-3 py-2.5 text-sm font-bold text-slate-900 num-tabular focus:outline-none ${
                    activeField === f.key ? 'border-violet-500' : 'border-indigo-100'
                  } ${f.focus}`}
                />
              </div>
            ))}
          </div>

          <div>
            <p className="text-[11px] text-slate-600 mb-1.5">Tambah cepat ke kolom aktif:</p>
            <div className="grid grid-cols-4 gap-2">
              {QUICK_ADD.map((amt) => (
                <button
                  key={amt}
                  type="button"
                  onClick={() => addQuick(amt)}
                  className="py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-xs font-bold text-violet-600 active:scale-95 transition"
                >
                  +{amt / 1000}rb
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="text-xs font-medium text-slate-600 block mb-1">
              Catatan (Opsional)
            </label>
            <input
              type="text"
              placeholder="Contoh: Nasi padang + es teh"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="w-full rounded-xl bg-slate-50 border border-indigo-100 px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-violet-500"
            />
          </div>

          {/* Toggle Sinkronisasi ke Transaksi & Dompet */}
          <div className="rounded-2xl bg-indigo-50/70 border border-indigo-100 p-3.5 space-y-2.5">
            <button
              type="button"
              onClick={() => {
                setSyncEnabled((v) => !v);
                setError('');
              }}
              className="w-full flex items-center justify-between gap-2 text-left"
            >
              <span className="flex items-center gap-2 text-xs font-bold text-slate-900">
                <Link2 className="w-4 h-4 text-violet-600" />
                Sinkronkan ke Transaksi & Dompet
              </span>
              <span
                className={`w-11 h-6 rounded-full p-0.5 transition flex items-center shrink-0 ${
                  syncEnabled ? 'bg-violet-600 justify-end' : 'bg-slate-300 justify-start'
                }`}
              >
                <span className="w-5 h-5 rounded-full bg-white shadow" />
              </span>
            </button>

            <p className="text-[11px] text-slate-600 leading-relaxed">
              {syncEnabled
                ? 'Total makan hari ini dicatat sebagai 1 transaksi pengeluaran "Makan harian", memotong saldo dompet, dan ikut terhitung di Statistik serta anggaran kategori.'
                : initialMeal?.transactionId
                ? 'Transaksi sinkron sebelumnya akan dihapus dan saldo dompet dikembalikan.'
                : 'Catatan makan hanya disimpan di halaman Makan tanpa memengaruhi saldo dompet.'}
            </p>

            {syncEnabled && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] font-semibold text-slate-600 block mb-1">
                    Dompet
                  </label>
                  <select
                    value={walletId}
                    onChange={(e) => setWalletId(e.target.value)}
                    className="w-full rounded-xl bg-white border border-indigo-100 px-2.5 py-2 text-xs text-slate-900 focus:outline-none focus:border-violet-500"
                  >
                    {wallets.length === 0 && <option value="">Belum ada dompet</option>}
                    {wallets.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-[10px] font-semibold text-slate-600 block mb-1">
                    Kategori
                  </label>
                  <select
                    value={categoryId}
                    onChange={(e) => setCategoryId(e.target.value)}
                    className="w-full rounded-xl bg-white border border-indigo-100 px-2.5 py-2 text-xs text-slate-900 focus:outline-none focus:border-violet-500"
                  >
                    {expenseCategories.length === 0 && (
                      <option value="">Belum ada kategori</option>
                    )}
                    {expenseCategories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            {initialMeal?.transactionId && (
              <p className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700">
                <CheckCircle2 className="w-3.5 h-3.5" /> Sudah tersinkron dengan transaksi & dompet
              </p>
            )}
          </div>

          {/* Total */}
          <div className="flex items-center justify-between rounded-2xl bg-slate-50 border border-indigo-100 px-3.5 py-2.5">
            <span className="text-xs font-medium text-slate-600 flex items-center gap-1.5">
              <Wallet className="w-3.5 h-3.5 text-violet-600" /> Total hari ini
            </span>
            <span className="text-sm font-extrabold text-slate-900 num-tabular">
              {formatRupiah(total, hideBalance)}
            </span>
          </div>

          {error && (
            <p className="flex items-start gap-1.5 text-xs text-rose-600 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </p>
          )}

          <div className="flex gap-2">
            {initialMeal && (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                disabled={isSaving}
                className="px-3.5 py-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-600 hover:bg-rose-100 transition disabled:opacity-50"
                aria-label="Hapus Catatan Hari Ini"
              >
                <Trash2 className="w-5 h-5" />
              </button>
            )}
            <button
              type="submit"
              disabled={isSaving}
              className="flex-1 py-3.5 rounded-2xl bg-gradient-to-r from-violet-600 to-indigo-600 text-white font-bold text-sm shadow-lg disabled:opacity-50"
            >
              {isSaving ? 'Menyimpan...' : 'Simpan Catatan Makan'}
            </button>
          </div>

          {confirmDelete && (
            <div className="rounded-2xl bg-rose-50 border border-rose-200 p-3 space-y-2">
              <p className="text-xs text-rose-600 font-medium">
                Hapus catatan makan tanggal {date}? Transaksi sinkron (jika ada) juga akan dihapus dan saldo dompet dikembalikan.
              </p>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="px-3 py-1.5 rounded-lg bg-white border border-indigo-100 text-xs text-slate-600"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={handleDelete}
                  disabled={isSaving}
                  className="px-3 py-1.5 rounded-lg bg-rose-600 text-xs font-semibold text-white disabled:opacity-50"
                >
                  Ya, Hapus
                </button>
              </div>
            </div>
          )}
        </form>
      </div>
    </div>
  );
}
