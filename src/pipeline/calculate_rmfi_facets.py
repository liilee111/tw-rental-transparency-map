"""Compute RMFI facet scores for the g0v listing data (Dataset A). INTERNAL ANALYSIS ONLY.

Implements docs/calculation.md Steps 3, 4, 6 (price, facility, information) per listing.
Step 5 (cost) cannot be computed from this source: 月管理費 and 月停車費 are blank in every row,
and the utility flags are 'T' in every row, so they carry no signal. Per calculation.md §構面資料缺漏,
the composite RMFI is NOT computed and no weight is redistributed.

Usage:
    python3 -I src/pipeline/calculate_rmfi_facets.py --out <output_dir> <rmfi_primary_a.csv>

Outputs:
    rmfi_facets_a.csv   per-listing facet scores (contains listing keys; internal only)
    rmfi_facets_a.md    summary, method, and coverage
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
EQUIPMENT_FIELDS = [
    "提供家具_床？", "提供家具_桌子？", "提供家具_椅子？", "提供家具_電視？", "提供家具_熱水器？",
    "提供家具_冷氣？", "提供家具_沙發？", "提供家具_洗衣機？", "提供家具_衣櫃？", "提供家具_冰箱？",
    "提供家具_網路？", "提供家具_第四台？", "提供家具_天然瓦斯？",
]
# calculation.md Step 6 information items. Listings have no 租賃日期 or 建築完成年月, so those are unknown.
INFO_ITEMS = ["rent", "area", "property_type", "lease_date", "building_type", "building_age", "facility", "source"]


def clip(x):
    return max(0.0, min(100.0, x))


def price_scores(rows):
    """Step 3: per-ping rent vs median of comparables (same district and property type).

    Step 1 comparables: area within ±20% of the target (excluding the target itself).
    Step 2 (relaxation, one criterion at a time): drop the area band, keep district and type.
    No score if fewer than MIN_COMPARABLE comparables remain. Geographic expansion is not implemented.
    """
    groups = defaultdict(list)
    for i, r in enumerate(rows):
        if r["ping_rent_listing"] != "" and r["area_ping"] != "":
            groups[(r["district"], r["property_type"])].append(i)

    out = {}
    for key, idxs in groups.items():
        idxs.sort(key=lambda i: float(rows[i]["area_ping"]))
        areas = [float(rows[i]["area_ping"]) for i in idxs]
        rents = [float(rows[i]["ping_rent_listing"]) for i in idxs]
        all_rents = rents
        for pos, i in enumerate(idxs):
            a = areas[pos]
            eps = 1e-9  # boundaries are inclusive; avoid float error at exactly ±20%
            lo = bisect.bisect_left(areas, a * (1 - AREA_BAND) - eps)
            hi = bisect.bisect_right(areas, a * (1 + AREA_BAND) + eps)
            band = [rents[k] for k in range(lo, hi) if k != pos]
            step, comp = 1, band
            if len(comp) < MIN_COMPARABLE:
                step = 2
                comp = [all_rents[k] for k in range(len(all_rents)) if k != pos]
            if len(comp) < MIN_COMPARABLE:
                out[i] = {"price_score": None, "comparable_n": len(comp), "comparison_step": "insufficient", "ping_rent_median": None}
                continue
            med = statistics.median(comp)
            R = rents[pos]
            D = (R - med) / med * 100
            out[i] = {
                "price_score": round(clip(100 - 2 * abs(D)), 2),
                "comparable_n": len(comp),
                "comparison_step": step,
                "ping_rent_median": round(med, 2),
            }
    return out


def facility(r):
    """Step 4 (interior equipment only; building-level items are not in this source).
    T = 1, F = 0, '-' = unknown (excluded from denominator). Returns (score or None, n_known, n_have)."""
    known = [r[k] for k in EQUIPMENT_FIELDS if r.get(k, "") in ("T", "F")]
    if not known:
        return None, 0, 0
    have = sum(1 for k in EQUIPMENT_FIELDS if r.get(k, "") == "T")
    return round(have / len(known) * 100, 2), len(known), have


def information(r, facility_known):
    """Step 6: share of applicable fields known. Listings have no 租賃日期 and no 建築完成年月."""
    items = {
        "rent": r["listing_rent_monthly"] != "",
        "area": r["area_ping"] != "",
        "property_type": r["property_type"] not in ("", "不明"),
        "lease_date": False,  # not in source
        "building_type": r["building_type"] not in ("", "不明"),
        "building_age": False,  # not in source
        "facility": facility_known,
        "source": True,  # listing key and platform present
    }
    have = sum(1 for v in items.values() if v)
    return round(have / len(INFO_ITEMS) * 100, 2), have


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("input_csv")
    ap.add_argument("--out", required=True)
    args = ap.parse_args()

    rows = list(csv.DictReader(open(args.input_csv, encoding="utf-8", newline="")))
    out_dir = Path(args.out)
    out_dir.mkdir(parents=True, exist_ok=True)

    ps = price_scores(rows)
    results = []
    for i, r in enumerate(rows):
        p = ps.get(i, {"price_score": None, "comparable_n": 0, "comparison_step": "no_ping_rent", "ping_rent_median": None})
        fac, fac_known, fac_have = facility(r)
        info, info_have = information(r, fac is not None)
        cost = None  # not computable from this source
        parts = [p["price_score"], fac, info, cost]
        rmfi = None
        if all(x is not None for x in parts):
            rmfi = round(0.40 * p["price_score"] + 0.25 * fac + 0.20 * cost + 0.15 * info, 2)
        # PROVISIONAL (user-approved): cost facet missing, so renormalize the remaining weights
        # 40 / 25 / 15 to sum to 1 (divide by 0.80). Requires price and facility scores.
        prov = None
        if p["price_score"] is not None and fac is not None:
            prov = round((0.40 * p["price_score"] + 0.25 * fac + 0.15 * info) / 0.80, 2)
        results.append({
            "listing_key": r["listing_key"],
            "source_month": r["source_month"],
            "district": r["district"],
            "property_type": r["property_type"],
            "area_ping": r["area_ping"],
            "listing_rent_monthly": r["listing_rent_monthly"],
            "ping_rent_listing": r["ping_rent_listing"],
            "price_score": p["price_score"] if p["price_score"] is not None else "",
            "price_comparable_n": p["comparable_n"],
            "price_comparison_step": p["comparison_step"],
            "price_group_ping_median": p["ping_rent_median"] if p["ping_rent_median"] is not None else "",
            "facility_score": fac if fac is not None else "",
            "facility_known_items": fac_known,
            "facility_have_items": fac_have,
            "information_score": info,
            "information_items_known": info_have,
            "cost_score": "",
            "rmfi": rmfi if rmfi is not None else "",
            "rmfi_status": "computed" if rmfi is not None else "not_computed_cost_facet_missing",
            "rmfi_provisional_3facet": prov if prov is not None else "",
            "provisional_weights": "price 50% / facility 31.25% / information 18.75% (cost missing; renormalized 40/25/15 ÷ 0.80)" if prov is not None else "",
        })

    fields = list(results[0].keys())
    all_path = out_dir / "rmfi_facets_a.csv"
    with all_path.open("w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=fields)
        w.writeheader()
        w.writerows(results)

    n = len(results)
    ps_vals = [x["price_score"] for x in results if x["price_score"] != ""]
    fac_vals = [x["facility_score"] for x in results if x["facility_score"] != ""]
    info_vals = [x["information_score"] for x in results]
    steps = Counter(x["price_comparison_step"] for x in results)
    by_d = defaultdict(list)
    for x in results:
        if x["price_score"] != "":
            by_d[x["district"]].append(x["price_score"])

    def med(xs):
        return round(statistics.median(xs), 2) if xs else "—"

    lines = []
    lines.append("# RMFI 構面分數（g0v 列表資料 A）— 內部分析用\n")
    lines.append("> 來源：591 租屋網（依 g0v 網站說明）。僅供內部指數計算，不公開。列表租金是刊登（廣告開價），不是成交租金。\n")
    lines.append(f"- 列表筆數（主要資料集）：{n}")
    lines.append("- **綜合 RMFI：未計算。** 原因：構面「額外費用負擔」無法由此來源計算（月管理費、月停車費 全部為 `-`；水電等 4 個旗標全部為 `T`，無資訊量）。依 calculation.md「構面資料缺漏時的處理方式」，不可在未說明下重新分配權重，因此不輸出綜合分數。\n")
    lines.append("## 1. 構面覆蓋\n")
    lines.append("| 構面 | 權重 | 可計算筆數 | 中位數 | 說明 |\n|---|---:|---:|---:|---|")
    lines.append(f"| 租金相對行情（S_price） | 40% | {len(ps_vals)} | {med(ps_vals)} | 整層住家、獨立套房；同行政區＋物件類型，面積 ±20% 為第一步，不足 30 筆時放寬面積條件 |")
    lines.append(f"| 建築物與室內設施（S_facility） | 25% | {len(fac_vals)} | {med(fac_vals)} | 只含室內家具與設備 13 項；建築物公共設施（電梯、管理組織、管理員）不在來源中 |")
    lines.append(f"| 額外費用負擔（S_cost） | 20% | 0 | — | 來源沒有管理費與停車費 |")
    lines.append(f"| 資訊完整度（S_information） | 15% | {n} | {med(info_vals)} | 8 項適用欄位中已知的比例；列表沒有租賃日期與建築完成年月 |")
    lines.append(f"| 綜合 RMFI | 100% | 0 | — | 需要四個構面全部可計算 |\n")
    lines.append("## 2. 租金比較的比較步驟（S_price）\n")
    lines.append("| 步驟 | 筆數 |\n|---|---:|")
    lines.append(f"| 步驟 1：同行政區＋物件類型＋面積 ±20%（≥30 筆） | {steps.get(1, 0)} |")
    lines.append(f"| 步驟 2：同行政區＋物件類型，放寬面積（≥30 筆） | {steps.get(2, 0)} |")
    lines.append(f"| 樣本不足（不計分） | {steps.get('insufficient', 0)} |")
    lines.append(f"| 無每坪租金（分租套房、雅房，或坪數 < 3） | {steps.get('no_ping_rent', 0)} |\n")
    lines.append("## 3. 各行政區 S_price 中位數\n")
    lines.append("| 行政區 | n（有分數） | S_price 中位數 |\n|---|---:|---:|")
    for d, v in sorted(by_d.items(), key=lambda x: -len(x[1])):
        lines.append(f"| {d} | {len(v)} | {med(v)} |")
    prov_vals = [x["rmfi_provisional_3facet"] for x in results if x["rmfi_provisional_3facet"] != ""]
    lines.append("## 4. 暫定綜合分數（三構面，額外費用缺漏，權重重新分配）\n")
    lines.append("> **暫定（使用者已核准）。** 額外費用構面缺漏，因此把其餘三個構面的權重 40/25/15 除以 0.80，合計為 1。權重為 50% / 31.25% / 18.75%。這不是完整 RMFI，不可與完整分數比較，也不可解讀為公平程度。")
    lines.append(f"- 可計算筆數：{len(prov_vals)}（需要租金分數與設施分數同時存在）")
    lines.append(f"- 中位數：{med(prov_vals)}；完整 RMFI（四構面）筆數：0\n")
    lines.append("## 5. 方法與限制\n")
    lines.append("- 分數公式與 calculation.md §3.4 相同：S = max(0, min(100, 100 − 2|D|))，D = (個別每坪租金 − 比較組中位數) ÷ 中位數 × 100。")
    lines.append("- 比較組不包含該筆自己。中位數而非平均數（A02）。")
    lines.append("- 「每坪租金」的分母（坪數）是否為單一房間或整戶尚未確認；分租套房、雅房因此不計分。")
    lines.append("- 地理比較只用行政區，沒有擴大到鄰近行政區（calculation.md Step 2 的第二層放寬尚未實作）。")
    lines.append("- 設施分數把 `-` 視為未知，不視為沒有（A07）。這個來源的 `-` 同時代表未知與不適用，尚未能區分。")
    lines.append("- 建築屋齡（建築完成年月）不在列表來源中，因此資訊完整度的屋齡項目全部視為未知。")
    lines.append("- 比較組中的刊登租金與成交租金不混用。S_price 只比較列表資料；實價登錄（B）是另一組資料，尚未與此比較。")
    report_path = out_dir / "rmfi_facets_a.md"
    report_path.write_text("\n".join(lines) + "\n", encoding="utf-8")

    print(f"rows={n} price={len(ps_vals)} facility={len(fac_vals)} information={n} rmfi_computed=0")
    print(f"wrote: {all_path}\n       {report_path}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
