/**
 * Full client render drive (ad hoc, no browser): a miniature React-like
 * renderer with working useState/useEffect/useMemo/useSyncExternalStore that
 * invokes the real component functions from client/index.js, feeds stubbed
 * fetch data, triggers the tab buttons, and reports the exact throw with a
 * stack if anything crashes. Companion of scripts/smoke-client.mjs.
 *
 * Usage: node scripts/render-client.mjs
 */

import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

// The fixtures and the literal clock times in the assertions below are written
// in UTC+8: pin the zone so the output does not depend on the machine.
process.env.TZ = 'Asia/Shanghai';

// --------------------------------------------------------------- stub DOM

const loads = [];
const styleTags = [];
globalThis.window = {
  __ModuleLoader__: { load(def) { loads.push(def); } },
  setInterval: () => 0,
  clearInterval: () => {},
  setTimeout: () => 0,
};
const docListeners = {}; // mousedown registry for outside-click dismissal
globalThis.document = {
  createElement() {
    return { dataset: {}, style: {}, textContent: '', remove() {} };
  },
  head: { appendTag: true, appendChild(tag) { styleTags.push(tag); } },
  addEventListener: (type, fn) => { (docListeners[type] ??= []).push(fn); },
  removeEventListener: (type, fn) => {
    const list = docListeners[type] ?? [];
    const i = list.indexOf(fn);
    if (i >= 0) list.splice(i, 1);
  },
};

// ---------------------------------------------------------- stub fetch API

function trendPoint(day, requests, total) {
  return {
    day, requests,
    inputTokens: Math.round(total * 0.03), outputTokens: Math.round(total * 0.05),
    cacheReadTokens: Math.round(total * 0.9), cacheWriteTokens: 0,
    reasoningTokens: 0, totalTokens: total,
    cacheHitRate: 0.9, avgFirstTokenMs: 900, avgDurationMs: 5000, errorCount: 0,
  };
}

const trendPoints = Array.from({ length: 30 }, (_, i) => {
  const day = new Date(2026, 10, 10 - 29 + i);
  const iso = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
  return i % 7 === 3 ? trendPoint(iso, 40 + i, 2_000_000 + i * 1000) : trendPoint(iso, 0, 0);
});

/** Inclusive epoch-ms bounds of one local calendar day (`YYYY-MM-DD`). */
function dayBoundsOf(day) {
  const start = new Date(`${day}T00:00:00`);
  const next = new Date(start);
  next.setDate(next.getDate() + 1);
  return { from: start.getTime(), to: next.getTime() - 1 };
}
const isoDayOf = (ts) => {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
/** The daily response: every bucket carries its bounds, like the server. */
const dailyTrend = trendPoints.map((p) => ({ ...p, ...dayBoundsOf(p.day) }));
const ACTIVE_DAYS = trendPoints.filter((p) => p.totalTokens > 0).length;

/**
 * The `days=all` response: the same records folded into ISO weeks from the
 * Monday of the first day's week, the last bucket clamped to the last day —
 * the server's whole-ledger shape (`granularity`, exact `activeDays`, and
 * `from`/`to` on every bucket).
 */
function weeklyAll() {
  const first = new Date(`${trendPoints[0].day}T00:00:00`);
  const lastStart = new Date(`${trendPoints[trendPoints.length - 1].day}T00:00:00`);
  const lastEnd = dayBoundsOf(trendPoints[trendPoints.length - 1].day).to;
  const monday = new Date(first);
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  const points = [];
  for (let cursor = new Date(monday); cursor.getTime() <= lastStart.getTime();) {
    const nominalEnd = new Date(cursor);
    nominalEnd.setDate(nominalEnd.getDate() + 7);
    const bounds = { from: cursor.getTime(), to: Math.min(nominalEnd.getTime() - 1, lastEnd) };
    const inBucket = trendPoints.filter((p) => {
      const ts = Date.parse(`${p.day}T00:00:00`);
      return ts >= bounds.from && ts <= bounds.to;
    });
    const totals = {};
    for (const key of Object.keys(trendPoint('x', 0, 0))) totals[key] = inBucket.reduce((acc, p) => acc + (p[key] ?? 0), 0);
    points.push({ ...totals, day: isoDayOf(bounds.from), ...bounds });
    cursor = nominalEnd;
  }
  return { by: 'all', granularity: 'week', activeDays: ACTIVE_DAYS, points };
}
/**
 * `days=all` with monthly buckets, for a window that crosses a year — the
 * shape the server sends for spans over 540 days.
 */
function monthlyAll() {
  const spec = [
    ['2025-11-15', '2025-11-30', 1_000_000],
    ['2025-12-01', '2025-12-31', 2_000_000],
    ['2026-01-01', '2026-01-31', 3_000_000],
    ['2026-02-01', '2026-02-03', 500_000],
  ];
  const points = spec.map(([from, to, total], i) => ({
    ...trendPoint(from, 10 * (i + 1), total), ...dayBoundsOf(from), to: dayBoundsOf(to).to,
  }));
  return { by: 'all', granularity: 'month', activeDays: 4, points };
}
/** Which whole-ledger fixture `/trend?days=all` serves (the drive flips it). */
const allShape = { value: 'week' };

const record = (n) => ({
  requestId: `session-x:${n}`, sessionId: 'session-x', seq: n, turn: 1, step: n,
  parentSessionId: null, origin: null, isSeed: 0, cwd: 'C:\\ws',
  // Record 7: the host reported neither provider nor model.
  provider: n === 7 ? null : 'glm', model: n === 7 ? null : 'glm-5.3', kind: 'chat', timestamp: 1794280000000 + n * 1000,
  inputTokens: 1000 + n, outputTokens: 500, cacheReadTokens: 9000, cacheWriteTokens: 0,
  reasoningTokens: null, totalTokens: 10500 + n, durationMs: 4000,
  // First-token tiers for the real-ledger scale: 800 ms normal, record 2
  // 12 s (matches "> 10 s" but stays uncolored), record 5 20 s (≥ 15 s →
  // orange), record 9 50 s (≥ 45 s → red).
  firstTokenLatencyMs: n === 9 ? 50_000 : n === 5 ? 20_000 : n === 2 ? 12_000 : 800,
  finishReason: null, errorCode: n === 3 ? 'SERVER' : null, errorStatus: null,
  errorMessage: n === 3 ? 'boom' : null, rawUsage: null, sourceEvent: 'assistant/message',
});

let costsConfigured = false;
let costsZeroPriced = false;

function payloadFor(path) {
  if (path.startsWith('/summary')) {
    return {
      totals: { requests: 600, inputTokens: 2_000_000, outputTokens: 900_000, cacheReadTokens: 60_000_000, cacheWriteTokens: 0, reasoningTokens: 0, totalTokens: 63_000_000, cacheHitRate: 0.97, durationMsTotal: 0, durationMsCount: 0, firstTokenMsTotal: 0, firstTokenMsCount: 0 },
      today: { requests: 299, inputTokens: 1_000_000, outputTokens: 300_000, cacheReadTokens: 45_000_000, cacheWriteTokens: 0, reasoningTokens: 0, totalTokens: 47_000_000, cacheHitRate: 0.97, durationMsTotal: 0, durationMsCount: 0, firstTokenMsTotal: 0, firstTokenMsCount: 0 },
      byModel: [], byKind: [], sessions: [], ledger: { records: 600, firstTimestamp: 1, lastTimestamp: 2 },
      costs: costsConfigured ? [{ currency: 'USD', requests: 590, totalMicro: 12_345_678, missingCount: 1 }] : null,
    };
  }
  if (path.startsWith('/costs')) {
    if (costsZeroPriced) {
      // Configured, but the list starts today: history unpriced, nothing guessed.
      return {
        configured: true, effectiveFrom: 1794280000000,
        byCurrency: [], byModel: [], byDay: [],
        coverage: { totalRequests: 600, pricedRequests: 0, retroPriced: 0, totalTokens: 1_900_000_000, pricedTokens: 0 },
      };
    }
    if (!costsConfigured) return { configured: false };
    return {
      configured: true,
      byCurrency: [{ currency: 'USD', requests: 590, totalMicro: 12_345_678, missingCount: 1 }],
      byModel: [{
        provider: 'glm', model: 'glm-5.3', key: 'glm/glm-5.3', currency: 'USD',
        // 380 of the 500 requests in the window are priced (the list starts
        // after some of them): a PARTIALLY priced model.
        requests: 380, totalTokens: 61_000_000, totalMicro: 12_000_000, missingCount: 1,
        // cacheRead carries 6 decimals: the column must still cap at 4.
        price: { input: 1.1, output: 4.4, cacheRead: 0.079605 },
      }, {
        // Priced through two lists with different unit prices inside the
        // window: the server reports tiers instead of a single price.
        provider: 'mashiro', model: 'claude-opus-5-5', key: 'mashiro/claude-opus-5-5', currency: 'USD',
        requests: 120, totalTokens: 9_000_000, totalMicro: 345_678, missingCount: 0, price: null,
        priceTiers: [
          { listId: 1, name: 'openrouter 2026-11-11', effectiveFrom: 1794182400000, requests: 80, price: { input: 5, output: 25, cacheRead: 0.5, cacheWrite: 6.25 } },
          { listId: 2, name: 'openrouter 2026-12-03', effectiveFrom: 1794614400000, requests: 40, price: { input: 5.5, output: 27.5, cacheRead: 0.55, cacheWrite: 6.875 } },
        ],
      }],
      byDay: [{ day: '2026-11-10', currency: 'USD', totalMicro: 500_000 }],
      coverage: { totalRequests: 600, pricedRequests: 590, retroPriced: 12, totalTokens: 1_900_000_000, pricedTokens: 1_850_000_000 },
    };
  }
  if (path.startsWith('/context')) {
    if (path.includes('sessionId=')) {
      const id = decodeURIComponent(path.split('sessionId=')[1] ?? '');
      if (id === 'session-dense') {
        // 130 samples ≈ 5.1px spacing: unknown → 200k → unknown windows.
        const t0 = 1794280000000;
        const obs = [];
        for (let i = 0; i < 130; i += 1) {
          const window = i < 10 || i >= 120 ? null : 200_000;
          const base = {
            requestId: `session-dense:${i + 1}`, seq: i + 1, timestamp: t0 + i * 30_000,
            provider: 'glm', model: 'glm-5.3', inputTokens: 5_000 + i * 40, missingMask: 0,
            contextWindow: window, inputRaw: 5_000 + i * 40, cacheRead: 0, cacheWrite: 0,
            outputTokens: 400, durationMs: 3_000, firstTokenLatencyMs: 700,
            errorCode: null, costMicro: null, costCurrency: null,
          };
          if (i === 60) {
            obs.push({
              ...base, kind: 'compaction', inputTokens: null, inputRaw: null,
              cacheRead: null, cacheWrite: null, outputTokens: 800, durationMs: 6_000,
            });
          } else {
            obs.push({ ...base, kind: 'chat' });
          }
        }
        return { sessionId: 'session-dense', totalRequests: 130, observations: obs };
      }
      const t0 = 1794280000000;
      const chat = (seq, inputTokens, over = {}) => ({
        requestId: `session-x-1234567890:${seq}`, seq, timestamp: t0 + seq * 60_000,
        provider: 'glm', model: 'glm-5.3', kind: 'chat', inputTokens, missingMask: 0,
        contextWindow: 1_000_000, inputRaw: Math.round(inputTokens * 0.1),
        cacheRead: inputTokens - Math.round(inputTokens * 0.1), cacheWrite: 0,
        outputTokens: 500, durationMs: 4_000, firstTokenLatencyMs: 800,
        errorCode: null, costMicro: null, costCurrency: null, ...over,
      });
      const compaction = (seq, over = {}) => ({
        requestId: `session-x-1234567890:${seq}`, seq, timestamp: t0 + seq * 60_000,
        provider: 'glm', model: 'glm-5.3-flash', kind: 'compaction', inputTokens: null,
        missingMask: 0, contextWindow: 1_000_000, inputRaw: null, cacheRead: null,
        cacheWrite: null, outputTokens: 900, durationMs: 8_500, firstTokenLatencyMs: null,
        errorCode: null, costMicro: 300, costCurrency: 'USD', ...over,
      });
      return {
        sessionId: 'session-x-1234567890',
        totalRequests: 42,
        observations: [
          chat(10, 20_000),
          chat(11, 30_000, { missingMask: 1, inputRaw: null }),
          chat(12, 45_000, { model: 'glm-5.3-flash', costMicro: 1_500, costCurrency: 'USD' }),
          compaction(13),
          chat(14, 8_000, { model: 'glm-5.3-flash', contextWindow: 2_000_000 }),
          {
            requestId: 'session-x-1234567890:15', seq: 15, timestamp: t0 + 15 * 60_000,
            provider: 'glm', model: 'glm-5.3-flash', kind: 'attempt', inputTokens: 9_000,
            missingMask: 0, contextWindow: 2_000_000, inputRaw: 900, cacheRead: 8_100,
            cacheWrite: 0, outputTokens: null, durationMs: 1_200, firstTokenLatencyMs: null,
            errorCode: 'SERVER', costMicro: null, costCurrency: null,
          },
          chat(16, 9_500, { model: 'glm-5.3-flash', contextWindow: 2_000_000 }),
          compaction(17, { durationMs: null, costMicro: null, costCurrency: null, contextWindow: 2_000_000 }),
          chat(18, 3_000, { model: 'glm-5.3-flash', contextWindow: 2_000_000 }),
        ],
      };
    }
    return {
      sessions: [{
        sessionId: 'session-x-1234567890', title: 'Verify dashboard rendering', origin: null, parentSessionId: null,
        model: 'glm-5.3',
        lastInput: 119_000, lastInputAt: 1794280000000, lastRequestId: 'session-x-1234567890:87',
        prevInput: 90_000, delta: 29_000, modelSwitched: false,
        maxInput: 190_000, observedRequests: 40, totalRequests: 42,
        compactions: 1, contextWindow: 1_000_000, lastObsAt: 1794280000000,
      }, {
        sessionId: 'session-dense', title: 'Dense series', origin: null, parentSessionId: null,
        model: 'glm-5.3',
        lastInput: 9_160, lastInputAt: 1794280000000, lastRequestId: 'session-dense:130',
        prevInput: 9_120, delta: 40, modelSwitched: false,
        maxInput: 9_160, observedRequests: 129, totalRequests: 130,
        compactions: 1, contextWindow: null, lastObsAt: 1794280000000,
      }],
    };
  }
  if (path.startsWith('/trend')) {
    const whole = new URL(path, 'http://drive').searchParams.get('days') === 'all' ? (allShape.value === 'month' ? monthlyAll() : weeklyAll()) : null;
    const base = whole !== null ? whole.points : dailyTrend;
    const window = whole !== null
      ? { granularity: whole.granularity, activeDays: whole.activeDays }
      : { granularity: 'day', activeDays: ACTIVE_DAYS };
    if (path.includes('by=provider') || path.includes('by=model')) {
      const by = path.includes('by=provider') ? 'provider' : 'model';
      // Requests belong to ONE key each: only the first series carries them.
      const share = (f, withRequests) => base.map((p) => ({
        day: p.day, from: p.from, to: p.to, totalTokens: Math.round(p.totalTokens * f),
        requests: withRequests ? p.requests : 0, errorCount: withRequests ? p.errorCount : 0,
      }));
      return {
        by,
        ...window,
        series: [
          { key: by === 'provider' ? 'glm' : 'glm/glm-5.3', points: share(0.8, true) },
          { key: by === 'provider' ? 'deepseek-account' : 'deepseek-account/deepseek-flash', points: share(0.2, false) },
        ],
      };
    }
    return { by: 'all', ...window, points: base };
  }
  if (path.startsWith('/breakdown')) {
    if (path.includes('by=provider')) {
      return {
        dim: 'provider',
        rows: [
          { key: 'glm', provider: 'glm', model: null, requests: 500, totalTokens: 61_000_000 },
          { key: 'deepseek-account', provider: 'deepseek-account', model: null, requests: 90, totalTokens: 11_000_000 },
        ],
      };
    }
    return {
      dim: 'model',
      rows: [{
        key: 'glm/glm-5.3', provider: 'glm', model: 'glm-5.3', kind: 'chat',
        requests: 500, inputTokens: 1_900_000, outputTokens: 800_000, cacheReadTokens: 58_000_000,
        cacheWriteTokens: 0, reasoningTokens: 0, totalTokens: 61_000_000, cacheHitRate: 0.97,
        avgFirstTokenMs: 850, errorCount: 1, lastTimestamp: 1794280000000,
      }, {
        // Second named model: priced only in the configured scenario, so the
        // costs page can show a priced row next to an unpriced one and the
        // row-level 配置价格… entry has a real target.
        key: 'deepseek-account/deepseek-flash', provider: 'deepseek-account', model: 'deepseek-flash', kind: 'chat',
        requests: 90, inputTokens: 1_000_000, outputTokens: 400_000, cacheReadTokens: 9_600_000,
        cacheWriteTokens: 0, reasoningTokens: 0, totalTokens: 11_000_000, cacheHitRate: 0.87,
        avgFirstTokenMs: 1200, errorCount: 0, lastTimestamp: 1794280000000,
      }, {
        // Priced through an earlier list (see the /costs stub).
        key: 'mashiro/claude-opus-5-5', provider: 'mashiro', model: 'claude-opus-5-5', kind: 'chat',
        requests: 120, inputTokens: 3_000_000, outputTokens: 600_000, cacheReadTokens: 5_400_000,
        cacheWriteTokens: 0, reasoningTokens: 0, totalTokens: 9_000_000, cacheHitRate: 0.6,
        avgFirstTokenMs: 2000, errorCount: 0, lastTimestamp: 1794280000000,
      }, {
        // Unnamed model: the server key spells "?" but the screen must not.
        // 1.47e9 tokens: locks the ≥1亿 tier of the compact token format.
        key: '?/?', provider: null, model: null, kind: 'chat',
        requests: 3, inputTokens: 0, outputTokens: 0, cacheReadTokens: 1_470_000_000,
        cacheWriteTokens: 0, reasoningTokens: 0, totalTokens: 1_470_000_000, cacheHitRate: null,
        avgFirstTokenMs: null, errorCount: 0, lastTimestamp: 1794280000000,
      },
      // Seven more unnamed, usage-less rows: pushes the table past the
      // 8-row preview (the model table must collapse by default) without
      // touching any share or error total.
      ...Array.from({ length: 7 }, (_, i) => ({
        key: `?/?-${i}`, provider: null, model: null, kind: 'chat',
        requests: 0, inputTokens: 0, outputTokens: 0, cacheReadTokens: 0,
        cacheWriteTokens: 0, reasoningTokens: 0, totalTokens: 0, cacheHitRate: null,
        avgFirstTokenMs: null, errorCount: 0, lastTimestamp: 1794280000000,
      }))],
    };
  }
  if (path.startsWith('/records')) {
    return { items: Array.from({ length: 10 }, (_, i) => record(i + 1)), total: 42 };
  }
  if (path.startsWith('/sessions')) {
    return {
      items: [
        {
          sessionId: 'session-main', createdAt: 1794270000000, cwd: 'C:\\ws',
          title: 'Verify dashboard rendering',
          origin: null, parentSessionId: null, requests: 90,
          inputTokens: 200_000, outputTokens: 15_000, cacheReadTokens: 2_000_000,
          cacheWriteTokens: 0, totalTokens: 2_215_000, errorCount: 0,
          firstTimestamp: 1794270000000, lastTimestamp: 1794280100000,
        },
        {
          sessionId: 'session-x-1234567890', createdAt: 1794280000000, cwd: 'C:\\ws\\proj',
          title: 'Verify dashboard rendering (run 2)',
          origin: 'subagent', parentSessionId: 'session-main', requests: 30,
          inputTokens: 224_258, outputTokens: 19_562, cacheReadTokens: 2_538_176,
          cacheWriteTokens: 0, totalTokens: 2_781_996, errorCount: 1,
          firstTimestamp: 1794280000000, lastTimestamp: 1794280100000,
        },
        {
          sessionId: 'session-dense', createdAt: 1794280000000, cwd: 'C:\\ws\\dense',
          title: 'Dense series',
          origin: null, parentSessionId: null, requests: 130,
          inputTokens: 815_000, outputTokens: 51_600, cacheReadTokens: 0,
          cacheWriteTokens: 0, totalTokens: 866_600, errorCount: 0,
          firstTimestamp: 1794280000000, lastTimestamp: 1794284000000,
        },
      ],
      total: 3,
    };
  }
  throw new Error(`unexpected fetch ${path}`);
}

const fetchedUrls = [];
let importedBody = null;
const suggestFixture = {
  source: 'openrouter',
  fetchedAt: 1794280000000,
  historyBefore: { count: 120, first: 1794280000000 - 5 * 86_400_000 },
  suggestions: [
    { provider: 'glm', model: 'glm-5.3', requests: 500, tokens: 61_000_000, matchId: 'z-ai/glm-5.3', matchName: 'GLM 5.3', matchQuality: 'suffix', input: 0.5, output: 1.5, cacheRead: 0.05, cacheWrite: 0.7, checked: true, normalizedCandidates: [] },
    { provider: 'deepseek-account', model: 'deepseek-flash', requests: 90, tokens: 11_000_000, matchId: 'deepseek/deepseek-flash', matchName: 'DeepSeek Flash', matchQuality: 'exact', input: 0.27, output: 1.1, cacheRead: 0.007, cacheWrite: null, checked: false, normalizedCandidates: [] },
    { provider: 'gpt', model: 'gpt-6.1-sol', requests: 10, tokens: 8630, matchId: null, matchName: null, matchQuality: null, input: null, output: null, cacheRead: null, cacheWrite: null, checked: false, normalizedCandidates: [] },
    { provider: 'anthropic', model: 'claude5-5', requests: 8, tokens: 900_000, matchId: 'anthropic/claude5.5', matchName: 'Claude 5.5', matchQuality: 'normalized', normalizedCandidates: [{ id: 'anthropic/claude5.5', input: 3, output: 15, cacheRead: 0.3, cacheWrite: 3.75 }], input: 3, output: 15, cacheRead: 0.3, cacheWrite: 3.75, checked: false },
    { provider: 'my-router', model: 'qwen-4-6', requests: 2, tokens: 40_000, matchId: null, matchName: null, matchQuality: 'normalized', normalizedCandidates: [
      { id: 'openrouter/qwen-4.6', input: 0.5, output: 2.2, cacheRead: null, cacheWrite: null },
      { id: 'qwenlab/qwen-4.6', input: 0.6, output: 2.4, cacheRead: null, cacheWrite: null },
    ], input: null, output: null, cacheRead: null, cacheWrite: null, checked: false },
  ],
};
globalThis.fetch = (url, options) => {
  fetchedUrls.push(url);
  const parsed = new URL(url, 'http://x');
  const subPath = parsed.pathname.replace(/^\/dsh-usage-center\/v1/, '') + parsed.search;
  if (options?.method === 'POST') {
    if (subPath === '/prices/suggest') {
      return Promise.resolve({ ok: true, json: () => Promise.resolve(suggestFixture) });
    }
    if (subPath === '/prices/import') {
      importedBody = JSON.parse(options.body);
      costsConfigured = true;
      return Promise.resolve({ ok: true, json: () => Promise.resolve({ ok: true, imported: importedBody.models.length }) });
    }
    return Promise.resolve({ ok: false, status: 404, json: () => Promise.resolve({ error: 'not found' }) });
  }
  return Promise.resolve({ ok: true, json: () => Promise.resolve(payloadFor(subPath)) });
};

// ----------------------------------------------------------- fake React


const instances = new Map(); // path -> { hooks: [], i: 0 }
let current = null;
let dirty = false;
let renderDepth = 0;

function useStateFake(init) {
  assert.ok(current !== null, 'useState outside component');
  const slot = current.hooks[current.i] ??= { value: typeof init === 'function' ? init() : init };
  current.i += 1;
  return [slot.value, (update) => {
    slot.value = typeof update === 'function' ? update(slot.value) : update;
    dirty = true;
  }];
}

const pendingEffects = [];

function useEffectFake(fn) {
  assert.ok(current !== null, 'useEffect outside component');
  current.hooks[current.i] = { effect: fn };
  current.i += 1;
  pendingEffects.push(fn);
}

function useMemoFake(fn) {
  assert.ok(current !== null, 'useMemo outside component');
  const slot = current.hooks[current.i] ??= {};
  current.i += 1;
  if (!('value' in slot)) slot.value = fn();
  return slot.value;
}

function useSyncExternalStoreFake(subscribe, getSnapshot) {
  assert.ok(current !== null, 'useSyncExternalStore outside component');
  const slot = current.hooks[current.i] ??= { unsub: undefined };
  current.i += 1;
  if (slot.unsub === undefined) slot.unsub = subscribe(() => { dirty = true; });
  return getSnapshot();
}

const fakeReact = {
  createElement(type, props, ...children) {
    const merged = { ...(props ?? {}) };
    if (children.length > 0) {
      merged.children = children.length === 1 ? children[0] : children;
    }
    return { type, props: merged };
  },
  useState: useStateFake,
  useEffect: useEffectFake,
  useMemo: useMemoFake,
  useRef(init) {
    assert.ok(current !== null, 'useRef outside component');
    const slot = current.hooks[current.i] ??= { current: init };
    current.i += 1;
    return slot;
  },
  useSyncExternalStore: useSyncExternalStoreFake,
};

// ------------------------------------------------------------- mini render

function renderElement(el, path) {
  if (el === null || el === undefined || el === false || el === true) return null;
  if (Array.isArray(el)) {
    return el.map((child, index) => renderElement(child, `${path}/${index}`));
  }
  if (typeof el === 'string' || typeof el === 'number') return { text: String(el), path };
  assert.ok(typeof el === 'object' && typeof el.type !== 'undefined', `bad element at ${path}`);
  const { type, props } = el;
  if (typeof type === 'function') {
    const inst = instances.get(path) ?? { hooks: [], i: 0 };
    instances.set(path, inst);
    inst.i = 0;
    const prev = current;
    current = inst;
    let output;
    try {
      output = type(props);
    } finally {
      current = prev;
    }
    renderDepth += 1;
    try {
      return renderElement(output, path);
    } finally {
      renderDepth -= 1;
    }
  }
  const children = renderElement(props.children ?? null, `${path}/${String(type)}`);
  const node = { tag: String(type), props, children, path };
  // Host refs and virtual containment, so outside-click logic is testable.
  if (props.ref !== null && typeof props.ref === 'object') props.ref.current = node;
  node.contains = (target) => target === node || collectNodes(node).includes(target);
  return node;
}

function collectNodes(node, out = []) {
  if (node === null || node === undefined) return out;
  if (Array.isArray(node)) {
    for (const item of node) collectNodes(item, out);
    return out;
  }
  out.push(node);
  if (node.children !== undefined) collectNodes(node.children, out);
  return out;
}

function textOf(node) {
  return collectNodes(node).map((n) => n.text ?? '').join('');
}

function findButtonWithText(root, label) {
  return collectNodes(root).find(
    (n) => n.tag === 'button' && textOf(n).includes(label) && typeof n.props.onClick === 'function',
  );
}

const flushMicrotasks = async () => {
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
};

// ------------------------------------------------------------------ drive

const registrations = [];
const ctx = {
  locale: {
    register: () => () => {},
    subscribe: () => () => {},
    getSnapshot: () => ({ active: 'zh-CN' }),
  },
  slots: {
    inject: (slotKey, callback) => { registrations.push([slotKey, callback()]); return () => {}; },
    register: (options, component) => ({ options, component }),
  },
  effect: () => {},
  get: (name) => (name === 'layout' ? { selectPanel() {} } : undefined),
};

await import(pathToFileURL(resolve('client/index.js')).href);
const def = loads[0];
const mod = def.factory((name) => {
  if (name === 'react') return fakeReact;
  throw new Error(`unexpected require("${name}")`);
});
mod.apply(ctx);

const main = registrations.find(([key]) => key === 'main');
assert.ok(main !== undefined, 'main registration missing');

function renderDashboard() {
  return renderElement(main[1].component(), 'main');
}

let tree = renderDashboard();
const settle = async () => {
  for (let round = 0; round < 6; round += 1) {
    while (pendingEffects.length > 0) pendingEffects.splice(0).forEach((fn) => fn());
    await flushMicrotasks();
    if (!dirty) break;
    dirty = false;
    tree = renderDashboard();
  }
};
await settle();

// Overview rendered with data.
const overviewText = textOf(tree);
assert.match(overviewText, /用量中心/, 'header title rendered');
assert.match(overviewText, /请求总数/, 'stat cards rendered');
assert.match(overviewText, /glm \/ glm-5\.3/, 'model table rendered (same "provider / model" separator as the requests table)');
// A record without provider/model never leaks the server's bare "?" key.
assert.match(overviewText, /未知模型/, 'unnamed model reads as "未知模型"');
assert.ok(!/\? \//.test(overviewText), 'no raw "? /" key in the model table');
// Token format tiers: < 10k thousands-separated integer, 1万–1亿 one-decimal
// 万, ≥ 1亿 one-decimal 亿 (exact integers stay on the cell titles).
assert.match(overviewText, /6300\.0万/, '63,000,000 tokens sit in the 1万–1亿 tier');
assert.match(overviewText, /14\.7亿/, '1.47e9 tokens switch to the 亿 tier');
// Shell: macOS segmented controls replace the tab strip / joined range group;
// the overview sits on the regular canvas.
const ducClass = (name) => collectNodes(tree).some((n) => n.props?.className === name);
assert.ok(ducClass('duc-seg'), 'navigation is a segmented control');
assert.ok(
  !ducClass('duc-tabs') && !ducClass('duc-tab') && !ducClass('duc-range'),
  'legacy tab strip / range group classes are gone',
);
const ducRoot = () => collectNodes(tree).find((n) => n.tag === 'div' && n.props.className === 'duc-root');
assert.equal(ducRoot()?.props['data-wide'], 'false', 'overview uses the regular 1440px canvas');

// Bento (Screen Time): the trend card carries the range KPI strip, three
// dense KPI cards follow, then heatmap : model table = 1:2. Column spans are
// container queries on the bento wrapper (the panel is a side pane, so the
// viewport media queries of a normal page would be wrong); the base rule is
// the stacked narrow layout and wider tiers opt in.
const bento = () => collectNodes(tree).find((n) => n.tag === 'div' && n.props.className === 'duc-bento');
assert.ok(bento() !== undefined, 'bento grid rendered');
assert.ok(ducClass('duc-bento-wrap'), 'bento wrapper (container) rendered');
assert.ok(!ducClass('duc-grid'), 'the flat stat-card grid is gone from the overview');
const css = styleTags[0].textContent;
assert.ok(css.includes('container-type:inline-size'), 'bento wrapper is a container query root');
assert.ok(css.includes('@container (min-width:720px)') && css.includes('@container (min-width:1280px)'), 'bento breakpoints ship as container queries');
const bentoChildren = () => collectNodes(bento()).filter((n) => n.path.split('/').length === bento().path.split('/').length + 2 && n.tag === 'div');
const bentoClasses = bentoChildren().map((n) => n.props.className);
assert.deepEqual(
  bentoClasses,
  ['duc-section', 'duc-card duc-kpi-card duc-s2', 'duc-card duc-kpi-card duc-s2', 'duc-card duc-kpi-card duc-s2', 'duc-section duc-heat-card', 'duc-section duc-s4'],
  'trend · today · all time · cost · heatmap(1) · models(2) in order',
);
// Range KPI strip: tokens from the chart data (dimension-independent), the
// other range facts from the 182-day heat series' last `range` days.
assert.match(overviewText, /区间合计805\.4万tokens/, 'lead KPI = range total (8,054,000 tokens)');
assert.match(overviewText, /活跃日均201\.[34]万/, 'avg per active day = 8,054,000 / 4 active days');
assert.match(overviewText, /区间请求214/, 'range requests summed from the heat series (43+50+57+64)');
assert.match(overviewText, /区间失败0/, 'range failures KPI rendered');
assert.match(overviewText, /今日请求今日299/, 'today card headline carries the 今日 scope badge like its neighbours');
assert.match(overviewText, /请求总数600/, 'all-time card lists total requests');
assert.match(overviewText, /失败请求1/, 'all-time failures = Σ byModel.errorCount');
// Model table previews the top 8 and expands on demand (the Bento row's tall
// card must not drag the heatmap to its height); the heat card also keeps
// its own height (`align-self: start`).
const shareBars = () => collectNodes(tree).filter((n) => n.tag === 'span' && n.props.className === 'duc-share');
assert.equal(shareBars().length, 8, 'model table previews the top 8 rows');
assert.equal(collectNodes(shareBars()[0]).find((n) => n.tag === 'i')?.props.style?.width, '3.9%', 'top model share bar width follows its share (61.0M / 1.551B)');
assert.ok(
  collectNodes(tree).some((n) => n.tag === 'tr' && String(n.props.title ?? '').includes('占比 94.8%')),
  'exact share lives on the row title (1.47e9 of 1.551e9 tokens)',
);
const showAllBtn = findButtonWithText(tree, '展开全部（11）');
assert.ok(showAllBtn !== undefined, 'expand button names the hidden count');
showAllBtn.props.onClick();
dirty = true;
await settle();
tree = renderDashboard();
assert.equal(shareBars().length, 11, 'expand shows every model row');
findButtonWithText(tree, '收起').props.onClick();
dirty = true;
await settle();
tree = renderDashboard();
assert.equal(shareBars().length, 8, 'collapse back to the preview');
// Heatmap: ONE fluid grid (auto + N week columns, square cells) so the grid
// always fits the card — no horizontal scrollbar, no clipped last month.
// Weekday ticks in column 1, month ticks in row 1 at the week column that
// holds the 1st (10月 at week column 0 → grid column 2, 11月 at week column 2 → grid column 4; column 1 is the weekday gutter).
const heatGrid = collectNodes(tree).find((n) => n.tag === 'div' && n.props.className === 'duc-heatgrid');
assert.ok(heatGrid !== undefined, 'heatmap grid rendered');
assert.equal(heatGrid.props.style.gridTemplateColumns, 'auto repeat(5, minmax(0, 1fr))', 'grid columns follow the container (fluid week columns)');
const heatTicks = (cls) => collectNodes(heatGrid).filter((n) => n.tag === 'span' && n.props.className === cls);
assert.deepEqual(heatTicks('duc-heatday').map((n) => textOf(n)), ['一', '', '三', '', '五', '', ''], 'weekday ticks Mon/Wed/Fri in the first grid column');
assert.deepEqual(
  heatTicks('duc-heatmonth').map((m) => [textOf(m), m.props.style.gridColumn, m.props.style.justifySelf]),
  [['10月', '2', 'start'], ['11月', '4', 'start']],
  'month ticks at the columns holding the 1st (end-anchored only when the tick sits in the last column)',
);
const heatCells = collectNodes(heatGrid).filter((n) => n.tag === 'div' && n.props.className === 'duc-cell duc-cellbtn');
assert.equal(heatCells.length, 35, '5 week columns × 7 rows = 35 cells (30 days + alignment)');
assert.ok(heatCells.every((c) => /^\d+$/.test(String(c.props.style.gridColumn)) && /^\d+$/.test(String(c.props.style.gridRow))), 'every cell placed explicitly inside the grid');
assert.equal(heatCells.filter((c) => typeof c.props.onClick === 'function').length, 35, 'every heatmap cell drills into its day');
assert.ok(/\.duc-heat-card\{align-self:start\}/.test(css), 'heat card keeps its own height in the Bento row');

// Background refresh keeps content mounted: the 15s poll used to swap the
// panel for a loading view, which collapsed the scroll container and threw
// a scrolled-down user back to the top.
const refreshBtn = findButtonWithText(tree, '⟳');
assert.ok(refreshBtn !== undefined, 'header refresh button present');
refreshBtn.props.onClick();
dirty = true;
tree = renderDashboard(); // registers the new-tick effect closures
pendingEffects.splice(0).forEach((fn) => fn()); // the fetch starts
tree = renderDashboard(); // the frame while the request is in flight
assert.match(textOf(tree), /请求总数/, 'content stays mounted during a background refresh');
assert.ok(!textOf(tree).includes('加载中'), 'no loading flash on a background poll');
await settle();
tree = renderDashboard();
assert.match(textOf(tree), /请求总数/, 'content intact after the refresh settles');

// Drive every tab via its real button.
const clickTab = async (label) => {
  const button = findButtonWithText(tree, label);
  assert.ok(button !== undefined, `tab button "${label}" found`);
  button.props.onClick();
  dirty = true;
  await settle();
  tree = renderDashboard();
};
// Click any element with an onClick and let the render settle.
const clickAndSettle = async (el, what) => {
  assert.ok(el !== undefined && el !== null, `${what} rendered`);
  el.props.onClick();
  dirty = true;
  await settle();
  tree = renderDashboard();
};
for (const label of ['请求', '台账', '费用', '总览', '请求']) {
  await clickTab(label);
}

assert.match(textOf(tree), /上一页/, 'requests pager rendered');
assert.equal(ducRoot()?.props['data-wide'], 'true', 'requests page uses the wide 1600px canvas');
assert.match(textOf(tree), /未知模型/, 'unnamed record reads as "未知模型" in the requests table');
assert.ok(!/\? \/ /.test(textOf(tree)), 'no raw "? /" in the requests table');

// Requests filters: provider/model/kind pickers share the session picker's
// chrome and open exclusively; the session picker loads nothing until
// opened (no eager context overview).
const pickerBtns = () => collectNodes(tree).filter(
  (n) => n.tag === 'button' && n.props.className === 'duc-pickerbtn');
const pickerBtn = () => pickerBtns()[3]; // provider / model / kind / session
assert.equal(pickerBtns().length, 4, 'four picker buttons rendered (provider/model/kind/session)');
assert.match(textOf(pickerBtns()[0]), /全部提供商/, 'provider picker defaults to all');
pickerBtns()[0].props.onClick();
dirty = true;
await settle();
tree = renderDashboard();
const providerRow = () => collectNodes(tree).find(
  (n) => n.tag === 'button' && n.props.className === 'duc-pickerrow' && textOf(n).includes('deepseek-account'));
assert.ok(providerRow() !== undefined, 'provider options populated');
// Outside pointer-down dismisses the open panel (native-select feel).
assert.ok((docListeners.mousedown ?? []).length > 0, 'open panel registered a document listener');
docListeners.mousedown.at(-1)({ target: { tag: 'outside' } });
dirty = true;
await settle();
tree = renderDashboard();
assert.ok(providerRow() === undefined, 'outside pointer-down closes the panel');
pickerBtns()[0].props.onClick(); // reopen without picking
dirty = true;
await settle();
tree = renderDashboard();
assert.ok(providerRow() !== undefined, 'provider panel reopened');
// Opening the model picker closes the provider panel (exclusive-open).
pickerBtns()[1].props.onClick();
dirty = true;
await settle();
tree = renderDashboard();
assert.ok(providerRow() === undefined, 'opening another picker closes the first panel');
const modelRow = collectNodes(tree).find(
  (n) => n.tag === 'button' && n.props.className === 'duc-pickerrow' && textOf(n).includes('glm-5.3'));
assert.ok(modelRow !== undefined, 'model options populated');
modelRow.props.onClick();
dirty = true;
await settle();
tree = renderDashboard();
assert.match(textOf(pickerBtns()[1]), /glm-5\.3/, 'model pick shows on the button');
assert.match(textOf(tree), /清除筛选/, 'clear button appears once a filter is set');
pickerBtns()[0].props.onClick();
dirty = true;
await settle();
tree = renderDashboard();
// Pointer-down inside the panel (on a row) keeps it open.
docListeners.mousedown.at(-1)({ target: providerRow() });
dirty = true;
await settle();
tree = renderDashboard();
assert.ok(providerRow() !== undefined, 'inside pointer-down keeps the panel open');
providerRow().props.onClick();
dirty = true;
await settle();
tree = renderDashboard();
assert.match(textOf(pickerBtns()[0]), /deepseek-account/, 'provider pick shows on the button');
findButtonWithText(tree, '清除筛选').props.onClick();
dirty = true;
await settle();
tree = renderDashboard();
assert.match(textOf(pickerBtns()[0]), /全部提供商/, 'clear resets the pickers');
assert.ok(
  !fetchedUrls.some((u) => u.endsWith('/context')),
  'no eager context-overview fetch on the requests page',
);
assert.ok(pickerBtn() !== undefined, 'session picker button rendered');
assert.match(textOf(pickerBtn()), /全部会话/, 'picker defaults to all sessions');

// Costs (unconfigured): ONE coverage card (two separate thin tracks) over
// "模型费用明细", which lists EVERY active model — unpriced rows greyed with
// a row-level 配置价格… entry; the card header keeps 导入参考价….
await clickTab('费用');
{
  assert.match(textOf(tree), /费用与定价覆盖/, 'coverage card rendered');
  assert.match(textOf(tree), /未配置价格/, 'pending notice guides to the reference-price button');
  assert.match(textOf(tree), /模型费用明细/, 'cost-by-model table rendered');
  assert.match(textOf(tree), /11 个模型/, 'every active model is listed');
  assert.match(textOf(tree), /输入 \/1M/, 'input price column present');
  assert.match(textOf(tree), /输出 \/1M/, 'output price column present');
  assert.match(textOf(tree), /缓存读 \/1M/, 'cache-read price column present');
  const thinBars = collectNodes(tree).filter((n) => n.tag === 'span' && n.props.className === 'duc-bar-thin');
  assert.equal(thinBars.length, 1, 'unconfigured: only the coverage track (no money distribution to show)');
  assert.match(textOf(tree), /Token 覆盖率–/, 'coverage reads "–" without a price list');
  const configureBtns = () => collectNodes(tree).filter((n) => n.tag === 'button' && textOf(n) === '配置价格…');
  assert.equal(configureBtns().length, 3, 'row-level 配置价格… only for NAMED models (glm, deepseek, mashiro)');
  assert.equal(collectNodes(tree).filter((n) => n.tag === 'tr' && n.props.className === 'duc-row-muted').length, 11, 'unpriced rows greyed');
  assert.equal(
    collectNodes(tree).filter((n) => n.tag === 'span' && n.props.className === 'duc-muted' && n.props.title === '无法定价：账本未记录提供商 / 模型名').length,
    8,
    'unnamed rows get an explained "–" instead of a button',
  );
  assert.ok(!collectNodes(tree).some((n) => n.tag === 'tr' && textOf(n).includes('未知模型') && collectNodes(n).some((c) => c.tag === 'button')), 'no 配置价格… button on any unknown-model row');
  assert.ok(!collectNodes(tree).some((n) => n.tag === 'div' && n.props.className === 'duc-grid'), 'no stat-card grid on the costs page');
  // Row-level entry: the sheet opens focused on THAT model — its row is
  // highlighted and (exact match with prices) pre-checked.
  const deepseekRow = collectNodes(tree).find((n) => n.tag === 'tr' && String(n.props.title ?? '').includes('单价') && textOf(n).includes('deepseek-flash'));
  const rowBtn = collectNodes(deepseekRow).find((n) => n.tag === 'button' && textOf(n) === '配置价格…');
  assert.ok(rowBtn !== undefined, 'deepseek row carries its own 配置价格…');
  rowBtn.props.onClick();
  dirty = true;
  await settle();
  tree = renderDashboard();
  assert.match(textOf(tree), /导入参考价/, 'row-level entry opens the sheet');
  const focusedRow = collectNodes(tree).find((n) => n.tag === 'tr' && n.props.className === 'duc-row-active');
  assert.ok(focusedRow !== undefined && textOf(focusedRow).includes('deepseek-flash'), 'the focused model row is highlighted');
  assert.equal(collectNodes(focusedRow).find((n) => n.tag === 'input' && n.props.type === 'checkbox').props.checked, true, 'focused row pre-checked (exact match with prices)');
  const cancelBtn = collectNodes(tree).find((n) => n.tag === 'button' && n.props.className === 'duc-btn-secondary' && textOf(n) === '取消');
  cancelBtn.props.onClick();
  dirty = true;
  await settle();
  tree = renderDashboard();
  assert.ok(collectNodes(tree).every((n) => n.props?.className !== 'duc-modal'), '取消 closes the sheet without importing');
}

// Costs (configured): coverage + distribution tracks, labeled price cells.
costsConfigured = true;
{
  // The overview cost card asks the SAME windowed question as the costs page
  // (/costs?from=…) — the same "30 天" can no longer show two amounts. The
  // range badge sits on the card; the all-time total is demoted to the sub-line.
  const windowedBefore = fetchedUrls.filter((u) => u.includes('/costs?from=')).length;
  await clickTab('总览');
  assert.ok(
    fetchedUrls.filter((u) => u.includes('/costs?from=')).length > windowedBefore,
    'overview fetches the windowed /costs for its cost card',
  );
  assert.match(textOf(tree), /近 30 天/, 'range scope badge rendered on the overview');
  assert.match(textOf(tree), /全部时间/, 'all-time scope badges rendered on the overview');
  assert.match(textOf(tree), /估算 · 全部时间 (?:US)?\$12\.346/, 'all-time cost kept as the sub-line, not the headline');
}
await clickTab('费用');
assert.match(textOf(tree), /USD/, 'configured cost view rendered');
assert.match(textOf(tree), /1\.10/, 'configured price cell rendered');
// Column cap: a 6-decimal unit price rounds to 4 decimals in ITS column and
// does not stretch the neighbouring price columns (each column is uniform on
// its own); the unrounded figure lives on the cell title.
assert.match(textOf(tree), /US\$0\.0796(?!0)/, '6-decimal unit price rounds to the 4-decimal column cap');
assert.match(textOf(tree), /US\$1\.10US\$4\.40/, 'neighbouring price columns keep their own 2-decimal width');
assert.ok(
  collectNodes(tree).some((n) => n.tag === 'td' && String(n.props.title ?? '').includes('0.079605')),
  'unrounded 6-decimal price kept on the cell title',
);
assert.match(textOf(tree), /回溯估算/, 'retro-pricing note rendered when retro rows exist');
{
  // Two SEPARATE tracks: TOKEN coverage (97% = 1.85e9/1.9e9, request share as
  // the sub-line) and the money distribution across priced models never
  // share one.
  const covRows = collectNodes(tree).filter((n) => n.tag === 'div' && n.props.className === 'duc-covrow');
  assert.equal(covRows.length, 2, 'coverage row + one distribution row per currency');
  const labelOf = (row) => textOf(collectNodes(row).find((n) => n.tag === 'span' && n.props.className === 'duc-covlabel'));
  const valueOf = (row) => textOf(collectNodes(row).find((n) => n.tag === 'span' && n.props.className === 'duc-covvalue'));
  const fillOf = (row) => collectNodes(row)
    .filter((n) => n.tag === 'span' && n.props.className === 'duc-bar-thin')
    .flatMap((bar) => collectNodes(bar).filter((n) => n.tag === 'i'));
  assert.equal(labelOf(covRows[0]), 'Token 覆盖率', 'bar 1 is TOKEN coverage');
  assert.equal(fillOf(covRows[0])[0].props.style.width, '97%', 'coverage fill = priced token share (1.85e9/1.9e9)');
  assert.equal(valueOf(covRows[0]), '97% · 18.5亿 / 19.0亿 tokens', 'coverage value names the token counts');
  assert.equal(textOf(collectNodes(covRows[0]).find((n) => n.tag === 'span' && n.props.className === 'duc-covsub')), '请求口径 590 / 600（98%）', 'request share kept as the sub-line');
  assert.equal(labelOf(covRows[1]), '已计价模型费用分布 · USD', 'bar 2 is the cost distribution (per currency)');
  assert.deepEqual(fillOf(covRows[1]).map((i) => [i.props.style.width, i.props.style.background.toUpperCase()]), [['97.20%', '#007AFF'], ['2.80%', '#34C759']], 'distribution segments are money shares with palette colors');
  assert.equal(valueOf(covRows[1]), '≈ US$12.346', 'distribution row shows the windowed total');
  const distLegend = collectNodes(covRows[1]).filter((n) => n.tag === 'span' && n.props.className === 'duc-legend-item');
  assert.deepEqual(distLegend.map((item) => [textOf(collectNodes(item).find((n) => n.tag === 'span' && n.props.className === 'duc-legend-label')), textOf(collectNodes(item).find((n) => n.tag === 'span' && n.props.className === 'duc-legend-trail'))]), [['glm / glm-5.3', '97.2%'], ['mashiro / claude-opus-5-5', '2.8%']], 'legend: model name in the truncating span, share % in its own span');
  assert.ok(/\.duc-legend-trail\{flex:none/.test(css), 'the share span never truncates');
  const configureBtns2 = collectNodes(tree).filter((n) => n.tag === 'button' && textOf(n) === '配置价格…');
  assert.equal(configureBtns2.length, 1, 'only deepseek (named, unpriced) keeps its 配置价格… entry');
  assert.equal(collectNodes(tree).filter((n) => n.tag === 'tr' && n.props.className === 'duc-row-muted').length, 9, 'only unpriced rows greyed (deepseek + 8 unnamed)');
  assert.match(textOf(tree), /11 个模型/, 'table counts models, not rows');
  // Partially priced: the FULL request count from usage facts, plus the priced share.
  const glmRow = collectNodes(tree).find((n) => n.tag === 'tr' && textOf(n).includes('glm / glm-5.3') && collectNodes(n).some((c) => c.tag === 'td'));
  const glmReqCell = collectNodes(glmRow).filter((n) => n.tag === 'td')[1];
  assert.equal(textOf(collectNodes(glmReqCell).find((n) => n.text !== undefined)), '500', 'requests cell shows the FULL window count (500), not the priced count');
  const sub = collectNodes(glmReqCell).find((n) => n.tag === 'div' && n.props.className === 'duc-subcount');
  assert.equal(textOf(sub), '380 / 500 已计价', 'partially priced model names its priced share');
  assert.match(String(sub.props.title), /价格表自 .* 起生效，此前的请求不计价/, 'and explains why (effective date)');
  // Several distinct prices inside the window → one "多档" cell whose hover
  // lists every tier that applied (never three "–").
  const mashiroRow = collectNodes(tree).find((n) => n.tag === 'tr' && textOf(n).includes('claude-opus-5-5') && !textOf(n).includes('未知模型'));
  assert.ok(mashiroRow !== undefined, 'mashiro row rendered');
  const tierCell = collectNodes(mashiroRow).find((n) => n.tag === 'td' && n.props.colSpan === 3);
  assert.ok(tierCell !== undefined, 'price columns merged into one multi-tier cell');
  assert.equal(textOf(tierCell), '多档', 'readable hint instead of "–"');
  assert.match(String(tierCell.props.title), /统计窗口内跨越多档单价（按生效日）：\nopenrouter 2026-11-11（.* 起）× 80 请求 — 输入 5 · 输出 25 · 缓存读 0\.5 \/1M\nopenrouter 2026-12-03（.* 起）× 40 请求 — 输入 5\.5 · 输出 27\.5 · 缓存读 0\.55 \/1M/, 'hover lists every tier with its date, requests and prices');
  assert.match(textOf(mashiroRow), /US\$0\.3457/, 'its cost is still shown');
}

// Configured but nothing covered yet (the list starts today, history is not
// priced retroactively): the page must explain, not read as "no data".
costsZeroPriced = true;
await clickTab('总览');
await clickTab('费用');
assert.ok(!textOf(tree).includes('暂无数据'), 'usage present → not the bare empty state');
assert.match(textOf(tree), /此前的请求不计价/, 'retroactive-pricing explanation rendered');
assert.match(textOf(tree), /0% · 0 \/ 19\.0亿 tokens/, 'coverage bar reads 0 tokens of 19.0亿 (no money distribution row)');
assert.match(textOf(tree), /请求口径 0 \/ 600（0%）/, 'request sub-line reads 0 of 600');
assert.match(textOf(tree), /glm \/ glm-5\.3/, 'usage table still lists models from usage facts');
assert.equal(collectNodes(tree).filter((n) => n.tag === 'div' && n.props.className === 'duc-covrow').length, 1, 'no distribution track without priced money');
costsZeroPriced = false;

// Reference-price import as a macOS sheet: explicit button, per-row
// confirmation, POST only the checked rows, notice after import. Layout:
// fixed head / scrolling table body / fixed footer (history choice left,
// Cancel + solid primary right). Header checkbox selects/inverts the
// importable rows; price categories are separate uniform-precision columns;
// no-match / unnamed rows collapse into a bottom group.
costsConfigured = false;
await clickTab('总览');
await clickTab('费用');
const suggestButton = findButtonWithText(tree, '参考价');
assert.ok(suggestButton !== undefined, 'suggest button rendered');
suggestButton.props.onClick();
dirty = true;
await settle();
tree = renderDashboard();
assert.match(textOf(tree), /导入参考价/, 'suggest sheet rendered');
assert.match(textOf(tree), /OpenRouter/, 'source line rendered');
assert.match(textOf(tree), /z-ai\/glm-5\.3/, 'suggestion match rendered');
// Sheet structure: head, body (table only), footer with radios + actions.
const sheet = () => collectNodes(tree).find((n) => n.tag === 'div' && n.props.className === 'duc-modal');
assert.ok(sheet() !== undefined, 'sheet container rendered');
const sheetPart = (name) => collectNodes(sheet()).find((n) => n.tag === 'div' && n.props.className === name);
assert.ok(sheetPart('duc-modal-head') !== undefined && textOf(sheetPart('duc-modal-head')).includes('导入参考价'), 'fixed head carries the title');
assert.ok(sheetPart('duc-modal-body') !== undefined && collectNodes(sheetPart('duc-modal-body')).some((n) => n.tag === 'table'), 'body holds the table');
assert.ok(!collectNodes(sheetPart('duc-modal-body')).some((n) => n.tag === 'input' && n.props.type === 'radio'), 'history radios are NOT buried in the scrolling body');
const sheetFoot = () => sheetPart('duc-modal-foot');
assert.ok(sheetFoot() !== undefined, 'fixed footer rendered');
const footActions = () => collectNodes(sheetFoot()).find((n) => n.tag === 'div' && n.props.className === 'duc-modal-foot-actions');
const footButtons = () => collectNodes(footActions()).filter((n) => n.tag === 'button');
assert.deepEqual(footButtons().map((b) => [b.props.className]), [['duc-btn-secondary'], ['duc-btn-primary']], 'footer: secondary 取消 left of the solid primary');
assert.match(textOf(footButtons()[0]), /^取消$/, 'cancel is the secondary button');
assert.match(textOf(footButtons()[1]), /^导入所选 \(\d+\)$/, 'primary names the selection count');
assert.ok(/\.duc-btn-primary\{border:none;background:#007AFF;color:#fff/.test(css), 'primary button is solid #007AFF with white text');
// Anomalous rows (no match / missing model name) collapsed by default.
assert.match(textOf(tree), /需要处理 · 无匹配或缺少模型名（1）/, 'issue group header names the collapsed rows');
assert.ok(!textOf(tree).includes('gpt-6.1-sol'), 'unmatched row hidden until the group is expanded');
const checkboxes = () => collectNodes(tree).filter((n) => n.tag === 'input' && n.props.type === 'checkbox');
let boxes = checkboxes();
assert.equal(boxes.length, 5, 'header checkbox + one per visible suggestion (4 main rows)');
assert.equal(boxes[0].props.checked, false, 'header checkbox unchecked while some importable rows are unchecked');
assert.equal(boxes[0].props['aria-label'], '全选 / 反选（仅可导入的行）', 'header checkbox is the select-all control');
// Price columns: separate, uniform precision per column (input column: 1.10 / 0.27 / 3 → 2 decimals).
const sheetTable = () => collectNodes(sheetPart('duc-modal-body')).find((n) => n.tag === 'table');
const sheetHeaders = collectNodes(sheetTable()).filter((n) => n.tag === 'th').map(textOf);
assert.deepEqual(sheetHeaders.slice(1), ['提供商 / 模型', '匹配', '输入 /1M', '输出 /1M', '缓存读 /1M', '缓存写 /1M'], 'one column per price category');
const normRow = collectNodes(sheetTable()).find((n) => n.tag === 'tr' && textOf(n).includes('claude5-5'));
assert.match(textOf(normRow), /US\$3\.00US\$15\.00US\$0\.300US\$3\.75$/, 'price cells aligned in their own columns; the cache-read column shares its widest precision (0.007 → 3 decimals)');
// Expand the issue group and verify its rows.
const issueHead = collectNodes(sheetTable()).find((n) => n.tag === 'tr' && n.props.className === 'duc-issue-head');
issueHead.props.onClick();
dirty = true;
await settle();
tree = renderDashboard();
assert.match(textOf(tree), /gpt-6\.1-sol/, 'issue rows visible after expanding');
boxes = checkboxes();
assert.equal(boxes.length, 6, 'header + 5 suggestion checkboxes after expanding');
assert.equal(boxes[5].props.disabled, true, 'unmatched row (bottom group) disabled');
assert.equal(boxes[3].props.checked, false, 'normalized match not pre-checked');
assert.equal(boxes[3].props.disabled, false, 'sole normalized candidate importable');
assert.equal(boxes[4].props.checked, false, 'ambiguous row not pre-checked');
assert.equal(boxes[4].props.disabled, true, 'ambiguous row disabled until a candidate is picked');
// Select-all / invert: every importable row toggles together; disabled rows untouched.
boxes[0].props.onClick();
dirty = true;
await settle();
tree = renderDashboard();
assert.deepEqual(checkboxes().map((b) => b.props.checked), [true, true, true, true, false, false], 'first click selects every importable row only (glm, deepseek, normalized claude; unmatched / ambiguous stay off)');
boxes = checkboxes();
boxes[0].props.onClick();
dirty = true;
await settle();
tree = renderDashboard();
assert.deepEqual(checkboxes().map((b) => b.props.checked), [false, false, false, false, false, false], 'second click inverts back to none');
boxes[1].props.onClick(); // glm back on
boxes[2].props.onClick(); // deepseek on
dirty = true;
await settle();
tree = renderDashboard();
const normTip = collectNodes(tree).find(
  (n) => n.tag === 'td' && String(n.props.title ?? '').includes('claude5-5 → anthropic/claude5.5'));
assert.ok(normTip !== undefined, 'normalized reason tooltip rendered');
// Single-line cell like every other row; pending mark visible, detail in tooltip.
assert.match(textOf(tree), /归一化 · 待确认/, 'unchecked normalized row marked pending');
const candSelect = collectNodes(tree).find(
  (n) => n.tag === 'select' && textOf(n).includes('选择候选'));
assert.ok(candSelect !== undefined, 'manual-pick select rendered');
const ambTip = collectNodes(tree).find(
  (n) => n.tag === 'td' && String(n.props.title ?? '').includes('存在多个候选'));
assert.ok(ambTip !== undefined, 'ambiguity reason kept in the tooltip');
assert.deepEqual(
  collectNodes(candSelect).filter((n) => n.tag === 'option').map((n) => n.props.value),
  ['', 'openrouter/qwen-4.6', 'qwenlab/qwen-4.6'],
  'sorted candidate options, no auto-pick');
candSelect.props.onChange({ target: { value: 'qwenlab/qwen-4.6' } });
dirty = true;
await settle();
tree = renderDashboard();
let boxes2 = checkboxes();
assert.equal(boxes2[4].props.disabled, false, 'ambiguous row enabled after the manual pick');
assert.equal(boxes2[4].props.checked, false, 'manual pick does not auto-check');
boxes2[2].props.onClick(); // uncheck deepseek-flash
boxes2[3].props.onClick(); // confirm the normalized single
boxes2[4].props.onClick(); // confirm the manually picked candidate
dirty = true;
await settle();
tree = renderDashboard();
// History choice lives in the fixed footer: three options when pre-history
// exists; retro mode rides along.
assert.match(textOf(tree), /早于今天的请求/, 'history facts surfaced in the footer');
const radios = collectNodes(sheetFoot()).filter((n) => n.tag === 'input' && n.props.type === 'radio');
assert.equal(radios.length, 3, 'three history choices offered in the footer');
const retroRadio = radios.find((r) => r.props.value === 'retro');
assert.ok(retroRadio !== undefined, 'retroactive option present');
retroRadio.props.onClick();
dirty = true;
await settle();
tree = renderDashboard();
const importButton = collectNodes(sheetFoot()).find((n) => n.tag === 'button' && n.props.className === 'duc-btn-primary');
assert.ok(importButton !== undefined, 'import button rendered');
assert.equal(importButton.props.disabled, false, 'primary enabled with a selection');
assert.match(textOf(importButton), /\(3\)/, 'three rows selected after unchecking and confirms');
const costsFetches = () => fetchedUrls.filter((u) => u.includes('/costs?from=')).length;
const fetchesBeforeImport = costsFetches();
importButton.props.onClick();
dirty = true;
await settle();
tree = renderDashboard();
assert.ok(costsFetches() > fetchesBeforeImport, 'import success immediately re-pulls /costs (the plugin re-applies its config; no restart)');
assert.ok(importedBody !== null, 'import request posted');
assert.equal(importedBody.models.length, 3, 'only the checked rows posted');
assert.equal(importedBody.models[0].model, 'glm-5.3');
assert.equal(importedBody.models[0].cacheWrite, 0.7);
const claudeRow = importedBody.models.find((m) => m.model === 'claude5-5');
assert.equal(claudeRow?.input, 3, 'normalized single posts its catalog prices');
assert.equal(claudeRow?.sourceModel, 'anthropic/claude5.5', 'normalized row records its catalog source');
const qwenRow = importedBody.models.find((m) => m.model === 'qwen-4-6');
assert.equal(qwenRow?.input, 0.6, 'manual pick posts the chosen candidate prices');
assert.equal(qwenRow?.output, 2.4);
assert.equal(qwenRow?.sourceModel, 'qwenlab/qwen-4.6', 'manual pick records the chosen candidate as its source');
assert.equal(importedBody.models[0]?.sourceModel, 'z-ai/glm-5.3', 'cross-namespace suffix match records its source');
assert.equal(importedBody.retroactive, true, 'the retro choice rides along with the import');
{
  const noticeBar = collectNodes(tree).find((n) => n.tag === 'div' && n.props.className === 'duc-notice');
  assert.ok(noticeBar !== undefined && noticeBar.props.role === 'status', 'imported notice sits in a notice bar (role=status), not bare on the canvas');
  assert.match(textOf(noticeBar), /参考价已导入并立即生效/, 'imported notice says it applied immediately (no restart copy)');
  assert.ok(!textOf(noticeBar).includes('重启'), 'no "restart DSH" wording remains');
}
// The overview's cost card must not keep the pre-import coverage: switching
// back re-pulls the windowed /costs (priceRev invalidation).
{
  const before = costsFetches();
  await clickTab('总览');
  assert.ok(costsFetches() > before, 'overview cost card re-pulls /costs after a price import');
}

// Context diagnostics live INSIDE the requests page: the session picker
// (lazy /sessions on open, searchable tree) embeds the panel on pick.
await clickTab('请求');
pickerBtn().props.onClick();
dirty = true;
await settle();
tree = renderDashboard();
const pickerSearch = () => collectNodes(tree).find(
  (n) => n.tag === 'input' && typeof n.props.onChange === 'function'
    && String(n.props.placeholder ?? '').includes('搜索会话'),
);
assert.ok(pickerSearch() !== undefined, 'picker search input rendered');
assert.match(textOf(tree), /子代理/, 'subagent badge shown in the picker tree');
assert.ok(
  fetchedUrls.some((u) => u.includes('/sessions')),
  'picker lazy-loaded the session list on open',
);
const pickRow = (label) => collectNodes(tree).find(
  (n) => n.tag === 'button' && n.props.className === 'duc-pickerrow' && textOf(n).includes(label),
);
const run2 = pickRow('run 2');
assert.ok(run2 !== undefined, 'session options labeled with titles');
run2.props.onClick();
dirty = true;
await settle();
tree = renderDashboard();
assert.match(textOf(pickerBtn()), /run 2/, 'picker shows the picked session');
assert.match(textOf(tree), /seq 10/, 'context series chart rendered');
assert.match(textOf(tree), /seq 18/, 'chart spans the whole series by default');
assert.match(textOf(tree), /所选会话/, 'panel metrics bound to the selected session');
// Header: the human title leads, the session id is secondary (mono, muted).
const ctxHead = collectNodes(tree).find((n) => n.tag === 'div' && n.props.className === 'duc-ctx-head');
assert.ok(ctxHead !== undefined, 'context header rendered');
assert.deepEqual(
  collectNodes(ctxHead).filter((n) => ['h3', 'span'].includes(n.tag)).map((n) => [n.props.className, textOf(n)]),
  [['duc-small duc-muted', '所选会话'], ['duc-ctx-title', 'Verify dashboard rendering (run 2)'], ['duc-ctx-id duc-mono', 'session-x-1234567890']],
  'title first, id demoted to a muted mono secondary',
);
// Metric strip: the four cards folded into ONE row (plus the window), so the
// chart and the diagnostics fit on one screen.
const metrics = collectNodes(tree).filter((n) => n.tag === 'div' && n.props.className === 'duc-metric');
assert.equal(metrics.length, 5, 'five metrics in the strip (last input / delta / max / compactions / window)');
assert.ok(/\.duc-metrics\{display:grid;grid-template-columns:repeat\(auto-fit,minmax\(120px,1fr\)\);/.test(css), 'metrics spread evenly across the strip (grid, equal tracks)');
const metricText = (i) => textOf(metrics[i]);
assert.match(metricText(0), /^最近输入3,00011月10日 11:24$/, 'last input with its timestamp');
assert.match(metricText(1), /^较上次-6,500上次 9,500$/, 'delta is an exact signed integer and names the EXACT previous input (no rounding ambiguity)');
assert.match(metricText(2), /^历史最大输入4\.5万有用量\/全部请求 6 \/ 42$/, 'max input with observed/total');
assert.match(metricText(3), /^压缩2/, 'compaction count');
assert.match(metricText(4), /^窗口200万占窗口 <1%$/, 'window (latest declaration) in the chart\'s loose compact form ("200万", not "200.0万") with its share (sub-1% reads "<1%")');
assert.ok(collectNodes(tree).filter((n) => n.tag === 'div' && n.props.className === 'duc-grid').length === 0, 'no stat-card grid remains on the requests page');
assert.ok(
  String(metrics[4].props.title ?? '').includes('窗口剩余'),
  'window headroom disclaimer kept on the window metric (hover)',
);
assert.ok(
  String(metrics[1].props.title ?? '').includes('3,000 − 9,500'),
  'delta hover shows the exact subtraction',
);

// Diagnostics chrome: range selector, attempts layer, window segments.
assert.match(textOf(tree), /最近 50/, 'range selector rendered');
assert.match(textOf(tree), /全部/, 'all-range option rendered');
assert.match(textOf(tree), /尝试\/重试/, 'attempts toggle rendered');
assert.match(textOf(tree), /显示 8 \/ 9/, 'shown/total count is labeled (no stray "8 / 9")');
assert.match(textOf(tree), /100万/, 'first window segment labeled');
assert.match(textOf(tree), /200万/, 'window drawn as segments, not one max line');
assert.match(textOf(tree), /⇄/, 'model-switch marker rendered');
// Pixel-coordinate context chart: 720×240 1:1 viewBox, compaction dots sit ON
// the line's inflection inside the plot with a white ring (never above the top
// line), a soft area fill under the line, and only the LATEST window segment
// carries a visible label (older values stay on hover titles).
const ctxSvg = collectNodes(tree).find((n) => n.tag === 'svg' && n.props['aria-label'] === '上下文走势');
assert.ok(ctxSvg !== undefined, 'context svg present');
assert.equal(ctxSvg.props.width, 720, 'context svg width = measured container width (fallback 720)');
assert.equal(ctxSvg.props.height, 240, 'context svg height 240 (spec 220–260)');
assert.equal(ctxSvg.props.viewBox, '0 0 720 240', 'context viewBox matches pixel size 1:1');
const cmpDots = collectNodes(ctxSvg).filter((n) => n.tag === 'circle' && n.props.r === 4);
assert.equal(cmpDots.length, 2, 'one red dot per compaction');
// Paint order: the red compaction dots come AFTER the input polyline and the
// blue last-input dot, so the cliff vertex never reads as a blue dot.
const paintOrder = collectNodes(ctxSvg).map((n) => (n.tag === 'polyline' ? 'polyline' : n.tag === 'circle' && n.props.r === 4 ? 'cmpdot' : n.tag === 'circle' && n.props.r === 3 ? 'lastchat' : null)).filter(Boolean);
assert.ok(paintOrder.indexOf('polyline') < paintOrder.indexOf('cmpdot'), 'compaction dots are painted above the input line');
assert.ok(paintOrder.indexOf('lastchat') < paintOrder.indexOf('cmpdot'), 'compaction dots are painted above the last-input dot');
assert.ok(cmpDots.every((d) => d.props.style.strokeWidth === 2), 'compaction dots carry a 2px white ring');
for (const dot of cmpDots) {
  assert.equal(String(dot.props.style?.stroke).toUpperCase(), '#FFFFFF', 'compaction dot has a white ring');
  assert.ok(dot.props.cy >= 19, `compaction dot stays inside the plot (cy=${dot.props.cy.toFixed(1)})`);
}
// seq 12 (45,000) is the last chat input before the first compaction: the dot sits at that height.
assert.ok(Math.abs(cmpDots[0].props.cy - cmpDots[1].props.cy) > 1, 'dots follow the actual line heights (45,000 vs 9,500)');
assert.ok(
  collectNodes(ctxSvg).some((n) => n.tag === 'path' && n.props.style?.fill === 'url(#duc-ctx-area)'),
  'area fill under the input line',
);
const windowLabels = collectNodes(ctxSvg)
  .filter((n) => n.tag === 'text' && n.props.style?.fill === '#FF9500' && /万/.test(textOf(n)));
assert.equal(windowLabels.length, 1, 'exactly one visible window limit label');
assert.match(textOf(windowLabels[0]), /200万/, 'the visible label is the LATEST window (2,000,000)');
assert.ok(collectNodes(ctxSvg).some((n) => n.tag === 'title' && textOf(n).includes('100万')), 'older window value kept on its hover title');
assert.match(textOf(tree), /悬停查看数值/, 'persistent chart hint rendered');
const compactionMarks = collectNodes(tree)
  .filter((n) => n.tag === 'line' && n.props['stroke-dasharray'] === '2 3');
assert.equal(compactionMarks.length, 2, 'both compactions carry a vertical mark');
// Single overlay event layer: hover/click compute the NEAREST sample from
// the mouse x (per-point strips overlapped below ~6px spacing and the
// topmost strip silently selected the wrong request).
const overlay = () => collectNodes(tree).find(
  (n) => n.tag === 'rect' && typeof n.props.onMouseMove === 'function' && typeof n.props.onClick === 'function',
);
assert.ok(overlay() !== undefined, 'single overlay event layer present');
assert.ok(
  !collectNodes(tree).some((n) => n.tag === 'rect' && typeof n.props.onMouseEnter === 'function'),
  'no per-point hit strips remain',
);
// Pointer events on the PLOT-AREA rect (x = PAD_L = 52): like a real DOM,
// its bounding rect starts at the plot's left edge, so the chart must not
// subtract the gutter a second time (the first version did, dragging every
// hit one gutter to the left of the pointer).
const evAt = (i, n) => ({
  clientX: 52 + i * (660 / (n - 1)),
  currentTarget: { getBoundingClientRect: () => ({ left: 52, width: 660 }) },
});

// Hover a point: tooltip with time/seq/model/input and delta.
overlay().props.onMouseMove(evAt(2, 8)); // seq 12: switch point, delta +15,000
dirty = true;
await settle();
tree = renderDashboard();
assert.match(textOf(tree), /glm-5\.3-flash/, 'tooltip shows the model at the point');
assert.match(textOf(tree), /\+1\.5万/, 'tooltip shows the delta vs previous request');
assert.match(textOf(tree), /本次输入 4\.5万/, 'tooltip says 本次输入 (this point), distinct from the strip\'s 最近输入 (latest)');
assert.ok(!textOf(tree).includes('最近输入 4.5万'), 'the strip\'s 最近输入 wording never leaks into the tooltip');
assert.match(textOf(tree), /点击查看请求详情/, 'tooltip hints the drill-down');
// Hit math: the hover line sits under the pointer (plot-area rect already
// excludes the axis gutter — no second PAD_L subtraction).
{
  const svgNow = collectNodes(tree).find((n) => n.tag === 'svg' && n.props['aria-label'] === '上下文走势');
  const hoverLineNow = collectNodes(svgNow).find((n) => n.tag === 'line' && n.props.style?.opacity === 0.45);
  const expectedX = 52 + 2 * (660 / 7);
  assert.ok(Math.abs(hoverLineNow.props.x1 - expectedX) < 0.01, `hover line under the pointer (x=${hoverLineNow.props.x1.toFixed(1)} vs clientX ${expectedX.toFixed(1)})`);
}
overlay().props.onMouseLeave();
dirty = true;
await settle();
tree = renderDashboard();

// Click a point: the request opens in the page's right-hand inspector drawer
// (the same one table rows use) — no full-width inline card below the chart.
const drawer = () => collectNodes(tree).find((n) => n.tag === 'aside' && n.props.className === 'duc-aside');
overlay().props.onClick(evAt(2, 8));
dirty = true;
await settle();
tree = renderDashboard();
assert.ok(drawer() !== undefined && textOf(drawer()).includes('请求详情 · seq 12'), 'point click opens the inspector drawer');
assert.match(textOf(drawer()), /Token 明细/, 'token breakdown present');
assert.match(textOf(drawer()), /\$0\.0015/, 'per-request estimate joined from cost entries');
assert.ok(collectNodes(tree).some((n) => n.tag === 'circle' && n.props.r === 5), 'inspected point marked on the chart');
assert.ok(
  !collectNodes(collectNodes(tree).find((n) => n.tag === 'div' && n.props.className === 'duc-req-main')).some((n) => n.tag === 'dl' && n.props.className === 'duc-kv'),
  'no inline key/value detail card below the chart (the list column stays as it was)',
);
findButtonWithText(drawer(), '关闭').props.onClick();
dirty = true;
await settle();
tree = renderDashboard();
assert.ok(!textOf(tree).includes('请求详情 · seq 12'), 'drill-down closes');
assert.ok(drawer() === undefined, 'drawer column released');

// Exact-text match: the range chip is plain "全部", while the filter
// pickers now read "全部提供商 / 全部模型 / 全部类型".
const allRangeBtn = () => collectNodes(tree).find(
  (n) => n.tag === 'button' && textOf(n) === '全部' && typeof n.props.onClick === 'function');
// Click a compaction mark: marker row, its duration and estimate.
overlay().props.onClick(evAt(3, 8)); // seq 13 compaction
dirty = true;
await settle();
tree = renderDashboard();
assert.match(textOf(tree), /请求详情 · seq 13/, 'compaction drill-down pinned');
assert.match(textOf(tree), /压缩点（无输入数据）/, 'marker flagged instead of a fake 0 input');
assert.match(textOf(tree), /8\.5 s/, 'compaction duration joined');
assert.match(textOf(tree), /\$0\.0003/, 'compaction estimate joined');
findButtonWithText(tree, '关闭').props.onClick();
dirty = true;
await settle();
tree = renderDashboard();

// Compaction diagnostics list: the difference is after − before (a
// reduction reads NEGATIVE), never a "savings" claim; the count carries a
// unit (no stray number in the corner); columns that are "–" in EVERY row
// would be dropped (here seq 13 has a duration and a cost, so they stay).
assert.match(textOf(tree), /压缩诊断/, 'diagnostics section rendered');
assert.match(textOf(tree), /压缩后 − 压缩前/, 'difference column labeled as after − before');
assert.match(textOf(tree), /非实际节省量/, 'not-savings disclaimer rendered');
assert.match(textOf(tree), /非实际节省量；费用为估算/, 'cost clause shown while the cost column is shown');
assert.match(textOf(tree), /2 次/, 'compaction count carries a unit');
const diagTable = () => collectNodes(tree).find(
  (n) => n.tag === 'table' && collectNodes(n).some((c) => c.tag === 'th' && textOf(c) === '压缩后 − 压缩前'));
const diagRows = () => collectNodes(diagTable()).filter((n) => n.tag === 'tr' && typeof n.props.onMouseEnter === 'function');
assert.equal(diagRows().length, 2, 'one diagnostics row per compaction');
// Newest first: seq 17 (9,500 → 3,000) then seq 13 (45,000 → 8,000).
assert.match(textOf(diagRows()[0]), /-6,50032%/, 'seq 17: 9,500 → 3,000 reads −6,500 (32%)');
assert.match(textOf(diagRows()[1]), /-3\.7万18%/, 'seq 13: 45,000 → 8,000 reads −3.7万 (18%)');
assert.deepEqual(
  collectNodes(diagTable()).filter((n) => n.tag === 'th').map(textOf),
  ['时间', '压缩前最后输入', '压缩后首次输入', '压缩后 − 压缩前', '比例', '耗时', '≈ 费用'],
  'duration / cost columns kept while any row has a value',
);

// Chart ↔ diagnostics linkage through ONE shared hover index: hovering a
// row lights its chart mark (and draws the hover line there), hovering the
// mark lights the row; clicking either side pins the compaction.
const ctxSvgNow = () => collectNodes(tree).find((n) => n.tag === 'svg' && n.props['aria-label'] === '上下文走势');
const markAt = (i) => collectNodes(ctxSvgNow()).find((n) => n.tag === 'g' && n.props.key === `cmp${i}`);
const markLine = (i) => collectNodes(markAt(i)).find((n) => n.tag === 'line');
const hoverLine = () => collectNodes(ctxSvgNow()).find((n) => n.tag === 'line' && n.props.style?.opacity === 0.45);
// Samples (range 50, attempts hidden): seq 10,11,12,13,14,16,17,18 → seq 13 = index 3, seq 17 = index 6.
diagRows()[1].props.onMouseEnter(); // seq 13
dirty = true;
await settle();
tree = renderDashboard();
assert.equal(diagRows()[1].props['aria-selected'], 'true', 'hovered diagnostics row highlighted');
assert.equal(markAt(3).props['data-active'], 'true', 'its chart mark is active (thicker)');
assert.equal(markLine(3).props.strokeWidth, 2, 'active mark thickens');
assert.equal(hoverLine()?.props.x1, markLine(3).props.x1, 'chart hover line sits on that mark');
diagRows()[1].props.onMouseLeave();
dirty = true;
await settle();
tree = renderDashboard();
assert.equal(diagRows()[1].props['aria-selected'], 'false', 'leaving the row clears the highlight');
assert.ok(hoverLine() === undefined, 'and clears the chart hover');
overlay().props.onMouseMove(evAt(6, 8)); // seq 17 compaction on the chart
dirty = true;
await settle();
tree = renderDashboard();
assert.equal(diagRows()[0].props['aria-selected'], 'true', 'hovering the chart mark lights its diagnostics row');
assert.equal(markAt(6).props['data-active'], 'true', 'the hovered mark is active');
overlay().props.onMouseLeave();
dirty = true;
await settle();
tree = renderDashboard();
diagRows()[1].props.onClick(); // pin seq 13 from the table
dirty = true;
await settle();
tree = renderDashboard();
assert.match(textOf(tree), /请求详情 · seq 13/, 'clicking a diagnostics row pins that compaction');
assert.equal(diagRows()[1].props['aria-selected'], 'true', 'pinned compaction row stays highlighted');
assert.equal(markAt(3).props['data-active'], 'true', 'pinned compaction mark stays active');
findButtonWithText(tree, '关闭').props.onClick();
dirty = true;
await settle();
tree = renderDashboard();
assert.equal(diagRows()[1].props['aria-selected'], 'false', 'unpinning clears the row');

// Attempts layer: toggle on, hollow dot, error badge on drill-down.
findButtonWithText(tree, '尝试/重试').props.onClick();
dirty = true;
await settle();
tree = renderDashboard();
assert.match(textOf(tree), /9 \/ 9/, 'attempt joins the series when toggled');
assert.ok(collectNodes(tree).some((n) => n.tag === 'circle' && n.props.fill === 'none'), 'attempt plotted as hollow dot');
// seq 15 attempt (9 samples with the layer on), errorCode SERVER.
overlay().props.onClick(evAt(5, 9));
dirty = true;
await settle();
tree = renderDashboard();
assert.match(textOf(tree), /请求详情 · seq 15/, 'attempt drill-down pinned');
assert.match(textOf(tree), /SERVER/, 'failed attempt shows its error code');
findButtonWithText(tree, '关闭').props.onClick();
dirty = true;
await settle();
tree = renderDashboard();

// Range switching works and keeps the view consistent.
allRangeBtn().props.onClick();
dirty = true;
await settle();
tree = renderDashboard();
assert.match(textOf(tree), /9 \/ 9/, 'all-range keeps every sample');
findButtonWithText(tree, '最近 50').props.onClick();
dirty = true;
await settle();
tree = renderDashboard();
assert.match(textOf(tree), /seq 10/, 'narrow range still renders the series');

// Clearing via the picker's "all sessions" entry removes the panel.
pickerBtn().props.onClick();
dirty = true;
await settle();
tree = renderDashboard();
pickRow('全部会话').props.onClick();
dirty = true;
await settle();
tree = renderDashboard();
assert.ok(!textOf(tree).includes('压缩诊断'), 'context panel leaves with the session filter');
assert.match(textOf(tree), /上一页/, 'requests table back to the unfiltered view');

// Dense series (130 samples, ~5.1px spacing): nearest-point precision and
// segment edges that stop at unknown-window regions. Found via SEARCH.
pickerBtn().props.onClick();
dirty = true;
await settle();
tree = renderDashboard();
pickerSearch().props.onChange({ target: { value: 'dense' } });
dirty = true;
await settle();
tree = renderDashboard();
const denseRow = pickRow('Dense series');
assert.ok(denseRow !== undefined, 'search narrows the picker to the dense session');
denseRow.props.onClick();
dirty = true;
await settle();
tree = renderDashboard();
allRangeBtn().props.onClick(); // range state persists across sessions
dirty = true;
await settle();
tree = renderDashboard();
assert.match(textOf(tree), /130 \/ 130/, 'dense series fully visible');
const segLines = collectNodes(tree).filter((n) => n.tag === 'line' && n.props['stroke-dasharray'] === '6 4');
assert.ok(segLines.length >= 1, 'window segment rendered');
const segX1 = Math.min(...segLines.map((l) => l.props.x1));
const segX2 = Math.max(...segLines.map((l) => l.props.x2));
assert.ok(segX1 > 55, `window segment stops before the leading unknown region (x1=${segX1.toFixed(1)})`);
assert.ok(segX2 < 710, `window segment stops before the trailing unknown region (x2=${segX2.toFixed(1)})`);
// Click 2.3px right of point 100 (spacing 5.1px): nearest-point math keeps
// seq 101; the old 6px strips would have been covered by strip 101 there.
overlay().props.onClick(evAt(100.45, 130));
dirty = true;
await settle();
tree = renderDashboard();
assert.match(textOf(tree), /请求详情 · seq 101/, 'nearest point wins where strips used to overlap');
findButtonWithText(drawer(), '关闭').props.onClick(); // leave the requests page with the drawer closed
dirty = true;
await settle();
tree = renderDashboard();
await clickTab('总览');

// Trend dimension switch: provider view renders per-key legend. The chips live
// in the segmented control labelled "按天 Token 趋势" — a plain text lookup for
// "总览" would hit the header TAB of the same name and never switch back.
const trendSeg = () => collectNodes(tree).find(
  (n) => n.tag === 'div' && n.props.className === 'duc-seg' && n.props['aria-label'] === '按天 Token 趋势');
const dimChip = (label) => collectNodes(trendSeg()).find((n) => n.tag === 'button' && textOf(n) === label);
const rangeTotalOf = (root) => /区间合计([^\s]+?)tokens/.exec(textOf(root))?.[1];
const rangeTotalAllView = rangeTotalOf(tree);
assert.ok(rangeTotalAllView !== undefined, 'range total rendered in the all view');
// Trend dimension switch: provider view renders per-key legend. The chips live
// in the segmented control labelled "按天 Token 趋势" — a plain text lookup for
// "总览" would hit the header TAB of the same name and never switch back.
const providerChip = dimChip('提供商');
assert.ok(providerChip !== undefined, 'trend dimension chips rendered');
providerChip.props.onClick();
dirty = true;
tree = renderDashboard(); // no settle: the frame while the new series are in flight
assert.ok(!textOf(tree).includes('加载中'), 'dimension switch keeps the previous chart mounted (stale-while-revalidate, no loading flash)');
assert.ok(collectNodes(tree).some((n) => n.tag === 'svg' && n.props['aria-label'] === '按天 Token 趋势'), 'chart container stays mounted during the switch');
await settle();
tree = renderDashboard();
assert.match(textOf(tree), /deepseek-account/, 'provider series legend rendered');
// The range total is dimension-independent: every series (top keys + other)
// sums to the all-view total, not just the top series.
assert.equal(rangeTotalOf(tree), rangeTotalAllView, 'range total identical in the provider view');
assert.ok(collectNodes(tree).some((n) => n.props?.className === 'duc-legend-items'), 'legend is one fixed-height row (items container)');

// Switch back to "all" and render BEFORE the reload settles: the stale
// provider-shaped response must not crash the all-view interpretation.
const allChip = dimChip('总览');
assert.ok(allChip !== undefined, 'all chip rendered');
allChip.props.onClick();
dirty = true;
tree = renderDashboard(); // no settle: one stale-response frame
assert.match(textOf(tree), /用量中心/, 'stale-response frame renders without crash');
assert.ok(!textOf(tree).includes('加载中'), 'switching back also keeps the chart mounted');
await settle();
tree = renderDashboard();
assert.match(textOf(tree), /缓存读/, 'back in the all view: token-category legend rendered');
assert.equal(rangeTotalOf(tree), rangeTotalAllView, 'range total identical after switching back');

// Stacked bars must express magnitude: at least one segment taller than a
// hairline (the old Math.max(y1 - y0, 0.8) bug drew every bar 0.8px).
const barRects = collectNodes(tree).filter(
  (n) => n.tag === 'rect' && typeof n.props.height === 'number' && n.props.height > 5,
);
assert.ok(barRects.length > 0, `bar segments express magnitude (tallest: ${Math.max(...barRects.map((r) => r.props.height)).toFixed(1)}px)`);

// Pixel-coordinate charts: the SVG is sized to the measured (here: fallback
// 720) container, so the viewBox is 1:1 with CSS pixels — no more ~2× stretch
// of tick text at 1440px. Tick labels are 11px, right-anchored, never clipped.
const trendSvg = collectNodes(tree).find((n) => n.tag === 'svg' && n.props.className === 'duc-trend' && n.props['aria-label'] === '按天 Token 趋势');
assert.ok(trendSvg !== undefined, 'trend svg present');
assert.equal(trendSvg.props.width, 720, 'trend svg width = measured container width (fallback 720 without a DOM)');
assert.equal(trendSvg.props.height, 280, 'trend svg height 280 (spec 260–300)');
assert.equal(trendSvg.props.viewBox, `0 0 ${trendSvg.props.width} ${trendSvg.props.height}`, 'viewBox matches pixel size 1:1 (no scaling)');
const yTicks = collectNodes(trendSvg).filter((n) => n.tag === 'text' && n.props['text-anchor'] === 'end');
assert.ok(yTicks.length >= 3, 'y-axis tick labels present');
for (const tk of yTicks) {
  assert.equal(tk.props['font-size'], 11, 'tick font fixed at 11px');
  const label = textOf(tk);
  assert.ok(tk.props.x >= label.length * 6, `tick "${label}" fits left of the plot (x=${tk.props.x})`);
}
// X labels keep ≥ 72px between adjacent ticks at the measured width; the last
// day is always labelled and the previous tick yields when it sits too close.
const xLabels = collectNodes(trendSvg).filter((n) => n.tag === 'text' && n.props.y === 272)
  .sort((a, b) => a.props.x - b.props.x);
assert.ok(xLabels.length >= 2, 'x labels present');
assert.equal(xLabels[xLabels.length - 1].props['text-anchor'], 'end', 'the last day is always labelled');
for (let k = 1; k < xLabels.length; k += 1) {
  const gap = xLabels[k].props.x - xLabels[k - 1].props.x;
  assert.ok(gap >= 72, `x labels ≥72px apart (got ${gap.toFixed(1)}px)`);
}
// Semantic series colors, bottom-up: haze blue cache read, blue input,
// green output, orange cache write (legend swatches carry the same colors).
const legendSwatches = collectNodes(tree)
  .filter((n) => n.tag === 'i' && n.props.className === 'duc-swatch')
  .map((n) => String(n.props.style?.background ?? '').toUpperCase());
for (const color of ['#9DBFD8', '#007AFF', '#34C759', '#FF9500']) {
  assert.ok(legendSwatches.includes(color), `legend carries series color ${color}`);
}
assert.ok(
  collectNodes(trendSvg).some((n) => n.tag === 'path' && typeof n.props.d === 'string' && n.props.d.includes('a3,3')),
  'topmost stacked segment is drawn with rounded corners',
);
assert.ok(
  collectNodes(trendSvg).filter((n) => n.tag === 'line' && n.props['stroke-dasharray'] === '2 4').length >= 3,
  'grid lines are faint dashes',
);
// Log axis: totals only (stacking is meaningless on a log scale), switchable back.
const logBtn = findButtonWithText(tree, '对数');
assert.ok(logBtn !== undefined, 'log scale toggle rendered');
logBtn.props.onClick();
dirty = true;
await settle();
tree = renderDashboard();
assert.match(textOf(tree), /对数轴按每日合计显示/, 'log mode explains it shows daily totals');
const logBars = collectNodes(tree).filter((n) => n.tag === 'path' && typeof n.props.d === 'string' && n.props.d.startsWith('M'));
assert.ok(logBars.length > 0, 'log mode draws total bars');
findButtonWithText(tree, '线性').props.onClick();
dirty = true;
await settle();
tree = renderDashboard();
assert.ok(!textOf(tree).includes('对数轴按每日合计显示'), 'back to linear');

// Chart paints must not contain color-mix(): this engine rejects it on SVG
// fill/stroke and paint falls back to black. Plain `var(--token, literal)`
// is fine (proven live: solid var-based series render colored).
const SVG_PAINTED = ['rect', 'line', 'circle', 'polyline', 'text'];
const paints = collectNodes(tree).filter((n) => SVG_PAINTED.includes(n.tag))
  .flatMap((n) => [n.props.style?.fill, n.props.style?.stroke])
  .filter((v) => typeof v === 'string' && v.length > 0);
assert.ok(paints.length > 0, 'chart paints present');
for (const paint of paints) {
  assert.ok(!paint.includes('color-mix('), `chart paint must not use color-mix(), got: ${paint}`);
}

// Drill-down (overview → requests): every clickable figure lands on the
// requests page with the matching filters; a day window shows as a
// removable chip because no picker displays it.
const lastRecordsUrl = () => fetchedUrls.filter((u) => u.includes('/records')).at(-1);
const kpiButton = (label) => collectNodes(tree).find(
  (n) => n.tag === 'button' && String(n.props.className ?? '').includes('duc-kpi-btn') && textOf(n).includes(label));
const dayChip = () => collectNodes(tree).find((n) => n.tag === 'button' && n.props.className === 'duc-chip');
const localDay = (day) => {
  const start = new Date(`${day}T00:00:00`);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  return { from: start.getTime(), to: end.getTime() - 1 };
};
const backToOverview = async () => {
  await clickTab('总览');
  assert.ok(bento() !== undefined, 'overview bento mounted again');
};
// 1. Trend chart: clicking the plot picks the day under the pointer (the
//    same nearest-day math as the hover tooltip) → that local day.
{
  const overlay = collectNodes(tree).find(
    (n) => n.tag === 'rect' && typeof n.props.onMouseMove === 'function' && typeof n.props.onClick === 'function');
  assert.ok(overlay !== undefined, 'trend plot has a click layer');
  const x = overlay.props.x + 3.5 * (overlay.props.width / 30); // index 3 of 30 = 2026-10-15
  // The overlay IS the plot-area rect: its bounding rect starts at PAD_L (as in a real DOM).
  overlay.props.onClick({ clientX: x, currentTarget: { getBoundingClientRect: () => ({ left: overlay.props.x, width: overlay.props.width }) } });
  dirty = true;
  await settle();
  tree = renderDashboard();
  const window = localDay('2026-10-15');
  assert.equal(ducRoot()?.props['data-wide'], 'true', 'day click switched to the requests page');
  assert.ok(lastRecordsUrl().includes(`from=${window.from}`) && lastRecordsUrl().includes(`to=${window.to}`),
    `day window sent as inclusive from/to (${lastRecordsUrl()})`);
  assert.ok(dayChip() !== undefined, 'single-day chip rendered');
  assert.match(textOf(dayChip()), /10月15日/, 'chip names the clicked day');
  dayChip().props.onClick();
  dirty = true;
  await settle();
  tree = renderDashboard();
  assert.ok(dayChip() === undefined && !lastRecordsUrl().includes('from='), 'chip click removes the day window');
}
// 2. Range KPIs: requests in range → the whole range window; failures →
//    kind=attempt (the ledger's failure records) inside the same window.
await backToOverview();
await clickAndSettle(kpiButton('区间请求'), 'range requests KPI is clickable');
{
  const from = localDay('2026-10-12').from;
  const to = localDay('2026-11-10').to;
  assert.ok(lastRecordsUrl().includes(`from=${from}`) && lastRecordsUrl().includes(`to=${to}`), 'range requests KPI sends the range window');
  assert.match(textOf(dayChip()), /10月12日 – 11月10日/, 'range chip names both ends');
}
await backToOverview();
await clickAndSettle(kpiButton('失败请求'), 'all-time failures KPI is clickable');
assert.ok(lastRecordsUrl().includes('status=failed') && !lastRecordsUrl().includes('from='), 'failures KPI filters status=failed (the error_code fact) over all time');
assert.ok(
  collectNodes(tree).some((n) => n.tag === 'button' && n.props.className === 'duc-capsule duc-capsule-err' && n.props['aria-pressed'] === 'true'),
  'the failed capsule shows pressed after the drill-down',
);
// 3. Model row → provider + model; the unnamed "?/?" bucket cannot be
//    filtered server-side and stays unclickable.
await backToOverview();
{
  const rows = collectNodes(tree).filter((n) => n.tag === 'tr' && typeof n.props.onClick === 'function');
  assert.equal(rows.length, 3, 'the three named model rows are clickable, unnamed rows are not');
  assert.ok(String(rows[0].props.title).includes('glm / glm-5.3'), 'the first clickable row is glm/glm-5.3');
  assert.ok(collectNodes(tree).some((n) => n.tag === 'tr' && String(n.props.title ?? '').includes('未知模型') && n.props.onClick === undefined), 'unnamed row carries no drill-down');
  await clickAndSettle(rows[0], 'model row click');
  assert.ok(lastRecordsUrl().includes('provider=glm') && lastRecordsUrl().includes('model=glm-5.3'), 'model row sends provider and model');
  assert.ok(dayChip() === undefined, 'model drill-down carries no day window (filters replaced, not stacked)');
}
// 4. Heatmap cell → that day.
await backToOverview();
{
  const cell = collectNodes(tree).find(
    (n) => n.tag === 'div' && String(n.props['aria-label'] ?? '').startsWith('2026-11-10'));
  assert.ok(cell !== undefined, 'heatmap cell for the last day present');
  await clickAndSettle(cell, 'heatmap cell click');
  const window = localDay('2026-11-10');
  assert.ok(lastRecordsUrl().includes(`from=${window.from}`) && lastRecordsUrl().includes(`to=${window.to}`), 'heatmap cell sends its day window');
  assert.ok(lastRecordsUrl().includes('provider=glm') === false, 'stale model filter did not survive the heatmap drill-down');
  assert.match(textOf(dayChip()), /11月10日/, 'chip names the heatmap day');
}
await backToOverview();

// Range "全部" (the whole ledger): the header gains a fourth segment; the
// trend asks `/trend?days=all` and reads ITS granularity (weekly buckets in
// the fixture), range facts fold the buckets while active days come from the
// server, both cost surfaces send no `from`, badges read 全部时间, the cost
// card drops the duplicate all-time sub-line, and a bar click drills into the
// bucket's exact from/to — a week, not a day.
const rangeSeg = () => collectNodes(tree).find(
  (n) => n.tag === 'div' && n.props.className === 'duc-seg' && n.props['aria-label'] === '趋势范围');
const rangeBtn = (label) => collectNodes(rangeSeg()).find((n) => n.tag === 'button' && textOf(n) === label);
const lastUrlMatching = (part) => fetchedUrls.filter((u) => u.includes(part)).at(-1);
const plotOverlay = () => collectNodes(tree).find(
  (n) => n.tag === 'rect' && typeof n.props.onMouseMove === 'function' && typeof n.props.onClick === 'function');
const trendSvgByTitle = (title) => collectNodes(tree).find(
  (n) => n.tag === 'svg' && n.props.className === 'duc-trend' && n.props['aria-label'] === title);
const xLabelsOf = (svg) => collectNodes(svg)
  .filter((n) => n.tag === 'text' && n.props.y === 272).sort((a, b) => a.props.x - b.props.x).map(textOf);
const kpiCardTitled = (title) => collectNodes(tree).find(
  (n) => n.tag === 'div' && n.props.className === 'duc-card duc-kpi-card duc-s2' && textOf(n).startsWith(title));
const badgeOf = (card) => textOf(collectNodes(card).find((s) => s.tag === 'span' && s.props.className === 'duc-scope'));
const scopeBadges = () => collectNodes(tree).filter((n) => n.tag === 'span' && n.props.className === 'duc-scope').map(textOf);
const pointerAt = (overlay, x) => ({ clientX: x, currentTarget: { getBoundingClientRect: () => ({ left: overlay.props.x, width: overlay.props.width }) } });
assert.deepEqual(
  collectNodes(rangeSeg()).filter((n) => n.tag === 'button').map(textOf),
  ['7 天', '30 天', '90 天', '全部'],
  'range selector: 7 天 | 30 天 | 90 天 | 全部');
assert.equal(rangeBtn('30 天').props['aria-pressed'], true, '30 天 pressed by default');
assert.equal(rangeBtn('全部').props['aria-pressed'], false, '全部 not pressed by default');
assert.match(textOf(tree), /按天 Token 趋势/, 'a rolling window is titled 按天');
assert.equal(badgeOf(kpiCardTitled('≈ 费用估算')), '近 30 天', 'cost card badge = the rolling window');
await clickAndSettle(rangeBtn('全部'), '全部 range button');
assert.ok(lastUrlMatching('/trend?days=all') !== undefined, 'the trend asks for the whole ledger (days=all)');
assert.ok(!lastUrlMatching('/trend?days=all').includes('by='), 'all view carries no dimension');
assert.equal(rangeBtn('全部').props['aria-pressed'], true, '全部 pressed');
assert.match(textOf(tree), /按周 Token 趋势/, 'title follows the response granularity (weekly buckets)');
assert.ok(trendSvgByTitle('按周 Token 趋势') !== undefined, 'chart aria-label follows the granularity');
assert.match(textOf(tree), /点击某周查看请求/, 'drill hint names the bucket');
const allCostsUrl = lastUrlMatching('/costs');
assert.ok(allCostsUrl !== undefined && !/[?&]from=/.test(allCostsUrl), `cost card asks all time — no from (${allCostsUrl})`);
{
  const costCard = kpiCardTitled('≈ 费用估算');
  assert.equal(badgeOf(costCard), '全部时间', 'cost card badge reads 全部时间');
  assert.ok(!textOf(costCard).includes('估算 · 全部时间'), 'the duplicate all-time sub-line is gone');
  assert.ok(!collectNodes(costCard).some((n) => n.props?.className === 'duc-kpi-foot'), 'no footer row under 全部');
}
// Range facts fold the weekly buckets; active days are the server's exact count.
assert.match(textOf(tree), /区间合计805\.4万tokens/, 'range total = Σ weekly buckets (same records as the daily view)');
assert.match(textOf(tree), /区间请求214/, 'range requests = Σ weekly requests');
assert.match(textOf(tree), /活跃日均201\.[34]万/, 'per active day = tokens / server activeDays (4), not non-empty buckets');
// 2026-10-12 is a Monday: the fixture folds into five ISO weeks, the last
// clamped to 11-10 (two days).
assert.deepEqual(xLabelsOf(trendSvgByTitle('按周 Token 趋势')), ['10月12日', '10月19日', '10月26日', '11月2日', '11月9日'], 'weekly ticks are the Mondays');
// Hover: the tooltip names the bucket's inclusive range, not a single day.
{
  const overlay = plotOverlay();
  assert.ok(overlay !== undefined, 'weekly plot has a hover layer');
  overlay.props.onMouseMove(pointerAt(overlay, overlay.props.x + 1.5 * (overlay.props.width / 5))); // bucket 1 = week of 10-19
  dirty = true;
  await settle();
  tree = renderDashboard();
  const tipTitle = collectNodes(tree).find((n) => n.tag === 'div' && n.props.className === 'duc-charttip-title');
  assert.equal(textOf(tipTitle), '10月19日 – 10月25日', 'tooltip names the week range');
}
// Click: the drill-down sends the bucket's from/to — the whole week.
{
  const overlay = plotOverlay();
  overlay.props.onClick(pointerAt(overlay, overlay.props.x + 1.5 * (overlay.props.width / 5)));
}
dirty = true;
await settle();
tree = renderDashboard();
{
  const week = { from: localDay('2026-10-19').from, to: localDay('2026-10-25').to };
  assert.ok(lastRecordsUrl().includes(`from=${week.from}`) && lastRecordsUrl().includes(`to=${week.to}`), `bar click sends the bucket bounds (${lastRecordsUrl()})`);
  assert.match(textOf(dayChip()), /10月19日 – 10月25日/, 'chip names the whole week');
}
await backToOverview();
// Under 全部 the dimension chips live in the group labelled "按周 Token 趋势";
// the range facts stay identical in series mode (Σ over EVERY series).
{
  const weeklySeg = () => collectNodes(tree).find(
    (n) => n.tag === 'div' && n.props.className === 'duc-seg' && n.props['aria-label'] === '按周 Token 趋势');
  const dimChip = (label) => collectNodes(weeklySeg()).find((n) => n.tag === 'button' && textOf(n) === label);
  assert.ok(weeklySeg() !== undefined, 'dimension group carries the weekly title');
  dimChip('模型').props.onClick();
  dirty = true;
  await settle();
  tree = renderDashboard();
  assert.ok(lastUrlMatching('/trend?days=all').includes('by=model'), 'series view keeps days=all');
  assert.match(textOf(tree), /按周 Token 趋势/, 'title still weekly in the model view');
  assert.match(textOf(tree), /区间请求214/, 'range requests identical in the model view (every series carries its requests)');
  assert.match(textOf(tree), /deepseek-account/, 'model series legend rendered under 全部');
  dimChip('总览').props.onClick();
  dirty = true;
  await settle();
  tree = renderDashboard();
  assert.match(textOf(tree), /缓存读/, 'back in the all view under 全部');
}
// Monthly buckets (a window that crosses a year): title 按月, ticks carry the
// year only where it changes, tooltip and drill-down use the calendar month.
allShape.value = 'month';
await clickAndSettle(rangeBtn('7 天'), '7 天 range button');
assert.match(textOf(tree), /按天 Token 趋势/, 'a rolling window again is daily');
await clickAndSettle(rangeBtn('全部'), '全部 again (monthly fixture)');
assert.match(textOf(tree), /按月 Token 趋势/, 'title follows the monthly granularity');
assert.match(textOf(tree), /点击某月查看请求/, 'drill hint names the month');
assert.deepEqual(xLabelsOf(trendSvgByTitle('按月 Token 趋势')), ['2025年11月', '12月', '2026年1月', '2月'], 'month ticks show the year only where it changes');
assert.match(textOf(tree), /区间合计650\.0万tokens/, 'range total = Σ monthly buckets');
assert.match(textOf(tree), /区间请求100/, 'range requests = Σ monthly requests');
assert.match(textOf(tree), /活跃日均162\.5万/, 'per active day = 6,500,000 / 4');
{
  const overlay = plotOverlay();
  overlay.props.onMouseMove(pointerAt(overlay, overlay.props.x + 0.5 * (overlay.props.width / 4))); // bucket 0 = partial November
  dirty = true;
  await settle();
  tree = renderDashboard();
  const tipTitle = collectNodes(tree).find((n) => n.tag === 'div' && n.props.className === 'duc-charttip-title');
  assert.equal(textOf(tipTitle), '11月15日 – 11月30日', 'tooltip names the (partial) month range');
  plotOverlay().props.onClick(pointerAt(plotOverlay(), plotOverlay().props.x + 1.5 * (plotOverlay().props.width / 4))); // bucket 1 = December
}
dirty = true;
await settle();
tree = renderDashboard();
{
  const december = { from: localDay('2025-12-01').from, to: localDay('2025-12-31').to };
  assert.ok(lastRecordsUrl().includes(`from=${december.from}`) && lastRecordsUrl().includes(`to=${december.to}`), `bar click sends the calendar month (${lastRecordsUrl()})`);
  assert.match(textOf(dayChip()), /12月1日 – 12月31日/, 'chip names the whole month');
}
await backToOverview();
allShape.value = 'week';
// Costs page under 全部: badge 全部时间 and both queries all-time; back on
// 30 天 the window returns on both pages.
await clickTab('费用');
assert.ok(scopeBadges().includes('全部时间'), 'costs page badge reads 全部时间');
assert.ok(!/[?&]from=/.test(lastUrlMatching('/costs')) && !/[?&]from=/.test(lastUrlMatching('/breakdown')), 'costs page asks all time for both costs and usage facts');
await clickAndSettle(rangeBtn('30 天'), '30 天 on the costs page');
assert.ok(scopeBadges().includes('近 30 天'), 'costs page badge back to 近 30 天');
assert.ok(/[?&]from=/.test(lastUrlMatching('/costs')) && /[?&]from=/.test(lastUrlMatching('/breakdown')), 'rolling window sends from again');
await clickTab('总览');
assert.match(textOf(tree), /按天 Token 趋势/, 'back to the daily title for 30 天');
assert.ok(!textOf(tree).includes('按周 Token 趋势'), 'weekly title gone');
assert.equal(badgeOf(kpiCardTitled('≈ 费用估算')), '近 30 天', 'cost card badge back to the rolling window');
assert.match(textOf(tree), /估算 · 全部时间/, 'the all-time sub-line is back under a rolling window');

// Requests page capsules (完成 / 失败 / 重试记录, > 10 s / > 30 s):
// exclusive within a group, toggle off when pressed again; compact list
// (32px rows, zebra, status dots, duration micro bars); the inspector is a
// sticky drawer BESIDE the list so the list never moves.
await clickTab('请求');
{
  const capsules = () => collectNodes(tree).filter(
    (n) => n.tag === 'button' && String(n.props.className ?? '').startsWith('duc-capsule'));
  const capsule = (label) => capsules().find((c) => textOf(c) === label);
  assert.equal(capsules().length, 5, 'status ×2 + retries + first-token ×2 capsules rendered');
  assert.ok(capsules().every((c) => c.props['aria-pressed'] === 'false'), 'no capsule pressed by default');
  // 重试记录 is a KIND filter: it sits in its own 类型 group, not in 状态.
  const capsuleGroups = () => collectNodes(tree).filter(
    (n) => n.tag === 'div' && n.props.className === 'duc-capsules' && typeof n.props['aria-label'] === 'string');
  const groupLabels = () => capsuleGroups().map((g) => textOf(collectNodes(g).find((c) => c.tag === 'span' && c.props.className === 'duc-capsules-label')));
  assert.deepEqual(groupLabels(), ['状态', '类型', '首字'], 'capsule groups: 状态 / 类型 / 首字');
  const retryGroup = capsuleGroups()[1];
  assert.deepEqual(collectNodes(retryGroup).filter((c) => c.tag === 'button').map(textOf), ['重试记录'], '重试记录 lives in the 类型 group');
  assert.ok(collectNodes(tree).some((n) => n.tag === 'div' && n.props.className === 'duc-capsule-groups'
    && collectNodes(n).filter((c) => c.tag === 'div' && c.props.className === 'duc-capsules').length === 3), 'the three groups travel together (no orphaned 首字 group)');
  // Two tidy filter rows: pickers, then capsules + chip + clear (the clear
  // button lives INSIDE the capsule row, never alone on a line).
  const filterRows = () => collectNodes(tree).filter((n) => n.tag === 'div' && n.props.className === 'duc-filter-row');
  assert.equal(filterRows().length, 2, 'filter bar is two rows');
  assert.equal(collectNodes(filterRows()[0]).filter((n) => n.tag === 'button' && n.props.className === 'duc-pickerbtn').length, 4, 'row 1: the four pickers');
  assert.equal(collectNodes(filterRows()[1]).filter((n) => n.tag === 'div' && n.props.className === 'duc-capsules').length, 3, 'row 2: the three capsule groups');
  // Layout: no drawer column while nothing is inspected (the list fills the
  // canvas), and the list lives in a white card like the panels above it.
  const reqGrid = () => collectNodes(tree).find((n) => n.tag === 'div' && n.props.className === 'duc-req');
  assert.equal(reqGrid().props['data-wide'], 'false', 'no 340px drawer column reserved while the inspector is closed');
  const tableNode = () => collectNodes(tree).find((n) => n.tag === 'table' && n.props.className === 'duc-table duc-table-compact');
  assert.ok(collectNodes(tree).some((n) => n.tag === 'div' && n.props.className === 'duc-section duc-req-card' && collectNodes(n).includes(tableNode())), 'requests table wrapped in a card');
  // Slow rows are tinted by tier before any filter is applied (≥ 45 s red,
  // ≥ 15 s orange; a 12 s request is slow enough to filter but not to tint).
  const latCells = collectNodes(tree).filter(
    (n) => n.tag === 'td' && /num duc-(warn|error)/.test(String(n.props.className ?? '')));
  assert.deepEqual(
    latCells.map((c) => [c.props.className.trim(), textOf(c)]),
    [['num duc-warn', '20.0 s'], ['num duc-error', '50.0 s']],
    'first-token cells tinted by the real-ledger tiers (≥15 s warn, ≥45 s error)',
  );
  await clickAndSettle(capsule('> 10 s'), '> 10 s capsule');
  assert.ok(lastRecordsUrl().includes('minFirstTokenMs=10000'), 'slow capsule sends minFirstTokenMs=10000');
  assert.equal(capsule('> 10 s').props['aria-pressed'], 'true', 'slow capsule pressed');
  await clickAndSettle(capsule('> 30 s'), '> 30 s capsule');
  assert.ok(lastRecordsUrl().includes('minFirstTokenMs=30000') && !lastRecordsUrl().includes('minFirstTokenMs=10000'), 'latency capsules are exclusive');
  await clickAndSettle(capsule('> 30 s'), '> 30 s capsule again');
  assert.ok(!lastRecordsUrl().includes('minFirstTokenMs'), 'pressing the active capsule clears the facet');
  await clickAndSettle(capsule('失败'), 'failed capsule');
  assert.ok(lastRecordsUrl().includes('status=failed'), 'status capsule sends status=failed');
  await clickAndSettle(capsule('完成'), 'ok capsule');
  assert.ok(lastRecordsUrl().includes('status=ok') && !lastRecordsUrl().includes('status=failed'), 'status capsules are exclusive');
  await clickAndSettle(capsule('重试记录'), 'retries capsule');
  assert.ok(lastRecordsUrl().includes('kind=attempt') && lastRecordsUrl().includes('status=ok'), 'retries capsule drives kind=attempt and combines with status');
  assert.match(textOf(tree), /尝试\/重试/, 'the kind picker mirrors the retries capsule');
  // With filters active the clear button appears INSIDE the capsule row (never alone on a line).
  assert.ok(collectNodes(filterRows()[1]).some((n) => n.tag === 'button' && String(n.props.className ?? '').includes('duc-filters-clear')), 'clear button sits with the capsule groups');
  await clickAndSettle(findButtonWithText(tree, '清除筛选'), 'clear button');
  assert.ok(
    capsules().every((c) => c.props['aria-pressed'] === 'false') && !/status=|minFirstTokenMs=|kind=/.test(lastRecordsUrl()),
    'clear resets every capsule',
  );
  // Compact list: 32px rows via line-height + padding, zebra stripes instead
  // of per-row lines, status DOTS (no badge boxes) spaced from the duration
  // column, and a two-segment duration micro bar (TTFT wait / generation).
  const reqTable = collectNodes(tree).find((n) => n.tag === 'table' && n.props.className === 'duc-table duc-table-compact');
  assert.ok(reqTable !== undefined, 'requests table uses the compact style');
  const ths = collectNodes(reqTable).filter((n) => n.tag === 'th');
  assert.equal(ths.length, 11, 'requests table keeps its 11 columns');
  const statuses = collectNodes(reqTable).filter((n) => n.tag === 'span' && n.props.className === 'duc-status');
  assert.equal(statuses.length, 10, 'one status dot per row');
  assert.equal(collectNodes(reqTable).filter((n) => n.tag === 'i' && n.props.className === 'duc-dot err').length, 1, 'exactly the failed row carries a red dot');
  assert.ok(!collectNodes(reqTable).some((n) => n.tag === 'span' && /^duc-badge (ok|err)$/.test(String(n.props.className ?? ''))), 'status badges replaced by dots');
  const durs = collectNodes(reqTable).filter((n) => n.tag === 'span' && n.props.className === 'duc-dur');
  const durBars = durs.map((d) => collectNodes(d).find((n) => n.tag === 'span' && n.props.className === 'duc-durbar'));
  assert.equal(durBars.filter(Boolean).length, 10, 'one duration micro bar per row');
  const segs = (bar) => collectNodes(bar).filter((n) => n.tag === 'i').map((n) => [n.props.className, n.props.style.width]);
  // Stub order (record 1 first): 800 ms TTFT of a 4 s request → 20 / 80;
  // record 5's 20 s TTFT exceeds its 4 s duration and is clamped → 100 / 0.
  assert.deepEqual(segs(durBars[0]), [['ttft', '20.0%'], ['gen', '80.0%']], 'first row: TTFT wait 20% then generation 80%');
  assert.deepEqual(segs(durBars[4]), [['ttft', '100.0%'], ['gen', '0.0%']], 'TTFT longer than the duration is clamped to it (no negative generation)');
  // Bar first, figure last (flush right under the right-aligned header).
  assert.ok(collectNodes(durs[0]).find((n) => n.tag === 'span' && n.props.className === 'duc-durbar') !== undefined
    && textOf(durs[0]) === '4.0 s', 'duration cell: micro bar, then the figure (header sits over the figure)');
  // Inspector: the failed row (record 3, errorCode SERVER / "boom").
  const failedRow = () => collectNodes(tree).find(
    (n) => n.tag === 'tr' && String(n.props.title ?? '').includes('\nsession-x:3\n'));
  assert.ok(failedRow() !== undefined, 'rows are clickable and carry the inspect hint');
  const reqMain = () => collectNodes(tree).find((n) => n.tag === 'div' && n.props.className === 'duc-req-main');
  const aside = () => collectNodes(tree).find((n) => n.tag === 'aside' && n.props.className === 'duc-aside');
  assert.ok(aside() === undefined, 'no drawer before a row is inspected');
  await clickAndSettle(failedRow(), 'request row');
  assert.ok(aside() !== undefined && textOf(aside()).includes('请求详情 · seq 3'), 'inspector opens in the sticky drawer beside the list');
  assert.equal(reqGrid().props['data-wide'], 'true', 'drawer column reserved only while the inspector is open');
  assert.ok(!textOf(reqMain()).includes('请求详情 · seq 3'), 'the list itself is not pushed down by the inspector');
  assert.equal(failedRow().props['aria-selected'], 'true', 'selected row highlighted');
  assert.match(textOf(aside()), /SERVER: boom/, 'inspector shows the full error');
  assert.match(textOf(aside()), /10,503/, 'inspector shows exact token totals');
  assert.match(textOf(aside()), /assistant\/message/, 'inspector shows the source event');
  const copyBtn = findButtonWithText(aside(), '复制 ID');
  assert.ok(copyBtn !== undefined && copyBtn.props.title === 'session-x:3', 'copy button carries the request id');
  copyBtn.props.onClick(); // no clipboard in the drive: must be a harmless no-op
  dirty = true;
  await settle();
  tree = renderDashboard();
  assert.match(textOf(aside()), /请求详情 · seq 3/, 'inspector survives a clipboard-less copy click');
  const closeBtn = collectNodes(aside()).find((n) => n.tag === 'button' && textOf(n) === '关闭');
  await clickAndSettle(closeBtn, 'inspector close');
  assert.ok(aside() === undefined, 'inspector drawer closes');
  assert.equal(reqGrid().props['data-wide'], 'false', 'closing the inspector releases the drawer column');
  assert.equal(failedRow().props['aria-selected'], 'false', 'row highlight cleared with the inspector');
  await clickAndSettle(failedRow(), 'request row again');
  assert.ok(aside() !== undefined, 'clicking a row reopens the inspector');
  await clickAndSettle(failedRow(), 'selected row again');
  assert.ok(aside() === undefined, 'clicking the selected row toggles the inspector off');
  assert.ok(/\.duc-req\[data-wide=true\]\{grid-template-columns:minmax\(0,1fr\) 340px\}/.test(css) && /\.duc-aside\{position:sticky/.test(css), 'drawer: 340px sticky column beside the list');
}

// Ledger row click jumps to requests with a session filter. The session
// arrives WITHOUT a display label (ledger rows only know the id): the
// context panel resolves the title from the session list and hands it back
// to the picker.
await clickTab('台账');
// Roots are listed most recently active first; open the "Verify dashboard rendering" root.
const ledgerRow = collectNodes(tree).find(
  (n) => n.tag === 'tr' && typeof n.props.onClick === 'function' && String(n.props.title ?? '').startsWith('Verify dashboard rendering\n'));
assert.ok(ledgerRow !== undefined, 'ledger rows are clickable');
{
  const before = fetchedUrls.filter((u) => u.includes('/sessions')).length;
  ledgerRow.props.onClick();
  dirty = true;
  await settle();
  tree = renderDashboard();
  assert.match(textOf(tree), /上一页/, 'ledger row jumps to requests view');
  assert.ok(fetchedUrls.filter((u) => u.includes('/sessions')).length > before, 'context panel resolved the session title from /sessions');
  const head = collectNodes(tree).find((n) => n.tag === 'div' && n.props.className === 'duc-ctx-head');
  assert.equal(collectNodes(head).find((n) => n.tag === 'h3')?.children?.text, 'Verify dashboard rendering', 'panel header leads with the resolved title');
  assert.match(textOf(pickerBtn()), /^Verify dashboard rendering▾$/, 'picker label updated from the resolved title');
}

// Ledger as a Finder outline: title search, workspace filter, sortable
// 合计 / 请求 / 最近活跃 headers with an indicator, chevron expanders with
// tree guides, child rows visually demoted, and the 合计 cell's relative bar.
await clickTab('台账');
{
  const ledgerTable = () => collectNodes(tree).find(
    (n) => n.tag === 'table' && collectNodes(n).some((c) => c.tag === 'th' && textOf(c).startsWith('工作区')));
  const ledgerRows = () => collectNodes(ledgerTable()).filter((n) => n.tag === 'tr' && typeof n.props.onClick === 'function');
  const rowTitles = () => ledgerRows().map((r) => String(r.props.title ?? '').split('\n')[0]);
  const searchInput = () => collectNodes(tree).find(
    (n) => n.tag === 'input' && String(n.props.placeholder ?? '').includes('搜索会话标题'));
  const shownLabel = () => /显示 (\d+) \/ (\d+)/.exec(textOf(tree))?.slice(1);
  const sortTh = (label) => collectNodes(ledgerTable()).find((n) => n.tag === 'th' && textOf(n).startsWith(label));
  assert.ok(ledgerTable() !== undefined && searchInput() !== undefined, 'ledger toolbar: search box present');
  assert.deepEqual(rowTitles(), ['Dense series', 'Verify dashboard rendering'], 'default order: most recently active first');
  assert.deepEqual(shownLabel(), ['3', '3'], 'shown / total session count labeled (children count even while collapsed)');
  assert.equal(sortTh('最后活动').props['aria-sort'], 'descending', 'default sort indicator on 最后活动');
  assert.match(textOf(sortTh('最后活动')), /▼/, 'descending mark');
  await clickAndSettle(sortTh('合计'), '合计 header');
  assert.deepEqual(rowTitles(), ['Verify dashboard rendering', 'Dense series'], 'sort by 合计 descending puts the heavier session first');
  assert.equal(sortTh('合计').props['aria-sort'], 'descending', 'indicator moved to 合计');
  assert.equal(sortTh('最后活动').props['aria-sort'], 'none', 'previous sort column released');
  await clickAndSettle(sortTh('合计'), '合计 header again');
  assert.deepEqual(rowTitles(), ['Dense series', 'Verify dashboard rendering'], 'second click flips to ascending');
  assert.match(textOf(sortTh('合计')), /▲/, 'ascending mark');
  await clickAndSettle(sortTh('请求'), '请求 header');
  assert.deepEqual(rowTitles(), ['Dense series', 'Verify dashboard rendering'], 'sort by 请求 descending (130 > 90)');
  let ledgerText = textOf(tree);
  assert.match(ledgerText, /子代理 1/, 'parent row carries a sub-agent count badge');
  assert.match(ledgerText, /221\.5万/, 'ledger token cells use the shared token format (2,215,000)');
  assert.ok(!ledgerText.includes('proj'), 'child row hidden until expanded');
  // 合计 cell: faint bar relative to the largest session on the list (2,781,996).
  const bars = () => collectNodes(ledgerTable()).filter((n) => n.tag === 'span' && n.props.className === 'duc-ratiobar').map((b) => b.props.style.width);
  assert.deepEqual(bars(), ['31.2%', '79.6%'], 'dense 866,600 / max → 31.2%, main 2,215,000 / max → 79.6%');
  const expander = collectNodes(tree).find((n) => n.tag === 'button' && n.props.className === 'duc-expander');
  assert.ok(expander !== undefined, 'expander button rendered');
  assert.equal(collectNodes(expander).filter((n) => n.tag === 'svg' && n.props.className === 'duc-chevron').length, 1, 'expander uses a chevron icon, not a text glyph');
  assert.equal(expander.props['aria-expanded'], 'false', 'collapsed by default');
  expander.props.onClick();
  dirty = true;
  await settle();
  tree = renderDashboard();
  assert.match(textOf(tree), /proj/, 'child session expands under its parent');
  assert.equal(collectNodes(tree).find((n) => n.tag === 'button' && n.props.className === 'duc-expander').props['aria-expanded'], 'true', 'expander reports the open state (chevron rotates via CSS)');
  const childRow = ledgerRows().find((r) => String(r.props.title ?? '').startsWith('Verify dashboard rendering (run 2)'));
  assert.ok(childRow !== undefined, 'child row rendered');
  assert.match(childRow.props.className, /\bduc-child\b/, 'child row visually demoted');
  assert.equal(collectNodes(childRow).filter((n) => n.tag === 'i' && n.props.className === 'duc-tree-line').length, 1, 'one tree guide per depth level');
  assert.deepEqual(bars(), ['31.2%', '79.6%', '100.0%'], 'the child is the largest session → full bar');
  // Search by the child's title: the parent stays (relative) and auto-expands.
  searchInput().props.onChange({ target: { value: 'run 2' } });
  dirty = true;
  await settle();
  tree = renderDashboard();
  assert.deepEqual(rowTitles(), ['Verify dashboard rendering', 'Verify dashboard rendering (run 2)'], 'title search keeps the matching child and its parent');
  assert.match(textOf(tree), /proj/, 'parent auto-expanded for the matching child');
  assert.deepEqual(shownLabel(), ['2', '3'], 'count reflects the filtered tree');
  searchInput().props.onChange({ target: { value: 'zzz' } });
  dirty = true;
  await settle();
  tree = renderDashboard();
  assert.match(textOf(tree), /没有匹配的会话/, 'no-match state explains instead of an empty table');
  findButtonWithText(tree, '清除').props.onClick();
  dirty = true;
  await settle();
  tree = renderDashboard();
  assert.equal(searchInput().props.value, '', 'clear resets the search');
  assert.equal(ledgerRows().length, 3, 'back to all sessions (the manually expanded child stays open)');
  // Workspace filter: only sessions whose workspace basename matches.
  const pickerBtnsLedger = () => collectNodes(tree).filter((n) => n.tag === 'button' && n.props.className === 'duc-pickerbtn');
  assert.match(textOf(pickerBtnsLedger()[0]), /全部工作区/, 'workspace picker defaults to all');
  pickerBtnsLedger()[0].props.onClick();
  dirty = true;
  await settle();
  tree = renderDashboard();
  const wsRow = collectNodes(tree).find(
    (n) => n.tag === 'button' && n.props.className === 'duc-pickerrow' && textOf(n) === 'proj');
  assert.ok(wsRow !== undefined, 'workspace options are the distinct cwd basenames');
  wsRow.props.onClick();
  dirty = true;
  await settle();
  tree = renderDashboard();
  assert.deepEqual(rowTitles(), ['Verify dashboard rendering', 'Verify dashboard rendering (run 2)'], 'workspace filter keeps the matching child and its parent');
  findButtonWithText(tree, '清除').props.onClick();
  dirty = true;
  await settle();
  tree = renderDashboard();
  assert.equal(ledgerRows().length, 3, 'clear resets the workspace filter');
}

console.log(`client render drive ok — ${fetchedUrls.length} api calls, tabs exercised`);
