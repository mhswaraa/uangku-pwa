import { useState, useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Eye, EyeOff, Settings, ArrowDownLeft, ArrowUpRight,
  ArrowLeftRight, Plus, Target, Handshake, Sparkles, PieChart, AlertTriangle, Wallet,
  ChevronLeft, ChevronRight
} from 'lucide-react';
import { db } from '../db/database';
import {
  formatRupiah, formatDateShort, getCurrentMonthPrefix, getIcon, shiftMonth, formatMonthLabel
} from '../utils/format';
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
  const [selectedMonth, setSelectedMonth] = useState(currentMonth);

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
        .filter((t) => t.type === 'income' && t.date?.startsWith(selectedMonth))
        .reduce((s, t) => s + (Number(t.amount) || 0), 0);
      const exp = transactions
        .filter((t) => t.type === 'expense' && t.date?.startsWith(selectedMonth))
        .reduce((s, t) => s + (Number(t.amount) || 0), 0);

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
    }, [wallets, debts, transactions, selectedMonth]);

  const budgetSummary = useMemo(() => {
    const spentByCat = {};
    for (const tx of transactions) {
      if (tx.type === 'expense' && tx.date?.startsWith(selectedMonth) && tx.categoryId) {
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
  }, [categories, transactions, selectedMonth]);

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
      ? 'bg-white/15 text-white border-white/30'
      : savingRate >= 20
      ? 'bg-emerald-400/30 text-white border-emerald-200/50'
      : savingRate >= 0
      ? 'bg-amber-400/30 text-white border-amber-200/50'
      : 'bg-rose-400/30 text-white border-rose-200/50';

  return (
    <div className="space-y-5 pb-4 animate-page">
      {/* Header */}
      <header className="flex items-center justify-between pt-2">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-full bg-gradient-to-br from-violet-600 to-indigo-600 text-white flex items-center justify-center shadow-lg shadow-violet-500/25">
            <Wallet className="w-5 h-5" />
          </div>
          <div>
            <p className="text-[11px] text-slate-600 font-medium">Halo, selamat datang 👋</p>
            <h1 className="text-base font-extrabold tracking-tight text-slate-900">
              Kelola Uangmu
            </h1>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={onGoStats}
            className="p-2.5 rounded-2xl bg-white border border-indigo-100 text-slate-600 shadow-sm active:scale-95 transition"
            aria-label="Statistik"
          >
            <PieChart className="w-4 h-4" />
          </button>
          <button
            onClick={onGoSettings}
            className="p-2.5 rounded-2xl bg-white border border-indigo-100 text-slate-600 shadow-sm active:scale-95 transition"
            aria-label="Setelan"
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Hero Card: Saldo Utama */}
      <section className="relative rounded-[28px] p-5 overflow-hidden hero-gradient text-white">
        <div className="absolute -right-10 -top-12 w-40 h-40 rounded-full bg-white/10 pointer-events-none" />
        <div className="absolute -left-12 -bottom-16 w-40 h-40 rounded-full bg-indigo-900/20 pointer-events-none" />

        <div className="relative z-10">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <p className="text-xs font-medium text-white/90">Total Saldo</p>
                <button
                  onClick={toggleHideBalance}
                  className="p-1.5 rounded-lg bg-white/15 text-white active:scale-95 transition"
                  aria-label="Sembunyikan Saldo"
                >
                  {hideBalance ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                </button>
              </div>
              <h2 className="text-3xl font-extrabold text-white mt-1.5 tracking-tight num-tabular">
                {formatRupiah(totalCash, hideBalance)}
              </h2>
            </div>
            <div className="w-11 h-11 rounded-2xl bg-white/15 flex items-center justify-center shrink-0">
              <Wallet className="w-5 h-5 text-white" />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 mt-3">
            <span className={`text-[10px] font-semibold px-2.5 py-1 rounded-full border ${healthBadgeClass}`}>
              {healthLabel}
            </span>
            {(totalPayable > 0 || totalReceivable > 0) && (
              <span className="text-[10px] font-medium px-2.5 py-1 rounded-full bg-white/15 text-white/90 num-tabular">
                Bersih: {formatRupiah(netWorth, hideBalance)}
              </span>
            )}
          </div>

          <div className="flex gap-2 mt-4">
            <button
              onClick={() => onQuickAdd('income')}
              className="flex-1 py-2.5 rounded-2xl bg-white text-violet-700 text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm active:scale-95 transition"
            >
              <Plus className="w-4 h-4" strokeWidth={2.5} /> Tambah Uang
            </button>
            <button
              onClick={onGoHistory}
              className="flex-1 py-2.5 rounded-2xl bg-white/15 border border-white/20 text-white text-xs font-bold flex items-center justify-center gap-1.5 active:scale-95 transition"
            >
              <ArrowLeftRight className="w-4 h-4" /> Riwayat
            </button>
          </div>
        </div>
      </section>

      {/* Ringkasan Pemasukan & Pengeluaran (per bulan) */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <h3 className="text-sm font-bold text-slate-900 shrink-0">Ringkasan Bulanan</h3>
            {selectedMonth !== currentMonth && (
              <button
                onClick={() => setSelectedMonth(currentMonth)}
                className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-violet-100 text-violet-700 shrink-0"
              >
                Bulan ini
              </button>
            )}
          </div>
          <div className="flex items-center gap-0.5 glass-card rounded-xl p-1 shrink-0">
            <button
              onClick={() => setSelectedMonth((m) => shiftMonth(m, -1))}
              className="p-1 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-indigo-50"
              aria-label="Bulan sebelumnya"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <span className="text-[11px] font-semibold text-slate-900 px-1 min-w-[96px] text-center num-tabular">
              {formatMonthLabel(selectedMonth)}
            </span>
            <button
              onClick={() => setSelectedMonth((m) => shiftMonth(m, 1))}
              className="p-1 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-indigo-50"
              aria-label="Bulan berikutnya"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="glass-card rounded-2xl p-3.5 flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
              <ArrowDownLeft className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-[10px] text-slate-600 font-medium">Pemasukan</p>
              <p className="text-xs font-bold text-slate-900 truncate num-tabular">
                {formatRupiah(monthlyIncome, hideBalance)}
              </p>
            </div>
          </div>

          <div className="glass-card rounded-2xl p-3.5 flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
              <ArrowUpRight className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-[10px] text-slate-600 font-medium">Pengeluaran</p>
              <p className="text-xs font-bold text-slate-900 truncate num-tabular">
                {formatRupiah(monthlyExpense, hideBalance)}
              </p>
            </div>
          </div>
        </div>

        <button
          onClick={onGoStats}
          className="w-full py-2 rounded-xl bg-white border border-indigo-100 text-[11px] font-semibold text-violet-700 shadow-sm flex items-center justify-center gap-1.5 active:scale-[0.99] transition"
        >
          <PieChart className="w-3.5 h-3.5" /> Lihat Laporan Bulanan & Tahunan
        </button>
      </section>

      {/* Aksi Cepat (Quick Actions) */}
      <section className="grid grid-cols-4 gap-2.5">
        {[
          { label: 'Keluar', icon: ArrowUpRight, color: 'bg-rose-100 text-rose-600', onClick: () => onQuickAdd('expense') },
          { label: 'Masuk', icon: ArrowDownLeft, color: 'bg-emerald-100 text-emerald-700', onClick: () => onQuickAdd('income') },
          { label: 'Transfer', icon: ArrowLeftRight, color: 'bg-violet-100 text-violet-600', onClick: () => onQuickAdd('transfer') },
          { label: 'Rencana', icon: Target, color: 'bg-sky-100 text-sky-700', onClick: onGoPlan },
        ].map((act) => {
          const Icon = act.icon;
          return (
            <button
              key={act.label}
              onClick={act.onClick}
              className="glass-card rounded-2xl py-3 flex flex-col items-center gap-1.5 active:scale-95 transition"
            >
              <div className={`w-10 h-10 rounded-2xl flex items-center justify-center ${act.color}`}>
                <Icon className="w-5 h-5" />
              </div>
              <span className="text-[11px] font-semibold text-slate-700">{act.label}</span>
            </button>
          );
        })}
      </section>

      {/* Carousel Kartu ATM & Dompet */}
      <section>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-bold text-slate-900">Kartu & Dompet</h3>
          <button
            onClick={openAddWallet}
            className="flex items-center gap-1 text-xs font-bold text-violet-600 hover:text-violet-700"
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
            className="min-w-[120px] h-[155px] rounded-2xl border-2 border-dashed border-indigo-200 bg-white/70 text-slate-600 hover:text-violet-600 flex flex-col items-center justify-center gap-2 shrink-0 snap-center transition"
          >
            <div className="w-10 h-10 rounded-full bg-violet-100 flex items-center justify-center text-violet-600">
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
              <span className="w-7 h-7 rounded-xl bg-violet-100 text-violet-600 flex items-center justify-center">
                <PieChart className="w-4 h-4" />
              </span>
              <span className="text-xs font-bold text-slate-900">Alokasi Anggaran</span>
            </div>
            {budgetSummary.overCount > 0 ? (
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-100 text-rose-600 flex items-center gap-1">
                <AlertTriangle className="w-3 h-3" /> {budgetSummary.overCount} Over
              </span>
            ) : (
              <span className="text-[11px] font-bold text-violet-600">
                {budgetSummary.budgetedCount > 0 ? `${Math.round(budgetSummary.pct)}%` : 'Atur'}
              </span>
            )}
          </div>
          <p className="text-[11px] text-slate-600 font-medium -mt-1">
            Anggaran bulan {formatMonthLabel(selectedMonth)}
          </p>

          {budgetSummary.totalBudget > 0 ? (
            <>
              <div className="h-1.5 rounded-full bg-indigo-100 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${
                    budgetSummary.totalSpent > budgetSummary.totalBudget
                      ? 'bg-rose-600'
                      : budgetSummary.pct >= 80
                      ? 'bg-amber-400'
                      : 'bg-gradient-to-r from-violet-600 to-indigo-600'
                  }`}
                  style={{ width: `${budgetSummary.pct}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] num-tabular">
                <span className="text-slate-900 font-bold">
                  {formatRupiah(budgetSummary.totalSpent, hideBalance)}
                </span>
                <span className="text-slate-600">
                  dari {formatRupiah(budgetSummary.totalBudget, hideBalance)}
                </span>
              </div>
            </>
          ) : (
            <p className="text-xs text-slate-600">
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
          <div className="flex items-center justify-between">
            <span className="w-8 h-8 rounded-xl bg-rose-100 text-rose-600 flex items-center justify-center">
              <Handshake className="w-4 h-4" />
            </span>
            <span className="text-[10px] font-semibold text-slate-600">Hutang Aktif</span>
          </div>
          <p className="text-sm font-extrabold text-slate-900 mt-2 num-tabular truncate">
            {formatRupiah(totalPayable, hideBalance)}
          </p>
        </button>

        <button
          onClick={onGoPlan}
          className="glass-card rounded-2xl p-3.5 text-left active:scale-[0.98] transition"
        >
          <div className="flex items-center justify-between">
            <span className="w-8 h-8 rounded-xl bg-violet-100 text-violet-600 flex items-center justify-center">
              <Sparkles className="w-4 h-4" />
            </span>
            <span className="text-[10px] font-semibold text-slate-600">Target Aktif</span>
          </div>
          <p className="text-sm font-extrabold text-slate-900 mt-2">
            {activeGoalsCount} Impian
          </p>
        </button>
      </section>

      {/* Transaksi Terakhir (Ketuk untuk Edit) */}
      <section>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-bold text-slate-900">Transaksi Terakhir</h3>
          {transactions.length > 0 && (
            <button
              onClick={onGoHistory}
              className="text-xs font-bold text-violet-600 hover:text-violet-700"
            >
              Lihat Semua
            </button>
          )}
        </div>

        {recentTx.length === 0 ? (
          <div className="glass-card rounded-2xl p-8 text-center">
            <p className="text-sm font-semibold text-slate-700">Belum ada transaksi</p>
            <p className="text-xs text-slate-600 mt-1">
              Tekan tombol + di bawah untuk mulai mencatat.
            </p>
          </div>
        ) : (
          <div className="glass-card rounded-2xl p-1.5 space-y-0.5">
            {recentTx.map((tx) => {
              const isTransfer = tx.type === 'transfer';
              const cat = categoryMap[tx.categoryId];
              const fromWallet = walletMap[tx.walletId];
              const toWallet = walletMap[tx.toWalletId];
              const Icon = isTransfer ? ArrowLeftRight : getIcon(cat?.icon);
              const iconColor = isTransfer ? '#6d4aff' : cat?.color || '#64748b';

              return (
                <div
                  key={tx.id}
                  onClick={() => onEditTx(tx)}
                  className="flex items-center justify-between p-2.5 rounded-xl cursor-pointer active:scale-[0.99] hover:bg-indigo-50/60 transition"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className="w-10 h-10 rounded-2xl flex items-center justify-center shrink-0"
                      style={{ backgroundColor: `${iconColor}1f`, color: iconColor }}
                    >
                      <Icon className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 truncate">
                        {isTransfer
                          ? `${fromWallet?.name || 'Dompet'} → ${toWallet?.name || 'Dompet'}`
                          : cat?.name || tx.note || 'Transaksi'}
                      </p>
                      <p className="text-xs text-slate-600 truncate">
                        {formatDateShort(tx.date)} • {tx.note || fromWallet?.name}
                      </p>
                    </div>
                  </div>

                  <p
                    className={`text-sm font-bold shrink-0 ml-2 num-tabular ${
                      tx.type === 'income'
                        ? 'text-emerald-700'
                        : tx.type === 'expense'
                        ? 'text-rose-600'
                        : 'text-violet-600'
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
