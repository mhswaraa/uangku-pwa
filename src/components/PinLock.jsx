import { useState } from 'react';
import { Lock, Delete } from 'lucide-react';

export default function PinLock({ correctPin, onUnlock }) {
  const [input, setInput] = useState('');
  const [isError, setIsError] = useState(false);

  const handlePress = (digit) => {
    if (input.length >= 4) return;
    const next = input + digit;
    setInput(next);
    setIsError(false);

    if (next.length === 4) {
      if (next === correctPin) {
        setTimeout(() => onUnlock(), 120);
      } else {
        setIsError(true);
        setTimeout(() => {
          setInput('');
          setIsError(false);
        }, 450);
      }
    }
  };

  const handleDelete = () => {
    setInput((prev) => prev.slice(0, -1));
    setIsError(false);
  };

  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'];

  return (
    <div className="fixed inset-0 z-50 bg-slate-950 text-white flex flex-col items-center justify-center px-6">
      <div className="w-14 h-14 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 mb-4">
        <Lock className="w-7 h-7" />
      </div>
      <h1 className="text-lg font-bold">UangKu Terkunci</h1>
      <p className={`text-xs mt-1 ${isError ? 'text-rose-400' : 'text-slate-400'}`}>
        {isError ? 'PIN salah, coba lagi.' : 'Masukkan 4 digit PIN Anda'}
      </p>

      {/* Indikator 4 Titik */}
      <div className="flex gap-4 my-7">
        {[0, 1, 2, 3].map((i) => (
          <div
            key={i}
            className={`w-3.5 h-3.5 rounded-full transition-all ${
              i < input.length
                ? isError
                  ? 'bg-rose-500 scale-110'
                  : 'bg-emerald-400 scale-110'
                : 'bg-slate-800 border border-slate-700'
            }`}
          />
        ))}
      </div>

      {/* Numpad */}
      <div className="grid grid-cols-3 gap-4 w-full max-w-[260px]">
        {keys.map((k, idx) => {
          if (k === '') return <div key={idx} />;
          if (k === 'del') {
            return (
              <button
                key={idx}
                onClick={handleDelete}
                className="h-16 rounded-2xl bg-slate-900 hover:bg-slate-800 active:scale-95 flex items-center justify-center text-slate-300 transition"
                aria-label="Hapus"
              >
                <Delete className="w-6 h-6" />
              </button>
            );
          }
          return (
            <button
              key={idx}
              onClick={() => handlePress(k)}
              className="h-16 rounded-2xl bg-slate-900 border border-slate-800 hover:bg-slate-800 active:scale-95 text-xl font-bold text-white transition"
            >
              {k}
            </button>
          );
        })}
      </div>
    </div>
  );
}