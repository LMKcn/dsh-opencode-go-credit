# Changelog

## 1.0.4 — 2026-12-22

### Fixed

- Failed USD→CNY fetches no longer leave CNY amounts blank until the next 00:01 Beijing refresh. The Host now retries with bounded backoff (30s, 60s, 2m, 4m, 8m, then every 10m), keeps the last good rate on later failures, and restores the daily schedule after success.
- Selecting CNY for the quota view or current-chat cost now triggers one immediate refresh; the one-shot guard waits for the first payload and resets when the currency/display changes, so a failed attempt does not loop. If the rate is still unavailable, the current-chat dock says so instead of showing an unexplained dash.
- Manual FX refresh now immediately re-reads the other mounted views (dock and Settings), so a refreshed rate propagates without waiting for the next 20s poll.
- The FX settings note and unavailable-rate message now explain the automatic retry behavior.
- The current-chat cost breakdown now states how many priced requests hit a peak time multiplier (or that none did) and how many were priced at a long-context tier, making the per-request model, time and context rules visible in the detail card.
- The expanded detail card is more compact: at most 400px wide and 560px tall with tighter spacing. Content that no longer fits scrolls vertically inside the card instead of stretching across most of the window.
- Tests: 38 passing.

## 1.0.3 — 2026-12-22

### Fixed

- When current-chat cost is set to CNY but no valid FX rate is in the current response, the dock now triggers one refresh through the existing FX route per conversation. If the rate remains unavailable, it shows a localized FX status instead of an unexplained blank.
- USD mode remains independent and does not trigger the FX refresh.
- Added regression assertions for missing/valid FX, the one-shot refresh guard, and the localized unavailable state. Test suite: 36 passing.

## 1.0.2 — 2026-12-22

### Added

- Added an independent current-chat dock summary for total settled tokens or estimated cumulative cost, with a separate USD/CNY selector that shares the existing automatic/manual FX refresh.
- Historical cost is summed request by request using each call's actual model, timestamp, peak multiplier and context tier; non-Go/unpriced calls remain in the token total; if some calls are priced the amount is a lower bound, and if none are priced it shows —.
- The detail card now shows a total token count alongside its existing bucket breakdown and cost estimate.
- Regression suite: 36 tests.

## 1.0.1 — 2026-12-22

### Fixed

- Selecting CNY now converts **every monetary value shown in the detail card**, instead of only the dock and window totals. This covers remaining amounts and window allowances, the pricing-model title (`CNY / 1M tokens`) and its input / cache-read / cache-write / output rates, this chat's list-price estimate and per-model costs, the usable-token weighted average, and every per-model historical weighted average.
- Per-model weighted averages in **Settings → Session token statistics** follow the selected currency too.
- CNY values use `￥` consistently and are never mixed with `$`. If CNY is selected while no exchange rate is available, monetary values show `—` with a notice instead of falling back to USD.
- CNY display only: the USD catalogue prices, quota formulas and token quantities are unchanged; converted per-1M-token rates and estimates are rounded from the daily rate for display.
- Added a rendered detail-card regression test that checks every CNY / USD value and the missing-rate state. Test suite: 35 passing.

## 1.0.0 — 2026-12-22

First public release.

- Composer dock with three views: remaining / total equivalent credit (USD or CNY), used percentages, and forecast usable tokens.
- Usable-token forecast from the selected model's own effective historical mix, current Go metering rates, active time-of-day multiplier and next-request context tier; global included-models mix as fallback.
- Daily USD→CNY conversion with ExchangeRate-API primary and Frankfurter/ECB fallback, refreshed at startup and 00:01 Beijing time, plus manual refresh that keeps the last good rate on failure.
- Local all-session paid `opencode-go` token statistics grouped by model, with weighted average under base Go rates.
- Settings token-statistics management: exclude a model from all-model totals (own-history forecast still works for an excluded selected model), or manually delete its accumulated statistics after confirmation.
- Models retired or updated are retained by default, marked with a red “Offline” badge in Settings and Details, and announced once with an informational popup; they keep counting in totals and fallback until the user excludes or deletes them.
- Rate card explicitly labelled as OpenCode Go metering rates (not Zen/Console pay-as-you-go); cache-write row shown only when separately and positively priced.
- 34 regression tests.
