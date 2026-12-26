import { Home, Utensils, ReceiptText, Target, Plus } from 'lucide-react';

export default function BottomNav({ activeTab, onChangeTab, onOpenAdd }) {
  const leftTabs = [
    { id: 'home', label: 'Beranda', icon: Home },
    { id: 'meals', label: 'Makan', icon: Utensils },
  ];

  const rightTabs = [
    { id: 'history', label: 'Riwayat', icon: ReceiptText },
    { id: 'plan', label: 'Rencana', icon: Target },
  ];

  const renderTab = (tab) => {
    const Icon = tab.icon;
    const isActive = activeTab === tab.id;
    return (
      <button
        key={tab.id}
        onClick={() => onChangeTab(tab.id)}
        className={`relative flex flex-col items-center justify-center gap-1 flex-1 py-2 transition-all ${
          isActive ? 'text-violet-600' : 'text-slate-600 hover:text-slate-600'
        }`}
      >
        <Icon className="w-5 h-5" strokeWidth={isActive ? 2.4 : 1.8} />
        <span className={`text-[11px] ${isActive ? 'font-bold' : 'font-medium'}`}>{tab.label}</span>
        {isActive && (
          <span className="absolute bottom-0 w-5 h-1 rounded-full bg-violet-600" />
        )}
      </button>
    );
  };

  return (
    <div className="fixed bottom-3 left-0 right-0 z-40 px-3 pointer-events-none md:hidden">
      <nav className="max-w-md mx-auto glass-dock rounded-[28px] px-2 h-[68px] flex items-center justify-between pointer-events-auto relative">
        {leftTabs.map(renderTab)}

        <div className="flex-1 flex justify-center">
          <button
            onClick={onOpenAdd}
            aria-label="Tambah Transaksi"
            className="-mt-9 w-14 h-14 rounded-full bg-gradient-to-br from-violet-600 to-indigo-600 text-white shadow-[0_10px_24px_rgba(109,76,255,0.45)] flex items-center justify-center active:scale-90 hover:brightness-105 transition-all border-4 border-[#f5f4ff]"
          >
            <Plus className="w-7 h-7" strokeWidth={2.8} />
          </button>
        </div>

        {rightTabs.map(renderTab)}
      </nav>
    </div>
  );
}
