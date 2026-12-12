// Pure helpers for picking values out of CoinGecko time series.

export interface Observation {
  value: number;
  /** ISO 8601 time of the data point actually used. */
  observed_at: string;
  /** Distance between the requested time and the data point, in seconds. */
  gap_seconds: number;
  /** Lowest and highest price traded around the requested time, when known. */
  range?: { low: number; high: number; from: string; to: string };
}

/** Points are [unix_ms, value]. Returns the point closest to `atMs`, or null. */
export function nearestPoint(points: [number, number][], atMs: number): Observation | null {
  let best: [number, number] | null = null;
  for (const p of points) {
    if (!Array.isArray(p) || typeof p[0] !== "number" || typeof p[1] !== "number") continue;
    if (!best || Math.abs(p[0] - atMs) < Math.abs(best[0] - atMs)) best = p;
  }
  if (!best) return null;
  return {
    value: best[1],
    observed_at: new Date(best[0]).toISOString(),
    gap_seconds: Math.round(Math.abs(best[0] - atMs) / 1000),
  };
}

/** OHLCV candle: [unix_seconds, open, high, low, close, volume]. */
export type Candle = [number, number, number, number, number, number];

/**
 * Returns the candle that contains `atSec` (start <= at < start + size),
 * or null when there is none (no trades in that interval, or no data).
 */
export function candleContaining(candles: Candle[], atSec: number, sizeSec: number): Candle | null {
  for (const c of candles) {
    if (c[0] <= atSec && atSec < c[0] + sizeSec) return c;
  }
  return null;
}

/** Sum of candle volumes in the window (atSec - windowSec, atSec]. */
export function volumeInWindow(candles: Candle[], atSec: number, windowSec: number): number {
  return candles
    .filter((c) => c[0] > atSec - windowSec && c[0] <= atSec)
    .reduce((sum, c) => sum + c[5], 0);
}

/**
 * Low and high of the candles whose interval overlaps (atSec - lookbackSec, atSec].
 * `stampIs`: "start" when the candle time is when it opens (GeckoTerminal onchain),
 * "end" when it is when it closes (CoinGecko /coins/{id}/ohlc).
 */
export function rangeAround(
  candles: Candle[] | [number, number, number, number, number][],
  atSec: number,
  lookbackSec: number,
  sizeSec: number,
  stampIs: "start" | "end",
): { low: number; high: number; from: string; to: string } | null {
  let low = Infinity;
  let high = -Infinity;
  let from = Infinity;
  let to = -Infinity;
  for (const c of candles) {
    if (!Array.isArray(c) || c.slice(0, 5).some((x) => typeof x !== "number")) continue;
    const start = stampIs === "start" ? c[0] : c[0] - sizeSec;
    const end = start + sizeSec;
    if (end <= atSec - lookbackSec || start > atSec) continue;
    low = Math.min(low, c[3]);
    high = Math.max(high, c[2]);
    from = Math.min(from, start);
    to = Math.max(to, end);
  }
  if (!Number.isFinite(low) || !Number.isFinite(high)) return null;
  return { low, high, from: new Date(from * 1000).toISOString(), to: new Date(to * 1000).toISOString() };
}
