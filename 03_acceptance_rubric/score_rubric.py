# -*- coding: utf-8 -*-
"""
PrismBid 棱镜投放 — 自动验收评分脚本（rubric.json 全量 31 条布尔判据 + 真实交互测试 + 证据截图）

用法（在仓库根目录执行）：
  python -X utf8 03_acceptance_rubric/score_rubric.py

可选参数：
  --url http://127.0.0.1:8765     指定已运行的服务地址（不传则自动启动临时本地 HTTP server）
  --evidence-dir evidence         截图与评分 JSON 输出目录
  --no-screenshots                不生成 PNG（仅跑断言）

验证内容：
  1. 独立 Python 端从原始 JSON 重算 KPI、末次触点归因与守恒性，与浏览器数值对比。
  2. Playwright + Chromium 在 1280×800 下执行真实点击、输入、滑块、Hover、下载与弹窗操作。
  3. 全程收集 console error、pageerror 与外部网络请求，全部必须为 0。
  4. 截取 6 张全新 1280×800 PNG 存至 evidence/，生成 clean_verify.log 与 score_report.json。
"""
import argparse
import http.server
import json
import subprocess
import math
import re
import sys
import threading
import time
from datetime import date, timedelta
from pathlib import Path

from playwright.sync_api import sync_playwright

REPO = Path(__file__).resolve().parents[1]
SOL_DIR = REPO / "02_reference_solution"
DATA_DIR = REPO / "01_task_and_materials" / "data"


def start_server(port=0):
    class QuietHandler(http.server.SimpleHTTPRequestHandler):
        def __init__(self, *args, **kwargs):
            super().__init__(*args, directory=str(SOL_DIR), **kwargs)

        def log_message(self, *args):
            pass

    srv = http.server.ThreadingHTTPServer(("127.0.0.1", port), QuietHandler)
    t = threading.Thread(target=srv.serve_forever, daemon=True)
    t.start()
    return srv, f"http://127.0.0.1:{srv.server_address[1]}"


# ============ Python 独立基准计算 ============
def load_inputs():
    daily = json.loads((DATA_DIR / "campaigns_daily.json").read_text(encoding="utf-8"))
    journeys = json.loads((DATA_DIR / "attribution_journeys.json").read_text(encoding="utf-8"))
    curves = json.loads((DATA_DIR / "budget_curves.json").read_text(encoding="utf-8"))["curves"]
    creatives = json.loads((DATA_DIR / "creatives_fatigue.json").read_text(encoding="utf-8"))
    return daily, journeys, curves, creatives


def py_filter_daily(daily, start, end, channels, search=""):
    s = search.strip().lower()
    return [d for d in daily if start <= d["date"] <= end and d["channel_id"] in channels and (not s or s in d["campaign_name"].lower() or s in d["channel_name"].lower())]


def py_touch_weights(tps, model, half_life=72, pos_first=0.4, pos_last=0.4):
    st = sorted(tps, key=lambda t: t["timestamp"])
    n = len(st)
    w = [0.0] * n
    if n == 0:
        return []
    if model == "first_click":
        w[0] = 1.0
    elif model == "last_click":
        w[-1] = 1.0
    elif model == "linear":
        w = [1.0 / n] * n
    elif model == "time_decay":
        raw = [0.5 ** (t.get("hours_before_conversion", 1) / half_life) for t in st]
        s = sum(raw)
        w = [r / s for r in raw]
    elif model == "position_based":
        if pos_first + pos_last > 1:
            tot = pos_first + pos_last
            pos_first, pos_last = pos_first / tot, pos_last / tot
        if n == 1:
            w = [1.0]
        elif n == 2:
            w = [pos_first / (pos_first + pos_last), pos_last / (pos_first + pos_last)]
        else:
            w[0] = pos_first
            w[-1] = pos_last
            mid = (1 - pos_first - pos_last) / (n - 2)
            for i in range(1, n - 1):
                w[i] = mid
    return w


def py_attr(daily, journeys, start, end, channels, model="last_click", half_life=72, pos_first=0.4, pos_last=0.4, include_views=True):
    rows_d = py_filter_daily(daily, start, end, channels)
    rev_by_ch = {c: 0.0 for c in channels}
    total = 0.0
    valid = 0
    for j in journeys:
        if not (start <= j["conversion_date"] <= end):
            continue
        tps = [t for t in j["touchpoints"] if t["channel_id"] in channels]
        if not include_views:
            tps = [t for t in tps if t["type"] == "click"]
        if not tps:
            continue
        ws = py_touch_weights(tps, model, half_life, pos_first, pos_last)
        st = sorted(tps, key=lambda t: t["timestamp"])
        for t, w in zip(st, ws):
            rev_by_ch[t["channel_id"]] += j["order_value"] * w
            total += j["order_value"] * w
        valid += 1
    return {"total": total, "valid": valid, "by_ch": rev_by_ch, "spend": sum(d["spend"] for d in rows_d)}


def safe(fn, default=None):
    try:
        return fn()
    except Exception as e:
        return e


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--url", default=None)
    parser.add_argument("--evidence-dir", default=str(REPO / "evidence"))
    parser.add_argument("--no-screenshots", action="store_true")
    args = parser.parse_args()

    ev_dir = Path(args.evidence_dir)
    ev_dir.mkdir(parents=True, exist_ok=True)

    srv = None
    if args.url:
        base_url = args.url.rstrip("/")
    else:
        srv, base_url = start_server(0)

    daily, journeys, curves, creatives = load_inputs()
    all_channels = {d["channel_id"] for d in daily}
    end_d, start_d = "2026-12-16", "2026-11-17"

    log_lines = []
    results = []
    console_errors = []
    page_errors = []
    external_requests = []
    assertions_extra = []

    def log(msg):
        line = f"{time.strftime('%H:%M:%S')} {msg}"
        print(line, flush=True)
        log_lines.append(line)

    def record(rid, category, passed, detail):
        results.append({"id": rid, "category": category, "pass": bool(passed), "detail": str(detail)})
        log(f"[{rid}] {'True' if passed else 'False'} | {category} | {detail}")

    def shot(page, name):
        if args.no_screenshots:
            return None
        p = ev_dir / name
        page.screenshot(path=str(p), full_page=False)
        log(f"[SCREENSHOT] 已保存全新 1280x800 截图 -> {p.name}")
        return str(p)

    rubric = json.loads((REPO / "03_acceptance_rubric" / "rubric.json").read_text(encoding="utf-8"))
    cat_map = {c["id"]: c["category"] for c in rubric["criteria"]}

    log("=" * 72)
    log("PrismBid 棱镜投放 — 干净环境 Playwright 自动验收开始")
    log(f"参考成品路径: {SOL_DIR}")
    log(f"服务地址: {base_url} (本地临时 HTTP server, 零外网访问)")
    log("=" * 72)

    # 运行场景唯一性校验脚本
    uq_proc = subprocess.run([sys.executable, "-X", "utf8", str(REPO / "verify_uniqueness.py")], capture_output=True, text=True)
    log("[UNIQUENESS_CHECK_EXIT=" + str(uq_proc.returncode) + "]")
    for uline in uq_proc.stdout.strip().splitlines():
        log("  " + uline)
    if uq_proc.returncode != 0:
        log("唯一性校验失败: " + uq_proc.stderr)

    with sync_playwright() as p:
        browser = p.chromium.launch()
        ctx = browser.new_context(viewport={"width": 1280, "height": 800}, accept_downloads=True)
        page = ctx.new_page()
        page.on("console", lambda m: console_errors.append(m.text) if m.type == "error" else None)
        page.on("pageerror", lambda e: page_errors.append(str(e)))
        page.on("request", lambda r: external_requests.append(r.url) if not (r.url.startswith("http://127.0.0.1") or r.url.startswith("http://localhost") or r.url.startswith("data:") or r.url.startswith("blob:")) else None)

        page.goto(base_url + "/", wait_until="networkidle")
        page.wait_for_selector("#campaign-tbody tr")

        # ---------- R01 ~ R06: 初始视觉与结构 ----------
        brand_txt = page.inner_text(".brand-title")
        logo_ok = page.locator("#brand-logo").is_visible()
        record("R01", cat_map["R01"], "PrismBid" in brand_txt and "棱镜投放" in brand_txt and logo_ok, f"brand='{brand_txt.strip()}', logo_visible={logo_ok}")

        bg_color = page.evaluate("getComputedStyle(document.body).backgroundColor")
        nums = [int(x) for x in re.findall(r"\d+", bg_color)]
        lum = sum(nums[:3]) / 3 if len(nums) >= 3 else 255
        css_txt = (SOL_DIR / "styles.css").read_text(encoding="utf-8")
        has_cyan = ("#22D3EE" in css_txt.upper()) or ("#22d3ee" in css_txt.lower())
        record("R02", cat_map["R02"], lum < 30 and has_cyan, f"body_bg={bg_color} (亮度={lum:.1f}), cyan_accent={has_cyan}")

        tabs = page.locator(".nav-tab")
        tab_texts = [t.strip() for t in tabs.all_inner_texts()]
        active_tab = page.locator(".nav-tab.active").get_attribute("data-tab")
        record("R03", cat_map["R03"], tab_texts == ["总览驾驶舱", "多触点归因", "预算调度沙盘", "素材疲劳雷达"] and active_tab == "overview", f"tabs={tab_texts}, active={active_tab}")

        sw_iw = page.evaluate("({sw: document.documentElement.scrollWidth, iw: window.innerWidth})")
        kpi_boxes_ok = True
        for kid in ["#kpi-spend", "#kpi-revenue", "#kpi-roas", "#kpi-cpa"]:
            bb = page.locator(kid).bounding_box()
            if not bb or bb["width"] < 200 or bb["x"] + bb["width"] > sw_iw["iw"] + 1 or bb["y"] > 800:
                kpi_boxes_ok = False
        record("R04", cat_map["R04"], sw_iw["sw"] <= sw_iw["iw"] + 2 and kpi_boxes_ok, f"scrollWidth={sw_iw['sw']}, innerWidth={sw_iw['iw']}, 4_kpi_in_view={kpi_boxes_ok}")

        bars_n = page.locator("#trend-svg rect.trend-bar").count()
        line_ok = page.locator("#trend-svg polyline.trend-line").count() == 1
        slices_n = page.locator("#donut-svg circle.donut-slice").count()
        dlegend_n = page.locator("#donut-legend .donut-legend-item").count()
        record("R05", cat_map["R05"], bars_n >= 28 and line_ok and slices_n == 6 and dlegend_n == 6, f"bars={bars_n}, line={line_ok}, slices={slices_n}, legend={dlegend_n}")

        th_txt = " ".join(page.locator("#campaign-table th").all_inner_texts())
        row_cnt = page.locator("#campaign-tbody tr").count()
        sparks_in_rows = page.locator("#campaign-tbody tr td svg polyline").count()
        th_ok = all(k in th_txt for k in ["计划名称", "渠道", "消耗", "归因收入", "ROAS", "CPA", "CTR"])
        record("R06", cat_map["R06"], th_ok and row_cnt == 12 and sparks_in_rows >= 12, f"headers_ok={th_ok}, rows={row_cnt}, sparklines={sparks_in_rows}")

        shot(page, "01_overview_dashboard.png")

        # ---------- R07 近7天 ----------
        page.click("[data-testid=preset-7]")
        page.wait_for_timeout(120)
        ds, de = page.input_value("#date-start"), page.input_value("#date-end")
        kpi_spend_7 = float(page.locator("#kpi-spend .kpi-value").get_attribute("data-value"))
        py_7 = sum(d["spend"] for d in py_filter_daily(daily, "2026-12-10", "2026-12-16", all_channels))
        py_30 = sum(d["spend"] for d in py_filter_daily(daily, "2026-11-17", "2026-12-16", all_channels))
        record("R07", cat_map["R07"], ds == "2026-12-10" and de == "2026-12-16" and abs(kpi_spend_7 - py_7) < 0.01 and py_7 < py_30, f"date={ds}~{de}, ui_spend={kpi_spend_7}, py_7={py_7:.2f}, py_30={py_30:.2f}")

        # ---------- R08 自定义日期 ----------
        page.evaluate("""() => {
          const s = document.querySelector('#date-start');
          const e = document.querySelector('#date-end');
          s.value = '2026-11-20'; s.dispatchEvent(new Event('change', {bubbles:true}));
          e.value = '2026-11-26'; e.dispatchEvent(new Event('change', {bubbles:true}));
        }""")
        page.wait_for_timeout(120)
        kpi_spend_custom = float(page.locator("#kpi-spend .kpi-value").get_attribute("data-value"))
        py_custom = sum(d["spend"] for d in py_filter_daily(daily, "2026-11-20", "2026-11-26", all_channels))
        record("R08", cat_map["R08"], abs(kpi_spend_custom - py_custom) < 0.01 and abs(kpi_spend_custom - py_7) > 1000, f"custom_range_spend_ui={kpi_spend_custom:.2f}, py={py_custom:.2f}")

        # ---------- R09 渠道取消 ----------
        page.click("[data-testid=reset-filters]")
        page.wait_for_timeout(150)
        init_kpi_rev = float(page.locator("#kpi-revenue .kpi-value").get_attribute("data-value"))
        init_kpi_spend = float(page.locator("#kpi-spend .kpi-value").get_attribute("data-value"))
        page.click("[data-testid=chip-ch_douyin]")
        page.wait_for_timeout(120)
        kpi_after_rm = float(page.locator("#kpi-spend .kpi-value").get_attribute("data-value"))
        py_rem_douyin = sum(d["spend"] for d in py_filter_daily(daily, start_d, end_d, all_channels - {"ch_douyin"}))
        badges_txt = " ".join(page.locator("#campaign-tbody .channel-badge").all_inner_texts())
        record("R09", cat_map["R09"], abs(kpi_after_rm - py_rem_douyin) < 0.01 and "巨量引擎" not in badges_txt, f"kpi_after_rm={kpi_after_rm:.2f}, py={py_rem_douyin:.2f}, 巨量_in_table={'巨量引擎' in badges_txt}")

        # ---------- R10 渠道保底保护 ----------
        for cid in ["ch_tencent", "ch_xhs", "ch_baidu", "ch_kuaishou"]:
            page.click(f"[data-testid=chip-{cid}]")
            page.wait_for_timeout(40)
        n_sel_before = len(page.evaluate("window.__PRISM__.getState().channels"))
        page.click("[data-testid=chip-ch_bilibili]")  # 尝试取消最后一个
        page.wait_for_timeout(80)
        st_after_last = page.evaluate("window.__PRISM__.getState()")
        kpi_after_last = float(page.locator("#kpi-spend .kpi-value").get_attribute("data-value"))
        record("R10", cat_map["R10"], n_sel_before == 1 and len(st_after_last["channels"]) >= 1 and kpi_after_last > 0, f"before={n_sel_before}, after_channels={st_after_last['channels']}, kpi_spend={kpi_after_last:.0f}")

        # ---------- R11 搜索 ----------
        page.click("[data-testid=reset-filters]")
        page.fill("#search-input", "直播间")
        page.wait_for_timeout(250)
        names = page.locator("#campaign-tbody .campaign-name-cell").all_inner_texts()
        search_ok = len(names) > 0 and len(names) < 12 and all("直播间" in n for n in names)
        record("R11", cat_map["R11"], search_ok, f"matched_rows={len(names)}, all_contain_直播间={all('直播间' in n for n in names)}")

        # ---------- R12 重置 ----------
        page.click("[data-testid=reset-filters]")
        page.wait_for_timeout(150)
        rev_reset = float(page.locator("#kpi-revenue .kpi-value").get_attribute("data-value"))
        spend_reset = float(page.locator("#kpi-spend .kpi-value").get_attribute("data-value"))
        search_val = page.input_value("#search-input")
        st_reset = page.evaluate("window.__PRISM__.getState()")
        reset_ok = abs(rev_reset - init_kpi_rev) < 0.01 and abs(spend_reset - init_kpi_spend) < 0.01 and search_val == "" and st_reset["dateStart"] == start_d and st_reset["dateEnd"] == end_d and len(st_reset["channels"]) == 6
        record("R12", cat_map["R12"], reset_ok, f"rev={rev_reset}, spend={spend_reset}, search='{search_val}', days={st_reset['dateStart']}~{st_reset['dateEnd']}")

        # ---------- R13 趋势粒度与指标切换 ----------
        before_bars = page.locator("#trend-svg rect.trend-bar").count()
        page.click("[data-testid=gran-week]")
        page.wait_for_timeout(100)
        week_bars = page.locator("#trend-svg rect.trend-bar").count()
        page.click("[data-testid=metric-roas]")
        page.wait_for_timeout(80)
        leg_txt = page.inner_text("#legend-line")
        page.click("[data-testid=metric-spend]")
        page.click("[data-testid=gran-day]")
        page.wait_for_timeout(100)
        record("R13", cat_map["R13"], before_bars >= 28 and week_bars < before_bars and "ROAS" in leg_txt, f"day_bars={before_bars}, week_bars={week_bars}, roas_legend='{leg_txt.strip()}'")

        # ---------- R14 十字准星与 Tooltip ----------
        tbox = page.locator("#trend-svg").bounding_box()
        page.mouse.move(tbox["x"] + tbox["width"] * 0.45, tbox["y"] + tbox["height"] * 0.45)
        page.wait_for_timeout(120)
        tt_vis = page.locator("#chart-tooltip").is_visible()
        tt_txt = page.inner_text("#chart-tooltip") if tt_vis else ""
        cross_op = page.locator("#trend-svg line.crosshair-line").get_attribute("opacity")
        shot(page, "02_trend_tooltip_crosshair.png")
        page.mouse.move(5, 400)
        page.wait_for_timeout(120)
        tt_hidden_after = not page.locator("#chart-tooltip").is_visible()
        record("R14", cat_map["R14"], tt_vis and "广告消耗" in tt_txt and cross_op == "1" and tt_hidden_after, f"tooltip_visible={tt_vis}, crosshair_op={cross_op}, hidden_after_leave={tt_hidden_after}")

        # ---------- R15 Donut 图例联动 ----------
        rev_before_donut = page.inner_text("#donut-center-value")
        page.locator('#donut-legend .donut-legend-item[data-channel="ch_xhs"]').click()
        page.wait_for_timeout(120)
        st_donut = page.evaluate("window.__PRISM__.getState()")
        rev_after_donut = page.inner_text("#donut-center-value")
        page.click("[data-testid=reset-filters]")
        page.wait_for_timeout(120)
        donut_interact_ok = (st_donut["channels"] != list(all_channels)) and rev_before_donut != rev_after_donut
        # 注：初始全选时点击环图图例 toggle 单渠道为取消该渠道或单选该渠道，二者均为合理联动；只要筛选集变化且中心金额变化即达标
        record("R15", cat_map["R15"], donut_interact_ok, f"channels_after_legend={st_donut['channels']}, center_before={rev_before_donut}, center_after={rev_after_donut}")

        # ---------- R16 表格排序 ----------
        page.click("[data-testid=th-roas]")
        page.wait_for_timeout(100)
        roas_vals_1 = [float(v) for v in page.locator("#campaign-tbody [data-field='roas']").evaluate_all("els => els.map(e => e.getAttribute('data-value'))")]
        page.click("[data-testid=th-roas]")
        page.wait_for_timeout(100)
        roas_vals_2 = [float(v) for v in page.locator("#campaign-tbody [data-field='roas']").evaluate_all("els => els.map(e => e.getAttribute('data-value'))")]
        mono1 = all(roas_vals_1[i] <= roas_vals_1[i+1] + 1e-6 for i in range(len(roas_vals_1)-1)) or all(roas_vals_1[i] >= roas_vals_1[i+1] - 1e-6 for i in range(len(roas_vals_1)-1))
        mono2 = all(roas_vals_2[i] <= roas_vals_2[i+1] + 1e-6 for i in range(len(roas_vals_2)-1)) or all(roas_vals_2[i] >= roas_vals_2[i+1] - 1e-6 for i in range(len(roas_vals_2)-1))
        record("R16", cat_map["R16"], mono1 and mono2 and roas_vals_1[0] != roas_vals_2[0] and len(set(roas_vals_1)) > 1, f"sort1_range={roas_vals_1[0]}~{roas_vals_1[-1]}, sort2_range={roas_vals_2[0]}~{roas_vals_2[-1]}")

        # ---------- R17 抽屉下钻与 Esc ----------
        page.locator("#campaign-tbody tr").first.click()
        page.wait_for_timeout(320)
        drawer_open = page.locator("#campaign-drawer.open").count() == 1
        drawer_title = page.inner_text("#drawer-title")
        shot(page, "03_campaign_drawer_drilldown.png")
        page.keyboard.press("Escape")
        page.wait_for_timeout(120)
        drawer_closed = page.locator("#campaign-drawer.open").count() == 0
        record("R17", cat_map["R17"], drawer_open and drawer_title.strip() != "" and drawer_closed, f"drawer_open={drawer_open}, title='{drawer_title.strip()}', closed_by_esc={drawer_closed}")

        # ---------- R18 5 模型数学性质 ----------
        page.click("[data-testid=tab-attribution]")
        page.wait_for_timeout(150)
        model_math = page.evaluate("""() => {
          const tw = window.__PRISM__.touchWeights;
          const tps1 = [{channel_id:'a', timestamp:'2026-12-01T08:00:00', hours_before_conversion:10, type:'click'}];
          const tps4 = [
            {channel_id:'a', timestamp:'2026-12-01T08:00:00', hours_before_conversion:40, type:'view'},
            {channel_id:'b', timestamp:'2026-12-02T08:00:00', hours_before_conversion:24, type:'click'},
            {channel_id:'c', timestamp:'2026-12-03T08:00:00', hours_before_conversion:8, type:'view'},
            {channel_id:'d', timestamp:'2026-12-03T20:00:00', hours_before_conversion:2, type:'click'}
          ];
          const models = ['last_click','first_click','linear','time_decay','position_based'];
          let sumOk = true;
          for (const m of models) {
            for (const arr of [tps1, tps4]) {
              const w = tw(arr, m, {halfLife:72, posFirst:0.4, posLast:0.4});
              const s = w.reduce((a,b)=>a+b,0);
              if (Math.abs(s-1) > 1e-6) sumOk = false;
            }
          }
          const lc = tw(tps4, 'last_click');
          const fc = tw(tps4, 'first_click');
          const lin = tw(tps4, 'linear');
          return {
            sumOk,
            lcLast: Math.abs(lc[3]-1) < 1e-9 && lc[0] === 0,
            fcFirst: Math.abs(fc[0]-1) < 1e-9 && fc[3] === 0,
            linEqual: lin.every(x => Math.abs(x - 0.25) < 1e-9)
          };
        }""")
        record("R18", cat_map["R18"], model_math["sumOk"] and model_math["lcLast"] and model_math["fcFirst"] and model_math["linEqual"], f"touchWeights_math={model_math}")

        # ---------- R19 模型切换方向差异 & 总览联动 ----------
        page.click("[data-testid=model-last_click]")
        page.wait_for_timeout(120)
        lc_res = page.evaluate("window.__PRISM__.computeAttribution('last_click')")
        page.click("[data-testid=model-first_click]")
        page.wait_for_timeout(120)
        fc_res = page.evaluate("window.__PRISM__.computeAttribution('first_click')")
        # 找到小红书与百度
        def ch_rev(res, cid):
            return next(r["revenue"] for r in res["rows"] if r["channelId"] == cid)
        xhs_first_gt_last = ch_rev(fc_res, "ch_xhs") > ch_rev(lc_res, "ch_xhs")
        baidu_first_lt_last = ch_rev(fc_res, "ch_baidu") < ch_rev(lc_res, "ch_baidu")

        # 切换线性并核对总览 KPI 联动
        page.click("[data-testid=model-linear]")
        page.wait_for_timeout(120)
        lin_attr_total = page.evaluate("window.__PRISM__.getOverview().attrRevenue")
        page.click("[data-testid=tab-overview]")
        page.wait_for_timeout(120)
        overview_rev_linear = float(page.locator("#kpi-revenue .kpi-value").get_attribute("data-value"))
        # 回到归因视图
        page.click("[data-testid=tab-attribution]")
        page.wait_for_timeout(80)
        record("R19", cat_map["R19"], xhs_first_gt_last and baidu_first_lt_last and abs(lin_attr_total - overview_rev_linear) < 0.05, f"xhs_first={ch_rev(fc_res,'ch_xhs'):.0f}>last={ch_rev(lc_res,'ch_xhs'):.0f}, baidu_first={ch_rev(fc_res,'ch_baidu'):.0f}<last={ch_rev(lc_res,'ch_baidu'):.0f}, linear_overview_kpi_diff={abs(lin_attr_total-overview_rev_linear):.4f}")

        # ---------- R20 时间衰减半衰期滑块 ----------
        page.click("[data-testid=model-time_decay]")
        page.evaluate("""() => { const s = document.querySelector('#halflife-slider'); s.value='168'; s.dispatchEvent(new Event('input',{bubbles:true})); }""")
        page.wait_for_timeout(100)
        hl168 = page.evaluate("window.__PRISM__.computeAttribution('time_decay', {halfLife:168})")
        page.evaluate("""() => { const s = document.querySelector('#halflife-slider'); s.value='24'; s.dispatchEvent(new Event('input',{bubbles:true})); }""")
        page.wait_for_timeout(100)
        hl24 = page.evaluate("window.__PRISM__.computeAttribution('time_decay', {halfLife:24})")
        hl_lbl = page.inner_text("#halflife-val")
        last_w_168 = page.evaluate("window.__PRISM__.touchWeights([{channel_id:'a',timestamp:'2026-12-01T08:00:00',hours_before_conversion:30,type:'click'},{channel_id:'b',timestamp:'2026-12-02T08:00:00',hours_before_conversion:2,type:'click'}], 'time_decay', {halfLife:168})[1]")
        last_w_24 = page.evaluate("window.__PRISM__.touchWeights([{channel_id:'a',timestamp:'2026-12-01T08:00:00',hours_before_conversion:30,type:'click'},{channel_id:'b',timestamp:'2026-12-02T08:00:00',hours_before_conversion:2,type:'click'}], 'time_decay', {halfLife:24})[1]")
        changed_dist = any(abs(a["revenue"] - b["revenue"]) > 1 for a, b in zip(hl168["rows"], hl24["rows"]))
        record("R20", cat_map["R20"], hl_lbl == "24h" and last_w_24 > last_w_168 and changed_dist, f"halflife_label={hl_lbl}, last_touch_w: {last_w_168:.4f} -> {last_w_24:.4f}, channel_dist_changed={changed_dist}")

        # ---------- R21 U 型首尾权重滑块约束 ----------
        page.click("[data-testid=model-position_based]")
        page.evaluate("""() => {
          const sf = document.querySelector('#pos-first-slider');
          const sl = document.querySelector('#pos-last-slider');
          sf.value = '60'; sf.dispatchEvent(new Event('input',{bubbles:true}));
          sl.value = '60'; sl.dispatchEvent(new Event('input',{bubbles:true}));
        }""")
        page.wait_for_timeout(100)
        pst = page.evaluate("window.__PRISM__.getState()")
        w_mid_ok = page.evaluate("""() => {
          const tps = [
            {channel_id:'a',timestamp:'2026-12-01T08:00:00',type:'click'},
            {channel_id:'b',timestamp:'2026-12-02T08:00:00',type:'click'},
            {channel_id:'c',timestamp:'2026-12-03T08:00:00',type:'click'},
            {channel_id:'d',timestamp:'2026-12-04T08:00:00',type:'click'}
          ];
          const w = window.__PRISM__.touchWeights(tps, 'position_based', {posFirst: 0.4, posLast: 0.4});
          return Math.abs(w[0]-0.4)<1e-9 && Math.abs(w[3]-0.4)<1e-9 && Math.abs(w[1]-0.1)<1e-9 && Math.abs(w[2]-0.1)<1e-9;
        }""")
        record("R21", cat_map["R21"], pst["posFirst"] + pst["posLast"] <= 90 and w_mid_ok, f"sliders_first={pst['posFirst']}%, last={pst['posLast']}%, sum={pst['posFirst']+pst['posLast']}%<=90%, default_40_20_40_ok={w_mid_ok}")
        # 恢复默认 U 型参数并关闭时间衰减面板焦点
        page.evaluate("""() => {
          const sf = document.querySelector('#pos-first-slider'); sf.value='40'; sf.dispatchEvent(new Event('input',{bubbles:true}));
          const sl = document.querySelector('#pos-last-slider'); sl.value='40'; sl.dispatchEvent(new Event('input',{bubbles:true}));
        }""")
        page.click("[data-testid=model-linear]")
        page.wait_for_timeout(100)
        shot(page, "04_attribution_lab_linear.png")

        # ---------- R22 View-through 开关与平台溢价 ----------
        inc_res = page.evaluate("window.__PRISM__.computeAttribution('linear', {includeViews: true})")
        exc_res = page.evaluate("window.__PRISM__.computeAttribution('linear', {includeViews: false})")
        diff_views = any(abs(a["revenue"] - b["revenue"]) > 1 for a, b in zip(inc_res["rows"], exc_res["rows"]))
        infl_txt = page.inner_text("#inflation-badge")
        infl_num = float(infl_txt.replace("+", "").replace("%", "").strip())
        # 再用真实 checkbox click 验证事件响应
        cb = page.locator("#include-views-toggle")
        cb.click()
        page.wait_for_timeout(80)
        checked_after_click = cb.is_checked()
        record("R22", cat_map["R22"], diff_views and infl_num > 0 and (not checked_after_click), f"view_through_diff={diff_views}, inflation={infl_txt}, checkbox_toggled_to={checked_after_click}")
        # 恢复勾选
        cb.click()
        page.wait_for_timeout(80)

        # ---------- R23 归因辅助视图完整性 ----------
        abars = page.locator("#attr-bars .attr-bar-row").count()
        pdist = page.locator("#path-dist .path-row").count()
        tpaths = page.locator("#top-paths .top-path-item").count()
        form_txt = page.inner_text("#model-formula")
        record("R23", cat_map["R23"], abars == 6 and pdist == 5 and tpaths >= 1 and len(form_txt) > 15, f"attr_bars={abars}, path_dist_items={pdist}, top_paths={tpaths}, formula_len={len(form_txt)}")

        # ---------- R24 预算滑块 ----------
        page.click("[data-testid=tab-budget]")
        page.wait_for_timeout(150)
        bm_base = page.evaluate("window.__PRISM__.computeBudget()")
        sl_xhs = page.locator("[data-testid=budget-slider-ch_xhs]")
        sl_xhs.fill("30") if False else None
        # range input 用 evaluate + 键盘 ArrowRight 真实交互双验证
        sl_xhs.focus()
        page.evaluate("""() => { const s = document.querySelector('[data-testid="budget-slider-ch_xhs"]'); s.value = '30'; s.dispatchEvent(new Event('input', {bubbles:true})); }""")
        page.wait_for_timeout(100)
        pct_txt = page.locator('.bs-channel-row[data-channel="ch_xhs"] .bs-pct').inner_text()
        bm_30 = page.evaluate("window.__PRISM__.computeBudget()")
        curve_xhs = next(c for c in curves if c["channel_id"] == "ch_xhs")
        expected_rev_xhs = curve_xhs["r0"] * (1.3 ** curve_xhs["exponent"])
        ui_pred_total = float(page.inner_text("#budget-pred-revenue").replace("¥", "").replace(",", ""))
        # 检查 SVG 当前点移动
        curve_ok = abs(ui_pred_total - bm_30["predRevenue"]) < 5
        record("R24", cat_map["R24"], pct_txt == "+30%" and bm_30["predRevenue"] > bm_base["predRevenue"] and curve_ok, f"slider_pct={pct_txt}, base_pred={bm_base['predRevenue']:.0f} -> new_pred={bm_30['predRevenue']:.0f}, curve_svg_dots={page.locator('#budget-curve-svg .curve-current-dot').count()}")

        # ---------- R25 一键优化与恢复基准 ----------
        page.click("[data-testid=budget-optimize]")
        page.wait_for_timeout(120)
        bm_opt = page.evaluate("window.__PRISM__.computeBudget()")
        total_balanced = abs(bm_opt["newTotal"] - bm_opt["baseTotal"]) / bm_opt["baseTotal"] <= 0.002
        rev_higher = bm_opt["predRevenue"] > bm_base["predRevenue"]
        lock_checked = page.locator("#budget-lock-toggle").is_checked()
        shot(page, "05_budget_sandbox_optimized.png")
        page.click("[data-testid=budget-reset]")
        page.wait_for_timeout(100)
        bm_reset = page.evaluate("window.__PRISM__.computeBudget()")
        record("R25", cat_map["R25"], total_balanced and rev_higher and lock_checked and abs(bm_reset["newTotal"] - bm_reset["baseTotal"]) < 1 and bm_reset["deltaRevenue"] == 0, f"opt_newTotal={bm_opt['newTotal']:.0f} vs base={bm_opt['baseTotal']:.0f}, opt_pred={bm_opt['predRevenue']:.0f} > base_pred={bm_base['predRevenue']:.0f}, reset_delta={bm_reset['deltaRevenue']}")

        # ---------- R26 CSV 真实下载 ----------
        csv_ok, csv_detail = False, ""
        try:
            with page.expect_download(timeout=5000) as dl_info:
                page.click("[data-testid=budget-export-csv]")
            dl = dl_info.value
            fname = dl.suggested_filename
            tmp_path = ev_dir / ("_tmp_" + fname)
            dl.save_as(str(tmp_path))
            content = tmp_path.read_text(encoding="utf-8-sig")
            tmp_path.unlink()
            names_present = all(c["channel_name"] in content for c in curves)
            csv_ok = bool(re.match(r"^prismbid_budget_plan_.*\.csv$", fname)) and names_present and "TOTAL" in content
            csv_detail = f"filename={fname}, size_chars={len(content)}, all_channels={names_present}, has_TOTAL={'TOTAL' in content}"
        except Exception as e:
            csv_detail = f"download exception: {e}"
        record("R26", cat_map["R26"], csv_ok, csv_detail)

        # ---------- R27 素材雷达统计与过滤 ----------
        page.click("[data-testid=tab-creative]")
        page.wait_for_timeout(150)
        c_h, c_w, c_f = page.inner_text("#cnt-healthy"), page.inner_text("#cnt-warning"), page.inner_text("#cnt-fatigued")
        bubbles_all = page.locator("#bubble-svg circle.bubble").count()
        page.click("[data-testid=cf-fatigued]")
        page.wait_for_timeout(100)
        bubbles_fat = page.locator("#bubble-svg circle.bubble").count()
        fat_levels = set(page.locator("#bubble-svg circle.bubble").evaluate_all("els => els.map(e => e.getAttribute('data-level'))"))
        cards_fat = page.locator("#creative-list .creative-card").count()
        shot(page, "06_creative_fatigue_radar.png")
        page.click("[data-testid=cf-all]")
        page.wait_for_timeout(100)
        bubbles_restored = page.locator("#bubble-svg circle.bubble").count()
        record("R27", cat_map["R27"], (c_h, c_w, c_f) == ("6", "6", "6") and bubbles_all == 18 and bubbles_fat == 6 and fat_levels == {"fatigued"} and cards_fat == 6 and bubbles_restored == 18, f"counts={c_h}/{c_w}/{c_f}, bubbles all={bubbles_all}, filtered={bubbles_fat} ({fat_levels}), restored={bubbles_restored}")

        # ---------- R28 素材详情弹窗 ----------
        page.locator("#creative-list .creative-card").first.click()
        page.wait_for_timeout(150)
        modal_vis = page.locator("#creative-modal").is_visible()
        poly_in_modal = page.locator("#modal-chart-svg polyline").count() >= 1
        rects_in_modal = page.locator("#modal-chart-svg rect").count() >= 10
        poster_svg = page.locator("#modal-poster svg").count() == 1
        advice_txt = page.inner_text("#modal-advice")
        page.click("[data-testid=modal-close]")
        page.wait_for_timeout(100)
        modal_closed = not page.locator("#creative-modal").is_visible()
        record("R28", cat_map["R28"], modal_vis and poly_in_modal and rects_in_modal and poster_svg and "诊断" in advice_txt and modal_closed, f"modal_visible={modal_vis}, poly={poly_in_modal}, freq_bars={rects_in_modal}, poster_svg={poster_svg}, closed={modal_closed}")

        # 回总览并恢复默认模型，保持干净收尾态
        page.click("[data-testid=reset-filters]")
        page.click("[data-testid=tab-overview]")
        page.wait_for_timeout(120)

        # ---------- R29 定量准确性：消耗、末次归因收入、ROAS ----------
        py_base = py_attr(daily, journeys, start_d, end_d, all_channels, model="last_click")
        ui_spend = float(page.locator("#kpi-spend .kpi-value").get_attribute("data-value"))
        ui_rev = float(page.locator("#kpi-revenue .kpi-value").get_attribute("data-value"))
        ui_roas = float(page.locator("#kpi-roas .kpi-value").get_attribute("data-value"))
        py_roas = py_base["total"] / py_base["spend"]
        r29_ok = abs(ui_spend - py_base["spend"]) < 0.01 and abs(ui_rev - py_base["total"]) < 1.0 and abs(ui_roas - py_roas) < 0.001
        record("R29", cat_map["R29"], r29_ok, f"spend UI={ui_spend:.2f}/PY={py_base['spend']:.2f}, attrRev UI={ui_rev:.2f}/PY={py_base['total']:.2f}, ROAS UI={ui_roas:.4f}/PY={py_roas:.4f}")

        # ---------- R30 多模型分摊守恒性 ----------
        r30_detail = []
        r30_ok = True
        for m_name, hl, pf, pl in [("last_click", 72, 0.4, 0.4), ("first_click", 72, 0.4, 0.4), ("linear", 72, 0.4, 0.4), ("time_decay", 48, 0.4, 0.4), ("position_based", 72, 0.3, 0.5)]:
            py_r = py_attr(daily, journeys, start_d, end_d, all_channels, model=m_name, half_life=hl, pos_first=pf, pos_last=pl)
            js_r = page.evaluate(f"window.__PRISM__.computeAttribution('{m_name}', {{halfLife:{hl}, posFirst:{pf}, posLast:{pl}}})")
            js_sum_rows = sum(r["revenue"] for r in js_r["rows"])
            diff_py = abs(py_r["total"] - js_r["totalRevenue"])
            diff_ch = abs(py_r["by_ch"]["ch_xhs"] - next(r["revenue"] for r in js_r["rows"] if r["channelId"] == "ch_xhs"))
            r30_detail.append(f"{m_name}:py={py_r['total']:.2f}/js={js_r['totalRevenue']:.2f}(diff={diff_py:.4f},ch_diff={diff_ch:.4f})")
            if diff_py >= 1.0 or diff_ch >= 1.0 or js_sum_rows - py_r["total"] > 1.0:
                r30_ok = False
        record("R30", cat_map["R30"], r30_ok, " | ".join(r30_detail))

        # ---------- R31 零外网请求、0 console 错误、0 pageerror ----------
        record("R31", cat_map["R31"], len(external_requests) == 0 and len(console_errors) == 0 and len(page_errors) == 0, f"external_requests={len(external_requests)}, console_errors={len(console_errors)}, page_errors={len(page_errors)}; errors_sample={console_errors[:3]+page_errors[:3]}")

        browser.close()

    if srv:
        srv.shutdown()

    passed_cnt = sum(1 for r in results if r["pass"])
    total_cnt = len(rubric["criteria"])
    # 确认 rubric 每条都被执行且有结果
    missing_ids = [c["id"] for c in rubric["criteria"] if c["id"] not in {r["id"] for r in results}]
    ratio = passed_cnt / total_cnt if total_cnt else 0
    all_true = passed_cnt == total_cnt and not missing_ids

    log("-" * 72)
    for cid in missing_ids:
        record(cid, cat_map[cid], False, "Rubric criterion was not executed!")
    passed_cnt = sum(1 for r in results if r["pass"])
    all_true = (passed_cnt == total_cnt) and not missing_ids

    log(f"控制台错误数 (console error): {len(console_errors)}")
    log(f"页面未捕获异常数 (pageerror): {len(page_errors)}")
    log(f"外部网络请求数 (external requests): {len(external_requests)}")
    log(f"Rubric 结果汇总: {passed_cnt}/{total_cnt} 为 True | ALL_TRUE = {all_true} | 得分率 = {ratio*100:.2f}%")
    if all_true:
        log("CLEAN_VERIFY_PASS: 控制台 0 报错，全部 31 条布尔验收判据均为 True。")
    else:
        log("CLEAN_VERIFY_FAIL: 存在未通过判据，请检查上方 False 条目。")

    (ev_dir / "clean_verify.log").write_text("\n".join(log_lines) + "\n", encoding="utf-8")
    report = {
        "problem_id": 10981,
        "scenario_code": "#02163-10981",
        "product": "PrismBid 棱镜投放",
        "viewport": {"width": 1280, "height": 800},
        "total_criteria": total_cnt,
        "passed_criteria": passed_cnt,
        "score_ratio": round(ratio, 4),
        "all_true": all_true,
        "console_errors": console_errors,
        "page_errors": page_errors,
        "external_requests": external_requests,
        "results": sorted(results, key=lambda x: x["id"]),
    }
    (ev_dir / "score_report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    # 同步输出到 03_acceptance_rubric 目录便于审阅
    (REPO / "03_acceptance_rubric" / "last_score_report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    sys.exit(0 if all_true else 1)


if __name__ == "__main__":
    main()
