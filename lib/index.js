/**
 * dsh-usage-center — Host plugin entry.
 *
 * Scope: live collection (`session/event`), history import
 * (`ctx.sessionQuery`), the idempotent SQLite ledger, and a read-only HTTP
 * query surface (`ctx.webServer`, optional). Failure of any part must never
 * affect model calls: every collector path is exception-isolated and the
 * plugin has zero hard service dependencies.
 */
import { homedir } from 'node:os';
import { join } from 'node:path';
import { SessionNormalizer, sessionTitleOf } from './collector/normalizer.js';
import { importHistory } from './collector/history-importer.js';
import { reconcileAgainstLogs } from './collector/reconciler.js';
import { UsageDatabase } from './storage/database.js';
import { QueryService } from './query/query-service.js';
import { buildSuggestions } from './domain/openrouter.js';
import { upsertPriceLists } from './domain/pricing.js';
import { parseTrendDays } from './domain/trend.js';
// The plugin declares no hard dependencies; optional services are resolved
// through ctx.get() so it stays active in profiles without them.
export const inject = [];
export function defaultDatabasePath() {
    const dshHome = process.env.DSH_HOME ?? join(homedir(), '.dsh');
    return join(dshHome, 'dsh-usage-center', 'usage-center.db');
}
export function apply(ctx, config = {}) {
    const dbPath = config.databasePath ?? defaultDatabasePath();
    const apiPath = config.apiPath ?? '/dsh-usage-center/v1';
    ctx.effect(function* () {
        const store = new UsageDatabase(dbPath);
        const query = new QueryService(store);
        // ----- price lists from config (mirrored: insert new, drop stale) -----
        store.setRetroactivePricing(config.costRetroactive === true);
        if (config.prices !== undefined) {
            try {
                const sync = store.reconcilePriceLists(config.prices);
                if (sync.synced > 0 || sync.removed > 0) {
                    ctx.logger.info(`dsh-usage-center: price lists synced from config (+${sync.synced} / -${sync.removed})`);
                }
                if (sync.skipped > 0) {
                    ctx.logger.warn(`dsh-usage-center: skipped ${sync.skipped} malformed price list(s)`);
                }
            }
            catch (error) {
                ctx.logger.warn('dsh-usage-center: price list sync failed', error);
            }
        }
        const sessionQuery = ctx.get('sessionQuery');
        const sink = {
            writeRecord(record) {
                const outcome = store.upsertRecord(record);
                // Context observations are DERIVED from the ledger (schema v6): no
                // per-write fill needed — the cache rebuilds from records × window
                // declarations, so live and replay converge by construction.
                return outcome;
            },
            writeSessionRow(row) {
                store.upsertSession(row);
            },
            writeContextSample(sample) {
                store.upsertContextSample(sample);
            },
            writeSessionTitle(sessionId, title) {
                store.setSessionTitle(sessionId, title);
            },
        };
        // ----- live collection -------------------------------------------------
        const trackers = new Map();
        const sessionRowCache = new Map();
        const ensureTracker = (session) => {
            const existing = trackers.get(session.id);
            if (existing !== undefined)
                return existing;
            const tracker = new SessionNormalizer(session.id, session.header ?? {}, {
                // A live orphan retry points at a pre-boot attempt owned by history
                // import; recording it here would double-count the call for good.
                orphanRetry: 'ignore',
            });
            trackers.set(session.id, tracker);
            if (!sessionRowCache.has(session.id)) {
                const header = session.header ?? {};
                store.upsertSession({
                    sessionId: session.id,
                    createdAt: typeof header.createdAt === 'number' ? header.createdAt : null,
                    cwd: typeof header.cwd === 'string' ? header.cwd : null,
                    parentSessionId: typeof header.parentSession === 'string' ? header.parentSession : null,
                    origin: typeof header.origin === 'string' ? header.origin : null,
                    seedLength: typeof header.seedLength === 'number' ? header.seedLength : null,
                    lastSeq: null,
                    title: null,
                    updatedAt: Date.now(),
                });
                sessionRowCache.set(session.id, true);
            }
            return tracker;
        };
        const offEvent = ctx.on('session/event', (session, event) => {
            try {
                const tracker = ensureTracker(session);
                if (tracker === undefined)
                    return;
                const record = tracker.process(event);
                if (record !== null)
                    sink.writeRecord(record);
                const sample = tracker.processContext(event);
                if (sample !== null)
                    sink.writeContextSample?.(sample);
                const title = sessionTitleOf(event);
                if (title !== null)
                    sink.writeSessionTitle?.(session.id, title);
                if (typeof event.seq === 'number') {
                    sink.writeSessionRow({
                        sessionId: session.id,
                        createdAt: null,
                        cwd: null,
                        parentSessionId: null,
                        origin: null,
                        seedLength: null,
                        lastSeq: event.seq,
                        title: null,
                        updatedAt: Date.now(),
                    });
                }
            }
            catch (error) {
                ctx.logger.warn('dsh-usage-center: live event ingest failed', error);
            }
        });
        const offDisposed = ctx.on('session/disposed', (session) => {
            trackers.delete(session.id);
        });
        // ----- history import ---------------------------------------------------
        if (config.historyImport !== false) {
            if (sessionQuery !== undefined && typeof sessionQuery.listSessions === 'function') {
                void importHistory(sessionQuery, sink, {
                    concurrency: config.importConcurrency ?? 2,
                })
                    .then((result) => {
                    ctx.logger.info(`dsh-usage-center: history import done — ${result.sessions} sessions, ` +
                        `${result.events} events, records +${result.records.inserted}` +
                        `/~${result.records.updated}/=${result.records.unchanged}` +
                        (result.errors.length > 0 ? `, ${result.errors.length} errors` : ''));
                    for (const error of result.errors.slice(0, 5)) {
                        ctx.logger.warn(`dsh-usage-center: import error in ${error.sessionId}: ${error.error}`);
                    }
                })
                    .catch((error) => {
                    ctx.logger.warn('dsh-usage-center: history import failed', error);
                });
            }
            else {
                ctx.logger.warn('dsh-usage-center: sessionQuery unavailable; history import skipped');
            }
        }
        // ----- optional read-only HTTP surface (Node req/res style, verified
        // against the webServer contract used by community plugins) ---------------
        // Declarative injection, NOT ctx.get(): on a cold boot this plugin row can
        // activate before the webServer service exists, and a plain get() would
        // silently miss it (panel then 404s). The injected callback runs whenever
        // webServer becomes available, and its disposer unregisters the route.
        let offRoute;
        ctx.inject(['webServer'], (webCtx) => {
            const webServer = webCtx.webServer;
            if (webServer === undefined || typeof webServer.register !== 'function')
                return;
            try {
                const send = (res, status, payload) => {
                    const body = JSON.stringify(payload, null, 1);
                    res.writeHead(status, {
                        'content-type': 'application/json; charset=utf-8',
                        'cache-control': 'no-store',
                    });
                    res.end(body);
                };
                const methodNotAllowed = (res) => {
                    res.writeHead(405, { allow: 'GET, HEAD' });
                    res.end();
                };
                const readJsonBody = (req, limit = 65536) => new Promise((resolve, reject) => {
                    const chunks = [];
                    let size = 0;
                    let failed = false;
                    req.on('data', (chunk) => {
                        if (failed)
                            return;
                        size += chunk.length;
                        if (size > limit) {
                            failed = true;
                            reject(new Error('request body too large'));
                            return;
                        }
                        chunks.push(chunk);
                    });
                    req.on('end', () => {
                        if (failed)
                            return;
                        try {
                            resolve(chunks.length === 0 ? {} : JSON.parse(Buffer.concat(chunks).toString('utf8')));
                        }
                        catch (error) {
                            reject(error instanceof Error ? error : new Error('invalid JSON body'));
                        }
                    });
                    req.on('error', (error) => {
                        if (!failed)
                            reject(error);
                    });
                });
                const localDateISO = () => {
                    const d = new Date();
                    const p = (n) => String(n).padStart(2, '0');
                    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
                };
                // Manual reference-price import: POST-only, user-confirmed write path.
                // Nothing here runs unless the costs tab explicitly asks for it.
                const handleSuggest = async (req, res) => {
                    try {
                        const response = await fetch('https://openrouter.ai/api/v1/models', {
                            headers: { accept: 'application/json' },
                            signal: AbortSignal.timeout(20000),
                        });
                        if (!response.ok)
                            throw new Error(`openrouter responded ${response.status}`);
                        const payload = (await response.json());
                        const list = Array.isArray(payload.data) ? payload.data : [];
                        const orModels = [];
                        for (const item of list) {
                            if (item === null || typeof item !== 'object')
                                continue;
                            const record = item;
                            if (typeof record.id !== 'string' || record.id.length === 0)
                                continue;
                            orModels.push({
                                id: record.id,
                                name: typeof record.name === 'string' ? record.name : null,
                                pricing: record.pricing !== null && typeof record.pricing === 'object'
                                    ? record.pricing
                                    : null,
                            });
                        }
                        const todayStart = new Date();
                        todayStart.setHours(0, 0, 0, 0);
                        send(res, 200, {
                            source: 'openrouter',
                            fetchedAt: Date.now(),
                            suggestions: buildSuggestions(store.providerModelPairs(), orModels),
                            // Facts for the import dialog's history choice: requests that
                            // predate the default effective date (today's local midnight).
                            historyBefore: store.historyBefore(todayStart.getTime()),
                        });
                    }
                    catch (error) {
                        send(res, 502, { error: error instanceof Error ? error.message : String(error) });
                    }
                };
                const handleImport = async (req, res) => {
                    try {
                        const body = (await readJsonBody(req));
                        const rawModels = Array.isArray(body.models) ? body.models : [];
                        if (rawModels.length === 0 || rawModels.length > 500) {
                            send(res, 400, { error: 'models must contain 1–500 entries' });
                            return;
                        }
                        const rows = [];
                        for (const item of rawModels) {
                            if (item === null || typeof item !== 'object') {
                                send(res, 400, { error: 'invalid models entry' });
                                return;
                            }
                            const record = item;
                            if (typeof record.model !== 'string' || record.model.length === 0) {
                                send(res, 400, { error: 'models entry missing model' });
                                return;
                            }
                            const price = (key) => {
                                const value = record[key];
                                if (value === null || value === undefined)
                                    return undefined;
                                if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
                                    throw new Error(`invalid ${key} for ${record.model}`);
                                }
                                return value;
                            };
                            const row = { model: record.model };
                            if (typeof record.provider === 'string' && record.provider.length > 0) {
                                row.provider = record.provider;
                            }
                            // Audit metadata: the catalog id the prices came from when it
                            // differs from the ledger pair the row keys on (normalized or
                            // cross-namespace matches). The pricing engine ignores it.
                            if (typeof record.sourceModel === 'string' && record.sourceModel.trim().length > 0) {
                                row.sourceModel = record.sourceModel.trim();
                            }
                            const input = price('input');
                            const output = price('output');
                            const cacheRead = price('cacheRead');
                            const cacheWrite = price('cacheWrite');
                            if (input !== undefined)
                                row.input = input;
                            if (output !== undefined)
                                row.output = output;
                            if (cacheRead !== undefined)
                                row.cacheRead = cacheRead;
                            if (cacheWrite !== undefined)
                                row.cacheWrite = cacheWrite;
                            rows.push(row);
                        }
                        const entry = ctx.fiber?.entry;
                        const editor = ctx.get('configEditor');
                        if (entry === undefined || editor === undefined || typeof editor.edit !== 'function') {
                            send(res, 503, {
                                error: 'config editor unavailable in this profile; add the price list to cordis.patch.yml manually',
                            });
                            return;
                        }
                        const effectiveFrom = typeof body.effectiveFrom === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.effectiveFrom)
                            ? body.effectiveFrom
                            : localDateISO();
                        const name = typeof body.name === 'string' && body.name.length > 0
                            ? body.name
                            : `openrouter ${effectiveFrom}`;
                        const newList = { name, currency: 'USD', effectiveFrom, models: rows };
                        // The opt-in retroactive mode can be enabled at import time (the
                        // dialog's third choice); it is written into the same config edit.
                        const retroactive = body.retroactive === true;
                        // Upsert by effective date instead of appending yet another list:
                        // same-date lists merge (checked models override, the rest stay),
                        // a backdated import re-dates the earliest list, anything else
                        // becomes a full snapshot — and the config's own same-date
                        // duplicates collapse on the way out. The host's config editor
                        // persists this and re-applies the plugin's config through the
                        // Loader: the plugin scope restarts (no DSH restart), `apply()`
                        // mirrors the lists into the database and the cost cache rebuilds
                        // on the next read — "导入即生效".
                        let upsert;
                        await editor.edit(entry, (current) => {
                            upsert = upsertPriceLists(current.prices, newList);
                            return {
                                ...current,
                                prices: upsert.prices,
                                ...(retroactive ? { costRetroactive: true } : {}),
                            };
                        });
                        // The scope may already have restarted by now: the response
                        // object is still ours to finish, but logging through the old
                        // context is best-effort.
                        try {
                            ctx.logger.info(`dsh-usage-center: imported ${rows.length} reference price row(s) from openrouter (${upsert?.mode ?? 'n/a'}, `
                                + `${upsert?.prices.length ?? '?'} list(s), ${upsert?.deduped ?? 0} duplicate list(s) collapsed)`);
                        }
                        catch {
                            // disposed context: nothing to log through
                        }
                        // Send before anything else can fail: this must survive the reload.
                        send(res, 200, {
                            ok: true,
                            imported: rows.length,
                            mode: upsert?.mode ?? 'unknown',
                            deduped: upsert?.deduped ?? 0,
                            lists: upsert?.prices.length ?? null,
                            note: 'applied immediately — the plugin re-applies its config; no DSH restart needed',
                        });
                    }
                    catch (error) {
                        send(res, 500, { error: error instanceof Error ? error.message : String(error) });
                    }
                };
                offRoute = webServer.register({
                    kind: 'prefix',
                    path: apiPath,
                    handler: (req, res) => {
                        try {
                            const url = new URL(req.url ?? '/', 'http://localhost');
                            const rest = url.pathname
                                .slice(url.pathname.indexOf(apiPath) + apiPath.length)
                                .replace(/^\/+/, '');
                            if (req.method === 'POST') {
                                if (rest === 'prices/suggest') {
                                    void handleSuggest(req, res);
                                    return;
                                }
                                if (rest === 'prices/import') {
                                    void handleImport(req, res);
                                    return;
                                }
                                methodNotAllowed(res);
                                return;
                            }
                            if (req.method !== 'GET' && req.method !== 'HEAD') {
                                methodNotAllowed(res);
                                return;
                            }
                            const sub = rest.split('/')[0];
                            const q = url.searchParams;
                            const str = (key) => {
                                const value = q.get(key);
                                return value !== null && value.length > 0 ? value : undefined;
                            };
                            const num = (key) => {
                                const value = q.get(key);
                                if (value === null)
                                    return undefined;
                                const parsed = Number(value);
                                return Number.isFinite(parsed) ? parsed : undefined;
                            };
                            switch (sub) {
                                case 'health': {
                                    let integrations = {};
                                    try {
                                        integrations = JSON.parse(store.getMeta('integrations') ?? '{}');
                                    }
                                    catch {
                                        integrations = {};
                                    }
                                    send(res, 200, { ok: true, database: dbPath, integrations });
                                    return;
                                }
                                case 'summary': {
                                    send(res, 200, query.summary({
                                        sessionId: str('sessionId'),
                                        provider: str('provider'),
                                        model: str('model'),
                                        kind: str('kind'),
                                        from: num('from'),
                                        to: num('to'),
                                        includeSeed: q.get('includeSeed') === '0' || q.get('includeSeed') === 'false'
                                            ? false
                                            : undefined,
                                    }));
                                    return;
                                }
                                case 'records': {
                                    // Optional, backward compatible: `status` splits on the
                                    // error_code fact (ok | failed), `minFirstTokenMs` keeps only
                                    // requests whose MEASURED first-token latency reached the
                                    // threshold. Anything else is a client bug, not a filter.
                                    const status = str('status');
                                    if (status !== undefined && status !== 'ok' && status !== 'failed') {
                                        send(res, 400, { error: `unknown status "${status}" (ok | failed)` });
                                        return;
                                    }
                                    const minFirstTokenMs = num('minFirstTokenMs');
                                    if (minFirstTokenMs !== undefined && minFirstTokenMs < 0) {
                                        send(res, 400, { error: 'minFirstTokenMs must be ≥ 0' });
                                        return;
                                    }
                                    send(res, 200, query.listRequests({
                                        sessionId: str('sessionId'),
                                        provider: str('provider'),
                                        model: str('model'),
                                        kind: str('kind'),
                                        from: num('from'),
                                        to: num('to'),
                                        status,
                                        minFirstTokenMs,
                                        limit: num('limit'),
                                        offset: num('offset'),
                                        order: str('order') === 'asc' ? 'asc' : 'desc',
                                    }));
                                    return;
                                }
                                case 'trend': {
                                    // `days` is `all` (whole ledger, bucket size follows the
                                    // span) or a positive integer (daily buckets, clamped to
                                    // 366). Anything else is a client bug, not a filter.
                                    let days;
                                    const rawDays = str('days');
                                    if (rawDays !== undefined) {
                                        const parsed = parseTrendDays(rawDays);
                                        if (parsed === null) {
                                            send(res, 400, { error: `invalid days "${rawDays}" (positive integer | all)` });
                                            return;
                                        }
                                        days = parsed;
                                    }
                                    const by = str('by');
                                    if (by === 'provider' || by === 'model') {
                                        send(res, 200, { by, ...query.trendSeries(by, days) });
                                    }
                                    else {
                                        send(res, 200, { by: 'all', ...query.trend(days) });
                                    }
                                    return;
                                }
                                case 'breakdown': {
                                    const dim = str('by') ?? 'model';
                                    try {
                                        send(res, 200, { dim, rows: query.breakdown(dim, {
                                                from: num('from'),
                                                to: num('to'),
                                            }) });
                                    }
                                    catch {
                                        send(res, 400, { error: `unknown breakdown dimension "${dim}"` });
                                    }
                                    return;
                                }
                                case 'sessions': {
                                    send(res, 200, query.sessions({
                                        limit: num('limit'),
                                        offset: num('offset'),
                                    }));
                                    return;
                                }
                                case 'context': {
                                    send(res, 200, query.context(str('sessionId')));
                                    return;
                                }
                                case 'prices': {
                                    send(res, 200, query.prices());
                                    return;
                                }
                                case 'costs': {
                                    send(res, 200, query.costs({
                                        from: num('from'),
                                        to: num('to'),
                                    }));
                                    return;
                                }
                                case 'export': {
                                    const what = str('what') ?? 'records';
                                    if (what !== 'records' && what !== 'costs' && what !== 'sessions') {
                                        send(res, 400, { error: `unknown export "${what}"` });
                                        return;
                                    }
                                    const filters = {
                                        sessionId: str('sessionId'),
                                        provider: str('provider'),
                                        model: str('model'),
                                        kind: str('kind'),
                                        from: num('from'),
                                        to: num('to'),
                                    };
                                    const stamp = new Date().toISOString().slice(0, 10);
                                    if (str('format') === 'json') {
                                        const body = JSON.stringify(query.exportJson(what, filters));
                                        res.writeHead(200, {
                                            'content-type': 'application/json; charset=utf-8',
                                            'content-disposition': `attachment; filename="usage-center-${what}-${stamp}.json"`,
                                            'cache-control': 'no-store',
                                        });
                                        res.end(body);
                                        return;
                                    }
                                    const csv = `\uFEFF${query.exportCsv(what, filters)}`;
                                    res.writeHead(200, {
                                        'content-type': 'text/csv; charset=utf-8',
                                        'content-disposition': `attachment; filename="usage-center-${what}-${stamp}.csv"`,
                                        'cache-control': 'no-store',
                                    });
                                    res.end(csv);
                                    return;
                                }
                                case 'report': {
                                    const subReport = url.pathname.split('/').pop();
                                    if (subReport !== 'reconcile') {
                                        send(res, 404, { error: 'not found' });
                                        return;
                                    }
                                    if (sessionQuery === undefined || typeof sessionQuery.listSessions !== 'function') {
                                        send(res, 503, { error: 'sessionQuery unavailable' });
                                        return;
                                    }
                                    void reconcileAgainstLogs(sessionQuery, store)
                                        .then((report) => send(res, 200, report))
                                        .catch((error) => {
                                        ctx.logger.warn('dsh-usage-center: reconcile failed', error);
                                        try {
                                            send(res, 500, { error: 'reconcile failed' });
                                        }
                                        catch {
                                            // response already started
                                        }
                                    });
                                    return;
                                }
                                default:
                                    send(res, 404, { error: 'not found' });
                            }
                        }
                        catch (error) {
                            ctx.logger.warn('dsh-usage-center: query route failed', error);
                            try {
                                send(res, 500, { error: 'internal error' });
                            }
                            catch {
                                // response already started; nothing more we can do
                            }
                        }
                    },
                });
            }
            catch (error) {
                ctx.logger.warn('dsh-usage-center: webServer route registration skipped', error);
            }
            // Disposer: unregister when the service goes away (the fiber may re-run).
            return () => {
                offRoute?.();
                offRoute = undefined;
            };
        });
        // ----- optional integrations: /usage command + read-only agent tool -----
        // Cordis services are resolved through declared `ctx.inject([...])`;
        // registration outcomes are recorded in meta and surfaced by /health so
        // failures are diagnosable without host logs.
        const integrations = {};
        const recordIntegration = (key, attempt) => {
            try {
                attempt();
                integrations[key] = 'ok';
            }
            catch (error) {
                integrations[key] = String(error?.message ?? error);
            }
        };
        ctx.inject(['commands'], (commandCtx) => {
            recordIntegration('commands', () => {
                commandCtx.commands.register({
                    name: 'usage',
                    description: 'dsh-usage-center: requests, tokens, cache hit rate and top models across all sessions',
                    handler: () => ({ kind: 'success', text: query.usageText('summary') }),
                });
            });
            store.setMeta('integrations', JSON.stringify(integrations));
        });
        ctx.inject(['tools'], (toolCtx) => {
            recordIntegration('tools', () => {
                toolCtx.tools.register({
                    name: 'usage_center',
                    description: 'Read the local usage ledger collected by dsh-usage-center: totals, today, per-model token usage, or the context monitor. Read-only.',
                    output: {
                        schema: { type: 'object' },
                        render(args, value) {
                            return [{ type: 'text', text: JSON.stringify(value, null, 2) }];
                        },
                    },
                    parameters: {
                        type: 'object',
                        properties: {
                            view: {
                                type: 'string',
                                enum: ['summary', 'today', 'models', 'context'],
                                description: 'Which view to return. "context" returns per-session input observations (last input, delta, max, window); with sessionId, that session\'s per-request observation series.',
                            },
                            sessionId: {
                                type: 'string',
                                description: 'Optional session id; used by view "context" for the per-session observation series.',
                            },
                        },
                        additionalProperties: false,
                    },
                    async execute(args) {
                        const a = (typeof args === 'object' && args !== null ? args : {});
                        const view = a.view === 'today' || a.view === 'models' || a.view === 'context'
                            ? a.view
                            : 'summary';
                        if (view === 'context' && typeof a.sessionId === 'string' && a.sessionId.length > 0) {
                            return query.context(a.sessionId);
                        }
                        return { view, text: query.usageText(view) };
                    },
                });
            });
            store.setMeta('integrations', JSON.stringify(integrations));
        });
        yield () => {
            offEvent();
            offDisposed();
            offRoute?.();
            try {
                store.close();
            }
            catch {
                // closing is best-effort during teardown
            }
        };
    });
}
