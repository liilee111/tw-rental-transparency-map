"""Place each 實價登錄 lease on its house number and assign it to a 村里 (臺北市 PoC).

Inputs (not committed):
    data/raw/臺北市門牌位置數值資料_*.CSV      臺北市民政局 house numbers with 村里 and TWD97 (EPSG:3826) x/y
    data/raw/G97_A_CAVLGE_P.shp               臺北市 村里界 polygons, TWD97. Only the .shp is required:
                                              polygons are named by majority vote of the house numbers
                                              inside them (the .dbf with names is not needed).
    data/processed/rmfi_primary_b.csv         cleaned leases (clean_rental_b.py)

Outputs (data/processed/, not committed; record-level data never goes to the website):
    lease_village_b.csv          record_id, match level, 里, district, lng/lat
    taipei-villages.geojson      456 里 polygons in WGS84, with name, district, neighbours
    village_report.md            match rate and per-type sample coverage (alone / pooled with neighbours)

Matching levels (best first):
    exact      road + 巷 + 弄 + 號 (including 之) found
    base       same address without the 之 sub-number
    nearby     nearest house number on the same road/巷/弄, same street side preferred (≤ 30 numbers away)
    lane       the 巷/弄 exists but no number within range: nearest number in that 巷
    unmatched  none of the above (kept out of 里 statistics; still in 行政區 statistics)

Usage:
    python3 -I src/pipeline/build_village_data.py
"""

import bisect
import csv
import glob
import json
import math
import re
import statistics
import struct
import sys
import unicodedata
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PROCESSED = ROOT / "data/processed"
MIN_SAMPLE = 10
NEARBY_MAX = 30

DISTRICT_CODE = {
    "63000010": "松山區", "63000020": "信義區", "63000030": "大安區", "63000040": "中山區",
    "63000050": "中正區", "63000060": "大同區", "63000070": "萬華區", "63000080": "文山區",
    "63000090": "南港區", "63000100": "內湖區", "63000110": "士林區", "63000120": "北投區",
}
CATEGORY = {"套房": "套房", "雅房": "雅房", "其他": "整棟／整戶及其他"}

CN_DIGITS = "零一二三四五六七八九十"


def to_cn(n):
    """1..99 -> Chinese numeral as used in 段 (e.g. 4 -> 四, 10 -> 十)."""
    n = int(n)
    if n <= 10:
        return CN_DIGITS[n]
    tens, ones = divmod(n, 10)
    return (CN_DIGITS[tens] if tens > 1 else "") + "十" + (CN_DIGITS[ones] if ones else "")


def norm(s):
    s = unicodedata.normalize("NFKC", s or "").replace(" ", "").replace("台", "臺")
    return re.sub(r"(\d+)段", lambda m: to_cn(m.group(1)) + "段", s)


def num_part(s):
    """'308號四樓之7' -> '308'; '46之3號' -> '46之3'; '91號' -> '91'."""
    s = norm(s)
    m = re.match(r"(\d+(?:之\d+)?)號", s)
    return m.group(1) if m else None


def lane_part(s, unit):
    s = norm(s)
    m = re.match(rf"(\d+(?:之\d+)?){unit}", s)
    return m.group(1) if m else ""


LEASE_RE = re.compile(
    r"^(?:臺北市)?(?:[^區]{1,3}區)?(?:臺北市)?(?:[^區]{1,3}區)?"
    r"(?P<road>.+?(?:路|街|大道)(?:[一二三四五六七八九十]+段)?)"
    r"(?:(?P<lane>\d+(?:之\d+)?)巷)?"
    r"(?:(?P<alley>\d+(?:之\d+)?)弄)?"
    r"(?P<num>\d+(?:之\d+)?)號"
)


def parse_lease(addr):
    s = norm(addr)
    s = re.sub(r"(\d)[-－‐](\d)", r"\1之\2", s)        # 287-3號 -> 287之3號
    s = re.sub(r"(區)[^區路街]{1,4}里\d+鄰", r"\1", s)  # 萬華區新起里1鄰長沙街 -> 萬華區長沙街
    m = LEASE_RE.match(s)
    if not m:
        return None
    return m.group("road"), m.group("lane") or "", m.group("alley") or "", m.group("num")


def main_int(num):
    return int(num.split("之")[0])


# --- TWD97 TM2 (EPSG:3826) -> WGS84 lon/lat (GRS80 ≈ WGS84 within a metre) -----------------------
A = 6378137.0
F = 1 / 298.257222101
E2 = F * (2 - F)
EP2 = E2 / (1 - E2)
K0 = 0.9999
LON0 = math.radians(121)
E0 = 250000.0


def twd97_to_wgs84(x, y):
    m = y / K0
    mu = m / (A * (1 - E2 / 4 - 3 * E2 ** 2 / 64 - 5 * E2 ** 3 / 256))
    e1 = (1 - math.sqrt(1 - E2)) / (1 + math.sqrt(1 - E2))
    phi1 = (mu + (3 * e1 / 2 - 27 * e1 ** 3 / 32) * math.sin(2 * mu)
            + (21 * e1 ** 2 / 16 - 55 * e1 ** 4 / 32) * math.sin(4 * mu)
            + (151 * e1 ** 3 / 96) * math.sin(6 * mu)
            + (1097 * e1 ** 4 / 512) * math.sin(8 * mu))
    c1 = EP2 * math.cos(phi1) ** 2
    t1 = math.tan(phi1) ** 2
    n1 = A / math.sqrt(1 - E2 * math.sin(phi1) ** 2)
    r1 = A * (1 - E2) / (1 - E2 * math.sin(phi1) ** 2) ** 1.5
    d = (x - E0) / (n1 * K0)
    lat = phi1 - (n1 * math.tan(phi1) / r1) * (
        d ** 2 / 2 - (5 + 3 * t1 + 10 * c1 - 4 * c1 ** 2 - 9 * EP2) * d ** 4 / 24
        + (61 + 90 * t1 + 298 * c1 + 45 * t1 ** 2 - 252 * EP2 - 3 * c1 ** 2) * d ** 6 / 720)
    lon = LON0 + (d - (1 + 2 * t1 + c1) * d ** 3 / 6
                  + (5 - 2 * c1 + 28 * t1 - 3 * c1 ** 2 + 8 * EP2 + 24 * t1 ** 2) * d ** 5 / 120) / math.cos(phi1)
    return math.degrees(lon), math.degrees(lat)


# --- Shapefile (polygons only) -----------------------------------------------------------------
def read_polygons(path):
    """Returns a list of polygons; each polygon is a list of rings (lists of (x, y))."""
    b = Path(path).read_bytes()
    off, polys = 100, []
    while off < len(b):
        _, clen = struct.unpack(">ii", b[off:off + 8])
        rec = b[off + 8: off + 8 + clen * 2]
        off += 8 + clen * 2
        stype, = struct.unpack("<i", rec[:4])
        if stype != 5:
            polys.append([])
            continue
        nparts, npts = struct.unpack("<ii", rec[36:44])
        parts = list(struct.unpack(f"<{nparts}i", rec[44:44 + 4 * nparts]))
        pts_off = 44 + 4 * nparts
        pts = [struct.unpack("<2d", rec[pts_off + 16 * i: pts_off + 16 * i + 16]) for i in range(npts)]
        rings = [pts[parts[i]: parts[i + 1] if i + 1 < nparts else npts] for i in range(nparts)]
        polys.append(rings)
    return polys



def point_in_ring(x, y, ring):
    inside, j = False, len(ring) - 1
    for i in range(len(ring)):
        xi, yi = ring[i]
        xj, yj = ring[j]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi:
            inside = not inside
        j = i
    return inside


def point_in_poly(x, y, rings):
    """Even-odd rule over all rings (outer rings and holes)."""
    return sum(point_in_ring(x, y, r) for r in rings) % 2 == 1


MASK_ROAD = re.compile(r"^(?:臺北市)?(?:[^區]{1,3}區)?(?:臺北市)?(?:[^區]{1,3}區)?(.+?(?:路|街|大道)(?:[一二三四五六七八九十]+段)?)")


def mask_address(addr):
    """Report-only masking: keep the road name, hide the house number. Full addresses stay in the database."""
    m = MASK_ROAD.match(norm(addr))
    return m.group(1) + "（號碼已遮罩）" if m else "（地址已遮罩）"


def main():
    addr_files = sorted(glob.glob(str(ROOT / "data/raw/臺北市門牌位置數值資料_*.CSV")))
    if not addr_files:
        sys.exit("missing data/raw/臺北市門牌位置數值資料_*.CSV")
    addr_file = addr_files[-1]

    # 1. House-number index
    exact = {}
    by_street = defaultdict(list)  # (road, lane, alley) -> [(main, num, x, y, village, dcode)]
    by_lane = defaultdict(list)    # (road, lane)        -> same
    village_points = defaultdict(list)
    with open(addr_file, encoding="utf-8-sig", newline="") as f:
        for row in csv.DictReader(f):
            num = num_part(row["號"])
            if not num:
                continue
            road = norm(row["街路段"])
            lane = lane_part(row["巷"], "巷")
            alley = lane_part(row["弄"], "弄")
            key = (road, lane, alley, num)
            if key in exact:
                continue  # other floors of the same number share the coordinate
            x, y = float(row["橫座標"]), float(row["縱座標"])
            rec = (main_int(num), num, x, y, row["村里"], row["鄉鎮市區代碼"])
            exact[key] = rec
            by_street[(road, lane, alley)].append(rec)
            by_lane[(road, lane)].append(rec)
            village_points[(row["鄉鎮市區代碼"], row["村里"])].append((x, y))
    for lst in list(by_street.values()) + list(by_lane.values()):
        lst.sort()

    def nearest(lst, n, max_gap):
        keys = [r[0] for r in lst]
        i = bisect.bisect_left(keys, n)
        cands = lst[max(0, i - 6): i + 6]
        best = None
        for r in cands:
            gap = abs(r[0] - n)
            score = (r[0] % 2 != n % 2, gap)  # same side of the street first
            if gap <= max_gap and (best is None or score < best[0]):
                best = (score, r)
        return best[1] if best else None

    # 2. Match leases
    leases = list(csv.DictReader(open(PROCESSED / "rmfi_primary_b.csv", encoding="utf-8", newline="")))
    out, levels, fails = [], Counter(), []
    for r in leases:
        p = parse_lease(r["address"])
        hit, level = None, "unmatched"
        if p:
            road, lane, alley, num = p
            hit = exact.get((road, lane, alley, num))
            level = "exact" if hit else level
            if not hit and "之" in num:
                hit = exact.get((road, lane, alley, num.split("之")[0]))
                level = "base" if hit else level
            if not hit and (road, lane, alley) in by_street:
                hit = nearest(by_street[(road, lane, alley)], main_int(num), NEARBY_MAX)
                level = "nearby" if hit else level
            if not hit and (road, lane) in by_lane:
                hit = nearest(by_lane[(road, lane)], main_int(num), 10 ** 6)
                level = "lane" if hit else level
        if not hit:
            level = "unmatched"
            if len(fails) < 25:
                fails.append(r["address"])
        levels[level] += 1
        row = {"record_id": r["record_id"], "match_level": level, "village": "", "village_district": "",
               "lease_district": r["district"], "lng": "", "lat": ""}
        if hit:
            lng, lat = twd97_to_wgs84(hit[2], hit[3])
            row.update(village=hit[4], village_district=DISTRICT_CODE.get(hit[5], hit[5]),
                       lng=round(lng, 6), lat=round(lat, 6))
        out.append(row)

    with open(PROCESSED / "lease_village_b.csv", "w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(out[0].keys()))
        w.writeheader()
        w.writerows(out)

    # 3. Name polygons by majority vote of house numbers inside them; find neighbours.
    polys = read_polygons(ROOT / "data/raw/G97_A_CAVLGE_P.shp")
    bboxes = []
    for rings in polys:
        xs = [p[0] for r in rings for p in r]
        ys = [p[1] for r in rings for p in r]
        bboxes.append((min(xs), min(ys), max(xs), max(ys)) if xs else None)
    votes = [Counter() for _ in polys]
    for (dcode, vil), pts in village_points.items():
        for x, y in pts[:: max(1, len(pts) // 60)]:  # up to ~60 points per 里 is plenty for a vote
            for i, bb in enumerate(bboxes):
                if bb and bb[0] <= x <= bb[2] and bb[1] <= y <= bb[3] and point_in_poly(x, y, polys[i]):
                    votes[i][(dcode, vil)] += 1
                    break
    names, agreement = [], []
    for v in votes:
        if v:
            (k, c), total = v.most_common(1)[0], sum(v.values())
            names.append(k)
            agreement.append(c / total)
        else:
            names.append(None)
    dup = [k for k, c in Counter(n for n in names if n).items() if c > 1]

    vertex_owner = defaultdict(set)
    for i, rings in enumerate(polys):
        for r in rings:
            for x, y in r:
                vertex_owner[(round(x, 1), round(y, 1))].add(i)
    shared = Counter()
    for owners in vertex_owner.values():
        for a in owners:
            for b2 in owners:
                if a < b2:
                    shared[(a, b2)] += 1
    neighbours = defaultdict(set)
    for (a, b2), c in shared.items():
        if c >= 2:
            neighbours[a].add(b2)
            neighbours[b2].add(a)

    features = []
    key_to_index = {}
    for i, rings in enumerate(polys):
        if not names[i]:
            continue
        dcode, vil = names[i]
        key_to_index[(DISTRICT_CODE.get(dcode, dcode), vil)] = i
        coords = [[[round(c, 6) for c in twd97_to_wgs84(x, y)] for x, y in r] for r in rings]
        features.append({
            "type": "Feature",
            "properties": {
                "id": i, "name": vil, "district": DISTRICT_CODE.get(dcode, dcode),
                "neighbours": sorted(neighbours[i]),
            },
            "geometry": {"type": "Polygon", "coordinates": coords},
        })
    (PROCESSED / "taipei-villages.geojson").write_text(
        json.dumps({"type": "FeatureCollection", "features": features}, ensure_ascii=False), encoding="utf-8")

    # 4. Sample coverage per type: alone, and pooled with first-ring neighbours.
    lease_by_id = {r["record_id"]: r for r in leases}
    counts = defaultdict(Counter)  # type -> Counter(poly index)
    lease_poly = []
    for o in out:
        if not o["village"]:
            continue
        i = key_to_index.get((o["village_district"], o["village"]))
        r = lease_by_id[o["record_id"]]
        if i is None or not r["ping_rent"]:
            continue
        t = CATEGORY.get(r["property_type"], "整棟／整戶及其他")
        counts[t][i] += 1
        lease_poly.append((t, i))

    coverage = {}
    for t in CATEGORY.values():
        c = counts[t]
        total = sum(c.values())
        alone_ok = {i for i in range(len(polys)) if c[i] >= MIN_SAMPLE}
        pooled_ok = {i for i in range(len(polys))
                     if c[i] + sum(c[j] for j in neighbours[i]) >= MIN_SAMPLE}
        leases_alone = sum(c[i] for i in alone_ok)
        leases_pooled = sum(c[i] for i in pooled_ok)
        coverage[t] = (total, len(alone_ok), leases_alone, len(pooled_ok), leases_pooled,
                       statistics.median([c[i] for i in range(len(polys))]))

    district_mismatch = sum(1 for o in out if o["village_district"] and o["village_district"] != o["lease_district"])
    n = len(out)
    matched = n - levels["unmatched"]

    lines = ["# 村里對應報告（臺北市 PoC）— 內部分析用\n",
             f"- 門牌資料：`{Path(addr_file).name}`（不重複門牌號 {len(exact):,} 個）",
             f"- 村里界：`G97_A_CAVLGE_P.shp`，{len(polys)} 個多邊形；以門牌點多數決命名：成功 {sum(1 for x in names if x)}，"
             f"同名重複 {len(dup)}，多數決一致率中位數 {statistics.median(agreement):.1%}",
             f"- 相鄰關係：平均每個里 {statistics.mean(len(neighbours[i]) for i in range(len(polys))):.1f} 個相鄰里\n",
             "## 1. 地址對應\n",
             f"租賃資料 {n:,} 筆；對應到門牌 **{matched:,} 筆（{matched / n:.1%}）**\n",
             "| 對應方式 | 筆數 | 比例 |\n|---|---:|---:|"]
    for lv in ["exact", "base", "nearby", "lane", "unmatched"]:
        lines.append(f"| {lv} | {levels[lv]:,} | {levels[lv] / n:.1%} |")
    lines.append(f"\n- 門牌所屬行政區與租賃資料的鄉鎮市區不同：{district_mismatch} 筆")
    lines.append("\n未對應範例：\n")
    lines += [f"- `{mask_address(a)}`" for a in fails[:15]]
    lines.append(f"\n## 2. 各類型的村里樣本數（每坪租金，最低 {MIN_SAMPLE} 筆）\n")
    lines.append("| 類型 | 已對應筆數 | 里的樣本數中位數 | 足夠的里（單獨） | 涵蓋的租賃（單獨） | 足夠的里（含相鄰里合併） | 涵蓋的租賃（含合併） |")
    lines.append("|---|---:|---:|---:|---:|---:|---:|")
    for t, (total, a_n, a_l, p_n, p_l, med) in coverage.items():
        lines.append(f"| {t} | {total:,} | {med:g} | {a_n} / {len(polys)} | {a_l / total:.0%} | {p_n} / {len(polys)} | {p_l / total:.0%} |")
    lines.append("\n「含相鄰里合併」：該里樣本不足時，加上所有相鄰里的樣本（只合併一圈）。")
    (PROCESSED / "village_report.md").write_text("\n".join(lines) + "\n", encoding="utf-8")

    print("\n".join(lines))
    return 0


if __name__ == "__main__":
    sys.exit(main())
