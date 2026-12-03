/**
 * Trend windows: which buckets a trend series is folded into.
 *
 * A rolling `days=N` window is always daily (the heatmap asks for 182 days
 * and needs every day). `days=all` spans the whole ledger — the earliest
 * record's local day through today — and picks its bucket size from the
 * span so the chart stays readable: up to 120 local days daily, up to 540
 * weekly (ISO weeks, Monday-first, like the heatmap), longer monthly
 * (calendar months).
 *
 * Buckets tile the window contiguously in LOCAL calendar days (the same
 * rule that buckets `daily_stats`), stepping by `setDate` so a DST
 * transition never tears a day in two. Edge buckets are clamped to the
 * window: the first starts at the earliest record's day, the last ends
 * today — a drill-down never sends a future date, and the union of every
 * bucket is exactly the window.
 */

import type { TrendGranularity } from './types.js';

/** One bucket: its first local day and inclusive epoch-ms bounds. */
export interface TrendBucket {
  /** `YYYY-MM-DD` of the bucket's first day (a partial first bucket starts at the window's first day). */
  day: string;
  from: number;
  to: number;
}

export interface TrendWindowPlan {
  granularity: TrendGranularity;
  buckets: TrendBucket[];
}

/** Longest span (local days, both ends included) still drawn as daily buckets. */
export const DAILY_MAX_DAYS = 120;
/** Longest span drawn as weekly buckets; anything longer folds into months. */
export const WEEKLY_MAX_DAYS = 540;

/** Bucket size for a span of `spanDays` local days. */
export function granularityFor(spanDays: number): TrendGranularity {
  if (spanDays <= DAILY_MAX_DAYS) return 'day';
  if (spanDays <= WEEKLY_MAX_DAYS) return 'week';
  return 'month';
}

/**
 * The `days` query of `/trend`: `all` (whole ledger) or a positive integer
 * (daily buckets). Anything else is a client bug, not a filter → `null`.
 */
export function parseTrendDays(raw: string): number | 'all' | null {
  if (raw === 'all') return 'all';
  const parsed = Number(raw);
  return Number.isInteger(parsed) && parsed >= 1 ? parsed : null;
}

/** Local calendar-day key (`YYYY-MM-DD`) of an epoch-ms timestamp. */
export function dayKeyOf(timestamp: number): string {
  const d = new Date(timestamp);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

function addDays(date: Date, count: number): Date {
  const next = new Date(date.getTime());
  next.setDate(next.getDate() + count);
  return next;
}

function startOfIsoWeek(date: Date): Date {
  // Monday-first: Sunday (getDay() 0) is the last day of its week.
  return addDays(date, -((date.getDay() + 6) % 7));
}

function startOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

/** Span in local days (both ends included) from `firstDay` to `today`. */
export function spanDaysOf(firstDay: string, today: Date): number {
  const todayStart = new Date(today);
  todayStart.setHours(0, 0, 0, 0);
  const start = new Date(`${firstDay}T00:00:00`);
  // A DST day is 23 or 25 h long: round, don't floor.
  return Math.round((todayStart.getTime() - start.getTime()) / 86_400_000) + 1;
}

/**
 * Buckets covering the local days from `firstDay` through `today`. Without
 * `granularity` the size follows the span (see `granularityFor`). A window
 * that starts after today yields no buckets.
 */
export function resolveTrendWindow(
  firstDay: string,
  today: Date,
  granularity?: TrendGranularity,
): TrendWindowPlan {
  const start = new Date(`${firstDay}T00:00:00`);
  const todayStart = new Date(today);
  todayStart.setHours(0, 0, 0, 0);
  const size = granularity ?? granularityFor(spanDaysOf(firstDay, today));
  if (start.getTime() > todayStart.getTime()) return { granularity: size, buckets: [] };
  // Inclusive end of today (next local midnight − 1 ms), never a future date.
  const todayEnd = addDays(todayStart, 1).getTime() - 1;
  const buckets: TrendBucket[] = [];
  let cursor = size === 'week' ? startOfIsoWeek(start) : size === 'month' ? startOfMonth(start) : start;
  while (cursor.getTime() <= todayStart.getTime()) {
    const nominalEnd = size === 'day'
      ? addDays(cursor, 1)
      : size === 'week'
        ? addDays(cursor, 7)
        : new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1);
    const from = Math.max(cursor.getTime(), start.getTime());
    const to = Math.min(nominalEnd.getTime() - 1, todayEnd);
    buckets.push({ day: dayKeyOf(from), from, to });
    cursor = nominalEnd;
  }
  return { granularity: size, buckets };
}

/** Rolling daily window: the last `days` local days, today included. */
export function rollingTrendWindow(days: number, today: Date): TrendWindowPlan {
  const span = Math.min(Math.max(Math.trunc(days) || 30, 1), 366);
  const todayStart = new Date(today);
  todayStart.setHours(0, 0, 0, 0);
  const first = addDays(todayStart, -(span - 1));
  return resolveTrendWindow(dayKeyOf(first.getTime()), today, 'day');
}

/** Local day key → bucket index, for folding daily rows into buckets. */
export function bucketSlots(buckets: TrendBucket[]): Map<string, number> {
  const slots = new Map<string, number>();
  buckets.forEach((bucket, index) => {
    const end = new Date(bucket.to);
    for (let cursor = new Date(bucket.from); cursor.getTime() <= end.getTime(); cursor = addDays(cursor, 1)) {
      slots.set(dayKeyOf(cursor.getTime()), index);
    }
  });
  return slots;
}
