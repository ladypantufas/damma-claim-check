// Groq: backup model for claim extraction when Gemini is out of quota or busy.
// OpenAI-compatible API (api.groq.com/openai/v1). Free plan for openai/gpt-oss-120b:
// about 1,000 requests/day and 30/min (via benchlm.ai, citing Groq docs, Sep 2026;
// confirm on the account's limits page). Key comes from GROQ_API_KEY or the network proxy.

import { buildExtractionPrompt } from "./prompt";
import { CLAIMS_JSON_SCHEMA, validateClaims, type ValidationResult } from "./schema";

const URL = "https://api.groq.com/openai/v1/chat/completions";

export function groqModel(): string {
  return process.env.GROQ_MODEL?.trim() || "openai/gpt-oss-120b";
}

/** Set GROQ_FALLBACK=off to never call Groq. */
export const groqEnabled = () => process.env.GROQ_FALLBACK?.trim().toLowerCase() !== "off";

export class GroqError extends Error {
  constructor(public status: number | null, message: string, public waitMs: number | null = null, public daily = false) {
    super(message);
    this.name = "GroqError";
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Reasoning effort for gpt-oss models (approved 12/12/2026). Measured 12/12/2026: about 90% of the
 * output tokens of the statements call were reasoning. GROQ_REASONING_EFFORT=low|medium|high; other
 * models get no field (they may not accept it).
 */
export function reasoningFields(model: string, fallback: "low" | "medium" = "low"): { reasoning_effort?: string } {
  if (!/gpt-oss/i.test(model)) return {};
  const e = process.env.GROQ_REASONING_EFFORT?.trim().toLowerCase();
  return { reasoning_effort: e === "low" || e === "medium" || e === "high" ? e : fallback };
}

/** A 429 for the daily quota (tokens or requests per day): retrying within minutes will not help. */
export const isDailyQuota = (body: string) => /per day|\b(TPD|RPD)\b/i.test(body);
/** Free plan: 8,000 tokens per minute (seen 12/12/2026); one extraction uses about 1,500. */
const RETRY_WAITS_MS = [10_000, 30_000];

/** Retries on 429 (tokens per minute), waiting what Groq asks for, capped at 30 s. */
export async function callGroq(text: string, model: string = groqModel()): Promise<ValidationResult & { model: string }> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await callGroqOnce(text, model);
    } catch (e) {
      if (!(e instanceof GroqError) || e.status !== 429 || e.daily || attempt >= RETRY_WAITS_MS.length) throw e;
      await sleep(Math.min(e.waitMs ?? RETRY_WAITS_MS[attempt], 30_000));
    }
  }
}

async function callGroqOnce(text: string, model: string): Promise<ValidationResult & { model: string }> {
  const headers: Record<string, string> = { "content-type": "application/json" };
  const key = process.env.GROQ_API_KEY;
  if (key) headers.authorization = `Bearer ${key}`;
  let res: Response;
  try {
    res = await fetch(URL, {
      method: "POST",
      headers,
      signal: AbortSignal.timeout(60_000),
      body: JSON.stringify({
        model,
        temperature: 0,
        ...reasoningFields(model),
        messages: [{ role: "user", content: buildExtractionPrompt(text) }],
        response_format: { type: "json_schema", json_schema: { name: "claims", schema: CLAIMS_JSON_SCHEMA } },
      }),
    });
  } catch (e) {
    throw new GroqError(null, `Could not reach Groq: ${(e as Error).message}`);
  }
  if (!res.ok) {
    const s = Number(res.headers.get("retry-after"));
    const wait = Number.isFinite(s) && s > 0 ? s * 1000 : null;
    const body = await res.text().catch(() => "");
    throw new GroqError(res.status, `Groq returned HTTP ${res.status}. ${body.slice(0, 200)}`, wait, res.status === 429 && isDailyQuota(body));
  }
  const body = (await res.json().catch(() => null)) as { choices?: { message?: { content?: string } }[] } | null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(body?.choices?.[0]?.message?.content ?? "");
  } catch {
    throw new GroqError(res.status, "Groq did not return valid JSON.");
  }
  // Same strict validation as Gemini: anything not in the text is dropped.
  return { ...validateClaims(parsed, text), model: `groq:${model}` };
}
