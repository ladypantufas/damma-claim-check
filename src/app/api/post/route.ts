// POST /api/post  { "text": "...", "author_handle"?: "@x" }  ->  PostReport, saved (see src/lib/post).
// GET  /api/post?id=<report id>  ->  a saved PostReport.
// Short posts of any asset. Rules and public data only: no language model.

import { CoinGeckoError } from "@/lib/coingecko/client";
import { checkPost } from "@/lib/post/check";
import { loadPostReport, savePostReport } from "@/lib/post/store";
import { rateLimit } from "@/lib/ratelimit";

const MAX_CHARS = 3000;

export async function POST(request: Request) {
  const limited = await rateLimit(request, "market");
  if (limited) return limited;
  const body = (await request.json().catch(() => null)) as { text?: unknown; author_handle?: unknown } | null;
  const text = typeof body?.text === "string" ? body.text.trim() : "";
  const author = typeof body?.author_handle === "string" && body.author_handle.trim() ? body.author_handle.trim() : null;
  if (!text) return Response.json({ error: "Paste a post to check." }, { status: 400 });
  if (text.length > MAX_CHARS) return Response.json({ error: `A post has at most ${MAX_CHARS} characters. For articles, use Check a text.` }, { status: 400 });
  try {
    const report = await checkPost(text, {}, author);
    try {
      await savePostReport(report);
    } catch (e) {
      console.error("post save:", e); // the result is still shown; it just has no stored id
      return Response.json({ ...report, saved: false });
    }
    return Response.json({ ...report, saved: true });
  } catch (e) {
    if (e instanceof CoinGeckoError) return Response.json({ error: e.message, kind: e.kind }, { status: e.kind === "rate_limited" ? 429 : 502 });
    console.error("post:", e);
    return Response.json({ error: "Unexpected error." }, { status: 500 });
  }
}

export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get("id") ?? "";
  const r = await loadPostReport(id);
  return r ? Response.json({ ...r, saved: true }) : Response.json({ error: "Report not found." }, { status: 404 });
}
