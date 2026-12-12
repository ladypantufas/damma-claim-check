// POST /api/check  { "text": "...", "claims": Claim[], "published_at": "ISO 8601" | null }
// Checks reviewed claims against CoinGecko data at the publication time.

import { CoinGeckoError } from "@/lib/coingecko/client";
import { checkClaim } from "@/lib/check/engine";
import { validateClaims, type Claim, type RejectedClaim } from "@/lib/claims/schema";

const MAX_CLAIMS = 20;
const SOLANA_ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const STATUS = { not_found: 404, rate_limited: 429, auth: 502, network: 502, bad_response: 502 } as const;

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as
    | { claims?: unknown; published_at?: unknown; text?: unknown }
    | null;
  const text = typeof body?.text === "string" ? body.text : "";
  if (!text) return Response.json({ error: "Missing original text." }, { status: 400 });
  if (!Array.isArray(body?.claims)) return Response.json({ error: "Missing claims." }, { status: 400 });
  if (body.claims.length > MAX_CLAIMS) return Response.json({ error: `Too many claims (max ${MAX_CLAIMS}).` }, { status: 400 });

  // Re-validate each reviewed claim: the quote must still be in the original text.
  // The contract address may be added by the person in the review step, so it is kept
  // when it is a valid Solana address even if it is not written in the text.
  const claims: Claim[] = [];
  const rejected: RejectedClaim[] = [];
  for (const item of body.claims) {
    const r = validateClaims({ claims: [item] }, text);
    rejected.push(...r.rejected);
    if (!r.claims[0]) continue;
    const added = (item as { contract_address?: unknown })?.contract_address;
    const contract = typeof added === "string" && SOLANA_ADDRESS.test(added.trim()) ? added.trim() : r.claims[0].contract_address;
    claims.push({ ...r.claims[0], id: `c${claims.length + 1}`, contract_address: contract });
  }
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
