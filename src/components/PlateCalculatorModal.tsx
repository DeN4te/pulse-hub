import React, { useMemo, useState } from 'react';
import { Disc, Minus, Plus, X } from 'lucide-react';

interface Props {
  open: boolean;
  initialWeight: number;
  onClose: () => void;
}

const PLATES = [
  { kg: 25, color: '#ef4444', h: 64, w: 12 },
  { kg: 20, color: '#3b82f6', h: 60, w: 11 },
  { kg: 15, color: '#eab308', h: 52, w: 10 },
  { kg: 10, color: '#22c55e', h: 44, w: 9 },
  { kg: 5, color: '#f4f4f5', h: 36, w: 8 },
  { kg: 2.5, color: '#52525b', h: 28, w: 7 },
  { kg: 1.25, color: '#a1a1aa', h: 22, w: 6 },
];

export const PlateCalculatorModal: React.FC<Props> = ({ open, initialWeight, onClose }) => {
  const [weight, setWeight] = useState<number>(() => Math.max(20, initialWeight || 60));

  React.useEffect(() => {
    if (open) {
      setWeight(Math.max(20, initialWeight || 60));
    }
  }, [open, initialWeight]);

  const breakdown = useMemo(() => {
    const perSideTarget = Math.max(0, (weight - 20) / 2);
    let rem = Math.round(perSideTarget * 100) / 100;
    const perSide: typeof PLATES = [];
    for (const p of PLATES) {
      while (rem + 0.001 >= p.kg) {
        perSide.push(p);
        rem = Math.round((rem - p.kg) * 100) / 100;
      }
    }
    const loadedWeight = 20 + perSide.reduce((s, p) => s + p.kg, 0) * 2;
    return { perSide, loadedWeight, remainder: rem };
  }, [weight]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-sm sm:items-center">
      <div className="safe-bottom w-full max-w-md rounded-t-3xl border border-white/10 bg-[#11131e] p-5 sm:rounded-3xl">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Disc className="h-5 w-5 text-indigo-400" />
            <h3 className="text-base font-bold text-white">Калькулятор блинов</h3>
          </div>
          <button onClick={onClose} className="rounded-full bg-white/5 p-1.5 text-zinc-400">
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Weight Stepper */}
        <div className="mb-4 flex items-center justify-between gap-2 rounded-2xl border border-white/10 bg-black/30 p-2.5">
          <button
            type="button"
            onClick={() => setWeight((w) => Math.max(20, w - 2.5))}
            className="flex h-10 w-12 items-center justify-center rounded-xl bg-white/10 text-zinc-200 active:scale-95"
          >
            <Minus className="h-4 w-4" />
          </button>
          <div className="flex items-baseline gap-1">
            <input
              type="number"
              inputMode="decimal"
              step="2.5"
              value={weight}
              onChange={(e) => setWeight(Math.max(20, parseFloat(e.target.value) || 20))}
              className="w-24 bg-transparent text-center text-2xl font-bold tabular-nums text-white focus:outline-none"
            />
            <span className="text-xs text-zinc-400">кг</span>
          </div>
          <button
            type="button"
            onClick={() => setWeight((w) => w + 2.5)}
            className="flex h-10 w-12 items-center justify-center rounded-xl bg-white/10 text-zinc-200 active:scale-95"
          >
            <Plus className="h-4 w-4" />
          </button>
        </div>

        {/* Visual Barbell */}
        <div className="mb-4 flex h-24 items-center justify-center rounded-2xl border border-white/10 bg-black/40 px-3">
          {/* Left plates (mirrored) */}
          <div className="flex flex-row-reverse items-center gap-0.5">
            {breakdown.perSide.map((p, i) => (
              <div
                key={`l-${i}`}
                className="rounded-sm border border-black/40 shadow"
                style={{ width: p.w, height: p.h, backgroundColor: p.color }}
              />
            ))}
          </div>
          {/* Sleeve + Bar */}
          <div className="mx-0.5 h-3 w-3 rounded-sm bg-zinc-500" />
          <div className="flex h-2 w-24 items-center justify-center bg-zinc-400 text-[9px] font-bold text-black">
            20
          </div>
          <div className="mx-0.5 h-3 w-3 rounded-sm bg-zinc-500" />
          {/* Right plates */}
          <div className="flex items-center gap-0.5">
            {breakdown.perSide.map((p, i) => (
              <div
                key={`r-${i}`}
                className="rounded-sm border border-black/40 shadow"
                style={{ width: p.w, height: p.h, backgroundColor: p.color }}
              />
            ))}
          </div>
        </div>

        {/* Text Summary */}
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3.5 text-xs">
          <div className="flex items-center justify-between text-zinc-400">
            <span>Гриф 20 кг + на каждую сторону:</span>
            <span className="font-semibold text-emerald-300">Факт: {breakdown.loadedWeight} кг</span>
          </div>
          {breakdown.perSide.length === 0 ? (
            <div className="mt-2 font-semibold text-white">Пустой гриф (без блинов)</div>
          ) : (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {breakdown.perSide.map((p, idx) => (
                <span
                  key={idx}
                  className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-black/40 px-2.5 py-1 font-bold tabular-nums text-white"
                >
                  <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: p.color }} />
                  {p.kg} кг
                </span>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
