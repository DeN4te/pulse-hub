import React, { useMemo, useState } from 'react';
import { Calculator, X } from 'lucide-react';
import { OneRepMaxes } from '../types';
import {
  RPE_REPS,
  RPE_TABLE,
  RPE_VALUES,
  calcTargetWeight,
  calcWeightFromRpe,
  estimateE1RM,
} from '../lib/rpe';

interface Props {
  open: boolean;
  oneRepMaxes: OneRepMaxes;
  onClose: () => void;
}

export const RpeCalculatorModal: React.FC<Props> = ({ open, oneRepMaxes, onClose }) => {
  const [tab, setTab] = useState<'table' | 'calc'>('table');
  const [mode, setMode] = useState<'pct' | 'squat' | 'bench' | 'deadlift'>('pct');

  const [weight, setWeight] = useState('80');
  const [reps, setReps] = useState('5');
  const [rpe, setRpe] = useState('8.5');
  const [targetReps, setTargetReps] = useState('5');

  const computedE1rm = useMemo(() => {
    const w = parseFloat(weight.replace(',', '.')) || 0;
    const r = parseInt(reps, 10) || 0;
    const rp = parseFloat(rpe.replace(',', '.')) || 10;
    return estimateE1RM(w, r, rp);
  }, [weight, reps, rpe]);

  if (!open) return null;

  const activeRm = mode === 'pct' ? 0 : oneRepMaxes[mode];

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-sm sm:items-center">
      <div className="safe-bottom max-h-[90vh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-white/10 bg-[#11131e] p-4 sm:rounded-3xl">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Calculator className="h-4 w-4 text-indigo-400" />
            <h3 className="text-sm font-bold text-white">RPE и Калькулятор 1ПМ</h3>
          </div>
          <button onClick={onClose} className="rounded-full bg-white/5 p-1.5 text-zinc-400">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mb-3 grid grid-cols-2 gap-1 rounded-xl bg-black/35 p-1 text-xs">
          <button
            onClick={() => setTab('table')}
            className={`rounded-lg py-1.5 font-semibold ${
              tab === 'table' ? 'bg-indigo-500 text-white' : 'text-zinc-400'
            }`}
          >
            Таблица RPE
          </button>
          <button
            onClick={() => setTab('calc')}
            className={`rounded-lg py-1.5 font-semibold ${
              tab === 'calc' ? 'bg-indigo-500 text-white' : 'text-zinc-400'
            }`}
          >
            Калькулятор e1RM
          </button>
        </div>

        {tab === 'table' ? (
          <>
            <div className="mb-2.5 grid grid-cols-4 gap-1 text-[11px]">
              {(
                [
                  ['pct', '% от ПМ'],
                  ['squat', `Присед ${oneRepMaxes.squat}`],
                  ['bench', `Жим ${oneRepMaxes.bench}`],
                  ['deadlift', `Тяга ${oneRepMaxes.deadlift}`],
                ] as const
              ).map(([m, label]) => (
                <button
                  key={m}
                  onClick={() => setMode(m)}
                  className={`rounded-lg py-1.5 font-medium ${
                    mode === m ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/30' : 'bg-white/5 text-zinc-400'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <p className="mb-2 text-[10px] text-zinc-400">
              Сверху повторы (1–10). RPE @8 = 2 в запасе, @9 = 1 в запасе.
            </p>
            <div className="overflow-x-auto rounded-xl border border-white/10 bg-black/30 p-2">
              <table className="w-full text-center text-[10px] tabular-nums">
                <thead>
                  <tr className="text-zinc-400">
                    <th className="py-1 pr-1 text-left">RPE</th>
                    {RPE_REPS.slice(0, 10).map((r) => (
                      <th key={r} className="px-1 py-1">
                        {r}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {RPE_VALUES.map((rVal) => (
                    <tr key={rVal}>
                      <td className="py-1.5 pr-1 text-left font-bold text-indigo-300">@{rVal}</td>
                      {RPE_TABLE[rVal].slice(0, 10).map((pct, i) => (
                        <td key={i} className="px-1 py-1.5 text-zinc-200">
                          {mode === 'pct'
                            ? `${pct.toFixed(0)}%`
                            : calcTargetWeight(activeRm, pct, oneRepMaxes.roundingStep)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="mb-1 block text-[10px] text-zinc-400">Вес (кг)</label>
                <input
                  type="number"
                  inputMode="decimal"
                  value={weight}
                  onChange={(e) => setWeight(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-black/40 py-2 text-center text-sm font-bold tabular-nums text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-[10px] text-zinc-400">Повторы</label>
                <input
                  type="number"
                  inputMode="numeric"
                  value={reps}
                  onChange={(e) => setReps(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-black/40 py-2 text-center text-sm font-bold tabular-nums text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-[10px] text-zinc-400">RPE</label>
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.5"
                  value={rpe}
                  onChange={(e) => setRpe(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-black/40 py-2 text-center text-sm font-bold tabular-nums text-white"
                />
              </div>
            </div>

            <div className="rounded-2xl border border-indigo-400/25 bg-indigo-500/10 p-3 text-center">
              <div className="text-[11px] text-indigo-300">Расчётный 1ПМ (e1RM)</div>
              <div className="text-2xl font-extrabold tabular-nums text-white">
                {computedE1rm > 0 ? `${computedE1rm} кг` : '—'}
              </div>
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between text-xs text-zinc-400">
                <span>Рабочие веса на</span>
                <input
                  type="number"
                  inputMode="numeric"
                  value={targetReps}
                  onChange={(e) => setTargetReps(e.target.value)}
                  className="w-16 rounded-lg border border-white/10 bg-black/40 py-1 text-center text-xs font-bold tabular-nums text-white"
                />
              </div>
              <div className="grid grid-cols-5 gap-1.5">
                {[7, 8, 8.5, 9, 9.5].map((rp) => {
                  const tReps = parseInt(targetReps, 10) || 5;
                  const kg = calcWeightFromRpe(computedE1rm, tReps, rp, oneRepMaxes.roundingStep);
                  return (
                    <div
                      key={rp}
                      className="rounded-xl border border-white/10 bg-black/30 p-2 text-center"
                    >
                      <div className="text-[10px] text-amber-300">@{rp}</div>
                      <div className="mt-0.5 text-xs font-bold tabular-nums text-white">
                        {kg > 0 ? `${kg}` : '—'}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
