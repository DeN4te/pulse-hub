import { BodyEntry, BodyGoalMode } from '../types';

export interface RollingPoint {
  date: string;
  weightKg: number | null;
  trendKg: number | null;
  calories: number | null;
  steps: number | null;
}

export function computeRollingSeries(entriesMap: Record<string, BodyEntry>): RollingPoint[] {
  const sorted = Object.values(entriesMap).sort((a, b) => a.date.localeCompare(b.date));
  const result: RollingPoint[] = [];

  for (let i = 0; i < sorted.length; i++) {
    const cur = sorted[i];
    const curTime = new Date(cur.date + 'T00:00:00').getTime();
    // 7-day rolling average (from curDate - 6 days .. curDate)
    const windowWeights: number[] = [];
    for (let j = i; j >= 0; j--) {
      const jt = new Date(sorted[j].date + 'T00:00:00').getTime();
      const diffDays = (curTime - jt) / 86400000;
      if (diffDays > 6.5) break;
      if (sorted[j].weightKg !== null && sorted[j].weightKg! > 0) {
        windowWeights.push(sorted[j].weightKg!);
      }
    }
    const trendKg =
      windowWeights.length > 0
        ? Math.round((windowWeights.reduce((s, v) => s + v, 0) / windowWeights.length) * 100) / 100
        : null;

    result.push({
      date: cur.date,
      weightKg: cur.weightKg,
      trendKg,
      calories: cur.calories,
      steps: cur.steps,
    });
  }
  return result;
}

export interface AdaptiveTdeeSummary {
  pairedDays: number;
  avgCalories7d: number | null;
  avgCalories14d: number | null;
  avgSteps7d: number | null;
  avgSteps14d: number | null;
  latestWeight: number | null;
  latestTrendWeight: number | null;
  weeklyDeltaKg: number | null;
  estimatedTdee: number | null;
  recommendedCalories: number | null;
}

function avg(nums: number[]): number | null {
  if (!nums.length) return null;
  return nums.reduce((s, v) => s + v, 0) / nums.length;
}

export function computeAdaptiveTdee(
  entriesMap: Record<string, BodyEntry>,
  goalMode: BodyGoalMode
): AdaptiveTdeeSummary {
  const series = computeRollingSeries(entriesMap);
  if (series.length === 0) {
    return {
      pairedDays: 0,
      avgCalories7d: null,
      avgCalories14d: null,
      avgSteps7d: null,
      avgSteps14d: null,
      latestWeight: null,
      latestTrendWeight: null,
      weeklyDeltaKg: null,
      estimatedTdee: null,
      recommendedCalories: null,
    };
  }

  const latest = series[series.length - 1];
  const latestTime = new Date(latest.date + 'T00:00:00').getTime();

  const last7 = series.filter((p) => (latestTime - new Date(p.date + 'T00:00:00').getTime()) / 86400000 <= 6.5);
  const last14 = series.filter((p) => (latestTime - new Date(p.date + 'T00:00:00').getTime()) / 86400000 <= 13.5);
  const last21 = series.filter((p) => (latestTime - new Date(p.date + 'T00:00:00').getTime()) / 86400000 <= 20.5);

  const avgCal7 = avg(last7.map((p) => p.calories).filter((v): v is number => v !== null && v > 0));
  const avgCal14 = avg(last14.map((p) => p.calories).filter((v): v is number => v !== null && v > 0));
  const avgSteps7 = avg(last7.map((p) => p.steps).filter((v): v is number => v !== null && v >= 0));
  const avgSteps14 = avg(last14.map((p) => p.steps).filter((v): v is number => v !== null && v >= 0));

  const latestWeightPoint = [...series].reverse().find((p) => p.weightKg !== null);
  const latestTrendPoint = [...series].reverse().find((p) => p.trendKg !== null);

  const pairedDays = last21.filter(
    (p) => p.weightKg !== null && p.weightKg > 0 && p.calories !== null && p.calories > 0
  ).length;

  let weeklyDeltaKg: number | null = null;
  let estimatedTdee: number | null = null;

  // Compute trend delta over >= 7 days span if available
  const trendWindow = last21.filter((p) => p.trendKg !== null);
  if (trendWindow.length >= 2) {
    const firstT = trendWindow[0];
    const lastT = trendWindow[trendWindow.length - 1];
    const spanDays =
      (new Date(lastT.date + 'T00:00:00').getTime() - new Date(firstT.date + 'T00:00:00').getTime()) / 86400000;
    if (spanDays >= 6 && firstT.trendKg !== null && lastT.trendKg !== null) {
      const deltaKg = lastT.trendKg - firstT.trendKg;
      weeklyDeltaKg = Math.round(((deltaKg / spanDays) * 7) * 100) / 100;

      const intakeAvg = avg(
        trendWindow.map((p) => p.calories).filter((v): v is number => v !== null && v > 0)
      );
      if (intakeAvg && pairedDays >= 7) {
        // 1 kg body tissue change ~ 7700 kcal
        const dailySurplus = (deltaKg * 7700) / spanDays;
        const rawTdee = intakeAvg - dailySurplus;
        // Sanity clamp to avoid noise spikes on very short windows
        if (rawTdee >= 1200 && rawTdee <= 5500) {
          estimatedTdee = Math.round(rawTdee);
        }
      }
    }
  }

  let recommendedCalories: number | null = null;
  if (estimatedTdee !== null) {
    const offset = goalMode === 'bulk' ? 200 : goalMode === 'cut' ? -350 : 0;
    recommendedCalories = Math.round((estimatedTdee + offset) / 10) * 10;
  }

  return {
    pairedDays,
    avgCalories7d: avgCal7 !== null ? Math.round(avgCal7) : null,
    avgCalories14d: avgCal14 !== null ? Math.round(avgCal14) : null,
    avgSteps7d: avgSteps7 !== null ? Math.round(avgSteps7) : null,
    avgSteps14d: avgSteps14 !== null ? Math.round(avgSteps14) : null,
    latestWeight: latestWeightPoint?.weightKg ?? null,
    latestTrendWeight: latestTrendPoint?.trendKg ?? null,
    weeklyDeltaKg,
    estimatedTdee,
    recommendedCalories,
  };
}
