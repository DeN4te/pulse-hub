import React, { useMemo, useState } from 'react';
import { Flame, Footprints, Scale, Trash2, TrendingUp } from 'lucide-react';
import { AppSettings, BodyEntry, BodyGoalMode } from '../types';
import { todayIso } from '../lib/db';
import { computeAdaptiveTdee, computeRollingSeries } from '../lib/tdee';
import { DailyBarsChart, LineTrendChart } from './charts/SvgCharts';

interface Props {
  entries: Record<string, BodyEntry>;
  settings: AppSettings;
  onChangeEntries: (next: Record<string, BodyEntry>) => void;
  onChangeSettings: (next: AppSettings) => void;
}

export const BodyTab: React.FC<Props> = ({
  entries,
  settings,
  onChangeEntries,
  onChangeSettings,
}) => {
  const [date, setDate] = useState(todayIso());
  const existing = entries[date];
  const [weightInput, setWeightInput] = useState(() =>
    existing?.weightKg != null ? String(existing.weightKg) : ''
  );
  const [kcalInput, setKcalInput] = useState(() =>
    existing?.calories != null ? String(existing.calories) : ''
  );
  const [stepsInput, setStepsInput] = useState(() =>
    existing?.steps != null ? String(existing.steps) : ''
  );
  const [noteInput, setNoteInput] = useState(() => existing?.note || '');
  const [rangeDays, setRangeDays] = useState<14 | 30 | 90>(30);
  const [savedToast, setSavedToast] = useState(false);

  const series = useMemo(() => computeRollingSeries(entries), [entries]);
  const summary = useMemo(
    () => computeAdaptiveTdee(entries, settings.bodyGoals.goalMode),
    [entries, settings.bodyGoals.goalMode]
  );

  const visibleSeries = useMemo(() => {
    return series.slice(-rangeDays);
  }, [series, rangeDays]);

  const sortedRecent = useMemo(() => {
    return Object.values(entries).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 30);
  }, [entries]);

  function loadDateToForm(targetDate: string) {
    setDate(targetDate);
    const e = entries[targetDate];
    setWeightInput(e?.weightKg != null ? String(e.weightKg) : '');
    setKcalInput(e?.calories != null ? String(e.calories) : '');
    setStepsInput(e?.steps != null ? String(e.steps) : '');
    setNoteInput(e?.note || '');
  }

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    const w = weightInput.trim() ? parseFloat(weightInput.replace(',', '.')) : null;
    const c = kcalInput.trim() ? parseInt(kcalInput.trim(), 10) : null;
    const s = stepsInput.trim() ? parseInt(stepsInput.trim(), 10) : null;

    if (w === null && c === null && s === null) return;

    const next = {
      ...entries,
      [date]: {
        date,
        weightKg: w !== null && !isNaN(w) ? Math.round(w * 100) / 100 : null,
        calories: c !== null && !isNaN(c) ? c : null,
        steps: s !== null && !isNaN(s) ? s : null,
        note: noteInput.trim() || undefined,
      },
    };
    onChangeEntries(next);
    setSavedToast(true);
    setTimeout(() => setSavedToast(false), 1800);
  }

  function handleDelete(d: string) {
    const next = { ...entries };
    delete next[d];
    onChangeEntries(next);
  }

  function handleGoalModeChange(goalMode: BodyGoalMode) {
    onChangeSettings({
      ...settings,
      bodyGoals: { ...settings.bodyGoals, goalMode },
    });
  }

  return (
    <div className="space-y-4 pb-28">
      {/* Daily Check-In Card */}
      <form
        onSubmit={handleSave}
        className="rounded-2xl border border-white/10 bg-gradient-to-br from-[#171726] to-[#11111a] p-4"
      >
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-white">Чек-ин за день</h2>
          <input
            type="date"
            value={date}
            onChange={(e) => loadDateToForm(e.target.value)}
            className="rounded-xl border border-white/10 bg-black/40 px-2.5 py-1 text-xs text-zinc-200 focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-3 gap-2">
          <div>
            <label className="mb-1 flex items-center gap-1 text-[11px] text-zinc-400">
              <Scale className="h-3 w-3 text-indigo-400" /> Вес (кг)
            </label>
            <input
              type="number"
              inputMode="decimal"
              step="0.1"
              value={weightInput}
              onChange={(e) => setWeightInput(e.target.value)}
              placeholder="61.5"
              className="w-full rounded-xl border border-white/10 bg-black/40 px-2.5 py-2 text-base font-bold tabular-nums text-white focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 flex items-center gap-1 text-[11px] text-zinc-400">
              <Flame className="h-3 w-3 text-amber-400" /> Ккал
            </label>
            <input
              type="number"
              inputMode="numeric"
              value={kcalInput}
              onChange={(e) => setKcalInput(e.target.value)}
              placeholder="2550"
              className="w-full rounded-xl border border-white/10 bg-black/40 px-2.5 py-2 text-base font-bold tabular-nums text-white focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 flex items-center gap-1 text-[11px] text-zinc-400">
              <Footprints className="h-3 w-3 text-emerald-400" /> Шаги
            </label>
            <input
              type="number"
              inputMode="numeric"
              value={stepsInput}
              onChange={(e) => setStepsInput(e.target.value)}
              placeholder="9500"
              className="w-full rounded-xl border border-white/10 bg-black/40 px-2.5 py-2 text-base font-bold tabular-nums text-white focus:border-indigo-500 focus:outline-none"
            />
          </div>
        </div>

        <div className="mt-2.5 flex gap-2">
          <input
            type="text"
            value={noteInput}
            onChange={(e) => setNoteInput(e.target.value)}
            placeholder="Заметка (сон, задержка воды, читмил)..."
            className="flex-1 rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:outline-none"
          />
          <button
            type="submit"
            className="rounded-xl bg-indigo-500 px-4 py-2 text-xs font-semibold text-white active:scale-95"
          >
            {savedToast ? 'Готово ✓' : 'Сохранить'}
          </button>
        </div>
      </form>

      {/* Metrics & Adaptive TDEE */}
      <div className="grid grid-cols-2 gap-2.5">
        <div className="rounded-2xl border border-white/10 bg-[#13131c] p-3.5">
          <div className="text-[11px] text-zinc-400">Тренд веса (7д среднее)</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-xl font-bold tabular-nums text-white">
              {summary.latestTrendWeight !== null ? `${summary.latestTrendWeight.toFixed(1)} кг` : '—'}
            </span>
            {summary.weeklyDeltaKg !== null && (
              <span
                className={`text-xs font-medium tabular-nums ${
                  summary.weeklyDeltaKg > 0
                    ? 'text-emerald-400'
                    : summary.weeklyDeltaKg < 0
                      ? 'text-sky-400'
                      : 'text-zinc-400'
                }`}
              >
                {summary.weeklyDeltaKg > 0 ? '+' : ''}
                {summary.weeklyDeltaKg.toFixed(2)}/нед
              </span>
            )}
          </div>
          <div className="mt-1 text-[10px] text-zinc-500">
            Последний замер: {summary.latestWeight !== null ? `${summary.latestWeight} кг` : '—'} · Цель{' '}
            {settings.bodyGoals.targetWeightKg} кг
          </div>
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#13131c] p-3.5">
          <div className="flex items-center justify-between text-[11px] text-zinc-400">
            <span>Реальный TDEE</span>
            <TrendingUp className="h-3.5 w-3.5 text-emerald-400" />
          </div>
          {summary.estimatedTdee !== null ? (
            <>
              <div className="mt-1 text-xl font-bold tabular-nums text-emerald-400">
                {summary.estimatedTdee.toLocaleString('ru-RU')} ккал
              </div>
              <div className="mt-1 text-[10px] text-zinc-400">
                Рекомендация:{' '}
                <span className="font-semibold text-white">
                  {summary.recommendedCalories?.toLocaleString('ru-RU')} ккал
                </span>
              </div>
            </>
          ) : (
            <>
              <div className="mt-1 text-sm font-semibold text-zinc-300">
                Сбор данных ({Math.min(7, summary.pairedDays)}/7 дней)
              </div>
              <div className="mt-1 text-[10px] text-zinc-500">
                Вноси вес + ккал хотя бы 7 дней для точного расчёта трат
              </div>
            </>
          )}
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#13131c] p-3.5">
          <div className="text-[11px] text-zinc-400">Средние калории</div>
          <div className="mt-1 text-lg font-bold tabular-nums text-amber-400">
            {summary.avgCalories7d !== null ? `${summary.avgCalories7d} ккал` : '—'}
          </div>
          <div className="text-[10px] text-zinc-500">
            За 14д: {summary.avgCalories14d !== null ? `${summary.avgCalories14d} ккал` : '—'}
          </div>
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#13131c] p-3.5">
          <div className="text-[11px] text-zinc-400">Средние шаги</div>
          <div className="mt-1 text-lg font-bold tabular-nums text-sky-400">
            {summary.avgSteps7d !== null ? summary.avgSteps7d.toLocaleString('ru-RU') : '—'}
          </div>
          <div className="text-[10px] text-zinc-500">
            За 14д:{' '}
            {summary.avgSteps14d !== null ? summary.avgSteps14d.toLocaleString('ru-RU') : '—'} · Цель{' '}
            {settings.bodyGoals.targetSteps.toLocaleString('ru-RU')}
          </div>
        </div>
      </div>

      {/* Goal Mode Pills */}
      <div className="flex items-center justify-between rounded-2xl border border-white/10 bg-[#13131c] px-3.5 py-2.5">
        <span className="text-xs text-zinc-400">Режим цели:</span>
        <div className="flex gap-1 text-xs">
          {(
            [
              ['bulk', 'Набор (+200)'],
              ['maintain', 'Поддержание'],
              ['cut', 'Сушка (−350)'],
            ] as const
          ).map(([mode, label]) => (
            <button
              key={mode}
              onClick={() => handleGoalModeChange(mode)}
              className={`rounded-lg px-2.5 py-1 font-medium ${
                settings.bodyGoals.goalMode === mode
                  ? 'bg-indigo-500 text-white'
                  : 'bg-white/5 text-zinc-400'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Weight Trend Chart */}
      <div className="rounded-2xl border border-white/10 bg-[#13131c] p-4">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-white">Динамика веса и тренд</h3>
            <span className="text-[10px] text-zinc-400">Точки — утро, линия — 7-дневное скользящее</span>
          </div>
          <div className="flex rounded-lg bg-black/30 p-0.5 text-[11px]">
            {([14, 30, 90] as const).map((d) => (
              <button
                key={d}
                onClick={() => setRangeDays(d)}
                className={`rounded-md px-2 py-1 ${
                  rangeDays === d ? 'bg-indigo-500 text-white' : 'text-zinc-400'
                }`}
              >
                {d}д
              </button>
            ))}
          </div>
        </div>
        <LineTrendChart
          points={visibleSeries.map((p) => ({
            label: p.date.slice(5),
            raw: p.weightKg,
            trend: p.trendKg,
          }))}
          unit="кг"
          accentColor="#818cf8"
        />
      </div>

      {/* Daily Calories & Steps Bars */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="rounded-2xl border border-white/10 bg-[#13131c] p-4">
          <div className="mb-1 flex items-center justify-between text-xs">
            <span className="font-semibold text-white">Калории (последние 14д)</span>
            <span className="text-zinc-400">Цель {settings.bodyGoals.targetCalories}</span>
          </div>
          <DailyBarsChart
            items={series.slice(-14).map((p) => ({ label: p.date.slice(8), value: p.calories }))}
            target={settings.bodyGoals.targetCalories}
            color="#fbbf24"
            unit="ккал"
          />
        </div>
        <div className="rounded-2xl border border-white/10 bg-[#13131c] p-4">
          <div className="mb-1 flex items-center justify-between text-xs">
            <span className="font-semibold text-white">Активность / шаги (14д)</span>
            <span className="text-zinc-400">
              Цель {settings.bodyGoals.targetSteps.toLocaleString('ru-RU')}
            </span>
          </div>
          <DailyBarsChart
            items={series.slice(-14).map((p) => ({ label: p.date.slice(8), value: p.steps }))}
            target={settings.bodyGoals.targetSteps}
            color="#34d399"
            unit="шагов"
          />
        </div>
      </div>

      {/* History Log */}
      <div className="rounded-2xl border border-white/10 bg-[#13131c] p-4">
        <h3 className="mb-2.5 text-sm font-semibold text-white">Журнал замеров</h3>
        {sortedRecent.length === 0 ? (
          <div className="py-6 text-center text-xs text-zinc-500">
            Пока нет записей. Внеси сегодняшний вес, калории из FatSecret и шаги выше.
          </div>
        ) : (
          <div className="divide-y divide-white/5">
            {sortedRecent.map((e) => (
              <div key={e.date} className="flex items-center justify-between py-2.5 text-xs">
                <button
                  onClick={() => loadDateToForm(e.date)}
                  className="flex flex-1 items-center gap-3 text-left"
                >
                  <span className="w-20 font-medium tabular-nums text-zinc-400">{e.date}</span>
                  <span className="font-semibold tabular-nums text-white">
                    {e.weightKg !== null ? `${e.weightKg} кг` : '—'}
                  </span>
                  <span className="tabular-nums text-amber-300">
                    {e.calories !== null ? `${e.calories} ккал` : '—'}
                  </span>
                  <span className="tabular-nums text-emerald-300">
                    {e.steps !== null ? `${e.steps.toLocaleString('ru-RU')} ш` : '—'}
                  </span>
                </button>
                <button
                  onClick={() => handleDelete(e.date)}
                  className="rounded-lg p-1 text-zinc-600 hover:text-rose-400"
                  aria-label="Удалить запись"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
