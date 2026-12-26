import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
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

export default function App() {
  const [activeTab, setActiveTab] = useState('home');
  const [planInitialTab, setPlanInitialTab] = useState('budget');
  const [isTxModalOpen, setIsTxModalOpen] = useState(false);
  const [editingTx, setEditingTx] = useState(null);
  const [defaultTxType, setDefaultTxType] = useState('expense');
  const [isUnlocked, setIsUnlocked] = useState(false);

  const savedPin = useLiveQuery(async () => {
    const row = await db.settings.get('pin');
    return row?.value || '';
  }, [], null);

  if (savedPin === null) {
    return <div className="min-h-screen cyber-bg" />;
  }

  if (savedPin && !isUnlocked) {
    return <PinLock correctPin={savedPin} onUnlock={() => setIsUnlocked(true)} />;
  }

  const openAddTx = (type = 'expense') => {
    setEditingTx(null);
    setDefaultTxType(type);
    setIsTxModalOpen(true);
  };

  const openEditTx = (tx) => {
    setEditingTx(tx);
    setIsTxModalOpen(true);
  };

  return (
    <div className="min-h-screen cyber-bg text-slate-800">
      <main className="max-w-md mx-auto min-h-screen px-4 pt-4 pb-28">
        {activeTab === 'home' && (
          <HomePage
            onGoHistory={() => setActiveTab('history')}
            onGoPlan={() => {
              setPlanInitialTab('debts');
              setActiveTab('plan');
            }}
            onGoBudget={() => {
              setPlanInitialTab('budget');
              setActiveTab('plan');
            }}
            onGoStats={() => setActiveTab('stats')}
            onGoSettings={() => setActiveTab('settings')}
            onQuickAdd={openAddTx}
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
        }}
        editingTx={editingTx}
        defaultType={defaultTxType}
      />
    </div>
  );
}
