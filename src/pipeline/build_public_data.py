"""Build the public JSON the website reads (government data only).

Inputs (none are committed):
    data/db/tw_rental.sqlite                   built by build_db.py from the stage outputs:
                                               rmfi_primary, transaction_index, lease_village_match, pipeline_meta
    data/processed/taipei-villages.geojson     村里 polygons with neighbours (build_village_data.py)

Outputs (committed static files for the website):
    src/web/data/generated/areas.json          district and 村里 statistics with publish flags
    src/web/data/generated/taipei-villages.json simplified 村里 polygons (WGS84)
    src/web/data/generated/sources.json        sources, period, method version, notes

Publication rules (docs/methodology.md §1, §5, §7; method version 0.3):
    - Market statistics use market leases only. Social-housing programs (社會住宅包租轉租／代管) are excluded
      and published separately as a reference figure.
    - Per-ping rent (月租金 ÷ 坪數, per record) is the comparison unit; types are never mixed.
    - One building (same house-number coordinate) counts at most BUILDING_CAP leases: a building with more
      leases gets weight BUILDING_CAP / n per lease. Medians and P25/P75 are weighted.
    - A statistic is published only when the weighted count >= MIN_SAMPLE and it covers >= MIN_BUILDINGS
      buildings. Otherwise values are null and the counts are shown.
    - 村里 with too little data are pooled with their neighbouring 村里 (one ring); if still too little,
      the website falls back to the 行政區.
    - No unit-level records, addresses or coordinates are written to the website data.

Usage:
    python3 -I src/pipeline/build_public_data.py [--web-data <dir>]
"""

import argparse
import datetime as dt
import json
import re
import sqlite3
import statistics
import sys
from collections import defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))  # run with -I, so add this folder explicitly
import privacy  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
PROCESSED = ROOT / "data/processed"
DB_PATH = ROOT / "data/db/tw_rental.sqlite"  # built by build_db.py
MIN_SAMPLE = 10  # PoC threshold; methodology value is 30 (see docs/methodology.md §5)
MIN_BUILDINGS = 3
BUILDING_CAP = 3
METHOD_VERSION = "0.3"
COUNTY_SLUG = "taipei"  # matches lib/counties.ts for 臺北市
CATEGORY_LABEL = {"套房": "套房", "雅房": "雅房", "其他": "整棟／整戶及其他"}
SIMPLIFY_TOLERANCE = 0.00003  # degrees, about 3 m


# Keys and text patterns that must never appear in the public JSON.
FORBIDDEN_KEYS = {"lng", "lat", "address", "record_id", "土地位置建物門牌", "備註", "編號",
                  "街路段", "巷", "弄", "號", "橫座標", "縱座標"}
ADDRESS_TEXT = re.compile(r"\d+\s*(號|巷|弄)|\d+之\d+|(路|街|大道)\s*\d")


def check_public_safe(name, obj, path="$"):
    """Stop the build if a public export contains a forbidden key or an address-like string."""
    if isinstance(obj, dict):
        for k, v in obj.items():
            if k in FORBIDDEN_KEYS:
                raise SystemExit(f"{name}: forbidden key {k!r} at {path}")
            check_public_safe(name, v, f"{path}.{k}")
    elif isinstance(obj, list):
        for i, v in enumerate(obj):
            check_public_safe(name, v, f"{path}[{i}]")
    elif isinstance(obj, str) and ADDRESS_TEXT.search(obj):
        raise SystemExit(f"{name}: address-like text at {path}: {obj[:40]!r}")


def weighted_quantile(pairs, q):
    """pairs = [(value, weight)], sorted by value. Smallest value whose cumulative weight reaches q of the total."""
    total = sum(w for _, w in pairs)
    target = q * total
    acc = 0.0
    for v, w in pairs:
        acc += w
        if acc >= target - 1e-9:
            return v
    return pairs[-1][0]


def summarize(records):
    """records = [{"ping": float|None, "rent": float, "building": key, "prov": float|None}].

    Weighted by building (cap BUILDING_CAP). `sufficient` refers to per-ping rent.
    """
    per_building = defaultdict(int)
    for r in records:
        per_building[r["building"]] += 1
    weight = {b: min(1.0, BUILDING_CAP / n) for b, n in per_building.items()}

    pings = sorted((r["ping"], weight[r["building"]]) for r in records if r["ping"] is not None)
    rents = sorted((r["rent"], weight[r["building"]]) for r in records)
    ping_buildings = {r["building"] for r in records if r["ping"] is not None}
    eff = sum(w for _, w in pings)
    sufficient = eff >= MIN_SAMPLE and len(ping_buildings) >= MIN_BUILDINGS
    rent_ok = sum(w for _, w in rents) >= MIN_SAMPLE and len(per_building) >= MIN_BUILDINGS
    prov = [r["prov"] for r in records if r["prov"] is not None]

    return {
        "n": len(records),
        "buildings": len(per_building),
        "effectiveN": round(eff, 1),
        "sufficient": sufficient,
        "monthlyRentMedian": round(weighted_quantile(rents, 0.5)) if rent_ok else None,
        "monthlyRentP25": round(weighted_quantile(rents, 0.25)) if rent_ok else None,
        "monthlyRentP75": round(weighted_quantile(rents, 0.75)) if rent_ok else None,
        "pingRentMedian": round(weighted_quantile(pings, 0.5)) if sufficient else None,
        "pingRentP25": round(weighted_quantile(pings, 0.25)) if sufficient else None,
        "pingRentP75": round(weighted_quantile(pings, 0.75)) if sufficient else None,
        "pingRentN": len(pings),
        "provisionalIndexMedian": round(statistics.median(prov), 1) if len(prov) >= MIN_SAMPLE else None,
        "provisionalIndexN": len(prov),
    }


def social_summary(records):
    """Reference figure for social-housing programs: plain per-ping median and count (no building cap)."""
    pings = sorted(r["ping"] for r in records if r["ping"] is not None)
    return {
        "n": len(pings),
        "pingRentMedian": round(statistics.median(pings)) if len(pings) >= MIN_SAMPLE else None,
    }


def simplify(coords, tol):
    """Douglas–Peucker on an open line (keeps first/last)."""
    if len(coords) < 3:
        return coords
    (x1, y1), (x2, y2) = coords[0], coords[-1]
    dx, dy = x2 - x1, y2 - y1
    n2 = dx * dx + dy * dy
    best, idx = -1.0, 0
    for i in range(1, len(coords) - 1):
        px, py = coords[i]
        d = (((px - x1) ** 2 + (py - y1) ** 2) ** 0.5 if n2 == 0
             else abs(dy * px - dx * py + x2 * y1 - y2 * x1) / n2 ** 0.5)
        if d > best:
            best, idx = d, i
    if best <= tol:
        return [coords[0], coords[-1]]
    return simplify(coords[: idx + 1], tol)[:-1] + simplify(coords[idx:], tol)


def simplify_ring(ring):
    """Simplify a closed ring by splitting it in two halves, so each half has distinct endpoints."""
    mid = len(ring) // 2
    out = simplify(ring[: mid + 1], SIMPLIFY_TOLERANCE)[:-1] + simplify(ring[mid:], SIMPLIFY_TOLERANCE)
    if len(out) < 4:
        out = ring
    return [[round(x, 5), round(y, 5)] for x, y in out]


def load_table(conn, name):
    """All rows of a table as dicts of strings, in the order they were imported (same as the CSV row order)."""
    cur = conn.execute(f'SELECT * FROM "{name}" ORDER BY rowid')
    cols = [d[0] for d in cur.description]
    return [dict(zip(cols, row)) for row in cur]


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--web-data", default=str(ROOT / "src" / "web" / "data" / "generated"))
    ap.add_argument("--db", default=str(DB_PATH), help="SQLite database built by build_db.py")
    args = ap.parse_args()
    out_dir = Path(args.web_data)
    out_dir.mkdir(parents=True, exist_ok=True)

    conn = sqlite3.connect(Path(args.db).resolve().as_uri() + "?mode=ro", uri=True)
    win = json.loads(conn.execute("SELECT value FROM pipeline_meta WHERE key = 'window_b'").fetchone()[0])
    as_of = dt.date.fromisoformat(win["asOf"])
    window_start = dt.date.fromisoformat(win["windowStart"])
    quarters = "、".join(re.sub(r"-rental-records\.(csv|xml)$", "", f) for f in win["sourceFiles"])

    primary = load_table(conn, "rmfi_primary")
    index = {r["record_id"]: r for r in load_table(conn, "transaction_index")}
    placed = {}
    for r in load_table(conn, "lease_village_match"):
        # Coordinates are encrypted in the database. Decrypt only what is used here, in memory,
        # to group leases into buildings. Nothing decrypted is written to the public JSON.
        if r["lng"]:
            r["lng"], r["lat"] = privacy.decrypt(r["lng"]), privacy.decrypt(r["lat"])
        placed[r["record_id"]] = r
    conn.close()
    villages_fc = json.loads((PROCESSED / "taipei-villages.geojson").read_text(encoding="utf-8"))

    village_id = {(f["properties"]["district"], f["properties"]["name"]): f["properties"]["id"]
                  for f in villages_fc["features"]}
    neighbours = {f["properties"]["id"]: f["properties"]["neighbours"] for f in villages_fc["features"]}

    window = [r for r in primary if r["in_default_window"] == "True"]
    dates = sorted(r["lease_date"] for r in window if r["lease_date"])

    market = defaultdict(lambda: defaultdict(list))   # district -> cat -> records
    social = defaultdict(lambda: defaultdict(list))
    village_market = defaultdict(lambda: defaultdict(list))  # village id -> cat -> records
    n_market = n_social = n_placed = 0
    for r in window:
        cat = r["property_type"] if r["property_type"] in CATEGORY_LABEL else "其他"
        p = placed.get(r["record_id"])
        building = (p["lng"], p["lat"]) if p and p["lng"] else ("unplaced", r["record_id"])
        idx = index.get(r["record_id"])
        rec = {
            "ping": float(r["ping_rent"]) if r["ping_rent"] else None,
            "rent": float(r["rent_monthly_provisional"]),
            "building": building,
            "prov": float(idx["rmfi_provisional_3facet"]) if idx and idx["rmfi_provisional_3facet"] else None,
        }
        if r["social_housing"] == "True":
            social[r["district"]][cat].append(rec)
            n_social += 1
            continue
        n_market += 1
        market[r["district"]][cat].append(rec)
        if p and p["village"]:
            vid = village_id.get((p["village_district"], p["village"]))
            if vid is not None:
                village_market[vid][cat].append(rec)
                n_placed += 1

    districts = []
    for name in sorted(set(market) | set(social)):
        districts.append({
            "name": name,
            "position": None,
            "total": {"n": sum(len(v) for v in market[name].values()), "sufficient": True},
            "byType": {CATEGORY_LABEL[c]: summarize(market[name].get(c, [])) for c in CATEGORY_LABEL},
            "socialHousing": {CATEGORY_LABEL[c]: social_summary(social[name].get(c, [])) for c in CATEGORY_LABEL},
        })

    villages = []
    pooled_count = defaultdict(int)
    for f in sorted(villages_fc["features"], key=lambda f: f["properties"]["id"]):
        vid = f["properties"]["id"]
        own, pooled = {}, {}
        for c, label in CATEGORY_LABEL.items():
            own[label] = summarize(village_market[vid].get(c, []))
            pooled[label] = None
            if not own[label]["sufficient"]:
                ids = [vid] + list(neighbours[vid])
                s = summarize([x for i in ids for x in village_market[i].get(c, [])])
                if s["sufficient"]:
                    s["villages"] = ids
                    pooled[label] = s
                    pooled_count[label] += 1
        villages.append({
            "id": vid,
            "name": f["properties"]["name"],
            "district": f["properties"]["district"],
            "neighbours": neighbours[vid],
            "total": {"n": sum(len(v) for v in village_market[vid].values())},
            "byType": own,
            "pooled": pooled,
        })

    # Simplified 村里 polygons for the map (statistics are joined in the browser by id).
    web_villages = {
        "type": "FeatureCollection",
        "source": "內政部 村里界（臺北市）；名稱依臺北市門牌位置數值資料",
        "features": [
            {
                "type": "Feature",
                "properties": {"id": f["properties"]["id"]},
                "geometry": {"type": "Polygon", "coordinates": [simplify_ring(r) for r in f["geometry"]["coordinates"]]},
            }
            for f in villages_fc["features"]
        ],
    }

    areas = {
        "minSample": MIN_SAMPLE,
        "minBuildings": MIN_BUILDINGS,
        "buildingCap": BUILDING_CAP,
        "methodVersion": METHOD_VERSION,
        "period": {"from": window_start.isoformat(), "to": as_of.isoformat(), "months": win["windowMonths"]},
        "dataLeaseDates": {"first": dates[0] if dates else None, "last": dates[-1] if dates else None},
        "county": {
            "slug": COUNTY_SLUG,
            "name": "臺北市",
            "total": {"n": n_market, "sufficient": n_market >= MIN_SAMPLE},
            "socialHousingN": n_social,
        },
        "districts": districts,
        "villages": villages,
    }
    sources = {
        "methodVersion": METHOD_VERSION,
        "generatedAt": dt.datetime.now().astimezone().isoformat(timespec="seconds"),
        "sources": [
            {
                "id": "moi-lvr-rental",
                "name": f"內政部不動產交易實價查詢服務網：租賃案件（{quarters}）",
                "rentType": "成交租金（實際登錄）",
                "coverage": "臺北市（PoC）",
                "license": "政府資料開放授權條款（待確認，見 docs/data-sources.md §3）",
                "rentDefinition": "總額元視為月租金（暫定，未與官方欄位定義核對）",
                "updatedAt": as_of.isoformat(),
            },
            {
                "id": "taipei-house-numbers",
                "name": "臺北市門牌位置數值資料（臺北市民政局）、內政部村里界",
                "rentType": "—",
                "coverage": "租賃地址對應門牌與村里（只公開村里層級的統計，不公開位置）",
                "license": "政府資料開放授權條款第 1 版",
                "rentDefinition": "—",
                "updatedAt": as_of.isoformat(),
            },
        ],
        "notes": [
            "刊登租金與成交租金分開計算，不合併。本網站目前只使用成交租金。",
            f"社會住宅包租代管（{n_social:,} 筆）的租金由政策決定，不列入市場行情，另以參考數字顯示。",
            f"同一棟建物最多計 {BUILDING_CAP} 筆，避免單一業者或建物左右一個區域的行情；"
            f"區域至少需要 {MIN_BUILDINGS} 棟不同建物。",
            f"樣本數（依建物加權）低於 {MIN_SAMPLE} 筆時不顯示中位數（PoC 門檻；方法論建議值為 30）。"
            "里的樣本不足時合併相鄰里，仍不足則改用行政區。",
            "主要比較單位為每坪月租金（月租金 ÷ 建物總面積換算坪數），每筆先算再取中位數。整戶出租的面積可能含公共設施。",
            f"資料期間為 {win['windowMonths']} 個月內的成交，未做時間調整；期間內租金有上漲，中位數可能略低於目前行情。",
        ],
    }

    check_public_safe("areas.json", areas)
    (out_dir / "areas.json").write_text(json.dumps(areas, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    check_public_safe("taipei-villages.json", web_villages)
    (out_dir / "taipei-villages.json").write_text(json.dumps(web_villages, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    check_public_safe("sources.json", sources)
    (out_dir / "sources.json").write_text(json.dumps(sources, ensure_ascii=False, indent=2), encoding="utf-8")

    print(f"window={len(window)} market={n_market} social_excluded={n_social} market_placed_in_village={n_placed}")
    for label in CATEGORY_LABEL.values():
        own_ok = sum(1 for v in villages if v["byType"][label]["sufficient"])
        print(f"  {label}: villages sufficient alone={own_ok} pooled={pooled_count[label]} "
              f"neither={len(villages) - own_ok - pooled_count[label]}")
    for name in ("areas.json", "taipei-villages.json", "sources.json"):
        print(f"wrote {out_dir / name} ({(out_dir / name).stat().st_size / 1e3:.0f} KB)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
