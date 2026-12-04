# 配置说明

配置写在 DSH profile 的 `cordis.patch.yml` 中 `dsh-usage-center` 行的 `config` 段，改完保存即重载。`prices` 是账本价格表的镜像（`reconcilePriceLists`）：追加、修改、删除价格表都会同步到 `price_lists`/`prices` 表，下一次 `/costs` 按新价格重建；同一份配置重复启动无副作用。

## 字段

| 字段 | 默认 | 说明 |
|---|---|---|
| `databasePath` | `$DSH_HOME/dsh-usage-center/usage-center.db` | SQLite 文件路径 |
| `importConcurrency` | `2` | 历史导入并发（1–8） |
| `historyImport` | `true` | 启动时导入历史会话 |
| `apiPath` | `/dsh-usage-center/v1` | HTTP 查询前缀（客户端面板按默认前缀取数） |
| `prices` | — | 价格表数组，见下 |
| `costRetroactive` | `false` | 现价回溯估算：早于首张价格表的请求按首张表单价估算，界面标注"回溯估算"（近似口径）；默认关闭，历史不计价 |

## 价格表

单价均为**每 1M token**，四类分开（`input` / `output` / `cacheRead` / `cacheWrite`），缺哪类哪类不计价。

```yaml
prices:
  - name: 2026-11            # 可选，仅用于展示
    currency: USD            # ISO 4217
    effectiveFrom: '2026-11-01'   # 本地日期（YYYY-MM-DD）或 epoch ms
    models:
      - { provider: glm, model: glm-5.3, input: 0.5, output: 1.5, cacheRead: 0.05 }
      - { model: deepseek-flash, input: 0.27, output: 1.1 }   # 不写 provider 即通配
    windows:                 # 可选：每日重复的峰谷费率窗口
      - { from: '00:30', to: '16:00', multiplier: 1 }          # 常规价
      - { from: '16:00', to: '00:30', multiplier: 0.5 }        # 谷时半价（可跨零点）
    tz: Asia/Shanghai        # 可选：窗口所用 IANA 时区；缺省按配置机器时区解析并随表存储
```

生效与匹配规则：

- 任一时刻套用 `effectiveFrom` 不晚于该请求时间的**最新一张表**；早于首张表的请求不计价（除非开启 `costRetroactive`，见上）
- 表内按四档取最具体条目：**精确 provider+精确 model > 通配 provider+精确 model > 精确 provider+通配 model > 全通配**（model 精确优先于 provider 精确）
- 某类 token 有量而无价 → 该类不计价并计入未覆盖率（面板可见），绝不猜价
- `windows` 按请求时间在表声明（或解析后存储）的时区里选窗口，乘数作用于该表全部单价；跨零点合法；不在任何窗口内按原价；**窗口重叠或时区非法的表整张拒绝**
- 回溯模式的锚点 = **首张表生效时刻**的正常解析：同 `effectiveFrom` 时先入库者优先；首张表匹配不到该模型则该行不计价（不跨表拼凑条目或补类别）；缺类别照常标记
- `effectiveFrom` 严格校验：`2026-02-30`、`2026-13-01` 这类会被日历滚动的日期按非法处理（整表拒绝），不静默偏移
- 换价不改历史：调价请追加新表（新的 `effectiveFrom`），不要改旧表

## 参考价导入

价格可以手写，也可以在费用页点 **「导入参考价…」** 从 OpenRouter 公开价导入，全程显式：

1. 点按钮才会请求 `https://openrouter.ai/api/v1/models`；除此之外插件不出网
2. 弹窗把账本里的（供应商、模型）与 OpenRouter 条目分四档匹配并标注质量：**精确**（完整 id 相等，含 `provider/model` 形式；账号限定名如 `deepseek-account` 同时按首段 `deepseek` 试）> **尾段一致**（目录 id 的尾段等于本地模型名；界面标作「一致」）> **归一化**（仅版本分隔符不同，如 `claude5-5` → `claude5.5`；悬停可见换算原因，默认不勾选）> **近似**（展示名或尾段包含本地模型名）。归一化只改写"单个数字-单个数字"的连字符，普通连字符（`deepseek-flash`）、日期段（`2024-01`）、尺寸段（`4-32b`）一律不动，且要求除分隔符外主体完全对应。精确与尾段一致默认勾选，其余不勾选
3. 归一化候选先取**供应商对齐**的一组（完整 id 连命名空间可对上，含账号限定名首段）；没有对齐候选时才展示跨供应商同名候选。匹配到**多个候选**时不自动选任何一个（也不看候选顺序）：该行显示"存在多个候选，请手动选择"下拉，选定后才可勾选
4. 价格表按**本地账本（供应商、模型）** 计价，导入写入的也是本地名；价格来自不同的目录条目时（归一化或跨命名空间匹配），该行附加 `sourceModel` 记录来源目录 ID——定价引擎忽略此字段，仅作配置审计。归一化行带"待确认"标记，悬停可见 `本地名 → 目录ID` 换算，勾选后才导入
5. 只把你**勾选的行**写入配置，按生效日合并（`upsertPriceLists`，规则见[设计说明](DESIGN.md)）：同一天的表字段级覆盖，更早的日期前移基准表，其余情况新建一张全量快照；表默认 `currency: USD`，表名 `openrouter <日期>`。写入经宿主 `configEditor.edit()`，插件作用域重载后即刻生效，不用重启 DSH。账本里有早于当天的请求时，导入前会让你三选一：**自当天生效**（此前的请求不计价）、**生效日提前到最早请求那天**（历史按此表计价，前提是价格确实没变过）、**开启回溯估算**（历史按此表估算，近似口径，界面会标注）
6. 之后在 `cordis.patch.yml` 里能看到并可手工修改

OpenRouter 参考价不等于你的实际账单（订阅、渠道折扣都不反映在牌价里），它只是估算依据——界面与确认页都写明这一点。价格变动过的时段应各自配一张表。

## 数据与隐私

- 账本是本机单个 SQLite 文件（WAL 模式），删除 `databasePath` 指向的文件即清空全部数据
- 不联网、不上传；唯一的出网请求是上文的参考价按钮，且只发生在你点击之后
