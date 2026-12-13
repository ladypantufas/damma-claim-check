// POST /api/check  { "text": "...", "claims": Claim[], "published_at": "ISO 8601" | null }
// Checks reviewed claims against CoinGecko data at the publication time.

import { CoinGeckoError } from "@/lib/coingecko/client";
import { checkClaim } from "@/lib/check/engine";
import { revalidateReviewed, MAX_REVIEWED_CLAIMS as MAX_CLAIMS } from "@/lib/claims/review";
import { rateLimit } from "@/lib/ratelimit";

const STATUS = { not_found: 404, rate_limited: 429, auth: 502, network: 502, bad_response: 502 } as const;

export async function POST(request: Request) {
  const limited = await rateLimit(request, "market");
  if (limited) return limited;
  const body = (await request.json().catch(() => null)) as
    | { claims?: unknown; published_at?: unknown; text?: unknown }
    | null;
  const text = typeof body?.text === "string" ? body.text : "";
  if (!text) return Response.json({ error: "Missing original text." }, { status: 400 });
  if (!Array.isArray(body?.claims)) return Response.json({ error: "Missing claims." }, { status: 400 });
  if (body.claims.length > MAX_CLAIMS) return Response.json({ error: `Too many claims (max ${MAX_CLAIMS}).` }, { status: 400 });

  const { claims, rejected } = revalidateReviewed(body.claims, text);
  const publishedAt = typeof body.published_at === "string" && body.published_at.trim() ? body.published_at.trim() : null;

  try {
    const results = [];
    for (const c of claims) results.push(await checkClaim(c, publishedAt)); // one at a time: gentle on rate limits
    return Response.json({
      results,
      rejected,
      disclaimer: "Not investment advice. This report verifies factual claims against market data only.",
      attribution: "Data provided by CoinGecko",
    });
  } catch (e) {
    if (e instanceof CoinGeckoError) {
      return Response.json({ error: e.message, kind: e.kind, endpoint: e.endpoint }, { status: STATUS[e.kind] });
    }
    console.error("check:", e);
    return Response.json({ error: "Unexpected error." }, { status: 500 });
  }
}
