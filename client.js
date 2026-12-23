/**
 * Client half of OpenCode Go equivalent credit.
 * Registers a compact composer-dock meter, its click-open detail card, and a
 * Settings section that switches the dock between remaining amount / total,
 * used percentages, and estimated usable tokens. All money is computed on the Host.
 */
window.__ModuleLoader__.load({
  id: 'dsh-opencode-go-credit',
  factory(require) {
    const React = require('react');
    const ReactDOM = require('react-dom');
    const h = React.createElement;

    const NS = 'opencode-go-credit';
    const ROUTE = '/opencode-go-credit.json';
    const GO_PROVIDER = 'opencode-go';
    const POLL_MS = 20000;
    const HOST_TIMEOUT_MS = 25000;
    const PANEL_MARGIN = 12;
    const PANEL_GAP = 8;
    const PREFS_KEY = 'dsh-opencode-go-credit.prefs.v1';
    const WINDOW_KEYS = ['rolling', 'weekly', 'monthly'];
    const PLANS = { go: 'Go', 'go-plus': 'Go Plus' };

    const DICT = {
      en: {
        brand: 'Go usage',
        cacheRead: 'Cache hit',
        uncached: 'Uncached',
        cacheWrite: 'Cache write',
        output: 'Output',
        loading: 'Loading',
        error: 'Unavailable',
        freeModel: 'Free model',
        noGoModel: 'No Go model selected',
        modelMissing: 'Not in Go catalogue',
        planNoLimit: 'No monthly allowance on this plan',
        'win.rolling': '5h',
        'win.weekly': 'Wk',
        'win.monthly': 'Mo',
        'win.daily': 'Day',
        'winLong.rolling': '5-hour window',
        'winLong.weekly': 'This week',
        'winLong.monthly': 'This month',
        'winLong.daily': 'Daily budget',
        remain: '{win} left {amount}',
        'tool.title': 'OpenCode Go equivalent credit',
        'tool.cacheRead': 'Cache-hit input {n} tokens',
        'tool.uncached': 'Uncached input {n} tokens',
        'tool.cacheWrite': 'Cache-written input {n} tokens',
        'tool.output': 'Output {n} tokens',
        'tool.cost': 'This chat at list prices {cost}',
        'tool.chatTokens': 'This chat {amount} tokens',
        'tool.chatCost': 'This chat {amount}',
        'tool.chatFxUnavailable': 'This chat — · CNY rate unavailable',
        'tool.remaining': '{win} equivalent remaining credit {amount}',
        'tool.free': '{plan} free model; plan allowance is not converted',
        'tool.hint': 'Click for all three windows, the daily budget, cost details and all-session usage',
        stale: 'Update failed · last reading',
        'pair.remaining': '{win} {remaining}/{total}',
        'pair.percent': '{win} {percent}%',
        'pair.tokens': '{win} {amount}',
        'noTokenHistory': 'No usable-token estimate yet',
        'noTokenPrice': 'No base tariffs for token estimate',
        'tool.remainingPair': '{win} remaining {amount} of {total} equivalent allowance',
        'tool.percentUsed': '{win} used {percent}%',
        'tool.tokensAvailable': '{win} estimated {amount} usable tokens',
        'tool.dailyRemaining': '{win} remaining {amount} of {total} daily budget',
        'tool.dailyTokens': '{win} estimated remaining {amount} tokens',
        'tool.tokensUnavailable': 'Usable-token estimate unavailable',
        'tool.stale': 'Update failed; showing the last reading',
        'code.fx_unavailable': 'Exchange rate unavailable',
        'code.not_configured': 'No OpenCode Go API key',
        'code.key_expired': 'API key expired',
        'code.unauthorized': 'API key rejected',
        'code.no_subscription': 'No Go subscription',
        'code.unavailable': 'Go API unavailable',
        'code.http_error': 'Go request failed',
        'code.rate_limited': 'Rate limited; retry shortly',
        'code.network_error': 'Network error',
        'code.timeout': 'Request timed out',
        'code.unexpected_payload': 'Unexpected response',
        'code.internal_error': 'Host error',
        'code.pending': 'Waiting for first reading',
        'code.host_unreachable': 'Host route unreachable',
        'panel.title': 'OpenCode Go equivalent credit',
        'panel.resets': 'Resets in',
        'panel.resetAt': 'reset',
        'panel.noReset': 'No reset time reported',
        'panel.refreshFailed': 'Update failed. Showing the last reading.',
        'panel.source': 'Source',
        'panel.source.config': 'plugin config',
        'panel.source.credential': 'Harness credential',
        'panel.source.opencode-auth': 'OpenCode login',
        'panel.source.none': 'none',
        'panel.source.host': 'Host',
        'panel.refresh': 'Refresh',
        'panel.refreshing': 'Refreshing…',
        'panel.updated': 'Updated',
        'panel.model': 'Pricing model',
        'panel.followSession': 'Follows the current session model',
        'panel.manualModel': 'Fixed in Settings',
        'panel.notGoModel': 'This chat is not using an OpenCode Go model. Pick one in the model menu, or fix a Go pricing model in Settings.',
        'panel.modelMissing': 'The requested pricing model is not in the current Go catalogue.',
        'panel.noLimit': 'This model has no monthly allowance on the selected plan.',
        'panel.freeNote': 'This model is free and does not draw from the plan allowance, so equivalent remaining credit does not apply.',
        'panel.formula': 'Equivalent credit = this model\'s monthly allowance on the selected plan × window share × (1 − used ratio). It is the value of the remaining allowance at list price, not cash balance.',
        'panel.planNote': 'The official usage endpoint returns percentages only, not the plan tier. Go / Go Plus follows the choice in Settings.',
        'panel.quotaTitle': 'Plan windows · {plan}',
        'panel.used': '{percent}% used',
        'panel.capacity': 'Window allowance {amount}',
        'panel.conversationTitle': 'This chat',
        'panel.totalTokens': 'Total tokens',
        'panel.convLoading': 'Reading this chat\'s usage…',
        'panel.convFailed': 'This chat\'s usage is unavailable right now.',
        'panel.convEmpty': 'No settled model calls in this chat yet.',
        'panel.attempts': '{n} model calls',
        'panel.cacheHitRate': 'Cache hit rate {percent}%',
        'panel.estimatedCost': 'List-price estimate',
        'panel.costNote': 'Estimated per call from the actual model used, current Go catalogue rates, cache buckets, output, and the request\'s time multiplier and input-context tier. Historical base-price versions cannot be reconstructed.',
        'panel.costPeak': '{n} calls applied a time-of-day multiplier.',
        'panel.costNoPeak': 'No priced call matched a peak time multiplier; all used the base time rate.',
        'panel.costTier': '{n} calls were priced at a long-context tier.',
        'panel.costCacheWriteApprox': 'Cache-write TTL buckets were not reported; the lowest catalogue cache-write rate was used.',
        'panel.costAssumedRead': '{n} calls had no catalogue cache-read rate; the ordinary input price was used.',
        'panel.costAssumedWrite': '{n} calls had no catalogue cache-write rate; the ordinary input price was used.',
        'panel.costUnpriced': '{n} calls used a model/provider outside the current OpenCode Go tariff catalogue (for example another provider or a retired model). Their tokens are still in this chat\'s statistics, but are not included in the amount.',
        'panel.priceTitle': 'Current pricing model · OpenCode Go rates · {currency} / 1M tokens',
        'panel.priceInput': 'Input',
        'panel.priceCacheRead': 'Cache read',
        'panel.priceCacheWrite': 'Cache write',
        'panel.priceOutput': 'Output',
        'panel.pricePeak': 'Peak multipliers and context tiers are applied per request when they match.',
        'panel.priceNoWrite': 'This model has no separate cache-write charge in its Go rate card: uncached input is billed at the ordinary input rate.',
        'panel.priceNo': 'No tariff metadata for this model.',
        'panel.dailyTitle': 'Daily budget',
        'panel.dailyUsed': 'Used today {amount}',
        'panel.dailyTokens': 'Est. remaining {tokens} tokens',
        'panel.dailyBudget': 'Today\'s budget {budget} = remaining monthly credit {remaining} ÷ {days} days left.',
        'panel.dailyReset': 'Monthly allowance updates at {time} (Beijing time, to the minute).',
        'panel.dailyResetToday': 'Last day of this cycle: the monthly allowance updates today at {time} (Beijing time, to the minute). Without renewal, this cycle\'s service ends then; today still counts as a full budget day.',
        'panel.dailyRule': 'Days run 00:00–24:00 Beijing time; today and the reset date each count as a whole day. Today\'s budget stays fixed. Overspending only adds a red warning and never stops service: remaining may be negative and used may exceed 100%. Tomorrow is rebalanced as the then-remaining monthly credit ÷ days left — higher after underspending, lower after overspending.',
        'panel.dailyGranularity': 'Official usage is rounded to whole percentages, so today\'s used amount changes in steps of about {step} on this plan.',
        'panel.dailyUnavailable': 'Daily budget unavailable: the official usage response has no usable monthly reset time yet.',
        'panel.modelLine': 'Cache {cache} · Uncached {uncached} · Output {output}',
        'panel.groupWidths': '5-hour {rolling} · Week {weekly} · Month {monthly} of the monthly allowance',
        'unit.min': '{n}m',
        'unit.hour': '{n}h',
        'unit.day': '{n}d',
        'settings.nav': 'Go credit',
        'settings.title': 'OpenCode Go equivalent credit',
        'settings.groupDisplay': 'Composer dock',
        'settings.modeLabel': 'Displayed window',
        'settings.modeDesc': 'Choose how quota appears under the composer. Click the dock reading to inspect all three windows, the daily budget and cost details.',
        'settings.modeFive': '5-hour only',
        'settings.modeWeekMonth': 'Week + month',
        'settings.displayLabel': 'Dock display',
        'settings.displayDesc': 'Choose one of three views: remaining amount / total (only this view offers currency), used percentage, or estimated usable tokens from all local history. The advisory daily budget follows the same selected view. Click the dock to open full details.',
        'settings.displayAmount': 'Remaining / total',
        'settings.displayPercent': 'Used percent',
        'settings.displayTokens': 'Usable tokens',
        'settings.conversationGroup': 'Current conversation',
        'settings.conversationModeLabel': 'Current-chat display',
        'settings.conversationModeDesc': 'Independent of the quota view. Show total settled tokens or estimated cumulative cost, priced per request by its model, request time and context tier.',
        'settings.conversationTokens': 'Total tokens',
        'settings.conversationCost': 'Cumulative cost',
        'settings.conversationCurrencyLabel': 'Current-chat currency',
        'settings.conversationCurrencyDesc': 'Only affects the current-chat dock figure. CNY uses the same USD→CNY rate and automatic/manual refresh controls below.',
        'settings.currencyLabel': 'Currency',
        'settings.currencyDesc': 'Applies to quota amounts, the detail card (window allowances, Go rates per 1M tokens, list-price estimates and weighted averages) and session statistics. The current-chat dock figure has a separate currency setting. OpenCode prices are in USD; CNY values use the daily USD→CNY rate below.',
        'panel.fxUnavailable': 'CNY is selected, but no exchange rate is available yet. Monetary values stay hidden instead of falling back to USD; retrying automatically — you can also refresh in Settings.',
        'settings.currencyUsd': '＄USD',
        'settings.currencyCny': '￥CNY',
        'settings.planLabel': 'Membership plan',
        'settings.planDesc': 'The official usage endpoint does not disclose the plan tier. Pick the plan you actually pay for; equivalent amounts use its monthly allowance for the selected model.',
        'settings.groupPricing': 'Pricing model',
        'settings.modelLabel': 'Model used for conversion',
        'settings.modelDesc': 'By default this follows the current conversation\'s OpenCode Go model. If you use another provider, fix a Go model here to preview its remaining credit and usable-token estimate.',
        'settings.modelFollow': 'Follow the current session',
        'settings.modelLoading': 'Reading the Go model catalogue…',
        'settings.modelUnavailable': 'Model catalogue unavailable. Reopen Settings to retry.',
        'settings.modelSavedUnknown': '{id} (not in catalogue)',
        'settings.foot': 'Display preferences are stored in the current browser. Equivalent amounts come from official percentages rounded to whole numbers; usable tokens are a forward-looking estimate from historical token mix and base catalogue prices, not a guaranteed quota. The daily budget is an advisory plan split from the rounded monthly reading: overspending only turns the warning red and is never enforced.',
        'settings.statsTitle': 'Session token statistics',
        'settings.statsDesc': 'Only paid Go models with effective usage are listed, one row per model. Changes here update the detail card and all-model totals immediately. Models that disappear from the live catalogue are marked “Offline” in red: their history is kept and still included by default until you exclude or delete it. Deleted statistics stay removed even though DSH logs are untouched; only usage after deletion accumulates again.',
        'offlineBadge': 'Offline',
        'settings.statsSummary': '{attempts} calls included · {tokens} tokens across included models',
        'settings.statsNone': 'No paid Go model usage recorded yet.',
        'settings.statsUnavailable': 'Session statistics are unavailable right now.',
        'settings.statsExcludedBadge': 'Excluded from totals',
        'settings.statsExcludedNote': '{n} model(s) excluded from all-model totals. Each excluded model still uses its own history when selected in a chat.',
        'settings.statsAllExcluded': 'All used models are currently excluded from all-model totals.',
        'settings.statsExcludeCheckbox': 'Exclude from all-model totals',
        'settings.statsDelete': 'Delete stats',
        'settings.statsAttempts': '{n} calls',
        'settings.statsAvg': 'Weighted avg {rate} / 1M tokens',
        'settings.statsShares': 'Cached {cache}% · Non-cached {input}% · Output {output}%',
        'settings.statsActionError': 'Action failed. Please try again.',
        'settings.deleteTitle': 'Delete token statistics for {model}?',
        'settings.deleteText': 'This removes all accumulated token statistics for this model from the plugin and from all-model totals. DSH chat logs are not modified. New calls using this model start a fresh counter. This cannot be undone.',
        'settings.deleteCancel': 'Cancel',
        'settings.deleteConfirm': 'Delete statistics',
        'notice.titleOffline': 'Model retired or updated',
        'notice.titleDeleted': 'Token statistics deleted',
        'notice.offlineBody': 'These models are no longer in the current OpenCode Go catalogue (retired or replaced by a newer version): {models}. Their historical token statistics are retained and still included in all-model totals by default. Settings and details now mark them “Offline” in red; you may still exclude them from totals or delete their statistics in Settings.',
        'notice.deletedBody': 'Historical token statistics for {models} were deleted. New usage accumulates again from zero. DSH session logs were not modified.',
        'notice.ack': 'Got it',
        'fx.title': 'USD → CNY rate',
        'fx.desc': 'Refreshes when DSH starts and daily at 00:01 Beijing time; failed fetches retry automatically with backoff. You can also refresh manually.',
        'fx.rate': '1 USD = {rate} CNY',
        'fx.updated': 'Fetched at {time} (Beijing)',
        'fx.rateDate': 'Rate date {date}',
        'fx.source': 'Source: {source}',
        'fx.refresh': 'Refresh rate',
        'fx.refreshing': 'Refreshing…',
        'fx.notReady': 'No exchange rate yet; CNY is unavailable until a refresh succeeds.',
        'fx.failed': 'Refresh failed; the last successful rate is still in use.',
        'fx.failedNone': 'Refresh failed. Try again shortly.',
        'fx.source.exchangerate-api': 'ExchangeRate-API',
        'fx.source.frankfurter-ecb': 'Frankfurter · ECB reference',
        'panel.globalTitle': 'All sessions · paid OpenCode Go models',
        'panel.globalTotal': '{sessions} stored sessions · included {attempts} calls · {tokens} tokens',
        'panel.globalEmpty': 'No settled paid Go model calls are recorded yet.',
        'panel.globalUnavailable': 'Stored sessions are unavailable right now.',
        'panel.globalAttempts': '{n} calls',
        'panel.globalShares': 'Cached input {cache}% · Non-cached input {input}% · Output {output}%',
        'panel.globalAvg': 'Weighted avg {rate} / 1M tokens',
        'panel.globalNote': 'Only paid opencode-go models in local DSH records are counted; fork-inherited prefixes are deduplicated. Models marked Offline are no longer in the live catalogue but keep their history and remain included by default. Models excluded from all-model totals are hidden here and can be managed in Settings. Shares use all tokens as denominator; cache writes count as non-cached input. Per-model weighted averages below use base catalogue prices (offline models use their last-known Go rates); the usable-token estimate above applies a peak multiplier or long-context tier when active for the current chat.',
        'panel.globalExcludedNote': '{n} model(s) are excluded from totals and hidden here ({models}). Manage or delete them in Settings → Go credit.',
        'panel.globalAllExcluded': 'All used models are currently excluded from all-model totals. Re-include them in Settings → Go credit to see them here.',
        'panel.tokenTitle': 'Usable-token estimate',
        'panel.tokenModel': 'Uses {model}\'s own historical token mix and base catalogue prices.',
        'panel.tokenGlobal': '{model} has no history yet; its prices are applied to the all-paid-models historical mix.',
        'panel.tokenAvg': 'Weighted avg {rate} / 1M tokens',
        'panel.tokenMultiplier': 'Current time-of-day multiplier ×{factor} applied.',
        'panel.tokenTier': 'Current chat meets the long-context tier; its tariffs are applied.',
        'panel.tokenBase': 'Current conditions use base catalogue prices (no peak multiplier or long-context tier).',
        'panel.tokenContext': 'Next-request context estimate {tokens} tokens.',
        'panel.tokenWin': '{win} {tokens} tokens',
        'panel.tokenUnavailable': 'Not enough history to estimate usable tokens yet.',
        'panel.tokenNoIncluded': 'No included model history is available for the global fallback. Re-include a model in Settings or select one with its own history.',
        'panel.tokenNoPrice': 'The selected model has no base tariffs to price the estimate.'
      },
      zh: {
        brand: 'Go 用量',
        cacheRead: '缓存命中',
        uncached: '非缓存',
        cacheWrite: '缓存写',
        output: '输出',
        loading: '读取中',
        error: '不可用',
        freeModel: '免费模型',
        noGoModel: '未选 Go 模型',
        modelMissing: '不在 Go 价目',
        planNoLimit: '该档位无月额度',
        'win.rolling': '5h',
        'win.weekly': '周',
        'win.monthly': '月',
        'win.daily': '日',
        'winLong.rolling': '5 小时',
        'winLong.weekly': '本周',
        'winLong.monthly': '本月',
        'winLong.daily': '日额度',
        remain: '{win}剩 {amount}',
        'tool.title': 'OpenCode Go 等效余额',
        'tool.cacheRead': '缓存命中输入 {n} tokens',
        'tool.uncached': '非缓存输入 {n} tokens',
        'tool.cacheWrite': '缓存写入输入 {n} tokens',
        'tool.output': '输出 {n} tokens',
        'tool.cost': '本对话按标价折算 {cost}',
        'tool.chatTokens': '本对话 {amount} tokens',
        'tool.chatCost': '本对话 {amount}',
        'tool.chatFxUnavailable': '本对话 — · 汇率暂不可用',
        'tool.remaining': '{win}等效剩余充值金额 {amount}',
        'tool.free': '{plan} 免费模型，不折算套餐额度',
        'tool.hint': '点击查看三窗口、日额度、费用与全部会话用量明细',
        stale: '更新失败·上次读数',
        'pair.remaining': '{win} {remaining}/{total}',
        'pair.percent': '{win} {percent}%',
        'pair.tokens': '{win} {amount}',
        'noTokenHistory': '暂无可用 token 估算',
        'noTokenPrice': '无基础报价，无法估算 token',
        'tool.remainingPair': '{win}剩余 {amount}，总额 {total}',
        'tool.percentUsed': '{win}已用 {percent}%',
        'tool.tokensAvailable': '{win}估算可用 {amount} tokens',
        'tool.dailyRemaining': '{win}剩余 {amount}，当日预算 {total}',
        'tool.dailyTokens': '{win}预计剩余 {amount} tokens',
        'tool.tokensUnavailable': '暂无足够历史估算可用 token',
        'tool.stale': '更新失败，显示上次读数',
        'code.fx_unavailable': '汇率不可用',
        'code.not_configured': '未找到 OpenCode Go API Key',
        'code.key_expired': 'API Key 已过期',
        'code.unauthorized': 'API Key 被拒绝',
        'code.no_subscription': '未订阅或未开通 Go',
        'code.unavailable': 'Go 接口不可用',
        'code.http_error': 'Go 请求失败',
        'code.rate_limited': '请求被限流，请稍后重试',
        'code.network_error': '网络错误',
        'code.timeout': '请求超时',
        'code.unexpected_payload': '响应格式异常',
        'code.internal_error': 'Host 内部错误',
        'code.pending': '等待首次读取',
        'code.host_unreachable': 'Host 路由不可达',
        'panel.title': 'OpenCode Go 等效余额',
        'panel.resets': '重置倒计时',
        'panel.resetAt': '重置',
        'panel.noReset': '接口未返回重置时间',
        'panel.refreshFailed': '更新失败，显示上次读数。',
        'panel.source': '来源',
        'panel.source.config': '插件配置',
        'panel.source.credential': 'Harness 凭据',
        'panel.source.opencode-auth': 'OpenCode 登录',
        'panel.source.none': '无',
        'panel.source.host': 'Host',
        'panel.refresh': '刷新',
        'panel.refreshing': '刷新中…',
        'panel.updated': '更新于',
        'panel.model': '折算模型',
        'panel.followSession': '跟随当前会话模型',
        'panel.manualModel': '设置中固定',
        'panel.notGoModel': '当前对话没有选择 OpenCode Go 模型。请在模型菜单选择 Go 模型，或在设置里固定一个用于折算的 Go 模型。',
        'panel.modelMissing': '所请求的折算模型不在当前 Go 价目目录中。',
        'panel.noLimit': '该模型在所选套餐下没有可用月额度。',
        'panel.freeNote': '该模型免费，不消耗套餐月额度，因此不适用等效剩余充值金额。',
        'panel.formula': '等效金额 = 所选模型在该档位的月额度 × 窗口占比 × (1 − 已用比例)。它是剩余额度按标价折算的价值，不是账户现金余额。',
        'panel.planNote': '官方 usage 接口只返回已用百分比，不返回套餐档位；Go / Go Plus 以设置为准。',
        'panel.quotaTitle': '套餐窗口 · {plan}',
        'panel.used': '已用 {percent}%',
        'panel.capacity': '窗口额度 {amount}',
        'panel.conversationTitle': '本对话用量',
        'panel.totalTokens': '总 token 量',
        'panel.convLoading': '正在读取本对话用量…',
        'panel.convFailed': '本对话用量暂时不可用。',
        'panel.convEmpty': '本对话尚无已结算的模型调用。',
        'panel.attempts': '{n} 次模型调用',
        'panel.cacheHitRate': '缓存命中率 {percent}%',
        'panel.estimatedCost': '标价折算',
        'panel.costNote': '按每条请求实际使用的模型，套用当前 Go 目录价目，并计入缓存桶、输出、请求时段倍率与输入上下文档位逐次估算；目录不保留历史基础价版本，无法还原已追溯修改的旧价。',
        'panel.costPeak': '其中 {n} 次请求适用时段倍率。',
        'panel.costNoPeak': '已计价请求均未命中峰时倍率，全部按基础时段价计。',
        'panel.costTier': '其中 {n} 次请求按长上下文档位计价。',
        'panel.costCacheWriteApprox': '接口未给出缓存写入的 TTL 分桶，金额按目录中最低缓存写价估算。',
        'panel.costAssumedRead': '有 {n} 次请求的目录缺少缓存读单价，按普通输入价估算。',
        'panel.costAssumedWrite': '有 {n} 次请求的目录缺少缓存写单价，按普通输入价估算。',
        'panel.costUnpriced': '有 {n} 次调用使用的模型或提供方不在当前 OpenCode Go 价目内（例如其他提供方，或已下架的模型）。其 token 仍计入本对话统计，但未计入金额。',
        'panel.priceTitle': '当前折算模型 · OpenCode Go 价目 · {currency} / 1M tokens',
        'panel.priceInput': '输入',
        'panel.priceCacheRead': '缓存读',
        'panel.priceCacheWrite': '缓存写',
        'panel.priceOutput': '输出',
        'panel.pricePeak': '逐请求匹配时段倍率与上下文档位后计价。',
        'panel.priceNoWrite': '该模型的 Go 价目没有单独的缓存写收费：未命中输入按普通输入价计，不另收缓存写费。',
        'panel.priceNo': '暂无该模型的价目信息。',
        'panel.dailyTitle': '日额度',
        'panel.dailyUsed': '今日已用 {amount}',
        'panel.dailyTokens': '预计剩余 {tokens} tokens',
        'panel.dailyBudget': '今日预算 {budget} = 剩余月额度 {remaining} ÷ 剩余 {days} 天。',
        'panel.dailyReset': '月额度将于 {time} 更新（北京时间，精确到分钟）。',
        'panel.dailyResetToday': '今天为本周期最后一天：月额度将于今天 {time} 更新（北京时间，精确到分钟）；不续约时本周期服务届时结束，但今天仍按一整天计划。',
        'panel.dailyRule': '按北京时间 00:00–24:00 计日，今天与更新日都算一整天。当日预算当天固定；用超只标红、不终止服务，剩余可为负、已用百分比可超过 100%。次日按当时剩余月额度 ÷ 剩余天数重新均分：昨天省下则明天增多，昨天用超则明天减少。',
        'panel.dailyGranularity': '官方用量按整数百分比四舍五入，因此本模型今日已用金额大约每 {step} 跳动一次。',
        'panel.dailyUnavailable': '日额度暂不可用：官方 usage 尚未提供有效的月额度重置时间。',
        'panel.modelLine': '缓存 {cache} · 非缓存 {uncached} · 输出 {output}',
        'panel.groupWidths': '5 小时占月额度 {rolling} · 周占 {weekly} · 月占 {monthly}',
        'unit.min': '{n} 分钟',
        'unit.hour': '{n} 小时',
        'unit.day': '{n} 天',
        'settings.nav': 'Go 等效余额',
        'settings.title': 'OpenCode Go 等效余额',
        'settings.groupDisplay': '输入框底栏',
        'settings.modeLabel': '显示窗口',
        'settings.modeDesc': '选择输入框下方如何显示额度；点击底栏读数可查看三窗口、日额度与费用明细。',
        'settings.modeFive': '仅 5 小时',
        'settings.modeWeekMonth': '周 + 月',
        'settings.displayLabel': '底栏显示',
        'settings.displayDesc': '三种显示方式任选其一：剩余金额 / 总金额（仅此方式可选货币）、已用百分比、或按本机全部历史估算的可用 token。建议性的日额度也跟随同一显示方式。点击底栏可查看完整明细。',
        'settings.displayAmount': '剩余金额 / 总金额',
        'settings.displayPercent': '已用百分比',
        'settings.displayTokens': '可用 token',
        'settings.conversationGroup': '本对话累计消耗',
        'settings.conversationModeLabel': '本对话底栏显示',
        'settings.conversationModeDesc': '独立于额度视图，显示本对话已结算请求的总 token 数或累计标价金额；金额按每次请求的模型、发生时段和上下文档位分别估算。',
        'settings.conversationTokens': '总 token 量',
        'settings.conversationCost': '累计金额',
        'settings.conversationCurrencyLabel': '本对话金额币种',
        'settings.conversationCurrencyDesc': '仅影响本对话底栏金额；人民币使用同一 USD→CNY 汇率，并由下方自动/手动刷新设置更新。',
        'settings.currencyLabel': '显示货币',
        'settings.currencyDesc': '作用于额度金额、详情卡（窗口额度、Go 每 1M tokens 价目、标价折算与加权均价）以及会话统计。本对话底栏金额有独立币种设置。OpenCode 报价以美元计；人民币按下方每日 USD→CNY 汇率换算。',
        'panel.fxUnavailable': '当前已选人民币，但尚未取得可用汇率。货币数值暂以 — 显示，不会回退为美元；正在自动重试，也可在设置中刷新汇率。',
        'settings.currencyUsd': '＄美元',
        'settings.currencyCny': '￥人民币',
        'settings.planLabel': '会员套餐',
        'settings.planDesc': '官方 usage 接口不返回档位。请选择实际订阅的档位，等效金额按该档位下所选模型的月额度折算。',
        'settings.groupPricing': '折算口径',
        'settings.modelLabel': '用于折算的模型',
        'settings.modelDesc': '默认跟随当前对话所选的 OpenCode Go 模型；如果当前用其他提供方，可以在这里固定一个 Go 模型预览剩余额度与可用 token 估算。',
        'settings.modelFollow': '跟随当前会话',
        'settings.modelLoading': '正在读取 Go 模型列表…',
        'settings.modelUnavailable': '模型目录暂不可用，重新打开设置可重试。',
        'settings.modelSavedUnknown': '{id}（不在当前目录）',
        'settings.foot': '显示偏好保存在当前浏览器。等效金额基于官方按整数四舍五入的百分比估算；可用 token 是按历史 token 构成与目录基础单价推算的前瞻估计，不是保证额度。日额度是依据四舍五入后的月用量拆分出的建议计划：用超只标红警告，绝不强制终止。',
        'settings.statsTitle': '会话 Token 统计',
        'settings.statsDesc': '只列出实际有有效用量的 Go 付费模型，一行一个模型。这里的修改会立即同步到详情卡与全模型合计。已不在当前目录中的模型会用红字标记「已下线」：历史统计默认保留并继续计入合计，仍可在此排除或手动删除。删除后即使 DSH 原始日志仍在，也不再计入；只有删除之后新产生的用量会重新累计。',
        'offlineBadge': '已下线',
        'settings.statsSummary': '已计入合计：{attempts} 次调用 · {tokens} tokens',
        'settings.statsNone': '还没有已记录的 Go 付费模型用量。',
        'settings.statsUnavailable': '会话统计暂时不可读。',
        'settings.statsExcludedBadge': '不计入合计',
        'settings.statsExcludedNote': '有 {n} 个模型被排除在全模型合计之外；它们被对话选中时，仍用各自的历史 token 计算加权单价。',
        'settings.statsAllExcluded': '当前所有用过的模型都被排除在全模型合计之外。',
        'settings.statsExcludeCheckbox': '不计入所有模型合计',
        'settings.statsDelete': '删除统计',
        'settings.statsAttempts': '{n} 次调用',
        'settings.statsAvg': '加权均价 {rate} / 1M tokens',
        'settings.statsShares': '缓存 {cache}% · 非缓存 {input}% · 输出 {output}%',
        'settings.statsActionError': '操作失败，请重试。',
        'settings.deleteTitle': '删除 {model} 的 Token 统计？',
        'settings.deleteText': '将从插件统计和全模型合计中删除这个模型已累计的全部 token 数据。DSH 原始聊天日志不会被修改。之后新产生的调用会从零重新累计。此操作不可撤销。',
        'settings.deleteCancel': '取消',
        'settings.deleteConfirm': '确认删除统计',
        'notice.titleOffline': '模型已下架或更新',
        'notice.titleDeleted': '已删除 Token 统计',
        'notice.offlineBody': '以下模型已不在当前 OpenCode Go 价目目录中（已下架或更新为新版本）：{models}。其历史 token 统计已保留，并默认继续计入全模型合计；设置和详情中已用红字标记「已下线」。你仍可在设置中将其排除出合计，或手动删除其统计。',
        'notice.deletedBody': '{models} 的历史 token 统计已删除，之后的新用量会从零重新累计。DSH 原始会话日志未被修改。',
        'notice.ack': '知道了',
        'fx.title': '美元兑人民币汇率',
        'fx.desc': 'DSH 启动时和北京时间每天 00:01 自动刷新；抓取失败会按退避自动重试，也可以立即手动刷新。',
        'fx.rate': '1 USD = {rate} CNY',
        'fx.updated': '刷新于 {time}（北京时间）',
        'fx.rateDate': '汇率日期 {date}',
        'fx.source': '来源：{source}',
        'fx.refresh': '刷新汇率',
        'fx.refreshing': '刷新中…',
        'fx.notReady': '尚未取得汇率，人民币暂不可用，正在自动重试；也可以手动刷新。',
        'fx.failed': '本次刷新失败，仍在使用上次成功汇率。',
        'fx.failedNone': '本次刷新失败，请稍后手动重试。',
        'fx.source.exchangerate-api': 'ExchangeRate-API',
        'fx.source.frankfurter-ecb': 'Frankfurter · 欧洲央行参考汇率',
        'panel.globalTitle': '全部会话 · OpenCode Go 付费模型',
        'panel.globalTotal': '{sessions} 个本机会话 · 已计入 {attempts} 次调用 · {tokens} tokens',
        'panel.globalEmpty': '还没有已记录的 Go 付费模型调用。',
        'panel.globalUnavailable': '本机会话记录暂时不可读。',
        'panel.globalAttempts': '{n} 次调用',
        'panel.globalShares': '缓存输入 {cache}% · 非缓存输入 {input}% · 输出 {output}%',
        'panel.globalAvg': '加权均价 {rate} / 1M tokens',
        'panel.globalNote': '只统计本机 DSH 记录中 opencode-go 的付费模型，Fork 继承的父会话前缀已去重。标为「已下线」的模型已不在当前目录中，但历史统计默认保留并继续计入合计。被设为不计入全模型合计的模型不显示在这里，可在设置中管理。占比以全部 token 为分母，缓存写计入非缓存输入。下方各模型历史加权均价按基础目录价（已下线模型用最后已知的 Go 费率快照）；上方可用 token 估算会在当前对话处于高峰时段或长上下文档位时套用对应价格。',
        'panel.globalExcludedNote': '另有 {n} 个模型被排除在合计之外，未在此显示（{models}）。可在「设置 → Go 等效余额」中重新纳入或删除其统计。',
        'panel.globalAllExcluded': '当前所有用过的模型都被排除在合计之外。请到「设置 → Go 等效余额」重新勾选纳入，或选择一个有自身历史的模型。',
        'panel.tokenTitle': '可用 token 估算',
        'panel.tokenModel': '按 {model} 自身历史 token 构成与目录基础报价估算。',
        'panel.tokenGlobal': '{model} 暂无历史记录，按其目录报价套用全部付费模型的历史构成估算。',
        'panel.tokenAvg': '加权均价 {rate} / 1M tokens',
        'panel.tokenMultiplier': '已应用当前时段倍率 ×{factor}。',
        'panel.tokenTier': '当前对话达到长上下文档位，已套用对应档位价格。',
        'panel.tokenBase': '当前按目录基础单价计算（未触发时段倍率或长上下文档位）。',
        'panel.tokenContext': '下一请求上下文估算 {tokens} tokens。',
        'panel.tokenWin': '{win} {tokens} tokens',
        'panel.tokenUnavailable': '暂无足够历史样本估算可用 token。',
        'panel.tokenNoIncluded': '当前没有已纳入合计的模型历史可用于全局兜底。请在设置中重新纳入模型，或选择一个有自身历史的模型。',
        'panel.tokenNoPrice': '所选模型缺少基础报价，无法估算可用 token。'
      },
    };
    function detectLocale() {
      try {
        const lang = (document.documentElement.lang || navigator.language || 'en').toLowerCase();
        return lang.startsWith('zh') ? 'zh' : 'en';
      } catch {
        return 'en';
      }
    }

    function fallbackTranslate(key, params) {
      const dict = DICT[detectLocale()] ?? DICT.en;
      const template = dict[key] ?? DICT.en[key] ?? key;
      if (!params) return template;
      return String(template).replace(/\{(\w+)\}/g, (match, name) =>
        Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : match);
    }

    function makeTranslator(bound) {
      if (typeof bound !== 'function') return fallbackTranslate;
      return (key, params) => {
        let value;
        try { value = bound(key, params); } catch { return fallbackTranslate(key, params); }
        return value === undefined || value === key ? fallbackTranslate(key, params) : value;
      };
    }

    function clampPercent(value) {
      const n = typeof value === 'number' ? value : Number(value);
      if (!Number.isFinite(n)) return 0;
      return Math.min(100, Math.max(0, n));
    }

    function toneOfUsed(percent) {
      if (percent >= 90) return 'danger';
      if (percent >= 70) return 'warn';
      return 'ok';
    }

    function toneOfWindow(eq, key) {
      if (!eq || eq.free === true || !eq.capacities || !eq.remaining) return 'muted';
      const capacity = eq.capacities[key];
      if (!(capacity > 0)) return 'muted';
      return toneOfUsed((1 - eq.remaining[key] / capacity) * 100);
    }

    function formatCompact(value) {
      if (!Number.isFinite(value)) return '—';
      const n = Math.max(0, value);
      if (n < 1000) return String(Math.round(n));
      const units = [['B', 1e9], ['M', 1e6], ['K', 1e3]];
      for (let index = 0; index < units.length; index += 1) {
        const [suffix, size] = units[index];
        if (n >= size) {
          const scaled = n / size;
          const rounded = scaled >= 100 ? Math.round(scaled) : Math.round(scaled * 10) / 10;
          if (rounded >= 1000 && index > 0) return '1' + units[index - 1][0];
          return String(rounded) + suffix;
        }
      }
      return String(Math.round(n));
    }

    function formatFull(value) {
      if (!Number.isFinite(value)) return '—';
      try { return new Intl.NumberFormat(detectLocale()).format(Math.round(value)); } catch { return String(Math.round(value)); }
    }

    function formatPercent(value, digits = 1) {
      if (!Number.isFinite(value)) return '—';
      const fixed = value.toFixed(digits);
      return fixed.includes('.') ? fixed.replace(/0+$/, '').replace(/\.$/, '') : fixed;
    }

    function formatUSD(amount) {
      if (!Number.isFinite(amount)) return '—';
      const n = Math.max(0, amount);
      return '$' + n.toFixed(2);
    }

    /** USD catalogue amounts stay in USD internally; CNY display converts from the Host-rounded daily rate. */
    function convertFromUsd(amount, currency = 'usd', fx = null) {
      if (!Number.isFinite(amount)) return NaN;
      const n = Math.max(0, amount);
      if (currency !== 'cny') return n;
      if (!fx || fx.ok !== true || !Number.isFinite(fx.rate) || !(fx.rate > 0)) return NaN;
      return n * fx.rate;
    }

    /** Round with a tiny epsilon so exact decimal halves (e.g. ×6.71 products) round conventionally despite binary floats. */
    function roundCny(value, digits) {
      const scale = 10 ** digits;
      return Math.round((value + 1e-9) * scale) / scale;
    }

    /** Converted CNY is always shown in ￥, never USD. Callers offer USD and CNY from the same currency preference. */
    function formatCost(amount, currency = 'usd', fx = null) {
      if (!Number.isFinite(amount)) return '—';
      if (currency === 'cny') {
        const converted = convertFromUsd(amount, currency, fx);
        if (!Number.isFinite(converted)) return '—';
        if (converted === 0) return '￥0.00';
        if (converted < 0.0001) return '<￥0.0001';
        if (converted < 1) return '￥' + roundCny(converted, 4).toFixed(4);
        return '￥' + roundCny(converted, 2).toFixed(2);
      }
      if (amount === 0) return '$0.00';
      if (amount < 0.0001) return '<$0.0001';
      if (amount < 1) return '$' + amount.toFixed(4);
      return '$' + amount.toFixed(2);
    }

    /** Per-1M-token rates and weighted averages: up to four decimals so sub-cent rates stay meaningful. */
    function formatRate(amount, currency = 'usd', fx = null) {
      if (!Number.isFinite(amount)) return '—';
      let n = amount;
      let symbol = '$';
      if (currency === 'cny') {
        n = convertFromUsd(amount, currency, fx);
        if (!Number.isFinite(n)) return '—';
        n = roundCny(n, 4);
        symbol = '￥';
      }
      const fixed = n.toFixed(4).replace(/0+$/, '');
      const [whole, fraction = ''] = fixed.split('.');
      return symbol + whole + '.' + fraction.padEnd(2, '0');
    }

    /** Amounts (dock pairs, window allowances, capacities) use two decimals in the selected currency. */
    function formatMoney(amount, currency, fx) {
      if (!Number.isFinite(amount)) return '—';
      const n = convertFromUsd(amount, currency, fx);
      if (!Number.isFinite(n)) return '—';
      if (currency === 'cny') {
        // Exact half-cent products (e.g. 38.5 × 6.71 = 258.335) round conventionally.
        return '￥' + roundCny(n, 2).toFixed(2);
      }
      return '$' + n.toFixed(2);
    }

    /** Signed two-decimal amount for budgets that may be overspent; negative values keep the sign outside the symbol. */
    function formatSignedMoney(amount, currency = 'usd', fx = null) {
      if (!Number.isFinite(amount)) return '—';
      const negative = amount < 0;
      const n = convertFromUsd(Math.abs(amount), currency, fx);
      if (!Number.isFinite(n)) return '—';
      if (currency === 'cny') {
        const rounded = roundCny(n, 2);
        return (negative && rounded !== 0 ? '-' : '') + '￥' + rounded.toFixed(2);
      }
      const text = '$' + n.toFixed(2);
      return negative && text !== '$0.00' ? '-' + text : text;
    }

    /** G / M / K auto-unit token magnitude, signed so an overspent daily budget can show e.g. -98M. */
    function formatTokenMagnitude(tokens) {
      if (!Number.isFinite(tokens)) return '—';
      const negative = tokens < 0;
      const n = Math.abs(tokens);
      const trim = (value) => value.toFixed(2).replace(/\.?0+$/, '');
      let text;
      // Carry values that round up to 1000 into the next larger unit.
      if (n >= 999.995e6) text = trim(n / 1e9) + 'G';
      else if (n >= 999.995e3) text = trim(n / 1e6) + 'M';
      else if (n >= 1e3) text = trim(n / 1e3) + 'K';
      else text = String(Math.round(n));
      return negative && text !== '0' ? '-' + text : text;
    }

    function formatBeijingTime(ms) {
      if (!Number.isFinite(ms) || ms <= 0) return '—';
      try {
        return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(ms));
      } catch {
        return new Date(ms).toISOString().slice(0, 16).replace('T', ' ');
      }
    }

    function formatBeijingClock(ms) {
      const full = formatBeijingTime(ms);
      return full === '—' ? '—' : full.slice(-5);
    }

    function percentOf(value) {
      return Number.isFinite(value) ? formatPercent(value * 100, 1) : '—';
    }

    function formatRemaining(ms, t) {
      const minutes = Math.max(0, Math.ceil(ms / 60000));
      if (minutes < 60) return t('unit.min', { n: minutes });
      const hours = Math.floor(minutes / 60);
      const restMinutes = minutes % 60;
      if (hours < 24) {
        const rest = restMinutes > 0 ? ' ' + t('unit.min', { n: restMinutes }) : '';
        return t('unit.hour', { n: hours }) + rest;
      }
      const days = Math.floor(hours / 24);
      const restHours = hours % 24;
      const rest = restHours > 0 ? ' ' + t('unit.hour', { n: restHours }) : '';
      return t('unit.day', { n: days }) + rest;
    }

    function errorText(snapshot, t) {
      const key = 'code.' + (snapshot?.code ?? 'host_unreachable');
      const localized = t(key);
      return localized === key ? t('error') : localized;
    }

    function estimateLabel(cost, t, currency = 'usd', fx = null) {
      if (!cost) return '—';
      if (cost.pricedAttempts > 0) {
        const formatted = formatCost(cost.usd, currency, fx);
        if (formatted === '—') return '—';
        return (cost.unpricedAttempts > 0 ? '≥ ' : '≈ ') + formatted;
      }
      if (cost.unpricedAttempts > 0) return '—';
      const zero = formatCost(0, currency, fx);
      return zero === '—' ? '—' : '≈ ' + zero;
    }

    /** Non-cached input = ordinary uncached input plus cache-write tokens reported separately by some providers. */
    function nonCachedInputTokens(totals) {
      return (totals?.uncachedInputTokens ?? 0) + (totals?.cacheWriteTokens ?? 0);
    }

    /** The three display buckets for "This chat"; cache writes are merged into non-cached input. */
    function conversationDisplayStats(totals) {
      return [
        ['cacheRead', totals?.cacheReadTokens ?? 0],
        ['uncached', nonCachedInputTokens(totals)],
        ['output', totals?.outputTokens ?? 0],
      ];
    }

    /** Sum every settled input/cache/output bucket for the active conversation. */
    function totalConversationTokens(totals) {
      return ['uncachedInputTokens', 'cacheReadTokens', 'cacheWriteTokens', 'outputTokens'].reduce((sum, key) => {
        const value = totals?.[key];
        return sum + (Number.isSafeInteger(value) && value >= 0 ? value : 0);
      }, 0);
    }

    function hasUsableFx(fx) {
      return fx?.ok === true && Number.isFinite(fx.rate) && fx.rate > 0;
    }

    /** Whether any CNY amount on this page needs a usable FX rate. */
    function needsFx(prefs, fx) {
      const quotaCny = prefs?.currency === 'cny';
      const conversationCny = prefs?.conversationDisplay === 'cost' && prefs?.conversationCurrency === 'cny';
      return (quotaCny || conversationCny) && !hasUsableFx(fx);
    }

    /** Only the current-chat label needs to distinguish a missing rate from an unpriced chat. */
    function needsConversationFx(prefs, fx) {
      return prefs?.conversationDisplay === 'cost' && prefs?.conversationCurrency === 'cny' && !hasUsableFx(fx);
    }

    /** One refresh per display/session; if it fails, the Host keeps retrying with bounded backoff. */
    function shouldRefreshFx(needsRefresh, busy, lastRequestKey, requestKey) {
      return needsRefresh === true && busy !== true && lastRequestKey !== requestKey;
    }

    function conversationUsageLabel(conversation, prefs, fx, t, loading = false) {
      if (conversation?.ok !== true) return t(loading ? 'loading' : 'panel.convFailed');
      if (prefs?.conversationDisplay === 'cost') {
        if (needsConversationFx(prefs, fx)) return t('tool.chatFxUnavailable');
        const currency = prefs.conversationCurrency === 'cny' ? 'cny' : 'usd';
        return t('tool.chatCost', { amount: estimateLabel(conversation.cost, t, currency, fx) });
      }
      return t('tool.chatTokens', { amount: formatTokenMagnitude(totalConversationTokens(conversation.totals)) });
    }

    /**
     * Format the daily budget for one dock view. Percentage is intentionally uncapped;
     * amount and token representations are signed so overrun is visible, not prevented.
     */
    function dailyDockParts(daily, display, currency, fx, currencyReady, t) {
      if (!daily || daily.available !== true) return null;
      const used = Number.isFinite(daily.usedPercent) ? Math.max(0, daily.usedPercent) : 0;
      const tone = toneOfUsed(used);
      const win = t('win.daily');
      if (display === 'amount') {
        const remainingText = currencyReady ? formatSignedMoney(daily.dailyRemainingUsd, currency, fx) : '—';
        const budgetText = currencyReady ? formatMoney(daily.dailyBudgetUsd, currency, fx) : '—';
        return { tone, text: t('pair.remaining', { win, remaining: remainingText, total: budgetText }), aria: t('tool.dailyRemaining', { win: t('winLong.daily'), amount: remainingText, total: budgetText }) };
      }
      if (display === 'percent') {
        const percentText = formatPercent(used);
        return { tone, text: t('pair.percent', { win, percent: percentText }), aria: t('tool.percentUsed', { win: t('winLong.daily'), percent: percentText }) };
      }
      if (display === 'tokens') {
        const tokens = daily.tokens?.remaining;
        if (!Number.isFinite(tokens)) return null;
        const amountText = formatTokenMagnitude(tokens);
        return { tone, text: t('pair.tokens', { win, amount: amountText }), aria: t('tool.dailyTokens', { win: t('winLong.daily'), amount: amountText }) };
      }
      return null;
    }

    /** Rate rows worth showing: cache-write appears only when this model has a positive separate charge. */
    function pricingDisplayCells(rates, t) {
      if (!rates || typeof rates !== 'object') return [];
      const cells = [
        ['priceTierInput', t('panel.priceInput'), rates.input],
        ['priceTierCacheRead', t('panel.priceCacheRead'), rates.cacheRead],
      ];
      if (Number.isFinite(rates.cacheWrite) && rates.cacheWrite > 0) {
        cells.push(['priceTierCacheWrite', t('panel.priceCacheWrite'), rates.cacheWrite]);
      }
      cells.push(['priceTierOutput', t('panel.priceOutput'), rates.output]);
      return cells;
    }

    /** Whether a catalogue model has time multipliers or context-tier overrides worth disclosing. */
    function hasConditionalPricing(model) {
      const cost = model?.cost;
      if (!cost || typeof cost !== 'object') return false;
      const populated = (value) => Array.isArray(value) && value.length > 0;
      return populated(cost.multipliers) || populated(cost.text?.input?.overrides) || populated(cost.text?.output?.overrides);
    }

    function resetText(reading, now, t, resetClock) {
      const resetMs = Date.parse(reading?.resetsAt ?? '');
      if (!Number.isFinite(resetMs)) return t('panel.noReset');
      return t('panel.resets') + ' ' + formatRemaining(resetMs - now, t) + ' · ' + resetClock.format(resetMs) + ' ' + t('panel.resetAt');
    }

    // ---- Browser-local display preferences, shared by Settings and every dock ----
    const DEFAULT_PREFS = Object.freeze({ display: 'amount', currency: 'usd', plan: 'go', model: 'auto', conversationDisplay: 'tokens', conversationCurrency: 'usd' });
    const DISPLAY_MODES = ['amount', 'percent', 'tokens'];
    const CONVERSATION_DISPLAY_MODES = ['tokens', 'cost'];
    function normalizePrefs(raw) {
      return {
        display: DISPLAY_MODES.includes(raw?.display) ? raw.display : 'amount',
        currency: raw?.currency === 'cny' ? 'cny' : 'usd',
        plan: raw?.plan === 'go-plus' ? 'go-plus' : 'go',
        model: typeof raw?.model === 'string' && raw.model.trim() !== '' ? raw.model.trim() : 'auto',
        conversationDisplay: CONVERSATION_DISPLAY_MODES.includes(raw?.conversationDisplay) ? raw.conversationDisplay : 'tokens',
        conversationCurrency: raw?.conversationCurrency === 'cny' ? 'cny' : 'usd',
      };
    }
    let prefs = null;
    const prefListeners = new Set();
    function readStoredPrefs() {
      try { return JSON.parse(window.localStorage.getItem(PREFS_KEY) || 'null'); } catch { return null; }
    }
    function getPrefs() {
      if (prefs === null) prefs = normalizePrefs(readStoredPrefs());
      return prefs;
    }
    function subscribePrefs(listener) {
      prefListeners.add(listener);
      return () => { prefListeners.delete(listener); };
    }
    function emitPrefs() { for (const listener of [...prefListeners]) listener(); }
    function updatePrefs(patch) {
      const current = getPrefs();
      const next = normalizePrefs({ ...current, ...patch });
      if (JSON.stringify(next) === JSON.stringify(current)) return;
      prefs = next;
      try { window.localStorage.setItem(PREFS_KEY, JSON.stringify(next)); } catch { /* memory-only fallback */ }
      emitPrefs();
    }
    function usePrefs() {
      return React.useSyncExternalStore(subscribePrefs, getPrefs, getPrefs);
    }

    // ---- Server-clock alignment for reset countdowns ----
    let clockOffsetMs = 0;
    function serverNow() { return Date.now() + clockOffsetMs; }

    // ---- Host route subscription (usage, catalogue, equivalent credit, chat stats) ----
    function requestUrl(options) {
      const params = new URLSearchParams();
      if (options.sessionId) params.set('sessionId', options.sessionId);
      params.set('plan', options.plan);
      if (options.model) params.set('model', options.model);
      if (Number.isFinite(options.contextTokens) && options.contextTokens > 0) params.set('contextTokens', String(Math.round(options.contextTokens)));
      if (options.refresh) { params.set('refresh', '1'); params.set('fxRefresh', '1'); }
      return ROUTE + '?' + params.toString();
    }

    // Other mounted meters/settings should re-fetch after a POST mutates stats state.
    const dataReloaders = new Set();

    function useCreditData(options) {
      const key = [options.sessionId ?? '', options.plan, options.model ?? ''].join('\u0000');
      const tokensRevision = options.tokensRevision ?? '';
      const [state, setState] = React.useState({ key: null, data: null, error: null, busy: false });
      const loadRef = React.useRef(null);
      const notifyOthersRef = React.useRef(null);
      React.useEffect(() => {
        let alive = true;
        let controller = null;
        setState((prev) => prev.key === key ? prev : { key, data: null, error: null, busy: false });
        const load = async (force) => {
          if (!alive) return;
          if (controller !== null) controller.abort();
          const ctrl = new AbortController();
          controller = ctrl;
          if (force) setState((prev) => prev.key === key ? { ...prev, busy: true, error: null } : prev);
          const deadline = setTimeout(() => ctrl.abort(), HOST_TIMEOUT_MS);
          try {
            const response = await fetch(requestUrl({
              sessionId: options.sessionId, plan: options.plan, model: options.model, contextTokens: options.contextTokens, refresh: force,
            }), { cache: 'no-store', headers: { accept: 'application/json' }, signal: ctrl.signal });
            if (!response.ok) { const error = new Error('HTTP ' + response.status); error.code = 'http_error'; throw error; }
            const payload = await response.json();
            if (!alive || controller !== ctrl) return;
            if (!payload || typeof payload !== 'object' || !payload.snapshot || typeof payload.snapshot !== 'object') {
              const error = new Error('unexpected payload'); error.code = 'unexpected_payload'; throw error;
            }
            if (Number.isFinite(payload.now)) clockOffsetMs = payload.now - Date.now();
            setState({ key, data: payload, error: null, busy: false });
            return payload;
          } catch (error) {
            if (!alive || controller !== ctrl) return;
            const code = error?.name === 'AbortError' ? 'timeout' : (error?.code ?? 'host_unreachable');
            setState((prev) => ({ key, data: prev.key === key ? prev.data : null, error: code, busy: false }));
          } finally {
            clearTimeout(deadline);
            if (controller === ctrl) controller = null;
          }
        };
        loadRef.current = load;
        const onExternalChange = () => { void load(false); };
        const notifyOthers = () => { for (const reload of [...dataReloaders]) if (reload !== onExternalChange) reload(); };
        notifyOthersRef.current = notifyOthers;
        dataReloaders.add(onExternalChange);
        void load(false);
        const timer = setInterval(() => { if (!document.hidden) void load(false); }, POLL_MS);
        const onVisible = () => { if (!document.hidden) void load(false); };
        document.addEventListener('visibilitychange', onVisible);
        return () => {
          alive = false;
          dataReloaders.delete(onExternalChange);
          clearInterval(timer);
          document.removeEventListener('visibilitychange', onVisible);
          if (controller !== null) controller.abort();
          if (loadRef.current === load) loadRef.current = null;
          if (notifyOthersRef.current === notifyOthers) notifyOthersRef.current = null;
        };
      }, [key, tokensRevision]);
      const refresh = React.useCallback(async () => {
        const data = await loadRef.current?.(true);
        if (data) notifyOthersRef.current?.();
        return data ?? null;
      }, []);
      const mutate = React.useCallback(async (action, payload = {}) => {
        setState((prev) => prev.key === key ? { ...prev, busy: true, error: null } : prev);
        try {
          const response = await fetch(requestUrl({
            sessionId: options.sessionId, plan: options.plan, model: options.model, contextTokens: options.contextTokens,
          }), {
            method: 'POST', cache: 'no-store', headers: { accept: 'application/json', 'content-type': 'application/json' },
            body: JSON.stringify({ ...payload, action }),
          });
          const data = await response.json().catch(() => null);
          if (!response.ok || !data || typeof data !== 'object' || !data.snapshot) {
            const error = new Error(data?.code ?? ('HTTP ' + response.status)); error.code = data?.code ?? 'http_error'; throw error;
          }
          if (Number.isFinite(data.now)) clockOffsetMs = data.now - Date.now();
          setState({ key, data, error: null, busy: false });
          for (const reload of [...dataReloaders]) reload();
          return data;
        } catch (error) {
          const code = error?.code ?? 'host_unreachable';
          setState((prev) => prev.key === key ? { ...prev, busy: false, error: code } : prev);
          return null;
        }
      }, [key]);
      const current = state.key === key;
      return { data: current ? state.data : null, error: current ? state.error : null, busy: current ? state.busy : false, refresh, mutate };
    }

    function selectedRoute(selection) { return selection?.next ?? selection?.lastUsed ?? null; }
    function requestedModelOf(currentPrefs, selection) {
      if (currentPrefs.model !== 'auto') return currentPrefs.model;
      const route = selectedRoute(selection);
      return route && route.provider === GO_PROVIDER && typeof route.model === 'string' && route.model !== '' ? route.model : null;
    }

    // ---- Anchoring and dismissal for the body-portaled detail card ----
    function useAnchoredPlacement(open, triggerRef, panelRef) {
      React.useLayoutEffect(() => {
        const trigger = triggerRef.current;
        const panel = panelRef.current;
        if (!open || !trigger || !panel) return undefined;
        const dock = trigger.closest('[data-composer-dock]');
        const viewport = window.visualViewport;
        const place = () => {
          const rect = trigger.getBoundingClientRect();
          const dockRect = dock?.getBoundingClientRect();
          const viewX = viewport?.offsetLeft ?? 0;
          const viewY = viewport?.offsetTop ?? 0;
          const viewWidth = viewport?.width ?? document.documentElement.clientWidth;
          const viewHeight = viewport?.height ?? document.documentElement.clientHeight;
          const viewLeft = viewX + PANEL_MARGIN;
          const viewRight = viewX + viewWidth - PANEL_MARGIN;
          const topEdge = viewY + PANEL_MARGIN;
          const bottomEdge = viewY + viewHeight - PANEL_MARGIN;
          let leftEdge = Math.max(viewLeft, dockRect?.left ?? viewLeft);
          let rightEdge = Math.min(viewRight, dockRect?.right ?? viewRight);
          if (rightEdge <= leftEdge) { leftEdge = viewLeft; rightEdge = viewRight; }
          panel.style.setProperty('--ogce-available-width', `${Math.max(0, rightEdge - leftEdge)}px`);
          panel.style.setProperty('--ogce-viewport-top', `${topEdge}px`);
          panel.style.setProperty('--ogce-viewport-bottom', `${bottomEdge}px`);
          const { width, height } = panel.getBoundingClientRect();
          const left = Math.max(leftEdge, Math.min(rect.left, rightEdge - width));
          const above = rect.top - PANEL_GAP - height;
          const below = rect.bottom + PANEL_GAP;
          const top = above >= topEdge ? above : Math.max(topEdge, Math.min(below, bottomEdge - height));
          panel.style.left = `${left}px`;
          panel.style.setProperty('--ogce-panel-top', `${top}px`);
        };
        place();
        panel.style.visibility = 'visible';
        panel.focus({ preventScroll: true });
        let frame;
        const schedule = () => {
          if (frame !== undefined) return;
          frame = window.requestAnimationFrame(() => { frame = undefined; place(); });
        };
        const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(schedule) : null;
        observer?.observe(trigger);
        observer?.observe(panel);
        if (dock) observer?.observe(dock);
        window.addEventListener('resize', schedule);
        window.addEventListener('scroll', schedule, { capture: true, passive: true });
        viewport?.addEventListener('resize', schedule);
        viewport?.addEventListener('scroll', schedule);
        return () => {
          if (frame !== undefined) window.cancelAnimationFrame(frame);
          observer?.disconnect();
          window.removeEventListener('resize', schedule);
          window.removeEventListener('scroll', schedule, true);
          viewport?.removeEventListener('resize', schedule);
          viewport?.removeEventListener('scroll', schedule);
        };
      }, [open, triggerRef, panelRef]);
    }

    function useDismiss(open, close, triggerRef, panelRef) {
      React.useEffect(() => {
        if (!open) return undefined;
        const onPointerDown = (event) => {
          const target = event.target;
          if (triggerRef.current?.contains(target) || panelRef.current?.contains(target)) return;
          close();
        };
        const onKeyDown = (event) => {
          if (event.key !== 'Escape' || event.defaultPrevented) return;
          event.preventDefault();
          close();
          triggerRef.current?.focus({ preventScroll: true });
        };
        document.addEventListener('pointerdown', onPointerDown, true);
        document.addEventListener('keydown', onKeyDown);
        return () => {
          document.removeEventListener('pointerdown', onPointerDown, true);
          document.removeEventListener('keydown', onKeyDown);
        };
      }, [open, close, triggerRef, panelRef]);
    }

    // ---- Equal-width segmented radio control for Settings (host tokens, own classes) ----
    function Segmented({ items, value, onChange, label }) {
      const selected = Math.max(0, items.findIndex((item) => item.value === value));
      const onKeyDown = (event, index) => {
        let next;
        switch (event.key) {
          case 'ArrowLeft':
          case 'ArrowUp': next = (index + items.length - 1) % items.length; break;
          case 'ArrowRight':
          case 'ArrowDown': next = (index + 1) % items.length; break;
          case 'Home': next = 0; break;
          case 'End': next = items.length - 1; break;
          default: return;
        }
        event.preventDefault();
        event.stopPropagation();
        const group = event.currentTarget.parentElement;
        const target = items[next];
        if (!target) return;
        onChange(target.value);
        group?.querySelectorAll('[role="radio"]').item(next)?.focus();
      };
      return h('div', {
        className: 'ogce_seg', role: 'radiogroup', 'aria-label': label, 'data-count': items.length,
        style: { gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` },
      },
        h('span', {
          key: 'indicator', className: 'ogce_seg_indicator', 'aria-hidden': true,
          style: { width: `calc((100% - 2 * var(--ogce-seg-inset)) / ${items.length})`, transform: `translateX(${selected * 100}%)` },
        }),
        ...items.map((item, index) => h('button', {
          key: item.value, type: 'button', role: 'radio', className: 'ogce_seg_btn',
          'aria-checked': value === item.value ? 'true' : 'false',
          tabIndex: value === item.value ? 0 : -1,
          onClick: () => onChange(item.value),
          onKeyDown: (event) => onKeyDown(event, index),
        }, item.label)));
    }

    // ---- Settings page: three dock views, conditional currency, plan, FX and fixed model ----
    function CreditSettings(props) {
      const t = React.useMemo(() => makeTranslator(props?.t), [props?.t]);
      const currentPrefs = usePrefs();
      const { data, error, refresh, busy, mutate } = useCreditData({ sessionId: undefined, plan: 'go', model: null, tokensRevision: '' });
      const [pendingDelete, setPendingDelete] = React.useState(null);
      const [actionError, setActionError] = React.useState(null);
      React.useEffect(() => {
        if (!pendingDelete) return undefined;
        const onKey = (event) => { if (event.key === 'Escape' && busy !== true) setPendingDelete(null); };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
      }, [pendingDelete, busy]);
      const runStatsAction = async (action, payload) => {
        setActionError(null);
        const result = await mutate(action, payload);
        if (!result) setActionError(t('settings.statsActionError'));
        return result;
      };
      const confirmDelete = async () => {
        if (!pendingDelete || busy === true) return;
        const result = await runStatsAction('deleteModel', { key: pendingDelete.key });
        if (result) setPendingDelete(null);
      };
      const statsUsage = data?.globalUsage?.ok === true ? data.globalUsage : null;
      const statsModels = statsUsage ? statsUsage.models : [];
      const excludedStats = statsModels.filter((group) => group.excluded === true);
      const snapshot = data?.snapshot;
      const ready = snapshot?.ok === true;
      const models = ready ? snapshot.models.filter((model) => model.type === 'chat') : [];
      const loading = data === null && error === null;
      let statusNote = null;
      if (loading) statusNote = t('settings.modelLoading');
      else if (error) statusNote = errorText({ code: error }, t);
      else if (snapshot && snapshot.ok !== true) statusNote = errorText(snapshot, t);
      else if (models.length === 0) statusNote = t('settings.modelUnavailable');
      const modelListed = models.some((model) => model.id === currentPrefs.model);
      const manualMissing = ready && models.length > 0 && currentPrefs.model !== 'auto' && !modelListed;
      const savedOption = currentPrefs.model !== 'auto' && !modelListed;
      const displayItems = [
        { value: 'amount', label: t('settings.displayAmount') },
        { value: 'percent', label: t('settings.displayPercent') },
        { value: 'tokens', label: t('settings.displayTokens') },
      ];
      const conversationDisplayItems = [
        { value: 'tokens', label: t('settings.conversationTokens') },
        { value: 'cost', label: t('settings.conversationCost') },
      ];
      const currencyItems = [
        { value: 'usd', label: t('settings.currencyUsd') },
        { value: 'cny', label: t('settings.currencyCny') },
      ];
      const planItems = [
        { value: 'go', label: 'Go' },
        { value: 'go-plus', label: 'Go Plus' },
      ];
      const fx = data?.fx;
      const fxRate = fx?.ok === true && Number.isFinite(fx.rate) && fx.rate > 0 ? fx.rate : null;
      const fxSourceKey = 'fx.source.' + (fx?.source ?? '');
      const fxSourceText = t(fxSourceKey) === fxSourceKey ? (fx?.sourceLabel ?? '—') : t(fxSourceKey);
      const fxMeta = fxRate === null ? null : [
        t('fx.source', { source: fxSourceText }),
        Number.isFinite(fx?.updatedAtMs) && fx.updatedAtMs > 0 ? t('fx.updated', { time: formatBeijingTime(fx.updatedAtMs) }) : null,
        fx?.rateDate ? t('fx.rateDate', { date: String(fx.rateDate).slice(0, 10) }) : null,
      ].filter(Boolean).join(' · ');
      const fxError = fx?.error ? t(fxRate !== null ? 'fx.failed' : 'fx.failedNone') : (error ? errorText({ code: error }, t) : null);
      return h(React.Fragment, null,
      h('div', { className: 'ogce_settings' },
        h('h2', { className: 'ogce_setTitle' }, t('settings.title')),
        h('section', { className: 'ogce_setGroup' },
          h('h3', { className: 'ogce_setGroupTitle' }, t('settings.groupDisplay')),
          h('div', { className: 'ogce_setCard' },
            h('div', { className: 'ogce_setRow' },
              h('div', { className: 'ogce_setText' },
                h('div', { className: 'ogce_setLabel' }, t('settings.displayLabel')),
                h('div', { className: 'ogce_setDesc' }, t('settings.displayDesc')),
              ),
              h(Segmented, { items: displayItems, value: currentPrefs.display, onChange: (value) => updatePrefs({ display: value }), label: t('settings.displayLabel') }),
            ),
            currentPrefs.display === 'amount' ? h('div', { key: 'currency', className: 'ogce_setRow' },
              h('div', { className: 'ogce_setText' },
                h('div', { className: 'ogce_setLabel' }, t('settings.currencyLabel')),
                h('div', { className: 'ogce_setDesc' }, t('settings.currencyDesc')),
              ),
              h(Segmented, { items: currencyItems, value: currentPrefs.currency, onChange: (value) => updatePrefs({ currency: value }), label: t('settings.currencyLabel') }),
            ) : null,
            h('div', { className: 'ogce_setRow' },
              h('div', { className: 'ogce_setText' },
                h('div', { className: 'ogce_setLabel' }, t('settings.planLabel')),
                h('div', { className: 'ogce_setDesc' }, t('settings.planDesc')),
              ),
              h(Segmented, { items: planItems, value: currentPrefs.plan, onChange: (value) => updatePrefs({ plan: value }), label: t('settings.planLabel') }),
            ),
          ),
        ),
        h('section', { key: 'conversationUsage', className: 'ogce_setGroup' },
          h('h3', { className: 'ogce_setGroupTitle' }, t('settings.conversationGroup')),
          h('div', { className: 'ogce_setCard' },
            h('div', { className: 'ogce_setRow' },
              h('div', { className: 'ogce_setText' },
                h('div', { className: 'ogce_setLabel' }, t('settings.conversationModeLabel')),
                h('div', { className: 'ogce_setDesc' }, t('settings.conversationModeDesc')),
              ),
              h(Segmented, { items: conversationDisplayItems, value: currentPrefs.conversationDisplay, onChange: (value) => updatePrefs({ conversationDisplay: value }), label: t('settings.conversationModeLabel') }),
            ),
            currentPrefs.conversationDisplay === 'cost' ? h('div', { key: 'conversationCurrency', className: 'ogce_setRow' },
              h('div', { className: 'ogce_setText' },
                h('div', { className: 'ogce_setLabel' }, t('settings.conversationCurrencyLabel')),
                h('div', { className: 'ogce_setDesc' }, t('settings.conversationCurrencyDesc')),
              ),
              h(Segmented, { items: currencyItems, value: currentPrefs.conversationCurrency, onChange: (value) => updatePrefs({ conversationCurrency: value }), label: t('settings.conversationCurrencyLabel') }),
            ) : null,
          ),
        ),
        h('section', { className: 'ogce_setGroup' },
          h('h3', { className: 'ogce_setGroupTitle' }, t('fx.title')),
          h('div', { className: 'ogce_setCard' },
            h('div', { className: 'ogce_setRow' },
              h('div', { className: 'ogce_setText' },
                h('div', { className: 'ogce_setLabel' }, fxRate !== null ? t('fx.rate', { rate: fxRate.toFixed(2) }) : t('fx.notReady')),
                h('div', { className: 'ogce_setDesc' }, t('fx.desc')),
                fxMeta !== null ? h('div', { className: 'ogce_setDesc' }, fxMeta) : null,
                fxError !== null ? h('div', { className: 'ogce_setStatus', role: 'status' }, fxError) : null,
              ),
              h('button', { type: 'button', className: 'ogce_setAction', disabled: busy === true, onClick: () => refresh() },
                busy === true ? t('fx.refreshing') : t('fx.refresh')),
            ),
          ),
        ),
        h('section', { key: 'stats', className: 'ogce_setGroup' },
          h('h3', { className: 'ogce_setGroupTitle' }, t('settings.statsTitle')),
          h('div', { className: 'ogce_setCard ogce_statsCard' },
            h('div', { className: 'ogce_statsIntro' },
              h('div', { className: 'ogce_setDesc' }, t('settings.statsDesc')),
              statsUsage ? h('div', { className: 'ogce_statsSummary' }, t('settings.statsSummary', { attempts: statsUsage.attempts, tokens: formatCompact(statsUsage.totalTokens) })) : null,
              statsModels.length > 0 && excludedStats.length === statsModels.length ? h('div', { className: 'ogce_note' }, t('settings.statsAllExcluded')) : null,
              excludedStats.length > 0 && excludedStats.length < statsModels.length ? h('div', { className: 'ogce_note' }, t('settings.statsExcludedNote', { n: excludedStats.length })) : null,
              actionError !== null ? h('div', { className: 'ogce_setStatus', role: 'alert' }, actionError) : null,
            ),
            statsModels.length === 0 ? h('div', { className: 'ogce_note' }, t(loading || statsUsage === null ? 'settings.statsUnavailable' : 'settings.statsNone')) : null,
            ...statsModels.map((group) => h('div', { key: group.key, className: 'ogce_statsRow' + (group.excluded ? ' ogce_statsRowOff' : '') },
              h('div', { className: 'ogce_statsTop' },
                h('div', { className: 'ogce_statsIdent' },
                  h('div', { className: 'ogce_statsName' }, group.name, group.offline === true ? h('span', { className: 'ogce_offlineBadge' }, t('offlineBadge')) : null, group.excluded ? h('span', { className: 'ogce_statsBadge' }, t('settings.statsExcludedBadge')) : null),
                  h('div', { className: 'ogce_statsRoute' }, group.key + ' · ' + t('settings.statsAttempts', { n: group.attempts })),
                ),
                h('div', { className: 'ogce_statsTotal', title: formatFull(group.totalTokens) }, formatCompact(group.totalTokens), h('span', { className: 'ogce_statsUnit' }, ' tokens')),
              ),
              h('div', { className: 'ogce_statsShares' }, t('settings.statsShares', {
                cache: formatPercent(group.shares.cacheInput === null ? NaN : group.shares.cacheInput * 100),
                input: formatPercent(group.shares.nonCacheInput === null ? NaN : group.shares.nonCacheInput * 100),
                output: formatPercent(group.shares.output === null ? NaN : group.shares.output * 100),
              })),
              h('div', { className: 'ogce_statsShares' }, t('settings.statsAvg', { rate: formatRate(group.avgPricePerMillionUsd, currentPrefs.currency, fx) })),
              h('div', { className: 'ogce_statsActions' },
                h('label', { className: 'ogce_statsCheck' },
                  h('input', {
                    type: 'checkbox', checked: group.excluded === true, disabled: busy === true,
                    onChange: (event) => { void runStatsAction('setExcluded', { key: group.key, excluded: event.target.checked }); },
                  }),
                  h('span', null, t('settings.statsExcludeCheckbox')),
                ),
                h('button', { type: 'button', className: 'ogce_statsDelete', disabled: busy === true, onClick: () => { setActionError(null); setPendingDelete(group); } }, t('settings.statsDelete')),
              ),
            )),
          ),
        ),
        h('section', { className: 'ogce_setGroup' },
          h('h3', { className: 'ogce_setGroupTitle' }, t('settings.groupPricing')),
          h('div', { className: 'ogce_setCard' },
            h('div', { className: 'ogce_setRow' },
              h('div', { className: 'ogce_setText' },
                h('div', { className: 'ogce_setLabel' }, t('settings.modelLabel')),
                h('div', { className: 'ogce_setDesc' }, t('settings.modelDesc')),
                statusNote !== null ? h('div', { className: 'ogce_setStatus', role: 'status' }, statusNote) : null,
              ),
              h('select', {
                className: 'ogce_select', 'aria-label': t('settings.modelLabel'), value: currentPrefs.model,
                disabled: loading || models.length === 0,
                onChange: (event) => updatePrefs({ model: event.target.value }),
              },
                h('option', { key: 'auto', value: 'auto' }, t('settings.modelFollow')),
                savedOption ? h('option', { key: 'saved', value: currentPrefs.model }, manualMissing ? t('settings.modelSavedUnknown', { id: currentPrefs.model }) : currentPrefs.model) : null,
                ...models.map((model) => h('option', { key: model.id, value: model.id },
                  model.name + (model.free === true ? ' · ' + t('freeModel') : '')))
              ),
            ),
          ),
        ),
        h('p', { className: 'ogce_setFoot' }, t('settings.foot')),
      ),
      pendingDelete !== null ? ReactDOM.createPortal(h('div', { className: 'ogce_modalMask', onMouseDown: (event) => { if (event.target === event.currentTarget && busy !== true) setPendingDelete(null); } },
        h('div', { className: 'ogce_modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': t('settings.deleteTitle', { model: pendingDelete.name }) },
          h('div', { className: 'ogce_modalTitle' }, t('settings.deleteTitle', { model: pendingDelete.name })),
          h('div', { className: 'ogce_modalBody' }, t('settings.deleteText')),
          h('div', { className: 'ogce_modalActions' },
            h('button', { type: 'button', className: 'ogce_modalBtn', disabled: busy === true, onClick: () => { if (busy !== true) setPendingDelete(null); } }, t('settings.deleteCancel')),
            h('button', { type: 'button', className: 'ogce_modalBtn ogce_modalDanger', disabled: busy === true, onClick: () => { void confirmDelete(); } }, t('settings.deleteConfirm')),
          ),
        ),
      ), document.body) : null,
      );
    }

    // ---- Click-open detail card ----
    function UsagePanel({ data, loadError, busy, t, onRefresh, panelRef, currentPrefs, requestedModel, modelInfo, equivalent }) {
      const snapshot = data?.snapshot;
      const ready = snapshot?.ok === true;
      const locale = detectLocale();
      const [, setTick] = React.useState(0);
      React.useEffect(() => {
        const timer = setInterval(() => { if (!document.hidden) setTick((value) => value + 1); }, 30000);
        return () => clearInterval(timer);
      }, []);
      const resetClock = React.useMemo(() => new Intl.DateTimeFormat(locale === 'zh' ? 'zh-CN' : 'en', {
        month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
      }), [locale]);
      const planLabel = equivalent?.planLabel ?? PLANS[currentPrefs.plan];
      const conv = data?.conversation?.ok === true ? data.conversation : null;
      const daily = data?.dailyQuota;
      // Detail money follows the same currency preference as the dock. USD catalogue values are converted for display only.
      const currency = currentPrefs.currency === 'cny' ? 'cny' : 'usd';
      const fx = data?.fx;
      const currencyReady = currency === 'usd' || (fx?.ok === true && Number.isFinite(fx.rate) && fx.rate > 0);
      const now = serverNow();
      const fetched = Number.isFinite(snapshot?.fetchedAtMs) && snapshot.fetchedAtMs > 0 ? new Date(snapshot.fetchedAtMs).toLocaleTimeString(locale === 'zh' ? 'zh-CN' : 'en') : '';
      let headerTone = 'muted';
      if (ready && equivalent && equivalent.free !== true && equivalent.remaining) {
        let worst = 0;
        for (const key of WINDOW_KEYS) worst = Math.max(worst, clampPercent(snapshot.windows[key].percent));
        if (daily?.available === true && Number.isFinite(daily.usedPercent)) worst = Math.max(worst, daily.usedPercent);
        headerTone = toneOfUsed(worst);
      }
      const children = [];
      children.push(h('div', { key: 'head', className: 'ogce_panel_head' },
        h('span', { className: 'ogce_panel_titleWrap' },
          h('span', { className: 'ogce_panel_mark', 'aria-hidden': true }, h('span', { className: 'ogce_dot', 'data-tone': headerTone })),
          h('span', { className: 'ogce_panel_title' }, t('panel.title')),
          h('span', { className: 'ogce_planBadge' }, planLabel),
        ),
      ));
      children.push(h('div', { key: 'rule', className: 'ogce_rule' }));
      if (!ready) {
        const awaiting = data === null && loadError === null;
        const status = awaiting ? t('loading') : errorText(snapshot ?? { code: loadError ?? 'host_unreachable' }, t);
        children.push(h('div', { key: 'status', className: 'ogce_panel_status', role: 'status' }, status));
      }

      if (ready) {
        if (!currencyReady) children.push(h('div', { key: 'fxUnavailable', className: 'ogce_note', role: 'status' }, t('panel.fxUnavailable')));
        const quota = [];
        quota.push(h('div', { key: 'head', className: 'ogce_secHead' },
          h('span', { className: 'ogce_secTitle' }, t('panel.quotaTitle', { plan: planLabel })),
          h('span', { className: 'ogce_secMeta' }, modelInfo ? modelInfo.name : (requestedModel ? requestedModel : t('noGoModel'))),
        ));
        if (!requestedModel && currentPrefs.model === 'auto') {
          quota.push(h('div', { key: 'notGo', className: 'ogce_note' }, t('panel.notGoModel')));
        } else if (requestedModel && !modelInfo) {
          quota.push(h('div', { key: 'missing', className: 'ogce_note' }, t('panel.modelMissing')));
        } else if (modelInfo && (!equivalent || equivalent.unavailable === true)) {
          quota.push(h('div', { key: 'noLimit', className: 'ogce_note' }, t('panel.noLimit')));
        }
        if (modelInfo && equivalent) {
          if (equivalent.free === true) {
            quota.push(h('div', { key: 'free', className: 'ogce_note' }, t('panel.freeNote')));
          }
          for (const key of WINDOW_KEYS) {
            const reading = snapshot.windows[key];
            const used = clampPercent(reading.percent);
            const usedTone = toneOfUsed(used);
            const amountTone = toneOfWindow(equivalent, key);
            const remaining = equivalent.free === true ? null : equivalent.remaining?.[key];
            const capacity = equivalent.free === true ? null : equivalent.capacities?.[key];
            const amountText = equivalent.free === true ? t('freeModel') : formatMoney(remaining, currency, fx);
            quota.push(h('div', { key: 'meter-' + key, className: 'ogce_meter' },
              h('div', { className: 'ogce_meterTop' },
                h('span', { className: 'ogce_meterName' }, t('winLong.' + key)),
                h('span', { className: 'ogce_meterUsed', 'data-tone': usedTone }, t('panel.used', { percent: formatPercent(used) })),
                h('span', { className: 'ogce_meterAmount', 'data-tone': amountTone }, amountText),
              ),
              h('div', { className: 'ogce_meterBar', 'aria-hidden': true },
                h('span', { className: 'ogce_meterFill', 'data-tone': usedTone, style: { width: `${used}%` } }),
              ),
              h('div', { className: 'ogce_meterMeta' },
                Number.isFinite(capacity) ? h('span', { key: 'cap', className: 'ogce_meterCapacity' }, t('panel.capacity', { amount: formatMoney(capacity, currency, fx) })) : null,
                h('span', { key: 'reset', className: 'ogce_meterReset' }, resetText(reading, now, t, resetClock)),
              ),
            ));
          }
          if (equivalent.free !== true) {
            if (daily?.available === true) {
              const usedPercent = Number.isFinite(daily.usedPercent) ? Math.max(0, daily.usedPercent) : 0;
              const tone = toneOfUsed(usedPercent);
              const remainingText = currencyReady ? formatSignedMoney(daily.dailyRemainingUsd, currency, fx) : '—';
              const budgetText = currencyReady ? formatMoney(daily.dailyBudgetUsd, currency, fx) : '—';
              const usedText = currencyReady ? formatMoney(daily.dailyUsedUsd, currency, fx) : '—';
              const monthlyRemainingText = currencyReady ? formatMoney(daily.monthlyRemainingUsd, currency, fx) : '—';
              const resetTextDaily = daily.daysRemaining === 1
                ? t('panel.dailyResetToday', { time: formatBeijingClock(daily.resetAtMs) })
                : t('panel.dailyReset', { time: formatBeijingTime(daily.resetAtMs) });
              const dailyTokenText = Number.isFinite(daily.tokens?.remaining) ? formatTokenMagnitude(daily.tokens.remaining) : null;
              quota.push(h('div', { key: 'daily', className: 'ogce_daily', 'data-tone': tone },
                h('div', { className: 'ogce_meterTop' },
                  h('span', { className: 'ogce_meterName' }, t('panel.dailyTitle')),
                  h('span', { className: 'ogce_meterUsed', 'data-tone': tone }, t('panel.used', { percent: formatPercent(usedPercent) })),
                  h('span', { className: 'ogce_meterAmount', 'data-tone': currencyReady ? tone : 'muted' }, remainingText + '/' + budgetText),
                ),
                h('div', { className: 'ogce_meterBar', 'aria-hidden': true },
                  h('span', { className: 'ogce_meterFill', 'data-tone': tone, style: { width: `${Math.min(100, Math.max(0, usedPercent))}%` } }),
                ),
                h('div', { className: 'ogce_meterMeta' },
                  h('span', { key: 'used', className: 'ogce_dailyUsed' }, t('panel.dailyUsed', { amount: usedText })),
                  dailyTokenText !== null ? h('span', { key: 'tokens', className: 'ogce_dailyTokens' }, t('panel.dailyTokens', { tokens: '≈ ' + dailyTokenText })) : null,
                ),
                h('div', { className: 'ogce_dailyReset', role: 'note' }, resetTextDaily),
                currencyReady ? h('div', { key: 'budget', className: 'ogce_dailyBudget' }, t('panel.dailyBudget', { budget: budgetText, remaining: monthlyRemainingText, days: String(daily.daysRemaining) })) : null,
                currencyReady ? h('div', { key: 'granularity', className: 'ogce_dailyFoot' }, t('panel.dailyGranularity', { step: formatMoney(daily.monthlyLimitUsd / 100, currency, fx) })) : null,
                h('div', { key: 'rule', className: 'ogce_dailyFoot' }, t('panel.dailyRule')),
              ));
            } else if (daily !== undefined) {
              quota.push(h('div', { key: 'dailyUnavailable', className: 'ogce_note' }, t('panel.dailyUnavailable')));
            }
            quota.push(h('div', { key: 'formula', className: 'ogce_formula' }, t('panel.formula')));
          }
        }
        quota.push(h('div', { key: 'planNote', className: 'ogce_note' }, t('panel.planNote')));
        if (modelInfo) {
          const rates = modelInfo.rates;
          if (rates && [rates.input, rates.cacheRead, rates.cacheWrite, rates.output].some((value) => Number.isFinite(value))) {
            const cells = pricingDisplayCells(rates, t);
            const separateCacheWrite = Number.isFinite(rates.cacheWrite) && rates.cacheWrite > 0;
            quota.push(h('div', { key: 'price', className: 'ogce_price' },
              h('div', { key: 'title', className: 'ogce_priceTitle' }, t('panel.priceTitle', { currency: currency.toUpperCase() })),
              h('div', { key: 'grid', className: 'ogce_priceGrid' }, ...cells.map(([id, label, value]) => h('div', { key: id, className: 'ogce_priceCell' },
                h('span', { className: 'ogce_priceKey' }, label), h('span', { className: 'ogce_priceVal' }, formatRate(value, currency, fx)),
              ))),
              !separateCacheWrite ? h('div', { key: 'noWrite', className: 'ogce_priceFoot' }, t('panel.priceNoWrite')) : null,
              hasConditionalPricing(modelInfo)
                ? h('div', { key: 'peak', className: 'ogce_priceFoot' }, t('panel.pricePeak')) : null,
            ));
          } else {
            quota.push(h('div', { key: 'noPrice', className: 'ogce_note' }, t('panel.priceNo')));
          }
        }
        children.push(h('section', { key: 'quota', className: 'ogce_section' }, ...quota));
      }

      // Offline models are absent from the live catalogue but retained in global stats; mark them everywhere a model name is shown.
      const globalUsage = data?.globalUsage;
      const offlineModelKeys = new Set(globalUsage?.ok === true && Array.isArray(globalUsage.models)
        ? globalUsage.models.filter((group) => group.offline === true).map((group) => group.key ?? (group.provider + '/' + group.model))
        : []);
      const chat = [];
      chat.push(h('div', { key: 'head', className: 'ogce_secHead' },
        h('span', { className: 'ogce_secTitle' }, t('panel.conversationTitle')),
        conv ? h('span', { className: 'ogce_secMeta' }, t('panel.attempts', { n: conv.attempts })) : null,
      ));
      if (conv) {
        // Display exactly three buckets: cache-hit input, non-cached input (incl. cache write), output.
        const stats = conversationDisplayStats(conv.totals);
        chat.push(h('div', { key: 'stats', className: 'ogce_stats' }, ...stats.map(([id, value]) => h('div', { key: id, className: 'ogce_stat' },
          h('span', { className: 'ogce_statLabel' }, t(id)),
          h('span', { className: 'ogce_statValue', title: formatFull(value) }, formatCompact(value)),
        ))));
        const totalTokens = totalConversationTokens(conv.totals);
        chat.push(h('div', { key: 'totalTokens', className: 'ogce_costLine' },
          h('span', { className: 'ogce_costLabel' }, t('panel.totalTokens')),
          h('strong', { className: 'ogce_costValue', title: formatFull(totalTokens) }, formatTokenMagnitude(totalTokens)),
        ));
        chat.push(h('div', { key: 'costLine', className: 'ogce_costLine' },
          h('span', { className: 'ogce_costLabel' }, t('panel.estimatedCost')),
          h('strong', { className: 'ogce_costValue' }, estimateLabel(conv.cost, t, currency, fx)),
        ));
        chat.push(h('div', { key: 'hit', className: 'ogce_hit' }, t('panel.cacheHitRate', { percent: conv.cacheHitRate === null ? '—' : formatPercent(conv.cacheHitRate * 100) })));
        if (conv.attempts === 0) chat.push(h('div', { key: 'empty', className: 'ogce_note' }, t('panel.convEmpty')));
        if (conv.byModel.length > 0) {
          chat.push(h('div', { key: 'models', className: 'ogce_models' }, ...conv.byModel.map((group) => h('div', { key: group.provider + '/' + group.model, className: 'ogce_modelRow' },
            h('div', { className: 'ogce_modelTop' },
              h('span', { className: 'ogce_modelName' }, group.name, offlineModelKeys.has(group.provider + '/' + group.model) ? h('span', { className: 'ogce_offlineBadge' }, t('offlineBadge')) : null),
              h('span', { className: 'ogce_modelUsd' }, group.pricedAttempts > 0 ? estimateLabel(group, t, currency, fx) : '—'),
            ),
            h('div', { className: 'ogce_modelMeta' }, t('panel.modelLine', {
              cache: formatCompact(group.totals.cacheReadTokens),
              uncached: formatCompact(nonCachedInputTokens(group.totals)),
              output: formatCompact(group.totals.outputTokens),
            })),
            h('div', { className: 'ogce_modelRoute' }, group.provider + '/' + group.model + ' · ' + t('panel.attempts', { n: group.attempts })),
          ))));
        }
        if (conv.cost.unpricedAttempts > 0) chat.push(h('div', { key: 'unpriced', className: 'ogce_note' }, t('panel.costUnpriced', { n: conv.cost.unpricedAttempts })));
        if (conv.cost.multipliersApplied > 0) chat.push(h('div', { key: 'peak', className: 'ogce_note' }, t('panel.costPeak', { n: conv.cost.multipliersApplied })));
        else if (conv.cost.pricedAttempts > 0) chat.push(h('div', { key: 'noPeak', className: 'ogce_note' }, t('panel.costNoPeak')));
        if ((conv.cost.overridesApplied ?? 0) > 0) chat.push(h('div', { key: 'tier', className: 'ogce_note' }, t('panel.costTier', { n: conv.cost.overridesApplied })));
        if (conv.cost.approximateCacheWrite) chat.push(h('div', { key: 'approx', className: 'ogce_note' }, t('panel.costCacheWriteApprox')));
        if ((conv.cost.assumptions?.cacheReadAtInputRate ?? 0) > 0) chat.push(h('div', { key: 'assumedRead', className: 'ogce_note' }, t('panel.costAssumedRead', { n: conv.cost.assumptions.cacheReadAtInputRate })));
        if ((conv.cost.assumptions?.cacheWriteAtInputRate ?? 0) > 0) chat.push(h('div', { key: 'assumedWrite', className: 'ogce_note' }, t('panel.costAssumedWrite', { n: conv.cost.assumptions.cacheWriteAtInputRate })));
        chat.push(h('div', { key: 'method', className: 'ogce_note ogce_noteSmall' }, t('panel.costNote')));
      } else if (data === null && loadError === null) {
        chat.push(h('div', { key: 'loading', className: 'ogce_note' }, t('panel.convLoading')));
      } else {
        chat.push(h('div', { key: 'failed', className: 'ogce_note' }, t('panel.convFailed')));
      }
      children.push(h('section', { key: 'conversation', className: 'ogce_section' }, ...chat));

      // ---- All stored local sessions: paid OpenCode Go models grouped by provider+model ----
      const tokenEstimate = data?.tokenAvailability;
      const globalView = [];
      if (globalUsage?.ok === true) {
        const usedModels = Array.isArray(globalUsage.models) ? globalUsage.models : [];
        const includedModels = usedModels.filter((group) => group.excluded !== true);
        const excludedModels = usedModels.filter((group) => group.excluded === true);
        globalView.push(h('div', { key: 'head', className: 'ogce_secHead' },
          h('span', { className: 'ogce_secTitle' }, t('panel.globalTitle')),
          globalUsage.totalTokens > 0 ? h('span', { className: 'ogce_secMeta', title: formatFull(globalUsage.totalTokens) }, t('panel.globalTotal', {
            sessions: globalUsage.sessions ?? '—', attempts: globalUsage.attempts, tokens: formatTokenMagnitude(globalUsage.totalTokens),
          })) : null,
        ));
        // The selected model's own effective history still powers its estimate even if excluded from totals.
        if (equivalent && equivalent.free !== true && equivalent.unavailable !== true) {
          if (tokenEstimate?.available === true) {
            const selectedName = modelInfo?.name ?? equivalent.modelName ?? equivalent.modelId;
            const winLine = WINDOW_KEYS.map((key) => t('panel.tokenWin', { win: t('win.' + key), tokens: formatTokenMagnitude(tokenEstimate.tokens?.[key]) })).join(' · ');
            const conditionParts = [];
            if (tokenEstimate.multipliersApplied === true && Number.isFinite(tokenEstimate.multiplier) && tokenEstimate.multiplier !== 1) {
              conditionParts.push(t('panel.tokenMultiplier', { factor: String(Math.round(tokenEstimate.multiplier * 1000) / 1000) }));
            }
            if (tokenEstimate.overrideApplied === true) conditionParts.push(t('panel.tokenTier'));
            const contextNote = Number.isFinite(tokenEstimate.contextTokens) && tokenEstimate.contextTokens > 0 ? t('panel.tokenContext', { tokens: formatFull(tokenEstimate.contextTokens) }) : '';
            const conditionText = (conditionParts.length > 0 ? conditionParts.join(' ') : t('panel.tokenBase')) + (contextNote !== '' ? ' ' + contextNote : '');
            globalView.push(h('div', { key: 'tokenEstimate', className: 'ogce_formula' },
              h('div', { key: 'title', className: 'ogce_meterTop' },
                h('span', { key: 'name', className: 'ogce_meterName' }, t('panel.tokenTitle')),
                h('span', { key: 'avg', className: 'ogce_meterReset' }, t('panel.tokenAvg', { rate: formatRate(tokenEstimate.avgPricePerMillionUsd, currency, fx) })),
              ),
              h('div', { key: 'win', className: 'ogce_meterMeta' }, winLine),
              h('div', { key: 'mix', className: 'ogce_note' }, tokenEstimate.mixSource === 'model'
                ? t('panel.tokenModel', { model: selectedName })
                : t('panel.tokenGlobal', { model: selectedName })),
              h('div', { key: 'condition', className: 'ogce_note' }, conditionText),
            ));
          } else if (tokenEstimate?.reason === 'no_price') {
            globalView.push(h('div', { key: 'tokenMissing', className: 'ogce_note' }, t('panel.tokenNoPrice')));
          } else if (tokenEstimate?.reason === 'no_included_history') {
            globalView.push(h('div', { key: 'tokenMissing', className: 'ogce_note' }, t('panel.tokenNoIncluded')));
          } else {
            globalView.push(h('div', { key: 'tokenMissing', className: 'ogce_note' }, t('panel.tokenUnavailable')));
          }
        }
        if (includedModels.length === 0) {
          globalView.push(h('div', { key: 'empty', className: 'ogce_note' }, t(usedModels.length > 0 ? 'panel.globalAllExcluded' : 'panel.globalEmpty')));
        } else {
          globalView.push(h('div', { key: 'models', className: 'ogce_models' }, ...includedModels.map((group) => h('div', { key: group.key ?? (group.provider + '/' + group.model), className: 'ogce_modelRow' },
            h('div', { className: 'ogce_modelTop' },
              h('span', { className: 'ogce_modelName' }, group.name, group.offline === true ? h('span', { className: 'ogce_offlineBadge' }, t('offlineBadge')) : null),
              h('span', { className: 'ogce_modelUsd', title: formatFull(group.totalTokens) }, formatTokenMagnitude(group.totalTokens) + ' tokens'),
            ),
            h('div', { className: 'ogce_modelMeta' }, t('panel.globalShares', {
              cache: percentOf(group.shares.cacheInput), input: percentOf(group.shares.nonCacheInput), output: percentOf(group.shares.output),
            })),
            h('div', { className: 'ogce_modelRoute' }, group.provider + '/' + group.model + ' · ' + t('panel.attempts', { n: group.attempts }) + (group.priced ? ' · ' + t('panel.globalAvg', { rate: formatRate(group.avgPricePerMillionUsd, currency, fx) }) : '')),
          ))));
          if (excludedModels.length > 0) globalView.push(h('div', { key: 'excludedNote', className: 'ogce_note' }, t('panel.globalExcludedNote', { n: excludedModels.length, models: excludedModels.map((group) => group.name).join('、') })));
          globalView.push(h('div', { key: 'note', className: 'ogce_note ogce_noteSmall' }, t('panel.globalNote')));
        }
      } else if (data !== null && data !== undefined) {
        globalView.push(h('div', { key: 'head', className: 'ogce_secHead' }, h('span', { className: 'ogce_secTitle' }, t('panel.globalTitle'))));
        globalView.push(h('div', { key: 'unavailable', className: 'ogce_note' }, t('panel.globalUnavailable')));
      }
      if (globalView.length > 0) children.push(h('section', { key: 'global', className: 'ogce_section' }, ...globalView));

      const staleReason = loadError ?? data?.refreshError ?? null;
      if (ready && staleReason !== null) {
        children.push(h('div', { key: 'stale', className: 'ogce_panel_warn', role: 'status' }, t('panel.refreshFailed') + ' ' + errorText({ code: staleReason }, t)));
      }
      const rawSource = snapshot?.source ?? 'none';
      const sourceKey = 'panel.source.' + rawSource;
      let sourceText = t(sourceKey);
      if (sourceText === sourceKey) sourceText = t('panel.source.none');
      children.push(h('div', { key: 'footer', className: 'ogce_footer' },
        h('div', { className: 'ogce_footerInfo' },
          h('div', { className: 'ogce_footerSource' }, t('panel.source') + ': ' + sourceText),
          fetched !== '' ? h('div', { className: 'ogce_footerUpdated' }, t('panel.updated') + ' ' + fetched) : null,
        ),
        h('button', { type: 'button', className: 'ogce_panel_refresh', disabled: busy === true, onClick: onRefresh },
          busy === true ? t('panel.refreshing') : t('panel.refresh')),
      ));
      return h('div', {
        ref: panelRef, className: 'ogce_panel', role: 'dialog', 'aria-label': t('panel.title'), tabIndex: -1,
      }, ...children);
    }

    // ---- Composer-dock meter ----
    function OpenCodeGoCreditMeter(props) {
      const t = React.useMemo(() => makeTranslator(props?.t), [props?.t]);
      const currentPrefs = usePrefs();
      const tokens = props.useProjection('tokenUsage');
      const selection = props.useProjection('modelSelection');
      const pressure = props.useProjection('contextPressure');
      // Next-request prompt estimate: projectedTokens already includes the pending surface delta.
      const contextTokens = Number.isFinite(pressure?.projectedTokens) ? pressure.projectedTokens
        : (Number.isFinite(pressure?.pressureTokens) ? pressure.pressureTokens : undefined);
      const requestedModel = requestedModelOf(currentPrefs, selection);
      const tokensRevision = tokens
        ? [tokens.uncachedInputTokens, tokens.outputTokens, tokens.cacheReadTokens, tokens.cacheWriteTokens].join(':')
        : '';
      const { data, error, busy, refresh, mutate } = useCreditData({
        sessionId: props.sessionId, plan: currentPrefs.plan, model: requestedModel, contextTokens, tokensRevision,
      });
      const fxRefreshKey = [props.sessionId ?? '', currentPrefs.currency, currentPrefs.conversationDisplay, currentPrefs.conversationCurrency].join('|');
      const fxRefreshRequested = React.useRef(null);
      const fxNeedsRefresh = data !== null && data !== undefined && needsFx(currentPrefs, data.fx);
      React.useEffect(() => {
        if (!fxNeedsRefresh) { fxRefreshRequested.current = null; return; }
        if (!shouldRefreshFx(fxNeedsRefresh, busy, fxRefreshRequested.current, fxRefreshKey)) return;
        fxRefreshRequested.current = fxRefreshKey;
        void refresh();
      }, [fxNeedsRefresh, busy, fxRefreshKey, refresh]);
      const notices = Array.isArray(data?.notices) ? data.notices : [];
      const notice = notices[0] ?? null;
      const ackNotice = () => { if (notice !== null && busy !== true) void mutate('ackNotice', { id: notice.id }); };
      const [open, setOpen] = React.useState(false);
      const triggerRef = React.useRef(null);
      const panelRef = React.useRef(null);
      const close = React.useCallback(() => setOpen(false), []);
      useDismiss(open, close, triggerRef, panelRef);
      useAnchoredPlacement(open, triggerRef, panelRef);

      const snapshot = data?.snapshot;
      const ready = snapshot?.ok === true;
      const models = ready ? snapshot.models : [];
      const modelInfo = ready && requestedModel ? models.find((model) => model.id === requestedModel) : undefined;
      const equivalent = ready && data?.equivalent && data.equivalent.modelId === requestedModel && data.equivalent.plan === currentPrefs.plan ? data.equivalent : null;
      const tokenEstimate = data?.tokenAvailability;
      const fx = data?.fx;
      const display = currentPrefs.display;
      const currency = currentPrefs.currency === 'cny' ? 'cny' : 'usd';
      const currencyReady = currency === 'usd' || (fx?.ok === true && Number.isFinite(fx.rate) && fx.rate > 0);
      const dailyDock = equivalent && equivalent.free !== true ? dailyDockParts(data?.dailyQuota, display, currency, fx, currencyReady, t) : null;
      const conversationLabel = props.sessionId
        ? conversationUsageLabel(data?.conversation, currentPrefs, fx, t, data === null && error === null)
        : null;
      const planLabel = equivalent?.planLabel ?? PLANS[currentPrefs.plan];
      const staleReason = ready ? (data?.refreshError ?? error ?? null) : null;
      const stale = staleReason !== null;

      let tone = 'muted';
      if (!ready) {
        tone = data === null && error === null ? 'muted' : 'error';
      } else if (equivalent && equivalent.free !== true && equivalent.remaining) {
        let worst = 0;
        for (const key of WINDOW_KEYS) worst = Math.max(worst, clampPercent(snapshot.windows[key].percent));
        if (dailyDock !== null && data?.dailyQuota?.available === true && Number.isFinite(data.dailyQuota.usedPercent)) worst = Math.max(worst, data.dailyQuota.usedPercent);
        tone = toneOfUsed(worst);
      }
      if (stale && tone !== 'danger') tone = 'warn';

      const goParts = [h('span', { key: 'plan', className: 'ogce_plan' }, planLabel)];
      const dailyParts = [];
      const ariaParts = [t('tool.title')];
      if (conversationLabel !== null) ariaParts.push(conversationLabel);
      if (!ready) {
        const status = data === null && error === null ? t('loading') : errorText(snapshot ?? { code: error }, t);
        goParts.push(h('span', { key: 'status', className: 'ogce_status' }, status));
        ariaParts.push(status);
      } else if (equivalent && equivalent.free === true) {
        goParts.push(h('span', { key: 'free', className: 'ogce_status' }, t('freeModel')));
        ariaParts.push(t('tool.free', { plan: planLabel }));
      } else if (equivalent && equivalent.remaining) {
        ariaParts.push(planLabel);
        if (display === 'amount') {
          for (const key of WINDOW_KEYS) {
            const remaining = equivalent.remaining[key];
            const total = equivalent.capacities?.[key];
            const remainingText = currencyReady ? formatMoney(remaining, currency, fx) : '—';
            const totalText = currencyReady ? formatMoney(total, currency, fx) : '—';
            goParts.push(h('span', { key, className: 'ogce_equiv', 'data-tone': currencyReady ? toneOfWindow(equivalent, key) : 'muted' },
              t('pair.remaining', { win: t('win.' + key), remaining: remainingText, total: totalText })));
            ariaParts.push(t('tool.remainingPair', { win: t('winLong.' + key), amount: remainingText, total: totalText }));
          }
          if (!currencyReady) {
            goParts.push(h('span', { key: 'fx', className: 'ogce_status' }, t('code.fx_unavailable')));
            ariaParts.push(t('code.fx_unavailable'));
          }
        } else if (display === 'percent') {
          for (const key of WINDOW_KEYS) {
            const used = clampPercent(snapshot.windows[key].percent);
            const percentText = formatPercent(used);
            goParts.push(h('span', { key, className: 'ogce_equiv', 'data-tone': toneOfUsed(used) },
              t('pair.percent', { win: t('win.' + key), percent: percentText })));
            ariaParts.push(t('tool.percentUsed', { win: t('winLong.' + key), percent: percentText }));
          }
        } else if (tokenEstimate?.available === true) {
          for (const key of WINDOW_KEYS) {
            const amountText = formatTokenMagnitude(tokenEstimate.tokens?.[key]);
            goParts.push(h('span', { key, className: 'ogce_equiv', 'data-tone': toneOfWindow(equivalent, key) },
              t('pair.tokens', { win: t('win.' + key), amount: amountText })));
            ariaParts.push(t('tool.tokensAvailable', { win: t('winLong.' + key), amount: amountText }));
          }
        } else {
          const reasonKey = tokenEstimate?.reason === 'no_price' ? 'noTokenPrice' : 'noTokenHistory';
          goParts.push(h('span', { key: 'tokensUnavailable', className: 'ogce_status' }, t(reasonKey)));
          ariaParts.push(t('tool.tokensUnavailable'));
        }
        if (dailyDock !== null) {
          dailyParts.push(h('span', { key: 'value', className: 'ogce_equiv', 'data-tone': dailyDock.tone }, dailyDock.text));
          ariaParts.push(dailyDock.aria);
        }
      } else if (requestedModel && !modelInfo) {
        goParts.push(h('span', { key: 'missing', className: 'ogce_status' }, t('modelMissing')));
        ariaParts.push(planLabel, t('modelMissing'));
      } else if (requestedModel) {
        goParts.push(h('span', { key: 'noLimit', className: 'ogce_status' }, t('planNoLimit')));
        ariaParts.push(planLabel, t('planNoLimit'));
      } else {
        goParts.push(h('span', { key: 'noGo', className: 'ogce_status' }, t('noGoModel')));
        ariaParts.push(planLabel, t('noGoModel'));
      }
      if (stale) {
        goParts.push(h('span', { key: 'stale', className: 'ogce_stale' }, t('stale')));
        ariaParts.push(t('tool.stale'));
      }
      const ariaLabel = ariaParts.join(' · ');

      const panel = open ? ReactDOM.createPortal(h(UsagePanel, {
        data, loadError: error, busy, t, onRefresh: refresh, panelRef, currentPrefs, requestedModel, modelInfo, equivalent,
      }), document.body) : null;
      return h(React.Fragment, null,
        h('span', { className: 'ogce_anchor', 'data-composer-stat': 'opencode-go-credit' },
          h('button', {
            ref: triggerRef, type: 'button', className: 'ogce_pill', 'data-tone': tone, title: t('tool.hint'),
            'aria-label': ariaLabel, 'aria-haspopup': 'dialog', 'aria-expanded': open,
            onClick: () => setOpen((value) => !value),
          },
            h('span', { className: 'ogce_mark' },
              h('span', { className: 'ogce_dot', 'data-tone': tone, 'aria-hidden': true }),
              h('span', { className: 'ogce_brand' }, t('brand')),
            ),
            h('span', { key: 'go', className: 'ogce_group ogce_go' }, ...goParts),
            dailyDock !== null ? h('span', { key: 'daily', className: 'ogce_group ogce_dailyGroup', 'data-tone': dailyDock.tone }, ...dailyParts) : null,
            conversationLabel !== null ? h('span', { key: 'chatUsage', className: 'ogce_group ogce_chatUsage', 'data-mode': currentPrefs.conversationDisplay }, conversationLabel) : null,
            h('svg', { className: 'ogce_chev', viewBox: '0 0 10 6', width: 8, height: 5, 'aria-hidden': true },
              h('path', { d: 'M1 5l4-4 4 4', fill: 'none', stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round', strokeLinejoin: 'round' })),
          ),
        ),
        panel,
        notice !== null ? ReactDOM.createPortal(h('div', { className: 'ogce_modalMask' },
          h('div', { className: 'ogce_modal', role: 'alertdialog', 'aria-modal': 'true', 'aria-label': t(notice.type === 'offline' ? 'notice.titleOffline' : 'notice.titleDeleted') },
            h('div', { className: 'ogce_modalTitle' }, t(notice.type === 'offline' ? 'notice.titleOffline' : 'notice.titleDeleted')),
            h('div', { className: 'ogce_modalBody' }, t(notice.type === 'offline' ? 'notice.offlineBody' : 'notice.deletedBody', {
              models: (Array.isArray(notice.labels) && notice.labels.length > 0 ? notice.labels : notice.models ?? []).join('、'),
            })),
            h('div', { className: 'ogce_modalActions' },
              h('button', { type: 'button', className: 'ogce_modalBtn ogce_modalPrimary', disabled: busy === true, onClick: ackNotice }, busy === true ? t('loading') : t('notice.ack')),
            ),
          ),
        ), document.body) : null,
      );
    }

    const CSS = `
[data-composer-dock]:has(.ogce_anchor){box-sizing:border-box;width:100%;flex-wrap:wrap;row-gap:2px;container:ogce-dock / inline-size;}
.ogce_anchor{order:2;min-width:0;max-width:100%;display:inline-flex;font-size:calc(var(--dsh-content-font-size-secondary,13px) - 1px);line-height:calc(20px + var(--dsh-content-font-delta-secondary,0px));}
.ogce_pill{box-sizing:border-box;display:inline-flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:0 6px;max-width:100%;padding:2px 8px;border:0;border-radius:var(--dsw-radius-sm);background:transparent;color:var(--dsw-alias-label-tertiary);font:inherit;font-variant-numeric:tabular-nums;cursor:pointer;}
.ogce_pill:hover,.ogce_pill[aria-expanded=true]{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-secondary);}
.ogce_pill:focus-visible,.ogce_panel_refresh:focus-visible{outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:-2px;}
.ogce_mark,.ogce_group{display:inline-flex;align-items:center;gap:5px;white-space:nowrap;min-width:0;}
.ogce_dot{width:6px;height:6px;border-radius:50%;background:var(--dsw-alias-label-tertiary);flex:none;}
.ogce_dot[data-tone=ok]{background:var(--dsw-alias-state-success-primary);}
.ogce_dot[data-tone=warn]{background:var(--dsw-alias-state-warn-primary);}
.ogce_dot[data-tone=danger],.ogce_dot[data-tone=error]{background:var(--dsw-alias-state-error-primary);}
.ogce_dot[data-tone=muted]{background:var(--dsw-alias-label-tertiary);}
.ogce_brand{font-weight:400;color:inherit;letter-spacing:.01em;}
.ogce_plan{font-weight:500;color:var(--dsw-alias-label-secondary);}
.ogce_kv,.ogce_chat_cost{display:inline-flex;align-items:center;gap:3px;}
.ogce_k{color:var(--dsw-alias-label-tertiary);}
.ogce_v{color:var(--dsw-alias-label-secondary);font-weight:500;}
.ogce_costTag{color:var(--dsw-alias-label-tertiary);}
.ogce_stale{color:var(--dsw-alias-state-warn-label);font-weight:500;}
.ogce_chev{flex:none;opacity:.65;transition:transform .18s ease;}
.ogce_pill[aria-expanded=true] .ogce_chev{transform:rotate(180deg);}
.ogce_equiv{color:var(--dsw-alias-label-secondary);font-weight:500;}
.ogce_chatUsage{padding-left:6px;border-left:1px solid var(--dsw-alias-border-l3);color:var(--dsw-alias-label-secondary);font-weight:500;}
.ogce_equiv[data-tone=warn]{color:var(--dsw-alias-state-warn-label);}
.ogce_equiv[data-tone=danger]{color:var(--dsw-alias-state-error-primary);}
.ogce_status{min-width:0;white-space:normal;overflow-wrap:anywhere;}
.ogce_pill[data-tone=error] .ogce_status{color:var(--dsw-alias-state-error-primary);}
.ogce_divider{width:1px;height:12px;background:var(--dsw-alias-border-l3);flex:none;margin:0 2px;}
@container ogce-dock (max-width:700px){
  .ogce_pill{gap:0 5px;padding-inline:5px;}
  .ogce_mark,.ogce_group{gap:3px;}
  .ogce_divider{margin:0;}
}
@container ogce-dock (max-width:540px){
  .ogce_brand,.ogce_costTag{display:none;}
  .ogce_mark{gap:0;}
}
.ogce_panel{
  position:fixed;
  top:max(var(--ogce-panel-top,0px),var(--dsh-frame-overlay-top,0px));
  z-index:1100;
  box-sizing:border-box;
  width:max-content;
  min-width:min(320px,var(--ogce-available-width));
  max-width:min(400px,var(--ogce-available-width));
  max-height:min(560px,calc(var(--ogce-viewport-bottom) - max(var(--ogce-viewport-top),var(--dsh-frame-overlay-top,0px))));
  padding:clamp(10px,calc(var(--ogce-available-width) / 30),14px);
  border:0;
  border-radius:var(--dsw-radius-lg);
  background:var(--dsw-specific-menu);
  backdrop-filter:var(--dsw-menu-backdrop-filter);
  --dsw-elevation-stroke-color:var(--dsw-alias-border-l1);
  box-shadow:var(--dsw-elevation-prominent);
  color:var(--dsw-alias-label-secondary);
  font-size:12px;
  line-height:18px;
  overflow-y:auto;
  overflow-x:hidden;
  scrollbar-width:thin;
  overflow-wrap:anywhere;
  overscroll-behavior:contain;
  visibility:hidden;
  outline:none;
}
.ogce_panel_head{align-items:center;justify-content:space-between;flex-wrap:wrap;gap:4px 10px;display:flex;}
.ogce_panel_titleWrap{align-items:center;gap:6px;min-width:0;display:inline-flex;}
.ogce_panel_mark{display:inline-flex;flex:none;}
.ogce_panel_title{min-width:0;font-size:13px;line-height:20px;font-weight:500;color:var(--dsw-alias-label-primary);}
.ogce_planBadge{flex:none;padding:1px 7px;border-radius:var(--dsw-radius-sm);background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-secondary);font-size:11px;line-height:18px;font-weight:500;}
.ogce_rule{border-top:1px solid var(--dsw-alias-border-l2);margin:8px 0 10px;}
.ogce_panel_status{color:var(--dsw-alias-label-secondary);}
.ogce_section + .ogce_section{border-top:1px solid var(--dsw-alias-border-l2);margin-top:10px;padding-top:10px;}
.ogce_secHead{align-items:baseline;justify-content:space-between;flex-wrap:wrap;gap:2px 12px;display:flex;margin-bottom:4px;}
.ogce_secTitle{font-size:12px;line-height:18px;font-weight:500;color:var(--dsw-alias-label-primary);}
.ogce_secMeta{font-size:11px;line-height:17px;color:var(--dsw-alias-label-tertiary);text-align:right;min-width:0;}
.ogce_note{margin-top:6px;color:var(--dsw-alias-label-tertiary);font-size:12px;line-height:18px;}
.ogce_noteSmall{margin-top:8px;font-size:11px;line-height:17px;}
.ogce_formula{margin-top:8px;padding:6px 8px;border-radius:var(--dsw-radius-md);background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px;}
.ogce_meter{margin-top:8px;}
.ogce_dailyGroup[data-tone=warn] .ogce_equiv{color:var(--dsw-alias-state-warn-label);}
.ogce_dailyGroup[data-tone=danger] .ogce_equiv{color:var(--dsw-alias-state-error-primary);}
.ogce_daily{margin-top:8px;padding:7px 9px;border-radius:var(--dsw-radius-md);background:var(--dsw-alias-interactive-bg-hover);border:0.5px solid var(--dsw-alias-border-l2);}
.ogce_daily .ogce_meterTop{gap:2px 8px;}
.ogce_dailyUsed{font-weight:500;color:var(--dsw-alias-label-secondary);}
.ogce_dailyReset{margin-top:4px;color:var(--dsw-alias-state-error-primary);font-size:11px;line-height:17px;font-weight:500;}
.ogce_dailyBudget{margin-top:3px;color:var(--dsw-alias-label-secondary);font-size:11px;line-height:17px;font-variant-numeric:tabular-nums;}
.ogce_dailyFoot{margin-top:3px;color:var(--dsw-alias-label-tertiary);font-size:11px;line-height:17px;}
.ogce_meterTop{display:flex;align-items:baseline;flex-wrap:wrap;gap:2px 8px;}
.ogce_meterName{font-size:12px;line-height:18px;font-weight:500;color:var(--dsw-alias-label-secondary);}
.ogce_meterUsed{font-size:11px;line-height:17px;color:var(--dsw-alias-label-tertiary);font-variant-numeric:tabular-nums;}
.ogce_meterUsed[data-tone=warn]{color:var(--dsw-alias-state-warn-label);}
.ogce_meterUsed[data-tone=danger]{color:var(--dsw-alias-state-error-primary);}
.ogce_meterAmount{margin-left:auto;flex:none;font-size:13px;line-height:20px;font-weight:600;color:var(--dsw-alias-label-primary);font-variant-numeric:tabular-nums;text-align:right;}
.ogce_meterAmount[data-tone=warn]{color:var(--dsw-alias-state-warn-label);}
.ogce_meterAmount[data-tone=danger]{color:var(--dsw-alias-state-error-primary);}
.ogce_meterAmount[data-tone=muted]{color:var(--dsw-alias-label-tertiary);font-weight:500;}
.ogce_meterBar{margin-top:4px;height:4px;border-radius:999px;background:var(--dsw-alias-interactive-bg-hover);overflow:hidden;}
.ogce_meterFill{display:block;height:100%;border-radius:999px;background:var(--dsw-alias-brand-primary);transition:width .35s ease;}
.ogce_meterFill[data-tone=warn]{background:var(--dsw-alias-state-warn-primary);}
.ogce_meterFill[data-tone=danger]{background:var(--dsw-alias-state-error-primary);}
.ogce_meterMeta{display:flex;flex-wrap:wrap;gap:1px 10px;margin-top:3px;color:var(--dsw-alias-label-tertiary);font-size:11px;line-height:16px;font-variant-numeric:tabular-nums;}
.ogce_price{margin-top:8px;padding:8px 9px;border-radius:var(--dsw-radius-md);background:var(--dsw-alias-interactive-bg-hover);border:0.5px solid var(--dsw-alias-border-l2);}
.ogce_priceTitle{font-size:11px;line-height:17px;font-weight:500;color:var(--dsw-alias-label-secondary);margin-bottom:5px;}
.ogce_priceGrid{display:grid;grid-template-columns:repeat(auto-fit,minmax(72px,1fr));gap:6px;}
.ogce_priceCell{display:flex;flex-direction:column;gap:1px;min-width:0;}
.ogce_priceKey{color:var(--dsw-alias-label-tertiary);font-size:11px;line-height:16px;}
.ogce_priceVal{color:var(--dsw-alias-label-primary);font-size:12px;line-height:17px;font-weight:500;font-variant-numeric:tabular-nums;}
.ogce_priceFoot{margin-top:6px;color:var(--dsw-alias-label-tertiary);font-size:11px;line-height:17px;}
.ogce_stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px;margin-top:6px;}
.ogce_stat{display:flex;flex-direction:column;gap:1px;padding:5px 8px;border-radius:var(--dsw-radius-md);background:var(--dsw-alias-interactive-bg-hover);border:0.5px solid var(--dsw-alias-border-l2);min-width:0;}
.ogce_statLabel{color:var(--dsw-alias-label-tertiary);font-size:11px;line-height:16px;}
.ogce_statValue{color:var(--dsw-alias-label-primary);font-size:15px;line-height:21px;font-weight:600;font-variant-numeric:tabular-nums;}
.ogce_costLine{display:flex;align-items:baseline;justify-content:space-between;flex-wrap:wrap;gap:2px 10px;margin-top:8px;}
.ogce_costLabel{color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px;}
.ogce_costValue{color:var(--dsw-alias-label-primary);font-size:14px;line-height:20px;font-weight:600;font-variant-numeric:tabular-nums;}
.ogce_hit{margin-top:2px;color:var(--dsw-alias-label-tertiary);font-size:11px;line-height:17px;font-variant-numeric:tabular-nums;}
.ogce_models{display:flex;flex-direction:column;gap:5px;margin-top:6px;}
.ogce_modelRow{padding-top:5px;border-top:0.5px solid var(--dsw-alias-border-l2);min-width:0;}
.ogce_modelTop{display:flex;align-items:baseline;justify-content:space-between;gap:8px;}
.ogce_modelName{font-size:12px;line-height:18px;font-weight:500;color:var(--dsw-alias-label-primary);min-width:0;}
.ogce_modelUsd{flex:none;font-size:12px;line-height:18px;font-weight:500;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums;}
.ogce_modelMeta{color:var(--dsw-alias-label-secondary);font-size:11px;line-height:17px;font-variant-numeric:tabular-nums;}
.ogce_modelRoute{color:var(--dsw-alias-label-caption);font-size:11px;line-height:17px;}
.ogce_panel_warn{margin-top:10px;padding-top:8px;border-top:1px solid var(--dsw-alias-border-l2);color:var(--dsw-alias-state-warn-label);font-size:11px;line-height:17px;}
.ogce_footer{align-items:flex-end;flex-wrap:wrap;gap:6px 8px;border-top:1px solid var(--dsw-alias-border-l2);margin-top:10px;padding-top:7px;display:flex;}
.ogce_footerInfo{display:flex;flex:1 1 auto;flex-direction:column;min-width:0;}
.ogce_footerSource,.ogce_footerUpdated{color:var(--dsw-alias-label-tertiary);font-size:11px;line-height:16px;}
.ogce_footerUpdated{font-variant-numeric:tabular-nums;}
.ogce_panel_refresh{margin-left:auto;box-sizing:border-box;border-radius:var(--dsw-radius-sm);color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-interactive-bg-hover);border:none;cursor:pointer;font:inherit;font-size:11px;line-height:17px;padding:4px 10px;flex:none;}
.ogce_panel_refresh:hover{color:var(--dsw-alias-label-primary);}
.ogce_panel_refresh:disabled{cursor:default;opacity:.6;}
.ogce_settings{display:flex;flex-direction:column;gap:24px;width:100%;min-width:0;padding:8px 0 16px;color:var(--dsw-alias-label-primary);font-size:14px;line-height:20px;}
.ogce_setTitle{margin:0 0 -4px;font-size:18px;line-height:28px;font-weight:500;}
.ogce_setGroup{display:flex;flex-direction:column;gap:10px;min-width:0;}
.ogce_setGroupTitle{margin:0;font-size:13px;line-height:22px;font-weight:500;color:var(--dsw-alias-label-primary);}
.ogce_setCard{min-width:0;padding:0 16px;border:0.5px solid var(--dsw-alias-settings-card-stroke);border-radius:var(--dsw-radius-xl);background:var(--dsw-alias-settings-card-fill);}
.ogce_setRow{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px 24px;padding:16px 0;border-bottom:0.5px solid var(--dsw-alias-border-l2);}
.ogce_setRow:last-child{border-bottom:none;}
.ogce_setText{flex:1 1 220px;min-width:0;}
.ogce_setLabel{font-size:14px;line-height:20px;}
.ogce_setDesc{margin-top:4px;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px;}
.ogce_setStatus{margin-top:4px;color:var(--dsw-alias-label-tertiary);font-size:11px;line-height:17px;}
.ogce_setAction{box-sizing:border-box;flex:none;height:32px;padding:0 12px;border:0;border-radius:var(--dsw-radius-md);background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;line-height:18px;cursor:pointer;}
.ogce_setAction:hover:not(:disabled){color:var(--dsw-alias-label-primary);}
.ogce_setAction:focus-visible{outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:-2px;}
.ogce_setAction:disabled{opacity:.6;cursor:default;}
.ogce_seg{--ogce-seg-inset:3px;position:relative;display:grid;flex:none;width:220px;max-width:100%;padding:var(--ogce-seg-inset);border-radius:var(--dsw-radius-lg);background:var(--dsw-alias-bg-module-platform);}
.ogce_seg[data-count="3"]{width:384px;}
.ogce_seg_indicator{position:absolute;inset:var(--ogce-seg-inset) auto var(--ogce-seg-inset) var(--ogce-seg-inset);box-sizing:border-box;border:0.5px solid var(--dsw-alias-border-l3);border-radius:var(--dsw-radius-md);background:var(--dsw-alias-bg-layer-3);transition:transform 180ms ease;pointer-events:none;}
.ogce_seg_btn{position:relative;z-index:1;box-sizing:border-box;display:flex;align-items:center;justify-content:center;height:30px;padding:0 10px;border:0;border-radius:var(--dsw-radius-md);background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:13px;line-height:18px;font-weight:400;white-space:nowrap;cursor:pointer;transition:color 180ms ease;}
.ogce_seg_btn[aria-checked=true]{color:var(--dsw-alias-label-primary);font-weight:500;}
@media (hover:hover){.ogce_seg_btn:hover{color:var(--dsw-alias-label-primary);}}
.ogce_seg_btn:focus-visible{outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:-2px;}
.ogce_select{box-sizing:border-box;flex:0 1 280px;width:280px;max-width:100%;height:34px;padding:0 10px;border:0.5px solid var(--dsw-alias-border-l3);border-radius:var(--dsw-radius-md);background:var(--dsw-alias-bg-layer-3);color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;line-height:20px;}
.ogce_select:hover:not(:disabled){border-color:var(--dsw-alias-border-l4);}
.ogce_select:focus-visible{outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:-2px;}
.ogce_select:disabled{opacity:.6;cursor:default;}
.ogce_statsCard{padding-top:2px;padding-bottom:2px;}
.ogce_statsIntro{padding:14px 0 12px;border-bottom:0.5px solid var(--dsw-alias-border-l2);}
.ogce_statsSummary{margin-top:6px;color:var(--dsw-alias-label-primary);font-size:13px;line-height:20px;font-weight:500;font-variant-numeric:tabular-nums;}
.ogce_statsRow{display:flex;flex-direction:column;gap:5px;padding:14px 0;border-bottom:0.5px solid var(--dsw-alias-border-l2);min-width:0;}
.ogce_statsRow:last-child{border-bottom:none;}
.ogce_statsTop{display:flex;align-items:flex-start;justify-content:space-between;flex-wrap:wrap;gap:8px 16px;}
.ogce_statsIdent{flex:1 1 220px;min-width:0;}
.ogce_statsName{display:flex;align-items:center;flex-wrap:wrap;gap:6px 8px;color:var(--dsw-alias-label-primary);font-size:13px;line-height:20px;font-weight:500;overflow-wrap:anywhere;}
.ogce_statsBadge{display:inline-flex;align-items:center;padding:1px 6px;border-radius:var(--dsw-radius-sm);background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-secondary);font-size:11px;line-height:16px;font-weight:400;white-space:nowrap;}
.ogce_statsRoute{margin-top:2px;color:var(--dsw-alias-label-tertiary);font-size:11px;line-height:17px;overflow-wrap:anywhere;}
.ogce_statsTotal{flex:none;color:var(--dsw-alias-label-primary);font-size:15px;line-height:22px;font-weight:500;white-space:nowrap;font-variant-numeric:tabular-nums;}
.ogce_statsRowOff .ogce_statsTotal{color:var(--dsw-alias-label-tertiary);}
.ogce_offlineBadge{display:inline-flex;align-items:center;color:var(--dsw-alias-state-error-primary);font-size:11px;line-height:16px;font-weight:500;white-space:nowrap;}
.ogce_statsUnit{color:var(--dsw-alias-label-tertiary);font-size:11px;font-weight:400;}
.ogce_statsShares{color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px;font-variant-numeric:tabular-nums;}
.ogce_statsActions{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px 12px;margin-top:4px;}
.ogce_statsCheck{display:inline-flex;align-items:center;gap:7px;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px;cursor:pointer;user-select:none;}
.ogce_statsCheck input{width:14px;height:14px;margin:0;accent-color:var(--dsw-alias-state-business-primary);cursor:pointer;}
.ogce_statsCheck input:disabled{cursor:default;opacity:.6;}
.ogce_statsCheck input:focus-visible{outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:2px;}
.ogce_statsDelete{box-sizing:border-box;height:28px;padding:0 10px;border:0.5px solid color-mix(in srgb,var(--dsw-alias-state-error-primary) 35%,transparent);border-radius:var(--dsw-radius-sm);background:transparent;color:var(--dsw-alias-state-error-primary);font:inherit;font-size:11px;line-height:17px;cursor:pointer;}
.ogce_statsDelete:hover:not(:disabled){background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 10%,transparent);}
.ogce_statsDelete:focus-visible{outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-error-primary));outline-offset:2px;}
.ogce_statsDelete:disabled{opacity:.55;cursor:default;}
.ogce_modalMask{position:fixed;inset:0;z-index:1300;box-sizing:border-box;display:flex;align-items:center;justify-content:center;padding:24px;background:color-mix(in srgb,var(--dsw-alias-label-primary) 28%,transparent);}
.ogce_modal{box-sizing:border-box;width:min(440px,100%);max-height:calc(100vh - 48px);overflow:auto;padding:18px 20px 16px;border-radius:var(--dsw-radius-lg);background:var(--dsw-specific-menu);box-shadow:var(--dsw-elevation-prominent);color:var(--dsw-alias-label-secondary);font-size:13px;line-height:20px;}
.ogce_modalTitle{color:var(--dsw-alias-label-primary);font-size:15px;line-height:22px;font-weight:500;overflow-wrap:anywhere;}
.ogce_modalBody{margin-top:8px;color:var(--dsw-alias-label-secondary);font-size:13px;line-height:20px;overflow-wrap:anywhere;}
.ogce_modalActions{display:flex;justify-content:flex-end;flex-wrap:wrap;gap:8px;margin-top:16px;}
.ogce_modalBtn{box-sizing:border-box;height:32px;padding:0 14px;border:0;border-radius:var(--dsw-radius-md);background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;line-height:18px;cursor:pointer;}
.ogce_modalBtn:hover:not(:disabled){color:var(--dsw-alias-label-primary);}
.ogce_modalBtn:disabled{opacity:.6;cursor:default;}
.ogce_modalBtn:focus-visible{outline:var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:2px;}
.ogce_modalDanger{background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 12%,transparent);color:var(--dsw-alias-state-error-primary);font-weight:500;}
.ogce_modalDanger:hover:not(:disabled){color:var(--dsw-alias-state-error-primary);background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 18%,transparent);}
.ogce_modalPrimary{color:var(--dsw-alias-label-primary);font-weight:500;}
.ogce_setFoot{margin:0;color:var(--dsw-alias-label-tertiary);font-size:12px;line-height:18px;}
@media (max-width:520px){.ogce_seg,.ogce_select{width:100%;flex-basis:100%;}}
@media (prefers-reduced-motion:reduce){.ogce_meterFill,.ogce_seg_indicator,.ogce_seg_btn,.ogce_chev{transition:none;}}
`;

    function sectionLabel(ctx) {
      let language = detectLocale();
      try {
        const active = String(ctx.locale?.getSnapshot?.()?.active ?? '').toLowerCase();
        if (active !== '') language = active.startsWith('zh') ? 'zh' : 'en';
      } catch { /* fall back to document language */ }
      return (DICT[language] ?? DICT.en)['settings.nav'];
    }

    /** Register the dock meter, detail styles, and Settings section. */
    function apply(ctx) {
      const locale = ctx.get('locale');
      if (locale && typeof locale.register === 'function') {
        try {
          ctx.effect(() => {
            const disposers = [];
            for (const localeId of Object.keys(DICT)) {
              try { disposers.push(locale.register(NS, localeId, DICT[localeId])); } catch { /* locale not shipped */ }
            }
            return () => {
              for (const dispose of disposers.reverse()) {
                try { dispose(); } catch { /* disposal must not break teardown */ }
              }
            };
          });
        } catch { /* localization is a refinement; fallback dictionaries still render */ }
      }
      ctx.effect(() => {
        const onStorage = (event) => {
          if (event.key !== PREFS_KEY) return;
          prefs = normalizePrefs(readStoredPrefs());
          emitPrefs();
        };
        window.addEventListener('storage', onStorage);
        return () => window.removeEventListener('storage', onStorage);
      });
      ctx.effect(() => {
        const tag = document.createElement('style');
        tag.dataset.plugin = 'dsh-opencode-go-credit';
        tag.dataset.pluginCss = 'opencode-go-credit.css';
        tag.textContent = CSS;
        document.head.appendChild(tag);
        return () => { tag.remove(); };
      });
      try {
        ctx.slots.inject('settings.section', () => ctx.slots.register({
          name: 'settings.section', id: 'opencode-go-credit', order: 95, locale: NS, label: () => sectionLabel(ctx),
        }, CreditSettings));
      } catch { /* profiles without a Settings shell keep the dock meter */ }
      ctx.slots.inject('conversation.composer.dock', () => ctx.slots.register(
        { name: 'conversation.composer.dock', id: 'opencode-go-credit', order: 3, locale: NS },
        OpenCodeGoCreditMeter,
      ));
    }

    return {
      inject: ['slots'], apply,
      __test: { DICT, CSS, formatUSD, formatCost, formatRate, formatPercent, formatCompact, formatMoney, formatSignedMoney, formatTokenMagnitude, formatBeijingTime, formatBeijingClock, toneOfUsed, dailyDockParts, percentOf, formatRemaining, normalizePrefs, estimateLabel, requestedModelOf, hasConditionalPricing, nonCachedInputTokens, totalConversationTokens, hasUsableFx, needsFx, needsConversationFx, shouldRefreshFx, conversationUsageLabel, conversationDisplayStats, pricingDisplayCells, UsagePanel },
    };
  },
});
