/**
 * USD→CNY daily reference-rate client for the Host half.
 * Primary: ExchangeRate-API open endpoint (no key, daily update).
 * Fallback: Frankfurter, which publishes ECB reference cross-rates.
 * The effective rate is rounded to two decimals so displayed rate and converted amounts agree.
 */
const BEIJING_OFFSET_MS = 8 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;
const FX_TIMEOUT_MS = 10000;
export const FX_RETRY_BASE_MS = 30 * 1000;
export const FX_RETRY_MAX_MS = 10 * MINUTE_MS;
const PRIMARY_URL = 'https://open.er-api.com/v6/latest/USD';
const FALLBACK_URL = 'https://api.frankfurter.app/latest?from=USD&to=CNY';

/** Next 00:01 in Beijing (UTC+8, no DST) strictly after `nowMs`. */
export function nextBeijingRefresh(nowMs = Date.now()) {
  const beijing = new Date(nowMs + BEIJING_OFFSET_MS);
  const todayTarget = Date.UTC(beijing.getUTCFullYear(), beijing.getUTCMonth(), beijing.getUTCDate(), 0, 1, 0) - BEIJING_OFFSET_MS;
  return nowMs < todayTarget ? todayTarget : todayTarget + DAY_MS;
}

/** Retry delay for a failed USD→CNY fetch: 30s, 60s, 2m, 4m, 8m, then capped at 10m. */
export function nextFxRetry(attemptAt, failureCount, baseMs = FX_RETRY_BASE_MS, maxMs = FX_RETRY_MAX_MS) {
  const count = Number.isFinite(failureCount) ? Math.max(1, Math.floor(failureCount)) : 1;
  const base = Number.isFinite(baseMs) && baseMs > 0 ? baseMs : FX_RETRY_BASE_MS;
  const cap = Number.isFinite(maxMs) && maxMs >= base ? maxMs : Math.max(base, FX_RETRY_MAX_MS);
  return attemptAt + Math.min(cap, base * (2 ** Math.min(20, count - 1)));
}

export function roundFxRate(value) {
  const n = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  if (typeof n !== 'number' || !Number.isFinite(n) || n <= 0) return undefined;
  return Math.round(n * 100) / 100;
}

function parseErApi(payload) {
  if (!payload || payload.result !== 'success') return undefined;
  const rate = roundFxRate(payload.rates?.CNY);
  if (rate === undefined) return undefined;
  const stamp = Number.isFinite(payload.time_last_update_unix) ? new Date(payload.time_last_update_unix * 1000).toISOString() : null;
  return { rate, source: 'exchangerate-api', sourceLabel: 'ExchangeRate-API', rateDate: stamp, publisherUpdatedAt: stamp };
}

function parseFrankfurter(payload) {
  const rate = roundFxRate(payload?.rates?.CNY);
  if (rate === undefined) return undefined;
  const date = typeof payload.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(payload.date) ? payload.date : null;
  return { rate, source: 'frankfurter-ecb', sourceLabel: 'Frankfurter · ECB reference', rateDate: date, publisherUpdatedAt: null };
}

async function fetchOne(fetchImpl, url, parse, signal) {
  const response = await fetchImpl(url, { headers: { accept: 'application/json', 'user-agent': 'dsh-opencode-go-credit/0.2' }, redirect: 'error', signal });
  if (!response.ok) return undefined;
  let payload;
  try { payload = await response.json(); } catch { return undefined; }
  return parse(payload);
}

/** Fetch the latest available USD→CNY rate, falling back to ECB cross-rates. */
export async function fetchUsdCny(fetchImpl = fetch, timeoutMs = FX_TIMEOUT_MS) {
  for (const [url, parse] of [[PRIMARY_URL, parseErApi], [FALLBACK_URL, parseFrankfurter]]) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const parsed = await fetchOne(fetchImpl, url, parse, controller.signal);
      if (parsed !== undefined) return { ok: true, ...parsed };
    } catch {
      // Try the fallback source; a stale successful rate is kept by the Host.
    } finally {
      clearTimeout(timer);
    }
  }
  return { ok: false, code: 'fx_unavailable' };
}
