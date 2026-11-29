import { test } from "node:test";
import assert from "node:assert/strict";

import { COUNTIES } from "./counties.ts";
import { normalize, searchCounties } from "./county-search.ts";

const names = (query: string) => searchCounties(query).map((c) => c.name);

test("有 22 個縣市，slug 不重複", () => {
  assert.equal(COUNTIES.length, 22);
  assert.equal(new Set(COUNTIES.map((c) => c.slug)).size, 22);
});

test("normalize：臺／台、空白、全形", () => {
  assert.equal(normalize("臺北市"), "台北市");
  assert.equal(normalize(" 台 北 "), "台北");
  assert.equal(normalize("ＴＡＩＰＥＩ"), "taipei");
});

test("「台」與「臺」都找得到臺北市", () => {
  for (const q of ["台北", "臺北", "台北市", "臺北市", " 台北 "]) {
    assert.equal(names(q)[0], "臺北市", q);
  }
});

test("可省略「市／縣」", () => {
  assert.deepEqual(names("高雄"), ["高雄市"]);
  assert.deepEqual(names("花蓮"), ["花蓮縣"]);
  assert.deepEqual(names("台東"), ["臺東縣"]);
});

test("名稱相同的市與縣都會列出；寫明市／縣時只列一個", () => {
  assert.deepEqual(names("新竹"), ["新竹市", "新竹縣"]);
  assert.deepEqual(names("嘉義"), ["嘉義市", "嘉義縣"]);
  assert.deepEqual(names("新竹縣"), ["新竹縣"]);
  assert.deepEqual(names("嘉義市"), ["嘉義市"]);
});

test("完全相同的排在開頭相同之前，再來才是只包含", () => {
  assert.deepEqual(names("台"), ["臺北市", "臺中市", "臺南市", "臺東縣"]);
  // 「北」：開頭相同的沒有，只包含的依原順序
  assert.deepEqual(names("北"), ["臺北市", "新北市"]);
});

test("別名：馬祖 → 連江縣", () => {
  assert.deepEqual(names("馬祖"), ["連江縣"]);
});

test("查無結果與空白輸入回傳空陣列", () => {
  assert.deepEqual(names("東京"), []);
  assert.deepEqual(names(""), []);
  assert.deepEqual(names("   "), []);
});
