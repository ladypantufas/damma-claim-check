import { clauseAround, priceRole } from "../check/rules";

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
  /** Weekday the sentence places the number on (0 = Sunday), read by a fixed rule. Null or missing: none. */
  named_day?: number | null;
  /** true when the sentence uses a calendar period ("last week") instead of one counted back from publication. */
  calendar_period?: boolean;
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
export const NOT_CHECKABLE_REASONS = ["opinion_or_prediction", "non_numeric_fact", "derivatives_market", "price_level_analysis", "fund_flows", "order_flow"] as const;

/**
 * Futures, perpetuals, derivatives, open interest and funding are a different
 * market from the spot data CoinGecko gives for a token: such claims are moved to
 * not_checkable ("derivatives_market"), never compared (real case, 12/12/2026).
 */
const DERIVATIVES = /perp|perpetual|derivativ|futures|futuros|open interest|interesse em aberto|funding rate|taxa de financiamento/i;
const OPEN_INTEREST_ABBR = /\bOI\b/; // case-sensitive: "oi" is also Portuguese for "hi"
/**
 * Money moving in or out of funds (ETF inflows and outflows). It is not trading
 * volume, and CoinGecko has no fund-flow data: "fund_flows", never compared.
 * Real case: CoinDesk, 12/12/2026 (ETF outflows read as 24h volume).
 */
const FUND_FLOWS = /\bETFs?\b|fundos? (?:negociados|de [ií]ndice)|sa[ií]das? (?:l[ií]quidas?|j[aá])|entradas? l[ií]quidas?|\bsa[ií]das\b|\b(?:net )?(?:in|out)flows?\b|resgates|aportes l[ií]quidos/i;
/**
 * Buyers against sellers ("buy orders exceeded sell orders by US$ 40 million"): a
 * balance between two sides, not the total traded. CoinGecko volume cannot check it.
 */
const ORDER_FLOW = /compradores|vendedores|(?:vendas|compras) superaram|buyers|sellers|buy-side|sell-side|taker|net (?:buying|selling)|delta/i;
const WEEKDAYS: [RegExp, number][] = [
  [/\bdomingo\b|\bsunday\b/i, 0],
  [/\bsegunda(?:-feira)?\s*(?:\(\d{1,2}\)|-feira)|\bna segunda\b|\bmonday\b/i, 1],
  [/\bter[cç]a(?:-feira)?\b|\btuesday\b/i, 2],
  [/\bquarta(?:-feira)?\b|\bwednesday\b/i, 3],
  [/\bquinta(?:-feira)?\b|\bthursday\b/i, 4],
  [/\bsexta(?:-feira)?\b|\bfriday\b/i, 5],
  [/\bs[aá]bado\b|\bsaturday\b/i, 6],
];
/** A calendar period ("last week", "this month"), not a period counted back from publication. */
const CALENDAR_PERIOD = /semana passada|[uú]ltima semana|nesta semana|esta semana|m[eê]s passado|neste m[eê]s|no ano|neste ano|last week|this week|last month|this month|this year|year to date|\bytd\b/i;
const FALL_WORDS = /\b(?:perdeu|perde|caiu|cai|recuou|recua|queda|desvaloriz\w*|baixa|fell|dropped|lost|declined|slid|down)\b/i;
const RISE_WORDS = /\b(?:subiu|sobe|alta|ganhou|valoriz\w*|avan[cç]\w*|rose|gained|climbed|jumped|up)\b/i;

/** The sentence of the source text that holds the quote (the quote itself if not found). */
export function sentenceAround(sourceText: string, quote: string): string {
  const flat = sourceText.replace(/\s+/g, " ");
  const q = quote.replace(/\s+/g, " ").trim();
  const i = flat.toLowerCase().indexOf(q.toLowerCase());
  if (i < 0) return quote;
  const before = flat.slice(0, i);
  const startCut = Math.max(before.lastIndexOf(". "), before.lastIndexOf("! "), before.lastIndexOf("? "));
  const start = startCut >= 0 ? startCut + 2 : 0;
  const afterStart = i + q.length;
  // A quote that already ends its sentence must not pull in the next one.
  const m = /[.!?]$/.test(q) ? { index: -1 } : /[.!?](?:\s|$)/.exec(flat.slice(afterStart));
  const end = m ? afterStart + m.index + 1 : flat.length;
  return flat.slice(start, end).trim();
}

/** Weekday named in the sentence (0 = Sunday), or null when none or more than one. */
export function namedWeekday(sentence: string): number | null {
  const hits = WEEKDAYS.filter(([re]) => re.test(sentence)).map(([, d]) => d);
  return hits.length === 1 ? hits[0] : null;
}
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
    "na casa d[oa]s?", "na faixa d[eoa]s?", "da ordem de", "algo como",
  ),
};

export function qualifierFromQuote(raw: unknown, quote: string): Qualifier {
  const text = normalizeForMatch(quote);
  if (raw !== "at_least" && raw !== "at_most" && raw !== "approximate") {
    // The model said "exact" (or nothing) but the text says "around": the text decides
    // (F25, CoinDesk 13/12/2026: "na casa dos US$ 47.000" read as exact). Only "approximate"
    // is added this way; "up to" and "over" words are too ambiguous to add without the model.
    return QUALIFIER_WORDS.approximate.test(text) ? "approximate" : "exact";
  }
  return QUALIFIER_WORDS[raw].test(text) ? raw : "exact";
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
      result.warnings.push(
        qualifier === "approximate"
          ? `${id}: qualifier "${String(item.qualifier)}" but the quote says "around", set to "approximate"`
          : `${id}: qualifier "${String(item.qualifier)}" has no matching word in the quote, set to "exact"`,
      );
    }

    const sentence = sentenceAround(sourceText, quote);
    if (metric === "price" && priceRole(quote, value) === "level_analysis") {
      result.not_checkable = result.not_checkable ?? [];
      if (!result.not_checkable.some((n) => n.quote === quote)) {
        result.not_checkable.push({ quote, reason: "price_level_analysis", level: { value, token_mention: tokenMention, contract_address: contract } });
      }
      result.warnings.push("price claim moved to not_checkable: chart level (support, resistance, target), an interpretation");
      continue;
    }
    // Volume figures are read with their whole sentence: "superou em US$ 176,5 milhões"
    // only says it is perpetual futures, ETF money or a buyers-vs-sellers balance there.
    const volumeLike = metric === "volume_24h" || metric === "market_cap" || metric === "pool_liquidity";
    const scope = volumeLike ? sentence : quote;
    if (volumeLike && FUND_FLOWS.test(sentence)) {
      result.not_checkable = result.not_checkable ?? [];
      if (!result.not_checkable.some((n) => n.quote === quote)) result.not_checkable.push({ quote, reason: "fund_flows" });
      result.warnings.push(`${metric} claim moved to not_checkable: money moving in or out of funds (ETF), not trading volume`);
      continue;
    }
    if (DERIVATIVES.test(scope) || OPEN_INTEREST_ABBR.test(scope)) {
      result.not_checkable = result.not_checkable ?? [];
      if (!result.not_checkable.some((n) => n.quote === quote)) result.not_checkable.push({ quote, reason: "derivatives_market" });
      result.warnings.push(`${metric} claim moved to not_checkable: derivatives market, not comparable with CoinGecko spot data`);
      continue;
    }
    if (volumeLike && ORDER_FLOW.test(sentence)) {
      result.not_checkable = result.not_checkable ?? [];
      if (!result.not_checkable.some((n) => n.quote === quote)) result.not_checkable.push({ quote, reason: "order_flow" });
      result.warnings.push(`${metric} claim moved to not_checkable: buyers against sellers, not the total volume`);
      continue;
    }
    // Sign from the text: "perdeu 46%" is a fall even when the model wrote 46.
    let claimed = value;
    if (metric === "price_change_pct" && value > 0) {
      const clause = clauseAround(sentence, value);
      if (FALL_WORDS.test(clause) && !RISE_WORDS.test(clause)) {
        claimed = -value;
        result.warnings.push(`${id}: price change sign set to negative, the text describes a fall`);
      }
    }
    const namedDay = namedWeekday(sentence);
    const calendar = metric === "price_change_pct" && CALENDAR_PERIOD.test(sentence);
    result.claims.push({
      id,
      quote,
      token_mention: tokenMention,
      contract_address: contract,
      metric,
      claimed_value: claimed,
      qualifier,
      unit: item.unit as Unit,
      period: strOrNull(item.period),
      claim_time: claimTime,
      ...(namedDay !== null ? { named_day: namedDay } : {}),
      ...(calendar ? { calendar_period: true } : {}),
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
