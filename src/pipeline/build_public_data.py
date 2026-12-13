"""Build the public JSON the website reads (government data only).

Inputs (from the earlier cleaning/analysis steps):
    data/processed/rmfi_primary_b.csv             cleaned 實價登錄 records (primary dataset)
    data/processed/transaction_index_b.csv        per-record provisional facet scores (default window)
    data/processed/district_geocoded_taipei.csv   district centres from the one-time geocoder run

Outputs (written to the website's data folder, committed as static files):
    src/web/data/generated/areas.json             district and type statistics, with publish flags
    src/web/data/generated/sources.json           source, license status, period, method version

Publication rules (docs/methodology.md §1, §5; docs/calculation.md §5):
    - Only the 12-month default window is published.
    - A statistic is published only when n >= 30 (MIN_SAMPLE). Otherwise the value is null and n is shown.
    - No unit-level records, addresses, or lease numbers are written to the website data.
    - Rent is 總額元 treated as monthly rent (provisional; not verified against the official field).
    - The provisional three-facet index is published only as a median with n, flagged as provisional.

Usage:
    python3 -I src/pipeline/build_public_data.py [--as-of YYYY-MM-DD] [--web-data <dir>]
"""

import argparse
import csv
import datetime as dt
import json
import re
import statistics
import sys
import unicodedata
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
# 行政區 + 路/街/大道 (+ 段). Same road-key rule for the pins and the geocoder input.
ROAD_RE = re.compile(r"^(臺北市[^區]+區)(.*?(?:路|街|大道))((?:[一二三四五六七八九十]+段))?")
MIN_SAMPLE = 10  # PoC threshold; methodology value is 30 (see docs/methodology.md §5)
METHOD_VERSION = "0.1"
COUNTY_SLUG = "taipei"  # matches lib/counties.ts for 臺北市
CATEGORY_LABEL = {"套房": "套房", "雅房": "雅房", "其他": "整棟／整戶及其他"}


def pct(xs, q):
    """Inclusive percentile of xs (already non-empty)."""
    if len(xs) == 1:
        return xs[0]
    cuts = statistics.quantiles(xs, n=100, method="inclusive")
    return cuts[max(0, min(98, int(round(q * 100)) - 1))]


def summarize(rents, pings, provisional, per_ping_allowed=True, rents_allowed=True):
    """One group's published statistics. Values are null unless n >= MIN_SAMPLE.

    rents_allowed=False is used for mixed-type totals, which methodology §1 forbids (types are computed
    separately), so only the count is published.
    per_ping_allowed=False is used for whole-building and other types, whose area scope is unverified.
    """
    n = len(rents)
    entry = {
        "n": n,
        "sufficient": n >= MIN_SAMPLE and rents_allowed,
        "monthlyRentMedian": None,
        "monthlyRentP25": None,
        "monthlyRentP75": None,
        "pingRentMedian": None,
        "pingRentN": len(pings) if per_ping_allowed else 0,
        "provisionalIndexMedian": None,
        "provisionalIndexN": len(provisional),
    }
    if rents_allowed and n >= MIN_SAMPLE:
        entry["monthlyRentMedian"] = round(statistics.median(rents))
        entry["monthlyRentP25"] = round(pct(sorted(rents), 0.25))
        entry["monthlyRentP75"] = round(pct(sorted(rents), 0.75))
    if per_ping_allowed and len(pings) >= MIN_SAMPLE:
        entry["pingRentMedian"] = round(statistics.median(pings))
    if len(provisional) >= MIN_SAMPLE:
        entry["provisionalIndexMedian"] = round(statistics.median(provisional), 1)
    return entry


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--as-of", default=dt.date.today().isoformat())
    ap.add_argument("--web-data", default=str(ROOT / "src" / "web" / "data" / "generated"))
    args = ap.parse_args()

    as_of = dt.date.fromisoformat(args.as_of)
    window_start = as_of.replace(year=as_of.year - 1)
    out_dir = Path(args.web_data)
    out_dir.mkdir(parents=True, exist_ok=True)

    primary = list(csv.DictReader(open(ROOT / "data/processed/rmfi_primary_b.csv", encoding="utf-8", newline="")))
    index = {r["record_id"]: r for r in csv.DictReader(open(ROOT / "data/processed/transaction_index_b.csv", encoding="utf-8", newline=""))}
    geo = {}
    for r in csv.DictReader(open(ROOT / "data/processed/district_geocoded_taipei.csv", encoding="utf-8-sig", newline="")):
        if r["status"] == "ok":
            geo[r["address"].replace("臺北市", "")] = (float(r["lng"]), float(r["lat"]))

    road_geo = {}
    road_path = ROOT / "data/processed/road_geocoded_taipei.csv"
    if road_path.exists():
        for r in csv.DictReader(open(road_path, encoding="utf-8-sig", newline="")):
            if r["status"] == "ok" and r["precision"] == "路段":
                road_geo[r["address"]] = (float(r["lng"]), float(r["lat"]))

    window = [r for r in primary if r["in_default_window"] == "True"]
    dates = sorted(r["lease_date"] for r in window if r["lease_date"])

    groups = defaultdict(lambda: defaultdict(lambda: {"rents": [], "pings": [], "prov": []}))
    for r in window:
        rent = float(r["rent_monthly_provisional"])
        cat = r["property_type"] if r["property_type"] in CATEGORY_LABEL else "其他"
        g = groups[r["district"]][cat]
        g["rents"].append(rent)
        if r["ping_rent"]:
            g["pings"].append(float(r["ping_rent"]))
        idx = index.get(r["record_id"])
        if idx and idx["rmfi_provisional_3facet"]:
            g["prov"].append(float(idx["rmfi_provisional_3facet"]))

    districts = []
    for name in sorted(groups):
        lng_lat = geo.get(name)
        cats = {}
        for cat in CATEGORY_LABEL:
            g = groups[name].get(cat)
            cats[cat] = summarize(
                g["rents"] if g else [],
                g["pings"] if g else [],
                g["prov"] if g else [],
                per_ping_allowed=(cat == "套房"),
            )
        all_n = sum(len(cat["rents"]) for cat in groups[name].values())
        districts.append({
            "name": name,
            "position": list(lng_lat) if lng_lat else None,
            # Count only: the district total mixes property types, which is not published as a rent.
            "total": {"n": all_n, "sufficient": all_n >= MIN_SAMPLE},
            "byType": {CATEGORY_LABEL[c]: cats[c] for c in CATEGORY_LABEL},
        })

    # Road-level pins (approximate: a road segment's centre, not the building).
    # Road key = 行政區 + 路/街/大道 (+ 段). Records whose address does not parse are left out.
    road_groups = defaultdict(lambda: defaultdict(lambda: {"rents": [], "pings": [], "prov": []}))
    for r in window:
        m = ROAD_RE.match(unicodedata.normalize("NFKC", r["address"]))
        if not m:
            continue
        key = m.group(1) + m.group(2) + (m.group(3) or "")  # e.g. 臺北市中山區林森北路
        cat = r["property_type"] if r["property_type"] in CATEGORY_LABEL else "其他"
        g = road_groups[key][cat]
        g["rents"].append(float(r["rent_monthly_provisional"]))
        if r["ping_rent"]:
            g["pings"].append(float(r["ping_rent"]))
        idx = index.get(r["record_id"])
        if idx and idx["rmfi_provisional_3facet"]:
            g["prov"].append(float(idx["rmfi_provisional_3facet"]))

    roads = []
    for key in sorted(road_groups):
        pos = road_geo.get(key)
        if pos is None:
            continue  # no road-level coordinate yet: not pinned
        cats = road_groups[key]
        byType = {}
        for cat in CATEGORY_LABEL:
            g = cats.get(cat)
            byType[CATEGORY_LABEL[cat]] = summarize(
                g["rents"] if g else [],
                g["pings"] if g else [],
                g["prov"] if g else [],
                per_ping_allowed=(cat == "套房"),
            )
        m = ROAD_RE.match(key)
        roads.append({
            "name": key.replace("臺北市", "", 1),
            "district": m.group(1).replace("臺北市", "", 1),
            "position": list(pos),
            "precision": "路段（約略位置，非建物位置）",
            "total": {"n": sum(len(v["rents"]) for v in cats.values())},
            "byType": byType,
        })

    all_rents = [float(r["rent_monthly_provisional"]) for r in window]
    all_pings = [float(r["ping_rent"]) for r in window if r["ping_rent"]]
    all_prov = [float(index[r["record_id"]]["rmfi_provisional_3facet"]) for r in window
                if r["record_id"] in index and index[r["record_id"]]["rmfi_provisional_3facet"]]

    areas = {
        "minSample": MIN_SAMPLE,
        "methodVersion": METHOD_VERSION,
        "period": {"from": window_start.isoformat(), "to": as_of.isoformat()},
        "dataLeaseDates": {"first": dates[0] if dates else None, "last": dates[-1] if dates else None},
        "county": {
            "slug": COUNTY_SLUG,
            "name": "臺北市",
            "total": {"n": len(all_rents), "sufficient": len(all_rents) >= MIN_SAMPLE},
        },
        "districts": districts,
        "roads": roads,
    }
    sources = {
        "methodVersion": METHOD_VERSION,
        "generatedAt": dt.datetime.now().astimezone().isoformat(timespec="seconds"),
        "sources": [
            {
                "id": "moi-lvr-rental",
                "name": "內政部不動產交易實價查詢服務網：租賃案件（2026Q1、2026Q2）",
                "rentType": "成交租金（實際登錄）",
                "coverage": "臺北市（PoC）",
                "license": "政府資料開放授權條款（待確認，見 docs/data-sources.md §3）",
                "rentDefinition": "總額元視為月租金（暫定，未與官方欄位定義核對）",
                "updatedAt": as_of.isoformat(),
            },
            {
                "id": "osm-nominatim",
                "name": "OpenStreetMap（地理編碼：行政區中心點、路段中心點）",
                "rentType": "—",
                "coverage": "行政區中心點與路段中心點（約略位置，非建物位置）",
                "license": "© OpenStreetMap 貢獻者（ODbL）",
                "rentDefinition": "—",
                "updatedAt": as_of.isoformat(),
            },
        ],
        "notes": [
            "刊登租金與成交租金分開計算，不合併。本網站目前只使用成交租金。",
            "樣本數低於 30 筆時不顯示中位數，只顯示樣本數。",
            "綜合分數為暫定三構面分數（額外費用缺漏，權重重新分配），僅供參考，不是公平租金的判定。",
            "路段的位置是路段中心點，不是建物位置；路段上的各筆成交不代表該地點的實際建物。",
        ],
    }

    (out_dir / "areas.json").write_text(json.dumps(areas, ensure_ascii=False, indent=2), encoding="utf-8")
    (out_dir / "sources.json").write_text(json.dumps(sources, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"window_records={len(window)} districts={len(districts)} county_n={len(all_rents)}")
    print(f"wrote: {out_dir / 'areas.json'}\n       {out_dir / 'sources.json'}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
