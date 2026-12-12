// Pure helpers for picking values out of CoinGecko time series.

export interface Observation {
  value: number;
  /** ISO 8601 time of the data point actually used. */
  observed_at: string;
  /** Distance between the requested time and the data point, in seconds. */
  gap_seconds: number;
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
