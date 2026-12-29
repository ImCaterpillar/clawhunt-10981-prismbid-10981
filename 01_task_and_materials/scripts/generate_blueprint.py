# -*- coding: utf-8 -*-
"""Generate original vector design reference (SVG + high-res PNG) for PrismBid dashboard."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

OUT = Path(__file__).resolve().parents[1] / "design_refs"
OUT.mkdir(parents=True, exist_ok=True)

W, H = 1920, 1200
svg = []
svg.append(f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}" font-family="Microsoft YaHei, PingFang SC, sans-serif">')
svg.append('''<defs>
  <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#070B14"/><stop offset="1" stop-color="#0C1526"/></linearGradient>
  <linearGradient id="prism" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#22D3EE"/><stop offset="0.5" stop-color="#A78BFA"/><stop offset="1" stop-color="#FB7185"/></linearGradient>
</defs>''')
svg.append(f'<rect width="{W}" height="{H}" fill="url(#bg)"/>')


def rect(x, y, w, h, fill="#101B2E", stroke="#1E2D46", rx=14, sw=2):
    svg.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{rx}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}"/>')


def text(x, y, s, size=22, color="#E2E8F0", weight="400"):
    esc = s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
    svg.append(f'<text x="{x}" y="{y}" font-size="{size}" fill="{color}" font-weight="{weight}">{esc}</text>')


# Title & header bar
text(48, 62, "PrismBid 棱镜投放 · 设计蓝图 V2（原创矢量参考稿 / 1920×1200）", 32, "#F8FAFC", "700")
text(48, 98, "深色高密度 BI 驾驶舱 · 主题色 #22D3EE / #A78BFA / #FB7185 · 12 栏网格 · 零外部依赖", 20, "#94A3B8")
rect(40, 120, 1840, 88, fill="#0E1728")
svg.append('<polygon points="72,150 56,180 88,180" fill="none" stroke="#22D3EE" stroke-width="3"/>')
svg.append('<path d="M88,166 L140,152 M88,170 L140,166 M88,174 L140,180" stroke="url(#prism)" stroke-width="3"/>')
text(158, 166, "PrismBid 棱镜投放", 26, "#F8FAFC", "700")
text(158, 194, "全域归因决策中枢", 16, "#64748B")
for i, (label, active) in enumerate([("总览驾驶舱", True), ("多触点归因", False), ("预算调度沙盘", False), ("素材疲劳雷达", False)]):
    x = 460 + i * 180
    rect(x, 142, 164, 44, fill="#132A3D" if active else "#111C30", stroke="#22D3EE" if active else "#1E2D46", rx=10)
    text(x + 24, 171, label, 19, "#22D3EE" if active else "#94A3B8", "600")
for i, label in enumerate(["近7天 | 近14天 | 近30天", "渠道多选 Chips ×6", "搜索计划/素材", "归因模型 ▾"]):
    x = 1210 + i * 165
    rect(x, 142, 155, 44, fill="#0B1322", stroke="#253854", rx=8)
    text(x + 12, 170, label, 14, "#CBD5E1")

# KPI cards
kpis = [("总广告消耗", "¥1,712,480", "+8.4% 环比", "#22D3EE"), ("归因收入 (模型)", "¥4,312,900", "去重口径", "#A78BFA"), ("归因 ROAS", "2.52", "vs 平台 3.18", "#34D399"), ("去重转化数", "11,840", "CPA ¥144.6", "#FB7185")]
for i, (t, v, s, c) in enumerate(kpis):
    x = 40 + i * 468
    rect(x, 228, 448, 132, fill="#0F1A2E")
    rect(x, 228, 5, 132, fill=c, rx=0, stroke=c)
    text(x + 24, 264, t, 20, "#94A3B8")
    text(x + 24, 314, v, 40, "#F8FAFC", "700")
    text(x + 280, 314, s, 18, c, "600")
    svg.append(f'<polyline points="{x+24},344 {x+70},338 {x+115},342 {x+160},330 {x+205},334 {x+250},326 {x+295},330" fill="none" stroke="{c}" stroke-width="3" opacity="0.7"/>')

# Trend chart block
rect(40, 380, 1130, 420)
text(68, 422, "消耗与归因收入双轴趋势（支持 消耗/ROAS/曝光 指标切换 · 日/周粒度 · Hover 十字准星）", 22, "#E2E8F0", "600")
for gy in range(0, 5):
    yy = 470 + gy * 68
    svg.append(f'<line x1="80" y1="{yy}" x2="1130" y2="{yy}" stroke="#1B2A42" stroke-dasharray="4 6"/>')
pts_bar, pts_line = [], []
for i in range(30):
    bx = 95 + i * 34
    bh = 60 + ((i * 37) % 70) + i * 1.2
    svg.append(f'<rect x="{bx}" y="{760-bh:.0f}" width="20" height="{bh:.0f}" rx="3" fill="#22D3EE" opacity="0.35"/>')
    pts_bar.append(f"{bx+10},{730-bh*1.6:.0f}")
    pts_line.append(f"{bx+10},{690-bh*1.9:.0f}")
svg.append(f'<polyline points="{" ".join(pts_line)}" fill="none" stroke="#A78BFA" stroke-width="4"/>')

# Channel donut block
rect(1190, 380, 690, 420)
text(1218, 422, "渠道归因收入份额 vs 消耗份额", 22, "#E2E8F0", "600")
svg.append('<circle cx="1370" cy="590" r="118" fill="none" stroke="#162338" stroke-width="34"/>')
cols = ["#22D3EE", "#34D399", "#FB7185", "#60A5FA", "#FBBF24", "#A78BFA"]
import math
cum = 0.0
shares = [0.30, 0.20, 0.20, 0.13, 0.10, 0.07]
for col, sh in zip(cols, shares):
    a0 = cum * 2 * math.pi - math.pi / 2
    cum += sh
    a1 = cum * 2 * math.pi - math.pi / 2
    x0, y0 = 1370 + 118 * math.cos(a0), 590 + 118 * math.sin(a0)
    x1, y1 = 1370 + 118 * math.cos(a1), 590 + 118 * math.sin(a1)
    svg.append(f'<path d="M{x0:.1f},{y0:.1f} A118,118 0 1,1 {x1:.1f},{y1:.1f}" fill="none" stroke="{col}" stroke-width="30"/>')
for i, cname in enumerate(["巨量引擎 30.2%", "腾讯广告 20.4%", "小红书 19.8%", "百度营销 13.1%", "快手磁力 9.6%", "B站花火 6.9%"]):
    yy = 492 + i * 40
    svg.append(f'<rect x="1530" y="{yy-15}" width="16" height="16" rx="4" fill="{cols[i]}"/>')
    text(1558, yy, cname, 19, "#CBD5E1")

# Table block
rect(40, 820, 1840, 330)
text(68, 864, "渠道 / 广告计划明细表（排序、行内 Sparkline、点击下钻抽屉）", 22, "#E2E8F0", "600")
headers = ["计划名称", "渠道", "消耗", "归因收入", "ROAS", "CPA", "曝光→点击率", "转化趋势"]
for j, h in enumerate(headers):
    text(72 + j * 225, 906, h, 17, "#64748B", "600")
for r in range(4):
    yy = 932 + r * 48
    svg.append(f'<rect x="64" y="{yy-6}" width="1792" height="40" rx="8" fill="#132036" opacity="{0.9 if r%2==0 else 0.5}"/>')
    vals = ["双12直播间引流-通投", "巨量引擎", "¥228,400", "¥612,800", "2.68", "¥138", "3.42%", "↗ 上升"]
    for j, v in enumerate(vals):
        text(72 + j * 225, yy + 20, v, 17, "#E2E8F0" if j else "#F8FAFC")

svg.append('</svg>')
(OUT / "layout_blueprint.svg").write_text("\n".join(svg), encoding="utf-8")

# Render PNG with PIL for crisp preview
im = Image.new("RGB", (W, H), (7, 11, 20))
dr = ImageDraw.Draw(im)
try:
    f_title = ImageFont.truetype("msyhbd.ttc", 34)
    f_h2 = ImageFont.truetype("msyhbd.ttc", 23)
    f_body = ImageFont.truetype("msyh.ttc", 20)
    f_small = ImageFont.truetype("msyh.ttc", 16)
    f_kpi = ImageFont.truetype("msyhbd.ttc", 40)
except Exception:
    f_title = f_h2 = f_body = f_small = f_kpi = ImageFont.load_default()


def box(x, y, w, h, fill=(15, 26, 46), outline=(30, 45, 70)):
    dr.rounded_rectangle([x, y, x + w, y + h], radius=14, fill=fill, outline=outline, width=2)


dr.text((48, 32), "PrismBid 棱镜投放 · 设计蓝图 V2（原创矢量参考稿）", font=f_title, fill=(248, 250, 252))
dr.text((48, 82), "深色高密度 BI 驾驶舱 · #22D3EE / #A78BFA / #FB7185 · 12 栏网格 · 四视图切换", font=f_body, fill=(148, 163, 184))
box(40, 120, 1840, 88, (14, 23, 40))
dr.polygon([(72, 146), (56, 180), (88, 180)], outline=(34, 211, 238), width=3)
dr.text((158, 138), "PrismBid 棱镜投放", font=f_h2, fill=(248, 250, 252))
dr.text((158, 174), "全域归因决策中枢", font=f_small, fill=(100, 116, 139))
for i, (label, active) in enumerate([("总览驾驶舱", True), ("多触点归因", False), ("预算调度沙盘", False), ("素材疲劳雷达", False)]):
    x = 460 + i * 180
    box(x, 142, 164, 44, (19, 42, 61) if active else (17, 28, 48), (34, 211, 238) if active else (30, 45, 70))
    dr.text((x + 26, 153), label, font=f_body, fill=(34, 211, 238) if active else (148, 163, 184))
for i, label in enumerate(["日期快捷+自定义", "渠道多选", "搜索", "归因模型"]):
    x = 1230 + i * 160
    box(x, 142, 148, 44, (11, 19, 34), (37, 56, 84))
    dr.text((x + 14, 154), label, font=f_small, fill=(203, 213, 225))

for i, (t, v, s, c) in enumerate(kpis):
    x = 40 + i * 468
    box(x, 228, 448, 132)
    dr.rectangle([x, 228, x + 5, 360], fill=c)
    dr.text((x + 24, 244), t, font=f_body, fill=(148, 163, 184))
    dr.text((x + 24, 280), v, font=f_kpi, fill=(248, 250, 252))
    dr.text((x + 260, 298), s, font=f_small, fill=c)
    dr.line([(x + 24, 346), (x + 80, 338), (x + 140, 342), (x + 200, 330), (x + 260, 334)], fill=c, width=3)

box(40, 380, 1130, 420)
dr.text((68, 400), "消耗与归因收入双轴趋势（指标切换 · 日/周粒度 · Hover 十字准星）", font=f_h2, fill=(226, 232, 240))
for gy in range(5):
    yy = 470 + gy * 68
    dr.line([(80, yy), (1130, yy)], fill=(27, 42, 66), width=1)
line_pts = []
for i in range(30):
    bx = 95 + i * 34
    bh = 60 + ((i * 37) % 70) + i * 1.2
    dr.rectangle([bx, 760 - bh, bx + 20, 760], fill=(24, 68, 86))
    line_pts.append((bx + 10, int(680 - bh * 1.8)))
dr.line(line_pts, fill=(167, 139, 250), width=4)

box(1190, 380, 690, 420)
dr.text((1218, 400), "渠道归因收入份额 vs 消耗份额", font=f_h2, fill=(226, 232, 240))
dr.arc([1252, 472, 1488, 708], 0, 360, fill=(22, 35, 56), width=30)
ang = -90
cols_t = [(34, 211, 238), (52, 211, 153), (251, 113, 133), (96, 165, 250), (251, 191, 36), (167, 139, 250)]
for ct, sh in zip(cols_t, shares):
    ang2 = ang + sh * 360
    dr.arc([1252, 472, 1488, 708], ang, ang2 - 2, fill=ct, width=30)
    ang = ang2
for i, cname in enumerate(["巨量引擎 30.2%", "腾讯广告 20.4%", "小红书 19.8%", "百度营销 13.1%", "快手磁力 9.6%", "B站花火 6.9%"]):
    yy = 492 + i * 38
    dr.rectangle([1530, yy - 12, 1546, yy + 4], fill=cols_t[i])
    dr.text((1558, yy - 15), cname, font=f_body, fill=(203, 213, 225))

box(40, 820, 1840, 330)
dr.text((68, 842), "渠道 / 广告计划明细表（排序、行内 Sparkline、点击下钻抽屉）", font=f_h2, fill=(226, 232, 240))
headers = ["计划名称", "渠道", "消耗", "归因收入", "ROAS", "CPA", "点击率", "转化趋势"]
for j, h in enumerate(headers):
    dr.text((72 + j * 225, 888), h, font=f_small, fill=(100, 116, 139))
for r in range(4):
    yy = 920 + r * 52
    dr.rounded_rectangle([64, yy - 6, 1856, yy + 34], radius=8, fill=(19, 32, 54))
    vals = ["双12直播间引流-通投", "巨量引擎", "¥228,400", "¥612,800", "2.68", "¥138", "3.42%", "↗ 上升"]
    for j, v in enumerate(vals):
        dr.text((72 + j * 225, yy), v, font=f_body, fill=(226, 232, 240))

im.save(OUT / "layout_blueprint.png")
print("Saved blueprint SVG and PNG")
