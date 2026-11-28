import { Home, ReceiptText, PieChart, Settings, Plus } from 'lucide-react';

export default function BottomNav({ activeTab, onChangeTab, onOpenAdd }) {
  const leftTabs = [
    { id: 'home', label: 'Beranda', icon: Home },
    { id: 'history', label: 'Riwayat', icon: ReceiptText },
  ];

  const rightTabs = [
    { id: 'stats', label: 'Statistik', icon: PieChart },
    { id: 'settings', label: 'Setelan', icon: Settings },
  ];

  const renderTab = (tab) => {
    const Icon = tab.icon;
    const isActive = activeTab === tab.id;
    return (
      <button
        key={tab.id}
        onClick={() => onChangeTab(tab.id)}
        className={`flex flex-col items-center justify-center gap-1 flex-1 py-2 transition-colors ${
          isActive ? 'text-emerald-400' : 'text-slate-400 hover:text-slate-200'
        }`}
      >
        <Icon className="w-5 h-5" strokeWidth={isActive ? 2.5 : 2} />
        <span className="text-[11px] font-medium">{tab.label}</span>
      </button>
    );
  };

  return (
    <nav className="fixed bottom-0 left-0 right-0 z-40 bg-slate-900/95 backdrop-blur-md border-t border-slate-800">
      <div className="max-w-md mx-auto flex items-center justify-between px-2 h-16 relative">
        {leftTabs.map(renderTab)}

        {/* Tombol Tambah Transaksi (FAB) di tengah */}
        <div className="flex-1 flex justify-center">
          <button
            onClick={onOpenAdd}
            aria-label="Tambah Transaksi"
            className="-mt-7 w-14 h-14 rounded-full bg-emerald-500 hover:bg-emerald-400 active:scale-95 text-slate-950 shadow-lg shadow-emerald-500/30 flex items-center justify-center transition-all border-4 border-slate-950"
          >
            <Plus className="w-7 h-7" strokeWidth={2.75} />
          </button>
        </div>

        {rightTabs.map(renderTab)}
      </div>
    </nav>
  );
}