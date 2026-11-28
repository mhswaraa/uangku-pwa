import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from './db/database';
import BottomNav from './components/BottomNav';
import TransactionModal from './components/TransactionModal';
import PinLock from './components/PinLock';
import HomePage from './pages/HomePage';
import HistoryPage from './pages/HistoryPage';
import StatsPage from './pages/StatsPage';
import SettingsPage from './pages/SettingsPage';

export default function App() {
  const [activeTab, setActiveTab] = useState('home');
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isUnlocked, setIsUnlocked] = useState(false);

  // null = masih memuat dari IndexedDB, '' = tidak ada PIN, '1234' = PIN aktif
  const savedPin = useLiveQuery(async () => {
    const row = await db.settings.get('pin');
    return row?.value || '';
  }, [], null);

  // Tunggu pembacaan awal IndexedDB agar layar tidak berkedip
  if (savedPin === null) {
    return <div className="min-h-screen bg-slate-950" />;
  }

  // Tampilkan layar kunci jika PIN aktif dan sesi belum dibuka
  if (savedPin && !isUnlocked) {
    return <PinLock correctPin={savedPin} onUnlock={() => setIsUnlocked(true)} />;
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <main className="max-w-md mx-auto min-h-screen px-4 pt-4 pb-24">
        {activeTab === 'home' && (
          <HomePage onGoHistory={() => setActiveTab('history')} />
        )}

        {activeTab === 'history' && <HistoryPage />}

        {activeTab === 'stats' && <StatsPage />}

        {activeTab === 'settings' && (
          <SettingsPage onLockNow={() => setIsUnlocked(false)} />
        )}
      </main>

      <BottomNav
        activeTab={activeTab}
        onChangeTab={setActiveTab}
        onOpenAdd={() => setIsAddModalOpen(true)}
      />

      <TransactionModal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
      />
    </div>
  );
}