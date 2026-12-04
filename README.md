# dsh-usage-center

[![CI](https://github.com/NanamiKite/dsh-usage-center/actions/workflows/ci.yml/badge.svg)](https://github.com/NanamiKite/dsh-usage-center/actions/workflows/ci.yml) [![License: GPL-3.0-or-later](https://img.shields.io/badge/License-GPL--3.0--or--later-blue.svg?style=flat)](https://github.com/NanamiKite/dsh-usage-center/blob/master/LICENSE)

DeepSeek Harness（DSH）插件：把所有会话的 LLM 用量收进一个本地 SQLite 账本，在侧栏面板里查看趋势、请求明细、会话台账与费用估算。

[安装](#安装) · [它能做什么](#它能做什么) · [文档](#文档) · [Issues](https://github.com/NanamiKite/dsh-usage-center/issues)

DSH 自带的 token 显示只覆盖当前会话。想在一天结束后看"今天总共用了多少 token""哪个模型用得最多""那次失败的调用到底报了什么错"，就需要一份跨会话、可核对的账。这个插件做的就是这件事：实时监听会话事件、启动时导入历史会话日志，把每一次模型调用归一成一条记录存进本地账本，再从账本出统计。

## 为啥要写这玩意

下午问群友DSH的token-usage哪个好用，群友说自己写。
于是乎缝合了一下功能。
顺便品一下风味国模GLM5.3的长程任务能力。

![总览](docs/images/overview.png)

## 安装

前置：DSH 桌面版（Web GUI），本机能访问 github.com。

在 DSH 的「插件」页点「添加插件」，填入仓库地址，安装后刷新页面，侧栏出现「用量中心」：

```
https://github.com/NanamiKite/dsh-usage-center
```

也可以在会话里让代理调用 `plugin_manager` 的 `install_bundle`，`target` 填同一地址。仓库地址不经过 npm 安装源，安装前宿主会先用 `git ls-remote` 探测 GitHub；升级时先卸载，再用同一地址重装。

费用估算要在配置里维护价格表，最简示例（完整格式见[配置说明](docs/CONFIGURATION.md)）：

```yaml
prices:
  - currency: USD
    effectiveFrom: '2026-11-01'
    models:
      - { provider: glm, model: glm-5.3, input: 0.5, output: 1.5, cacheRead: 0.05 }
```

价格也可以不手写：费用页的「导入参考价…」从 OpenRouter 公开价逐条确认后导入，按生效日合并进配置，导入后立即生效。

<details>
<summary><b>从源码构建</b></summary>

```sh
git clone https://github.com/NanamiKite/dsh-usage-center
cd dsh-usage-center
pnpm install
pnpm build        # 生成 lib/
```

在「添加插件」里填仓库目录的绝对路径。本地目录安装直接链接源码目录，`lib/` 必须先构建。开发与门禁见[开发指南](docs/DEVELOPMENT.md)。

</details>

## 它能做什么

- **总览**：顶栏 `7 天 / 30 天 / 90 天 / 全部` 切换区间。趋势图按区间跨度自动选桶（≤ 120 天按天、≤ 540 天按周、更长按月），「全部」覆盖整本账本；区间 KPI 条（区间合计、活跃日均、区间请求、区间失败）、今日与全部时间 KPI、费用估算卡、26 周活跃热力图与模型用量表。趋势柱、热力格、区间请求 / 失败、模型行都能点进请求页并带上筛选。
- **请求**：每次调用一行——四类 token、时长、首字延迟、结束原因、错误信息。按提供商 / 模型 / 类型 / 会话筛选，状态（完成 / 失败）、类型（重试记录）、首字延迟（> 10 s / > 30 s）三组胶囊，点行打开检查器看完整明细。选定会话后嵌入该会话的上下文诊断：逐请求输入走势、窗口分段、压缩前后对比与逐请求费用。
- **台账**：逐会话汇总，子代理归入所属对话、可展开收起，可搜索、排序。
- **费用**：按"单价 × 用量"推算（永远是估算，不是账单）。Token 覆盖率、已计价模型的费用分布、每模型一行的费用明细，窗口内跨多档单价的行标「多档」。价格可手写，也可从 OpenRouter 参考价逐条确认后导入（版本写法差异如 `claude5-5` ↔ `claude5.5` 标为归一化匹配，需手动确认）；支持每日重复的峰谷折扣窗口，可选"按首张表现价回溯估算历史"。
- **导出与对账**：CSV/JSON 导出；独立重读全部会话日志与账本逐字段对账。
- **多种取数方式**：Web 面板（中/英）、HTTP API、`/usage` 命令、`usage_center` 工具、独立 CLI。

缺失字段一律存 NULL 不冒充 0；重复导入零增量；除"导入参考价"按钮外不联网。

请求页内嵌的上下文诊断：选定会话后显示逐请求输入走势与压缩前后对比，点开任意请求看完整明细与费用。

![上下文诊断](docs/images/context-detail.png)

## 文档

- [配置说明](docs/CONFIGURATION.md) —— 全部字段、价格表格式与匹配规则、参考价导入
- [API 参考](docs/API.md) —— HTTP 端点、`/usage` 命令、Agent 工具、CLI
- [设计说明](docs/DESIGN.md) —— 数据流、存储模型、归一化与费用/上下文的派生规则
- [开发指南](docs/DEVELOPMENT.md) —— 构建与测试门禁、宿主契约的踩坑记录

## 边界

- 历史导入每次启动全量重读会话日志（`sessionQuery` 无增量信号，用幂等换性能）
- 账本只在本机 SQLite，不上传；费用是估算，与任何供应商账单无关
- 上下文观测是日志派生值（输入用量合计），不是模型侧精确计量；不做压缩阈值与剩余轮次预测

## License

GPL-3.0-or-later，见 [LICENSE](https://github.com/NanamiKite/dsh-usage-center/blob/master/LICENSE)。
