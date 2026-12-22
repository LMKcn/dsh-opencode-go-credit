/**
 * List-price estimator for one OpenCode request's token buckets.
 * Prices come from the live Go catalogue: USD per 1M tokens under `cost.text`.
 * Counts are disjoint: uncached input, cache read, cache write, output (reasoning included).
 */

const DAY_NAMES = Object.freeze(['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']);
const PER_MILLION = 1_000_000;

function nonNegative(value) {
  const n = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  return typeof n === 'number' && Number.isFinite(n) && n >= 0 ? n : undefined;
}

/** A positive factor; zero/negative factors are rejected as malformed metadata. */
function positive(value) {
  const n = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  return typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : undefined;
}

/** Parse HH:MM (or a plain hour) into minutes after UTC midnight. */
function timeOfDay(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value >= 0 && value < 1440 ? value : undefined;
  if (typeof value !== 'string') return undefined;
  const match = /^(\d{1,2})(?::(\d{2}))?$/.exec(value.trim());
  if (!match) return undefined;
  const hours = Number(match[1]);
  const minutes = Number(match[2] ?? '0');
  if (hours < 0 || hours > 24 || minutes < 0 || minutes > 59) return undefined;
  const total = hours * 60 + minutes;
  return total <= 1440 ? total : undefined;
}

function compareNumber(actual, spec) {
  if (!spec || typeof spec !== 'object' || Array.isArray(spec)) return false;
  for (const [op, raw] of Object.entries(spec)) {
    const bound = nonNegative(raw);
    if (bound === undefined) return false;
    if (op === 'gt' && !(actual > bound)) return false;
    if (op === 'gte' && !(actual >= bound)) return false;
    if (op === 'lt' && !(actual < bound)) return false;
    if (op === 'lte' && !(actual <= bound)) return false;
    if (!['gt', 'gte', 'lt', 'lte'].includes(op)) return false;
  }
  return Object.keys(spec).length > 0;
}

function matchesHours(spec, minutes) {
  if (!spec || typeof spec !== 'object' || Array.isArray(spec)) return false;
  const keys = Object.keys(spec);
  if (keys.length === 0) return true;
  let hasLower = false;
  let hasUpper = false;
  let lower = 0;
  let lowerStrict = false;
  let upper = 0;
  let upperStrict = false;
  for (const key of keys) {
    const bound = timeOfDay(spec[key]);
    if (bound === undefined) return false;
    if (key === 'gt') { hasLower = true; lower = bound; lowerStrict = true; }
    else if (key === 'gte') { hasLower = true; lower = bound; lowerStrict = false; }
    else if (key === 'lt') { hasUpper = true; upper = bound; upperStrict = true; }
    else if (key === 'lte') { hasUpper = true; upper = bound; upperStrict = false; }
    else return false;
  }
  const aboveLower = hasLower && (lowerStrict ? minutes > lower : minutes >= lower);
  const belowUpper = hasUpper && (upperStrict ? minutes < upper : minutes <= upper);
  if (hasLower && hasUpper) {
    if (lower < upper) return aboveLower && belowUpper;
    if (lower > upper) return aboveLower || belowUpper;
    // Equal bounds with one strict side describe an empty interval.
    return false;
  }
  if (hasLower) return aboveLower;
  if (hasUpper) return belowUpper;
  return false;
}

function matchesDays(spec, day) {
  if (!spec || typeof spec !== 'object') return false;
  if (Array.isArray(spec.in) && spec.in.length > 0) {
    return spec.in.some((entry) => typeof entry === 'string' && entry.toLowerCase() === day);
  }
  return false;
}

/**
 * Evaluate the catalogue's declarative `when` clauses against one request.
 * Unknown operators fail closed (the clause is treated as not matching).
 * `time` is the request's wall-clock time in epoch milliseconds.
 */
export function matchesWhen(when, context) {
  if (!when || typeof when !== 'object' || Array.isArray(when)) return false;
  const keys = Object.keys(when);
  if (keys.length === 0) return false;
  const date = new Date(context.time);
  const day = DAY_NAMES[date.getUTCDay()];
  const minutes = date.getUTCHours() * 60 + date.getUTCMinutes() + date.getUTCSeconds() / 60 + date.getUTCMilliseconds() / 60000;
  for (const key of keys) {
    const spec = when[key];
    if (key === 'utc_days') { if (!matchesDays(spec, day)) return false; continue; }
    if (key === 'utc_hours') { if (!matchesHours(spec, minutes)) return false; continue; }
    if (key === 'context') { if (!compareNumber(context.contextTokens, spec)) return false; continue; }
    if (key === 'any') { if (!Array.isArray(spec) || !spec.some((clause) => matchesWhen(clause, context))) return false; continue; }
    if (key === 'all') { if (!Array.isArray(spec) || !spec.every((clause) => matchesWhen(clause, context))) return false; continue; }
    return false;
  }
  return true;
}

/**
 * Read a tariff value. Cache-write tariffs may be keyed by TTL; DSH reports one
 * aggregate cache-write count, so the lowest listed tariff is used and flagged.
 */
function readRate(value) {
  const direct = nonNegative(value);
  if (direct !== undefined) return { value: direct, choices: 1 };
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const candidates = Object.values(value).map(nonNegative).filter((entry) => entry !== undefined);
  if (candidates.length === 0) return undefined;
  return { value: Math.min(...candidates), choices: candidates.length };
}

function applyOverride(base, overrides, context) {
  if (!base || typeof base !== 'object') return { definition: undefined, applied: false };
  const list = Array.isArray(overrides) ? overrides : [];
  let definition = base;
  let applied = false;
  for (const override of list) {
    if (!override || typeof override !== 'object') continue;
    if (!matchesWhen(override.when, context)) continue;
    const { when: _when, ...fields } = override;
    const next = { ...definition, ...fields };
    if (definition.cache && typeof definition.cache === 'object') {
      next.cache = fields.cache && typeof fields.cache === 'object' ? { ...definition.cache, ...fields.cache } : definition.cache;
    }
    definition = next;
    applied = true;
    break;
  }
  return { definition, applied };
}

function bucket(value) {
  const n = nonNegative(value);
  return n === undefined ? 0 : n;
}

/**
 * Price one request's disjoint token buckets against a catalog model.
 * @param model catalogue entry (`{ cost: { text, multipliers? } }`).
 * @param usage `{ uncachedInputTokens, cacheReadTokens, cacheWriteTokens, outputTokens }`.
 * @param options `{ time?: epoch ms }`; defaults to the current time.
 * @returns `{ priced: false, reason }` or a precise USD estimate with assumption flags.
 */
export function priceUsage(model, usage, options = {}) {
  const text = model?.cost?.text;
  if (!text || typeof text !== 'object') return { priced: false, reason: 'no_pricing', usd: null };
  const uncached = bucket(usage?.uncachedInputTokens);
  const cacheRead = bucket(usage?.cacheReadTokens);
  const cacheWrite = bucket(usage?.cacheWriteTokens);
  const output = bucket(usage?.outputTokens);
  const promptTokens = uncached + cacheRead + cacheWrite;
  const time = Number.isFinite(options.time) ? options.time : Date.now();
  const condition = { time, contextTokens: promptTokens };
  const inputBase = applyOverride(text.input, text.input?.overrides, condition);
  const outputBase = applyOverride(text.output, text.output?.overrides, condition);
  const inputRate = readRate(inputBase.definition?.price);
  const outputRate = readRate(outputBase.definition?.price);
  if (inputRate === undefined || outputRate === undefined) return { priced: false, reason: 'incomplete_pricing', usd: null };
  const cacheReadRate = readRate(inputBase.definition?.cache?.read) ?? inputRate;
  const cacheWriteRate = readRate(inputBase.definition?.cache?.write) ?? inputRate;
  const assumptions = [];
  if (cacheRead > 0 && inputBase.definition?.cache?.read === undefined) assumptions.push('cache_read_at_input_rate');
  if (cacheWrite > 0 && inputBase.definition?.cache?.write === undefined) assumptions.push('cache_write_at_input_rate');
  const approximateCacheWrite = cacheWrite > 0 && cacheWriteRate.choices > 1;
  const nominal = (
    uncached * inputRate.value
    + cacheRead * cacheReadRate.value
    + cacheWrite * cacheWriteRate.value
    + output * outputRate.value
  ) / PER_MILLION;
  let factor = 1;
  for (const multiplier of Array.isArray(model.cost.multipliers) ? model.cost.multipliers : []) {
    if (!multiplier || typeof multiplier !== 'object') continue;
    if (!matchesWhen(multiplier.when, condition)) continue;
    const value = positive(multiplier.factor);
    if (value !== undefined) factor *= value;
  }
  return {
    priced: true,
    usd: nominal * factor,
    nominalUsd: nominal,
    multiplier: factor,
    multipliersApplied: factor !== 1,
    overrideApplied: inputBase.applied || outputBase.applied,
    approximateCacheWrite,
    assumptions,
  };
}

/** Compact tariff summary for the detail card (USD per 1M tokens, base tier). */
export function pricingSummary(model) {
  const text = model?.cost?.text;
  if (!text) return null;
  return {
    input: readRate(text.input?.price)?.value ?? null,
    cacheRead: readRate(text.input?.cache?.read)?.value ?? null,
    cacheWrite: readRate(text.input?.cache?.write)?.value ?? null,
    output: readRate(text.output?.price)?.value ?? null,
    peakMultipliers: Array.isArray(model.cost.multipliers) ? model.cost.multipliers.length : 0,
  };
}

/**
 * Base catalogue tariffs used for the forward-looking token estimate. Unlike
 * `priceUsage`, this deliberately ignores time multipliers and context-tier
 * overrides; cache-read/cache-write gaps fall back to the ordinary input rate.
 */
export function baseTokenRates(model) {
  const text = model?.cost?.text;
  if (!text || typeof text !== 'object') return null;
  const input = readRate(text.input?.price)?.value;
  const output = readRate(text.output?.price)?.value;
  if (input === undefined || output === undefined) return null;
  const cacheRead = readRate(text.input?.cache?.read)?.value ?? input;
  const cacheWriteRead = readRate(text.input?.cache?.write);
  const cacheWrite = cacheWriteRead?.value ?? input;
  return { input, cacheRead, cacheWrite, output, cacheWriteChoices: cacheWriteRead?.choices ?? 1 };
}

/**
 * Weighted average list price of the next token, given a historical token mix.
 * Shares are measured against all billable tokens incl. cache writes; cache writes
 * count as non-cached input for reporting but keep their own tariff in the price.
 * @returns `{ priced, usdPerToken, usdPerMillion, ... }` using base catalogue prices.
 */
export function weightedAverageTokenPrice(model, usage, options = {}) {
  const text = model?.cost?.text;
  if (!text || typeof text !== 'object') return { priced: false, reason: 'no_pricing', usdPerToken: null, usdPerMillion: null, rates: null };
  // Historical per-model statistics omit options and use base catalogue prices.
  // Availability estimates pass `time` (and, when known, the next request's
  // `contextTokens`) so the same rules as `priceUsage` select active peak
  // multipliers and long-context tariff tiers. The token MIX still comes from history.
  const conditional = Number.isFinite(options.time);
  const time = conditional ? options.time : 0;
  const contextTokens = Number.isFinite(options.contextTokens) ? Math.max(0, options.contextTokens) : undefined;
  const condition = { time, contextTokens };
  let inputDef = text.input;
  let outputDef = text.output;
  let overrideApplied = false;
  if (conditional) {
    const inputBase = applyOverride(text.input, text.input?.overrides, condition);
    const outputBase = applyOverride(text.output, text.output?.overrides, condition);
    inputDef = inputBase.definition;
    outputDef = outputBase.definition;
    overrideApplied = inputBase.applied || outputBase.applied;
  }
  const inputRate = readRate(inputDef?.price);
  const outputRate = readRate(outputDef?.price);
  if (inputRate === undefined || outputRate === undefined) {
    return { priced: false, reason: 'incomplete_pricing', usdPerToken: null, usdPerMillion: null, rates: null };
  }
  const cacheReadRate = readRate(inputDef?.cache?.read) ?? inputRate;
  const cacheWriteRead = readRate(inputDef?.cache?.write);
  const cacheWriteRate = cacheWriteRead ?? inputRate;
  const rates = { input: inputRate.value, cacheRead: cacheReadRate.value, cacheWrite: cacheWriteRate.value, output: outputRate.value, cacheWriteChoices: cacheWriteRead?.choices ?? 1 };
  const cacheRead = bucket(usage?.cacheReadTokens);
  const uncached = bucket(usage?.uncachedInputTokens);
  const cacheWrite = bucket(usage?.cacheWriteTokens);
  const output = bucket(usage?.outputTokens);
  const totalTokens = cacheRead + uncached + cacheWrite + output;
  if (totalTokens <= 0) return { priced: false, reason: 'no_tokens', usdPerToken: null, usdPerMillion: null, rates, conditional, multiplier: 1, multipliersApplied: false, overrideApplied: false };
  const nominalPerMillion = (
    cacheRead * rates.cacheRead
    + uncached * rates.input
    + cacheWrite * rates.cacheWrite
    + output * rates.output
  ) / totalTokens;
  let factor = 1;
  if (conditional) {
    for (const multiplier of Array.isArray(model.cost?.multipliers) ? model.cost.multipliers : []) {
      if (!multiplier || typeof multiplier !== 'object') continue;
      if (!matchesWhen(multiplier.when, condition)) continue;
      const value = positive(multiplier.factor);
      if (value !== undefined) factor *= value;
    }
  }
  const usdPerMillion = nominalPerMillion * factor;
  const usdPerToken = usdPerMillion / PER_MILLION;
  const assumptions = [];
  if (cacheRead > 0 && inputDef?.cache?.read === undefined) assumptions.push('cache_read_at_input_rate');
  if (cacheWrite > 0 && inputDef?.cache?.write === undefined) assumptions.push('cache_write_at_input_rate');
  return {
    priced: true,
    usdPerToken,
    usdPerMillion,
    nominalUsdPerMillion: nominalPerMillion,
    rates,
    conditional,
    multiplier: factor,
    multipliersApplied: factor !== 1,
    overrideApplied,
    contextTokens: contextTokens ?? null,
    approximateCacheWrite: cacheWrite > 0 && rates.cacheWriteChoices > 1,
    assumptions,
  };
}

