// All numbers that decide a verdict live in this one file (guide 5.3).
// ESTIMATES: calibrate with the team's real test base (guide section 9).

import type { Metric } from "../claims/schema";

export const TOLERANCES: Record<Metric, { kind: "relative" | "points"; value: number }> = {
  price: { kind: "relative", value: 0.02 }, // up to 2% relative difference
  price_change_pct: { kind: "points", value: 3 }, // up to 3 percentage points
  market_cap: { kind: "relative", value: 0.05 },
  volume_24h: { kind: "relative", value: 0.15 }, // volume differs between sources
  pool_liquidity: { kind: "relative", value: 0.15 },
};

/**
 * Largest accepted distance (seconds) between the claim time and the data
 * point used. Beyond it the verdict is Inconclusive: low_granularity.
 */
export const MAX_GAP_SECONDS: Record<Metric, number> = {
  price: 2 * 3600,
  price_change_pct: 2 * 3600,
  market_cap: 2 * 3600,
  volume_24h: 2 * 3600,
  pool_liquidity: 2 * 3600, // CoinGecko only has current liquidity: older claims cannot be checked
};

/** Accepted ways of writing a period for price_change_pct, in seconds. */
export function periodSeconds(period: string | null): number | null {
  if (!period) return null;
  const s = period.toLowerCase().trim();
  if (/^(24 ?h|1 ?d|day|dia|today|hoje|24 hours|24 horas)$/.test(s)) return 86400;
  if (/^(7 ?d|week|semana|1 ?w|7 days|7 dias)$/.test(s)) return 7 * 86400;
  const m = s.match(/^(\d+)\s*(h|hours?|horas?|d|days?|dias?)$/);
  if (!m) return null;
  return Number(m[1]) * (m[2].startsWith("h") ? 3600 : 86400);
}

/**
 * Price claims are compared with the whole range traded (low to high) in the
 * hourly candles that overlap this window before the publication time, not
 * only with the closest point. News is written minutes after the move, and a
 * single hourly point can miss a short peak (real case: "TRUMP clears $1",
 * 01/12/2026). ESTIMATE: calibrate with the team's test base.
 */
export const PRICE_RANGE_LOOKBACK_SECONDS = 3600;

/**
 * Evidence strength (guide 5.4). A verdict "concludes" only when the data point is
 * within this many seconds of the claim time and is a single value. Hourly data and
 * price compared with the hour's low-high range only "indicate".
 */
export const CONCLUDES_MAX_GAP_SECONDS = 15 * 60;

/**
 * Metrics that never "conclude": reported volume and liquidity can be inflated
 * by wash trading, so a match with CoinGecko data only indicates.
 * Reference: Cong, Li, Tang and Yang (2023), "Crypto Wash Trading", Management Science.
 */
export const INDICATES_ONLY: Partial<Record<Metric, string>> = {
  volume_24h: "Reported trading volume can include wash trading (Cong et al., 2023, Crypto Wash Trading, Management Science), so this result only indicates.",
  pool_liquidity: "Pool liquidity can be moved or inflated in a short time, and related volume can include wash trading (Cong et al., 2023, Crypto Wash Trading, Management Science), so this result only indicates.",
};

/**
 * Price levels (real case 12/12/2026: "pulling back towards $0.2411").
 * ESTIMATES, to calibrate with the real test base:
 * - window: how far back before publication a past move ("pulled back to", "reached")
 *   and the touch count are looked up;
 * - touch tolerance: an hourly candle "touches" a level when its low-high range
 *   comes within this relative distance of the level.
 */
export const PRICE_LEVEL_WINDOW_SECONDS = 24 * 3600; // chosen by the team 12/12/2026 (was 7 days)
export const PRICE_LEVEL_TOUCH_TOLERANCE = 0.01;
