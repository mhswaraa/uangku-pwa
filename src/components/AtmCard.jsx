import { Wifi, Pencil } from 'lucide-react';
import { formatRupiah } from '../utils/format';

export const CARD_THEMES = {
  blue: {
    label: 'Biru Bank',
    gradient: 'from-blue-600 via-blue-700 to-indigo-950',
    accent: 'border-blue-400/30',
  },
  gold: {
    label: 'Emas',
    gradient: 'from-amber-500 via-yellow-600 to-slate-900',
    accent: 'border-amber-300/30',
  },
  emerald: {
    label: 'Hijau',
    gradient: 'from-emerald-500 via-teal-700 to-slate-900',
    accent: 'border-emerald-400/30',
  },
  purple: {
    label: 'Ungu',
    gradient: 'from-violet-600 via-purple-700 to-slate-950',
    accent: 'border-purple-400/30',
  },
  rose: {
    label: 'Merah',
    gradient: 'from-rose-600 via-red-700 to-slate-950',
    accent: 'border-rose-400/30',
  },
  dark: {
    label: 'Platinum',
    gradient: 'from-slate-700 via-slate-800 to-slate-950',
    accent: 'border-slate-500/30',
  },
};

const TYPE_BADGE = {
  bank: 'DEBIT ATM',
  ewallet: 'E-WALLET',
  cash: 'TUNAI',
};

export default function AtmCard({ wallet, hideBalance, onEdit }) {
  const defaultTheme =
    wallet.type === 'bank' ? 'blue' : wallet.type === 'ewallet' ? 'purple' : 'emerald';
  const theme = CARD_THEMES[wallet.theme] || CARD_THEMES[defaultTheme];
  const last4 = wallet.last4 || '••••';

  return (
    <div
      onClick={() => onEdit(wallet)}
      className={`relative min-w-[260px] h-[155px] rounded-2xl p-4 bg-gradient-to-br ${theme.gradient} border ${theme.accent} shadow-lg shrink-0 snap-center flex flex-col justify-between overflow-hidden cursor-pointer active:scale-[0.98] transition`}
    >
      {/* Dekorasi lingkaran transparan di latar belakang */}
      <div className="absolute -right-8 -top-8 w-32 h-32 rounded-full bg-white/10 pointer-events-none" />
      <div className="absolute -right-2 -bottom-10 w-24 h-24 rounded-full bg-black/15 pointer-events-none" />

      {/* Baris Atas: Nama Bank/Dompet & Ikon Contactless */}
      <div className="flex items-start justify-between relative z-10">
        <div>
          <span className="text-[10px] font-semibold tracking-wider text-white/70 uppercase">
            {TYPE_BADGE[wallet.type] || 'DOMPET'}
          </span>
          <h4 className="text-sm font-bold text-white leading-tight truncate max-w-[165px]">
            {wallet.name}
          </h4>
        </div>
        <div className="flex items-center gap-1.5 text-white/70">
          <Wifi className="w-4 h-4 rotate-90" />
          <Pencil className="w-3.5 h-3.5 opacity-70" />
        </div>
      </div>

      {/* Baris Tengah: Chip EMV & Saldo */}
      <div className="flex items-center justify-between gap-3 relative z-10">
        {/* Visual Chip Kartu ATM */}
        <div className="w-9 h-7 rounded-md bg-gradient-to-br from-amber-200 via-amber-300 to-amber-500 border border-amber-100/60 shadow-inner shrink-0 relative overflow-hidden">
          <div className="absolute inset-x-0 top-1/2 h-[1px] bg-amber-700/40" />
          <div className="absolute inset-y-0 left-1/3 w-[1px] bg-amber-700/40" />
          <div className="absolute inset-y-0 right-1/3 w-[1px] bg-amber-700/40" />
        </div>

        <div className="text-right min-w-0">
          <p className="text-[10px] text-white/70">Saldo</p>
          <p className="text-lg font-bold text-white tracking-tight truncate">
            {formatRupiah(wallet.balance, hideBalance)}
          </p>
        </div>
      </div>

      {/* Baris Bawah: Nomor Kartu Tersamar & Pemilik */}
      <div className="flex items-center justify-between relative z-10 pt-1">
        <p className="font-mono text-xs tracking-widest text-white/85">
          {wallet.type === 'cash' ? 'DOMPET FISIK' : `•••• •••• •••• ${last4}`}
        </p>
        <span className="text-[10px] font-medium text-white/75 uppercase truncate max-w-[90px]">
          {wallet.holder || 'PRIBADI'}
        </span>
      </div>
    </div>
  );
}