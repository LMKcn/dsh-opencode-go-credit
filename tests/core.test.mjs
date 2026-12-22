import test from 'node:test';
import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { normalizeUsage, normalizeCatalog, computeEquivalent, normalizePlan } from '../lib/catalog.js';
import { priceUsage, pricingSummary, matchesWhen, weightedAverageTokenPrice } from '../lib/pricing.js';
import { analyzeConversation, summarizeConversation, buildConversationSummary } from '../lib/conversation.js';
import { summarizeGlobalUsage, computeTokenAvailability } from '../lib/aggregate.js';
import { fetchUsdCny, nextBeijingRefresh, nextFxRetry, roundFxRate, FX_RETRY_BASE_MS, FX_RETRY_MAX_MS } from '../lib/fx.js';
import { apply } from '../index.js';

const usagePayload = { usage: {
  rolling: { status: 'ok', percent: 53, resetsAt: '2026-12-21T15:17:16.000Z' },
  weekly: { status: 'ok', percent: 21, resetsAt: '2026-12-28T00:00:00.000Z' },
  monthly: { status: 'ok', percent: 10, resetsAt: '2027-01-21T10:07:02.000Z' },
} };

const deepseek = {
  id: 'deepseek-v4.1-flash', name: 'DeepSeek V4.1 Flash 1214', type: 'chat',
  cost: {
    text: { input: { price: 0.15, cache: { read: 0.003 } }, output: { price: 0.6 } },
    multipliers: [{ when: { utc_days: { in: ['mon', 'tue', 'wed', 'thu', 'fri'] }, any: [
      { all: [{ utc_hours: { gte: '01:00' } }, { utc_hours: { lt: '04:00' } }] },
      { all: [{ utc_hours: { gte: '06:00' } }, { utc_hours: { lt: '10:00' } }] },
    ] }, factor: 2 }],
  },
  monthlyUsage: { go: 100, 'go-plus': 200 }, free: false,
};

const grok = {
  id: 'grok-4.7', name: 'Grok 4.7', type: 'chat',
  cost: { text: {
    input: { price: 2, cache: { read: 0.5 }, overrides: [{ when: { context: { gt: 200000 } }, price: 4, cache: { read: 1 } }] },
    output: { price: 6, overrides: [{ when: { context: { gt: 200000 } }, price: 12 }] },
  } }, monthlyUsage: { go: 15, 'go-plus': 60 }, free: false,
};

const freeModel = { id: 'subq-savant-1.4-free', name: 'SubQ Savant 1.4 Free', type: 'chat', cost: { text: { input: { price: 0, cache: { read: 0 } }, output: { price: 0 } } }, monthlyUsage: null, free: true };

const catalogPayload = { object: 'list', data: [
  { id: 'deepseek-v4.1-flash', name: 'DeepSeek V4.1 Flash 1214', type: 'chat', owned_by: 'opencode', cost: deepseek.cost, go: { monthly_usage: { go: 100, 'go-plus': 200, 'go-teams': 105 }, training: false }, limit: { context: 1000000 }, api: { huge: 'drop me' } },
  { id: 'grok-4.7', type: 'chat', cost: grok.cost, go: { monthly_usage: { go: 15, 'go-plus': 60, 'go-teams': 20 } } },
  { id: 'subq-savant-1.4-free', name: 'SubQ Savant 1.4 Free', type: 'chat', cost: freeModel.cost, go: { monthly_usage: null } },
] };

function ev(type, time, data) { return { type, time, data }; }
function message(turn, step, time, usage, provider = 'opencode-go', model = 'deepseek-v4.1-flash') {
  return ev('assistant/message', time, { turn, step, usage, message: { source: { kind: 'model', provider, model } } });
}

test('normalizeUsage accepts current and legacy shapes, clamps, and rejects malformed data', () => {
  const current = normalizeUsage(usagePayload);
  assert.equal(current.ok, true);
  assert.equal(current.windows.rolling.percent, 53);
  assert.equal(current.windows.weekly.resetsAt, '2026-12-28T00:00:00.000Z');
  assert.equal(current.useBalance, false);
  const legacy = normalizeUsage({ rollingUsage: { percent: 150 }, weeklyUsage: { used: '25.55' }, monthlyUsage: { percent: -2, resetsAt: 'nope' }, useBalance: true });
  assert.equal(legacy.ok, true);
  assert.equal(legacy.windows.rolling.percent, 100);
  assert.equal(legacy.windows.weekly.percent, 25.6);
  assert.equal(legacy.windows.monthly.percent, 0);
  assert.equal(legacy.windows.monthly.resetsAt, null);
  assert.equal(legacy.useBalance, true);
  assert.equal(normalizeUsage({ usage: { rolling: { percent: 1 } } }).code, 'unexpected_payload');
});

test('normalizeCatalog keeps only safe pricing, plan limits and free metadata', () => {
  const models = normalizeCatalog(catalogPayload);
  assert.equal(models.length, 3);
  const ds = models[0];
  assert.equal(ds.monthlyUsage.go, 100);
  assert.equal(ds.monthlyUsage['go-plus'], 200);
  assert.equal(ds.monthlyUsage['go-teams'], undefined);
  assert.equal('api' in ds, false);
  assert.equal('owned_by' in ds, false);
  assert.deepEqual(ds.cost.text.input.cache, { read: 0.003 });
  assert.equal(models[1].name, 'grok-4.7');
  assert.equal(models[2].free, true);
  assert.equal(models[2].monthlyUsage, null);
  assert.equal(normalizeCatalog({ data: [{ id: 'x', cost: { text: {} } }] })[0].cost, null);
  assert.deepEqual(normalizeCatalog({ error: 'no' }), []);
});

test('equivalent credit converts official percentages with per-plan, per-model allowances', () => {
  const windows = normalizeUsage(usagePayload).windows;
  assert.equal(normalizePlan('go-plus'), 'go-plus');
  assert.equal(normalizePlan('Go Plus'), 'go-plus');
  assert.equal(normalizePlan('bogus'), 'go');
  const go = computeEquivalent(deepseek, 'go', windows);
  assert.equal(go.monthlyLimit, 100);
  assert.ok(Math.abs(go.remaining.rolling - 9.4) < 1e-9);
  assert.ok(Math.abs(go.remaining.weekly - 39.5) < 1e-9);
  assert.ok(Math.abs(go.remaining.monthly - 90) < 1e-9);
  assert.deepEqual(go.capacities, { rolling: 20, weekly: 50, monthly: 100 });

  const plus = computeEquivalent(deepseek, 'go-plus', windows);
  assert.equal(plus.planLabel, 'Go Plus');
  assert.equal(plus.monthlyLimit, 200);
  assert.ok(Math.abs(plus.remaining.rolling - 18.8) < 1e-9);
  assert.ok(Math.abs(plus.remaining.weekly - 79) < 1e-9);
  assert.ok(Math.abs(plus.remaining.monthly - 180) < 1e-9);

  // Allowances differ per model, not just per plan.
  assert.equal(computeEquivalent(grok, 'go', windows).monthlyLimit, 15);
  assert.equal(computeEquivalent(grok, 'go-plus', windows).monthlyLimit, 60);

  // A missing tier never borrows the other tier's allowance.
  const goOnly = { ...deepseek, monthlyUsage: { go: 100 } };
  assert.equal(computeEquivalent(goOnly, 'go-plus', windows).unavailable, true);

  const free = computeEquivalent(freeModel, 'go-plus', windows);
  assert.equal(free.free, true);
  assert.equal(free.unavailable, false);
  const noMeta = computeEquivalent({ id: 'x', name: 'x', monthlyUsage: null, cost: null, free: false }, 'go', windows);
  assert.equal(noMeta.unavailable, true);
  assert.equal(computeEquivalent(null, 'go', windows), null);
});

test('100 percent used yields zero remaining and uncapped percentages cannot go negative', () => {
  const full = computeEquivalent(deepseek, 'go', {
    rolling: { percent: 100 }, weekly: { percent: 100 }, monthly: { percent: 100 },
  });
  assert.deepEqual(full.remaining, { rolling: 0, weekly: 0, monthly: 0 });
  const over = computeEquivalent(deepseek, 'go', {
    rolling: { percent: 140 }, weekly: { percent: 0 }, monthly: { percent: 0 },
  });
  assert.equal(over.usedPercent.rolling, 100);
  assert.equal(over.remaining.rolling, 0);
});

test('priceUsage prices disjoint cache buckets and peak multipliers per request time', () => {
  const usage = { uncachedInputTokens: 1_000_000, cacheReadTokens: 1_000_000, cacheWriteTokens: 0, outputTokens: 1_000_000 };
  const offPeak = priceUsage(deepseek, usage, { time: Date.parse('2026-12-21T12:00:00Z') });
  assert.equal(offPeak.priced, true);
  assert.ok(Math.abs(offPeak.usd - 0.753) < 1e-12);
  assert.equal(offPeak.multipliersApplied, false);
  const peak = priceUsage(deepseek, usage, { time: Date.parse('2026-12-21T02:00:00Z') });
  assert.ok(Math.abs(peak.nominalUsd - 0.753) < 1e-12);
  assert.ok(Math.abs(peak.usd - 1.506) < 1e-12);
  assert.equal(peak.multipliersApplied, true);
  for (const iso of ['2026-12-21T07:30:00Z', '2026-12-25T02:00:00Z']) {
    const value = priceUsage(deepseek, usage, { time: Date.parse(iso) });
    assert.ok(Math.abs(value.usd - 1.506) < 1e-12, iso + ' should be peak');
  }
  for (const iso of ['2026-12-21T04:00:00Z', '2026-12-21T10:00:00Z', '2026-12-20T02:00:00Z', '2026-12-26T02:00:00Z']) {
    const value = priceUsage(deepseek, usage, { time: Date.parse(iso) });
    assert.ok(Math.abs(value.usd - 0.753) < 1e-12, iso + ' should be off-peak');
  }
});

test('context overrides switch input, cache-read and output tariffs together', () => {
  const time = Date.parse('2026-12-21T12:00:00Z');
  const small = priceUsage(grok, { uncachedInputTokens: 200_000, cacheReadTokens: 0, cacheWriteTokens: 0, outputTokens: 0 }, { time });
  assert.ok(Math.abs(small.usd - 0.4) < 1e-12);
  assert.equal(small.overrideApplied, false);
  const large = priceUsage(grok, { uncachedInputTokens: 100_000, cacheReadTokens: 100_001, cacheWriteTokens: 0, outputTokens: 0 }, { time });
  assert.equal(large.overrideApplied, true);
  assert.ok(Math.abs(large.nominalUsd - (0.4 + 0.100001)) < 1e-12);
  const output = priceUsage(grok, { uncachedInputTokens: 200_001, cacheReadTokens: 0, cacheWriteTokens: 0, outputTokens: 1_000_000 }, { time });
  assert.ok(Math.abs(output.nominalUsd - (0.800004 + 12)) < 1e-12);
});

test('cache write tariffs, fallback assumptions and unpriced models are explicit', () => {
  const ttlModel = { cost: { text: {
    input: { price: 1, cache: { read: 0.1, write: { '30m': 1.25, '12h': 2.5 } } },
    output: { price: 2 },
  } } };
  const write = priceUsage(ttlModel, { uncachedInputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 1_000_000, outputTokens: 0 }, { time: 0 });
  assert.ok(Math.abs(write.usd - 1.25) < 1e-12);
  assert.equal(write.approximateCacheWrite, true);
  const numModel = { cost: { text: { input: { price: 1, cache: { read: 0.1, write: 2 } }, output: { price: 2 } } } };
  const numbered = priceUsage(numModel, { cacheWriteTokens: 1_000_000 }, { time: 0 });
  assert.equal(numbered.usd, 2);
  assert.equal(numbered.approximateCacheWrite, false);
  const noCache = { cost: { text: { input: { price: 1 }, output: { price: 2 } } } };
  const fallback = priceUsage(noCache, { cacheReadTokens: 1_000_000, cacheWriteTokens: 1_000_000 }, { time: 0 });
  assert.equal(fallback.usd, 2);
  assert.deepEqual(fallback.assumptions, ['cache_read_at_input_rate', 'cache_write_at_input_rate']);
  assert.equal(priceUsage({ cost: null }, {}, { time: 0 }).priced, false);
  assert.equal(priceUsage({ cost: { text: { input: {} } } }, {}, { time: 0 }).reason, 'incomplete_pricing');
});

test('pricingSummary and matchesWhen expose catalogue metadata faithfully', () => {
  assert.deepEqual(pricingSummary(deepseek), { input: 0.15, cacheRead: 0.003, cacheWrite: null, output: 0.6, peakMultipliers: 1 });
  assert.equal(pricingSummary(null), null);
  assert.equal(matchesWhen({ utc_days: { in: ['mon'] } }, { time: Date.parse('2026-12-21T12:00:00Z') }), true);
  assert.equal(matchesWhen({ unknown: { in: ['x'] } }, { time: Date.now() }), false);
  assert.equal(matchesWhen(null, { time: Date.now() }), false);
});

test('analyzeConversation replaces same-attempt samples and adds retried/next-step attempts', () => {
  const events = [
    { type: 'session', id: 'ignored' },
    ev('step/start', Date.parse('2026-12-21T12:00:00Z'), { turn: 1, step: 1 }),
    ev('request/header', Date.parse('2026-12-21T12:00:01Z'), { header: { config: { provider: 'opencode-go', model: 'deepseek-v4.1-flash' } } }),
    message(1, 1, Date.parse('2026-12-21T12:00:02Z'), { inputTokens: 100, outputTokens: 10, cacheReadTokens: 900 }),
    // A later settlement for the same attempt replaces rather than adds.
    message(1, 1, Date.parse('2026-12-21T12:00:03Z'), { inputTokens: 120, outputTokens: 20, cacheReadTokens: 880 }),
    ev('llm/retry-started', Date.parse('2026-12-21T12:00:04Z'), { turn: 1, step: 1 }),
    ev('assistant/attempt', Date.parse('2026-12-21T12:00:05Z'), { turn: 1, step: 1, stream: [
      { type: 'chunk', chunk: { type: 'text-delta', text: 'x' } },
      { type: 'chunk', chunk: { type: 'usage', usage: { inputTokens: 50, outputTokens: 10, cacheReadTokens: 25, cacheWriteTokens: 5 } } },
    ] }),
    ev('step/start', Date.parse('2026-12-21T12:00:06Z'), { turn: 1, step: 2 }),
    ev('request/header', Date.parse('2026-12-21T12:00:07Z'), { header: { config: { provider: 'opencode-go', model: 'grok-4.7' } } }),
    ev('assistant/message', Date.parse('2026-12-21T12:00:08Z'), { turn: 1, step: 2, stream: [
      { type: 'chunk', chunk: { type: 'usage', usage: { inputTokens: 200, outputTokens: 30, cacheReadTokens: 1000 } } },
    ], message: { source: { kind: 'model', provider: 'opencode-go', model: 'grok-4.7' } } }),
  ];
  const analysis = analyzeConversation(events);
  assert.equal(analysis.attempts, 3);
  assert.deepEqual(analysis.totals, { uncachedInputTokens: 370, outputTokens: 60, cacheReadTokens: 1905, cacheWriteTokens: 5 });
  assert.equal(analysis.entries[0].time, Date.parse('2026-12-21T12:00:01Z'));
  assert.equal(analysis.entries[1].model, 'deepseek-v4.1-flash');
  assert.equal(analysis.entries[2].model, 'grok-4.7');
  assert.equal(analysis.entries[2].buckets.cacheWriteTokens, 0);
});

test('analyzeConversation ignores unrelated retry markers and handles missing attribution', () => {
  const events = [
    ev('request/header', 10, { header: { config: { provider: 'other', model: 'm' } } }),
    ev('step/start', 100, { turn: 1, step: 1 }),
    message(1, 1, 200, { inputTokens: 10, outputTokens: 1 }),
    ev('llm/retry-started', 300, { turn: 9, step: 9 }),
    message(1, 1, 400, { inputTokens: 12, outputTokens: 2 }),
    ev('step/start', 500, { turn: 2, step: 1 }),
    ev('assistant/attempt', 600, { turn: 2, step: 1, stream: [{ type: 'chunk', chunk: { type: 'usage', usage: { inputTokens: 5, outputTokens: 3 } } }] }),
  ];
  const analysis = analyzeConversation(events);
  assert.equal(analysis.attempts, 2);
  assert.equal(analysis.entries[0].buckets.uncachedInputTokens, 12);
  assert.equal(analysis.entries[0].provider, 'opencode-go');
  // Latest header predates step/start for turn 2, so no stale attribution is borrowed.
  assert.equal(analysis.entries[1].provider, null);
  assert.equal(analysis.entries[1].time, 500);
});

test('zero-token failed/retried attempts are ignored instead of reported as unpriced calls', () => {
  const t0 = Date.parse('2026-12-21T15:00:00Z');
  const zeroAttempt = ev('assistant/attempt', t0 + 2000, { turn: 5, step: 60, stream: [
    { type: 'chunk', chunk: { type: 'usage', usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 } } },
  ] });
  const settled = message(5, 60, t0 + 3000, { inputTokens: 5177, outputTokens: 205, cacheReadTokens: 259840 }, 'opencode-go', 'deepseek-v4.1-flash');
  const events = [
    ev('step/start', t0, { turn: 5, step: 60 }),
    ev('request/header', t0 + 1000, { header: { config: { provider: 'opencode-go', model: 'deepseek-v4.1-flash' } } }),
    zeroAttempt,
    ev('llm/retry-started', t0 + 2500, { turn: 5, step: 60 }),
    settled,
  ];
  const analysis = analyzeConversation(events);
  assert.equal(analysis.attempts, 1, 'the all-zero attempt is not a billable entry');
  assert.equal(analysis.entries.length, 1);
  assert.equal(analysis.entries[0].model, 'deepseek-v4.1-flash');
  assert.deepEqual(analysis.totals, { uncachedInputTokens: 5177, outputTokens: 205, cacheReadTokens: 259840, cacheWriteTokens: 0 });
  const summary = summarizeConversation(analysis, normalizeCatalog(catalogPayload));
  assert.equal(summary.attempts, 1);
  assert.equal(summary.cost.pricedAttempts, 1);
  assert.equal(summary.cost.unpricedAttempts, 0);
  assert.ok(summary.cost.usd > 0);
  const onlyZero = analyzeConversation([events[0], events[1], zeroAttempt]);
  assert.equal(onlyZero.attempts, 0);
  assert.deepEqual(onlyZero.totals, { uncachedInputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 });
});

test('summarizeConversation prices actual models, applies multipliers, and counts unpriced routes', () => {
  const events = [
    ev('step/start', Date.parse('2026-12-21T12:00:00Z'), { turn: 1, step: 1 }),
    ev('request/header', Date.parse('2026-12-21T12:00:01Z'), { header: { config: { provider: 'opencode-go', model: 'deepseek-v4.1-flash' } } }),
    message(1, 1, Date.parse('2026-12-21T12:00:02Z'), { inputTokens: 1_000_000, outputTokens: 1_000_000, cacheReadTokens: 1_000_000 }),
    ev('step/start', Date.parse('2026-12-21T12:00:03Z'), { turn: 1, step: 2 }),
    message(1, 2, Date.parse('2026-12-21T12:00:04Z'), { inputTokens: 0, outputTokens: 100, cacheReadTokens: 0 }, 'opencode', 'deepseek-v4.1-flash'),
  ];
  // The second call uses another provider that must not be priced with Go rates.
  const models = normalizeCatalog(catalogPayload);
  const summary = buildConversationSummary(events, models, { provider: 'opencode-go' });
  assert.equal(summary.ok, true);
  assert.equal(summary.attempts, 2);
  assert.equal(summary.cost.pricedAttempts, 1);
  assert.equal(summary.cost.unpricedAttempts, 1);
  assert.ok(Math.abs(summary.cost.usd - 0.753) < 1e-12);
  assert.equal(summary.cost.overridesApplied, 0);
  assert.ok(Math.abs(summary.cacheHitRate - 0.5) < 1e-12);
  assert.equal(summary.byModel.length, 2);
  const dsGroup = summary.byModel.find((group) => group.provider === 'opencode-go');
  assert.equal(dsGroup.name, 'DeepSeek V4.1 Flash 1214');
  assert.ok(Math.abs(dsGroup.usd - 0.753) < 1e-12);
  assert.equal(summary.byModel.find((group) => group.provider === 'opencode').usd, 0);

  // Peak pricing is applied at the request header time, not at the local wall clock.
  const peakEvents = [
    ev('step/start', Date.parse('2026-12-21T02:00:00Z'), { turn: 1, step: 1 }),
    ev('request/header', Date.parse('2026-12-21T02:00:01Z'), { header: { config: { provider: 'opencode-go', model: 'deepseek-v4.1-flash' } } }),
    message(1, 1, Date.parse('2026-12-21T02:00:09Z'), { inputTokens: 1_000_000, outputTokens: 1_000_000, cacheReadTokens: 1_000_000 }),
  ];
  const peak = summarizeConversation(analyzeConversation(peakEvents), models);
  assert.ok(Math.abs(peak.cost.usd - 1.506) < 1e-12);
  assert.equal(peak.cost.multipliersApplied, 1);
  assert.equal(peak.byModel[0].multipliersApplied, 1);
  assert.equal(peak.cost.overridesApplied, 0);

  // A chat can switch Go models mid-stream: each call uses its own request time and context tier.
  const mixedEvents = [
    ev('step/start', Date.parse('2026-12-21T02:00:00Z'), { turn: 2, step: 1 }),
    ev('request/header', Date.parse('2026-12-21T02:00:01Z'), { header: { config: { provider: 'opencode-go', model: 'deepseek-v4.1-flash' } } }),
    message(2, 1, Date.parse('2026-12-21T02:00:02Z'), { inputTokens: 1_000_000, outputTokens: 0, cacheReadTokens: 0 }),
    ev('step/start', Date.parse('2026-12-21T12:00:00Z'), { turn: 2, step: 2 }),
    ev('request/header', Date.parse('2026-12-21T12:00:01Z'), { header: { config: { provider: 'opencode-go', model: 'grok-4.7' } } }),
    message(2, 2, Date.parse('2026-12-21T12:00:02Z'), { inputTokens: 100_000, outputTokens: 0, cacheReadTokens: 100_001 }, 'opencode-go', 'grok-4.7'),
  ];
  const mixed = buildConversationSummary(mixedEvents, models);
  assert.equal(mixed.attempts, 2);
  assert.equal(mixed.cost.pricedAttempts, 2);
  assert.equal(mixed.cost.multipliersApplied, 1);
  assert.equal(mixed.cost.overridesApplied, 1, 'the long-context Grok call is counted as a tier override');
  assert.equal(mixed.byModel.find((group) => group.model === 'grok-4.7').overridesApplied, 1);
  assert.equal(mixed.byModel.find((group) => group.model === 'deepseek-v4.1-flash').overridesApplied, 0);
  assert.ok(Math.abs(mixed.cost.usd - 0.800001) < 1e-12);
  assert.ok(Math.abs(mixed.byModel.find((group) => group.model === 'deepseek-v4.1-flash').usd - 0.3) < 1e-12);
  assert.ok(Math.abs(mixed.byModel.find((group) => group.model === 'grok-4.7').usd - 0.500001) < 1e-12);

  // Missing cache tariffs fall back to input price and surface their counts to the UI.
  const plainModel = { id: 'plain-model', name: 'Plain Model', cost: { text: { input: { price: 1 }, output: { price: 2 } } }, monthlyUsage: { go: 10, 'go-plus': 20 }, free: false };
  const fallbackEvents = [
    ev('request/header', Date.parse('2026-12-21T12:00:00Z'), { header: { config: { provider: 'opencode-go', model: 'plain-model' } } }),
    message(1, 1, Date.parse('2026-12-21T12:00:01Z'), { inputTokens: 0, outputTokens: 0, cacheReadTokens: 100, cacheWriteTokens: 50 }, 'opencode-go', 'plain-model'),
  ];
  const fallback = summarizeConversation(analyzeConversation(fallbackEvents), [plainModel]);
  assert.ok(Math.abs(fallback.cost.usd - 0.00015) < 1e-12);
  assert.deepEqual(fallback.cost.assumptions, { cacheReadAtInputRate: 1, cacheWriteAtInputRate: 1 });
  assert.deepEqual(fallback.byModel[0].assumptions, { cacheReadAtInputRate: 1, cacheWriteAtInputRate: 1 });
  assert.equal(fallback.cost.overridesApplied, 0);
  assert.equal(fallback.cost.approximateCacheWrite, false);
});

const weekdayNonPeak = Date.parse('2026-12-21T12:00:00Z'); // Monday 12:00 UTC
const weekdayPeak = Date.parse('2026-12-21T02:00:00Z'); // Monday 02:00 UTC → DeepSeek ×2
const near = (actual, expected, tolerance = 1e-9) => assert.ok(Math.abs(actual - expected) <= tolerance * Math.max(1, Math.abs(expected)), `${actual} !~ ${expected}`);

test('weighted average token price uses historical mix, base prices by default and active peak/tier tariffs conditionally', () => {
  const history = { cacheReadTokens: 980, uncachedInputTokens: 0, cacheWriteTokens: 10, outputTokens: 10 };
  const base = weightedAverageTokenPrice(deepseek, history);
  assert.equal(base.priced, true);
  assert.equal(base.conditional, false);
  near(base.usdPerMillion, 0.01044, 1e-12);
  assert.deepEqual(base.assumptions, ['cache_write_at_input_rate']);
  const offPeak = weightedAverageTokenPrice(deepseek, history, { time: weekdayNonPeak, contextTokens: 10000 });
  assert.equal(offPeak.conditional, true);
  near(offPeak.usdPerMillion, 0.01044, 1e-12);
  assert.equal(offPeak.multipliersApplied, false);
  const peak = weightedAverageTokenPrice(deepseek, history, { time: weekdayPeak, contextTokens: 10000 });
  near(peak.usdPerMillion, 0.02088, 1e-12);
  assert.equal(peak.multiplier, 2);
  assert.equal(peak.multipliersApplied, true);
  near(peak.usdPerToken, 0.02088 / 1e6, 1e-12);

  const grokMix = { uncachedInputTokens: 800, cacheReadTokens: 0, cacheWriteTokens: 0, outputTokens: 200 };
  const grokBase = weightedAverageTokenPrice(grok, grokMix);
  near(grokBase.usdPerMillion, 2.8, 1e-12);
  const shortContext = weightedAverageTokenPrice(grok, grokMix, { time: weekdayNonPeak, contextTokens: 150000 });
  near(shortContext.usdPerMillion, 2.8, 1e-12);
  assert.equal(shortContext.overrideApplied, false);
  const longContext = weightedAverageTokenPrice(grok, grokMix, { time: weekdayNonPeak, contextTokens: 300000 });
  near(longContext.usdPerMillion, 5.6, 1e-12);
  assert.equal(longContext.overrideApplied, true);
  assert.equal(longContext.multiplier, 1);
  // Without a known next-request context, context tiers do not match; without time, nothing conditional applies.
  assert.equal(weightedAverageTokenPrice(grok, grokMix, { time: weekdayNonPeak }).overrideApplied, false);
  assert.equal(weightedAverageTokenPrice(deepseek, history, { contextTokens: 10000 }).multipliersApplied, false);
  // The MIX is historical, never fabricated for an empty sample.
  assert.equal(weightedAverageTokenPrice(deepseek, { cacheReadTokens: 0, uncachedInputTokens: 0, cacheWriteTokens: 0, outputTokens: 0 }).reason, 'no_tokens');
});

test('global usage groups paid Go attempts by provider+model, totals all token buckets and excludes free/other routes', () => {
  const entries = [
    { provider: 'opencode-go', model: 'deepseek-v4.1-flash', buckets: { cacheReadTokens: 900, uncachedInputTokens: 50, cacheWriteTokens: 30, outputTokens: 20 } },
    { provider: 'opencode-go', model: 'deepseek-v4.1-flash', buckets: { cacheReadTokens: 100, uncachedInputTokens: 40, cacheWriteTokens: 0, outputTokens: 60 } },
    { provider: 'opencode-go', model: 'grok-4.7', buckets: { cacheReadTokens: 0, uncachedInputTokens: 800, cacheWriteTokens: 0, outputTokens: 200 } },
    { provider: 'opencode-go', model: 'subq-savant-1.4-free', buckets: { cacheReadTokens: 0, uncachedInputTokens: 999999, cacheWriteTokens: 0, outputTokens: 1 } },
    { provider: 'volcengine', model: 'deepseek-v4.1-flash', buckets: { cacheReadTokens: 0, uncachedInputTokens: 777777, cacheWriteTokens: 0, outputTokens: 1 } },
  ];
  const stats = summarizeGlobalUsage(entries, [deepseek, grok, freeModel], { sessions: 4, skippedSessions: 1 });
  assert.equal(stats.ok, true);
  assert.equal(stats.attempts, 3);
  assert.equal(stats.totalTokens, 2200);
  assert.equal(stats.sessions, 4);
  assert.equal(stats.skippedSessions, 1);
  assert.deepEqual(stats.totals, { uncachedInputTokens: 890, cacheReadTokens: 1000, cacheWriteTokens: 30, outputTokens: 280 });
  near(stats.shares.cacheInput, 1000 / 2200, 1e-12);
  near(stats.shares.nonCacheInput, (890 + 30) / 2200, 1e-12);
  near(stats.shares.output, 280 / 2200, 1e-12);
  near(stats.shares.cacheInput + stats.shares.nonCacheInput + stats.shares.output, 1, 1e-12);
  assert.deepEqual(stats.models.map((group) => group.model), ['deepseek-v4.1-flash', 'grok-4.7']);
  const ds = stats.models[0];
  assert.equal(ds.attempts, 2);
  assert.equal(ds.totalTokens, 1200);
  near(ds.shares.cacheInput, 1000 / 1200, 1e-12);
  near(ds.shares.nonCacheInput, 120 / 1200, 1e-12);
  near(ds.shares.output, 80 / 1200, 1e-12);
  near(ds.avgPricePerMillionUsd, 0.0575, 1e-12);
  near(ds.avgPricePerTokenUsd, 5.75e-8, 1e-12);
  const grokStats = stats.models[1];
  assert.equal(grokStats.totalTokens, 1000);
  near(grokStats.avgPricePerMillionUsd, 2.8, 1e-12);
  // Different providers with the same model id never merge when another provider is requested.
  const alt = summarizeGlobalUsage(entries, [deepseek, grok, freeModel], { provider: 'volcengine' });
  assert.deepEqual(alt.models.map((group) => group.provider + '/' + group.model), ['volcengine/deepseek-v4.1-flash']);
  assert.equal(alt.totalTokens, 777778);
});

test('usable tokens use the selected model own mix, fall back to global mix on first use, and apply current conditions', () => {
  const entries = [
    { provider: 'opencode-go', model: 'deepseek-v4.1-flash', buckets: { cacheReadTokens: 900, uncachedInputTokens: 50, cacheWriteTokens: 30, outputTokens: 20 } },
    { provider: 'opencode-go', model: 'deepseek-v4.1-flash', buckets: { cacheReadTokens: 100, uncachedInputTokens: 40, cacheWriteTokens: 0, outputTokens: 60 } },
    { provider: 'opencode-go', model: 'grok-4.7', buckets: { cacheReadTokens: 0, uncachedInputTokens: 800, cacheWriteTokens: 0, outputTokens: 200 } },
  ];
  const stats = summarizeGlobalUsage(entries, [deepseek, grok, freeModel]);
  const zeroUsed = { rolling: { percent: 0 }, weekly: { percent: 0 }, monthly: { percent: 0 } };
  const dsEq = computeEquivalent(deepseek, 'go', zeroUsed);
  const normal = computeTokenAvailability(dsEq, deepseek, stats, { time: weekdayNonPeak, contextTokens: 10000 });
  assert.equal(normal.available, true);
  assert.equal(normal.mixSource, 'model');
  near(normal.avgPricePerMillionUsd, 0.0575, 1e-12);
  near(normal.tokens.rolling, 20 / 5.75e-8, 1e-9);
  near(normal.tokens.weekly, 50 / 5.75e-8, 1e-9);
  near(normal.tokens.monthly, 100 / 5.75e-8, 1e-9);
  assert.equal(normal.multipliersApplied, false);
  assert.equal(normal.overrideApplied, false);
  const peak = computeTokenAvailability(dsEq, deepseek, stats, { time: weekdayPeak, contextTokens: 10000 });
  assert.equal(peak.multipliersApplied, true);
  near(peak.avgPricePerMillionUsd, 0.115, 1e-12);
  near(peak.tokens.rolling, 20 / 1.15e-7, 1e-9);
  near(peak.tokens.rolling, normal.tokens.rolling / 2, 1e-9);

  const grokEq = computeEquivalent(grok, 'go', zeroUsed);
  const grokShort = computeTokenAvailability(grokEq, grok, stats, { time: weekdayNonPeak, contextTokens: 150000 });
  assert.equal(grokShort.mixSource, 'model');
  near(grokShort.avgPricePerMillionUsd, 2.8, 1e-12);
  near(grokShort.tokens.rolling, 3 / 2.8e-6, 1e-9);
  const grokLong = computeTokenAvailability(grokEq, grok, stats, { time: weekdayNonPeak, contextTokens: 300000 });
  assert.equal(grokLong.overrideApplied, true);
  near(grokLong.avgPricePerMillionUsd, 5.6, 1e-12);
  near(grokLong.tokens.rolling, 3 / 5.6e-6, 1e-9);

  const glm = { id: 'glm-no-history', name: 'GLM no history', type: 'chat', cost: { text: { input: { price: 1, cache: { read: 0.1 } }, output: { price: 2 } } }, monthlyUsage: { go: 100 }, free: false };
  const glmEq = computeEquivalent(glm, 'go', zeroUsed);
  const fallback = computeTokenAvailability(glmEq, glm, stats, { time: weekdayNonPeak, contextTokens: 1000 });
  assert.equal(fallback.available, true);
  assert.equal(fallback.mixSource, 'global');
  // Global raw totals: cacheRead 1000, uncached 890, cacheWrite 30, output 280.
  near(fallback.avgPricePerMillionUsd, (1000 * 0.1 + 890 * 1 + 30 * 1 + 280 * 2) / 2200, 1e-12);
  near(fallback.avgPricePerMillionUsd, 1580 / 2200, 1e-12);
  near(fallback.tokens.rolling, 20 / ((1580 / 2200) / 1e6), 1e-9);
  near(fallback.shares.output, 280 / 2200, 1e-12);
  assert.equal(computeTokenAvailability(glmEq, glm, summarizeGlobalUsage([], [glm])).reason, 'no_included_history');
  assert.equal(computeTokenAvailability(computeEquivalent(freeModel, 'go', zeroUsed), freeModel, stats), null);
});

test('excluded models stay out of all-model totals while their own selected-model estimate still uses own history; deletion baseline erases old usage', () => {
  const entries = [
    { provider: 'opencode-go', model: 'deepseek-v4.1-flash', buckets: { cacheReadTokens: 900, uncachedInputTokens: 50, cacheWriteTokens: 30, outputTokens: 20 } },
    { provider: 'opencode-go', model: 'deepseek-v4.1-flash', buckets: { cacheReadTokens: 100, uncachedInputTokens: 40, cacheWriteTokens: 0, outputTokens: 60 } },
    { provider: 'opencode-go', model: 'grok-4.7', buckets: { cacheReadTokens: 0, uncachedInputTokens: 800, cacheWriteTokens: 0, outputTokens: 200 } },
  ];
  const catalog = [deepseek, grok, freeModel];
  const dsKey = 'opencode-go/deepseek-v4.1-flash';
  const grokKey = 'opencode-go/grok-4.7';
  const zeroUsed = { rolling: { percent: 0 }, weekly: { percent: 0 }, monthly: { percent: 0 } };
  const glm = { id: 'glm-no-history', name: 'GLM no history', type: 'chat', cost: { text: { input: { price: 1, cache: { read: 0.1 } }, output: { price: 2 } } }, monthlyUsage: { go: 100 }, free: false };

  // Exclude DeepSeek from all-model totals. Its row remains available for its own selected usage.
  const excluded = summarizeGlobalUsage(entries, catalog, { exclusions: { [dsKey]: true } });
  assert.equal(excluded.models.length, 2);
  const dsRow = excluded.models.find((group) => group.key === dsKey);
  const grokRow = excluded.models.find((group) => group.key === grokKey);
  assert.equal(dsRow.excluded, true);
  assert.equal(dsRow.included, false);
  assert.equal(dsRow.totalTokens, 1200);
  assert.equal(grokRow.excluded, false);
  assert.equal(excluded.attempts, 1);
  assert.equal(excluded.totalTokens, 1000);
  near(excluded.shares.cacheInput, 0, 1e-12);
  near(excluded.shares.nonCacheInput, 0.8, 1e-12);
  near(excluded.shares.output, 0.2, 1e-12);

  // DeepSeek is selected and excluded: weighted price still uses DeepSeek's own 1200-token history.
  const dsEq = computeEquivalent(deepseek, 'go', zeroUsed);
  const dsOwn = computeTokenAvailability(dsEq, deepseek, excluded, { time: weekdayNonPeak, contextTokens: 10000 });
  assert.equal(dsOwn.available, true);
  assert.equal(dsOwn.mixSource, 'model');
  near(dsOwn.avgPricePerMillionUsd, 0.0575, 1e-12);
  near(dsOwn.tokens.rolling, 20 / 5.75e-8, 1e-9);
  near(dsOwn.shares.cacheInput, 1000 / 1200, 1e-12);

  // A model without history uses only INCLUDED models: here Grok's 80% uncached + 20% output mix at GLM prices.
  const glmEq = computeEquivalent(glm, 'go', zeroUsed);
  const glmFallback = computeTokenAvailability(glmEq, glm, excluded, { time: weekdayNonPeak, contextTokens: 1000 });
  assert.equal(glmFallback.available, true);
  assert.equal(glmFallback.mixSource, 'global');
  near(glmFallback.avgPricePerMillionUsd, 1.2, 1e-12);
  near(glmFallback.shares.output, 0.2, 1e-12);
  near(glmFallback.tokens.rolling, 20 / 1.2e-6, 1e-9);

  // Deleting DeepSeek snapshots its raw totals as a baseline: accumulated usage disappears everywhere.
  const dsRawTotal = { attempts: 2, buckets: { uncachedInputTokens: 90, cacheReadTokens: 1000, cacheWriteTokens: 30, outputTokens: 80 } };
  const deleted = summarizeGlobalUsage(entries, catalog, { baselines: { [dsKey]: dsRawTotal }, exclusions: { [dsKey]: true } });
  assert.deepEqual(deleted.models.map((group) => group.key), [grokKey]);
  assert.equal(deleted.totalTokens, 1000);
  assert.equal(deleted.attempts, 1);
  // Selected DeepSeek now has no own history, so fallback uses included Grok mix at DeepSeek prices.
  const dsFallback = computeTokenAvailability(dsEq, deepseek, deleted, { time: weekdayNonPeak, contextTokens: 10000 });
  assert.equal(dsFallback.mixSource, 'global');
  near(dsFallback.avgPricePerMillionUsd, (800 * 0.15 + 200 * 0.6) / 1000, 1e-12);
  near(dsFallback.tokens.rolling, 20 / 0.24e-6, 1e-9);

  // New usage after deletion starts accumulating again from the baseline; old history never reappears.
  const withNew = [...entries, { provider: 'opencode-go', model: 'deepseek-v4.1-flash', buckets: { uncachedInputTokens: 10, cacheReadTokens: 0, cacheWriteTokens: 0, outputTokens: 5 } }];
  const revived = summarizeGlobalUsage(withNew, catalog, { baselines: { [dsKey]: dsRawTotal } });
  const revivedDs = revived.models.find((group) => group.key === dsKey);
  assert.ok(revivedDs);
  assert.equal(revivedDs.attempts, 1);
  assert.equal(revivedDs.totalTokens, 15);
  assert.deepEqual(revivedDs.buckets, { uncachedInputTokens: 10, cacheReadTokens: 0, cacheWriteTokens: 0, outputTokens: 5 });
  assert.equal(revived.totalTokens, 1015);
  assert.equal(revived.attempts, 2);

  // Excluding every used model leaves no global fallback, but a selected model with own history still works.
  const bothExcluded = summarizeGlobalUsage(entries, catalog, { exclusions: { [dsKey]: true, [grokKey]: true } });
  assert.equal(bothExcluded.totalTokens, 0);
  assert.equal(bothExcluded.attempts, 0);
  assert.equal(bothExcluded.models.length, 2);
  assert.equal(computeTokenAvailability(dsEq, deepseek, bothExcluded, { time: weekdayNonPeak }).mixSource, 'model');
  assert.equal(computeTokenAvailability(glmEq, glm, bothExcluded).reason, 'no_included_history');
});

test('offline models keep their history and last-known pricing by default until explicitly excluded or deleted', () => {
  const oldModel = { id: 'retired-old', name: 'Retired Old', type: 'chat', free: false, cost: { text: { input: { price: 1, cache: { read: 0.1 } }, output: { price: 2 } } } };
  const retiredKey = 'opencode-go/retired-old';
  const entries = [
    { provider: 'opencode-go', model: 'deepseek-v4.1-flash', buckets: { cacheReadTokens: 900, uncachedInputTokens: 50, cacheWriteTokens: 30, outputTokens: 20 } },
    { provider: 'opencode-go', model: 'deepseek-v4.1-flash', buckets: { cacheReadTokens: 100, uncachedInputTokens: 40, cacheWriteTokens: 0, outputTokens: 60 } },
    { provider: 'opencode-go', model: 'grok-4.7', buckets: { cacheReadTokens: 0, uncachedInputTokens: 800, cacheWriteTokens: 0, outputTokens: 200 } },
    { provider: 'opencode-go', model: 'retired-old', buckets: { cacheReadTokens: 0, uncachedInputTokens: 500, cacheWriteTokens: 0, outputTokens: 0 } },
  ];
  const live = [deepseek, grok, freeModel];
  const offlineModels = { [retiredKey]: { model: oldModel, detectedAt: 123 } };
  const retained = summarizeGlobalUsage(entries, live, { offlineModels });
  assert.equal(retained.models.length, 3);
  const offline = retained.models.find((group) => group.key === retiredKey);
  assert.ok(offline);
  assert.equal(offline.offline, true);
  assert.equal(offline.excluded, false);
  assert.equal(offline.name, 'Retired Old');
  assert.equal(offline.totalTokens, 500);
  assert.equal(offline.attempts, 1);
  assert.equal(offline.priced, true, 'offline history still uses its last-known Go rates');
  assert.ok(Math.abs(offline.avgPricePerMillionUsd - 1) < 1e-12);
  assert.equal(retained.attempts, 4);
  assert.equal(retained.totalTokens, 2700, 'offline tokens remain in the all-model total by default');
  assert.equal(retained.models.find((group) => group.key === 'opencode-go/deepseek-v4.1-flash').offline, false);

  // Without a stored snapshot (already-retired history predating this plugin) tokens are still retained, only avg price is unknown.
  const unknownSnapshot = summarizeGlobalUsage(entries, live, { offlineModels: { [retiredKey]: { model: { id: 'retired-old', name: 'retired-old', free: false }, detectedAt: 1 } } });
  const unknownOffline = unknownSnapshot.models.find((group) => group.key === retiredKey);
  assert.equal(unknownOffline.offline, true);
  assert.equal(unknownOffline.totalTokens, 500);
  assert.equal(unknownOffline.priced, false);
  assert.equal(unknownSnapshot.totalTokens, 2700);

  // Explicit exclusion still works on an offline model; its own stats remain available for reference.
  const excluded = summarizeGlobalUsage(entries, live, { offlineModels, exclusions: { [retiredKey]: true } });
  assert.equal(excluded.totalTokens, 2200);
  assert.equal(excluded.attempts, 3);
  const excludedOffline = excluded.models.find((group) => group.key === retiredKey);
  assert.equal(excludedOffline.excluded, true);
  assert.equal(excludedOffline.offline, true);
  assert.equal(excludedOffline.totalTokens, 500);

  // Explicit deletion baseline still removes only that model's accumulated history.
  const deleted = summarizeGlobalUsage(entries, live, { offlineModels, baselines: { [retiredKey]: { attempts: 1, buckets: { cacheReadTokens: 0, uncachedInputTokens: 500, cacheWriteTokens: 0, outputTokens: 0 } } } });
  assert.deepEqual(deleted.models.map((group) => group.model).sort(), ['deepseek-v4.1-flash', 'grok-4.7']);
  assert.equal(deleted.totalTokens, 2200);
  assert.equal(deleted.attempts, 3);

  // A model back in the live catalogue is simply online again with the same retained history.
  const returned = summarizeGlobalUsage(entries, [deepseek, grok, oldModel, freeModel]);
  const onlineAgain = returned.models.find((group) => group.key === retiredKey);
  assert.equal(onlineAgain.offline, false);
  assert.equal(onlineAgain.priced, true);
  assert.equal(onlineAgain.totalTokens, 500);
  assert.equal(returned.totalTokens, 2700);
});

test('FX client rounds to two decimals, falls back to ECB rates and schedules Beijing 00:01', async () => {
  assert.equal(roundFxRate(6.708389), 6.71);
  assert.equal(roundFxRate('6.7038'), 6.7);
  assert.equal(roundFxRate('bad'), undefined);
  assert.equal(roundFxRate(0), undefined);
  // Beijing 23:59 is still before the next 00:01; exactly 00:01 schedules the following day.
  assert.equal(new Date(nextBeijingRefresh(Date.parse('2026-12-21T15:59:00Z'))).toISOString(), '2026-12-21T16:01:00.000Z');
  assert.equal(new Date(nextBeijingRefresh(Date.parse('2026-12-21T16:00:30Z'))).toISOString(), '2026-12-21T16:01:00.000Z');
  assert.equal(new Date(nextBeijingRefresh(Date.parse('2026-12-21T16:01:00Z'))).toISOString(), '2026-12-22T16:01:00.000Z');
  const primary = async (url) => {
    assert.ok(String(url).startsWith('https://open.er-api.com/'));
    return new Response(JSON.stringify({ result: 'success', time_last_update_unix: 1797811351, time_last_update_utc: 'Mon, 21 Dec 2026 00:02:31 +0000', base_code: 'USD', rates: { USD: 1, CNY: 6.708389 } }), { status: 200 });
  };
  const a = await fetchUsdCny(primary, 1000);
  assert.equal(a.ok, true);
  assert.equal(a.rate, 6.71);
  assert.equal(a.source, 'exchangerate-api');
  assert.equal(a.rateDate, '2026-12-21T00:02:31.000Z');
  const seen = [];
  const fallback = async (url) => {
    seen.push(String(url));
    if (String(url).includes('open.er-api.com')) return new Response('down', { status: 503 });
    return new Response(JSON.stringify({ amount: 1, base: 'USD', date: '2026-12-18', rates: { CNY: 6.7038 } }), { status: 200 });
  };
  const b = await fetchUsdCny(fallback, 1000);
  assert.equal(b.ok, true);
  assert.equal(b.rate, 6.7);
  assert.equal(b.source, 'frankfurter-ecb');
  assert.equal(b.rateDate, '2026-12-18');
  assert.equal(seen.length, 2);
  const c = await fetchUsdCny(async () => { throw new TypeError('offline'); }, 1000);
  assert.equal(c.ok, false);
  assert.equal(c.code, 'fx_unavailable');
});

test('FX retry backoff starts at 30s, doubles and caps at 10m', () => {
  const t0 = Date.parse('2026-12-21T05:00:00Z');
  assert.equal(FX_RETRY_BASE_MS, 30000);
  assert.equal(FX_RETRY_MAX_MS, 600000);
  assert.equal(nextFxRetry(t0, 0), t0 + 30000);
  assert.equal(nextFxRetry(t0, 1), t0 + 30000);
  assert.equal(nextFxRetry(t0, 2), t0 + 60000);
  assert.equal(nextFxRetry(t0, 3), t0 + 120000);
  assert.equal(nextFxRetry(t0, 4), t0 + 240000);
  assert.equal(nextFxRetry(t0, 5), t0 + 480000);
  assert.equal(nextFxRetry(t0, 6), t0 + 600000);
  assert.equal(nextFxRetry(t0, 99), t0 + 600000);
  assert.ok(nextFxRetry(t0, 1) < nextBeijingRefresh(t0), 'first retry is much sooner than the next Beijing 00:01');
});

function makeHarness(options = {}) {
  let route;
  const disposers = [];
  const events = options.events ?? [];
  const stateFile = options.config?.stateFile ?? join(tmpdir(), `ogce-test-${process.pid}-${randomUUID()}.json`);
  const ctx = {
    get(name) {
      if (name === 'credentials') return { resolve: async (ref) => options.key === undefined ? undefined : (ref === 'OPENCODE_GO_API_KEY' ? options.key : undefined) };
      if (name === 'sessions') return { get: (id) => id === 'session-test' ? { snapshotEvents: () => events } : undefined };
      if (name === 'sessionPersistence') return options.persistence;
      if (name === 'webServer') return { register(definition) { route = definition; return () => { route = undefined; }; } };
      return undefined;
    },
    inject(_deps, fn) { fn(ctx); },
    effect(fn) { const dispose = fn(); if (typeof dispose === 'function') disposers.push(dispose); return dispose; },
    logger: { warn() {} },
  };
  apply(ctx, { minIntervalMs: 2000, fxAutoRefresh: false, stateFile, ...(options.config ?? {}) });
  return { stateFile, getRoute: () => route, dispose: () => {
    for (const d of disposers.reverse()) d();
    if (options.keepState !== true) { try { rmSync(stateFile, { force: true }); } catch { /* optional test cleanup */ } }
  } };
}

function makeResponse() {
  return {
    statusCode: 0, headers: {}, body: undefined, parsed: undefined, destroyed: false, writableEnded: false, headersSent: false,
    setHeader(key, value) { this.headers[key.toLowerCase()] = value; },
    end(body) { this.body = body; this.writableEnded = true; if (typeof body === 'string') this.parsed = JSON.parse(body); },
  };
}

async function callRoute(route, method, url, body) {
  const res = makeResponse();
  const req = { method, url };
  if (body !== undefined) req.body = body;
  await route.handler(req, res);
  return res;
}

test('host route serves sanitized usage, catalogue, equivalent credit and conversation without leaking the key', async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), init });
    assert.equal(init.headers.authorization, 'Bearer test-secret-key');
    if (String(url).endsWith('/usage')) return new Response(JSON.stringify(usagePayload), { status: 200, headers: { 'content-type': 'application/json' } });
    if (String(url).endsWith('/models')) return new Response(JSON.stringify(catalogPayload), { status: 200, headers: { 'content-type': 'application/json' } });
    throw new Error('unexpected URL ' + url);
  };
  const events = [
    ev('step/start', Date.parse('2026-12-21T12:00:00Z'), { turn: 1, step: 1 }),
    ev('request/header', Date.parse('2026-12-21T12:00:01Z'), { header: { config: { provider: 'opencode-go', model: 'deepseek-v4.1-flash' } } }),
    message(1, 1, Date.parse('2026-12-21T12:00:02Z'), { inputTokens: 1_000_000, outputTokens: 1_000_000, cacheReadTokens: 1_000_000 }),
  ];
  const harness = makeHarness({ key: 'test-secret-key', events });
  try {
    assert.ok(harness.getRoute());
    assert.equal(harness.getRoute().kind, 'exact');
    assert.equal(harness.getRoute().path, '/opencode-go-credit.json');
    assert.equal(calls.length, 0, 'upstream is demand driven');
    const res = await callRoute(harness.getRoute(), 'GET', '/opencode-go-credit.json?sessionId=session-test&plan=go-plus&model=deepseek-v4.1-flash');
    assert.equal(res.statusCode, 200);
    assert.equal(res.headers['content-type'], 'application/json; charset=utf-8');
    assert.equal(res.headers['cache-control'], 'no-store');
    assert.equal(typeof res.parsed.now, 'number');
    assert.equal(res.parsed.snapshot.ok, true);
    assert.equal(res.parsed.snapshot.provider, 'opencode-go');
    assert.equal(res.parsed.snapshot.windows.rolling.percent, 53);
    assert.equal(res.parsed.snapshot.models.length, 3);
    assert.equal(res.parsed.snapshot.models[0].rates.input, 0.15);
    assert.equal(res.parsed.snapshot.refresh, undefined);
    assert.equal(res.parsed.equivalent.plan, 'go-plus');
    assert.equal(res.parsed.equivalent.monthlyLimit, 200);
    assert.ok(Math.abs(res.parsed.equivalent.remaining.rolling - 18.8) < 1e-9);
    assert.ok(Math.abs(res.parsed.equivalent.remaining.weekly - 79) < 1e-9);
    assert.ok(Math.abs(res.parsed.equivalent.remaining.monthly - 180) < 1e-9);
    assert.equal(res.parsed.conversation.ok, true);
    assert.equal(res.parsed.conversation.attempts, 1);
    assert.ok(Math.abs(res.parsed.conversation.cost.usd - 0.753) < 1e-12);
    assert.equal(res.parsed.conversation.totals.cacheReadTokens, 1_000_000);
    assert.equal(res.body.includes('test-secret-key'), false);
    assert.equal(res.body.includes('Bearer'), false);
    assert.equal(calls.length, 2);

    // Within the host rate-limit interval, normal polls share the cached reading.
    await callRoute(harness.getRoute(), 'GET', '/opencode-go-credit.json?sessionId=session-test&plan=go&model=deepseek-v4.1-flash');
    assert.equal(calls.length, 2);
    // Manual refresh bypasses the interval and recomputes for the chosen plan.
    const refreshed = await callRoute(harness.getRoute(), 'GET', '/opencode-go-credit.json?sessionId=session-test&plan=go&model=deepseek-v4.1-flash&refresh=1');
    assert.equal(calls.length, 4);
    assert.equal(refreshed.parsed.equivalent.plan, 'go');
    assert.ok(Math.abs(refreshed.parsed.equivalent.remaining.monthly - 90) < 1e-9);

    const head = await callRoute(harness.getRoute(), 'HEAD', '/opencode-go-credit.json');
    assert.equal(head.statusCode, 200);
    assert.equal(head.body, undefined);
    const post = await callRoute(harness.getRoute(), 'POST', '/opencode-go-credit.json', {});
    assert.equal(post.statusCode, 400);
    assert.equal(post.parsed.code, 'invalid_request');
    const put = await callRoute(harness.getRoute(), 'PUT', '/opencode-go-credit.json');
    assert.equal(put.statusCode, 405);
    assert.equal(put.headers.allow, 'GET, HEAD, POST');
    const unknown = await callRoute(harness.getRoute(), 'GET', '/opencode-go-credit.json?sessionId=missing&plan=go&model=no-such-model');
    assert.equal(unknown.parsed.conversation.code, 'session_unavailable');
    assert.equal(unknown.parsed.equivalent, null);
  } finally {
    globalThis.fetch = originalFetch;
    harness.dispose();
  }
});

test('host keeps the last good snapshot on transient failures and clears it on access errors', async () => {
  const originalFetch = globalThis.fetch;
  let mode = 'ok';
  const calls = [];
  const okFetch = async (url) => {
    if (mode === 'ok' || mode === 'network') {
      if (mode === 'network') throw new TypeError('offline');
      if (String(url).endsWith('/usage')) return new Response(JSON.stringify(usagePayload), { status: 200 });
      return new Response(JSON.stringify(catalogPayload), { status: 200 });
    }
    if (mode === 'expired') return new Response(JSON.stringify({ error: { code: 'api_key_expired' } }), { status: 401 });
    if (mode === 'forbidden') return new Response(JSON.stringify({ error: { type: 'EntitlementError' } }), { status: 403 });
    return new Response('bad', { status: 500 });
  };
  globalThis.fetch = async (url, init) => { calls.push(String(url)); return okFetch(url, init); };
  const harness = makeHarness({ key: 'k', config: { minIntervalMs: 2000 } });
  try {
    const first = await callRoute(harness.getRoute(), 'GET', '/opencode-go-credit.json?plan=go&model=deepseek-v4.1-flash');
    assert.equal(first.parsed.snapshot.ok, true);
    assert.equal(first.parsed.refreshError, null);
    assert.equal(calls.length, 2);

    mode = 'network';
    const stale = await callRoute(harness.getRoute(), 'GET', '/opencode-go-credit.json?plan=go&model=deepseek-v4.1-flash&refresh=1');
    assert.equal(stale.parsed.snapshot.ok, true);
    assert.equal(stale.parsed.snapshot.windows.rolling.percent, 53);
    assert.equal(stale.parsed.refreshError, 'network_error');
    assert.equal(stale.parsed.equivalent.remaining.monthly, 90);

    mode = 'expired';
    const expired = await callRoute(harness.getRoute(), 'GET', '/opencode-go-credit.json?plan=go&model=deepseek-v4.1-flash&refresh=1');
    assert.equal(expired.parsed.snapshot.ok, false);
    assert.equal(expired.parsed.snapshot.code, 'key_expired');
    assert.equal(expired.parsed.snapshot.source, 'credential');
    assert.equal(expired.parsed.equivalent, null);
    assert.equal(expired.parsed.refreshError, null);

    mode = 'forbidden';
    const forbidden = await callRoute(harness.getRoute(), 'GET', '/opencode-go-credit.json?plan=go&model=deepseek-v4.1-flash&refresh=1');
    assert.equal(forbidden.parsed.snapshot.code, 'no_subscription');

    mode = 'error';
    const serverError = await callRoute(harness.getRoute(), 'GET', '/opencode-go-credit.json?plan=go&model=deepseek-v4.1-flash&refresh=1');
    assert.equal(serverError.parsed.snapshot.code, 'http_error');
  } finally {
    globalThis.fetch = originalFetch;
    harness.dispose();
  }
});

test('host reports a missing key without calling upstream', async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls += 1; throw new Error('must not fetch'); };
  const harness = makeHarness({ config: { provider: '__ogce_no_provider__', credentialRef: '__OGCE_NO_KEY__' } });
  try {
    const res = await callRoute(harness.getRoute(), 'GET', '/opencode-go-credit.json');
    assert.equal(res.parsed.snapshot.ok, false);
    assert.equal(res.parsed.snapshot.code, 'not_configured');
    assert.equal(res.parsed.conversation, null);
    assert.equal(calls, 0);
  } finally {
    globalThis.fetch = originalFetch;
    harness.dispose();
  }
});

test('host refreshes FX manually, keeps the last successful rate on failure and rounds to two decimals', async () => {
  const originalFetch = globalThis.fetch;
  let fxMode = 'ok';
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.includes('open.er-api.com')) {
      if (fxMode !== 'ok') return new Response('down', { status: 503 });
      return new Response(JSON.stringify({ result: 'success', time_last_update_unix: 1797811351, base_code: 'USD', rates: { CNY: 6.708389 } }), { status: 200 });
    }
    if (u.includes('api.frankfurter.app')) return new Response('down', { status: 503 });
    if (u.endsWith('/usage')) return new Response(JSON.stringify(usagePayload), { status: 200 });
    if (u.endsWith('/models')) return new Response(JSON.stringify(catalogPayload), { status: 200 });
    throw new Error('unexpected URL ' + u);
  };
  const harness = makeHarness({ key: 'k' });
  try {
    const first = await callRoute(harness.getRoute(), 'GET', '/opencode-go-credit.json?plan=go&model=deepseek-v4.1-flash&fxRefresh=1');
    assert.equal(first.parsed.fx.ok, true);
    assert.equal(first.parsed.fx.rate, 6.71);
    assert.equal(first.parsed.fx.source, 'exchangerate-api');
    assert.equal(first.parsed.fx.error, null);
    assert.ok(first.parsed.fx.nextRefreshAtMs > first.parsed.fx.updatedAtMs);
    fxMode = 'fail';
    const stale = await callRoute(harness.getRoute(), 'GET', '/opencode-go-credit.json?plan=go&model=deepseek-v4.1-flash&fxRefresh=1');
    assert.equal(stale.parsed.fx.ok, true, 'last successful rate remains usable');
    assert.equal(stale.parsed.fx.rate, 6.71);
    assert.equal(stale.parsed.fx.error, 'fx_unavailable');
    assert.equal(stale.parsed.fx.updatedAtMs, first.parsed.fx.updatedAtMs);
  } finally {
    globalThis.fetch = originalFetch;
    harness.dispose();
  }
});

test('host retries failed FX with backoff and recovers on a normal request', async () => {
  const originalFetch = globalThis.fetch;
  const realDateNow = Date.now;
  const t0 = Date.parse('2026-12-21T05:00:00Z');
  let now = t0;
  Date.now = () => now;
  let fxMode = 'fail';
  let fxAttempts = 0;
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.includes('open.er-api.com')) {
      fxAttempts += 1;
      if (fxMode !== 'ok') return new Response('down', { status: 503 });
      return new Response(JSON.stringify({ result: 'success', time_last_update_unix: 1797811351, base_code: 'USD', rates: { CNY: 6.708389 } }), { status: 200 });
    }
    if (u.includes('api.frankfurter.app')) return new Response('down', { status: 503 });
    if (u.endsWith('/usage')) return new Response(JSON.stringify(usagePayload), { status: 200 });
    if (u.endsWith('/models')) return new Response(JSON.stringify(catalogPayload), { status: 200 });
    throw new Error('unexpected URL ' + u);
  };
  const harness = makeHarness({ key: 'k', config: { fxAutoRefresh: true } });
  try {
    // Startup fetch fails: keep CNY unavailable, but schedule a short retry instead of waiting until 00:01.
    const first = await callRoute(harness.getRoute(), 'GET', '/opencode-go-credit.json?plan=go&model=deepseek-v4.1-flash');
    assert.equal(first.parsed.fx.ok, false);
    assert.equal(first.parsed.fx.error, 'fx_unavailable');
    assert.equal(first.parsed.fx.nextRefreshAtMs, t0 + 30000);
    assert.equal(fxAttempts, 1);

    // A normal poll before the retry deadline must not hammer the FX providers.
    fxMode = 'ok';
    now = t0 + 10000;
    const beforeRetry = await callRoute(harness.getRoute(), 'GET', '/opencode-go-credit.json?plan=go&model=deepseek-v4.1-flash');
    assert.equal(beforeRetry.parsed.fx.ok, false);
    assert.equal(fxAttempts, 1);

    // The next failure doubles the delay: 30s -> 60s.
    fxMode = 'fail';
    now = t0 + 30000;
    const second = await callRoute(harness.getRoute(), 'GET', '/opencode-go-credit.json?plan=go&model=deepseek-v4.1-flash');
    assert.equal(second.parsed.fx.ok, false);
    assert.equal(second.parsed.fx.error, 'fx_unavailable');
    assert.equal(second.parsed.fx.nextRefreshAtMs, now + 60000);
    assert.equal(fxAttempts, 2);

    // Once the provider recovers, an ordinary poll at the retry deadline restores CNY and resets the daily schedule.
    fxMode = 'ok';
    now = second.parsed.fx.nextRefreshAtMs;
    const recovered = await callRoute(harness.getRoute(), 'GET', '/opencode-go-credit.json?plan=go&model=deepseek-v4.1-flash');
    assert.equal(recovered.parsed.fx.ok, true);
    assert.equal(recovered.parsed.fx.rate, 6.71);
    assert.equal(recovered.parsed.fx.error, null);
    assert.equal(recovered.parsed.fx.nextRefreshAtMs, nextBeijingRefresh(now));
    assert.ok(recovered.parsed.fx.nextRefreshAtMs > now + 3600000);
    assert.equal(fxAttempts, 3);

    // A later outage keeps the last good rate and starts backoff again from 30s (failure count was reset).
    fxMode = 'fail';
    now += 1000;
    const stale = await callRoute(harness.getRoute(), 'GET', '/opencode-go-credit.json?plan=go&model=deepseek-v4.1-flash&fxRefresh=1');
    assert.equal(stale.parsed.fx.ok, true);
    assert.equal(stale.parsed.fx.rate, 6.71);
    assert.equal(stale.parsed.fx.error, 'fx_unavailable');
    assert.equal(stale.parsed.fx.nextRefreshAtMs, now + 30000);
  } finally {
    Date.now = realDateNow;
    globalThis.fetch = originalFetch;
    harness.dispose();
  }
});

test('host folds all persisted sessions, skips fork-inherited attempts and rescans only changed sessions', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    if (String(url).endsWith('/usage')) return new Response(JSON.stringify(usagePayload), { status: 200 });
    if (String(url).endsWith('/models')) return new Response(JSON.stringify(catalogPayload), { status: 200 });
    throw new Error('unexpected URL ' + url);
  };
  const seqEv = (type, time, data, seq) => ({ ...ev(type, time, data), seq });
  const seqMsg = (turn, step, time, usage, seq) => ({ ...message(turn, step, time, usage), seq });
  const t0 = Date.parse('2026-12-21T12:00:00Z');
  const mainEvent = seqMsg(1, 1, t0 + 2000, { inputTokens: 100, outputTokens: 10, cacheReadTokens: 200, cacheWriteTokens: 20 }, 1);
  const mainEvents = [seqEv('step/start', t0, { turn: 1, step: 1 }, 0), mainEvent];
  const forkOwn = seqMsg(2, 1, t0 + 5000, { inputTokens: 5, outputTokens: 1, cacheReadTokens: 10, cacheWriteTokens: 0 }, 3);
  const forkEvents = [mainEvents[0], mainEvents[1], seqEv('step/start', t0 + 4000, { turn: 2, step: 1 }, 2), forkOwn];
  let forkRevision = 'f1';
  const opened = [];
  const persistence = {
    list: async () => [
      { header: { id: 'session-main', isSeeded: false }, revision: 'm1' },
      { header: { id: 'session-fork', isSeeded: true }, revision: forkRevision },
    ],
    open: async (id) => {
      opened.push(id);
      return {
        header: { id, isSeeded: id === 'session-fork' },
        inheritedEventCount: id === 'session-fork' ? 2 : 0,
        read: async () => ({ events: id === 'session-main' ? mainEvents : forkEvents }),
        close: async () => {},
      };
    },
  };
  const harness = makeHarness({ key: 'k', persistence });
  try {
    const url = '/opencode-go-credit.json?plan=go&model=deepseek-v4.1-flash&contextTokens=25000';
    const first = await callRoute(harness.getRoute(), 'GET', url);
    assert.equal(first.parsed.globalUsage.ok, true);
    assert.equal(first.parsed.globalUsage.sessions, 2);
    assert.equal(first.parsed.globalUsage.attempts, 2, 'fork-inherited attempt is not double-counted');
    assert.equal(first.parsed.globalUsage.totalTokens, 330 + 16);
    assert.equal(first.parsed.globalUsage.totals.cacheWriteTokens, 20);
    assert.deepEqual(first.parsed.globalUsage.models.map((group) => group.model), ['deepseek-v4.1-flash']);
    assert.equal(first.parsed.globalUsage.models[0].attempts, 2);
    assert.equal(first.parsed.globalUsage.models[0].totalTokens, 346);
    assert.equal(first.parsed.tokenAvailability.available, true);
    assert.equal(first.parsed.tokenAvailability.mixSource, 'model');
    const avg = first.parsed.tokenAvailability.avgPricePerMillionUsd;
    const expectedAvg = (210 * 0.003 + 105 * 0.15 + 20 * 0.15 + 11 * 0.6) / 346;
    // At a peak instant the catalogue multiplier is applied to the weighted base price.
    const factor = first.parsed.tokenAvailability.multiplier;
    assert.ok(factor === 1 || factor === 2);
    near(avg, expectedAvg * factor, 1e-12);
    near(first.parsed.tokenAvailability.tokens.rolling, first.parsed.equivalent.remaining.rolling / (avg / 1e6), 1e-9);
    near(first.parsed.tokenAvailability.tokens.weekly, first.parsed.equivalent.remaining.weekly / (avg / 1e6), 1e-9);
    near(first.parsed.tokenAvailability.tokens.monthly, first.parsed.equivalent.remaining.monthly / (avg / 1e6), 1e-9);
    assert.deepEqual(opened, ['session-main', 'session-fork']);

    // Same revisions: list() is cheap and neither unchanged session is reopened.
    const second = await callRoute(harness.getRoute(), 'GET', url);
    assert.equal(second.parsed.globalUsage.totalTokens, 346);
    assert.deepEqual(opened, ['session-main', 'session-fork']);

    // Only the fork changed: append one new own turn and bump only its revision.
    forkEvents.push(seqEv('step/start', t0 + 8000, { turn: 3, step: 1 }, 4));
    forkEvents.push(seqMsg(3, 1, t0 + 9000, { inputTokens: 20, outputTokens: 2, cacheReadTokens: 30, cacheWriteTokens: 0 }, 5));
    forkRevision = 'f2';
    const third = await callRoute(harness.getRoute(), 'GET', url);
    assert.deepEqual(opened, ['session-main', 'session-fork', 'session-fork']);
    assert.equal(third.parsed.globalUsage.attempts, 3);
    assert.equal(third.parsed.globalUsage.totalTokens, 346 + 52);
    assert.equal(third.parsed.globalUsage.models[0].attempts, 3);
    assert.equal(third.parsed.snapshot.windows.rolling.percent, 53);
  } finally {
    globalThis.fetch = originalFetch;
    harness.dispose();
  }
});

test('host retains offline/updated models with last-known pricing, notifies once, persists exclusions/deletions and clears offline when a model returns', async () => {
  const originalFetch = globalThis.fetch;
  const retiredDef = {
    id: 'retired-old', name: 'Retired Old', type: 'chat',
    cost: { text: { input: { price: 1, cache: { read: 0.1 } }, output: { price: 2 } } },
    go: { monthly_usage: { go: 10, 'go-plus': 20, 'go-teams': 12 } },
  };
  let currentCatalog = { object: 'list', data: [...catalogPayload.data, retiredDef] };
  globalThis.fetch = async (url) => {
    if (String(url).endsWith('/usage')) return new Response(JSON.stringify(usagePayload), { status: 200 });
    if (String(url).endsWith('/models')) return new Response(JSON.stringify(currentCatalog), { status: 200 });
    throw new Error('unexpected URL ' + url);
  };
  const stateFile = join(tmpdir(), `ogce-state-${process.pid}-${randomUUID()}.json`);
  let revision = 'r1';
  const t0 = Date.parse('2026-12-21T12:00:00Z');
  const events = [
    message(1, 1, t0 + 1000, { inputTokens: 100, outputTokens: 100, cacheReadTokens: 1000 }, 'opencode-go', 'deepseek-v4.1-flash'),
    message(2, 1, t0 + 2000, { inputTokens: 800, outputTokens: 200, cacheReadTokens: 0, cacheWriteTokens: 0 }, 'opencode-go', 'grok-4.7'),
    message(3, 1, t0 + 3000, { inputTokens: 500, outputTokens: 0, cacheReadTokens: 0 }, 'opencode-go', 'retired-old'),
    message(4, 1, t0 + 4000, { inputTokens: 5, outputTokens: 0, cacheReadTokens: 0 }, 'opencode-go', 'subq-savant-1.4-free'),
  ];
  const persistence = {
    list: async () => [{ header: { id: 'session-stats', isSeeded: false }, revision }],
    open: async (id) => ({ header: { id, isSeeded: false }, inheritedEventCount: 0, read: async () => ({ events }), close: async () => {} }),
  };
  const dsKey = 'opencode-go/deepseek-v4.1-flash';
  const grokKey = 'opencode-go/grok-4.7';
  const retiredKey = 'opencode-go/retired-old';
  const url = '/opencode-go-credit.json?plan=go&model=deepseek-v4.1-flash';
  let firstHarness;
  let secondHarness;
  try {
    firstHarness = makeHarness({ key: 'k', persistence, config: { stateFile }, keepState: true });
    const route = firstHarness.getRoute();
    // Initial live catalogue includes retired-old; all three paid models are online and counted.
    const first = await callRoute(route, 'GET', url);
    assert.equal(first.parsed.globalUsage.ok, true);
    assert.equal(first.parsed.globalUsage.attempts, 3);
    assert.equal(first.parsed.globalUsage.totalTokens, 2700);
    assert.deepEqual(first.parsed.globalUsage.models.map((group) => group.model), ['deepseek-v4.1-flash', 'grok-4.7', 'retired-old']);
    assert.equal(first.parsed.globalUsage.models.find((group) => group.key === retiredKey).offline, false);
    assert.deepEqual(first.parsed.notices, []);

    // Model disappears from the live catalogue: keep its token stats, mark offline, notify once.
    currentCatalog = catalogPayload;
    const offline = await callRoute(route, 'GET', url + '&refresh=1');
    assert.equal(offline.parsed.snapshot.models.some((model) => model.id === 'retired-old'), false);
    assert.equal(offline.parsed.globalUsage.ok, true);
    assert.equal(offline.parsed.globalUsage.attempts, 3, 'offline model stays counted by default');
    assert.equal(offline.parsed.globalUsage.totalTokens, 2700, 'offline model token total is retained');
    const retiredOffline = offline.parsed.globalUsage.models.find((group) => group.key === retiredKey);
    assert.ok(retiredOffline, 'offline model stays in the stats list');
    assert.equal(retiredOffline.offline, true);
    assert.equal(retiredOffline.excluded, false);
    assert.equal(retiredOffline.totalTokens, 500);
    assert.equal(retiredOffline.attempts, 1);
    assert.equal(retiredOffline.name, 'Retired Old');
    assert.equal(retiredOffline.priced, true, 'last-known Go tariff snapshot still prices history');
    assert.ok(retiredOffline.avgPricePerMillionUsd > 0);
    assert.equal(offline.parsed.notices.length, 1);
    assert.equal(offline.parsed.notices[0].type, 'offline');
    assert.deepEqual(offline.parsed.notices[0].labels, ['Retired Old']);
    assert.equal(offline.parsed.tokenAvailability.available, true);
    assert.equal(offline.parsed.tokenAvailability.mixSource, 'model');

    const ack1 = await callRoute(route, 'POST', url, { action: 'ackNotice', id: offline.parsed.notices[0].id });
    assert.equal(ack1.statusCode, 200);
    assert.deepEqual(ack1.parsed.notices, []);
    const stable = await callRoute(route, 'GET', url + '&refresh=1');
    assert.deepEqual(stable.parsed.notices, [], 'offline notice is queued only once');
    assert.equal(stable.parsed.globalUsage.models.find((group) => group.key === retiredKey).offline, true);

    // Excluding DeepSeek from totals keeps offline retired-old included: 1000 + 500 = 1500.
    const excluded = await callRoute(route, 'POST', url, { action: 'setExcluded', key: dsKey, excluded: true });
    assert.equal(excluded.statusCode, 200);
    assert.equal(excluded.parsed.globalUsage.totalTokens, 1500);
    assert.equal(excluded.parsed.globalUsage.attempts, 2);
    const excludedDs = excluded.parsed.globalUsage.models.find((group) => group.key === dsKey);
    assert.equal(excludedDs.excluded, true);
    assert.equal(excludedDs.totalTokens, 1200);
    // Excluded DeepSeek selected in this chat: still priced from its own effective history.
    assert.equal(excluded.parsed.tokenAvailability.available, true);
    assert.equal(excluded.parsed.tokenAvailability.mixSource, 'model');

    // Manual deletion of Grok still removes its accumulated stats and sends a deletion notice.
    const deleted = await callRoute(route, 'POST', url, { action: 'deleteModel', key: grokKey });
    assert.equal(deleted.statusCode, 200);
    assert.deepEqual(deleted.parsed.globalUsage.models.map((group) => group.model).sort(), ['deepseek-v4.1-flash', 'retired-old']);
    assert.equal(deleted.parsed.globalUsage.totalTokens, 500, 'only offline retired-old remains included after DeepSeek excluded + Grok deleted');
    assert.equal(deleted.parsed.globalUsage.attempts, 1);
    assert.equal(deleted.parsed.notices.length, 1);
    assert.equal(deleted.parsed.notices[0].type, 'deleted');
    assert.deepEqual(deleted.parsed.notices[0].labels, ['grok-4.7']);
    // DeepSeek exclusion survives but does not stop its own history from pricing selected DeepSeek.
    assert.equal(deleted.parsed.tokenAvailability.mixSource, 'model');
    assert.ok(deleted.parsed.tokenAvailability.avgPricePerMillionUsd > 0);
    const ack2 = await callRoute(route, 'POST', url, { action: 'ackNotice', id: deleted.parsed.notices[0].id });
    assert.deepEqual(ack2.parsed.notices, []);
    const badDelete = await callRoute(route, 'POST', url, { action: 'deleteModel', key: 'opencode-go/not-found' });
    assert.equal(badDelete.statusCode, 400);
    assert.equal(badDelete.parsed.code, 'model_not_found');

    // New DeepSeek + Grok usage arrives; deletion baseline only hides Grok's old 1000 tokens.
    events.push(message(5, 1, t0 + 5000, { inputTokens: 10, outputTokens: 5, cacheReadTokens: 0 }, 'opencode-go', 'deepseek-v4.1-flash'));
    events.push(message(6, 1, t0 + 6000, { inputTokens: 20, outputTokens: 10, cacheReadTokens: 0 }, 'opencode-go', 'grok-4.7'));
    revision = 'r2';
    firstHarness.dispose();
    firstHarness = undefined;

    secondHarness = makeHarness({ key: 'k', persistence, config: { stateFile }, keepState: true });
    const reloaded = await callRoute(secondHarness.getRoute(), 'GET', url);
    assert.deepEqual(reloaded.parsed.notices, [], 'acknowledged offline/deleted notices stay acknowledged after reload');
    assert.equal(reloaded.parsed.globalUsage.models.length, 3, 'offline model still listed after reload');
    const reloadedRetired = reloaded.parsed.globalUsage.models.find((group) => group.key === retiredKey);
    assert.equal(reloadedRetired.offline, true, 'offline mark persists on disk');
    assert.equal(reloadedRetired.priced, true, 'last-known tariff snapshot persists on disk');
    assert.equal(reloadedRetired.totalTokens, 500);
    const reloadedDs = reloaded.parsed.globalUsage.models.find((group) => group.key === dsKey);
    assert.equal(reloadedDs.excluded, true, 'exclusion persists on disk');
    assert.equal(reloadedDs.attempts, 2);
    assert.equal(reloadedDs.totalTokens, 1215);
    const reloadedGrok = reloaded.parsed.globalUsage.models.find((group) => group.key === grokKey);
    assert.equal(reloadedGrok.attempts, 1, 'only post-deletion Grok usage is effective');
    assert.equal(reloadedGrok.totalTokens, 30);
    assert.equal(reloaded.parsed.globalUsage.totalTokens, 500 + 30, 'offline retired-old + new Grok included; excluded DeepSeek omitted');
    assert.equal(reloaded.parsed.globalUsage.attempts, 2);
    assert.equal(reloaded.parsed.tokenAvailability.mixSource, 'model');
    // Excluded DeepSeek still uses its own full history; only its exclusion changes aggregate totals.
    assert.ok(Math.abs(reloaded.parsed.tokenAvailability.shares.cacheInput - 1000 / 1215) < 1e-12);
    assert.ok(Math.abs(reloaded.parsed.tokenAvailability.shares.output - 105 / 1215) < 1e-12);

    // The model returns to the live catalogue: offline mark clears silently, stats and totals stay.
    currentCatalog = { object: 'list', data: [...catalogPayload.data, retiredDef] };
    const returned = await callRoute(secondHarness.getRoute(), 'GET', url + '&refresh=1');
    assert.deepEqual(returned.parsed.notices, []);
    const returnedRetired = returned.parsed.globalUsage.models.find((group) => group.key === retiredKey);
    assert.equal(returnedRetired.offline, false);
    assert.equal(returnedRetired.totalTokens, 500);
    assert.equal(returned.parsed.globalUsage.totalTokens, 530);
    assert.equal(returned.parsed.globalUsage.attempts, 2);

    const included = await callRoute(secondHarness.getRoute(), 'POST', url, { action: 'setExcluded', key: dsKey, excluded: false });
    assert.equal(included.parsed.globalUsage.attempts, 4);
    assert.equal(included.parsed.globalUsage.totalTokens, 1215 + 500 + 30);
    assert.equal(included.parsed.globalUsage.models.find((group) => group.key === dsKey).excluded, false);
    assert.equal(included.parsed.globalUsage.models.every((group) => group.offline === false), true);
  } finally {
    globalThis.fetch = originalFetch;
    firstHarness?.dispose();
    secondHarness?.dispose();
    try { rmSync(stateFile, { force: true }); } catch { /* cleanup */ }
  }
});

