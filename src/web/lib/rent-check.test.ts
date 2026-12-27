import { test } from "node:test";
import assert from "node:assert/strict";

import { BAND_TEXT, barPosition, chooseArea, compareRent } from "./rent-check.ts";
import type { Stat } from "./areas.ts";

const stat: Stat = {
  n: 552,
  buildings: 300,
  effectiveN: 500,
  sufficient: true,
  monthlyRentMedian: 18000,
  monthlyRentP25: 14500,
  monthlyRentP75: 21873,
  pingRentMedian: 2000,
  pingRentP25: 1600,
  pingRentP75: 2400,
  pingRentN: 540,
  provisionalIndexMedian: null,
  provisionalIndexN: 0,
};

const insufficient: Stat = {
  ...stat,
  n: 4,
  sufficient: false,
  pingRentMedian: null,
  pingRentP25: null,
  pingRentP75: null,
  pingRentN: 4,
};

/** 10 坪，月租 = 每坪租金 × 10 */
const band = (pingRent: number) => {
  const r = compareRent(pingRent * 10, 10, stat);
  assert.ok(r.ok);
  return r.band;
};

test("以每坪租金分區間（P25／中位數／P75）", () => {
  assert.equal(band(1500), "below");
  assert.equal(band(1600), "lowerMid");
  assert.equal(band(1999), "lowerMid");
  assert.equal(band(2000), "upperMid");
  assert.equal(band(2400), "upperMid");
  assert.equal(band(2401), "above");
});

test("同樣月租金、不同坪數，結果不同（比較的是單價不是總價）", () => {
  const small = compareRent(20000, 8, stat);
  const large = compareRent(20000, 14, stat);
  assert.ok(small.ok && large.ok);
  assert.equal(small.pingRent, 2500);
  assert.equal(small.band, "above");
  assert.equal(large.pingRent, 1429);
  assert.equal(large.band, "below");
});

test("與中位數的差距百分比、樣本數用每坪樣本數", () => {
  const r = compareRent(25000, 10, stat);
  assert.ok(r.ok);
  assert.equal(r.diffFromMedianPct, 25);
  assert.equal(r.n, 540);
});

test("樣本不足時不比較", () => {
  assert.deepEqual(compareRent(15000, 8, insufficient), { ok: false, reason: "insufficient" });
});

test("無效租金或坪數", () => {
  assert.deepEqual(compareRent(0, 8, stat), { ok: false, reason: "invalid" });
  assert.deepEqual(compareRent(15000, 0, stat), { ok: false, reason: "invalid" });
  assert.deepEqual(compareRent(Number.NaN, 8, stat), { ok: false, reason: "invalid" });
});

test("比較區域：本里 → 本里＋相鄰里 → 行政區", () => {
  const district = { name: "中山區", byType: { 套房: stat } };
  const richVillage = { name: "松江里", byType: { 套房: stat }, pooled: { 套房: null } };
  const pooledVillage = {
    name: "集英里",
    byType: { 套房: insufficient },
    pooled: { 套房: { ...stat, villages: [10, 11, 12, 13] } },
  };
  const thinVillage = { name: "某里", byType: { 套房: insufficient }, pooled: { 套房: null } };

  assert.equal(chooseArea(richVillage, district, "套房")?.scope, "village");
  const pooled = chooseArea(pooledVillage, district, "套房");
  assert.equal(pooled?.scope, "pooled");
  assert.equal(pooled?.neighboursUsed, 3);
  assert.equal(chooseArea(thinVillage, district, "套房")?.scope, "district");
  assert.equal(chooseArea(null, district, "套房")?.scope, "district");
  assert.equal(chooseArea(null, null, "套房"), null);
});

test("位置條：P25 在 1/3、P75 在 2/3，超出範圍時夾在 0～1", () => {
  assert.equal(barPosition(100, 100, 200), 1 / 3);
  assert.equal(barPosition(200, 100, 200), 2 / 3);
  assert.equal(barPosition(-1000, 100, 200), 0);
  assert.equal(barPosition(5000, 100, 200), 1);
});

test("區間文字：低於 P25 表示至少約 75% 的樣本較高，不用「便宜／貴」評價", () => {
  assert.match(BAND_TEXT.below, /至少約 75% .*比這個高/);
  assert.match(BAND_TEXT.above, /至少約 75% .*比這個低/);
  for (const text of Object.values(BAND_TEXT)) assert.doesNotMatch(text, /便宜|貴|合理/);
});
