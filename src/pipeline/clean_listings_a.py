"""Clean g0v 開放台灣民間租屋資料 (deduplicated monthly CSV) for the RMFI listing-side index.

INTERNAL ANALYSIS ONLY. Source is 591 租屋網 (as stated by g0v). Do not publish row-level
output, and do not publish anything derived from this that exposes listings. See
CONTRIBUTING.md §5 and docs/data-sources.md.

Usage:
    python3 -I src/pipeline/clean_listings_a.py --codebook <編碼表 dir> --out <output_dir> \
        [--as-of YYYY-MM-DD] <month1.csv> [<month2.csv> ...]

Pass months in chronological order: when the same 最大物件編號 appears in several months, the
latest observation (by 物件最後更新時間, then by file order) is kept and earlier copies are excluded.

Outputs (in output_dir):
    listing_a_all_with_flags.csv  every row + cleaned fields + exclusion reasons (no contact fields)
    rmfi_primary_a.csv            primary listing-side dataset (Taipei, residential, one row per listing)
    cleaning_report_a.md          counts per rule, dedupe counts, flags, and sample-size coverage

Rules follow docs/methodology.md §4 and docs/calculation.md Step 1. 刊登租金 (asking rent) is
kept separate from 成交租金 (transaction rent); it must never be merged with the B-side data.
Provisional decisions (see report):
    - 月租金 is used as the listing rent. The 每坪租金 column excludes fees: it equals 月租金 ÷ 坪數.
    - Per-ping rent is computed only for 整層住家 and 獨立套房. 分租套房 and 雅房 get no per-ping rent,
      since their area may be the whole unit (methodology §7).
    - 坪數 below 3 is treated as implausible for per-ping rent only (the row is kept).
    - 其他, 車位, 倉庫, 場地, and 不明 property types are excluded from the primary dataset.
    - 建築類型 4–9 and 不明 are excluded as non-residential buildings.
    - 仲介資訊, 常見刊登者編碼, and approximate coordinates are dropped from outputs.
Raw input files are never modified.
"""

import argparse
import csv
import datetime as dt
import hashlib
import statistics
import sys
from collections import Counter
from pathlib import Path

PRIMARY_COUNTY = "17"  # 臺北市 per 編碼表.縣市.csv (PoC scope)
RESIDENTIAL_PROPERTY = {"0", "1", "2", "3"}  # 整層住家, 獨立套房, 分租套房, 雅房
PER_PING_PROPERTY = {"0", "1"}  # 整層住家, 獨立套房
NON_RESIDENTIAL_BUILDING = {"4", "5", "6", "7", "8", "9", "65535"}  # 工商業大樓 .. 農舍, 不明
MIN_PING = 3.0
MIN_SAMPLE = 10  # PoC threshold; methodology value is 30 (see docs/methodology.md §5)
UNKNOWN = "65535"
DROP_FIELDS = {"仲介資訊", "常見刊登者編碼", "常見約略地點_x", "常見約略地點_y"}
EQUIPMENT_FIELDS = [
    "提供家具_床？", "提供家具_桌子？", "提供家具_椅子？", "提供家具_電視？", "提供家具_熱水器？",
    "提供家具_冷氣？", "提供家具_沙發？", "提供家具_洗衣機？", "提供家具_衣櫃？", "提供家具_冰箱？",
    "提供家具_網路？", "提供家具_第四台？", "提供家具_天然瓦斯？",
]


def load_codebook(dirpath, name):
    p = dirpath / f"編碼表.{name}.csv"
    with p.open(encoding="utf-8-sig", newline="") as f:
        rows = list(csv.DictReader(f))
    return {r["編碼"].strip(): r["代表"].strip() for r in rows}


def to_float(s):
    try:
        return float(s)
    except (TypeError, ValueError):
        return None


def in_window(last_update, as_of):
    """True if 物件最後更新時間 ('2026-03-31 11:57:32 CST') falls in the 12 months up to as_of."""
    try:
        d = dt.date.fromisoformat(last_update[:10])
    except ValueError:
        return False
    start = as_of.replace(year=as_of.year - 1)
    return start <= d <= as_of


def clean_row(r, month, cb, as_of):
    county = r.get("縣市", "").strip()
    prop = r.get("物件類型", "").strip()
    btype = r.get("建築類型", "").strip()
    status = r.get("交易狀態", "").strip()
    rent = to_float(r.get("月租金", ""))
    ping = to_float(r.get("坪數", ""))
    last_update = r.get("物件最後更新時間", "").strip()

    reasons = []
    if county != PRIMARY_COUNTY:
        reasons.append(f"outside_poc_scope:county={cb['縣市'].get(county, county)}")
    if prop not in RESIDENTIAL_PROPERTY:
        reasons.append(f"non_residential_type:{cb['物件類型'].get(prop, prop)}")
    if btype in NON_RESIDENTIAL_BUILDING:
        reasons.append(f"non_residential_building:{cb['建物類型'].get(btype, btype)}")
    if rent is None or rent <= 0:
        reasons.append("invalid_rent")

    ping_valid = ping is not None and ping >= MIN_PING
    ping_rent = None
    if rent and rent > 0 and ping_valid and prop in PER_PING_PROPERTY:
        ping_rent = rent / ping

    row = {
        "listing_key": r.get("最大物件編號", "").strip(),
        "source_month": month,
        "last_updated": last_update,
        "county": cb["縣市"].get(county, county),
        "district": cb["鄉鎮市區"].get(r.get("鄉鎮市區", "").strip(), r.get("鄉鎮市區", "").strip()),
        "building_type": cb["建物類型"].get(btype, btype),
        "property_type": cb["物件類型"].get(prop, prop),
        "listing_status": cb["交易狀態"].get(status, status),
        "listing_rent_monthly": rent if rent is not None else "",
        "area_ping": ping if ping is not None else "",
        "ping_rent_listing": round(ping_rent, 2) if ping_rent is not None else "",
        "floor": r.get("所在樓層", ""),
        "building_floors": r.get("建物樓高", ""),
        "rent_definition": "刊登租金（廣告開價）；每坪租金不含管理費與停車費（已驗證＝月租金÷坪數）",
        "in_default_window": in_window(last_update, as_of),
        "area_implausible": not ping_valid,
        "status_disappeared": cb["交易狀態"].get(status, "") == "已消失",
        "exclusion_reasons": ";".join(reasons),
        "primary_eligible": not reasons,
    }
    # Furniture and equipment flags (T / F / '-') for the facility facet.
    for k in EQUIPMENT_FIELDS:
        row[k] = r.get(k, "")
    return row


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("inputs", nargs="+")
    ap.add_argument("--codebook", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--as-of", default=dt.date.today().isoformat())
    args = ap.parse_args()

    cb_dir = Path(args.codebook)
    cb = {
        "縣市": load_codebook(cb_dir, "縣市"),
        "物件類型": load_codebook(cb_dir, "物件類型"),
        "建物類型": load_codebook(cb_dir, "建物類型"),
        "交易狀態": load_codebook(cb_dir, "交易狀態"),
        "鄉鎮市區": load_codebook(cb_dir, "鄉鎮市區"),
    }
    out_dir = Path(args.out)
    out_dir.mkdir(parents=True, exist_ok=True)
    as_of = dt.date.fromisoformat(args.as_of)

    file_info = []
    rows = []
    for order, name in enumerate(args.inputs):
        path = Path(name)
        month = path.stem.split("-")[0][:6]
        sha = hashlib.sha256(path.read_bytes()).hexdigest()
        with path.open(encoding="utf-8-sig", newline="") as f:
            recs = list(csv.DictReader(f))
        file_info.append((path.name, len(recs), sha))
        for r in recs:
            row = clean_row(r, month, cb, as_of)
            row["_order"] = order
            rows.append(row)

    # Cross-month de-duplication: keep the latest observation per listing_key.
    best = {}
    for i, row in enumerate(rows):
        key = row["listing_key"]
        rank = (row["last_updated"], row["_order"], i)
        if key not in best or rank > best[key][0]:
            best[key] = (rank, i)
    keep = {i for _, i in best.values()}
    superseded = 0
    for i, row in enumerate(rows):
        if i not in keep:
            superseded += 1
            row["exclusion_reasons"] = ";".join(
                x for x in [row["exclusion_reasons"], "superseded_by_later_observation"] if x
            )
            row["primary_eligible"] = False
    cross_month_keys = sum(1 for k, n in Counter(r["listing_key"] for r in rows).items() if n > 1)

    # Display-only outlier flag on listing per-ping rent (methodology §4.4).
    eligible = [r["ping_rent_listing"] for r in rows if r["primary_eligible"] and r["ping_rent_listing"] != ""]
    if len(eligible) >= 100:
        qs = statistics.quantiles(eligible, n=100)
        p1, p99 = qs[0], qs[98]
    else:
        p1 = p99 = None
    for r in rows:
        r["ping_rent_outside_p1_p99"] = bool(
            p1 is not None and r["primary_eligible"] and r["ping_rent_listing"] != ""
            and (r["ping_rent_listing"] < p1 or r["ping_rent_listing"] > p99)
        )

    fields = [k for k in rows[0].keys() if k not in DROP_FIELDS and not k.startswith("_")] if rows else []
    all_path = out_dir / "listing_a_all_with_flags.csv"
    with all_path.open("w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=fields, extrasaction="ignore")
        w.writeheader()
        w.writerows(rows)
    primary = [r for r in rows if r["primary_eligible"]]
    primary_path = out_dir / "rmfi_primary_a.csv"
    with primary_path.open("w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=fields, extrasaction="ignore")
        w.writeheader()
        w.writerows(primary)

    rule_family = Counter()
    rule_detail = Counter()
    for r in rows:
        for x in r["exclusion_reasons"].split(";"):
            if x:
                rule_family[x.split(":")[0]] += 1
                rule_detail[x] += 1

    by_district = Counter(r["district"] for r in primary)
    by_dt = Counter((r["district"], r["property_type"]) for r in primary)
    lines = []
    lines.append("# g0v 租屋資料（列表資料 A）清理報告 — 內部分析用\n")
    lines.append("> 來源：591 租屋網（依 g0v 網站說明）。僅供內部指數計算，不得公開原始列或可由其推算的內容。\n")
    lines.append("## 輸入檔\n")
    lines.append("| 檔案 | 資料列 | SHA-256 |\n|---|---:|---|")
    for name, n, sha in file_info:
        lines.append(f"| `{name}` | {n} | `{sha}` |")
    lines.append(f"\n- 原始列數：{len(rows)}；跨月份重複的物件數（最大物件編號）：{cross_month_keys}；被較新觀察取代的列：{superseded}")
    lines.append(f"- 參考日期：{as_of.isoformat()}")
    lines.append(f"- **主要 RMFI 列表資料集筆數：{len(primary)}**（排除 {len(rows) - len(primary)} 列）\n")
    lines.append("## 1. 排除規則（非互斥）\n")
    lines.append("| 規則 | 列數 |\n|---|---:|")
    for fam in ["outside_poc_scope", "non_residential_type", "non_residential_building", "invalid_rent", "superseded_by_later_observation"]:
        lines.append(f"| {fam} | {rule_family.get(fam, 0)} |")
    lines.append("\n具體取值：\n")
    lines.append("| 規則:取值 | 列數 |\n|---|---:|")
    for k, v in sorted(rule_detail.items(), key=lambda x: -x[1])[:20]:
        lines.append(f"| `{k}` | {v} |")
    lines.append("\n## 2. 保留但標示\n")
    lines.append("| 標示 | 主要資料集中的筆數 |\n|---|---:|")
    lines.append(f"| 面積不合理（坪數 < {MIN_PING:g}，不計每坪租金） | {sum(1 for r in primary if r['area_implausible'])} |")
    lines.append(f"| 交易狀態為已消失（保留） | {sum(1 for r in primary if r['status_disappeared'])} |")
    lines.append(f"| 每坪租金超出 P1–P99（僅顯示用） | {sum(1 for r in primary if r['ping_rent_outside_p1_p99'])} |")
    lines.append(f"| 有每坪租金（整層住家、獨立套房） | {sum(1 for r in primary if r['ping_rent_listing'] != '')} |")
    lines.append(f"| 分租套房、雅房（不計每坪租金） | {sum(1 for r in primary if r['property_type'] in ('分租套房', '雅房'))} |")
    lines.append("\n## 3. 房屋類型分布（主要資料集）\n")
    lines.append("| 物件類型 | 筆數 |\n|---|---:|")
    for k, v in Counter(r["property_type"] for r in primary).most_common():
        lines.append(f"| {k} | {v} |")
    lines.append(f"\n## 4. 樣本數覆蓋（最低樣本數 n ≥ {MIN_SAMPLE}，同一行政區層級）\n")
    lines.append("| 行政區 | n | sufficient |\n|---|---:|---|")
    for d, v in by_district.most_common():
        lines.append(f"| {d} | {v} | {'true' if v >= MIN_SAMPLE else 'false'} |")
    lines.append(f"\n- 行政區 × 物件類型 組合數：{len(by_dt)}；達到 n ≥ {MIN_SAMPLE}：{sum(1 for v in by_dt.values() if v >= MIN_SAMPLE)}")
    lines.append("\n注意：樣本數尚未套用面積 ±20%、屋齡等比較條件（calculation.md Step 2）。\n")
    lines.append("## 5. 限制與待確認\n")
    lines.append("- 列表資料是刊登（廣告開價）資料，不是成交租金；指數中必須明確標示，不得與實價登錄合併。")
    lines.append("- 資料只有 `物件最後更新時間`，沒有刊登日或租賃日，時間視窗以更新時間計。")
    lines.append("- 每坪租金的分母「坪數」是否為整戶或單一房間，尚未確認。")
    lines.append("- 沒有 備註 欄位，因此無法套用特殊關係交易（親友、員工）的排除規則。")
    lines.append("- 本次輸入只含 2026-03 與 2026-04。2026-01/02 與 2026-05/06 的 g0v 檔案未在網站列表中找到，因此 2026Q1 與 Q2 的列表覆蓋不完整。")
    report_path = out_dir / "cleaning_report_a.md"
    report_path.write_text("\n".join(lines) + "\n", encoding="utf-8")

    print(f"rows={len(rows)} primary={len(primary)} excluded={len(rows)-len(primary)} superseded={superseded} cross_month_keys={cross_month_keys}")
    print(f"wrote: {all_path}\n       {primary_path}\n       {report_path}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
