import { test } from "node:test";
import assert from "node:assert/strict";

import { COUNTIES } from "./counties.ts";
import {
  findPropertyByAddress,
  getPropertiesInCounty,
  resolveCountyFromAddress,
} from "./address-search.ts";
import { SAMPLE_PROPERTIES } from "./sample-properties.ts";

const countySlug = (query: string) =>
  resolveCountyFromAddress(query)?.slug ?? null;

test("地址完全相符時找到建物（忽略臺／台與空白）", () => {
  assert.equal(
    findPropertyByAddress("臺北市大安區範例路1號")?.id,
    "sample-taipei-1",
  );
  assert.equal(
    findPropertyByAddress(" 台北市大安區範例路1號 ")?.id,
    "sample-taipei-1",
  );
});

test("地址只有部分相符時不算命中（避免 1號 誤中 12號）", () => {
  assert.equal(findPropertyByAddress("臺中市西屯區範例路1號"), null);
  assert.equal(findPropertyByAddress("臺中市西屯區範例路"), null);
});

test("空白輸入不命中", () => {
  assert.equal(findPropertyByAddress("   "), null);
});

test("範例建物的縣市 slug 都存在", () => {
  const slugs = new Set(COUNTIES.map((c) => c.slug));
  for (const p of SAMPLE_PROPERTIES) {
    assert.ok(slugs.has(p.countySlug), p.id);
  }
});

test("可依縣市取得範例建物", () => {
  assert.equal(getPropertiesInCounty("taipei").length, 2);
  assert.equal(getPropertiesInCounty("hualien").length, 0);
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
