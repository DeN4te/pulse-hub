import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Flame,
  Footprints,
  Minus,
  Moon,
  Plus,
  Ruler,
  Scale,
  Star,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import { AppSettings, BodyEntry, BodyGoalMode } from '../types';
import { todayIso } from '../lib/db';
import { computeAdaptiveTdee, computeRollingSeries } from '../lib/tdee';
import { hapticSuccess, hapticTap } from '../lib/haptics';
import { DailyBarsChart, LineTrendChart, ProgressRing } from './charts/SvgCharts';

interface Props {
  entries: Record<string, BodyEntry>;
  settings: AppSettings;
  onChangeEntries: (next: Record<string, BodyEntry>) => void;
  onChangeSettings: (next: AppSettings) => void;
}

function getIsoWeekKey(dateStr: string): string {
  const d = new Date(dateStr + 'T00:00:00');
  const day = d.getDay() || 7;
  d.setDate(d.getDate() + 4 - day);
  const yearStart = new Date(d.getFullYear(), 0, 1);
  const weekNo = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${d.getFullYear()}-W${String(weekNo).padStart(2, '0')}`;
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
  const [waistInput, setWaistInput] = useState(() =>
    existing?.waistCm != null ? String(existing.waistCm) : ''
  );
  const [sleepInput, setSleepInput] = useState(() =>
    existing?.sleepHours != null ? String(existing.sleepHours) : ''
  );
  const [energyInput, setEnergyInput] = useState<number>(existing?.energy ?? 0);
  const [noteInput, setNoteInput] = useState(() => existing?.note || '');
  const [showExtras, setShowExtras] = useState(false);

  const [rangeDays, setRangeDays] = useState<14 | 30 | 90>(30);
  const [savedToast, setSavedToast] = useState(false);

  const series = useMemo(() => computeRollingSeries(entries), [entries]);
  const summary = useMemo(
    () => computeAdaptiveTdee(entries, settings.bodyGoals.goalMode),
    [entries, settings.bodyGoals.goalMode]
  );

  const visibleSeries = useMemo(() => series.slice(-rangeDays), [series, rangeDays]);
  const sortedRecent = useMemo(
    () => Object.values(entries).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 30),
    [entries]
  );

  // Weekly aggregates table
  const weeklySummary = useMemo(() => {
    const groups = new Map<
      string,
      { week: string; weights: number[]; kcals: number[]; steps: number[] }
    >();
    const allSorted = Object.values(entries).sort((a, b) => a.date.localeCompare(b.date));
    for (const e of allSorted) {
      const wk = getIsoWeekKey(e.date);
      if (!groups.has(wk)) groups.set(wk, { week: wk, weights: [], kcals: [], steps: [] });
      const g = groups.get(wk)!;
      if (e.weightKg && e.weightKg > 0) g.weights.push(e.weightKg);
      if (e.calories && e.calories > 0) g.kcals.push(e.calories);
      if (e.steps !== null && e.steps >= 0) g.steps.push(e.steps);
    }
    const arr = Array.from(groups.values()).map((g) => ({
      week: g.week,
      avgWeight: g.weights.length
        ? Math.round((g.weights.reduce((s, v) => s + v, 0) / g.weights.length) * 100) / 100
        : null,
      avgKcal: g.kcals.length
        ? Math.round(g.kcals.reduce((s, v) => s + v, 0) / g.kcals.length)
        : null,
      avgSteps: g.steps.length
        ? Math.round(g.steps.reduce((s, v) => s + v, 0) / g.steps.length)
        : null,
    }));
    // Compute week-to-week weight delta, return newest first
    return arr
      .map((item, idx) => {
        const prev = idx > 0 ? arr[idx - 1].avgWeight : null;
        const delta =
          item.avgWeight !== null && prev !== null
            ? Math.round((item.avgWeight - prev) * 100) / 100
            : null;
        return { ...item, delta };
      })
      .reverse()
      .slice(0, 8);
  }, [entries]);

  // High-activity vs low-activity average calories insight
  const stepInsight = useMemo(() => {
    const all = Object.values(entries).filter((e) => e.steps !== null && e.calories && e.calories > 0);
    if (all.length < 4) return null;
    const high = all.filter((e) => (e.steps || 0) >= settings.bodyGoals.targetSteps);
    const low = all.filter((e) => (e.steps || 0) < settings.bodyGoals.targetSteps);
    if (!high.length || !low.length) return null;
    const avgH = Math.round(high.reduce((s, e) => s + (e.calories || 0), 0) / high.length);
    const avgL = Math.round(low.reduce((s, e) => s + (e.calories || 0), 0) / low.length);
    return { avgH, avgL, countH: high.length, countL: low.length };
  }, [entries, settings.bodyGoals.targetSteps]);

  // ETA to target weight
  const etaInfo = useMemo(() => {
    if (
      summary.latestTrendWeight === null ||
      summary.weeklyDeltaKg === null ||
      Math.abs(summary.weeklyDeltaKg) < 0.03
    ) {
      return null;
    }
    const diff = settings.bodyGoals.targetWeightKg - summary.latestTrendWeight;
    if (Math.abs(diff) < 0.2) return 'Цель достигнута!';
    if (diff * summary.weeklyDeltaKg <= 0) return null; // moving away from target
    const weeks = Math.round((diff / summary.weeklyDeltaKg) * 10) / 10;
    if (weeks > 104) return null;
    return `~${weeks} нед. до ${settings.bodyGoals.targetWeightKg} кг`;
  }, [summary.latestTrendWeight, summary.weeklyDeltaKg, settings.bodyGoals.targetWeightKg]);

  function loadDateToForm(targetDate: string) {
    setDate(targetDate);
    const e = entries[targetDate];
    setWeightInput(e?.weightKg != null ? String(e.weightKg) : '');
    setKcalInput(e?.calories != null ? String(e.calories) : '');
    setStepsInput(e?.steps != null ? String(e.steps) : '');
    setWaistInput(e?.waistCm != null ? String(e.waistCm) : '');
    setSleepInput(e?.sleepHours != null ? String(e.sleepHours) : '');
    setEnergyInput(e?.energy ?? 0);
    setNoteInput(e?.note || '');
  }

  function stepWeight(delta: number) {
    hapticTap();
    const cur = parseFloat(weightInput.replace(',', '.')) || summary.latestWeight || 62;
    setWeightInput((Math.round((cur + delta) * 10) / 10).toFixed(1));
  }

  function stepSteps(delta: number) {
    hapticTap();
    const cur = parseInt(stepsInput, 10) || 0;
    setStepsInput(String(Math.max(0, cur + delta)));
  }

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    const w = weightInput.trim() ? parseFloat(weightInput.replace(',', '.')) : null;
    const c = kcalInput.trim() ? parseInt(kcalInput.trim(), 10) : null;
    const s = stepsInput.trim() ? parseInt(stepsInput.trim(), 10) : null;
    const waist = waistInput.trim() ? parseFloat(waistInput.replace(',', '.')) : null;
    const sleep = sleepInput.trim() ? parseFloat(sleepInput.replace(',', '.')) : null;

    if (w === null && c === null && s === null && waist === null && sleep === null) return;

    const next = {
      ...entries,
      [date]: {
        date,
        weightKg: w !== null && !isNaN(w) ? Math.round(w * 100) / 100 : null,
        calories: c !== null && !isNaN(c) ? c : null,
        steps: s !== null && !isNaN(s) ? s : null,
        waistCm: waist !== null && !isNaN(waist) ? Math.round(waist * 10) / 10 : null,
        sleepHours: sleep !== null && !isNaN(sleep) ? Math.round(sleep * 10) / 10 : null,
        energy: energyInput > 0 ? energyInput : null,
        note: noteInput.trim() || undefined,
      },
    };
    onChangeEntries(next);
    hapticSuccess();
    setSavedToast(true);
    setTimeout(() => setSavedToast(false), 1800);
  }

  function handleDelete(d: string) {
    const next = { ...entries };
    delete next[d];
    onChangeEntries(next);
  }

  function handleGoalModeChange(goalMode: BodyGoalMode) {
    hapticTap();
    onChangeSettings({
      ...settings,
      bodyGoals: { ...settings.bodyGoals, goalMode },
    });
  }

  const todayEntry = entries[todayIso()];
  const confidenceLabel =
    summary.pairedDays >= 14 ? 'Точный' : summary.pairedDays >= 7 ? 'Базовый' : `${summary.pairedDays}/7 дн.`;

  return (
    <div className="animate-fade-up space-y-4 pb-28">
      {/* Daily Rings Hero */}
      <div className="hero-card flex items-center justify-between gap-3 rounded-3xl p-4">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
            Сегодняшний баланс
          </div>
          <div className="mt-1 text-2xl font-extrabold tabular-nums text-white">
            {summary.latestTrendWeight !== null
              ? `${summary.latestTrendWeight.toFixed(1)} кг`
              : summary.latestWeight !== null
                ? `${summary.latestWeight} кг`
                : 'Нет замеров'}
          </div>
          <div className="mt-0.5 text-[11px] text-zinc-400">
            {etaInfo || `Цель: ${settings.bodyGoals.targetWeightKg} кг`}
          </div>
        </div>

        <div className="flex items-center gap-3">
          <ProgressRing
            value={todayEntry?.calories ?? 0}
            max={settings.bodyGoals.targetCalories}
            size={66}
            stroke={6}
            color="#fbbf24"
            label={todayEntry?.calories ? String(todayEntry.calories) : '0'}
            sublabel="ккал"
          />
          <ProgressRing
            value={todayEntry?.steps ?? 0}
            max={settings.bodyGoals.targetSteps}
            size={66}
            stroke={6}
            color="#34d399"
            label={
              todayEntry?.steps
                ? todayEntry.steps >= 1000
                  ? `${(todayEntry.steps / 1000).toFixed(1)}к`
                  : String(todayEntry.steps)
                : '0'
            }
            sublabel="шагов"
          />
        </div>
      </div>

      {/* Daily Check-In Card */}
      <form onSubmit={handleSave} className="glass-card rounded-3xl p-4">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-bold text-white">Чек-ин за день</h2>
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
              className="w-full rounded-xl border border-white/10 bg-black/40 px-2 py-2 text-center text-base font-bold tabular-nums text-white focus:border-indigo-500 focus:outline-none"
            />
            <div className="mt-1 grid grid-cols-2 gap-1">
              <button
                type="button"
                onClick={() => stepWeight(-0.1)}
                className="flex items-center justify-center rounded-lg bg-white/5 py-1 text-[10px] text-zinc-300"
              >
                <Minus className="h-2.5 w-2.5" /> 0.1
              </button>
              <button
                type="button"
                onClick={() => stepWeight(0.1)}
                className="flex items-center justify-center rounded-lg bg-white/5 py-1 text-[10px] text-zinc-300"
              >
                <Plus className="h-2.5 w-2.5" /> 0.1
              </button>
            </div>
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
              className="w-full rounded-xl border border-white/10 bg-black/40 px-2 py-2 text-center text-base font-bold tabular-nums text-white focus:border-indigo-500 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => {
                hapticTap();
                setKcalInput(String(settings.bodyGoals.targetCalories));
              }}
              className="mt-1 w-full rounded-lg bg-white/5 py-1 text-[10px] text-zinc-400"
            >
              Цель ({settings.bodyGoals.targetCalories})
            </button>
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
              className="w-full rounded-xl border border-white/10 bg-black/40 px-2 py-2 text-center text-base font-bold tabular-nums text-white focus:border-indigo-500 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => stepSteps(1000)}
              className="mt-1 w-full rounded-lg bg-white/5 py-1 text-[10px] text-emerald-300"
            >
              +1 000
            </button>
          </div>
        </div>

        {/* Collapsible Extras */}
        <button
          type="button"
          onClick={() => setShowExtras((v) => !v)}
          className="mt-2.5 flex items-center gap-1 text-[11px] text-zinc-400"
        >
          {showExtras ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          Талия, сон, самочувствие
        </button>

        {showExtras && (
          <div className="mt-2 grid grid-cols-3 gap-2 rounded-2xl border border-white/10 bg-black/25 p-2.5">
            <div>
              <label className="mb-1 flex items-center gap-1 text-[10px] text-zinc-400">
                <Ruler className="h-3 w-3" /> Талия (см)
              </label>
              <input
                type="number"
                inputMode="decimal"
                step="0.5"
                value={waistInput}
                onChange={(e) => setWaistInput(e.target.value)}
                placeholder="66"
                className="w-full rounded-lg border border-white/10 bg-black/40 py-1.5 text-center text-xs font-bold tabular-nums text-white"
              />
            </div>
            <div>
              <label className="mb-1 flex items-center gap-1 text-[10px] text-zinc-400">
                <Moon className="h-3 w-3" /> Сон (ч)
              </label>
              <input
                type="number"
                inputMode="decimal"
                step="0.5"
                value={sleepInput}
                onChange={(e) => setSleepInput(e.target.value)}
                placeholder="7.5"
                className="w-full rounded-lg border border-white/10 bg-black/40 py-1.5 text-center text-xs font-bold tabular-nums text-white"
              />
            </div>
            <div>
              <label className="mb-1 flex items-center gap-1 text-[10px] text-zinc-400">
                <Star className="h-3 w-3 text-amber-400" /> Энергия
              </label>
              <div className="flex justify-between gap-0.5 pt-1">
                {[1, 2, 3, 4, 5].map((lv) => (
                  <button
                    key={lv}
                    type="button"
                    onClick={() => setEnergyInput(energyInput === lv ? 0 : lv)}
                    className={`h-6 flex-1 rounded text-[11px] font-bold ${
                      energyInput >= lv ? 'bg-amber-400 text-black' : 'bg-white/10 text-zinc-400'
                    }`}
                  >
                    {lv}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        <div className="mt-3 flex gap-2">
          <input
            type="text"
            value={noteInput}
            onChange={(e) => setNoteInput(e.target.value)}
            placeholder="Заметка (читмил, соль, недосып)..."
            className="flex-1 rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:outline-none"
          />
          <button
            type="submit"
            className="rounded-xl bg-indigo-500 px-4 py-2 text-xs font-semibold text-white shadow-md shadow-indigo-500/25 active:scale-95"
          >
            {savedToast ? 'Готово ✓' : 'Сохранить'}
          </button>
        </div>
      </form>

      {/* Metrics & Adaptive TDEE */}
      <div className="grid grid-cols-2 gap-2.5">
        <div className="glass-card rounded-2xl p-3.5">
          <div className="text-[11px] text-zinc-400">Тренд веса (7д)</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-xl font-bold tabular-nums text-white">
              {summary.latestTrendWeight !== null ? `${summary.latestTrendWeight.toFixed(1)} кг` : '—'}
            </span>
            {summary.weeklyDeltaKg !== null && (
              <span
                className={`text-xs font-semibold tabular-nums ${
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
            Утро: {summary.latestWeight !== null ? `${summary.latestWeight} кг` : '—'}
          </div>
        </div>

        <div className="glass-card rounded-2xl p-3.5">
          <div className="flex items-center justify-between text-[11px] text-zinc-400">
            <span>Реальный TDEE</span>
            <span className="rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-semibold text-emerald-300">
              {confidenceLabel}
            </span>
          </div>
          {summary.estimatedTdee !== null ? (
            <>
              <div className="mt-1 text-xl font-bold tabular-nums text-emerald-400">
                {summary.estimatedTdee.toLocaleString('ru-RU')} ккал
              </div>
              <div className="mt-1 flex items-center gap-1 text-[10px] text-zinc-400">
                <TrendingUp className="h-3 w-3 text-emerald-400" />
                План:{' '}
                <b className="text-white">{summary.recommendedCalories?.toLocaleString('ru-RU')} ккал</b>
              </div>
            </>
          ) : (
            <>
              <div className="mt-1 text-sm font-semibold text-zinc-300">
                Сбор ({Math.min(7, summary.pairedDays)}/7 дней)
              </div>
              <div className="mt-1 text-[10px] text-zinc-500">
                Вноси вес + ккал для расчёта
              </div>
            </>
          )}
        </div>

        <div className="glass-card rounded-2xl p-3.5">
          <div className="text-[11px] text-zinc-400">Средние калории (7д)</div>
          <div className="mt-1 text-lg font-bold tabular-nums text-amber-400">
            {summary.avgCalories7d !== null ? `${summary.avgCalories7d} ккал` : '—'}
          </div>
          <div className="text-[10px] text-zinc-500">
            За 14д: {summary.avgCalories14d !== null ? `${summary.avgCalories14d}` : '—'}
          </div>
        </div>

        <div className="glass-card rounded-2xl p-3.5">
          <div className="text-[11px] text-zinc-400">Средние шаги (7д)</div>
          <div className="mt-1 text-lg font-bold tabular-nums text-sky-400">
            {summary.avgSteps7d !== null ? summary.avgSteps7d.toLocaleString('ru-RU') : '—'}
          </div>
          <div className="text-[10px] text-zinc-500">
            За 14д: {summary.avgSteps14d !== null ? summary.avgSteps14d.toLocaleString('ru-RU') : '—'}
          </div>
        </div>
      </div>

      {/* Step vs Calorie Insight */}
      {stepInsight && (
        <div className="glass-card flex items-center justify-between rounded-2xl px-3.5 py-2.5 text-[11px] text-zinc-300">
          <span>В дни ≥{(settings.bodyGoals.targetSteps / 1000).toFixed(0)}к шагов ({stepInsight.countH}д):</span>
          <span className="font-semibold tabular-nums text-emerald-300">
            ср. {stepInsight.avgH} ккал vs {stepInsight.avgL} ккал
          </span>
        </div>
      )}

      {/* Goal Mode Pills */}
      <div className="glass-card flex items-center justify-between rounded-2xl px-3.5 py-2.5">
        <span className="text-xs text-zinc-400">Режим цели:</span>
        <div className="flex gap-1 text-xs">
          {(
            [
              ['bulk', 'Набор (+200)'],
              ['maintain', 'Баланс'],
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
      <div className="glass-card rounded-3xl p-4">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-white">Динамика веса и тренд</h3>
            <span className="text-[10px] text-zinc-400">Тапни по точке, чтобы увидеть цифры</span>
          </div>
          <div className="flex rounded-lg bg-black/35 p-0.5 text-[11px]">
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
          targetValue={settings.bodyGoals.targetWeightKg}
        />
      </div>

      {/* Daily Calories & Steps Bars */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="glass-card rounded-3xl p-4">
          <div className="mb-1 flex items-center justify-between text-xs">
            <span className="font-semibold text-white">Калории (14д)</span>
            <span className="text-zinc-400">Цель {settings.bodyGoals.targetCalories}</span>
          </div>
          <DailyBarsChart
            items={series.slice(-14).map((p) => ({ label: p.date.slice(8), value: p.calories }))}
            target={settings.bodyGoals.targetCalories}
            color="#fbbf24"
            unit="ккал"
          />
        </div>
        <div className="glass-card rounded-3xl p-4">
          <div className="mb-1 flex items-center justify-between text-xs">
            <span className="font-semibold text-white">Шаги (14д)</span>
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

      {/* Weekly Summary Table */}
      {weeklySummary.length > 0 && (
        <div className="glass-card rounded-3xl p-4">
          <h3 className="mb-2.5 text-sm font-bold text-white">Сводка по неделям</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs tabular-nums">
              <thead>
                <tr className="border-b border-white/10 text-[10px] text-zinc-500">
                  <th className="py-1.5">Неделя</th>
                  <th className="py-1.5 text-right">Ср. вес</th>
                  <th className="py-1.5 text-right">Δ</th>
                  <th className="py-1.5 text-right">Ккал</th>
                  <th className="py-1.5 text-right">Шаги</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {weeklySummary.map((w) => (
                  <tr key={w.week}>
                    <td className="py-2 font-medium text-zinc-300">{w.week}</td>
                    <td className="py-2 text-right font-semibold text-white">
                      {w.avgWeight !== null ? `${w.avgWeight.toFixed(1)}` : '—'}
                    </td>
                    <td
                      className={`py-2 text-right font-medium ${
                        w.delta === null
                          ? 'text-zinc-500'
                          : w.delta > 0
                            ? 'text-emerald-400'
                            : 'text-sky-400'
                      }`}
                    >
                      {w.delta !== null ? `${w.delta > 0 ? '+' : ''}${w.delta.toFixed(2)}` : '—'}
                    </td>
                    <td className="py-2 text-right text-amber-300">{w.avgKcal ?? '—'}</td>
                    <td className="py-2 text-right text-emerald-300">
                      {w.avgSteps !== null ? w.avgSteps.toLocaleString('ru-RU') : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* History Log */}
      <div className="glass-card rounded-3xl p-4">
        <h3 className="mb-2.5 text-sm font-bold text-white">Журнал замеров</h3>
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
                  className="flex flex-1 flex-wrap items-center gap-x-3 gap-y-0.5 text-left"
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
                  {e.waistCm && <span className="text-[10px] text-zinc-400">талия {e.waistCm}</span>}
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
