import { useState, useRef } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ShieldCheck, Download, Upload, Lock, Plus, Trash2, CheckCircle2, AlertCircle
} from 'lucide-react';
import { db } from '../db/database';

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
};

export default function SettingsPage({ onLockNow }) {
  const pinSetting = useLiveQuery(() => db.settings.get('pin'));
  const categories = useLiveQuery(() => db.categories.toArray()) || [];
  const txCount = useLiveQuery(() => db.transactions.count()) || 0;
  const walletCount = useLiveQuery(() => db.wallets.count()) || 0;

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

  const [pinInput, setPinInput] = useState('');
  const [newCatName, setNewCatName] = useState('');
  const [newCatType, setNewCatType] = useState('expense');
  const [newCatBudget, setNewCatBudget] = useState('');
  const [statusMsg, setStatusMsg] = useState(null); // { type: 'ok' | 'err', text: string }
  const [confirmReset, setConfirmReset] = useState(false);
  const fileInputRef = useRef(null);

  const notify = (type, text) => {
    setStatusMsg({ type, text });
    setTimeout(() => setStatusMsg(null), 3500);
  };

  // Simpan / Ubah PIN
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

  // Tambah Kategori Baru
  const handleAddCategory = async (e) => {
    e.preventDefault();
    if (!newCatName.trim()) return;
    await db.categories.add({
      name: newCatName.trim(),
      type: newCatType,
      color: newCatType === 'expense' ? '#f43f5e' : '#10b981',
      icon: newCatType === 'expense' ? 'ShoppingBag' : 'PlusCircle',
      budget: newCatType === 'expense' ? Number(newCatBudget) || 0 : 0,
    });
    setNewCatName('');
    setNewCatBudget('');
    notify('ok', 'Kategori baru ditambahkan.');
  };

  // Export SEMUA tabel IndexedDB ke file JSON (otomatis ikut jika ada tabel baru)
  const handleExport = async () => {
    const tableNames = db.tables.map((t) => t.name);
    const entries = await Promise.all(
      tableNames.map(async (name) => [name, await db.table(name).toArray()])
    );
    const data = Object.fromEntries(entries);

    const payload = {
      app: 'UangKu-PWA',
      version: 2,
      exportedAt: new Date().toISOString(),
      data,
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const dateTag = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `uangku-backup-${dateTag}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    // Jangan revoke langsung; sebagian browser mobile membatalkan unduhan jika URL dicabut terlalu cepat
    setTimeout(() => URL.revokeObjectURL(url), 1000);

    const totalRows = entries.reduce((sum, [, rows]) => sum + rows.length, 0);
    notify('ok', `Backup lengkap (${totalRows} data dari ${entries.length} jenis) berhasil diunduh.`);
  };

  // Import file JSON backup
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

      await db.transaction('rw', db.tables, async () => {
        // Kosongkan semua tabel dulu agar data lama tidak bentrok
        for (const name of tableNames) {
          await db.table(name).clear();
        }

        // Pulihkan semua tabel yang ada di file backup
        for (const name of tableNames) {
          const rows = data[name];
          if (Array.isArray(rows) && rows.length) {
            await db.table(name).bulkAdd(rows);
          }
        }
      });

      const restored = tableNames.reduce(
        (sum, name) => sum + (Array.isArray(data[name]) ? data[name].length : 0),
        0
      );
      notify('ok', `Data backup berhasil dipulihkan (${restored} data).`);
    } catch (err) {
      notify('err', err.message || 'Gagal membaca file backup.');
    } finally {
      e.target.value = '';
    }
  };

  // Reset Transaksi & Saldo
  const handleResetTransactions = async () => {
    await db.transaction('rw', db.wallets, db.transactions, async () => {
      await db.transactions.clear();
      const allWallets = await db.wallets.toArray();
      for (const w of allWallets) {
        await db.wallets.update(w.id, { balance: 0 });
      }
    });
    setConfirmReset(false);
    notify('ok', 'Semua transaksi dihapus & saldo direset ke Rp 0.');
  };

  return (
    <div className="space-y-5 pb-4">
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
            <input
              type="text"
              inputMode="numeric"
              placeholder="Alokasi budget bulanan (opsional, Rp)"
              value={newCatBudget ? Number(newCatBudget).toLocaleString('id-ID') : ''}
              onChange={(e) => setNewCatBudget(e.target.value.replace(/\D/g, ''))}
              className="w-full rounded-xl bg-slate-50 border border-indigo-100 px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-violet-500"
            />
          )}
        </form>
      </section>

      {/* Bagian 3: Backup & Restore (Export / Import JSON) */}
      <section className="rounded-2xl bg-white border border-indigo-100 p-4 space-y-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Backup & Pulihkan Data</h2>
          <p className="text-[11px] text-slate-600 mt-0.5">
            Simpan salinan file JSON ke HP Anda agar data aman jika ganti perangkat atau cache browser terhapus.
          </p>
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
      </section>

      {/* Bagian 4: Reset Data */}
      <section className="rounded-2xl bg-white border border-rose-200 p-4 space-y-2.5">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-rose-600">Reset Riwayat Transaksi</h2>
            <p className="text-[11px] text-slate-600">
              Menghapus semua riwayat transaksi & mengembalikan saldo ke Rp 0.
            </p>
          </div>
          {!confirmReset && (
            <button
              onClick={() => setConfirmReset(true)}
              className="p-2 rounded-xl bg-rose-50 text-rose-600"
              aria-label="Reset"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>

        {confirmReset && (
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-indigo-100">
            <button
              onClick={() => setConfirmReset(false)}
              className="px-3 py-1.5 rounded-lg bg-indigo-50 text-xs text-slate-600"
            >
              Batal
            </button>
            <button
              onClick={handleResetTransactions}
              className="px-3 py-1.5 rounded-lg bg-rose-600 text-xs font-semibold text-white"
            >
              Ya, Hapus Semua
            </button>
          </div>
        )}
      </section>
    </div>
  );
}