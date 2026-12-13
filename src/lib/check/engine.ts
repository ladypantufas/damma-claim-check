// Step 5 of the DAMMA method: cross-check with CoinGecko data at the publication
// time. Fetches the data, then applies the News block rules (rules.ts, step 4).

import { classify, classifyPriceEvent, countTouches, priceRole, evidenceStrength, inconclusive, type Classification, type EvidenceStrength, type Observed } from "./rules";
import { INDICATES_ONLY, PRICE_LEVEL_TOUCH_TOLERANCE, PRICE_LEVEL_WINDOW_SECONDS, periodSeconds } from "./tolerances";
import type { Claim, NotCheckable } from "../claims/schema";

import { getHourlyCandles, getMarketAt, type DataSource, type HourCandle, type MarketSnapshot } from "../coingecko/market";
import { CoinGeckoError } from "../coingecko/client";
import { coinRef, nativeCoinId } from "../coingecko/native";

/** Contract address, or a CoinGecko id for a coin without contract (bitcoin, ether...). */
export function marketRef(contractAddress: string | null | undefined, mention: string | null | undefined): string | null {
  if (contractAddress) return contractAddress;
  const id = nativeCoinId(mention);
  return id ? coinRef(id) : null;
}
const WEEKDAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export interface CheckedClaim extends Claim, Classification {
  evidence_strength: EvidenceStrength | null;
  /** Why the strength is limited for this metric, with the reference. */
  evidence_note: string | null;
  /** Largest distance between the claim time and the CoinGecko data used. */
  data_gap_seconds: number | null;
  checked_at_time: string | null;
  coingecko_value_at_publication: number | null;
  /** Price only: low and high traded around the publication time, when CoinGecko has them. */
  coingecko_range_at_publication: { low: number; high: number } | null;
  coingecko_value_now: number | null;
  token: { name: string | null; symbol: string | null; contract_address: string | null; coingecko_id: string | null } | null;
  data_sources: DataSource[];
}

type MarketFn = (address: string, at: Date) => Promise<MarketSnapshot>;
type CandlesFn = (address: string, toSec: number, windowSec: number) => Promise<{ candles: HourCandle[]; sources: DataSource[] }>;
type SnapMetric = keyof MarketSnapshot["metrics"];

function readMetric(snap: MarketSnapshot, metric: SnapMetric): { observed: Observed | null; reason: string | undefined } {
  const m = snap.metrics[metric];
  return {
    observed: m ? { value: m.value, gap_seconds: m.gap_seconds, ...(m.range ? { range: { low: m.range.low, high: m.range.high } } : {}) } : null,
    reason: snap.unavailable[metric],
  };
}

/**
 * Check one claim. `publishedAt` is used when the claim has no time of its own.
 * `market` can be replaced in tests. Never throws for missing data: it returns Inconclusive.
 * CoinGecko rate limits and auth errors are thrown, so the caller can say the check did not run.
 */
export async function checkClaim(
  claim: Claim,
  publishedAt: string | null,
  { market = getMarketAt, candles = getHourlyCandles, now = new Date() }: { market?: MarketFn; candles?: CandlesFn; now?: Date } = {},
): Promise<CheckedClaim> {
  const base = {
    ...claim,
    checked_at_time: null as string | null,
    coingecko_value_at_publication: null as number | null,
    coingecko_range_at_publication: null as CheckedClaim["coingecko_range_at_publication"],
    coingecko_value_now: null as number | null,
    token: null as CheckedClaim["token"],
    data_sources: [] as DataSource[],
    evidence_strength: null as EvidenceStrength | null,
    evidence_note: null as string | null,
    data_gap_seconds: null as number | null,
  };
  const done = (c: Classification): CheckedClaim => ({ ...base, ...c });

  const ref = marketRef(claim.contract_address, claim.token_mention);
  if (!ref) {
    return done(inconclusive("ambiguous_token", "No contract address: the token cannot be identified with certainty. Add it in the review step."));
  }
  const timeText = claim.claim_time ?? publishedAt;
  const at = timeText ? new Date(timeText) : null;
  if (!at || Number.isNaN(at.getTime())) {
    return done(inconclusive("missing_time", "No publication time: the claim cannot be compared with market data at that moment."));
  }
  if (at.getTime() > now.getTime()) return done(inconclusive("missing_time", "The publication time is in the future."));
  base.checked_at_time = at.toISOString();

  if (claim.metric === "price_change_pct" && claim.calendar_period) {
    return done(inconclusive("calendar_period", "The text uses a calendar period (for example \"last week\"); this version only checks periods counted back from the publication time."));
  }
  // A named weekday ("on Wednesday") moves the claim away from the publication time.
  // Within the day before publication it is checked as a past move; earlier, not compared.
  // Days are counted in UTC, an ESTIMATE near midnight.
  let namedDayPast = false;
  if (claim.named_day !== undefined && claim.named_day !== null && !claim.claim_time) {
    const back = (at.getUTCDay() - claim.named_day + 7) % 7;
    if (back * 86400 > PRICE_LEVEL_WINDOW_SECONDS) {
      return done(inconclusive("named_day_outside_window", `The text places this number on ${WEEKDAY_NAMES[claim.named_day]}, ${back} day(s) before publication, outside the ${PRICE_LEVEL_WINDOW_SECONDS / 3600}-hour window checked. Not compared.`));
    }
    namedDayPast = back > 0;
  }

  try {
    const snap = await market(ref, at);
    base.data_sources.push(...snap.sources);
    base.token = {
      name: snap.token.name,
      symbol: snap.token.symbol,
      contract_address: snap.token.contract_address,
      coingecko_id: snap.token.coingecko_id,
    };

    // A past move ("pulled back to $X"): compared with the period's hourly low/high, not the publication hour.
    if (claim.metric === "price" && (priceRole(claim.quote, claim.claimed_value) === "event" || namedDayPast)) {
      const w = await candles(ref, Math.floor(at.getTime() / 1000), PRICE_LEVEL_WINDOW_SECONDS);
      base.data_sources.push(...w.sources);
      const days = PRICE_LEVEL_WINDOW_SECONDS / 86400;
      const win = w.candles.length ? { low: Math.min(...w.candles.map((c) => c.low)), high: Math.max(...w.candles.map((c) => c.high)), days } : null;
      base.coingecko_range_at_publication = win ? { low: win.low, high: win.high } : null;
      const result = classifyPriceEvent(claim.claimed_value, win, claim.qualifier ?? "exact");
      base.evidence_strength = result.verdict === "inconclusive" ? null : "indicates";
      base.evidence_note = base.evidence_strength ? `Past move without an exact time: checked against the ${days * 24} hours of hourly prices before publication.` : null;
      return done(result);
    }

    let observed: Observed | null;
    let reason: string | undefined;
    if (claim.metric === "price_change_pct") {
      const secs = periodSeconds(claim.period);
      if (!secs) {
        return done(inconclusive("missing_period", "The text does not state the period of the price change (for example 24h or 7d)."));
      }
      const before = await market(ref, new Date(at.getTime() - secs * 1000));
      base.data_sources.push(...before.sources);
      const p1 = readMetric(snap, "price");
      const p0 = readMetric(before, "price");
      if (!p1.observed || !p0.observed || p0.observed.value === 0) {
        observed = null;
        reason = p1.reason ?? p0.reason;
      } else {
        // Point to point: a range would mix in moves from other moments.
        observed = {
          value: (p1.observed.value / p0.observed.value - 1) * 100,
          gap_seconds: Math.max(p1.observed.gap_seconds, p0.observed.gap_seconds),
        };
      }
    } else {
      ({ observed, reason } = readMetric(snap, claim.metric));
    }

    if (!observed && reason === "metric_unavailable") {
      return done(inconclusive("metric_unavailable", "CoinGecko does not provide this metric for this token."));
    }
    base.coingecko_value_at_publication = observed?.value ?? null;
    base.coingecko_range_at_publication = observed?.range ?? null;

    // "now", for context only. Never used for the verdict. Failure is not an error.
    if (claim.metric !== "price_change_pct") {
      try {
        const nowSnap = await market(ref, now);
        base.coingecko_value_now = nowSnap.metrics[claim.metric]?.value ?? null;
        base.data_sources.push(...nowSnap.sources);
      } catch {
        /* context only */
      }
    }
    const result = classify(claim.metric, claim.claimed_value, observed, claim.qualifier ?? "exact");
    base.evidence_strength = evidenceStrength(result.verdict, observed, claim.metric);
    base.evidence_note = base.evidence_strength ? (INDICATES_ONLY[claim.metric] ?? null) : null;
    base.data_gap_seconds = observed?.gap_seconds ?? null;
    return done(result);
  } catch (e) {
    if (e instanceof CoinGeckoError && e.kind === "not_found") {
      return done(inconclusive("ambiguous_token", "This contract address was not found on CoinGecko."));
    }
    throw e;
  }
}

/**
 * Context for a chart level that is not checked (support, resistance, target):
 * how often the price touched it before publication. No verdict.
 */
export async function levelContext(
  item: NotCheckable,
  contractAddress: string | null,
  publishedAt: string | null,
  { candles = getHourlyCandles }: { candles?: CandlesFn } = {},
) {
  const address = contractAddress ?? marketRef(item.level?.contract_address, item.level?.token_mention);
  if (!item.level || !address || !publishedAt || Number.isNaN(Date.parse(publishedAt))) return null;
  const toSec = Math.floor(Date.parse(publishedAt) / 1000);
  const w = await candles(address, toSec, PRICE_LEVEL_WINDOW_SECONDS);
  // A number far from every price in the window is not a level of this asset (real case:
  // "US$ 1.200 acima dos US$ 46.492" gave the level 1,200 for bitcoin). No context then.
  if (w.candles.length) {
    const low = Math.min(...w.candles.map((c) => c.low));
    const high = Math.max(...w.candles.map((c) => c.high));
    if (item.level.value < low * 0.5 || item.level.value > high * 1.5) return null;
  }
  const t = countTouches(w.candles, item.level.value);
  const days = PRICE_LEVEL_WINDOW_SECONDS / 86400;
  return {
    level: item.level.value,
    ...t,
    window_days: days,
    touch_tolerance: PRICE_LEVEL_TOUCH_TOLERANCE,
    text: `In the ${days * 24} hours before publication, the price came within ${PRICE_LEVEL_TOUCH_TOLERANCE * 100}% of ${item.level.value} in ${t.touch_hours} of the hourly candles (${t.touch_days} calendar day(s)). Window and tolerance are estimates.`,
    data_sources: w.sources,
  };
}

export * from "./rules";
