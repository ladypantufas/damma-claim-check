// Claim extraction format (guide section 5.2) and strict validation of
// whatever the LLM returns. Anything that cannot be traced back to the
// input text is rejected or set to null: we never keep invented data.

export const METRICS = ["price", "price_change_pct", "market_cap", "volume_24h", "pool_liquidity"] as const;
export const UNITS = ["USD", "percent"] as const;

export type Metric = (typeof METRICS)[number];
export type Unit = (typeof UNITS)[number];

export interface Claim {
  id: string;
  quote: string;
  token_mention: string | null;
  contract_address: string | null;
  metric: Metric;
  claimed_value: number;
  unit: Unit;
  period: string | null;
  claim_time: string | null;
}

export interface RejectedClaim {
  raw: unknown;
  reason: string;
}

export interface ValidationResult {
  claims: Claim[];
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
          "unit",
          "period",
          "claim_time",
        ],
      },
    },
  },
  required: ["claims"],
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

    result.claims.push({
      id,
      quote,
      token_mention: tokenMention,
      contract_address: contract,
      metric,
      claimed_value: value,
      unit: item.unit as Unit,
      period: strOrNull(item.period),
      claim_time: claimTime,
    });
  }
  return result;
}
