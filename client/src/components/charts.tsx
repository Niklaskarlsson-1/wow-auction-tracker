import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { formatGold, type PricePoint } from '@ah/shared';
import { compact, formatDateTime, formatDay } from '../lib/format.ts';
import { Money } from './ui.tsx';

/** Rounds an axis to clean steps (1, 2, 2.5 or 5 × a power of ten), aiming for about `count` intervals. */
export function niceTicks(min: number, max: number, count = 5): number[] {
  if (min === max) return [min];
  const raw = (max - min) / count;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s >= raw)!;
  const ticks: number[] = [];
  for (let v = Math.ceil(min / step) * step; v <= max + 1e-9; v += step) ticks.push(Math.round(v));
  return ticks;
}

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

/**
 * Time-axis ticks on round local times: every 6 hours for a day or two, midnight for
 * a week, then weekly or fortnightly. Returns the tick times and how to label them.
 */
export function timeTicks(t0: number, t1: number): { ticks: number[]; unit: 'hour' | 'day' } {
  const span = t1 - t0;
  const ticks: number[] = [];
  if (span <= 2 * DAY_MS) {
    const d = new Date(t0);
    d.setMinutes(0, 0, 0);
    while (d.getHours() % 6 !== 0 || d.getTime() < t0) d.setHours(d.getHours() + 1);
    for (; d.getTime() <= t1; d.setHours(d.getHours() + 6)) ticks.push(d.getTime());
    return { ticks, unit: 'hour' };
  }
  const everyDays = span <= 8 * DAY_MS ? 1 : span <= 40 * DAY_MS ? 7 : 14;
  const d = new Date(t0);
  d.setHours(0, 0, 0, 0);
  if (d.getTime() < t0) d.setDate(d.getDate() + 1);
  for (; d.getTime() <= t1; d.setDate(d.getDate() + everyDays)) ticks.push(d.getTime());
  return { ticks, unit: 'day' };
}

/** Axis label for a copper value: gold above 1g, otherwise silver/copper. */
function axisGold(copper: number) {
  return copper >= 10_000 ? `${compact(copper / 10_000)}g` : formatGold(copper);
}

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(640);
  useEffect(() => {
    if (!ref.current || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.max(230, entry.contentRect.width)));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

// --- Sparkline ---------------------------------------------------------------

/** A tiny trend line for tables. Decorative: the numbers beside it carry the data. */
export function Sparkline({ values, width = 96, height = 28 }: { values: number[]; width?: number; height?: number }) {
  if (values.length < 2) return <svg width={width} height={height} aria-hidden />;
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const x = (i: number) => 2 + (i / (values.length - 1)) * (width - 4);
  const y = (v: number) => (hi === lo ? height / 2 : 3 + (1 - (v - lo) / (hi - lo)) * (height - 6));
  const d = values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('');
  return (
    <svg className="sparkline" width={width} height={height} aria-hidden>
      <path d={d} />
      <circle cx={x(values.length - 1)} cy={y(values[values.length - 1])} r={2.5} />
    </svg>
  );
}

// --- Price chart -------------------------------------------------------------

const HEIGHT = 300;
const PAD = { top: 16, right: 16, bottom: 28, left: 56 };
/** Smallest distance in pixels between two dates on the time axis. */
const MIN_TICK_GAP = 56;

/** Groups point indexes into runs without a longer pause than maxGap. */
export function splitAtGaps(times: number[], maxGap: number): number[][] {
  const runs: number[][] = [];
  times.forEach((t, i) => {
    if (i === 0 || t - times[i - 1] > maxGap) runs.push([i]);
    else runs[runs.length - 1].push(i);
  });
  return runs;
}

/**
 * Lowest price and market price over time. Two series, one axis (both are prices).
 * Hover, touch or the arrow keys move a crosshair with the exact values.
 * The line breaks where no price was stored for longer than maxGap (milliseconds).
 */
export function PriceChart({ points, maxGap }: { points: PricePoint[]; maxGap: number }) {
  const [wrapRef, width] = useWidth<HTMLDivElement>();
  const [active, setActive] = useState<number | null>(null);

  const geo = useMemo(() => {
    if (points.length === 0) return null;
    const times = points.map((p) => new Date(p.t).getTime());
    const t0 = times[0];
    const t1 = times[times.length - 1];
    const lo = Math.min(...points.map((p) => p.min));
    const hi = Math.max(...points.map((p) => p.market));
    const pad = (hi - lo) * 0.08 || hi * 0.05 || 1;
    const ticks = niceTicks(Math.max(0, lo - pad), hi + pad);
    const yMin = Math.min(ticks[0], lo - pad);
    const yMax = Math.max(ticks[ticks.length - 1], hi + pad);
    const innerW = width - PAD.left - PAD.right;
    const innerH = HEIGHT - PAD.top - PAD.bottom;
    const x = (t: number) => PAD.left + (t1 === t0 ? innerW / 2 : ((t - t0) / (t1 - t0)) * innerW);
    const y = (v: number) => PAD.top + (1 - (v - yMin) / (yMax - yMin)) * innerH;
    const segments = splitAtGaps(times, maxGap);
    const line = (key: 'min' | 'market') =>
      segments.map((seg) => seg.map((i, n) => `${n ? 'L' : 'M'}${x(times[i]).toFixed(1)},${y(points[i][key]).toFixed(1)}`).join('')).join('');
    // A point with gaps on both sides has no line, so it is drawn as a dot.
    const alone = segments.filter((seg) => seg.length === 1).map((seg) => seg[0]);
    const time = timeTicks(t0, t1);
    // Skip ticks that would crowd the chart edges or, on narrow screens, each other.
    const inside = time.ticks.filter((t) => x(t) > PAD.left + 18 && x(t) < width - PAD.right - 18);
    const every = inside.length > 1 ? Math.ceil(MIN_TICK_GAP / (x(inside[1]) - x(inside[0]))) : 1;
    const xTicks = inside.filter((_, i) => i % every === 0);
    return { times, x, y, ticks: ticks.filter((t) => t >= yMin && t <= yMax), xTicks, unit: time.unit, minPath: line('min'), marketPath: line('market'), alone, innerH };
  }, [points, width, maxGap]);

  if (!geo) return null;

  function pick(clientX: number, target: SVGSVGElement) {
    const rect = target.getBoundingClientRect();
    const px = ((clientX - rect.left) / rect.width) * width;
    let best = 0;
    for (let i = 1; i < geo!.times.length; i++) if (Math.abs(geo!.x(geo!.times[i]) - px) < Math.abs(geo!.x(geo!.times[best]) - px)) best = i;
    setActive(best);
  }

  function onKey(e: KeyboardEvent) {
    const last = points.length - 1;
    if (e.key === 'ArrowLeft') setActive((a) => Math.max(0, (a ?? last) - 1));
    else if (e.key === 'ArrowRight') setActive((a) => Math.min(last, (a ?? -1) + 1));
    else if (e.key === 'Home') setActive(0);
    else if (e.key === 'End') setActive(last);
    else if (e.key === 'Escape') setActive(null);
    else return;
    e.preventDefault();
  }

  const p = active !== null ? points[active] : null;
  const ax = active !== null ? geo.x(geo.times[active]) : 0;
  const last = points[points.length - 1];

  return (
    <div className="chart" ref={wrapRef}>
      <div className="legend" aria-hidden>
        <span>
          <i className="key s1" /> Lowest price
        </span>
        <span>
          <i className="key s2" /> Market price
        </span>
      </div>
      <div className="chart-plot">
        <svg
          width={width}
          height={HEIGHT}
          role="img"
          tabIndex={0}
          aria-label={`Price chart, ${points.length} points. Latest lowest price ${formatGold(last.min)}, market price ${formatGold(last.market)}. Use the arrow keys to read values.`}
          onPointerMove={(e: PointerEvent<SVGSVGElement>) => pick(e.clientX, e.currentTarget)}
          onPointerLeave={() => setActive(null)}
          onKeyDown={onKey}
          onBlur={() => setActive(null)}
        >
          {geo.ticks.map((t) => (
            <g key={t}>
              <line className="grid" x1={PAD.left} x2={width - PAD.right} y1={geo.y(t)} y2={geo.y(t)} />
              <text className="axis" x={PAD.left - 8} y={geo.y(t)} dy="0.32em" textAnchor="end">
                {axisGold(t)}
              </text>
            </g>
          ))}
          {geo.xTicks.map((t) => (
            <g key={t}>
              <line className="grid" x1={geo.x(t)} x2={geo.x(t)} y1={PAD.top + geo.innerH} y2={PAD.top + geo.innerH + 4} />
              <text className="axis" x={geo.x(t)} y={HEIGHT - 8} textAnchor="middle">
                {geo.unit === 'hour' ? new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : formatDay(new Date(t).toISOString())}
              </text>
            </g>
          ))}
          <path className="line s2" d={geo.marketPath} />
          <path className="line s1" d={geo.minPath} />
          {geo.alone.map((i) => (
            <circle key={i} className="dot s1" cx={geo.x(geo.times[i])} cy={geo.y(points[i].min)} r={2.5} />
          ))}
          <circle className="dot s1" cx={geo.x(geo.times[geo.times.length - 1])} cy={geo.y(last.min)} r={4} />
          {p && (
            <g className="crosshair">
              <line x1={ax} x2={ax} y1={PAD.top} y2={PAD.top + geo.innerH} />
              <circle className="dot s2" cx={ax} cy={geo.y(p.market)} r={4} />
              <circle className="dot s1" cx={ax} cy={geo.y(p.min)} r={4} />
            </g>
          )}
        </svg>
        {p && (
          <div className="tooltip" style={{ left: Math.min(Math.max(ax, 90), width - 90) }} role="status">
            <strong>{formatDateTime(p.t)}</strong>
            <span>
              <i className="key s1" /> Lowest <Money copper={p.min} />
            </span>
            <span>
              <i className="key s2" /> Market <Money copper={p.market} />
            </span>
            <span className="muted">{p.quantity.toLocaleString('en-US')} listed</span>
          </div>
        )}
      </div>
    </div>
  );
}
