import { useState, useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Search, ChevronLeft, ChevronRight, Trash2, ArrowLeftRight
} from 'lucide-react';
import { db, deleteTransaction } from '../db/database';
import { formatRupiah, getCurrentMonthPrefix, getIcon } from '../utils/format';

function shiftMonth(monthStr, delta) {
  const [y, m] = monthStr.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function formatMonthLabel(monthStr) {
  const [y, m] = monthStr.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('id-ID', {
    month: 'long',
    year: 'numeric',
  });
}

function formatGroupDate(dateStr) {
  const d = new Date(dateStr + 'T00:00:00');
  return d.toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
  });
}

export default function HistoryPage() {
  const wallets = useLiveQuery(() => db.wallets.toArray()) || [];
  const categories = useLiveQuery(() => db.categories.toArray()) || [];
  const transactions = useLiveQuery(() =>
    db.transactions.orderBy('date').reverse().toArray()
  ) || [];
  const hideSetting = useLiveQuery(() => db.settings.get('hideBalance'));

  const hideBalance = hideSetting?.value || false;

  const [selectedMonth, setSelectedMonth] = useState(getCurrentMonthPrefix());
  const [filterType, setFilterType] = useState('all'); // 'all' | 'expense' | 'income' | 'transfer'
  const [search, setSearch] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);

  const walletMap = useMemo(
    () => Object.fromEntries(wallets.map((w) => [w.id, w])),
    [wallets]
  );
  const categoryMap = useMemo(
    () => Object.fromEntries(categories.map((c) => [c.id, c])),
    [categories]
  );

  // Filter berdasarkan bulan, jenis, dan pencarian
  const filteredTx = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions.filter((tx) => {
      if (!tx.date?.startsWith(selectedMonth)) return false;
      if (filterType !== 'all' && tx.type !== filterType) return false;
      if (!q) return true;

      const catName = categoryMap[tx.categoryId]?.name?.toLowerCase() || '';
      const walletName = walletMap[tx.walletId]?.name?.toLowerCase() || '';
      const toWalletName = walletMap[tx.toWalletId]?.name?.toLowerCase() || '';
      const noteText = (tx.note || '').toLowerCase();

      return (
        catName.includes(q) ||
        walletName.includes(q) ||
        toWalletName.includes(q) ||
        noteText.includes(q)
      );
    });
  }, [transactions, selectedMonth, filterType, search, categoryMap, walletMap]);

  // Ringkasan bulanan
  const monthIncome = filteredTx
    .filter((t) => t.type === 'income')
    .reduce((s, t) => s + t.amount, 0);
  const monthExpense = filteredTx
    .filter((t) => t.type === 'expense')
    .reduce((s, t) => s + t.amount, 0);

  // Kelompokkan transaksi per tanggal
  const groupedByDate = useMemo(() => {
    const groups = {};
    for (const tx of filteredTx) {
      if (!groups[tx.date]) groups[tx.date] = [];
      groups[tx.date].push(tx);
    }
    return Object.entries(groups).sort((a, b) => b[0].localeCompare(a[0]));
  }, [filteredTx]);

  const handleDelete = async (id) => {
    await deleteTransaction(id);
    setConfirmDeleteId(null);
  };

  const filters = [
    { id: 'all', label: 'Semua' },
    { id: 'expense', label: 'Keluar' },
    { id: 'income', label: 'Masuk' },
    { id: 'transfer', label: 'Transfer' },
  ];

  return (
    <div className="space-y-4 pb-4">
      {/* Header & Pemilih Bulan */}
      <header className="flex items-center justify-between pt-2">
        <h1 className="text-xl font-bold text-white">Riwayat</h1>
        <div className="flex items-center gap-1 bg-slate-900 border border-slate-800 rounded-xl p-1">
          <button
            onClick={() => setSelectedMonth((m) => shiftMonth(m, -1))}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
            aria-label="Bulan Sebelumnya"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="text-xs font-semibold text-slate-200 px-2 min-w-[105px] text-center">
            {formatMonthLabel(selectedMonth)}
          </span>
          <button
            onClick={() => setSelectedMonth((m) => shiftMonth(m, 1))}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
            aria-label="Bulan Berikutnya"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Ringkasan Bulan */}
      <div className="grid grid-cols-3 gap-2">
        <div className="p-3 rounded-2xl bg-slate-900 border border-slate-800">
          <p className="text-[10px] text-slate-400">Masuk</p>
          <p className="text-xs font-bold text-emerald-400 mt-0.5 truncate">
            {formatRupiah(monthIncome, hideBalance)}
          </p>
        </div>
        <div className="p-3 rounded-2xl bg-slate-900 border border-slate-800">
          <p className="text-[10px] text-slate-400">Keluar</p>
          <p className="text-xs font-bold text-rose-400 mt-0.5 truncate">
            {formatRupiah(monthExpense, hideBalance)}
          </p>
        </div>
        <div className="p-3 rounded-2xl bg-slate-900 border border-slate-800">
          <p className="text-[10px] text-slate-400">Selisih</p>
          <p className="text-xs font-bold text-slate-100 mt-0.5 truncate">
            {formatRupiah(monthIncome - monthExpense, hideBalance)}
          </p>
        </div>
      </div>

      {/* Pencarian & Filter */}
      <div className="space-y-2.5">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Cari catatan, kategori, dompet..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
          />
        </div>

        <div className="flex gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {filters.map((f) => (
            <button
              key={f.id}
              onClick={() => setFilterType(f.id)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-medium shrink-0 transition ${
                filterType === f.id
                  ? 'bg-emerald-500 text-slate-950 font-semibold'
                  : 'bg-slate-900 border border-slate-800 text-slate-400'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Daftar Transaksi per Tanggal */}
      {groupedByDate.length === 0 ? (
        <div className="rounded-2xl bg-slate-900/60 border border-dashed border-slate-800 p-10 text-center">
          <p className="text-sm font-medium text-slate-300">Tidak ada transaksi</p>
          <p className="text-xs text-slate-500 mt-1">
            Belum ada catatan untuk bulan atau filter ini.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {groupedByDate.map(([dateKey, items]) => (
            <div key={dateKey} className="space-y-2">
              <p className="text-xs font-semibold text-slate-400 px-1">
                {formatGroupDate(dateKey)}
              </p>

              {items.map((tx) => {
                const isTransfer = tx.type === 'transfer';
                const cat = categoryMap[tx.categoryId];
                const fromWallet = walletMap[tx.walletId];
                const toWallet = walletMap[tx.toWalletId];
                const Icon = isTransfer ? ArrowLeftRight : getIcon(cat?.icon);
                const iconColor = isTransfer ? '#38bdf8' : cat?.color || '#64748b';
                const isConfirming = confirmDeleteId === tx.id;

                return (
                  <div
                    key={tx.id}
                    className="p-3.5 rounded-2xl bg-slate-900 border border-slate-800/80 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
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
                            {fromWallet?.name}
                            {tx.note ? ` • ${tx.note}` : ''}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <p
                          className={`text-sm font-semibold ${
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
                        <button
                          onClick={() => setConfirmDeleteId(isConfirming ? null : tx.id)}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 transition"
                          aria-label="Hapus"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {/* Konfirmasi Hapus Inline */}
                    {isConfirming && (
                      <div className="flex items-center justify-between pt-2 border-t border-slate-800">
                        <span className="text-xs text-rose-300">
                          Hapus transaksi & kembalikan saldo?
                        </span>
                        <div className="flex gap-2">
                          <button
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2.5 py-1 rounded-lg bg-slate-800 text-xs text-slate-300"
                          >
                            Batal
                          </button>
                          <button
                            onClick={() => handleDelete(tx.id)}
                            className="px-2.5 py-1 rounded-lg bg-rose-500 text-xs font-semibold text-white"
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
          ))}
        </div>
      )}
    </div>
  );
}