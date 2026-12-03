/**
 * Pricing: pure helpers for the estimated-cost engine.
 *
 * Policy semantics:
 * - A price list applies from its `effectiveFrom` instant (local midnight
 *   when given as `YYYY-MM-DD`). At any timestamp the applicable list is the
 *   newest one already in effect; before the first list nothing is priced.
 * - Within a list, the most specific model entry wins: exact provider+model,
 *   then wildcard provider+exact model, then exact provider+wildcard model,
 *   then full wildcard.
 * - Prices are per **1M tokens**, one currency per list. Cost arithmetic is
 *   done in integer micro currency units (1e-6) to keep sums exact:
 *   `micro = round(tokens * pricePerMillion)`.
 * - A token category with tokens but no configured price stays unpriced
 *   (missing flag) — the engine never falls back to a guessed price.
 */

import { createHash } from 'node:crypto';

/** One model's prices inside a price list. `provider` omitted = wildcard. */
export interface ModelPriceConfig {
  provider?: string;
  model: string;
  /** Per 1M input tokens, in the list's currency. */
  input?: number;
  /** Per 1M output tokens. */
  output?: number;
  /** Per 1M cache-read tokens. */
  cacheRead?: number;
  /** Per 1M cache-write tokens. */
  cacheWrite?: number;
}

/** A versioned snapshot of prices effective from a point in time. */
export interface PriceListConfig {
  name?: string;
  /** ISO 4217 code, e.g. `USD`, `CNY`. */
  currency: string;
  /** Local `YYYY-MM-DD` or epoch ms. */
  effectiveFrom: string | number;
  /**
   * IANA zone the `windows` wall-clock times are read in. Optional; when
   * omitted the configuring machine's zone is resolved ONCE and stored with
   * the list, so rebuilds on any machine reproduce the same costs. Write it
   * explicitly for stable cross-machine config hashes.
   */
  tz?: string;
  /**
   * Optional daily repeating rate windows (`{ from: 'HH:MM', to: 'HH:MM',
   * multiplier }`, may wrap midnight). A row's own timestamp picks its
   * window; time outside every window prices at the base rate.
   */
  windows?: RateWindowConfig[];
  models: ModelPriceConfig[];
}

/** One daily repeating window, e.g. an off-peak discount. */
export interface RateWindowConfig {
  /** Wall-clock `HH:MM` (in the list's zone) where the window starts. */
  from: string;
  /** Wall-clock `HH:MM` where it ends (exclusive; may be < from). */
  to: string;
  /** Multiplier applied to every priced category inside the window. */
  multiplier: number;
}

/** Validated windows plus the zone they are read in — stored as one value. */
export interface RateWindows {
  /** IANA zone the HH:MM boundaries are wall-clock in. */
  tz: string;
  entries: RateWindowConfig[];
}

export interface NormalizedPriceList {
  name: string;
  currency: string;
  effectiveFrom: number;
  models: ModelPriceConfig[];
  /** Parsed and validated windows (with resolved zone), when configured. */
  windows?: RateWindows;
  /** Stable content hash for idempotent config sync. */
  hash: string;
}

/** Missing-price flags (bitmask over token categories). */
export const MISSING_INPUT = 1;
export const MISSING_OUTPUT = 2;
export const MISSING_CACHE_READ = 4;
export const MISSING_CACHE_WRITE = 8;
/** Priced retroactively (before the first list) under the opt-in mode. */
export const MISSING_RETRO = 16;

/**
 * Parse and validate one configured list. Returns null for a malformed list
 * (bad date, empty models, non-positive price); the caller skips it and
 * reports, rather than guessing an interpretation.
 */
export function normalizePriceList(input: unknown): NormalizedPriceList | null {
  if (typeof input !== 'object' || input === null) return null;
  const raw = input as Record<string, unknown>;
  const currency = typeof raw.currency === 'string' ? raw.currency.trim().toUpperCase() : '';
  if (!/^[A-Z]{3}$/.test(currency)) return null;
  const effectiveFrom = normalizeEffectiveFrom(raw.effectiveFrom);
  if (effectiveFrom === null) return null;
  if (!Array.isArray(raw.models) || raw.models.length === 0) return null;
  const models: ModelPriceConfig[] = [];
  for (const entry of raw.models) {
    if (typeof entry !== 'object' || entry === null) return null;
    const e = entry as Record<string, unknown>;
    const model = typeof e.model === 'string' ? e.model.trim() : '';
    if (model.length === 0) return null;
    const provider =
      typeof e.provider === 'string' && e.provider.trim().length > 0
        ? e.provider.trim()
        : undefined;
    const price = (value: unknown): number | undefined => {
      if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return undefined;
      return value;
    };
    const normalized: ModelPriceConfig = { model };
    if (provider !== undefined) normalized.provider = provider;
    const inputPrice = price(e.input);
    const outputPrice = price(e.output);
    const cacheReadPrice = price(e.cacheRead);
    const cacheWritePrice = price(e.cacheWrite);
    if (inputPrice !== undefined) normalized.input = inputPrice;
    if (outputPrice !== undefined) normalized.output = outputPrice;
    if (cacheReadPrice !== undefined) normalized.cacheRead = cacheReadPrice;
    if (cacheWritePrice !== undefined) normalized.cacheWrite = cacheWritePrice;
    if (normalized.input === undefined && normalized.output === undefined &&
        normalized.cacheRead === undefined && normalized.cacheWrite === undefined) {
      return null; // an entry with no price at all is a config error
    }
    models.push(normalized);
  }
  const name = typeof raw.name === 'string' && raw.name.trim().length > 0
    ? raw.name.trim()
    : `${currency} @ ${new Date(effectiveFrom).toISOString()}`;
  const windows = normalizeWindows(raw.windows, raw.tz);
  if (windows === null) return null; // malformed windows (or zone) reject the list
  const list: Omit<NormalizedPriceList, 'hash'> = { name, currency, effectiveFrom, models };
  if (windows !== undefined) list.windows = windows;
  return { ...list, hash: hashPriceList(list) };
}

const HH_MM = /^([01]\d|2[0-3]):([0-5]\d)$/;

function validZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/**
 * Parse and validate the optional daily windows. Rules: `HH:MM`, `0 <
 * multiplier <= 10`, wrap past midnight allowed, OVERLAP rejected (an
 * ambiguous row would otherwise pick a window by list order). The zone is
 * `tz` when given (must be valid IANA) and otherwise the configuring
 * machine's zone — resolved ONCE here so the stored value is reproducible
 * on machines in other zones. Returns undefined when no windows are
 * configured, null for any violation — the whole list is skipped rather
 * than guessed.
 */
export function normalizeWindows(input: unknown, tzInput?: unknown): RateWindows | undefined | null {
  if (input === undefined || input === null) return undefined;
  if (!Array.isArray(input) || input.length === 0) return null;
  let tz: string;
  if (tzInput === undefined || tzInput === null) {
    tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  } else if (typeof tzInput === 'string' && tzInput.trim().length > 0 && validZone(tzInput.trim())) {
    tz = tzInput.trim();
  } else {
    return null; // an invalid zone is a config error, never guessed
  }
  const entries: RateWindowConfig[] = [];
  const covered = new Array<boolean>(24 * 60).fill(false);
  const cover = (from: number, to: number): boolean => {
    for (let m = from; m !== to; m = (m + 1) % 1440) {
      if (covered[m]) return false;
      covered[m] = true;
    }
    return true;
  };
  for (const entry of input) {
    if (typeof entry !== 'object' || entry === null) return null;
    const e = entry as Record<string, unknown>;
    const fromMatch = typeof e.from === 'string' ? HH_MM.exec(e.from.trim()) : null;
    const toMatch = typeof e.to === 'string' ? HH_MM.exec(e.to.trim()) : null;
    if (fromMatch === null || toMatch === null) return null;
    if (typeof e.multiplier !== 'number' || !Number.isFinite(e.multiplier)
        || e.multiplier <= 0 || e.multiplier > 10) {
      return null;
    }
    const fromMin = Number(fromMatch[1]) * 60 + Number(fromMatch[2]);
    const toMin = Number(toMatch[1]) * 60 + Number(toMatch[2]);
    if (fromMin === toMin) return null; // zero-length window
    if (!cover(fromMin, toMin)) return null; // overlap
    entries.push({ from: fromMatch[0], to: toMatch[0], multiplier: e.multiplier });
  }
  return { tz, entries };
}

const zoneFormatters = new Map<string, Intl.DateTimeFormat>();

/** Wall-clock (hour, minute) of `timestamp` in `tz`, via cached formatters. */
function hourMinuteOf(tz: string, timestamp: number): { hour: number; minute: number } {
  let formatter = zoneFormatters.get(tz);
  if (formatter === undefined) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: tz, hour: 'numeric', minute: 'numeric', hourCycle: 'h23',
    });
    zoneFormatters.set(tz, formatter);
  }
  const parts = formatter.formatToParts(new Date(timestamp));
  const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? '0');
  const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
  return { hour, minute };
}

/**
 * The window multiplier for one row: the wall-clock minute of its timestamp
 * IN THE LIST'S STORED ZONE (not the reading process's zone), against the
 * daily windows (wrap-aware). Outside every window → 1 (base rate).
 */
export function windowMultiplier(windows: RateWindows | undefined, timestamp: number): number {
  if (windows === undefined || windows.entries.length === 0) return 1;
  const { hour, minute } = hourMinuteOf(windows.tz, timestamp);
  const clock = hour * 60 + minute;
  for (const w of windows.entries) {
    const from = HH_MM.exec(w.from);
    const to = HH_MM.exec(w.to);
    if (from === null || to === null) continue;
    const fromMin = Number(from[1]) * 60 + Number(from[2]);
    const toMin = Number(to[1]) * 60 + Number(to[2]);
    const inside = fromMin <= toMin
      ? clock >= fromMin && clock < toMin
      : clock >= fromMin || clock < toMin; // wraps midnight
    if (inside) return w.multiplier;
  }
  return 1;
}

/** Local `YYYY-MM-DD` (midnight) or epoch ms → epoch ms; null when invalid. */
export function normalizeEffectiveFrom(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    // Outside the ECMAScript time range, Date methods throw — reject instead.
    if (Math.abs(value) > 8.64e15) return null;
    return Math.trunc(value);
  }
  if (typeof value === 'string') {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
    if (match !== null) {
      const year = Number(match[1]);
      const month = Number(match[2]);
      const day = Number(match[3]);
      const date = new Date(year, month - 1, day, 0, 0, 0, 0);
      // Read back: JS Date silently ROLLS overflow (2026-02-30 → March,
      // 2026-13-01 → next January). A rolled date is a config error, not a
      // silently shifted effective day.
      if (Number.isNaN(date.getTime())
        || date.getFullYear() !== year
        || date.getMonth() !== month - 1
        || date.getDate() !== day) {
        return null;
      }
      return date.getTime();
    }
  }
  return null;
}

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

function hashPriceList(list: Omit<NormalizedPriceList, 'hash'>): string {
  return createHash('sha256').update(canonicalJson(list)).digest('hex').slice(0, 32);
}

function specificity(entry: ModelPriceConfig, provider: string | null, model: string | null): number {
  const providerOk = entry.provider === undefined || entry.provider === provider;
  const modelOk = entry.model === '*' || entry.model === model;
  if (!providerOk || !modelOk) return -1;
  const providerRank = entry.provider === undefined ? 0 : 1;
  const modelRank = entry.model === '*' ? 0 : 1;
  // Model exactness outranks provider exactness (the documented tier order):
  // wildcard-provider + exact model beats exact-provider + wildcard model.
  return modelRank * 2 + providerRank;
}

/**
 * The applicable entry for one request, or null when nothing prices it:
 * among the lists already in effect at `timestamp`, the newest wins; inside
 * that list the most specific matching entry wins. Returns the owning list
 * object as given (extra fields pass through).
 */
export function resolvePrice<T extends { effectiveFrom: number; currency: string; models: ModelPriceConfig[] }>(
  lists: ReadonlyArray<T>,
  timestamp: number,
  provider: string | null,
  model: string | null,
): { list: T; entry: ModelPriceConfig } | null {
  let applicable: T | null = null;
  for (const list of lists) {
    if (list.effectiveFrom > timestamp) continue;
    // Equal effective dates keep the first-synced list (the documented
    // anchor rule); the database mirrors one list per date anyway.
    if (applicable === null || list.effectiveFrom > applicable.effectiveFrom) applicable = list;
  }
  if (applicable === null) return null;
  let best: { entry: ModelPriceConfig; rank: number } | null = null;
  for (const entry of applicable.models) {
    const rank = specificity(entry, provider, model);
    if (rank < 0) continue;
    if (best === null || rank > best.rank) best = { entry, rank };
  }
  if (best === null) return null;
  return { list: applicable, entry: best.entry };
}

/** Integer micro currency units for one token category; 0 when unpriced. */
export function categoryMicro(tokens: number | null, pricePerMillion: number | undefined): number {
  if (tokens === null || tokens <= 0 || pricePerMillion === undefined) return 0;
  return Math.round(tokens * pricePerMillion);
}

// ---------------------------------------------------------------------------
// Config upsert: the reference-price import used to APPEND a new list per
// click, so one machine's cordis.patch.yml grew 18 same-day lists. The import
// now merges by effective date instead.

export type UpsertMode = 'merged' | 'base-moved' | 'appended';

export interface UpsertResult {
  /** The new `prices` config value: full snapshots sorted by effective date. */
  prices: Array<Record<string, unknown>>;
  /** Same-date lists that were collapsed inside the EXISTING config. */
  deduped: number;
  /** merged = into the list at that date; base-moved = into (and redating)
   *  the earliest list; appended = a new full snapshot between/after others. */
  mode: UpsertMode;
  /** The resulting list for the imported date. */
  target: Record<string, unknown>;
}

type RawList = Record<string, unknown>;
type RawModel = Record<string, unknown>;

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const modelKeyOf = (e: RawModel): string =>
  `${typeof e.provider === 'string' ? e.provider.trim() : ''}/${typeof e.model === 'string' ? e.model.trim() : ''}`;

/** Defined fields of `next` override `prev`; undefined ones keep the old
 *  value (an imported row may carry only some categories). Audit fields such
 *  as `sourceModel` ride along when present. */
function mergeModelEntry(prev: RawModel | undefined, next: RawModel): RawModel {
  if (prev === undefined) return { ...next };
  const merged: RawModel = { ...prev };
  for (const [key, value] of Object.entries(next)) {
    if (value !== undefined && value !== null) merged[key] = value;
  }
  return merged;
}

/**
 * Merge one imported price list into the configured lists, by effective date:
 * 1. same-date lists already in the config are collapsed first (later rows
 *    override earlier ones per provider/model, field-wise);
 * 2. the import's date has a list → the checked models merge INTO it (their
 *    defined categories override, every other model stays);
 * 3. the import's date precedes every list → the earliest list is re-dated
 *    to it and receives the rows (a backdated import never spawns a fragment);
 * 4. otherwise a new list is inserted that is a FULL snapshot (the previous
 *    snapshot's models carried forward), and later lists are forward-filled
 *    with models known earlier, because the pricing engine gives the newest
 *    in-effect list the last word: a list that lacks a model would silently
 *    stop pricing it after its date.
 *
 * Operates on the raw config objects (extra fields such as `sourceModel`
 * survive); lists with an unparsable date are passed through untouched at
 * the end rather than dropped.
 */
export function upsertPriceLists(existing: unknown, incoming: RawList): UpsertResult {
  const incomingDate = normalizeEffectiveFrom(incoming.effectiveFrom);
  const incomingRows = (Array.isArray(incoming.models) ? incoming.models : [])
    .filter(isPlainObject)
    .filter((e) => typeof e.model === 'string' && e.model.trim().length > 0);
  const incomingCurrency = typeof incoming.currency === 'string' ? incoming.currency.trim().toUpperCase() : '';
  const incomingName = typeof incoming.name === 'string' && incoming.name.trim().length > 0
    ? incoming.name.trim()
    : `${incomingCurrency || 'USD'} @ ${String(incoming.effectiveFrom)}`;

  // Group the existing lists by normalized date (first-seen order), merging
  // same-date model dictionaries.
  const groups: Array<{ date: number; list: RawList; models: Map<string, RawModel> }> = [];
  const passthrough: RawList[] = [];
  for (const raw of Array.isArray(existing) ? existing : []) {
    if (!isPlainObject(raw)) continue;
    const date = normalizeEffectiveFrom(raw.effectiveFrom);
    if (date === null) { passthrough.push(raw); continue; }
    let group = groups.find((g) => g.date === date);
    if (group === undefined) {
      group = { date, list: { ...raw }, models: new Map() };
      groups.push(group);
    }
    for (const e of Array.isArray(raw.models) ? raw.models : []) {
      if (!isPlainObject(e) || typeof e.model !== 'string' || e.model.trim().length === 0) continue;
      const key = modelKeyOf(e);
      group.models.set(key, mergeModelEntry(group.models.get(key), e));
    }
  }
  const deduped = Math.max(0, (Array.isArray(existing) ? existing.length : 0) - passthrough.length - groups.length);
  groups.sort((a, b) => a.date - b.date);

  const applyRows = (group: { list: RawList; models: Map<string, RawModel> }) => {
    for (const e of incomingRows) {
      const key = modelKeyOf(e);
      group.models.set(key, mergeModelEntry(group.models.get(key), e));
    }
  };

  let mode: UpsertMode = 'appended';
  let targetGroup: { date: number; list: RawList; models: Map<string, RawModel> };
  const sameDate = incomingDate === null ? undefined : groups.find((g) => g.date === incomingDate);
  const sameCurrency = sameDate !== undefined
    && typeof sameDate.list.currency === 'string'
    && sameDate.list.currency.trim().toUpperCase() === incomingCurrency;
  const earliest = groups[0];
  if (sameDate !== undefined && sameCurrency) {
    mode = 'merged';
    targetGroup = sameDate;
    applyRows(targetGroup);
  } else if (earliest !== undefined && incomingDate !== null && incomingDate < earliest.date) {
    mode = 'base-moved';
    targetGroup = earliest;
    targetGroup.date = incomingDate;
    targetGroup.list = { ...targetGroup.list, effectiveFrom: incoming.effectiveFrom, name: incomingName };
    applyRows(targetGroup);
  } else {
    mode = 'appended';
    const previous = incomingDate === null ? undefined : [...groups].reverse().find((g) => g.date < incomingDate);
    targetGroup = {
      date: incomingDate ?? Number.MAX_SAFE_INTEGER,
      list: { name: incomingName, currency: incomingCurrency || 'USD', effectiveFrom: incoming.effectiveFrom },
      models: new Map(previous?.models ?? []),
    };
    applyRows(targetGroup);
    groups.push(targetGroup);
    groups.sort((a, b) => a.date - b.date);
  }

  // Forward-fill: every list is the full snapshot of everything known by its
  // date, so the newest in-effect list always carries every earlier model.
  // The list's own models come first, carried-forward ones after them.
  const known = new Map<string, RawModel>();
  const prices: Array<Record<string, unknown>> = [];
  for (const g of groups) {
    const carried = [...known.values()].filter((e) => !g.models.has(modelKeyOf(e)));
    const models = [...g.models.values(), ...carried];
    for (const [key, entry] of g.models) known.set(key, entry);
    const snapshot = { ...g.list, models };
    prices.push(snapshot);
    if (g === targetGroup) targetGroup.list = snapshot;
  }
  return { prices: [...prices, ...passthrough], deduped, mode, target: targetGroup.list };
}
