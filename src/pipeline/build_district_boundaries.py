"""Build the 臺北市 district boundary GeoJSON the map uses for the choropleth and click lookup.

Input:
    towns-10t.json from the taiwan-atlas package (TopoJSON, MIT license), which is pre-built from the
    內政部 鄉鎮市區界線 open data (政府資料開放授權條款第 1 版). Download it once, e.g.
        curl -sSL -o /tmp/towns-10t.json https://cdn.jsdelivr.net/npm/taiwan-atlas@2021.9.20/towns-10t.json

Output:
    src/web/data/generated/taipei-districts.json   one Polygon/MultiPolygon per 行政區, property `name`

Usage:
    python3 -I src/pipeline/build_district_boundaries.py /tmp/towns-10t.json [--out <path>]
"""

import argparse
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DEFAULT_OUT = ROOT / "src/web/data/generated/taipei-districts.json"
COUNTY_NAMES = {"臺北市", "台北市"}


def decode_arcs(topo):
    """Delta-decode and de-quantize every arc into [lon, lat] lists."""
    tr = topo.get("transform")
    out = []
    for arc in topo["arcs"]:
        x = y = 0
        pts = []
        for p in arc:
            if tr:
                x += p[0]
                y += p[1]
                pts.append([
                    round(x * tr["scale"][0] + tr["translate"][0], 6),
                    round(y * tr["scale"][1] + tr["translate"][1], 6),
                ])
            else:
                pts.append([p[0], p[1]])
        out.append(pts)
    return out


def ring(arcs, indexes):
    coords = []
    for i in indexes:
        pts = arcs[i] if i >= 0 else arcs[~i][::-1]
        # Consecutive arcs share their joining point.
        coords.extend(pts if not coords else pts[1:])
    return coords


def geometry(arcs, g):
    if g["type"] == "Polygon":
        return {"type": "Polygon", "coordinates": [ring(arcs, r) for r in g["arcs"]]}
    if g["type"] == "MultiPolygon":
        return {
            "type": "MultiPolygon",
            "coordinates": [[ring(arcs, r) for r in poly] for poly in g["arcs"]],
        }
    raise ValueError(f"unexpected geometry type {g['type']}")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("topojson")
    ap.add_argument("--out", default=str(DEFAULT_OUT))
    args = ap.parse_args()

    topo = json.loads(Path(args.topojson).read_text(encoding="utf-8"))
    arcs = decode_arcs(topo)
    features = []
    for g in topo["objects"]["towns"]["geometries"]:
        props = g.get("properties", {})
        if props.get("COUNTYNAME") not in COUNTY_NAMES:
            continue
        features.append({
            "type": "Feature",
            "properties": {"name": props["TOWNNAME"]},
            "geometry": geometry(arcs, g),
        })
    if not features:
        raise SystemExit("no 臺北市 towns found in input")
    features.sort(key=lambda f: f["properties"]["name"])

    out = {
        "type": "FeatureCollection",
        "source": "內政部 鄉鎮市區界線（via taiwan-atlas towns-10t.json）",
        "features": features,
    }
    Path(args.out).write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"wrote {len(features)} districts to {args.out}")


if __name__ == "__main__":
    main()
