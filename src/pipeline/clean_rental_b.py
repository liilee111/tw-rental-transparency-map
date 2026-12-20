"""Clean 實價登錄 rental records (Dataset B) for the RMFI primary dataset.

Accepts .xml (government XML export) or .csv (government CSV export) inputs. Several files
can be given at once; each record is tagged with its source file.

Usage:
    python3 -I src/pipeline/clean_rental_b.py --out <output_dir> [--as-of YYYY-MM-DD|latest] [--window-months N] <input> [<input> ...]

    --as-of latest (the default) anchors the window at the latest lease date in the inputs, because the
    government files are published with a lag of several months.

Outputs (in output_dir):
    rental_b_all_with_flags.csv  every raw record + cleaned fields + exclusion reasons
    rmfi_primary_b.csv           primary RMFI dataset (excluded rows removed)
    cleaning_report_b.md         per-rule counts, flags, window status, and sample-size coverage
    window_b.json                the statistics window (as-of date, start date, months) for later steps

Rules follow docs/methodology.md §4 and docs/calculation.md Step 1.
Provisional decisions (see report):
    - 總額元 is treated as monthly rent. Not verified against the official field definition.
    - Rows with an unclear or missing 主要用途 are excluded from the primary dataset (not guessed).
    - Rows with 租賃房屋+車位 are kept and flagged, because it is unclear whether 總額元 includes parking.
    - 租賃住宅服務 is kept as `rental_service`; social-housing programs (社會住宅包租轉租／代管) are flagged
      `social_housing`. They stay in the primary dataset but are excluded from market statistics later.
    - Per-ping rent is computed for every type, including 雅房. The 雅房 areas observed (middle 80%: about
      3–7 坪) are room-sized, not whole-flat-sized; see the report section on area by type.
    - If the same 編號 appears in more than one input, the later input wins and earlier copies are excluded.
Raw input files are never modified.
"""

import argparse
import csv
import datetime as dt
import hashlib
import json
import statistics
import sys
import unicodedata
import xml.etree.ElementTree as ET
from collections import Counter
from pathlib import Path

RESIDENTIAL_TERMS = ("住家", "住宅")
# Any of these in 主要用途 means non-residential, mixed-use, or an accessory/unclear use.
# Applied after the residential term check, so e.g. "住商用" and "店鋪、集合住宅" are excluded.
NON_RESIDENTIAL_TERMS = (
    "商", "事務", "辦公", "零售", "工業", "店", "餐飲", "飲食", "倉儲", "金融", "服務",
    "策略性", "醫", "防空", "會客", "宿舍", "寄宿", "社會福利", "人民團體", "農舍",
    "工廠", "工商", "資訊", "業", "機房", "停車", "剪接", "見使用執照", "其他",
)
NON_RESIDENTIAL_BUILDING = {"辦公商業大樓", "店面(店鋪)", "廠辦", "倉庫", "工廠"}
NON_RESIDENTIAL_TARGET = {"車位", "土地"}
RELATED_PARTY_KEYWORDS = ["親友", "員工", "共有人", "特殊關係", "關係人"]
ENGLISH_HEADER_MARKER = "The villages and towns urban district"  # second row of the CSV export
PING_PER_M2 = 3.305785
MIN_SAMPLE = 10  # PoC threshold; methodology value is 30 (see docs/methodology.md §5)
MIN_LEASE_MONTHS = 1
PROPERTY_TYPE = {
    "獨立套房": "套房",
    "分租套房": "套房",
    "分租雅房": "雅房",
    "整棟(戶)出租": "其他",
    "分層出租": "其他",
}
YES_NO = {"有": True, "無": False}
# 租賃住宅服務 values that mark government social-housing programs (policy rents, not market rents).
SOCIAL_HOUSING_SERVICES = {"社會住宅包租轉租", "社會住宅代管"}


def roc_date(s):
    """Convert a 7-digit ROC date (e.g. 1140512) to a date. Returns None if invalid."""
    if not s or len(s) != 7 or not s.isdigit():
        return None
    try:
        return dt.date(int(s[:3]) + 1911, int(s[3:5]), int(s[5:7]))
    except ValueError:
        return None


def parse_period(s):
    """Parse 租賃期間 like '1140601~1150531' -> (start, end, months). Months is inclusive."""
    if not s or "~" not in s:
        return None, None, None
    a, b = (p.strip() for p in s.split("~", 1))
    start, end = roc_date(a), roc_date(b)
    if start is None or end is None:
        return None, None, None
    months = (end.year - start.year) * 12 + (end.month - start.month) + 1
    return start, end, months


def to_float(s):
    try:
        return float(s)
    except (TypeError, ValueError):
        return None


def to_int(s):
    f = to_float(s)
    return int(f) if f is not None else None


def build_year(s):
    """建築完成年月 is 7-digit ROC year+month. Return the Gregorian year, or None."""
    if not s or len(s) != 7 or not s.isdigit():
        return None
    return int(s[:3]) + 1911


def is_residential_use(use):
    """主要用途 counts as residential only if it names a residential use and no commercial/mixed/accessory term."""
    if not use or any(t in use for t in NON_RESIDENTIAL_TERMS):
        return False
    return any(t in use for t in RESIDENTIAL_TERMS)


def months_before(d, months):
    """The same day `months` months earlier (clamped to the month's last day)."""
    y, m = divmod(d.year * 12 + (d.month - 1) - months, 12)
    m += 1
    for day in (d.day, 30, 29, 28):
        try:
            return dt.date(y, m, day)
        except ValueError:
            continue
    raise ValueError(d)


def clean_record(raw, as_of, window_start):
    target = raw.get("交易標的", "")
    use = raw.get("主要用途", "")
    btype = raw.get("建物型態", "")
    remarks = raw.get("備註", "")
    rental_type = raw.get("出租型態", "")
    service = raw.get("租賃住宅服務", "")

    lease_date = roc_date(raw.get("租賃年月日", ""))
    start, end, months = parse_period(raw.get("租賃期間", ""))
    rent = to_float(raw.get("總額元", ""))
    area = to_float(raw.get("建物總面積平方公尺", ""))

    reasons = []
    if target in NON_RESIDENTIAL_TARGET:
        reasons.append(f"non_residential_target:{target}")
    if not is_residential_use(use):
        reasons.append(f"non_residential_or_unclear_use:{use or 'missing'}")
    if btype in NON_RESIDENTIAL_BUILDING:
        reasons.append(f"non_residential_building:{btype}")
    if any(k in remarks for k in RELATED_PARTY_KEYWORDS):
        reasons.append("related_party_keyword")
    if rent is None or rent <= 0:
        reasons.append("invalid_rent")
    if months is not None and months < MIN_LEASE_MONTHS:
        reasons.append("lease_too_short")
    if lease_date is None:
        reasons.append("invalid_lease_date")

    area_valid = area is not None and area > 0
    property_type = PROPERTY_TYPE.get(rental_type, "其他")
    ping_rent = None
    if area_valid and rent and rent > 0:
        ping_rent = rent / (area / PING_PER_M2)

    return {
        "record_id": raw.get("編號", ""),
        "source_file": raw.get("_source_file", ""),
        "district": raw.get("鄉鎮市區", ""),
        "address": unicodedata.normalize("NFKC", raw.get("土地位置建物門牌", "")),
        "lease_date": lease_date.isoformat() if lease_date else "",
        "lease_start": start.isoformat() if start else "",
        "lease_end": end.isoformat() if end else "",
        "lease_months": months if months is not None else "",
        "rent_monthly_provisional": rent if rent is not None else "",
        "rent_definition": "provisional_monthly_verify_against_official_field",
        "area_m2": area if area is not None else "",
        "area_ping": round(area / PING_PER_M2, 4) if area_valid else "",
        "ping_rent": round(ping_rent, 2) if ping_rent is not None else "",
        "property_type": property_type,
        "rental_type_raw": rental_type,
        "rental_service": service,
        "social_housing": service in SOCIAL_HOUSING_SERVICES,
        "transaction_type": target,
        "building_type": btype,
        "use": use,
        "build_year": build_year(raw.get("建築完成年月", "")) or "",
        "floors_total": to_int(raw.get("總樓層數", "")) if to_int(raw.get("總樓層數", "")) is not None else "",
        "bedrooms": to_int(raw.get("建物現況格局-房", "")) if raw.get("建物現況格局-房") else "",
        "baths": to_int(raw.get("建物現況格局-衛", "")) if raw.get("建物現況格局-衛") else "",
        "has_elevator": YES_NO.get(raw.get("有無電梯", ""), ""),
        "has_management_org": YES_NO.get(raw.get("有無管理組織", ""), ""),
        "has_manager": YES_NO.get(raw.get("有無管理員", ""), ""),
        "has_furniture": YES_NO.get(raw.get("有無附傢俱", ""), ""),
        "equipment_raw": raw.get("附屬設備", ""),
        "parking_in_transaction": target == "租賃房屋+車位",
        "area_valid": area_valid,
        "in_default_window": bool(lease_date and window_start <= lease_date <= as_of),
        "exclusion_reasons": ";".join(reasons),
        "primary_eligible": not reasons,
    }


def load_xml(path):
    root = ET.parse(path).getroot()
    return [{child.tag: (child.text or "").strip() for child in el} for el in root.findall("租賃")]


def load_csv(path):
    """Government CSV export: Chinese header row, then an English header row (skipped), then data."""
    with path.open(encoding="utf-8-sig", newline="") as f:
        rows = list(csv.reader(f))
    header = [h.strip() for h in rows[0]]
    records, skipped = [], 0
    for row in rows[1:]:
        if not row:
            continue
        if row[0].strip() == ENGLISH_HEADER_MARKER:
            skipped += 1
            continue
        records.append({h: (v or "").strip() for h, v in zip(header, row)})
    return records, skipped


def load_records(path):
    if path.suffix.lower() == ".xml":
        return load_xml(path), 0
    if path.suffix.lower() == ".csv":
        return load_csv(path)
    raise ValueError(f"unsupported input type: {path}")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("inputs", nargs="+")
    ap.add_argument("--out", required=True, help="output directory")
    ap.add_argument("--as-of", default="latest",
                    help="window end date (YYYY-MM-DD), or 'latest' for the latest lease date in the inputs")
    ap.add_argument("--window-months", type=int, default=12, help="window length in months (default 12)")
    args = ap.parse_args()

    out_dir = Path(args.out)
    out_dir.mkdir(parents=True, exist_ok=True)

    raws, file_info = [], []
    for name in args.inputs:
        path = Path(name)
        recs, skipped = load_records(path)
        sha = hashlib.sha256(path.read_bytes()).hexdigest()
        for r in recs:
            r["_source_file"] = path.name
        raws.extend(recs)
        file_info.append((path.name, len(recs), skipped, sha))

    if args.as_of == "latest":
        lease_dates = [d for d in (roc_date(r.get("租賃年月日", "")) for r in raws) if d]
        as_of = max(lease_dates)
    else:
        as_of = dt.date.fromisoformat(args.as_of)
    window_months = args.window_months
    window_start = months_before(as_of, window_months)

    cleaned = [clean_record(r, as_of, window_start) for r in raws]

    # Cross-file de-duplication by 編號: the later input wins, earlier copies are excluded.
    last_index = {}
    for i, c in enumerate(cleaned):
        last_index[c["record_id"]] = i
    superseded = 0
    for i, c in enumerate(cleaned):
        if last_index[c["record_id"]] != i:
            superseded += 1
            c["exclusion_reasons"] = ";".join(
                x for x in [c["exclusion_reasons"], "duplicate_record_id_superseded"] if x
            )
            c["primary_eligible"] = False
    dup_ids = sum(1 for k, v in Counter(c["record_id"] for c in cleaned).items() if v > 1)

    # Display-only outlier flag on per-ping rent (methodology §4.4: no deletion, only P1-P99 display range).
    eligible_ping = [c["ping_rent"] for c in cleaned if c["primary_eligible"] and c["ping_rent"] != ""]
    if len(eligible_ping) >= 100:
        qs = statistics.quantiles(eligible_ping, n=100)
        p1, p99 = qs[0], qs[98]
    else:
        p1 = p99 = None
    for c in cleaned:
        c["ping_rent_outside_p1_p99"] = bool(
            p1 is not None and c["ping_rent"] != "" and c["primary_eligible"] and (c["ping_rent"] < p1 or c["ping_rent"] > p99)
        )

    raw_keys = []
    for r in raws:
        for k in r:
            if k != "_source_file" and k not in raw_keys:
                raw_keys.append(k)
    clean_keys = list(cleaned[0].keys()) if cleaned else []

    all_path = out_dir / "rental_b_all_with_flags.csv"
    with all_path.open("w", encoding="utf-8", newline="") as f:
        w = csv.writer(f)
        w.writerow(["raw_" + k for k in raw_keys] + clean_keys)
        for raw, c in zip(raws, cleaned):
            w.writerow([raw.get(k, "") for k in raw_keys] + [c[k] for k in clean_keys])

    primary = [c for c in cleaned if c["primary_eligible"]]
    primary_path = out_dir / "rmfi_primary_b.csv"
    with primary_path.open("w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=clean_keys, extrasaction="ignore")
        w.writeheader()
        w.writerows(primary)

    # Report
    rule_counts = Counter()
    rule_family = Counter()
    for c in cleaned:
        for r in c["exclusion_reasons"].split(";"):
            if r:
                rule_counts[r] += 1
                rule_family[r.split(":")[0]] += 1

    by_district = Counter(c["district"] for c in primary)
    by_district_window = Counter(c["district"] for c in primary if c["in_default_window"])
    by_dt = Counter((c["district"], c["property_type"]) for c in primary)
    prop_counts = Counter(c["property_type"] for c in primary)
    window_n = sum(1 for c in primary if c["in_default_window"])
    any_window_n = sum(1 for c in cleaned if c["in_default_window"])
    dates = sorted(c["lease_date"] for c in cleaned if c["lease_date"])
    flags = {
        "parking_in_transaction (kept, flagged)": sum(1 for c in primary if c["parking_in_transaction"]),
        "area missing or zero (no per-ping rent)": sum(1 for c in primary if not c["area_valid"]),
        "ping rent outside P1–P99 (display only)": sum(1 for c in primary if c["ping_rent_outside_p1_p99"]),
        "property_type 其他 (rental type unknown or whole unit)": sum(1 for c in primary if c["property_type"] == "其他"),
        "social_housing (社會住宅包租轉租／代管; excluded from market statistics)": sum(1 for c in primary if c["social_housing"]),
    }

    lines = []
    lines.append("# 實價登錄租賃資料（Dataset B）清理報告\n")
    lines.append("## 輸入檔\n")
    lines.append("| 檔案 | 資料列 | 略過的英文表頭列 | SHA-256 |\n|---|---:|---:|---|")
    for name, n, skipped, sha in file_info:
        lines.append(f"| `{name}` | {n} | {skipped} | `{sha}` |")
    lines.append(f"\n- 參考日期（as-of）：{as_of.isoformat()}；{window_months} 個月視窗：{window_start.isoformat()} ～ {as_of.isoformat()}")
    lines.append(f"- 原始筆數：{len(raws)}；跨檔重複編號：{dup_ids} 組（被取代的筆數：{superseded}）")
    lines.append(f"- 租賃日期範圍：{dates[0] if dates else '-'} ～ {dates[-1] if dates else '-'}")
    lines.append(f"- **主要 RMFI 資料集筆數：{len(primary)}**（排除 {len(cleaned) - len(primary)} 筆）\n")
    lines.append("## 1. 排除規則（非互斥，同一筆可能符合多條）\n")
    lines.append("| 規則 | 筆數 |\n|---|---:|")
    for fam in ["non_residential_target", "non_residential_or_unclear_use", "non_residential_building",
                "related_party_keyword", "invalid_rent", "lease_too_short", "invalid_lease_date",
                "duplicate_record_id_superseded"]:
        lines.append(f"| {fam} | {rule_family.get(fam, 0)} |")
    lines.append("\n具體取值（前 15 名）：\n")
    lines.append("| 規則:取值 | 筆數 |\n|---|---:|")
    for k, v in sorted(rule_counts.items(), key=lambda x: -x[1])[:15]:
        lines.append(f"| `{k}` | {v} |")
    lines.append("\n完整取值見 `rental_b_all_with_flags.csv` 的 `exclusion_reasons` 欄位。")
    lines.append("\n## 2. 保留但標示的欄位\n")
    lines.append("| 標示 | 主要資料集中的筆數 |\n|---|---:|")
    for k, v in flags.items():
        lines.append(f"| {k} | {v} |")
    lines.append(f"\n## 3. {window_months} 個月視窗（以租賃日期計）\n")
    lines.append(f"- 全部資料中落在視窗內的筆數：**{any_window_n}**")
    lines.append(f"- 主要資料集中落在視窗內的筆數：**{window_n}**")
    lines.append("- 視窗外的資料仍保留在主要資料集中，篩選留待統計步驟，並以 `in_default_window` 欄位標示。")
    lines.append("\n## 4. 房屋類型分布與面積（主要資料集）\n")
    lines.append("| 房屋類型 | 筆數 | 坪數 P10 | 坪數中位數 | 坪數 P90 |\n|---|---:|---:|---:|---:|")
    for k, v in prop_counts.most_common():
        pings = sorted(float(c["area_ping"]) for c in primary if c["property_type"] == k and c["area_ping"] != "")
        if len(pings) >= 10:
            dec = statistics.quantiles(pings, n=10)
            lines.append(f"| {k} | {v} | {dec[0]:.1f} | {statistics.median(pings):.1f} | {dec[8]:.1f} |")
        else:
            lines.append(f"| {k} | {v} | - | - | - |")
    lines.append("\n雅房的坪數分布接近單一房間大小，因此雅房也計算每坪租金。整戶出租的面積可能含公共設施，"
                 "公寓與電梯大樓之間的每坪租金不完全可比。")
    lines.append(f"\n## 5. 樣本數覆蓋（最低樣本數 n ≥ {MIN_SAMPLE}）\n")
    lines.append(f"- 鄉鎮市區數：{len(by_district)}；達到 n ≥ {MIN_SAMPLE} 的鄉鎮市區：{sum(1 for v in by_district.values() if v >= MIN_SAMPLE)}")
    lines.append(f"- 鄉鎮市區 × 房屋類型 組合數：{len(by_dt)}；達到 n ≥ {MIN_SAMPLE}：{sum(1 for v in by_dt.values() if v >= MIN_SAMPLE)}")
    lines.append(f"- 視窗內：達到 n ≥ {MIN_SAMPLE} 的鄉鎮市區：{sum(1 for v in by_district_window.values() if v >= MIN_SAMPLE)}")
    lines.append("\n注意：這裡的樣本數是「同一鄉鎮市區」層級，尚未套用面積 ±20%、屋齡 ±10 年等比較條件（calculation.md Step 2），因此實際可比較的樣本數會更少。\n")
    lines.append("| 鄉鎮市區 | n（主要資料集） | n（視窗內） | sufficient（全部） | sufficient（視窗內） |\n|---|---:|---:|---|---|")
    for d, v in by_district.most_common():
        wv = by_district_window.get(d, 0)
        lines.append(f"| {d} | {v} | {wv} | {'true' if v >= MIN_SAMPLE else 'false'} | {'true' if wv >= MIN_SAMPLE else 'false'} |")
    lines.append("\n## 6. 待確認的假設\n")
    lines.append("- `總額元` 暫以月租金處理（未與官方欄位定義核對，`rent_definition` 欄位標示）。")
    lines.append("- `建物總面積平方公尺` 的範圍（整棟、整戶或單一房間）尚未經官方確認；每坪租金以此計算（見 §4 的坪數分布）。")
    lines.append("- 主要用途為空白或不在住宅清單內的資料，依方法論 §4.3「不猜測」原則排除。")
    lines.append("- `租賃房屋+車位` 保留但標示，因為不確定 `總額元` 是否含車位費。")
    lines.append("- 備註含親友、員工、共有人、特殊關係或關係人關鍵字的資料依方法論 §4.1 E4 排除。")
    lines.append("- 檔名的季度代表發布（登錄）季度，不是租賃日期的季度；例如 2026Q1 檔含 2025-11 起的租賃。")
    (out_dir / "window_b.json").write_text(json.dumps({
        "asOf": as_of.isoformat(),
        "windowStart": window_start.isoformat(),
        "windowMonths": window_months,
        "sourceFiles": [name for name, *_ in file_info],
    }, ensure_ascii=False, indent=2), encoding="utf-8")

    report_path = out_dir / "cleaning_report_b.md"
    report_path.write_text("\n".join(lines) + "\n", encoding="utf-8")

    print(f"raw={len(raws)} primary={len(primary)} excluded={len(cleaned)-len(primary)} "
          f"in_window_all={any_window_n} in_window_primary={window_n} superseded={superseded}")
    print(f"wrote: {all_path}\n       {primary_path}\n       {report_path}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
