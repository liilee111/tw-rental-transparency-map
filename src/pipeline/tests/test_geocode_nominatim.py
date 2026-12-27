"""geocode_nominatim 的離線測試（不連線到 Nominatim）。

執行：python3 -m unittest discover -s src/pipeline/tests -v
"""

import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from geocode_nominatim import (  # noqa: E402
    Cache,
    GeocodeResult,
    cache_key,
    classify_precision,
    normalize_address,
    to_result,
)


class NormalizeAddressTest(unittest.TestCase):
    def test_removes_spaces_and_converts_fullwidth(self):
        self.assertEqual(normalize_address("臺北市 大安區　和平東路１號"), "臺北市大安區和平東路1號")

    def test_drops_floor_and_room_after_house_number(self):
        self.assertEqual(
            normalize_address("臺北市大安區和平東路一段1號5樓之2"),
            "臺北市大安區和平東路一段1號",
        )

    def test_keeps_address_without_house_number(self):
        self.assertEqual(normalize_address("臺北市大安區和平東路"), "臺北市大安區和平東路")


class CacheKeyTest(unittest.TestCase):
    def test_taiwan_and_tai_share_one_key(self):
        self.assertEqual(cache_key("臺北市大安區"), cache_key("台北市大安區"))


class PrecisionTest(unittest.TestCase):
    def test_house_level(self):
        self.assertEqual(classify_precision("house", None), "門牌")

    def test_road_level(self):
        self.assertEqual(classify_precision("road", None), "路段")

    def test_highway_category_is_road_level(self):
        # 實測：道路結果 category 為 highway，type 為 secondary
        self.assertEqual(classify_precision("secondary", "way", "highway"), "路段")

    def test_district_level(self):
        self.assertEqual(classify_precision("suburb", None), "行政區")

    def test_falls_back_to_osm_type_and_unknown(self):
        self.assertEqual(classify_precision(None, "building"), "門牌")
        self.assertEqual(classify_precision(None, None), "其他")


class ToResultTest(unittest.TestCase):
    def test_no_hit_is_not_found(self):
        self.assertEqual(to_result(None).status, "not_found")

    def test_hit_is_parsed(self):
        result = to_result(
            {
                "lat": "25.0264",
                "lon": "121.5436",
                "addresstype": "house",
                "display_name": "示例",
            }
        )
        self.assertEqual(result.status, "ok")
        self.assertAlmostEqual(result.lat, 25.0264)
        self.assertAlmostEqual(result.lng, 121.5436)
        self.assertEqual(result.precision, "門牌")


class CacheTest(unittest.TestCase):
    def test_round_trip_and_overwrite(self):
        with tempfile.TemporaryDirectory() as tmp:
            cache = Cache(Path(tmp) / "cache.sqlite")
            self.assertIsNone(cache.get("臺北市測試"))

            cache.put("臺北市測試", GeocodeResult("not_found", None, None, None, None))
            self.assertEqual(cache.get("臺北市測試").status, "not_found")

            cache.put("臺北市測試", GeocodeResult("ok", 25.0, 121.5, "門牌", "x"))
            hit = cache.get("臺北市測試")
            self.assertEqual((hit.status, hit.lat, hit.precision), ("ok", 25.0, "門牌"))
            cache.close()


if __name__ == "__main__":
    unittest.main()
