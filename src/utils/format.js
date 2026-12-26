import {
  Banknote, Landmark, Wallet, Utensils, Coffee, Car, Fuel,
  ShoppingBag, Shirt, Zap, Wifi, Home, Smartphone, HeartPulse,
  Dumbbell, Gamepad2, Film, GraduationCap, Plane, Wrench,
  Sparkles, CreditCard, Gift, Briefcase, TrendingUp,
  MoreHorizontal, PlusCircle, ArrowLeftRight
} from 'lucide-react';

export const ICON_MAP = {
  Banknote,
  Landmark,
  Wallet,
  Utensils,
  Coffee,
  Car,
  Fuel,
  ShoppingBag,
  Shirt,
  Zap,
  Wifi,
  Home,
  Smartphone,
  HeartPulse,
  Dumbbell,
  Gamepad2,
  Film,
  GraduationCap,
  Plane,
  Wrench,
  Sparkles,
  CreditCard,
  Gift,
  Briefcase,
  TrendingUp,
  MoreHorizontal,
  PlusCircle,
  ArrowLeftRight,
};

// Daftar pilihan ikon untuk kategori / anggaran
export const CATEGORY_ICON_OPTIONS = [
  'Utensils',
  'Coffee',
  'Car',
  'Fuel',
  'ShoppingBag',
  'Shirt',
  'Zap',
  'Wifi',
  'Home',
  'Smartphone',
  'HeartPulse',
  'Dumbbell',
  'Gamepad2',
  'Film',
  'GraduationCap',
  'Plane',
  'Wrench',
  'Sparkles',
  'CreditCard',
  'Gift',
  'Briefcase',
  'TrendingUp',
  'Wallet',
  'MoreHorizontal',
];

export function getIcon(name) {
  return ICON_MAP[name] || Wallet;
}

export function formatRupiah(amount, hide = false) {
  if (hide) return 'Rp ••••••';
  const num = Number(amount) || 0;
  const prefix = num < 0 ? '-Rp ' : 'Rp ';
  return prefix + Math.abs(num).toLocaleString('id-ID');
}

export function formatDateShort(dateStr) {
  if (!dateStr) return '';
  const date = new Date(dateStr + 'T00:00:00');
  return date.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
  });
}

export function getCurrentMonthPrefix() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function shiftMonth(monthStr, delta) {
  const [y, m] = monthStr.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function formatMonthLabel(monthStr) {
  const [y, m] = monthStr.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('id-ID', {
    month: 'long',
    year: 'numeric',
  });
}