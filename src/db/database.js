import Dexie from 'dexie';

export const db = new Dexie('UangKuDB');

// Definisi skema tabel (kolom yang ditulis di sini adalah kolom yang di-index untuk pencarian cepat)
db.version(1).stores({
  wallets: '++id, name, type',
  categories: '++id, name, type',
  transactions: '++id, type, categoryId, walletId, toWalletId, date, createdAt',
  settings: 'key',
});

// Isi data bawaan secara otomatis saat database pertama kali dibuat di HP
db.on('populate', async () => {
  await db.wallets.bulkAdd([
    { name: 'Tunai', type: 'cash', balance: 0, color: '#10b981', icon: 'Banknote' },
    { name: 'Rekening Bank', type: 'bank', balance: 0, color: '#3b82f6', icon: 'Landmark' },
    { name: 'E-Wallet', type: 'ewallet', balance: 0, color: '#8b5cf6', icon: 'Wallet' },
  ]);

  await db.categories.bulkAdd([
    // Kategori Pengeluaran
    { name: 'Makan & Minum', type: 'expense', color: '#f97316', icon: 'Utensils', budget: 0 },
    { name: 'Transportasi', type: 'expense', color: '#06b6d4', icon: 'Car', budget: 0 },
    { name: 'Belanja', type: 'expense', color: '#ec4899', icon: 'ShoppingBag', budget: 0 },
    { name: 'Tagihan & Utilitas', type: 'expense', color: '#eab308', icon: 'Zap', budget: 0 },
    { name: 'Kesehatan', type: 'expense', color: '#ef4444', icon: 'HeartPulse', budget: 0 },
    { name: 'Hiburan', type: 'expense', color: '#a855f7', icon: 'Gamepad2', budget: 0 },
    { name: 'Lainnya', type: 'expense', color: '#64748b', icon: 'MoreHorizontal', budget: 0 },
    // Kategori Pemasukan
    { name: 'Gaji', type: 'income', color: '#22c55e', icon: 'Briefcase', budget: 0 },
    { name: 'Bonus', type: 'income', color: '#14b8a6', icon: 'Gift', budget: 0 },
    { name: 'Usaha / Sampingan', type: 'income', color: '#3b82f6', icon: 'TrendingUp', budget: 0 },
    { name: 'Lainnya', type: 'income', color: '#64748b', icon: 'PlusCircle', budget: 0 },
  ]);

  await db.settings.bulkAdd([
    { key: 'pin', value: '' },
    { key: 'hideBalance', value: false },
  ]);
});

// Tambah transaksi + perbarui saldo dompet secara atomik
export async function addTransaction({
  type,
  amount,
  categoryId = null,
  walletId,
  toWalletId = null,
  date,
  note = '',
}) {
  const nominal = Number(amount);
  if (!nominal || nominal <= 0) throw new Error('Nominal harus lebih dari 0');

  return await db.transaction('rw', db.wallets, db.transactions, async () => {
    const id = await db.transactions.add({
      type,
      amount: nominal,
      categoryId: type === 'transfer' ? null : Number(categoryId),
      walletId: Number(walletId),
      toWalletId: type === 'transfer' ? Number(toWalletId) : null,
      date,
      note: note.trim(),
      createdAt: new Date().toISOString(),
    });

    const sourceWallet = await db.wallets.get(Number(walletId));
    if (!sourceWallet) throw new Error('Dompet asal tidak ditemukan');

    if (type === 'income') {
      await db.wallets.update(sourceWallet.id, { balance: sourceWallet.balance + nominal });
    } else if (type === 'expense') {
      await db.wallets.update(sourceWallet.id, { balance: sourceWallet.balance - nominal });
    } else if (type === 'transfer') {
      const targetWallet = await db.wallets.get(Number(toWalletId));
      if (!targetWallet) throw new Error('Dompet tujuan tidak ditemukan');
      await db.wallets.update(sourceWallet.id, { balance: sourceWallet.balance - nominal });
      await db.wallets.update(targetWallet.id, { balance: targetWallet.balance + nominal });
    }

    return id;
  });
}

// Hapus transaksi + kembalikan saldo dompet ke posisi semula
export async function deleteTransaction(txId) {
  return await db.transaction('rw', db.wallets, db.transactions, async () => {
    const tx = await db.transactions.get(txId);
    if (!tx) return;

    const sourceWallet = await db.wallets.get(tx.walletId);
    if (sourceWallet) {
      if (tx.type === 'income') {
        await db.wallets.update(sourceWallet.id, { balance: sourceWallet.balance - tx.amount });
      } else if (tx.type === 'expense') {
        await db.wallets.update(sourceWallet.id, { balance: sourceWallet.balance + tx.amount });
      } else if (tx.type === 'transfer') {
        const targetWallet = await db.wallets.get(tx.toWalletId);
        await db.wallets.update(sourceWallet.id, { balance: sourceWallet.balance + tx.amount });
        if (targetWallet) {
          await db.wallets.update(targetWallet.id, { balance: targetWallet.balance - tx.amount });
        }
      }
    }

    await db.transactions.delete(txId);
  });
}