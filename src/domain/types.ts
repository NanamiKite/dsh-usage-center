/**
 * Core domain types for dsh-usage-center.
 *
 * Design rules:
 * - The usage record is a fact derived from the durable session log; it is
 *   never rewritten when prices change.
 * - Missing values are `null`, never `0`. "Unknown" and "zero" are different
 *   facts and must stay distinguishable at every layer.
 */

/** Token counts: `null` means the provider/harness did not report the value. */
export type TokenCount = number | null;

/** Where the recorded LLM call came from. */
export type RequestKind = 'chat' | 'compaction' | 'attempt' | 'other';

/**
 * One settled LLM request, normalized from one durable session event.
 * Identity: `requestId = sessionId:seq` — stable, idempotent, replay-safe.
 */
export interface UsageRecord {
  requestId: string;
  sessionId: string;
  /** Event sequence number inside the session log (watermark key). */
  seq: number;
  turn: number | null;
  step: number | null;

  /** Subagent/fork lineage from the session header, when present. */
  parentSessionId: string | null;
  origin: string | null;
  /** 1 when the event lies inside the fork-inherited seed prefix. */
  isSeed: 0 | 1;

  /** Session working directory. */
  cwd: string | null;

  provider: string | null;
  model: string | null;
  kind: RequestKind;

  /** Event `time` (ms epoch). */
  timestamp: number;

  inputTokens: TokenCount;
  outputTokens: TokenCount;
  cacheReadTokens: TokenCount;
  cacheWriteTokens: TokenCount;
  reasoningTokens: TokenCount;
  totalTokens: TokenCount;

  /** step/start → event time. */
  durationMs: number | null;
  /** First output-token time (official isTokenDelta semantics) − step/start. */
  firstTokenLatencyMs: number | null;

  finishReason: string | null;
  errorCode: string | null;
  errorStatus: number | null;
  errorMessage: string | null;

  /** Verbatim `usage` object as JSON, for future re-parsing. */
  rawUsage: string | null;
  /** Durable event type this record was derived from. */
  sourceEvent: string;
}

/** Per-session import/lineage bookkeeping (the `sessions` table row). */
export interface SessionRow {
  sessionId: string;
  createdAt: number | null;
  cwd: string | null;
  parentSessionId: string | null;
  origin: string | null;
  seedLength: number | null;
  /** Highest event seq ingested for this session. */
  lastSeq: number | null;
  /** Human title from `session/title` events, when observed. */
  title: string | null;
  updatedAt: number;
}

/** Result classification of one idempotent upsert. */
export type UpsertOutcome = 'inserted' | 'updated' | 'unchanged';

export interface UpsertStats {
  inserted: number;
  updated: number;
  unchanged: number;
}

export interface UsageTotals {
  requests: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  reasoningTokens: number;
  totalTokens: number;
  /** cacheRead / (input + cacheRead + cacheWrite); null when denominator unknown. */
  cacheHitRate: number | null;
  durationMsTotal: number;
  durationMsCount: number;
  firstTokenMsTotal: number;
  firstTokenMsCount: number;
}

// ---------------------------------------------------------------------------
// Statistics shapes (materialized daily cache + dashboard views).

/**
 * One row of the `daily_stats` cache: a local-time day × provider × model
 * bucket. The table is a derived cache, fully rebuildable from
 * `usage_records` (the session log stays the only source of truth).
 * `provider`/`model` use `''` (not NULL) for "unknown" so they can form the
 * primary key.
 */
export interface DailyStatRow {
  /** Local-time calendar day, `YYYY-MM-DD`. */
  day: string;
  provider: string;
  model: string;
  requests: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  reasoningTokens: number;
  totalTokens: number;
  durationMsTotal: number;
  durationCount: number;
  firstTokenMsTotal: number;
  firstTokenCount: number;
  errorCount: number;
}

/** Bucket size of a trend series: calendar day, ISO week (Monday-first) or calendar month. */
export type TrendGranularity = 'day' | 'week' | 'month';

/**
 * One bucket aggregated over all models, zero-filled across the window.
 * `day` is the bucket's first local day (`YYYY-MM-DD`); `from`/`to` are its
 * inclusive epoch-ms bounds, sent as-is by a chart drill-down.
 */
export interface TrendPoint {
  day: string;
  from: number;
  to: number;
  requests: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  reasoningTokens: number;
  totalTokens: number;
  cacheHitRate: number | null;
  avgFirstTokenMs: number | null;
  avgDurationMs: number | null;
  errorCount: number;
}

/** One bucket of a single series (a provider, a model, or the merged "other"). */
export interface TrendSeriesPoint {
  day: string;
  from: number;
  to: number;
  totalTokens: number;
  requests: number;
  errorCount: number;
}

export interface TrendSeries {
  key: string;
  points: TrendSeriesPoint[];
}

/**
 * Window facts shared by the all-view and the per-series trends. `activeDays`
 * counts the local days of the window that carry any tokens — exact at every
 * granularity, never the number of non-empty buckets.
 */
export interface TrendWindow {
  granularity: TrendGranularity;
  activeDays: number;
}

export interface TrendResult extends TrendWindow {
  points: TrendPoint[];
}

export interface TrendSeriesResult extends TrendWindow {
  series: TrendSeries[];
}

/** Grouping dimension of `breakdown`. */
export type BreakdownDim = 'model' | 'provider' | 'kind';

/** One grouped row of the requests breakdown. */
export interface BreakdownRow {
  /** Stable display key of the group (provider, `provider/model`, or kind). */
  key: string;
  provider: string | null;
  model: string | null;
  kind: string | null;
  requests: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  reasoningTokens: number;
  totalTokens: number;
  cacheHitRate: number | null;
  avgFirstTokenMs: number | null;
  errorCount: number;
  lastTimestamp: number | null;
}

/** Per-session usage summary (ledger view). */
export interface SessionSummaryRow {
  sessionId: string;
  title: string | null;
  createdAt: number | null;
  cwd: string | null;
  origin: string | null;
  parentSessionId: string | null;
  requests: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  totalTokens: number;
  errorCount: number;
  firstTimestamp: number | null;
  lastTimestamp: number | null;
}

// ---------------------------------------------------------------------------
// Estimated costs (prices are user configuration; results are estimates, in
// integer micro currency units — never presented as billing).

/** Estimated cost totals for one currency. */
export interface CostByCurrency {
  currency: string;
  requests: number;
  /** Sum in micro units (1e-6 currency). */
  totalMicro: number;
  /** Requests with at least one unpriced token category. */
  missingCount: number;
}

/** Unit prices of one model (per 1M tokens, the list's currency). */
export interface ModelUnitPrices {
  input?: number;
  output?: number;
  cacheRead?: number;
  cacheWrite?: number;
}

/** One price tier that applied to a model's requests inside a window. */
export interface PriceTier {
  /** The price list that priced these requests. */
  listId: number;
  name: string;
  effectiveFrom: number;
  /** Requests in the window priced by this tier. */
  requests: number;
  price: ModelUnitPrices;
}

/** Estimated cost for one provider/model (one currency). */
export interface CostByModelRow {
  provider: string | null;
  model: string | null;
  key: string;
  currency: string;
  requests: number;
  totalTokens: number;
  totalMicro: number;
  missingCount: number;
  /** The unit prices that priced this model's requests in the window — from
   *  the list that actually applied, not merely the newest list. Null when
   *  several distinct prices applied (`priceTiers`) or none are known. */
  price: ModelUnitPrices | null;
  /** Distinct price tiers when the window spans more than one price. */
  priceTiers: PriceTier[] | null;
}

/** Estimated cost for one local day (one currency). */
export interface CostByDayRow {
  day: string;
  currency: string;
  totalMicro: number;
}

/** One `request/context` sample (the request's window declaration). */
export interface ContextSampleInput {
  sessionId: string;
  seq: number;
  timestamp: number;
  provider: string | null;
  model: string | null;
  contextWindow: number | null;
}
