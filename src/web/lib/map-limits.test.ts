import { test } from "node:test";
import assert from "node:assert/strict";

import { TAIWAN_BOUNDS } from "./map-config.ts";
import { viewLimits } from "./map-limits.ts";

test("各種螢幕比例下，可視範圍都包含全台，且不會大到出現其他大陸", () => {
  for (const [w, h] of [[1920, 1000], [1280, 744], [900, 744], [375, 664], [375, 300]]) {
    const limits = viewLimits(TAIWAN_BOUNDS, w, h, 24);
    assert.ok(limits);
    const [[west, south], [east, north]] = limits.maxBounds;
    assert.ok(west <= TAIWAN_BOUNDS[0][0] && south <= TAIWAN_BOUNDS[0][1], `${w}x${h}`);
    assert.ok(east >= TAIWAN_BOUNDS[1][0] && north >= TAIWAN_BOUNDS[1][1], `${w}x${h}`);
    assert.ok(west > 110 && east < 130 && south > 15 && north < 32, `${w}x${h}`);
  }
});

test("容器比留白還小時不設限制", () => {
  assert.equal(viewLimits(TAIWAN_BOUNDS, 40, 40, 24), null);
});
