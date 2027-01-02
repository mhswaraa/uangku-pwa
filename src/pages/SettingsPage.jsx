import { useState, useRef, useEffect, useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ShieldCheck, Download, Upload, Lock, Plus, Trash2, CheckCircle2, AlertCircle,
  Moon, Sun, CalendarDays, FileSpreadsheet, FileText, Cloud, ChevronLeft, ChevronRight,
  Sparkles, Eye, EyeOff, Wifi, WifiOff, ScanLine, TrendingUp,
} from 'lucide-react';
import {
  db, DEFAULT_SETTINGS, seedDefaultWalletsAndCategories, deleteTransaction, setCategoryBudget,
} from '../db/database';
import {
  getCurrentPeriodKey, shiftMonthKey, getPeriodRange, normalizeStartDay, getTodayStr,
  formatPeriodPickerLabel, formatPeriodRangeLabel,
} from '../utils/period';
import {
  getPeriodTotals, getYearTotals, isDateInYearPeriod, MONTH_NAMES, getBackupAgeInfo,
} from '../utils/analytics';
import {
  downloadBlob, buildTransactionsCsv, buildMealsCsv, buildPriceHistoryCsv, buildCashFlowPdf,
} from '../utils/export';
import { calcPersonalInflation } from '../utils/priceAnalytics';
import { blobToDataUrl, dataUrlToBlob } from '../utils/image';
import { AI_SETTING_KEYS, AI_PROVIDERS, getProviderInfo } from '../utils/receiptAI';

// Label ramah untuk setiap tabel IndexedDB
const TABLE_LABELS = {
  wallets: 'Dompet/Kartu',
  categories: 'Kategori',
  transactions: 'Transaksi',
  settings: 'Pengaturan',
  dailyMeals: 'Catatan Makan Harian',
  mealBudgets: 'Anggaran Makan Bulanan',
  debts: 'Hutang & Piutang',
  goals: 'Target Tabungan',
  recurring: 'Tagihan Rutin',
  categoryBudgets: 'Anggaran Kategori per Periode',
  debtPayments: 'Riwayat Cicilan Hutang',
  goalTopups: 'Riwayat Setoran Target',
  netWorthSnapshots: 'Snapshot Kekayaan Bersih',
  receipts: 'Foto Struk',
  items: 'Master Barang & Jasa',
  budgetItems: 'Barang per Anggaran',
  priceRecords: 'Riwayat Harga',
};

// Modul reset selektif
const RESET_MODULES = [
  {
    key: 'transactions',
    label: 'Transaksi & Saldo',
    tables: ['transactions', 'receipts', 'netWorthSnapshots'],
    desc: 'Menghapus semua transaksi, foto struk, riwayat harga yang tertaut transaksi, snapshot kekayaan bersih, mereset saldo dompet ke Rp 0, serta menghapus status sinkron makan harian & status lunas tagihan rutin.',
    run: async () => {
      await db.transaction(
        'rw',
        db.transactions,
        db.receipts,
        db.priceRecords,
        db.wallets,
        db.netWorthSnapshots,
        db.dailyMeals,
        db.recurring,
        async () => {
          await db.transactions.clear();
          await db.receipts.clear();
          await db.priceRecords.filter((r) => r.txId !== null && r.txId !== undefined).delete();
          await db.netWorthSnapshots.clear();
          const allWallets = await db.wallets.toArray();
          for (const w of allWallets) {
            await db.wallets.update(w.id, { balance: 0 });
          }
          await db.dailyMeals.toCollection().modify({ syncEnabled: false, transactionId: null });
          await db.recurring.toCollection().modify({ lastPaidPeriod: '', lastPaidMonth: '' });
        }
      );
    },
  },
  {
    key: 'dailyMeals',
    label: 'Catatan Makan Harian',
    tables: ['dailyMeals', 'mealBudgets'],
    desc: 'Menghapus semua catatan makan harian & anggaran makan bulanan. Transaksi hasil sinkronisasi makan ikut dihapus dan saldo dompet dikembalikan.',
    run: async () => {
      const linked = await db.transactions.filter((t) => t.systemTag === 'dailyMeal').toArray();
      for (const tx of linked) {
        await deleteTransaction(tx.id);
      }
      await db.transaction('rw', db.dailyMeals, db.mealBudgets, async () => {
        await db.dailyMeals.clear();
        await db.mealBudgets.clear();
      });
    },
  },
  {
    key: 'categoryBudgets',
    label: 'Anggaran Kategori per Periode',
    tables: ['categoryBudgets', 'budgetItems'],
    desc: 'Menghapus semua alokasi anggaran kategori dan daftar barang per anggaran di seluruh periode (master barang dan riwayat harga tetap utuh).',
    run: async () => {
      await db.transaction('rw', db.categoryBudgets, db.budgetItems, db.categories, async () => {
        await db.categoryBudgets.clear();
        await db.budgetItems.clear();
        await db.categories.toCollection().modify({ budget: 0 });
      });
    },
  },
  {
    key: 'priceMonitor',
    label: 'Master Barang & Riwayat Harga',
    tables: ['items', 'budgetItems', 'priceRecords'],
    desc: 'Menghapus seluruh master barang/jasa, daftar barang per anggaran, dan riwayat catatan harga. Transaksi dan foto struk tetap ada.',
    run: async () => {
      await db.transaction('rw', db.items, db.budgetItems, db.priceRecords, db.recurring, async () => {
        await db.items.clear();
        await db.budgetItems.clear();
        await db.priceRecords.clear();
        await db.recurring.toCollection().modify({ itemId: null });
      });
    },
  },
  {
    key: 'debts',
    label: 'Hutang & Piutang',
    tables: ['debts', 'debtPayments'],
    desc: 'Menghapus semua catatan hutang/piutang beserta riwayat cicilannya. Transaksi kas yang sudah tercatat tetap ada.',
    run: async () => {
      await db.transaction('rw', db.debts, db.debtPayments, async () => {
        await db.debts.clear();
        await db.debtPayments.clear();
      });
    },
  },
  {
    key: 'goals',
    label: 'Target Tabungan',
    tables: ['goals', 'goalTopups'],
    desc: 'Menghapus semua target tabungan beserta riwayat setorannya. Transaksi kas yang sudah tercatat tetap ada.',
    run: async () => {
      await db.transaction('rw', db.goals, db.goalTopups, async () => {
        await db.goals.clear();
        await db.goalTopups.clear();
      });
    },
  },
  {
    key: 'recurring',
    label: 'Tagihan Rutin',
    tables: ['recurring'],
    desc: 'Menghapus semua jadwal tagihan rutin (bulanan, mingguan, tahunan).',
    run: async () => {
      await db.recurring.clear();
    },
  },
  {
    key: 'snapshots',
    label: 'Snapshot Kekayaan Bersih',
    tables: ['netWorthSnapshots'],
    desc: 'Menghapus riwayat snapshot grafik tren kekayaan bersih di Beranda.',
    run: async () => {
      await db.netWorthSnapshots.clear();
    },
  },
  {
    key: 'receipts',
    label: 'Foto Struk',
    tables: ['receipts'],
    desc: 'Menghapus semua lampiran foto struk yang tersimpan offline (transaksi dan riwayat harga tetap ada).',
    run: async () => {
      await db.receipts.clear();
    },
  },
];

export default function SettingsPage({ onLockNow }) {
  const pinSetting = useLiveQuery(() => db.settings.get('pin'));
  const themeSetting = useLiveQuery(() => db.settings.get('theme'));
  const paydaySetting = useLiveQuery(() => db.settings.get('paydayDay'));
  const lastBackupSetting = useLiveQuery(() => db.settings.get('lastBackupAt'));
  const priceThresholdSetting = useLiveQuery(() => db.settings.get('priceAlertThresholdPct'));
  const aiEnabledSetting = useLiveQuery(() => db.settings.get(AI_SETTING_KEYS.enabled));
  const aiProviderSetting = useLiveQuery(() => db.settings.get(AI_SETTING_KEYS.provider));
  const aiKeySetting = useLiveQuery(() => db.settings.get(AI_SETTING_KEYS.apiKey));
  const aiModelSetting = useLiveQuery(() => db.settings.get(AI_SETTING_KEYS.model));

  const categories = useLiveQuery(() => db.categories.toArray()) || [];
  const wallets = useLiveQuery(() => db.wallets.toArray()) || [];
  const transactions = useLiveQuery(() => db.transactions.toArray()) || [];
  const dailyMeals = useLiveQuery(() => db.dailyMeals.toArray()) || [];
  const itemsQuery = useLiveQuery(() => db.items.toArray(), []);
  const priceRecordsQuery = useLiveQuery(() => db.priceRecords.toArray(), []);
  const txCount = useLiveQuery(() => db.transactions.count()) || 0;
  const walletCount = useLiveQuery(() => db.wallets.count()) || 0;
  const masterItems = useMemo(() => itemsQuery || [], [itemsQuery]);
  const allPriceRecords = useMemo(() => priceRecordsQuery || [], [priceRecordsQuery]);

  // Jumlah baris di SEMUA tabel database, agar user bisa cek kelengkapan backup
  const tableCounts = useLiveQuery(async () => {
    const counts = {};
    await Promise.all(
      db.tables.map(async (table) => {
        counts[table.name] = await table.count();
      })
    );
    return counts;
  }, []) || {};

  const activePin = pinSetting?.value || '';
  const theme = themeSetting?.value === 'dark' ? 'dark' : 'light';
  const savedPayday = normalizeStartDay(paydaySetting?.value ?? 1);
  const savedPriceThreshold = Math.max(1, Number(priceThresholdSetting?.value ?? 10) || 10);
  const backupInfo = getBackupAgeInfo(lastBackupSetting?.value);

  const savedAiEnabled = aiEnabledSetting?.value === true;
  const savedAiProvider = aiProviderSetting?.value === 'openai' ? 'openai' : 'gemini';
  const savedAiKey = String(aiKeySetting?.value || '');
  const savedAiModel =
    String(aiModelSetting?.value || '').trim() || getProviderInfo(savedAiProvider).defaultModel;

  const [pinInput, setPinInput] = useState('');
  const [newCatName, setNewCatName] = useState('');
  const [newCatType, setNewCatType] = useState('expense');
  const [newCatBudget, setNewCatBudget] = useState('');
  const [paydayInput, setPaydayInput] = useState(String(savedPayday));
  const [priceThresholdDraft, setPriceThresholdDraft] = useState(null);
  const priceThresholdInput = priceThresholdDraft ?? String(savedPriceThreshold);
  const [reportMode, setReportMode] = useState('monthly');
  const [reportPeriod, setReportPeriod] = useState(() => getCurrentPeriodKey(1));
  const [reportYear, setReportYear] = useState(() => Number(getTodayStr().slice(0, 4)));
  const [statusMsg, setStatusMsg] = useState(null); // { type: 'ok' | 'err', text: string }
  const [confirmResetKey, setConfirmResetKey] = useState(null);
  const [confirmResetAll, setConfirmResetAll] = useState(false);
  const fileInputRef = useRef(null);

  // State form AI Vision: draft null = ikuti nilai tersimpan di IndexedDB
  const [aiDraft, setAiDraft] = useState(null);
  const [showAiKey, setShowAiKey] = useState(false);
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine !== false
  );
  const aiEnabledInput = aiDraft?.enabled ?? savedAiEnabled;
  const aiProviderInput = aiDraft?.provider ?? savedAiProvider;
  const aiKeyInput = aiDraft?.apiKey ?? savedAiKey;
  const aiModelInput = aiDraft?.model ?? savedAiModel;
  const updateAiDraft = (patch) =>
    setAiDraft((prev) => ({
      enabled: prev?.enabled ?? savedAiEnabled,
      provider: prev?.provider ?? savedAiProvider,
      apiKey: prev?.apiKey ?? savedAiKey,
      model: prev?.model ?? savedAiModel,
      ...patch,
    }));

  // Sinkronkan input tanggal awal buku saat data live query siap / berubah
  useEffect(() => {
    setPaydayInput(String(savedPayday));
  }, [savedPayday]);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Saat tanggal awal buku berubah, sesuaikan periode laporan ke periode berjalan
  useEffect(() => {
    const key = getCurrentPeriodKey(savedPayday);
    setReportPeriod(key);
    setReportYear(Number(key.slice(0, 4)));
  }, [savedPayday]);

  const reportBudgetRows = useLiveQuery(
    () => db.categoryBudgets.where('month').equals(reportPeriod).toArray(),
    [reportPeriod]
  ) || [];

  const currentPeriod = getCurrentPeriodKey(savedPayday);
  const previewDay = normalizeStartDay(paydayInput || 1);
  const previewPeriod = getCurrentPeriodKey(previewDay);

  const notify = (type, text) => {
    setStatusMsg({ type, text });
    setTimeout(() => setStatusMsg(null), 3500);
  };

  // ==========================================
  // TEMA TERANG / GELAP
  // ==========================================
  const toggleTheme = async () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    await db.settings.put({ key: 'theme', value: next });
    try {
      window.localStorage.setItem('uangku-theme', next);
    } catch {
      // abaikan
    }
    notify('ok', next === 'dark' ? 'Mode gelap diaktifkan.' : 'Mode terang diaktifkan.');
  };

  // ==========================================
  // SCAN STRUK & AI VISION (OPSIONAL)
  // ==========================================
  const handleAiProviderChange = (nextProvider) => {
    const provider = nextProvider === 'openai' ? 'openai' : 'gemini';
    updateAiDraft({ provider, model: getProviderInfo(provider).defaultModel });
  };

  const handleSaveAi = async (e) => {
    e.preventDefault();
    const provider = aiProviderInput === 'openai' ? 'openai' : 'gemini';
    const info = getProviderInfo(provider);
    const key = aiKeyInput.trim();
    const model = aiModelInput.trim() || info.defaultModel;

    if (aiEnabledInput && !key) {
      notify(
        'err',
        'Isi API key terlebih dahulu atau matikan AI Vision. Scan struk tetap bisa memakai OCR offline.'
      );
      return;
    }

    await db.settings.bulkPut([
      { key: AI_SETTING_KEYS.enabled, value: Boolean(aiEnabledInput) },
      { key: AI_SETTING_KEYS.provider, value: provider },
      { key: AI_SETTING_KEYS.apiKey, value: key },
      { key: AI_SETTING_KEYS.model, value: model },
    ]);
    setAiDraft({
      enabled: Boolean(aiEnabledInput),
      provider,
      apiKey: key,
      model,
    });
    notify(
      'ok',
      aiEnabledInput
        ? `AI Vision aktif (${info.label} • ${model}). Saat online, scan struk memakai AI; jika gagal otomatis beralih ke OCR offline.`
        : 'AI Vision dinonaktifkan. Scan struk tetap memakai OCR offline.'
    );
  };

  // ==========================================
  // BATAS PERINGATAN KENAIKAN HARGA (%)
  // ==========================================
  const handleSavePriceThreshold = async (e) => {
    e.preventDefault();
    const n = Number(String(priceThresholdInput).replace(',', '.'));
    if (!Number.isFinite(n) || n < 1 || n > 200) {
      notify('err', 'Batas peringatan kenaikan harga harus antara 1% sampai 200%.');
      return;
    }
    const clean = Math.round(n * 10) / 10;
    await db.settings.put({ key: 'priceAlertThresholdPct', value: clean });
    setPriceThresholdDraft(null);
    notify(
      'ok',
      `Batas peringatan kenaikan harga disetel ke ${clean.toLocaleString('id-ID')}%.`
    );
  };

  // ==========================================
  // TANGGAL AWAL BUKU (SIKLUS GAJIAN)
  // ==========================================
  const handleSavePayday = async (e) => {
    e.preventDefault();
    const n = Number(paydayInput);
    if (!Number.isInteger(n) || n < 1 || n > 31) {
      notify('err', 'Tanggal awal buku harus berupa angka 1 sampai 31.');
      return;
    }
    await db.settings.put({ key: 'paydayDay', value: n });
    notify(
      'ok',
      n === 1
        ? 'Siklus keuangan disetel ke bulan kalender biasa (tanggal 1).'
        : `Tanggal awal buku disetel ke tanggal ${n}. Beranda, Riwayat, Statistik, dan Rencana kini memakai periode ${formatPeriodRangeLabel(
            getCurrentPeriodKey(n),
            n
          )}.`
    );
  };

  // ==========================================
  // PIN
  // ==========================================
  const handleSavePin = async (e) => {
    e.preventDefault();
    const cleaned = pinInput.replace(/\D/g, '');
    if (cleaned.length !== 4) {
      notify('err', 'PIN harus tepat 4 digit angka.');
      return;
    }
    await db.settings.put({ key: 'pin', value: cleaned });
    setPinInput('');
    notify('ok', 'PIN keamanan berhasil diaktifkan.');
  };

  const handleDisablePin = async () => {
    await db.settings.put({ key: 'pin', value: '' });
    notify('ok', 'Kunci PIN dinonaktifkan.');
  };

  // ==========================================
  // TAMBAH KATEGORI BARU (+ ANGGARAN PERIODE BERJALAN)
  // ==========================================
  const handleAddCategory = async (e) => {
    e.preventDefault();
    if (!newCatName.trim()) return;
    const budget = newCatType === 'expense' ? Number(newCatBudget.replace(/\D/g, '')) || 0 : 0;
    const newId = await db.categories.add({
      name: newCatName.trim(),
      type: newCatType,
      color: newCatType === 'expense' ? '#f43f5e' : '#10b981',
      icon: newCatType === 'expense' ? 'ShoppingBag' : 'PlusCircle',
      budget: 0,
    });
    if (newCatType === 'expense' && budget > 0) {
      await setCategoryBudget(currentPeriod, newId, budget);
    }
    setNewCatName('');
    setNewCatBudget('');
    notify(
      'ok',
      newCatType === 'expense' && budget > 0
        ? `Kategori baru ditambahkan dengan anggaran ${formatPeriodPickerLabel(currentPeriod, savedPayday)}.`
        : 'Kategori baru ditambahkan.'
    );
  };

  // ==========================================
  // EXPORT LAPORAN (CSV & PDF)
  // ==========================================
  const reportTxRows = () => {
    if (reportMode === 'monthly') {
      const { start, end } = getPeriodRange(reportPeriod, savedPayday);
      return transactions.filter((t) => t.date && t.date >= start && t.date <= end);
    }
    return transactions.filter((t) => isDateInYearPeriod(t.date, reportYear, savedPayday));
  };

  const handleExportTxCsv = () => {
    const rows = reportTxRows();
    const csv = buildTransactionsCsv({ transactions: rows, wallets, categories });
    const tag = reportMode === 'monthly' ? reportPeriod : String(reportYear);
    downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `uangku-transaksi-${tag}.csv`);
    notify('ok', `CSV transaksi (${rows.length} baris) berhasil diunduh.`);
  };

  const handleExportMealsCsv = () => {
    const tag = reportMode === 'monthly' ? reportPeriod : String(reportYear);
    const rows = dailyMeals.filter((m) =>
      reportMode === 'monthly'
        ? m.date?.startsWith(reportPeriod)
        : m.date?.startsWith(String(reportYear))
    );
    const label =
      reportMode === 'monthly'
        ? formatPeriodPickerLabel(reportPeriod, 1)
        : `Tahun ${reportYear}`;
    const csv = buildMealsCsv({ meals: rows, monthLabel: label });
    downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `uangku-makan-${tag}.csv`);
    notify('ok', `CSV rekap makan (${rows.length} catatan) berhasil diunduh.`);
  };

  const handleExportPriceCsv = () => {
    const tag = reportMode === 'monthly' ? reportPeriod : String(reportYear);
    const rows = allPriceRecords.filter((r) => {
      if (!r.date) return false;
      if (reportMode === 'monthly') {
        const { start, end } = getPeriodRange(reportPeriod, savedPayday);
        return r.date >= start && r.date <= end;
      }
      return isDateInYearPeriod(r.date, reportYear, savedPayday);
    });
    const label =
      reportMode === 'monthly'
        ? formatPeriodPickerLabel(reportPeriod, savedPayday)
        : `Tahun ${reportYear}`;
    const csv = buildPriceHistoryCsv({
      priceRecords: rows,
      items: masterItems,
      categories,
      periodLabel: label,
    });
    downloadBlob(
      new Blob([csv], { type: 'text/csv;charset=utf-8' }),
      `uangku-riwayat-harga-${tag}.csv`
    );
    notify('ok', `CSV riwayat harga (${rows.length} catatan) berhasil diunduh.`);
  };

  const handleExportPdf = () => {
    const catMap = Object.fromEntries(categories.map((c) => [c.id, c]));
    const generatedAt = new Date().toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
    const txRows = reportTxRows();
    const spentByCat = {};
    let totalExpense = 0;
    for (const tx of txRows) {
      if (tx.type === 'expense') {
        const amt = Number(tx.amount) || 0;
        spentByCat[tx.categoryId] = (spentByCat[tx.categoryId] || 0) + amt;
        totalExpense += amt;
      }
    }
    const categoryRows = Object.entries(spentByCat)
      .map(([catId, amount]) => ({
        name: catMap[catId]?.name || 'Lainnya',
        amount,
      }))
      .filter((r) => r.amount > 0)
      .sort((a, b) => b.amount - a.amount)
      .map((r) => ({
        ...r,
        pct: totalExpense > 0 ? Math.round((r.amount / totalExpense) * 100) : 0,
      }));

    let title;
    let periodLabel;
    let summary;
    let monthlyRows = [];
    let budgetRows = [];
    let priceSummary = null;
    let tag;

    if (reportMode === 'monthly') {
      summary = getPeriodTotals(transactions, reportPeriod, savedPayday);
      title = 'Laporan Arus Kas Bulanan';
      periodLabel = formatPeriodPickerLabel(reportPeriod, savedPayday);
      tag = `bulanan-${reportPeriod}`;
      const budgetMap = Object.fromEntries(
        reportBudgetRows.map((r) => [Number(r.categoryId), Number(r.amount) || 0])
      );
      budgetRows = categories
        .filter((c) => c.type === 'expense' && (budgetMap[c.id] || 0) > 0)
        .map((c) => {
          const budget = budgetMap[c.id];
          const spent = spentByCat[c.id] || 0;
          return { name: c.name, budget, spent, over: spent > budget };
        })
        .sort((a, b) => b.budget - a.budget);
    } else {
      summary = getYearTotals(transactions, reportYear, savedPayday);
      title = 'Laporan Arus Kas Tahunan';
      periodLabel = `Tahun ${reportYear}`;
      tag = `tahunan-${reportYear}`;
      monthlyRows = Array.from({ length: 12 }, (_, idx) => {
        const key = `${reportYear}-${String(idx + 1).padStart(2, '0')}`;
        const t = getPeriodTotals(transactions, key, savedPayday);
        return {
          label: MONTH_NAMES[idx],
          income: t.income,
          expense: t.expense,
          net: t.net,
          savingRate: t.savingRate,
        };
      });
      const yearlyInf = calcPersonalInflation(masterItems, allPriceRecords, {
        currentPeriod: String(reportYear),
        baselinePeriod: String(reportYear - 1),
        mode: 'yearly',
        startDay: savedPayday,
      });
      priceSummary = {
        year: reportYear,
        prevYear: reportYear - 1,
        inflationPct: yearlyInf.pct,
        itemCount: yearlyInf.itemCount,
        items: yearlyInf.contributors.slice(0, 10),
      };
    }

    const topExpenses = txRows
      .filter((t) => t.type === 'expense')
      .sort((a, b) => (Number(b.amount) || 0) - (Number(a.amount) || 0))
      .slice(0, 5)
      .map((t) => ({
        date: t.date || '-',
        categoryName: catMap[t.categoryId]?.name || 'Lainnya',
        note: t.note || '-',
        amount: Number(t.amount) || 0,
      }));

    const blob = buildCashFlowPdf({
      title,
      periodLabel,
      generatedAt,
      summary,
      monthlyRows,
      categoryRows,
      budgetRows,
      topExpenses,
      priceSummary,
    });
    downloadBlob(blob, `uangku-laporan-${tag}.pdf`);
    notify('ok', `PDF ${title.toLowerCase()} berhasil diunduh.`);
  };

  // ==========================================
  // BACKUP JSON (TERMASUK BLOB STRUK) & IMPORT
  // ==========================================
  const handleExport = async () => {
    const nowIso = new Date().toISOString();
    // Catat waktu backup terakhir sebelum menyusun snapshot
    await db.settings.put({ key: 'lastBackupAt', value: nowIso });

    const tableNames = db.tables.map((t) => t.name);
    const entries = [];
    for (const name of tableNames) {
      let rows = await db.table(name).toArray();
      if (name === 'receipts') {
        rows = await Promise.all(
          rows.map(async (row) => {
            if (row.blob instanceof Blob) {
              const dataUrl = await blobToDataUrl(row.blob);
              return { ...row, blob: dataUrl, blobIsDataUrl: true };
            }
            return row;
          })
        );
      }
      entries.push([name, rows]);
    }
    const data = Object.fromEntries(entries);

    const payload = {
      app: 'UangKu-PWA',
      version: 4,
      exportedAt: nowIso,
      data,
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    downloadBlob(blob, `uangku-backup-${nowIso.slice(0, 10)}.json`);

    const totalRows = entries.reduce((sum, [, rows]) => sum + rows.length, 0);
    notify(
      'ok',
      `Backup lengkap (${totalRows} data dari ${entries.length} jenis, termasuk foto struk) berhasil diunduh.`
    );
  };

  const handleImportFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const data = parsed?.data;

      if (!data?.wallets || !data?.categories || !data?.transactions) {
        throw new Error('Format file backup tidak valid.');
      }

      const tableNames = db.tables.map((t) => t.name);

      // Siapkan data di luar transaksi (konversi data URL struk -> Blob)
      const prepared = {};
      for (const name of tableNames) {
        let rows = Array.isArray(data[name]) ? data[name] : [];
        if (name === 'receipts') {
          rows = rows
            .map((row) => {
              if (!row || row.txId === undefined) return null;
              if (typeof row.blob === 'string' && row.blob.startsWith('data:')) {
                try {
                  const { blobIsDataUrl, ...rest } = row;
                  void blobIsDataUrl;
                  return { ...rest, blob: dataUrlToBlob(row.blob) };
                } catch {
                  return null;
                }
              }
              const { blobIsDataUrl, ...rest } = row;
              void blobIsDataUrl;
              return rest.blob instanceof Blob ? rest : null;
            })
            .filter(Boolean);
        }
        prepared[name] = rows;
      }

      await db.transaction('rw', db.tables, async () => {
        // Kosongkan semua tabel dulu agar data lama tidak bentrok
        for (const name of tableNames) {
          await db.table(name).clear();
        }

        // Pulihkan semua tabel yang ada di file backup
        for (const name of tableNames) {
          const rows = prepared[name];
          if (rows.length) {
            await db.table(name).bulkAdd(rows);
          }
        }
      });

      // Pastikan pengaturan wajib ada (untuk backup versi lama)
      for (const def of DEFAULT_SETTINGS) {
        const existing = await db.settings.get(def.key);
        if (!existing) await db.settings.put({ ...def });
      }

      const restored = tableNames.reduce(
        (sum, name) => sum + (prepared[name]?.length || 0),
        0
      );
      setAiDraft(null);
      setPriceThresholdDraft(null);
      notify('ok', `Data backup berhasil dipulihkan (${restored} data).`);
    } catch (err) {
      notify('err', err.message || 'Gagal membaca file backup.');
    } finally {
      e.target.value = '';
    }
  };

  // ==========================================
  // RESET SELEKTIF PER MODUL & RESET SEMUA
  // ==========================================
  const handleModuleReset = async (mod) => {
    try {
      await mod.run();
      setConfirmResetKey(null);
      notify('ok', `${mod.label} berhasil direset.`);
    } catch (err) {
      notify('err', err.message || `Gagal mereset ${mod.label}.`);
    }
  };

  const handleResetAll = async () => {
    try {
      // Pertahankan PIN, tema, tanggal awal buku, batas harga, & pengaturan AI Vision
      const keepKeys = [
        'pin',
        'theme',
        'paydayDay',
        'priceAlertThresholdPct',
        ...Object.values(AI_SETTING_KEYS),
      ];
      const kept = {};
      for (const key of keepKeys) {
        const row = await db.settings.get(key);
        if (row) kept[key] = row.value;
      }

      await db.transaction('rw', db.tables, async () => {
        for (const table of db.tables) {
          await db.table(table.name).clear();
        }
      });

      await seedDefaultWalletsAndCategories();
      const defaultSettings = DEFAULT_SETTINGS.map((s) => ({
        ...s,
        value: kept[s.key] !== undefined ? kept[s.key] : s.value,
      }));
      await db.settings.bulkAdd(defaultSettings);

      setConfirmResetAll(false);
      setConfirmResetKey(null);
      notify(
        'ok',
        'Semua data berhasil direset ke kondisi awal. Dompet & kategori default telah dibuat ulang (PIN, tema, tanggal awal buku, dan pengaturan AI Vision dipertahankan).'
      );
    } catch (err) {
      notify('err', err.message || 'Gagal mereset semua data.');
    }
  };

  const reportTitle =
    reportMode === 'monthly'
      ? formatPeriodPickerLabel(reportPeriod, savedPayday)
      : `Tahun ${reportYear}`;

  const reportRangeText =
    reportMode === 'monthly'
      ? formatPeriodRangeLabel(reportPeriod, savedPayday)
      : `12 periode bulanan mulai Januari s/d Desember ${reportYear}`;

  const aiProviderInfo = getProviderInfo(aiProviderInput);

  return (
    <div className="space-y-5 pb-4 animate-page">
      <header className="pt-2">
        <h1 className="text-xl font-bold text-slate-900">Setelan</h1>
        <p className="text-xs text-slate-600 mt-0.5">
          {walletCount} kartu/dompet • {categories.length} kategori • {txCount} transaksi tersimpan lokal
        </p>
      </header>

      {/* Notifikasi Status */}
      {statusMsg && (
        <div
          className={`flex items-center gap-2 p-3 rounded-2xl text-xs font-medium border ${
            statusMsg.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
              : 'bg-rose-50 border-rose-200 text-rose-600'
          }`}
        >
          {statusMsg.type === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{statusMsg.text}</span>
        </div>
      )}

      {/* Bagian 0: Tampilan & Siklus Keuangan */}
      <section className="rounded-2xl bg-white border border-indigo-100 p-4 space-y-4">
        <h2 className="text-sm font-semibold text-slate-900">Tampilan & Siklus Keuangan</h2>

        {/* Mode Gelap / Terang */}
        <button
          type="button"
          onClick={toggleTheme}
          className="w-full flex items-center justify-between gap-3 rounded-2xl bg-slate-50 border border-indigo-100 p-3 text-left active:scale-[0.99] transition"
        >
          <span className="flex items-center gap-2.5 min-w-0">
            <span
              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                theme === 'dark'
                  ? 'bg-violet-100 text-violet-700'
                  : 'bg-amber-100 text-amber-700'
              }`}
            >
              {theme === 'dark' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            </span>
            <span className="min-w-0">
              <span className="block text-xs font-bold text-slate-900">
                Mode {theme === 'dark' ? 'Gelap' : 'Terang'}
              </span>
              <span className="block text-[11px] text-slate-600">
                Ketuk untuk beralih ke mode {theme === 'dark' ? 'terang' : 'gelap'}. Preferensi
                tersimpan otomatis.
              </span>
            </span>
          </span>
          <span
            className={`w-11 h-6 rounded-full p-0.5 transition flex items-center shrink-0 ${
              theme === 'dark' ? 'bg-violet-600 justify-end' : 'bg-slate-300 justify-start'
            }`}
          >
            <span className="w-5 h-5 rounded-full bg-white shadow" />
          </span>
        </button>

        {/* Tanggal Awal Buku */}
        <form onSubmit={handleSavePayday} className="rounded-2xl bg-slate-50 border border-indigo-100 p-3 space-y-2.5">
          <div className="flex items-start gap-2.5">
            <span className="w-9 h-9 rounded-xl bg-violet-100 text-violet-600 flex items-center justify-center shrink-0">
              <CalendarDays className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-bold text-slate-900">Tanggal Awal Buku (Siklus Gajian)</p>
              <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">
                Isi <span className="font-semibold">1</span> untuk bulan kalender biasa, atau{' '}
                <span className="font-semibold">25/28</span> agar periode berjalan dari tanggal gajian
                sampai sehari sebelum tanggal yang sama bulan berikutnya. Berlaku untuk Beranda,
                Riwayat, Statistik, dan Rencana.
              </p>
            </div>
          </div>

          <div className="flex items-end gap-2">
            <div className="flex-1">
              <label className="text-[10px] font-semibold text-slate-600 block mb-1">
                Tanggal (1–31)
              </label>
              <input
                type="number"
                min={1}
                max={31}
                value={paydayInput}
                onChange={(e) => setPaydayInput(e.target.value)}
                className="w-full rounded-xl bg-white border border-indigo-100 px-3 py-2 text-sm font-bold text-slate-900 num-tabular focus:outline-none focus:border-violet-500"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-violet-600 text-white text-xs font-bold shrink-0 active:scale-95 transition"
            >
              Simpan
            </button>
          </div>

          <p className="text-[10px] text-slate-600 leading-relaxed">
            Pratinjau periode berjalan (tgl {previewDay}):{' '}
            <span className="font-semibold text-slate-800">
              {formatPeriodRangeLabel(previewPeriod, previewDay)}
            </span>
            {savedPayday !== 1 && previewDay === savedPayday ? ' • sedang aktif' : ''}
          </p>
        </form>

        {/* Batas Peringatan Kenaikan Harga */}
        <form
          onSubmit={handleSavePriceThreshold}
          className="rounded-2xl bg-slate-50 border border-indigo-100 p-3 space-y-2.5"
        >
          <div className="flex items-start gap-2.5">
            <span className="w-9 h-9 rounded-xl bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
              <TrendingUp className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-bold text-slate-900">Batas Peringatan Kenaikan Harga</p>
              <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">
                Tampilkan peringatan saat harga satuan barang/jasa naik melebihi batas ini (default
                10%), baik ketika mencatat transaksi maupun di daftar Pantau Harga.
              </p>
            </div>
          </div>

          <div className="flex items-end gap-2">
            <div className="flex-1">
              <label className="text-[10px] font-semibold text-slate-600 block mb-1">
                Batas Kenaikan (%)
              </label>
              <input
                type="number"
                min={1}
                max={200}
                step="0.5"
                value={priceThresholdInput}
                onChange={(e) => setPriceThresholdDraft(e.target.value)}
                className="w-full rounded-xl bg-white border border-indigo-100 px-3 py-2 text-sm font-bold text-slate-900 num-tabular focus:outline-none focus:border-violet-500"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-violet-600 text-white text-xs font-bold shrink-0 active:scale-95 transition"
            >
              Simpan
            </button>
          </div>
        </form>
      </section>

      {/* Bagian 0b: Scan Struk & AI Vision (Opsional) */}
      <section className="rounded-2xl bg-white border border-indigo-100 p-4 space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-start gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-violet-100 text-violet-600 flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-slate-900">Scan Struk & AI Vision</h2>
              <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">
                Ambil foto struk belanja dari tombol <span className="font-semibold">Scan Struk</span>,
                lalu nama toko, rincian barang, dan total terisi otomatis. OCR offline sudah aktif tanpa
                internet; AI Vision hanya penguat opsional saat online.
              </p>
            </div>
          </div>
          <span
            className={`text-[10px] font-semibold px-2 py-0.5 rounded-full shrink-0 ${
              savedAiEnabled && savedAiKey
                ? 'bg-violet-100 text-violet-700'
                : 'bg-indigo-50 text-slate-600'
            }`}
          >
            {savedAiEnabled && savedAiKey ? 'AKTIF' : 'NONAKTIF'}
          </span>
        </div>

        <div className="flex flex-wrap gap-1.5">
          <span className="text-[10px] font-semibold px-2.5 py-1 rounded-full border bg-emerald-50 border-emerald-200 text-emerald-700 flex items-center gap-1">
            <ScanLine className="w-3 h-3" /> OCR Offline selalu aktif
          </span>
          <span
            className={`text-[10px] font-semibold px-2.5 py-1 rounded-full border flex items-center gap-1 ${
              isOnline
                ? 'bg-sky-50 border-sky-200 text-sky-700'
                : 'bg-amber-50 border-amber-200 text-amber-700'
            }`}
          >
            {isOnline ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
            {isOnline ? 'Online' : 'Offline'}
          </span>
        </div>

        <form onSubmit={handleSaveAi} className="rounded-2xl bg-slate-50 border border-indigo-100 p-3 space-y-3">
          <button
            type="button"
            onClick={() => updateAiDraft({ enabled: !aiEnabledInput })}
            className="w-full flex items-center justify-between gap-3 text-left"
          >
            <span className="min-w-0">
              <span className="block text-xs font-bold text-slate-900">Gunakan AI Vision saat online</span>
              <span className="block text-[10px] text-slate-600 mt-0.5 leading-relaxed">
                Jika mati, sedang offline, atau AI gagal/limit, scan otomatis beralih ke OCR offline.
              </span>
            </span>
            <span
              className={`w-11 h-6 rounded-full p-0.5 transition flex items-center shrink-0 ${
                aiEnabledInput ? 'bg-violet-600 justify-end' : 'bg-slate-300 justify-start'
              }`}
            >
              <span className="w-5 h-5 rounded-full bg-white shadow" />
            </span>
          </button>

          <div>
            <label className="text-[10px] font-semibold text-slate-600 block mb-1">
              Penyedia AI Vision
            </label>
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-white border border-indigo-100">
              {AI_PROVIDERS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => handleAiProviderChange(p.id)}
                  className={`py-1.5 rounded-lg text-xs font-bold transition ${
                    aiProviderInput === p.id
                      ? 'bg-violet-600 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="text-[10px] font-semibold text-slate-600 block mb-1">
              Model
            </label>
            <input
              type="text"
              value={aiModelInput}
              onChange={(e) => updateAiDraft({ model: e.target.value })}
              placeholder={aiProviderInfo.defaultModel}
              className="w-full rounded-xl bg-white border border-indigo-100 px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-violet-500"
            />
            <p className="text-[10px] text-slate-600 mt-1">{aiProviderInfo.modelHint}</p>
          </div>

          <div>
            <label className="text-[10px] font-semibold text-slate-600 block mb-1">
              API Key
            </label>
            <div className="flex gap-1.5">
              <input
                type={showAiKey ? 'text' : 'password'}
                value={aiKeyInput}
                onChange={(e) => updateAiDraft({ apiKey: e.target.value })}
                placeholder={aiProviderInfo.keyHint}
                autoComplete="off"
                spellCheck={false}
                className="flex-1 min-w-0 rounded-xl bg-white border border-indigo-100 px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-violet-500"
              />
              <button
                type="button"
                onClick={() => setShowAiKey((v) => !v)}
                className="px-2.5 rounded-xl bg-white border border-indigo-100 text-slate-600 hover:text-slate-900 shrink-0"
                aria-label={showAiKey ? 'Sembunyikan API key' : 'Lihat API key'}
              >
                {showAiKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            <p className="text-[10px] text-slate-600 mt-1 leading-relaxed">
              API key hanya disimpan lokal di perangkat ini (IndexedDB) dan dikirim langsung ke
              penyedia AI saat Anda menekan Scan Struk. Tidak pernah dikirim ke server lain.
            </p>
          </div>

          <button
            type="submit"
            className="w-full py-2.5 rounded-xl bg-violet-600 text-white text-xs font-bold active:scale-[0.99] transition"
          >
            Simpan Pengaturan AI
          </button>
        </form>
      </section>

      {/* Bagian 1: Keamanan PIN */}
      <section className="rounded-2xl bg-white border border-indigo-100 p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-emerald-700" />
            <h2 className="text-sm font-semibold text-slate-900">Kunci PIN Aplikasi</h2>
          </div>
          <span
            className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
              activePin
                ? 'bg-emerald-100 text-emerald-700'
                : 'bg-indigo-50 text-slate-600'
            }`}
          >
            {activePin ? 'AKTIF' : 'NONAKTIF'}
          </span>
        </div>

        <form onSubmit={handleSavePin} className="flex gap-2">
          <input
            type="password"
            inputMode="numeric"
            maxLength={4}
            placeholder={activePin ? 'PIN baru (4 digit)' : 'Buat PIN (4 digit)'}
            value={pinInput}
            onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
            className="flex-1 rounded-xl bg-slate-50 border border-indigo-100 px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-violet-500"
          />
          <button
            type="submit"
            className="px-4 py-2 rounded-xl bg-emerald-700 text-white text-xs font-bold"
          >
            Simpan
          </button>
        </form>

        {activePin && (
          <div className="flex gap-2 pt-1">
            <button
              onClick={onLockNow}
              className="flex-1 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-xs font-medium text-slate-800 flex items-center justify-center gap-1.5"
            >
              <Lock className="w-3.5 h-3.5" /> Kunci Sekarang
            </button>
            <button
              onClick={handleDisablePin}
              className="px-3 py-2 rounded-xl bg-rose-50 text-rose-600 text-xs font-medium"
            >
              Matikan PIN
            </button>
          </div>
        )}
      </section>

      {/* Bagian 2: Tambah Kategori Kustom */}
      <section className="rounded-2xl bg-white border border-indigo-100 p-4 space-y-3">
        <h2 className="text-sm font-semibold text-slate-900">Tambah Kategori Baru</h2>
        <form onSubmit={handleAddCategory} className="space-y-2.5">
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-50 border border-indigo-100">
            <button
              type="button"
              onClick={() => setNewCatType('expense')}
              className={`py-1.5 rounded-lg text-xs font-semibold ${
                newCatType === 'expense' ? 'bg-rose-600 text-white' : 'text-slate-600'
              }`}
            >
              Pengeluaran
            </button>
            <button
              type="button"
              onClick={() => setNewCatType('income')}
              className={`py-1.5 rounded-lg text-xs font-semibold ${
                newCatType === 'income' ? 'bg-emerald-700 text-white' : 'text-slate-600'
              }`}
            >
              Pemasukan
            </button>
          </div>

          <div className="flex gap-2">
            <input
              type="text"
              placeholder="Contoh: Kopi, Cicilan, Investasi"
              value={newCatName}
              onChange={(e) => setNewCatName(e.target.value)}
              className="flex-1 rounded-xl bg-slate-50 border border-indigo-100 px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-violet-500"
            />
            <button
              type="submit"
              className="px-3.5 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-emerald-700 text-xs font-semibold flex items-center gap-1"
            >
              <Plus className="w-4 h-4" /> Tambah
            </button>
          </div>
          {newCatType === 'expense' && (
            <>
              <input
                type="text"
                inputMode="numeric"
                placeholder="Alokasi anggaran periode ini (opsional, Rp)"
                value={newCatBudget ? Number(newCatBudget).toLocaleString('id-ID') : ''}
                onChange={(e) => setNewCatBudget(e.target.value.replace(/\D/g, ''))}
                className="w-full rounded-xl bg-slate-50 border border-indigo-100 px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-violet-500"
              />
              <p className="text-[10px] text-slate-600">
                Alokasi disimpan untuk periode berjalan ({formatPeriodPickerLabel(currentPeriod, savedPayday)}),
                bukan permanen ke semua bulan.
              </p>
            </>
          )}
        </form>
      </section>

      {/* Bagian 3: Export Laporan (CSV & PDF) */}
      <section className="rounded-2xl bg-white border border-indigo-100 p-4 space-y-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Export Laporan</h2>
          <p className="text-[11px] text-slate-600 mt-0.5">
            Unduh laporan siap pakai: CSV untuk Excel/Google Sheets dan PDF ringkasan arus kas yang
            mudah dibaca. Terpisah dari Backup JSON (yang memuat seluruh data mentah).
          </p>
        </div>

        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-50 border border-indigo-100">
            <button
              type="button"
              onClick={() => setReportMode('monthly')}
              className={`py-1.5 rounded-lg text-xs font-bold transition ${
                reportMode === 'monthly' ? 'bg-violet-600 text-white' : 'text-slate-600'
              }`}
            >
              Bulanan
            </button>
            <button
              type="button"
              onClick={() => setReportMode('yearly')}
              className={`py-1.5 rounded-lg text-xs font-bold transition ${
                reportMode === 'yearly' ? 'bg-violet-600 text-white' : 'text-slate-600'
              }`}
            >
              Tahunan
            </button>
          </div>

          <div className="flex items-center justify-between gap-1 rounded-xl bg-slate-50 border border-indigo-100 p-1">
            <button
              type="button"
              onClick={() =>
                reportMode === 'monthly'
                  ? setReportPeriod((p) => shiftMonthKey(p, -1))
                  : setReportYear((y) => y - 1)
              }
              className="p-1.5 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-indigo-50"
              aria-label="Sebelumnya"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="text-xs font-semibold text-slate-900 px-2 text-center num-tabular">
              {reportTitle}
            </span>
            <button
              type="button"
              onClick={() =>
                reportMode === 'monthly'
                  ? setReportPeriod((p) => shiftMonthKey(p, 1))
                  : setReportYear((y) => y + 1)
              }
              className="p-1.5 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-indigo-50"
              aria-label="Berikutnya"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
          <p className="text-[10px] text-slate-600 px-0.5">{reportRangeText}</p>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={handleExportTxCsv}
            className="py-2.5 px-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-semibold flex items-center justify-center gap-1.5 hover:bg-emerald-100 transition"
          >
            <FileSpreadsheet className="w-4 h-4 shrink-0" /> CSV Transaksi
          </button>
          <button
            type="button"
            onClick={handleExportMealsCsv}
            className="py-2.5 px-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-700 text-xs font-semibold flex items-center justify-center gap-1.5 hover:bg-amber-100 transition"
          >
            <FileSpreadsheet className="w-4 h-4 shrink-0" /> CSV Rekap Makan
          </button>
          <button
            type="button"
            onClick={handleExportPriceCsv}
            className="py-2.5 px-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-600 text-xs font-semibold flex items-center justify-center gap-1.5 hover:bg-rose-100 transition"
          >
            <FileSpreadsheet className="w-4 h-4 shrink-0" /> CSV Riwayat Harga
          </button>
          <button
            type="button"
            onClick={handleExportPdf}
            className="py-2.5 px-3 rounded-xl bg-violet-50 border border-violet-200 text-violet-700 text-xs font-semibold flex items-center justify-center gap-1.5 hover:bg-violet-100 transition"
          >
            <FileText className="w-4 h-4 shrink-0" /> PDF Ringkasan
          </button>
        </div>
        <p className="text-[10px] text-slate-600 leading-relaxed">
          PDF {reportMode === 'monthly' ? 'bulanan' : 'tahunan'} berisi ringkasan pemasukan/pengeluaran,
          saving rate, rincian kategori,{' '}
          {reportMode === 'monthly'
            ? 'anggaran vs realisasi, '
            : 'rincian 12 bulan, ringkasan kenaikan harga & inflasi pribadi, '}
          dan 5 pengeluaran terbesar.
        </p>
      </section>

      {/* Bagian 4: Backup & Restore (Export / Import JSON) */}
      <section className="rounded-2xl bg-white border border-indigo-100 p-4 space-y-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Backup & Pulihkan Data</h2>
          <p className="text-[11px] text-slate-600 mt-0.5">
            Simpan salinan file JSON ke HP Anda agar data aman jika ganti perangkat atau cache browser terhapus.
          </p>
        </div>

        {/* Indikator Umur Backup */}
        <div
          className={`flex items-center gap-2.5 rounded-xl border px-3 py-2.5 ${
            backupInfo.tone === 'good'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
              : backupInfo.tone === 'warn'
              ? 'bg-amber-50 border-amber-200 text-amber-700'
              : 'bg-rose-50 border-rose-200 text-rose-600'
          }`}
        >
          <Cloud className="w-4 h-4 shrink-0" />
          <div className="min-w-0">
            <p className="text-xs font-bold">{backupInfo.label}</p>
            <p className="text-[10px] opacity-90">
              {backupInfo.tone === 'good'
                ? 'Backup masih segar. Lakukan rutin tiap minggu.'
                : backupInfo.tone === 'warn'
                ? 'Sudah beberapa hari belum backup. Yuk backup sekarang.'
                : 'Segera backup agar data tidak hilang saat ganti perangkat.'}
            </p>
          </div>
        </div>

        {/* Ringkasan semua data yang akan ikut diexport */}
        <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-50 border border-indigo-100 p-3">
          {db.tables.map((table) => (
            <div key={table.name} className="flex items-center justify-between gap-2 text-[11px]">
              <span className="text-slate-600 truncate">{TABLE_LABELS[table.name] || table.name}</span>
              <span className="font-bold text-slate-900 num-tabular">{tableCounts[table.name] ?? 0}</span>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <button
            onClick={handleExport}
            className="py-2.5 px-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-semibold flex items-center justify-center gap-2 hover:bg-emerald-100 transition"
          >
            <Download className="w-4 h-4" /> Export JSON
          </button>

          <button
            onClick={() => fileInputRef.current?.click()}
            className="py-2.5 px-3 rounded-xl bg-sky-50 border border-sky-200 text-sky-700 text-xs font-semibold flex items-center justify-center gap-2 hover:bg-sky-100 transition"
          >
            <Upload className="w-4 h-4" /> Import JSON
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json"
            onChange={handleImportFile}
            className="hidden"
          />
        </div>
        <p className="text-[10px] text-slate-600">
          Backup JSON menyertakan seluruh tabel, termasuk foto struk terkompresi. Import akan
          mengganti semua data yang ada saat ini dengan isi file backup.
        </p>
      </section>

      {/* Bagian 5: Reset Data Selektif */}
      <section className="rounded-2xl bg-white border border-rose-200 p-4 space-y-3">
        <div>
          <h2 className="text-sm font-semibold text-rose-600">Reset Data per Modul</h2>
          <p className="text-[11px] text-slate-600 mt-0.5">
            Hapus hanya data modul tertentu tanpa mengganggu data lain. Tindakan ini tidak bisa
            dibatalkan, jadi backup dulu jika perlu.
          </p>
        </div>

        <div className="space-y-2">
          {RESET_MODULES.map((mod) => {
            const confirming = confirmResetKey === mod.key;
            const count = mod.tables.reduce((sum, t) => sum + (tableCounts[t] || 0), 0);
            return (
              <div
                key={mod.key}
                className="rounded-xl bg-slate-50 border border-indigo-100 p-3 space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-900">
                      {mod.label}{' '}
                      <span className="font-semibold text-slate-600 num-tabular">({count})</span>
                    </p>
                    <p className="text-[10px] text-slate-600 mt-0.5 leading-relaxed">{mod.desc}</p>
                  </div>
                  {!confirming && (
                    <button
                      onClick={() => setConfirmResetKey(mod.key)}
                      className="p-2 rounded-xl bg-rose-50 text-rose-600 hover:bg-rose-100 shrink-0"
                      aria-label={`Reset ${mod.label}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
                {confirming && (
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-indigo-100">
                    <span className="text-[11px] text-rose-600 font-medium">
                      Yakin reset {mod.label}?
                    </span>
                    <div className="flex gap-1.5 shrink-0">
                      <button
                        onClick={() => setConfirmResetKey(null)}
                        className="px-2.5 py-1 rounded-lg bg-indigo-50 text-xs text-slate-600"
                      >
                        Batal
                      </button>
                      <button
                        onClick={() => handleModuleReset(mod)}
                        className="px-2.5 py-1 rounded-lg bg-rose-600 text-xs font-semibold text-white"
                      >
                        Ya, Reset
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Reset Semua Data */}
        <div className="rounded-xl border-2 border-dashed border-rose-200 p-3 space-y-2">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-bold text-rose-600">Reset Semua Data (Kembali ke Awal)</p>
              <p className="text-[10px] text-slate-600 mt-0.5 leading-relaxed">
                Menghapus seluruh data di semua modul lalu membuat ulang dompet & kategori default.
                PIN, tema, dan tanggal awal buku dipertahankan.
              </p>
            </div>
            {!confirmResetAll && (
              <button
                onClick={() => {
                  setConfirmResetKey(null);
                  setConfirmResetAll(true);
                }}
                className="px-2.5 py-1.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-600 text-[11px] font-bold shrink-0"
              >
                Reset Semua
              </button>
            )}
          </div>
          {confirmResetAll && (
            <div className="flex items-center justify-between gap-2 pt-2 border-t border-rose-200">
              <span className="text-[11px] text-rose-600 font-semibold">
                Semua data akan dihapus permanen. Lanjutkan?
              </span>
              <div className="flex gap-1.5 shrink-0">
                <button
                  onClick={() => setConfirmResetAll(false)}
                  className="px-2.5 py-1 rounded-lg bg-indigo-50 text-xs text-slate-600"
                >
                  Batal
                </button>
                <button
                  onClick={handleResetAll}
                  className="px-2.5 py-1 rounded-lg bg-rose-600 text-xs font-semibold text-white"
                >
                  Ya, Hapus Semua
                </button>
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
