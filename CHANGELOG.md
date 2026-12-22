# Changelog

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
