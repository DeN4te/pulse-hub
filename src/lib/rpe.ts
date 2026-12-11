import type { BaseLift } from '../types';

// Exact RPE -> % of 1RM lookup table from Kasparov's "Братство Протрузии" PDFs
export const RPE_VALUES = [10, 9.5, 9, 8.5, 8, 7.5, 7, 6.5] as const;
export const RPE_REPS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const;

export const RPE_TABLE: Record<number, number[]> = {
  10:  [100.0, 95.5, 92.2, 89.2, 86.3, 83.7, 81.1, 78.6, 76.2, 73.9, 70.7, 68.0],
  9.5: [97.8,  93.9, 90.7, 87.8, 85.0, 82.4, 79.9, 77.4, 75.1, 72.3, 69.4, 66.7],
  9:   [95.5,  92.2, 89.2, 86.3, 83.7, 81.1, 78.6, 76.2, 73.9, 70.7, 68.0, 65.3],
  8.5: [93.9,  90.7, 87.8, 85.0, 82.4, 79.9, 77.4, 75.1, 72.3, 69.4, 66.7, 64.0],
  8:   [92.2,  89.2, 86.3, 83.7, 81.1, 78.6, 76.2, 73.9, 70.7, 68.0, 65.3, 62.6],
  7.5: [90.7,  87.8, 85.0, 82.4, 79.9, 77.4, 75.1, 72.3, 69.4, 66.7, 64.0, 61.3],
  7:   [89.2,  86.3, 83.7, 81.1, 78.6, 76.2, 73.9, 70.7, 68.0, 65.3, 62.6, 59.9],
  6.5: [87.8,  85.0, 82.4, 79.9, 77.4, 75.1, 72.3, 69.4, 66.7, 64.0, 61.3, 58.6],
};

export function roundWeight(kg: number, step: 2.5 | 1.25 = 2.5): number {
  return Math.round(kg / step) * step;
}

export function calcTargetWeight(oneRM: number, percent: number, step: 2.5 | 1.25 = 2.5): number {
  if (!oneRM || !percent) return 0;
  return roundWeight((oneRM * percent) / 100, step);
}

export function getPercentFromRpe(reps: number, rpe: number): number | null {
  const clampedReps = Math.min(12, Math.max(1, Math.round(reps)));
  // Snap RPE to nearest 0.5 in [6.5, 10]
  const snappedRpe = Math.min(10, Math.max(6.5, Math.round(rpe * 2) / 2));
  const row = RPE_TABLE[snappedRpe];
  if (!row) return null;
  return row[clampedReps - 1] ?? null;
}

export function calcWeightFromRpe(
  oneRM: number,
  reps: number,
  rpe: number,
  step: 2.5 | 1.25 = 2.5
): number {
  const pct = getPercentFromRpe(reps, rpe);
  if (!pct || !oneRM) return 0;
  return calcTargetWeight(oneRM, pct, step);
}

export function estimateE1RM(weight: number, reps: number, rpe?: number): number {
  if (weight <= 0 || reps <= 0) return 0;
  if (reps === 1 && (!rpe || rpe >= 10)) return weight;
  if (reps <= 12) {
    const pct = getPercentFromRpe(reps, rpe ?? 10);
    if (pct && pct > 0) {
      return Math.round((weight / (pct / 100)) * 10) / 10;
    }
  }
  const rir = rpe ? Math.max(0, 10 - rpe) : 0;
  return Math.round(weight * (1 + (reps + rir) / 30) * 10) / 10;
}

export interface WarmupStep {
  weight: number;
  reps: number;
}

/**
 * Generates warm-up progression following Kasparov's PDF rule:
 * - Bar 20kg x 10
 * - For 1-3 working reps: use same reps in warmups
 * - For 4+ working reps: use 1/2 of working reps in warmups
 */
export function generateWarmupSets(
  workingWeight: number,
  workingRepsStr: string,
  step: 2.5 | 1.25 = 2.5
): WarmupStep[] {
  const m = workingRepsStr.match(/\d+/);
  const workingReps = m ? parseInt(m[0], 10) : 5;
  const warmupReps = workingReps <= 3 ? workingReps : Math.max(2, Math.round(workingReps / 2));

  if (workingWeight <= 25) {
    return [{ weight: 20, reps: Math.max(8, warmupReps) }];
  }

  const sets: WarmupStep[] = [{ weight: 20, reps: 10 }];
  const fractions =
    workingWeight >= 120
      ? [0.4, 0.6, 0.75, 0.88]
      : workingWeight >= 75
        ? [0.45, 0.68, 0.85]
        : [0.55, 0.8];

  for (const frac of fractions) {
    const w = roundWeight(workingWeight * frac, step);
    if (w > sets[sets.length - 1].weight && w < workingWeight) {
      sets.push({ weight: w, reps: warmupReps });
    }
  }
  return sets;
}

export function parseFirstRepCount(repsStr: string): number {
  const m = repsStr.match(/\d+/);
  return m ? parseInt(m[0], 10) : 5;
}

export interface VariationEstimate {
  factor: number;
  isVariation: boolean;
  label: string | null;
}

const VARIATION_RULES: { patterns: string[]; factor: number; label: string }[] = [
  { patterns: ['узким хват', 'узикм хват'], factor: 0.9, label: 'узкий хват' },
  { patterns: ['обратным хват'], factor: 0.8, label: 'обратный хват' },
  { patterns: ['ногами на лавку', 'ноги на лавку'], factor: 0.88, label: 'ноги на лавке' },
  { patterns: ['средним хват'], factor: 0.95, label: 'средний хват' },
  { patterns: ['паузой', 'пауза'], factor: 0.94, label: 'с паузой' },
  { patterns: ['медленной эксцентрикой'], factor: 0.88, label: 'медленная эксцентрика' },
  { patterns: ['с резиной', 'с цепями'], factor: 0.85, label: 'с резиной/цепями' },
  { patterns: ['до колена', 'из ямы', 'с плинтов'], factor: 0.92, label: 'вариация амплитуды' },
];

export function getVariationEstimate(exerciseName: string): VariationEstimate {
  const low = exerciseName.toLowerCase();
  let factor = 1.0;
  const labels: string[] = [];

  for (const rule of VARIATION_RULES) {
    if (rule.patterns.some((p) => low.includes(p))) {
      factor *= rule.factor;
      labels.push(rule.label);
    }
  }

  const clamped = Math.round(Math.min(1.0, Math.max(0.7, factor)) * 100) / 100;
  return {
    factor: clamped,
    isVariation: clamped < 0.995,
    label: labels.length > 0 ? labels.join(', ') : null,
  };
}

const COMMON_VARIATION_MODIFIERS = [
  '+',
  'двусет',
  'пауз',
  'эксцентрик',
  'негативн',
  'динамич',
  'на скорость',
  'резин',
  'цеп',
];

const LIFT_VARIATION_MODIFIERS: Record<BaseLift, string[]> = {
  bench: [
    'узким',
    'узикм',
    'обратным',
    'средним',
    'широким',
    'ногами',
    'ноги',
    'наклон',
    'гантел',
    'собственным весом',
    'бруск',
    'доск',
    'слингшот',
  ],
  squat: ['фронтальн', 'ящик', 'узкой', 'широкой', 'глубок', 'гоблет', 'без остановки', 'скамь'],
  deadlift: ['дефицит', 'плинт', 'до колена', 'ямы', 'широким хват', 'румынск'],
};

export function isMainCompetitionLift(exerciseName: string, baseLift: BaseLift | null): boolean {
  if (!baseLift) return false;
  const low = exerciseName.toLowerCase();
  if (COMMON_VARIATION_MODIFIERS.some((kw) => low.includes(kw))) return false;
  if (LIFT_VARIATION_MODIFIERS[baseLift].some((kw) => low.includes(kw))) return false;
  return true;
}

