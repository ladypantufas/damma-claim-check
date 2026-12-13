// POST /api/extract  { "text": "..." }
// Returns the numeric market claims found in the text, already validated.

import { extractClaims, ExtractionError } from "@/lib/claims/gemini";
import { rateLimit } from "@/lib/ratelimit";

const MAX_CHARS = 15000; // long articles (real case 12/12/2026: 8,591 characters)
const STATUS = { auth: 502, rate_limited: 429, network: 502, bad_response: 502 } as const;

export async function POST(request: Request) {
  const limited = await rateLimit(request, "ai");
  if (limited) return limited;
  const body = (await request.json().catch(() => null)) as { text?: unknown } | null;
  const text = typeof body?.text === "string" ? body.text.trim() : "";
  if (!text) return Response.json({ error: "Paste a text to check." }, { status: 400 });
  if (text.length > MAX_CHARS) {
    return Response.json({ error: `Text is too long (max ${MAX_CHARS} characters).` }, { status: 400 });
  }
  try {
    return Response.json(await extractClaims(text));
  } catch (e) {
    if (e instanceof ExtractionError) {
      return Response.json({ error: e.message, kind: e.kind }, { status: STATUS[e.kind] });
    }
    console.error("extract:", e);
    return Response.json({ error: "Unexpected error." }, { status: 500 });
  }
}
