// Gemini call for claim extraction. Server-side only.
// REST shape from ai.google.dev/gemini-api/docs/generate-content/structured-output (read 12/12/2026).

import { buildExtractionPrompt } from "./prompt";
import { CLAIMS_JSON_SCHEMA, validateClaims, type Claim, type ValidationResult } from "./schema";
import { cacheGet, cacheKey, cacheSet } from "./cache";
import { createHash } from "node:crypto";
import { callGroq, groqEnabled } from "./groq";

const BASE_URL = "https://generativelanguage.googleapis.com/v1beta/models";

export class ExtractionError extends Error {
  constructor(
    public kind: "auth" | "rate_limited" | "network" | "bad_response",
    message: string,
  ) {
    super(message);
    this.name = "ExtractionError";
  }
}

export interface Extraction extends ValidationResult {
  model: string;
  /** Short hash of the prompt text, for the report's executor record. */
  prompt_version?: string;
  extracted_at: string;
  /** true when this result came from the cache and the model was not called again. */
  cache_hit: boolean;
  /** Set when the backup model answered: why the main model was not used. */
  fallback_reason?: string;
}

/** Changes whenever the prompt text changes, so old cached results are not reused. */
export const PROMPT_VERSION = createHash("sha256").update(buildExtractionPrompt("")).digest("hex").slice(0, 12);

/** Identical requests running at the same time share one model call. */
const inFlight = new Map<string, Promise<Extraction>>();

/**
 * Extract claims, using the cache first. `fresh: true` skips reading the cache
 * (used by the test runner to measure the model itself).
 */
export async function extractClaims(text: string, { fresh = false }: { fresh?: boolean } = {}): Promise<Extraction> {
  const model = crossCheckEnabled() ? CROSS_CHECK_MODELS.join("+") : geminiModel();
  const key = cacheKey({ model, promptVersion: PROMPT_VERSION, text });
  if (!fresh) {
    const cached = await cacheGet<Extraction>(key);
    if (cached) return { ...cached, cache_hit: true };
    const pending = inFlight.get(key);
    if (pending) return pending;
  }
  const call = (crossCheckEnabled() ? crossCheck(text) : callWithFallback(text, model))
    .then((r) => ({ ...r, prompt_version: PROMPT_VERSION }))
    .then(async (result) => {
      await cacheSet(key, result);
      return result;
    })
    .finally(() => inFlight.delete(key));
  inFlight.set(key, call);
  return call;
}

/**
 * Cross-check (approved by the team 12/12/2026): two models extract at the same time
 * (separate free quotas on Groq). Claims found by both are stronger; claims found by
 * one only are marked for the person's review. If both fail, Gemini answers.
 * Measured 12/12/2026: gpt-oss-120b 10/10 synthetic cases, Qwen 7/10 (wrong sign twice),
 * but each missed claims the other found on real texts. CROSS_CHECK=off goes back to Gemini first.
 */
export const CROSS_CHECK_MODELS = ["openai/gpt-oss-120b", "qwen/qwen3.8-27b"];
const crossCheckEnabled = () => process.env.CROSS_CHECK?.trim().toLowerCase() !== "off";

// Metric and value only: models write the token differently ("$BONK", "BONK", null).
const claimKey = (c: Claim) => `${c.metric}:${Number(c.claimed_value.toPrecision(6))}`;

/** Union of two extractions. Pure, tested. */
export function mergeExtractions(results: { model: string; r: ValidationResult }[]): ValidationResult {
  const claims: Claim[] = [];
  const byKey = new Map<string, Claim>();
  for (const { model, r } of results) {
    for (const c of r.claims) {
      const k = claimKey(c);
      const seen = byKey.get(k);
      if (seen) {
        if (!seen.found_by?.includes(model)) seen.found_by = [...(seen.found_by ?? []), model];
        if (!seen.contract_address && c.contract_address) seen.contract_address = c.contract_address;
        if (!seen.period && c.period) seen.period = c.period;
        continue;
      }
      const copy = { ...c, found_by: [model] };
      byKey.set(k, copy);
      claims.push(copy);
    }
  }
  const unique = <T extends { quote: string }>(xs: T[]) => xs.filter((x, i) => xs.findIndex((y) => y.quote === x.quote) === i);
  return {
    claims: claims.map((c, i) => ({ ...c, id: `c${i + 1}` })),
    not_checkable: unique(results.flatMap(({ r }) => r.not_checkable ?? [])),
    context_flags: unique(results.flatMap(({ r }) => r.context_flags ?? [])),
    rejected: results.flatMap(({ r }) => r.rejected),
    warnings: results.flatMap(({ model, r }) => r.warnings.map((w) => `${model}: ${w}`)),
  };
}

async function crossCheck(text: string): Promise<Extraction> {
  const settled = await Promise.allSettled(CROSS_CHECK_MODELS.map((m) => callGroq(text, m)));
  const ok = settled.flatMap((s, i) => (s.status === "fulfilled" ? [{ model: `groq:${CROSS_CHECK_MODELS[i]}`, r: s.value }] : []));
  const failed = settled.flatMap((s, i) => (s.status === "rejected" ? [`${CROSS_CHECK_MODELS[i]}: ${(s.reason as Error).message.slice(0, 120)}`] : []));
  if (ok.length === 0) {
    const r = await callWithFallback(text, geminiModel()); // reserve
    return { ...r, fallback_reason: `Cross-check models failed (${failed.join("; ")}).${r.fallback_reason ? " " + r.fallback_reason : ""}` };
  }
  return {
    ...mergeExtractions(ok),
    model: ok.map((o) => o.model).join("+"),
    extracted_at: new Date().toISOString(),
    cache_hit: false,
    ...(failed.length ? { fallback_reason: `Only one model answered (${failed.join("; ")}).` } : {}),
  };
}

/**
 * Gemini first. If it fails for quota, busy or network reasons, Groq answers
 * and the report records which model did. Auth errors are not hidden.
 */
async function callWithFallback(text: string, model: string): Promise<Extraction> {
  try {
    return await callModel(text, model);
  } catch (e) {
    if (!(e instanceof ExtractionError) || e.kind === "auth" || !groqEnabled()) throw e;
    try {
      const r = await callGroq(text);
      return { ...r, extracted_at: new Date().toISOString(), cache_hit: false, fallback_reason: `${model}: ${e.message}` };
    } catch (g) {
      // The person sees both errors, so a Groq problem is not hidden behind Gemini's.
      throw new ExtractionError(e.kind, `${e.message} Fallback also failed: ${(g as Error).message.slice(0, 160)}`);
    }
  }
}

export function geminiModel(): string {
  return process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash";
}

interface GenerateResponse {
  candidates?: { content?: { parts?: { text?: string }[] } }[];
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Waits before each new try after a 429 or 503. Two retries, then the error goes to the person. */
const RETRY_WAITS_MS = [3_000, 10_000];

/** Seconds from a Retry-After header, or null. Capped so one request never hangs for long. */
function retryAfterMs(res: Response): number | null {
  const s = Number(res.headers.get("retry-after"));
  return Number.isFinite(s) && s > 0 ? Math.min(s * 1000, 30_000) : null;
}

async function callModel(text: string, model: string): Promise<Extraction> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await callModelOnce(text, model);
    } catch (e) {
      if (!(e instanceof RateLimited) || attempt >= RETRY_WAITS_MS.length) {
        throw e instanceof RateLimited ? new ExtractionError("rate_limited", "Language model rate limit reached. Try again in a minute.") : e;
      }
      await sleep(e.waitMs ?? RETRY_WAITS_MS[attempt]);
    }
  }
}

class RateLimited extends Error {
  constructor(public waitMs: number | null) {
    super("rate_limited");
  }
}

async function callModelOnce(text: string, model: string): Promise<Extraction> {
  const headers: Record<string, string> = { "content-type": "application/json" };
  const key = process.env.GEMINI_API_KEY;
  if (key) headers["x-goog-api-key"] = key;

  let res: Response;
  try {
    res = await fetch(`${BASE_URL}/${model}:generateContent`, {
      method: "POST",
      headers,
      signal: AbortSignal.timeout(120_000),
      body: JSON.stringify({
        contents: [{ parts: [{ text: buildExtractionPrompt(text) }] }],
        generationConfig: {
          temperature: 0,
          responseFormat: {
            text: { mimeType: "APPLICATION_JSON", schema: CLAIMS_JSON_SCHEMA },
          },
        },
      }),
    });
  } catch (e) {
    throw new ExtractionError("network", `Could not reach the language model: ${(e as Error).message}`);
  }

  if (res.status === 401 || res.status === 403) throw new ExtractionError("auth", "Language model API key missing or not allowed.");
  // 429 (rate limit) and 503 ("high demand", seen 12/12/2026) are temporary: try again.
  if (res.status === 429) {
    // Daily quota (free tier: 20 requests per day per model, seen 12/12/2026): retrying will not help.
    const body = await res.text().catch(() => "");
    if (/PerDay/i.test(body)) {
      throw new ExtractionError("rate_limited", "Language model daily quota reached. It resets within 24 hours, or the plan must be upgraded.");
    }
    throw new RateLimited(retryAfterMs(res));
  }
  if (res.status === 503) throw new RateLimited(retryAfterMs(res));
  if (!res.ok) {
    const detail = (await res.text().catch(() => "")).slice(0, 300);
    throw new ExtractionError("bad_response", `Language model returned HTTP ${res.status}. ${detail}`);
  }

  const body = (await res.json().catch(() => null)) as GenerateResponse | null;
  const out = body?.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
  let parsed: unknown;
  try {
    parsed = JSON.parse(out);
  } catch {
    throw new ExtractionError("bad_response", "Language model did not return valid JSON.");
  }
  return { ...validateClaims(parsed, text), model, extracted_at: new Date().toISOString(), cache_hit: false };
}
