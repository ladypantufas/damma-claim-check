import { priceRole } from "../check/rules";

// Claim extraction format (guide section 5.2) and strict validation of
// whatever the LLM returns. Anything that cannot be traced back to the
// input text is rejected or set to null: we never keep invented data.

export const METRICS = ["price", "price_change_pct", "market_cap", "volume_24h", "pool_liquidity"] as const;
export const UNITS = ["USD", "percent"] as const;
/**
 * How the text states the number. "exact": a plain number ("up 21%").
 * "approximate": "about", "nearly", "cerca de". "at_least": "over", "more than",
 * "clears $1", "mais de". "at_most": "under", "less than", "menos de".
 */
export const QUALIFIERS = ["exact", "approximate", "at_least", "at_most"] as const;

export type Metric = (typeof METRICS)[number];
export type Unit = (typeof UNITS)[number];
export type Qualifier = (typeof QUALIFIERS)[number];

export interface Claim {
  id: string;
  quote: string;
  token_mention: string | null;
  contract_address: string | null;
  metric: Metric;
  claimed_value: number;
  /** Missing in claims saved before this field existed: read as "exact". */
  qualifier?: Qualifier;
  unit: Unit;
  period: string | null;
  claim_time: string | null;
  /** Which models found this claim (cross-check). One model only = the person should review it. */
  found_by?: string[];
}

export interface RejectedClaim {
  raw: unknown;
  reason: string;
}

/**
 * Statements kept in the report but not checked (guide 5.4), with the reason:
 * opinions and predictions can never be checked; facts without a number
 * ("listed on X", "partnership with Y") are facts this version does not check.
 */
export const NOT_CHECKABLE_REASONS = ["opinion_or_prediction", "non_numeric_fact", "derivatives_market", "price_level_analysis"] as const;

/**
 * Futures, perpetuals, derivatives, open interest and funding are a different
 * market from the spot data CoinGecko gives for a token: such claims are moved to
 * not_checkable ("derivatives_market"), never compared (real case, 12/12/2026).
 */
const DERIVATIVES = /perp|perpetual|derivativ|futures|futuros|open interest|interesse em aberto|funding rate|taxa de financiamento/i;
const OPEN_INTEREST_ABBR = /\bOI\b/; // case-sensitive: "oi" is also Portuguese for "hi"
export type NotCheckableReason = (typeof NOT_CHECKABLE_REASONS)[number];
export interface NotCheckable {
  quote: string;
  reason: NotCheckableReason;
  /** price_level_analysis only: the level, so the report can say how often the price touched it. */
  level?: { value: number; token_mention: string | null; contract_address: string | null };
}

/**
 * Step 2 flags (guide 5.1), marked in the same model call as the claims:
 * a conclusion stated as fact with no supporting data in the text, or a
 * passage that may not belong to the text's context. Always "possible", never proof.
 */
export const CONTEXT_FLAG_REASONS = ["unsupported_conclusion", "possibly_out_of_context"] as const;
export type ContextFlagReason = (typeof CONTEXT_FLAG_REASONS)[number];
export interface ContextFlag {
  quote: string;
  reason: ContextFlagReason;
}

export interface ValidationResult {
  claims: Claim[];
  /** Missing in extractions saved before this field existed. */
  not_checkable?: NotCheckable[];
  context_flags?: ContextFlag[];
  rejected: RejectedClaim[];
  /** Fields that were set to null because they were not found in the text. */
  warnings: string[];
}

/** JSON Schema sent to the LLM so it can only answer in this shape. */
export const CLAIMS_JSON_SCHEMA = {
  type: "object",
  properties: {
    claims: {
      type: "array",
      items: {
        type: "object",
        properties: {
          id: { type: "string" },
          quote: { type: "string" },
          token_mention: { type: ["string", "null"] },
          contract_address: { type: ["string", "null"] },
          metric: { type: "string", enum: [...METRICS] },
          claimed_value: { type: "number" },
          qualifier: { type: "string", enum: [...QUALIFIERS] },
          unit: { type: "string", enum: [...UNITS] },
          period: { type: ["string", "null"] },
          claim_time: { type: ["string", "null"] },
        },
        required: [
          "id",
          "quote",
          "token_mention",
          "contract_address",
          "metric",
          "claimed_value",
          "qualifier",
          "unit",
          "period",
          "claim_time",
        ],
      },
    },
    not_checkable: {
      type: "array",
      items: {
        type: "object",
        properties: { quote: { type: "string" }, reason: { type: "string", enum: [...NOT_CHECKABLE_REASONS] } },
        required: ["quote", "reason"],
      },
    },
    context_flags: {
      type: "array",
      items: {
        type: "object",
        properties: { quote: { type: "string" }, reason: { type: "string", enum: [...CONTEXT_FLAG_REASONS] } },
        required: ["quote", "reason"],
      },
    },
  },
  required: ["claims", "not_checkable", "context_flags"],
} as const;

const SOLANA_ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

/** Lowercase, unify quotes/dashes and collapse whitespace for substring checks. */
export function normalizeForMatch(s: string): string {
  return s
    .normalize("NFKC")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const strOrNull = (x: unknown): string | null => (typeof x === "string" && x.trim() !== "" ? x.trim() : null);

/** Percent metrics use "percent"; every other metric is in USD. */
export const expectedUnit = (m: Metric): Unit => (m === "price_change_pct" ? "percent" : "USD");

/**
 * Words that must appear in the quote for each qualifier. If the model says
 * "at_least" but the quote has none of these words, the qualifier falls back
 * to "exact": the text, not the model, decides how the number was stated.
 */
const words = (...ws: string[]) => new RegExp(`(?<![\\p{L}])(?:${ws.join("|")})(?![\\p{L}])`, "u");
const QUALIFIER_WORDS: Record<Exclude<Qualifier, "exact">, RegExp> = {
  at_least: words(
    "over", "more than", "above", "at least", "upwards of", "in excess of", "exceed(?:s|ed|ing)?",
    "top(?:s|ped|ping)?", "surpass(?:es|ed|ing)?", "clear(?:s|ed|ing)?", "break(?:s|ing)? above", "broke above", "beyond",
    "mais de", "acima de", "pelo menos", "no m[ií]nimo", "supera(?:r|m|ndo|ou)?", "ultrapassa(?:r|m|ndo|ou)?", ">",
  ),
  at_most: words("under", "less than", "below", "at most", "up to", "no more than", "menos de", "abaixo de", "no m[aá]ximo", "at[eé]", "<"),
  approximate: words(
    "about", "around", "approximately", "approx\\.?", "roughly", "nearly", "almost", "close to",
    "cerca de", "aproximadamente", "em torno de", "perto de", "quase", "por volta de", "~", "≈",
  ),
};

export function qualifierFromQuote(raw: unknown, quote: string): Qualifier {
  if (raw !== "at_least" && raw !== "at_most" && raw !== "approximate") return "exact";
  return QUALIFIER_WORDS[raw].test(normalizeForMatch(quote)) ? raw : "exact";
}

export function validateClaims(raw: unknown, sourceText: string): ValidationResult {
  const result: ValidationResult = { claims: [], rejected: [], warnings: [] };
  if (!isObj(raw) || !Array.isArray(raw.claims)) {
    result.rejected.push({ raw, reason: "response_not_in_expected_format" });
    return result;
  }
  const text = normalizeForMatch(sourceText);

  for (const item of raw.claims) {
    if (!isObj(item)) {
      result.rejected.push({ raw: item, reason: "claim_not_an_object" });
      continue;
    }
    const quote = strOrNull(item.quote);
    if (!quote) {
      result.rejected.push({ raw: item, reason: "missing_quote" });
      continue;
    }
    if (!text.includes(normalizeForMatch(quote))) {
      result.rejected.push({ raw: item, reason: "quote_not_found_in_text" });
      continue;
    }
    if (!METRICS.includes(item.metric as Metric)) {
      result.rejected.push({ raw: item, reason: "invalid_metric" });
      continue;
    }
    const metric = item.metric as Metric;
    const value = item.claimed_value;
    if (typeof value !== "number" || !Number.isFinite(value)) {
      result.rejected.push({ raw: item, reason: "invalid_claimed_value" });
      continue;
    }
    if (metric !== "price_change_pct" && value < 0) {
      result.rejected.push({ raw: item, reason: "negative_value_for_metric" });
      continue;
    }
    if (item.unit !== expectedUnit(metric)) {
      result.rejected.push({ raw: item, reason: "unit_does_not_match_metric" });
      continue;
    }

    const id = `c${result.claims.length + 1}`;
    let contract = strOrNull(item.contract_address);
    if (contract && (!SOLANA_ADDRESS.test(contract) || !sourceText.includes(contract))) {
      result.warnings.push(`${id}: contract_address not found in text, set to null`);
      contract = null;
    }
    // Some models put the address in token_mention only (Groq, 12/12/2026). Same check: it must be in the text.
    const mention = strOrNull(item.token_mention);
    if (!contract && mention && SOLANA_ADDRESS.test(mention) && sourceText.includes(mention)) contract = mention;
    let tokenMention = strOrNull(item.token_mention);
    if (tokenMention && !text.includes(normalizeForMatch(tokenMention.replace(/^\$/, "")))) {
      result.warnings.push(`${id}: token_mention not found in text, set to null`);
      tokenMention = null;
    }
    let claimTime = strOrNull(item.claim_time);
    if (claimTime && Number.isNaN(Date.parse(claimTime))) {
      result.warnings.push(`${id}: claim_time is not a valid date, set to null`);
      claimTime = null;
    }

    const qualifier = qualifierFromQuote(item.qualifier, quote);
    if (item.qualifier !== undefined && item.qualifier !== qualifier) {
      result.warnings.push(`${id}: qualifier "${String(item.qualifier)}" has no matching word in the quote, set to "exact"`);
    }

    if (metric === "price" && priceRole(quote, value) === "level_analysis") {
      result.not_checkable = result.not_checkable ?? [];
      if (!result.not_checkable.some((n) => n.quote === quote)) {
        result.not_checkable.push({ quote, reason: "price_level_analysis", level: { value, token_mention: tokenMention, contract_address: contract } });
      }
      result.warnings.push("price claim moved to not_checkable: chart level (support, resistance, target), an interpretation");
      continue;
    }
    if (DERIVATIVES.test(quote) || OPEN_INTEREST_ABBR.test(quote)) {
      result.not_checkable = result.not_checkable ?? [];
      if (!result.not_checkable.some((n) => n.quote === quote)) result.not_checkable.push({ quote, reason: "derivatives_market" });
      result.warnings.push(`${metric} claim moved to not_checkable: derivatives market, not comparable with CoinGecko spot data`);
      continue;
    }
    result.claims.push({
      id,
      quote,
      token_mention: tokenMention,
      contract_address: contract,
      metric,
      claimed_value: value,
      qualifier,
      unit: item.unit as Unit,
      period: strOrNull(item.period),
      claim_time: claimTime,
    });
  }
  const fromModel = quoted(raw.not_checkable, NOT_CHECKABLE_REASONS, text, "not_checkable", result);
  result.not_checkable = [...(result.not_checkable ?? []), ...fromModel.filter((n) => !result.not_checkable?.some((m) => m.quote === n.quote))];
  result.context_flags = quoted(raw.context_flags, CONTEXT_FLAG_REASONS, text, "context_flag", result);
  return result;
}

/** Keep only items whose quote is really in the text and whose reason is known. Duplicates are dropped. */
function quoted<R extends string>(
  raw: unknown,
  reasons: readonly R[],
  normalizedText: string,
  label: string,
  result: ValidationResult,
): { quote: string; reason: R }[] {
  if (!Array.isArray(raw)) return [];
  const out: { quote: string; reason: R }[] = [];
  for (const item of raw) {
    const quote = isObj(item) ? strOrNull(item.quote) : null;
    const reason = isObj(item) ? item.reason : null;
    if (!quote || !reasons.includes(reason as R)) {
      result.rejected.push({ raw: item, reason: `${label}_invalid` });
      continue;
    }
    if (!normalizedText.includes(normalizeForMatch(quote))) {
      result.rejected.push({ raw: item, reason: `${label}_quote_not_in_text` });
      continue;
    }
    if (!out.some((o) => o.quote === quote)) out.push({ quote, reason: reason as R });
  }
  return out;
}
