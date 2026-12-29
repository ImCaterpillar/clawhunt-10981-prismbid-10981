# PrismBid 棱镜投放 — 参考成品（02_reference_solution）

## 1. 技术形态与依赖
- **100% 原生 HTML5 + CSS3 + ES6 JavaScript + 内联 SVG**。
- **零外部 CDN / 零网络字体 / 零外部图片 / 零第三方 JS 库**（ECharts、D3 等均未使用，断网环境完全可用）。
- 数据通过 `js/data.js`（由 `01_task_and_materials/data/*.json` 确定性打包生成，避免 `file://` 或严格 CORS 下 fetch 失败）挂载到 `window.PRISM_DATA`，同时也提供独立 JSON 副本在 `data/` 目录。

## 2. 一键启动运行

在仓库根目录运行本地 HTTP 服务：

```bash
python -m http.server 8765 --directory 02_reference_solution
```

然后在浏览器访问：`http://127.0.0.1:8765/`（推荐 Chromium / Chrome / Edge，窗口 1280×800 及以上）。

也可以双击 `index.html` 直接打开（因为使用 `js/data.js` 脚本加载而非 XHR/fetch，本地文件协议下也能正常工作；但验收与测试推荐 HTTP server 方式）。

## 3. 一键运行自动评分与验证

在仓库根目录运行（需已安装 Python `playwright` 包与本机 Chromium）：

```bash
python -X utf8 03_acceptance_rubric/score_rubric.py --url http://127.0.0.1:8765 --evidence-dir evidence
```

`score_rubric.py` 会自动启动临时 HTTP server（若未指定 `--url`）、使用 Playwright 执行真实点击、滑块拖动、模型切换、CSV 下载与抽屉/弹窗交互，核对 `rubric.json` 中的全部布尔判据并输出评分报告。

## 4. 代码结构说明

| 文件 | 职责 |
| --- | --- |
| `index.html` | 页面骨架：顶栏 4 视图导航、全局筛选栏、四个视图容器、右侧抽屉、素材详情弹窗、Toast |
| `styles.css` | 深蓝黑高密度 BI 主题、棱镜渐变点缀、卡片/表格/抽屉/弹窗/响应式样式 |
| `js/data.js` | 由数据生成器自动打包的完整业务数据（360 行日数据 + 900 条旅程 + 曲线参数 + 18 条素材） |
| `js/attribution.js` | 纯函数业务内核：5 种归因模型权重、渠道/计划收入分摊、环比与 CTR/CPA、幂函数预算响应模型与等边际收益贪心优化器 |
| `js/charts.js` | 原生 SVG 图表渲染：柱线双轴趋势+十字准星 Tooltip、Donut 环图、预算响应曲线、四象限疲劳气泡散点、双轴迷你图与创意海报 SVG 生成 |
| `js/app.js` | 应用状态机、DOM 事件绑定、表格排序与抽屉、CSV 导出、全局 `window.__PRISM__` 验收辅助接口 |

## 5. 原始需求逐条对应索引

- **视觉与品牌**：`styles.css` 定义 `#070B14` 背景 / `#0F1A2E` 卡片 / `#22D3EE` 主色 / `#A78BFA` 辅色；棱镜折射 Logo 位于顶栏左侧；四个一级 Tab 为 `data-testid="tab-overview|tab-attribution|tab-budget|tab-creative"`。
- **全局筛选**：近7天/14天/30天按钮 `data-testid="preset-7|14|30"`、自定义日期 `#date-start` `#date-end`、渠道多选 Chip `.channel-chip`、关键词 `#search-input`、归因模型 `#model-select`、重置 `#reset-filters`。
- **总览 KPI 与图表**：4 张 KPI 卡 `#kpi-spend` `#kpi-revenue` `#kpi-roas` `#kpi-cpa`（含 `data-value` 精确数值属性、环比涨跌与 SVG Sparkline）；双轴趋势 `#trend-svg`（`#metric-toggle` 切换指标、`#gran-toggle` 切换天/周、Hover 显示 `#chart-tooltip` 与 `.crosshair-line`）；渠道份额环图 `#donut-svg` 与 `#donut-legend`。
- **计划明细表**：`#campaign-table` 支持 `th.sortable[data-sort]` 排序，行点击打开右侧抽屉 `#campaign-drawer`（`Esc` 或 `#drawer-close` 关闭）。
- **多触点归因**：`.model-card[data-model]` 五模型卡片；`#halflife-slider`（24~168h，默认72）；`#pos-first-slider` / `#pos-last-slider`（首尾权重，总和 ≤90%）；`#include-views-toggle` 曝光触点开关；对比条形图 `#attr-bars`、路径长度分布 `#path-dist`、Top 路径 `#top-paths`；切换模型与顶部 `#model-select` 及总览 KPI/明细表实时联动。
- **预算沙盘**：`.budget-slider[data-channel]` 六个渠道滑块；`#budget-lock-toggle` 总预算锁定与超支告警 `#budget-warning`；`#budget-optimize` 一键等边际收益优化配比（严格保持总预算守恒且提升预测收入）；`#budget-reset` 恢复基准；`#budget-curve-svg` 响应曲线与空心/实心点位；`#budget-export-csv` 导出 `prismbid_budget_plan_*.csv`。
- **素材疲劳雷达**：三态计数胶囊 `#cnt-healthy` `#cnt-warning` `#cnt-fatigued`；四象限气泡散点 `#bubble-svg`（阈值线频次 4.5、衰减 -30%）；`.creative-filter[data-filter]` 状态过滤；点击素材卡片或气泡打开 `#creative-modal`，展示 14 天 CTR 与频次双轴图、原创 SVG 创意海报与诊断建议文案。
