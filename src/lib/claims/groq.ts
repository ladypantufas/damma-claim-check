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
  constructor(public status: number | null, message: string) {
    super(message);
    this.name = "GroqError";
  }
}

export async function callGroq(text: string): Promise<ValidationResult & { model: string }> {
  const model = groqModel();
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
        messages: [{ role: "user", content: buildExtractionPrompt(text) }],
        response_format: { type: "json_schema", json_schema: { name: "claims", schema: CLAIMS_JSON_SCHEMA } },
      }),
    });
  } catch (e) {
    throw new GroqError(null, `Could not reach Groq: ${(e as Error).message}`);
  }
  if (!res.ok) throw new GroqError(res.status, `Groq returned HTTP ${res.status}. ${(await res.text().catch(() => "")).slice(0, 200)}`);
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
