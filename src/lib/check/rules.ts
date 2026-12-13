// Step 4 of the DAMMA method, News block: the crypto market rules (guide 5.3).
// Pure functions only, no network. Step 5 (cross-check with CoinGecko) is in engine.ts.

import type { Metric, Qualifier } from "../claims/schema";
import { PRICE_LEVEL_TOUCH_TOLERANCE, CONCLUDES_MAX_GAP_SECONDS, INDICATES_ONLY, MAX_GAP_SECONDS, TOLERANCES } from "./tolerances";

/**
 * "differs_from_coingecko": used for volume instead of overstated/inaccurate, because
 * reported volume varies between data sources and can include wash trading
 * (Cong et al., 2023). It says the numbers differ, not that the text is wrong.
 */
export type Verdict = "confirmed" | "overstated" | "inaccurate" | "differs_from_coingecko" | "inconclusive";
export type InconclusiveReason =
  | "ambiguous_token"
  | "missing_time"
  | "missing_period"
  /** The text places the number on a named day outside the window checked (real case: CoinDesk, 12/12/2026). */
  | "named_day_outside_window"
  /** "last week", "this month": a calendar period, while the checker counts back from publication. */
  | "calendar_period"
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
  if (metric === "volume_24h") {
    return {
      verdict: "differs_from_coingecko",
      inconclusive_reason: null,
      difference,
      explanation: `Outside the ${tolText} tolerance${q}. Volume varies between data sources, so this is reported as a difference, not as an error in the text.${rangeText}`,
    };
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


// ---------- Price levels (real case 12/12/2026) ----------

/** A past move that happened ("pulled back to $X", "reached $X", "recuou até"). */
const PRICE_EVENT = /pull(?:ed|ing|s)? back|retrac|dipp?(?:ed|ing|s)? to|fell to|dropped to|slid to|reach(?:ed|es|ing)?|\bhit\b|touch(?:ed|es|ing)?|peak(?:ed)? at|topp?ed at|surpass(?:ed|ing)?|broke above|recuou|ca[ií]u (?:at[eé]|para)|chegou a|ating(?:iu|ir)|m[ií]nima de|m[aá]xima de|\blow of|\bhigh of|tocou|bateu|super(?:ou|ar)|ultrapass(?:ou|ar)/;
/**
 * A price that is a condition or a threshold, not a price that happened ("the US$ 46,492
 * needed to close the week up", "a close below US$ 46,492 would mark"). Checked before
 * PRICE_EVENT. Real case: CoinDesk, 12/12/2026.
 */
const PRICE_THRESHOLD = /necess[aá]ri|patamar|marcaria|\bprecis[ao]\b|se fechar|fechamento\b[^.]{0,40}\b(?:abaixo|acima)|n[aã]o voltar|close (?:below|above)|closing (?:below|above)|needed|threshold|would mark/;
/** Chart analysis: support, resistance, target, zone. An interpretation, never checked. */
const PRICE_ANALYSIS = /support|resistance|target|level|zone|towards|breakout|suporte|resist[eê]ncia|alvo|n[ií]vel|zona|rumo a/;

/**
 * The part of the quote that talks about this number: from the previous number or
 * clause break to the next one. A long quote can hold several prices with different
 * roles (real case: "reached above $0.25 ... pulling back towards $0.2411, leaving the $0.2337-level").
 */
export function clauseAround(quote: string, value?: number): string {
  if (value === undefined || !Number.isFinite(value)) return quote;
  const [int, frac] = String(value).split(".");
  // Thousands may be written "47.700", "47,700" or "47 700" (real case: CoinDesk PT, 13/12/2026).
  const intRe = int === "0" ? "0?" : int.replace(/\B(?=(\d{3})+(?!\d))/g, "[.,\\s\u00a0]?");
  const m = new RegExp(`(?<!\\d)${intRe}${frac ? `[.,]${frac}` : ""}(?!\\d)`).exec(quote);
  if (!m) return quote; // number written another way ("1.2B"): use the whole quote
  const before = quote.slice(0, m.index);
  const after = quote.slice(m.index + m[0].length);
  // Start after the last clause break or the last other number, whichever is later.
  let start = 0;
  for (const b of before.matchAll(/[,;:!?]|\.\s|\d[\d.,]*\S*/g)) start = (b.index ?? 0) + b[0].length;
  const end = after.search(/[,;!?]|\.\s|\d/);
  return before.slice(start) + m[0] + (end >= 0 ? after.slice(0, end) : after);
}

/** How a price claim uses the number: a past move, a chart level, or the price at publication (null). */
export function priceRole(quote: string, value?: number): "event" | "level_analysis" | null {
  const q = clauseAround(quote, value).toLowerCase();
  if (PRICE_THRESHOLD.test(q)) return "level_analysis";
  if (PRICE_EVENT.test(q)) return "event";
  if (PRICE_ANALYSIS.test(q)) return "level_analysis";
  return null;
}

/**
 * A past move is checked against the lowest and highest hourly prices in the
 * window before publication. Only "indicates": hourly data, and the exact moment is not stated.
 */
export function classifyPriceEvent(
  claimed: number,
  window: { low: number; high: number; days: number } | null,
  qualifier: Qualifier = "exact",
): Classification {
  if (!window || window.low <= 0) return inconclusive("no_data_for_period", "CoinGecko has no hourly prices for the period before publication.");
  const tol = TOLERANCES.price.value;
  const { low, high, days } = window;
  const within =
    qualifier === "at_least" ? claimed <= high * (1 + tol) : qualifier === "at_most" ? claimed >= low * (1 - tol) : claimed >= low * (1 - tol) && claimed <= high * (1 + tol);
  const real = claimed < low ? low : claimed > high ? high : claimed;
  const rangeText = `CoinGecko hourly prices in the ${days * 24} hours before publication went from ${num(low)} to ${num(high)}.`;
  if (within) {
    return { verdict: "confirmed", inconclusive_reason: null, difference: pct((claimed - real) / real), explanation: `The price was in this range during the period. ${rangeText}` };
  }
  return { verdict: "inaccurate", inconclusive_reason: null, difference: pct((claimed - real) / real), explanation: `Outside the ${tol * 100}% tolerance of the period's range. ${rangeText}` };
}

/** Days (UTC) in which at least one hourly candle came within the touch tolerance of the level. Context only, no verdict. */
export function countTouches(candles: { start: number; low: number; high: number }[], level: number, tol = PRICE_LEVEL_TOUCH_TOLERANCE) {
  const days = new Set<number>();
  let hours = 0;
  for (const c of candles) {
    if (c.low <= level * (1 + tol) && c.high >= level * (1 - tol)) {
      hours++;
      days.add(Math.floor(c.start / 86400));
    }
  }
  return { touch_days: days.size, touch_hours: hours };
}
