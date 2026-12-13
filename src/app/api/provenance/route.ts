// POST /api/provenance  { "text": "...", "author_handle": "@..." | null, "article_url": "https://..." | null,
//                         "contract_addresses": ["..."] }
// Steps 2 and 3 of the DAMMA method: alterations (simple version) and sources and authors.
// Unsupported conclusions come from /api/extract; out-of-context uses its own small model call (context.ts).
// Runs before the News block and does not call the language model.

import { runProvenance } from "@/lib/provenance";
import { rateLimit } from "@/lib/ratelimit";

const MAX_CHARS = 15000; // long articles (real case 12/12/2026: 8,591 characters)
const str = (x: unknown) => (typeof x === "string" && x.trim() ? x.trim() : null);

export async function POST(request: Request) {
  const limited = await rateLimit(request, "ai");
  if (limited) return limited;
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const text = str(body?.text);
  if (!text) return Response.json({ error: "Paste a text to check." }, { status: 400 });
  if (text.length > MAX_CHARS) return Response.json({ error: `Text is too long (max ${MAX_CHARS} characters).` }, { status: 400 });
  const extra = Array.isArray(body?.contract_addresses) ? body.contract_addresses.filter((a): a is string => typeof a === "string") : [];
  try {
    return Response.json(
      await runProvenance({ text, author_handle: str(body?.author_handle), article_url: str(body?.article_url), contract_addresses: extra }),
    );
  } catch (e) {
    console.error("provenance:", e);
    return Response.json({ error: "Unexpected error." }, { status: 500 });
  }
}
