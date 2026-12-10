import React, { useState } from 'react';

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
  onSelectSlice?: (id: string | null) => void;
}> = ({ slices, centerLabel, centerValue, onSelectSlice }) => {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const total = slices.reduce((s, x) => s + x.value, 0);
  const size = 172;
  const stroke = 22;
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;

  if (total <= 0) {
    return (
      <div className="flex h-40 w-40 items-center justify-center rounded-full border border-white/10 bg-white/[0.02] text-xs text-zinc-500">
        Нет трат
      </div>
    );
  }

  const activeSlice = slices.find((s) => s.id === selectedId) || null;
  let acc = 0;

  return (
    <div className="relative flex shrink-0 items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90 overflow-visible">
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
          const dash = Math.max(2, pct * circ - 2.5);
          const offset = -(acc * circ);
          acc += pct;
          const isSelected = selectedId === sl.id;
          const dimmed = selectedId !== null && !isSelected;
          return (
            <circle
              key={sl.id}
              cx={size / 2}
              cy={size / 2}
              r={r}
              fill="none"
              stroke={sl.color}
              strokeWidth={isSelected ? stroke + 4 : stroke}
              strokeDasharray={`${dash} ${circ}`}
              strokeDashoffset={offset}
              opacity={dimmed ? 0.32 : 1}
              className="cursor-pointer transition-all duration-200"
              onClick={() => {
                const next = isSelected ? null : sl.id;
                setSelectedId(next);
                onSelectSlice?.(next);
              }}
            />
          );
        })}
      </svg>
      <button
        type="button"
        onClick={() => {
          setSelectedId(null);
          onSelectSlice?.(null);
        }}
        className="absolute inset-4 flex flex-col items-center justify-center rounded-full px-3 text-center"
      >
        <span className="max-w-[96px] truncate text-[10px] font-medium text-zinc-400">
          {activeSlice ? activeSlice.label : centerLabel}
        </span>
        <span className="mt-0.5 text-sm font-bold tabular-nums text-white">
          {activeSlice ? `${Math.round(activeSlice.value).toLocaleString('ru-RU')} ₽` : centerValue}
        </span>
        {activeSlice && (
          <span className="text-[10px] font-semibold text-indigo-300">
            {Math.round((activeSlice.value / total) * 100)}%
          </span>
        )}
      </button>
    </div>
  );
};

export interface MonthlyBarItem {
  label: string;
  income: number;
  expense: number;
}

export const GroupedBarChart: React.FC<{ data: MonthlyBarItem[] }> = ({ data }) => {
  const [activeIdx, setActiveIdx] = useState<number>(Math.max(0, data.length - 1));
  const maxVal = Math.max(1000, ...data.flatMap((d) => [d.income, d.expense]));
  const height = 136;
  const barAreaH = 104;
  const selected = data[Math.min(activeIdx, data.length - 1)];

  return (
    <div className="w-full">
      {selected && (
        <div className="mb-3 flex items-center justify-between rounded-xl border border-white/5 bg-black/25 px-3 py-1.5 text-[11px]">
          <span className="font-semibold text-zinc-300">{selected.label}</span>
          <div className="flex items-center gap-3 tabular-nums">
            <span className="text-emerald-400">+{Math.round(selected.income).toLocaleString('ru-RU')} ₽</span>
            <span className="text-rose-400">−{Math.round(selected.expense).toLocaleString('ru-RU')} ₽</span>
            <span className={selected.income - selected.expense >= 0 ? 'text-zinc-200' : 'text-rose-300'}>
              {selected.income - selected.expense >= 0 ? '+' : ''}
              {Math.round(selected.income - selected.expense).toLocaleString('ru-RU')} ₽
            </span>
          </div>
        </div>
      )}

      <div className="flex items-end justify-between gap-2 px-1" style={{ height }}>
        {data.map((item, idx) => {
          const incH = Math.max(item.income > 0 ? 5 : 2, (item.income / maxVal) * barAreaH);
          const expH = Math.max(item.expense > 0 ? 5 : 2, (item.expense / maxVal) * barAreaH);
          const isSel = idx === Math.min(activeIdx, data.length - 1);
          return (
            <button
              key={item.label}
              type="button"
              onClick={() => setActiveIdx(idx)}
              className={`flex flex-1 flex-col items-center gap-1.5 rounded-xl py-1 transition ${
                isSel ? 'bg-white/[0.05]' : ''
              }`}
            >
              <div className="flex items-end gap-1" style={{ height: barAreaH }}>
                <div
                  className="w-3 rounded-t-md bg-gradient-to-t from-emerald-600 to-emerald-400 transition-all"
                  style={{ height: incH, opacity: item.income > 0 ? (isSel ? 1 : 0.72) : 0.2 }}
                />
                <div
                  className="w-3 rounded-t-md bg-gradient-to-t from-rose-600 to-rose-400 transition-all"
                  style={{ height: expH, opacity: item.expense > 0 ? (isSel ? 1 : 0.72) : 0.2 }}
                />
              </div>
              <span className={`text-[10px] ${isSel ? 'font-semibold text-white' : 'text-zinc-400'}`}>
                {item.label}
              </span>
            </button>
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
  targetValue?: number | null;
}> = ({ points, unit = 'кг', accentColor = '#818cf8', targetValue = null }) => {
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const vals = points.flatMap((p) => [p.raw, p.trend]).filter((v): v is number => v !== null);
  if (targetValue !== null && targetValue > 0 && vals.length > 0) {
    vals.push(targetValue);
  }

  if (vals.length === 0) {
    return (
      <div className="flex h-36 items-center justify-center rounded-xl border border-dashed border-white/10 text-xs text-zinc-500">
        Добавьте хотя бы пару замеров для графика
      </div>
    );
  }

  const w = 340;
  const h = 156;
  const padL = 38;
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

  const trendCoords: { x: number; y: number }[] = [];
  const trendPathParts: string[] = [];
  points.forEach((p, i) => {
    if (p.trend !== null) {
      const x = getX(i);
      const y = getY(p.trend);
      trendPathParts.push(`${trendCoords.length === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`);
      trendCoords.push({ x, y });
    }
  });
  const trendPath = trendPathParts.join(' ');
  const areaPath =
    trendCoords.length >= 2
      ? `${trendPath} L ${trendCoords[trendCoords.length - 1].x.toFixed(1)} ${(h - padB).toFixed(1)} L ${trendCoords[0].x.toFixed(1)} ${(h - padB).toFixed(1)} Z`
      : '';

  const midVal = (yMin + yMax) / 2;
  const gradId = `grad-${accentColor.replace('#', '')}`;
  const inspected = selectedIdx !== null ? points[selectedIdx] : null;

  return (
    <div className="space-y-1.5">
      {inspected && (
        <div className="flex items-center justify-between rounded-xl border border-white/10 bg-black/30 px-3 py-1 text-[11px]">
          <span className="font-medium text-zinc-400">{inspected.label}</span>
          <div className="flex items-center gap-3 tabular-nums">
            {inspected.raw !== null && (
              <span className="text-zinc-200">
                Замер: <b>{inspected.raw}</b> {unit}
              </span>
            )}
            {inspected.trend !== null && (
              <span style={{ color: accentColor }}>
                Тренд: <b>{inspected.trend.toFixed(1)}</b> {unit}
              </span>
            )}
          </div>
        </div>
      )}

      <svg viewBox={`0 0 ${w} ${h}`} className="w-full overflow-visible">
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={accentColor} stopOpacity="0.28" />
            <stop offset="100%" stopColor={accentColor} stopOpacity="0.0" />
          </linearGradient>
        </defs>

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

        {targetValue !== null && targetValue > 0 && (
          <g>
            <line
              x1={padL}
              y1={getY(targetValue)}
              x2={w - padR}
              y2={getY(targetValue)}
              stroke="#34d399"
              strokeOpacity={0.45}
              strokeDasharray="4 3"
            />
            <text
              x={w - padR}
              y={getY(targetValue) - 3}
              textAnchor="end"
              fontSize="8.5"
              fill="#34d399"
              opacity={0.85}
            >
              Цель {targetValue}
            </text>
          </g>
        )}

        {areaPath && <path d={areaPath} fill={`url(#${gradId})`} />}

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
            <g
              key={i}
              className="cursor-pointer"
              onClick={() => setSelectedIdx(selectedIdx === i ? null : i)}
            >
              <circle cx={getX(i)} cy={getY(p.raw)} r={9} fill="transparent" />
              <circle
                cx={getX(i)}
                cy={getY(p.raw)}
                r={selectedIdx === i ? 4.5 : points.length > 35 ? 2 : 3}
                fill={selectedIdx === i ? accentColor : '#e4e4e7'}
                stroke={selectedIdx === i ? '#ffffff' : 'none'}
                strokeWidth={1.5}
                opacity={selectedIdx === i ? 1 : 0.8}
              />
            </g>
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
    </div>
  );
};

export const DailyBarsChart: React.FC<{
  items: { label: string; value: number | null }[];
  target?: number;
  color?: string;
  unit?: string;
}> = ({ items, target, color = '#34d399', unit = '' }) => {
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const vals = items.map((i) => i.value ?? 0);
  const maxVal = Math.max(target || 1, ...vals, 1);
  const h = 96;
  const active = selectedIdx !== null ? items[selectedIdx] : null;

  return (
    <div className="relative w-full">
      {active && (
        <div className="mb-1 flex items-center justify-between text-[10px] text-zinc-300">
          <span>День {active.label}</span>
          <span className="font-semibold tabular-nums" style={{ color }}>
            {active.value !== null ? `${active.value.toLocaleString('ru-RU')} ${unit}` : 'нет данных'}
          </span>
        </div>
      )}
      {target && target > 0 && (
        <div
          className="pointer-events-none absolute left-0 right-0 border-t border-dashed border-white/25"
          style={{ bottom: `${Math.min(92, (target / maxVal) * 72) + 18}px` }}
        />
      )}
      <div className="flex items-end gap-1 pt-2" style={{ height: h }}>
        {items.map((it, idx) => {
          const v = it.value ?? 0;
          const barH = v > 0 ? Math.max(4, (v / maxVal) * 72) : 3;
          const isSel = selectedIdx === idx;
          return (
            <button
              key={idx}
              type="button"
              onClick={() => setSelectedIdx(isSel ? null : idx)}
              className="flex flex-1 flex-col items-center gap-1"
            >
              <div
                className="w-full max-w-[14px] rounded-t-md transition-all"
                style={{
                  height: barH,
                  backgroundColor: v > 0 ? color : 'rgba(255,255,255,0.08)',
                  opacity: isSel ? 1 : v > 0 ? 0.85 : 0.35,
                  boxShadow: isSel && v > 0 ? `0 0 10px ${color}66` : 'none',
                }}
              />
            </button>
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

export const ProgressRing: React.FC<{
  value: number;
  max: number;
  size?: number;
  stroke?: number;
  color?: string;
  label?: string;
  sublabel?: string;
}> = ({ value, max, size = 68, stroke = 6, color = '#818cf8', label, sublabel }) => {
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const pct = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
  const dash = pct * circ;

  return (
    <div className="relative flex shrink-0 items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="rgba(255,255,255,0.08)"
          strokeWidth={stroke}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeDasharray={`${dash} ${circ}`}
          strokeLinecap="round"
          className="transition-all duration-300"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        {label && <span className="text-[11px] font-bold tabular-nums text-white">{label}</span>}
        {sublabel && <span className="text-[8.5px] text-zinc-400">{sublabel}</span>}
      </div>
    </div>
  );
};
