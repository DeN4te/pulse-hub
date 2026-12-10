export type Currency = 'RUB' | 'USDT' | 'USD' | 'TON' | 'BTC';

export interface Account {
  id: string;
  name: string;
  type: 'card' | 'cash' | 'crypto';
  currency: Currency;
  balance: number;
  color: string;
}

export type TransactionType = 'expense' | 'income' | 'transfer';
export type ExpenseScope = 'personal' | 'work';

export interface Category {
  id: string;
  name: string;
  type: 'expense' | 'income';
  scope: ExpenseScope;
  color: string;
  emoji: string;
  monthlyBudget?: number; // in RUB
}

export interface Transaction {
  id: string;
  type: TransactionType;
  amount: number; // in source account currency
  currency: Currency;
  amountRub: number; // RUB equivalent at time of transaction
  accountId: string;
  toAccountId?: string; // for transfer
  toAmount?: number; // for cross-currency transfer
  categoryId?: string;
  scope: ExpenseScope;
  date: string; // YYYY-MM-DD
  note: string;
  createdAt: string;
}

export interface RecurringPayment {
  id: string;
  name: string;
  amount: number;
  currency: Currency;
  accountId: string;
  categoryId: string;
  scope: ExpenseScope;
  dayOfMonth: number;
  emoji: string;
}

export interface SavingsGoal {
  id: string;
  name: string;
  targetRub: number;
  currentRub: number;
  emoji: string;
  color: string;
}

export interface FinanceState {
  accounts: Account[];
  categories: Category[];
  transactions: Transaction[];
  recurring?: RecurringPayment[];
  goals?: SavingsGoal[];
}

export type BaseLift = 'squat' | 'bench' | 'deadlift';

export interface MainExercise {
  id: string;
  raw: string;
  name: string;
  sets: number;
  reps: string;
  notes: string;
  prescriptionType: 'percent' | 'rpe' | 'none';
  percents: number[];
  rpes: number[];
  baseLift: BaseLift | null;
}

export interface HypertrophyExercise {
  id: string;
  raw: string;
  name: string;
  sets: number;
  reps: string;
  rpe: number | null;
  notes: string;
}

export interface WorkoutDay {
  dayNumber: number;
  warmup: {
    rounds: number;
    items: string[];
  };
  main: MainExercise[];
  mainCallouts: string[];
  hypertrophy: HypertrophyExercise[];
  hypertrophyCallouts: string[];
}

export interface ProgramWeek {
  id: string;
  macrocycle: number;
  part: number;
  week: number;
  title: string;
  shortTitle: string;
  sourceFile: string;
  isArchived: boolean;
  annotations: string[];
  days: WorkoutDay[];
  isCustom?: boolean;
}

export interface BonusWorkout {
  id: string;
  title: string;
  subtitle: string;
  sourceFile: string;
  hypertrophy: HypertrophyExercise[];
  lfk: string[];
  annotations: string[];
}

export interface ProgramsDatabase {
  generatedAt: string;
  defaultActiveWeekId: string;
  stats: {
    totalWeeks: number;
    archivedWeeks: number;
    activeWeeks: number;
    bonusCount: number;
  };
  weeks: ProgramWeek[];
  bonusWorkouts: BonusWorkout[];
}

export interface LoggedSet {
  setIndex: number;
  weight: string;
  reps: string;
  rpe: string;
  done: boolean;
}

export interface WorkoutLog {
  id: string; // e.g. `${weekId}-d${dayNumber}` or `bonus-hangover-${date}`
  weekId: string;
  dayNumber: number;
  date: string; // YYYY-MM-DD
  completed: boolean;
  warmupDoneRounds: number[];
  setsByExercise: Record<string, LoggedSet[]>;
  durationMin?: number;
  tonnageKg?: number;
  note?: string;
  updatedAt: string;
}

export interface BodyEntry {
  date: string; // YYYY-MM-DD (primary key)
  weightKg: number | null;
  calories: number | null;
  steps: number | null;
  waistCm?: number | null;
  sleepHours?: number | null;
  energy?: number | null;
  note?: string;
}

export interface OneRepMaxes {
  squat: number;
  bench: number;
  deadlift: number;
  roundingStep: 2.5 | 1.25;
}

export type BodyGoalMode = 'cut' | 'maintain' | 'bulk';

export interface AppSettings {
  ratesToRub: Record<Currency, number>;
  oneRepMaxes: OneRepMaxes;
  activeWeekId: string;
  activeDayNumber: number;
  bodyGoals: {
    targetWeightKg: number;
    targetCalories: number;
    targetSteps: number;
    goalMode: BodyGoalMode;
  };
  gistToken: string;
  gistId: string;
  lastSyncAt: string | null;
  monthlyIncomeGoal?: number;
  hideBalances?: boolean;
}

export interface AppBackupPayload {
  version: number;
  exportedAt: string;
  finance: FinanceState;
  workoutLogs: Record<string, WorkoutLog>;
  customWeeks: ProgramWeek[];
  programDb?: ProgramsDatabase | null;
  bodyEntries: Record<string, BodyEntry>;
  settings: AppSettings;
}
