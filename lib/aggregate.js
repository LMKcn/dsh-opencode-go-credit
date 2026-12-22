/**
 * Cross-session token statistics for paid OpenCode Go models, and conversion of
 * the selected model's remaining equivalent credit into estimated usable tokens.
 * Pure functions only: the Host supplies folded entries from durable sessions plus
 * persistent per-model deletion baselines and global-total exclusion flags.
 */
import { weightedAverageTokenPrice } from './pricing.js';

const WINDOWS = Object.freeze(['rolling', 'weekly', 'monthly']);

function emptyBuckets() {
  return { uncachedInputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, outputTokens: 0 };
}

function addBuckets(target, source) {
  target.uncachedInputTokens += source?.uncachedInputTokens ?? 0;
  target.cacheReadTokens += source?.cacheReadTokens ?? 0;
  target.cacheWriteTokens += source?.cacheWriteTokens ?? 0;
  target.outputTokens += source?.outputTokens ?? 0;
  return target;
}

/** Total = cached input + uncached input + cache writes + output. */
export function countTokens(buckets) {
  return (buckets?.uncachedInputTokens ?? 0) + (buckets?.cacheReadTokens ?? 0) + (buckets?.cacheWriteTokens ?? 0) + (buckets?.outputTokens ?? 0);
}

function sharesOf(buckets, total) {
  if (!(total > 0)) return { cacheInput: null, nonCacheInput: null, output: null };
  return {
    cacheInput: buckets.cacheReadTokens / total,
    nonCacheInput: (buckets.uncachedInputTokens + buckets.cacheWriteTokens) / total,
    output: buckets.outputTokens / total,
  };
}

/** Stable provider+model key used by the Host's persistent exclusions/baselines. */
export function modelKey(provider, model) {
  return provider + '/' + model;
}

/**
 * Raw totals for every model actually reported under `provider`, including free
 * or retired models. The Host uses this to snapshot deletion baselines and to
 * detect models that disappeared from the live paid catalogue.
 */
export function summarizeRawModels(entries, options = {}) {
  const provider = typeof options.provider === 'string' && options.provider !== '' ? options.provider : 'opencode-go';
  const groups = new Map();
  for (const entry of Array.isArray(entries) ? entries : []) {
    if (!entry || entry.provider !== provider || typeof entry.model !== 'string') continue;
    const key = modelKey(provider, entry.model);
    let group = groups.get(key);
    if (group === undefined) {
      group = { key, provider, model: entry.model, attempts: 0, buckets: emptyBuckets() };
      groups.set(key, group);
    }
    group.attempts += 1;
    addBuckets(group.buckets, entry.buckets);
  }
  return [...groups.values()].map((group) => ({ ...group, buckets: { ...group.buckets }, totalTokens: countTokens(group.buckets) }));
}

export function subtractBaseline(raw, baseline) {
  const baseBuckets = baseline?.buckets ?? {};
  const buckets = {
    uncachedInputTokens: Math.max(0, raw.buckets.uncachedInputTokens - (baseBuckets.uncachedInputTokens ?? 0)),
    cacheReadTokens: Math.max(0, raw.buckets.cacheReadTokens - (baseBuckets.cacheReadTokens ?? 0)),
    cacheWriteTokens: Math.max(0, raw.buckets.cacheWriteTokens - (baseBuckets.cacheWriteTokens ?? 0)),
    outputTokens: Math.max(0, raw.buckets.outputTokens - (baseBuckets.outputTokens ?? 0)),
  };
  return { attempts: Math.max(0, raw.attempts - (baseline?.attempts ?? 0)), buckets, totalTokens: countTokens(buckets) };
}

function describeGroup(group, model, provider, excluded, offline = false) {
  const totalTokens = countTokens(group.buckets);
  const price = weightedAverageTokenPrice(model, group.buckets);
  return {
    key: modelKey(provider, group.model),
    offline: offline === true,
    provider,
    model: group.model,
    name: model.name ?? group.model,
    attempts: group.attempts,
    totalTokens,
    buckets: group.buckets,
    shares: sharesOf(group.buckets, totalTokens),
    excluded: excluded === true,
    included: excluded !== true,
    priced: price.priced,
    avgPricePerTokenUsd: price.usdPerToken,
    avgPricePerMillionUsd: price.usdPerMillion,
    approximateCacheWrite: price.approximateCacheWrite === true,
    pricingAssumptions: price.assumptions ?? [],
  };
}

/**
 * Aggregate billable attempts by provider+model, keeping paid models of the
 * configured OpenCode Go provider. Live models use the current catalogue; models
 * that disappeared from the catalogue stay as `offline` using their last known
 * meter snapshot, and are RETAINED in totals/fallback unless explicitly excluded.
 * Deletion baselines subtract only manually removed history; excluded models stay
 * in `models` (for their own selected-model estimate) but do not contribute to
 * any all-model total/average/share.
 */
export function summarizeGlobalUsage(entries, models, options = {}) {
  const provider = typeof options.provider === 'string' && options.provider !== '' ? options.provider : 'opencode-go';
  const baselines = options.baselines && typeof options.baselines === 'object' ? options.baselines : {};
  const exclusions = options.exclusions && typeof options.exclusions === 'object' ? options.exclusions : {};
  const offlineModels = options.offlineModels && typeof options.offlineModels === 'object' ? options.offlineModels : {};
  const byId = new Map();
  for (const model of Array.isArray(models) ? models : []) {
    if (model && typeof model.id === 'string' && !byId.has(model.id)) byId.set(model.id, model);
  }
  const totals = emptyBuckets();
  let attempts = 0;
  const list = [];
  for (const raw of summarizeRawModels(entries, { provider })) {
    let model = byId.get(raw.model);
    const retained = offlineModels[raw.key];
    let offline = false;
    // Offline models vanished from the live catalogue: fall back to their last known meter snapshot.
    if (retained && retained.model && (model === undefined || model.free === true)) {
      model = retained.model;
      offline = true;
    }
    if (model === undefined || model.free === true) continue;
    const effective = subtractBaseline(raw, baselines[raw.key]);
    if (!(effective.totalTokens > 0)) continue;
    const excluded = exclusions[raw.key] === true;
    const described = describeGroup({ model: raw.model, attempts: effective.attempts, buckets: effective.buckets }, model, provider, excluded, offline);
    list.push(described);
    if (!excluded) {
      addBuckets(totals, effective.buckets);
      attempts += effective.attempts;
    }
  }
  list.sort((left, right) => right.totalTokens - left.totalTokens || left.model.localeCompare(right.model));
  const totalTokens = countTokens(totals);
  return {
    ok: true,
    provider,
    sessions: Number.isFinite(options.sessions) ? options.sessions : null,
    skippedSessions: Number.isFinite(options.skippedSessions) ? options.skippedSessions : 0,
    attempts,
    totalTokens,
    totals,
    shares: sharesOf(totals, totalTokens),
    models: list,
  };
}

/**
 * Usable-token estimate for the currently selected model/plan.
 * Preferred mix: that model's own effective history, even when the user excluded
 * it from all-model totals. Only a model with no remaining own history (never
 * used, or its stats deleted) falls back to the INCLUDED models' aggregate mix,
 * priced with the selected model's applicable tariffs.
 */
export function computeTokenAvailability(equivalent, selectedModel, stats, options = {}) {
  if (!equivalent || equivalent.free === true || equivalent.unavailable === true || !equivalent.remaining || !selectedModel) return null;
  if (!stats || stats.ok !== true) return { available: false, reason: 'no_history' };
  const own = Array.isArray(stats.models) ? stats.models.find((group) => group.provider === stats.provider && group.model === selectedModel.id) : undefined;
  let mixSource;
  let mixBuckets;
  let shares;
  if (own && own.totalTokens > 0) {
    mixSource = 'model';
    mixBuckets = own.buckets;
    shares = own.shares;
  } else if (stats.totalTokens > 0) {
    mixSource = 'global';
    mixBuckets = stats.totals;
    shares = stats.shares;
  } else {
    return { available: false, reason: 'no_included_history' };
  }
  const time = Number.isFinite(options.time) ? options.time : Date.now();
  const contextTokens = Number.isFinite(options.contextTokens) ? Math.max(0, options.contextTokens) : undefined;
  const price = weightedAverageTokenPrice(selectedModel, mixBuckets, { time, contextTokens });
  if (!price.priced || !(price.usdPerToken > 0)) return { available: false, reason: 'no_price' };
  const tokens = {};
  for (const key of WINDOWS) {
    const remaining = equivalent.remaining[key];
    tokens[key] = Number.isFinite(remaining) && remaining >= 0 ? remaining / price.usdPerToken : null;
  }
  return {
    available: true,
    mixSource,
    model: selectedModel.id,
    provider: stats.provider,
    shares,
    avgPricePerTokenUsd: price.usdPerToken,
    avgPricePerMillionUsd: price.usdPerMillion,
    nominalPricePerMillionUsd: price.nominalUsdPerMillion,
    conditional: price.conditional === true,
    multiplier: price.multiplier ?? 1,
    multipliersApplied: price.multipliersApplied === true,
    overrideApplied: price.overrideApplied === true,
    contextTokens: price.contextTokens,
    approximateCacheWrite: price.approximateCacheWrite === true,
    pricingAssumptions: price.assumptions ?? [],
    tokens,
  };
}
