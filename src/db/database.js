import Dexie from 'dexie';

export const db = new Dexie('UangKuDB');

// Skema v1 (dipertahankan untuk kompatibilitas migrasi)
db.version(1).stores({
  wallets: '++id, name, type',
  categories: '++id, name, type',
  transactions: '++id, type, categoryId, walletId, toWalletId, date, createdAt',
  settings: 'key',
});

// Skema v2: Tambah Hutang/Piutang, Target Tabungan, dan Tagihan Rutin
db.version(2).stores({
  wallets: '++id, name, type',
  categories: '++id, name, type',
  transactions: '++id, type, categoryId, walletId, toWalletId, date, createdAt',
  settings: 'key',
  debts: '++id, type, status, dueDate, createdAt',
  goals: '++id, status, deadline, createdAt',
  recurring: '++id, type, dueDay, createdAt',
});

// Skema v3: Tambah Monitoring Uang Makan Harian & Anggaran Makan Bulanan
db.version(3).stores({
  wallets: '++id, name, type',
  categories: '++id, name, type',
  transactions: '++id, type, categoryId, walletId, toWalletId, date, createdAt',
  settings: 'key',
  debts: '++id, type, status, dueDate, createdAt',
  goals: '++id, status, deadline, createdAt',
  recurring: '++id, type, dueDay, createdAt',
  dailyMeals: '&date, month',
  mealBudgets: '&month',
});

// Data awal saat database pertama kali dibuat
db.on('populate', async () => {
  await db.wallets.bulkAdd([
    { name: 'Tunai', type: 'cash', balance: 0, color: '#10b981', theme: 'emerald', icon: 'Banknote' },
    { name: 'Rekening Bank', type: 'bank', balance: 0, color: '#3b82f6', theme: 'blue', icon: 'Landmark' },
    { name: 'E-Wallet', type: 'ewallet', balance: 0, color: '#8b5cf6', theme: 'purple', icon: 'Wallet' },
  ]);

  await db.categories.bulkAdd([
    { name: 'Makan & Minum', type: 'expense', color: '#f97316', icon: 'Utensils', budget: 0 },
    { name: 'Transportasi', type: 'expense', color: '#06b6d4', icon: 'Car', budget: 0 },
    { name: 'Belanja', type: 'expense', color: '#ec4899', icon: 'ShoppingBag', budget: 0 },
    { name: 'Tagihan & Utilitas', type: 'expense', color: '#eab308', icon: 'Zap', budget: 0 },
    { name: 'Kesehatan', type: 'expense', color: '#ef4444', icon: 'HeartPulse', budget: 0 },
    { name: 'Hiburan', type: 'expense', color: '#a855f7', icon: 'Gamepad2', budget: 0 },
    { name: 'Lainnya', type: 'expense', color: '#64748b', icon: 'MoreHorizontal', budget: 0 },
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

function getTodayStr() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

// ==========================================
// TRANSAKSI (TAMBAH, EDIT, HAPUS)
// ==========================================
export async function addTransaction({
  type,
  amount,
  categoryId = null,
  walletId,
  toWalletId = null,
  date,
  note = '',
  systemTag = null,
}) {
  const nominal = Number(amount);
  if (!nominal || nominal <= 0) throw new Error('Nominal harus lebih dari 0');

  return await db.transaction('rw', db.wallets, db.transactions, async () => {
    const id = await db.transactions.add({
      type,
      amount: nominal,
      categoryId: type === 'transfer' || !categoryId ? null : Number(categoryId),
      walletId: Number(walletId),
      toWalletId: type === 'transfer' ? Number(toWalletId) : null,
      date: date || getTodayStr(),
      note: note.trim(),
      systemTag,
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

export async function updateTransaction(txId, updated) {
  const nominal = Number(updated.amount);
  if (!nominal || nominal <= 0) throw new Error('Nominal harus lebih dari 0');

  return await db.transaction('rw', db.wallets, db.transactions, async () => {
    const oldTx = await db.transactions.get(txId);
    if (!oldTx) throw new Error('Transaksi tidak ditemukan');

    // 1. Kembalikan efek saldo transaksi lama
    const oldSource = await db.wallets.get(oldTx.walletId);
    if (oldSource) {
      if (oldTx.type === 'income') {
        await db.wallets.update(oldSource.id, { balance: oldSource.balance - oldTx.amount });
      } else if (oldTx.type === 'expense') {
        await db.wallets.update(oldSource.id, { balance: oldSource.balance + oldTx.amount });
      } else if (oldTx.type === 'transfer') {
        const oldTarget = await db.wallets.get(oldTx.toWalletId);
        await db.wallets.update(oldSource.id, { balance: oldSource.balance + oldTx.amount });
        if (oldTarget) {
          await db.wallets.update(oldTarget.id, { balance: oldTarget.balance - oldTx.amount });
        }
      }
    }

    // 2. Terapkan efek saldo transaksi baru
    const newWalletId = Number(updated.walletId);
    const newToWalletId = updated.type === 'transfer' ? Number(updated.toWalletId) : null;
    const newSource = await db.wallets.get(newWalletId);
    if (!newSource) throw new Error('Dompet asal tidak ditemukan');

    if (updated.type === 'income') {
      await db.wallets.update(newSource.id, { balance: newSource.balance + nominal });
    } else if (updated.type === 'expense') {
      await db.wallets.update(newSource.id, { balance: newSource.balance - nominal });
    } else if (updated.type === 'transfer') {
      const newTarget = await db.wallets.get(newToWalletId);
      if (!newTarget) throw new Error('Dompet tujuan tidak ditemukan');
      await db.wallets.update(newSource.id, { balance: newSource.balance - nominal });
      await db.wallets.update(newTarget.id, { balance: newTarget.balance + nominal });
    }

    // 3. Simpan perubahan transaksi
    await db.transactions.update(txId, {
      type: updated.type,
      amount: nominal,
      categoryId: updated.type === 'transfer' || !updated.categoryId ? null : Number(updated.categoryId),
      walletId: newWalletId,
      toWalletId: newToWalletId,
      date: updated.date,
      note: (updated.note || '').trim(),
    });
  });
}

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

// ==========================================
// HUTANG & PIUTANG
// type: 'payable' (Hutang saya) | 'receivable' (Piutang / orang pinjam ke saya)
// ==========================================
export async function addDebt({ type, person, amount, dueDate = '', note = '', walletId = null, syncWallet = false }) {
  const nominal = Number(amount);
  if (!person.trim()) throw new Error('Nama pihak wajib diisi');
  if (!nominal || nominal <= 0) throw new Error('Nominal harus lebih dari 0');

  return await db.transaction('rw', db.debts, db.wallets, db.transactions, async () => {
    const id = await db.debts.add({
      type,
      person: person.trim(),
      amount: nominal,
      paidAmount: 0,
      dueDate,
      note: note.trim(),
      status: 'active',
      createdAt: new Date().toISOString(),
    });

    if (syncWallet && walletId) {
      const wallet = await db.wallets.get(Number(walletId));
      if (wallet) {
        // Jika hutang masuk ke dompet (+), jika meminjamkan uang keluar dari dompet (-)
        const txType = type === 'payable' ? 'income' : 'expense';
        const delta = type === 'payable' ? nominal : -nominal;
        await db.wallets.update(wallet.id, { balance: wallet.balance + delta });
        await db.transactions.add({
          type: txType,
          amount: nominal,
          categoryId: null,
          walletId: wallet.id,
          toWalletId: null,
          date: getTodayStr(),
          note: `${type === 'payable' ? 'Pinjaman dari' : 'Pinjamkan ke'} ${person.trim()}`,
          systemTag: 'debt',
          createdAt: new Date().toISOString(),
        });
      }
    }
    return id;
  });
}

export async function payDebtInstallment({ debtId, amount, walletId = null, syncWallet = true }) {
  const nominal = Number(amount);
  if (!nominal || nominal <= 0) throw new Error('Nominal bayar harus lebih dari 0');

  return await db.transaction('rw', db.debts, db.wallets, db.transactions, async () => {
    const debt = await db.debts.get(debtId);
    if (!debt) throw new Error('Data tidak ditemukan');

    const remaining = Math.max(0, debt.amount - (debt.paidAmount || 0));
    const payAmt = Math.min(nominal, remaining);
    if (payAmt <= 0) return;

    const newPaid = (debt.paidAmount || 0) + payAmt;
    await db.debts.update(debtId, {
      paidAmount: newPaid,
      status: newPaid >= debt.amount ? 'paid' : 'active',
    });

    if (syncWallet && walletId) {
      const wallet = await db.wallets.get(Number(walletId));
      if (wallet) {
        // Bayar hutang -> uang keluar (-). Terima piutang -> uang masuk (+).
        const txType = debt.type === 'payable' ? 'expense' : 'income';
        const delta = debt.type === 'payable' ? -payAmt : payAmt;
        await db.wallets.update(wallet.id, { balance: wallet.balance + delta });
        await db.transactions.add({
          type: txType,
          amount: payAmt,
          categoryId: null,
          walletId: wallet.id,
          toWalletId: null,
          date: getTodayStr(),
          note: `${debt.type === 'payable' ? 'Bayar hutang' : 'Terima piutang'}: ${debt.person}`,
          systemTag: 'debt',
          createdAt: new Date().toISOString(),
        });
      }
    }
  });
}

// ==========================================
// TARGET TABUNGAN (GOALS)
// ==========================================
export async function addGoal({ name, targetAmount, savedAmount = 0, deadline = '', color = '#06b6d4' }) {
  const target = Number(targetAmount);
  const initial = Number(savedAmount) || 0;
  if (!name.trim()) throw new Error('Nama target wajib diisi');
  if (!target || target <= 0) throw new Error('Nominal target harus lebih dari 0');

  return await db.goals.add({
    name: name.trim(),
    targetAmount: target,
    savedAmount: initial,
    deadline,
    color,
    status: initial >= target ? 'completed' : 'active',
    createdAt: new Date().toISOString(),
  });
}

export async function topupGoal({ goalId, amount, walletId = null, syncWallet = true }) {
  const nominal = Number(amount);
  if (!nominal || nominal <= 0) throw new Error('Nominal setor harus lebih dari 0');

  return await db.transaction('rw', db.goals, db.wallets, db.transactions, async () => {
    const goal = await db.goals.get(goalId);
    if (!goal) throw new Error('Target tabungan tidak ditemukan');

    const newSaved = (goal.savedAmount || 0) + nominal;
    await db.goals.update(goalId, {
      savedAmount: newSaved,
      status: newSaved >= goal.targetAmount ? 'completed' : 'active',
    });

    if (syncWallet && walletId) {
      const wallet = await db.wallets.get(Number(walletId));
      if (wallet) {
        await db.wallets.update(wallet.id, { balance: wallet.balance - nominal });
        await db.transactions.add({
          type: 'expense',
          amount: nominal,
          categoryId: null,
          walletId: wallet.id,
          toWalletId: null,
          date: getTodayStr(),
          note: `Tabungan: ${goal.name}`,
          systemTag: 'goal',
          createdAt: new Date().toISOString(),
        });
      }
    }
  });
}