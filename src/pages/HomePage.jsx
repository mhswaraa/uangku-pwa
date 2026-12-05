import { useState, useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Eye, EyeOff, Settings, ArrowDownLeft, ArrowUpRight,
  ArrowLeftRight, Plus, Target, Handshake, Sparkles, PieChart, AlertTriangle
} from 'lucide-react';
import { db } from '../db/database';
import { formatRupiah, formatDateShort, getCurrentMonthPrefix, getIcon } from '../utils/format';
import AtmCard from '../components/AtmCard';
import WalletModal from '../components/WalletModal';

export default function HomePage({
  onGoHistory,
  onGoPlan,
  onGoBudget,
  onGoStats,
  onGoSettings,
  onQuickAdd,
  onEditTx,
}) {
  const wallets = useLiveQuery(() => db.wallets.toArray()) || [];
  const categories = useLiveQuery(() => db.categories.toArray()) || [];
  const transactions = useLiveQuery(() =>
    db.transactions.orderBy('date').reverse().toArray()
  ) || [];
  const debts = useLiveQuery(() => db.debts.toArray()) || [];
  const goals = useLiveQuery(() => db.goals.toArray()) || [];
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

  const currentMonth = getCurrentMonthPrefix();

  const { totalCash, totalPayable, totalReceivable, netWorth, monthlyIncome, monthlyExpense, savingRate } =
    useMemo(() => {
      const cash = wallets.reduce((sum, w) => sum + (Number(w.balance) || 0), 0);
      let payable = 0;
      let receivable = 0;
      for (const d of debts) {
        if (d.status !== 'paid') {
          const rem = Math.max(0, d.amount - (d.paidAmount || 0));
          if (d.type === 'payable') payable += rem;
          else receivable += rem;
        }
      }
      const inc = transactions
        .filter((t) => t.type === 'income' && t.date?.startsWith(currentMonth))
        .reduce((s, t) => s + t.amount, 0);
      const exp = transactions
        .filter((t) => t.type === 'expense' && t.date?.startsWith(currentMonth))
        .reduce((s, t) => s + t.amount, 0);

      const rate = inc > 0 ? Math.round(((inc - exp) / inc) * 100) : 0;

      return {
        totalCash: cash,
        totalPayable: payable,
        totalReceivable: receivable,
        netWorth: cash + receivable - payable,
        monthlyIncome: inc,
        monthlyExpense: exp,
        savingRate: rate,
      };
    }, [wallets, debts, transactions, currentMonth]);

  const budgetSummary = useMemo(() => {
    const spentByCat = {};
    for (const tx of transactions) {
      if (tx.type === 'expense' && tx.date?.startsWith(currentMonth) && tx.categoryId) {
        spentByCat[tx.categoryId] = (spentByCat[tx.categoryId] || 0) + (Number(tx.amount) || 0);
      }
    }

    let totalBudget = 0;
    let totalSpent = 0;
    let overCount = 0;
    let budgetedCount = 0;

    for (const c of categories) {
      if (c.type !== 'expense') continue;
      const b = Number(c.budget) || 0;
      if (b > 0) {
        const s = spentByCat[c.id] || 0;
        totalBudget += b;
        totalSpent += s;
        budgetedCount += 1;
        if (s > b) overCount += 1;
      }
    }

    const pct = totalBudget > 0 ? Math.min(100, (totalSpent / totalBudget) * 100) : 0;
    return { totalBudget, totalSpent, overCount, budgetedCount, pct };
  }, [categories, transactions, currentMonth]);

  const activeGoalsCount = goals.filter((g) => g.savedAmount < g.targetAmount).length;
  const recentTx = transactions.slice(0, 5);
  const categoryMap = Object.fromEntries(categories.map((c) => [c.id, c]));
  const walletMap = Object.fromEntries(wallets.map((w) => [w.id, w]));

  const healthLabel =
    monthlyIncome === 0
      ? 'Siap Mencatat'
      : savingRate >= 30
      ? `Sangat Sehat (${savingRate}%)`
      : savingRate >= 10
      ? `Sehat (${savingRate}%)`
      : savingRate >= 0
      ? `Waspada (${savingRate}%)`
      : `Defisit (${savingRate}%)`;

  const healthBadgeClass =
    monthlyIncome === 0
      ? 'bg-slate-800/80 text-slate-300 border-slate-700'
      : savingRate >= 20
      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/30'
      : savingRate >= 0
      ? 'bg-amber-500/20 text-amber-300 border-amber-400/30'
      : 'bg-rose-500/20 text-rose-300 border-rose-400/30';

  return (
    <div className="space-y-6 pb-4 animate-page">
      {/* Header */}
      <header className="flex items-center justify-between pt-2">
        <div>
          <p className="text-[11px] uppercase tracking-widest text-cyan-400 font-semibold">
            UangKu v2
          </p>
          <h1 className="text-xl font-bold tracking-tight text-white">Ringkasan</h1>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={toggleHideBalance}
            className="p-2.5 rounded-xl glass-card text-slate-300 hover:text-white active:scale-95 transition"
            aria-label="Sembunyikan Saldo"
          >
            {hideBalance ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
          <button
            onClick={onGoStats}
            className="p-2.5 rounded-xl glass-card text-slate-300 hover:text-cyan-300 active:scale-95 transition"
            aria-label="Statistik"
          >
            <PieChart className="w-4 h-4" />
          </button>
          <button
            onClick={onGoSettings}
            className="p-2.5 rounded-xl glass-card text-slate-300 hover:text-cyan-300 active:scale-95 transition"
            aria-label="Setelan"
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Hero Card: Kekayaan Bersih & Arus Kas */}
      <section className="relative rounded-3xl p-5 overflow-hidden border border-cyan-400/25 shadow-[0_12px_40px_rgba(6,182,212,0.16)] bg-gradient-to-br from-slate-900 via-emerald-950/80 to-cyan-950/70">
        <div className="absolute -right-12 -top-12 w-40 h-40 rounded-full bg-cyan-400/15 blur-2xl pointer-events-none" />
        <div className="absolute -left-10 -bottom-12 w-36 h-36 rounded-full bg-emerald-400/15 blur-2xl pointer-events-none" />

        <div className="relative z-10">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-cyan-100/80">Total Saldo Kas</p>
            <span className={`text-[10px] font-semibold px-2.5 py-1 rounded-full border ${healthBadgeClass}`}>
              {healthLabel}
            </span>
          </div>

          <h2 className="text-3xl font-extrabold text-white mt-1.5 tracking-tight num-tabular">
            {formatRupiah(totalCash, hideBalance)}
          </h2>

          {(totalPayable > 0 || totalReceivable > 0) && (
            <p className="text-[11px] text-slate-300/85 mt-1 num-tabular">
              Kekayaan Bersih: <span className="font-semibold text-cyan-300">{formatRupiah(netWorth, hideBalance)}</span>
            </p>
          )}

          <div className="grid grid-cols-2 gap-3 mt-5 pt-4 border-t border-white/10">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-400/25 flex items-center justify-center text-emerald-300 shrink-0">
                <ArrowDownLeft className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-[10px] text-slate-300/75">Pemasukan</p>
                <p className="text-sm font-bold text-white truncate num-tabular">
                  {formatRupiah(monthlyIncome, hideBalance)}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-rose-500/20 border border-rose-400/25 flex items-center justify-center text-rose-300 shrink-0">
                <ArrowUpRight className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-[10px] text-slate-300/75">Pengeluaran</p>
                <p className="text-sm font-bold text-white truncate num-tabular">
                  {formatRupiah(monthlyExpense, hideBalance)}
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Aksi Cepat (Quick Actions) */}
      <section className="grid grid-cols-4 gap-2">
        {[
          { label: 'Keluar', icon: ArrowUpRight, color: 'text-rose-400 bg-rose-500/15', onClick: () => onQuickAdd('expense') },
          { label: 'Masuk', icon: ArrowDownLeft, color: 'text-emerald-400 bg-emerald-500/15', onClick: () => onQuickAdd('income') },
          { label: 'Transfer', icon: ArrowLeftRight, color: 'text-cyan-400 bg-cyan-500/15', onClick: () => onQuickAdd('transfer') },
          { label: 'Rencana', icon: Target, color: 'text-violet-400 bg-violet-500/15', onClick: onGoPlan },
        ].map((act) => {
          const Icon = act.icon;
          return (
            <button
              key={act.label}
              onClick={act.onClick}
              className="glass-card rounded-2xl py-3 flex flex-col items-center gap-1.5 active:scale-95 transition"
            >
              <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${act.color}`}>
                <Icon className="w-4 h-4" />
              </div>
              <span className="text-[11px] font-semibold text-slate-200">{act.label}</span>
            </button>
          );
        })}
      </section>

      {/* Carousel Kartu ATM & Dompet */}
      <section>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-semibold text-slate-200">Kartu ATM & Dompet</h3>
          <button
            onClick={openAddWallet}
            className="flex items-center gap-1 text-xs font-semibold text-cyan-400 hover:text-cyan-300"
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

          <button
            onClick={openAddWallet}
            className="min-w-[120px] h-[155px] rounded-2xl border-2 border-dashed border-slate-700/80 glass-card text-slate-400 hover:text-cyan-400 flex flex-col items-center justify-center gap-2 shrink-0 snap-center transition"
          >
            <div className="w-10 h-10 rounded-full bg-slate-800/90 flex items-center justify-center">
              <Plus className="w-5 h-5" />
            </div>
            <span className="text-xs font-medium">Tambah Kartu</span>
          </button>
        </div>
      </section>

      {/* Ringkasan Alokasi Anggaran Bulan Ini */}
      <section>
        <button
          onClick={onGoBudget || onGoPlan}
          className="w-full glass-card rounded-2xl p-4 text-left space-y-2.5 active:scale-[0.99] transition"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <PieChart className="w-4 h-4 text-cyan-400" />
              <span className="text-xs font-semibold text-slate-200">Alokasi Anggaran</span>
            </div>
            {budgetSummary.overCount > 0 ? (
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-300 flex items-center gap-1">
                <AlertTriangle className="w-3 h-3" /> {budgetSummary.overCount} Over
              </span>
            ) : (
              <span className="text-[11px] font-semibold text-cyan-400">
                {budgetSummary.budgetedCount > 0 ? `${Math.round(budgetSummary.pct)}%` : 'Atur'}
              </span>
            )}
          </div>

          {budgetSummary.totalBudget > 0 ? (
            <>
              <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${
                    budgetSummary.totalSpent > budgetSummary.totalBudget
                      ? 'bg-rose-500'
                      : budgetSummary.pct >= 80
                      ? 'bg-amber-400'
                      : 'bg-gradient-to-r from-emerald-400 to-cyan-400'
                  }`}
                  style={{ width: `${budgetSummary.pct}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] num-tabular">
                <span className="text-slate-300 font-semibold">
                  {formatRupiah(budgetSummary.totalSpent, hideBalance)}
                </span>
                <span className="text-slate-400">
                  dari {formatRupiah(budgetSummary.totalBudget, hideBalance)}
                </span>
              </div>
            </>
          ) : (
            <p className="text-xs text-slate-400">
              Belum ada alokasi bulanan. Ketuk untuk mengatur budget tiap kategori.
            </p>
          )}
        </button>
      </section>

      {/* Ringkasan Mini Hutang & Target */}
      <section className="grid grid-cols-2 gap-2.5">
        <button
          onClick={onGoPlan}
          className="glass-card rounded-2xl p-3.5 text-left active:scale-[0.98] transition"
        >
          <div className="flex items-center justify-between text-rose-400">
            <Handshake className="w-4 h-4" />
            <span className="text-[10px] font-semibold text-slate-400">Hutang Aktif</span>
          </div>
          <p className="text-sm font-bold text-white mt-2 num-tabular truncate">
            {formatRupiah(totalPayable, hideBalance)}
          </p>
        </button>

        <button
          onClick={onGoPlan}
          className="glass-card rounded-2xl p-3.5 text-left active:scale-[0.98] transition"
        >
          <div className="flex items-center justify-between text-cyan-400">
            <Sparkles className="w-4 h-4" />
            <span className="text-[10px] font-semibold text-slate-400">Target Aktif</span>
          </div>
          <p className="text-sm font-bold text-white mt-2">
            {activeGoalsCount} Impian
          </p>
        </button>
      </section>

      {/* Transaksi Terakhir (Ketuk untuk Edit) */}
      <section>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-semibold text-slate-200">Transaksi Terakhir</h3>
          {transactions.length > 0 && (
            <button
              onClick={onGoHistory}
              className="text-xs font-semibold text-cyan-400 hover:text-cyan-300"
            >
              Lihat Semua
            </button>
          )}
        </div>

        {recentTx.length === 0 ? (
          <div className="glass-card rounded-2xl p-8 text-center">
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
                  onClick={() => onEditTx(tx)}
                  className="glass-card flex items-center justify-between p-3.5 rounded-2xl cursor-pointer active:scale-[0.99] transition"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                      style={{ backgroundColor: `${iconColor}20`, color: iconColor }}
                    >
                      <Icon className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-100 truncate">
                        {isTransfer
                          ? `${fromWallet?.name || 'Dompet'} → ${toWallet?.name || 'Dompet'}`
                          : cat?.name || tx.note || 'Transaksi'}
                      </p>
                      <p className="text-xs text-slate-400 truncate">
                        {formatDateShort(tx.date)} • {tx.note || fromWallet?.name}
                      </p>
                    </div>
                  </div>

                  <p
                    className={`text-sm font-bold shrink-0 ml-2 num-tabular ${
                      tx.type === 'income'
                        ? 'text-emerald-400'
                        : tx.type === 'expense'
                        ? 'text-rose-400'
                        : 'text-cyan-400'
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
        onAddIncome={() => {
          setIsWalletModalOpen(false);
          onQuickAdd('income');
        }}
      />
    </div>
  );
}