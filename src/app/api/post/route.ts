// POST /api/post  { "text": "..." }  ->  PostReport (see src/lib/post/check.ts).
// Short posts of any asset. Rules and public data only: no language model.

import { CoinGeckoError } from "@/lib/coingecko/client";
import { checkPost } from "@/lib/post/check";

const MAX_CHARS = 3000;

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { text?: unknown } | null;
  const text = typeof body?.text === "string" ? body.text.trim() : "";
  if (!text) return Response.json({ error: "Paste a post to check." }, { status: 400 });
  if (text.length > MAX_CHARS) return Response.json({ error: `A post has at most ${MAX_CHARS} characters. For articles, use Check an article.` }, { status: 400 });
  try {
    return Response.json(await checkPost(text));
  } catch (e) {
    if (e instanceof CoinGeckoError) return Response.json({ error: e.message, kind: e.kind }, { status: e.kind === "rate_limited" ? 429 : 502 });
    console.error("post:", e);
    return Response.json({ error: "Unexpected error." }, { status: 500 });
  }
}
