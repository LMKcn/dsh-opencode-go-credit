<p align="center"><img src="icon.svg" width="96" height="96" alt="OpenCode Go Credit icon"></p>

# OpenCode Go Credit for DeepSeek Harness

**See what your OpenCode Go quota is worth — in money and in tokens you can still spend.**

A DeepSeek Harness (DSH) plugin that puts a live three-window quota meter under the composer. It converts OpenCode Go / Go Plus usage into remaining equivalent credit in **USD or CNY**, then forecasts **how many tokens that credit can still buy** from your own historical token mix and the model's current Go rates. It also splits the remaining monthly credit into an **advisory daily budget** that is rebalanced every Beijing day — visible in the same three views, allowed to go negative or over 100%, and never enforced. A separate current-chat dock figure shows total settled tokens or estimated cumulative cost; cost can use USD or CNY through the same daily/manual FX controls.

[中文说明](README.zh.md)

> Independent community plugin. Not affiliated with OpenCode or DeepSeek. All amounts and token counts are forward-looking estimates, not account balances or guarantees.

## One-click install

Copy the line below, paste it into **Plugins → Add plugin** in DSH Desktop (or the matching dialog in DSH Web), and click **Install**. DSH downloads the plugin directly from GitHub; no build step is needed.

```text
https://github.com/LMKcn/dsh-opencode-go-credit
```

After installation, enable the plugin and open **Settings → Go credit** to choose your plan tier.

## Why this plugin

| Feature | What it does |
|---|---|
| **Usable-token forecast** | Turns each window's remaining Go credit into an estimated token budget (`K / M / G`) using the selected model's own cache-hit / non-cached-input / output mix, current Go rate card, active peak multiplier and next-request context tier. |
| **Quota currency conversion** | Shows remaining / total equivalent value in USD, or CNY using a daily USD→CNY rate refreshed at startup and 00:01 Beijing time. The quota currency applies to its detail-card rates, estimates and weighted averages. Formula: model monthly Go allowance × window share × (1 − used%). |
| **Three quota views in the dock** | Remaining/total amount, used percentages, or forecast usable tokens. The daily budget follows the same three views. |
| **Advisory daily budget** | Splits remaining monthly credit across whole Beijing days left; fixed during the day, rebalanced next day from the remaining monthly balance. Negative remaining and >100% used are shown, with the same ≥70% orange / ≥90% red warnings; never blocks usage. |
| **Current-chat usage** | Adds a separate dock summary of total settled tokens or estimated cumulative cost. Cost has its own USD/CNY selector and reuses the same FX rate; each call is priced by its route model, request time, peak multiplier and context tier. |
| **Per-model token accounting** | Scans local DSH sessions incrementally, groups paid `opencode-go` usage by provider + model, and shows calls, total tokens, cache/non-cache/output shares and historical weighted average. |
| **User-controlled statistics** | In Settings, exclude a model from all-model totals, or manually delete its accumulated statistics (with confirmation). Retired/updated models are kept by default, marked **Offline** in red, and announced with a one-time popup. |
| **Local-first** | The API key stays in DSH credentials on the Host. Chat content is never sent anywhere; no telemetry. State is a small local JSON file. |

## Daily budget — planned, never enforced

Besides the three plan windows, the dock shows a separate **Day** group for the selected paid Go model. It is an advisory spending plan: the plugin only displays it and never blocks, throttles or terminates usage. The same three dock views and the same warning colours apply to it.

| Dock view | What the daily group shows | Example |
|---|---|---|
| Amount | Signed remaining daily budget / today's budget, in USD or CNY | `日 -￥10.00/￥100.00` or `-$6.67/$3.33` |
| Used percent | Today's used amount ÷ today's fixed budget × 100, **not capped at 100%** | `日 300%` or `Day 120%` |
| Tokens | Estimated remaining tokens from the signed remaining amount at the same weighted average price as the forecast | `日 -98M` |

### How the day is counted

- A budget day is a **Beijing (UTC+8) calendar day, 00:00–24:00**. It does not reset at the monthly renewal clock time.
- **Whole days only.** Remaining days = today through the calendar date on which the monthly allowance resets, both inclusive. Today counts as a full day even if the subscription started at 18:00 with six hours left. The reset date also counts as a full day even though service ends or the allowance updates at, say, 18:07. A reset exactly at 00:00 ends the previous calendar day instead.
- The red line in Details states when the monthly allowance updates, in Beijing time and **to the minute**, taken from the official monthly `resetsAt` (never assumed to be midnight or month-end). On the cycle's last day it explicitly says today's update clock time and that, without renewal, the cycle's service ends then while today still counts as a full day.

### The daily budget and next-day rebalancing

```text
First observation of a day (day 1 of tracking):
  openingRemaining = current remaining monthly equivalent credit
  dailyBudget      = openingRemaining ÷ whole days left (today included)

Later the same day:
  dailyBudget is fixed;  dailyUsed = openingRemaining − current remaining monthly credit
  dailyRemaining = dailyBudget − dailyUsed        (may be negative)
  usedPercent    = dailyUsed ÷ dailyBudget × 100  (may exceed 100%)

Next Beijing day (same monthly cycle):
  openingRemaining = last observed remaining monthly credit (or current, if it rose)
  dailyBudget      = openingRemaining ÷ days left again
```

Illustrative example: a $100 monthly allowance with 30 whole days left gives a $3.33 budget on day 1.

- Spend **$10** on day 1: monthly remaining becomes $90. Day 1 still had a $3.33 budget, so it shows −$6.67 remaining and 300% used. On day 2, `$90 ÷ 29 ≈ $3.10` — tomorrow is **reduced**.
- Spend only **$1** on day 1: monthly remaining becomes $99. On day 2, `$99 ÷ 29 ≈ $3.41` — tomorrow is **increased**.
- The same logic repeats every day. A changed monthly reset timestamp or monthly allowance starts a fresh cycle from the current reading.

### Warnings, overspending and limits

- Warning colours reuse the existing thresholds on the **daily** used percentage: below 70% normal, **≥70% orange**, **≥90% red**. Values above 100% stay red; nothing is blocked or terminated.
- Remaining may be negative; the percent may exceed 100%; the token estimate may be negative. Money and token values keep the sign (`-￥…` / `-$…` / `-98M`). The progress bar is capped only visually at 100%.
- The daily budget is split from the selected model's **equivalent monthly credit**, not a separate account cash balance or a second quota pool. Changing the plan or pricing model uses a separate plan; daily spend is not summed across models.
- **Integer granularity:** the official usage endpoint reports whole-number monthly percentages, so daily spend moves in steps of about 1% of the monthly allowance on the selected model (about $1 on a $100 month). Small calls may not move the reading until the next step. Details show the step in the selected currency.
- **Observation boundaries:** tracking starts with the first successful usage reading for that model/plan. While DSH is open the Host polls and rolls the ledger at Beijing midnight. If DSH is closed across midnight, the change since the last observation is attributed to the next opened day; usage that happened entirely while closed cannot be split between missed days. Offline use on other clients counts only when the official monthly reading changes. If no valid monthly reset time is available, the daily group is omitted and Details says so.
- The daily plan is stored separately in `~/.dsh/opencode-go-credit/daily-quota.json` (day key, reset timestamp, monthly limit, opening and budget amounts, last observed remaining). Existing `stats-state.json` is untouched.
## Forecast strategy — how usable tokens are estimated

The estimate is deliberately model-specific: output and reasoning shares differ a lot between models, so a global average would misprice the next token. For each window $w$:

```text
1. remainingUSD[w] = monthlyUsage(model, plan) × windowRatio[w] × (1 − usedPercent[w] / 100)
   windowRatio: 5h = 0.2, weekly = 0.5, monthly = 1.0

2. Choose the token-mix source:
   • own = selected model's own effective historical buckets
           (cacheRead, uncached input, output; reasoning is included in output)
   • global = aggregate mix of all paid models currently INCLUDED in all-model totals
     used only when the selected model has no effective own history

3. Resolve effective Go rates for the selected model at the current moment:
   base input / cache-read / cache-write / output rates from the Go catalogue,
   with context-tier overrides for the next request estimate when applicable,
   then the active time-of-day multiplier (e.g. DeepSeek weekday peak ×2).
   Missing cache-read or cache-write tariff falls back to the ordinary input rate.

4. Weighted price per 1M tokens:
   p = (cacheRead × rateRead + uncachedInput × rateInput
        + cacheWrite × rateWrite + output × rateOutput) / totalTokens
   where each rate is the effective rate from step 3.

5. Estimated usable tokens for this window:
   usable[w] = remainingUSD[w] ÷ (p / 1,000,000) = remainingUSD[w] × 1,000,000 / p
```

### Worked example (illustrative)

Suppose DeepSeek V4.1 Flash history has this composition: 98% cache-read input, 1.6% uncached input, 0.4% output; base Go rates are `$0.003 / $0.15 / $0.60` per 1M for cache-read / input / output.

- Weighted cost for 1M historical tokens: `980,000×0.003 + 16,000×0.15 + 4,000×0.60 = $7.74` per 1M tokens, i.e. about **$0.00774 / 1M tokens** on average.
- With `$20` remaining in the 5-hour window: `20 / 0.00774 ≈ 2,584M`, shown as about **2.58G tokens**.
- If the current request hits a ×2 peak multiplier, the effective weighted price doubles and the forecast roughly halves. A longer-context tier or lower cache-hit rate also raises the average price.

This is an estimate of purchasing power under **OpenCode Go metering rates**. It is not a guarantee: cache-hit rate, output length, reasoning effort, peak hours, context tiers and catalogue prices can all change the real cost. A plan or billing mode that charges differently will produce different actual bills.

### Why own history, and what the fallback does

- **The selected model has its own retained history:** use its own mix, even if the user excluded it from all-model totals. This keeps the forecast representative of that model.
- **No own history (never used, or its stats were manually deleted):** borrow only the composition (cache/non-cache/output shares) from models currently included in all-model totals, then price that mix with the **selected model's** current rates. The detail card says when the global fallback is used.
- **Excluding a model from all-model totals** removes it from aggregate totals, shares and the global fallback mix, but does not erase its own history for its own forecast.
- **Offline models stay in the fallback/totals by default**, so retiring a heavily used model does not shrink the sample pool.

### Rate source: Go metering ≠ Console/Zen pay-as-you-go

The plugin reads `cost` from the **OpenCode Go** models endpoint (`https://opencode.ai/inference/go/v1/models`). Go uses these per-million-token rates to meter included usage across Go, Go Plus and Go Teams. The Console/Zen pay-as-you-go table is a separate product with separate prices and promotions; numbers on the two tables are not expected to match. If Go runs out and *Use balance* falls back to Console balance, actual wallet charges follow Console rules.

Cache writes are provider-specific: DeepSeek-style automatic prefix caching bills a cache miss at the ordinary input price and creates a reusable prefix — there is no separate write fee. Explicit-cache providers may report cache-write tokens at their own tariff (DSH's `cacheWriteTokens` bucket); storage fees charged by capacity × time on some platforms are outside token buckets and outside this plugin's estimate. The rate card only shows a cache-write row when the Go catalogue lists a positive separate write price.

## What you see

### Dock meter

- **Amount view:** `Go · 5h $20.00/$20.00 · Week $38.50/$50.00 · Month $89.00/$100.00 · Day -$0.67/$3.33`; switch the secondary option to CNY to convert with the daily rate. The quota currency applies to monetary values in Details and session statistics. If CNY is selected before a rate is available, those values show `—` with a notice rather than falling back to USD. Daily remaining is signed.
- **Percent view:** used percentage for each window, plus an uncapped daily used percentage (for example `日 120%`).
- **Tokens view:** estimated usable tokens for each window and the daily remaining estimate (negative when overspent), automatically scaled to K / M / G.
- **Current-chat summary:** independently show total settled tokens or estimated cumulative cost. Cost can be displayed in USD or CNY; it uses the same FX rate, automatic schedule and manual refresh action as the quota view. If CNY is selected before a valid rate is loaded, the dock triggers one FX refresh; failed Host fetches retry automatically with bounded backoff (30s to 10m), and the dock shows a clear status until a rate is available.
- Colors escalate at ≥70% used (warning orange) and ≥90% (danger red) for every window and for the daily budget; >100% is still red. If the official usage refresh fails, the last good reading stays visible with a stale marker.

### Detail card (click the dock meter)

- Window amounts, reset countdowns and formulas.
- Window remaining amounts and allowances in the selected currency.
- **Daily budget block:** used today, signed remaining / today's budget, uncapped used percentage and bar, estimated remaining tokens, the split `budget = remaining monthly credit ÷ days left`, integer-percentage granularity, and the rebalancing rule. A **red line** gives the monthly reset time in Beijing time to the minute; on the last day it names today's exact clock time and explains that the day still counts in full.
- Current Go rates for the selected pricing model (in USD or CNY / 1M tokens; CNY converts the catalogue's USD rates with the daily rate and shows up to four decimals), with cache-write row only when separately charged.
- This chat: total tokens across all buckets, settled calls, cache-hit / non-cached / output breakdown, cache-hit rate, estimated cumulative value in the quota currency, per-model breakdown and any unpriced calls.
- All local sessions: paid Go usage grouped by model; tokens, shares and historical weighted average in the selected currency. Offline models stay listed with a red **Offline** badge by default; excluded models are hidden from this list with a notice.
- The usable-token estimate keeps the same token quantities; only its weighted average per 1M tokens is converted to the selected currency.

### Settings → Go credit

- Quota display mode/currency, plan (Go / Go Plus), optional fixed pricing model and manual FX refresh. The daily budget follows the selected quota view, currency, plan and pricing model; it has no separate toggle. A separate current-chat setting switches between total tokens and cumulative cost; its USD/CNY selector appears only for cost and reuses the same FX refresh. Currency conversion is display-only: internal calculations stay in USD.
- **Session token statistics:** one row per used paid model. Exclude it from all-model totals (unchecked by default = included), or delete its accumulated statistics after confirmation.
- **Offline retention:** when a model disappears from the current Go catalogue, its history is kept and counted by default, marked **Offline** in red in Settings and Details, and a one-time notice explains that it was retired or updated. If it returns to the catalogue, the badge clears. Only a manual delete removes its old accumulation.

## Install

Requirements: DeepSeek Harness with the `opencode-go` provider configured and an OpenCode Go subscription/key (the plugin resolves DSH's `OPENCODE_GO_API_KEY` credential), plus Go / Go Plus plan selection in Settings.

Install from GitHub (no build step):

- **DSH Desktop / Web:** copy `https://github.com/LMKcn/dsh-opencode-go-credit` into **Plugins → Add plugin** and click **Install** (see [One-click install](#one-click-install)).
- **CLI:**

  ```sh
  dsh plugin --profile <your-profile> add github:LMKcn/dsh-opencode-go-credit
  ```

  The full HTTPS URL works here too.

After enabling, open **Settings → Go credit** to choose your real plan tier; the official usage API reports only integer percentages, not whether you are on Go or Go Plus.

## Privacy and stored data

- Host-side only: API key is resolved from DSH credentials and sent only to the OpenCode Go endpoints; it is never included in client payloads or logs from this plugin.
- Local network calls: OpenCode Go `usage` / `models`, and daily USD→CNY from ExchangeRate-API with Frankfurter/ECB fallback.
- Local state: `~/.dsh/opencode-go-credit/stats-state.json` stores only aggregate model statistics controls (exclusions, deletion baselines, offline markers/last-known tariff snapshot and pending notices). `daily-quota.json` stores the small advisory budget ledger (model/plan key, Beijing day key, reset timestamp, monthly limit, opening/budget/last observed remaining amounts). No chat text, prompts or responses are stored by this plugin.
- DSH session logs stay untouched. Deleting statistics only changes this plugin's derived aggregation.

## Limitations

- Official quota percentages are rounded integers; equivalent USD amounts and the daily plan are estimates. Daily spend is derived from changes in the official monthly percentage and therefore moves in coarse steps of about 1% of the monthly allowance; it is not a metered bill. Tracking starts at the first observation and cannot reconstruct usage that happened while the plugin was never running.
- Local history only covers calls recorded by DSH; token totals include settled routes, while cost is priced only when the request's model/provider can be matched to the current OpenCode Go catalogue. Other routes remain in the token total but are unpriced; when some calls can be priced the amount is prefixed with ≥, and if none can be priced it shows —.
- Historical cost evaluates each call with its recorded model, request time and input context against the currently available Go tariff definitions, including matching peak multipliers and context tiers. The catalogue does not provide versioned historical base prices, so retroactive base-price changes cannot be reconstructed.
- The forecast cannot know future cache hits, output/reasoning lengths, peak timing or future price changes.
- Offline detection is by model ID leaving the latest successfully fetched Go catalogue. A display-name or price change under the same ID is treated as the same model; an empty/failed catalogue fetch never marks models offline.

## Development

Zero runtime dependencies, plain ES modules. Requires Node ≥20 for tests (DSH's bundled Electron can run them too).

```sh
node --test tests/core.test.mjs tests/client.test.mjs tests/daily.test.mjs
```

Files: `index.js` (Host service, rate/state management), `lib/` (catalog, pricing, FX, aggregation, conversation folding, daily budgeting), `client.js` (dock UI, detail card, settings, local preferences), `locale/` metadata, `tests/` regression suite.

## License

MIT © LMK. See [LICENSE](LICENSE).
