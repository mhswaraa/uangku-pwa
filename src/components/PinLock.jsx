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
    <div className="fixed inset-0 z-50 cyber-bg text-slate-900 flex flex-col items-center justify-center px-6">
      <div className="w-16 h-16 rounded-3xl bg-gradient-to-br from-violet-600 to-indigo-600 flex items-center justify-center text-white shadow-lg shadow-violet-500/30 mb-4">
        <Lock className="w-7 h-7" />
      </div>
      <h1 className="text-lg font-extrabold text-slate-900">UangKu Terkunci</h1>
      <p className={`text-xs mt-1 ${isError ? 'text-rose-600' : 'text-slate-600'}`}>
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
                  ? 'bg-rose-600 scale-110'
                  : 'bg-violet-600 scale-110'
                : 'bg-white border-2 border-indigo-200'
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
                className="h-16 rounded-2xl bg-white hover:bg-indigo-50 active:scale-95 flex items-center justify-center text-slate-600 transition"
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
              className="h-16 rounded-2xl bg-white border border-indigo-100 hover:bg-indigo-50 active:scale-95 text-xl font-bold text-slate-900 transition"
            >
              {k}
            </button>
          );
        })}
      </div>
    </div>
  );
}