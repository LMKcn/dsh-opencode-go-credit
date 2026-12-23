import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { apply } from '../index.js';
import { beijingDayStart, beijingDayKey, remainingBudgetDays, computeDailyQuota, attachDailyTokens, normalizeDailyState, dailyStateKey, sameStoredEntry } from '../lib/daily.js';

const near = (actual, expected, eps = 1e-6) => assert.ok(Math.abs(actual - expected) < eps, `${actual} != ${expected}`);
const bj = (text) => Date.parse(text + '+08:00');
const RESET = bj('2027-01-21T18:07:02');

test('daily budget days are Beijing calendar days, counting today and the reset date both in full', () => {
  const now = bj('2026-12-23T10:00:00');
  assert.equal(beijingDayStart(now), bj('2026-12-23T00:00:00'));
  assert.equal(beijingDayKey(now), '2026-12-23');
  // Dec 23 through Jan 21 inclusive = 30 whole plan days, regardless of the 18:07:02 reset clock.
  assert.equal(remainingBudgetDays(now, RESET), 30);
  assert.equal(remainingBudgetDays(bj('2027-01-21T00:00:00'), RESET), 1, 'reset day is still a whole day before 18:07');
  assert.equal(remainingBudgetDays(bj('2027-01-21T18:07:01'), RESET), 1);
  assert.equal(remainingBudgetDays(RESET, RESET), 0, 'a passed/equal reset cannot fund another old-cycle day');
  assert.equal(remainingBudgetDays(bj('2026-12-21T18:01:00'), bj('2027-01-21T18:07:02')), 32, 'an 18:00 purchase still counts its first partial day and the reset day');
  // A reset exactly at midnight ends the previous calendar day; the reset date starts the next cycle.
  assert.equal(remainingBudgetDays(bj('2027-01-20T12:00:00'), bj('2027-01-21T00:00:00')), 1);
  assert.equal(remainingBudgetDays(bj('2027-01-21T00:00:00'), bj('2027-02-21T00:00:00')), 31);
});

test('daily budget is fixed for the day; overspending gives negative remaining and more than 100% used', () => {
  const input = { nowMs: bj('2026-12-23T10:00:00'), plan: 'go', modelId: 'deepseek-v4.1-flash', monthlyLimitUsd: 100, monthlyRemainingUsd: 100, monthlyResetsAtMs: RESET };
  const first = computeDailyQuota(input, null);
  assert.equal(first.view.available, true);
  assert.equal(first.changed, true);
  assert.equal(first.view.daysRemaining, 30);
  near(first.view.dailyBudgetUsd, 100 / 30);
  near(first.view.dailyUsedUsd, 0);
  near(first.view.dailyRemainingUsd, 100 / 30);
  assert.equal(first.view.usedPercent, 0);
  // Official monthly remaining falls to 96 => 4 spent today against a fixed 3.3333 budget.
  const overspent = computeDailyQuota({ ...input, nowMs: input.nowMs + 3600000, monthlyRemainingUsd: 96 }, first.entry);
  near(overspent.view.dailyBudgetUsd, 100 / 30, 1e-8);
  near(overspent.view.dailyUsedUsd, 4);
  near(overspent.view.dailyRemainingUsd, 100 / 30 - 4);
  assert.ok(overspent.view.dailyRemainingUsd < 0, 'remaining goes negative');
  assert.ok(overspent.view.usedPercent > 100, 'used percent is not capped at 100');
  near(overspent.view.usedPercent, 120);
  assert.equal(overspent.changed, true);
  // Re-reading the same official value updates only observation time, not the plan.
  const again = computeDailyQuota({ ...input, nowMs: input.nowMs + 7200000, monthlyRemainingUsd: 96 }, overspent.entry);
  assert.equal(again.changed, false);
  near(again.view.dailyRemainingUsd, overspent.view.dailyRemainingUsd, 1e-8);
  // A zero remaining monthly allowance yields a zero, non-negative-by-default plan without NaN.
  const zero = computeDailyQuota({ ...input, monthlyRemainingUsd: 0 }, null);
  assert.equal(zero.view.available, true);
  assert.equal(zero.view.dailyBudgetUsd, 0);
  assert.equal(zero.view.usedPercent, 0);
  assert.equal(zero.view.dailyRemainingUsd, 0);
});

test('tomorrow is rebalanced from remaining monthly credit: overspending lowers it, underspending raises it', () => {
  const base = { nowMs: bj('2026-12-23T09:00:00'), plan: 'go', modelId: 'deepseek-v4.1-flash', monthlyLimitUsd: 100, monthlyResetsAtMs: RESET };
  const opening = computeDailyQuota({ ...base, monthlyRemainingUsd: 100 }, null);
  const nextDay = bj('2026-12-24T09:00:00');
  // Spent 10 on day 1 (remaining 90): day 2 budget = 90 / 29 days, lower than day 1 budget 100 / 30.
  const spent10 = computeDailyQuota({ ...base, nowMs: bj('2026-12-23T23:59:00'), monthlyRemainingUsd: 90 }, opening.entry);
  const afterOver = computeDailyQuota({ ...base, nowMs: nextDay, monthlyRemainingUsd: 90 }, spent10.entry);
  assert.equal(afterOver.view.daysRemaining, 29);
  near(afterOver.view.dailyBudgetUsd, 90 / 29);
  assert.ok(afterOver.view.dailyBudgetUsd < opening.view.dailyBudgetUsd, 'overspent day reduces tomorrow');
  near(afterOver.view.dailyUsedUsd, 0);
  // Spent only 1 on day 1 (remaining 99): day 2 budget = 99 / 29 days, higher than day 1 budget.
  const spent1 = computeDailyQuota({ ...base, nowMs: bj('2026-12-23T23:59:00'), monthlyRemainingUsd: 99 }, opening.entry);
  const afterUnder = computeDailyQuota({ ...base, nowMs: nextDay, monthlyRemainingUsd: 99 }, spent1.entry);
  near(afterUnder.view.dailyBudgetUsd, 99 / 29);
  assert.ok(afterUnder.view.dailyBudgetUsd > opening.view.dailyBudgetUsd, 'underspent day increases tomorrow');
  assert.ok(afterUnder.view.dailyBudgetUsd > afterOver.view.dailyBudgetUsd);
  // Day 2 uses nothing: day 3 budget = 85 / 28, higher than day 2's 85 / 29 after the day-1 overspend.
  const noSpendDay2 = computeDailyQuota({ ...base, nowMs: bj('2026-12-24T23:59:00'), monthlyRemainingUsd: 85 }, null);
  const afterOverspend = computeDailyQuota({ ...base, nowMs: bj('2026-12-23T23:59:00'), monthlyRemainingUsd: 85 }, opening.entry);
  const day2 = computeDailyQuota({ ...base, nowMs: nextDay, monthlyRemainingUsd: 85 }, afterOverspend.entry);
  const day3 = computeDailyQuota({ ...base, nowMs: bj('2026-12-25T09:00:00'), monthlyRemainingUsd: 85 }, day2.entry);
  near(day2.view.dailyBudgetUsd, 85 / 29);
  near(day3.view.dailyBudgetUsd, 85 / 28);
  assert.ok(day3.view.dailyBudgetUsd > day2.view.dailyBudgetUsd);
  assert.ok(noSpendDay2.view.available);
});

test('a new reset timestamp starts a fresh cycle; invalid reset metadata disables the daily plan cleanly', () => {
  const base = { plan: 'go', modelId: 'deepseek-v4.1-flash', monthlyLimitUsd: 100, monthlyRemainingUsd: 100 };
  const old = computeDailyQuota({ ...base, nowMs: bj('2026-12-23T10:00:00'), monthlyResetsAtMs: RESET }, null);
  const spent = computeDailyQuota({ ...base, nowMs: bj('2026-12-23T11:00:00'), monthlyRemainingUsd: 80, monthlyResetsAtMs: RESET }, old.entry);
  assert.ok(spent.view.usedPercent > 500);
  const newReset = bj('2027-02-21T18:07:02');
  const renewed = computeDailyQuota({ ...base, nowMs: RESET + 60000, monthlyRemainingUsd: 100, monthlyResetsAtMs: newReset }, spent.entry);
  assert.equal(renewed.view.available, true);
  assert.equal(renewed.view.dayKey, '2027-01-21');
  assert.equal(renewed.view.openingRemainingUsd, 100);
  near(renewed.view.dailyUsedUsd, 0);
  near(renewed.view.dailyBudgetUsd, 100 / 32);
  assert.equal(computeDailyQuota({ ...base, nowMs: bj('2026-12-23T10:00:00'), monthlyRemainingUsd: 90, monthlyResetsAtMs: NaN }, old.entry).view.reason, 'invalid_input');
  assert.equal(computeDailyQuota({ ...base, nowMs: RESET, monthlyResetsAtMs: RESET }, old.entry).view.reason, 'reset_passed');
  const state = normalizeDailyState({ entries: { good: old.entry, bad: { dayKey: 'x' }, no: null } });
  assert.deepEqual(Object.keys(state.entries), ['good']);
  assert.equal(sameStoredEntry(old.entry, { ...old.entry }), true);
  assert.equal(sameStoredEntry(old.entry, { ...old.entry, dailyBudgetUsd: 1 }), false);
  assert.equal(dailyStateKey('go', 'm'), 'go\u0000m');
});

test('daily token amounts use the same weighted average and keep negative remaining signed', () => {
  const daily = { available: true, dailyBudgetUsd: 3.2258, dailyUsedUsd: 5, dailyRemainingUsd: -1.7742, usedPercent: 155 };
  const withTokens = attachDailyTokens(daily, 0.0181);
  near(withTokens.tokens.dailyBudget, Math.round(3.2258 / 0.0181 * 1e6), 1);
  near(withTokens.tokens.dailyUsed, Math.round(5 / 0.0181 * 1e6), 1);
  near(withTokens.tokens.remaining, Math.round(-1.7742 / 0.0181 * 1e6), 1);
  assert.ok(withTokens.tokens.remaining < 0);
  assert.equal(attachDailyTokens(daily, 0), daily);
  assert.equal(attachDailyTokens({ available: false, reason: 'reset_passed' }, 0.1).tokens, undefined);
});

test('host persists the daily ledger across restart and rolls tomorrow from the last observed monthly balance', async () => {
  const originalFetch = globalThis.fetch;
  const stateFile = join(tmpdir(), `ogce-daily-state-${process.pid}-${randomUUID()}.json`);
  const dailyStateFile = `${stateFile}.daily.json`;
  let nowMs = bj('2026-12-23T10:00:00');
  let monthlyPercent = 10; // remaining monthly 90 => day 1 budget 90 / 30 = 3.00
  const resetAt = '2027-01-21T10:07:02.000Z'; // 18:07:02 Beijing
  const payload = { usage: { rolling: { status: 'ok', percent: 0, resetsAt: new Date(nowMs + 3600000).toISOString() }, weekly: { status: 'ok', percent: 0, resetsAt: new Date(nowMs + 86400000).toISOString() }, monthly: { status: 'ok', percent: monthlyPercent, resetsAt: resetAt } } };
  const model = { id: 'deepseek-v4.1-flash', name: 'DeepSeek V4.1 Flash', type: 'chat', cost: { text: { input: { price: 0.15, cache: { read: 0.003 } }, output: { price: 0.6 } } }, go: { monthly_usage: { go: 100, 'go-plus': 200 } } };
  const catalog = { object: 'list', data: [model] };
  const events = [{ type: 'assistant/message', time: bj('2026-12-23T09:00:00'), data: { turn: 1, step: 1, usage: { inputTokens: 1000, outputTokens: 1000, cacheReadTokens: 98000 }, message: { source: { kind: 'model', provider: 'opencode-go', model: 'deepseek-v4.1-flash' } } } }];
  const persistence = { list: async () => [{ header: { id: 'session-daily', isSeeded: false }, revision: 'r1' }], open: async (id) => ({ header: { id, isSeeded: false }, inheritedEventCount: 0, read: async () => ({ events }), close: async () => {} }) };
  globalThis.fetch = async (url) => {
    if (String(url).endsWith('/usage')) return new Response(JSON.stringify({ usage: { rolling: { percent: 0, resetsAt: payload.usage.rolling.resetsAt }, weekly: { percent: 0, resetsAt: payload.usage.weekly.resetsAt }, monthly: { percent: monthlyPercent, resetsAt: resetAt } } }), { status: 200, headers: { 'content-type': 'application/json' } });
    if (String(url).endsWith('/models')) return new Response(JSON.stringify(catalog), { status: 200, headers: { 'content-type': 'application/json' } });
    throw new Error('unexpected URL ' + url);
  };
  const harnesses = [];
  const start = () => {
    let route; const disposers = [];
    const ctx = { get(name) { if (name === 'credentials') return { resolve: async () => 'k' }; if (name === 'sessionPersistence') return persistence; if (name === 'webServer') return { register(def) { route = def; return () => { route = undefined; }; } }; return undefined; }, inject(_deps, fn) { fn(ctx); }, effect(fn) { const dispose = fn(); if (typeof dispose === 'function') disposers.push(dispose); return dispose; }, logger: { warn() {} } };
    apply(ctx, { minIntervalMs: 2000, fxAutoRefresh: false, stateFile, dailyStateFile, now: () => nowMs });
    const h = { getRoute: () => route, dispose: () => { for (const d of disposers.reverse()) d(); } }; harnesses.push(h); return h;
  };
  const call = async (route, url) => { const res = { statusCode: 0, headers: {}, body: undefined, parsed: undefined, destroyed: false, writableEnded: false, headersSent: false, setHeader(k, v) { this.headers[k.toLowerCase()] = v; }, end(body) { this.body = body; this.writableEnded = true; if (typeof body === 'string') this.parsed = JSON.parse(body); } }; await route.handler({ method: 'GET', url }, res); return res; };
  const url = '/opencode-go-credit.json?plan=go&model=deepseek-v4.1-flash';
  try {
    const h1 = start();
    const first = await call(h1.getRoute(), url);
    assert.equal(first.statusCode, 200);
    let d = first.parsed.dailyQuota;
    assert.equal(d.available, true);
    assert.equal(d.dayKey, '2026-12-23');
    near(d.dailyBudgetUsd, 3);
    near(d.dailyRemainingUsd, 3);
    assert.equal(d.usedPercent, 0);
    assert.equal(d.daysRemaining, 30);
    assert.ok(d.tokens && d.tokens.remaining > 0, 'host attaches the weighted-average token budget');
    const saved = JSON.parse(readFileSync(dailyStateFile, 'utf8'));
    assert.equal(saved.version, 1);
    assert.equal(saved.entries[d.key].openingRemainingUsd, 90);
    near(saved.entries[d.key].lastRemainingUsd, 90);
    // Official monthly remaining drops to 85 (15 used today): overspent, negative remaining, >100% used.
    monthlyPercent = 15;
    const over = await call(h1.getRoute(), url + '&refresh=1');
    d = over.parsed.dailyQuota;
    near(d.dailyBudgetUsd, 3, 1e-8);
    near(d.dailyUsedUsd, 5);
    near(d.dailyRemainingUsd, -2);
    near(d.usedPercent, 500 / 3, 1e-4);
    assert.ok(d.dailyRemainingUsd < 0 && d.usedPercent > 100);
    assert.ok(d.tokens.remaining < 0, 'negative daily remaining is a negative token estimate');
    near(saved.entries[d.key].openingRemainingUsd, 0 + 90);
    h1.dispose();
    // Restart later the same day: opening and budget stay fixed, used amount is recovered from persisted state.
    nowMs = bj('2026-12-23T12:00:00');
    const h2 = start();
    const restarted = await call(h2.getRoute(), url);
    d = restarted.parsed.dailyQuota;
    near(d.openingRemainingUsd, 90);
    near(d.dailyBudgetUsd, 3, 1e-8);
    near(d.dailyUsedUsd, 5);
    near(d.dailyRemainingUsd, -2);
    // Next day with same monthly remaining 85: opening = last observed 85; 85 / 29 < 3 => budget shrinks.
    nowMs = bj('2026-12-24T09:00:00');
    const nextDay = await call(h2.getRoute(), url);
    d = nextDay.parsed.dailyQuota;
    assert.equal(d.dayKey, '2026-12-24');
    assert.equal(d.daysRemaining, 29);
    near(d.openingRemainingUsd, 85);
    near(d.dailyBudgetUsd, 85 / 29);
    near(d.dailyUsedUsd, 0);
    assert.ok(d.dailyBudgetUsd < 3, 'yesterday overspent, so today is reduced');
    // Day 2 spends nothing: day 3 budget = 85 / 28, slightly higher than day 2's 85 / 29.
    nowMs = bj('2026-12-25T09:00:00');
    const day3 = await call(h2.getRoute(), url);
    d = day3.parsed.dailyQuota;
    assert.equal(d.dayKey, '2026-12-25');
    assert.equal(d.daysRemaining, 28);
    near(d.dailyBudgetUsd, 85 / 28);
    assert.ok(d.dailyBudgetUsd > 85 / 29);
    assert.equal(JSON.parse(readFileSync(dailyStateFile, 'utf8')).entries[d.key].dayKey, '2026-12-25');
    h2.dispose();
  } finally {
    globalThis.fetch = originalFetch;
    for (const h of harnesses) h.dispose();
    for (const file of [stateFile, dailyStateFile]) { try { rmSync(file, { force: true }); } catch { /* optional cleanup */ } }
  }
});
