import { useState, useEffect } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Home, Utensils, ReceiptText, Target, BarChart3, Settings, Plus, Wallet,
} from 'lucide-react';
import { db } from './db/database';
import BottomNav from './components/BottomNav';
import TransactionModal from './components/TransactionModal';
import PinLock from './components/PinLock';
import HomePage from './pages/HomePage';
import DailyMealPage from './pages/DailyMealPage';
import HistoryPage from './pages/HistoryPage';
import PlanPage from './pages/PlanPage';
import StatsPage from './pages/StatsPage';
import SettingsPage from './pages/SettingsPage';

const NAV_ITEMS = [
  { id: 'home', label: 'Beranda', icon: Home },
  { id: 'meals', label: 'Makan', icon: Utensils },
  { id: 'history', label: 'Riwayat', icon: ReceiptText },
  { id: 'plan', label: 'Rencana', icon: Target },
  { id: 'stats', label: 'Statistik', icon: BarChart3 },
  { id: 'settings', label: 'Setelan', icon: Settings },
];

export default function App() {
  const [activeTab, setActiveTab] = useState('home');
  const [planInitialTab, setPlanInitialTab] = useState('budget');
  const [isTxModalOpen, setIsTxModalOpen] = useState(false);
  const [editingTx, setEditingTx] = useState(null);
  const [defaultTxType, setDefaultTxType] = useState('expense');
  const [txStartScan, setTxStartScan] = useState(false);
  const [isUnlocked, setIsUnlocked] = useState(false);

  const savedPin = useLiveQuery(async () => {
    const row = await db.settings.get('pin');
    return row?.value || '';
  }, [], null);

  const themeSetting = useLiveQuery(() => db.settings.get('theme'));
  const theme =
    themeSetting?.value === 'dark'
      ? 'dark'
      : themeSetting?.value === 'light'
      ? 'light'
      : typeof window !== 'undefined' && window.localStorage?.getItem('uangku-theme') === 'dark'
      ? 'dark'
      : 'light';

  // Terapkan tema terang / gelap ke <html> dan meta theme-color
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', theme === 'dark');
    root.style.colorScheme = theme;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#0f0e1a' : '#f5f4ff');
    try {
      window.localStorage.setItem('uangku-theme', theme);
    } catch {
      // abaikan jika localStorage tidak tersedia
    }
  }, [theme]);

  if (savedPin === null) {
    return <div className="min-h-screen cyber-bg" />;
  }

  if (savedPin && !isUnlocked) {
    return <PinLock correctPin={savedPin} onUnlock={() => setIsUnlocked(true)} />;
  }

  const openAddTx = (type = 'expense', options = {}) => {
    setEditingTx(null);
    setDefaultTxType(type);
    setTxStartScan(Boolean(options.scan));
    setIsTxModalOpen(true);
  };

  const openScanTx = () => openAddTx('expense', { scan: true });

  const openEditTx = (tx) => {
    setEditingTx(tx);
    setTxStartScan(false);
    setIsTxModalOpen(true);
  };

  const goPlanTab = (tab) => {
    setPlanInitialTab(tab);
    setActiveTab('plan');
  };

  return (
    <div className="min-h-screen cyber-bg text-slate-800">
      {/* Sidebar untuk Tablet / Desktop */}
      <aside className="hidden md:flex fixed left-0 top-0 bottom-0 w-64 z-30 flex-col bg-white border-r border-indigo-100 px-4 py-6">
        <div className="flex items-center gap-3 px-2">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-violet-600 to-indigo-600 text-white flex items-center justify-center shadow-lg shadow-violet-500/25">
            <Wallet className="w-5 h-5" />
          </div>
          <div>
            <p className="text-base font-extrabold tracking-tight text-slate-900">UangKu</p>
            <p className="text-[10px] text-slate-600 font-medium">Kelola Uangmu</p>
          </div>
        </div>

        <button
          onClick={() => openAddTx('expense')}
          className="mt-6 w-full py-3 rounded-2xl bg-gradient-to-r from-violet-600 to-indigo-600 text-white text-xs font-bold flex items-center justify-center gap-2 shadow-lg shadow-violet-500/25 active:scale-[0.98] transition"
        >
          <Plus className="w-4 h-4" strokeWidth={2.6} /> Tambah Transaksi
        </button>

        <nav className="mt-6 flex-1 space-y-1.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-2xl text-xs font-semibold transition ${
                  isActive
                    ? 'bg-gradient-to-r from-violet-100 to-indigo-100 text-violet-700 border border-violet-200'
                    : 'text-slate-600 hover:bg-indigo-50 hover:text-slate-900 border border-transparent'
                }`}
              >
                <Icon className="w-4 h-4" strokeWidth={isActive ? 2.4 : 1.9} />
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="rounded-2xl bg-indigo-50 border border-indigo-100 p-3">
          <p className="text-[10px] font-semibold text-violet-700">Data tersimpan lokal</p>
          <p className="text-[10px] text-slate-600 mt-1 leading-relaxed">
            Backup rutin dari menu Setelan agar data aman saat ganti perangkat.
          </p>
        </div>
      </aside>

      <main className="md:pl-64">
        <div className="max-w-md md:max-w-4xl mx-auto min-h-screen px-4 pt-4 pb-28 md:px-8 md:pt-8 md:pb-12">
          {activeTab === 'home' && (
            <HomePage
              onGoHistory={() => setActiveTab('history')}
              onGoMeals={() => setActiveTab('meals')}
              onGoPlan={() => goPlanTab('debts')}
              onGoBudget={() => goPlanTab('budget')}
              onGoStats={() => setActiveTab('stats')}
              onGoSettings={() => setActiveTab('settings')}
              onQuickAdd={openAddTx}
              onQuickScan={openScanTx}
              onEditTx={openEditTx}
            />
          )}

          {activeTab === 'meals' && <DailyMealPage />}

          {activeTab === 'history' && <HistoryPage onEditTx={openEditTx} />}

          {activeTab === 'plan' && <PlanPage initialTab={planInitialTab} />}

          {activeTab === 'stats' && <StatsPage />}

          {activeTab === 'settings' && (
            <SettingsPage
              onLockNow={() => setIsUnlocked(false)}
              onBack={() => setActiveTab('home')}
            />
          )}
        </div>
      </main>

      <BottomNav
        activeTab={activeTab}
        onChangeTab={setActiveTab}
        onOpenAdd={() => openAddTx('expense')}
      />

      <TransactionModal
        isOpen={isTxModalOpen}
        onClose={() => {
          setIsTxModalOpen(false);
          setEditingTx(null);
          setTxStartScan(false);
        }}
        editingTx={editingTx}
        defaultType={defaultTxType}
        startWithScan={txStartScan}
      />
    </div>
  );
}
