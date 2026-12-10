import React, { useMemo } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Dumbbell,
  Eye,
  EyeOff,
  Flame,
  Plus,
  Scale,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import {
  AppSettings,
  BodyEntry,
  FinanceState,
  ProgramWeek,
  ProgramsDatabase,
  TransactionType,
  WorkoutLog,
} from '../types';
import { formatMoney, todayIso } from '../lib/db';
import { computeAdaptiveTdee } from '../lib/tdee';
import { hapticTap } from '../lib/haptics';
import { ProgressRing } from './charts/SvgCharts';

interface Props {
  finance: FinanceState;
  programDb: ProgramsDatabase | null;
  customWeeks: ProgramWeek[];
  workoutLogs: Record<string, WorkoutLog>;
  bodyEntries: Record<string, BodyEntry>;
  settings: AppSettings;
  onChangeSettings: (next: AppSettings) => void;
  onNavigateTab: (tab: 'finance' | 'workout' | 'body') => void;
  onQuickFinance: (type: TransactionType) => void;
}

function getGreeting(): string {
  const h = new Date().getHours();
  if (h < 6) return 'Доброй ночи';
  if (h < 12) return 'Доброе утро';
  if (h < 18) return 'Добрый день';
  return 'Добрый вечер';
}

function formatRussianDate(): string {
  return new Date().toLocaleDateString('ru-RU', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
}

export const DashboardTab: React.FC<Props> = ({
  finance,
  programDb,
  customWeeks,
  workoutLogs,
  bodyEntries,
  settings,
  onChangeSettings,
  onNavigateTab,
  onQuickFinance,
}) => {
  const today = todayIso();
  const currentYm = today.slice(0, 7);
  const hide = !!settings.hideBalances;
  const incomeGoal = settings.monthlyIncomeGoal ?? 100000;

  // Finance summary
  const netWorthRub = useMemo(() => {
    return finance.accounts.reduce(
      (s, a) => s + a.balance * (settings.ratesToRub[a.currency] ?? 1),
      0
    );
  }, [finance.accounts, settings.ratesToRub]);

  const { monthIncome, monthExpense, todayExpense, overspentCount } = useMemo(() => {
    let inc = 0;
    let exp = 0;
    let tod = 0;
    const byCat = new Map<string, number>();

    for (const t of finance.transactions) {
      if (t.date === today && t.type === 'expense') tod += t.amountRub;
      if (t.date.slice(0, 7) !== currentYm) continue;
      if (t.type === 'income') inc += t.amountRub;
      if (t.type === 'expense') {
        exp += t.amountRub;
        if (t.categoryId) byCat.set(t.categoryId, (byCat.get(t.categoryId) || 0) + t.amountRub);
      }
    }

    let over = 0;
    for (const cat of finance.categories) {
      if (cat.monthlyBudget && (byCat.get(cat.id) || 0) > cat.monthlyBudget) {
        over += 1;
      }
    }
    return { monthIncome: inc, monthExpense: exp, todayExpense: tod, overspentCount: over };
  }, [finance.transactions, finance.categories, today, currentYm]);

  const incomePct = incomeGoal > 0 ? Math.min(100, Math.round((monthIncome / incomeGoal) * 100)) : 0;

  // Workout summary
  const allWeeks = useMemo(() => {
    const map = new Map<string, ProgramWeek>();
    for (const w of programDb?.weeks || []) map.set(w.id, w);
    for (const cw of customWeeks) map.set(cw.id, cw);
    return Array.from(map.values()).sort(
      (a, b) => a.macrocycle - b.macrocycle || a.part - b.part || a.week - b.week
    );
  }, [programDb, customWeeks]);

  const activeWeek =
    allWeeks.find((w) => w.id === settings.activeWeekId) ||
    allWeeks.find((w) => !w.isArchived) ||
    allWeeks[0] ||
    null;
  const activeDay =
    activeWeek?.days.find((d) => d.dayNumber === settings.activeDayNumber) ||
    activeWeek?.days[0] ||
    null;

  const { daysSinceLast, workoutsThisMonth } = useMemo(() => {
    const completed = Object.values(workoutLogs).filter((l) => l.completed);
    const monthCnt = completed.filter((l) => l.date.slice(0, 7) === currentYm).length;
    if (completed.length === 0) return { daysSinceLast: null as number | null, workoutsThisMonth: monthCnt };
    const latest = [...completed].sort((a, b) => b.date.localeCompare(a.date))[0];
    const diff = Math.round(
      (new Date(today + 'T00:00:00').getTime() - new Date(latest.date + 'T00:00:00').getTime()) /
        86400000
    );
    return { daysSinceLast: Math.max(0, diff), workoutsThisMonth: monthCnt };
  }, [workoutLogs, currentYm, today]);

  // Body summary
  const todayBody = bodyEntries[today];
  const bodySummary = useMemo(
    () => computeAdaptiveTdee(bodyEntries, settings.bodyGoals.goalMode),
    [bodyEntries, settings.bodyGoals.goalMode]
  );

  const mask = (v: string) => (hide ? '•••• ₽' : v);

  return (
    <div className="animate-fade-up space-y-4 pb-28">
      {/* Greeting Header */}
      <div className="flex items-center justify-between px-1">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-white">{getGreeting()}, Борис</h1>
          <p className="text-xs capitalize text-zinc-400">{formatRussianDate()}</p>
        </div>
        <button
          onClick={() => {
            hapticTap();
            onChangeSettings({ ...settings, hideBalances: !hide });
          }}
          className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-zinc-300 active:scale-95"
          aria-label="Скрыть суммы"
        >
          {hide ? <EyeOff className="h-4 w-4 text-indigo-300" /> : <Eye className="h-4 w-4" />}
        </button>
      </div>

      {/* 1. Finance Hero Snapshot */}
      <div className="hero-card rounded-3xl p-4">
        <div className="flex items-center justify-between">
          <button
            onClick={() => onNavigateTab('finance')}
            className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-indigo-300"
          >
            <Wallet className="h-3.5 w-3.5" /> Финансы
          </button>
          <span className="text-[11px] text-zinc-400">
            Сегодня: <b className="tabular-nums text-zinc-200">{mask(formatMoney(todayExpense))}</b>
          </span>
        </div>

        <div className="mt-1.5 flex items-baseline justify-between gap-2">
          <div className="text-3xl font-extrabold tracking-tight tabular-nums text-white">
            {mask(formatMoney(netWorthRub))}
          </div>
          {overspentCount > 0 && (
            <button
              onClick={() => onNavigateTab('finance')}
              className="flex items-center gap-1 rounded-full border border-rose-400/30 bg-rose-500/15 px-2.5 py-0.5 text-[10px] font-semibold text-rose-300"
            >
              <AlertCircle className="h-3 w-3" /> Дыры: {overspentCount}
            </button>
          )}
        </div>

        {/* Income Goal Progress */}
        <div className="mt-3 rounded-2xl border border-white/10 bg-black/25 p-2.5">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-zinc-400">Доход за месяц vs цель</span>
            <span className="font-semibold tabular-nums text-emerald-300">
              {mask(formatMoney(monthIncome))} / {mask(formatMoney(incomeGoal))} ({incomePct}%)
            </span>
          </div>
          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-emerald-400 transition-all"
              style={{ width: `${incomePct}%` }}
            />
          </div>
          <div className="mt-1.5 flex justify-between text-[10px] text-zinc-400">
            <span>Траты за месяц: {mask(formatMoney(monthExpense))}</span>
            <span className={monthIncome - monthExpense >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
              Баланс: {mask(formatMoney(monthIncome - monthExpense))}
            </span>
          </div>
        </div>

        {/* Quick Actions */}
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button
            onClick={() => {
              hapticTap();
              onQuickFinance('expense');
            }}
            className="flex items-center justify-center gap-1.5 rounded-2xl border border-rose-400/25 bg-rose-500/15 py-2.5 text-xs font-semibold text-rose-200 active:scale-[0.98]"
          >
            <Plus className="h-3.5 w-3.5 rotate-45" /> Расход
          </button>
          <button
            onClick={() => {
              hapticTap();
              onQuickFinance('income');
            }}
            className="flex items-center justify-center gap-1.5 rounded-2xl border border-emerald-400/25 bg-emerald-500/15 py-2.5 text-xs font-semibold text-emerald-200 active:scale-[0.98]"
          >
            <Plus className="h-3.5 w-3.5" /> Доход
          </button>
        </div>
      </div>

      {/* 2. Workout Snapshot */}
      <div className="glass-card rounded-3xl p-4">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-indigo-300">
            <Dumbbell className="h-3.5 w-3.5" /> Братство Протрузии
          </span>
          <span className="rounded-full bg-white/5 px-2.5 py-0.5 text-[10px] text-zinc-400">
            За месяц: <b className="text-zinc-200">{workoutsThisMonth}</b> трен.
          </span>
        </div>

        {activeWeek && activeDay ? (
          <>
            <div className="mt-2 flex items-center justify-between gap-2">
              <div>
                <div className="text-sm font-bold text-white">
                  {activeWeek.shortTitle} · День {activeDay.dayNumber}
                </div>
                <div className="mt-0.5 text-[11px] text-zinc-400">
                  {daysSinceLast === null
                    ? 'Готов к первой записи тренировки'
                    : daysSinceLast === 0
                      ? 'Тренировался сегодня — не забудь восстановление'
                      : daysSinceLast === 1
                        ? 'Вчера была тренировка (по программе лучше 1 день отдыха)'
                        : `Отдыхал ${daysSinceLast} дн. — можно идти в зал`}
                </div>
              </div>
              <button
                onClick={() => {
                  hapticTap();
                  onNavigateTab('workout');
                }}
                className="flex shrink-0 items-center gap-1 rounded-xl bg-indigo-500 px-3 py-2 text-xs font-semibold text-white shadow-lg shadow-indigo-500/25 active:scale-95"
              >
                В зал <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="mt-3 space-y-1 rounded-2xl border border-white/5 bg-black/25 p-2.5 text-xs text-zinc-300">
              {activeDay.main.map((ex) => (
                <div key={ex.id} className="flex items-center justify-between gap-2">
                  <span className="truncate">{ex.name}</span>
                  <span className="shrink-0 font-semibold tabular-nums text-indigo-300">
                    {ex.sets}×{ex.reps}
                  </span>
                </div>
              ))}
            </div>
          </>
        ) : (
          <div className="mt-2 flex items-center justify-between gap-2">
            <p className="text-xs text-zinc-400">Загрузи programs.json во вкладке «Зал»</p>
            <button
              onClick={() => onNavigateTab('workout')}
              className="rounded-xl bg-indigo-500 px-3 py-2 text-xs font-semibold text-white"
            >
              Открыть
            </button>
          </div>
        )}
      </div>

      {/* 3. Body & TDEE Snapshot */}
      <div className="glass-card rounded-3xl p-4">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-300">
            <Scale className="h-3.5 w-3.5" /> Вес и форма
          </span>
          <button
            onClick={() => {
              hapticTap();
              onNavigateTab('body');
            }}
            className="text-[11px] font-semibold text-indigo-300"
          >
            {todayBody ? 'Обновить чек-ин →' : 'Внести замер →'}
          </button>
        </div>

        <div className="mt-3 flex items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="text-xs text-zinc-400">Тренд веса (7д)</div>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-extrabold tabular-nums text-white">
                {bodySummary.latestTrendWeight !== null
                  ? `${bodySummary.latestTrendWeight.toFixed(1)} кг`
                  : bodySummary.latestWeight !== null
                    ? `${bodySummary.latestWeight} кг`
                    : '—'}
              </span>
              {bodySummary.weeklyDeltaKg !== null && (
                <span className="text-xs font-semibold tabular-nums text-emerald-400">
                  {bodySummary.weeklyDeltaKg > 0 ? '+' : ''}
                  {bodySummary.weeklyDeltaKg.toFixed(2)}/нед
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5 text-[11px] text-zinc-400">
              <TrendingUp className="h-3 w-3 text-emerald-400" />
              {bodySummary.estimatedTdee
                ? `TDEE ~${bodySummary.estimatedTdee} ккал`
                : `Данные TDEE: ${Math.min(7, bodySummary.pairedDays)}/7 дней`}
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <div className="flex flex-col items-center gap-1">
              <ProgressRing
                value={todayBody?.calories ?? 0}
                max={settings.bodyGoals.targetCalories}
                size={64}
                stroke={6}
                color="#fbbf24"
                label={todayBody?.calories ? String(todayBody.calories) : '0'}
                sublabel="ккал"
              />
              <span className="flex items-center gap-0.5 text-[9px] text-zinc-500">
                <Flame className="h-2.5 w-2.5 text-amber-400" />
                {settings.bodyGoals.targetCalories}
              </span>
            </div>
            <div className="flex flex-col items-center gap-1">
              <ProgressRing
                value={todayBody?.steps ?? 0}
                max={settings.bodyGoals.targetSteps}
                size={64}
                stroke={6}
                color="#34d399"
                label={
                  todayBody?.steps
                    ? todayBody.steps >= 1000
                      ? `${(todayBody.steps / 1000).toFixed(1)}к`
                      : String(todayBody.steps)
                    : '0'
                }
                sublabel="шагов"
              />
              <span className="text-[9px] text-zinc-500">
                {(settings.bodyGoals.targetSteps / 1000).toFixed(0)}к цель
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
