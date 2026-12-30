import type { HourPrice } from '@ah/shared';

export interface TimeGroup {
  label: string;
  /** Typical (median) lowest price, or null without any price checks. */
  price: number | null;
  count: number;
}

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const PARTS = ['Night, 00–06', 'Morning, 06–12', 'Afternoon, 12–18', 'Evening, 18–24'];

/** Moves UTC weekday and hour into the viewer's own time zone. */
export function toLocal(hours: HourPrice[], offsetMinutes = -new Date().getTimezoneOffset()): HourPrice[] {
  const shift = Math.round(offsetMinutes / 60);
  return hours.map((c) => {
    const total = (c.weekday - 1) * 24 + c.hour + shift;
    const wrapped = ((total % 168) + 168) % 168;
    return { ...c, weekday: Math.floor(wrapped / 24) + 1, hour: wrapped % 24 };
  });
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function group(labels: string[], hours: HourPrice[], indexOf: (h: HourPrice) => number): TimeGroup[] {
  return labels.map((label, i) => {
    const own = hours.filter((h) => indexOf(h) === i);
    const count = own.reduce((sum, h) => sum + h.count, 0);
    // Median rather than mean, so one short price spike doesn't make a whole weekday look expensive.
    // Weighted, so an hour with three price checks counts three times as much as one with a single check.
    return { label, count, price: count ? median(own.flatMap((h) => Array<number>(h.count).fill(h.avgMin))) : null };
  });
}

/**
 * Prices are fetched a few times a day, so single hours of the week have one or two values each,
 * which says nothing. Days and quarters of a day collect enough to compare.
 */
export function buyTimes(hours: HourPrice[]) {
  const local = toLocal(hours);
  return {
    days: group(DAYS, local, (h) => h.weekday - 1),
    parts: group(PARTS, local, (h) => Math.floor(h.hour / 6)),
    checks: hours.reduce((sum, h) => sum + h.count, 0),
  };
}

/** Every group needs a few price checks before they are compared. */
export const enoughData = (groups: TimeGroup[]) => groups.every((g) => g.count >= 3);

/** The plain average of the groups that have a price. */
export function average(groups: TimeGroup[]): number {
  const known = groups.filter((g) => g.price !== null);
  return known.reduce((sum, g) => sum + g.price!, 0) / known.length;
}

/** The cheapest group and how far below the average it is, or null when the groups are about the same. */
export function cheapest(groups: TimeGroup[]): { label: string; below: number } | null {
  const known = groups.filter((g) => g.price !== null);
  if (known.length < 2) return null;
  const best = known.reduce((a, b) => (b.price! < a.price! ? b : a));
  const below = Math.round((1 - best.price! / average(groups)) * 100);
  return below >= 2 ? { label: best.label, below } : null;
}
