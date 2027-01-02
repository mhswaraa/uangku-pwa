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

// Skema v5: Master barang/jasa, barang per anggaran, dan riwayat harga mandiri
db.version(5).stores({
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
  items: '++id, normalizedName, type, categoryId, archived, createdAt',
  budgetItems: '++id, month, categoryId, itemId, [month+categoryId], archived',
  priceRecords: '++id, itemId, date, txId, source, merchant, importKey, [itemId+date]',
}).upgrade(async (tx) => {
  // Tidak menghapus atau mengubah data lama; hanya pastikan setting baru tersedia
  const existingThreshold = await tx.table('settings').get('priceAlertThresholdPct');
  if (!existingThreshold) {
    await tx.table('settings').put({ key: 'priceAlertThresholdPct', value: 10 });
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
  { key: 'priceAlertThresholdPct', value: 10 },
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

export function normalizeItemName(name) {
  return String(name || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanAliasesList(aliases, mainNormalized = '') {
  const seen = new Set();
  const out = [];
  for (const raw of Array.isArray(aliases) ? aliases : []) {
    const trimmed = String(raw || '').trim();
    if (!trimmed) continue;
    const norm = normalizeItemName(trimmed);
    if (!norm || norm === mainNormalized || seen.has(norm)) continue;
    seen.add(norm);
    out.push(trimmed);
  }
  return out;
}

function preparePriceRecordPayload(line, { txId = null, defaultDate = '', defaultMerchant = '' } = {}) {
  const itemId = Number(line?.itemId);
  if (!itemId) return null;

  const packSize = line.packSize !== undefined && line.packSize !== null && Number(line.packSize) > 0
    ? Number(line.packSize)
    : null;
  const packCount = line.packCount !== undefined && line.packCount !== null && Number(line.packCount) > 0
    ? Number(line.packCount)
    : null;

  let qty = Number(line.qty);
  if (!(qty > 0)) {
    qty = packSize && packCount ? packSize * packCount : 1;
  }
  qty = Math.round(qty * 10000) / 10000;

  let total = Math.round(Number(line.total) || 0);
  let unitPrice = Number(line.unitPrice) || 0;
  if (total <= 0 && unitPrice > 0) {
    total = Math.round(unitPrice * qty);
  }
  if (unitPrice <= 0 && total > 0 && qty > 0) {
    unitPrice = total / qty;
  }
  if (total <= 0 || unitPrice <= 0) return null;
  unitPrice = Math.abs(unitPrice - Math.round(unitPrice)) < 0.01
    ? Math.round(unitPrice)
    : Math.round(unitPrice * 100) / 100;

  return {
    itemId,
    date: String(line.date || defaultDate || getTodayStr()),
    qty,
    unit: String(line.unit || 'pcs').trim() || 'pcs',
    packSize,
    packCount,
    unitPrice,
    total,
    merchant: String(line.merchant ?? defaultMerchant ?? '').trim(),
    txId: txId !== null && txId !== undefined ? Number(txId) : null,
    source: ['manual', 'scan', 'recurring'].includes(line.source) ? line.source : 'manual',
    trackingKind: line.trackingKind === 'variable_bill' ? 'variable_bill' : 'unit_price',
    rawLineName: String(line.rawLineName || '').trim(),
    importKey: line.importKey ? String(line.importKey) : null,
    createdAt: line.createdAt || new Date().toISOString(),
  };
}

// ==========================================
// TRANSAKSI (TAMBAH, EDIT, HAPUS)
// ==========================================
export async function addTransaction(
  {
    type,
    amount,
    categoryId = null,
    walletId,
    toWalletId = null,
    date,
    note = '',
    systemTag = null,
    dailyMealDate = null,
  },
  options = {}
) {
  const nominal = Number(amount);
  if (!nominal || nominal <= 0) throw new Error('Nominal harus lebih dari 0');
  const priceLines = Array.isArray(options?.priceLines) ? options.priceLines : [];

  return await db.transaction('rw', db.wallets, db.transactions, db.priceRecords, async () => {
    const txDate = date || getTodayStr();
    const id = await db.transactions.add({
      type,
      amount: nominal,
      categoryId: type === 'transfer' || !categoryId ? null : Number(categoryId),
      walletId: Number(walletId),
      toWalletId: type === 'transfer' ? Number(toWalletId) : null,
      date: txDate,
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

    if (type === 'expense' && priceLines.length > 0) {
      const records = priceLines
        .map((line) => preparePriceRecordPayload(line, { txId: id, defaultDate: txDate }))
        .filter(Boolean);
      if (records.length > 0) {
        await db.priceRecords.bulkAdd(records);
      }
    }

    return id;
  });
}

export async function updateTransaction(txId, updated, options = {}) {
  const nominal = Number(updated.amount);
  if (!nominal || nominal <= 0) throw new Error('Nominal harus lebih dari 0');
  const hasPriceLinesOption = options && Object.prototype.hasOwnProperty.call(options, 'priceLines');

  return await db.transaction('rw', db.wallets, db.transactions, db.priceRecords, async () => {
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

    // 4. Sinkronkan riwayat harga terkait dalam transaksi yang sama (tanpa duplikasi)
    if (hasPriceLinesOption) {
      await db.priceRecords.where('txId').equals(txId).delete();
      if (updated.type === 'expense' && Array.isArray(options.priceLines) && options.priceLines.length > 0) {
        const records = options.priceLines
          .map((line) => preparePriceRecordPayload(line, { txId, defaultDate: updated.date }))
          .filter(Boolean);
        if (records.length > 0) {
          await db.priceRecords.bulkAdd(records);
        }
      }
    } else if (updated.type !== 'expense') {
      await db.priceRecords.where('txId').equals(txId).delete();
    } else if (updated.date && updated.date !== oldTx.date) {
      await db.priceRecords.where('txId').equals(txId).modify({ date: updated.date });
    }
  });
}

export async function deleteTransaction(txId) {
  return await db.transaction('rw', db.wallets, db.transactions, db.receipts, db.priceRecords, async () => {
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
    await db.priceRecords.where('txId').equals(txId).delete();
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
  const sourceItems = await db.budgetItems
    .where('month')
    .equals(sourceMonth)
    .filter((bi) => !bi.archived)
    .toArray();
  if (!rows.length && !sourceItems.length) return 0;

  await db.transaction('rw', db.categoryBudgets, db.budgetItems, async () => {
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

    if (sourceItems.length > 0) {
      const existingTarget = await db.budgetItems.where('month').equals(targetMonth).toArray();
      const targetKeys = new Set(
        existingTarget.map((bi) => `${Number(bi.categoryId)}:${Number(bi.itemId)}`)
      );
      const nowIso = new Date().toISOString();
      for (const bi of sourceItems) {
        const key = `${Number(bi.categoryId)}:${Number(bi.itemId)}`;
        if (targetKeys.has(key)) continue;
        await db.budgetItems.add({
          month: targetMonth,
          categoryId: Number(bi.categoryId),
          itemId: Number(bi.itemId),
          plannedQty: Number(bi.plannedQty) || 1,
          unit: bi.unit || 'pcs',
          estimatedUnitPrice: Number(bi.estimatedUnitPrice) || 0,
          archived: false,
          createdAt: nowIso,
          updatedAt: nowIso,
        });
      }
    }
  });
  return rows.length;
}

export async function deleteCategoryWithBudgets(categoryId) {
  const catId = Number(categoryId);
  return await db.transaction(
    'rw',
    db.categories,
    db.categoryBudgets,
    db.budgetItems,
    db.items,
    async () => {
      await db.categoryBudgets.filter((r) => Number(r.categoryId) === catId).delete();
      await db.budgetItems.filter((r) => Number(r.categoryId) === catId).delete();
      await db.items.filter((it) => Number(it.categoryId) === catId).modify({ categoryId: null });
      await db.categories.delete(catId);
    }
  );
}

// ==========================================
// MASTER BARANG / JASA & BARANG PER ANGGARAN
// ==========================================
export async function createItem({
  name,
  type = 'goods',
  unit = 'pcs',
  categoryId = null,
  aliases = [],
  priceTrackingMode = 'unit_price',
}) {
  const trimmed = String(name || '').trim();
  if (!trimmed) throw new Error('Nama barang/jasa wajib diisi.');
  const normalizedName = normalizeItemName(trimmed);
  const nowIso = new Date().toISOString();
  return await db.items.add({
    name: trimmed,
    normalizedName,
    aliases: cleanAliasesList(aliases, normalizedName),
    type: type === 'service' ? 'service' : 'goods',
    unit: String(unit || 'pcs').trim() || 'pcs',
    categoryId: categoryId ? Number(categoryId) : null,
    priceTrackingMode: priceTrackingMode === 'variable_bill' ? 'variable_bill' : 'unit_price',
    archived: false,
    createdAt: nowIso,
    updatedAt: nowIso,
  });
}

export async function updateItem(itemId, patch) {
  const existing = await db.items.get(Number(itemId));
  if (!existing) throw new Error('Barang/jasa tidak ditemukan.');
  const nextName = patch.name !== undefined ? String(patch.name).trim() : existing.name;
  if (!nextName) throw new Error('Nama barang/jasa wajib diisi.');
  const normalizedName = normalizeItemName(nextName);
  const rawAliases = patch.aliases !== undefined ? patch.aliases : existing.aliases;
  await db.items.update(existing.id, {
    name: nextName,
    normalizedName,
    aliases: cleanAliasesList(rawAliases, normalizedName),
    type: patch.type !== undefined ? (patch.type === 'service' ? 'service' : 'goods') : existing.type,
    unit: patch.unit !== undefined ? String(patch.unit || 'pcs').trim() || 'pcs' : existing.unit,
    categoryId:
      patch.categoryId !== undefined
        ? patch.categoryId
          ? Number(patch.categoryId)
          : null
        : existing.categoryId ?? null,
    priceTrackingMode:
      patch.priceTrackingMode !== undefined
        ? patch.priceTrackingMode === 'variable_bill'
          ? 'variable_bill'
          : 'unit_price'
        : existing.priceTrackingMode || 'unit_price',
    archived: patch.archived !== undefined ? Boolean(patch.archived) : Boolean(existing.archived),
    updatedAt: new Date().toISOString(),
  });
}

export async function addItemAlias(itemId, alias) {
  const existing = await db.items.get(Number(itemId));
  if (!existing) return;
  const nextAliases = cleanAliasesList([...(existing.aliases || []), alias], existing.normalizedName);
  await db.items.update(existing.id, {
    aliases: nextAliases,
    updatedAt: new Date().toISOString(),
  });
}

export async function mergeItems(sourceItemId, targetItemId) {
  const srcId = Number(sourceItemId);
  const tgtId = Number(targetItemId);
  if (!srcId || !tgtId || srcId === tgtId) {
    throw new Error('Pilih dua barang berbeda untuk digabungkan.');
  }

  return await db.transaction(
    'rw',
    db.items,
    db.budgetItems,
    db.priceRecords,
    db.recurring,
    async () => {
      const src = await db.items.get(srcId);
      const tgt = await db.items.get(tgtId);
      if (!src || !tgt) throw new Error('Data barang tidak ditemukan.');

      const mergedAliases = cleanAliasesList(
        [...(tgt.aliases || []), src.name, ...(src.aliases || [])],
        tgt.normalizedName
      );
      await db.items.update(tgtId, {
        aliases: mergedAliases,
        updatedAt: new Date().toISOString(),
      });

      await db.priceRecords.where('itemId').equals(srcId).modify({ itemId: tgtId });
      await db.recurring.filter((r) => Number(r.itemId) === srcId).modify({ itemId: tgtId });

      const srcBudgetItems = await db.budgetItems.where('itemId').equals(srcId).toArray();
      for (const bi of srcBudgetItems) {
        const dup = await db.budgetItems
          .where('[month+categoryId]')
          .equals([bi.month, Number(bi.categoryId)])
          .filter((x) => Number(x.itemId) === tgtId)
          .first();
        if (dup) {
          await db.budgetItems.delete(bi.id);
        } else {
          await db.budgetItems.update(bi.id, { itemId: tgtId, updatedAt: new Date().toISOString() });
        }
      }

      await db.items.delete(srcId);
    }
  );
}

export async function addBudgetItem({
  month,
  categoryId,
  itemId,
  plannedQty = 1,
  unit = '',
  estimatedUnitPrice = 0,
}) {
  if (!month || !categoryId || !itemId) {
    throw new Error('Data anggaran dan barang wajib lengkap.');
  }
  const qty = Number(plannedQty);
  if (!(qty > 0)) throw new Error('Jumlah rencana harus lebih dari 0.');
  const estPrice = Math.max(0, Math.round(Number(estimatedUnitPrice) || 0));
  const item = await db.items.get(Number(itemId));
  if (!item) throw new Error('Barang/jasa tidak ditemukan.');

  const existing = await db.budgetItems
    .where('[month+categoryId]')
    .equals([month, Number(categoryId)])
    .filter((bi) => Number(bi.itemId) === Number(itemId))
    .first();

  const nowIso = new Date().toISOString();
  if (existing) {
    await db.budgetItems.update(existing.id, {
      plannedQty: qty,
      unit: String(unit || item.unit || 'pcs').trim() || 'pcs',
      estimatedUnitPrice: estPrice,
      archived: false,
      updatedAt: nowIso,
    });
    return existing.id;
  }

  return await db.budgetItems.add({
    month,
    categoryId: Number(categoryId),
    itemId: Number(itemId),
    plannedQty: qty,
    unit: String(unit || item.unit || 'pcs').trim() || 'pcs',
    estimatedUnitPrice: estPrice,
    archived: false,
    createdAt: nowIso,
    updatedAt: nowIso,
  });
}

export async function updateBudgetItem(id, patch) {
  const existing = await db.budgetItems.get(Number(id));
  if (!existing) throw new Error('Barang anggaran tidak ditemukan.');
  const qty = patch.plannedQty !== undefined ? Number(patch.plannedQty) : existing.plannedQty;
  if (!(qty > 0)) throw new Error('Jumlah rencana harus lebih dari 0.');
  await db.budgetItems.update(existing.id, {
    plannedQty: qty,
    unit: patch.unit !== undefined ? String(patch.unit || 'pcs').trim() || 'pcs' : existing.unit,
    estimatedUnitPrice:
      patch.estimatedUnitPrice !== undefined
        ? Math.max(0, Math.round(Number(patch.estimatedUnitPrice) || 0))
        : existing.estimatedUnitPrice,
    archived: patch.archived !== undefined ? Boolean(patch.archived) : Boolean(existing.archived),
    updatedAt: new Date().toISOString(),
  });
}

// Menghapus dari anggaran TIDAK menghapus master item maupun riwayat harga (priceRecords)
export async function deleteBudgetItem(id) {
  await db.budgetItems.delete(Number(id));
}

export async function copyBudgetItems(sourceMonth, targetMonth, categoryId = null) {
  const sourceItems = await db.budgetItems
    .where('month')
    .equals(sourceMonth)
    .filter((bi) => !bi.archived && (categoryId === null || Number(bi.categoryId) === Number(categoryId)))
    .toArray();
  if (sourceItems.length === 0) return 0;

  let copied = 0;
  await db.transaction('rw', db.budgetItems, async () => {
    const existingTarget = await db.budgetItems
      .where('month')
      .equals(targetMonth)
      .filter((bi) => categoryId === null || Number(bi.categoryId) === Number(categoryId))
      .toArray();
    const targetKeys = new Set(
      existingTarget.map((bi) => `${Number(bi.categoryId)}:${Number(bi.itemId)}`)
    );
    const nowIso = new Date().toISOString();
    for (const bi of sourceItems) {
      const key = `${Number(bi.categoryId)}:${Number(bi.itemId)}`;
      if (targetKeys.has(key)) continue;
      await db.budgetItems.add({
        month: targetMonth,
        categoryId: Number(bi.categoryId),
        itemId: Number(bi.itemId),
        plannedQty: Number(bi.plannedQty) || 1,
        unit: bi.unit || 'pcs',
        estimatedUnitPrice: Number(bi.estimatedUnitPrice) || 0,
        archived: false,
        createdAt: nowIso,
        updatedAt: nowIso,
      });
      copied += 1;
    }
  });
  return copied;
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
    db.priceRecords,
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
  return await db.transaction(
    'rw',
    db.dailyMeals,
    db.transactions,
    db.wallets,
    db.receipts,
    db.priceRecords,
    async () => {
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

// ==========================================
// BAYAR TAGIHAN RUTIN + CATAT RIWAYAT HARGA/TAGIHAN
// ==========================================
export async function payRecurringBill({
  recurringItem,
  amount,
  date,
  periodKey,
  cycle = 'monthly',
  walletId,
  categoryId = null,
  recordPrice = false,
  itemId = null,
  qty = 1,
  unit = 'bulan',
  trackingKind = 'variable_bill',
  merchant = '',
}) {
  const nominal = Number(amount);
  if (!nominal || nominal <= 0) throw new Error('Nominal harus lebih dari 0');

  return await db.transaction(
    'rw',
    db.wallets,
    db.transactions,
    db.recurring,
    db.items,
    db.priceRecords,
    async () => {
      const txDate = date || getTodayStr();
      let resolvedItemId = itemId ? Number(itemId) : null;

      if (recordPrice && recurringItem.type === 'expense') {
        if (!resolvedItemId) {
          const norm = normalizeItemName(recurringItem.name);
          const existing = await db.items.where('normalizedName').equals(norm).first();
          if (existing) {
            resolvedItemId = existing.id;
            if (existing.archived) {
              await db.items.update(existing.id, {
                archived: false,
                updatedAt: new Date().toISOString(),
              });
            }
          } else {
            const nowIso = new Date().toISOString();
            resolvedItemId = await db.items.add({
              name: String(recurringItem.name || 'Tagihan').trim(),
              normalizedName: norm,
              aliases: [],
              type: 'service',
              unit: String(unit || 'bulan').trim() || 'bulan',
              categoryId: categoryId ? Number(categoryId) : null,
              priceTrackingMode: trackingKind === 'variable_bill' ? 'variable_bill' : 'unit_price',
              archived: false,
              createdAt: nowIso,
              updatedAt: nowIso,
            });
          }
        }
      }

      const safeQty = Number(qty) > 0 ? Number(qty) : 1;
      const priceLines =
        recordPrice && recurringItem.type === 'expense' && resolvedItemId
          ? [
              {
                itemId: resolvedItemId,
                date: txDate,
                qty: safeQty,
                unit: String(unit || 'bulan').trim() || 'bulan',
                unitPrice: nominal / safeQty,
                total: nominal,
                merchant: String(merchant || recurringItem.name || '').trim(),
                source: 'recurring',
                trackingKind: trackingKind === 'variable_bill' ? 'variable_bill' : 'unit_price',
              },
            ]
          : [];

      const txId = await addTransaction(
        {
          type: recurringItem.type,
          amount: nominal,
          categoryId,
          walletId: Number(walletId),
          date: txDate,
          note: `Rutin: ${recurringItem.name}`,
          systemTag: 'recurring',
        },
        { priceLines }
      );

      await db.recurring.update(recurringItem.id, {
        lastPaidPeriod: periodKey,
        ...(cycle === 'monthly' ? { lastPaidMonth: periodKey } : {}),
        ...(resolvedItemId ? { itemId: resolvedItemId } : {}),
        ...(recordPrice
          ? {
              priceTrackingMode:
                trackingKind === 'variable_bill' ? 'variable_bill' : 'unit_price',
              unit: String(unit || 'bulan').trim() || 'bulan',
            }
          : {}),
      });

      return txId;
    }
  );
}

// ==========================================
// IMPOR OPSIONAL DARI RECEIPTS.SCAN.ITEMS LAMA (IDEMPOTEN)
// ==========================================
export async function importReceiptPriceLines(entries = []) {
  if (!Array.isArray(entries) || entries.length === 0) return { imported: 0, skipped: 0 };

  return await db.transaction('rw', db.items, db.priceRecords, async () => {
    const existingKeys = new Set(
      (await db.priceRecords.toArray())
        .map((r) => r.importKey)
        .filter(Boolean)
    );

    let imported = 0;
    let skipped = 0;

    for (const entry of entries) {
      if (!entry || !entry.importKey || existingKeys.has(entry.importKey)) {
        skipped += 1;
        continue;
      }

      let itemId = entry.itemId ? Number(entry.itemId) : null;
      if (!itemId && entry.newItemName) {
        const norm = normalizeItemName(entry.newItemName);
        const existing = await db.items.where('normalizedName').equals(norm).first();
        if (existing) {
          itemId = existing.id;
        } else {
          const nowIso = new Date().toISOString();
          itemId = await db.items.add({
            name: String(entry.newItemName).trim(),
            normalizedName: norm,
            aliases: entry.saveAlias && entry.rawLineName
              ? cleanAliasesList([entry.rawLineName], norm)
              : [],
            type: entry.itemType === 'service' ? 'service' : 'goods',
            unit: String(entry.unit || 'pcs').trim() || 'pcs',
            categoryId: entry.categoryId ? Number(entry.categoryId) : null,
            priceTrackingMode: 'unit_price',
            archived: false,
            createdAt: nowIso,
            updatedAt: nowIso,
          });
        }
      } else if (itemId && entry.saveAlias && entry.rawLineName) {
        const existing = await db.items.get(itemId);
        if (existing) {
          const nextAliases = cleanAliasesList(
            [...(existing.aliases || []), entry.rawLineName],
            existing.normalizedName
          );
          await db.items.update(itemId, {
            aliases: nextAliases,
            updatedAt: new Date().toISOString(),
          });
        }
      }

      if (!itemId) {
        skipped += 1;
        continue;
      }

      const payload = preparePriceRecordPayload(
        {
          ...entry,
          itemId,
          source: 'scan',
        },
        { txId: entry.txId, defaultDate: entry.date, defaultMerchant: entry.merchant }
      );
      if (!payload) {
        skipped += 1;
        continue;
      }

      await db.priceRecords.add(payload);
      existingKeys.add(entry.importKey);
      imported += 1;
    }

    return { imported, skipped };
  });
}