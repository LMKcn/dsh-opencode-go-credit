/**
 * Daily budgeting built on the official monthly Go allowance.
 * A day is a Beijing (UTC+8) calendar day, 00:00–24:00. Pure functions only.
 * The day's budget is fixed when first observed; only the official monthly
 * remaining credit moves it. Overspending is displayed, never enforced.
 */

export const BEIJING_OFFSET_MS = 8 * 60 * 60 * 1000;
export const DAY_MS = 24 * 60 * 60 * 1000;

function finite(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function round(value, digits = 8) {
  if (!Number.isFinite(value)) return 0;
  const factor = 10 ** digits;
  const rounded = Math.round((value + Math.sign(value) * 1e-12) * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

export function beijingDayStart(ms) {
  return Math.floor((ms + BEIJING_OFFSET_MS) / DAY_MS) * DAY_MS - BEIJING_OFFSET_MS;
}

export function beijingDayKey(ms) {
  return new Date(ms + BEIJING_OFFSET_MS).toISOString().slice(0, 10);
}

/**
 * Whole plan days remaining: today through the calendar day on which the
 * monthly allowance resets, both inclusive. A reset at exactly 00:00 ends the
 * previous calendar day; any later clock time makes the reset date a full day.
 */
export function remainingBudgetDays(nowMs, resetAtMs) {
  if (!(Number.isFinite(nowMs) && Number.isFinite(resetAtMs)) || !(resetAtMs > nowMs)) return 0;
  const todayStart = beijingDayStart(nowMs);
  const lastDayStart = beijingDayStart(resetAtMs - 1);
  const dayDiff = Math.round((lastDayStart - todayStart) / DAY_MS);
  return dayDiff >= 0 ? dayDiff + 1 : 0;
}

export function dailyStateKey(plan, modelId) {
  return String(plan ?? 'go') + '\u0000' + String(modelId ?? '');
}

function readStoredEntry(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const fields = ['dayStartMs', 'resetAtMs', 'monthlyLimitUsd', 'openingRemainingUsd', 'dailyBudgetUsd', 'lastRemainingUsd', 'observedAtMs'];
  for (const field of fields) if (!Number.isFinite(raw[field])) return null;
  if (!(raw.monthlyLimitUsd > 0) || raw.openingRemainingUsd < 0 || raw.dailyBudgetUsd < 0 || raw.lastRemainingUsd < 0) return null;
  if (typeof raw.dayKey !== 'string') return null;
  return {
    dayKey: raw.dayKey, dayStartMs: raw.dayStartMs, resetAtMs: raw.resetAtMs,
    monthlyLimitUsd: raw.monthlyLimitUsd, openingRemainingUsd: raw.openingRemainingUsd,
    dailyBudgetUsd: raw.dailyBudgetUsd, lastRemainingUsd: raw.lastRemainingUsd, observedAtMs: raw.observedAtMs,
  };
}

export function normalizeDailyState(raw) {
  const state = { version: 1, entries: {} };
  if (!raw || typeof raw !== 'object' || !raw.entries || typeof raw.entries !== 'object') return state;
  for (const [key, value] of Object.entries(raw.entries)) {
    if (typeof key !== 'string' || key.length === 0 || key.length > 500) continue;
    const entry = readStoredEntry(value);
    if (entry !== null) state.entries[key] = entry;
  }
  return state;
}

export function sameStoredEntry(left, right) {
  if (!left || !right) return false;
  return left.dayKey === right.dayKey && left.dayStartMs === right.dayStartMs && left.resetAtMs === right.resetAtMs
    && left.monthlyLimitUsd === right.monthlyLimitUsd && left.openingRemainingUsd === right.openingRemainingUsd
    && left.dailyBudgetUsd === right.dailyBudgetUsd && left.lastRemainingUsd === right.lastRemainingUsd;
}

export function unavailableDaily(reason) {
  return { entry: null, changed: false, view: { available: false, reason } };
}

/**
 * Fold one official usage reading into a fixed budget for the current Beijing day.
 * - First reading of a day: budget = opening monthly remaining ÷ whole days left.
 * - Same day: opening and budget stay fixed; daily used = opening − current monthly remaining.
 * - New day with the same billing cycle: opening = last observed monthly remaining (or current if it rose),
 *   then budget = opening ÷ days left. Overspending yesterday lowered the opening; underspending raised it.
 * - A changed reset timestamp or monthly limit starts a new cycle.
 */
export function computeDailyQuota(input, storedRaw = null) {
  const nowMs = finite(input?.nowMs);
  const resetAtMs = finite(input?.monthlyResetsAtMs);
  const limit = finite(input?.monthlyLimitUsd);
  const remaining = finite(input?.monthlyRemainingUsd);
  const plan = typeof input?.plan === 'string' && input.plan !== '' ? input.plan : 'go';
  const modelId = typeof input?.modelId === 'string' ? input.modelId : '';
  if (nowMs === undefined || resetAtMs === undefined || limit === undefined || !(limit > 0) || remaining === undefined || modelId === '') return unavailableDaily('invalid_input');
  if (!(resetAtMs > nowMs)) return unavailableDaily('reset_passed');
  const daysRemaining = remainingBudgetDays(nowMs, resetAtMs);
  if (!(daysRemaining > 0)) return unavailableDaily('invalid_reset');
  const key = dailyStateKey(plan, modelId);
  const current = Math.max(0, remaining);
  const todayStart = beijingDayStart(nowMs);
  const dayKey = beijingDayKey(nowMs);
  const stored = readStoredEntry(storedRaw);
  const sameCycle = stored !== null && stored.resetAtMs === resetAtMs
    && Math.abs(stored.monthlyLimitUsd - limit) <= Math.max(1e-9, Math.abs(limit) * 1e-9)
    && stored.dayStartMs <= todayStart;
  const previous = stored !== null && sameCycle ? stored : undefined;
  let entry;
  if (previous !== undefined && previous.dayStartMs === todayStart) {
    entry = { ...previous, lastRemainingUsd: round(current), observedAtMs: nowMs };
  } else {
    // First observation of a day. Across a rollover, the last observed monthly remaining is the opening estimate.
    const opening = previous !== undefined ? Math.max(previous.lastRemainingUsd, current) : current;
    entry = {
      dayKey, dayStartMs: todayStart, resetAtMs,
      monthlyLimitUsd: round(limit), openingRemainingUsd: round(opening),
      dailyBudgetUsd: round(opening / daysRemaining), lastRemainingUsd: round(current), observedAtMs: nowMs,
    };
  }
  const dailyUsedUsd = round(Math.max(0, entry.openingRemainingUsd - current));
  const dailyRemainingUsd = round(entry.dailyBudgetUsd - dailyUsedUsd);
  const usedPercent = entry.dailyBudgetUsd > 0 ? round((dailyUsedUsd / entry.dailyBudgetUsd) * 100, 6) : 0;
  const changed = !sameStoredEntry(stored, entry);
  const view = {
    available: true, key, plan, modelId,
    dayKey, dayStartMs: todayStart, resetAtMs, daysRemaining,
    monthlyLimitUsd: round(limit), monthlyRemainingUsd: round(current),
    openingRemainingUsd: entry.openingRemainingUsd,
    dailyBudgetUsd: entry.dailyBudgetUsd, dailyUsedUsd, dailyRemainingUsd, usedPercent,
    lastObservedAtMs: entry.observedAtMs,
  };
  return { entry, changed, view };
}

/** Express today's budget, spend and signed remaining amount in tokens at the current weighted average. */
export function attachDailyTokens(daily, avgPricePerMillionUsd) {
  if (!daily || daily.available !== true) return daily;
  const avg = finite(avgPricePerMillionUsd);
  if (avg === undefined || !(avg > 0)) return daily;
  const perToken = avg / 1e6;
  return {
    ...daily,
    avgPricePerMillionUsd: avg,
    tokens: {
      dailyBudget: Math.round(daily.dailyBudgetUsd / perToken),
      dailyUsed: Math.round(daily.dailyUsedUsd / perToken),
      remaining: Math.round(daily.dailyRemainingUsd / perToken),
    },
  };
}
