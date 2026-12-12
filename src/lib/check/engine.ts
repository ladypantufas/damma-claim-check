// Claim checking rules (guide 5.3). `classify` is pure and fully tested;
// `checkClaim` fetches the CoinGecko data and calls it.

import type { Claim, Metric, Qualifier } from "../claims/schema";
import { CONCLUDES_MAX_GAP_SECONDS, INDICATES_ONLY, MAX_GAP_SECONDS, TOLERANCES, periodSeconds } from "./tolerances";

export type Verdict = "confirmed" | "overstated" | "inaccurate" | "inconclusive";
export type InconclusiveReason =
  | "ambiguous_token"
  | "missing_time"
  | "missing_period"
  | "metric_unavailable"
  | "no_data_for_period"
  | "low_granularity";

/** What CoinGecko says for the claim's metric at the claim time. */
export interface Observed {
  value: number;
  /** Largest distance in seconds between the claim time and the data point(s) used. */
  gap_seconds: number;
  /** Price only: lowest and highest price traded around the claim time. */
  range?: { low: number; high: number };
}

export type EvidenceStrength = "concludes" | "indicates";

/** "concludes" only for a single data point close to the claim time. Inconclusive verdicts have none. */
export function evidenceStrength(verdict: Verdict, observed: Observed | null, metric?: Metric): EvidenceStrength | null {
  if (verdict === "inconclusive" || !observed) return null;
  if (metric && INDICATES_ONLY[metric]) return "indicates";
  return !observed.range && observed.gap_seconds <= CONCLUDES_MAX_GAP_SECONDS ? "concludes" : "indicates";
}

export interface Classification {
  verdict: Verdict;
  inconclusive_reason: InconclusiveReason | null;
  /** Human-readable difference, e.g. "+12.0 pp" or "+35.2%". */
  difference: string | null;
  explanation: string;
}

const pct = (x: number) => `${x >= 0 ? "+" : ""}${(x * 100).toFixed(1)}%`;
const pp = (x: number) => `${x >= 0 ? "+" : ""}${x.toFixed(1)} pp`;
const num = (x: number) => (Math.abs(x) >= 1000 ? x.toLocaleString("en-US", { maximumFractionDigits: 0 }) : String(Number(x.toPrecision(4))));

export const inconclusive = (reason: InconclusiveReason, explanation: string): Classification => ({
  verdict: "inconclusive",
  inconclusive_reason: reason,
  difference: null,
  explanation,
});

const QUALIFIER_TEXT: Record<Qualifier, string> = {
  exact: "",
  approximate: " (stated as approximate)",
  at_least: " (stated as a minimum, e.g. \"over\")",
  at_most: " (stated as a maximum, e.g. \"under\")",
};

/**
 * Out-of-tolerance claims are "overstated" only when the direction clearly
 * favors the text's story. Otherwise "inaccurate" (golden rule: no false accusations).
 * - price_change_pct: same direction as the real move, but bigger.
 * - market_cap, volume_24h, pool_liquidity: claimed value is bigger than real.
 * - price: no clear favorable direction, so never "overstated".
 * - "at_most" claims ("under X") that fail say less than reality: never "overstated".
 */
function favorsNarrative(metric: Metric, claimed: number, real: number, qualifier: Qualifier): boolean {
  if (qualifier === "at_most") return false;
  if (metric === "price_change_pct") return Math.sign(claimed) === Math.sign(real) && Math.abs(claimed) > Math.abs(real);
  if (metric === "price") return false;
  return claimed > real;
}

/**
 * Decide one claim. `qualifier` comes from the text ("over 21%" is a minimum,
 * not an exact value). Price uses the low-high range around the claim time
 * when known, so a short peak inside the hour is not read as an error.
 */
export function classify(
  metric: Metric,
  claimed: number,
  observed: Observed | null,
  qualifier: Qualifier = "exact",
): Classification {
  if (!observed) return inconclusive("no_data_for_period", "CoinGecko has no data for this metric at the claim time.");
  if (observed.gap_seconds > MAX_GAP_SECONDS[metric]) {
    const hours = (observed.gap_seconds / 3600).toFixed(1);
    return inconclusive(
      "low_granularity",
      `The closest CoinGecko data point is ${hours} h away from the claim time, too far for this tolerance.`,
    );
  }
  const tol = TOLERANCES[metric];
  const tolText = tol.kind === "points" ? `${tol.value} pp` : `${tol.value * 100}%`;
  const q = QUALIFIER_TEXT[qualifier];

  let within: boolean;
  let difference: string;
  /** The real value the claim is compared with (nearest end of the range for price). */
  let real = observed.value;
  let rangeText = "";

  if (tol.kind === "points") {
    // Percentage-point metrics (price change). Minimum/maximum compare magnitudes in the same direction.
    const c = claimed;
    const r = observed.value;
    const sameDir = Math.sign(c) === Math.sign(r) || r === 0;
    if (qualifier === "at_least") within = sameDir && Math.abs(r) >= Math.abs(c) - tol.value;
    else if (qualifier === "at_most") within = Math.abs(r) <= Math.abs(c) + tol.value;
    else within = Math.abs(c - r) <= tol.value;
    difference = pp(c - r);
  } else {
    const low = observed.range?.low ?? observed.value;
    const high = observed.range?.high ?? observed.value;
    if (low <= 0 || high <= 0) return inconclusive("no_data_for_period", "CoinGecko value is zero; a relative difference cannot be computed.");
    if (observed.range) rangeText = ` CoinGecko range around the claim time: ${num(low)} to ${num(high)}.`;
    if (qualifier === "at_least") {
      within = claimed <= high * (1 + tol.value);
      real = high;
    } else if (qualifier === "at_most") {
      within = claimed >= low * (1 - tol.value);
      real = low;
    } else {
      within = claimed >= low * (1 - tol.value) && claimed <= high * (1 + tol.value);
      real = claimed < low ? low : claimed > high ? high : claimed;
    }
    const d = (claimed - real) / real;
    difference = pct(d);
  }

  if (within) {
    return { verdict: "confirmed", inconclusive_reason: null, difference, explanation: `Within the ${tolText} tolerance${q}.${rangeText}` };
  }
  if (favorsNarrative(metric, claimed, real, qualifier)) {
    return {
      verdict: "overstated",
      inconclusive_reason: null,
      difference,
      explanation: `Outside the ${tolText} tolerance${q}, and the claimed value is more favorable to the text than CoinGecko data.${rangeText}`,
    };
  }
  return {
    verdict: "inaccurate",
    inconclusive_reason: null,
    difference,
    explanation: `Outside the ${tolText} tolerance${q}.${rangeText}`,
  };
}

// ---------- Fetching ----------

import { getMarketAt, type DataSource, type MarketSnapshot } from "../coingecko/market";
import { CoinGeckoError } from "../coingecko/client";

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
  token: { name: string | null; symbol: string | null; contract_address: string; coingecko_id: string | null } | null;
  data_sources: DataSource[];
}

type MarketFn = (address: string, at: Date) => Promise<MarketSnapshot>;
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
  { market = getMarketAt, now = new Date() }: { market?: MarketFn; now?: Date } = {},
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

  if (!claim.contract_address) {
    return done(inconclusive("ambiguous_token", "No contract address: the token cannot be identified with certainty. Add it in the review step."));
  }
  const timeText = claim.claim_time ?? publishedAt;
  const at = timeText ? new Date(timeText) : null;
  if (!at || Number.isNaN(at.getTime())) {
    return done(inconclusive("missing_time", "No publication time: the claim cannot be compared with market data at that moment."));
  }
  if (at.getTime() > now.getTime()) return done(inconclusive("missing_time", "The publication time is in the future."));
  base.checked_at_time = at.toISOString();

  try {
    const snap = await market(claim.contract_address, at);
    base.data_sources.push(...snap.sources);
    base.token = {
      name: snap.token.name,
      symbol: snap.token.symbol,
      contract_address: snap.token.contract_address,
      coingecko_id: snap.token.coingecko_id,
    };

    let observed: Observed | null;
    let reason: string | undefined;
    if (claim.metric === "price_change_pct") {
      const secs = periodSeconds(claim.period);
      if (!secs) {
        return done(inconclusive("missing_period", "The text does not state the period of the price change (for example 24h or 7d)."));
      }
      const before = await market(claim.contract_address, new Date(at.getTime() - secs * 1000));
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
        const nowSnap = await market(claim.contract_address, now);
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
