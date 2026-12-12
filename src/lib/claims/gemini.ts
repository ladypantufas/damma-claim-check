// Gemini call for claim extraction. Server-side only.
// REST shape from ai.google.dev/gemini-api/docs/generate-content/structured-output (read 12/12/2026).

import { buildExtractionPrompt } from "./prompt";
import { CLAIMS_JSON_SCHEMA, validateClaims, type ValidationResult } from "./schema";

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
  extracted_at: string;
}

export function geminiModel(): string {
  return process.env.GEMINI_MODEL?.trim() || "gemini-3.8-flash";
}

interface GenerateResponse {
  candidates?: { content?: { parts?: { text?: string }[] } }[];
}

export async function extractClaims(text: string): Promise<Extraction> {
  const model = geminiModel();
  const headers: Record<string, string> = { "content-type": "application/json" };
  const key = process.env.GEMINI_API_KEY;
  if (key) headers["x-goog-api-key"] = key;

  let res: Response;
  try {
    res = await fetch(`${BASE_URL}/${model}:generateContent`, {
      method: "POST",
      headers,
      signal: AbortSignal.timeout(30_000),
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
  if (res.status === 429) throw new ExtractionError("rate_limited", "Language model rate limit reached. Try again in a minute.");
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
  return { ...validateClaims(parsed, text), model, extracted_at: new Date().toISOString() };
}
