"""
一次性地址地理編碼（臺北市試點），使用 OpenStreetMap Nominatim 公開伺服器。

政策依據（務必先閱讀）：
https://operations.osmfoundation.org/policies/nominatim/

本腳本遵守的規則：
- 單執行緒、單一程序，請求間隔至少 1 秒（伺服器上限為每秒 1 次）。
- 使用可識別專案的 User-Agent，不使用程式庫預設值。
- 所有結果（包含查無結果）都寫入本機快取，相同地址不重複請求。
- 只送出地址字串，不送出任何個人資料或房源 ID。
- 僅供一次性批次使用；不要排程定期執行（政策列為批次行為，限制較嚴）。
- 結果需標示 © OpenStreetMap 貢獻者（ODbL）。

用法：
    python src/pipeline/geocode_nominatim.py \
        --input data/processed/listing_addresses.csv \
        --output data/processed/geocoded_addresses.csv

輸入 CSV 需包含欄位 `address`（每列一個地址）。
快取與輸出都在 data/processed/，已列入 .gitignore，不提交到 git。
"""

from __future__ import annotations

import argparse
import csv
import json
import re
import sqlite3
import sys
import time
import unicodedata
import urllib.parse
import urllib.request
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path

NOMINATIM_URL = "https://nominatim.openstreetmap.org/search"

# 專案識別資訊（不含個人姓名或電子郵件）。
USER_AGENT = (
    "tw-rental-transparency-map/0.1 "
    "(https://github.com/liilee111/tw-rental-transparency-map)"
)

# 伺服器上限為每秒 1 次；保守設為 1.1 秒。
MIN_INTERVAL_SECONDS = 1.1

# 臺北市大致範圍 [西, 南, 東, 北]，用於 bounded 查詢。
TAIPEI_VIEWBOX = "121.40,24.96,121.70,25.22"

# 連續錯誤超過此數量就停止，避免對伺服器造成持續壓力。
MAX_CONSECUTIVE_ERRORS = 20

# 行政區等級的 OSM 類型，用來標示精確度。
_HOUSE_TYPES = {"house", "building", "house_number"}
_ROAD_TYPES = {"road", "street", "highway"}
_AREA_TYPES = {"suburb", "city_district", "city", "county", "state", "neighbourhood"}


def normalize_address(raw: str) -> str:
    """
    查詢用的地址字串：全形轉半形、移除空白、去除樓層／室號後綴。

    例如「臺北市大安區和平東路一段1號5樓之2」→「臺北市大安區和平東路一段1號」。
    保留「臺」，由 Nominatim 比對；快取鍵另由 cache_key() 處理。
    """
    s = unicodedata.normalize("NFKC", raw)
    s = re.sub(r"\s+", "", s)
    # 門牌號之後的樓層、室號不影響座標，移除以提高相同門牌的重複利用率。
    s = re.sub(r"(\d+號)[^號]*$", r"\1", s)
    return s


def cache_key(query: str) -> str:
    """快取鍵：臺／台視為相同。"""
    return query.replace("臺", "台")


def classify_precision(
    addresstype: str | None,
    osm_type: str | None,
    category: str | None = None,
) -> str:
    """
    將 Nominatim 回傳的類型轉成精確度標籤。

    道路結果的 category 為 "highway"（type 例如 secondary），
    所以除了 addresstype 之外也要看 category。
    """
    t = (addresstype or osm_type or "").lower()
    if t in _HOUSE_TYPES:
        return "門牌"
    if t in _ROAD_TYPES or (category or "").lower() == "highway":
        return "路段"
    if t in _AREA_TYPES:
        return "行政區"
    return "其他"


@dataclass
class GeocodeResult:
    status: str  # ok | not_found
    lat: float | None
    lng: float | None
    precision: str | None
    display_name: str | None


class Cache:
    """SQLite 快取：只儲存 ok 與 not_found 兩種結果；錯誤不寫入，下次會重試。"""

    def __init__(self, path: Path) -> None:
        path.parent.mkdir(parents=True, exist_ok=True)
        self.conn = sqlite3.connect(path)
        self.conn.execute(
            """
            CREATE TABLE IF NOT EXISTS geocodes (
                query TEXT PRIMARY KEY,
                status TEXT NOT NULL,
                lat REAL,
                lng REAL,
                precision TEXT,
                display_name TEXT,
                geocoded_at TEXT NOT NULL
            )
            """
        )
        self.conn.commit()

    def get(self, key: str) -> GeocodeResult | None:
        row = self.conn.execute(
            "SELECT status, lat, lng, precision, display_name FROM geocodes WHERE query = ?",
            (key,),
        ).fetchone()
        if row is None:
            return None
        return GeocodeResult(*row)

    def put(self, key: str, result: GeocodeResult) -> None:
        self.conn.execute(
            """
            INSERT OR REPLACE INTO geocodes
                (query, status, lat, lng, precision, display_name, geocoded_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (
                key,
                result.status,
                result.lat,
                result.lng,
                result.precision,
                result.display_name,
                datetime.now(timezone.utc).isoformat(timespec="seconds"),
            ),
        )
        self.conn.commit()

    def close(self) -> None:
        self.conn.close()


def query_nominatim(query: str) -> dict | None:
    """
    呼叫 Nominatim 搜尋一次。回傳第一筆結果；查無結果回傳 None。
    網路或伺服器錯誤會拋出例外，由呼叫端處理（不寫入快取）。
    """
    params = urllib.parse.urlencode(
        {
            "q": query,
            "format": "jsonv2",
            "addressdetails": 1,
            "limit": 1,
            "countrycodes": "tw",
            "viewbox": TAIPEI_VIEWBOX,
            "bounded": 1,
        }
    )
    request = urllib.request.Request(
        f"{NOMINATIM_URL}?{params}",
        headers={"User-Agent": USER_AGENT, "Accept": "application/json"},
    )
    with urllib.request.urlopen(request, timeout=30) as response:
        data = json.loads(response.read().decode("utf-8"))
    return data[0] if data else None


def to_result(hit: dict | None) -> GeocodeResult:
    if hit is None:
        return GeocodeResult("not_found", None, None, None, None)
    return GeocodeResult(
        status="ok",
        lat=float(hit["lat"]),
        lng=float(hit["lon"]),
        precision=classify_precision(
            hit.get("addresstype"), hit.get("type"), hit.get("category")
        ),
        display_name=hit.get("display_name"),
    )


def read_addresses(path: Path) -> list[str]:
    """讀取 address 欄位，去除空白與重複（保留原始順序）。"""
    seen: dict[str, None] = {}
    with path.open(encoding="utf-8-sig", newline="") as f:
        for row in csv.DictReader(f):
            raw = (row.get("address") or "").strip()
            if raw:
                seen.setdefault(raw, None)
    return list(seen)


def run(input_path: Path, output_path: Path, cache_path: Path) -> int:
    addresses = read_addresses(input_path)
    cache = Cache(cache_path)

    pending = []
    for raw in addresses:
        query = normalize_address(raw)
        if cache.get(cache_key(query)) is None:
            pending.append((raw, query))

    print(f"地址總數（去重）：{len(addresses)}；需要查詢：{len(pending)}；已快取：{len(addresses) - len(pending)}")

    last_request = 0.0
    consecutive_errors = 0
    for i, (raw, query) in enumerate(pending, start=1):
        wait = MIN_INTERVAL_SECONDS - (time.monotonic() - last_request)
        if wait > 0:
            time.sleep(wait)

        last_request = time.monotonic()
        try:
            result = to_result(query_nominatim(query))
        except Exception as exc:  # 網路或 HTTP 錯誤：不寫入快取，留待重試
            consecutive_errors += 1
            print(f"[{i}/{len(pending)}] 錯誤（未快取）：{type(exc).__name__}", file=sys.stderr)
            if consecutive_errors >= MAX_CONSECUTIVE_ERRORS:
                print("連續錯誤過多，已停止。請稍後再執行（已完成的結果已快取）。", file=sys.stderr)
                break
            continue

        consecutive_errors = 0
        cache.put(cache_key(query), result)
        if i % 25 == 0 or i == len(pending):
            print(f"[{i}/{len(pending)}] 完成")

    write_output(addresses, cache, output_path)
    cache.close()
    return 0


def write_output(addresses: list[str], cache: Cache, output_path: Path) -> None:
    output_path.parent.mkdir(parents=True, exist_ok=True)
    with output_path.open("w", encoding="utf-8-sig", newline="") as f:
        writer = csv.writer(f)
        writer.writerow(
            ["address", "query", "status", "lat", "lng", "precision", "display_name", "attribution"]
        )
        for raw in addresses:
            query = normalize_address(raw)
            result = cache.get(cache_key(query))
            if result is None:
                writer.writerow([raw, query, "not_queried", "", "", "", "", ""])
                continue
            writer.writerow(
                [
                    raw,
                    query,
                    result.status,
                    result.lat if result.lat is not None else "",
                    result.lng if result.lng is not None else "",
                    result.precision or "",
                    result.display_name or "",
                    "© OpenStreetMap 貢獻者（ODbL）",
                ]
            )


def main() -> int:
    parser = argparse.ArgumentParser(description="臺北市試點地址一次性地理編碼（Nominatim）")
    parser.add_argument("--input", type=Path, required=True, help="含 address 欄位的 CSV")
    parser.add_argument("--output", type=Path, required=True, help="輸出 CSV")
    parser.add_argument(
        "--cache",
        type=Path,
        default=Path("data/processed/geocode_cache.sqlite"),
        help="SQLite 快取檔（預設 data/processed/geocode_cache.sqlite）",
    )
    args = parser.parse_args()
    return run(args.input, args.output, args.cache)


if __name__ == "__main__":
    raise SystemExit(main())
