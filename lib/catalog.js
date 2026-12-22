/**
 * OpenCode Go usage / catalogue normalization and equivalent-credit math.
 * Pure functions, no Node or browser globals: shared by the Host and tests.
 */

export const WINDOW_KEYS = Object.freeze(['rolling', 'weekly', 'monthly']);

/** Share of a plan's monthly allowance available in each metering window. */
export const WINDOW_RATIOS = Object.freeze({ rolling: 0.2, weekly: 0.5, monthly: 1 });

/** Plans this plugin converts. The upstream usage endpoint does not disclose the plan tier. */
export const PLANS = Object.freeze({
  go: Object.freeze({ id: 'go', label: 'Go' }),
  'go-plus': Object.freeze({ id: 'go-plus', label: 'Go Plus' }),
});

export function normalizePlan(value) {
  const text = typeof value === 'string' ? value.trim().toLowerCase() : '';
  const compact = text.replace(/[\s_-]+/g, '');
  return compact === 'goplus' || compact === 'plus' ? 'go-plus' : 'go';
}

function finiteNumber(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
}

function nonNegative(value) {
  const n = finiteNumber(value);
  return n !== undefined && n >= 0 ? n : undefined;
}

/** Fold one `/inference/go/v1/usage` payload into the browser-safe snapshot shape. */
export function normalizeUsage(payload) {
  const container = payload && typeof payload === 'object' ? (payload.usage ?? payload) : undefined;
  const windows = {};
  for (const key of WINDOW_KEYS) {
    const raw = container && typeof container === 'object' ? (container[key] ?? container[`${key}Usage`]) : undefined;
    if (!raw || typeof raw !== 'object') {
      return { ok: false, code: 'unexpected_payload', message: `The usage response has no valid ${key} reading.` };
    }
    const value = finiteNumber(raw.percent ?? raw.usagePercent ?? raw.used);
    if (value === undefined) {
      return { ok: false, code: 'unexpected_payload', message: `The usage response has no valid ${key} percentage.` };
    }
    const percent = Math.round(Math.min(100, Math.max(0, value)) * 10) / 10;
    const resetsAt = typeof raw.resetsAt === 'string' && Number.isFinite(Date.parse(raw.resetsAt)) ? raw.resetsAt : null;
    windows[key] = { percent, resetsAt, status: typeof raw.status === 'string' ? raw.status : 'ok' };
  }
  return { ok: true, windows, useBalance: payload?.useBalance === true };
}

function sanitizeCost(cost) {
  if (!cost || typeof cost !== 'object') return null;
  const text = cost.text && typeof cost.text === 'object' ? cost.text : undefined;
  const out = {};
  if (text) {
    const cleanText = {};
    if (text.input && typeof text.input === 'object') cleanText.input = text.input;
    if (text.output && typeof text.output === 'object') cleanText.output = text.output;
    if (Object.keys(cleanText).length > 0) out.text = cleanText;
  }
  if (Array.isArray(cost.multipliers)) out.multipliers = cost.multipliers;
  return Object.keys(out).length > 0 ? out : null;
}

function isFreePricing(cost) {
  const input = nonNegative(cost?.text?.input?.price);
  const output = nonNegative(cost?.text?.output?.price);
  return input === 0 && output === 0;
}

/** Keep only catalogue facts needed for pricing and equivalent-credit conversion. */
export function normalizeCatalog(payload) {
  const list = Array.isArray(payload?.data) ? payload.data : Array.isArray(payload) ? payload : [];
  const models = [];
  for (const item of list) {
    if (!item || typeof item !== 'object' || typeof item.id !== 'string' || item.id.trim() === '') continue;
    const rawMonthly = item.go && typeof item.go.monthly_usage === 'object' && item.go.monthly_usage !== null
      ? item.go.monthly_usage
      : null;
    const monthlyUsage = rawMonthly === null ? null : {};
    if (monthlyUsage !== null) {
      for (const plan of Object.keys(PLANS)) {
        const limit = nonNegative(rawMonthly[plan]);
        if (limit !== undefined) monthlyUsage[plan] = limit;
      }
    }
    models.push({
      id: item.id,
      name: typeof item.name === 'string' && item.name.trim() !== '' ? item.name : item.id,
      type: typeof item.type === 'string' ? item.type : 'chat',
      cost: sanitizeCost(item.cost),
      monthlyUsage,
      free: rawMonthly === null && isFreePricing(item.cost),
    });
  }
  return models;
}

/**
 * Convert the account's used percentages into remaining pay-as-you-go-equivalent dollars
 * for ONE model and membership tier. `go.monthly_usage[plan]` is the official monthly
 * usage limit for that model; every window is a fixed share of that monthly allowance.
 */
export function computeEquivalent(model, plan, windows) {
  const planId = normalizePlan(plan);
  const planLabel = PLANS[planId].label;
  if (!model || typeof model !== 'object') return null;
  const remaining = {};
  const capacities = {};
  const usedPercent = {};
  for (const key of WINDOW_KEYS) {
    const percent = nonNegative(windows?.[key]?.percent);
    if (percent === undefined) return null;
    usedPercent[key] = Math.min(100, percent);
  }
  let monthlyLimit = nonNegative(model.monthlyUsage?.[planId]);
  if (monthlyLimit === undefined && model.monthlyUsage && typeof model.monthlyUsage === 'object') {
    // The cached catalogue may contain only the other tier; never borrow its amount.
    monthlyLimit = undefined;
  }
  if (monthlyLimit === undefined) {
    if (model.free === true || (model.monthlyUsage === null && isFreePricing(model.cost))) {
      return { plan: planId, planLabel, modelId: model.id, modelName: model.name, free: true, unavailable: false, monthlyLimit: null, capacities, remaining, usedPercent };
    }
    return { plan: planId, planLabel, modelId: model.id, modelName: model.name, free: false, unavailable: true, reason: 'no_monthly_usage', monthlyLimit: null, capacities, remaining, usedPercent };
  }
  for (const key of WINDOW_KEYS) {
    const capacity = monthlyLimit * WINDOW_RATIOS[key];
    capacities[key] = capacity;
    remaining[key] = capacity * (1 - usedPercent[key] / 100);
  }
  return { plan: planId, planLabel, modelId: model.id, modelName: model.name, free: false, unavailable: false, monthlyLimit, capacities, remaining, usedPercent };
}
