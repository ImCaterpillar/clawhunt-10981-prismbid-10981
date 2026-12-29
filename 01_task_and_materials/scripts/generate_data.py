# -*- coding: utf-8 -*-
"""
PrismBid 棱镜投放 — 全域广告投放归因与预算调度驾驶舱
确定性合成数据生成器（固定随机种子 202602163，100% 原创合成，无真实生产数据）。
运行：python 01_task_and_materials/scripts/generate_data.py
"""
import json
import math
import random
import shutil
from datetime import date, timedelta
from pathlib import Path

SEED = 202602163
START_DATE = date(2026, 11, 17)  # 30 天：2026-11-17 ~ 2026-12-16
DAYS = 30

CHANNELS = [
    {"id": "ch_douyin",   "name": "巨量引擎",   "short": "抖音", "color": "#22D3EE", "base_spend": 18500, "base_roas": 2.55, "ctr": 0.032, "cvr_lp": 0.78, "cvr_pay": 0.041, "elasticity": 0.76, "position": "mid"},
    {"id": "ch_tencent",  "name": "腾讯广告",   "short": "腾讯", "color": "#34D399", "base_spend": 12400, "base_roas": 2.25, "ctr": 0.024, "cvr_lp": 0.81, "cvr_pay": 0.046, "elasticity": 0.83, "position": "late"},
    {"id": "ch_xhs",      "name": "小红书聚光", "short": "小红书", "color": "#FB7185", "base_spend": 8600, "base_roas": 3.05, "ctr": 0.041, "cvr_lp": 0.86, "cvr_pay": 0.039, "elasticity": 0.87, "position": "early"},
    {"id": "ch_baidu",    "name": "百度营销",   "short": "百度", "color": "#60A5FA", "base_spend": 6400, "base_roas": 2.40, "ctr": 0.045, "cvr_lp": 0.74, "cvr_pay": 0.052, "elasticity": 0.72, "position": "late"},
    {"id": "ch_kuaishou", "name": "快手磁力",   "short": "快手", "color": "#FBBF24", "base_spend": 5200, "base_roas": 1.88, "ctr": 0.029, "cvr_lp": 0.76, "cvr_pay": 0.038, "elasticity": 0.70, "position": "mid"},
    {"id": "ch_bilibili", "name": "B站花火",    "short": "B站", "color": "#A78BFA", "base_spend": 3800, "base_roas": 1.72, "ctr": 0.026, "cvr_lp": 0.83, "cvr_pay": 0.031, "elasticity": 0.81, "position": "early"},
]

CAMPAIGN_NAMES = {
    "ch_douyin":   ["双12直播间引流-通投", "星图达人短视频种草"],
    "ch_tencent":  ["朋友圈精品课表单", "视频号直播加热计划"],
    "ch_xhs":      ["双12好物笔记-搜索", "KOC测评合集蒲公英"],
    "ch_baidu":    ["品牌词与品类词SEM", "教育课程原生信息流"],
    "ch_kuaishou": ["磁力金牛直播间-ROI", "磁力聚星达人分销"],
    "ch_bilibili": ["起飞-知识区UP主植入", "花火专题页召集令"],
}

OBJECTIVES = ["直播转化", "内容种草", "表单线索", "搜索收割", "电商成交", "品牌破圈"]

FATIGUE_META = [
    # (channel_id, creative_title, format, fatigue_stage) — 6 healthy + 6 warning + 6 fatigued
    ("ch_douyin",   "痛点开场3秒钩子-双12机制版", "竖屏短视频 15s", "fatigued"),
    ("ch_douyin",   "达人实测对比-前后反差版", "竖屏短视频 22s", "warning"),
    ("ch_douyin",   "直播间福利贴片-限时券版", "直播间切片 12s", "healthy"),
    ("ch_tencent",  "视频号口播-3个避坑指南", "横版口播 30s", "fatigued"),
    ("ch_tencent",  "朋友圈九宫格-学员证言", "九宫格图文", "warning"),
    ("ch_tencent",  "小程序卡片-0元试听钩子", "卡片大图", "healthy"),
    ("ch_xhs",      "对比测评表-红黑榜合集", "图文笔记 6图", "fatigued"),
    ("ch_xhs",      "封面大字报-双12抄作业清单", "图文笔记 9图", "warning"),
    ("ch_xhs",      "沉浸式开箱-桌面好物vlog", "竖屏视频 28s", "healthy"),
    ("ch_baidu",    "痛点三连问-字幕快剪", "横版视频 18s", "fatigued"),
    ("ch_baidu",    "搜索大图-免费领备考资料", "信息流大图", "warning"),
    ("ch_baidu",    "品牌专区-官方授权旗舰", "品牌专区组件", "healthy"),
    ("ch_kuaishou", "老铁专享价-直播间连麦", "竖屏短视频 16s", "fatigued"),
    ("ch_kuaishou", "工厂源头直发-场景实拍", "竖屏短视频 20s", "warning"),
    ("ch_kuaishou", "主播信任背书-售后承诺", "竖屏口播 25s", "healthy"),
    ("ch_bilibili", "弹幕贴片高频硬广-片尾催单", "弹幕贴片 8s", "fatigued"),
    ("ch_bilibili", "弹幕互动贴片-评论区蓝链", "弹幕贴片 8s", "warning"),
    ("ch_bilibili", "UP主定制片头-梗点植入", "中视频植入 60s", "healthy"),
]


def build_all():
    rng = random.Random(SEED)
    campaigns = []
    camp_meta = {}
    for ch in CHANNELS:
        for idx, cname in enumerate(CAMPAIGN_NAMES[ch["id"]]):
            cid = f"{ch['id']}_c{idx+1}"
            share = 0.56 if idx == 0 else 0.44
            camp_meta[cid] = {
                "campaign_id": cid,
                "campaign_name": cname,
                "channel_id": ch["id"],
                "channel_name": ch["name"],
                "objective": OBJECTIVES[(CHANNELS.index(ch) + idx) % len(OBJECTIVES)],
                "share": share,
            }

    daily = []
    # 生成 30 天日粒度记录 + 前一周期的环比基线
    for d in range(DAYS):
        cur_date = START_DATE + timedelta(days=d)
        weekday = cur_date.weekday()
        weekend_boost = 1.14 if weekday >= 5 else 1.0
        growth = 1.0 + 0.006 * d  # 双12前预热缓慢放量
        for ch in CHANNELS:
            for cid, meta in [(k, v) for k, v in camp_meta.items() if v["channel_id"] == ch["id"]]:
                noise = rng.uniform(0.88, 1.12)
                spend = round(ch["base_spend"] * meta["share"] * weekend_boost * growth * noise, 2)
                cpm = rng.uniform(26, 42) if ch["id"] != "ch_baidu" else rng.uniform(38, 55)
                impressions = int(spend / cpm * 1000)
                ctr = ch["ctr"] * rng.uniform(0.9, 1.1)
                clicks = int(impressions * ctr)
                # 以业务真实 ROAS（约 1.7~3.1）反推收入与订单量，避免曝光点击率虚高导致客单异常
                roas_day = ch["base_roas"] * rng.uniform(0.88, 1.12)
                revenue = round(spend * roas_day, 2)
                order_aov = rng.uniform(760, 920)
                conversions = max(1, round(revenue / order_aov))
                landing_views = int(clicks * ch["cvr_lp"] * rng.uniform(0.94, 1.06))
                # 平台自报存在跨渠道重复归因（约虚增 16%~34%）
                platform_inflation = rng.uniform(1.16, 1.34)
                platform_conversions = int(conversions * platform_inflation)
                platform_revenue = round(revenue * platform_inflation, 2)
                prev_spend = round(spend * rng.uniform(0.84, 0.96), 2)
                prev_revenue = round(revenue * rng.uniform(0.80, 0.98), 2)
                daily.append({
                    "date": cur_date.isoformat(),
                    "channel_id": ch["id"],
                    "channel_name": ch["name"],
                    "campaign_id": cid,
                    "campaign_name": meta["campaign_name"],
                    "objective": meta["objective"],
                    "impressions": impressions,
                    "clicks": clicks,
                    "landing_views": landing_views,
                    "conversions": conversions,
                    "platform_conversions": platform_conversions,
                    "spend": spend,
                    "revenue": revenue,
                    "platform_revenue": platform_revenue,
                    "previous_spend": prev_spend,
                    "previous_revenue": prev_revenue,
                    "previous_conversions": max(1, int(conversions * rng.uniform(0.85, 0.96))),
                })

    # 多触点转化旅程：900 笔真实去重订单，触点含点击(view/click)，时间衰减与渠道位置偏差明显
    journeys = []
    ch_weights = {
        "early": {"ch_xhs": 0.34, "ch_bilibili": 0.26, "ch_douyin": 0.20, "ch_kuaishou": 0.10, "ch_tencent": 0.06, "ch_baidu": 0.04},
        "mid":   {"ch_douyin": 0.30, "ch_tencent": 0.22, "ch_xhs": 0.18, "ch_kuaishou": 0.12, "ch_baidu": 0.12, "ch_bilibili": 0.06},
        "late":  {"ch_baidu": 0.32, "ch_tencent": 0.28, "ch_douyin": 0.20, "ch_kuaishou": 0.08, "ch_xhs": 0.08, "ch_bilibili": 0.04},
    }

    def pick_ch(stage):
        w = ch_weights[stage]
        keys = list(w.keys())
        vals = [w[k] for k in keys]
        return rng.choices(keys, weights=vals, k=1)[0]

    ch_lookup = {c["id"]: c for c in CHANNELS}
    camp_by_ch = {}
    for cid, m in camp_meta.items():
        camp_by_ch.setdefault(m["channel_id"], []).append(cid)

    N_JOURNEYS = 3000
    raw_values = [rng.choice([599, 799, 999, 1299, 1699, 2199, 2899]) * rng.uniform(0.92, 1.08) for _ in range(N_JOURNEYS)]
    target_rev_total = sum(r["revenue"] for r in daily)
    scale_factor = target_rev_total / sum(raw_values)

    for jid in range(N_JOURNEYS):
        day_offset = int((rng.random() ** 0.92) * DAYS)
        conv_date = START_DATE + timedelta(days=day_offset)
        n_touch = rng.choices([1, 2, 3, 4, 5], weights=[0.22, 0.28, 0.25, 0.15, 0.10])[0]
        order_value = round(raw_values[jid] * scale_factor, 2)
        touchpoints = []
        # 距转化的小时数（越早的触点小时数越大）
        max_hours = rng.uniform(24, 24 * 18)
        hours_list = sorted([rng.uniform(0.5, max_hours) for _ in range(n_touch)], reverse=True)
        for ti in range(n_touch):
            if ti == 0:
                stage = "early" if n_touch >= 2 else "late"
            elif ti == n_touch - 1:
                stage = "late"
            else:
                stage = "mid"
            chid = pick_ch(stage)
            ctype = "view" if (ch_lookup[chid]["position"] == "early" and rng.random() < 0.55) else "click"
            # 触点归属到当天该渠道有投放的计划（若超出窗口日期仍归属渠道内计划）
            tc_date = conv_date - timedelta(hours=int(hours_list[ti]))
            camp_choices = camp_by_ch[chid]
            camp_id = rng.choice(camp_choices)
            touchpoints.append({
                "channel_id": chid,
                "campaign_id": camp_id,
                "timestamp": f"{tc_date.isoformat()}T{int(hours_list[ti]) % 24:02d}:{rng.randint(0,59):02d}:00",
                "type": ctype,
                "hours_before_conversion": round(hours_list[ti], 2),
            })
        # 去重连续同计划触点（避免无意义自重复）
        dedup = []
        for tp in touchpoints:
            if not dedup or dedup[-1]["campaign_id"] != tp["campaign_id"]:
                dedup.append(tp)
        if not dedup:
            continue
        journeys.append({
            "journey_id": f"J{10000 + jid}",
            "conversion_date": conv_date.isoformat(),
            "order_value": order_value,
            "touchpoints": dedup,
        })

    # 预算响应曲线参数 R(x) = R0 * (x / x0)^b，x 为月度预算（元）
    base_spend_by_ch = {}
    base_rev_by_ch = {}
    for r in daily:
        base_spend_by_ch[r["channel_id"]] = base_spend_by_ch.get(r["channel_id"], 0) + r["spend"]
        base_rev_by_ch[r["channel_id"]] = base_rev_by_ch.get(r["channel_id"], 0) + r["revenue"]

    budget_curves = []
    for ch in CHANNELS:
        x0 = round(base_spend_by_ch[ch["id"]], 2)
        r0 = round(base_rev_by_ch[ch["id"]], 2)
        b = ch["elasticity"]
        samples = []
        for mult in [0.5, 0.75, 1.0, 1.25, 1.5, 1.75]:
            x = round(x0 * mult, 2)
            samples.append({"spend": x, "revenue": round(r0 * (mult ** b), 2), "roas": round(r0 * (mult ** b) / x, 4)})
        budget_curves.append({
            "channel_id": ch["id"],
            "channel_name": ch["name"],
            "color": ch["color"],
            "x0": x0,
            "r0": r0,
            "exponent": b,
            "min_budget": 20000,
            "max_budget": 1500000,
            "samples": samples,
        })

    # 素材疲劳 14 天序列（曝光频次上升 -> CTR 衰减、CPM 上升）
    creatives = []
    for idx, (chid, title, fmt, stage) in enumerate(FATIGUE_META):
        ch = ch_lookup[chid]
        base_ctr = ch["ctr"] * rng.uniform(1.1, 1.5)
        daily_stats = []
        for d in range(14):
            progress = d / 13.0
            if stage == "fatigued":
                ctr_d = base_ctr * (1.0 - 0.58 * progress)
                freq = 2.1 + 6.8 * progress
                cpm_d = rng.uniform(30, 36) * (1.0 + 0.45 * progress)
            elif stage == "warning":
                ctr_d = base_ctr * (1.0 - 0.28 * progress)
                freq = 1.8 + 2.6 * progress
                cpm_d = rng.uniform(28, 33) * (1.0 + 0.22 * progress)
            else:
                ctr_d = base_ctr * (1.0 + rng.uniform(-0.05, 0.05))
                freq = 1.4 + 0.6 * progress
                cpm_d = rng.uniform(27, 32) * (1.0 + 0.04 * progress)
            imp = int(rng.uniform(180000, 460000) * (1.0 - 0.15 * progress))
            clicks_c = int(imp * ctr_d)
            spend_c = round(imp / 1000.0 * cpm_d, 2)
            daily_stats.append({
                "date": (START_DATE + timedelta(days=16 + d)).isoformat(),
                "impressions": imp,
                "clicks": clicks_c,
                "ctr": round(ctr_d, 5),
                "frequency": round(freq, 2),
                "cpm": round(cpm_d, 2),
                "spend": spend_c,
            })
        creatives.append({
            "creative_id": f"cr_{idx+1:03d}",
            "channel_id": chid,
            "channel_name": ch["name"],
            "title": title,
            "format": fmt,
            "fatigue_level": stage,
            "first_ctr": daily_stats[0]["ctr"],
            "last_ctr": daily_stats[-1]["ctr"],
            "ctr_decay_pct": round((daily_stats[-1]["ctr"] / daily_stats[0]["ctr"] - 1) * 100, 2),
            "avg_frequency_last3": round(sum(x["frequency"] for x in daily_stats[-3:]) / 3, 2),
            "daily": daily_stats,
            "palette": [ch["color"], "#0F172A"],
        })

    root = Path(__file__).resolve().parents[1]
    data_dir = root / "data"
    data_dir.mkdir(parents=True, exist_ok=True)
    meta_info = {
        "product": "PrismBid 棱镜投放",
        "seed": SEED,
        "start_date": START_DATE.isoformat(),
        "end_date": (START_DATE + timedelta(days=DAYS - 1)).isoformat(),
        "days": DAYS,
        "provenance": "100% synthetic, generated deterministically with Python random seed 202602163; contains no real production or personal data.",
    }
    payload = {
        "meta": meta_info,
        "channels": [{k: v for k, v in c.items() if k != "position"} for c in CHANNELS],
        "daily": daily,
        "journeys": journeys,
        "budget_curves": {"meta": meta_info, "curves": budget_curves},
        "creatives": creatives,
    }
    (data_dir / "campaigns_daily.json").write_text(json.dumps(daily, ensure_ascii=False, indent=1), encoding="utf-8")
    (data_dir / "attribution_journeys.json").write_text(json.dumps(journeys, ensure_ascii=False, indent=1), encoding="utf-8")
    (data_dir / "budget_curves.json").write_text(json.dumps({"meta": payload["meta"], "curves": budget_curves}, ensure_ascii=False, indent=2), encoding="utf-8")
    (data_dir / "creatives_fatigue.json").write_text(json.dumps(creatives, ensure_ascii=False, indent=1), encoding="utf-8")
    (data_dir / "bundle.json").write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")

    sol_dir = root.parent / "02_reference_solution"
    (sol_dir / "data").mkdir(parents=True, exist_ok=True)
    (sol_dir / "js").mkdir(parents=True, exist_ok=True)
    for fname in ["campaigns_daily.json", "attribution_journeys.json", "budget_curves.json", "creatives_fatigue.json"]:
        shutil.copy2(data_dir / fname, sol_dir / "data" / fname)
    (sol_dir / "js" / "data.js").write_text("// Auto-generated deterministic data bundle (seed 202602163). Do not edit by hand.\nwindow.PRISM_DATA = " + json.dumps(payload, ensure_ascii=False) + ";\n", encoding="utf-8")
    print(f"Generated {len(daily)} daily rows, {len(journeys)} journeys, {len(creatives)} creatives.")


if __name__ == "__main__":
    build_all()
