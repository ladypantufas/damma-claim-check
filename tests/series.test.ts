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
