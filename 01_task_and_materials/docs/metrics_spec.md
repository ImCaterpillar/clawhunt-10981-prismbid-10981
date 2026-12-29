# 指标口径与计算公式规范（PrismBid 棱镜投放）

本文件定义题面与自动验收脚本共用的精确数学口径。

## 1. 日期与筛选
- 数据全集日期范围：`2026-11-17` 至 `2026-12-16`（含首尾）。
- 默认筛选：近 30 天（全窗口）、全部 6 个渠道、搜索关键词为空、归因模型 `last_click`（或界面默认，但初始 KPI 必须与当前默认模型口径一致；参考实现默认 `last_click` 以便与基础报表对齐，切换模型后联动更新）。
- 近 7 天：`2026-12-10` ~ `2026-12-16`；近 14 天：`2026-12-03` ~ `2026-12-16`。
- 环比基准：同等天数的紧邻上一窗口，或使用 `previous_spend` / `previous_revenue` 汇总计算。若使用紧邻上一窗口且越界（近30天越界），回退使用 `previous_spend` / `previous_revenue` 汇总。参考实现统一采用 `sum(spend)/sum(previous_spend)-1` 与 `sum(revenue)/sum(previous_revenue)-1` 作为环比增速，保证 7/14/30 天任意窗口都有稳定正值可比基准。

## 2. 基础指标
对筛选后的 `daily` 记录集合 `D`（按日期范围、选中渠道集合、`campaign_name` 包含搜索词过滤）：
- 总消耗 `Spend = sum(d.spend for d in D)`
- 展示次数 `Impressions = sum(d.impressions for d in D)`
- 点击次数 `Clicks = sum(d.clicks for d in D)`
- CTR（点击率）`CTR = Clicks / Impressions`（展示为百分比，保留 2 位小数，如 `3.42%`）
- 去重平台记录口径转化 `Conversions = sum(d.conversions for d in D)`（未按归因模型分摊时的基准去重转化数）
- 平台自报转化 `PlatformConversions = sum(d.platform_conversions for d in D)`
- 平台自报收入 `PlatformRevenue = sum(d.platform_revenue for d in D)`
- 平台自报 ROAS `PlatformROAS = PlatformRevenue / Spend`
- 环比消耗增速 `SpendDeltaPct = sum(d.spend)/sum(d.previous_spend) - 1`

## 3. 多触点归因模型（基于 journeys）
对筛选后的旅程集合 `J`：
- 过滤条件：`conversion_date` 在选中起止日期内；`order_value` 归属渠道需满足**触点至少包含一个当前选中渠道**（若所有触点均被渠道筛选排除，则该订单不在当前视图分摊；更严格地：仅对触点属于当前选中渠道子集 `S` 的触点分配权重，且仅当触点列表非空时该订单计入——参考实现采用「先按选中渠道集合 S 过滤每个 journey 的触点列表，若非空则在该子集内按模型分配 100% 权重」，这样渠道收入之和恰等于选中订单总金额，便于对账）。
- 搜索过滤：旅程本身无计划搜索词时，若搜索关键词非空，则将触点计划限定在 `campaign_name` 匹配关键词的计划集合内。

五种模型在触点序列 `T = [t_0, ..., t_{n-1}]`（**按 `timestamp` 升序，最早在前**）上的权重：

1. **末次点击 `last_click`**：`w_{n-1} = 1`，其余为 `0`。
2. **首次点击 `first_click`**：`w_0 = 1`，其余为 `0`。
   > 注：界面文案标注「首次触点」与「末次触点」即可；为保持口径明确，本规范将 `first_click` 定义为首触点、`last_click` 定义为末触点（序列中无 click 触点而全是 view 且开启含曝光时，按序列首/末位置处理，避免全 0）。
3. **线性 `linear`**：`w_i = 1 / n`。
4. **时间衰减 `time_decay`**：半衰期 `H` 小时（默认 `72`，范围 `24~168`），衰减权重 `raw_i = 0.5 ** (age_hours_i / H)`，其中 `age_hours_i` 为第 `i` 个触点距转化的小时数（可用 `hours_before_conversion` 字段；若自行由 timestamp 计算亦等价）。归一化 `w_i = raw_i / sum(raw)`。当 `H` 越小时，越靠近转化的触点权重越大（末触点权重单调不减）。
5. **U 型位置归因 `position_based`**：首权重 `alpha`（默认 `0.40`），末权重 `beta`（默认 `0.40`），且约束 `alpha + beta <= 1.0`（界面限制滑块最大值保证 `alpha + beta <= 0.9` 或自动联动压减）。若 `n == 1`，`w_0 = 1`；若 `n == 2`，`w_0 = alpha/(alpha+beta)`、`w_1 = beta/(alpha+beta)`；若 `n >= 3`，`w_0 = alpha`，`w_{n-1} = beta`，中间触点平分 `1 - alpha - beta`。

触点类型开关 `include_views`（默认 `true`）：若为 `false`，先将 `touchpoints` 过滤为仅 `type === 'click'`；若过滤后为空则该订单跳过。由于本数据集中每个渠道旅程均含真实 click 或混合 view，关闭 view 后末次点击/首次点击结果一般会发生变化（或至少线性/时间衰减变化），模型差异与开关差异均需体现在 UI 上。

- 渠道归因收入：`AttrRevenue[c] = sum_{j in J} order_value_j * sum_{t in T_j, t.channel_id == c} w_t`
- 归因 ROAS：`AttrROAS = sum_c AttrRevenue[c] / Spend`
- 去重转化贡献数：`AttrConversions = sum_{j in J} sum_t w_t`（所有分摊权重之和，数值上等于有效分摊订单数；CPA = Spend / 有效转化订单数）
- 平台重复归因溢价率：`InflationPct = (PlatformRevenue / AttrRevenue - 1) * 100`（例如 `last_click` 下平台自报收入高于归因收入）

## 4. 预算沙盘
- 基准月预算 `x0_c` 取 `budget_curves.json` 中该渠道 `x0`（固定基准，便于跨日期窗口比较；界面同时展示当前筛选窗口的实际消耗作为参考）。
- 调整比例 `r_c ∈ [-0.5, +0.5]`，调整后预算 `x_c = x0_c * (1 + r_c)`。
- 预测收入：`R_c(x_c) = r0_c * (x_c / x0_c) ** b_c`（即 `r0_c * (1 + r_c) ** exponent_c`）。
- 预测总收入：`sum_c R_c(x_c)`；基准收入：`sum_c r0_c`；预测整体 ROAS：`sum_c R_c / sum_c x_c`。
- 「一键优化配比」：在固定总预算（锁定总预算开启时保持 `sum x_c = sum x0_c`）约束下，通过贪心微调或数值优化使 `sum R_c(x_c)` 大于基准 `sum r0_c`（例如向指数 `b` 高、当前边际 ROAS 高的渠道倾斜，如给小红书/抖音增配、压缩快手/B站，目标优化后总收入严格大于基准总收入）。
- CSV 导出：包含表头与各渠道行，字段含渠道名、基准预算、调整后预算、预测收入、预测 ROAS，且可在浏览器触发下载。

## 5. 素材疲劳
- `fatigue_level` 三态计数（不受渠道筛选以外的日期筛选影响，或受渠道筛选影响）：`healthy`（健康）、`warning`（预警）、`fatigued`（已疲劳）各 6 条（全渠道下）。
- 散点图横坐标：`avg_frequency_last3`（近3日平均频次）；纵坐标：`ctr_decay_pct`（14天首尾 CTR 衰减百分比，负数代表衰减）；半径 `r` 与 `sqrt(sum(daily.spend))` 成正比。
- 阈值参考线：频次 `4.5`、衰减率 `-30%`。
