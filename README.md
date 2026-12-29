# PrismBid 棱镜投放 — 全域广告投放归因与预算调度数据看板（B1 Visual Coding 题包）

> **订单编号**：ClawHunt `#10981` · 客户子项编号 `#02163`
> **题型 / 场景 / 难度**：B1 Visual Coding 数据看板 · **广告投放** · **困难**
> **产品名**：**PrismBid 棱镜投放**（副标语：*把每一笔预算，折射到真实的增长点*）
> **许可证**：MIT License（授权覆盖 AI 模型训练、评测、微调与任意改写加工，见 `04_source_and_license/PROVENANCE_AND_LICENSE.md`）

本仓库是一套完整、自包含、零外网依赖的 **B1 Visual Coding 数据看板评测题包**。它包含完整的原始委托（含三轮需求演进）、多模态输入素材（原创设计参考图 + 合成数据集 + 指标口径文档）、可直接运行的高质量参考成品、31 条严格布尔判据及自动评分脚本。

---

## 一、四部分目录与场景唯一标识

所有交付物均位于本仓库根目录，四部分结构如下：

| 目录 / 文件 | 内容 | 说明 |
| --- | --- | --- |
| **`01_task_and_materials/`** | **第 1 部分：原始需求 + 第 2 部分：输入素材** | `brief.md`（委托背景、三轮需求演进、完整交互与定量规则）、`docs/metrics_spec.md`（精确数学公式）、`DATA_DICTIONARY.md`、`design_refs/layout_blueprint.svg` 与 `layout_blueprint.png`（原创 1920×1200 矢量蓝图与高清位图）、`data/*.json`（360 行日投放数据、3000 条多触点旅程、6 渠道幂函数响应曲线参数、18 条素材 14 天疲劳数据）、`scripts/`（固定种子数据与设计图生成器） |
| **`02_reference_solution/`** | **第 3 部分：参考成品（完整可运行代码 + 构建/启动说明）** | `index.html`、`styles.css`、`js/data.js`、`js/attribution.js`（纯函数归因与预算内核）、`js/charts.js`（原生 SVG 图表库）、`js/app.js`（状态机与交互），附 `README.md` 与 `data/` 独立 JSON 副本。**零外部 CDN、零第三方框架依赖，纯原生 HTML5 + CSS3 + ES6 JS + SVG** |
| **`03_acceptance_rubric/`** | **第 4 部分：专业验收 Rubric + 自动评分脚本** | `rubric.json`（**31 条**可判定的「是/否」布尔判据，覆盖视觉 6 条、功能 16 条、定量结果 9 条）、`score_rubric.py`（Playwright 真实浏览器交互自动评分器）、`last_score_report.json`（实测满分报告） |
| **`04_source_and_license/`** | **来源追溯与授权说明** | `PROVENANCE_AND_LICENSE.md`（逐项资产来源、合成数据声明、无 PII/无凭证/无第三方侵权承诺、MIT License 全文与 AI 训练/改写授权确认） |
| `scenario_identity.json` | 本单场景唯一身份标识 | 记录 `problem_id=10981`、`scenario_code="#02163-10981"`、专属产品命名 `PrismBid 棱镜投放`、主题色 `#22D3EE`、6 条专属布局签名与单题原创声明 |
| `verify_uniqueness.py` | 唯一性与题面一致性校验脚本 | 校验 `scenario_identity.json` 与页面、`brief.md` 的品牌/场景特征一致且不属于其它模板题 |
| `evidence/` | 真实运行证据 | 6 张本次实测全新生成的 **1280×800** PNG 截图、`clean_verify.log`（31/31 全 True + 0 控制台报错 + 0 外网请求）、`score_report.json` |
| `LICENSE` | MIT License 全文 | 根目录标准许可证 |

---

## 二、验收标准逐条对应与验证命令

### 验收 1：一道完整的「广告投放·Visual Coding 数据看板·困难」题，四部分齐全放一个仓库
- **对应交付**：上述四部分目录 + `scenario_identity.json` 同置于本仓库。
- **困难复杂度来源**（真实投放数据分析复杂度，而非堆页面长度）：
  1. 基于 **3000 条多触点订单旅程**的 **5 种归因模型**实时重算（含时间衰减半衰期 H 滑块、U 型首尾权重联动约束滑块、View-through 曝光触点过滤开关），且需满足全渠道分摊收入守恒（Σw = 1）；
  2. **幂函数边际收益预算沙盘**：6 渠道独立滑块调整、总预算锁定与超支偏差告警、等边际收益贪心优化配比（保持总预算守恒并严格提升预测收入）、响应曲线基准点与调整点动态绘制、UTF-8 CSV 真实导出下载；
  3. **素材疲劳四象限诊断**：曝光频次 × 14天 CTR 衰减率气泡图、阈值象限线、三态联动过滤、14天 CTR/频次双轴走势弹窗与纯代码原创 SVG 创意海报生成；
  4. 全局日期（快捷 + 自定义起止）、6 渠道多选（含末渠道保底保护）、计划关键词防抖搜索、全局归因模型同步联动总览 KPI 与计划明细表。

### 验收 2：参考成品能在干净环境启动运行，与原始需求逐条对应，达可交付水准
- **启动方式**（无需安装任何 npm 包，无需构建步骤，Python 标准库即可）：
  ```bash
  python -m http.server 8765 --directory 02_reference_solution
  # 浏览器打开 http://127.0.0.1:8765/ （推荐 1280×800 及以上分辨率）
  ```
- **离线可用性**：所有 CSS/JS/数据均本地加载，`js/data.js` 内联数据包避免了 `file://` 或跨域 fetch 限制；自动测试已验证 `external_requests = 0`。
- **逐条对应**：`02_reference_solution/README.md` 第 5 节提供了原始需求 → DOM 选择器 / `data-testid` / 函数的完整映射表。

### 验收 3：Rubric 对视觉、功能、定量结果各有可判定（是/否）的达标条件
- `03_acceptance_rubric/rubric.json` 共 **31 条**布尔判据（要求 ≥24）：
  - **视觉 `visual`（R01–R06）**：棱镜品牌 SVG 与标题、深色 BI 主题与 `#22D3EE` 主色、4 个一级 Tab、1280×800 无横向溢出且 4 张 KPI 卡在视口内、原生 SVG 趋势柱线图与 6 扇区 Donut 环图、7 类字段明细表与行内 Sparkline。
  - **功能 `functional`（R07–R17, R23, R25, R26, R28, R31）**：近 7/14/30 天与自定义日期筛选、渠道多选与保底保护、搜索过滤、重置恢复、天/周与指标切换、十字准星与 Tooltip 显隐、环图联动筛选、ROAS 表头升降序排序、计划详情抽屉与 Esc 关闭、归因辅助面板完整性、预算一键优化守恒与恢复基准、CSV 浏览器真实下载、素材弹窗图表与诊断建议及关闭、零外网请求与零报错。
  - **定量 `quantitative`（R18–R22, R24, R27, R29, R30）**：5 种模型权重和=1 精确校验、首末触点模型收入方向反转（小红书种草渠道 First > Last、百度收割渠道 First < Last）并与总览 KPI 联动、半衰期缩短末触点权重增大、U 型首尾之和 ≤90% 约束、View-through 开关差异与平台溢价率、幂函数预算收入公式精确核对、素材 6/6/6 三态计数与气泡过滤数量、Python 独立重算末次归因总收入与 ROAS 误差 <1 元、3000 条旅程跨 5 模型分摊守恒误差 <1 元。

**一键运行自动评分并重新生成全部证据**（在仓库根目录执行，需 Python `playwright` 与 Chromium）：
```bash
python -X utf8 03_acceptance_rubric/score_rubric.py
python -X utf8 verify_uniqueness.py
```
脚本退出码 `0` 表示 **31/31 全部 True、控制台 0 报错、0 外部请求**；非 0 表示存在未通过判据，可直接用于评测候选提交（对候选提交评分时可将 `SOL_DIR` 指向候选目录）。

### 验收 4：附素材来源与授权说明（覆盖训练并允许改写）
- 详见 `04_source_and_license/PROVENANCE_AND_LICENSE.md` 与根目录 `LICENSE`。
- 所有数据由 `01_task_and_materials/scripts/generate_data.py` 以固定种子 `202602163` 纯代码合成，不含真实生产数据、个人信息或有效凭证；设计蓝图由 `generate_blueprint.py` 纯代码绘制；参考成品代码 100% 手写原创、无任何外链素材。
- 明确授权 **AI 模型训练、微调、强化学习、评测、蒸馏与任意改写加工及商业使用**。

### 验收 5：属指定场景与题型，不与其他单重复
- 本作品专为 **广告投放 / 多触点归因 / 预算边际调度 / 素材疲劳** 场景设计，场景标识 `problem_id=10981` + `#02163-10981`，产品品牌 **PrismBid 棱镜投放**、棱镜折射视觉母题与专属四视图布局均已写入 `scenario_identity.json` 并通过 `verify_uniqueness.py` 自动核验。
- `evidence/` 下全部截图均为本单代码在 Playwright 真实交互过程中全新生成，未复用任何其它订单截图。

---

## 三、本次实测验证结论（`evidence/clean_verify.log`）

- **浏览器**：Playwright + Chromium（视口 `1280×800`）
- **Rubric 布尔判据**：**31 / 31 = True**（得分率 `100%`）
- **控制台错误**：`0` 条；**页面未捕获异常 (`pageerror`)**：`0` 条；**外部网络请求**：`0` 条
- **Python 与页面数值一致性**：默认近 30 天全渠道总消耗 `¥1,853,660.37`，末次触点归因收入 `¥4,500,835.14`（与 Python 独立重算完全相等），归因 ROAS `2.4281`；平台自报重复溢价率约 `+25.5%`（末次触点口径下符合业务直觉的 16%~34% 虚增区间）。
- **证据截图**（位于 `evidence/`，均为本次运行生成）：
  1. `01_overview_dashboard.png` — 总览驾驶舱全景（4 KPI + 双轴趋势 + Donut 环图 + 明细表）
  2. `02_trend_tooltip_crosshair.png` — 趋势图鼠标悬停十字准星与数值 Tooltip 交互态
  3. `03_campaign_drawer_drilldown.png` — 计划明细点击行打开右侧详情抽屉
  4. `04_attribution_lab_linear.png` — 多触点归因实验室（线性模型 + 对比条形 + 路径分布）
  5. `05_budget_sandbox_optimized.png` — 预算沙盘「一键优化配比」后守恒与增收状态
  6. `06_creative_fatigue_radar.png` — 素材疲劳四象限气泡图与三态过滤状态
