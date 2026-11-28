import { useState, useEffect } from 'react';
import { X, Trash2 } from 'lucide-react';
import { db } from '../db/database';
import { CARD_THEMES } from './AtmCard';

const THEME_COLOR_HEX = {
  blue: '#2563eb',
  gold: '#d97706',
  emerald: '#10b981',
  purple: '#7c3aed',
  rose: '#e11d48',
  dark: '#334155',
};

export default function WalletModal({ isOpen, onClose, wallet }) {
  const isEdit = Boolean(wallet);

  const [name, setName] = useState('');
  const [type, setType] = useState('bank');
  const [last4, setLast4] = useState('');
  const [holder, setHolder] = useState('');
  const [theme, setTheme] = useState('blue');
  const [rawBalance, setRawBalance] = useState('0');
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
      setRawBalance(String(wallet.balance || 0));
    } else {
      setName('');
      setType('bank');
      setLast4('');
      setHolder('');
      setTheme('blue');
      setRawBalance('0');
    }
  }, [isOpen, wallet]);

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Nama bank atau dompet wajib diisi.');
      return;
    }

    const payload = {
      name: name.trim(),
      type,
      last4: type === 'cash' ? '' : last4.replace(/\D/g, '').slice(0, 4),
      holder: holder.trim(),
      theme,
      color: THEME_COLOR_HEX[theme] || '#3b82f6',
      icon: type === 'bank' ? 'Landmark' : type === 'ewallet' ? 'Wallet' : 'Banknote',
      balance: Number(rawBalance) || 0,
    };

    if (isEdit) {
      await db.wallets.update(wallet.id, payload);
    } else {
      await db.wallets.add(payload);
    }
    onClose();
  };

  const handleDelete = async () => {
    if (!wallet) return;
    const totalWallets = await db.wallets.count();
    if (totalWallets <= 1) {
      setError('Minimal harus tersisa 1 dompet.');
      return;
    }
    const usedCount = await db.transactions
      .filter((t) => t.walletId === wallet.id || t.toWalletId === wallet.id)
      .count();
    if (usedCount > 0) {
      setError(`Tidak bisa dihapus karena masih dipakai di ${usedCount} transaksi.`);
      return;
    }
    await db.wallets.delete(wallet.id);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end justify-center">
      <div className="w-full max-w-md bg-slate-900 rounded-t-3xl border-t border-slate-800 max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between px-5 pt-5 pb-3">
          <h2 className="text-base font-bold text-white">
            {isEdit ? 'Edit Kartu / Dompet' : 'Tambah Kartu ATM / Dompet'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-slate-800 text-slate-400 hover:text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto px-5 pb-6 space-y-4">
          {/* Jenis Dompet */}
          <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-slate-950 border border-slate-800">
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
                  type === t.id ? 'bg-emerald-500 text-slate-950' : 'text-slate-400'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* Nama Bank / Dompet */}
          <div>
            <label className="text-[11px] font-medium text-slate-400 block mb-1.5">
              Nama Bank / Dompet
            </label>
            <input
              type="text"
              placeholder="Contoh: BCA, BRI, Mandiri, GoPay"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-emerald-500 placeholder:text-slate-600"
            />
          </div>

          {/* 4 Digit Terakhir & Nama Pemilik (Khusus Bank & E-Wallet) */}
          {type !== 'cash' && (
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="text-[11px] font-medium text-slate-400 block mb-1.5">
                  4 Digit Terakhir
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={4}
                  placeholder="Contoh: 4821"
                  value={last4}
                  onChange={(e) => setLast4(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3.5 py-2.5 text-sm font-mono text-white focus:outline-none focus:border-emerald-500 placeholder:text-slate-600"
                />
              </div>
              <div>
                <label className="text-[11px] font-medium text-slate-400 block mb-1.5">
                  Label / Nama Pemilik
                </label>
                <input
                  type="text"
                  placeholder="Contoh: TABUNGAN"
                  value={holder}
                  onChange={(e) => setHolder(e.target.value)}
                  className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-emerald-500 placeholder:text-slate-600"
                />
              </div>
            </div>
          )}

          {/* Saldo Awal / Koreksi Saldo */}
          <div>
            <label className="text-[11px] font-medium text-slate-400 block mb-1.5">
              {isEdit ? 'Saldo Saat Ini (Rp)' : 'Saldo Awal (Rp)'}
            </label>
            <input
              type="text"
              inputMode="numeric"
              value={rawBalance ? Number(rawBalance).toLocaleString('id-ID') : ''}
              onChange={(e) => setRawBalance(e.target.value.replace(/\D/g, '') || '0')}
              className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3.5 py-2.5 text-sm font-bold text-white focus:outline-none focus:border-emerald-500"
            />
          </div>

          {/* Pilihan Tema Warna Kartu */}
          <div>
            <label className="text-[11px] font-medium text-slate-400 block mb-1.5">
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
                      ? 'border-emerald-400 bg-slate-800'
                      : 'border-slate-800 bg-slate-950'
                  }`}
                >
                  <span
                    className={`w-5 h-5 rounded-full bg-gradient-to-br ${cfg.gradient} shrink-0`}
                  />
                  <span className="text-xs text-slate-200 truncate">{cfg.label}</span>
                </button>
              ))}
            </div>
          </div>

          {error && (
            <p className="text-xs text-rose-400 bg-rose-500/10 border border-rose-500/20 rounded-xl px-3 py-2">
              {error}
            </p>
          )}

          <div className="flex gap-2 pt-1">
            {isEdit && (
              <button
                type="button"
                onClick={handleDelete}
                className="px-4 py-3.5 rounded-2xl bg-rose-500/15 border border-rose-500/30 text-rose-400 hover:bg-rose-500/25 transition"
                aria-label="Hapus Dompet"
              >
                <Trash2 className="w-5 h-5" />
              </button>
            )}
            <button
              type="submit"
              className="flex-1 py-3.5 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-sm transition"
            >
              {isEdit ? 'Simpan Perubahan' : 'Tambah Kartu'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}