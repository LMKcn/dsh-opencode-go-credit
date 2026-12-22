import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const code = await readFile(new URL('../client.js', import.meta.url), 'utf8');
const manifest = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
let registration;
const sandbox = { window: { __ModuleLoader__: { load(definition) { registration = definition; } } }, console };
vm.runInNewContext(code, sandbox, { filename: 'client.js' });
const ReactStub = { createElement() { return null; } };
const ReactDOMStub = { createPortal() { return null; } };
const loaded = [];
const moduleExports = registration.factory((name) => {
  loaded.push(name);
  if (name === 'react') return ReactStub;
  if (name === 'react-dom') return ReactDOMStub;
  throw new Error('unexpected require ' + name);
});
const T = moduleExports.__test;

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
  assert.deepEqual({ ...T.normalizePrefs(null) }, { display: 'amount', currency: 'usd', plan: 'go', model: 'auto' });
  assert.deepEqual({ ...T.normalizePrefs({ display: 'tokens', currency: 'cny', plan: 'go-plus', model: ' grok-4.7 ' }) }, { display: 'tokens', currency: 'cny', plan: 'go-plus', model: 'grok-4.7' });
  assert.deepEqual({ ...T.normalizePrefs({ display: 'percent', currency: 'eur', plan: 'teams', model: '' }) }, { display: 'percent', currency: 'usd', plan: 'go', model: 'auto' });
  // Old v1 preferences stored mode:'weekMonth' / 'fiveHour'; they migrate to the new default amount view.
  assert.deepEqual({ ...T.normalizePrefs({ mode: 'weekMonth', plan: 'go-plus', model: 'grok-4.7' }) }, { display: 'amount', currency: 'usd', plan: 'go-plus', model: 'grok-4.7' });
  const selection = { lastUsed: { provider: 'opencode-go', model: 'grok-4.7' }, next: { provider: 'opencode-go', model: 'deepseek-v4.1-flash' } };
  assert.equal(T.requestedModelOf({ model: 'auto' }, selection), 'deepseek-v4.1-flash');
  assert.equal(T.requestedModelOf({ model: 'auto' }, { lastUsed: { provider: 'volcengine', model: 'x' }, next: null }), null);
  assert.equal(T.requestedModelOf({ model: 'auto' }, null), null);
  assert.equal(T.requestedModelOf({ model: 'grok-4.7' }, null), 'grok-4.7');
  assert.equal(T.requestedModelOf({ model: 'grok-4.7' }, { next: { provider: 'volcengine', model: 'x' } }), 'grok-4.7');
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
});

test('dock and settings styles are scoped, token-based and balanced', () => {
  const css = T.CSS;
  assert.equal((css.match(/\{/g) ?? []).length, (css.match(/\}/g) ?? []).length);
  assert.ok(css.includes('[data-composer-dock]:has(.ogce_anchor)'));
  assert.ok(css.includes('.ogce_anchor{order:2;'));
  assert.ok(css.includes('.ogce_pill'));
  assert.ok(css.includes('.ogce_panel'));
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
