import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Archive,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Disc,
  Dumbbell,
  Flame,
  Info,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Timer,
  Trophy,
  Upload,
  X,
} from 'lucide-react';
import {
  AppSettings,
  BaseLift,
  BonusWorkout,
  LoggedSet,
  ProgramWeek,
  ProgramsDatabase,
  WorkoutLog,
} from '../types';
import { todayIso } from '../lib/db';
import {
  calcTargetWeight,
  calcWeightFromRpe,
  estimateE1RM,
  generateWarmupSets,
  getVariationEstimate,
  isMainCompetitionLift,
  parseFirstRepCount,
} from '../lib/rpe';
import { parseProgramPdfFile } from '../lib/pdfImporter';
import { hapticSuccess, hapticTap, playTimerDone } from '../lib/haptics';
import { LineTrendChart } from './charts/SvgCharts';
import { PlateCalculatorModal } from './PlateCalculatorModal';
import { RpeCalculatorModal } from './RpeCalculatorModal';
import { ModalPortal } from './ModalPortal';

interface Props {
  programDb: ProgramsDatabase | null;
  customWeeks: ProgramWeek[];
  workoutLogs: Record<string, WorkoutLog>;
  settings: AppSettings;
  onChangeLogs: (next: Record<string, WorkoutLog>) => void;
  onChangeCustomWeeks: (next: ProgramWeek[]) => void;
  onImportProgramDb: (db: ProgramsDatabase) => void;
  onChangeSettings: (next: AppSettings) => void;
}

type SubView = 'gym' | 'library' | 'progress';

export const WorkoutTab: React.FC<Props> = ({
  programDb,
  customWeeks,
  workoutLogs,
  settings,
  onChangeLogs,
  onChangeCustomWeeks,
  onImportProgramDb,
  onChangeSettings,
}) => {
  const [subView, setSubView] = useState<SubView>('gym');
  const [libraryScope, setLibraryScope] = useState<'active' | 'archive'>('active');
  const [librarySearch, setLibrarySearch] = useState('');
  const [expandedMacro, setExpandedMacro] = useState<number | null>(7);
  const [showAnnotations, setShowAnnotations] = useState(true);
  const [openWarmupEx, setOpenWarmupEx] = useState<Record<string, boolean>>({});
  const [extraSetsByEx, setExtraSetsByEx] = useState<Record<string, number>>({});

  const [showRpeModal, setShowRpeModal] = useState(false);
  const [showPmModal, setShowPmModal] = useState(false);
  const [plateModalWeight, setPlateModalWeight] = useState<number | null>(null);

  const [importingPdf, setImportingPdf] = useState(false);
  const [importMsg, setImportMsg] = useState<string | null>(null);
  const [progressFilter, setProgressFilter] = useState<string>('lift:bench');

  const [activeBonus, setActiveBonus] = useState<BonusWorkout | null>(null);

  // Rest timer state
  const [timerSec, setTimerSec] = useState<number>(0);
  const [timerRunning, setTimerRunning] = useState(false);
  const [timerLabel, setTimerLabel] = useState('Отдых');
  const timerRef = useRef<number | null>(null);

  // Elapsed session stopwatch
  const [sessionSec, setSessionSec] = useState<number>(0);
  const [sessionRunning, setSessionRunning] = useState(false);
  const sessionRef = useRef<number | null>(null);

  // 1RM quick modal
  const [pmSquat, setPmSquat] = useState(String(settings.oneRepMaxes.squat));
  const [pmBench, setPmBench] = useState(String(settings.oneRepMaxes.bench));
  const [pmDeadlift, setPmDeadlift] = useState(String(settings.oneRepMaxes.deadlift));
  const [pmStep, setPmStep] = useState<2.5 | 1.25>(settings.oneRepMaxes.roundingStep);

  useEffect(() => {
    if (!timerRunning) {
      if (timerRef.current) window.clearInterval(timerRef.current);
      return;
    }
    timerRef.current = window.setInterval(() => {
      setTimerSec((prev) => {
        if (prev <= 1) {
          setTimerRunning(false);
          playTimerDone();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
    };
  }, [timerRunning]);

  useEffect(() => {
    if (!sessionRunning) {
      if (sessionRef.current) window.clearInterval(sessionRef.current);
      return;
    }
    sessionRef.current = window.setInterval(() => {
      setSessionSec((s) => s + 1);
    }, 1000);
    return () => {
      if (sessionRef.current) window.clearInterval(sessionRef.current);
    };
  }, [sessionRunning]);

  function startTimer(seconds: number, label: string) {
    setTimerLabel(label);
    setTimerSec(seconds);
    setTimerRunning(true);
    if (!sessionRunning && sessionSec === 0) setSessionRunning(true);
  }

  // Merge built-in weeks + custom uploaded weeks
  const allWeeks = useMemo(() => {
    const map = new Map<string, ProgramWeek>();
    for (const w of programDb?.weeks || []) map.set(w.id, w);
    for (const cw of customWeeks) map.set(cw.id, cw);
    return Array.from(map.values()).sort(
      (a, b) => a.macrocycle - b.macrocycle || a.part - b.part || a.week - b.week
    );
  }, [programDb, customWeeks]);

  const activeWeeks = useMemo(() => allWeeks.filter((w) => !w.isArchived), [allWeeks]);
  const archivedWeeks = useMemo(() => allWeeks.filter((w) => w.isArchived), [allWeeks]);

  const currentWeek = useMemo(() => {
    return (
      allWeeks.find((w) => w.id === settings.activeWeekId) ||
      activeWeeks[0] ||
      allWeeks[0] ||
      null
    );
  }, [allWeeks, activeWeeks, settings.activeWeekId]);

  const currentDay = useMemo(() => {
    if (!currentWeek) return null;
    return (
      currentWeek.days.find((d) => d.dayNumber === settings.activeDayNumber) ||
      currentWeek.days[0] ||
      null
    );
  }, [currentWeek, settings.activeDayNumber]);

  const logKey = activeBonus
    ? `${activeBonus.id}-${todayIso()}`
    : currentWeek && currentDay
      ? `${currentWeek.id}-d${currentDay.dayNumber}`
      : '';

  const currentLog: WorkoutLog | undefined = logKey ? workoutLogs[logKey] : undefined;

  // Historical exercise summary & best e1RM
  const lastExerciseHistory = useMemo(() => {
    const byName = new Map<string, { date: string; summary: string; bestE1rm: number | null }>();
    const sortedLogs = Object.values(workoutLogs).sort((a, b) => b.date.localeCompare(a.date));
    const idToName = new Map<string, string>();
    for (const w of allWeeks) {
      for (const d of w.days) {
        for (const m of d.main) idToName.set(m.id, m.name.toLowerCase());
        for (const h of d.hypertrophy) idToName.set(h.id, h.name.toLowerCase());
      }
    }
    for (const log of sortedLogs) {
      if (log.id === logKey) continue;
      for (const [exId, sets] of Object.entries(log.setsByExercise)) {
        const name = idToName.get(exId);
        if (!name || byName.has(name)) continue;
        const doneSets = sets.filter((s) => s.weight || s.reps);
        if (doneSets.length === 0) continue;
        const best = doneSets[doneSets.length - 1];
        let bestE1rm = 0;
        for (const s of doneSets) {
          const w = parseFloat(s.weight.replace(',', '.'));
          const r = parseInt(s.reps, 10);
          const rpe = s.rpe ? parseFloat(s.rpe.replace(',', '.')) : undefined;
          if (w > 0 && r > 0) {
            const est = estimateE1RM(w, r, rpe);
            if (est > bestE1rm) bestE1rm = est;
          }
        }
        byName.set(name, {
          date: log.date,
          summary: `${best.weight || '?'}кг×${best.reps || '?'}${best.rpe ? ` @${best.rpe}` : ''}`,
          bestE1rm: bestE1rm > 0 ? bestE1rm : null,
        });
      }
    }
    return byName;
  }, [workoutLogs, allWeeks, logKey]);

  // Live session stats (completed sets, total sets, live tonnage)
  const liveStats = useMemo(() => {
    let totalPlanned = 0;
    let totalDone = 0;
    let tonnage = 0;

    if (activeBonus) {
      for (const ex of activeBonus.hypertrophy) {
        const count = Math.max(ex.sets, currentLog?.setsByExercise?.[ex.id]?.length || 0, ex.sets + (extraSetsByEx[ex.id] || 0));
        totalPlanned += count;
      }
    } else if (currentDay) {
      for (const ex of [...currentDay.main, ...currentDay.hypertrophy]) {
        const count = Math.max(ex.sets, currentLog?.setsByExercise?.[ex.id]?.length || 0, ex.sets + (extraSetsByEx[ex.id] || 0));
        totalPlanned += count;
      }
    }

    if (currentLog) {
      for (const sets of Object.values(currentLog.setsByExercise)) {
        for (const s of sets) {
          if (s.done) {
            totalDone += 1;
            const w = parseFloat(s.weight.replace(',', '.')) || 0;
            const r = parseInt(s.reps, 10) || 0;
            if (w > 0 && r > 0) tonnage += w * r;
          }
        }
      }
    }
    return { totalPlanned, totalDone, tonnage: Math.round(tonnage) };
  }, [activeBonus, currentDay, currentLog, extraSetsByEx]);

  function getOrCreateLog(): WorkoutLog {
    if (currentLog) return currentLog;
    return {
      id: logKey,
      weekId: activeBonus ? activeBonus.id : currentWeek!.id,
      dayNumber: activeBonus ? 0 : currentDay!.dayNumber,
      date: todayIso(),
      completed: false,
      warmupDoneRounds: [],
      setsByExercise: {},
      updatedAt: new Date().toISOString(),
    };
  }

  function toggleWarmupRound(roundIdx: number) {
    if (!logKey) return;
    const log = getOrCreateLog();
    const exists = log.warmupDoneRounds.includes(roundIdx);
    const nextRounds = exists
      ? log.warmupDoneRounds.filter((r) => r !== roundIdx)
      : [...log.warmupDoneRounds, roundIdx];
    onChangeLogs({
      ...workoutLogs,
      [logKey]: { ...log, warmupDoneRounds: nextRounds, updatedAt: new Date().toISOString() },
    });
    hapticTap();
    if (!exists) startTimer(60, 'Разминка');
  }

  function getSetValue(
    exId: string,
    setIdx: number,
    defaultWeight: number | null,
    defaultReps: string,
    defaultRpe: number | null
  ): LoggedSet {
    const existing = currentLog?.setsByExercise?.[exId]?.[setIdx];
    if (existing) return existing;
    return {
      setIndex: setIdx,
      weight: defaultWeight && defaultWeight > 0 ? String(defaultWeight) : '',
      reps: defaultReps ? String(parseFirstRepCount(defaultReps)) : '',
      rpe: defaultRpe ? String(defaultRpe) : '',
      done: false,
    };
  }

  function updateSet(
    exId: string,
    _totalSets: number,
    setIdx: number,
    patch: Partial<LoggedSet>,
    defaults: { weight: number | null; reps: string; rpe: number | null }[],
    restSeconds: number,
    restLabel: string
  ) {
    if (!logKey) return;
    const log = getOrCreateLog();
    const existingArr = log.setsByExercise[exId] ? [...log.setsByExercise[exId]] : [];
    while (existingArr.length <= setIdx) {
      const idx = existingArr.length;
      const d = defaults[idx] || defaults[defaults.length - 1] || { weight: null, reps: '', rpe: null };
      existingArr.push({
        setIndex: idx,
        weight: d.weight && d.weight > 0 ? String(d.weight) : '',
        reps: d.reps ? String(parseFirstRepCount(d.reps)) : '',
        rpe: d.rpe ? String(d.rpe) : '',
        done: false,
      });
    }
    const prev = existingArr[setIdx];
    const nextItem = { ...prev, ...patch };
    existingArr[setIdx] = nextItem;

    onChangeLogs({
      ...workoutLogs,
      [logKey]: {
        ...log,
        date: todayIso(),
        setsByExercise: { ...log.setsByExercise, [exId]: existingArr },
        updatedAt: new Date().toISOString(),
      },
    });

    if (patch.done === true && !prev.done) {
      hapticSuccess();
      startTimer(restSeconds, restLabel);
    }
  }

  function handleCompleteDay() {
    if (!logKey) return;
    const log = getOrCreateLog();
    const nextCompleted = !log.completed;
    onChangeLogs({
      ...workoutLogs,
      [logKey]: {
        ...log,
        date: todayIso(),
        completed: nextCompleted,
        durationMin: sessionSec > 60 ? Math.round(sessionSec / 60) : log.durationMin,
        tonnageKg: liveStats.tonnage > 0 ? liveStats.tonnage : log.tonnageKg,
        updatedAt: new Date().toISOString(),
      },
    });
    if (nextCompleted) {
      setSessionRunning(false);
      hapticSuccess();
    }
  }

  function handleAdvanceNextDay() {
    if (!currentWeek || !currentDay) return;
    const nextDay = currentDay.dayNumber + 1;
    setSessionSec(0);
    setSessionRunning(false);
    if (nextDay <= currentWeek.days.length) {
      onChangeSettings({ ...settings, activeDayNumber: nextDay });
      return;
    }
    const idx = allWeeks.findIndex((w) => w.id === currentWeek.id);
    if (idx >= 0 && idx + 1 < allWeeks.length) {
      onChangeSettings({
        ...settings,
        activeWeekId: allWeeks[idx + 1].id,
        activeDayNumber: 1,
      });
    }
  }

  async function handlePdfUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setImportingPdf(true);
    setImportMsg(null);
    try {
      const parsed: ProgramWeek[] = [];
      for (const f of Array.from(files)) {
        const wk = await parseProgramPdfFile(f);
        parsed.push(wk);
      }
      const map = new Map(customWeeks.map((w) => [w.id, w]));
      for (const pw of parsed) map.set(pw.id, pw);
      onChangeCustomWeeks(Array.from(map.values()));
      setImportMsg(`Импортировано недель: ${parsed.length}`);
    } catch (err) {
      setImportMsg(`Ошибка импорта: ${err instanceof Error ? err.message : 'неизвестно'}`);
    } finally {
      setImportingPdf(false);
      e.target.value = '';
    }
  }

  async function handleProgramJsonUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportMsg(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as ProgramsDatabase;
      if (!parsed || !Array.isArray(parsed.weeks)) {
        throw new Error('Ожидается файл programs.json с массивом weeks');
      }
      onImportProgramDb(parsed);
      hapticSuccess();
      setImportMsg(`База загружена: ${parsed.weeks.length} нед.`);
    } catch (err) {
      setImportMsg(`Ошибка загрузки JSON: ${err instanceof Error ? err.message : 'неверный файл'}`);
    } finally {
      e.target.value = '';
    }
  }

  // Group weeks by Macrocycle -> Part with optional search filter
  const groupedLibrary = useMemo(() => {
    const q = librarySearch.trim().toLowerCase();
    const list = (libraryScope === 'active' ? activeWeeks : archivedWeeks).filter((w) => {
      if (!q) return true;
      if (w.title.toLowerCase().includes(q)) return true;
      return w.days.some(
        (d) =>
          d.main.some((m) => m.name.toLowerCase().includes(q)) ||
          d.hypertrophy.some((h) => h.name.toLowerCase().includes(q))
      );
    });
    const macros = new Map<number, Map<number, ProgramWeek[]>>();
    for (const w of list) {
      if (!macros.has(w.macrocycle)) macros.set(w.macrocycle, new Map());
      const parts = macros.get(w.macrocycle)!;
      if (!parts.has(w.part)) parts.set(w.part, []);
      parts.get(w.part)!.push(w);
    }
    return Array.from(macros.entries()).map(([macro, partsMap]) => ({
      macro,
      parts: Array.from(partsMap.entries()).map(([part, wks]) => ({ part, weeks: wks })),
    }));
  }, [libraryScope, activeWeeks, archivedWeeks, librarySearch]);

  // Logged exercise names for Progress dropdown
  const loggedExerciseNames = useMemo(() => {
    const idToName = new Map<string, string>();
    for (const w of allWeeks) {
      for (const d of w.days) {
        for (const m of d.main) idToName.set(m.id, m.name);
        for (const h of d.hypertrophy) idToName.set(h.id, h.name);
      }
    }
    const names = new Set<string>();
    for (const log of Object.values(workoutLogs)) {
      for (const exId of Object.keys(log.setsByExercise)) {
        const nm = idToName.get(exId);
        if (nm) names.add(nm);
      }
    }
    return Array.from(names).sort();
  }, [allWeeks, workoutLogs]);

  // e1RM Progress & PR Board
  const { progressPoints, prStats } = useMemo(() => {
    const idToEx = new Map<string, { name: string; baseLift: BaseLift | null }>();
    for (const w of allWeeks) {
      for (const d of w.days) {
        for (const m of d.main) idToEx.set(m.id, { name: m.name, baseLift: m.baseLift });
        for (const h of d.hypertrophy) idToEx.set(h.id, { name: h.name, baseLift: null });
      }
    }

    const pts: { date: string; e1rm: number; label: string }[] = [];
    const logsSorted = Object.values(workoutLogs).sort((a, b) => a.date.localeCompare(b.date));
    let bestWeight = 0;
    let bestE1rm = 0;
    let totalTonnage = 0;
    let completedCount = 0;

    for (const log of logsSorted) {
      if (log.completed) completedCount += 1;
      let bestDayE1rm = 0;
      for (const [exId, sets] of Object.entries(log.setsByExercise)) {
        const info = idToEx.get(exId);
        for (const s of sets) {
          const w = parseFloat(s.weight.replace(',', '.')) || 0;
          const r = parseInt(s.reps, 10) || 0;
          if (s.done && w > 0 && r > 0) totalTonnage += w * r;

          const matchesFilter = progressFilter.startsWith('lift:')
            ? info?.baseLift === progressFilter.slice(5) &&
              isMainCompetitionLift(info.name, info.baseLift)
            : info?.name === progressFilter.slice(3);

          if (matchesFilter && w > 0 && r > 0) {
            const rpe = s.rpe ? parseFloat(s.rpe.replace(',', '.')) : undefined;
            const est = estimateE1RM(w, r, rpe);
            if (est > bestDayE1rm) bestDayE1rm = est;
            if (est > bestE1rm) bestE1rm = est;
            if (w > bestWeight) bestWeight = w;
          }
        }
      }
      if (bestDayE1rm > 0) {
        pts.push({ date: log.date, e1rm: bestDayE1rm, label: log.date.slice(5) });
      }
    }
    return {
      progressPoints: pts,
      prStats: {
        bestWeight,
        bestE1rm: Math.round(bestE1rm * 10) / 10,
        completedCount,
        totalTonnage: Math.round(totalTonnage),
      },
    };
  }, [allWeeks, workoutLogs, progressFilter]);

  // 42-day workout heatmap dates
  const heatmapDays = useMemo(() => {
    const doneDates = new Set(
      Object.values(workoutLogs)
        .filter((l) => l.completed)
        .map((l) => l.date)
    );
    const partialDates = new Set(Object.values(workoutLogs).map((l) => l.date));
    const arr: { date: string; state: 'done' | 'partial' | 'rest' }[] = [];
    const base = new Date(todayIso() + 'T00:00:00');
    for (let i = 41; i >= 0; i--) {
      const d = new Date(base.getTime() - i * 86400000);
      const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
        d.getDate()
      ).padStart(2, '0')}`;
      arr.push({
        date: iso,
        state: doneDates.has(iso) ? 'done' : partialDates.has(iso) ? 'partial' : 'rest',
      });
    }
    return arr;
  }, [workoutLogs]);

  function getOneRmForLift(lift: BaseLift | null): number {
    if (!lift) return 0;
    return settings.oneRepMaxes[lift] || 0;
  }

  function saveOneRepMaxes(e: React.FormEvent) {
    e.preventDefault();
    onChangeSettings({
      ...settings,
      oneRepMaxes: {
        squat: parseFloat(pmSquat.replace(',', '.')) || settings.oneRepMaxes.squat,
        bench: parseFloat(pmBench.replace(',', '.')) || settings.oneRepMaxes.bench,
        deadlift: parseFloat(pmDeadlift.replace(',', '.')) || settings.oneRepMaxes.deadlift,
        roundingStep: pmStep,
      },
    });
    hapticSuccess();
    setShowPmModal(false);
  }

  const formatClock = (sec: number) => {
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    return `${m}:${String(s).padStart(2, '0')}`;
  };

  return (
    <div className="animate-fade-up space-y-4 pb-32">
      {/* Top Bar */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-indigo-400">
              Братство Протрузии
            </div>
            <div className="truncate text-sm font-bold text-white">
              {activeBonus
                ? activeBonus.title
                : currentWeek
                  ? currentWeek.title
                  : 'База не загружена'}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              onClick={() => setPlateModalWeight(60)}
              className="flex items-center gap-1 rounded-xl border border-white/10 bg-[#131522] px-2 py-1.5 text-[11px] font-semibold text-zinc-300 active:scale-95"
              title="Калькулятор блинов"
            >
              <Disc className="h-3.5 w-3.5 text-sky-400" />
            </button>
            <button
              onClick={() => setShowRpeModal(true)}
              className="rounded-xl border border-white/10 bg-[#131522] px-2.5 py-1.5 text-[11px] font-semibold text-zinc-300 active:scale-95"
            >
              RPE
            </button>
            <button
              onClick={() => {
                setPmSquat(String(settings.oneRepMaxes.squat));
                setPmBench(String(settings.oneRepMaxes.bench));
                setPmDeadlift(String(settings.oneRepMaxes.deadlift));
                setPmStep(settings.oneRepMaxes.roundingStep);
                setShowPmModal(true);
              }}
              className="rounded-xl border border-indigo-400/35 bg-indigo-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-indigo-300 active:scale-95"
            >
              ПМ: {settings.oneRepMaxes.squat}/{settings.oneRepMaxes.bench}/
              {settings.oneRepMaxes.deadlift}
            </button>
          </div>
        </div>

        <div className="glass-card grid grid-cols-3 gap-1 rounded-2xl p-1 text-xs">
          {(
            [
              ['gym', 'Тренировка'],
              ['library', `Программа (${activeWeeks.length})`],
              ['progress', 'Прогресс'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              onClick={() => setSubView(id)}
              className={`rounded-xl py-2 font-semibold transition ${
                subView === id ? 'bg-indigo-500 text-white shadow' : 'text-zinc-400'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* ================= SUB-VIEW: GYM MODE ================= */}
      {subView === 'gym' && (
        <div className="space-y-4">
          {!activeBonus && allWeeks.length === 0 && (
            <div className="glass-card space-y-3 rounded-3xl border border-indigo-400/25 p-5 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-500/20 text-indigo-300">
                <Dumbbell className="h-6 w-6" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-white">База тренировок не загружена</h3>
                <p className="mt-1 text-xs leading-relaxed text-zinc-400">
                  Чтобы программа не лежала в публичном GitHub, она импортируется локально на твой iPhone один раз и сохраняется офлайн.
                </p>
              </div>
              {importMsg && (
                <div className="rounded-xl bg-indigo-500/15 px-3 py-2 text-xs text-indigo-200">
                  {importMsg}
                </div>
              )}
              <div className="flex flex-col gap-2 pt-1 sm:flex-row">
                <label className="flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl bg-indigo-500 py-3 text-xs font-semibold text-white active:scale-95">
                  <Upload className="h-4 w-4" /> Загрузить programs.json
                  <input
                    type="file"
                    accept=".json,application/json"
                    onChange={handleProgramJsonUpload}
                    className="hidden"
                  />
                </label>
                <label className="flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 py-3 text-xs font-semibold text-zinc-200 active:scale-95">
                  <Upload className="h-4 w-4 text-indigo-400" />
                  {importingPdf ? 'Импорт...' : '+ Загрузить PDF'}
                  <input
                    type="file"
                    accept=".pdf,application/pdf"
                    multiple
                    onChange={handlePdfUpload}
                    className="hidden"
                  />
                </label>
              </div>
            </div>
          )}

          {/* Live Session Bar */}
          {(currentDay || activeBonus) && (
            <div className="glass-card rounded-2xl p-3">
              <div className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-3 tabular-nums">
                  <span className="font-semibold text-white">
                    Подходы: <b className="text-emerald-400">{liveStats.totalDone}</b>/{liveStats.totalPlanned}
                  </span>
                  <span className="text-zinc-400">
                    Тоннаж: <b className="text-indigo-300">{liveStats.tonnage.toLocaleString('ru-RU')} кг</b>
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => setSessionRunning((r) => !r)}
                    className="flex items-center gap-1 rounded-lg bg-white/10 px-2 py-1 text-[11px] font-semibold tabular-nums text-zinc-200"
                  >
                    <Clock className="h-3 w-3 text-indigo-300" />
                    {formatClock(sessionSec)}
                  </button>
                  {sessionSec > 0 && (
                    <button
                      onClick={() => {
                        setSessionRunning(false);
                        setSessionSec(0);
                      }}
                      className="rounded-lg bg-white/5 p-1 text-zinc-400"
                      aria-label="Сброс времени"
                    >
                      <RotateCcw className="h-3 w-3" />
                    </button>
                  )}
                </div>
              </div>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-emerald-400 transition-all"
                  style={{
                    width: `${
                      liveStats.totalPlanned > 0
                        ? Math.min(100, Math.round((liveStats.totalDone / liveStats.totalPlanned) * 100))
                        : 0
                    }%`,
                  }}
                />
              </div>
            </div>
          )}

          {/* Day selector */}
          {!activeBonus && currentWeek && (
            <div className="grid grid-cols-3 gap-2">
              {currentWeek.days.map((d) => {
                const dk = `${currentWeek.id}-d${d.dayNumber}`;
                const isDone = workoutLogs[dk]?.completed;
                const isActive = currentDay?.dayNumber === d.dayNumber;
                return (
                  <button
                    key={d.dayNumber}
                    onClick={() => onChangeSettings({ ...settings, activeDayNumber: d.dayNumber })}
                    className={`flex items-center justify-center gap-1.5 rounded-2xl border py-2.5 text-xs font-semibold transition ${
                      isActive
                        ? 'border-indigo-400 bg-indigo-500/20 text-white shadow-md shadow-indigo-500/15'
                        : 'border-white/10 bg-[#10121c] text-zinc-400'
                    }`}
                  >
                    <span>День {d.dayNumber}</span>
                    {isDone && <Check className="h-3.5 w-3.5 text-emerald-400" />}
                  </button>
                );
              })}
            </div>
          )}

          {activeBonus && (
            <div className="flex items-center justify-between rounded-2xl border border-amber-400/20 bg-amber-500/10 p-3">
              <div>
                <div className="text-xs font-semibold text-amber-200">{activeBonus.title}</div>
                <div className="text-[11px] text-amber-300/80">{activeBonus.subtitle}</div>
              </div>
              <button
                onClick={() => setActiveBonus(null)}
                className="rounded-xl bg-black/30 px-2.5 py-1.5 text-xs text-zinc-200"
              >
                К основной
              </button>
            </div>
          )}

          {/* Annotations Card */}
          {((activeBonus ? activeBonus.annotations : currentWeek?.annotations) || []).length > 0 && (
            <div className="glass-card rounded-2xl">
              <button
                onClick={() => setShowAnnotations((v) => !v)}
                className="flex w-full items-center justify-between px-4 py-3 text-left"
              >
                <span className="flex items-center gap-2 text-xs font-semibold text-zinc-200">
                  <Info className="h-4 w-4 text-indigo-400" />
                  Заметки автора к неделе
                </span>
                {showAnnotations ? (
                  <ChevronUp className="h-4 w-4 text-zinc-400" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-zinc-400" />
                )}
              </button>
              {showAnnotations && (
                <div className="space-y-2 border-t border-white/5 px-4 py-3 text-xs leading-relaxed text-zinc-300">
                  {(activeBonus ? activeBonus.annotations : currentWeek!.annotations).map((a, idx) => (
                    <p key={idx} className="flex gap-2">
                      <span className="text-indigo-400">!)</span>
                      <span>{a}</span>
                    </p>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* REGULAR WORKOUT DAY */}
          {!activeBonus && currentDay && (
            <>
              {/* 1. Warmup Block */}
              <div className="glass-card rounded-3xl p-4">
                <div className="mb-2.5 flex items-center justify-between">
                  <div>
                    <div className="text-xs font-semibold uppercase tracking-wider text-sky-400">
                      Разминки и активации
                    </div>
                    <div className="text-[11px] text-zinc-400">
                      Круговая · {currentDay.warmup.rounds} круга · отдых 1 мин
                    </div>
                  </div>
                  <button
                    onClick={() => startTimer(60, 'Разминка')}
                    className="flex items-center gap-1 rounded-xl bg-sky-500/15 px-2.5 py-1.5 text-[11px] font-medium text-sky-300"
                  >
                    <Timer className="h-3.5 w-3.5" /> 1:00
                  </button>
                </div>

                <ul className="mb-3 space-y-1.5 text-xs text-zinc-200">
                  {currentDay.warmup.items.map((it, idx) => (
                    <li key={idx} className="flex gap-2">
                      <span className="text-sky-400">•</span>
                      <span>{it}</span>
                    </li>
                  ))}
                </ul>

                <div className="flex flex-wrap gap-2">
                  {Array.from({ length: currentDay.warmup.rounds }, (_, i) => i + 1).map((r) => {
                    const done = currentLog?.warmupDoneRounds.includes(r);
                    return (
                      <button
                        key={r}
                        onClick={() => toggleWarmupRound(r)}
                        className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
                          done
                            ? 'border-emerald-400/40 bg-emerald-500/20 text-emerald-300'
                            : 'border-white/10 bg-black/30 text-zinc-300'
                        }`}
                      >
                        <Check className="h-3.5 w-3.5" />
                        Круг {r}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 2. Main Developing Block */}
              <div className="space-y-3">
                <div className="flex items-center justify-between px-1">
                  <span className="text-xs font-semibold uppercase tracking-wider text-indigo-400">
                    Развивающая тренировка
                  </span>
                  <span className="text-[11px] text-zinc-500">Отдых до 3 мин</span>
                </div>

                {currentDay.main.map((ex) => {
                  const oneRM = getOneRmForLift(ex.baseLift);
                  const prev = lastExerciseHistory.get(ex.name.toLowerCase());
                  const firstReps = parseFirstRepCount(ex.reps);
                  const variation = getVariationEstimate(ex.name);

                  // Tier 1: live autoregulation
                  let liveE1rm: number | null = null;
                  const loggedSetsForEx = currentLog?.setsByExercise?.[ex.id] || [];
                  let todayBestE1rm = 0;
                  for (let i = loggedSetsForEx.length - 1; i >= 0; i--) {
                    const s = loggedSetsForEx[i];
                    const w = parseFloat(s.weight.replace(',', '.'));
                    const r = parseInt(s.reps, 10);
                    const plannedRpe = ex.rpes[i] ?? ex.rpes[ex.rpes.length - 1] ?? undefined;
                    const rpeVal = s.rpe ? parseFloat(s.rpe.replace(',', '.')) : plannedRpe;
                    if (w > 0 && r > 0) {
                      const est = estimateE1RM(w, r, rpeVal);
                      if (est > todayBestE1rm) todayBestE1rm = est;
                      if (liveE1rm === null && est > 0) liveE1rm = est;
                    }
                  }

                  const isNewPr = Boolean(
                    prev?.bestE1rm && todayBestE1rm > prev.bestE1rm + 0.5 && loggedSetsForEx.some((s) => s.done)
                  );

                  let effectiveRpeE1rm: number | null = null;
                  let rpeSourceHint: string | null = null;
                  let isApproxVariation = false;

                  if (ex.prescriptionType === 'rpe') {
                    if (liveE1rm !== null) {
                      effectiveRpeE1rm = liveE1rm;
                      rpeSourceHint = `По подходу сегодня: e1RM ${Math.round(liveE1rm)} кг`;
                    } else if (prev?.bestE1rm) {
                      effectiveRpeE1rm = prev.bestE1rm;
                      rpeSourceHint = `По твоей истории: e1RM ${Math.round(prev.bestE1rm)} кг`;
                    } else if (oneRM > 0) {
                      effectiveRpeE1rm = oneRM * variation.factor;
                      if (variation.isVariation) {
                        isApproxVariation = true;
                        rpeSourceHint = `Ориентир ~${Math.round(variation.factor * 100)}% от ПМ (${variation.label})`;
                      }
                    }
                  }

                  const totalRows = Math.max(
                    ex.sets + (extraSetsByEx[ex.id] || 0),
                    loggedSetsForEx.length
                  );

                  const setDefaults = Array.from({ length: totalRows }, (_, i) => {
                    const pct = ex.percents[i] ?? ex.percents[ex.percents.length - 1] ?? null;
                    const rpe = ex.rpes[i] ?? ex.rpes[ex.rpes.length - 1] ?? null;
                    let hintKg: number | null = null;
                    let prefillKg: number | null = null;

                    if (pct && oneRM > 0) {
                      hintKg = calcTargetWeight(oneRM, pct, settings.oneRepMaxes.roundingStep);
                      prefillKg = hintKg;
                    } else if (rpe && effectiveRpeE1rm && effectiveRpeE1rm > 0) {
                      hintKg = calcWeightFromRpe(
                        effectiveRpeE1rm,
                        firstReps,
                        rpe,
                        settings.oneRepMaxes.roundingStep
                      );
                      prefillKg = isApproxVariation ? null : hintKg;
                    }
                    return { weight: prefillKg, hintWeight: hintKg, reps: ex.reps, rpe, pct };
                  });

                  const firstWorkingWeight = setDefaults[0]?.hintWeight || 60;
                  const warmupSteps = generateWarmupSets(
                    firstWorkingWeight,
                    ex.reps,
                    settings.oneRepMaxes.roundingStep
                  );
                  const warmupOpen = !!openWarmupEx[ex.id];

                  return (
                    <div key={ex.id} className="glass-card rounded-3xl p-4">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <h4 className="text-sm font-bold text-white">{ex.name}</h4>
                            {isNewPr && (
                              <span className="rounded-full bg-amber-400/20 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                                🔥 PR!
                              </span>
                            )}
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                            <span className="rounded-md bg-indigo-500/20 px-1.5 py-0.5 font-semibold text-indigo-300">
                              {ex.sets}×{ex.reps}
                            </span>
                            {ex.prescriptionType === 'percent' && (
                              <span className="text-emerald-300">{ex.percents.join(' / ')}% от ПМ</span>
                            )}
                            {ex.prescriptionType === 'rpe' && (
                              <span className="text-amber-300">RPE @{ex.rpes.join('/')}</span>
                            )}
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            onClick={() => setPlateModalWeight(firstWorkingWeight)}
                            className="rounded-xl border border-white/10 bg-white/5 px-2 py-1 text-[11px] text-sky-300"
                            title="Блины на штангу"
                          >
                            Блины
                          </button>
                          <button
                            onClick={() => setOpenWarmupEx((p) => ({ ...p, [ex.id]: !p[ex.id] }))}
                            className="rounded-xl border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] text-zinc-300"
                          >
                            Разминка
                          </button>
                        </div>
                      </div>

                      {ex.notes && <div className="mt-1.5 text-[11px] text-zinc-400">{ex.notes}</div>}
                      {rpeSourceHint && (
                        <div className="mt-1 text-[11px] text-amber-300/85">{rpeSourceHint}</div>
                      )}
                      {prev && (
                        <div className="mt-1 text-[11px] text-zinc-500">
                          Прошлый раз ({prev.date}): <span className="text-zinc-300">{prev.summary}</span>
                        </div>
                      )}

                      {warmupOpen && (
                        <div className="mt-2.5 rounded-2xl border border-white/10 bg-black/30 p-2.5 text-[11px] text-zinc-300">
                          <div className="mb-1 font-medium text-zinc-400">
                            Авторазминка к {firstWorkingWeight} кг:
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {warmupSteps.map((ws, idx) => (
                              <button
                                key={idx}
                                type="button"
                                onClick={() => setPlateModalWeight(ws.weight)}
                                className="rounded-lg bg-white/5 px-2 py-1 tabular-nums text-zinc-200 active:bg-white/15"
                              >
                                {ws.weight}×{ws.reps}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      <div className="mt-3 space-y-1.5">
                        <div className="grid grid-cols-[24px_1fr_58px_48px_46px_34px] items-center gap-1.5 px-1 text-[10px] text-zinc-500">
                          <span>#</span>
                          <span>План</span>
                          <span className="text-center">Вес</span>
                          <span className="text-center">Повт</span>
                          <span className="text-center">RPE</span>
                          <span className="text-center">✓</span>
                        </div>

                        {setDefaults.map((def, sIdx) => {
                          const val = getSetValue(ex.id, sIdx, def.weight, def.reps, def.rpe);
                          return (
                            <div
                              key={sIdx}
                              className={`grid grid-cols-[24px_1fr_58px_48px_46px_34px] items-center gap-1.5 rounded-xl px-1.5 py-1 transition ${
                                val.done ? 'bg-emerald-500/12' : 'bg-black/30'
                              }`}
                            >
                              <span className="text-xs font-semibold text-zinc-400">{sIdx + 1}</span>
                              <button
                                type="button"
                                onClick={() => def.hintWeight && setPlateModalWeight(def.hintWeight)}
                                className="truncate text-left text-[11px] tabular-nums text-zinc-300"
                              >
                                {def.pct ? `${def.pct}%` : def.rpe ? `@${def.rpe}` : ex.reps}
                                {def.hintWeight
                                  ? ` · ${isApproxVariation ? '~' : ''}${def.hintWeight}кг`
                                  : ''}
                              </button>
                              <input
                                type="number"
                                inputMode="decimal"
                                step="any"
                                value={val.weight}
                                onChange={(e) =>
                                  updateSet(
                                    ex.id,
                                    totalRows,
                                    sIdx,
                                    { weight: e.target.value },
                                    setDefaults,
                                    180,
                                    ex.name
                                  )
                                }
                                placeholder={def.hintWeight ? `~${def.hintWeight}` : 'кг'}
                                className="w-full rounded-lg border border-white/10 bg-black/40 py-1 text-center text-xs font-semibold tabular-nums text-white focus:border-indigo-500 focus:outline-none"
                              />
                              <input
                                type="number"
                                inputMode="numeric"
                                value={val.reps}
                                onChange={(e) =>
                                  updateSet(
                                    ex.id,
                                    totalRows,
                                    sIdx,
                                    { reps: e.target.value },
                                    setDefaults,
                                    180,
                                    ex.name
                                  )
                                }
                                placeholder="повт"
                                className="w-full rounded-lg border border-white/10 bg-black/40 py-1 text-center text-xs font-semibold tabular-nums text-white focus:border-indigo-500 focus:outline-none"
                              />
                              <input
                                type="number"
                                inputMode="decimal"
                                step="0.5"
                                value={val.rpe}
                                onChange={(e) =>
                                  updateSet(
                                    ex.id,
                                    totalRows,
                                    sIdx,
                                    { rpe: e.target.value },
                                    setDefaults,
                                    180,
                                    ex.name
                                  )
                                }
                                placeholder="RPE"
                                className="w-full rounded-lg border border-white/10 bg-black/40 py-1 text-center text-xs tabular-nums text-zinc-200 focus:border-indigo-500 focus:outline-none"
                              />
                              <button
                                onClick={() =>
                                  updateSet(
                                    ex.id,
                                    totalRows,
                                    sIdx,
                                    { done: !val.done },
                                    setDefaults,
                                    180,
                                    ex.name
                                  )
                                }
                                className={`flex h-7 w-7 items-center justify-center rounded-lg border transition ${
                                  val.done
                                    ? 'border-emerald-400 bg-emerald-500 text-black'
                                    : 'border-white/15 bg-white/5 text-zinc-400'
                                }`}
                              >
                                <Check className="h-4 w-4" />
                              </button>
                            </div>
                          );
                        })}
                      </div>

                      <div className="mt-2 flex items-center justify-between">
                        <button
                          type="button"
                          onClick={() =>
                            setExtraSetsByEx((p) => ({ ...p, [ex.id]: (p[ex.id] || 0) + 1 }))
                          }
                          className="flex items-center gap-1 text-[11px] font-medium text-indigo-300"
                        >
                          <Plus className="h-3 w-3" /> Подход
                        </button>
                        {todayBestE1rm > 0 && (
                          <span className="text-[11px] tabular-nums text-zinc-400">
                            Сегодня e1RM: <b className="text-white">{todayBestE1rm} кг</b>
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}

                {currentDay.mainCallouts.map((c, idx) => (
                  <div
                    key={idx}
                    className="flex gap-2 rounded-2xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200"
                  >
                    <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
                    <span>{c}</span>
                  </div>
                ))}
              </div>

              {/* 3. Hypertrophy Block */}
              <div className="space-y-3">
                <div className="flex items-center justify-between px-1">
                  <span className="text-xs font-semibold uppercase tracking-wider text-emerald-400">
                    Гипертрофия
                  </span>
                  <span className="text-[11px] text-zinc-500">Отдых 1–2 мин</span>
                </div>

                {currentDay.hypertrophy.map((ex) => {
                  const prev = lastExerciseHistory.get(ex.name.toLowerCase());
                  const loggedSetsForEx = currentLog?.setsByExercise?.[ex.id] || [];
                  const totalRows = Math.max(
                    ex.sets + (extraSetsByEx[ex.id] || 0),
                    loggedSetsForEx.length
                  );
                  const setDefaults = Array.from({ length: totalRows }, () => ({
                    weight: null,
                    reps: ex.reps,
                    rpe: ex.rpe,
                  }));
                  return (
                    <div key={ex.id} className="glass-card rounded-3xl p-4">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h4 className="text-sm font-bold text-white">{ex.name}</h4>
                          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs">
                            <span className="rounded-md bg-emerald-500/15 px-1.5 py-0.5 font-semibold text-emerald-300">
                              {ex.sets}×{ex.reps}
                            </span>
                            {ex.rpe && <span className="text-amber-300">RPE @{ex.rpe}</span>}
                          </div>
                        </div>
                        <button
                          onClick={() => startTimer(90, ex.name)}
                          className="flex items-center gap-1 rounded-xl bg-white/5 px-2.5 py-1 text-[11px] text-zinc-300"
                        >
                          <Timer className="h-3.5 w-3.5" /> 1:30
                        </button>
                      </div>

                      {ex.notes && <div className="mt-1 text-[11px] text-zinc-400">{ex.notes}</div>}
                      {prev && (
                        <div className="mt-1 text-[11px] text-zinc-500">
                          Прошлый раз ({prev.date}): <span className="text-zinc-300">{prev.summary}</span>
                        </div>
                      )}

                      <div className="mt-2.5 space-y-1.5">
                        {setDefaults.map((def, sIdx) => {
                          const val = getSetValue(ex.id, sIdx, null, def.reps, def.rpe);
                          return (
                            <div
                              key={sIdx}
                              className={`grid grid-cols-[24px_1fr_64px_56px_34px] items-center gap-1.5 rounded-xl px-1.5 py-1 ${
                                val.done ? 'bg-emerald-500/12' : 'bg-black/30'
                              }`}
                            >
                              <span className="text-xs font-semibold text-zinc-400">{sIdx + 1}</span>
                              <span className="text-[11px] text-zinc-400">План {ex.reps}</span>
                              <input
                                type="number"
                                inputMode="decimal"
                                step="any"
                                value={val.weight}
                                onChange={(e) =>
                                  updateSet(
                                    ex.id,
                                    totalRows,
                                    sIdx,
                                    { weight: e.target.value },
                                    setDefaults,
                                    90,
                                    ex.name
                                  )
                                }
                                placeholder="кг"
                                className="w-full rounded-lg border border-white/10 bg-black/40 py-1 text-center text-xs font-semibold tabular-nums text-white focus:border-emerald-500 focus:outline-none"
                              />
                              <input
                                type="number"
                                inputMode="numeric"
                                value={val.reps}
                                onChange={(e) =>
                                  updateSet(
                                    ex.id,
                                    totalRows,
                                    sIdx,
                                    { reps: e.target.value },
                                    setDefaults,
                                    90,
                                    ex.name
                                  )
                                }
                                placeholder="повт"
                                className="w-full rounded-lg border border-white/10 bg-black/40 py-1 text-center text-xs font-semibold tabular-nums text-white focus:border-emerald-500 focus:outline-none"
                              />
                              <button
                                onClick={() =>
                                  updateSet(
                                    ex.id,
                                    totalRows,
                                    sIdx,
                                    { done: !val.done },
                                    setDefaults,
                                    90,
                                    ex.name
                                  )
                                }
                                className={`flex h-7 w-7 items-center justify-center rounded-lg border ${
                                  val.done
                                    ? 'border-emerald-400 bg-emerald-500 text-black'
                                    : 'border-white/15 bg-white/5 text-zinc-400'
                                }`}
                              >
                                <Check className="h-4 w-4" />
                              </button>
                            </div>
                          );
                        })}
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          setExtraSetsByEx((p) => ({ ...p, [ex.id]: (p[ex.id] || 0) + 1 }))
                        }
                        className="mt-2 flex items-center gap-1 text-[11px] font-medium text-emerald-300"
                      >
                        <Plus className="h-3 w-3" /> Подход
                      </button>
                    </div>
                  );
                })}

                {currentDay.hypertrophyCallouts.map((c, idx) => (
                  <div
                    key={idx}
                    className="flex gap-2 rounded-2xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200"
                  >
                    <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
                    <span>{c}</span>
                  </div>
                ))}
              </div>

              {/* Session Note */}
              <div className="glass-card rounded-2xl p-3">
                <input
                  type="text"
                  value={currentLog?.note || ''}
                  onChange={(e) => {
                    if (!logKey) return;
                    const log = getOrCreateLog();
                    onChangeLogs({
                      ...workoutLogs,
                      [logKey]: { ...log, note: e.target.value, updatedAt: new Date().toISOString() },
                    });
                  }}
                  placeholder="Заметка к тренировке (самочувствие, поясница, техника)..."
                  className="w-full bg-transparent text-xs text-zinc-200 placeholder:text-zinc-500 focus:outline-none"
                />
              </div>

              {/* Finish Workout CTA */}
              <div className="flex gap-2 pt-1">
                <button
                  onClick={handleCompleteDay}
                  className={`flex flex-1 items-center justify-center gap-2 rounded-2xl py-3.5 text-sm font-semibold transition ${
                    currentLog?.completed
                      ? 'border border-emerald-400/40 bg-emerald-500/20 text-emerald-300'
                      : 'bg-indigo-500 text-white shadow-lg shadow-indigo-500/25'
                  }`}
                >
                  <Check className="h-4 w-4" />
                  {currentLog?.completed ? 'Тренировка завершена ✓' : 'Завершить тренировку'}
                </button>
                {currentLog?.completed && (
                  <button
                    onClick={handleAdvanceNextDay}
                    className="glass-card rounded-2xl px-4 py-3.5 text-xs font-semibold text-white"
                  >
                    Дальше →
                  </button>
                )}
              </div>
            </>
          )}

          {/* BONUS WORKOUT (ПОХМЕЛЬНЫЙ ДЕНЬ) */}
          {activeBonus && (
            <div className="space-y-3">
              <div className="glass-card rounded-3xl p-4">
                <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-sky-400">
                  ЛФК / Мобильность / Выносливость
                </div>
                <ul className="space-y-1.5 text-xs text-zinc-200">
                  {activeBonus.lfk.map((it, idx) => (
                    <li key={idx} className="flex gap-2">
                      <span className="text-sky-400">•</span>
                      <span>{it}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {activeBonus.hypertrophy.map((ex) => {
                const setDefaults = Array.from({ length: ex.sets }, () => ({
                  weight: null,
                  reps: ex.reps,
                  rpe: 8,
                }));
                return (
                  <div key={ex.id} className="glass-card rounded-3xl p-4">
                    <div className="flex items-start justify-between">
                      <div>
                        <h4 className="text-sm font-bold text-white">{ex.name}</h4>
                        <span className="text-xs text-amber-300">
                          {ex.sets}×{ex.reps} · RPE @8
                        </span>
                      </div>
                      <button
                        onClick={() => startTimer(120, ex.name)}
                        className="flex items-center gap-1 rounded-xl bg-white/5 px-2.5 py-1 text-[11px] text-zinc-300"
                      >
                        <Timer className="h-3.5 w-3.5" /> 2:00
                      </button>
                    </div>
                    <div className="mt-2.5 space-y-1.5">
                      {setDefaults.map((def, sIdx) => {
                        const val = getSetValue(ex.id, sIdx, null, def.reps, def.rpe);
                        return (
                          <div
                            key={sIdx}
                            className={`grid grid-cols-[24px_1fr_64px_56px_34px] items-center gap-1.5 rounded-xl px-1.5 py-1 ${
                              val.done ? 'bg-emerald-500/12' : 'bg-black/30'
                            }`}
                          >
                            <span className="text-xs font-semibold text-zinc-400">{sIdx + 1}</span>
                            <span className="text-[11px] text-zinc-400">План {ex.reps}</span>
                            <input
                              type="number"
                              inputMode="decimal"
                              step="any"
                              value={val.weight}
                              onChange={(e) =>
                                updateSet(
                                  ex.id,
                                  ex.sets,
                                  sIdx,
                                  { weight: e.target.value },
                                  setDefaults,
                                  120,
                                  ex.name
                                )
                              }
                              placeholder="кг"
                              className="w-full rounded-lg border border-white/10 bg-black/40 py-1 text-center text-xs font-semibold tabular-nums text-white"
                            />
                            <input
                              type="number"
                              inputMode="numeric"
                              value={val.reps}
                              onChange={(e) =>
                                updateSet(
                                  ex.id,
                                  ex.sets,
                                  sIdx,
                                  { reps: e.target.value },
                                  setDefaults,
                                  120,
                                  ex.name
                                )
                              }
                              placeholder="повт"
                              className="w-full rounded-lg border border-white/10 bg-black/40 py-1 text-center text-xs font-semibold tabular-nums text-white"
                            />
                            <button
                              onClick={() =>
                                updateSet(
                                  ex.id,
                                  ex.sets,
                                  sIdx,
                                  { done: !val.done },
                                  setDefaults,
                                  120,
                                  ex.name
                                )
                              }
                              className={`flex h-7 w-7 items-center justify-center rounded-lg border ${
                                val.done
                                  ? 'border-emerald-400 bg-emerald-500 text-black'
                                  : 'border-white/15 bg-white/5 text-zinc-400'
                              }`}
                            >
                              <Check className="h-4 w-4" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ================= SUB-VIEW: LIBRARY ================= */}
      {subView === 'library' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="glass-card flex rounded-xl p-1 text-xs">
              <button
                onClick={() => setLibraryScope('active')}
                className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-medium ${
                  libraryScope === 'active' ? 'bg-indigo-500 text-white' : 'text-zinc-400'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" /> Актуальные ({activeWeeks.length})
              </button>
              <button
                onClick={() => setLibraryScope('archive')}
                className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-medium ${
                  libraryScope === 'archive' ? 'bg-indigo-500 text-white' : 'text-zinc-400'
                }`}
              >
                <Archive className="h-3.5 w-3.5" /> Архив ({archivedWeeks.length})
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <label className="glass-card flex cursor-pointer items-center gap-1 rounded-xl px-2.5 py-2 text-xs font-semibold text-zinc-200 active:scale-95">
                <Upload className="h-3.5 w-3.5 text-emerald-400" />
                JSON
                <input
                  type="file"
                  accept=".json,application/json"
                  onChange={handleProgramJsonUpload}
                  className="hidden"
                />
              </label>
              <label className="glass-card flex cursor-pointer items-center gap-1 rounded-xl px-2.5 py-2 text-xs font-semibold text-zinc-200 active:scale-95">
                <Upload className="h-3.5 w-3.5 text-indigo-400" />
                {importingPdf ? '...' : '+ PDF'}
                <input
                  type="file"
                  accept=".pdf,application/pdf"
                  multiple
                  onChange={handlePdfUpload}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          {/* Exercise Search */}
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-zinc-500" />
            <input
              type="text"
              value={librarySearch}
              onChange={(e) => setLibrarySearch(e.target.value)}
              placeholder="Найти упражнение (напр. узким, пауз, становая)..."
              className="w-full rounded-2xl border border-white/10 bg-[#10121c] py-2 pl-9 pr-3 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          {importMsg && (
            <div className="rounded-xl border border-indigo-400/30 bg-indigo-500/15 px-3 py-2 text-xs text-indigo-200">
              {importMsg}
            </div>
          )}

          {libraryScope === 'active' && (programDb?.bonusWorkouts || []).length > 0 && (
            <button
              onClick={() => {
                setActiveBonus(programDb!.bonusWorkouts[0]);
                setSubView('gym');
              }}
              className="flex w-full items-center justify-between rounded-2xl border border-amber-400/25 bg-amber-500/10 p-3.5 text-left"
            >
              <div className="flex items-center gap-3">
                <Flame className="h-5 w-5 text-amber-400" />
                <div>
                  <div className="text-sm font-semibold text-amber-100">Похмельный день</div>
                  <div className="text-[11px] text-amber-300/80">
                    Восстановительная тренировка выходного дня (RPE @8)
                  </div>
                </div>
              </div>
              <span className="rounded-xl bg-amber-400/20 px-2.5 py-1 text-xs font-semibold text-amber-200">
                Открыть
              </span>
            </button>
          )}

          <div className="space-y-2">
            {groupedLibrary.map(({ macro, parts }) => {
              const isOpen = librarySearch.trim().length > 0 || expandedMacro === macro;
              const totalInMacro = parts.reduce((s, p) => s + p.weeks.length, 0);
              return (
                <div key={macro} className="glass-card overflow-hidden rounded-2xl">
                  <button
                    onClick={() => setExpandedMacro(isOpen && !librarySearch ? null : macro)}
                    className="flex w-full items-center justify-between px-4 py-3 text-left"
                  >
                    <div>
                      <div className="text-sm font-bold text-white">
                        Макроцикл {macro}
                        {macro === 7 && libraryScope === 'active' && (
                          <span className="ml-2 rounded-full bg-indigo-500/25 px-2 py-0.5 text-[10px] text-indigo-300">
                            Текущий
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-zinc-400">
                        Частей: {parts.length} · Недель: {totalInMacro}
                      </div>
                    </div>
                    {isOpen ? (
                      <ChevronUp className="h-4 w-4 text-zinc-400" />
                    ) : (
                      <ChevronDown className="h-4 w-4 text-zinc-400" />
                    )}
                  </button>

                  {isOpen && (
                    <div className="space-y-3 border-t border-white/5 px-4 py-3">
                      {parts.map(({ part, weeks }) => (
                        <div key={part}>
                          <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                            Часть {part}
                          </div>
                          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                            {weeks.map((wk) => {
                              const isCur = wk.id === settings.activeWeekId && !activeBonus;
                              const doneCount = wk.days.filter(
                                (d) => workoutLogs[`${wk.id}-d${d.dayNumber}`]?.completed
                              ).length;
                              return (
                                <button
                                  key={wk.id}
                                  onClick={() => {
                                    setActiveBonus(null);
                                    onChangeSettings({
                                      ...settings,
                                      activeWeekId: wk.id,
                                      activeDayNumber: 1,
                                    });
                                    setSubView('gym');
                                  }}
                                  className={`flex items-center justify-between rounded-xl border px-3 py-2 text-left text-xs transition ${
                                    isCur
                                      ? 'border-indigo-400 bg-indigo-500/20 text-white'
                                      : 'border-white/10 bg-black/30 text-zinc-300'
                                  }`}
                                >
                                  <span className="font-medium">Неделя {wk.week}</span>
                                  <span className="text-[10px] text-emerald-400">
                                    {doneCount > 0 ? `${doneCount}/3` : ''}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ================= SUB-VIEW: PROGRESS ================= */}
      {subView === 'progress' && (
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                ['squat', 'Присед', settings.oneRepMaxes.squat],
                ['bench', 'Жим', settings.oneRepMaxes.bench],
                ['deadlift', 'Становая', settings.oneRepMaxes.deadlift],
              ] as const
            ).map(([lift, label, pm]) => (
              <button
                key={lift}
                onClick={() => setProgressFilter(`lift:${lift}`)}
                className={`rounded-2xl border p-3 text-left transition ${
                  progressFilter === `lift:${lift}`
                    ? 'border-indigo-400 bg-indigo-500/15'
                    : 'glass-card'
                }`}
              >
                <div className="text-[11px] text-zinc-400">{label} (ПМ)</div>
                <div className="mt-1 text-lg font-bold tabular-nums text-white">{pm} кг</div>
              </button>
            ))}
          </div>

          {/* Exercise Filter Dropdown */}
          {loggedExerciseNames.length > 0 && (
            <select
              value={progressFilter}
              onChange={(e) => setProgressFilter(e.target.value)}
              className="w-full rounded-2xl border border-white/10 bg-[#10121c] px-3 py-2.5 text-xs text-zinc-200 focus:outline-none"
            >
              <option value="lift:bench">Жим лёжа (только основной)</option>
              <option value="lift:squat">Приседания (только основные)</option>
              <option value="lift:deadlift">Становая тяга (только основная)</option>
              {loggedExerciseNames.map((nm) => (
                <option key={nm} value={`ex:${nm}`}>
                  {nm}
                </option>
              ))}
            </select>
          )}

          {/* PR Board */}
          <div className="grid grid-cols-4 gap-2 text-center">
            <div className="glass-card rounded-2xl p-2.5">
              <div className="text-[10px] text-zinc-400">Макс вес</div>
              <div className="mt-0.5 text-sm font-bold tabular-nums text-white">
                {prStats.bestWeight > 0 ? `${prStats.bestWeight} кг` : '—'}
              </div>
            </div>
            <div className="glass-card rounded-2xl p-2.5">
              <div className="text-[10px] text-zinc-400">Макс e1RM</div>
              <div className="mt-0.5 text-sm font-bold tabular-nums text-emerald-400">
                {prStats.bestE1rm > 0 ? `${prStats.bestE1rm} кг` : '—'}
              </div>
            </div>
            <div className="glass-card rounded-2xl p-2.5">
              <div className="text-[10px] text-zinc-400">Тренировок</div>
              <div className="mt-0.5 text-sm font-bold tabular-nums text-indigo-300">
                {prStats.completedCount}
              </div>
            </div>
            <div className="glass-card rounded-2xl p-2.5">
              <div className="text-[10px] text-zinc-400">Тоннаж</div>
              <div className="mt-0.5 text-sm font-bold tabular-nums text-amber-300">
                {prStats.totalTonnage >= 1000
                  ? `${(prStats.totalTonnage / 1000).toFixed(1)} т`
                  : `${prStats.totalTonnage} кг`}
              </div>
            </div>
          </div>

          <div className="glass-card rounded-3xl p-4">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-bold text-white">
                <Trophy className="h-4 w-4 text-amber-400" />
                Расчётный 1ПМ (e1RM)
              </div>
              <span className="text-[11px] text-zinc-400">По таблице Каспарова</span>
            </div>
            <LineTrendChart
              points={progressPoints.map((p) => ({
                label: p.label,
                raw: p.e1rm,
                trend: p.e1rm,
              }))}
              unit="кг"
              accentColor="#34d399"
            />
            {progressFilter.startsWith('lift:') && progressPoints.length === 0 && (
              <p className="mt-2 text-center text-[11px] text-zinc-500">
                Пока нет подходов в основном движении — вариации можно выбрать в списке выше.
              </p>
            )}
          </div>

          {/* 42-Day Activity Grid */}
          <div className="glass-card rounded-3xl p-4">
            <div className="mb-2.5 flex items-center justify-between text-xs">
              <span className="font-bold text-white">Календарь (6 недель)</span>
              <span className="text-[10px] text-zinc-400">Зелёный — завершена</span>
            </div>
            <div className="grid grid-cols-7 gap-1.5">
              {heatmapDays.map((d) => (
                <div
                  key={d.date}
                  title={d.date}
                  className={`flex h-7 items-center justify-center rounded-lg text-[10px] tabular-nums ${
                    d.state === 'done'
                      ? 'bg-emerald-500/80 font-bold text-black'
                      : d.state === 'partial'
                        ? 'bg-indigo-500/40 text-indigo-100'
                        : 'bg-white/[0.04] text-zinc-600'
                  }`}
                >
                  {d.date.slice(8)}
                </div>
              ))}
            </div>
          </div>

          <div className="glass-card rounded-3xl p-4">
            <h3 className="mb-2 text-sm font-bold text-white">История тренировок</h3>
            {Object.values(workoutLogs).length === 0 ? (
              <div className="py-6 text-center text-xs text-zinc-500">
                Отметь подходы на тренировке — здесь появится твоя история и графики прогресса.
              </div>
            ) : (
              <div className="divide-y divide-white/5">
                {Object.values(workoutLogs)
                  .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
                  .slice(0, 20)
                  .map((log) => {
                    const wk = allWeeks.find((w) => w.id === log.weekId);
                    const totalSets = Object.values(log.setsByExercise).reduce(
                      (s, arr) => s + arr.filter((x) => x.done).length,
                      0
                    );
                    return (
                      <div key={log.id} className="flex items-center justify-between py-2.5 text-xs">
                        <div>
                          <div className="font-medium text-white">
                            {wk ? `${wk.shortTitle} · День ${log.dayNumber}` : log.weekId}
                          </div>
                          <div className="text-[11px] text-zinc-500">
                            {log.date} · подходов: {totalSets}
                            {log.tonnageKg ? ` · ${log.tonnageKg.toLocaleString('ru-RU')} кг` : ''}
                            {log.durationMin ? ` · ${log.durationMin} мин` : ''}
                          </div>
                        </div>
                        {log.completed && (
                          <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
                            Завершена
                          </span>
                        )}
                      </div>
                    );
                  })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Floating Rest Timer Bar */}
      {(timerSec > 0 || timerRunning) &&
        createPortal(
          <div className="fixed bottom-24 left-3 right-3 z-[90] mx-auto flex max-w-md items-center justify-between rounded-2xl border border-indigo-400/35 bg-[#121424]/95 px-4 py-2.5 shadow-2xl backdrop-blur-xl">
            <div>
              <div className="text-[10px] uppercase tracking-wider text-indigo-300">{timerLabel}</div>
              <div className="text-xl font-bold tabular-nums text-white">{formatClock(timerSec)}</div>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => setTimerSec((s) => Math.max(0, s - 15))}
                className="rounded-xl bg-white/10 px-2.5 py-1.5 text-xs font-medium text-zinc-200"
              >
                −15с
              </button>
              <button
                onClick={() => setTimerSec((s) => s + 30)}
                className="rounded-xl bg-white/10 px-2.5 py-1.5 text-xs font-medium text-zinc-200"
              >
                +30с
              </button>
              <button
                onClick={() => setTimerRunning((r) => !r)}
                className="rounded-xl bg-indigo-500 p-2 text-white"
              >
                {timerRunning ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
              </button>
              <button
                onClick={() => {
                  setTimerRunning(false);
                  setTimerSec(0);
                }}
                className="rounded-xl bg-white/5 p-2 text-zinc-400"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>,
          document.body
        )}

      {/* 1RM Quick Edit Modal */}
      <ModalPortal open={showPmModal} onClose={() => setShowPmModal(false)}>
        <form
          onSubmit={saveOneRepMaxes}
          className="safe-bottom w-full max-w-sm rounded-t-3xl border border-white/10 bg-[#11131e] p-5 shadow-2xl sm:rounded-3xl"
        >
          <div className="mb-4 flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-base font-bold text-white">
              <Dumbbell className="h-4 w-4 text-indigo-400" /> Мои ПМ (1RM) в кг
            </h3>
            <button
              type="button"
              onClick={() => setShowPmModal(false)}
              className="rounded-full bg-white/5 p-1.5 text-zinc-400"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="mb-1 block text-[11px] text-zinc-400">Присед</label>
              <input
                type="number"
                inputMode="decimal"
                step="any"
                value={pmSquat}
                onChange={(e) => setPmSquat(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-black/40 py-2.5 text-center text-base font-bold tabular-nums text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] text-zinc-400">Жим лёжа</label>
              <input
                type="number"
                inputMode="decimal"
                step="any"
                value={pmBench}
                onChange={(e) => setPmBench(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-black/40 py-2.5 text-center text-base font-bold tabular-nums text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] text-zinc-400">Становая</label>
              <input
                type="number"
                inputMode="decimal"
                step="any"
                value={pmDeadlift}
                onChange={(e) => setPmDeadlift(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-black/40 py-2.5 text-center text-base font-bold tabular-nums text-white"
              />
            </div>
          </div>
          <div className="mt-3 flex items-center justify-between text-xs text-zinc-400">
            <span>Шаг округления весов:</span>
            <div className="flex gap-1">
              {([2.5, 1.25] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setPmStep(s)}
                  className={`rounded-lg px-2.5 py-1 font-semibold ${
                    pmStep === s ? 'bg-indigo-500 text-white' : 'bg-white/5 text-zinc-300'
                  }`}
                >
                  {s} кг
                </button>
              ))}
            </div>
          </div>
          <button
            type="submit"
            className="mt-4 w-full rounded-xl bg-indigo-500 py-3 text-sm font-semibold text-white"
          >
            Пересчитать веса
          </button>
        </form>
      </ModalPortal>

      <RpeCalculatorModal
        open={showRpeModal}
        oneRepMaxes={settings.oneRepMaxes}
        onClose={() => setShowRpeModal(false)}
      />

      <PlateCalculatorModal
        open={plateModalWeight !== null}
        initialWeight={plateModalWeight ?? 60}
        onClose={() => setPlateModalWeight(null)}
      />
    </div>
  );
};
