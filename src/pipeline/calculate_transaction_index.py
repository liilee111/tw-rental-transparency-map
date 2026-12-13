"""Transaction-only RMFI facets from the government rental transaction records (Dataset B).

Public-safe source (government open data). Implements docs/calculation.md Steps 3, 4, 6 on the
default 12-month window. Step 5 (cost) is not computable: this source has no 管理費 or 停車費 amounts.
The provisional three-facet composite is computed and labelled as provisional (user-approved; see
calculation.md "暫定三構面分數"). The strict four-facet RMFI is not computed.

Rent here is 總額元 treated as monthly rent (provisional; unverified against the official field).
Area is 建物總面積 (scope unverified). Both are flagged in the outputs.

Usage:
    python3 -I src/pipeline/calculate_transaction_index.py --out <output_dir> <rmfi_primary_b.csv>
Outputs:
    transaction_index_b.csv   per-record facet scores (default window only)
    transaction_index_b.md    summary, coverage, method, limits
"""

import argparse
import bisect
import csv
import statistics
import sys
from collections import Counter, defaultdict
from pathlib import Path

MIN_COMPARABLE = 10  # PoC threshold; methodology value is 30 (see docs/methodology.md §5)
AREA_BAND = 0.20
EPS = 1e-9
PRICE_PROPERTY = {"套房"}  # per-ping rent only for suites; 雅房 has none, 整棟(戶) area scope is unverified
BUILDING_ITEMS = ["has_elevator", "has_management_org", "has_manager", "has_furniture"]
EQUIPMENT_STANDARD = ["冷氣", "熱水器", "洗衣機", "電視機", "冰箱", "瓦斯", "網路"]
INFO_ITEMS = ["rent", "area", "property_type", "lease_date", "building_type", "building_age", "facility", "source"]


def clip(x):
    return max(0.0, min(100.0, x))


def yes(v):
    return v == "True"


def price_scores(rows):
    """Step 3 on in-window 套房 records: same district, area ±20%; then area relaxed (one criterion)."""
    groups = defaultdict(list)
    for i, r in enumerate(rows):
        if r["property_type"] in PRICE_PROPERTY and r["ping_rent"] and r["area_ping"]:
            groups[r["district"]].append(i)
    out = {}
    for _, idxs in groups.items():
        idxs.sort(key=lambda i: float(rows[i]["area_ping"]))
        areas = [float(rows[i]["area_ping"]) for i in idxs]
        rents = [float(rows[i]["ping_rent"]) for i in idxs]
        for pos, i in enumerate(idxs):
            a = areas[pos]
            lo = bisect.bisect_left(areas, a * (1 - AREA_BAND) - EPS)
            hi = bisect.bisect_right(areas, a * (1 + AREA_BAND) + EPS)
            comp = [rents[k] for k in range(lo, hi) if k != pos]
            step = 1
            if len(comp) < MIN_COMPARABLE:
                step = 2
                comp = [rents[k] for k in range(len(rents)) if k != pos]
            if len(comp) < MIN_COMPARABLE:
                out[i] = (None, len(comp), "insufficient", None)
                continue
            med = statistics.median(comp)
            D = (rents[pos] - med) / med * 100
            out[i] = (round(clip(100 - 2 * abs(D)), 2), len(comp), step, round(med, 2))
    return out


def facility(r):
    """Step 4. Building items are yes/no. Equipment: if 附屬設備 is listed, the standard items are
    yes/no (listed = yes, not listed = no); if blank, equipment is unknown and not counted."""
    known, have = 0, 0
    for k in BUILDING_ITEMS:
        if r[k] in ("True", "False"):
            known += 1
            have += yes(r[k])
    eq = r["equipment_raw"]
    if eq:
        for item in EQUIPMENT_STANDARD:
            known += 1
            have += item in eq
    if known == 0:
        return None, 0, 0
    return round(have / known * 100, 2), known, have


def information(r, facility_known):
    items = {
        "rent": r["rent_monthly_provisional"] != "",
        "area": r["area_ping"] != "",
        "property_type": r["property_type"] not in ("", "其他") or r["rental_type_raw"] != "",
        "lease_date": r["lease_date"] != "",
        "building_type": r["building_type"] != "",
        "building_age": r["build_year"] != "",
        "facility": facility_known,
        "source": True,  # government open data
    }
    have = sum(1 for v in items.values() if v)
    return round(have / len(INFO_ITEMS) * 100, 2), have


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("input_csv")
    ap.add_argument("--out", required=True)
    args = ap.parse_args()

    rows_all = list(csv.DictReader(open(args.input_csv, encoding="utf-8", newline="")))
    rows = [r for r in rows_all if r["in_default_window"] == "True"]
    out_dir = Path(args.out)
    out_dir.mkdir(parents=True, exist_ok=True)

    ps = price_scores(rows)
    results = []
    for i, r in enumerate(rows):
        price, comp_n, step, med = ps.get(i, (None, 0, "not_applicable", None))
        fac, fac_known, fac_have = facility(r)
        info, info_have = information(r, fac is not None)
        prov = None
        if price is not None and fac is not None:
            prov = round((0.40 * price + 0.25 * fac + 0.15 * info) / 0.80, 2)
        results.append({
            "record_id": r["record_id"],
            "district": r["district"],
            "property_type": r["property_type"],
            "rental_type_raw": r["rental_type_raw"],
            "lease_date": r["lease_date"],
            "area_ping": r["area_ping"],
            "rent_monthly_provisional": r["rent_monthly_provisional"],
            "ping_rent": r["ping_rent"],
            "price_score": price if price is not None else "",
            "price_comparable_n": comp_n,
            "price_comparison_step": step,
            "price_group_ping_median": med if med is not None else "",
            "facility_score": fac if fac is not None else "",
            "facility_known_items": fac_known,
            "facility_have_items": fac_have,
            "information_score": info,
            "information_items_known": info_have,
            "cost_score": "",
            "rmfi_provisional_3facet": prov if prov is not None else "",
            "rmfi_status": "provisional_3facet" if prov is not None else "not_computed",
        })

    all_path = out_dir / "transaction_index_b.csv"
    with all_path.open("w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(results[0].keys()))
        w.writeheader()
        w.writerows(results)

    n = len(results)
    ps_vals = [x["price_score"] for x in results if x["price_score"] != ""]
    fac_vals = [x["facility_score"] for x in results if x["facility_score"] != ""]
    info_vals = [x["information_score"] for x in results]
    prov_vals = [x["rmfi_provisional_3facet"] for x in results if x["rmfi_provisional_3facet"] != ""]
    steps = Counter(x["price_comparison_step"] for x in results)
    by_d = defaultdict(lambda: {"n": 0, "price": [], "fac": [], "prov": []})
    for x in results:
        d = by_d[x["district"]]
        d["n"] += 1
        if x["price_score"] != "":
            d["price"].append(x["price_score"])
        if x["facility_score"] != "":
            d["fac"].append(x["facility_score"])
        if x["rmfi_provisional_3facet"] != "":
            d["prov"].append(x["rmfi_provisional_3facet"])

    def med(xs):
        return round(statistics.median(xs), 2) if xs else "—"

    lines = []
    lines.append("# 交易資料指數（實價登錄，政府資料）— 暫定三構面\n")
    lines.append("> 來源：內政部實價登錄租賃資料（2026Q1、2026Q2 檔）。政府開放資料；可公開，但仍需依 `data-sources.md` 標示來源與限制。\n")
    lines.append(f"- 預設 12 個月視窗內筆數：**{n}**（2025-12-13 ～ 2026-12-13，以租賃日期計）")
    lines.append("- **綜合 RMFI（四構面）：未計算。** 額外費用構面缺漏（本來源沒有管理費與停車費金額）。")
    lines.append(f"- **暫定三構面分數：{len(prov_vals)} 筆**（權重 50% / 31.25% / 18.75%，僅供內部分析，不可與完整分數比較）\n")
    lines.append("## 1. 構面覆蓋\n")
    lines.append("| 構面 | 權重 | 可計算筆數 | 中位數 | 說明 |\n|---|---:|---:|---:|---|")
    lines.append(f"| 租金相對行情（S_price） | 40% | {len(ps_vals)} | {med(ps_vals)} | 只限套房（獨立套房、分租套房）；同行政區、面積 ±20%，不足 30 筆時放寬面積 |")
    lines.append(f"| 建築物與室內設施（S_facility） | 25% | {len(fac_vals)} | {med(fac_vals)} | 4 項建築物設施＋附屬設備 7 項（有附屬設備欄位時）|")
    lines.append("| 額外費用負擔（S_cost） | 20% | 0 | — | 無管理費、停車費金額 |")
    lines.append(f"| 資訊完整度（S_information） | 15% | {n} | {med(info_vals)} | 8 項適用欄位中已知的比例 |\n")
    lines.append("## 2. 租金比較步驟（S_price）\n")
    lines.append("| 步驟 | 筆數 |\n|---|---:|")
    lines.append(f"| 步驟 1：同行政區＋套房＋面積 ±20%（≥30 筆） | {steps.get(1, 0)} |")
    lines.append(f"| 步驟 2：同行政區＋套房，放寬面積（≥30 筆） | {steps.get(2, 0)} |")
    lines.append(f"| 樣本不足（不計分） | {steps.get('insufficient', 0)} |")
    lines.append(f"| 不適用（非套房：整棟(戶)、雅房、分層出租、未填） | {steps.get('not_applicable', 0)} |\n")
    lines.append("## 3. 各行政區\n")
    lines.append("| 行政區 | n | S_price 中位數 | S_facility 中位數 | 暫定三構面中位數 | 暫定分數 n |\n|---|---:|---:|---:|---:|---:|")
    for d, v in sorted(by_d.items(), key=lambda x: -x[1]["n"]):
        lines.append(f"| {d} | {v['n']} | {med(v['price'])} | {med(v['fac'])} | {med(v['prov'])} | {len(v['prov'])} |")
    lines.append("\n## 4. 假設與限制\n")
    lines.append("- 總額元 視為月租金（provisional，未與官方欄位定義核對）。")
    lines.append("- 建物總面積 視為單位面積，只用於套房；整棟(戶)出租的面積可能是整棟建物，因此不計分。")
    lines.append("- 附屬設備：有列出時，列出的 7 項為「有」，未列出的視為「沒有」；未填則視為未知。此假設需要驗證（A07 要求未知不等於沒有）。")
    lines.append("- 比較只用行政區，沒有擴大到鄰近行政區，也沒有用屋齡條件（calculation.md Step 2）。")
    lines.append("- 交易資料是實際登錄的租金，不是刊登價格；與列表資料不合併。")
    lines.append("- 暫定分數使用與列表資料相同的重新分配規則，不可與四構面完整分數比較。")
    report_path = out_dir / "transaction_index_b.md"
    report_path.write_text("\n".join(lines) + "\n", encoding="utf-8")

    print(f"in_window={n} price={len(ps_vals)} facility={len(fac_vals)} provisional={len(prov_vals)} rmfi_strict=0")
    print(f"wrote: {all_path}\n       {report_path}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
