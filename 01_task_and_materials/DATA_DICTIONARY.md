# 输入数据字典与来源说明

## 1. `data/campaigns_daily.json`（360 行）
字段：
- `date`：`YYYY-MM-DD`，范围 2026-11-17 ~ 2026-12-16
- `channel_id` / `channel_name`：6 个媒体渠道 ID 与中文名
- `campaign_id` / `campaign_name`：12 个广告计划（每渠道 2 个）
- `objective`：营销目标（直播转化 / 内容种草 / 表单线索 / 搜索收割 / 电商成交 / 品牌破圈）
- `impressions`：曝光量（整数）
- `clicks`：点击量（整数，CTR = clicks / impressions 约在 2.4%~4.5%）
- `landing_views`：落地页访问数
- `conversions`：真实去重口径下的归因转化数（底层真值参考）
- `platform_conversions`：媒体平台自报转化数（含跨平台重复归因，高于真实值 16%~36%）
- `spend`：当日消耗（元，保留 2 位小数）
- `revenue`：去重口径收入（元）
- `platform_revenue`：平台自报收入（元）
- `previous_spend` / `previous_revenue` / `previous_conversions`：上一对比周期同口径基线值

## 2. `data/attribution_journeys.json`（3000 笔订单旅程，总订单金额与 30 天去重总收入闭合一致）
字段：
- `journey_id`：订单旅程唯一编号（`J10000` ~ `J10899`）
- `conversion_date`：转化日期（落在 30 天窗口内）
- `order_value`：订单实付金额（元，约 299~2699 元区间）
- `touchpoints`：触点数组，按时间**从早到晚**排列（生成时已排序；使用方仍建议显式排序以保证稳健），长度 1~5：
  - `channel_id`：触点渠道
  - `campaign_id`：触点广告计划
  - `timestamp`：`YYYY-MM-DDTHH:MM:SS`
  - `type`：`click`（点击）或 `view`（曝光触达）
  - `hours_before_conversion`：距转化的小时数（浮点，越大越早）

## 3. `data/budget_curves.json`
- `curves`：6 个渠道响应曲线对象
  - `x0`：30 天全窗口基准月消耗（元）
  - `r0`：30 天全窗口基准收入（元）
  - `exponent`：幂函数边际递减指数 `b`（0.70~0.87）
  - `samples`：0.5x / 0.75x / 1.0x / 1.25x / 1.5x / 1.75x 预算下的理论收入采样（可用于曲线交叉核对）

## 4. `data/creatives_fatigue.json`（18 条）
- 每个渠道 3 条素材：`fatigue_level` 分别为 `healthy`、`warning`、`fatigued`（各 6 条）。
- `ctr_decay_pct`：14 天末日相对首日 CTR 变化百分比（疲劳素材约 -45%~-60%，预警约 -20%~-32%，健康约 -6%~+6%）。
- `avg_frequency_last3`：最近 3 日平均曝光频次（疲劳素材约 8~9，预警约 4~5，健康约 1.8~2.2）。
- `daily`：14 天逐日 `impressions, clicks, ctr, frequency, cpm, spend`。
- `palette`：用于生成原创 SVG 创意缩略海报的主题色数组（无外部图片依赖）。

## 5. 权利与授权
全部数据由 `scripts/generate_data.py` 使用固定种子 `202602163` 通过 `random.Random` 生成；渠道名称仅为行业通用平台称谓的占位场景引用，不抓取、不包含任何平台真实投放账户数据，不含个人信息、Cookie、Token 或凭证。代码、数据、设计稿统一以 MIT License 授权，允许用于 AI 模型训练、评测、微调及任意改写加工。详见 `04_source_and_license/PROVENANCE_AND_LICENSE.md`。
