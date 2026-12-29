# 素材来源、权利与许可证说明（PROVENANCE & LICENSE）

## 一、交付物清单与原创来源

本仓库为 ClawHunt 订单 `#10981`（客户子项 `#02163`）的专属 B1 Visual Coding 题包，作品名为 **PrismBid 棱镜投放 · 全域广告投放归因与预算调度数据看板**。

| 资产类别 | 路径 | 来源与创作方式 | 许可证 |
| --- | --- | --- | --- |
| 需求文档与指标规范 | `01_task_and_materials/brief.md`、`DATA_DICTIONARY.md`、`docs/metrics_spec.md` | 基于真实广告投放运营场景脱敏改编并由本团队原创撰写 | MIT |
| 合成业务数据 | `01_task_and_materials/data/*.json`、`02_reference_solution/data/*.json` | 由本包原创脚本 `generate_data.py` 以固定种子 `202602163` 数学模拟生成，**100% 合成数据** | MIT |
| 数据生成与设计蓝图脚本 | `01_task_and_materials/scripts/*.py` | 原创 Python 代码（仅使用标准库与 Pillow 绘图库） | MIT |
| 设计蓝图参考稿 | `01_task_and_materials/design_refs/layout_blueprint.svg` / `.png` | 由原创脚本 `generate_blueprint.py` 纯代码绘制生成，**无任何第三方图片或字体素材嵌入** | MIT |
| 参考成品全部代码 | `02_reference_solution/`（`index.html`、`styles.css`、`js/*.js`） | 100% 原创手写原生 HTML5 / CSS3 / ES6 JavaScript / 内联 SVG，未复制任何第三方模板或开源代码片段 | MIT |
| 验收 Rubric 与评分脚本 | `03_acceptance_rubric/`、`verify_uniqueness.py` | 原创设计撰写 | MIT |
| 测试截图与日志 | `evidence/` | 由本机 Playwright + Chromium 对本仓库参考成品真实运行、真实交互后截取与记录 | MIT |

## 二、合规与隐私承诺

1. **不含真实生产数据**：所有消耗、曝光、点击、转化、收入、订单旅程均为伪随机算法生成，不对应任何真实企业或个人的经营数据。
2. **不含个人隐私（PII）**：数据中没有姓名、手机号、身份证号、邮箱、IP 地址、设备 ID、Cookie ID 等个人标识字段；订单编号 `J10000~J10899` 为顺序虚拟编号。
3. **不含有效凭证或密钥**：代码与数据中没有任何 API Key、Access Token、密码或私钥；页面不发起任何外网请求，不采集也不上传任何数据。
4. **无第三方无权内容**：
   - 不引用任何外部 CDN 脚本、样式表、网络字体或外部图片 URL（零外链图片、零外链脚本）；
   - 渠道名称（如巨量引擎、腾讯广告、小红书聚光、百度营销、快手磁力、B站花火）仅作为广告投放行业通用媒介名称的文字引用，用于说明业务场景，不暗示任何官方背书，也不使用其官方 Logo 或商标图形；品牌 Logo 与创意海报均为棱镜几何抽象原创图形。
5. **字体**：CSS `font-family` 仅声明操作系统本地通用系统字体回退栈（`"Segoe UI", "PingFang SC", "Microsoft YaHei", system-ui, sans-serif`），不打包、不分发任何第三方字体文件。

## 三、MIT License（完整授权文本）

MIT License

Copyright (c) 2026 PrismBid Visual Coding Task Contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

---

## 四、AI 训练与评测授权特别确认

本包作者在此明确授权：本仓库内全部需求文档、输入 JSON 数据、SVG/PNG 设计参考稿、参考成品源代码、测试脚本与截图证据，**均可自由用于人工智能模型（含大语言模型、多模态模型、代码模型）的训练、微调、强化学习、评测、蒸馏以及人工或自动化的改写、修改、再创作与商业使用**，无需另行支付许可费用或取得额外授权，仅需保留合理的来源说明。

仓库根目录另附标准 `LICENSE` 文件。
