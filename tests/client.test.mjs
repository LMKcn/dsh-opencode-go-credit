import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const code = await readFile(new URL('../client.js', import.meta.url), 'utf8');
const manifest = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
let registration;
const sandbox = { window: { __ModuleLoader__: { load(definition) { registration = definition; } } }, console };
vm.runInNewContext(code, sandbox, { filename: 'client.js' });
// Tiny React element/hook stub: enough to call the detail panel as a pure function and inspect every rendered money string.
const ReactStub = {
  createElement(type, props, ...children) { return { type, props: props ?? {}, children }; },
  useState(initial) { return [typeof initial === 'function' ? initial() : initial, () => {}]; },
  useEffect() {},
  useMemo(factory) { return factory(); },
};
const ReactDOMStub = { createPortal() { return null; } };
const loaded = [];
const moduleExports = registration.factory((name) => {
  loaded.push(name);
  if (name === 'react') return ReactStub;
  if (name === 'react-dom') return ReactDOMStub;
  throw new Error('unexpected require ' + name);
});
const T = moduleExports.__test;
const zhT = (key, params) => {
  const template = T.DICT.zh[key] ?? key;
  if (!params) return template;
  return String(template).replace(/\{(\w+)\}/g, (match, name) => (Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : match));
};
const nodesOf = (node, out = []) => {
  if (node === null || node === undefined || typeof node !== 'object') return out;
  if (Array.isArray(node)) { for (const child of node) nodesOf(child, out); return out; }
  out.push(node);
  if (Array.isArray(node.children)) for (const child of node.children) nodesOf(child, out);
  return out;
};
const textOf = (node, out = []) => {
  if (node === null || node === undefined || typeof node === 'boolean') return out;
  if (typeof node === 'string' || typeof node === 'number') { out.push(String(node)); return out; }
  if (Array.isArray(node)) { for (const child of node) textOf(child, out); return out; }
  if (Array.isArray(node.children)) for (const child of node.children) textOf(child, out);
  return out;
};

test('client bundle registers with the manifest id and only baseline React modules', () => {
  assert.equal(registration.id, manifest.name);
  assert.equal(manifest.name, 'dsh-opencode-go-credit');
  assert.equal(typeof moduleExports.apply, 'function');
  assert.deepEqual(Array.from(moduleExports.inject), ['slots']);
  assert.deepEqual(loaded, ['react', 'react-dom']);
  assert.equal(manifest.dsh.client.immediately, true);
  assert.equal(manifest.dsh.bundle.patch, './cordis.patch.yml');
  assert.equal(manifest.exports['./client'], './client.js');
  assert.equal(manifest.exports['./icon'], './icon.svg');
  assert.equal(manifest.exports['./locale/*.json'], './locale/*.json');
  assert.equal(code.includes("require('@deepseek"), false);
});

test('client dictionaries have identical keys and placeholder sets', () => {
  const zh = Object.keys(T.DICT.zh).sort();
  const en = Object.keys(T.DICT.en).sort();
  assert.deepEqual(zh, en);
  for (const key of zh) {
    const placeholders = (text) => [...String(text).matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();
    assert.deepEqual(placeholders(T.DICT.zh[key]), placeholders(T.DICT.en[key]), 'placeholder mismatch: ' + key);
    assert.equal(typeof T.DICT.zh[key], 'string');
    assert.notEqual(T.DICT.zh[key].trim(), '');
    assert.notEqual(T.DICT.en[key].trim(), '');
  }
  // Every statically addressed translation key exists in both dictionaries.
  const used = new Set([...code.matchAll(/\bt\('([^']+)'/g)].map((match) => match[1]).filter((key) => !key.endsWith('.')));
  for (const key of used) {
    assert.ok(Object.hasOwn(T.DICT.zh, key), 'missing zh key ' + key);
    assert.ok(Object.hasOwn(T.DICT.en, key), 'missing en key ' + key);
  }
  for (const key of ['winLong.rolling', 'winLong.weekly', 'winLong.monthly', 'panel.source.config', 'panel.source.credential', 'panel.source.opencode-auth', 'panel.source.none', 'panel.source.host', 'code.not_configured', 'code.key_expired', 'code.no_authority']) {
    if (key === 'code.no_authority') continue;
    assert.ok(Object.hasOwn(T.DICT.zh, key), key);
  }
});

test('money, token, percent and rate formatters are stable in the dock and card', () => {
  assert.equal(T.formatUSD(9.4), '$9.40');
  assert.equal(T.formatUSD(18.8), '$18.80');
  assert.equal(T.formatUSD(-3), '$0.00');
  assert.equal(T.formatUSD(NaN), '—');
  assert.equal(T.formatMoney(8.8, 'usd', null), '$8.80');
  assert.equal(T.formatMoney(8.8, 'cny', { ok: true, rate: 6.71 }), '￥59.05');
  assert.equal(T.formatMoney(20, 'cny', { ok: true, rate: 6.71 }), '￥134.20');
  assert.equal(T.formatMoney(38.5, 'cny', { ok: true, rate: 6.71 }), '￥258.34');
  assert.equal(T.formatMoney(50, 'cny', { ok: true, rate: 6.71 }), '￥335.50');
  assert.equal(T.formatMoney(8.8, 'cny', { ok: false, rate: null }), '—');
  assert.equal(T.formatMoney(8.8, 'cny', { ok: true, rate: 0 }), '—');
  assert.equal(T.formatMoney(NaN, 'usd', null), '—');
  const CNY = { ok: true, rate: 6.71 };
  // The selected currency converts every monetary renderer used by the detail card, not only dock pairs.
  assert.equal(T.formatMoney(15, 'cny', CNY), '￥100.65');
  assert.equal(T.formatMoney(89, 'cny', CNY), '￥597.19');
  assert.equal(T.formatCost(0, 'cny', CNY), '￥0.00');
  assert.equal(T.formatCost(0.00001, 'cny', CNY), '<￥0.0001');
  assert.equal(T.formatCost(0.00005, 'cny', CNY), '￥0.0003');
  assert.equal(T.formatCost(0.01234, 'cny', CNY), '￥0.0828');
  assert.equal(T.formatCost(1.5, 'cny', CNY), '￥10.07');
  assert.equal(T.formatCost(0.753, 'cny', { ok: false, rate: null }), '—');
  assert.equal(T.formatRate(0.15, 'cny', CNY), '￥1.0065');
  assert.equal(T.formatRate(0.003, 'cny', CNY), '￥0.0201');
  assert.equal(T.formatRate(0.6, 'cny', CNY), '￥4.026');
  assert.equal(T.formatRate(0.0575, 'cny', CNY), '￥0.3858');
  assert.equal(T.formatRate(0.15, 'cny', { ok: false, rate: null }), '—');
  assert.equal(T.formatRate(0.15, 'cny', { ok: true, rate: 0 }), '—');
  assert.equal(T.formatRate(NaN, 'cny', CNY), '—');
  assert.equal(T.formatTokenMagnitude(0), '0');
  assert.equal(T.formatTokenMagnitude(999), '999');
  assert.equal(T.formatTokenMagnitude(1000), '1K');
  assert.equal(T.formatTokenMagnitude(1550), '1.55K');
  assert.equal(T.formatTokenMagnitude(1260000000), '1.26G');
  assert.equal(T.formatTokenMagnitude(5650000000), '5.65G');
  assert.equal(T.formatTokenMagnitude(12_880_000_000), '12.88G');
  assert.equal(T.formatTokenMagnitude(999_999), '1M');
  assert.equal(T.formatTokenMagnitude(999_999_999), '1G');
  assert.equal(T.formatTokenMagnitude(NaN), '—');
  assert.equal(T.percentOf(0.98123), '98.1');
  assert.equal(T.formatBeijingTime(Date.UTC(2026, 11, 21, 14, 15)), '2026-12-21 22:15');
  assert.equal(T.formatBeijingTime(0), '—');
  assert.equal(T.formatCost(0), '$0.00');
  assert.equal(T.formatCost(0.00005), '<$0.0001');
  assert.equal(T.formatCost(0.000523), '$0.0005');
  assert.equal(T.formatCost(0.753), '$0.7530');
  assert.equal(T.formatCost(12.345), '$12.35');
  assert.equal(T.formatRate(0), '$0.00');
  assert.equal(T.formatRate(0.15), '$0.15');
  assert.equal(T.formatRate(0.003), '$0.003');
  assert.equal(T.formatRate(0.6), '$0.60');
  assert.equal(T.formatRate(1.875), '$1.875');
  assert.equal(T.formatRate(0.003625), '$0.0036');
  assert.equal(T.formatRate(null), '—');
  assert.equal(T.formatPercent(53, 1), '53');
  assert.equal(T.formatPercent(53.25, 1), '53.3');
  assert.equal(T.formatPercent(100, 1), '100');
  assert.equal(T.formatPercent(0, 1), '0');
  assert.equal(T.formatPercent(NaN), '—');
  assert.equal(T.formatCompact(0), '0');
  assert.equal(T.formatCompact(999), '999');
  assert.equal(T.formatCompact(1000), '1K');
  assert.equal(T.formatCompact(1550), '1.6K');
  assert.equal(T.formatCompact(1250000), '1.3M');
  assert.equal(T.formatCompact(999999), '1M');
  assert.equal(T.formatCompact(999499), '999K');
  assert.equal(T.formatCompact(999950000), '1B');
  assert.equal(T.formatCompact(NaN), '—');
  const t = (key, params) => key + (params ? JSON.stringify(params) : '');
  assert.equal(T.formatRemaining(15 * 60000, t), 'unit.min{"n":15}');
  assert.equal(T.formatRemaining(125 * 60000, t), 'unit.hour{"n":2} unit.min{"n":5}');
  assert.equal(T.formatRemaining(49 * 3600000, t), 'unit.day{"n":2} unit.hour{"n":1}');
});

test('preference normalization and model resolution follow the selected Go model or a fixed override', () => {
  assert.deepEqual({ ...T.normalizePrefs(null) }, { display: 'amount', currency: 'usd', plan: 'go', model: 'auto', conversationDisplay: 'tokens', conversationCurrency: 'usd' });
  assert.deepEqual({ ...T.normalizePrefs({ display: 'tokens', currency: 'cny', plan: 'go-plus', model: ' grok-4.7 ' }) }, { display: 'tokens', currency: 'cny', plan: 'go-plus', model: 'grok-4.7', conversationDisplay: 'tokens', conversationCurrency: 'usd' });
  assert.deepEqual({ ...T.normalizePrefs({ display: 'percent', currency: 'eur', plan: 'teams', model: '' }) }, { display: 'percent', currency: 'usd', plan: 'go', model: 'auto', conversationDisplay: 'tokens', conversationCurrency: 'usd' });
  // Old v1 preferences stored mode:'weekMonth' / 'fiveHour'; they migrate to the new default amount view.
  assert.deepEqual({ ...T.normalizePrefs({ mode: 'weekMonth', plan: 'go-plus', model: 'grok-4.7' }) }, { display: 'amount', currency: 'usd', plan: 'go-plus', model: 'grok-4.7', conversationDisplay: 'tokens', conversationCurrency: 'usd' });
  const selection = { lastUsed: { provider: 'opencode-go', model: 'grok-4.7' }, next: { provider: 'opencode-go', model: 'deepseek-v4.1-flash' } };
  assert.equal(T.requestedModelOf({ model: 'auto' }, selection), 'deepseek-v4.1-flash');
  assert.equal(T.requestedModelOf({ model: 'auto' }, { lastUsed: { provider: 'volcengine', model: 'x' }, next: null }), null);
  assert.equal(T.requestedModelOf({ model: 'auto' }, null), null);
  assert.equal(T.requestedModelOf({ model: 'grok-4.7' }, null), 'grok-4.7');
  assert.equal(T.requestedModelOf({ model: 'grok-4.7' }, { next: { provider: 'volcengine', model: 'x' } }), 'grok-4.7');
});

test('current-chat dock summary totals all buckets and uses an independent display/currency setting', () => {
  const t = (key, params) => key + ':' + (params ? params.amount : '');
  const fallbackPrefs = T.normalizePrefs({ display: 'percent', currency: 'cny' });
  assert.equal(fallbackPrefs.conversationDisplay, 'tokens');
  assert.equal(fallbackPrefs.conversationCurrency, 'usd');
  const tokensPrefs = T.normalizePrefs({ display: 'amount', currency: 'cny', conversationDisplay: 'tokens', conversationCurrency: 'usd' });
  const cnyPrefs = T.normalizePrefs({ display: 'percent', currency: 'usd', conversationDisplay: 'cost', conversationCurrency: 'cny' });
  const usdPrefs = T.normalizePrefs({ display: 'tokens', currency: 'cny', conversationDisplay: 'cost', conversationCurrency: 'usd' });
  const fx = { ok: true, rate: 6.71 };
  const cost = { usd: 0.01234, pricedAttempts: 2, unpricedAttempts: 0, approximateCacheWrite: false, assumptions: {} };
  const conversation = { ok: true, totals: { cacheReadTokens: 3000000, uncachedInputTokens: 50000, cacheWriteTokens: 2000, outputTokens: 10000 }, cost };
  assert.equal(T.totalConversationTokens(conversation.totals), 3062000);
  assert.equal(T.conversationUsageLabel(conversation, tokensPrefs, fx, t), 'tool.chatTokens:3.06M');
  const cnyLabel = T.conversationUsageLabel(conversation, cnyPrefs, fx, t);
  assert.equal(cnyLabel, 'tool.chatCost:' + T.estimateLabel(cost, t, 'cny', fx));
  assert.match(cnyLabel, /≈ ￥0\.0828/);
  const usdLabel = T.conversationUsageLabel(conversation, usdPrefs, fx, t);
  assert.equal(usdLabel, 'tool.chatCost:' + T.estimateLabel(cost, t, 'usd', fx));
  assert.match(usdLabel, /≈ \$0\.0123/);
  const unavailableFx = { ok: false, rate: null };
  const allUsdPrefs = T.normalizePrefs({ currency: 'usd', conversationDisplay: 'cost', conversationCurrency: 'usd' });
  assert.equal(T.hasUsableFx(fx), true);
  assert.equal(T.hasUsableFx(unavailableFx), false);
  assert.equal(T.hasUsableFx({ ok: true, rate: 0 }), false);
  assert.equal(T.hasUsableFx({ ok: true, rate: NaN }), false);
  assert.equal(T.hasUsableFx(null), false);
  // Quota CNY, conversation cost CNY, or both each need a rate; USD-only display never does.
  assert.equal(T.needsFx(tokensPrefs, unavailableFx), true, 'quota CNY needs FX even when this chat is in tokens mode');
  assert.equal(T.needsFx(cnyPrefs, unavailableFx), true, 'current-chat cost CNY needs FX even when quota is USD');
  assert.equal(T.needsFx(cnyPrefs, fx), false);
  assert.equal(T.needsFx(allUsdPrefs, unavailableFx), false);
  assert.equal(T.needsFx(tokensPrefs, fx), false);
  assert.equal(T.needsConversationFx(cnyPrefs, unavailableFx), true);
  assert.equal(T.needsConversationFx(cnyPrefs, fx), false);
  assert.equal(T.needsConversationFx(usdPrefs, unavailableFx), false);
  assert.equal(T.shouldRefreshFx(true, false, null, 'session-1'), true);
  assert.equal(T.shouldRefreshFx(true, true, null, 'session-1'), false, 'no overlapping refresh while a request is busy');
  assert.equal(T.shouldRefreshFx(true, false, 'session-1', 'session-1'), false, 'one automatic attempt per display/session; Host backoff handles retries');
  assert.equal(T.shouldRefreshFx(false, false, null, 'session-1'), false);
  assert.equal(T.conversationUsageLabel(conversation, cnyPrefs, unavailableFx, t), 'tool.chatFxUnavailable:');
  assert.equal(T.conversationUsageLabel(conversation, cnyPrefs, { ok: true, rate: 0 }, t), 'tool.chatFxUnavailable:');
  assert.equal(T.conversationUsageLabel(null, tokensPrefs, null, t, true), 'loading:');
  assert.equal(T.conversationUsageLabel(null, tokensPrefs, null, t), 'panel.convFailed:');
  assert.equal(T.normalizePrefs({ conversationDisplay: 'invalid', conversationCurrency: 'eur' }).conversationDisplay, 'tokens');
  assert.equal(T.normalizePrefs({ conversationDisplay: 'cost', conversationCurrency: 'eur' }).conversationCurrency, 'usd');
});

test('this-chat display uses three buckets and merges cache writes into non-cached input', () => {
  const totals = { cacheReadTokens: 300, uncachedInputTokens: 60, cacheWriteTokens: 40, outputTokens: 100 };
  assert.equal(T.nonCachedInputTokens(totals), 100);
  assert.deepEqual(JSON.parse(JSON.stringify(T.conversationDisplayStats(totals))), [['cacheRead', 300], ['uncached', 100], ['output', 100]]);
  assert.equal(T.nonCachedInputTokens({}), 0);
  assert.equal(T.conversationDisplayStats(null).length, 3);
});

test('rate card labels itself as Go metering rates and hides cache-write unless separately charged', () => {
  const label = (key) => key;
  const rows = (rates) => JSON.parse(JSON.stringify(T.pricingDisplayCells(rates, label)));
  // DeepSeek Go catalogue: no cache.write -> three rows only, no misleading dash column.
  const deepseek = rows({ input: 0.15, cacheRead: 0.003, cacheWrite: null, output: 0.6 });
  assert.deepEqual(deepseek.map((row) => row[0]), ['priceTierInput', 'priceTierCacheRead', 'priceTierOutput']);
  assert.deepEqual(deepseek.map((row) => row[2]), [0.15, 0.003, 0.6]);
  // Explicit zero write price also needs no separate row.
  assert.deepEqual(rows({ input: 0.3, cacheRead: 0.006, cacheWrite: 0, output: 1.2 }).map((row) => row[0]), ['priceTierInput', 'priceTierCacheRead', 'priceTierOutput']);
  // A model with an actual positive cache-write tariff keeps the fourth row.
  const explicit = rows({ input: 3, cacheRead: 0.3, cacheWrite: 3.75, output: 15 });
  assert.deepEqual(explicit.map((row) => row[0]), ['priceTierInput', 'priceTierCacheRead', 'priceTierCacheWrite', 'priceTierOutput']);
  assert.equal(explicit[2][2], 3.75);
  assert.equal(rows(null).length, 0);
  for (const language of ['zh', 'en']) {
    assert.ok(T.DICT[language]['panel.priceTitle'].includes('OpenCode Go'));
    assert.ok(T.DICT[language]['panel.priceTitle'].includes('{currency} / 1M tokens'));
    assert.ok(T.DICT[language]['panel.fxUnavailable'].length > 10);
    assert.ok(T.DICT[language]['panel.priceNoWrite'].length > 10);
    // Offline popup is informational only: statistics are retained, not auto-deleted.
    assert.equal(Object.hasOwn(T.DICT[language], 'notice.titleOffline'), true);
    assert.deepEqual([...T.DICT[language]['notice.offlineBody'].matchAll(/\{(\w+)\}/g)].map((m) => m[1]), ['models']);
    assert.ok(!/deleted and removed|已被删除/.test(T.DICT[language]['notice.offlineBody']));
    assert.ok(T.DICT[language]['offlineBadge'].length > 1);
  }
});

test('conditional pricing disclosure covers time multipliers and context-only overrides', () => {
  assert.equal(T.hasConditionalPricing(null), false);
  assert.equal(T.hasConditionalPricing({ cost: null }), false);
  assert.equal(T.hasConditionalPricing({ cost: { text: { input: { overrides: [] }, output: {} }, multipliers: [] } }), false);
  assert.equal(T.hasConditionalPricing({ cost: { text: { input: { price: 2 }, output: { price: 6 } } } }), false);
  assert.equal(T.hasConditionalPricing({ cost: { multipliers: [{ factor: 2 }], text: {} } }), true);
  assert.equal(T.hasConditionalPricing({ cost: { text: { input: { overrides: [{ when: { context: { gt: 200000 } } }] }, output: {} } } }), true);
  assert.equal(T.hasConditionalPricing({ cost: { text: { input: {}, output: { overrides: [{ when: { context: { gt: 272000 } } }] } } } }), true);
});

test('estimate labels distinguish exact sums, lower bounds and empty chats', () => {
  const t = (key) => key;
  assert.equal(T.estimateLabel({ pricedAttempts: 0, unpricedAttempts: 0, usd: 0 }, t), '≈ $0.00');
  assert.equal(T.estimateLabel({ pricedAttempts: 2, unpricedAttempts: 0, usd: 0.01234 }, t), '≈ $0.0123');
  assert.equal(T.estimateLabel({ pricedAttempts: 2, unpricedAttempts: 1, usd: 1.5 }, t), '≥ $1.50');
  assert.equal(T.estimateLabel({ pricedAttempts: 0, unpricedAttempts: 2, usd: 0 }, t), '—');
  assert.equal(T.estimateLabel(null, t), '—');
  const cnyFx = { ok: true, rate: 6.71 };
  assert.equal(T.estimateLabel({ pricedAttempts: 2, unpricedAttempts: 0, usd: 0.01234 }, t, 'cny', cnyFx), '≈ ￥0.0828');
  assert.equal(T.estimateLabel({ pricedAttempts: 2, unpricedAttempts: 1, usd: 1.5 }, t, 'cny', cnyFx), '≥ ￥10.07');
  assert.equal(T.estimateLabel({ pricedAttempts: 0, unpricedAttempts: 0, usd: 0 }, t, 'cny', cnyFx), '≈ ￥0.00');
  assert.equal(T.estimateLabel({ pricedAttempts: 2, unpricedAttempts: 0, usd: 0.01234 }, t, 'cny', { ok: false, rate: null }), '—');
});

test('detail card switches every monetary unit to CNY and never falls back to USD', () => {
  const modelInfo = {
    id: 'deepseek-v4.1-flash', name: 'DeepSeek V4.1 Flash', type: 'chat', free: false,
    rates: { input: 0.15, cacheRead: 0.003, cacheWrite: null, output: 0.6 },
    cost: { multipliers: [], text: { input: { overrides: [] }, output: { overrides: [] } } },
  };
  const now = Date.now();
  const reset = new Date(now + 3600000).toISOString();
  const equivalent = {
    plan: 'go', planLabel: 'Go', modelId: modelInfo.id, modelName: modelInfo.name, free: false, unavailable: false,
    monthlyLimit: 100, capacities: { rolling: 20, weekly: 50, monthly: 100 }, remaining: { rolling: 15, weekly: 38.5, monthly: 89 },
  };
  const snapshot = {
    ok: true, fetchedAtMs: now, source: 'none', models: [modelInfo],
    windows: { rolling: { percent: 25, resetsAt: reset }, weekly: { percent: 23, resetsAt: reset }, monthly: { percent: 11, resetsAt: reset } },
  };
  const cost = { usd: 0.01234, pricedAttempts: 3, unpricedAttempts: 0, multipliersApplied: 0, approximateCacheWrite: false, assumptions: { cacheReadAtInputRate: 0, cacheWriteAtInputRate: 0 } };
  const totals = { cacheReadTokens: 3000000, uncachedInputTokens: 50000, cacheWriteTokens: 0, outputTokens: 10000 };
  const conversation = {
    ok: true, attempts: 3, totals, cacheHitRate: 3000000 / 3050000, cost,
    byModel: [{ provider: 'opencode-go', model: modelInfo.id, name: modelInfo.name, attempts: 3, totals, usd: 0.01234, pricedAttempts: 3, unpricedAttempts: 0 }],
  };
  const globalUsage = {
    ok: true, sessions: 5, attempts: 10, totalTokens: 1500000,
    models: [{
      key: 'opencode-go\u0000deepseek-v4.1-flash', offline: false, provider: 'opencode-go', model: modelInfo.id, name: modelInfo.name,
      attempts: 10, totalTokens: 1500000, shares: { cacheInput: 0.98, nonCacheInput: 0.016, output: 0.004 },
      excluded: false, included: true, priced: true, avgPricePerMillionUsd: 0.0575,
    }],
  };
  const tokenAvailability = {
    available: true, mixSource: 'model', avgPricePerMillionUsd: 0.0575, multiplier: 1, multipliersApplied: false, overrideApplied: false,
    tokens: { rolling: 260869565.2, weekly: 669565217.4, monthly: 1547826087 },
  };
  const translate = (key, params) => {
    const template = T.DICT.zh[key] ?? key;
    if (!params) return template;
    return String(template).replace(/\{(\w+)\}/g, (match, name) => (Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : match));
  };
  const textOf = (node, out = []) => {
    if (node === null || node === undefined || typeof node === 'boolean') return out;
    if (Array.isArray(node)) { for (const child of node) textOf(child, out); return out; }
    if (typeof node === 'string' || typeof node === 'number') { out.push(String(node)); return out; }
    if (Array.isArray(node.children)) for (const child of node.children) textOf(child, out);
    return out;
  };
  const render = (currency, fx) => {
    const data = { snapshot, fx, equivalent, conversation, globalUsage, tokenAvailability };
    const tree = T.UsagePanel({
      data, loadError: null, busy: false, t: translate, onRefresh: () => {}, panelRef: { current: null },
      currentPrefs: { display: 'amount', currency, plan: 'go', model: 'auto' }, requestedModel: modelInfo.id, modelInfo, equivalent,
    });
    return textOf(tree);
  };
  // CNY selected with a valid daily rate: every amount, converted rate, estimate and average is in ￥.
  const cnyTexts = render('cny', { ok: true, rate: 6.71 });
  const cny = cnyTexts.join('\n');
  assert.ok(cny.includes('当前折算模型 · OpenCode Go 价目 · CNY / 1M tokens'));
  assert.ok(cnyTexts.some((text) => text.includes('总 token 量')));
  assert.ok(cnyTexts.some((text) => text.includes('3.06M')));
  for (const expected of ['￥100.65', '￥258.34', '￥597.19', '窗口额度 ￥134.20', '窗口额度 ￥335.50', '窗口额度 ￥671.00', '￥1.0065', '￥0.0201', '￥4.026', '≈ ￥0.0828', '加权均价 ￥0.3858 / 1M tokens']) {
    assert.ok(cnyTexts.some((text) => text.includes(expected)), 'missing CNY value: ' + expected);
  }
  assert.equal(cnyTexts.filter((text) => text === '≈ ￥0.0828').length, 2, 'both the chat estimate and its per-model breakdown are converted');
  assert.equal((cny.match(/￥/g) ?? []).length, 13, 'all window allowances, prices, estimates and averages are ￥');
  assert.equal(/[$＄]|USD|美元/.test(cny), false, 'CNY mode must not leak USD symbols or wording into the detail card');
  // USD selected: the same fixture switches every value back to $, with no CNY remnants.
  const usdTexts = render('usd', null);
  const usd = usdTexts.join('\n');
  assert.ok(usd.includes('当前折算模型 · OpenCode Go 价目 · USD / 1M tokens'));
  for (const expected of ['$15.00', '$38.50', '$89.00', '窗口额度 $20.00', '$0.15', '$0.003', '$0.60', '≈ $0.0123', '加权均价 $0.0575 / 1M tokens']) {
    assert.ok(usdTexts.some((text) => text.includes(expected)), 'missing USD value: ' + expected);
  }
  assert.equal(/[￥¥]|CNY/.test(usd), false, 'USD mode must not show CNY amounts or codes');
  // CNY selected while the rate is unavailable: keep the CNY title and explicit warning; show —, never USD.
  const missingTexts = render('cny', { ok: false, rate: null, error: true });
  const missing = missingTexts.join('\n');
  assert.ok(missing.includes(T.DICT.zh['panel.fxUnavailable']));
  assert.ok(missing.includes('CNY / 1M tokens'));
  assert.equal(/[$￥＄¥]|USD/.test(missing), false, 'missing FX must not silently fall back to USD');
  assert.equal(missingTexts.filter((text) => text === '—').length, 8, 'three remaining amounts, three price cells, chat cost and per-model cost are hidden rather than shown in dollars');
  assert.equal(missingTexts.filter((text) => text === '窗口额度 —').length, 3, 'all three window allowances are hidden');
});

test('signed daily amounts and tokens show overrun without clamping, using the existing warning thresholds', () => {
  const CNY = { ok: true, rate: 6.71 };
  assert.equal(T.formatSignedMoney(12.3, 'usd', null), '$12.30');
  assert.equal(T.formatSignedMoney(-1.5, 'usd', null), '-$1.50');
  assert.equal(T.formatSignedMoney(-10, 'cny', CNY), '-￥67.10');
  assert.equal(T.formatSignedMoney(0, 'cny', CNY), '￥0.00');
  assert.equal(T.formatSignedMoney(-0.001, 'usd', null), '$0.00', 'a tiny negative that rounds to zero is not shown as minus zero');
  assert.equal(T.formatSignedMoney(-10, 'cny', { ok: false, rate: null }), '—', 'no USD fallback in CNY mode');
  assert.equal(T.formatSignedMoney(NaN, 'usd', null), '—');
  // Positive token formatting is unchanged; negative values keep their sign for overspent days.
  assert.equal(T.formatTokenMagnitude(98_000_000), '98M');
  assert.equal(T.formatTokenMagnitude(-98_000_000), '-98M');
  assert.equal(T.formatTokenMagnitude(-999_999_000), '-1G');
  assert.equal(T.formatTokenMagnitude(-950), '-950');
  assert.equal(T.formatTokenMagnitude(-0.4), '0');
  assert.equal(T.formatTokenMagnitude(NaN), '—');
  // Same thresholds as the existing window warnings: >=70 orange/warn, >=90 red/danger; never clamped to 100.
  assert.equal(T.toneOfUsed(0), 'ok');
  assert.equal(T.toneOfUsed(69.9), 'ok');
  assert.equal(T.toneOfUsed(70), 'warn');
  assert.equal(T.toneOfUsed(89.9), 'warn');
  assert.equal(T.toneOfUsed(90), 'danger');
  assert.equal(T.toneOfUsed(100), 'danger');
  assert.equal(T.toneOfUsed(166.6), 'danger');
  assert.equal(T.formatBeijingClock(Date.parse('2030-01-21T18:07:02+08:00')), '18:07', 'reset clock is minute precision in Beijing time');
});

test('daily dock parts cover amount, percent and token views including negative remaining and over-100% used', () => {
  const CNY = { ok: true, rate: 6.71 };
  const daily = {
    available: true, usedPercent: 110, dailyBudgetUsd: 100 / 6.71, dailyUsedUsd: 110 / 6.71,
    dailyRemainingUsd: -10 / 6.71, tokens: { remaining: -98_000_000 },
  };
  const amount = T.dailyDockParts(daily, 'amount', 'cny', CNY, true, zhT);
  assert.equal(amount.text, '日 -￥10.00/￥100.00');
  assert.equal(amount.tone, 'danger');
  assert.equal(amount.aria, '日额度剩余 -￥10.00，当日预算 ￥100.00');
  const usd = T.dailyDockParts({ ...daily, dailyBudgetUsd: 100, dailyRemainingUsd: -10 }, 'amount', 'usd', null, true, zhT);
  assert.equal(usd.text, '日 -$10.00/$100.00');
  const percent = T.dailyDockParts(daily, 'percent', 'cny', CNY, true, zhT);
  assert.equal(percent.text, '日 110%');
  assert.equal(percent.aria, '日额度已用 110%');
  assert.equal(percent.tone, 'danger');
  const tokens = T.dailyDockParts(daily, 'tokens', 'cny', CNY, true, zhT);
  assert.equal(tokens.text, '日 -98M');
  assert.equal(tokens.aria, '日额度预计剩余 -98M tokens');
  assert.equal(tokens.tone, 'danger');
  assert.equal(T.dailyDockParts({ ...daily, usedPercent: 70 }, 'percent', 'usd', null, true, zhT).tone, 'warn');
  assert.equal(T.dailyDockParts({ ...daily, usedPercent: 90 }, 'tokens', 'usd', null, true, zhT).tone, 'danger');
  assert.equal(T.dailyDockParts({ ...daily, usedPercent: 0 }, 'percent', 'usd', null, true, zhT).tone, 'ok');
  assert.equal(T.dailyDockParts({ available: false, reason: 'reset_passed' }, 'percent', 'usd', null, true, zhT), null);
  assert.equal(T.dailyDockParts({ ...daily, tokens: undefined }, 'tokens', 'cny', CNY, true, zhT), null, 'no token representation without a weighted-average estimate');
  // Missing FX hides CNY amounts rather than falling back to dollars; it never clamps a negative daily amount.
  const missing = T.dailyDockParts(daily, 'amount', 'cny', { ok: false, rate: null }, false, zhT);
  assert.equal(missing.text, '日 —/—');
  assert.equal(/[$￥]/.test(missing.text), false);
});

test('daily detail shows red minute-precision monthly reset, negative remaining, >100% used and next-day rebalancing rule', () => {
  const resetAtMs = Date.parse('2030-01-21T18:07:02+08:00');
  const modelInfo = { id: 'deepseek-v4.1-flash', name: 'DeepSeek V4.1 Flash', type: 'chat', free: false, rates: { input: 0.15, cacheRead: 0.003, cacheWrite: null, output: 0.6 }, cost: { multipliers: [], text: { input: { overrides: [] }, output: { overrides: [] } } } };
  const equivalent = { plan: 'go', planLabel: 'Go', modelId: modelInfo.id, modelName: modelInfo.name, free: false, unavailable: false, monthlyLimit: 100, capacities: { rolling: 20, weekly: 50, monthly: 100 }, remaining: { rolling: 15, weekly: 38.5, monthly: 85 } };
  const snapshot = { ok: true, fetchedAtMs: Date.now(), source: 'none', models: [modelInfo], windows: { rolling: { percent: 25, resetsAt: new Date(resetAtMs + 1000).toISOString() }, weekly: { percent: 23, resetsAt: new Date(resetAtMs + 1000).toISOString() }, monthly: { percent: 15, resetsAt: new Date(resetAtMs).toISOString() } } };
  const render = (daysRemaining) => {
    const dailyQuota = { available: true, daysRemaining, resetAtMs, monthlyLimitUsd: 100, monthlyRemainingUsd: 85, openingRemainingUsd: 90, dailyBudgetUsd: 100 / 6.71, dailyUsedUsd: 110 / 6.71, dailyRemainingUsd: -10 / 6.71, usedPercent: 110, tokens: { remaining: -98_000_000 } };
    return T.UsagePanel({ data: { snapshot, fx: { ok: true, rate: 6.71 }, equivalent, dailyQuota, conversation: { ok: false }, globalUsage: { ok: false }, tokenAvailability: { available: false } }, loadError: null, busy: false, t: zhT, onRefresh: () => {}, panelRef: { current: null }, currentPrefs: { display: 'amount', currency: 'cny', plan: 'go', model: 'auto' }, requestedModel: modelInfo.id, modelInfo, equivalent });
  };
  const lastTree = render(1);
  const lastNodes = nodesOf(lastTree);
  const lastTexts = textOf(lastTree);
  const dailyBox = lastNodes.find((node) => node.props?.className === 'ogce_daily');
  assert.equal(dailyBox?.props['data-tone'], 'danger');
  assert.ok(lastTexts.includes('日额度'));
  assert.ok(lastTexts.includes('已用 110%'), 'used percent is shown above 100');
  assert.ok(lastTexts.some((text) => text.includes('-￥10.00/￥100.00')), 'negative remaining and daily budget are both shown in CNY');
  assert.ok(lastTexts.includes('今日已用 ￥110.00'));
  assert.ok(lastTexts.includes('预计剩余 ≈ -98M tokens'));
  const lastReset = lastNodes.find((node) => node.props?.className === 'ogce_dailyReset');
  assert.equal(textOf(lastReset).join(''), '今天为本周期最后一天：月额度将于今天 18:07 更新（北京时间，精确到分钟）；不续约时本周期服务届时结束，但今天仍按一整天计划。');
  assert.ok(lastTexts.includes('今日预算 ￥100.00 = 剩余月额度 ￥570.35 ÷ 剩余 1 天。'));
  assert.ok(lastTexts.includes('官方用量按整数百分比四舍五入，因此本模型今日已用金额大约每 ￥6.71 跳动一次。'));
  assert.ok(lastTexts.some((text) => text.includes('次日按当时剩余月额度 ÷ 剩余天数重新均分：昨天省下则明天增多，昨天用超则明天减少。')));
  assert.ok(lastNodes.some((node) => node.props?.className === 'ogce_meterFill' && node.props['data-tone'] === 'danger' && node.props.style?.width === '100%'), 'progress bar clamps visually but keeps danger tone');
  // Earlier days still show the red reset timestamp with its date and exact minute.
  const normalTexts = textOf(render(9));
  assert.ok(normalTexts.includes('月额度将于 2030-01-21 18:07 更新（北京时间，精确到分钟）。'));
  // The stylesheet draws the reset line in the theme error colour and the overrun tones with existing warn/error tokens.
  assert.ok(T.CSS.includes('.ogce_dailyReset{margin-top:4px;color:var(--dsw-alias-state-error-primary)'));
  assert.ok(T.CSS.includes('.ogce_dailyGroup[data-tone=warn] .ogce_equiv{color:var(--dsw-alias-state-warn-label);}'));
  assert.ok(T.CSS.includes('.ogce_dailyGroup[data-tone=danger] .ogce_equiv{color:var(--dsw-alias-state-error-primary);}'));
});

test('dock and settings styles are scoped, token-based and balanced', () => {
  const css = T.CSS;
  assert.equal((css.match(/\{/g) ?? []).length, (css.match(/\}/g) ?? []).length);
  assert.ok(css.includes('[data-composer-dock]:has(.ogce_anchor)'));
  assert.ok(css.includes('.ogce_anchor{order:2;'));
  assert.ok(css.includes('.ogce_pill'));
  assert.ok(css.includes('.ogce_chatUsage'));
  assert.ok(css.includes('.ogce_panel'));
  assert.ok(css.includes('max-width:min(400px,var(--ogce-available-width))'), 'detail card is narrower');
  assert.ok(css.includes('max-height:min(560px,calc(var(--ogce-viewport-bottom)'), 'detail card height is capped to a compact window');
  assert.ok(css.includes('overflow-y:auto'), 'overflowing detail content scrolls vertically');
  assert.ok(css.includes('overflow-x:hidden'), 'detail card never scrolls sideways');
  assert.ok(css.includes('.ogce_settings'));
  assert.ok(css.includes('.ogce_seg_btn[aria-checked=true]'));
  assert.ok(css.includes('.ogce_setAction'));
  assert.ok(css.includes('.ogce_statsRow'));
  assert.ok(css.includes('.ogce_statsDelete'));
  assert.ok(css.includes('.ogce_modalMask'));
  assert.ok(css.includes('.ogce_modalDanger'));
  assert.ok(css.includes('.ogce_offlineBadge'));
  assert.ok(css.includes('.ogce_seg[data-count="3"]'));
  assert.ok(css.includes('@container ogce-dock'));
  // No hard-coded colours in the client stylesheet: light/dark themes come from DSH tokens.
  assert.equal(/#[0-9a-fA-F]{3,8}\b/.test(css), false, 'hex colour found in CSS');
  assert.equal(/\brgba?\(|\bhsla?\(/.test(css), false, 'literal rgb/hsl colour found in CSS');
  for (const token of ['--dsw-alias-label-primary', '--dsw-alias-label-secondary', '--dsw-alias-label-tertiary', '--dsw-alias-interactive-bg-hover', '--dsw-specific-menu', '--dsw-radius-lg', '--dsw-alias-settings-card-fill', '--dsw-alias-bg-module-platform']) {
    assert.ok(css.includes(token), 'expected theme token ' + token);
  }
});

test('locale metadata exports are valid bilingual display metadata', async () => {
  for (const locale of ['zh', 'en']) {
    const meta = JSON.parse(await readFile(new URL('../locale/' + locale + '.json', import.meta.url), 'utf8')).meta;
    assert.equal(typeof meta.title, 'string');
    assert.ok(meta.title.length > 3);
    assert.equal(typeof meta.description, 'string');
    assert.ok(meta.description.length > 80);
    assert.equal('detail' in meta, false);
  }
});
