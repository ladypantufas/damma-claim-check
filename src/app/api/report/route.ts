// POST /api/report  { "text", "author_handle", "published_at", "article_url", "claims": reviewed Claim[] }
// Runs DAMMA steps 1 to 6 and stores the report. Returns { report_id, sha256 }.
// Step 1 comes from the extraction cache (the same text was just extracted on /check).

import { extractClaims, ExtractionError } from "@/lib/claims/gemini";
import { revalidateReviewed } from "@/lib/claims/review";
import { CoinGeckoError } from "@/lib/coingecko/client";
import { runProvenance } from "@/lib/provenance";
import { buildReport } from "@/lib/report/build";
import { BLOCK_NAMES } from "@/lib/report/blocks";
import { findReportByInput, inputHash, saveReport } from "@/lib/report/store";
import { rateLimit } from "@/lib/ratelimit";
import { loadPostReport } from "@/lib/post/store";

const MAX_CHARS = 15000; // long articles (real case 12/12/2026: 8,591 characters)
const str = (x: unknown) => (typeof x === "string" && x.trim() ? x.trim() : null);

export async function POST(request: Request) {
  const limited = await rateLimit(request, "ai");
  if (limited) return limited;
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const text = str(body?.text);
  if (!text) return Response.json({ error: "Paste a text to check." }, { status: 400 });
  if (text.length > MAX_CHARS) return Response.json({ error: `Text is too long (max ${MAX_CHARS} characters).` }, { status: 400 });
  if (!Array.isArray(body?.claims)) return Response.json({ error: "Missing claims." }, { status: 400 });
  const publishedAt = str(body?.published_at);
  if (publishedAt && Number.isNaN(Date.parse(publishedAt))) return Response.json({ error: "Invalid publication time." }, { status: 400 });

  // Optional per-analysis switch: { "blocks": { "news": false } }. Only known block names, only false counts.
  const rawBlocks = (body?.blocks ?? {}) as Record<string, unknown>;
  const blocks = Object.fromEntries(BLOCK_NAMES.filter((b) => rawBlocks[b] === false).map((b) => [b, false]));
  // Text or post (14/12/2026): the post check of the same text joins FinaNews (SEC 13F, Tesouro Direto,
  // cashtag tokens). With no publication time, data is compared at the time of the post check, and the report says so.
  const postId = str(body?.post_report_id);
  const post = postId ? await loadPostReport(postId) : null;
  if (postId && (!post || post.text.trim() !== text)) return Response.json({ error: "The post check does not match this text." }, { status: 400 });
  const at = publishedAt ?? post?.created_at ?? null;
  const input = { text, author_handle: str(body?.author_handle), published_at: at, ...(post ? { post_report_id: post.report_id } : {}), ...(post && !publishedAt ? { published_at_source: "check_time" as const } : {}), article_url: str(body?.article_url), ...(body?.text_source === "link" && str(body?.article_url) ? { text_source: "link" as const } : {}), ...(Object.keys(blocks).length ? { blocks } : {}) };
  try {
    const { claims } = revalidateReviewed(body.claims, text);
    // Same input already analyzed: return it, no model quota spent.
    const hash = inputHash(input, claims);
    const known = await findReportByInput(hash);
    if (known) return Response.json({ report_id: known.report.report_id, sha256: known.sha256, reused: true });
    const extraction = await extractClaims(text); // step 1 (cached)
    const provenance = await runProvenance({ ...input, text_source: input.text_source, contract_addresses: claims.map((c) => c.contract_address ?? "").filter(Boolean) }); // steps 2 and 3
    const stored = await buildReport(input, extraction, claims, provenance, { post }); // steps 4, 5 and 6
    await saveReport(stored, hash, stored.report.steps.step4_blocks.run);
    return Response.json({ report_id: stored.report.report_id, sha256: stored.sha256 });
  } catch (e) {
    if (e instanceof ExtractionError) return Response.json({ error: e.message, kind: e.kind }, { status: e.kind === "rate_limited" ? 429 : 502 });
    if (e instanceof CoinGeckoError) return Response.json({ error: e.message, kind: e.kind }, { status: e.kind === "rate_limited" ? 429 : 502 });
    console.error("report:", e);
    return Response.json({ error: "Unexpected error." }, { status: 500 });
  }
}
