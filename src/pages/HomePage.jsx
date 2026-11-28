import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Eye, EyeOff, ArrowDownLeft, ArrowUpRight, ArrowLeftRight, Plus } from 'lucide-react';
import { db } from '../db/database';
import { formatRupiah, formatDateShort, getCurrentMonthPrefix, getIcon } from '../utils/format';
import AtmCard from '../components/AtmCard';
import WalletModal from '../components/WalletModal';

export default function HomePage({ onGoHistory }) {
  const wallets = useLiveQuery(() => db.wallets.toArray()) || [];
  const categories = useLiveQuery(() => db.categories.toArray()) || [];
  const transactions = useLiveQuery(() =>
    db.transactions.orderBy('date').reverse().toArray()
  ) || [];
  const hideSetting = useLiveQuery(() => db.settings.get('hideBalance'));

  const [isWalletModalOpen, setIsWalletModalOpen] = useState(false);
  const [editingWallet, setEditingWallet] = useState(null);

  const hideBalance = hideSetting?.value || false;

  const toggleHideBalance = async () => {
    await db.settings.put({ key: 'hideBalance', value: !hideBalance });
  };

  const openAddWallet = () => {
    setEditingWallet(null);
    setIsWalletModalOpen(true);
  };

  const openEditWallet = (wallet) => {
    setEditingWallet(wallet);
    setIsWalletModalOpen(true);
  };

  const totalBalance = wallets.reduce((sum, w) => sum + (Number(w.balance) || 0), 0);
  const currentMonth = getCurrentMonthPrefix();

  const monthlyIncome = transactions
    .filter((t) => t.type === 'income' && t.date?.startsWith(currentMonth))
    .reduce((sum, t) => sum + t.amount, 0);

  const monthlyExpense = transactions
    .filter((t) => t.type === 'expense' && t.date?.startsWith(currentMonth))
    .reduce((sum, t) => sum + t.amount, 0);

  const recentTx = transactions.slice(0, 5);
  const categoryMap = Object.fromEntries(categories.map((c) => [c.id, c]));
  const walletMap = Object.fromEntries(wallets.map((w) => [w.id, w]));

  return (
    <div className="space-y-6 pb-4">
      {/* Header */}
      <header className="flex items-center justify-between pt-2">
        <div>
          <p className="text-xs text-slate-400">Keuangan Pribadi</p>
          <h1 className="text-xl font-bold tracking-tight text-white">UangKu</h1>
        </div>
        <button
          onClick={toggleHideBalance}
          className="p-2.5 rounded-xl bg-slate-900 border border-slate-800 text-slate-300 hover:text-white active:scale-95 transition"
          aria-label="Sembunyikan Saldo"
        >
          {hideBalance ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
        </button>
      </header>

      {/* Kartu Total Saldo */}
      <section className="rounded-3xl bg-gradient-to-br from-emerald-600 via-emerald-700 to-slate-900 p-5 shadow-xl border border-emerald-500/20">
        <p className="text-xs font-medium text-emerald-100/80">Total Saldo Semua Kartu</p>
        <h2 className="text-3xl font-bold text-white mt-1 tracking-tight">
          {formatRupiah(totalBalance, hideBalance)}
        </h2>

        <div className="grid grid-cols-2 gap-3 mt-5 pt-4 border-t border-white/10">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center text-emerald-200 shrink-0">
              <ArrowDownLeft className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] text-emerald-100/75">Pemasukan</p>
              <p className="text-sm font-semibold text-white truncate">
                {formatRupiah(monthlyIncome, hideBalance)}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center text-rose-200 shrink-0">
              <ArrowUpRight className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] text-emerald-100/75">Pengeluaran</p>
              <p className="text-sm font-semibold text-white truncate">
                {formatRupiah(monthlyExpense, hideBalance)}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Carousel Visual Kartu ATM & Dompet */}
      <section>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-semibold text-slate-200">Kartu ATM & Dompet</h3>
          <button
            onClick={openAddWallet}
            className="flex items-center gap-1 text-xs font-semibold text-emerald-400 hover:text-emerald-300"
          >
            <Plus className="w-3.5 h-3.5" /> Tambah
          </button>
        </div>

        <div className="flex gap-3 overflow-x-auto pb-2 -mx-4 px-4 snap-x snap-mandatory [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {wallets.map((w) => (
            <AtmCard
              key={w.id}
              wallet={w}
              hideBalance={hideBalance}
              onEdit={openEditWallet}
            />
          ))}

          {/* Kartu Tambah Baru di ujung kanan */}
          <button
            onClick={openAddWallet}
            className="min-w-[120px] h-[155px] rounded-2xl border-2 border-dashed border-slate-800 bg-slate-900/40 hover:bg-slate-900 text-slate-400 hover:text-emerald-400 flex flex-col items-center justify-center gap-2 shrink-0 snap-center transition"
          >
            <div className="w-10 h-10 rounded-full bg-slate-800 flex items-center justify-center">
              <Plus className="w-5 h-5" />
            </div>
            <span className="text-xs font-medium">Tambah Kartu</span>
          </button>
        </div>
      </section>

      {/* Transaksi Terakhir */}
      <section>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-semibold text-slate-200">Transaksi Terakhir</h3>
          {transactions.length > 0 && (
            <button
              onClick={onGoHistory}
              className="text-xs font-medium text-emerald-400 hover:text-emerald-300"
            >
              Lihat Semua
            </button>
          )}
        </div>

        {recentTx.length === 0 ? (
          <div className="rounded-2xl bg-slate-900/60 border border-dashed border-slate-800 p-8 text-center">
            <p className="text-sm font-medium text-slate-300">Belum ada transaksi</p>
            <p className="text-xs text-slate-500 mt-1">
              Tekan tombol + di bawah untuk mulai mencatat.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {recentTx.map((tx) => {
              const isTransfer = tx.type === 'transfer';
              const cat = categoryMap[tx.categoryId];
              const fromWallet = walletMap[tx.walletId];
              const toWallet = walletMap[tx.toWalletId];
              const Icon = isTransfer ? ArrowLeftRight : getIcon(cat?.icon);
              const iconColor = isTransfer ? '#38bdf8' : cat?.color || '#64748b';

              return (
                <div
                  key={tx.id}
                  className="flex items-center justify-between p-3.5 rounded-2xl bg-slate-900 border border-slate-800/80"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                      style={{ backgroundColor: `${iconColor}20`, color: iconColor }}
                    >
                      <Icon className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-100 truncate">
                        {isTransfer
                          ? `${fromWallet?.name || 'Dompet'} → ${toWallet?.name || 'Dompet'}`
                          : cat?.name || 'Transaksi'}
                      </p>
                      <p className="text-xs text-slate-400 truncate">
                        {formatDateShort(tx.date)} • {tx.note || fromWallet?.name}
                      </p>
                    </div>
                  </div>

                  <p
                    className={`text-sm font-semibold shrink-0 ml-2 ${
                      tx.type === 'income'
                        ? 'text-emerald-400'
                        : tx.type === 'expense'
                        ? 'text-rose-400'
                        : 'text-sky-400'
                    }`}
                  >
                    {tx.type === 'income' ? '+' : tx.type === 'expense' ? '-' : ''}
                    {formatRupiah(tx.amount, hideBalance)}
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <WalletModal
        isOpen={isWalletModalOpen}
        onClose={() => setIsWalletModalOpen(false)}
        wallet={editingWallet}
      />
    </div>
  );
}