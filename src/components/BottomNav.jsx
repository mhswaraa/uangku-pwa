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
          isActive ? 'text-cyan-300' : 'text-slate-400 hover:text-slate-200'
        }`}
      >
        <Icon className="w-5 h-5" strokeWidth={isActive ? 2.4 : 1.8} />
        <span className="text-[11px] font-semibold tracking-wide">{tab.label}</span>
        {isActive && (
          <span className="absolute -bottom-0.5 w-6 h-1 rounded-full bg-gradient-to-r from-emerald-400 to-cyan-400 shadow-[0_0_8px_rgba(34,211,238,0.8)]" />
        )}
      </button>
    );
  };

  return (
    <div className="fixed bottom-3 left-0 right-0 z-40 px-3 pointer-events-none">
      <nav className="max-w-md mx-auto glass-dock rounded-3xl px-2 h-16 flex items-center justify-between pointer-events-auto relative">
        {leftTabs.map(renderTab)}

        <div className="flex-1 flex justify-center">
          <button
            onClick={onOpenAdd}
            aria-label="Tambah Transaksi"
            className="-mt-8 w-14 h-14 rounded-2xl bg-gradient-to-br from-emerald-400 via-teal-400 to-cyan-500 text-slate-950 shadow-[0_8px_28px_rgba(16,185,129,0.45)] flex items-center justify-center active:scale-90 hover:brightness-110 transition-all border-[3px] border-[#030712]"
          >
            <Plus className="w-7 h-7" strokeWidth={2.8} />
          </button>
        </div>

        {rightTabs.map(renderTab)}
      </nav>
    </div>
  );
}