/**
 * Host half of OpenCode Go equivalent credit.
 *
 * Resolves the OpenCode Go key on the Host, reads the official usage meters and
 * live model catalogue, folds one session's durable token usage when asked, and
 * serves everything over one same-origin JSON route. The API key never reaches
 * the page, and conversation text is never returned: only numeric token totals,
 * model ids, timings and list-price estimates.
 */
import { readFile, writeFile, mkdir, rename, rm } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { normalizeUsage, normalizeCatalog, computeEquivalent, normalizePlan } from './lib/catalog.js';
import { pricingSummary } from './lib/pricing.js';
import { analyzeConversation, buildConversationSummary } from './lib/conversation.js';
import { summarizeGlobalUsage, computeTokenAvailability, summarizeRawModels, subtractBaseline, modelKey } from './lib/aggregate.js';
import { fetchUsdCny, nextBeijingRefresh, nextFxRetry } from './lib/fx.js';
import { normalizeDailyState, dailyStateKey, computeDailyQuota, sameStoredEntry, attachDailyTokens } from './lib/daily.js';

const ROUTE_PATH = '/opencode-go-credit.json';
const DEFAULT_PROVIDER = 'opencode-go';
const DEFAULT_CREDENTIAL_REF = 'OPENCODE_GO_API_KEY';
const DEFAULT_API_BASE = 'https://opencode.ai/inference/go/v1';
const DEFAULT_MIN_INTERVAL_MS = 15000;
const REQUEST_TIMEOUT_MS = 20000;
const ACCESS_ERRORS = new Set(['not_configured', 'key_expired', 'unauthorized', 'no_subscription']);

function boundedInt(value, fallback, min, max) {
  const n = typeof value === 'string' ? Number(value) : value;
  if (typeof n !== 'number' || !Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

function authFileCandidates() {
  const home = homedir();
  const candidates = [];
  if (process.env.XDG_DATA_HOME) candidates.push(join(process.env.XDG_DATA_HOME, 'opencode', 'auth.json'));
  if (home) candidates.push(join(home, '.local', 'share', 'opencode', 'auth.json'));
  if (process.env.LOCALAPPDATA) candidates.push(join(process.env.LOCALAPPDATA, 'opencode', 'auth.json'));
  if (process.env.APPDATA) candidates.push(join(process.env.APPDATA, 'opencode', 'auth.json'));
  return [...new Set(candidates)];
}

async function readOpencodeAuthKey(provider, signal) {
  for (const file of authFileCandidates()) {
    signal.throwIfAborted();
    try {
      const parsed = JSON.parse(await readFile(file, { encoding: 'utf8', signal }));
      const entry = parsed?.[provider];
      const key = typeof entry === 'string' ? entry : entry?.key;
      if (typeof key === 'string' && key.trim() !== '') return key.trim();
    } catch {
      // Try the next candidate if this file is absent, unreadable or malformed.
    }
  }
  return undefined;
}

function failureFromResponse(status, body) {
  if (status === 401) {
    const expired = [body?.error?.code, body?.error?.type, body?.code].includes('api_key_expired');
    return expired
      ? { code: 'key_expired', message: 'The OpenCode Go API key has expired.' }
      : { code: 'unauthorized', message: 'The OpenCode Go API key was rejected.' };
  }
  if (status === 403) return { code: 'no_subscription', message: 'This workspace has no active OpenCode Go subscription.' };
  if (status === 404) return { code: 'unavailable', message: 'The OpenCode Go API endpoint is unavailable.' };
  if (status === 429) return { code: 'rate_limited', message: 'OpenCode Go rate-limited the usage request.' };
  return { code: 'http_error', message: `OpenCode Go request failed with HTTP ${status}.` };
}

async function readJson(response) {
  try {
    return await response.json();
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    return undefined;
  }
}

async function readLiveEvents(ctx, sessionId) {
  try {
    const sessions = ctx.get('sessions');
    const live = sessions && typeof sessions.get === 'function' ? sessions.get(sessionId) : undefined;
    if (live && typeof live.snapshotEvents === 'function') {
      const events = live.snapshotEvents();
      if (Array.isArray(events)) return events;
    }
  } catch {
    // Fall through to the persistence reader below.
  }
  const persistence = ctx.get('sessionPersistence');
  if (!persistence || typeof persistence.open !== 'function') return undefined;
  let handle;
  try {
    handle = await persistence.open(sessionId, 'read');
    const result = await handle.read();
    return Array.isArray(result?.events) ? result.events : [];
  } finally {
    try { await handle?.close?.(); } catch { /* close is best effort */ }
  }
}

/** Cordis plugin entry. */
export function apply(ctx, config) {
  const settings = config && typeof config === 'object' ? config : {};
  const clock = typeof settings.now === 'function' ? settings.now : () => Date.now();
  const provider = typeof settings.provider === 'string' && settings.provider.trim() !== '' ? settings.provider.trim() : DEFAULT_PROVIDER;
  const credentialRef = typeof settings.credentialRef === 'string' && settings.credentialRef.trim() !== '' ? settings.credentialRef.trim() : DEFAULT_CREDENTIAL_REF;
  const configuredBase = typeof settings.apiBaseUrl === 'string' && settings.apiBaseUrl.trim() !== '' ? settings.apiBaseUrl.trim() : DEFAULT_API_BASE;
  const apiBase = configuredBase.replace(/\/+$/, '');
  const minIntervalMs = boundedInt(settings.minIntervalMs, DEFAULT_MIN_INTERVAL_MS, 2000, 600000);
  const fixedApiKey = typeof settings.apiKey === 'string' ? settings.apiKey.trim() : '';
  const usageUrl = `${apiBase}/usage`;
  const modelsUrl = `${apiBase}/models`;

  let snapshot = { ok: false, code: 'pending', message: 'Usage has not been fetched yet.', fetchedAtMs: 0, source: 'none' };
  let snapshotKey;
  let refreshError;
  let nextRefreshAt = 0;
  let inflight;

  // ---- USD→CNY daily rate: fetched at Host startup and every 00:01 Beijing time; failures retry with bounded backoff ----
  const fxAutoRefresh = settings.fxAutoRefresh !== false;
  let disposed = false;
  let fxGeneration = 0;
  let fxFailureCount = 0;
  let fxTimer;
  let fxInflight;
  let fx = { ok: false, rate: null, source: null, sourceLabel: null, rateDate: null, publisherUpdatedAt: null, fetchedAtMs: 0, lastAttemptAt: 0, nextRefreshAt: 0, error: null };

  async function refreshFx(force = false) {
    if (fxInflight !== undefined) return fxInflight;
    if (!force && fx.ok && fx.rate !== null && Date.now() < fx.nextRefreshAt) return fx;
    const generation = fxGeneration;
    fxInflight = (async () => {
      const result = await fetchUsdCny(fetch);
      if (disposed || generation !== fxGeneration) return fx;
      const attemptAt = Date.now();
      if (result.ok) {
        fxFailureCount = 0;
        fx = { ok: true, rate: result.rate, source: result.source, sourceLabel: result.sourceLabel, rateDate: result.rateDate, publisherUpdatedAt: result.publisherUpdatedAt, fetchedAtMs: attemptAt, lastAttemptAt: attemptAt, nextRefreshAt: nextBeijingRefresh(attemptAt), error: null };
      } else {
        fxFailureCount += 1;
        // Keep the last successful rate; `ok` means a usable rate exists, `error` flags staleness.
        // A transient outage must not leave CNY blank until the next 00:01 Beijing refresh.
        fx = { ...fx, ok: fx.rate !== null, error: result.code ?? 'fx_unavailable', lastAttemptAt: attemptAt, nextRefreshAt: nextFxRetry(attemptAt, fxFailureCount) };
      }
      return fx;
    })().finally(() => { fxInflight = undefined; });
    return fxInflight;
  }

  function scheduleFxTimer() {
    if (!fxAutoRefresh || disposed) return;
    clearTimeout(fxTimer);
    const target = fx.nextRefreshAt > 0 ? fx.nextRefreshAt : nextBeijingRefresh(Date.now());
    const delay = Math.max(1000, target - Date.now() + 250);
    fxTimer = setTimeout(() => {
      if (disposed) return;
      void refreshFx(true).finally(() => { if (!disposed) scheduleFxTimer(); });
    }, delay);
    if (typeof fxTimer?.unref === 'function') fxTimer.unref();
  }

  function fxView() {
    return {
      ok: fx.ok,
      rate: fx.rate,
      source: fx.source,
      sourceLabel: fx.sourceLabel,
      rateDate: fx.rateDate,
      updatedAtMs: fx.fetchedAtMs,
      lastAttemptAtMs: fx.lastAttemptAt,
      nextRefreshAtMs: fx.nextRefreshAt,
      error: fx.error,
    };
  }

  // ---- All stored DSH sessions: incremental per-session token folding ----
  // Captured inside the injecting scope: Cordis exposes sessionPersistence only there.
  let sessionPersistence;
  const historyCache = new Map();
  let historyInflight;

  function revisionKey(snapshot) {
    const revision = snapshot?.revision;
    let key;
    if (typeof revision === 'string' || typeof revision === 'number') key = String(revision);
    else { try { key = JSON.stringify(revision ?? null); } catch { key = 'unserializable'; } }
    return `${key}|${snapshot?.eventCount ?? ''}|${snapshot?.sizeBytes ?? ''}`;
  }

  async function scanHistory() {
    const persistence = sessionPersistence ?? ctx.get('sessionPersistence') ?? ctx.sessionPersistence;
    if (!persistence || typeof persistence.list !== 'function' || typeof persistence.open !== 'function') {
      return { ok: false, code: 'sessions_unavailable' };
    }
    let snapshots;
    try { snapshots = await persistence.list(); } catch { return { ok: false, code: 'sessions_unavailable' }; }
    const seen = new Set();
    const entries = [];
    let skippedSessions = 0;
    for (const snapshot of Array.isArray(snapshots) ? snapshots : []) {
      const header = snapshot?.header;
      const id = header?.id;
      if (typeof id !== 'string' || id === '') continue;
      seen.add(id);
      const revision = revisionKey(snapshot);
      let cached = historyCache.get(id);
      if (cached === undefined || cached.revision !== revision) {
        let handle;
        try {
          handle = await persistence.open(id, 'read');
          const result = await handle.read();
          const currentHeader = handle.header ?? header;
          const inherited = currentHeader?.isSeeded === true && Number.isSafeInteger(handle.inheritedEventCount) && handle.inheritedEventCount > 0 ? handle.inheritedEventCount : 0;
          const analysis = analyzeConversation(Array.isArray(result?.events) ? result.events : [], { minSeq: inherited });
          cached = { revision, entries: analysis.entries.filter((entry) => entry.provider === provider) };
        } catch {
          skippedSessions += 1;
          cached = cached ?? { revision: null, entries: [] };
        } finally {
          try { await handle?.close?.(); } catch { /* close is best effort */ }
        }
        historyCache.set(id, cached);
      }
      if (cached.entries.length > 0) entries.push(...cached.entries);
    }
    for (const id of [...historyCache.keys()]) if (!seen.has(id)) historyCache.delete(id);
    return { ok: true, entries, sessions: Array.isArray(snapshots) ? snapshots.length : 0, skippedSessions };
  }

  function collectHistory() {
    if (historyInflight === undefined) {
      historyInflight = scanHistory().finally(() => { historyInflight = undefined; });
    }
    return historyInflight;
  }

  // ---- Persistent per-model statistics ledger: deletion baselines, exclusions, notices ----
  const statsStateFile = typeof settings.stateFile === 'string' && settings.stateFile.trim() !== ''
    ? settings.stateFile.trim()
    : join(homedir(), '.dsh', 'opencode-go-credit', 'stats-state.json');
  let statsState;
  let statsStateLoading;
  let statsPersistChain = Promise.resolve();

  // ---- Daily budget ledger: one fixed plan per model+plan+Billing day; survives Host restarts ----
  const dailyStateFile = typeof settings.dailyStateFile === 'string' && settings.dailyStateFile.trim() !== ''
    ? settings.dailyStateFile.trim()
    : join(dirname(statsStateFile), 'daily-quota.json');
  let dailyState;
  let dailyStateLoading;
  let dailyPersistChain = Promise.resolve();

  function emptyStatsState() {
    return { version: 1, exclusions: {}, baselines: {}, offline: {}, knownModels: {}, notices: [] };
  }

  function normalizeBucketValue(value) {
    const n = Number(value);
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  }

  function normalizeStatsState(raw) {
    const state = emptyStatsState();
    if (!raw || typeof raw !== 'object') return state;
    if (raw.exclusions && typeof raw.exclusions === 'object') {
      for (const [key, value] of Object.entries(raw.exclusions)) {
        if (typeof key === 'string' && key.length <= 400 && value === true) state.exclusions[key] = true;
      }
    }
    if (raw.baselines && typeof raw.baselines === 'object') {
      for (const [key, value] of Object.entries(raw.baselines)) {
        if (typeof key !== 'string' || key.length > 400 || !value || typeof value !== 'object') continue;
        state.baselines[key] = {
          attempts: normalizeBucketValue(value.attempts),
          buckets: {
            uncachedInputTokens: normalizeBucketValue(value.buckets?.uncachedInputTokens),
            cacheReadTokens: normalizeBucketValue(value.buckets?.cacheReadTokens),
            cacheWriteTokens: normalizeBucketValue(value.buckets?.cacheWriteTokens),
            outputTokens: normalizeBucketValue(value.buckets?.outputTokens),
          },
        };
      }
    }
    // Last successful paid-model meter snapshots, so a model that leaves the roll-up keeps its historical pricing.
    if (raw.knownModels && typeof raw.knownModels === 'object') {
      for (const [key, value] of Object.entries(raw.knownModels)) {
        if (typeof key !== 'string' || key.length > 400 || !value || typeof value !== 'object' || typeof value.id !== 'string') continue;
        try { state.knownModels[key] = JSON.parse(JSON.stringify(value)); } catch { /* skip malformed entry */ }
      }
    }
    // Models absent from the live catalogue stay in statistics; this map only marks them offline.
    if (raw.offline && typeof raw.offline === 'object') {
      for (const [key, value] of Object.entries(raw.offline)) {
        if (typeof key !== 'string' || key.length > 400 || !value || typeof value !== 'object') continue;
        if (!value.model || typeof value.model !== 'object' || typeof value.model.id !== 'string') continue;
        try {
          state.offline[key] = {
            model: JSON.parse(JSON.stringify(value.model)),
            detectedAt: Number.isFinite(value.detectedAt) ? value.detectedAt : 0,
          };
        } catch { /* skip malformed entry */ }
      }
    }
    if (Array.isArray(raw.notices)) {
      for (const notice of raw.notices) {
        if (!notice || typeof notice !== 'object' || typeof notice.id !== 'string') continue;
        if (notice.type !== 'offline' && notice.type !== 'deleted') continue;
        state.notices.push({
          id: notice.id,
          type: notice.type,
          models: Array.isArray(notice.models) ? notice.models.filter((item) => typeof item === 'string').slice(0, 200) : [],
          labels: Array.isArray(notice.labels) ? notice.labels.filter((item) => typeof item === 'string').slice(0, 200) : [],
          at: Number.isFinite(notice.at) ? notice.at : 0,
        });
      }
    }
    return state;
  }

  async function loadStatsState() {
    if (statsState !== undefined) return statsState;
    if (statsStateLoading === undefined) {
      statsStateLoading = (async () => {
        try {
          return normalizeStatsState(JSON.parse(await readFile(statsStateFile, 'utf8')));
        } catch {
          return emptyStatsState();
        }
      })();
    }
    statsState = await statsStateLoading;
    return statsState;
  }

  async function writeStatsState() {
    const payload = JSON.stringify(statsState ?? emptyStatsState(), null, 2);
    const temporary = `${statsStateFile}.${process.pid}.${randomUUID()}.tmp`;
    await mkdir(dirname(statsStateFile), { recursive: true });
    try {
      await writeFile(temporary, payload, { encoding: 'utf8' });
      try {
        await rename(temporary, statsStateFile);
      } catch {
        await rm(statsStateFile, { force: true });
        await rename(temporary, statsStateFile);
      }
    } catch (error) {
      try { await rm(temporary, { force: true }); } catch { /* best effort */ }
      throw error;
    }
  }

  /** Serialize writes; each queued write snapshots the latest in-memory state. */
  function saveStatsState() {
    const run = () => writeStatsState();
    statsPersistChain = statsPersistChain.then(run, run);
    return statsPersistChain;
  }

  async function loadDailyState() {
    if (dailyState !== undefined) return dailyState;
    if (dailyStateLoading === undefined) {
      dailyStateLoading = (async () => {
        try { return normalizeDailyState(JSON.parse(await readFile(dailyStateFile, 'utf8'))); }
        catch { return normalizeDailyState(null); }
      })();
    }
    dailyState = await dailyStateLoading;
    return dailyState;
  }

  async function writeDailyState() {
    const payload = JSON.stringify(dailyState ?? normalizeDailyState(null), null, 2);
    const temporary = `${dailyStateFile}.${process.pid}.${randomUUID()}.tmp`;
    await mkdir(dirname(dailyStateFile), { recursive: true });
    try {
      await writeFile(temporary, payload, { encoding: 'utf8' });
      try { await rename(temporary, dailyStateFile); }
      catch { await rm(dailyStateFile, { force: true }); await rename(temporary, dailyStateFile); }
    } catch (error) {
      try { await rm(temporary, { force: true }); } catch { /* best effort */ }
      throw error;
    }
  }

  function saveDailyState() {
    const run = () => writeDailyState();
    dailyPersistChain = dailyPersistChain.then(run, run);
    return dailyPersistChain;
  }

  /** Fold the latest monthly reading into today's advisory budget. Disk failure never breaks usage polling. */
  async function updateDailyQuota(input) {
    const state = await loadDailyState();
    const key = dailyStateKey(input.plan, input.modelId);
    const previous = state.entries[key];
    const result = computeDailyQuota(input, previous);
    if (result.entry !== null && (result.changed || !sameStoredEntry(previous, result.entry))) {
      state.entries[key] = result.entry;
      try { await saveDailyState(); } catch { /* keep the in-memory daily budget */ }
    }
    return result.view;
  }

  function baselineFromRaw(raw) {
    return {
      attempts: raw.attempts,
      buckets: {
        uncachedInputTokens: raw.buckets.uncachedInputTokens,
        cacheReadTokens: raw.buckets.cacheReadTokens,
        cacheWriteTokens: raw.buckets.cacheWriteTokens,
        outputTokens: raw.buckets.outputTokens,
      },
    };
  }

  function rawModelMap(entries) {
    return new Map(summarizeRawModels(entries, { provider }).map((group) => [group.key, group]));
  }

  /**
   * Keep baselines bounded by current raw totals. If old DSH sessions were purged
   * below a deletion baseline, lower the baseline so later new usage is not lost.
   */
  function clampBaselines(rawByKey, state) {
    let changed = false;
    for (const [key, baseline] of Object.entries(state.baselines)) {
      const raw = rawByKey.get(key);
      if (raw === undefined) { delete state.baselines[key]; changed = true; continue; }
      const oldBuckets = baseline.buckets ?? {};
      const next = {
        attempts: Math.min(baseline.attempts ?? 0, raw.attempts),
        buckets: {
          uncachedInputTokens: Math.min(oldBuckets.uncachedInputTokens ?? 0, raw.buckets.uncachedInputTokens),
          cacheReadTokens: Math.min(oldBuckets.cacheReadTokens ?? 0, raw.buckets.cacheReadTokens),
          cacheWriteTokens: Math.min(oldBuckets.cacheWriteTokens ?? 0, raw.buckets.cacheWriteTokens),
          outputTokens: Math.min(oldBuckets.outputTokens ?? 0, raw.buckets.outputTokens),
        },
      };
      const differs = next.attempts !== baseline.attempts
        || Object.keys(next.buckets).some((bucket) => next.buckets[bucket] !== oldBuckets[bucket]);
      if (differs) { state.baselines[key] = next; changed = true; }
    }
    return changed;
  }

  /**
   * Reconcile token statistics with the live Go catalogue WITHOUT deleting history.
   * - Live paid models refresh `knownModels` with their latest name/tariffs.
   * - A used model that disappears from the live catalogue is marked `offline`
   *   (using its last known snapshot) and triggers one "offline/updated" notice.
   * - Its token totals stay included by default; only the user can exclude/delete.
   * - If a model returns to the catalogue, its offline mark is cleared silently.
   */
  async function reconcileCatalogModels(models, entries) {
    const state = await loadStatsState();
    const rawByKey = rawModelMap(entries);
    let changed = clampBaselines(rawByKey, state);
    const livePaid = new Map();
    const liveIds = new Set();
    for (const model of Array.isArray(models) ? models : []) {
      if (!model || typeof model.id !== 'string') continue;
      liveIds.add(model.id);
      if (model.free === true) continue;
      const key = modelKey(provider, model.id);
      livePaid.set(key, model);
      const serialized = JSON.stringify(model);
      if (JSON.stringify(state.knownModels[key]) !== serialized) {
        state.knownModels[key] = JSON.parse(serialized);
        changed = true;
      }
    }
    // A returned model is online again; retained statistics need no special handling.
    for (const key of Object.keys(state.offline)) {
      if (liveIds.has(key.slice(provider.length + 1))) { delete state.offline[key]; changed = true; }
    }
    const newlyOffline = [];
    const labels = [];
    for (const raw of rawByKey.values()) {
      // Currently listed free models are not part of paid statistics and must never be marked offline.
      if (liveIds.has(raw.model) || livePaid.has(raw.key) || state.offline[raw.key]) continue;
      const effective = subtractBaseline(raw, state.baselines[raw.key]);
      if (!(effective.totalTokens > 0)) continue;
      const lastKnown = state.knownModels[raw.key];
      const fallbackModel = { id: raw.model, name: raw.model, type: 'chat', free: false };
      state.offline[raw.key] = {
        model: lastKnown ? JSON.parse(JSON.stringify(lastKnown)) : fallbackModel,
        detectedAt: Date.now(),
      };
      newlyOffline.push(raw.key);
      labels.push(lastKnown?.name ?? raw.model);
      changed = true;
    }
    if (newlyOffline.length > 0) {
      state.notices.push({ id: randomUUID(), type: 'offline', models: newlyOffline, labels, at: Date.now() });
      changed = true;
    }
    if (changed) await saveStatsState();
    return { state, newlyOffline, labels };
  }

  async function deleteModelStats(key) {
    const state = await loadStatsState();
    const scan = await collectHistory();
    if (!scan.ok) return { ok: false, code: scan.code ?? 'sessions_unavailable' };
    const rawByKey = rawModelMap(scan.entries);
    clampBaselines(rawByKey, state);
    const raw = rawByKey.get(key);
    if (raw === undefined) { await saveStatsState(); return { ok: false, code: 'model_not_found' }; }
    state.baselines[key] = baselineFromRaw(raw);
    if (state.exclusions[key]) delete state.exclusions[key];
    const model = snapshot.ok ? snapshot.models.find((entry) => entry.id === raw.model) : undefined;
    state.notices.push({ id: randomUUID(), type: 'deleted', models: [key], labels: [model?.name ?? state.offline[key]?.model?.name ?? raw.model], at: Date.now() });
    await saveStatsState();
    return { ok: true };
  }

  async function setModelExcluded(key, excluded) {
    const state = await loadStatsState();
    if (excluded) state.exclusions[key] = true;
    else delete state.exclusions[key];
    await saveStatsState();
    return { ok: true };
  }

  async function acknowledgeNotice(id) {
    const state = await loadStatsState();
    const index = state.notices.findIndex((notice) => notice.id === id);
    if (index >= 0) { state.notices.splice(index, 1); await saveStatsState(); }
    return { ok: true, removed: index >= 0 };
  }

  function noticesView() {
    return (statsState?.notices ?? []).map((notice) => ({ ...notice, models: [...notice.models], labels: [...notice.labels] }));
  }

  async function readJsonBody(req) {
    if (req?.body !== undefined) {
      if (typeof req.body === 'string') { try { return JSON.parse(req.body); } catch { return undefined; } }
      if (req.body && typeof req.body === 'object') return req.body;
      return undefined;
    }
    let text = '';
    try {
      for await (const chunk of req) {
        text += typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString('utf8');
        if (text.length > 32768) return undefined;
      }
      return text.trim() === '' ? {} : JSON.parse(text);
    } catch {
      return undefined;
    }
  }


  ctx.effect(() => () => { disposed = true; fxGeneration += 1; clearTimeout(fxTimer); });
  if (fxAutoRefresh) {
    // Fetch immediately on plugin/Host startup; retry at each next 00:01 Beijing turn.
    void refreshFx(true).finally(() => { if (!disposed) scheduleFxTimer(); });
  }

  async function resolveApiKey(signal) {
    if (fixedApiKey !== '') return { key: fixedApiKey, source: 'config' };
    const credentials = ctx.get('credentials');
    if (credentials && typeof credentials.resolve === 'function') {
      try {
        const resolved = await credentials.resolve(credentialRef);
        const value = typeof resolved === 'string' ? resolved : resolved?.value;
        if (typeof value === 'string' && value.trim() !== '') return { key: value.trim(), source: 'credential' };
      } catch {
        // Fall through to OpenCode's own auth store.
      }
    }
    const stored = await readOpencodeAuthKey(provider, signal);
    return stored === undefined ? undefined : { key: stored, source: 'opencode-auth' };
  }

  async function fetchSnapshot(resolved, signal) {
    if (resolved === undefined) {
      return { ok: false, code: 'not_configured', message: `No OpenCode Go API key found. Add ${credentialRef} to Harness credentials, or connect OpenCode Go in OpenCode.` };
    }
    const headers = {
      authorization: `Bearer ${resolved.key}`,
      accept: 'application/json',
      'user-agent': 'dsh-opencode-go-credit/0.2',
    };
    const [usageResponse, modelsResponse] = await Promise.all([
      fetch(usageUrl, { headers, redirect: 'error', signal }),
      fetch(modelsUrl, { headers, redirect: 'error', signal }),
    ]);
    if (!usageResponse.ok) {
      const body = usageResponse.status === 401 ? await readJson(usageResponse) : undefined;
      void modelsResponse.body?.cancel().catch(() => {});
      return { ok: false, ...failureFromResponse(usageResponse.status, body) };
    }
    if (!modelsResponse.ok) {
      void usageResponse.body?.cancel().catch(() => {});
      return { ok: false, ...failureFromResponse(modelsResponse.status, undefined) };
    }
    const usage = normalizeUsage(await readJson(usageResponse));
    if (!usage.ok) return usage;
    const models = normalizeCatalog(await readJson(modelsResponse));
    if (models.length === 0 || !models.some((model) => model.cost !== null || model.monthlyUsage !== null)) {
      return { ok: false, code: 'unexpected_payload', message: 'The OpenCode Go catalogue has no usable pricing metadata.' };
    }
    return {
      ...usage,
      provider,
      models: models.map((model) => ({ ...model, rates: pricingSummary(model) })),
      fetchedAtMs: Date.now(),
      source: resolved.source,
    };
  }

  async function fetchUsage() {
    const controller = new AbortController();
    const { signal } = controller;
    let timer;
    const deadline = new Promise((_, reject) => {
      timer = setTimeout(() => { controller.abort(); reject(signal.reason); }, REQUEST_TIMEOUT_MS);
    });
    let resolved;
    let result;
    try {
      result = await Promise.race([
        resolveApiKey(signal).then((value) => { signal.throwIfAborted(); resolved = value; return fetchSnapshot(value, signal); }),
        deadline,
      ]);
    } catch {
      result = signal.aborted
        ? { ok: false, code: 'timeout', message: 'The OpenCode Go request timed out.' }
        : { ok: false, code: 'network_error', message: 'Could not reach the OpenCode Go API.' };
    } finally {
      clearTimeout(timer);
    }
    if (!result || typeof result !== 'object') result = { ok: false, code: 'network_error', message: 'Could not read the OpenCode Go response.' };
    if (!result.ok && snapshot.ok && !ACCESS_ERRORS.has(result.code) && (!resolved || resolved.key === snapshotKey)) {
      refreshError = result.code;
      return;
    }
    snapshot = { ...result, provider, fetchedAtMs: Date.now(), source: resolved?.source ?? 'none' };
    snapshotKey = result.ok ? resolved.key : undefined;
    refreshError = undefined;
  }

  function ensureFresh(force) {
    if (!force && performance.now() < nextRefreshAt) return undefined;
    if (inflight === undefined) {
      inflight = fetchUsage().finally(() => {
        nextRefreshAt = performance.now() + minIntervalMs;
        inflight = undefined;
      });
    }
    return inflight;
  }

  async function buildPayload(url) {
    const clockValue = Number(clock());
    const nowMs = Number.isFinite(clockValue) ? clockValue : Date.now();
    const snapshotNow = snapshot;
    const models = snapshotNow.ok ? snapshotNow.models : [];
    const plan = normalizePlan(url.searchParams.get('plan') ?? 'go');
    const modelId = url.searchParams.get('model');
    const rawSession = url.searchParams.get('sessionId');
    const sessionId = typeof rawSession === 'string' && rawSession.length > 0 && rawSession.length <= 256 ? rawSession : undefined;
    let equivalent = null;
    let selectedModel;
    if (snapshotNow.ok && typeof modelId === 'string' && modelId.length > 0 && modelId.length <= 256) {
      selectedModel = models.find((entry) => entry.id === modelId);
      if (selectedModel !== undefined) equivalent = computeEquivalent(selectedModel, plan, snapshotNow.windows);
    }
    // Advisory daily budget: split this model's remaining monthly credit across whole Beijing days left.
    let dailyQuota = null;
    if (snapshotNow.ok && equivalent && equivalent.free !== true && equivalent.unavailable !== true && equivalent.remaining) {
      dailyQuota = await updateDailyQuota({
        nowMs, plan, modelId: selectedModel.id,
        monthlyLimitUsd: equivalent.monthlyLimit, monthlyRemainingUsd: equivalent.remaining.monthly,
        monthlyResetsAtMs: Date.parse(snapshotNow.windows?.monthly?.resetsAt ?? ''),
      });
    }
    let conversation = null;
    if (sessionId !== undefined) {
      try {
        const events = await readLiveEvents(ctx, sessionId);
        conversation = events === undefined
          ? { ok: false, code: 'session_unavailable' }
          : buildConversationSummary(events, models, { provider });
      } catch {
        conversation = { ok: false, code: 'session_read_failed' };
      }
    }
    const rawContextTokens = url.searchParams.get('contextTokens');
    const parsedContextTokens = rawContextTokens === null || rawContextTokens === '' ? undefined : Number(rawContextTokens);
    const contextTokens = Number.isFinite(parsedContextTokens) && parsedContextTokens >= 0 && parsedContextTokens <= 1e9 ? Math.round(parsedContextTokens) : undefined;
    let globalUsage = null;
    let tokenAvailability = null;
    await loadStatsState();
    if (snapshotNow.ok) {
      try {
        const scan = await collectHistory();
        if (scan.ok) {
          // Only reconcile against a trustworthy non-empty live catalogue.
          if (models.length > 0) {
            try { await reconcileCatalogModels(models, scan.entries); } catch { /* stats still usable in memory */ }
          }
          const state = await loadStatsState();
          globalUsage = summarizeGlobalUsage(scan.entries, models, {
            provider, sessions: scan.sessions, skippedSessions: scan.skippedSessions,
            baselines: state.baselines, exclusions: state.exclusions, offlineModels: state.offline,
          });
          if (url.searchParams.get('detail') !== '0') tokenAvailability = computeTokenAvailability(equivalent, selectedModel, globalUsage, { time: nowMs, contextTokens });
        } else {
          globalUsage = { ok: false, code: scan.code };
        }
      } catch {
        globalUsage = { ok: false, code: 'sessions_read_failed' };
      }
    }
    if (dailyQuota?.available === true && tokenAvailability?.available === true) {
      dailyQuota = attachDailyTokens(dailyQuota, tokenAvailability.avgPricePerMillionUsd);
    }
    return {
      now: nowMs,
      snapshot: snapshotNow,
      refreshError: refreshError ?? null,
      fx: fxView(),
      equivalent,
      dailyQuota,
      conversation,
      globalUsage,
      tokenAvailability,
      notices: noticesView(),
    };
  }

  function send(res, method, status, payload) {
    res.statusCode = status;
    res.setHeader('content-type', 'application/json; charset=utf-8');
    res.setHeader('cache-control', 'no-store');
    res.end(method === 'HEAD' ? undefined : JSON.stringify(payload));
  }

  async function handleRoute(req, res) {
    const method = req.method ?? 'GET';
    if (method !== 'GET' && method !== 'HEAD' && method !== 'POST') {
      res.statusCode = 405;
      res.setHeader('allow', 'GET, HEAD, POST');
      res.end();
      return;
    }
    const url = new URL(req.url ?? '/', 'http://localhost');
    if (method === 'POST') {
      const body = await readJsonBody(req);
      if (!body || typeof body !== 'object' || Array.isArray(body) || typeof body.action !== 'string') {
        send(res, method, 400, { ok: false, code: 'invalid_request' });
        return;
      }
      const action = body.action;
      let result = { ok: true };
      if (action === 'setExcluded') {
        if (typeof body.key !== 'string' || body.key.length === 0 || body.key.length > 400 || typeof body.excluded !== 'boolean') {
          result = { ok: false, code: 'invalid_request' };
        } else {
          result = await setModelExcluded(body.key, body.excluded);
        }
      } else if (action === 'deleteModel') {
        if (typeof body.key !== 'string' || body.key.length === 0 || body.key.length > 400) result = { ok: false, code: 'invalid_request' };
        else result = await deleteModelStats(body.key);
      } else if (action === 'ackNotice') {
        if (typeof body.id !== 'string' || body.id.length === 0 || body.id.length > 200) result = { ok: false, code: 'invalid_request' };
        else result = await acknowledgeNotice(body.id);
      } else {
        result = { ok: false, code: 'unknown_action' };
      }
      if (res.destroyed) return;
      if (!result.ok) {
        const status = result.code === 'invalid_request' || result.code === 'model_not_found' ? 400 : 503;
        send(res, method, status, result);
        return;
      }
      send(res, method, 200, await buildPayload(url));
      return;
    }
    if (method === 'GET') {
      const force = url.searchParams.get('refresh') === '1';
      const pending = ensureFresh(force);
      if (pending) await pending;
      if (url.searchParams.get('fxRefresh') === '1') {
        await refreshFx(true);
        scheduleFxTimer();
      } else if (fxAutoRefresh && fxInflight !== undefined) {
        await fxInflight;
      } else if (fxAutoRefresh && Date.now() >= fx.nextRefreshAt) {
        await refreshFx(true);
        scheduleFxTimer();
      }
    }
    if (res.destroyed) return;
    if (method === 'HEAD') {
      send(res, method, 200, {});
      return;
    }
    send(res, method, 200, await buildPayload(url));
  }

  function registerRoute(hostCtx) {
    sessionPersistence = hostCtx.get('sessionPersistence') ?? hostCtx.sessionPersistence;
    const server = hostCtx.get('webServer');
    if (typeof server?.register !== 'function') {
      hostCtx.logger?.warn?.('[opencode-go-credit] webServer is unavailable in this profile.');
      return;
    }
    hostCtx.effect(() => server.register({
      kind: 'exact',
      path: ROUTE_PATH,
      handler: async (req, res) => {
        try {
          await handleRoute(req, res);
        } catch {
          if (res.destroyed || res.writableEnded) return;
          if (res.headersSent) { res.end(); return; }
          send(res, req.method, 500, {
            now: Date.now(),
            snapshot: { ok: false, code: 'internal_error', message: 'The host could not serve the OpenCode Go credit reading.', fetchedAtMs: Date.now(), source: 'host' },
            refreshError: null,
            fx: fxView(),
            equivalent: null,
            dailyQuota: null,
            conversation: null,
            globalUsage: { ok: false, code: 'internal_error' },
            tokenAvailability: null,
            notices: noticesView(),
          });
        }
      },
    }));
  }

  if (typeof ctx.inject === 'function') ctx.inject(['webServer', 'sessionPersistence'], registerRoute);
  else registerRoute(ctx);
}

export { normalizeUsage, normalizeCatalog, computeEquivalent, buildConversationSummary, summarizeGlobalUsage, computeTokenAvailability };
export { computeDailyQuota, attachDailyTokens, remainingBudgetDays, beijingDayStart, beijingDayKey } from './lib/daily.js';
