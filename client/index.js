/**
 * dsh-usage-center — Client half (Web dashboard).
 *
 * Loaded by the page module loader (`window.__ModuleLoader__.load`). React
 * comes from the browser module table; there is no bundler, no CDN, and no
 * second React copy. All styling uses the host theme tokens
 * (`--dsw-alias-*`), all visible text flows through the Client locale
 * service, and every number on screen comes from the Host half's read-only
 * HTTP API (`/dsh-usage-center/v1`) backed by the SQLite ledger.
 *
 * Registration contract (verified against the shipped ui-sidebar/ui-layout
 * clients, see docs/DESIGN.md):
 * - `sidebar.panellist` is a data slot: the host renders the row (button,
 *   tooltip, active state) from `{ id, order, label }` and calls
 *   `ctx.layout.selectPanel(id)` on click; the registered component only
 *   renders the glyph and receives `{ size, active }`.
 * - `main` is a keyed slot rendered for the active panel id; the occupant
 *   receives no props and must be self-contained.
 */

window.__ModuleLoader__.load({
  id: 'dsh-usage-center',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useState, useEffect, useMemo, useRef } = React;

    // ------------------------------------------------------------------ i18n

    const NS = 'usage-center';

    const zh = {
      'panel.title': '用量中心',
      'nav.back': '返回会话',
      'nav.refresh': '刷新',
      'tabs.overview': '总览',
      'tabs.requests': '请求',
      'tabs.ledger': '台账',
      'tabs.costs': '费用',
      'range.label': '趋势范围',
      'range.7': '7 天',
      'range.30': '30 天',
      'range.90': '90 天',
      'range.all': '全部',
      'state.loading': '加载中…',
      'state.empty': '暂无数据',
      'state.error': '读取失败',
      'state.retry': '重试',
      'stat.requests': '请求总数',
      'stat.tokens': 'Token 总量',
      'stat.cacheHit': '缓存命中率',
      'stat.firstToken': '平均首字延迟',
      'stat.errors': '失败请求',
      'stat.todayRequests': '今日请求',
      'stat.todayTokens': '今日 Token',
      'stat.estCost': '费用估算',
      'costs.estimate': '估算',
      'costs.coverage': '覆盖率',
      'stat.scope.all': '全部时间',
      'stat.scope.range': '近 {n} 天',
      'card.trend.day': '按天 Token 趋势',
      'card.trend.week': '按周 Token 趋势',
      'card.trend.month': '按月 Token 趋势',
      'trend.all': '总览',
      'trend.provider': '提供商',
      'trend.model': '模型',
      'trend.other': '其他',
      'card.heat': '活跃热力图（26 周）',
      'card.models': '模型用量',
      'card.rangeTotal': '区间合计',
      'stat.rangeRequests': '区间请求',
      'stat.rangeErrors': '区间失败',
      'stat.activeDays': '活跃日均',
      'stat.activeDays.hint': '区间内有用量的 {n} 天，按这些天平均',
      'costs.unconfigured': '未配置价格表，费用暂无法估算',
      'costs.open': '前往费用页',
      'costs.coverageOf': '已计价 {priced} / {total} 请求',
      'chart.drillHint.day': '悬停查看 · 点击某天查看请求',
      'chart.drillHint.week': '悬停查看 · 点击某周查看请求',
      'chart.drillHint.month': '悬停查看 · 点击某月查看请求',
      'drill.rowHint': '点击查看该模型的请求',
      'drill.rangeHint': '点击查看区间内的请求',
      'drill.requestsHint': '点击查看请求',
      'drill.failuresHint': '点击查看失败请求',
      'drill.dayHint': '点击查看当日请求',
      'heat.mon': '一',
      'heat.wed': '三',
      'heat.fri': '五',
      'filter.dayTitle': '按日期筛选（点击移除）',
      'table.share': '占比',
      'stat.today': '今日',
      'models.showAll': '展开全部（{n}）',
      'models.showLess': '收起',
      'filter.status': '状态',
      'filter.firstToken': '首字',
      'filter.attempts': '重试记录',
      'filter.slow10': '> 10 s',
      'filter.slow30': '> 30 s',
      'filter.slowHint': '只看首字延迟达到该值的请求（无首字计时的请求不计）',
      'inspector.title': '请求详情',
      'inspector.hint': '点击行查看请求详情',
      'inspector.copy': '复制 ID',
      'inspector.copied': '已复制',
      'inspector.openSession': '查看会话',
      'inspector.basic': '基本信息',
      'inspector.tokens': 'Token 明细',
      'inspector.timing': '耗时与结果',
      'inspector.rawUsage': '原始 usage',
      'inspector.origin': '来源',
      'inspector.seed': '继承前缀',
      'inspector.finish': '结束原因',
      'inspector.event': '来源事件',
      'inspector.slow': '慢',
      'inspector.status': 'HTTP 状态',
      'inspector.durBar': '首字等待 {ttft} · 生成 {gen}',
      'chart.input': '输入',
      'chart.output': '输出',
      'chart.cacheRead': '缓存读',
      'chart.cacheWrite': '缓存写',
      'chart.tokensUnit': 'tokens',
      'chart.requestsUnit': '次请求',
      'chart.scale': 'Y 轴刻度',
      'chart.scaleLinear': '线性',
      'chart.scaleLog': '对数',
      'chart.logNote.day': '对数轴按每日合计显示（堆叠在对数刻度下无意义）',
      'chart.logNote.week': '对数轴按每周合计显示（堆叠在对数刻度下无意义）',
      'chart.logNote.month': '对数轴按每月合计显示（堆叠在对数刻度下无意义）',
      'heat.less': '少',
      'heat.more': '多',
      'table.model': '提供商 / 模型',
      'model.unknown': '未知模型',
      'model.unknownProvider': '未知提供商',
      'table.provider': '提供商',
      'table.kind': '类型',
      'table.requests': '请求',
      'table.input': '输入',
      'table.output': '输出',
      'table.cacheRead': '缓存读',
      'table.cacheWrite': '缓存写',
      'table.total': '合计',
      'table.cost': '费用',
      'table.cacheHit': '命中率',
      'table.avgFirstToken': '平均首字',
      'table.errors': '错误',
      'table.lastActivity': '最后活动',
      'table.time': '时间',
      'table.turnStep': '轮/步',
      'table.firstToken': '首字',
      'table.duration': '时长',
      'table.status': '状态',
      'table.session': '会话',
      'table.workspace': '工作区',
      'table.created': '创建',
      'table.parent': '父会话',
      'filter.providerAll': '全部提供商',
      'filter.modelAll': '全部模型',
      'filter.kindAll': '全部类型',
      'filter.allSessions': '全部会话',
      'filter.searchSession': '搜索会话…',
      'filter.clear': '清除筛选',
      'page.prev': '上一页',
      'page.next': '下一页',
      'page.status': '{from}–{to} / {total}',
      'kind.chat': '对话',
      'kind.compaction': '压缩',
      'kind.attempt': '尝试/重试',
      'kind.other': '其他',
      'origin.subagent': '子代理',
      'origin.main': '主任务',
      'origin.unknown': '未知来源',
      'status.ok': '完成',
      'status.error': '失败',
      'costs.pending': '未配置价格 — 点「参考价…」导入后可估算',
      'costs.notCovered': '价格表自 {date} 起生效，此前的请求不计价；需要覆盖可改早 effectiveFrom',
      'costs.retroNote': '含 {n} 条回溯估算（近似口径）',
      'costs.price': '单价 /1M',
      'costs.suggest': '参考价…',
      'costs.imported': '参考价已导入并立即生效',
      'suggest.title': '导入参考价',
      'suggest.source': '来源：OpenRouter 公开价（USD / 1M tokens）',
      'suggest.disclaimer': '参考价仅供估算，不等于你的实际账单；只写入勾选的行。',
      'suggest.match': '匹配',
      'suggest.match.exact': '精确',
      'suggest.match.suffix': '一致',
      'suggest.match.fuzzy': '近似',
      'suggest.match.normalized': '归一化',
      'suggest.match.normalized.reason': '版本归一化匹配：{from} → {to}',
      'suggest.match.pending': '待确认',
      'suggest.match.pick': '选择候选',
      'suggest.match.ambiguous': '存在多个候选，请手动选择',
      'suggest.match.none': '无匹配',
      'suggest.fetching': '正在从 OpenRouter 拉取…',
      'suggest.history.title': '检测到 {n} 条早于今天的请求（最早 {date}）',
      'suggest.history.today': '自今天生效',
      'suggest.history.today.hint': '早于生效日的请求不计价',
      'suggest.history.earlier': '提前至 {date}',
      'suggest.history.earlier.hint': '该日期起的请求按此表计价（价格未变时适用）',
      'suggest.history.retro': '开启回溯估算',
      'suggest.history.retro.hint': '早于首张表的请求按此表估算，界面标注近似口径',
      'suggest.import': '导入所选',
      'suggest.importing': '导入中…',
      'suggest.cancel': '取消',
      'suggest.selectAll': '全选 / 反选（仅可导入的行）',
      'suggest.issues': '需要处理 · 无匹配或缺少模型名（{n}）',
      'suggest.issuesShow': '展开',
      'suggest.issuesHide': '收起',
      'suggest.historyLabel': '历史请求回填',
      'costs.coverageTitle': '费用与定价覆盖',
      'costs.coverageBar': 'Token 覆盖率',
      'costs.coverageBarTitle': '窗口内已计价 {priced} / {total} Token（请求口径见副行；0 Token 的失败重试不计入分母的影响）',
      'costs.distributionBar': '已计价模型费用分布',
      'costs.distributionBarTitle': '按模型估算费用占比（{currency}）',
      'costs.otherModels': '其他 {n} 个模型',
      'costs.detail': '模型费用明细',
      'costs.modelsCount': '{n} 个模型',
      'costs.configure': '配置价格…',
      'costs.unpricedRow': '尚未配置价格：请求不计入费用',
      'costs.partialPriced': '{priced} / {total} 已计价',
      'costs.partialHint': '价格表自 {date} 起生效，此前的请求不计价；需要覆盖可在「导入参考价…」里提前生效日或开启回溯估算',
      'costs.pricedByEarlierList': '旧价格表计价',
      'costs.pricedByEarlierListHint': '该模型的费用来自更早的价格表；最新价格表（{date} 起）未包含它，无法按最新单价显示',
      'costs.unpriceable': '无法定价：账本未记录提供商 / 模型名',
      'costs.coverageRequests': '请求口径 {priced} / {total}（{pct}）',
      'costs.multiTier': '多档',
      'costs.multiTierTitle': '统计窗口内跨越多档单价（按生效日）：',
      'costs.tierLine': '{name}（{date} 起）× {requests} 请求 — 输入 {input} · 输出 {output} · 缓存读 {cacheRead} /1M',
      'context.pending': '上下文监控尚未提供',
      'context.window': '窗口',
      'context.compactions': '压缩',
      'context.series': '上下文走势',
      'context.latest': '最新会话',
      'context.selected': '所选会话',
      'context.lastInput': '最近输入',
      'context.thisInput': '本次输入',
      'context.delta': '较上次',
      'context.prev': '上次',
      'context.maxInput': '历史最大输入',
      'context.modelSwitched': '期间切换过模型',
      'context.ofWindow': '占窗口',
      'context.noWindow': '窗口未知（无窗口信息）',
      'context.windowNote': '窗口剩余 ≠ 可安全使用的输入预算',
      'context.observed': '有用量/全部请求',
      'context.noUsage': '暂无用量数据',
      'context.range50': '最近 50',
      'context.range200': '最近 200',
      'context.rangeAll': '全部',
      'context.attempts': '尝试/重试',
      'context.clickDetail': '点击查看请求详情',
      'context.kindChat': '请求',
      'context.kindAttempt': '尝试',
      'context.kindCompaction': '压缩',
      'context.markerNoInput': '压缩点（无输入数据）',
      'context.missing': '部分用量缺失',
      'context.duration': '耗时',
      'context.latency': '首字延迟',
      'context.errorCode': '错误',
      'context.windowUnknown': '窗口未知',
      'context.requestDetail': '请求详情',
      'context.close': '关闭',
      'context.inputDetail': '输入明细',
      'context.estCost': '估算费用',
      'context.requestId': '请求 ID',
      'context.compactionDiag': '压缩诊断',
      'context.beforeLast': '压缩前最后输入',
      'context.afterFirst': '压缩后首次输入',
      'context.obsDiff': '压缩后 − 压缩前',
      'context.obsRatio': '比例',
      'context.obsDiffNote': '差额为「压缩后 − 压缩前」的两次观测之对比（减少为负），非实际节省量',
      'context.obsDiffCostNote': '；费用为估算',
      'context.noCompactions': '无压缩记录',
      'context.emptyHint': '插件记录到用量后此处显示会话',
      'context.chartHint': '悬停查看数值 · 点击查看请求详情',
      'ledger.subagents': '子代理',
      'ledger.expand': '展开/收起子代理',
      'ledger.capped': '会话超过 200，仅显示前 {n} 个',
      'ledger.search': '搜索会话标题…',
      'ledger.workspaceAll': '全部工作区',
      'ledger.noMatch': '没有匹配的会话',
      'ledger.clear': '清除',
      'ledger.sortHint': '点击按{col}排序',
      'context.showing': '显示 {shown} / {total}',
      'context.compactionsCount': '{n} 次',
      'context.sessionId': '会话 ID',
      'table.updated': '更新',
    };

    const en = {
      'panel.title': 'Usage center',
      'nav.back': 'Back to conversation',
      'nav.refresh': 'Refresh',
      'tabs.overview': 'Overview',
      'tabs.requests': 'Requests',
      'tabs.ledger': 'Ledger',
      'tabs.costs': 'Costs',
      'range.label': 'Trend range',
      'range.7': '7 days',
      'range.30': '30 days',
      'range.90': '90 days',
      'range.all': 'All',
      'state.loading': 'Loading…',
      'state.empty': 'No data yet',
      'state.error': 'Failed to load',
      'state.retry': 'Retry',
      'stat.requests': 'Total requests',
      'stat.tokens': 'Total tokens',
      'stat.cacheHit': 'Cache hit rate',
      'stat.firstToken': 'Avg first token',
      'stat.errors': 'Failed requests',
      'stat.todayRequests': 'Requests today',
      'stat.todayTokens': 'Tokens today',
      'stat.estCost': 'Estimated cost',
      'costs.estimate': 'Estimates',
      'costs.coverage': 'Coverage',
      'stat.scope.all': 'All time',
      'stat.scope.range': 'Last {n} days',
      'card.trend.day': 'Daily token trend',
      'card.trend.week': 'Weekly token trend',
      'card.trend.month': 'Monthly token trend',
      'trend.all': 'All',
      'trend.provider': 'Provider',
      'trend.model': 'Model',
      'trend.other': 'Other',
      'card.heat': 'Activity heatmap (26 weeks)',
      'card.models': 'Model usage',
      'card.rangeTotal': 'Range total',
      'stat.rangeRequests': 'Requests in range',
      'stat.rangeErrors': 'Failed in range',
      'stat.activeDays': 'Avg / active day',
      'stat.activeDays.hint': '{n} days with usage in range; averaged over those days',
      'costs.unconfigured': 'No price list configured — costs cannot be estimated yet',
      'costs.open': 'Open costs',
      'costs.coverageOf': '{priced} / {total} requests priced',
      'chart.drillHint.day': 'Hover for values · Click a day to open its requests',
      'chart.drillHint.week': 'Hover for values · Click a week to open its requests',
      'chart.drillHint.month': 'Hover for values · Click a month to open its requests',
      'drill.rowHint': 'Click to open this model\'s requests',
      'drill.rangeHint': 'Click to open the requests in this range',
      'drill.requestsHint': 'Click to open the requests',
      'drill.failuresHint': 'Click to open the failed requests',
      'drill.dayHint': 'Click to open that day\'s requests',
      'heat.mon': 'Mon',
      'heat.wed': 'Wed',
      'heat.fri': 'Fri',
      'filter.dayTitle': 'Date filter (click to remove)',
      'table.share': 'Share',
      'stat.today': 'Today',
      'models.showAll': 'Show all ({n})',
      'models.showLess': 'Show less',
      'filter.status': 'Status',
      'filter.firstToken': 'First token',
      'filter.attempts': 'Retries',
      'filter.slow10': '> 10 s',
      'filter.slow30': '> 30 s',
      'filter.slowHint': 'Only requests whose measured first-token time reached this (unmeasured ones never qualify)',
      'inspector.title': 'Request',
      'inspector.hint': 'Click a row to inspect the request',
      'inspector.copy': 'Copy ID',
      'inspector.copied': 'Copied',
      'inspector.openSession': 'Open session',
      'inspector.basic': 'Basics',
      'inspector.tokens': 'Tokens',
      'inspector.timing': 'Timing & result',
      'inspector.rawUsage': 'Raw usage',
      'inspector.origin': 'Origin',
      'inspector.seed': 'inherited prefix',
      'inspector.finish': 'Finish',
      'inspector.event': 'Source event',
      'inspector.slow': 'slow',
      'inspector.status': 'HTTP status',
      'inspector.durBar': 'TTFT {ttft} · generation {gen}',
      'chart.input': 'Input',
      'chart.output': 'Output',
      'chart.cacheRead': 'Cache read',
      'chart.cacheWrite': 'Cache write',
      'chart.tokensUnit': 'tokens',
      'chart.requestsUnit': 'requests',
      'chart.scale': 'Y axis scale',
      'chart.scaleLinear': 'Linear',
      'chart.scaleLog': 'Log',
      'chart.logNote.day': 'The log axis shows daily totals (stacking is meaningless on a log scale)',
      'chart.logNote.week': 'The log axis shows weekly totals (stacking is meaningless on a log scale)',
      'chart.logNote.month': 'The log axis shows monthly totals (stacking is meaningless on a log scale)',
      'heat.less': 'Less',
      'heat.more': 'More',
      'table.model': 'Provider / model',
      'model.unknown': 'Unknown model',
      'model.unknownProvider': 'Unknown provider',
      'table.provider': 'Provider',
      'table.kind': 'Kind',
      'table.requests': 'Requests',
      'table.input': 'Input',
      'table.output': 'Output',
      'table.cacheRead': 'Cache read',
      'table.cacheWrite': 'Cache write',
      'table.total': 'Total',
      'table.cost': 'Cost',
      'table.cacheHit': 'Hit rate',
      'table.avgFirstToken': 'Avg first token',
      'table.errors': 'Errors',
      'table.lastActivity': 'Last activity',
      'table.time': 'Time',
      'table.turnStep': 'Turn/step',
      'table.firstToken': 'First token',
      'table.duration': 'Duration',
      'table.status': 'Status',
      'table.session': 'Session',
      'table.workspace': 'Workspace',
      'table.created': 'Created',
      'table.parent': 'Parent',
      'filter.providerAll': 'All providers',
      'filter.modelAll': 'All models',
      'filter.kindAll': 'All kinds',
      'filter.allSessions': 'All sessions',
      'filter.searchSession': 'Search sessions…',
      'filter.clear': 'Clear filters',
      'page.prev': 'Previous',
      'page.next': 'Next',
      'page.status': '{from}–{to} / {total}',
      'kind.chat': 'Chat',
      'kind.compaction': 'Compaction',
      'kind.attempt': 'Attempt/retry',
      'kind.other': 'Other',
      'origin.subagent': 'Subagent',
      'origin.main': 'Main',
      'origin.unknown': 'Unknown',
      'status.ok': 'OK',
      'status.error': 'Error',
      'costs.pending': 'No prices configured — click "Reference prices…" to import',
      'costs.notCovered': 'Applies from {date}; earlier requests stay unpriced — set an earlier effectiveFrom to cover them',
      'costs.retroNote': 'Includes {n} retroactively priced requests (approximation)',
      'costs.price': 'Price /1M',
      'costs.suggest': 'Reference prices…',
      'costs.imported': 'Reference prices imported and applied immediately',
      'suggest.title': 'Import reference prices',
      'suggest.source': 'Source: OpenRouter public prices (USD / 1M tokens)',
      'suggest.disclaimer': 'Reference prices are estimates only, not your actual bill; only checked rows are written.',
      'suggest.match': 'Match',
      'suggest.match.exact': 'exact',
      'suggest.match.suffix': 'id match',
      'suggest.match.fuzzy': 'approx.',
      'suggest.match.normalized': 'normalized',
      'suggest.match.normalized.reason': 'Version-normalized match: {from} → {to}',
      'suggest.match.pending': 'pending confirmation',
      'suggest.match.pick': 'pick a candidate',
      'suggest.match.ambiguous': 'Multiple candidates — pick one manually',
      'suggest.match.none': 'no match',
      'suggest.fetching': 'Fetching from OpenRouter…',
      'suggest.history.title': '{n} requests predate today (earliest {date})',
      'suggest.history.today': 'From today',
      'suggest.history.today.hint': 'Earlier requests stay unpriced',
      'suggest.history.earlier': 'Backdate to {date}',
      'suggest.history.earlier.hint': 'Requests from that date are priced by this list (when the price truly applied)',
      'suggest.history.retro': 'Retroactive estimation',
      'suggest.history.retro.hint': 'Pre-history is estimated at this list; labeled as an approximation',
      'suggest.import': 'Import selected',
      'suggest.importing': 'Importing…',
      'suggest.cancel': 'Cancel',
      'suggest.selectAll': 'Select all / invert (importable rows only)',
      'suggest.issues': 'Needs attention · no match or missing model name ({n})',
      'suggest.issuesShow': 'Show',
      'suggest.issuesHide': 'Hide',
      'suggest.historyLabel': 'Pre-history requests',
      'costs.coverageTitle': 'Costs & price coverage',
      'costs.coverageBar': 'Token coverage',
      'costs.coverageBarTitle': '{priced} / {total} tokens in the window have a usable price (request share in the sub-line; zero-token failed retries do not weigh on this ratio)',
      'costs.distributionBar': 'Cost across priced models',
      'costs.distributionBarTitle': 'Share of estimated cost by model ({currency})',
      'costs.otherModels': '{n} other models',
      'costs.detail': 'Cost by model',
      'costs.modelsCount': '{n} models',
      'costs.configure': 'Set price…',
      'costs.unpricedRow': 'No price configured: its requests are not costed',
      'costs.partialPriced': '{priced} / {total} priced',
      'costs.partialHint': 'Prices apply from {date}; earlier requests are not priced. To cover them, backdate the effective date or enable retroactive estimation in "Reference prices…"',
      'costs.pricedByEarlierList': 'priced by an earlier list',
      'costs.pricedByEarlierListHint': 'Its cost comes from an earlier price list; the newest list (from {date}) does not include it, so current unit prices cannot be shown',
      'costs.unpriceable': 'Cannot be priced: the ledger recorded no provider / model name',
      'costs.coverageRequests': 'requests {priced} / {total} ({pct})',
      'costs.multiTier': 'multi-tier',
      'costs.multiTierTitle': 'Several prices applied inside this window (by effective date):',
      'costs.tierLine': '{name} (from {date}) × {requests} requests — input {input} · output {output} · cache read {cacheRead} /1M',
      'context.pending': 'Context monitor is not available yet',
      'context.window': 'Window',
      'context.compactions': 'Compactions',
      'context.series': 'Context series',
      'context.latest': 'Latest session',
      'context.selected': 'Selected session',
      'context.lastInput': 'Last input',
      'context.thisInput': 'This input',
      'context.delta': 'vs previous',
      'context.prev': 'Previous',
      'context.maxInput': 'Max input',
      'context.modelSwitched': 'model changed in between',
      'context.ofWindow': 'of window',
      'context.noWindow': 'Window unknown (no window info)',
      'context.windowNote': 'window headroom is not a safe input budget',
      'context.observed': 'with usage/all requests',
      'context.noUsage': 'no usage data yet',
      'context.range50': 'Last 50',
      'context.range200': 'Last 200',
      'context.rangeAll': 'All',
      'context.attempts': 'Attempts/retries',
      'context.clickDetail': 'Click for request detail',
      'context.kindChat': 'Request',
      'context.kindAttempt': 'Attempt',
      'context.kindCompaction': 'Compaction',
      'context.markerNoInput': 'compaction point (no input data)',
      'context.missing': 'partial usage missing',
      'context.duration': 'Duration',
      'context.latency': 'First-token latency',
      'context.errorCode': 'Error',
      'context.windowUnknown': 'Window unknown',
      'context.requestDetail': 'Request detail',
      'context.close': 'Close',
      'context.inputDetail': 'Input detail',
      'context.estCost': 'Est. cost',
      'context.requestId': 'Request ID',
      'context.compactionDiag': 'Compaction diagnostics',
      'context.beforeLast': 'Last input before',
      'context.afterFirst': 'First input after',
      'context.obsDiff': 'After − before',
      'context.obsRatio': 'Ratio',
      'context.obsDiffNote': 'The difference is "after − before" of two observations (negative = reduced), not actual savings',
      'context.obsDiffCostNote': '; costs are estimates',
      'context.noCompactions': 'No compaction records',
      'context.emptyHint': 'sessions appear here once the plugin records usage',
      'context.chartHint': 'Hover for values · Click for request detail',
      'ledger.subagents': 'sub-agents',
      'ledger.expand': 'Expand/collapse sub-agents',
      'ledger.capped': 'More than 200 sessions; showing first {n}',
      'ledger.search': 'Search session titles…',
      'ledger.workspaceAll': 'All workspaces',
      'ledger.noMatch': 'No matching sessions',
      'ledger.clear': 'Clear',
      'ledger.sortHint': 'Sort by {col}',
      'context.showing': 'showing {shown} / {total}',
      'context.compactionsCount': '{n}×',
      'context.sessionId': 'Session ID',
      'table.updated': 'Updated',
    };

    const DICTS = { zh, en };

    function languageOf(active) {
      return typeof active === 'string' && /^zh/i.test(active) ? 'zh' : 'en';
    }

    function interpolate(template, params) {
      if (params === undefined || params === null) return template;
      return String(template).replace(/\{(\w+)\}/g, (whole, key) =>
        Object.prototype.hasOwnProperty.call(params, key) ? String(params[key]) : whole,
      );
    }

    // ------------------------------------------------------------- formatting

    /** Token counts go compact at 10k. Below it a thousands-separated integer
     *  reads better than "9.9K"; from 10k up the compact form always carries
     *  one decimal so a column never mixes "1.5万" with "2万". Chart axis ticks
     *  keep the looser `compact`. */
    const TOKENS_COMPACT_MIN = 10_000;

    function makeFormatters(localeTag) {
      const tag = typeof localeTag === 'string' && localeTag.length > 0 ? localeTag : 'en';
      const compactFmt = new Intl.NumberFormat(tag, { notation: 'compact', maximumFractionDigits: 1 });
      const compact1Fmt = new Intl.NumberFormat(tag, { notation: 'compact', minimumFractionDigits: 1, maximumFractionDigits: 1 });
      const intFmt = new Intl.NumberFormat(tag);
      const dateFmt = new Intl.DateTimeFormat(tag, { month: 'short', day: 'numeric' });
      const monthFmt = new Intl.DateTimeFormat(tag, { month: 'short' });
      // Year + month for axis ticks at a year boundary (zh "2025年12月", en "Dec 2025").
      const monthYearFmt = new Intl.DateTimeFormat(tag, { year: 'numeric', month: 'short' });
      const dateTimeFmt = new Intl.DateTimeFormat(tag, {
        month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
      });
      return {
        compact: (n) => (Number.isFinite(n) ? compactFmt.format(n) : '–'),
        tokens: (n) => {
          if (!Number.isFinite(n)) return '–';
          return Math.abs(n) >= TOKENS_COMPACT_MIN ? compact1Fmt.format(n) : intFmt.format(n);
        },
        int: (n) => (Number.isFinite(n) ? intFmt.format(n) : '–'),
        date: (ts) => (typeof ts === 'number' ? dateFmt.format(new Date(ts)) : '–'),
        month: (ts) => (typeof ts === 'number' ? monthFmt.format(new Date(ts)) : '–'),
        monthYear: (ts) => (typeof ts === 'number' ? monthYearFmt.format(new Date(ts)) : '–'),
        dateTime: (ts) => (typeof ts === 'number' ? dateTimeFmt.format(new Date(ts)) : '–'),
        pct: (x) => (typeof x === 'number' && Number.isFinite(x) ? `${(x * 100).toFixed(1)}%` : '–'),
        ms: (ms) => {
          if (typeof ms !== 'number' || !Number.isFinite(ms)) return '–';
          return ms >= 1000 ? `${(ms / 1000).toFixed(1)} s` : `${Math.round(ms)} ms`;
        },
      };
    }

    /** Micro currency units → localized amount (more digits for tiny values). */
    function makeMoneyFormatter(localeTag) {
      const cache = new Map();
      const format = (value, currency, digits) => {
        const key = `${currency}|${digits}`;
        let formatter = cache.get(key);
        if (formatter === undefined) {
          formatter = new Intl.NumberFormat(localeTag, {
            style: 'currency', currency,
            minimumFractionDigits: digits, maximumFractionDigits: digits,
          });
          cache.set(key, formatter);
        }
        return formatter.format(value);
      };
      const money = (micro, currency) => {
        if (typeof micro !== 'number' || !Number.isFinite(micro)) return '–';
        const value = micro / 1e6;
        const digits = value >= 100 ? 2 : value >= 1 ? 3 : value >= 0.01 ? 4 : 6;
        return format(value, currency, digits);
      };
      // One decimal count for every cell of a COLUMN: the widest precision in
      // the column wins, capped at `maxDigits` (4) so a single 6-decimal unit
      // price never turns the whole column into "$1.100000". The unrounded
      // figure stays one hover away through `money.exact` (cell titles).
      // Takes plain amounts (not micro units); returns a per-cell formatter.
      const decimalsNeeded = (value) => {
        for (let digits = 2; digits <= 6; digits += 1) {
          if (Number(value.toFixed(digits)) === value) return digits;
        }
        return 6;
      };
      money.column = (amounts, currency, maxDigits = 4) => {
        let digits = 2;
        for (const value of amounts) {
          if (typeof value === 'number' && Number.isFinite(value)) digits = Math.max(digits, decimalsNeeded(value));
        }
        digits = Math.min(digits, maxDigits);
        return (amount) => (typeof amount === 'number' && Number.isFinite(amount)
          ? format(amount, currency, digits) : '–');
      };
      /** Unrounded amount (its own precision, 2…6 digits) for hover titles. */
      money.exact = (amount, currency) => (typeof amount === 'number' && Number.isFinite(amount)
        ? format(amount, currency, Math.max(2, decimalsNeeded(amount))) : undefined);
      return money;
    }

    // ------------------------------------------------------------- ranges

    /**
     * Rolling window start shared by EVERY range-bound surface. The overview
     * cost card and the costs page used to compute this separately (or not at
     * all — the overview card silently showed the all-time total), so the same
     * "30 天" selector produced two different amounts. One helper, one window.
     */
    const rangeFrom = (range) => Date.now() - range * 86_400_000;

    /**
     * Top-bar range selector: rolling windows in days plus `0` = the whole
     * ledger ("全部"). `0` is a STATE value only — the API never sees it as a
     * number: `/trend` gets `days=all` and `/costs` gets no `from` at all.
     */
    const RANGES = [7, 30, 90, 0];
    const isAllRange = (range) => range === 0;
    const rangeLabelOf = (range, t) => (isAllRange(range) ? t('stat.scope.all') : t('stat.scope.range', { n: range }));
    /** `/trend` `days` of a range: `all` for the whole ledger, else the window length. */
    const trendDaysOf = (range) => (isAllRange(range) ? 'all' : range);
    /** Query of a range-bound cost surface: `{ from }` for a rolling window, `{}` (all time) for `全部`. */
    const rangeParams = (range) => (isAllRange(range) ? {} : { from: rangeFrom(range) });

    /** Local calendar-day key (`YYYY-MM-DD`), the server's daily bucket. */
    const dayKeyOf = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

    /**
     * Inclusive epoch-ms window of one local calendar day, for drilling from
     * a chart day into `/records?from&to`. Calendar-day stepping (not
     * +86_400_000) keeps the bounds right across DST transitions, matching
     * how the server buckets `daily_stats`.
     */
    function dayRange(day) {
      const start = new Date(`${day}T00:00:00`);
      if (Number.isNaN(start.getTime())) return null;
      const end = new Date(start);
      end.setDate(end.getDate() + 1);
      return { from: start.getTime(), to: end.getTime() - 1 };
    }

    /**
     * Inclusive window of a trend bucket. The server sends each bucket's
     * `from`/`to` (a week or month is not a local day, so `dayRange` would be
     * wrong); a daily point without bounds still resolves to its day.
     */
    function bucketBounds(point) {
      if (typeof point?.from === 'number' && typeof point?.to === 'number') return { from: point.from, to: point.to };
      return point?.day !== undefined ? dayRange(point.day) : null;
    }

    // ------------------------------------------------------------------- API

    const API_BASE = '/dsh-usage-center/v1';

    function api(path, params) {
      const search = new URLSearchParams();
      if (params !== undefined) {
        for (const [key, value] of Object.entries(params)) {
          if (value !== undefined && value !== null && value !== '') search.set(key, String(value));
        }
      }
      const query = search.toString();
      const url = API_BASE + path + (query.length > 0 ? `?${query}` : '');
      return fetch(url, { headers: { accept: 'application/json' } }).then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status} (${url})`);
        return res.json();
      });
    }

    function apiPost(path, body) {
      return fetch(API_BASE + path, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify(body ?? {}),
      }).then(async (res) => {
        const payload = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(payload?.error ?? `HTTP ${res.status}`);
        return payload;
      });
    }

    // ------------------------------------------------------------------ data

    /**
     * `keepWhen(prevDeps, deps)` opts specific input changes into
     * stale-while-revalidate: the previous response stays mounted while the
     * new one is in flight (no loading view, nothing unmounted). Used for the
     * trend dimension switch so the chart keeps its measured width instead
     * of collapsing to the 720 fallback and jumping back.
     */
    function useLoad(build, deps, { keepWhen } = {}) {
      const [state, setState] = useState({ loading: true, data: null, error: null });
      const [tick, setTick] = useState(0);
      // A background poll (15s tick or the refresh button) must NOT swap the
      // panel for a loading state: replacing the content collapses the scroll
      // container and throws a scrolled-down user back to the top. Only the
      // first load — or changed inputs, where old data would be WRONG data —
      // shows the loading view; afterwards data stays mounted until the new
      // response replaces it.
      const depsKey = JSON.stringify(deps);
      const lastKey = useRef(null);
      const lastDeps = useRef(null);
      const isBackground = lastKey.current === depsKey && state.data !== null;
      const keepPrevious = !isBackground && state.data !== null && typeof keepWhen === 'function'
        && lastDeps.current !== null && keepWhen(lastDeps.current, deps);
      lastKey.current = depsKey;
      lastDeps.current = deps;
      useEffect(() => {
        let alive = true;
        if (!isBackground && !keepPrevious) setState({ loading: true, data: null, error: null });
        const jobs = build();
        Promise.all(jobs.map(([, promise]) => promise))
          .then((values) => {
            if (!alive) return;
            const data = {};
            jobs.forEach(([key], index) => { data[key] = values[index]; });
            setState({ loading: false, data, error: null });
          })
          .catch((error) => {
            if (!alive) return;
            console.error('dsh-usage-center: dashboard load failed', error);
            // A failed background poll keeps the last good content; only a
            // failed initial load surfaces the error view.
            setState((prev) => (prev.data !== null
              ? prev
              : { loading: false, data: null, error: String(error?.message ?? error) }));
          });
        return () => { alive = false; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [...deps, tick]);
      useEffect(() => {
        const id = window.setInterval(() => { setTick((value) => value + 1); }, 15000);
        return () => { window.clearInterval(id); };
      }, []);
      const refresh = () => setTick((value) => value + 1);
      return { ...state, refresh };
    }

    // ------------------------------------------------------------ components

    // ------------------------------------------------------------- colors
    // Adaptive palette: at boot the client probes whether the host theme
    // tokens are reachable (computed custom property on the document root).
    // Themed mode paints surfaces/text with var(--token, literal-fallback);
    // literal mode paints the same literals directly, with a second dark
    // pass under prefers-color-scheme. Semantic colors (blue / green /
    // orange / red / gray) are FIXED macOS literals in both modes so charts
    // and status marks never drift with the host brand color.
    // NEVER use color-mix() here: this engine rejects it on SVG paints.
    const SEMANTIC = {
      brand: '#007AFF', success: '#34C759', warn: '#FF9500', error: '#FF3B30', idle: '#8E8E93',
    };
    // macOS tool palette: canvas #F5F5F7, card #FFFFFF, hairline rgba(0,0,0,.06),
    // labels #1D1D1F / #6E6E73 / #86868B.
    const LITERAL_LIGHT = {
      canvas: '#F5F5F7', card: '#FFFFFF', text: '#1D1D1F',
      labelSecondary: '#6E6E73', labelTertiary: '#86868B',
      borderL1: 'rgba(0,0,0,.06)', borderL2: 'rgba(0,0,0,.12)',
      hoverBg: 'rgba(0,0,0,.04)', rowHover: 'rgba(0,0,0,.035)', zebra: 'rgba(0,0,0,.022)', ratioBg: 'rgba(0,122,255,.07)',
      cardShadow: '0 1px 2px rgba(0,0,0,.03)', segShadow: '0 1px 2px rgba(0,0,0,.12)',
      popoverShadow: '0 10px 32px rgba(0,0,0,.18)', modalShadow: '0 24px 60px rgba(0,0,0,.28)',
    };
    const LITERAL_DARK = {
      canvas: '#1C1C1E', card: '#2C2C2E', text: '#F5F5F7',
      labelSecondary: '#A1A1A6', labelTertiary: '#8E8E93',
      borderL1: 'rgba(255,255,255,.08)', borderL2: 'rgba(255,255,255,.14)',
      hoverBg: 'rgba(255,255,255,.07)', rowHover: 'rgba(255,255,255,.05)', zebra: 'rgba(255,255,255,.025)', ratioBg: 'rgba(10,132,255,.16)',
      cardShadow: '0 1px 2px rgba(0,0,0,.3)', segShadow: '0 1px 2px rgba(0,0,0,.4)',
      popoverShadow: '0 10px 32px rgba(0,0,0,.5)', modalShadow: '0 24px 60px rgba(0,0,0,.6)',
    };
    const PALETTE = [SEMANTIC.brand, SEMANTIC.success, SEMANTIC.warn, '#AF52DE', '#5AC8FA', '#FF2D55', SEMANTIC.idle];

    /**
     * Build the color set. `themed` → surfaces and text follow host tokens
     * (light literals as fallbacks); otherwise the given literal scheme is
     * used directly.
     *
     * Token choice, verified against dsh-client-ui-theme's design-platform.css:
     * - canvas = --dsw-alias-bg-document-preview: light #EBEEF2 (a real grey),
     *   dark = bg-base. The obvious --dsw-alias-bg-base is WHITE in light mode,
     *   the same value as bg-layer-1/2/3, so canvas and cards would collapse
     *   into one surface. bg-module-platform is the reverse trap: lighter than
     *   the cards in dark mode.
     * - card   = --dsw-alias-bg-layer-1: white / #232324 — lifted off the
     *   canvas in BOTH schemes.
     * - hover  = --dsw-alias-bg-skeleton: rgba(0,0,0,.04) light /
     *   rgba(255,255,255,.08) dark — the only tint token whose direction is
     *   right in both schemes (bg-layer-2 is white in light mode).
     */
    function buildColors(themed, scheme = 'light') {
      const base = {
        ...SEMANTIC,
        palette: PALETTE,
        heatRamp: [0.35, 0.55, 0.78, 0.95].map((opacity) => ({ bg: SEMANTIC.brand, opacity })),
      };
      if (!themed) return { ...base, ...(scheme === 'dark' ? LITERAL_DARK : LITERAL_LIGHT) };
      const t = (token, literal) => `var(${token}, ${literal})`;
      return {
        ...base,
        canvas: t('--dsw-alias-bg-document-preview', LITERAL_LIGHT.canvas),
        card: t('--dsw-alias-bg-layer-1', LITERAL_LIGHT.card),
        text: t('--dsw-alias-label-primary', LITERAL_LIGHT.text),
        labelSecondary: t('--dsw-alias-label-secondary', LITERAL_LIGHT.labelSecondary),
        labelTertiary: t('--dsw-alias-label-tertiary', LITERAL_LIGHT.labelTertiary),
        borderL1: t('--dsw-alias-border-l1', LITERAL_LIGHT.borderL1),
        borderL2: t('--dsw-alias-border-l2', LITERAL_LIGHT.borderL2),
        hoverBg: t('--dsw-alias-bg-skeleton', LITERAL_LIGHT.hoverBg),
        rowHover: t('--dsw-alias-bg-skeleton', LITERAL_LIGHT.rowHover),
        // No host token is faint enough for zebra stripes (skeleton is the
        // hover tint): a literal 2–2.5% tint reads right on both card colors.
        zebra: scheme === 'dark' ? LITERAL_DARK.zebra : LITERAL_LIGHT.zebra,
        ratioBg: scheme === 'dark' ? LITERAL_DARK.ratioBg : LITERAL_LIGHT.ratioBg,
        cardShadow: LITERAL_LIGHT.cardShadow,
        segShadow: LITERAL_LIGHT.segShadow,
        popoverShadow: LITERAL_LIGHT.popoverShadow,
        modalShadow: LITERAL_LIGHT.modalShadow,
      };
    }

    /** Probe host theme tokens from the client document. Never throws. */
    function themeTokensReachable() {
      try {
        const value = getComputedStyle(document.documentElement)
          .getPropertyValue('--dsw-alias-brand-primary');
        return typeof value === 'string' && value.trim().length > 0;
      } catch {
        return false;
      }
    }

    /** Preferred scheme of the client document ('light' | 'dark'); never throws. */
    function preferredScheme() {
      try {
        return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-color-scheme: dark)').matches
          ? 'dark' : 'light';
      } catch {
        return 'light';
      }
    }

    let C = buildColors(false);

    function buildCss(colors) {
      const ramp = (level) => {
        const entry = colors.heatRamp[level - 1];
        return `background:${entry.bg}${entry.opacity !== undefined ? `;opacity:${entry.opacity}` : ''}`;
      };
      return `
.duc-root{--duc-w:1440px;height:100%;overflow:auto;background:${colors.canvas};color:${colors.text};font-size:14px;-webkit-font-smoothing:antialiased}
.duc-root[data-wide=true]{--duc-w:1600px}
.duc-header{position:sticky;top:0;z-index:20;display:flex;align-items:center;gap:12px;height:46px;padding:0 max(20px,calc((100% - var(--duc-w)) / 2));border-bottom:1px solid ${colors.borderL1};backdrop-filter:blur(20px) saturate(180%);-webkit-backdrop-filter:blur(20px) saturate(180%)}
.duc-header::before{content:"";position:absolute;inset:0;z-index:-1;pointer-events:none;background:${colors.canvas};opacity:.8}
.duc-back{border:none;background:transparent;color:${colors.labelSecondary};cursor:pointer;display:inline-flex;align-items:center;gap:6px;padding:5px 8px;border-radius:8px;font:inherit;font-size:13px;white-space:nowrap}
.duc-back:hover{background:${colors.hoverBg};color:inherit}
.duc-title{font-size:15px;font-weight:600;margin:0;white-space:nowrap}
.duc-spacer{flex:1}
.duc-seg{display:inline-flex;gap:2px;padding:2px;background:${colors.canvas};border-radius:8px;box-shadow:inset 0 0 0 1px ${colors.borderL1}}
.duc-seg button{border:none;background:transparent;color:${colors.labelSecondary};cursor:pointer;padding:4px 12px;border-radius:6px;font:inherit;font-size:13px;line-height:18px;white-space:nowrap}
.duc-seg button:hover{color:${colors.text}}
.duc-seg button[aria-selected=true],.duc-seg button[aria-pressed=true]{background:${colors.card};color:${colors.text};font-weight:600;box-shadow:${colors.segShadow}}
.duc-iconbtn{border:1px solid ${colors.borderL1};background:${colors.card};color:${colors.labelSecondary};border-radius:8px;padding:5px 10px;cursor:pointer;font:inherit;line-height:1.4}
.duc-iconbtn:hover{color:inherit;background:${colors.hoverBg}}
.duc-iconbtn[aria-pressed=true]{border-color:${colors.brand};color:inherit}
.duc-icononly{width:28px;height:28px;padding:0;display:inline-flex;align-items:center;justify-content:center;font-size:15px}
.duc-backbtn{display:inline-flex;align-items:center;gap:6px;border:1px solid ${colors.borderL2};background:${colors.card};color:inherit;border-radius:8px;padding:7px 14px;cursor:pointer;font:inherit;font-weight:500}
.duc-backbtn:hover{background:${colors.hoverBg}}
.duc-body{padding:20px max(20px,calc((100% - var(--duc-w)) / 2)) 32px}
.duc-card{min-width:0;background:${colors.card};border:1px solid ${colors.borderL1};border-radius:12px;padding:14px 16px;box-shadow:${colors.cardShadow}}
.duc-card-title{font-size:12px;color:${colors.labelSecondary};margin-bottom:6px;font-weight:500;letter-spacing:.02em;display:flex;align-items:center;justify-content:space-between;gap:8px}
.duc-scope{font-size:11px;font-weight:500;letter-spacing:0;padding:1px 7px;border-radius:6px;background:${colors.hoverBg};color:${colors.labelSecondary};white-space:nowrap;flex:none}
.duc-stat-value{font-size:22px;font-weight:600;line-height:1.2;letter-spacing:-.02em;font-variant-numeric:tabular-nums}
.duc-bento-wrap{container-type:inline-size}
.duc-bento{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:12px}
.duc-bento>.duc-section,.duc-bento>.duc-card{grid-column:1 / -1;margin:0;min-width:0}
.duc-bento>.duc-heat-card{align-self:start}
@container (min-width:720px){.duc-bento>.duc-s2{grid-column:span 2}}
@container (min-width:1280px){.duc-bento>.duc-s4{grid-column:span 4}.duc-bento>.duc-heat-card{grid-column:span 2}}
.duc-kpis{display:flex;align-items:flex-end;flex-wrap:wrap;gap:10px 28px;margin:0 0 10px;min-width:0}
.duc-kpi{display:flex;flex-direction:column;align-items:flex-start;gap:2px;min-width:0;font:inherit;color:inherit;text-align:left}
.duc-kpi-label{font-size:12px;line-height:1.3;color:${colors.labelSecondary};white-space:nowrap;max-width:100%;overflow:hidden;text-overflow:ellipsis}
.duc-kpi-value{font-size:17px;font-weight:600;line-height:1.25;letter-spacing:-.01em;font-variant-numeric:tabular-nums;white-space:nowrap}
.duc-kpi-unit{font-size:11px;font-weight:400;color:${colors.labelTertiary};margin-left:3px}
.duc-kpi-lead .duc-kpi-value{font-size:26px;letter-spacing:-.02em}
.duc-kpi-btn{border:none;background:transparent;padding:2px 6px;margin:-2px -6px;border-radius:8px;cursor:pointer}
.duc-kpi-btn:hover{background:${colors.hoverBg}}
.duc-kpi-btn:focus-visible{outline:2px solid ${colors.brand};outline-offset:0}
.duc-kpi-btn .duc-kpi-value::after{content:" ›";color:${colors.labelTertiary};font-weight:400}
.duc-kpi-card .duc-stat-value{font-size:24px}
.duc-kpi-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(84px,1fr));gap:8px 10px;margin-top:12px}
.duc-kpi-cell .duc-kpi-label{font-size:11.5px}
.duc-kpi-cell .duc-kpi-value{font-size:14px}
.duc-kpi-foot{font-size:12px;color:${colors.labelSecondary};margin-top:10px;display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.duc-share{display:block;width:120px;max-width:100%;height:3px;margin-top:5px;background:${colors.borderL1};border-radius:2px;overflow:hidden}
.duc-share i{display:block;height:100%;background:${colors.brand};border-radius:2px}
.duc-chip{display:inline-flex;align-items:center;gap:5px;border:1px solid ${colors.brand};background:transparent;color:${colors.brand};border-radius:6px;padding:3px 9px;font:inherit;font-size:12px;line-height:16px;cursor:pointer;white-space:nowrap}
.duc-chip:hover{background:${colors.hoverBg}}
.duc-capsules{display:inline-flex;align-items:center;gap:6px}
.duc-filter-row{display:flex;flex-wrap:wrap;gap:8px;align-items:center;min-width:0}
.duc-capsule-groups{display:flex;flex-wrap:wrap;gap:8px 18px;align-items:center;flex:1 1 auto;min-width:0}
.duc-filters-clear{margin-left:auto}
.duc-capsules-label{font-size:12px;color:${colors.labelSecondary};margin-right:2px;white-space:nowrap}
.duc-capsule{display:inline-flex;align-items:center;border:1px solid ${colors.borderL1};background:${colors.card};color:inherit;border-radius:999px;padding:3px 10px;font:inherit;font-size:12px;line-height:16px;cursor:pointer;white-space:nowrap;font-variant-numeric:tabular-nums}
.duc-capsule:hover{background:${colors.hoverBg}}
.duc-capsule[aria-pressed=true]{background:${colors.brand};border-color:${colors.brand};color:#fff}
.duc-capsule-ok[aria-pressed=true]{background:${colors.success};border-color:${colors.success}}
.duc-capsule-err[aria-pressed=true]{background:${colors.error};border-color:${colors.error}}
.duc-capsule-warn[aria-pressed=true]{background:${colors.warn};border-color:${colors.warn}}
.duc-table tr[aria-selected=true] td{background:${colors.rowHover}}
.duc-warn{color:${colors.warn}}
.duc-inspector-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:0 28px;margin-top:4px}
.duc-inspector-grid .duc-kv{margin:6px 0 0}
.duc-kv-title{font-size:12px;font-weight:600;color:${colors.labelSecondary};margin:12px 0 0;grid-column:1 / -1}
.duc-mono{font-family:ui-monospace,Consolas,monospace;font-size:12px}
.duc-inspector-actions{display:inline-flex;gap:6px;align-items:center}
.duc-req{display:grid;grid-template-columns:minmax(0,1fr);gap:16px;align-items:start}
.duc-req[data-wide=true]{grid-template-columns:minmax(0,1fr) 340px}
.duc-req-main{min-width:0}
.duc-aside{position:sticky;top:58px;max-height:calc(100vh - 70px);overflow:auto;min-width:0}
.duc-sheet .duc-inspector{max-height:80vh;overflow:auto}
.duc-table-compact th{padding:6px 10px;line-height:18px}
.duc-table-compact td{padding:7px 10px;line-height:18px}
.duc-table-compact th:last-child,.duc-table-compact td:last-child{padding-left:20px}
.duc-table-compact tbody tr:nth-child(even) td{background:${colors.zebra}}
.duc-status{display:inline-flex;align-items:center;gap:6px;white-space:nowrap}
.duc-dot{display:inline-block;width:7px;height:7px;border-radius:50%;background:${colors.labelTertiary};flex:none}
.duc-dot.ok{background:${colors.success}}
.duc-dot.err{background:${colors.error}}
.duc-dur{display:inline-flex;align-items:center;justify-content:flex-end;gap:8px}
.duc-durbar{display:inline-block;width:56px;height:4px;border-radius:2px;background:${colors.borderL1};overflow:hidden;flex:none}
.duc-durfill{display:flex;height:100%;border-radius:2px;overflow:hidden}
.duc-durfill i{display:block;height:100%}
.duc-durfill .ttft{background:${colors.warn}}
.duc-durfill .gen{background:${colors.brand}}
.duc-section{background:${colors.card};border:1px solid ${colors.borderL1};border-radius:12px;padding:16px 18px;margin-bottom:16px;box-shadow:${colors.cardShadow}}
.duc-section-title{font-size:13px;font-weight:600;margin:0 0 10px;display:flex;align-items:center;flex-wrap:wrap}
.duc-section-head{display:flex;align-items:baseline;justify-content:space-between;gap:10px;margin:0 0 10px}
.duc-section-head .duc-section-title{margin:0}
.duc-small{font-size:12px}
.duc-pre{margin:10px 0 0;padding:10px 12px;background:${colors.canvas};border:1px solid ${colors.borderL1};border-radius:8px;font-family:ui-monospace,Consolas,monospace;font-size:12px;line-height:1.5;white-space:pre;overflow:auto;max-height:260px}
.duc-chips{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}
.duc-tablewrap{overflow:auto}
.duc-table{border-collapse:collapse;width:100%;font-size:13px}
.duc-table th{text-align:left;color:${colors.labelSecondary};font-weight:500;font-size:12px;padding:6px 10px;border-bottom:1px solid ${colors.borderL2};white-space:nowrap}
.duc-table td{padding:7px 10px;white-space:nowrap;vertical-align:top}
.duc-table td.num,.duc-table th.num{text-align:right;font-variant-numeric:tabular-nums}
.duc-table tr:hover td{background:${colors.rowHover}}
.duc-table tr.clickable{cursor:pointer}
.duc-muted{color:${colors.labelSecondary}}
.duc-error{color:${colors.error}}
.duc-badge{display:inline-block;padding:1px 8px;border-radius:6px;font-size:11.5px;border:1px solid ${colors.borderL1};color:${colors.labelSecondary}}
.duc-badge.err{border-color:${colors.error};color:${colors.error}}
.duc-badge.ok{border-color:${colors.success};color:${colors.success}}
.duc-filters{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px;align-items:center}
.duc-input{background:transparent;border:1px solid ${colors.borderL1};border-radius:8px;color:inherit;padding:5px 9px;font:inherit;min-width:130px}
.duc-input::placeholder{color:${colors.labelSecondary}}
.duc-input:focus{outline:2px solid ${colors.brand};outline-offset:-1px}
select.duc-input{min-width:100px}
.duc-pager{display:flex;align-items:center;gap:10px;justify-content:flex-end;margin-top:10px;color:${colors.labelSecondary};font-size:12.5px}
.duc-pager button{border:1px solid ${colors.borderL1};background:${colors.card};color:inherit;border-radius:8px;padding:4px 10px;cursor:pointer;font:inherit}
.duc-pager button:disabled{opacity:.45;cursor:default}
.duc-state{padding:40px 0;text-align:center;color:${colors.labelSecondary}}
.duc-state button{margin-top:10px}
.duc-legend{display:flex;align-items:center;gap:12px;font-size:12px;color:${colors.labelSecondary};margin-bottom:8px;min-height:20px}
.duc-legend-items{display:flex;align-items:center;gap:14px;flex:1 1 auto;min-width:0;overflow-x:auto;overflow-y:hidden;scrollbar-width:none}
.duc-legend-items::-webkit-scrollbar{display:none}
.duc-legend-item{display:inline-flex;align-items:center;gap:5px;white-space:nowrap;min-width:0;flex:none}
.duc-legend-label{overflow:hidden;text-overflow:ellipsis;max-width:180px}
.duc-swatch{width:10px;height:10px;border-radius:2px;display:inline-block}
.duc-trend{display:block;max-width:100%}
.duc-chartwrap{position:relative}
.duc-seg-sm button{padding:2px 8px;font-size:11.5px;line-height:16px}
.duc-charttip{position:absolute;z-index:5;pointer-events:none;background:${colors.card};color:${colors.text};border:1px solid ${colors.borderL2};border-radius:8px;padding:8px 10px;font-size:12px;line-height:1.55;min-width:150px;box-shadow:${colors.popoverShadow};transform:translate(-50%,-100%)}
.duc-charttip-title{font-weight:600;margin-bottom:3px}
.duc-charttip-row{display:flex;align-items:center;gap:6px;font-variant-numeric:tabular-nums}
.duc-charttip-row b{margin-left:auto;font-weight:600}
.duc-charttip .duc-swatch{width:8px;height:8px;border-radius:2px}
.duc-kv{display:grid;grid-template-columns:auto 1fr;gap:5px 18px;font-size:12.5px;margin:8px 0 0}
.duc-kv dt{color:${colors.labelSecondary};white-space:nowrap}
.duc-kv dd{margin:0;min-width:0;word-break:break-all}
.duc-heatgrid{display:grid;grid-template-rows:auto repeat(7,auto);gap:4px 3px;margin-top:2px}
.duc-heatmonth{grid-row:1;font-size:10.5px;line-height:14px;height:14px;color:${colors.labelTertiary};white-space:nowrap}
.duc-heatday{font-size:10.5px;line-height:1;color:${colors.labelTertiary};text-align:right;padding-right:6px;align-self:center;user-select:none}
.duc-cell{display:block;width:100%;aspect-ratio:1;border-radius:2.5px;background:rgba(148,163,184,.25);min-width:0}
.duc-cell[data-level="1"]{${ramp(1)}}
.duc-cell[data-level="2"]{${ramp(2)}}
.duc-cell[data-level="3"]{${ramp(3)}}
.duc-cell[data-level="4"]{${ramp(4)}}
.duc-cellbtn{cursor:pointer}
.duc-cellbtn:hover{box-shadow:0 0 0 1px ${colors.borderL2}}
.duc-cellbtn:focus-visible{outline:2px solid ${colors.brand};outline-offset:0}
.duc-heatlegend{display:flex;align-items:center;gap:4px;font-size:12px;color:${colors.labelSecondary};margin-top:8px}
.duc-expander{border:none;background:transparent;color:${colors.labelSecondary};cursor:pointer;padding:0;display:inline-flex;align-items:center;justify-content:center;width:16px;height:16px;border-radius:4px;font:inherit;line-height:1;flex:none}
.duc-expander:hover{color:inherit;background:${colors.hoverBg}}
.duc-chevron{width:12px;height:12px;flex:none;transition:transform .15s}
.duc-expander[aria-expanded=true] .duc-chevron{transform:rotate(90deg)}
.duc-tree{display:inline-flex;align-items:center;gap:6px;min-width:0}
.duc-tree-line{display:inline-block;width:18px;height:32px;margin:-7px 0;border-left:1px solid ${colors.borderL2};flex:none}
.duc-tree-node{width:16px;height:16px;display:inline-flex;align-items:center;justify-content:center;flex:none}
.duc-tree-dot{display:inline-block;width:4px;height:4px;border-radius:50%;background:${colors.borderL2}}
.duc-ledger-name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:420px}
.duc-table tr.duc-child td{color:${colors.labelSecondary}}
.duc-table tr.duc-child .duc-error{color:${colors.error}}
.duc-ratio{position:relative}
.duc-ratiobar{position:absolute;top:3px;bottom:3px;right:0;border-radius:3px;background:${colors.ratioBg};pointer-events:none}
.duc-ratiotext{position:relative}
.duc-th-sort{cursor:pointer;user-select:none}
.duc-th-sort:hover{color:${colors.text}}
.duc-sortmark{display:inline-block;margin-left:4px;font-size:9px;color:${colors.labelTertiary};vertical-align:middle}
.duc-th-sort[aria-sort=ascending] .duc-sortmark,.duc-th-sort[aria-sort=descending] .duc-sortmark{color:inherit}
.duc-ctx-head{display:flex;align-items:baseline;gap:10px;margin:0 0 8px;min-width:0}
.duc-ctx-title{font-size:14px;font-weight:600;margin:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
.duc-ctx-id{font-size:11.5px;color:${colors.labelTertiary};white-space:nowrap;flex:none}
.duc-metrics{display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:8px 20px;padding:10px 14px;margin-bottom:12px}
.duc-metric{display:flex;flex-direction:column;gap:1px;min-width:0}
.duc-metric-label{font-size:11.5px;line-height:1.3;color:${colors.labelSecondary};white-space:nowrap}
.duc-metric-value{font-size:16px;font-weight:600;line-height:1.25;letter-spacing:-.01em;font-variant-numeric:tabular-nums;white-space:nowrap}
.duc-metric-sub{font-size:11.5px;line-height:1.3;color:${colors.labelTertiary};white-space:nowrap}
.duc-table tr.duc-row-active td{background:${colors.rowHover}}
.duc-req-card{padding:12px 14px}
.duc-req-card .duc-pager{margin-top:10px}
.duc-picker{position:relative;display:inline-block}
.duc-pickerbtn{display:inline-flex;align-items:center;gap:8px;justify-content:space-between;min-width:190px;max-width:320px;border:1px solid ${colors.borderL1};background:${colors.card};color:inherit;border-radius:8px;padding:5px 9px;cursor:pointer;font:inherit;text-align:left}
.duc-pickerbtn:hover{background:${colors.hoverBg}}
.duc-pickerbtn>span:first-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0;flex:1 1 auto}
.duc-picker-session .duc-pickerbtn{max-width:280px}
.duc-pickerpanel{position:absolute;top:calc(100% + 6px);left:0;z-index:30;display:flex;flex-direction:column;min-width:360px;max-height:360px;background:${colors.card};color:${colors.text};border:1px solid ${colors.borderL2};border-radius:12px;box-shadow:${colors.popoverShadow};overflow:hidden}
.duc-pickersearch{padding:8px 8px 4px}
.duc-pickersearch .duc-input{width:100%;min-width:0}
.duc-pickerlist{overflow:auto;padding:0 4px 6px}
.duc-pickerrow{display:flex;align-items:center;gap:8px;width:100%;border:none;background:transparent;color:inherit;border-radius:6px;padding:6px 8px;cursor:pointer;font:inherit;text-align:left}
.duc-pickerrow:hover{background:${colors.hoverBg}}
.duc-pickerrow[aria-pressed=true]{font-weight:600}
.duc-glyph{color:${colors.labelSecondary}}
.duc-glyph[data-active=true]{color:inherit}
.duc-mask{position:fixed;inset:0;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;z-index:60}
.duc-modal{background:${colors.card};color:${colors.text};border:1px solid ${colors.borderL2};border-radius:12px;width:min(92vw,680px);max-height:80vh;display:flex;flex-direction:column;padding:16px;box-shadow:${colors.modalShadow}}
.duc-modal-title{font-size:14px;font-weight:600;margin:0 0 4px}
.duc-modal-body{min-height:0;overflow:auto;margin-top:10px}
.duc-modal-foot{display:flex;gap:8px;justify-content:flex-end;margin-top:12px}
.duc-modal-foot .duc-iconbtn[disabled]{opacity:.5;cursor:default}
.duc-modal{width:min(92vw,860px)}
.duc-modal-head{flex:none;padding-bottom:10px;border-bottom:1px solid ${colors.borderL1}}
.duc-modal-head .duc-modal-title{margin-bottom:4px}
.duc-modal-body{margin-top:0;padding-top:10px}
.duc-modal-foot{flex:none;display:flex;align-items:flex-end;justify-content:space-between;gap:16px;margin-top:12px;padding-top:12px;border-top:1px solid ${colors.borderL1}}
.duc-modal-foot-history{display:flex;flex-direction:column;gap:6px;min-width:0;flex:1 1 auto}
.duc-modal-foot-history .duc-radios{display:flex;flex-wrap:wrap;gap:4px 16px}
.duc-modal-foot-actions{display:inline-flex;gap:8px;align-items:center;flex:none}
.duc-btn-primary{border:none;background:${colors.brand};color:#fff;border-radius:8px;padding:6px 14px;font:inherit;font-weight:600;line-height:1.4;cursor:pointer;white-space:nowrap}
.duc-btn-primary:hover{filter:brightness(1.08)}
.duc-btn-primary[disabled]{opacity:.45;cursor:default;filter:none}
.duc-btn-secondary{border:1px solid ${colors.borderL1};background:${colors.card};color:inherit;border-radius:8px;padding:6px 14px;font:inherit;line-height:1.4;cursor:pointer;white-space:nowrap}
.duc-btn-secondary:hover{background:${colors.hoverBg}}
.duc-btn-secondary[disabled]{opacity:.45;cursor:default}
.duc-bar-thin{display:flex;height:6px;border-radius:3px;background:${colors.borderL1};overflow:hidden;width:100%}
.duc-bar-thin i{display:block;height:100%}
.duc-covrow{display:grid;grid-template-columns:minmax(140px,200px) 1fr auto;gap:6px 14px;align-items:center;margin-top:10px}
.duc-covlabel{font-size:12px;color:${colors.labelSecondary};white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.duc-covvalue{font-size:12px;font-variant-numeric:tabular-nums;white-space:nowrap;text-align:right}
.duc-covsub{grid-column:2 / -1;font-size:11.5px;line-height:1.3;color:${colors.labelTertiary};margin-top:-4px}
.duc-distlegend{display:flex;flex-wrap:wrap;gap:4px 14px;grid-column:2 / -1}
.duc-table tr.duc-row-muted td{color:${colors.labelSecondary}}
.duc-table tr.duc-row-muted .duc-iconbtn{color:${colors.brand}}
.duc-issue-head td{color:${colors.labelSecondary};font-size:12px;cursor:pointer;user-select:none}
.duc-issue-head:hover td{color:${colors.text}}
.duc-th-check{width:28px}
.duc-notice{display:flex;align-items:center;gap:8px;padding:8px 12px;margin-bottom:12px;background:${colors.card};border:1px solid ${colors.borderL1};border-radius:8px;font-size:12.5px;color:${colors.labelSecondary};box-shadow:${colors.cardShadow}}
.duc-notice i{display:inline-block;width:7px;height:7px;border-radius:50%;background:${colors.success};flex:none}
.duc-legend-trail{flex:none;margin-left:4px;color:${colors.labelSecondary};font-variant-numeric:tabular-nums}
.duc-distlegend .duc-legend-label{max-width:220px}
.duc-subcount{font-size:11px;line-height:1.3;color:${colors.labelTertiary};white-space:nowrap}
`;
    }

    /** Right-aligned token cell: the column-wide token format, with the exact
     *  integer on hover so compact notation never hides the real figure. */
    function TokenCell({ value, fmt }) {
      return h('td', {
        className: 'num',
        title: Number.isFinite(value) ? fmt.int(value) : undefined,
      }, fmt.tokens(value));
    }

    function StateView({ loading, error, empty, emptyText, onRetry, t, children }) {
      if (loading) return h('div', { className: 'duc-state' }, t('state.loading'));
      if (error !== null && error !== undefined) {
        return h('div', { className: 'duc-state' },
          h('div', { className: 'duc-error' }, `${t('state.error')} — ${error}`),
          h('br'),
          onRetry !== undefined ? h('button', {
            type: 'button', className: 'duc-iconbtn', onClick: onRetry,
          }, t('state.retry')) : null,
        );
      }
      if (empty) return h('div', { className: 'duc-state' }, emptyText ?? t('state.empty'));
      return children;
    }

    // ---------------------------------------------------------------- charts

    // Charts work in CSS pixels: the SVG is sized to the measured container
    // width so 11–12px tick text really is 11–12px and hairlines really are
    // 1px (a fixed viewBox stretched to ~1400px doubled every label). Without
    // anything to measure (render drive, detached DOM) the width falls back
    // to 720, which is also the geometry the drive simulates.
    // Never color-mix() here: this engine rejects it on SVG paints.

    /** Token categories of the "all" view, stacked bottom-up. Fixed macOS
     *  semantic colors (see SEMANTIC): cache read is a low-saturation haze
     *  blue so the brighter input/output/cache-write bands stay separable. */
    const SERIES = [
      { key: 'cacheReadTokens', label: 'chart.cacheRead', color: '#9DBFD8' },
      { key: 'inputTokens', label: 'chart.input', color: SEMANTIC.brand },
      { key: 'outputTokens', label: 'chart.output', color: SEMANTIC.success },
      { key: 'cacheWriteTokens', label: 'chart.cacheWrite', color: SEMANTIC.warn },
    ];
    const SERIES_COLORS = Object.fromEntries(SERIES.map((s) => [s.key, s.color]));
    // Rounded-corner radius of stacked bar tops.
    const BAR_RADIUS = 3;
    const AXIS_FONT = 11;

    // The real width is read in a LAYOUT effect so the first paint already
    // uses it (the fallback never flashes). The render drive's fake React has
    // no useLayoutEffect and falls back to a plain effect.
    const useIsomorphicLayoutEffect = typeof React.useLayoutEffect === 'function' ? React.useLayoutEffect : useEffect;

    /**
     * Container width in CSS pixels for a pixel-coordinate chart. Returns
     * [ref, width]; put the ref on the wrapper. `clientWidth` first (a
     * synchronous layout read that matches the content box the SVG will
     * occupy), then ResizeObserver for later changes, window resize as a
     * fallback, `fallback` when nothing can be measured.
     */
    function useMeasure(fallback) {
      const ref = useRef(null);
      const [width, setWidth] = useState(fallback);
      useIsomorphicLayoutEffect(() => {
        const el = ref.current;
        if (el === null || el === undefined) return undefined;
        const read = () => {
          const measured = typeof el.clientWidth === 'number' && el.clientWidth > 0
            ? el.clientWidth
            : (typeof el.getBoundingClientRect === 'function' ? el.getBoundingClientRect().width : 0);
          if (Number.isFinite(measured) && measured > 0) setWidth(Math.round(measured));
        };
        read();
        if (typeof ResizeObserver === 'function') {
          const observer = new ResizeObserver(read);
          observer.observe(el);
          return () => observer.disconnect();
        }
        if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
          window.addEventListener('resize', read);
          return () => window.removeEventListener('resize', read);
        }
        return undefined;
      }, []);
      return [ref, width];
    }

    function niceCeil(value) {
      if (value <= 0) return 1;
      const exponent = Math.floor(Math.log10(value));
      const base = Math.pow(10, exponent);
      for (const step of [1, 2, 5, 10]) {
        if (value <= step * base) return step * base;
      }
      return 10 * base;
    }

    /** Five ticks from the axis floor to `yMax` (linear axis). */
    function linearTicks(yMin, yMax) {
      return [0, 0.25, 0.5, 0.75, 1].map((ratio) => yMin + (yMax - yMin) * ratio);
    }

    /** Decade ticks for a log axis; 2× and 5× added when the range is short. */
    function logTicks(yMin, yMax) {
      const lo = Math.log10(yMin);
      const hi = Math.log10(yMax);
      const multipliers = hi - lo <= 2 ? [1, 2, 5] : [1];
      const ticks = [];
      for (let exponent = Math.floor(lo); exponent <= Math.ceil(hi); exponent += 1) {
        for (const m of multipliers) {
          const value = m * Math.pow(10, exponent);
          if (value >= yMin * 0.999999 && value <= yMax * 1.000001) ticks.push(value);
        }
      }
      return ticks.length > 0 ? ticks : [yMin, yMax];
    }

    /** Left padding that fits the longest tick label (CJK glyphs are full-width) without clipping. */
    function axisPad(labels) {
      let widest = 0;
      for (const label of labels) {
        let w = 0;
        for (const ch of String(label)) w += ch.charCodeAt(0) > 0x2e80 ? AXIS_FONT : AXIS_FONT * 0.6;
        widest = Math.max(widest, w);
      }
      return Math.min(120, Math.max(44, Math.ceil(widest) + 18));
    }

    /** Rectangle path whose two TOP corners are rounded by `r` (stacked bar tops). */
    function roundedTopPath(x, yTop, w, h, r) {
      const rr = Math.max(0, Math.min(r, w / 2, h));
      if (rr <= 0) return `M${x},${yTop}h${w}v${h}h${-w}Z`;
      return `M${x},${yTop + rr}a${rr},${rr} 0 0 1 ${rr},${-rr}h${w - 2 * rr}a${rr},${rr} 0 0 1 ${rr},${rr}v${h - rr}h${-w}Z`;
    }

    const clamp = (value, lo, hi) => Math.min(Math.max(value, lo), hi);

    /** One legend entry; long labels truncate with an ellipsis (full text on
     *  hover) so the legend row never grows and pushes the chart down. A
     *  `trailing` figure (share %) sits in its own non-truncating span, so an
     *  ellipsis never eats the number. */
    function LegendItem({ color, label, dashed, dot, hollow, trailing }) {
      const marker = dot
        ? {
          width: 10, height: 10, borderRadius: 5,
          background: hollow ? 'transparent' : color,
          border: hollow ? `1.5px solid ${color}` : 'none',
        }
        : {
          width: 12, height: dashed ? 0 : 10, borderRadius: 2, background: color,
          borderTop: dashed ? `2px dashed ${color}` : 'none',
        };
      return h('span', { className: 'duc-legend-item', title: label },
        h('i', { className: 'duc-swatch', style: marker }),
        h('span', { className: 'duc-legend-label' }, label),
        trailing ? h('span', { className: 'duc-legend-trail' }, trailing) : null);
    }

    /** Display label for a trendSeries key ("provider" or "provider/model");
     *  the server spells a missing side as an empty segment. */
    function seriesKeyLabel(key, t) {
      if (key === 'other') return t('trend.other');
      if (!key.includes('/')) return hasName(key) ? key : t('model.unknownProvider');
      const [provider, model] = key.split('/', 2);
      if (!hasName(provider) && !hasName(model)) return t('model.unknown');
      return `${hasName(provider) ? provider : t('model.unknownProvider')} / ${hasName(model) ? model : t('model.unknown')}`;
    }

    /**
     * Axis label of one trend bucket: its first day. Month buckets also show
     * the year where it changes (first bucket of each year), and only when
     * the window spans several years, so a multi-year axis stays readable.
     */
    function bucketAxisLabel(point, index, points, granularity, fmt) {
      const bounds = bucketBounds(point);
      if (granularity !== 'month' || bounds === null) return fmt.date(bounds?.from ?? Date.NaN);
      const year = new Date(bounds.from).getFullYear();
      const last = bucketBounds(points[points.length - 1]);
      const prev = index > 0 ? bucketBounds(points[index - 1]) : null;
      // Year on the first bucket only when the window spans several years,
      // then again at every year change.
      const showYear = index > 0
        ? (prev === null || new Date(prev.from).getFullYear() !== year)
        : (last === null || new Date(last.from).getFullYear() !== year);
      return showYear ? fmt.monthYear(bounds.from) : fmt.month(bounds.from);
    }

    /** Tooltip title: the day, or the bucket's inclusive range (`9月23日 – 10月5日`). */
    function bucketTitle(point, granularity, fmt) {
      const bounds = bucketBounds(point);
      if (bounds === null) return '–';
      const start = fmt.date(bounds.from);
      return granularity === 'day' ? start : `${start} – ${fmt.date(bounds.to)}`;
    }

    /**
     * Stacked buckets in pixel coordinates — days for a rolling window, days
     * / weeks / months for the whole ledger (`granularity` comes with the
     * response). `by === 'all'` stacks the four token categories per bucket;
     * provider/model views stack the per-key series (top keys + other).
     * Linear or log Y axis — the log axis shows per-bucket TOTALS, because
     * stacking is meaningless on a log scale. Hovering shows an HTML tooltip
     * positioned by the same pixel math as the bars; clicking (same
     * nearest-bucket math) drills into that bucket's requests via `onPick`,
     * which receives the bucket point with its inclusive `from`/`to`.
     */
    function TrendChart({ points, series, by, granularity, t, fmt, onPick }) {
      // The size rides on the RESPONSE, never on the selected range: between
      // a range click and the reload the previous buckets stay mounted
      // (stale-while-revalidate) and must keep their own title.
      const size = granularity ?? 'day';
      const title = t(`card.trend.${size}`);
      const [ref, W] = useMeasure(720);
      const [scale, setScale] = useState('linear');
      const [hover, setHover] = useState(null);
      const H = 280;
      const PAD_T = 14;
      const PAD_B = 28;
      const PAD_R = 12;
      const days = by === 'all' ? points : (series[0]?.points ?? []);
      const n = Math.max(days.length, 1);
      const dayKey = (d) => d.day ?? d;
      const pointByDay = new Map((by === 'all' ? points : []).map((p) => [p.day, p]));
      const legendItems = by === 'all'
        ? SERIES.map((s) => ({ key: s.key, label: t(s.label), color: s.color }))
        : series.map((s, i) => ({
          key: s.key, label: seriesKeyLabel(s.key, t),
          color: C.palette[i % C.palette.length],
          points: new Map(s.points.map((p) => [p.day, p])),
        }));
      const segmentValue = (day, item) => (by === 'all'
        ? Math.max(pointByDay.get(day)?.[item.key] ?? 0, 0)
        : (item.points.get(day)?.totalTokens ?? 0));
      const dayTotal = (day) => legendItems.reduce((sum, item) => sum + segmentValue(day, item), 0);
      const totals = days.map((d) => dayTotal(dayKey(d)));
      const maxTotal = Math.max(...totals, 0);
      const positive = totals.filter((v) => v > 0);
      const logScale = scale === 'log' && positive.length > 0;
      const yMax = niceCeil(maxTotal);
      const yMin = logScale ? Math.max(1, Math.pow(10, Math.floor(Math.log10(Math.min(...positive))))) : 0;
      const ticks = logScale ? logTicks(yMin, yMax) : linearTicks(yMin, yMax);
      // The left padding follows the longest tick label so 11px text is never clipped.
      const PAD_L = axisPad(ticks.map((v) => fmt.compact(v)));
      const plotW = W - PAD_L - PAD_R;
      const plotH = H - PAD_T - PAD_B;
      const lo = Math.log10(yMin || 1);
      const hi = Math.log10(yMax);
      const y = logScale
        ? (v) => PAD_T + plotH - ((Math.log10(Math.max(v, yMin)) - lo) / (hi - lo || 1)) * plotH
        : (v) => PAD_T + plotH - (v / yMax) * plotH;
      const step = plotW / n;
      const barW = Math.max(1, step * 0.7);
      const xAt = (i) => PAD_L + i * step + step / 2;
      // X labels: every k-th day so adjacent ticks stay ≥ 72px apart at the
      // measured width (a 'start'-anchored first label is ~45px wide, so 64
      // would still graze its neighbour). The LAST day always wins: when it
      // sits too close to the previous tick, that tick is dropped instead.
      const MIN_LABEL_GAP = 72;
      const labelEvery = Math.max(1, Math.ceil(MIN_LABEL_GAP / (step || 1)));
      const labelIdx = [];
      if (days.length > 0) {
        for (let i = 0; i < n; i += 1) {
          if (i % labelEvery === 0) labelIdx.push(i);
        }
        if (labelIdx[labelIdx.length - 1] !== n - 1) {
          if (labelIdx.length > 0 && (n - 1 - labelIdx[labelIdx.length - 1]) * step < MIN_LABEL_GAP) labelIdx.pop();
          labelIdx.push(n - 1);
        }
      }
      const bars = days.map((dayPoint, index) => {
        const day = dayKey(dayPoint);
        const total = dayTotal(day);
        const x = xAt(index) - barW / 2;
        if (total <= 0) return null;
        if (logScale) {
          const yTop = y(total);
          return h('path', {
            key: day, d: roundedTopPath(x, yTop, barW, y(yMin) - yTop, BAR_RADIUS),
            style: { fill: SERIES_COLORS.inputTokens },
          });
        }
        // Stack bottom-up; only the topmost non-empty segment gets rounded corners.
        const segs = [];
        let stacked = 0;
        for (const item of legendItems) {
          const value = segmentValue(day, item);
          if (value <= 0) continue;
          const y0 = y(stacked);
          stacked += value;
          segs.push({ item, value, y0, y1: y(stacked) });
        }
        if (segs.length === 0) return null;
        const top = segs[segs.length - 1];
        return h('g', { key: day },
          segs.slice(0, -1).map((s) => h('rect', {
            key: s.item.key, x, width: barW, y: s.y1, height: Math.max(s.y0 - s.y1, 0.5),
            style: { fill: s.item.color },
          })),
          h('path', {
            d: roundedTopPath(x, top.y1, barW, top.y0 - top.y1, BAR_RADIUS),
            style: { fill: top.item.color },
          }),
        );
      });
      const hoverDay = hover !== null && hover < days.length ? dayKey(days[hover]) : null;
      // `e.currentTarget` is the plot-area rect (x = PAD_L): its bounding
      // rect already excludes the axis gutter, so clientX − rect.left is the
      // pointer's offset inside the plot (no second PAD_L subtraction).
      const nearestDay = (e) => {
        const rect = typeof e.currentTarget.getBoundingClientRect === 'function'
          ? e.currentTarget.getBoundingClientRect() : null;
        if (rect === null) return null;
        return clamp(Math.floor((e.clientX - rect.left) / step), 0, n - 1);
      };
      const tipX = hover !== null ? clamp(xAt(hover), 90, W - 90) : 0;
      const tipY = hoverDay !== null ? Math.max(y(dayTotal(hoverDay)) - 10, 24) : 0;
      return h('div', { className: 'duc-chartwrap', ref },
        h('div', { className: 'duc-legend' },
          h('div', { className: 'duc-legend-items' },
            legendItems.map((item) => h(LegendItem, { key: item.key, color: item.color, label: item.label })),
          ),
          h('div', { className: 'duc-seg duc-seg-sm', role: 'group', 'aria-label': t('chart.scale') },
            [['linear', 'chart.scaleLinear'], ['log', 'chart.scaleLog']].map(([key, label]) => h('button', {
              key, type: 'button', 'aria-pressed': scale === key, onClick: () => setScale(key),
            }, t(label)))),
        ),
        logScale ? h('div', { className: 'duc-small duc-muted', style: { marginTop: 4 } }, t(`chart.logNote.${size}`)) : null,
        h('svg', {
          className: 'duc-trend', width: W, height: H, viewBox: `0 0 ${W} ${H}`,
          role: 'img', 'aria-label': title,
        },
          ticks.map((value) => h('g', { key: `tick${value}` },
            h('line', {
              x1: PAD_L, x2: W - PAD_R, y1: y(value), y2: y(value), strokeWidth: 1,
              'stroke-dasharray': '2 4', style: { stroke: C.borderL1 },
            }),
            h('text', {
              x: PAD_L - 8, y: y(value), dy: '0.35em', 'text-anchor': 'end', 'font-size': AXIS_FONT,
              style: { fill: C.labelTertiary },
            }, fmt.compact(value)),
          )),
          // Baseline (axis floor): the one solid hairline.
          h('line', { x1: PAD_L, x2: W - PAD_R, y1: y(yMin), y2: y(yMin), strokeWidth: 1, style: { stroke: C.borderL2 } }),
          bars,
          hoverDay !== null
            ? h('line', {
              x1: xAt(hover), x2: xAt(hover), y1: PAD_T, y2: y(yMin), strokeWidth: 1,
              'stroke-dasharray': '3 3', style: { stroke: C.labelTertiary, opacity: 0.6 },
            })
            : null,
          labelIdx.map((index) => h('text', {
            key: `x${index}`,
            x: clamp(xAt(index), PAD_L, W - PAD_R), y: H - 8,
            'text-anchor': index === 0 ? 'start' : index === n - 1 ? 'end' : 'middle',
            'font-size': AXIS_FONT,
            style: { fill: C.labelTertiary },
          }, bucketAxisLabel(days[index], index, days, size, fmt))),
          // Single transparent event layer over the plot for hover + click.
          h('rect', {
            x: PAD_L, y: PAD_T, width: plotW, height: plotH,
            style: { fill: 'transparent', cursor: onPick === undefined ? 'crosshair' : 'pointer' },
            onMouseMove: (e) => setHover(nearestDay(e)),
            onMouseLeave: () => setHover(null),
            onClick: onPick === undefined ? undefined : (e) => {
              const index = nearestDay(e);
              if (index !== null) onPick(days[index]);
            },
          }),
        ),
        hoverDay !== null
          ? h('div', { className: 'duc-charttip', style: { left: tipX, top: tipY } },
            h('div', { className: 'duc-charttip-title' }, bucketTitle(days[hover], size, fmt)),
            legendItems.slice().reverse().map((item) => h('div', { key: item.key, className: 'duc-charttip-row' },
              h('i', { className: 'duc-swatch', style: { background: item.color } }),
              item.label,
              h('b', null, fmt.int(segmentValue(hoverDay, item))),
            )),
            h('div', { className: 'duc-charttip-row' }, t('table.total'), h('b', null, fmt.int(dayTotal(hoverDay)))),
          )
          : null,
      );
    }

    /**
     * 26-week contribution grid (GitHub / Screen Time style) in local
     * calendar days, Monday-first, as ONE grid whose columns are
     * `auto repeat(N, minmax(0, 1fr))` (N = week columns) with square cells
     * (`aspect-ratio: 1`): the grid always fits the card width exactly, so a
     * month label at the last column can never be clipped and no horizontal
     * scrollbar appears. Weekday ticks (一/三/五) sit in the first column,
     * month ticks in the first row at the week column where the month starts
     * (the first column always carries its month; the last tick is
     * end-anchored so it grows leftward into the card, not past it). Cells
     * click through to that day's requests via `onPickDay`.
     */
    function Heatmap({ points, t, fmt, onPickDay }) {
      // points: 182 chronological TrendPoint-like {day, totalTokens, requests, errorCount}
      const byDay = new Map(points.map((p) => [p.day, p]));
      const maxTokens = Math.max(...points.map((p) => p.totalTokens), 1);
      const cells = [];
      const months = [];
      let cols = 0;
      if (points.length > 0) {
        const firstDate = new Date(points[0].day + 'T00:00:00');
        // Align to the Monday of the first week (local time).
        const start = new Date(firstDate);
        start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
        const lastDate = new Date(points[points.length - 1].day + 'T00:00:00');
        let lastLabelCol = -10;
        for (let col = 0; ; col += 1) {
          // The days of one week column (may run past the data: trailing cells are empty).
          const week = [];
          for (let row = 0; row < 7; row += 1) {
            const cursor = new Date(start);
            cursor.setDate(start.getDate() + col * 7 + row);
            if (cursor > lastDate && week.length === 0) break;
            week.push(cursor);
          }
          if (week.length === 0) break;
          cols = col + 1;
          // Month tick: the column containing the 1st, or the first column
          // (its own month); never closer than two columns to the previous tick.
          const first = week.find((d) => d.getDate() === 1);
          if (col === 0 || (first !== undefined && col - lastLabelCol >= 2)) {
            months.push({ col, ts: (first ?? week[0]).getTime() });
            lastLabelCol = col;
          }
          week.forEach((cursor, row) => {
            const day = dayKeyOf(cursor);
            const point = byDay.get(day);
            const tokens = point?.totalTokens ?? 0;
            const ratio = tokens / maxTokens;
            const level = tokens <= 0 ? 0 : ratio > 0.5 ? 4 : ratio > 0.2 ? 3 : ratio > 0.04 ? 2 : 1;
            const label = `${day} · ${fmt.int(tokens)} ${t('chart.tokensUnit')}${point ? ` · ${fmt.int(point.requests)} ${t('chart.requestsUnit')}` : ''}`;
            cells.push(h('div', {
              key: day, className: 'duc-cell duc-cellbtn', 'data-level': String(level),
              style: { gridColumn: String(col + 2), gridRow: String(row + 2) },
              role: 'button', tabIndex: -1, 'aria-label': label, title: `${label}${onPickDay === undefined ? '' : `\n${t('drill.dayHint')}`}`,
              onClick: onPickDay === undefined ? undefined : () => onPickDay(day),
            }));
          });
        }
      }
      const weekdayTicks = [t('heat.mon'), '', t('heat.wed'), '', t('heat.fri'), '', ''];
      return h('div', null,
        h('div', {
          className: 'duc-heatgrid', role: 'group', 'aria-label': t('card.heat'),
          style: { gridTemplateColumns: `auto repeat(${Math.max(cols, 1)}, minmax(0, 1fr))` },
        },
          months.map((m) => h('span', {
            key: `m${m.col}`, className: 'duc-heatmonth', 'aria-hidden': 'true',
            style: { gridColumn: String(m.col + 2), gridRow: '1', justifySelf: m.col === cols - 1 ? 'end' : 'start' },
          }, fmt.month(m.ts))),
          weekdayTicks.map((label, row) => h('span', {
            key: `d${row}`, className: 'duc-heatday', 'aria-hidden': 'true',
            style: { gridColumn: '1', gridRow: String(row + 2) },
          }, label)),
          cells,
        ),
        h('div', { className: 'duc-heatlegend' },
          t('heat.less'),
          [0, 1, 2, 3, 4].map((level) => h('i', {
            key: level, className: 'duc-cell', 'data-level': String(level), style: { display: 'inline-block', width: 11, height: 11, marginRight: 2 },
          })),
          t('heat.more'),
        ),
      );
    }

    // ------------------------------------------------------------------ tabs

    /**
     * One KPI: label above value (Screen Time header style). With `onClick`
     * it is a real button that drills into the requests page (chevron on the
     * value); `unit` trails the value in small type; `cell` is the compact
     * form used inside the dense KPI cards.
     */
    function Kpi({ label, value, valueTitle, unit, lead, cell, tone, hint, onClick }) {
      const className = ['duc-kpi', lead ? 'duc-kpi-lead' : '', cell ? 'duc-kpi-cell' : '', onClick ? 'duc-kpi-btn' : '']
        .filter(Boolean).join(' ');
      const content = [
        h('span', { className: 'duc-kpi-label' }, label),
        h('span', { className: tone === 'error' ? 'duc-kpi-value duc-error' : 'duc-kpi-value', title: valueTitle },
          value,
          unit ? h('span', { className: 'duc-kpi-unit' }, unit) : null),
      ];
      return onClick === undefined
        ? h('div', { className, title: hint }, content)
        : h('button', { type: 'button', className, title: hint, onClick }, content);
    }

    /** Dense card: headline figure over a grid of small KPIs (Activity
     *  Monitor); `duc-s2` = one of three per row in the Bento. */
    function KpiCard({ title, scope, value, valueTitle, tone, cells, footer }) {
      return h('div', { className: 'duc-card duc-kpi-card duc-s2' },
        h('div', { className: 'duc-card-title' },
          h('span', null, title),
          scope ? h('span', { className: 'duc-scope' }, scope) : null,
        ),
        h('div', { className: tone === 'error' ? 'duc-stat-value duc-error' : 'duc-stat-value', title: valueTitle }, value),
        cells.length > 0 ? h('div', { className: 'duc-kpi-grid' }, cells) : null,
        footer !== undefined && footer !== null ? footer : null,
      );
    }

    /**
     * Overview as a Bento (Screen Time): the trend card carries the range
     * KPI strip, three dense KPI cards (today / all time / cost), then the
     * heatmap and the model table at 1:2. Every figure that names a set of
     * requests drills into the requests page with the matching filters:
     * a chart day or heatmap cell → that local day (`from`/`to`), a model
     * row → its provider/model, failures → `status=failed` (the ledger's
     * non-empty error_code fact, any kind).
     */
    function OverviewTab({ t, fmt, range, data, trendBy, setTrendBy, onDrill, onOpenTab }) {
      const { totals, today, byModel, trendPoints, heatPoints, costs, rangeCosts, trendSeries, granularity, activeDays } = data;
      const allTime = t('stat.scope.all');
      const allRange = isAllRange(range);
      const rangeLabel = rangeLabelOf(range, t);
      // Bucket size and titles ride on the trend RESPONSE (never on the
      // selected range): between a range click and the reload the previous
      // buckets are still mounted and keep their own wording.
      const size = granularity ?? 'day';
      const trendTitle = t(`card.trend.${size}`);
      // Every range fact describes exactly what the chart plots: every bucket
      // of EVERY series — top keys plus the merged "other", which carries the
      // long tail and the unnamed models — so the strip is dimension-
      // independent (summing the top series alone once reported the top
      // model's tokens as the range total) and follows the range's buckets.
      const seriesList = trendSeries !== null ? trendSeries : [{ points: trendPoints }];
      const sumBuckets = (field) => seriesList.reduce(
        (sum, s) => sum + s.points.reduce((acc, p) => acc + (p[field] ?? 0), 0), 0);
      const rangeTokens = sumBuckets('totalTokens');
      const rangeRequests = sumBuckets('requests');
      const rangeErrors = sumBuckets('errorCount');
      // Active days come from the SERVER: the window's local days with
      // tokens, exact at every bucket size (a weekly chart has ~78 buckets,
      // not 78 active days). Without the field, fall back to counting the
      // buckets that carry tokens — exact for daily buckets.
      const tokensByBucket = new Map();
      for (const s of seriesList) {
        for (const p of s.points) tokensByBucket.set(p.day, (tokensByBucket.get(p.day) ?? 0) + (p.totalTokens ?? 0));
      }
      const activeDaysN = typeof activeDays === 'number'
        ? activeDays
        : [...tokensByBucket.values()].filter((v) => v > 0).length;
      const perActiveDay = activeDaysN > 0 ? rangeTokens / activeDaysN : null;
      // Window = the first bucket's start … the last bucket's end (every
      // series shares the buckets); a drill-down sends those exact bounds.
      const firstSeries = seriesList[0]?.points ?? [];
      const rangeWindow = bucketBounds(firstSeries[0]);
      const rangeEnd = bucketBounds(firstSeries[firstSeries.length - 1]);
      const allErrors = byModel.reduce((acc, r) => acc + r.errorCount, 0);
      const todayPoint = heatPoints.length > 0 ? heatPoints[heatPoints.length - 1] : null;
      const todayErrors = todayPoint !== null && todayPoint.day === dayKeyOf(new Date()) ? todayPoint.errorCount : null;
      const avgFirst = (s) => (s.firstTokenMsCount > 0 ? s.firstTokenMsTotal / s.firstTokenMsCount : null);
      const moneyText = (list) => list.map((c) => fmt.money(c.totalMicro, c.currency)).join(' · ');
      // Cost card: the headline follows the selected window — the SAME `from`
      // the costs page sends, so both pages agree on "30 天". The all-time
      // total (summary.costs) stays visible as the sub-line instead of
      // quietly being the headline. `rangeCosts` is the windowed /costs
      // response: null/`configured:false` when no price list exists.
      const allTimeText = costs !== null && costs !== undefined && costs.length > 0 ? moneyText(costs) : null;
      const windowed = rangeCosts !== null && rangeCosts !== undefined && rangeCosts.configured === true
        ? (rangeCosts.byCurrency ?? [])
        : null;
      const coverage = rangeCosts?.coverage;
      // Coverage is TOKEN-based on every surface (zero-token failed retries
      // of an unnamed model must not drag the ratio down); the request share
      // rides along in the hover.
      const coveragePct = coverage !== undefined && coverage !== null
        && typeof coverage.totalTokens === 'number' && coverage.totalTokens > 0
        ? coverage.pricedTokens / coverage.totalTokens : null;
      const coverageHint = coverage === undefined || coverage === null ? undefined : [
        `${t('costs.coverageBar')} · ${typeof coverage.totalTokens === 'number'
          ? `${fmt.tokens(coverage.pricedTokens)} / ${fmt.tokens(coverage.totalTokens)} ${t('chart.tokensUnit')}` : '–'}`,
        interpolate(t('costs.coverageRequests'), {
          priced: fmt.int(coverage.pricedRequests), total: fmt.int(coverage.totalRequests),
          pct: coverage.totalRequests > 0 ? `${Math.round((coverage.pricedRequests / coverage.totalRequests) * 100)}%` : '–',
        }),
      ].join('\n');
      const drill = (filters) => onDrill(filters);
      // Heatmap cells are local days; chart bars are buckets (day / week /
      // month) whose inclusive bounds the server sends along.
      const pickDay = (day) => {
        const bounds = dayRange(day);
        if (bounds !== null) drill(bounds);
      };
      const pickBucket = (point) => {
        const bounds = bucketBounds(point);
        if (bounds !== null) drill(bounds);
      };
      // Failures = the ledger's error_code fact (any kind), the same
      // definition the overview counts; the server splits it as status=failed.
      const failures = (extra) => drill({ status: 'failed', ...extra });
      const modelTotal = byModel.reduce((acc, r) => acc + (r.totalTokens ?? 0), 0);
      // A row without any named side (the "?/?" bucket) cannot be filtered
      // server-side (NULL never equals), so it stays unclickable.
      const rowFilter = (row) => {
        const next = {};
        if (hasName(row.provider)) next.provider = row.provider;
        if (hasName(row.model)) next.model = row.model;
        return Object.keys(next).length > 0 ? next : null;
      };
      // The model table is the Bento row's tall card: show the top 8 and let
      // the rest expand on demand, so the heatmap beside it is not dragged
      // to the height of a 15-row table (the heat card also keeps its own
      // height through `align-self: start`).
      const MODEL_PREVIEW = 8;
      const [showAllModels, setShowAllModels] = useState(false);
      const visibleModels = showAllModels ? byModel : byModel.slice(0, MODEL_PREVIEW);
      return h('div', { className: 'duc-bento-wrap' },
        h('div', { className: 'duc-bento' },
          h('div', { className: 'duc-section' },
            h('div', { className: 'duc-section-head' },
              h('h3', { className: 'duc-section-title' },
                trendTitle,
                h('span', { className: 'duc-scope', style: { marginLeft: 8 } }, rangeLabel),
                h('span', { className: 'duc-small duc-muted', style: { marginLeft: 10, fontWeight: 400 } }, t(`chart.drillHint.${size}`))),
              h('div', { className: 'duc-seg', role: 'group', 'aria-label': trendTitle },
                ['all', 'provider', 'model'].map((dim) => h('button', {
                  key: dim, type: 'button', 'aria-pressed': trendBy === dim,
                  onClick: () => setTrendBy(dim),
                }, t(`trend.${dim}`)))),
            ),
            h('div', { className: 'duc-kpis' },
              h(Kpi, {
                lead: true, label: t('card.rangeTotal'), value: fmt.tokens(rangeTokens),
                valueTitle: fmt.int(rangeTokens), unit: t('chart.tokensUnit'),
              }),
              h(Kpi, {
                label: t('stat.activeDays'), value: fmt.tokens(perActiveDay),
                valueTitle: activeDaysN > 0 ? fmt.int(Math.round(perActiveDay)) : undefined,
                hint: t('stat.activeDays.hint', { n: activeDaysN }),
              }),
              h(Kpi, {
                label: t('stat.rangeRequests'), value: fmt.int(rangeRequests), hint: t('drill.rangeHint'),
                onClick: () => drill(rangeWindow === null ? {} : { from: rangeWindow.from, to: rangeEnd.to }),
              }),
              h(Kpi, {
                label: t('stat.rangeErrors'), value: fmt.int(rangeErrors), tone: rangeErrors > 0 ? 'error' : undefined,
                hint: t('drill.failuresHint'),
                onClick: () => failures(rangeWindow === null ? {} : { from: rangeWindow.from, to: rangeEnd.to }),
              }),
            ),
            h(TrendChart, {
              points: trendPoints, series: trendSeries ?? [], by: trendBy, granularity, t, fmt, onPick: pickBucket,
            }),
          ),
          h(KpiCard, {
            title: t('stat.todayRequests'), scope: t('stat.today'), value: fmt.int(today.requests),
            cells: [
              h(Kpi, { key: 'tokens', cell: true, label: t('stat.todayTokens'), value: fmt.tokens(today.totalTokens), valueTitle: fmt.int(today.totalTokens) }),
              h(Kpi, { key: 'hit', cell: true, label: t('stat.cacheHit'), value: fmt.pct(today.cacheHitRate) }),
              h(Kpi, { key: 'ft', cell: true, label: t('stat.firstToken'), value: fmt.ms(avgFirst(today)) }),
              h(Kpi, {
                key: 'err', cell: true, label: t('stat.errors'), value: fmt.int(todayErrors), tone: todayErrors > 0 ? 'error' : undefined,
                hint: t('drill.failuresHint'),
                // "Today" errors are read off the heat series' last day; when
                // that is not today there is nothing to drill into.
                onClick: todayPoint === null || todayErrors === null ? undefined : () => failures(dayRange(todayPoint.day)),
              }),
            ],
          }),
          h(KpiCard, {
            title: t('stat.tokens'), scope: allTime, value: fmt.tokens(totals.totalTokens), valueTitle: fmt.int(totals.totalTokens),
            cells: [
              h(Kpi, { key: 'req', cell: true, label: t('stat.requests'), value: fmt.int(totals.requests), hint: t('drill.requestsHint'), onClick: () => drill({}) }),
              h(Kpi, { key: 'hit', cell: true, label: t('stat.cacheHit'), value: fmt.pct(totals.cacheHitRate) }),
              h(Kpi, { key: 'ft', cell: true, label: t('stat.firstToken'), value: fmt.ms(avgFirst(totals)) }),
              h(Kpi, {
                key: 'err', cell: true, label: t('stat.errors'), value: fmt.int(allErrors), tone: allErrors > 0 ? 'error' : undefined,
                hint: t('drill.failuresHint'), onClick: () => failures({}),
              }),
            ],
          }),
          h(KpiCard, {
            title: `≈ ${t('stat.estCost')}`, scope: rangeLabel,
            value: windowed === null ? '–' : (windowed.length > 0 ? moneyText(windowed) : '–'),
            valueTitle: windowed === null || windowed.length === 0 ? undefined : fmt.money.exact(windowed[0].totalMicro / 1e6, windowed[0].currency),
            cells: windowed === null ? [] : [
              h(Kpi, {
                key: 'cov', cell: true, label: t('costs.coverage'), value: fmt.pct(coveragePct),
                hint: coverageHint,
              }),
            ],
            // "全部" already IS the all-time figure: the sub-line would repeat
            // the headline, so the footer is omitted (the card keeps its
            // title "≈ 费用估算" and the "全部时间" badge).
            footer: windowed === null
              ? h('div', { className: 'duc-kpi-foot' },
                h('span', null, t('costs.unconfigured')),
                onOpenTab === undefined ? null : h('button', { type: 'button', className: 'duc-iconbtn', onClick: () => onOpenTab('costs') }, t('costs.open')),
              )
              : (allRange
                ? null
                : (allTimeText !== null
                  ? h('div', { className: 'duc-kpi-foot' }, `${t('costs.estimate')} · ${allTime} ${allTimeText}`)
                  : h('div', { className: 'duc-kpi-foot' }, t('costs.estimate')))),
          }),
          h('div', { className: 'duc-section duc-heat-card' },
            h('h3', { className: 'duc-section-title' }, t('card.heat')),
            h(Heatmap, { points: heatPoints, t, fmt, onPickDay: pickDay }),
          ),
          h('div', { className: 'duc-section duc-s4' },
            h('div', { className: 'duc-section-head' },
              h('h3', { className: 'duc-section-title' }, t('card.models')),
              byModel.length > MODEL_PREVIEW
                ? h('button', {
                  type: 'button', className: 'duc-iconbtn', 'aria-pressed': showAllModels ? 'true' : 'false',
                  onClick: () => setShowAllModels((v) => !v),
                }, showAllModels ? t('models.showLess') : t('models.showAll', { n: byModel.length }))
                : null),
            h('div', { className: 'duc-tablewrap' },
              h('table', { className: 'duc-table' },
                h('thead', null, h('tr', null,
                  h('th', null, t('table.model')),
                  h('th', { className: 'num' }, t('table.requests')),
                  h('th', { className: 'num' }, t('table.input')),
                  h('th', { className: 'num' }, t('table.output')),
                  h('th', { className: 'num' }, t('table.cacheRead')),
                  h('th', { className: 'num' }, t('table.total')),
                  h('th', { className: 'num' }, t('table.cacheHit')),
                  h('th', { className: 'num' }, t('table.avgFirstToken')),
                  h('th', { className: 'num' }, t('table.errors')),
                )),
                h('tbody', null, visibleModels.map((row) => {
                  const filter = rowFilter(row);
                  const share = modelTotal > 0 ? (row.totalTokens ?? 0) / modelTotal : 0;
                  const shareText = `${t('table.share')} ${fmt.pct(share)}`;
                  return h('tr', {
                    key: row.key,
                    className: filter === null ? undefined : 'clickable',
                    title: `${modelText(row.provider, row.model, t)}\n${shareText}${filter === null ? '' : `\n${t('drill.rowHint')}`}`,
                    onClick: filter === null ? undefined : () => drill(filter),
                  },
                    h('td', null,
                      h(ModelLabel, { provider: row.provider, model: row.model, t }),
                      h('span', { className: 'duc-share', 'aria-hidden': 'true' }, h('i', { style: { width: `${(share * 100).toFixed(1)}%` } }))),
                    h('td', { className: 'num' }, fmt.int(row.requests)),
                    h(TokenCell, { value: row.inputTokens, fmt }),
                    h(TokenCell, { value: row.outputTokens, fmt }),
                    h(TokenCell, { value: row.cacheReadTokens, fmt }),
                    h(TokenCell, { value: row.totalTokens, fmt }),
                    h('td', { className: 'num' }, fmt.pct(row.cacheHitRate)),
                    h('td', { className: 'num' }, fmt.ms(row.avgFirstTokenMs)),
                    h('td', { className: 'num' }, row.errorCount > 0 ? h('span', { className: 'duc-error' }, fmt.int(row.errorCount)) : h('span', { className: 'duc-muted' }, '–')),
                  );
                })),
              ),
            ),
          ),
        ),
      );
    }

    const KIND_OPTIONS = ['chat', 'compaction', 'attempt', 'other'];

    function kindLabel(kind, t) {
      const key = `kind.${kind}`;
      const localized = t(key);
      return localized === key ? kind : localized;
    }

    // A record may carry no provider and/or no model (the host did not
    // report it). The server's display key spells that "?", which must never
    // reach the screen as a bare glyph: the missing side is named and dimmed.
    const hasName = (value) => typeof value === 'string' && value.length > 0;

    /** Plain-text "provider / model" for titles and tooltips. */
    function modelText(provider, model, t) {
      if (!hasName(provider) && !hasName(model)) return t('model.unknown');
      return `${hasName(provider) ? provider : t('model.unknownProvider')} / ${hasName(model) ? model : t('model.unknown')}`;
    }

    /** Same label for table cells and key/value views, with the unknown half dimmed. */
    function ModelLabel({ provider, model, t }) {
      if (!hasName(provider) && !hasName(model)) {
        return h('span', { className: 'duc-muted' }, t('model.unknown'));
      }
      return h('span', null,
        hasName(provider) ? provider : h('span', { className: 'duc-muted' }, t('model.unknownProvider')),
        ' / ',
        hasName(model) ? model : h('span', { className: 'duc-muted' }, t('model.unknown')));
    }

    /**
     * Searchable session picker. Loads the light `/sessions` list ONLY when
     * opened — the requests page's poll never pays for the context overview
     * (P1) — groups subagents under their parent with badges and indents,
     * and filters by title / id / path as you type; a match keeps its
     * parent and children visible (P2).
     */
    /** Native-select feel: any pointer-down outside the open panel's root
     *  closes it. No-ops without a real DOM (render drive fakes document). */
    function useDismissOnOutside(open, rootRef, onClose) {
      useEffect(() => {
        if (!open || typeof document === 'undefined') return undefined;
        const onDown = (e) => {
          const root = rootRef.current;
          if (root === null || root === undefined) return;
          if (typeof root.contains === 'function' && root.contains(e.target)) return;
          onClose();
        };
        document.addEventListener('mousedown', onDown);
        return () => document.removeEventListener('mousedown', onDown);
      });
    }

    function SessionPicker({ t, fmt, value, label, onPick, open: openProp, onToggle }) {
      const [openState, setOpenState] = useState(false);
      const open = openProp ?? openState;
      // Controlled (exclusive) or internal toggle — same chrome either way.
      const togglePanel = () => (onToggle !== undefined ? onToggle() : setOpenState((v) => !v));
      const closePanel = () => (onToggle !== undefined ? onToggle() : setOpenState(false));
      const rootRef = useRef(null);
      useDismissOnOutside(open, rootRef, closePanel);
      const [search, setSearch] = useState('');
      const [state, setState] = useState({ loading: false, error: null, items: null });
      useEffect(() => {
        if (!open) return;
        let alive = true;
        setState((prev) => ({ ...prev, loading: prev.items === null, error: null }));
        api('/sessions', { limit: 200, offset: 0 })
          .then((payload) => {
            if (!alive) return;
            setState({ loading: false, error: null, items: payload?.items ?? [] });
          })
          .catch((error) => {
            if (!alive) return;
            setState((prev) => ({
              loading: false, error: String(error?.message ?? error), items: prev.items,
            }));
          });
        return () => { alive = false; };
      }, [open]);
      const items = state.items ?? [];
      const q = search.trim().toLowerCase();
      const matches = (s) => q.length === 0
        || sessionName(s).toLowerCase().includes(q)
        || s.sessionId.toLowerCase().includes(q)
        || (s.cwd ?? '').toLowerCase().includes(q);
      const byParent = new Map();
      for (const s of items) {
        if (s.parentSessionId === null || s.parentSessionId === undefined) continue;
        const list = byParent.get(s.parentSessionId) ?? [];
        list.push(s);
        byParent.set(s.parentSessionId, list);
      }
      const visible = new Set();
      for (const s of items) {
        if (!matches(s)) continue;
        visible.add(s.sessionId);
        if (s.parentSessionId !== null && s.parentSessionId !== undefined) visible.add(s.parentSessionId);
        for (const kid of byParent.get(s.sessionId) ?? []) visible.add(kid.sessionId);
      }
      const known = new Set(items.map((s) => s.sessionId));
      const roots = items
        .filter((s) => visible.has(s.sessionId)
          && (s.parentSessionId === null || s.parentSessionId === undefined || !known.has(s.parentSessionId)))
        .sort((a, b) => (b.lastTimestamp ?? 0) - (a.lastTimestamp ?? 0));
      const row = (s, depth) => h('button', {
        type: 'button', className: 'duc-pickerrow', 'aria-pressed': String(s.sessionId === value),
        onClick: () => { onPick(s.sessionId, sessionName(s)); closePanel(); },
      },
        h('span', { style: { paddingLeft: depth * 16, display: 'inline-flex', alignItems: 'center', gap: 6, minWidth: 0 } },
          h('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } },
            sessionName(s)),
          s.origin === 'subagent' ? h('span', { className: 'duc-badge' }, t('origin.subagent')) : null,
        ),
        h('span', { className: 'duc-small duc-muted', style: { marginLeft: 'auto', flex: 'none' } },
          `${fmt.int(s.requests)} ${t('chart.requestsUnit')}`),
      );
      return h('div', { className: 'duc-picker duc-picker-session', ref: rootRef },
        h('button', {
          type: 'button', className: 'duc-pickerbtn', title: value || undefined,
          onClick: () => togglePanel(),
        },
          h('span', null, value ? (label ?? `${value.slice(0, 16)}…`) : t('filter.allSessions')),
          h('span', { className: 'duc-muted', 'aria-hidden': 'true' }, open ? '▴' : '▾'),
        ),
        open
          ? h('div', { className: 'duc-pickerpanel' },
              h('div', { className: 'duc-pickersearch' },
                h('input', {
                  className: 'duc-input', placeholder: t('filter.searchSession'),
                  value: search,
                  onChange: (e) => setSearch(e.target.value),
                })),
              h('div', { className: 'duc-pickerlist' },
                h('button', {
                  type: 'button', className: 'duc-pickerrow', 'aria-pressed': String(value === ''),
                  onClick: () => { onPick('', null); closePanel(); },
                }, h('span', null, t('filter.allSessions'))),
                state.items === null && state.loading
                  ? h('div', { className: 'duc-state duc-small' }, t('state.loading'))
                  : state.items === null && state.error !== null
                    ? h('div', { className: 'duc-state duc-small duc-error' }, `${t('state.error')} — ${state.error}`)
                    : roots.flatMap((s) => {
                        const kids = (byParent.get(s.sessionId) ?? []).filter((k) => visible.has(k.sessionId));
                        return [row(s, 0), ...kids.map((k) => row(k, 1))];
                      }),
                state.items !== null && roots.length === 0 && q.length > 0
                  ? h('div', { className: 'duc-state duc-small' }, t('state.empty'))
                  : null,
              ),
            )
          : null,
      );
    }

    /** Plain-option dropdown in the same chrome as the session picker
     *  (button + panel + rows) so every requests-page filter looks alike.
     *  Accepts controlled open/onToggle so the four pickers stay mutually
     *  exclusive, like native selects; falls back to internal state. */
    function OptionPicker({ t, value, options, allLabel, onPick, open: openProp, onToggle }) {
      const [openState, setOpenState] = useState(false);
      const open = openProp ?? openState;
      const togglePanel = () => (onToggle !== undefined ? onToggle() : setOpenState((v) => !v));
      const closePanel = () => (onToggle !== undefined ? onToggle() : setOpenState(false));
      const rootRef = useRef(null);
      useDismissOnOutside(open, rootRef, closePanel);
      const current = options.find((o) => o.value === value);
      return h('div', { className: 'duc-picker', ref: rootRef },
        h('button', {
          type: 'button', className: 'duc-pickerbtn', title: current?.label ?? undefined,
          onClick: () => togglePanel(),
        },
          h('span', null, current?.label ?? allLabel),
          h('span', { className: 'duc-muted', 'aria-hidden': 'true' }, open ? '▴' : '▾'),
        ),
        open
          ? h('div', { className: 'duc-pickerpanel' },
              h('div', { className: 'duc-pickerlist' },
                h('button', {
                  type: 'button', className: 'duc-pickerrow', 'aria-pressed': String(current === undefined),
                  onClick: () => { onPick(''); closePanel(); },
                }, h('span', null, allLabel)),
                options.map((o) => h('button', {
                  type: 'button', className: 'duc-pickerrow', key: o.value,
                  'aria-pressed': String(o.value === value),
                  onClick: () => { onPick(o.value); closePanel(); },
                }, h('span', null, o.label))),
                options.length === 0
                  ? h('div', { className: 'duc-state duc-small' }, t('state.empty'))
                  : null,
              ),
            )
          : null,
      );
    }

    /** Filter capsule (macOS token): pill that toggles one facet value;
     *  pressed state fills with the facet's semantic color. */
    function Capsule({ active, tone, label, title, onClick }) {
      return h('button', {
        type: 'button',
        className: ['duc-capsule', tone ? `duc-capsule-${tone}` : ''].filter(Boolean).join(' '),
        'aria-pressed': active ? 'true' : 'false', title, onClick,
      }, label);
    }

    /** Short id for a heading: "seq N" when the id is `session:seq`. */
    const shortRequestId = (requestId) => {
      const seq = /^\S+:(\d+)$/.exec(requestId ?? '');
      return seq !== null ? `seq ${seq[1]}` : String(requestId ?? '').slice(-16);
    };

    const recordFailed = (r) => typeof r.errorCode === 'string' && r.errorCode.length > 0;
    // First-token tiers follow the real ledger (average TTFT ≈ 10 s with
    // long-context / reasoning models): 15 s reads as slow, 45 s as very
    // slow. Unmeasured latencies are never "slow". The filter capsules use
    // the neighbouring round numbers (> 10 s / > 30 s).
    const SLOW_MS = 15_000;
    const VERY_SLOW_MS = 45_000;
    const latencyTone = (ms) => (typeof ms !== 'number' ? ''
      : ms >= VERY_SLOW_MS ? 'duc-error' : ms >= SLOW_MS ? 'duc-warn' : '');

    /** macOS status dot: "● 完成" / "● 失败" — no badge border, so the
     *  status column reads as a column of marks, not a row of boxes. */
    function StatusDot({ ok, label, title }) {
      return h('span', { className: 'duc-status', title },
        h('i', { className: `duc-dot ${ok ? 'ok' : 'err'}` }),
        label);
    }

    /**
     * Duration cell with a two-segment micro bar: the first-token wait
     * (orange) and the generation time after it (blue), as shares of the
     * request's own duration; the bar's overall length is the request's
     * share of the longest duration on the page, so rows compare at a
     * glance. Unmeasured TTFT → one neutral-blue bar; no duration → "–".
     */
    function DurationCell({ record: r, maxDuration, t, fmt }) {
      const dur = typeof r.durationMs === 'number' && Number.isFinite(r.durationMs) ? r.durationMs : null;
      if (dur === null || dur <= 0) return h('td', { className: 'num' }, '–');
      const ttft = typeof r.firstTokenLatencyMs === 'number' && Number.isFinite(r.firstTokenLatencyMs)
        ? clamp(r.firstTokenLatencyMs, 0, dur) : null;
      const gen = ttft === null ? dur : dur - ttft;
      const length = maxDuration > 0 ? clamp(dur / maxDuration, 0.02, 1) : 1;
      const title = ttft === null
        ? `${t('table.duration')} ${fmt.ms(dur)}`
        : t('inspector.durBar', { ttft: fmt.ms(ttft), gen: fmt.ms(gen) });
      // Bar first, then the figure flush right: the right-aligned header sits
      // over the NUMBER, not over the bar.
      return h('td', { className: 'num' },
        h('span', { className: 'duc-dur', title },
          h('span', { className: 'duc-durbar', 'aria-hidden': 'true' },
            h('span', { className: 'duc-durfill', style: { width: `${(length * 100).toFixed(1)}%` } },
              ttft !== null
                ? h('i', { className: 'ttft', style: { width: `${((ttft / dur) * 100).toFixed(1)}%` } })
                : null,
              h('i', { className: 'gen', style: { width: `${((gen / dur) * 100).toFixed(1)}%` } }))),
          fmt.ms(dur)));
    }

    /**
     * Request inspector (Activity Monitor's "Inspect"): every fact the
     * ledger holds about one request — basics, exact token breakdown,
     * timing/result incl. the full error, and the raw usage object — fed
     * from the row already in hand (no second request). Remounts per record
     * via its key, so the copy feedback resets.
     */
    function RequestInspector({ record: r, t, fmt, onClose, onOpenSession }) {
      const [copied, setCopied] = useState(false);
      const exact = (v) => (typeof v === 'number' && Number.isFinite(v) ? fmt.int(v) : '–');
      const signed = (v) => `${v >= 0 ? '+' : ''}${fmt.tokens(v)}`;
      const failed = recordFailed(r);
      const copyId = () => {
        try {
          if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
            navigator.clipboard.writeText(r.requestId).then(() => setCopied(true), () => {});
          }
        } catch {
          // Clipboard unavailable: the id stays selectable in the panel.
        }
      };
      let rawUsage = null;
      if (typeof r.rawUsage === 'string' && r.rawUsage.length > 0) {
        try {
          rawUsage = JSON.stringify(JSON.parse(r.rawUsage), null, 2);
        } catch {
          rawUsage = r.rawUsage;
        }
      }
      const errorText = failed
        ? `${r.errorCode}${typeof r.errorStatus === 'number' ? ` · ${t('inspector.status')} ${r.errorStatus}` : ''}${r.errorMessage ? `: ${r.errorMessage}` : ''}`
        : null;
      const group = (title, rows) => h('div', null,
        h('div', { className: 'duc-kv-title' }, title),
        h('dl', { className: 'duc-kv' }, rows.map(([label, value]) => [h('dt', { key: `${title}${label}` }, label), h('dd', { key: `${title}${label}v` }, value)])));
      return h('div', { className: 'duc-card duc-inspector' },
        h('div', { className: 'duc-section-head' },
          h('span', { className: 'duc-section-title' },
            `${t('inspector.title')} · ${shortRequestId(r.requestId)}`,
            h('span', { className: failed ? 'duc-badge err' : 'duc-badge ok' }, failed ? t('status.error') : t('status.ok')),
            r.kind === 'compaction' ? h('span', { className: 'duc-badge' }, t('context.markerNoInput')) : null,
            latencyTone(r.firstTokenLatencyMs) !== ''
              ? h('span', { className: 'duc-badge' }, `${t('inspector.slow')} ${fmt.ms(r.firstTokenLatencyMs)}`) : null),
          h('div', { className: 'duc-inspector-actions' },
            h('button', { type: 'button', className: 'duc-iconbtn', title: r.requestId, onClick: copyId },
              copied ? `✓ ${t('inspector.copied')}` : t('inspector.copy')),
            h('button', { type: 'button', className: 'duc-iconbtn', onClick: onClose }, t('context.close'))),
        ),
        h('div', { className: 'duc-inspector-grid' },
          group(t('inspector.basic'), [
            [t('table.time'), h('span', { title: new Date(r.timestamp).toISOString() }, fmt.dateTime(r.timestamp))],
            [t('context.requestId'), h('span', { className: 'duc-mono' }, r.requestId)],
            [t('table.session'),
              h('span', { className: 'duc-mono', title: r.sessionId }, r.sessionId,
                h('button', {
                  type: 'button', className: 'duc-iconbtn', style: { marginLeft: 8, padding: '1px 8px' },
                  onClick: () => onOpenSession(r.sessionId),
                }, t('inspector.openSession')))],
            [t('table.model'), h(ModelLabel, { provider: r.provider, model: r.model, t })],
            [t('table.kind'), `${kindLabel(r.kind, t)}${r.isSeed === 1 ? ` · ${t('inspector.seed')}` : ''}`],
            [t('inspector.origin'), r.origin === 'subagent' ? t('origin.subagent') : r.origin === 'main' ? t('origin.main') : t('origin.unknown')],
            [t('table.turnStep'), `${r.turn ?? '–'} / ${r.step ?? '–'}`],
            [t('table.workspace'), h('span', { title: r.cwd ?? undefined }, r.cwd === null || r.cwd === undefined ? '–' : (r.cwd.split(/[\\/]/).pop() || r.cwd))],
            // Context observations (chart clicks) carry the declared window.
            typeof r.contextWindow === 'number'
              ? [t('context.window'), `${fmt.compact(r.contextWindow)}${typeof r.delta === 'number' ? ` · ${t('context.delta')} ${signed(r.delta)}` : ''}`]
              : null,
          ].filter(Boolean)),
          group(t('inspector.tokens'), [
            [t('table.input'), exact(r.inputTokens)],
            [t('table.output'), exact(r.outputTokens)],
            [t('table.cacheRead'), exact(r.cacheReadTokens)],
            [t('table.cacheWrite'), exact(r.cacheWriteTokens)],
            ['reasoning', exact(r.reasoningTokens)],
            [t('table.total'), exact(r.totalTokens)],
          ]),
          group(t('inspector.timing'), [
            [t('table.firstToken'), h('span', { className: latencyTone(r.firstTokenLatencyMs) }, fmt.ms(r.firstTokenLatencyMs))],
            [t('table.duration'), fmt.ms(r.durationMs)],
            [t('inspector.finish'), r.finishReason ?? '–'],
            [t('table.status'), failed
              ? h('span', { className: 'duc-error' }, errorText)
              : h('span', { className: 'duc-muted' }, '–')],
            [t('inspector.event'), h('span', { className: 'duc-mono' }, r.sourceEvent)],
            // Per-request estimate (context observations join it in).
            typeof r.costMicro === 'number'
              ? [t('context.estCost'), fmt.money(r.costMicro, r.costCurrency ?? 'USD')]
              : null,
          ].filter(Boolean)),
        ),
        rawUsage !== null
          ? h('div', null,
            h('div', { className: 'duc-kv-title' }, t('inspector.rawUsage')),
            h('pre', { className: 'duc-pre' }, rawUsage))
          : null,
      );
    }

    function RequestsTab({ t, fmt, filters, setFilters }) {
      const limit = 50;
      const page = filters.page ?? 0;
      const query = {
        provider: filters.provider, model: filters.model, kind: filters.kind,
        sessionId: filters.sessionId,
        // Day / range drill-down from the overview (inclusive epoch-ms window).
        from: filters.from, to: filters.to,
        // Capsules: failed = non-empty error_code of any kind; slow = measured
        // first-token latency at or above the threshold.
        status: filters.status, minFirstTokenMs: filters.minFirstTokenMs,
        limit, offset: page * limit, order: 'desc',
      };
      const { loading, data, error, refresh } = useLoad(
        () => [['res', api('/records', query)]],
        [filters.provider, filters.model, filters.kind, filters.sessionId, filters.from, filters.to,
          filters.status, filters.minFirstTokenMs, page],
      );
      // Dropdown facets: the distinct providers/models that actually exist in
      // the ledger (reuses the breakdown endpoints, busiest first).
      const facets = useLoad(
        () => [
          ['providers', api('/breakdown', { by: 'provider' })],
          ['models', api('/breakdown', { by: 'model' })],
        ],
        [],
      );
      const setInput = (field, value) => setFilters((prev) => ({ ...prev, [field]: value, page: 0 }));
      // Exclusive-open controller: one filter panel at a time, like the
      // native selects these pickers replaced.
      const [openPanel, setOpenPanel] = useState(null);
      const panelProps = (id) => ({
        open: openPanel === id,
        onToggle: () => setOpenPanel((prev) => (prev === id ? null : id)),
      });
      const providerOptions = (facets.data?.providers?.rows ?? [])
        .map((r) => r.key)
        .filter((key) => typeof key === 'string' && key.length > 0);
      const modelOptions = [...new Set((facets.data?.models?.rows ?? [])
        .map((r) => r.model)
        .filter((model) => typeof model === 'string' && model.length > 0))];
      const result = data?.res;
      const items = result?.items ?? [];
      const total = result?.total ?? 0;
      // The picker is the context panel's entry point; picking a session
      // keeps its display label so the panel header survives tab switches.
      const setSession = (sessionId, sessionLabel) => setFilters((prev) => ({
        ...prev,
        sessionId: sessionId === '' ? undefined : sessionId,
        sessionLabel: sessionLabel ?? undefined,
        page: 0,
      }));
      // The day window a drill-down left behind is not visible in any picker,
      // so it gets its own removable chip: one local day ("10月15日") or a
      // range ("10月12日 – 11月10日").
      const from = typeof filters.from === 'number' ? filters.from : undefined;
      const to = typeof filters.to === 'number' ? filters.to : undefined;
      const hasDayFilter = from !== undefined || to !== undefined;
      const sameDay = from !== undefined && to !== undefined && dayKeyOf(new Date(from)) === dayKeyOf(new Date(to));
      const dayLabel = from === undefined
        ? `≤ ${fmt.date(to)}`
        : (to === undefined || sameDay ? fmt.date(from) : `${fmt.date(from)} – ${fmt.date(to)}`);
      const clearDay = () => setFilters((prev) => ({ ...prev, from: undefined, to: undefined, page: 0 }));
      // Capsules are exclusive within a group and toggle off when pressed
      // again (back to "all"), like macOS filter tokens.
      const toggle = (field, value) => setFilters((prev) => ({ ...prev, [field]: prev[field] === value ? undefined : value, page: 0 }));
      const hasCapsules = filters.status !== undefined || filters.minFirstTokenMs !== undefined || filters.kind === 'attempt';
      // Inspector: the record currently inspected. Table rows hand over the
      // row they already hold; the context panel's chart/diagnostics hand
      // over an observation reshaped as a record (see its `toRecord`).
      const [selectedRecord, setSelectedRecord] = useState(null);
      const selectedId = selectedRecord === null ? null : selectedRecord.requestId;
      const selected = selectedRecord;
      const anyFilter = Boolean(filters.provider || filters.model || filters.kind || filters.sessionId || hasDayFilter || hasCapsules);
      // Longest duration on the page scales the duration micro bars.
      const maxDuration = items.reduce((acc, r) => (typeof r.durationMs === 'number' && r.durationMs > acc ? r.durationMs : acc), 0);
      // Inspector placement: ≥ 1000px it is a sticky 340px drawer beside the
      // list (the list never moves); narrower panels get a sheet instead.
      const [wrapRef, wrapWidth] = useMeasure(1200);
      const wide = wrapWidth >= 1000;
      const inspector = selectedRecord !== null
        ? h(RequestInspector, {
            key: selectedRecord.requestId, record: selectedRecord, t, fmt,
            onClose: () => setSelectedRecord(null),
            onOpenSession: (sessionId) => setSession(sessionId, undefined),
          })
        : null;
      return h('div', { className: 'duc-req-wrap', ref: wrapRef },
        h('div', { className: 'duc-req', 'data-wide': wide && inspector !== null ? 'true' : 'false' },
          h('div', { className: 'duc-req-main' },
        // Two tidy filter rows: the four pickers, then the capsule groups
        // with the day chip and the clear button (never an orphaned button).
        h('div', { className: 'duc-filters' },
          h('div', { className: 'duc-filter-row' },
          h(OptionPicker, {
            t, ...panelProps('provider'),
            value: filters.provider ?? '',
            options: providerOptions.map((p) => ({ value: p, label: p })),
            allLabel: t('filter.providerAll'),
            onPick: (v) => setInput('provider', v === '' ? undefined : v),
          }),
          h(OptionPicker, {
            t, ...panelProps('model'),
            value: filters.model ?? '',
            options: modelOptions.map((m) => ({ value: m, label: m })),
            allLabel: t('filter.modelAll'),
            onPick: (v) => setInput('model', v === '' ? undefined : v),
          }),
          h(OptionPicker, {
            t, ...panelProps('kind'),
            value: filters.kind ?? '',
            options: KIND_OPTIONS.map((kind) => ({ value: kind, label: kindLabel(kind, t) })),
            allLabel: t('filter.kindAll'),
            onPick: (v) => setInput('kind', v === '' ? undefined : v),
          }),
          h(SessionPicker, {
            t, fmt, ...panelProps('session'),
            value: filters.sessionId ?? '',
            label: filters.sessionLabel,
            onPick: setSession,
          }),
          ),
          h('div', { className: 'duc-filter-row' },
          h('div', { className: 'duc-capsule-groups' },
            h('div', { className: 'duc-capsules', role: 'group', 'aria-label': t('filter.status') },
              h('span', { className: 'duc-capsules-label' }, t('filter.status')),
              h(Capsule, { active: filters.status === 'ok', tone: 'ok', label: t('status.ok'), onClick: () => toggle('status', 'ok') }),
              h(Capsule, { active: filters.status === 'failed', tone: 'err', label: t('status.error'), onClick: () => toggle('status', 'failed') }),
            ),
            h('div', { className: 'duc-capsules', role: 'group', 'aria-label': t('table.kind') },
              h('span', { className: 'duc-capsules-label' }, t('table.kind')),
              h(Capsule, { active: filters.kind === 'attempt', tone: 'warn', label: t('filter.attempts'), onClick: () => toggle('kind', 'attempt') }),
            ),
            h('div', { className: 'duc-capsules', role: 'group', 'aria-label': t('filter.firstToken') },
              h('span', { className: 'duc-capsules-label' }, t('filter.firstToken')),
              h(Capsule, { active: filters.minFirstTokenMs === 10_000, label: t('filter.slow10'), title: t('filter.slowHint'), onClick: () => toggle('minFirstTokenMs', 10_000) }),
              h(Capsule, { active: filters.minFirstTokenMs === 30_000, label: t('filter.slow30'), title: t('filter.slowHint'), onClick: () => toggle('minFirstTokenMs', 30_000) }),
            ),
            hasDayFilter
              ? h('button', {
                type: 'button', className: 'duc-chip', title: t('filter.dayTitle'), onClick: clearDay,
              }, '📅 ', dayLabel, h('span', { className: 'duc-muted', 'aria-hidden': 'true' }, ' ×'))
              : null,
            anyFilter
              ? h('button', {
                type: 'button', className: 'duc-iconbtn duc-filters-clear',
                onClick: () => setFilters({ page: 0 }),
              }, t('filter.clear')) : null,
          ),
          ),
        ),
        filters.sessionId !== undefined && filters.sessionId !== ''
          ? h(ContextSessionPanel, {
              session: { sessionId: filters.sessionId, label: filters.sessionLabel },
              t, fmt,
              // A title resolved inside the panel (drill-down without a
              // label) flows back into the picker's display label.
              onTitle: (sessionId, title) => setFilters((prev) => (prev.sessionId === sessionId && prev.sessionLabel !== title
                ? { ...prev, sessionLabel: title } : prev)),
              // Chart / diagnostics clicks open the same inspector drawer
              // as table rows; the drawer's record drives the pinned mark.
              activeId: selectedId, onInspect: setSelectedRecord,
            })
          : null,
        h(StateView, { loading, error, empty: !loading && total === 0, onRetry: refresh, t },
          // The list sits in the same white card as everything above it.
          h('div', { className: 'duc-section duc-req-card' },
          h('div', { className: 'duc-tablewrap' },
            h('table', { className: 'duc-table duc-table-compact' },
              h('thead', null, h('tr', null,
                h('th', null, t('table.time')),
                h('th', null, t('table.model')),
                h('th', null, t('table.kind')),
                h('th', { className: 'num' }, t('table.turnStep')),
                h('th', { className: 'num' }, t('table.input')),
                h('th', { className: 'num' }, t('table.output')),
                h('th', { className: 'num' }, t('table.cacheRead')),
                h('th', { className: 'num' }, t('table.total')),
                h('th', { className: 'num' }, t('table.firstToken')),
                h('th', { className: 'num' }, t('table.duration')),
                h('th', null, t('table.status')),
              )),
              h('tbody', null, items.map((r) => {
                const isSelected = selectedId === r.requestId;
                const failed = recordFailed(r);
                return h('tr', {
                  key: r.requestId, className: 'clickable', 'aria-selected': isSelected ? 'true' : 'false',
                  title: `${t('inspector.hint')}\n${r.requestId}${r.errorMessage ? `\n${r.errorMessage}` : ''}`,
                  onClick: () => setSelectedRecord(isSelected ? null : r),
                },
                  h('td', null, fmt.dateTime(r.timestamp)),
                  h('td', null,
                    h(ModelLabel, { provider: r.provider, model: r.model, t }),
                    r.origin === 'subagent' ? ' ⌥' : null),
                  h('td', null, kindLabel(r.kind, t)),
                  h('td', { className: 'num' }, `${r.turn ?? '–'}/${r.step ?? '–'}`),
                  h(TokenCell, { value: r.inputTokens, fmt }),
                  h(TokenCell, { value: r.outputTokens, fmt }),
                  h(TokenCell, { value: r.cacheReadTokens, fmt }),
                  h(TokenCell, { value: r.totalTokens, fmt }),
                  h('td', { className: `num ${latencyTone(r.firstTokenLatencyMs)}`.trim() }, fmt.ms(r.firstTokenLatencyMs)),
                  h(DurationCell, { record: r, maxDuration, t, fmt }),
                  h('td', null,
                    h(StatusDot, {
                      ok: !failed, label: failed ? t('status.error') : t('status.ok'),
                      title: failed ? `${r.errorCode}: ${r.errorMessage ?? ''}` : undefined,
                    })),
                );
              })),
            ),
          ),
          h('div', { className: 'duc-pager' },
            h('button', { type: 'button', disabled: page === 0, onClick: () => setFilters((prev) => ({ ...prev, page: page - 1 })) }, t('page.prev')),
            h('span', null, t('page.status', {
              from: total === 0 ? 0 : page * limit + 1,
              to: Math.min((page + 1) * limit, total),
              total,
            })),
            h('button', { type: 'button', disabled: (page + 1) * limit >= total, onClick: () => setFilters((prev) => ({ ...prev, page: page + 1 })) }, t('page.next')),
          ),
          ),
        ),
          ),
          wide && inspector !== null ? h('aside', { className: 'duc-aside' }, inspector) : null,
        ),
        !wide && inspector !== null
          ? h('div', {
            className: 'duc-mask', onClick: (e) => { if (e.target === e.currentTarget) setSelectedId(null); },
          }, h('div', { className: 'duc-sheet' }, inspector))
          : null,
      );
    }

    const workspaceOf = (s) => (typeof s.cwd === 'string' && s.cwd.length > 0
      ? (s.cwd.split(/[\\/]/).pop() || s.cwd) : '');

    /**
     * Ledger as a Finder outline: sessions grouped under their parents with
     * chevron expanders and left tree guides; searchable by title, filterable
     * by workspace, sortable from the 合计 / 请求 / 最近活跃 headers (roots and
     * children follow the same order, the tree stays grouped; a match keeps
     * its relatives visible and auto-expands its parent). The 合计 cell
     * carries a faint bar relative to the largest session on the list.
     */
    function LedgerTab({ t, fmt, onOpenSession }) {
      // Loads up to 200 sessions (the paged ceiling) so the tree is complete.
      const { loading, data, error, refresh } = useLoad(
        () => [['res', api('/sessions', { limit: 200, offset: 0 })]],
        [],
      );
      const [expanded, setExpanded] = useState({});
      const [query, setQuery] = useState('');
      const [workspace, setWorkspace] = useState('');
      const [sort, setSort] = useState({ key: 'lastTimestamp', dir: 'desc' });
      const result = data?.res;
      const items = result?.items ?? [];
      const total = result?.total ?? 0;

      const known = new Set(items.map((s) => s.sessionId));
      const byParent = new Map();
      for (const s of items) {
        if (s.parentSessionId === null || s.parentSessionId === undefined) continue;
        if (!known.has(s.parentSessionId)) continue; // orphan → root
        const list = byParent.get(s.parentSessionId) ?? [];
        list.push(s);
        byParent.set(s.parentSessionId, list);
      }
      const rootsAll = items.filter(
        (s) => s.parentSessionId === null || s.parentSessionId === undefined || !known.has(s.parentSessionId),
      );
      // Filters: workspace must match; the title search also looks at the id
      // and the workspace name. A match keeps its parent and children.
      const workspaces = [...new Set(items.map(workspaceOf).filter(Boolean))].sort();
      const q = query.trim().toLowerCase();
      const filtering = q.length > 0 || workspace !== '';
      const matches = (s) => (workspace === '' || workspaceOf(s) === workspace)
        && (q.length === 0 || sessionName(s).toLowerCase().includes(q)
          || s.sessionId.toLowerCase().includes(q) || workspaceOf(s).toLowerCase().includes(q));
      const visible = new Set();
      for (const s of items) {
        if (!matches(s)) continue;
        visible.add(s.sessionId);
        if (s.parentSessionId !== null && s.parentSessionId !== undefined && known.has(s.parentSessionId)) {
          visible.add(s.parentSessionId);
        }
        for (const kid of byParent.get(s.sessionId) ?? []) visible.add(kid.sessionId);
      }
      const valueOf = (s) => (sort.key === 'lastTimestamp' ? (s.lastTimestamp ?? 0)
        : sort.key === 'requests' ? (s.requests ?? 0) : (s.totalTokens ?? 0));
      const cmp = (a, b) => {
        const d = valueOf(a) - valueOf(b);
        if (d !== 0) return sort.dir === 'asc' ? d : -d;
        return String(a.sessionId).localeCompare(String(b.sessionId));
      };
      const kidsOf = (s) => (byParent.get(s.sessionId) ?? [])
        .filter((k) => visible.has(k.sessionId)).sort(cmp);
      const roots = rootsAll.filter((s) => visible.has(s.sessionId)).sort(cmp);
      const shown = roots.length + roots.reduce((acc, s) => acc + kidsOf(s).length, 0);
      const maxTotal = items.reduce((m, s) => Math.max(m, s.totalTokens ?? 0), 0);
      const toggleSort = (key) => setSort((prev) => (prev.key === key
        ? { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'desc' }));
      const sortTh = (key, label, title) => {
        const active = sort.key === key;
        return h('th', {
          className: 'num duc-th-sort',
          'aria-sort': active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none',
          title: t('ledger.sortHint', { col: label }),
          onClick: () => toggleSort(key),
        }, label, active ? h('span', { className: 'duc-sortmark', 'aria-hidden': 'true' }, sort.dir === 'asc' ? '▲' : '▼') : null);
      };

      const renderRow = (s, depth) => {
        const kids = kidsOf(s);
        const isOpen = expanded[s.sessionId] === true || (filtering && kids.some(matches));
        const share = maxTotal > 0 ? (s.totalTokens ?? 0) / maxTotal : 0;
        const row = h('tr', {
          key: s.sessionId, className: depth > 0 ? 'clickable duc-child' : 'clickable',
          title: `${sessionName(s)}\n${s.sessionId}${s.parentSessionId ? `\n← ${s.parentSessionId}` : ''}${s.cwd ? `\n${s.cwd}` : ''}`,
          onClick: () => onOpenSession(s.sessionId),
        },
          h('td', null,
            h('span', { className: 'duc-tree' },
              Array.from({ length: depth }, () => h('i', { className: 'duc-tree-line', 'aria-hidden': 'true' })),
              kids.length > 0
                ? h('button', {
                  type: 'button', className: 'duc-expander', 'aria-expanded': String(isOpen),
                  'aria-label': t('ledger.expand'),
                  onClick: (e) => {
                    e?.stopPropagation?.();
                    setExpanded((prev) => ({ ...prev, [s.sessionId]: !(prev[s.sessionId] === true) }));
                  },
                }, h(Chevron))
                : (depth > 0
                  ? h('span', { className: 'duc-tree-node', 'aria-hidden': 'true' }, h('i', { className: 'duc-tree-dot' }))
                  : h('span', { className: 'duc-tree-node', 'aria-hidden': 'true' })),
              h('span', { className: 'duc-ledger-name' }, sessionName(s)),
              kids.length > 0
                ? h('span', { className: 'duc-badge' }, `${t('ledger.subagents')} ${kids.length}`)
                : null)),
          h('td', null, workspaceOf(s)),
          h('td', null, fmt.date(s.createdAt)),
          h('td', { className: 'num' }, fmt.int(s.requests)),
          h(TokenCell, { value: s.inputTokens, fmt }),
          h(TokenCell, { value: s.outputTokens, fmt }),
          // 合计 with a faint bar relative to the largest session on the list.
          h('td', { className: 'num duc-ratio' },
            h('span', {
              className: 'duc-ratiobar', 'aria-hidden': 'true',
              style: { width: `${Math.max(share * 100, 0).toFixed(1)}%` },
            }),
            h('span', { className: 'duc-ratiotext', title: fmt.int(s.totalTokens) }, fmt.tokens(s.totalTokens))),
          h('td', { className: 'num' }, s.errorCount > 0 ? h('span', { className: 'duc-error' }, fmt.int(s.errorCount)) : h('span', { className: 'duc-muted' }, '–')),
          h('td', null, fmt.dateTime(s.lastTimestamp)),
          h('td', { className: 'duc-muted', 'aria-hidden': 'true' }, '›'),
        );
        const rows = [row];
        if (isOpen) {
          for (const kid of kids) rows.push(...renderRow(kid, depth + 1));
        }
        return rows;
      };

      return h('div', null,
        h('div', { className: 'duc-filters' },
          h('input', {
            className: 'duc-input', style: { minWidth: 220 }, placeholder: t('ledger.search'),
            'aria-label': t('ledger.search'), value: query,
            onChange: (e) => setQuery(e.target.value),
          }),
          h(OptionPicker, {
            t, value: workspace, options: workspaces.map((w) => ({ value: w, label: w })),
            allLabel: t('ledger.workspaceAll'), onPick: (v) => setWorkspace(v),
          }),
          filtering
            ? h('button', {
              type: 'button', className: 'duc-iconbtn',
              onClick: () => { setQuery(''); setWorkspace(''); },
            }, t('ledger.clear'))
            : null,
          h('span', { className: 'duc-small duc-muted', style: { marginLeft: 'auto' } },
            t('context.showing', { shown: fmt.int(shown), total: fmt.int(items.length) })),
        ),
        h(StateView, { loading, error, empty: !loading && total === 0, onRetry: refresh, t },
          total > items.length
            ? h('div', { className: 'duc-small duc-muted', style: { marginBottom: 8 } },
                t('ledger.capped', { n: items.length }))
            : null,
          shown === 0
            ? h('div', { className: 'duc-state' }, t('ledger.noMatch'))
            : h('div', { className: 'duc-tablewrap' },
              h('table', { className: 'duc-table duc-table-compact' },
                h('thead', null, h('tr', null,
                  h('th', null, t('table.session')),
                  h('th', null, t('table.workspace')),
                  h('th', null, t('table.created')),
                  sortTh('requests', t('table.requests')),
                  h('th', { className: 'num' }, t('table.input')),
                  h('th', { className: 'num' }, t('table.output')),
                  sortTh('totalTokens', t('table.total')),
                  h('th', { className: 'num' }, t('table.errors')),
                  sortTh('lastTimestamp', t('table.lastActivity')),
                  h('th', { 'aria-hidden': 'true' }),
                )),
                h('tbody', null, roots.flatMap((s) => renderRow(s, 0))),
              ),
            ),
        ),
      );
    }

    /** Manual reference-price import as a standard macOS sheet: a fixed
     *  title head, a scrolling table body, and a fixed footer that holds the
     *  pre-history choice (left) and Cancel / a solid #007AFF "导入所选 (N)"
     *  (right). Fetches OpenRouter on demand, writes only the rows the user
     *  confirmed. The header checkbox selects/inverts the importable rows;
     *  price categories are separate columns with one decimal count per
     *  column; rows with no match or a missing model name collapse into a
     *  bottom "needs attention" group. `focus` pre-checks (when matchable)
     *  and highlights the row a "配置价格…" entry was clicked for. */
    function SuggestModal({ t, fmt, onClose, onImported, focus }) {
      const [state, setState] = useState({ loading: true, error: null, suggestions: [], history: null });
      const [checked, setChecked] = useState({});
      const [fetched, setFetched] = useState(false);
      const [importing, setImporting] = useState(false);
      const [importError, setImportError] = useState(null);
      const [historyChoice, setHistoryChoice] = useState('today');
      const [showIssues, setShowIssues] = useState(false);
      // Manual pick per ambiguous normalized row: row key -> candidate id.
      const [pickedCand, setPickedCand] = useState({});
      const keyOf = (s) => `${s.provider ?? ''}/${s.model}`;
      useEffect(() => {
        if (fetched) return;
        setFetched(true);
        let alive = true;
        apiPost('/prices/suggest')
          .then((payload) => {
            if (!alive) return;
            const suggestions = Array.isArray(payload?.suggestions) ? payload.suggestions : [];
            const map = {};
            for (const s of suggestions) map[keyOf(s)] = s.checked === true;
            // A row-level "配置价格…" entry pre-checks its row when it has
            // an unambiguous match with prices (ambiguous picks stay manual).
            const target = focus === null || focus === undefined ? undefined : suggestions.find((s) => keyOf(s) === focus);
            if (target !== undefined && target.matchQuality !== null && target.matchQuality !== 'normalized'
              && (target.input !== null || target.output !== null || target.cacheRead !== null || target.cacheWrite !== null)) {
              map[keyOf(target)] = true;
            }
            setChecked(map);
            setState({
              loading: false, error: null, suggestions,
              history: payload?.historyBefore ?? null,
            });
          })
          .catch((error) => {
            if (!alive) return;
            setState({ loading: false, error: String(error?.message ?? error), suggestions: [], history: null });
          });
        return () => { alive = false; };
      }, []);
      // Version-normalized rows resolve lazily: a sole candidate is offered
      // pre-picked (still unchecked); several candidates stay unresolved
      // until the user picks one — never auto-selected.
      const candidatesOf = (s) => (Array.isArray(s.normalizedCandidates) ? s.normalizedCandidates : []);
      const chosenOf = (s) => {
        if (s.matchQuality !== 'normalized') return s.matchId === null ? null : s;
        const cands = candidatesOf(s);
        if (cands.length > 1) {
          const hit = cands.find((c) => c.id === pickedCand[keyOf(s)]);
          return hit === undefined ? null : hit;
        }
        return s.matchId === null ? null : s;
      };
      const hasPrices = (eff) => eff !== null && (eff.input !== null || eff.output !== null || eff.cacheRead !== null || eff.cacheWrite !== null);
      const importable = (s) => hasPrices(chosenOf(s));
      const selected = state.suggestions.filter((s) => checked[keyOf(s)] === true && importable(s));
      const importableRows = state.suggestions.filter(importable);
      const allChecked = importableRows.length > 0 && importableRows.every((s) => checked[keyOf(s)] === true);
      const toggleAll = () => setChecked((prev) => {
        const next = { ...prev };
        for (const s of state.suggestions) {
          if (importable(s)) next[keyOf(s)] = !allChecked;
        }
        return next;
      });
      // Anomalous rows: no catalog match, or a missing provider/model half
      // ("glm /", "? /") — collapsed into a bottom group until asked for.
      const isIssue = (s) => s.matchQuality === null || !hasName(s.provider) || !hasName(s.model);
      const mainRows = state.suggestions.filter((s) => !isIssue(s));
      const issueRows = state.suggestions.filter(isIssue);
      // One decimal count per price column across every row (the widest
      // precision wins, capped like the costs table), so the columns line up.
      const priceValue = (s, field) => {
        const eff = chosenOf(s) ?? s;
        const value = eff[field];
        return typeof value === 'number' && Number.isFinite(value) ? value : null;
      };
      const priceCol = (field) => fmt.money.column(
        state.suggestions.map((s) => priceValue(s, field)).filter((v) => v !== null), 'USD',
      );
      const priceFmt = { input: priceCol('input'), output: priceCol('output'), cacheRead: priceCol('cacheRead'), cacheWrite: priceCol('cacheWrite') };
      const priceCell = (s, field) => {
        const value = priceValue(s, field);
        return h('td', { className: 'num', title: value === null ? undefined : fmt.money.exact(value, 'USD') },
          value === null ? '–' : priceFmt[field](value));
      };
      const matchTag = (s) => s.matchQuality === null
        ? t('suggest.match.none')
        : t(`suggest.match.${s.matchQuality}`);
      const matchTitle = (s) => {
        if (s.matchQuality !== 'normalized') return s.matchId ?? undefined;
        const eff = chosenOf(s);
        return eff === null ? t('suggest.match.ambiguous')
          : interpolate(t('suggest.match.normalized.reason'), { from: s.model, to: eff.id ?? eff.matchId });
      };
      const matchCell = (s) => {
        if (s.matchQuality === 'normalized' && candidatesOf(s).length > 1) {
          return h('select', {
            className: 'duc-small',
            'aria-label': `${s.model} — ${t('suggest.match')}`,
            value: pickedCand[keyOf(s)] ?? '',
            onChange: (e) => setPickedCand((prev) => ({ ...prev, [keyOf(s)]: e?.target?.value ?? '' })),
          },
            h('option', { value: '' }, t('suggest.match.pick')),
            candidatesOf(s).map((c) => h('option', { key: c.id, value: c.id }, `${c.id} (${t('suggest.match.normalized')})`)),
          );
        }
        if (s.matchQuality === 'normalized') {
          // Same single-line shape as every other row; the mapping detail
          // lives in the tooltip. Pending mark stays until checked.
          const eff = chosenOf(s);
          const to = eff === null ? null : (eff.id ?? eff.matchId);
          if (to === null) return t('suggest.match.none');
          const tag = checked[keyOf(s)] === true
            ? t('suggest.match.normalized')
            : `${t('suggest.match.normalized')} · ${t('suggest.match.pending')}`;
          return `${to} (${tag})`;
        }
        return s.matchId === null ? t('suggest.match.none') : `${s.matchId} (${matchTag(s)})`;
      };
      const history = state.history;
      const firstDate = history !== null && typeof history.first === 'number'
        ? (() => {
            const d = new Date(history.first);
            const p = (n) => String(n).padStart(2, '0');
            return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
          })()
        : null;
      const historyOption = (value, text, hint) => h('label', {
        style: { display: 'inline-flex', gap: 6, alignItems: 'baseline', cursor: 'pointer' },
        title: hint,
      },
        h('input', {
          type: 'radio', name: 'importHistory', value,
          checked: historyChoice === value,
          onClick: () => setHistoryChoice(value),
        }),
        h('span', null, text),
      );
      const doImport = () => {
        setImporting(true);
        setImportError(null);
        apiPost('/prices/import', {
          models: selected.map((s) => {
            const eff = chosenOf(s) ?? s;
            const source = eff.id ?? eff.matchId ?? null;
            return {
              provider: s.provider ?? undefined,
              model: s.model,
              input: eff.input ?? undefined,
              output: eff.output ?? undefined,
              cacheRead: eff.cacheRead ?? undefined,
              cacheWrite: eff.cacheWrite ?? undefined,
              // The price list keys on the LEDGER (provider, model); when
              // the matched catalog id differs, record it for audit.
              ...(source !== null && source !== `${s.provider ?? ''}/${s.model}`
                ? { sourceModel: source }
                : {}),
            };
          }),
          ...(historyChoice === 'earlier' && firstDate !== null ? { effectiveFrom: firstDate } : {}),
          ...(historyChoice === 'retro' ? { retroactive: true } : {}),
        })
          .then(() => { setImporting(false); onImported(); })
          .catch((error) => {
            setImporting(false);
            setImportError(String(error?.message ?? error));
          });
      };
      const renderRow = (s) => h('tr', {
        key: keyOf(s),
        className: focus !== null && focus !== undefined && keyOf(s) === focus ? 'duc-row-active' : undefined,
      },
        h('td', null,
          h('input', {
            type: 'checkbox',
            'aria-label': s.model || keyOf(s),
            checked: checked[keyOf(s)] === true,
            disabled: !importable(s),
            onClick: () => setChecked((prev) => ({ ...prev, [keyOf(s)]: !(prev[keyOf(s)] === true) })),
          })),
        h('td', null, h(ModelLabel, { provider: s.provider, model: s.model, t })),
        h('td', { className: 'duc-small', title: matchTitle(s) }, matchCell(s)),
        priceCell(s, 'input'),
        priceCell(s, 'output'),
        priceCell(s, 'cacheRead'),
        priceCell(s, 'cacheWrite'),
      );
      const columns = 7;
      return h('div', { className: 'duc-mask' },
        h('div', { className: 'duc-modal', role: 'dialog', 'aria-label': t('suggest.title') },
          // Fixed head.
          h('div', { className: 'duc-modal-head' },
            h('h3', { className: 'duc-modal-title' }, t('suggest.title')),
            h('div', { className: 'duc-small duc-muted' }, t('suggest.source')),
            h('div', { className: 'duc-small duc-muted' }, t('suggest.disclaimer')),
          ),
          // Scrolling body: the table only.
          h('div', { className: 'duc-modal-body' },
            state.loading
              ? h('div', { className: 'duc-state' }, t('suggest.fetching'))
              : state.error !== null
                ? h('div', { className: 'duc-state' }, `${t('state.error')} — ${state.error}`)
                : h('div', { className: 'duc-tablewrap' },
                  h('table', { className: 'duc-table duc-table-compact' },
                    h('thead', null, h('tr', null,
                      h('th', { className: 'duc-th-check' },
                        h('input', {
                          type: 'checkbox', 'aria-label': t('suggest.selectAll'), title: t('suggest.selectAll'),
                          checked: allChecked, disabled: importableRows.length === 0, onClick: toggleAll,
                        })),
                      h('th', null, t('table.model')),
                      h('th', null, t('suggest.match')),
                      h('th', { className: 'num', title: t('table.input') }, `${t('table.input')} /1M`),
                      h('th', { className: 'num', title: t('table.output') }, `${t('table.output')} /1M`),
                      h('th', { className: 'num', title: t('table.cacheRead') }, `${t('table.cacheRead')} /1M`),
                      h('th', { className: 'num', title: t('chart.cacheWrite') }, `${t('chart.cacheWrite')} /1M`),
                    )),
                    h('tbody', null,
                      mainRows.map(renderRow),
                      issueRows.length > 0
                        ? h('tr', {
                          key: 'issues', className: 'duc-issue-head',
                          'aria-expanded': showIssues ? 'true' : 'false',
                          onClick: () => setShowIssues((v) => !v),
                        },
                          h('td', { colSpan: columns },
                            h('span', { className: 'duc-tree', style: { display: 'inline-flex' } },
                              h('span', { className: 'duc-expander', 'aria-expanded': showIssues ? 'true' : 'false', style: { cursor: 'pointer' } }, h(Chevron)),
                              interpolate(t('suggest.issues'), { n: fmt.int(issueRows.length) }),
                              h('span', { className: 'duc-muted', style: { marginLeft: 6 } }, showIssues ? t('suggest.issuesHide') : t('suggest.issuesShow')))))
                        : null,
                      showIssues ? issueRows.map(renderRow) : null,
                    ),
                  ),
                ),
          ),
          // Fixed footer: pre-history choice (left), Cancel / primary (right).
          h('div', { className: 'duc-modal-foot' },
            h('div', { className: 'duc-modal-foot-history duc-small' },
              importError !== null
                ? h('div', { className: 'duc-error' }, `${t('state.error')} — ${importError}`)
                : null,
              history !== null && history.count > 0
                ? h('div', { style: { display: 'flex', flexDirection: 'column', gap: 4 } },
                    h('span', { className: 'duc-muted' },
                      `${t('suggest.historyLabel')} · ${interpolate(t('suggest.history.title'), {
                        n: fmt.int(history.count),
                        date: firstDate === null ? '–' : fmt.date(history.first),
                      })}`),
                    h('div', { className: 'duc-radios' },
                      historyOption('today', t('suggest.history.today'), t('suggest.history.today.hint')),
                      firstDate !== null
                        ? historyOption('earlier', interpolate(t('suggest.history.earlier'), { date: firstDate }), t('suggest.history.earlier.hint'))
                        : null,
                      historyOption('retro', t('suggest.history.retro'), t('suggest.history.retro.hint')),
                    ),
                  )
                : null,
            ),
            h('div', { className: 'duc-modal-foot-actions' },
              h('button', { type: 'button', className: 'duc-btn-secondary', onClick: onClose, disabled: importing }, t('suggest.cancel')),
              h('button', {
                type: 'button', className: 'duc-btn-primary', onClick: doImport,
                disabled: importing || selected.length === 0,
              }, importing ? t('suggest.importing') : `${t('suggest.import')} (${selected.length})`),
            ),
          ),
        ),
      );
    }

    /**
     * Costs page in the macOS Storage style: ONE "费用与定价覆盖" card with
     * two separate thin bars — priced coverage (share of requests in the
     * window that have a usable price) and the cost distribution across
     * PRICED models (stacked by model, per currency). Request shares and
     * money shares never share a track. Below it, "模型费用明细" lists every
     * ACTIVE model: unpriced rows stay visible, greyed, with a row-level
     * "配置价格…" entry (the card header keeps "导入参考价…").
     */
    function CostsTab({ t, fmt, range, onPriceChange }) {
      // Same query as the overview cost card (`rangeParams`): `{ from }` for a
      // rolling window, no `from` at all for `全部` (all time, never `from=0`).
      const window = rangeParams(range);
      const rangeLabel = rangeLabelOf(range, t);
      const { loading, data, error, refresh } = useLoad(
        () => [
          ['costs', api('/costs', window)],
          // Usage facts for the SAME window, so priced and unpriced rows
          // show comparable request/token counts.
          ['basis', api('/breakdown', { by: 'model', ...window })],
        ],
        [range],
      );
      const [suggestOpen, setSuggestOpen] = useState(false);
      const [suggestFocus, setSuggestFocus] = useState(null);
      const [notice, setNotice] = useState(null);
      const costs = data?.costs;
      const basisRows = data?.basis?.rows ?? [];
      const configured = costs !== undefined && costs.configured === true;
      // Prices configured but nothing covered yet — the imported reference
      // list starts TODAY and earlier requests are deliberately not priced
      // retroactively. Usage facts then carry the table so the page explains
      // the situation instead of reading as "no data".
      const noPriced = configured === true
        && (costs.byModel === undefined || costs.byModel.length === 0);
      const costRows = configured === true && Array.isArray(costs.byModel) ? costs.byModel : [];
      const costByKey = new Map();
      for (const c of costRows) {
        const list = costByKey.get(c.key) ?? [];
        list.push(c);
        costByKey.set(c.key, list);
      }
      // Every active model with its cost rows joined by display key (one
      // row per currency); cost rows whose model has no usage fact in the
      // window are appended so nothing priced disappears.
      // ONE row per model. Request / token counts come from the usage facts
      // (so the column sums to the coverage denominator), never from the
      // cost rows (which only count priced requests): a partially priced
      // model shows its FULL request count plus "priced / total" beneath.
      const rows = [];
      const seen = new Set();
      const withCosts = (base, joined) => ({
        ...base,
        costRows: joined,
        priced: joined.length > 0,
        pricedRequests: joined.reduce((acc, c) => acc + (c.requests ?? 0), 0),
        missingCount: joined.reduce((acc, c) => acc + (c.missingCount ?? 0), 0),
        // Unit prices come from the list that actually priced the model
        // (server-side); `priceTiers` when several distinct prices applied.
        price: joined[0]?.price ?? null,
        priceTiers: joined[0]?.priceTiers ?? null,
      });
      for (const row of basisRows) {
        seen.add(row.key);
        rows.push(withCosts(row, costByKey.get(row.key) ?? []));
      }
      for (const c of costRows) {
        if (!seen.has(c.key)) {
          seen.add(c.key);
          rows.push(withCosts({ key: c.key, provider: c.provider, model: c.model, requests: c.requests, totalTokens: c.totalTokens }, [c]));
        }
      }
      // A model can only be priced when BOTH halves are named (the price
      // list keys on provider + model); "?/?" rows get an explanation, not
      // a button.
      const priceable = (row) => hasName(row.provider) && hasName(row.model);
      const effectiveDate = configured === true && typeof costs.effectiveFrom === 'number' ? fmt.date(costs.effectiveFrom) : '–';
      // Each price category gets its own column — a joined "a · b · c" string
      // left the mapping between number and category unreadable. One decimal
      // count per column (the widest precision in it wins), so a 5-decimal unit
      // price is never truncated next to a round one; cost cells group per
      // currency for the same reason.
      const priceCol = (field) => fmt.money.column(rows.flatMap((row) => {
        const value = row.price?.[field];
        return typeof value === 'number' && Number.isFinite(value) ? [value] : [];
      }), 'USD');
      const priceFmt = { input: priceCol('input'), output: priceCol('output'), cacheRead: priceCol('cacheRead') };
      const costAmounts = new Map();
      for (const row of rows) {
        for (const c of row.costRows) {
          if (typeof c.totalMicro !== 'number' || !Number.isFinite(c.totalMicro) || typeof c.currency !== 'string') continue;
          const list = costAmounts.get(c.currency) ?? [];
          list.push(c.totalMicro / 1e6);
          costAmounts.set(c.currency, list);
        }
      }
      const costFmt = new Map(
        [...costAmounts].map(([currency, amounts]) => [currency, fmt.money.column(amounts, currency)]),
      );
      const costCell = (row) => (row.costRows
        .filter((c) => typeof c.totalMicro === 'number' && costFmt.has(c.currency))
        .map((c) => costFmt.get(c.currency)(c.totalMicro / 1e6))
        .join(' · ') || '–');
      // Rounded to the column's decimals on screen, unrounded on hover.
      const priceCell = (value, format) => h('td', {
        className: 'num',
        title: fmt.money.exact(value, 'USD'),
      }, format(value));
      const costExact = (row) => row.costRows
        .filter((c) => typeof c.totalMicro === 'number' && typeof c.currency === 'string')
        .map((c) => `${c.currency} ${fmt.money.exact(c.totalMicro / 1e6, c.currency)}`)
        .join(' · ') || undefined;
      // Bar 1: priced coverage of TOKENS in the window (the request share is
      // the sub-line); a zero-token window reads "–".
      const coverage = configured === true && costs.coverage !== undefined && costs.coverage !== null ? costs.coverage : null;
      const coveragePct = coverage !== null && typeof coverage.totalTokens === 'number' && coverage.totalTokens > 0
        ? clamp(coverage.pricedTokens / coverage.totalTokens, 0, 1) : null;
      const requestPct = coverage !== null && coverage.totalRequests > 0
        ? clamp(coverage.pricedRequests / coverage.totalRequests, 0, 1) : null;
      const coverageValue = coverage === null ? '–'
        : (coveragePct === null ? '–'
          : `${Math.round(coveragePct * 100)}% · ${fmt.tokens(coverage.pricedTokens)} / ${fmt.tokens(coverage.totalTokens)} ${t('chart.tokensUnit')}`);
      const coverageSub = coverage === null ? null : interpolate(t('costs.coverageRequests'), {
        priced: fmt.int(coverage.pricedRequests), total: fmt.int(coverage.totalRequests),
        pct: requestPct === null ? '–' : `${Math.round(requestPct * 100)}%`,
      });
      // Bar 2: cost distribution across priced models, one stacked track per
      // currency (top models + "other"), shares of that currency's total.
      const byCurrency = configured === true && Array.isArray(costs.byCurrency) ? costs.byCurrency : [];
      const distribution = (currency) => {
        const perModel = new Map();
        for (const row of rows) {
          for (const c of row.costRows) {
            if (c.currency !== currency || typeof c.totalMicro !== 'number') continue;
            perModel.set(row.key, (perModel.get(row.key) ?? 0) + c.totalMicro);
          }
        }
        const ranked = [...perModel.entries()].sort((a, b) => b[1] - a[1]);
        const total = ranked.reduce((acc, [, micro]) => acc + micro, 0);
        const top = ranked.slice(0, 5).map(([key, micro]) => ({ key, micro }));
        const rest = ranked.slice(5);
        if (rest.length > 0) {
          top.push({ key: '__other', micro: rest.reduce((acc, [, micro]) => acc + micro, 0), count: rest.length });
        }
        if (total <= 0) return [];
        return top.map((seg, i) => {
          const [provider, model] = seg.key.includes('/') ? seg.key.split('/', 2) : [seg.key, ''];
          return {
            key: seg.key,
            label: seg.key === '__other' ? t('costs.otherModels', { n: seg.count }) : modelText(provider, model, t),
            color: C.palette[i % C.palette.length],
            micro: seg.micro,
            share: seg.micro / total,
          };
        });
      };
      const openSuggest = (focusKey) => {
        setSuggestFocus(focusKey ?? null);
        setSuggestOpen(true);
      };
      return h(StateView, { loading, error, empty: !loading && rows.length === 0, onRetry: refresh, t },
        h('div', { className: 'duc-section' },
          h('div', { className: 'duc-section-head' },
            h('h3', { className: 'duc-section-title' }, t('costs.coverageTitle'),
              h('span', { className: 'duc-scope', style: { marginLeft: 8 } }, rangeLabel)),
            h('span', { style: { display: 'inline-flex', gap: 8, alignItems: 'baseline' } },
              h('span', { className: 'duc-small duc-muted' },
                configured
                  ? (byCurrency.length > 0
                    ? `≈ ${t('costs.estimate')} · ${byCurrency.map((c) => `${c.currency} ${fmt.money(c.totalMicro, c.currency)}`).join(' · ')}`
                    : `≈ ${t('costs.estimate')}`)
                  : t('costs.pending')),
              h('button', {
                type: 'button', className: 'duc-iconbtn duc-small', onClick: () => openSuggest(null),
              }, t('costs.suggest'))),
          ),
          noPriced
            ? h('div', { className: 'duc-small duc-muted', style: { marginTop: 10 } },
                interpolate(t('costs.notCovered'), {
                  date: typeof costs.effectiveFrom === 'number' ? fmt.date(costs.effectiveFrom) : '–',
                }))
            : null,
          configured && coverage !== null && coverage.retroPriced > 0
            ? h('div', { className: 'duc-small duc-muted', style: { marginTop: 10 } },
                interpolate(t('costs.retroNote'), { n: fmt.int(coverage.retroPriced) }))
            : null,
          h('div', { className: 'duc-covrow' },
            h('span', { className: 'duc-covlabel' }, t('costs.coverageBar')),
            h('span', {
              className: 'duc-bar-thin', role: 'img', 'aria-label': t('costs.coverageBar'),
              title: coverage === null ? undefined : interpolate(t('costs.coverageBarTitle'), {
                priced: fmt.int(coverage.pricedTokens), total: fmt.int(coverage.totalTokens),
              }),
            }, h('i', { style: { width: `${Math.round((coveragePct ?? 0) * 100)}%`, background: C.brand } })),
            h('span', { className: 'duc-covvalue' }, coverageValue),
            coverageSub === null ? null : h('span', { className: 'duc-covsub' }, coverageSub),
          ),
          byCurrency.map((c) => {
            const segs = distribution(c.currency);
            return h('div', { key: c.currency, className: 'duc-covrow' },
              h('span', { className: 'duc-covlabel' }, `${t('costs.distributionBar')} · ${c.currency}`),
              h('span', {
                className: 'duc-bar-thin', role: 'img', 'aria-label': t('costs.distributionBar'),
                title: interpolate(t('costs.distributionBarTitle'), { currency: c.currency }),
              }, segs.map((seg) => h('i', {
                key: seg.key,
                style: { width: `${(seg.share * 100).toFixed(2)}%`, background: seg.color },
                title: `${seg.label} · ${fmt.money(seg.micro, c.currency)} (${(seg.share * 100).toFixed(1)}%)`,
              }))),
              h('span', { className: 'duc-covvalue' }, `≈ ${fmt.money(c.totalMicro, c.currency)}`),
              h('div', { className: 'duc-distlegend' },
                // Share % lives in its own span: an ellipsis on a long model
                // name must never eat the figure.
                segs.map((seg) => h(LegendItem, {
                  key: seg.key, color: seg.color, label: seg.label,
                  trailing: `${(seg.share * 100).toFixed(1)}%`,
                }))),
            );
          }),
        ),
        notice !== null
          ? h('div', { className: 'duc-notice', role: 'status' }, h('i', null), notice)
          : null,
        h('div', { className: 'duc-section' },
          h('div', { className: 'duc-section-head' },
            h('h3', { className: 'duc-section-title' }, t('costs.detail'),
              h('span', { className: 'duc-small duc-muted', style: { marginLeft: 8, fontWeight: 400 } },
                t('costs.modelsCount', { n: fmt.int(rows.length) }))),
          ),
          h('div', { className: 'duc-tablewrap' },
            h('table', { className: 'duc-table' },
              h('thead', null, h('tr', null,
                h('th', null, t('table.model')),
                h('th', { className: 'num' }, t('table.requests')),
                h('th', { className: 'num' }, t('table.total')),
                h('th', { className: 'num', title: t('table.input') }, `${t('table.input')} /1M`),
                h('th', { className: 'num', title: t('table.output') }, `${t('table.output')} /1M`),
                h('th', { className: 'num', title: t('table.cacheRead') }, `${t('table.cacheRead')} /1M`),
                h('th', { className: 'num' }, `≈ ${t('table.cost')}`),
                h('th', { 'aria-hidden': 'true' }),
              )),
              h('tbody', null, rows.map((row) => {
                const partial = row.priced && row.pricedRequests < row.requests;
                const earlierList = row.priced && row.price === null;
                const canPrice = priceable(row);
                return h('tr', {
                  key: row.key,
                  className: row.priced ? undefined : 'duc-row-muted',
                  title: `${t('costs.price')} /1M${row.missingCount > 0 ? `\n⚠ ${row.missingCount}` : ''}${row.priced ? '' : `\n${t('costs.unpricedRow')}`}`,
                },
                  h('td', null, h(ModelLabel, { provider: row.provider, model: row.model, t })),
                  // FULL request count from the usage facts; a partially
                  // priced model says how many of them were priced.
                  h('td', { className: 'num' }, fmt.int(row.requests),
                    partial
                      ? h('div', {
                        className: 'duc-subcount',
                        title: interpolate(t('costs.partialHint'), { date: effectiveDate }),
                      }, interpolate(t('costs.partialPriced'), { priced: fmt.int(row.pricedRequests), total: fmt.int(row.requests) }))
                      : null),
                  h(TokenCell, { value: row.totalTokens, fmt }),
                  // Several distinct prices inside the window → one "多档"
                  // cell whose hover lists every tier that applied.
                  Array.isArray(row.priceTiers) && row.priceTiers.length > 1
                    ? h('td', {
                      colSpan: 3, className: 'duc-small',
                      title: [t('costs.multiTierTitle'), ...row.priceTiers.map((tier) => interpolate(t('costs.tierLine'), {
                        name: tier.name, date: fmt.date(tier.effectiveFrom), requests: fmt.int(tier.requests),
                        input: tier.price?.input ?? '–', output: tier.price?.output ?? '–', cacheRead: tier.price?.cacheRead ?? '–',
                      }))].join('\n'),
                    }, t('costs.multiTier'))
                    : earlierList
                      ? h('td', {
                        colSpan: 3, className: 'duc-small duc-muted',
                        title: interpolate(t('costs.pricedByEarlierListHint'), { date: effectiveDate }),
                      }, t('costs.pricedByEarlierList'))
                      : [priceCell(row.price?.input, priceFmt.input),
                        priceCell(row.price?.output, priceFmt.output),
                        priceCell(row.price?.cacheRead, priceFmt.cacheRead)],
                  h('td', {
                    className: 'num',
                    title: costExact(row),
                  },
                    row.priced
                      ? `${costCell(row)}${row.missingCount > 0 ? ' ⚠' : ''}`
                      : '–'),
                  // Row-level entry only for models a price list can key on;
                  // unnamed rows get an explanation instead of a button.
                  h('td', null, row.priced ? null : (canPrice
                    ? h('button', {
                      type: 'button', className: 'duc-iconbtn duc-small',
                      title: t('costs.unpricedRow'),
                      onClick: () => openSuggest(row.key),
                    }, t('costs.configure'))
                    : h('span', { className: 'duc-muted', title: t('costs.unpriceable') }, '–'))),
                );
              })),
            ),
          ),
        ),
        suggestOpen
          ? h(SuggestModal, {
              t, fmt, focus: suggestFocus,
              onClose: () => setSuggestOpen(false),
              onImported: () => {
                setSuggestOpen(false);
                setNotice(t('costs.imported'));
                // The host re-applies the plugin's config right after the
                // write: the plugin scope restarts and the route is briefly
                // unavailable. The first refresh may land inside that window;
                // useLoad keeps the last good content on a failed poll, so two
                // delayed retries close the gap without an error flash.
                refresh();
                window.setTimeout(refresh, 1500);
                window.setTimeout(refresh, 4000);
                if (typeof onPriceChange === 'function') onPriceChange();
              },
            })
          : null,
      );
    }


    /**
     * Per-observation diagnostic chart in pixel coordinates (see useMeasure).
     * One transparent hit layer over the plot (nearest-sample hover tooltip
     * + click drill-down), the chat input line with a soft area fill, an
     * optional attempts layer (hollow dots), model-switch markers (⇄),
     * compaction marks (vertical dashed line + red dot on the line's
     * inflection, never above the top line) and the window drawn as SEGMENTS
     * — one dashed line per declaration run with a single visible limit
     * label on the latest one. Paints go through style props only; never
     * color-mix() (rejected on SVG paints by this engine).
     *
     * Hover is CONTROLLED (`hoverIndex` / `onHover`): the panel shares the
     * index with the diagnostics table, so hovering a compaction row lights
     * the mark up here and hovering the mark lights the row up.
     */
    function ContextChart({ samples, t, fmt, pinnedId, onPin, hoverIndex, onHover }) {
      const [ref, W] = useMeasure(720);
      const hover = typeof hoverIndex === 'number' && hoverIndex >= 0 && hoverIndex < samples.length ? hoverIndex : null;
      const setHover = (index) => (typeof onHover === 'function' ? onHover(index) : undefined);
      const H = 240;
      const PAD_L = 52;
      const PAD_R = 8;
      const PAD_B = 22;
      const PAD_T = 14;
      const plotW = W - PAD_L - PAD_R;
      const plotH = H - PAD_B - PAD_T;
      const baseline = PAD_T + plotH;
      let peak = 1;
      for (const s of samples) {
        if (s.kind !== 'compaction' && s.inputTokens !== null && s.inputTokens > peak) peak = s.inputTokens;
      }
      const maxWindow = samples.reduce((m, s) => Math.max(m, s.contextWindow ?? 0), 0);
      const hasWindow = maxWindow > 0;
      // Include the window in the scale only when it is near the data, so an
      // idle session is not squashed to the floor.
      const windowScaled = hasWindow && maxWindow <= peak * 2 ? maxWindow : null;
      const maxTokens = Math.max(peak * 1.1, windowScaled ?? 0, 1);
      const step = samples.length > 1 ? plotW / (samples.length - 1) : 0;
      const x = (i) => PAD_L + i * step;
      const y = (v) => PAD_T + plotH - (v / maxTokens) * plotH;
      // Nearest sample from a mouse position — the ONLY hit mechanism. Per-
      // point strips overlap once spacing drops below their width and the
      // topmost (later) strip wins, silently selecting the wrong request.
      // Pixel coordinates: the SVG is sized to its container, so no scaling.
      // The event target is the PLOT-AREA rect (x = PAD_L): its bounding
      // rect already excludes the axis gutter, so clientX − rect.left is the
      // pointer's offset INSIDE the plot. Subtracting PAD_L again here (as
      // the first version did) dragged every hit ~52px (one gutter) to the
      // left of the pointer.
      const nearestIndex = (clientX, plot) => {
        const rect = typeof plot.getBoundingClientRect === 'function' ? plot.getBoundingClientRect() : null;
        if (rect === null || !(rect.width > 0)) return 0;
        return clamp(Math.round((clientX - rect.left) / (step || 1)), 0, samples.length - 1);
      };
      const kindLabel = (s) => s.kind === 'compaction' ? t('context.kindCompaction')
        : s.kind === 'attempt' ? t('context.kindAttempt') : t('context.kindChat');
      // Polyline vertices: chat inputs, plus one vertex per compaction AT the
      // last input observed before it — the drop then happens at the marker
      // (a cliff) and the red dot sits on the real inflection point instead
      // of floating above the plot. Attempts stay isolated hollow dots.
      const vertices = [];
      const lastInputBefore = (index) => {
        for (let k = index - 1; k >= 0; k -= 1) {
          if (samples[k].kind === 'chat' && samples[k].inputTokens !== null) return samples[k].inputTokens;
        }
        return null;
      };
      let lastChat = null;
      samples.forEach((s, i) => {
        if (s.kind === 'chat' && s.inputTokens !== null) {
          vertices.push({ i, v: s.inputTokens });
          lastChat = { i, s };
        } else if (s.kind === 'compaction') {
          const before = lastInputBefore(i);
          if (before !== null) vertices.push({ i, v: before });
        }
      });
      const compactions = samples.map((s, i) => ({ s, i }))
        .filter(({ s }) => s.kind === 'compaction')
        .map(({ s, i }) => ({ s, i, v: lastInputBefore(i) }));
      const dotY = (v) => (v === null ? null : clamp(y(v), PAD_T + 5, baseline - 5));
      // Window segments: maximal runs of the same declared window.
      const segs = [];
      let cur = null;
      samples.forEach((s, i) => {
        const w = s.contextWindow;
        if (w === null || w === undefined) { cur = null; return; }
        if (cur === null || cur.w !== w) { cur = { w, from: i, to: i }; segs.push(cur); }
        else cur.to = i;
      });
      const hoverSample = hover === null ? null : samples[hover] ?? null;
      const pinnedIndex = pinnedId === null ? -1
        : samples.findIndex((s) => s.requestId === pinnedId);
      const hoverY = hoverSample !== null && hoverSample.kind !== 'compaction'
        && hoverSample.inputTokens !== null ? y(hoverSample.inputTokens) : PAD_T + plotH / 2;
      const tipLeft = clamp(hover === null ? PAD_L : x(hover), 90, W - 90);
      const tipTop = Math.max(hoverY - 8, 24);
      const linePts = vertices.map((v) => `${x(v.i)},${y(v.v)}`);
      const areaPath = linePts.length > 1
        ? `M${linePts.join('L')}L${x(vertices[vertices.length - 1].i)},${baseline}L${x(vertices[0].i)},${baseline}Z`
        : null;
      const hasAttempts = samples.some((s) => s.kind === 'attempt' && s.inputTokens !== null);
      // The blue "last input" dot would sit right beside (and, on a dense
      // series, under) the red compaction dot when the last chat IS the
      // cliff vertex: the red marker then speaks for that vertex alone.
      const lastChatUnderCompaction = lastChat !== null
        && compactions.some((c) => c.i === lastChat.i + 1 && c.v === lastChat.s.inputTokens);
      const showLastChatDot = lastChat !== null && !lastChatUnderCompaction;
      const pinned = pinnedIndex >= 0 ? samples[pinnedIndex] : null;
      const pinnedY = pinned !== null
        ? dotY(pinned.kind === 'compaction' ? lastInputBefore(pinnedIndex) : pinned.inputTokens) ?? (PAD_T + plotH / 2)
        : 0;
      return h('div', { className: 'duc-chartwrap', ref },
        h('div', { className: 'duc-legend' },
          h('div', { className: 'duc-legend-items' },
            h(LegendItem, { color: C.brand, label: t('chart.input') }),
            compactions.length > 0 ? h(LegendItem, { color: C.error, dot: true, label: t('context.kindCompaction') }) : null,
            hasWindow ? h(LegendItem, { color: C.warn, dashed: true, label: t('context.window') }) : null,
            hasAttempts ? h(LegendItem, { color: C.labelSecondary, dot: true, hollow: true, label: t('context.kindAttempt') }) : null,
          ),
        ),
        h('svg', {
          className: 'duc-trend', width: W, height: H, viewBox: `0 0 ${W} ${H}`,
          role: 'img', 'aria-label': t('context.series'),
        },
          h('defs', null,
            h('linearGradient', { id: 'duc-ctx-area', x1: '0', y1: '0', x2: '0', y2: '1' },
              h('stop', { offset: '0%', style: { stopColor: C.brand, stopOpacity: 0.22 } }),
              h('stop', { offset: '100%', style: { stopColor: C.brand, stopOpacity: 0.02 } }),
            ),
          ),
          linearTicks(0, maxTokens).map((value) => h('g', { key: `tick${value}` },
            h('line', { x1: PAD_L, x2: W - PAD_R, y1: y(value), y2: y(value), strokeWidth: 1, 'stroke-dasharray': '2 4', style: { stroke: C.borderL1 } }),
            h('text', { x: PAD_L - 8, y: y(value), dy: '0.35em', 'text-anchor': 'end', 'font-size': AXIS_FONT, style: { fill: C.labelTertiary } }, fmt.compact(value)),
          )),
          segs.map((seg, k) => {
            const segY = seg.w <= maxTokens ? y(seg.w) : PAD_T;
            // Segment edges come from the segment's OWN samples. A segment
            // reaches the chart edge only when it really contains the first
            // or last sample — never stretching into unknown-window regions.
            const x1 = seg.from === 0 ? PAD_L : Math.max(PAD_L, x(seg.from) - step / 2);
            const x2 = seg.to === samples.length - 1 ? W - PAD_R : Math.min(W - PAD_R, x(seg.to) + step / 2);
            const isLatest = k === segs.length - 1;
            const labelY = segY - 6 < PAD_T + AXIS_FONT ? Math.min(segY + AXIS_FONT + 4, baseline - 2) : segY - 6;
            return h('g', { key: `seg${k}` },
              h('line', { x1, x2, y1: segY, y2: segY, strokeWidth: 1, 'stroke-dasharray': '6 4', style: { stroke: C.warn } },
                h('title', null, `${t('context.window')} ${fmt.compact(seg.w)}${seg.w > maxTokens ? ' ↑' : ''}`)),
              // ONE visible limit label (latest declaration, right end); older
              // segments keep their value on hover only.
              isLatest && x2 - x1 > 40
                ? h('text', { x: x2 - 6, y: labelY, 'text-anchor': 'end', 'font-size': AXIS_FONT, style: { fill: C.warn } },
                    `${fmt.compact(seg.w)}${seg.w > maxTokens ? ' ↑' : ''}`)
                : null,
            );
          }),
          areaPath !== null
            ? h('path', { d: areaPath, style: { fill: 'url(#duc-ctx-area)' } })
            : null,
          // Compaction vertical marks (below the line); the red dots are
          // drawn AFTER the line and the last-input dot, see below.
          compactions.map(({ s, i }) => {
            // The active (hovered from either side, or pinned) mark thickens.
            const active = hover === i || pinnedIndex === i;
            return h('g', { key: `cmp${i}`, 'data-active': active ? 'true' : 'false' },
              h('line', {
                x1: x(i), x2: x(i), y1: PAD_T, y2: baseline, strokeWidth: active ? 2 : 1, 'stroke-dasharray': active ? '3 2' : '2 3',
                style: { stroke: C.error, opacity: active ? 1 : 0.7 },
              },
                h('title', null, `${t('context.kindCompaction')} · ${fmt.dateTime(s.timestamp)}${s.durationMs !== null && s.durationMs !== undefined ? ` · ${t('context.duration')} ${fmt.ms(s.durationMs)}` : ''}`)),
            );
          }),
          linePts.length > 1 ? h('polyline', { points: linePts.join(' '), fill: 'none', strokeWidth: 1.6, style: { stroke: C.brand } }) : null,
          showLastChatDot
            ? h('circle', { cx: x(lastChat.i), cy: y(lastChat.s.inputTokens), r: 3, style: { fill: C.brand } },
                h('title', null, `${fmt.int(lastChat.s.inputTokens)} tokens @ seq ${lastChat.s.seq}`))
            : null,
          // Red dots ON TOP of the line (last input before compaction = the
          // cliff vertex), white ring, clamped inside the plot so they never
          // cross the top line — never hidden by the polyline or the blue
          // last-input dot.
          compactions.map(({ i, v }) => {
            const cy = dotY(v);
            return cy === null ? null : h('circle', {
              key: `cmpdot${i}`, cx: x(i), cy, r: 4, style: { fill: C.error, stroke: C.card, strokeWidth: 2 },
              'data-active': hover === i || pinnedIndex === i ? 'true' : 'false',
            });
          }),
          samples.map((s, i) => (s.kind === 'attempt' && s.inputTokens !== null
            ? h('circle', { key: `att${i}`, cx: x(i), cy: y(s.inputTokens), r: 2.5, fill: 'none', strokeWidth: 1.2, style: { stroke: C.labelSecondary } }) : null)),
          samples.map((s, i) => (s.switched === true
            ? h('text', { key: `sw${i}`, x: x(i), y: Math.max(y(s.inputTokens) - 8, PAD_T + 8), 'font-size': AXIS_FONT, 'text-anchor': 'middle', style: { fill: C.warn } }, '⇄',
                h('title', null, `${s.prevModel ?? t('model.unknown')} → ${s.model ?? t('model.unknown')}`)) : null)),
          hoverSample !== null
            ? h('g', { key: 'hover', pointerEvents: 'none' },
                h('line', { x1: x(hover), x2: x(hover), y1: PAD_T, y2: baseline, strokeWidth: 1, style: { stroke: C.brand, opacity: 0.45 } }),
                hoverSample.kind !== 'compaction' && hoverSample.inputTokens !== null
                  ? h('circle', { cx: x(hover), cy: y(hoverSample.inputTokens), r: 3.5, style: { fill: C.brand } }) : null,
              ) : null,
          pinned !== null
            ? h('circle', { key: 'pin', cx: x(pinnedIndex), cy: pinnedY, r: 5, fill: 'none', strokeWidth: 2, style: { stroke: C.brand }, pointerEvents: 'none' })
            : null,
          h('text', { x: PAD_L, y: H - 6, 'font-size': AXIS_FONT, style: { fill: C.labelTertiary } }, `seq ${samples[0].seq}`),
          h('text', { x: W - PAD_R, y: H - 6, 'text-anchor': 'end', 'font-size': AXIS_FONT, style: { fill: C.labelTertiary } }, `seq ${samples[samples.length - 1].seq}`),
          // Single transparent event layer for hover + click across the plot.
          h('rect', {
            x: PAD_L, y: PAD_T, width: plotW, height: plotH,
            style: { fill: 'transparent', cursor: 'pointer' },
            onMouseMove: (e) => setHover(nearestIndex(e.clientX, e.currentTarget)),
            onMouseLeave: () => setHover(null),
            onClick: (e) => onPin(samples[nearestIndex(e.clientX, e.currentTarget)].requestId),
          }),
        ),
        hoverSample !== null
          ? h('div', { className: 'duc-charttip', style: { left: tipLeft, top: tipTop } },
              h('div', { className: 'duc-charttip-title' }, fmt.dateTime(hoverSample.timestamp)),
              h('div', null,
                `seq ${hoverSample.seq} · ${kindLabel(hoverSample)} · ${hoverSample.model ?? t('model.unknown')}`),
              h('div', null,
                hoverSample.kind === 'compaction'
                  ? t('context.markerNoInput')
                  : `${t('context.thisInput')} ${fmt.tokens(hoverSample.inputTokens)}`),
              hoverSample.kind === 'chat'
                ? h('div', null,
                    `${t('context.delta')} ${hoverSample.delta === null ? '–'
                      : `${hoverSample.delta >= 0 ? '+' : ''}${fmt.tokens(hoverSample.delta)}`}`,
                    hoverSample.missingMask > 0 ? h('span', { className: 'duc-badge', style: { marginLeft: 6 } }, t('context.missing')) : null)
                : null,
              h('div', null,
                hoverSample.contextWindow === null ? t('context.windowUnknown')
                  : `${t('context.window')} ${fmt.compact(hoverSample.contextWindow)}`),
              h('div', { className: 'duc-muted' }, t('context.clickDetail')),
            )
          : null,
      );
    }

    function sessionName(s) {
      if (s.title !== null && s.title !== undefined) return s.title;
      if (s.cwd !== null && s.cwd !== undefined) {
        const base = s.cwd.split(/[\\/]/).pop();
        if (base !== undefined && base.length > 0) return base;
      }
      return `${s.sessionId.slice(0, 16)}…`;
    }

    /** Chevron for tree expanders (rotates with aria-expanded). */
    function Chevron() {
      return h('svg', { className: 'duc-chevron', viewBox: '0 0 12 12', 'aria-hidden': 'true', focusable: 'false' },
        h('path', { d: 'M4 2l4 4-4 4', fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round' }));
    }

    /** Context diagnostics for one session, embedded in the requests page
     *  while that session is selected in the filter row — the session
     *  dropdown IS the switcher (no separate context page anymore). Owns
     *  the range / attempts state and the chart ↔ diagnostics hover state
     *  (one shared "active compaction"); the inspected request is owned by
     *  the requests page (`activeId` + `onInspect` → the right-hand drawer,
     *  the same one table rows open). */
    function ContextSessionPanel({ session, t, fmt, onTitle, activeId, onInspect }) {
      const [range, setRange] = useState(200);
      const [showAttempts, setShowAttempts] = useState(false);
      const pinnedId = activeId ?? null;
      // Shared hover index into `samples`: the chart's own hover feeds it,
      // and hovering a diagnostics row drives the chart back (two-way).
      const [hoverIndex, setHoverIndex] = useState(null);
      const detail = useLoad(
        () => [['d', api('/context', { sessionId: session.sessionId })]],
        [session.sessionId],
      );
      // A session reached through a drill-down (ledger row, inspector) has no
      // display label yet: resolve its title once from the session list (the
      // same light list the ledger loads) and hand it back so the picker
      // can show it too. Skipped when a label is already known.
      const meta = useLoad(
        () => (session.label ? [] : [['s', api('/sessions', { limit: 200, offset: 0 })]]),
        [session.sessionId, session.label],
      );
      const resolved = session.label === undefined || session.label === null
        ? ((meta.data?.s?.items ?? []).find((s) => s.sessionId === session.sessionId) ?? null)
        : null;
      const title = session.label ?? (resolved !== null ? sessionName(resolved) : null);
      // Report once per session (a ref, not effect deps: the render drive's
      // effects re-run every render).
      const reportedRef = useRef(null);
      useEffect(() => {
        if (resolved === null || typeof onTitle !== 'function' || reportedRef.current === session.sessionId) return;
        reportedRef.current = session.sessionId;
        onTitle(session.sessionId, title);
      });
      const observations = detail.data?.d?.observations ?? [];
      // Summary metrics derive from the observation series itself — ONE fetch,
      // no context-overview call; only the record total comes from the
      // server (records without observable usage are not observations).
      const chatObs = observations.filter((o) => o.kind === 'chat' && o.inputTokens !== null);
      const last = chatObs.length > 0 ? chatObs[chatObs.length - 1] : null;
      const prev = chatObs.length > 1 ? chatObs[chatObs.length - 2] : null;
      const row = {
        sessionId: session.sessionId,
        lastInput: last === null ? null : last.inputTokens,
        lastInputAt: last === null ? null : last.timestamp,
        prevInput: prev === null ? null : prev.inputTokens,
        // Signed change vs the previous chat input (after − before).
        delta: last !== null && prev !== null ? last.inputTokens - prev.inputTokens : null,
        modelSwitched: last !== null && prev !== null
          && last.model !== null && prev.model !== null && last.model !== prev.model,
        maxInput: chatObs.reduce((m, o) => Math.max(m, o.inputTokens), 0) || null,
        observedRequests: chatObs.length,
        totalRequests: detail.data?.d?.totalRequests ?? chatObs.length,
        compactions: observations.filter((o) => o.kind === 'compaction').length,
        contextWindow: observations.length > 0 ? observations[observations.length - 1].contextWindow : null,
      };
        // Delta / model-switch over the FULL chat series, computed before any
        // range slicing so the first visible point still knows its previous.
        const chatMeta = new Map();
        let prevChat = null;
        for (const o of observations) {
          if (o.kind !== 'chat' || o.inputTokens === null) continue;
          chatMeta.set(o.requestId, {
            delta: prevChat === null ? null : o.inputTokens - prevChat.inputTokens,
            switched: prevChat !== null && prevChat.model !== null && o.model !== null && o.model !== prevChat.model,
            prevModel: prevChat === null ? null : prevChat.model,
          });
          prevChat = o;
        }
        const plainMeta = { delta: null, switched: false, prevModel: null };
        const layered = showAttempts ? observations : observations.filter((o) => o.kind !== 'attempt');
        const visible = range === 0 ? layered : layered.slice(-range);
        const samples = visible.map((o) => ({ ...o, ...(chatMeta.get(o.requestId) ?? plainMeta) }));
        const inRange = (index) => (typeof index === 'number' && index >= 0 && index < samples.length ? index : null);
        const hoverSample = inRange(hoverIndex) === null ? null : samples[hoverIndex];
        // Compaction diagnostics over the full series: pair each marker with
        // the last input observed before it and the first after it. The
        // difference is after − before of two OBSERVATIONS (a reduction reads
        // negative), never a "savings" claim.
        const diag = observations.filter((o) => o.kind === 'compaction')
          .map((m) => ({ m, before: null, after: null }));
        {
          let k = 0;
          let lastInput = null;
          for (const o of observations) {
            if (o.kind === 'compaction') { diag[k].before = lastInput; k += 1; }
            else if (o.kind === 'chat' && o.inputTokens !== null) lastInput = o.inputTokens;
          }
        }
        {
          let k = diag.length - 1;
          let next = null;
          for (let i = observations.length - 1; i >= 0; i -= 1) {
            const o = observations[i];
            if (o.kind === 'compaction') { diag[k].after = next; k -= 1; }
            else if (o.kind === 'chat' && o.inputTokens !== null) next = o.inputTokens;
          }
        }
        const pinned = pinnedId === null
          ? null : observations.find((o) => o.requestId === pinnedId) ?? null;
        const ratio = row.lastInput !== null && row.contextWindow !== null
          ? row.lastInput / row.contextWindow : null;
        const num = (v) => (v === null || v === undefined ? '–' : fmt.tokens(v));
        const money = (o) => (o.costMicro === null || o.costMicro === undefined
          ? '–' : fmt.money(o.costMicro, o.costCurrency ?? 'USD'));
        const signed = (v) => (v === null ? '–' : `${v >= 0 ? '+' : ''}${fmt.tokens(v)}`);
        // The one compaction both the chart mark and the diagnostics row
        // highlight: the pinned marker wins, else the hovered one.
        const activeCompactionId = pinned !== null && pinned.kind === 'compaction' ? pinned.requestId
          : (hoverSample !== null && hoverSample.kind === 'compaction' ? hoverSample.requestId : null);
        const hoverDiag = (id) => setHoverIndex(samples.findIndex((s) => s.requestId === id) >= 0
          ? samples.findIndex((s) => s.requestId === id) : null);
        // An observation row reshaped as a ledger record, so the chart and
        // the diagnostics open the SAME inspector drawer as table rows.
        // Facts the observation lacks (finish reason, raw usage, error
        // text) stay "–" rather than being guessed; the window and the
        // per-request estimate ride along as optional rows.
        const toRecord = (o) => {
          const parts = [o.inputRaw, o.cacheRead, o.cacheWrite, o.outputTokens];
          const total = parts.every((v) => typeof v === 'number') ? parts.reduce((a, v) => a + v, 0) : null;
          return {
            requestId: o.requestId, sessionId: session.sessionId, seq: o.seq, timestamp: o.timestamp,
            provider: o.provider, model: o.model, kind: o.kind, origin: null, isSeed: 0,
            turn: null, step: o.seq, cwd: null,
            inputTokens: o.kind === 'compaction' ? null : o.inputRaw,
            outputTokens: o.outputTokens, cacheReadTokens: o.cacheRead, cacheWriteTokens: o.cacheWrite,
            reasoningTokens: null, totalTokens: total,
            firstTokenLatencyMs: o.firstTokenLatencyMs, durationMs: o.durationMs,
            finishReason: null, errorCode: o.errorCode, errorStatus: null, errorMessage: null,
            rawUsage: null, sourceEvent: null,
            contextWindow: o.contextWindow ?? null,
            delta: (chatMeta.get(o.requestId) ?? plainMeta).delta,
            costMicro: o.costMicro ?? null, costCurrency: o.costCurrency ?? null,
          };
        };
        const inspect = (id) => {
          if (typeof onInspect !== 'function') return;
          if (id === null) { onInspect(null); return; }
          const o = observations.find((x) => x.requestId === id);
          if (o !== undefined) onInspect(toRecord(o));
        };
        // Columns that would be "–" in EVERY row (no durations, no prices)
        // are dropped instead of shown empty.
        const diagRows = diag.map(({ m, before, after }) => ({
          m, before, after,
          diff: before !== null && after !== null ? after - before : null,
          afterRatio: before !== null && after !== null && before > 0 ? after / before : null,
        })).reverse();
        const showCol = {
          diff: diagRows.some((r) => r.diff !== null),
          ratio: diagRows.some((r) => r.afterRatio !== null),
          duration: diagRows.some((r) => r.m.durationMs !== null && r.m.durationMs !== undefined),
          cost: diagRows.some((r) => r.m.costMicro !== null && r.m.costMicro !== undefined),
        };
        const metric = (key, label, value, sub, title) => h('div', { key, className: 'duc-metric', title },
          h('span', { className: 'duc-metric-label' }, label),
          h('span', { className: 'duc-metric-value' }, value),
          sub ? h('span', { className: 'duc-metric-sub' }, sub) : null);
        return h(StateView, {
          loading: detail.loading, error: detail.error,
          empty: !detail.loading && observations.length === 0,
          emptyText: t('context.noUsage'),
          onRetry: detail.refresh, t,
        },
          // Header: the human title leads; the session id is secondary.
          h('div', { className: 'duc-ctx-head' },
            h('span', { className: 'duc-small duc-muted' }, t('context.selected')),
            h('h3', { className: 'duc-ctx-title', title: title ?? undefined }, title ?? session.sessionId),
            h('span', { className: 'duc-ctx-id duc-mono', title: `${t('context.sessionId')} ${session.sessionId}` }, session.sessionId)),
          // Metric strip: everything the four cards said, in one row.
          h('div', { className: 'duc-card duc-metrics' },
            metric('last', t('context.lastInput'),
              row.lastInput === null ? '–' : fmt.tokens(row.lastInput),
              row.lastInputAt === null ? null : fmt.dateTime(row.lastInputAt),
              row.lastInput === null ? undefined : fmt.int(row.lastInput)),
            // The delta is an EXACT signed integer and the sub-line names the
            // exact previous input, so a compact "+815" next to two inputs
            // that round to the same "11.9万" is no longer ambiguous.
            metric('delta', t('context.delta'), signed(row.delta),
              row.delta === null ? null : (row.modelSwitched ? t('context.modelSwitched')
                : row.prevInput === null ? null : `${t('context.prev')} ${fmt.int(row.prevInput)}`),
              row.delta === null ? undefined : `${fmt.int(row.lastInput)} − ${fmt.int(row.prevInput)}`),
            metric('max', t('context.maxInput'),
              row.maxInput === null ? '–' : fmt.tokens(row.maxInput),
              `${t('context.observed')} ${fmt.int(row.observedRequests)} / ${fmt.int(row.totalRequests)}`,
              row.maxInput === null ? undefined : fmt.int(row.maxInput)),
            metric('cmp', t('context.compactions'), fmt.int(row.compactions),
              diag.length > 0 ? fmt.dateTime(diag[diag.length - 1].m.timestamp) : null),
            metric('win', t('context.window'),
              // Loose compact for the window limit, matching the chart's
              // segment labels ("200万", not "200.0万").
              row.contextWindow === null ? t('context.noWindow') : fmt.compact(row.contextWindow),
              // A sub-1% share reads "<1%": "0%" next to a non-zero input
              // looks like a bug.
              ratio === null ? null : `${t('context.ofWindow')} ${ratio < 0.01 ? '<1%' : `${(ratio * 100).toFixed(0)}%`}`,
              row.contextWindow === null ? undefined : `${fmt.int(row.contextWindow)} · ${t('context.windowNote')}`)),
          h('div', { className: 'duc-section' },
            h('div', { className: 'duc-section-head' },
              h('h3', { className: 'duc-section-title' }, t('context.series')),
            ),
            h('div', { className: 'duc-filters' },
              h('div', { className: 'duc-seg', role: 'group' },
                [50, 200, 0].map((r) => h('button', {
                  key: r, type: 'button', 'aria-pressed': String(range === r),
                  onClick: () => setRange(r),
                }, r === 0 ? t('context.rangeAll') : t(`context.range${r}`)))),
              h('button', {
                type: 'button', className: 'duc-iconbtn', 'aria-pressed': String(showAttempts),
                onClick: () => setShowAttempts((v) => !v),
              }, t('context.attempts')),
              h('span', { className: 'duc-small duc-muted' }, t('context.showing', { shown: fmt.int(samples.length), total: fmt.int(observations.length) })),
            ),
            samples.length > 0
              ? h(ContextChart, {
                samples, t, fmt, pinnedId, onPin: inspect, hoverIndex: inRange(hoverIndex), onHover: setHoverIndex,
              })
              : h('div', { className: 'duc-state' }, t('context.noUsage')),
            samples.length > 0
              ? h('div', { className: 'duc-small duc-muted', style: { marginTop: 6 } }, t('context.chartHint'))
              : null,
            // Clicking a point opens the requests page's inspector drawer
            // (via `inspect`), never an inline card here: the old full-width
            // card pushed the diagnostics and the table off the first screen.
          ),
          diag.length > 0
            ? h('div', { className: 'duc-section' },
                h('div', { className: 'duc-section-head' },
                  h('h3', { className: 'duc-section-title' }, t('context.compactionDiag'),
                    h('span', { className: 'duc-scope', style: { marginLeft: 8 } }, t('context.compactionsCount', { n: diag.length }))),
                ),
                // The cost clause only makes sense while the cost column is shown.
                h('div', { className: 'duc-small duc-muted', style: { marginBottom: 8 } },
                  `${t('context.obsDiffNote')}${showCol.cost ? t('context.obsDiffCostNote') : ''}`),
                h('div', { className: 'duc-tablewrap' },
                  h('table', { className: 'duc-table duc-table-compact' },
                    h('thead', null, h('tr', null,
                      h('th', null, t('table.time')),
                      h('th', { className: 'num' }, t('context.beforeLast')),
                      h('th', { className: 'num' }, t('context.afterFirst')),
                      showCol.diff ? h('th', { className: 'num' }, t('context.obsDiff')) : null,
                      showCol.ratio ? h('th', { className: 'num', title: t('context.afterFirst') }, t('context.obsRatio')) : null,
                      showCol.duration ? h('th', { className: 'num' }, t('context.duration')) : null,
                      showCol.cost ? h('th', { className: 'num' }, `≈ ${t('table.cost')}`) : null,
                    )),
                    // Hovering a row lights its chart mark up (shared hover
                    // index); clicking pins it, and a mark hovered/clicked on
                    // the chart lights this row back — both directions.
                    h('tbody', null, diagRows.map(({ m, before, after, diff, afterRatio }) => {
                      const active = activeCompactionId === m.requestId;
                      return h('tr', {
                        key: m.requestId, className: 'clickable',
                        'aria-selected': active ? 'true' : 'false',
                        title: `${m.requestId}\n${t('context.clickDetail')}`,
                        onMouseEnter: () => hoverDiag(m.requestId),
                        onMouseLeave: () => setHoverIndex(null),
                        onClick: () => inspect(active ? null : m.requestId),
                      },
                        h('td', null, fmt.dateTime(m.timestamp)),
                        h('td', { className: 'num' }, num(before)),
                        h('td', { className: 'num' }, num(after)),
                        showCol.diff ? h('td', { className: 'num' }, signed(diff)) : null,
                        showCol.ratio ? h('td', { className: 'num' }, afterRatio === null ? '–' : `${(afterRatio * 100).toFixed(0)}%`) : null,
                        showCol.duration ? h('td', { className: 'num' }, fmt.ms(m.durationMs)) : null,
                        showCol.cost ? h('td', { className: 'num' }, money(m)) : null,
                      );
                    })),
                  ),
                ),
              ) : null,
        );
    }

    // -------------------------------------------------------------- dashboard

    const TABS = ['overview', 'requests', 'ledger', 'costs'];

    function DashboardView({ env }) {
      const [tab, setTab] = useState('overview');
      const [range, setRange] = useState(30);
      const [trendBy, setTrendBy] = useState('all');
      const [filters, setFilters] = useState({ page: 0 });
      const active = React.useSyncExternalStore(
        (callback) => env.locale.subscribe(callback),
        () => env.locale.getSnapshot().active,
      );
      const lang = languageOf(active);
      const t = useMemo(() => {
        const dict = DICTS[lang];
        return (key, params) => interpolate(dict[key] ?? DICTS.en[key] ?? key, params);
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [lang]);
      const fmt = useMemo(() => ({
        ...makeFormatters(active),
        money: makeMoneyFormatter(typeof active === 'string' && active.length > 0 ? active : 'en'),
      }), [active]);
      const overview = useLoad(
        () => {
          // `全部` asks the server for the whole ledger (`days=all`; the
          // bucket size follows the span); rolling windows stay daily.
          const days = trendDaysOf(range);
          const trendParams = trendBy === 'all' ? { days } : { days, by: trendBy };
          return [
            ['summary', api('/summary')],
            ['models', api('/breakdown', { by: 'model' })],
            ['trend', api('/trend', trendParams)],
            ['heat', api('/trend', { days: 182 })],
          ];
        },
        [range, trendBy],
        // Same range, different trend dimension: keep the previous chart
        // mounted until the new series arrive (stale-while-revalidate).
        { keepWhen: (prev, next) => prev[0] === next[0] },
      );
      // Windowed estimate for the overview cost card. Same endpoint and same
      // query as the costs page, so the two "30 天" (or "全部时间") figures
      // are the same number; kept in its own load so a trend-dimension click
      // (trendBy) does not refetch it. `priceRev` bumps when reference prices
      // were imported, so the card re-reads the fresh coverage at once.
      const [priceRev, setPriceRev] = useState(0);
      const costWindow = useLoad(
        () => [['costs', api('/costs', rangeParams(range))]],
        [range, priceRev],
      );
      // Interpret the trend response by ITS OWN `by` marker, never by the
      // current trendBy state: between a dimension click and the reload there
      // is one render where the old response (other shape) is still in state.
      // `granularity` / `activeDays` are read the same way, so a stale chart
      // keeps its own title until its replacement lands.
      const trendResp = overview.data?.trend ?? {};
      const trendIsAll = trendResp.by === undefined || trendResp.by === 'all';
      const overviewData = overview.data !== null && overview.data !== undefined ? {
        totals: overview.data.summary.totals,
        today: overview.data.summary.today,
        byModel: overview.data.models.rows,
        trendPoints: trendIsAll
          ? (trendResp.points ?? [])
          : (trendResp.series?.[0]?.points ?? []).map((p) => ({ ...p, requests: 0 })),
        trendSeries: trendIsAll ? null : trendResp.series,
        granularity: trendResp.granularity,
        activeDays: trendResp.activeDays,
        heatPoints: overview.data.heat.points,
        costs: overview.data.summary.costs,
        rangeCosts: costWindow.data?.costs ?? null,
      } : null;
      // Drill-down from the overview: replace the request filters wholesale
      // (a day window must never stack on a stale model filter) and switch.
      const drillRequests = (next) => {
        setFilters({ page: 0, ...next });
        setTab('requests');
      };
      // The root is the scroll container so the toolbar can be sticky over
      // scrolling content (frosted); requests/ledger get the wide 1600px
      // canvas, everything else 1440px.
      const wide = tab === 'requests' || tab === 'ledger';
      return h('div', { className: 'duc-root', 'data-wide': wide ? 'true' : 'false' },
        h('header', { className: 'duc-header' },
          env.layout !== undefined && env.layout !== null
            ? h('button', {
              type: 'button', className: 'duc-back',
              onClick: () => env.layout.selectPanel(null),
              title: t('nav.back'),
            }, '← ', t('nav.back'))
            : null,
          h('h1', { className: 'duc-title' }, t('panel.title')),
          h('div', { className: 'duc-seg', role: 'tablist' },
            TABS.map((key) => h('button', {
              key, type: 'button', role: 'tab',
              'aria-selected': tab === key,
              onClick: () => setTab(key),
            }, t(`tabs.${key}`))),
          ),
          h('div', { className: 'duc-spacer' }),
          (tab === 'overview' || tab === 'costs')
            ? h('div', { className: 'duc-seg', role: 'group', 'aria-label': t('range.label') },
              RANGES.map((days) => h('button', {
                key: days, type: 'button', 'aria-pressed': range === days,
                onClick: () => setRange(days),
              }, t(isAllRange(days) ? 'range.all' : `range.${days}`))))
            : null,
          tab === 'overview'
            ? h('button', {
              type: 'button', className: 'duc-iconbtn duc-icononly', title: t('nav.refresh'),
              onClick: () => { overview.refresh(); costWindow.refresh(); },
            }, '⟳')
            : null,
        ),
        h('main', { className: 'duc-body' },
          tab === 'overview'
            ? h(StateView, {
              loading: overview.loading, error: overview.error,
              empty: overviewData !== null && overviewData.totals.requests === 0,
              onRetry: overview.refresh, t,
            }, overviewData === null ? null : h(OverviewTab, {
              t, fmt, range, data: overviewData, trendBy, setTrendBy,
              onDrill: drillRequests, onOpenTab: setTab,
            }))
            : null,
          tab === 'requests' ? h(RequestsTab, { t, fmt, filters, setFilters }) : null,
          tab === 'ledger' ? h(LedgerTab, {
            t, fmt, onOpenSession: (sessionId) => {
              setFilters({ sessionId, page: 0 });
              setTab('requests');
            },
          }) : null,
          tab === 'costs' ? h(CostsTab, { t, fmt, range, onPriceChange: () => setPriceRev((v) => v + 1) }) : null,
        ),
      );
    }

    // ------------------------------------------------------------ panel glyph

    function PanelGlyph({ size = 16, active = false }) {
      // Miniature of the package icon (ledger page + usage bars), currentColor.
      return h('svg', {
        className: 'duc-glyph', 'data-active': active ? 'true' : 'false',
        viewBox: '0 0 64 64', width: size, height: size,
        'aria-hidden': 'true', focusable: 'false',
      },
        h('rect', { x: 10, y: 6, width: 44, height: 52, rx: 6, fill: 'currentColor', opacity: 0.18 }),
        h('rect', { x: 10, y: 6, width: 44, height: 52, rx: 6, fill: 'none', stroke: 'currentColor', 'stroke-width': 4 }),
        h('rect', { x: 21, y: 36, width: 6, height: 12, rx: 2, fill: 'currentColor', opacity: 0.55 }),
        h('rect', { x: 29, y: 30, width: 6, height: 18, rx: 2, fill: 'currentColor', opacity: 0.75 }),
        h('rect', { x: 37, y: 22, width: 6, height: 26, rx: 2, fill: 'currentColor' }),
      );
    }

    // ------------------------------------------------------------------ apply

    const inject = ['slots', 'locale'];

    function apply(ctx) {
      const offLocale = ctx.locale.register(NS, DICTS);
      ctx.effect(() => offLocale, 'usage-center: locale dictionaries');

      // Adaptive palette: probe the host theme once at boot. Themed mode
      // paints var(--token, literal) and the host switches schemes itself;
      // literal mode ships both literal schemes and lets prefers-color-scheme
      // pick (SVG paints read the matching set directly through C). The mode
      // is stamped on the style tag for remote diagnosis.
      const themed = themeTokensReachable();
      const scheme = preferredScheme();
      C = buildColors(themed, scheme);
      console.log(`dsh-usage-center: theme tokens ${themed ? `reachable — following host theme (document scheme: ${scheme})` : `unreachable — literal palette (${scheme})`}`);
      const style = document.createElement('style');
      style.dataset.plugin = 'dsh-usage-center';
      style.dataset.theme = themed ? 'on' : 'off';
      style.textContent = themed
        ? buildCss(C)
        : `${buildCss(buildColors(false, 'light'))}\n@media (prefers-color-scheme: dark){${buildCss(buildColors(false, 'dark'))}}`;
      document.head.appendChild(style);
      ctx.effect(() => () => { style.remove(); }, 'usage-center: styles');

      const panelLabel = () =>
        DICTS[languageOf(ctx.locale.getSnapshot().active)]['panel.title'];

      // Data slot: the sidebar renders the row (button, tooltip, active
      // state) from these options and wires the click to
      // ctx.layout.selectPanel('usage-center') itself.
      ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
        name: 'sidebar.panellist',
        id: 'usage-center',
        order: 40,
        label: panelLabel,
      }, PanelGlyph));

      // Keyed main panel: rendered while it is the active panel id.
      const env = { locale: ctx.locale, layout: ctx.get('layout') };
      ctx.slots.inject('main', () => ctx.slots.register({
        name: 'main',
        key: 'usage-center',
        label: panelLabel,
      }, () => h(DashboardView, { env })));
    }

    return { inject, apply };
  },
});
