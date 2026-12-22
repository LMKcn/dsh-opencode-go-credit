/**
 * Rebuild provider-reported token usage from durable DSH session events.
 * Mirrors @deepseek-ai/dsh-token-meter's replacement rules per (turn, step),
 * while retaining the route and request time of each billable attempt so the
 * OpenCode Go catalogue can price it (peak multipliers / context overrides).
 */
import { priceUsage } from './pricing.js';

function isCount(value) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function zeroTotals() {
  return { uncachedInputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 };
}

function addTotals(target, buckets) {
  target.uncachedInputTokens += buckets.uncachedInputTokens;
  target.outputTokens += buckets.outputTokens;
  target.cacheReadTokens += buckets.cacheReadTokens;
  target.cacheWriteTokens += buckets.cacheWriteTokens;
  return target;
}

/** The last raw `usage` chunk of a compact embedded Assistant stream. */
function streamUsage(stream) {
  if (!Array.isArray(stream)) return undefined;
  for (let index = stream.length - 1; index >= 0; index -= 1) {
    const record = stream[index];
    if (record?.type === 'chunk' && record.chunk?.type === 'usage' && record.chunk.usage && typeof record.chunk.usage === 'object') {
      return record.chunk.usage;
    }
  }
  return undefined;
}

function sampleOf(event) {
  const data = event?.data;
  if (!data || typeof data !== 'object') return undefined;
  if (event.type === 'assistant/message') {
    if (data.usage && typeof data.usage === 'object') return data.usage;
    return streamUsage(data.stream);
  }
  if (event.type === 'assistant/attempt') return streamUsage(data.stream);
  return undefined;
}

function bucketsOf(sample) {
  if (!sample || typeof sample !== 'object') return undefined;
  if (!isCount(sample.inputTokens) || !isCount(sample.outputTokens)) return undefined;
  const cacheReadTokens = sample.cacheReadTokens ?? 0;
  const cacheWriteTokens = sample.cacheWriteTokens ?? 0;
  if (!isCount(cacheReadTokens) || !isCount(cacheWriteTokens)) return undefined;
  // Zero-token settle/attempt records (e.g. a failed request retried before any
  // output) are not billable calls: no cost, no price-catalogue miss, no row.
  if (sample.inputTokens + sample.outputTokens + cacheReadTokens + cacheWriteTokens === 0) return undefined;
  return {
    uncachedInputTokens: sample.inputTokens,
    outputTokens: sample.outputTokens,
    cacheReadTokens,
    cacheWriteTokens,
  };
}

function sameBuckets(left, right) {
  return left.uncachedInputTokens === right.uncachedInputTokens
    && left.outputTokens === right.outputTokens
    && left.cacheReadTokens === right.cacheReadTokens
    && left.cacheWriteTokens === right.cacheWriteTokens;
}

function routeFrom(value) {
  if (!value || typeof value !== 'object') return undefined;
  const provider = value.provider ?? value.config?.provider;
  const model = value.model ?? value.config?.model;
  return typeof provider === 'string' && provider !== '' && typeof model === 'string' && model !== ''
    ? { provider, model }
    : undefined;
}

/**
 * Fold one session's durable events into per-attempt billable entries.
 * @param events `SessionEvent[]` (a leading session header record is ignored).
 * @param options `{ minSeq?: number }` omits fork-inherited events below `minSeq`
 *   so cross-session totals count each copied API attempt exactly once.
 */
export function analyzeConversation(events, options = {}) {
  const minSeq = Number.isSafeInteger(options.minSeq) && options.minSeq > 0 ? options.minSeq : 0;
  const entries = [];
  let last = null;
  let currentStepKey;
  let latestHeader;
  const stepStarts = new Map();
  const requestMeta = new Map();

  for (const event of Array.isArray(events) ? events : []) {
    if (!event || typeof event !== 'object' || typeof event.type !== 'string') continue;
    if (minSeq > 0 && Number.isInteger(event.seq) && event.seq < minSeq) continue;
    if (event.type === 'step/start') {
      const turn = event.data?.turn;
      const step = event.data?.step;
      if (Number.isInteger(turn) && Number.isInteger(step)) {
        const key = `${turn}:${step}`;
        currentStepKey = key;
        stepStarts.set(key, Number.isFinite(event.time) ? event.time : Date.now());
      }
      continue;
    }
    if (event.type === 'request/header') {
      const route = routeFrom(event.data?.header ?? event.data);
      if (route) latestHeader = { ...route, time: Number.isFinite(event.time) ? event.time : Date.now() };
      if (currentStepKey !== undefined) {
        requestMeta.set(currentStepKey, {
          time: Number.isFinite(event.time) ? event.time : latestHeader?.time,
          route: route ?? latestHeader,
        });
      }
      continue;
    }
    if (event.type === 'llm/retry-started') {
      if (last !== null && last.turn === event.data?.turn && last.step === event.data?.step) last = null;
      continue;
    }
    if (event.type !== 'assistant/message' && event.type !== 'assistant/attempt') continue;
    const sample = sampleOf(event);
    const buckets = bucketsOf(sample);
    if (buckets === undefined) continue;
    const turn = event.data?.turn;
    const step = event.data?.step;
    if (!Number.isInteger(turn) || !Number.isInteger(step)) continue;
    const key = `${turn}:${step}`;
    const startedAt = stepStarts.get(key);
    const fallbackHeader = latestHeader && (startedAt === undefined || latestHeader.time >= startedAt) ? latestHeader : undefined;
    const meta = requestMeta.get(key);
    const messageRoute = event.type === 'assistant/message' ? routeFrom(event.data?.message?.source) : undefined;
    const route = messageRoute ?? meta?.route ?? fallbackHeader;
    const time = meta?.time ?? fallbackHeader?.time ?? startedAt ?? (Number.isFinite(event.time) ? event.time : Date.now());
    if (last !== null && last.turn === turn && last.step === step) {
      if (sameBuckets(last.entry.buckets, buckets)) {
        if (route) { last.entry.provider = route.provider; last.entry.model = route.model; }
        continue;
      }
      last.entry.buckets = buckets;
      if (route) { last.entry.provider = route.provider; last.entry.model = route.model; }
      continue;
    }
    const entry = {
      turn, step, time,
      provider: route?.provider ?? null,
      model: route?.model ?? null,
      buckets: { ...buckets },
    };
    entries.push(entry);
    last = { turn, step, entry };
  }

  const totals = zeroTotals();
  for (const entry of entries) addTotals(totals, entry.buckets);
  return { entries, attempts: entries.length, totals };
}

/**
 * Price each billable attempt and aggregate by conversation and by route/model.
 * Only attempts served through `provider` (default opencode-go) can be matched
 * against the Go catalogue; other routes remain visible but unpriced.
 */
export function summarizeConversation(analysis, models, options = {}) {
  const provider = typeof options.provider === 'string' && options.provider !== '' ? options.provider : 'opencode-go';
  const byId = new Map();
  for (const model of Array.isArray(models) ? models : []) {
    if (model && typeof model.id === 'string' && !byId.has(model.id)) byId.set(model.id, model);
  }
  const totals = zeroTotals();
  const groups = new Map();
  const cost = {
    usd: 0, pricedAttempts: 0, unpricedAttempts: 0, approximateCacheWrite: false, multipliersApplied: 0, overridesApplied: 0,
    assumptions: { cacheReadAtInputRate: 0, cacheWriteAtInputRate: 0 },
  };
  const entries = Array.isArray(analysis?.entries) ? analysis.entries : [];
  for (const entry of entries) {
    addTotals(totals, entry.buckets);
    const routeKey = `${entry.provider ?? 'unknown'}\u0000${entry.model ?? 'unknown'}`;
    let group = groups.get(routeKey);
    if (group === undefined) {
      group = {
        provider: entry.provider ?? 'unknown',
        model: entry.model ?? 'unknown',
        name: entry.model ?? 'unknown',
        attempts: 0,
        totals: zeroTotals(),
        usd: 0,
        pricedAttempts: 0,
        unpricedAttempts: 0,
        approximateCacheWrite: false,
        multipliersApplied: 0,
        overridesApplied: 0,
        assumptions: { cacheReadAtInputRate: 0, cacheWriteAtInputRate: 0 },
      };
      groups.set(routeKey, group);
    }
    group.attempts += 1;
    addTotals(group.totals, entry.buckets);
    const catalogModel = entry.provider === provider && typeof entry.model === 'string' ? byId.get(entry.model) : undefined;
    if (catalogModel === undefined) {
      group.unpricedAttempts += 1;
      cost.unpricedAttempts += 1;
      continue;
    }
    group.name = catalogModel.name;
    const priced = priceUsage(catalogModel, entry.buckets, { time: entry.time });
    if (!priced.priced) {
      group.unpricedAttempts += 1;
      cost.unpricedAttempts += 1;
      continue;
    }
    group.pricedAttempts += 1;
    group.usd += priced.usd;
    if (priced.approximateCacheWrite) group.approximateCacheWrite = true;
    if (priced.assumptions.includes('cache_read_at_input_rate')) {
      group.assumptions.cacheReadAtInputRate += 1;
      cost.assumptions.cacheReadAtInputRate += 1;
    }
    if (priced.assumptions.includes('cache_write_at_input_rate')) {
      group.assumptions.cacheWriteAtInputRate += 1;
      cost.assumptions.cacheWriteAtInputRate += 1;
    }
    if (priced.multipliersApplied) {
      group.multipliersApplied += 1;
      cost.multipliersApplied += 1;
    }
    if (priced.overrideApplied) {
      group.overridesApplied += 1;
      cost.overridesApplied += 1;
    }
    cost.usd += priced.usd;
    cost.pricedAttempts += 1;
    if (priced.approximateCacheWrite) cost.approximateCacheWrite = true;
  }
  const promptTokens = totals.uncachedInputTokens + totals.cacheReadTokens + totals.cacheWriteTokens;
  return {
    ok: true,
    attempts: entries.length,
    totals,
    cacheHitRate: promptTokens > 0 ? totals.cacheReadTokens / promptTokens : null,
    cost,
    byModel: [...groups.values()],
  };
}

/** Convenience: fold raw events and price them in one call. */
export function buildConversationSummary(events, models, options = {}) {
  return summarizeConversation(analyzeConversation(events), models, options);
}
