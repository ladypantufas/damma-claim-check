import { test } from "node:test";
import assert from "node:assert/strict";
import { candleContaining, nearestPoint, volumeInWindow, type Candle } from "../src/lib/coingecko/series";

test("nearestPoint picks the closest point and reports the gap", () => {
  const h = 3_600_000;
  const points: [number, number][] = [[0, 1], [h, 2], [2 * h, 3]];
  const r = nearestPoint(points, h + 10 * 60_000);
  assert.equal(r?.value, 2);
  assert.equal(r?.gap_seconds, 600);
  assert.equal(r?.observed_at, new Date(h).toISOString());
});

test("nearestPoint returns null for empty or malformed series", () => {
  assert.equal(nearestPoint([], 0), null);
  assert.equal(nearestPoint([["x", 1]] as unknown as [number, number][], 0), null);
});

test("candleContaining finds the candle that covers the time", () => {
  const c: Candle[] = [[7200, 1, 2, 0.5, 1.5, 10], [3600, 1, 1, 1, 1, 5]];
  assert.deepEqual(candleContaining(c, 7300, 3600), c[0]);
  assert.equal(candleContaining(c, 20000, 3600), null);
});

test("volumeInWindow sums only candles inside the window", () => {
  const c: Candle[] = [[0, 0, 0, 0, 0, 1], [3600, 0, 0, 0, 0, 2], [7200, 0, 0, 0, 0, 4]];
  assert.equal(volumeInWindow(c, 7200, 7200), 6);
});

// Real CoinGecko /coins/official-trump/ohlc/range rows (hourly, stamped at candle close), 01/12/2026.
import { rangeAround } from "../src/lib/coingecko/series";
test("range around 16:50 uses the 15-16h and 16-17h candles (close-stamped)", () => {
  const rows: [number, number, number, number, number][] = [
    [1796137200, 0.828633, 0.883378, 0.819918, 0.86968], // closes 15:00
    [1796140800, 0.869683, 1.03, 0.858709, 1.024], // closes 16:00
    [1796144400, 1.023, 1.097, 0.926529, 0.941685], // closes 17:00
    [1796148000, 0.941729, 0.94546, 0.919861, 0.923351], // closes 18:00
  ];
  const at = Date.parse("2026-12-01T16:50:43Z") / 1000;
  const r = rangeAround(rows, at, 3600, 3600, "end");
  assert.deepEqual([r?.low, r?.high, r?.from, r?.to], [0.858709, 1.097, "2026-12-01T15:00:00.000Z", "2026-12-01T17:00:00.000Z"]);
});
test("range with start-stamped candles (onchain)", () => {
  const r = rangeAround([[1000, 1, 2, 0.5, 1.5, 10], [4600, 1.5, 3, 1.2, 2, 10], [8200, 2, 9, 2, 2, 10]], 5000, 3600, 3600, "start");
  assert.deepEqual([r?.low, r?.high], [0.5, 3]);
});
test("no candles: null", () => assert.equal(rangeAround([], 5000, 3600, 3600, "end"), null));
