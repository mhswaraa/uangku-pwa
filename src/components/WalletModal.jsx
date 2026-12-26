import { useState, useEffect } from 'react';
import { X, Trash2, ArrowDownLeft } from 'lucide-react';
import { db } from '../db/database';
import { CARD_THEMES } from './AtmCard';
import { formatRupiah } from '../utils/format';

const THEME_COLOR_HEX = {
  blue: '#2563eb',
  gold: '#d97706',
  emerald: '#10b981',
  purple: '#7c3aed',
  rose: '#e11d48',
  dark: '#334155',
};

export default function WalletModal({ isOpen, onClose, wallet, onAddIncome }) {
  const isEdit = Boolean(wallet);

  const [name, setName] = useState('');
  const [type, setType] = useState('bank');
  const [last4, setLast4] = useState('');
  const [holder, setHolder] = useState('');
  const [theme, setTheme] = useState('blue');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    if (wallet) {
      setName(wallet.name || '');
      setType(wallet.type || 'bank');
      setLast4(wallet.last4 || '');
      setHolder(wallet.holder || '');
      setTheme(
        wallet.theme ||
          (wallet.type === 'bank' ? 'blue' : wallet.type === 'ewallet' ? 'purple' : 'emerald')
      );
    } else {
      setName('');
      setType('bank');
      setLast4('');
      setHolder('');
      setTheme('blue');
    }
  }, [isOpen, wallet]);

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Nama bank atau dompet wajib diisi.');
      return;
    }

    const basePayload = {
      name: name.trim(),
      type,
      last4: type === 'cash' ? '' : last4.replace(/\D/g, '').slice(0, 4),
      holder: holder.trim(),
      theme,
      color: THEME_COLOR_HEX[theme] || '#3b82f6',
      icon: type === 'bank' ? 'Landmark' : type === 'ewallet' ? 'Wallet' : 'Banknote',
    };

    if (isEdit) {
      // Saldo TIDAK diubah di sini agar selalu sinkron dengan riwayat transaksi
      await db.wallets.update(wallet.id, basePayload);
    } else {
      await db.wallets.add({
        ...basePayload,
        balance: 0,
      });
    }
    onClose();
  };

  const handleDelete = async () => {
    if (!wallet) return;
    setError('');
    const totalWallets = await db.wallets.count();
    if (totalWallets <= 1) {
      setError('Minimal harus tersisa 1 dompet.');
      return;
    }
    const usedTx = await db.transactions
      .filter((t) => t.walletId === wallet.id || t.toWalletId === wallet.id)
      .count();
    const usedRecurring = await db.recurring
      .filter((r) => Number(r.walletId) === Number(wallet.id))
      .count();
    const usedMeals = await db.dailyMeals
      .filter((m) => Number(m.walletId) === Number(wallet.id) && m.syncEnabled)
      .count();

    const reasons = [];
    if (usedTx > 0) reasons.push(`${usedTx} transaksi`);
    if (usedRecurring > 0) reasons.push(`${usedRecurring} tagihan rutin`);
    if (usedMeals > 0) reasons.push(`${usedMeals} catatan makan tersinkron`);

    if (reasons.length > 0) {
      setError(
        `Tidak bisa dihapus karena masih dipakai di ${reasons.join(', ')}. Pindahkan atau hapus referensinya terlebih dahulu.`
      );
      return;
    }

    const currentWallet = await db.wallets.get(wallet.id);
    if (currentWallet && Number(currentWallet.balance) !== 0) {
      setError(
        `Saldo dompet masih ${formatRupiah(currentWallet.balance)}. Transfer atau kosongkan saldo terlebih dahulu sebelum menghapus.`
      );
      return;
    }

    await db.wallets.delete(wallet.id);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-end md:items-center justify-center">
      <div className="w-full max-w-md bg-white rounded-t-3xl md:rounded-3xl border-t md:border border-indigo-100 max-h-[90vh] flex flex-col animate-sheet">
        <div className="flex items-center justify-between px-5 pt-5 pb-3">
          <h2 className="text-base font-bold text-slate-900">
            {isEdit ? 'Edit Kartu / Dompet' : 'Tambah Kartu ATM / Dompet'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-indigo-50 text-slate-600 hover:text-slate-900"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto px-5 pb-6 space-y-4">
          {/* Jenis Dompet */}
          <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-slate-50 border border-indigo-100">
            {[
              { id: 'bank', label: 'ATM / Bank' },
              { id: 'ewallet', label: 'E-Wallet' },
              { id: 'cash', label: 'Tunai' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setType(t.id)}
                className={`py-2 rounded-xl text-xs font-semibold transition ${
                  type === t.id ? 'bg-emerald-700 text-white' : 'text-slate-600'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* Nama Bank / Dompet */}
          <div>
            <label className="text-[11px] font-medium text-slate-600 block mb-1.5">
              Nama Bank / Dompet
            </label>
            <input
              type="text"
              placeholder="Contoh: BCA, BRI, Mandiri, GoPay"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-xl bg-slate-50 border border-indigo-100 px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-violet-500 placeholder:text-slate-500"
            />
          </div>

          {/* 4 Digit Terakhir & Nama Pemilik */}
          {type !== 'cash' && (
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="text-[11px] font-medium text-slate-600 block mb-1.5">
                  4 Digit Terakhir
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={4}
                  placeholder="Contoh: 4821"
                  value={last4}
                  onChange={(e) => setLast4(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  className="w-full rounded-xl bg-slate-50 border border-indigo-100 px-3.5 py-2.5 text-sm font-mono text-slate-900 focus:outline-none focus:border-violet-500 placeholder:text-slate-500"
                />
              </div>
              <div>
                <label className="text-[11px] font-medium text-slate-600 block mb-1.5">
                  Label / Nama Pemilik
                </label>
                <input
                  type="text"
                  placeholder="Contoh: TABUNGAN"
                  value={holder}
                  onChange={(e) => setHolder(e.target.value)}
                  className="w-full rounded-xl bg-slate-50 border border-indigo-100 px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-violet-500 placeholder:text-slate-500"
                />
              </div>
            </div>
          )}

          {/* Info Saldo Read-Only (Tidak Bisa Edit Langsung) */}
          <div className="rounded-2xl bg-slate-50 border border-indigo-100 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-slate-600">
                {isEdit ? 'Saldo Saat Ini' : 'Saldo Awal Kartu Baru'}
              </span>
              <span className="text-sm font-bold text-emerald-700 num-tabular">
                {formatRupiah(isEdit ? wallet.balance : 0)}
              </span>
            </div>
            <p className="text-[11px] text-slate-600 leading-relaxed">
              Nominal saldo tidak dapat diubah langsung dari kartu. Untuk menambah saldo, catat melalui menu <strong className="text-slate-800">Pemasukan</strong>.
            </p>
            {isEdit && onAddIncome && (
              <button
                type="button"
                onClick={onAddIncome}
                className="w-full py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-bold flex items-center justify-center gap-1.5 hover:bg-emerald-100 transition"
              >
                <ArrowDownLeft className="w-4 h-4" /> Tambah Saldo via Pemasukan
              </button>
            )}
          </div>

          {/* Pilihan Tema Warna Kartu */}
          <div>
            <label className="text-[11px] font-medium text-slate-600 block mb-1.5">
              Warna Kartu
            </label>
            <div className="grid grid-cols-3 gap-2">
              {Object.entries(CARD_THEMES).map(([key, cfg]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setTheme(key)}
                  className={`p-2 rounded-xl border text-left transition flex items-center gap-2 ${
                    theme === key
                      ? 'border-violet-500 bg-indigo-50'
                      : 'border-indigo-100 bg-slate-50'
                  }`}
                >
                  <span
                    className={`w-5 h-5 rounded-full bg-gradient-to-br ${cfg.gradient} shrink-0`}
                  />
                  <span className="text-xs text-slate-800 truncate">{cfg.label}</span>
                </button>
              ))}
            </div>
          </div>

          {error && (
            <p className="text-xs text-rose-600 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
              {error}
            </p>
          )}

          <div className="flex gap-2 pt-1">
            {isEdit && (
              <button
                type="button"
                onClick={handleDelete}
                className="px-4 py-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-600 hover:bg-rose-100 transition"
                aria-label="Hapus Dompet"
              >
                <Trash2 className="w-5 h-5" />
              </button>
            )}
            <button
              type="submit"
              className="flex-1 py-3.5 rounded-2xl bg-gradient-to-r from-violet-600 to-indigo-600 text-white font-bold text-sm transition"
            >
              {isEdit ? 'Simpan Perubahan' : 'Tambah Kartu'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}