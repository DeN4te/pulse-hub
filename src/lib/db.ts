import {
  AppBackupPayload,
  AppSettings,
  BodyEntry,
  Currency,
  FinanceState,
  ProgramWeek,
  ProgramsDatabase,
  WorkoutLog,
} from '../types';

const DB_NAME = 'pulse-hub-db';
const DB_VERSION = 1;
const STORE_NAME = 'kv';

export const DEFAULT_FINANCE: FinanceState = {
  accounts: [
    { id: 'acc-tbank', name: 'Т-Банк', type: 'card', currency: 'RUB', balance: 0, color: '#facc15' },
    { id: 'acc-sber', name: 'Сбер', type: 'card', currency: 'RUB', balance: 0, color: '#22c55e' },
    { id: 'acc-cash', name: 'Наличные', type: 'cash', currency: 'RUB', balance: 0, color: '#38bdf8' },
    { id: 'acc-usdt', name: 'Крипта USDT', type: 'crypto', currency: 'USDT', balance: 0, color: '#2dd4bf' },
  ],
  categories: [
    { id: 'cat-food', name: 'Продукты', type: 'expense', scope: 'personal', color: '#34d399', emoji: '🛒', monthlyBudget: 18000 },
    { id: 'cat-cafe', name: 'Кафе / доставка', type: 'expense', scope: 'personal', color: '#fb923c', emoji: '🍔', monthlyBudget: 8000 },
    { id: 'cat-transport', name: 'Транспорт', type: 'expense', scope: 'personal', color: '#38bdf8', emoji: '🚇', monthlyBudget: 4000 },
    { id: 'cat-health', name: 'Зал / здоровье / уход', type: 'expense', scope: 'personal', color: '#f472b6', emoji: '🏋️', monthlyBudget: 7000 },
    { id: 'cat-clothes', name: 'Одежда / вещи', type: 'expense', scope: 'personal', color: '#a78bfa', emoji: '👟', monthlyBudget: 6000 },
    { id: 'cat-fun', name: 'Развлечения', type: 'expense', scope: 'personal', color: '#facc15', emoji: '🎮', monthlyBudget: 5000 },
    { id: 'cat-work-soft', name: 'ИИ / софт / прокси', type: 'expense', scope: 'work', color: '#6366f1', emoji: '⚡', monthlyBudget: 6000 },
    { id: 'cat-other-exp', name: 'Прочее', type: 'expense', scope: 'personal', color: '#94a3b8', emoji: '📦', monthlyBudget: 3000 },
    { id: 'cat-inc-clip', name: 'Клиппинг / Whop', type: 'income', scope: 'work', color: '#10b981', emoji: '🎬' },
    { id: 'cat-inc-freelance', name: 'Дизайн / монтаж / проекты', type: 'income', scope: 'work', color: '#22d3ee', emoji: '💻' },
    { id: 'cat-inc-other', name: 'Пенсия / переводы / прочее', type: 'income', scope: 'personal', color: '#818cf8', emoji: '💳' },
  ],
  transactions: [],
  recurring: [],
  goals: [],
};

export const DEFAULT_SETTINGS: AppSettings = {
  ratesToRub: {
    RUB: 1,
    USDT: 98,
    USD: 98,
    TON: 520,
    BTC: 9500000,
  },
  oneRepMaxes: {
    squat: 120,
    bench: 95,
    deadlift: 140,
    roundingStep: 2.5,
  },
  activeWeekId: 'm7-p2-w2',
  activeDayNumber: 1,
  bodyGoals: {
    targetWeightKg: 65,
    targetCalories: 2600,
    targetSteps: 10000,
    goalMode: 'bulk',
  },
  gistToken: '',
  gistId: '',
  lastSyncAt: null,
  monthlyIncomeGoal: 100000,
  hideBalances: false,
};

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function kvGet<T>(key: string): Promise<T | undefined> {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => resolve(req.result as T | undefined);
      req.onerror = () => reject(req.error);
    });
  } catch {
    const raw = localStorage.getItem(`${DB_NAME}:${key}`);
    return raw ? (JSON.parse(raw) as T) : undefined;
  }
}

async function kvSet<T>(key: string, value: T): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const req = tx.objectStore(STORE_NAME).put(value, key);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    localStorage.setItem(`${DB_NAME}:${key}`, JSON.stringify(value));
  }
}

export interface LoadedAppState {
  finance: FinanceState;
  workoutLogs: Record<string, WorkoutLog>;
  customWeeks: ProgramWeek[];
  programDb: ProgramsDatabase | null;
  bodyEntries: Record<string, BodyEntry>;
  settings: AppSettings;
}

export async function loadAllState(): Promise<LoadedAppState> {
  const [finance, workoutLogs, customWeeks, programDb, bodyEntries, settings] = await Promise.all([
    kvGet<FinanceState>('finance'),
    kvGet<Record<string, WorkoutLog>>('workoutLogs'),
    kvGet<ProgramWeek[]>('customWeeks'),
    kvGet<ProgramsDatabase>('programDb'),
    kvGet<Record<string, BodyEntry>>('bodyEntries'),
    kvGet<AppSettings>('settings'),
  ]);

  const mergedSettings: AppSettings = {
    ...DEFAULT_SETTINGS,
    ...(settings || {}),
    ratesToRub: { ...DEFAULT_SETTINGS.ratesToRub, ...(settings?.ratesToRub || {}) },
    oneRepMaxes: { ...DEFAULT_SETTINGS.oneRepMaxes, ...(settings?.oneRepMaxes || {}) },
    bodyGoals: { ...DEFAULT_SETTINGS.bodyGoals, ...(settings?.bodyGoals || {}) },
    monthlyIncomeGoal: settings?.monthlyIncomeGoal ?? DEFAULT_SETTINGS.monthlyIncomeGoal,
    hideBalances: settings?.hideBalances ?? false,
  };

  const mergedFinance: FinanceState = {
    ...(finance || DEFAULT_FINANCE),
    recurring: finance?.recurring ?? [],
    goals: finance?.goals ?? [],
  };

  return {
    finance: mergedFinance,
    workoutLogs: workoutLogs || {},
    customWeeks: customWeeks || [],
    programDb: programDb || null,
    bodyEntries: bodyEntries || {},
    settings: mergedSettings,
  };
}

export const saveFinance = (v: FinanceState) => kvSet('finance', v);
export const saveWorkoutLogs = (v: Record<string, WorkoutLog>) => kvSet('workoutLogs', v);
export const saveCustomWeeks = (v: ProgramWeek[]) => kvSet('customWeeks', v);
export const saveProgramDb = (v: ProgramsDatabase) => kvSet('programDb', v);
export const saveBodyEntries = (v: Record<string, BodyEntry>) => kvSet('bodyEntries', v);
export const saveSettings = (v: AppSettings) => kvSet('settings', v);

export async function restoreFullBackup(payload: AppBackupPayload): Promise<LoadedAppState> {
  const mergedSettings: AppSettings = {
    ...DEFAULT_SETTINGS,
    ...payload.settings,
    ratesToRub: { ...DEFAULT_SETTINGS.ratesToRub, ...(payload.settings?.ratesToRub || {}) },
    oneRepMaxes: { ...DEFAULT_SETTINGS.oneRepMaxes, ...(payload.settings?.oneRepMaxes || {}) },
    bodyGoals: { ...DEFAULT_SETTINGS.bodyGoals, ...(payload.settings?.bodyGoals || {}) },
    monthlyIncomeGoal: payload.settings?.monthlyIncomeGoal ?? DEFAULT_SETTINGS.monthlyIncomeGoal,
    hideBalances: payload.settings?.hideBalances ?? false,
  };
  const mergedFinance: FinanceState = {
    ...(payload.finance || DEFAULT_FINANCE),
    recurring: payload.finance?.recurring ?? [],
    goals: payload.finance?.goals ?? [],
  };
  const ops: Promise<void>[] = [
    saveFinance(mergedFinance),
    saveWorkoutLogs(payload.workoutLogs || {}),
    saveCustomWeeks(payload.customWeeks || []),
    saveBodyEntries(payload.bodyEntries || {}),
    saveSettings(mergedSettings),
  ];
  if (payload.programDb) {
    ops.push(saveProgramDb(payload.programDb));
  }
  await Promise.all(ops);
  const existingDb = payload.programDb ?? (await kvGet<ProgramsDatabase>('programDb')) ?? null;
  return {
    finance: mergedFinance,
    workoutLogs: payload.workoutLogs || {},
    customWeeks: payload.customWeeks || [],
    programDb: existingDb,
    bodyEntries: payload.bodyEntries || {},
    settings: mergedSettings,
  };
}

export function formatMoney(amount: number, currency: Currency = 'RUB'): string {
  const abs = Math.abs(amount);
  const sign = amount < 0 ? '−' : '';
  if (currency === 'RUB') {
    return `${sign}${Math.round(abs).toLocaleString('ru-RU')} ₽`;
  }
  if (currency === 'BTC') {
    return `${sign}${abs.toFixed(5)} BTC`;
  }
  const decimals = abs >= 100 ? 0 : 2;
  return `${sign}${abs.toLocaleString('ru-RU', { maximumFractionDigits: decimals })} ${currency}`;
}

export function todayIso(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
