import React from 'react';

export interface DonutSlice {
  id: string;
  label: string;
  value: number;
  color: string;
}

export const DonutChart: React.FC<{
  slices: DonutSlice[];
  centerLabel?: string;
  centerValue?: string;
}> = ({ slices, centerLabel, centerValue }) => {
  const total = slices.reduce((s, x) => s + x.value, 0);
  const size = 160;
  const stroke = 20;
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;

  if (total <= 0) {
    return (
      <div className="flex h-40 w-40 items-center justify-center rounded-full border border-white/10 text-xs text-zinc-500">
        Нет данных
      </div>
    );
  }

  let acc = 0;
  return (
    <div className="relative flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="rgba(255,255,255,0.06)"
          strokeWidth={stroke}
        />
        {slices.map((sl) => {
          const pct = sl.value / total;
          const dash = Math.max(2, pct * circ - 2);
          const offset = -(acc * circ);
          acc += pct;
          return (
            <circle
              key={sl.id}
              cx={size / 2}
              cy={size / 2}
              r={r}
              fill="none"
              stroke={sl.color}
              strokeWidth={stroke}
              strokeDasharray={`${dash} ${circ}`}
              strokeDashoffset={offset}
              strokeLinecap="butt"
            />
          );
        })}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-4">
        {centerLabel && <span className="text-[11px] text-zinc-400">{centerLabel}</span>}
        {centerValue && <span className="text-sm font-semibold tabular-nums text-white">{centerValue}</span>}
      </div>
    </div>
  );
};

export interface MonthlyBarItem {
  label: string;
  income: number;
  expense: number;
}

export const GroupedBarChart: React.FC<{ data: MonthlyBarItem[] }> = ({ data }) => {
  const maxVal = Math.max(1000, ...data.flatMap((d) => [d.income, d.expense]));
  const height = 140;
  const barAreaH = 110;

  return (
    <div className="w-full">
      <div className="flex items-end justify-between gap-2 px-1" style={{ height }}>
        {data.map((item) => {
          const incH = Math.max(item.income > 0 ? 4 : 0, (item.income / maxVal) * barAreaH);
          const expH = Math.max(item.expense > 0 ? 4 : 0, (item.expense / maxVal) * barAreaH);
          return (
            <div key={item.label} className="flex flex-1 flex-col items-center gap-1.5">
              <div className="flex items-end gap-1" style={{ height: barAreaH }}>
                <div
                  className="w-3 rounded-t bg-emerald-400/90 transition-all"
                  style={{ height: incH }}
                  title={`Доход: ${Math.round(item.income).toLocaleString('ru-RU')} ₽`}
                />
                <div
                  className="w-3 rounded-t bg-rose-400/90 transition-all"
                  style={{ height: expH }}
                  title={`Расход: ${Math.round(item.expense).toLocaleString('ru-RU')} ₽`}
                />
              </div>
              <span className="text-[10px] text-zinc-400">{item.label}</span>
            </div>
          );
        })}
      </div>
      <div className="mt-2 flex items-center justify-center gap-4 text-[11px] text-zinc-400">
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-emerald-400" /> Доходы
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-rose-400" /> Расходы
        </span>
      </div>
    </div>
  );
};

export interface TrendPoint {
  label: string;
  raw: number | null;
  trend: number | null;
}

export const LineTrendChart: React.FC<{
  points: TrendPoint[];
  unit?: string;
  accentColor?: string;
}> = ({ points, unit = 'кг', accentColor = '#6d6aff' }) => {
  const vals = points.flatMap((p) => [p.raw, p.trend]).filter((v): v is number => v !== null);
  if (vals.length === 0) {
    return (
      <div className="flex h-36 items-center justify-center text-xs text-zinc-500">
        Добавьте хотя бы пару замеров для графика
      </div>
    );
  }

  const w = 340;
  const h = 150;
  const padL = 36;
  const padR = 12;
  const padT = 14;
  const padB = 22;

  const minV = Math.min(...vals);
  const maxV = Math.max(...vals);
  const span = Math.max(0.5, maxV - minV);
  const yMin = minV - span * 0.12;
  const yMax = maxV + span * 0.12;

  const getX = (idx: number) =>
    points.length <= 1 ? (w + padL - padR) / 2 : padL + (idx / (points.length - 1)) * (w - padL - padR);
  const getY = (val: number) => padT + (1 - (val - yMin) / (yMax - yMin)) * (h - padT - padB);

  const trendPath = points
    .map((p, i) => (p.trend !== null ? `${i === 0 || points.slice(0, i).every((x) => x.trend === null) ? 'M' : 'L'} ${getX(i).toFixed(1)} ${getY(p.trend).toFixed(1)}` : ''))
    .filter(Boolean)
    .join(' ');

  const midVal = (yMin + yMax) / 2;

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full overflow-visible">
      {[yMax, midVal, yMin].map((v, idx) => {
        const y = getY(v);
        return (
          <g key={idx}>
            <line x1={padL} y1={y} x2={w - padR} y2={y} stroke="rgba(255,255,255,0.06)" strokeDasharray="3 3" />
            <text x={padL - 5} y={y + 3} textAnchor="end" fontSize="9" fill="#71717a">
              {v.toFixed(1)}
            </text>
          </g>
        );
      })}

      {trendPath && (
        <path
          d={trendPath}
          fill="none"
          stroke={accentColor}
          strokeWidth={2.5}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}

      {points.map((p, i) =>
        p.raw !== null ? (
          <circle
            key={i}
            cx={getX(i)}
            cy={getY(p.raw)}
            r={points.length > 35 ? 2 : 3}
            fill="#e4e4e7"
            opacity={0.75}
          >
            <title>{`${p.label}: ${p.raw} ${unit}`}</title>
          </circle>
        ) : null
      )}

      {points.length > 0 && (
        <>
          <text x={padL} y={h - 4} fontSize="9" fill="#71717a">
            {points[0].label}
          </text>
          <text x={w - padR} y={h - 4} textAnchor="end" fontSize="9" fill="#71717a">
            {points[points.length - 1].label}
          </text>
        </>
      )}
    </svg>
  );
};

export const DailyBarsChart: React.FC<{
  items: { label: string; value: number | null }[];
  target?: number;
  color?: string;
  unit?: string;
}> = ({ items, target, color = '#34d399', unit = '' }) => {
  const vals = items.map((i) => i.value ?? 0);
  const maxVal = Math.max(target || 1, ...vals, 1);
  const h = 92;

  return (
    <div className="relative w-full">
      {target && target > 0 && (
        <div
          className="pointer-events-none absolute left-0 right-0 border-t border-dashed border-white/25"
          style={{ bottom: `${Math.min(95, (target / maxVal) * 76) + 16}px` }}
        />
      )}
      <div className="flex items-end gap-1 pt-2" style={{ height: h }}>
        {items.map((it, idx) => {
          const v = it.value ?? 0;
          const barH = v > 0 ? Math.max(4, (v / maxVal) * 72) : 2;
          return (
            <div key={idx} className="flex flex-1 flex-col items-center gap-1">
              <div
                className="w-full max-w-[14px] rounded-t transition-all"
                style={{
                  height: barH,
                  backgroundColor: v > 0 ? color : 'rgba(255,255,255,0.08)',
                  opacity: v > 0 ? 0.9 : 0.4,
                }}
                title={`${it.label}: ${v.toLocaleString('ru-RU')} ${unit}`}
              />
            </div>
          );
        })}
      </div>
      {items.length > 0 && (
        <div className="mt-1 flex justify-between text-[9px] text-zinc-500">
          <span>{items[0].label}</span>
          <span>{items[items.length - 1].label}</span>
        </div>
      )}
    </div>
  );
};
