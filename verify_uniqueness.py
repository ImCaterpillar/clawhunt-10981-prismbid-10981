# -*- coding: utf-8 -*-
"""
校验 scenario_identity.json 的唯一性与题面场景一致性。
用法：python -X utf8 verify_uniqueness.py
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent


def main():
    ident_path = ROOT / "scenario_identity.json"
    assert ident_path.exists(), "缺少 scenario_identity.json"
    ident = json.loads(ident_path.read_text(encoding="utf-8"))

    checks = []
    checks.append(("problem_id 为 10981", ident.get("problem_id") == 10981))
    checks.append(("客户子项编号 #02163 一致", "#02163" in ident.get("scenario_code", "")))
    checks.append(("场景域为广告投放", "广告" in ident.get("scenario_domain", "")))
    checks.append(("产品名称 PrismBid 棱镜投放 唯一命名", ident.get("product_brand_en") == "PrismBid" and ident.get("product_brand_zh") == "棱镜投放"))
    checks.append(("主题色含棱镜青 #22D3EE", ident.get("theme", {}).get("primary_accent", "").upper() == "#22D3EE"))
    checks.append(("专属布局签名不少于 5 条", len(ident.get("layout_signature", [])) >= 5))
    checks.append(("合成数据种子为 202602163", ident.get("dataset_seed") == 202602163))
    checks.append(("唯一性声明非空且包含专属说明", "专属" in ident.get("uniqueness_statement", "")))

    # 检查 HTML/JS 中真实存在品牌特征
    html = (ROOT / "02_reference_solution" / "index.html").read_text(encoding="utf-8")
    checks.append(("参考成品页面包含 PrismBid 棱镜投放", "PrismBid" in html and "棱镜投放" in html))
    brief = (ROOT / "01_task_and_materials" / "brief.md").read_text(encoding="utf-8")
    checks.append(("原始需求 brief.md 明确包含 PrismBid 棱镜投放", "PrismBid" in brief and "棱镜投放" in brief))

    all_ok = True
    for name, ok in checks:
        print(f"[{'PASS' if ok else 'FAIL'}] {name}")
        all_ok = all_ok and ok

    # 断言不是已知的旧 B1 模板产品名
    banned_names = ["房产中介", "迷宫寻宝", "航班预订", "电商后台模板"]
    combo = ident.get("product_name", "") + ident.get("scenario_domain", "")
    for b in banned_names:
        if b in combo:
            print(f"[FAIL] 命中通用模板名称禁用词: {b}")
            all_ok = False

    if not all_ok:
        sys.exit(1)
    print("UNIQUENESS_CHECK_OK: 本作品为广告投放场景专属原创（problem_id=10981 / #02163）")


if __name__ == "__main__":
    main()
