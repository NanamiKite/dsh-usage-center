/**
 * Tests for trend windows: the bucket rule of `/trend` (daily rolling
 * windows, `days=all` over the whole ledger with day/week/month buckets
 * chosen from the span), the inclusive bounds every bucket carries for
 * drill-downs, the exact `activeDays`, and the coverage of the per-series
 * trend (top keys + "other" = the whole window, unnamed models included).
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { UsageDatabase } from '../lib/storage/database.js';
import {
  DAILY_MAX_DAYS,
  WEEKLY_MAX_DAYS,
  bucketSlots,
  dayKeyOf,
  granularityFor,
  parseTrendDays,
  resolveTrendWindow,
  rollingTrendWindow,
} from '../lib/domain/trend.js';

/** Local-time epoch ms of a calendar day. */
function localTs(year, month, day, hour = 12) {
  return new Date(year, month - 1, day, hour, 0, 0, 0).getTime();
}

/** Inclusive [from, to] of one local calendar day: midnight → next midnight − 1 ms. */
function dayBounds(year, month, day) {
  const start = new Date(year, month - 1, day, 0, 0, 0, 0);
  const next = new Date(start);
  next.setDate(next.getDate() + 1);
  return [start.getTime(), next.getTime() - 1];
}

/** [from, to] from the midnight of the first day to the END (23:59:59.999) of the last. */
function rangeBounds(fromY, fromM, fromD, toY, toM, toD) {
  return [dayBounds(fromY, fromM, fromD)[0], dayBounds(toY, toM, toD)[1]];
}

/** Timestamps relative to today: `days` back at `hour` local time. */
function atDaysAgo(days, hour = 10) {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - days);
  d.setHours(hour, 0, 0, 0);
  return d.getTime();
}

const todayKey = () => UsageDatabase.dayOf(Date.now());
const endOfToday = () => atDaysAgo(0, 23) + 3_599_999;

function record(overrides = {}) {
  return {
    requestId: 'session-1:1',
    sessionId: 'session-1',
    seq: 1,
    turn: 1,
    step: 1,
    parentSessionId: null,
    origin: null,
    isSeed: 0,
    cwd: 'C:\\ws',
    provider: 'p1',
    model: 'm1',
    kind: 'chat',
    timestamp: localTs(2026, 11, 8),
    inputTokens: 100,
    outputTokens: 50,
    cacheReadTokens: 300,
    cacheWriteTokens: 100,
    reasoningTokens: null,
    totalTokens: 550,
    durationMs: 1000,
    firstTokenLatencyMs: 200,
    finishReason: null,
    errorCode: null,
    errorStatus: null,
    errorMessage: null,
    rawUsage: null,
    sourceEvent: 'assistant/message',
    ...overrides,
  };
}

const keysOf = (plan) => plan.buckets.map((b) => b.day);
const sumOf = (points, field) => points.reduce((acc, p) => acc + p[field], 0);

/** Buckets tile [first, last] contiguously and end at the end of today. */
function assertTiled(points, firstFrom) {
  assert.ok(points.length > 0, 'has buckets');
  assert.equal(points[0].from, firstFrom, 'first bucket starts at the window start');
  assert.equal(points.at(-1).to, endOfToday(), 'last bucket ends at the end of today');
  for (let i = 1; i < points.length; i += 1) {
    assert.equal(points[i - 1].to + 1, points[i].from, 'buckets tile the window without gaps');
  }
}

// ----------------------------------------------------------- pure functions

test('granularity thresholds: ≤120 days daily, ≤540 weekly, longer monthly', () => {
  assert.equal(granularityFor(1), 'day');
  assert.equal(granularityFor(DAILY_MAX_DAYS), 'day', '120 days still daily');
  assert.equal(granularityFor(DAILY_MAX_DAYS + 1), 'week', '121 days folds into weeks');
  assert.equal(granularityFor(WEEKLY_MAX_DAYS), 'week', '540 days still weekly');
  assert.equal(granularityFor(WEEKLY_MAX_DAYS + 1), 'month', '541 days folds into months');
});

test('parseTrendDays: `all` or a positive integer; anything else is a client bug', () => {
  assert.equal(parseTrendDays('all'), 'all');
  assert.equal(parseTrendDays('1'), 1);
  assert.equal(parseTrendDays('30'), 30);
  assert.equal(parseTrendDays('366'), 366);
  for (const raw of ['0', '-1', '30.5', 'abc', '', 'all ', 'NaN']) {
    assert.equal(parseTrendDays(raw), null, `"${raw}" is rejected`);
  }
});

test('weekly buckets are ISO weeks (Monday-first), clamped to the window at both ends', () => {
  // 2025-12-29 is a Monday; the window crosses the year boundary.
  const full = resolveTrendWindow('2025-12-29', new Date(2026, 0, 5), 'week');
  assert.deepEqual(keysOf(full), ['2025-12-29', '2026-01-05'], 'bucket keys are the Mondays');
  assert.deepEqual([full.buckets[0].from, full.buckets[0].to], rangeBounds(2025, 12, 29, 2026, 1, 4), 'first week: Mon 12-29 … Sun 01-04');
  assert.deepEqual([full.buckets[1].from, full.buckets[1].to], dayBounds(2026, 1, 5), 'last (current) week ends today, not next Sunday');
  // A window that starts mid-week: the first bucket starts at the window's
  // first day, never at an earlier Monday.
  const partial = resolveTrendWindow('2025-12-31', new Date(2026, 1, 3), 'week'); // Wed 12-31 → Tue 02-03
  assert.deepEqual(keysOf(partial), ['2025-12-31', '2026-01-05', '2026-01-12', '2026-01-19', '2026-01-26', '2026-02-02']);
  assert.deepEqual([partial.buckets[0].from, partial.buckets[0].to], rangeBounds(2025, 12, 31, 2026, 1, 4), 'partial first week: Wed 12-31 … Sun 01-04');
  assert.deepEqual([partial.buckets[1].from, partial.buckets[1].to], rangeBounds(2026, 1, 5, 2026, 1, 11), 'then full Monday weeks');
  assert.deepEqual([partial.buckets[4].from, partial.buckets[4].to], rangeBounds(2026, 1, 26, 2026, 2, 1), 'the week holding Feb 1');
  assert.deepEqual([partial.buckets[5].from, partial.buckets[5].to], rangeBounds(2026, 2, 2, 2026, 2, 3), 'the current (2-day) week ends today');
});

test('monthly buckets are calendar months; cross-year keys keep the year', () => {
  const plan = resolveTrendWindow('2025-11-15', new Date(2026, 1, 3), 'month');
  assert.deepEqual(keysOf(plan), ['2025-11-15', '2025-12-01', '2026-01-01', '2026-02-01']);
  assert.deepEqual([plan.buckets[0].from, plan.buckets[0].to], rangeBounds(2025, 11, 15, 2025, 11, 30), 'first month starts at the window start');
  assert.deepEqual([plan.buckets[1].from, plan.buckets[1].to], rangeBounds(2025, 12, 1, 2025, 12, 31), 'December is a full month');
  assert.deepEqual([plan.buckets[2].from, plan.buckets[2].to], rangeBounds(2026, 1, 1, 2026, 1, 31));
  assert.deepEqual([plan.buckets[3].from, plan.buckets[3].to], rangeBounds(2026, 2, 1, 2026, 2, 3), 'the current month ends today');
});

test('the span picks the granularity automatically', () => {
  const today = new Date(2026, 11, 4);
  const first = (span) => {
    const d = new Date(2026, 11, 4);
    d.setDate(d.getDate() - (span - 1)); // `span` local days back from 2026-12-04, both ends included
    return dayKeyOf(d.getTime());
  };
  assert.equal(resolveTrendWindow(first(120), today).granularity, 'day', 'span 120 → daily');
  assert.equal(resolveTrendWindow(first(120), today).buckets.length, 120);
  assert.equal(resolveTrendWindow(first(121), today).granularity, 'week', 'span 121 → weekly');
  assert.equal(resolveTrendWindow(first(540), today).granularity, 'week', 'span 540 → weekly');
  assert.equal(resolveTrendWindow(first(541), today).granularity, 'month', 'span 541 → monthly');
});

test('a window that starts after today has no buckets; a same-day window has one', () => {
  assert.deepEqual(resolveTrendWindow('2026-12-05', new Date(2026, 11, 4)).buckets, []);
  const sameDay = resolveTrendWindow('2026-12-04', new Date(2026, 11, 4, 15));
  assert.deepEqual(keysOf(sameDay), ['2026-12-04']);
  assert.deepEqual([sameDay.buckets[0].from, sameDay.buckets[0].to], dayBounds(2026, 12, 4));
});

test('rolling windows are always daily: the last N days today included, clamped to 1…366', () => {
  const today = new Date(2026, 11, 4);
  assert.equal(rollingTrendWindow(30, today).granularity, 'day');
  assert.equal(rollingTrendWindow(30, today).buckets.length, 30);
  assert.equal(rollingTrendWindow(182, today).buckets.length, 182, "the heatmap's 182 days stay daily");
  assert.equal(rollingTrendWindow(182, today).granularity, 'day', 'never weekly, whatever the span');
  assert.equal(rollingTrendWindow(400, today).buckets.length, 366, 'clamped to 366 like before');
  assert.equal(rollingTrendWindow(0, today).buckets.length, 30, '0 falls back to 30');
  assert.equal(rollingTrendWindow(-5, today).buckets.length, 1, 'clamped to a single day');
  assert.equal(rollingTrendWindow(30, today).buckets.at(-1).day, '2026-12-04', 'ends today');
  assert.equal(rollingTrendWindow(30, today).buckets[0].day, '2026-11-05', 'starts 29 days back');
  assert.deepEqual([rollingTrendWindow(30, today).buckets[0].from, rollingTrendWindow(30, today).buckets[0].to], dayBounds(2026, 11, 5));
});

test('bucketSlots maps every local day of every bucket to its bucket', () => {
  const plan = resolveTrendWindow('2025-12-31', new Date(2026, 1, 3), 'week');
  const slots = bucketSlots(plan.buckets);
  assert.equal(slots.size, 35, '5 + 4 × 7 + 2 = 35 local days');
  assert.equal(slots.get('2025-12-31'), 0);
  assert.equal(slots.get('2026-01-04'), 0, 'Sunday belongs to the first (partial) week');
  assert.equal(slots.get('2026-01-05'), 1, 'Monday starts the next bucket');
  assert.equal(slots.get('2026-02-01'), 4, 'Sunday ends the week that holds Feb 1');
  assert.equal(slots.get('2026-02-03'), 5);
  assert.equal(slots.has('2026-02-04'), false, 'days after today are outside the window');
});

// ---------------------------------------------------------------- database

test('trend(all): an empty ledger is one zero bucket for today', () => {
  const db = new UsageDatabase(':memory:');
  try {
    const result = db.trend('all');
    assert.equal(result.granularity, 'day');
    assert.equal(result.activeDays, 0);
    assert.equal(result.points.length, 1);
    assert.equal(result.points[0].day, todayKey());
    assert.equal(result.points[0].requests, 0);
    assert.equal(result.points[0].totalTokens, 0);
    assert.equal(result.points[0].cacheHitRate, null);
    const series = db.trendSeries('model', 'all');
    assert.equal(series.activeDays, 0);
    assert.deepEqual(series.series, [], 'no keys at all');
  } finally {
    db.close();
  }
});

test('trend(all): a single-day ledger is one daily bucket with its inclusive bounds', () => {
  const db = new UsageDatabase(':memory:');
  try {
    const ts = atDaysAgo(0, 10);
    db.upsertRecord(record({ requestId: 's:1', timestamp: ts }));
    db.upsertRecord(record({ requestId: 's:2', timestamp: ts + 60_000, errorCode: 'SERVER' }));
    const { granularity, activeDays, points } = db.trend('all');
    assert.equal(granularity, 'day');
    assert.equal(points.length, 1);
    assert.equal(activeDays, 1, 'one local day with tokens');
    assert.equal(points[0].requests, 2);
    assert.equal(points[0].errorCount, 1);
    assert.equal(points[0].totalTokens, 1100);
    assert.deepEqual([points[0].from, points[0].to], [atDaysAgo(0, 0), endOfToday()], 'inclusive local-day bounds');
    const series = db.trendSeries('model', 'all');
    assert.equal(series.series.length, 1);
    assert.equal(series.series[0].key, 'p1/m1');
    assert.deepEqual(
      [series.series[0].points[0].from, series.series[0].points[0].to],
      [points[0].from, points[0].to],
      'series points carry the same bounds',
    );
    assert.equal(series.series[0].points[0].requests, 2);
    assert.equal(series.series[0].points[0].errorCount, 1);
  } finally {
    db.close();
  }
});

test('trend(all): the span picks the bucket size — 120 days daily, 121 weekly, 541 monthly', () => {
  // span 120 (earliest 119 days back) → daily
  const daily = new UsageDatabase(':memory:');
  try {
    daily.upsertRecord(record({ requestId: 'd:0', timestamp: atDaysAgo(0) }));
    daily.upsertRecord(record({ requestId: 'd:119', timestamp: atDaysAgo(119) }));
    const r = daily.trend('all');
    assert.equal(r.granularity, 'day', 'span 120 → daily');
    assert.equal(r.points.length, 120);
    assert.equal(r.activeDays, 2, 'active days are days, not buckets');
    assertTiled(r.points, atDaysAgo(119, 0));
    assert.equal(r.points[0].day, UsageDatabase.dayOf(atDaysAgo(119)), 'first bucket = earliest record\'s day');
  } finally {
    daily.close();
  }
  // span 121 (earliest 120 days back) → weekly; bucket count depends on today's weekday
  const weekly = new UsageDatabase(':memory:');
  try {
    weekly.upsertRecord(record({ requestId: 'w:0', timestamp: atDaysAgo(0), totalTokens: 500 }));
    weekly.upsertRecord(record({ requestId: 'w:120', timestamp: atDaysAgo(120), totalTokens: 50, inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 }));
    const r = weekly.trend('all');
    assert.equal(r.granularity, 'week', 'span 121 → weekly');
    assert.ok(r.points.length >= 17 && r.points.length <= 19, `121 days in 17…19 ISO weeks (got ${r.points.length})`);
    assertTiled(r.points, atDaysAgo(120, 0));
    assert.equal(r.points[0].day, UsageDatabase.dayOf(atDaysAgo(120)), 'the partial first week starts at the earliest record, not its Monday');
    assert.equal(r.points.at(-1).requests, 1, "today's record is in the current week");
    assert.equal(sumOf(r.points, 'totalTokens'), 550, 'every record lands in exactly one bucket');
    assert.equal(r.activeDays, 2);
    const series = weekly.trendSeries('model', 'all');
    assert.equal(series.granularity, 'week');
    assert.equal(sumOf(series.series[0].points, 'totalTokens'), 550);
    assert.deepEqual([series.series[0].points.at(-1).from, series.series[0].points.at(-1).to], [r.points.at(-1).from, r.points.at(-1).to]);
  } finally {
    weekly.close();
  }
  // span 541 (earliest 540 days back) → monthly
  const monthly = new UsageDatabase(':memory:');
  try {
    monthly.upsertRecord(record({ requestId: 'm:0', timestamp: atDaysAgo(0) }));
    monthly.upsertRecord(record({ requestId: 'm:540', timestamp: atDaysAgo(540), totalTokens: 7 }));
    const r = monthly.trend('all');
    assert.equal(r.granularity, 'month', 'span 541 → monthly');
    assert.equal(r.points[0].day, UsageDatabase.dayOf(atDaysAgo(540)), 'first bucket = earliest record\'s day');
    assert.ok(r.points.length >= 18 && r.points.length <= 20, `541 days span 18…20 calendar months (got ${r.points.length})`);
    assertTiled(r.points, atDaysAgo(540, 0));
    assert.equal(sumOf(r.points, 'totalTokens'), 557, 'every record lands in exactly one bucket');
    assert.equal(r.activeDays, 2);
    // Every month bucket after the first starts on the 1st.
    for (const p of r.points.slice(1, -1)) assert.ok(p.day.endsWith('-01'), `${p.day} is a calendar month start`);
  } finally {
    monthly.close();
  }
});

test('trend(all): buckets fold the daily sums exactly; rolling windows exclude older days', () => {
  const db = new UsageDatabase(':memory:');
  try {
    // 30 records over 88 days, one per 3rd day, every 7th failing.
    for (let i = 0; i < 30; i += 1) {
      db.upsertRecord(record({ requestId: `s:${i}`, timestamp: atDaysAgo(i * 3), errorCode: i % 7 === 0 ? 'SERVER' : null }));
    }
    const all = db.trend('all');
    assert.equal(all.granularity, 'day', 'span 88 → daily');
    assert.equal(sumOf(all.points, 'totalTokens'), 30 * 550, 'Σ buckets = Σ daily_stats');
    assert.equal(sumOf(all.points, 'requests'), 30);
    assert.equal(sumOf(all.points, 'errorCount'), 5);
    assert.equal(all.activeDays, 30, 'every record sits on its own day');
    const raw = db.db.prepare('SELECT SUM(total_tokens) AS t, COUNT(*) AS c FROM daily_stats').get();
    assert.deepEqual([raw.t, raw.c], [30 * 550, 30]);
    const week = db.trend(7);
    assert.equal(week.granularity, 'day');
    assert.equal(week.points.length, 7);
    assert.equal(sumOf(week.points, 'totalTokens'), 3 * 550, 'days 0, 3 and 6 only');
    assert.equal(week.activeDays, 3);
    assert.equal(week.points[0].day, UsageDatabase.dayOf(atDaysAgo(6)));
    assert.equal(week.points.at(-1).day, todayKey());
    assert.equal(week.points[1].totalTokens, 0);
    assert.equal(week.points[1].cacheHitRate, null, 'no token data → null, not 0');
    // Bucket-derived rates equal the per-day figures for a one-record day.
    const last = all.points.at(-1);
    assert.ok(Math.abs(last.cacheHitRate - 0.6) < 1e-9, 'cacheRead / (input + cacheRead + cacheWrite) = 300 / 500');
    assert.equal(last.avgFirstTokenMs, 200);
  } finally {
    db.close();
  }
});

test('trendSeries(all): top keys + other cover the whole window, unnamed models included', () => {
  const db = new UsageDatabase(':memory:');
  try {
    // Eight named models over 200 days (weekly buckets) plus unnamed rows.
    for (let i = 0; i < 8; i += 1) {
      for (let day = 0; day < 200; day += 10) {
        db.upsertRecord(record({
          requestId: `m${i}:${day}`,
          model: `m${i}`,
          timestamp: atDaysAgo(day + i),
          totalTokens: 100 * (i + 1),
          inputTokens: 10 * (i + 1),
          outputTokens: 5 * (i + 1),
          cacheReadTokens: 85 * (i + 1),
          cacheWriteTokens: 0,
          errorCode: i === 0 && day === 0 ? 'SERVER' : null,
        }));
      }
    }
    for (let day = 0; day < 200; day += 20) {
      db.upsertRecord(record({ requestId: `u:${day}`, provider: null, model: null, timestamp: atDaysAgo(day + 2), errorCode: 'ERR' }));
    }
    const all = db.trend('all');
    const result = db.trendSeries('model', 'all');
    assert.equal(result.granularity, 'week', 'span 200 → weekly');
    assert.equal(result.granularity, all.granularity);
    assert.equal(result.activeDays, all.activeDays, 'series and all-view agree on active days');
    assert.equal(result.series.length, 7, 'top 6 + other');
    assert.equal(result.series.at(-1).key, 'other');
    for (const s of result.series) {
      assert.deepEqual(s.points.map((p) => p.day), all.points.map((p) => p.day), 'every series spans the same buckets');
      assert.deepEqual([s.points[0].from, s.points[0].to], [all.points[0].from, all.points[0].to], 'series points carry the bucket bounds');
    }
    const total = (field) => result.series.reduce((acc, s) => acc + sumOf(s.points, field), 0);
    assert.equal(total('totalTokens'), 20 * 100 * 36 + 10 * 550, 'Σ over EVERY series = every token in the window (Σ 2000·(i+1) over 8 models + unnamed)');
    assert.equal(total('requests'), 8 * 20 + 10, 'Σ requests = every request (top 6 + the long tail)');
    assert.equal(total('errorCount'), 1 + 10, 'Σ errors = every failure, unnamed rows included');
    assert.equal(all.points.reduce((acc, p) => acc + p.requests, 0), total('requests'), 'the all-view and the series agree');
    const other = result.series.at(-1);
    assert.ok(other.points.some((p) => p.requests >= 3), 'the merged "other" bucket carries the two tail models + the unnamed rows');
    assert.equal(result.series[0].key, 'p1/m7', 'top keys are ranked by tokens in the window');
    // A rolling 30-day window ranks within the window only and stays daily.
    const month = db.trendSeries('provider', 30);
    assert.equal(month.granularity, 'day');
    assert.deepEqual(month.series.map((s) => s.key).sort(), ['', 'p1'], "the named provider + the unnamed key (daily_stats stores '' for a NULL provider)");
    const raw = db.db.prepare('SELECT COUNT(*) AS c FROM usage_records WHERE timestamp >= ?').get(atDaysAgo(29, 0));
    assert.equal(month.series.reduce((acc, s) => acc + sumOf(s.points, 'requests'), 0), raw.c, 'window requests match the ledger');
  } finally {
    db.close();
  }
});
