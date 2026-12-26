import { test } from "node:test";
import assert from "node:assert/strict";

import { COUNTIES } from "./counties.ts";
import {
  findPropertyByAddress,
  getPropertiesInCounty,
  resolveCountyFromAddress,
  resolvePlaceFromAddress,
} from "./address-search.ts";
import type { Property } from "./properties.ts";

// 測試用的假資料，只存在於測試檔中，不會出現在網站上。
const FIXTURES: Property[] = [
  {
    id: "fixture-taipei-1",
    countySlug: "taipei",
    address: "臺北市大安區測試路1號",
    position: [121.5436, 25.0264],
    propertyType: "套房",
    listedRentPerMonth: 18000,
    source: "測試資料",
    updatedAt: "2026-01-01",
  },
  {
    id: "fixture-taichung-12",
    countySlug: "taichung",
    address: "臺中市西屯區測試路12號",
    position: [120.6512, 24.1812],
    propertyType: "雅房",
    listedRentPerMonth: 9000,
    source: "測試資料",
    updatedAt: "2026-01-01",
  },
];

const countySlug = (query: string) =>
  resolveCountyFromAddress(query)?.slug ?? null;

test("地址完全相符時找到建物（忽略臺／台與空白）", () => {
  assert.equal(
    findPropertyByAddress("臺北市大安區測試路1號", FIXTURES)?.id,
    "fixture-taipei-1",
  );
  assert.equal(
    findPropertyByAddress(" 台北市大安區測試路1號 ", FIXTURES)?.id,
    "fixture-taipei-1",
  );
});

test("地址只有部分相符時不算命中（避免 1號 誤中 12號）", () => {
  assert.equal(
    findPropertyByAddress("臺中市西屯區測試路1號", FIXTURES),
    null,
  );
  assert.equal(findPropertyByAddress("臺中市西屯區測試路", FIXTURES), null);
});

test("空白輸入不命中", () => {
  assert.equal(findPropertyByAddress("   ", FIXTURES), null);
});

test("沒有建物資料時一律查無", () => {
  assert.equal(findPropertyByAddress("臺北市大安區測試路1號", []), null);
});

test("可依縣市取得建物", () => {
  assert.equal(getPropertiesInCounty("taipei", FIXTURES).length, 1);
  assert.equal(getPropertiesInCounty("hualien", FIXTURES).length, 0);
});

test("完整地址可判斷縣市", () => {
  assert.equal(countySlug("臺北市大安區和平東路1號"), "taipei");
  assert.equal(countySlug("新竹縣竹北市某路1號"), "hsinchu-county");
  assert.equal(countySlug("新竹市東區某路1號"), "hsinchu-city");
  assert.equal(countySlug("馬祖南竿某路1號"), "lienchiang");
});

test("簡稱唯一對應時可判斷縣市，有歧義時回傳 null", () => {
  assert.equal(countySlug("台北大安區某路1號"), "taipei");
  assert.equal(countySlug("新竹東區某路1號"), null); // 新竹市／新竹縣皆可
});

test("無法判斷縣市時回傳 null", () => {
  assert.equal(countySlug("某某路1號"), null);
  assert.equal(countySlug(""), null);
});

test("縣市 slug 都存在於縣市清單", () => {
  const slugs = new Set(COUNTIES.map((c) => c.slug));
  for (const p of FIXTURES) {
    assert.ok(slugs.has(p.countySlug), p.id);
  }
});

test("開頭有郵遞區號時仍可判斷縣市", () => {
  assert.equal(countySlug("104臺北市中山區某路1號"), "taipei");
});

test("從地址找出行政區與里", () => {
  const districts = [{ name: "中山區" }, { name: "萬華區" }, { name: "內湖區" }];
  const villages = [
    { name: "中吉里", district: "中山區" },
    { name: "中央里", district: "中山區" },
    { name: "中央里", district: "內湖區" },
  ];
  const place = (q: string) => {
    const r = resolvePlaceFromAddress(q, districts, villages);
    return r && [r.district, r.village?.name ?? null];
  };
  assert.deepEqual(place("台北市中山區某路100號"), ["中山區", null]);
  assert.deepEqual(place("臺北市中山區中吉里某路1號"), ["中山區", "中吉里"]);
  assert.deepEqual(place("臺北市中吉里"), ["中山區", "中吉里"]);
  assert.deepEqual(place("臺北市內湖區中央里"), ["內湖區", "中央里"]);
  assert.equal(place("臺北市中央里"), null); // 兩區都有
  assert.deepEqual(place("臺北市萬華區中吉里"), ["萬華區", null]); // 區與里不符
  assert.equal(place("臺北市某路1號"), null);
});
