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

// Skema v4: Anggaran per bulan, riwayat cicilan/setoran, snapshot kekayaan, struk, sinkronisasi makan
db.version(4).stores({
  wallets: '++id, name, type',
  categories: '++id, name, type',
  transactions: '++id, type, categoryId, walletId, toWalletId, date, createdAt, systemTag, dailyMealDate',
  settings: 'key',
  debts: '++id, type, status, dueDate, createdAt',
  goals: '++id, status, deadline, createdAt',
  recurring: '++id, type, dueDay, createdAt',
  dailyMeals: '&date, month',
  mealBudgets: '&month',
  categoryBudgets: '++id, month, categoryId, [month+categoryId]',
  debtPayments: '++id, debtId, date, createdAt',
  goalTopups: '++id, goalId, date, createdAt',
  netWorthSnapshots: '&month',
  receipts: 'txId',
}).upgrade(async (tx) => {
  // Migrasi budget kategori lama (categories.budget) ke periode bulan berjalan
  const now = new Date();
  const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const cats = await tx.table('categories').toArray();
  for (const cat of cats) {
    const amount = Number(cat.budget) || 0;
    if (amount > 0) {
      await tx.table('categoryBudgets').add({
        categoryId: Number(cat.id),
        month,
        amount,
      });
    }
  }
});

export const DEFAULT_WALLETS = [
  { name: 'Tunai', type: 'cash', balance: 0, color: '#10b981', theme: 'emerald', icon: 'Banknote' },
  { name: 'Rekening Bank', type: 'bank', balance: 0, color: '#3b82f6', theme: 'blue', icon: 'Landmark' },
  { name: 'E-Wallet', type: 'ewallet', balance: 0, color: '#8b5cf6', theme: 'purple', icon: 'Wallet' },
];

export const DEFAULT_CATEGORIES = [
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
];

export const DEFAULT_SETTINGS = [
  { key: 'pin', value: '' },
  { key: 'hideBalance', value: false },
  { key: 'theme', value: 'light' },
  { key: 'paydayDay', value: 1 },
  { key: 'lastBackupAt', value: '' },
  { key: 'receiptAiEnabled', value: false },
  { key: 'receiptAiProvider', value: 'gemini' },
  { key: 'receiptAiKey', value: '' },
  { key: 'receiptAiModel', value: 'gemini-2.5-flash' },
];

export async function seedDefaultWalletsAndCategories() {
  await db.wallets.bulkAdd(DEFAULT_WALLETS.map((w) => ({ ...w })));
  await db.categories.bulkAdd(DEFAULT_CATEGORIES.map((c) => ({ ...c })));
}

// Data awal saat database pertama kali dibuat
db.on('populate', async () => {
  await seedDefaultWalletsAndCategories();
  await db.settings.bulkAdd(DEFAULT_SETTINGS.map((s) => ({ ...s })));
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
  dailyMealDate = null,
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
      dailyMealDate,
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
      systemTag: updated.systemTag !== undefined ? updated.systemTag : oldTx.systemTag ?? null,
      dailyMealDate:
        updated.dailyMealDate !== undefined ? updated.dailyMealDate : oldTx.dailyMealDate ?? null,
    });
  });
}

export async function deleteTransaction(txId) {
  return await db.transaction('rw', db.wallets, db.transactions, db.receipts, async () => {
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
    await db.receipts.delete(txId).catch(() => {});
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

export async function updateDebt(debtId, { type, person, amount, dueDate = '', note = '' }) {
  const nominal = Number(amount);
  if (!person?.trim()) throw new Error('Nama pihak wajib diisi');
  if (!nominal || nominal <= 0) throw new Error('Nominal harus lebih dari 0');

  const debt = await db.debts.get(debtId);
  if (!debt) throw new Error('Data tidak ditemukan');
  const paid = Number(debt.paidAmount) || 0;
  if (nominal < paid) {
    throw new Error(
      `Nominal tidak boleh lebih kecil dari yang sudah terbayar (${paid.toLocaleString('id-ID')}).`
    );
  }

  await db.debts.update(debtId, {
    type: type || debt.type,
    person: person.trim(),
    amount: nominal,
    dueDate,
    note: note.trim(),
    status: paid >= nominal ? 'paid' : 'active',
  });
}

export async function deleteDebt(debtId) {
  return await db.transaction('rw', db.debts, db.debtPayments, async () => {
    await db.debtPayments.where('debtId').equals(debtId).delete();
    await db.debts.delete(debtId);
  });
}

export async function payDebtInstallment({
  debtId,
  amount,
  walletId = null,
  syncWallet = true,
  date = null,
  note = '',
}) {
  const nominal = Number(amount);
  if (!nominal || nominal <= 0) throw new Error('Nominal bayar harus lebih dari 0');

  return await db.transaction('rw', db.debts, db.debtPayments, db.wallets, db.transactions, async () => {
    const debt = await db.debts.get(debtId);
    if (!debt) throw new Error('Data tidak ditemukan');

    const remaining = Math.max(0, debt.amount - (debt.paidAmount || 0));
    const payAmt = Math.min(nominal, remaining);
    if (payAmt <= 0) return;

    const payDate = date || getTodayStr();
    const newPaid = (debt.paidAmount || 0) + payAmt;
    await db.debts.update(debtId, {
      paidAmount: newPaid,
      status: newPaid >= debt.amount ? 'paid' : 'active',
    });

    let usedWalletId = null;
    let usedSync = false;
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
          date: payDate,
          note: `${debt.type === 'payable' ? 'Bayar hutang' : 'Terima piutang'}: ${debt.person}`,
          systemTag: 'debt',
          createdAt: new Date().toISOString(),
        });
        usedWalletId = wallet.id;
        usedSync = true;
      }
    }

    await db.debtPayments.add({
      debtId,
      amount: payAmt,
      date: payDate,
      walletId: usedWalletId,
      syncWallet: usedSync,
      note: (note || '').trim(),
      createdAt: new Date().toISOString(),
    });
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

export async function updateGoal(goalId, { name, targetAmount, deadline = '', color = '#06b6d4' }) {
  const target = Number(targetAmount);
  if (!name?.trim()) throw new Error('Nama target wajib diisi');
  if (!target || target <= 0) throw new Error('Nominal target harus lebih dari 0');

  const goal = await db.goals.get(goalId);
  if (!goal) throw new Error('Target tabungan tidak ditemukan');
  const saved = Number(goal.savedAmount) || 0;

  await db.goals.update(goalId, {
    name: name.trim(),
    targetAmount: target,
    deadline,
    color,
    status: saved >= target ? 'completed' : 'active',
  });
}

export async function deleteGoal(goalId) {
  return await db.transaction('rw', db.goals, db.goalTopups, async () => {
    await db.goalTopups.where('goalId').equals(goalId).delete();
    await db.goals.delete(goalId);
  });
}

export async function topupGoal({
  goalId,
  amount,
  walletId = null,
  syncWallet = true,
  date = null,
  note = '',
}) {
  const nominal = Number(amount);
  if (!nominal || nominal <= 0) throw new Error('Nominal setor harus lebih dari 0');

  return await db.transaction('rw', db.goals, db.goalTopups, db.wallets, db.transactions, async () => {
    const goal = await db.goals.get(goalId);
    if (!goal) throw new Error('Target tabungan tidak ditemukan');

    const topupDate = date || getTodayStr();
    const newSaved = (goal.savedAmount || 0) + nominal;
    await db.goals.update(goalId, {
      savedAmount: newSaved,
      status: newSaved >= goal.targetAmount ? 'completed' : 'active',
    });

    let usedWalletId = null;
    let usedSync = false;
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
          date: topupDate,
          note: `Tabungan: ${goal.name}`,
          systemTag: 'goal',
          createdAt: new Date().toISOString(),
        });
        usedWalletId = wallet.id;
        usedSync = true;
      }
    }

    await db.goalTopups.add({
      goalId,
      amount: nominal,
      date: topupDate,
      walletId: usedWalletId,
      syncWallet: usedSync,
      note: (note || '').trim(),
      createdAt: new Date().toISOString(),
    });
  });
}

// ==========================================
// ANGGARAN KATEGORI PER PERIODE (categoryBudgets)
// ==========================================
async function findCategoryBudgetRow(month, categoryId) {
  const catId = Number(categoryId);
  return db.categoryBudgets
    .where('month')
    .equals(month)
    .filter((row) => Number(row.categoryId) === catId)
    .first();
}

export async function getCategoryBudgetsMap(month) {
  const rows = await db.categoryBudgets.where('month').equals(month).toArray();
  const map = {};
  for (const row of rows) {
    map[Number(row.categoryId)] = Number(row.amount) || 0;
  }
  return map;
}

export async function setCategoryBudget(month, categoryId, amount) {
  const catId = Number(categoryId);
  const val = Math.max(0, Number(amount) || 0);
  const existing = await findCategoryBudgetRow(month, catId);
  if (existing) {
    if (val > 0) await db.categoryBudgets.update(existing.id, { amount: val });
    else await db.categoryBudgets.delete(existing.id);
  } else if (val > 0) {
    await db.categoryBudgets.add({ month, categoryId: catId, amount: val });
  }
  // Sinkronkan kolom lama categories.budget sebagai nilai terakhir (kompatibilitas)
  await db.categories.update(catId, { budget: val });
}

export async function copyCategoryBudgets(sourceMonth, targetMonth) {
  const rows = await db.categoryBudgets.where('month').equals(sourceMonth).toArray();
  if (!rows.length) return 0;
  await db.transaction('rw', db.categoryBudgets, async () => {
    for (const row of rows) {
      const amount = Number(row.amount) || 0;
      if (amount <= 0) continue;
      const existing = await db.categoryBudgets
        .where('month')
        .equals(targetMonth)
        .filter((r) => Number(r.categoryId) === Number(row.categoryId))
        .first();
      if (existing) await db.categoryBudgets.update(existing.id, { amount });
      else
        await db.categoryBudgets.add({
          month: targetMonth,
          categoryId: Number(row.categoryId),
          amount,
        });
    }
  });
  return rows.length;
}

export async function deleteCategoryWithBudgets(categoryId) {
  const catId = Number(categoryId);
  return await db.transaction('rw', db.categories, db.categoryBudgets, async () => {
    await db.categoryBudgets.filter((r) => Number(r.categoryId) === catId).delete();
    await db.categories.delete(catId);
  });
}

// ==========================================
// SINKRONISASI MAKAN HARIAN -> TRANSAKSI & DOMPET
// ==========================================
export async function saveMealDay({
  date,
  month,
  morning = 0,
  lunch = 0,
  dinner = 0,
  other = 0,
  note = '',
  syncEnabled = false,
  walletId = null,
  categoryId = null,
}) {
  const m = Number(morning) || 0;
  const l = Number(lunch) || 0;
  const d = Number(dinner) || 0;
  const o = Number(other) || 0;
  const total = m + l + d + o;
  const cleanNote = (note || '').trim();

  return await db.transaction(
    'rw',
    db.dailyMeals,
    db.transactions,
    db.wallets,
    db.categories,
    db.receipts,
    async () => {
      const existingMeal = await db.dailyMeals.get(date);
      let linkedTx = null;

      if (existingMeal?.transactionId) {
        linkedTx = (await db.transactions.get(existingMeal.transactionId)) || null;
      }
      if (!linkedTx) {
        const candidates = await db.transactions
          .filter((t) => t.systemTag === 'dailyMeal' && t.dailyMealDate === date)
          .toArray();
        linkedTx = candidates[0] || null;
      }

      let transactionId = null;
      if (syncEnabled && total > 0) {
        let resolvedWalletId = Number(walletId) || Number(existingMeal?.walletId) || null;
        if (!resolvedWalletId) {
          const anyWallet = await db.wallets.toCollection().first();
          resolvedWalletId = anyWallet?.id || null;
        }
        if (!resolvedWalletId) throw new Error('Belum ada dompet untuk sinkronisasi.');

        let resolvedCategoryId = Number(categoryId) || Number(existingMeal?.categoryId) || null;
        if (!resolvedCategoryId) {
          const cats = await db.categories.where('type').equals('expense').toArray();
          const mealCat = cats.find((c) => /makan/i.test(c.name)) || cats[0];
          resolvedCategoryId = mealCat?.id || null;
        }

        const payload = {
          type: 'expense',
          amount: total,
          categoryId: resolvedCategoryId,
          walletId: resolvedWalletId,
          toWalletId: null,
          date,
          note: cleanNote ? `Makan harian: ${cleanNote}` : 'Makan harian',
          systemTag: 'dailyMeal',
          dailyMealDate: date,
        };

        if (linkedTx) {
          await updateTransaction(linkedTx.id, payload);
          transactionId = linkedTx.id;
        } else {
          transactionId = await addTransaction(payload);
        }
        walletId = resolvedWalletId;
        categoryId = resolvedCategoryId;
      } else if (linkedTx) {
        await deleteTransaction(linkedTx.id);
        transactionId = null;
      }

      const record = {
        date,
        month,
        morning: m,
        lunch: l,
        dinner: d,
        other: o,
        note: cleanNote,
        syncEnabled: Boolean(syncEnabled && total > 0),
        walletId: walletId ? Number(walletId) : existingMeal?.walletId ?? null,
        categoryId: categoryId ? Number(categoryId) : existingMeal?.categoryId ?? null,
        transactionId,
      };
      await db.dailyMeals.put(record);
      return record;
    }
  );
}

export async function deleteMealDay(date) {
  return await db.transaction('rw', db.dailyMeals, db.transactions, db.wallets, db.receipts, async () => {
    const meal = await db.dailyMeals.get(date);
    if (!meal) return;
    let linkedTx = null;
    if (meal.transactionId) {
      linkedTx = (await db.transactions.get(meal.transactionId)) || null;
    }
    if (!linkedTx) {
      const candidates = await db.transactions
        .filter((t) => t.systemTag === 'dailyMeal' && t.dailyMealDate === date)
        .toArray();
      linkedTx = candidates[0] || null;
    }
    if (linkedTx) await deleteTransaction(linkedTx.id);
    await db.dailyMeals.delete(date);
  });
}

// ==========================================
// SNAPSHOT KEKAYAAN BERSIH
// ==========================================
export async function saveNetWorthSnapshot(month, snapshot) {
  if (!month) return;
  await db.netWorthSnapshots.put({
    month,
    netWorth: Number(snapshot.netWorth) || 0,
    totalCash: Number(snapshot.totalCash) || 0,
    totalReceivable: Number(snapshot.totalReceivable) || 0,
    totalPayable: Number(snapshot.totalPayable) || 0,
    updatedAt: new Date().toISOString(),
  });
}