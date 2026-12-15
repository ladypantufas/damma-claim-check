// POST /api/article  { "url": "https://..." }
// Opens a public article page on the server and returns its body text and metadata
// (title, authors, dates, links and images in the body). Link is the main input
// since 13/12/2026; pasting stays as the fallback when a site refuses to be read.

import { FRONT_PAGE_MESSAGE, isFrontPageUrl } from "@/lib/article/front-page";
import { parseArticle } from "@/lib/article/parse";
import { socialNetworkMessage, socialNetworkOf } from "@/lib/article/social";
import { fetchPublicPage } from "@/lib/provenance/page";
import { rateLimit } from "@/lib/ratelimit";

const MAX_CHARS = 15000; // same limit as /api/extract

export async function POST(request: Request) {
  const limited = await rateLimit(request, "market");
  if (limited) return limited;
  const body = (await request.json().catch(() => null)) as { url?: unknown } | null;
  const url = typeof body?.url === "string" ? body.url.trim() : "";
  if (!url) return Response.json({ error: "Paste an article link." }, { status: 400 });
  const social = socialNetworkOf(url);
  if (social) return Response.json({ error: socialNetworkMessage(social), social: true }, { status: 422 });
  // A home page lists many news items: ask for the link of one content (15/12/2026).
  if (isFrontPageUrl(url)) return Response.json({ error: FRONT_PAGE_MESSAGE.en, error_pt: FRONT_PAGE_MESSAGE.pt, front_page: true }, { status: 422 });
  const page = await fetchPublicPage(url);
  if (!page.ok) return Response.json({ error: page.detail }, { status: 502 });
  try {
    const article = parseArticle(page.html, page.final_url ?? url);
    if (article.front_page) return Response.json({ error: FRONT_PAGE_MESSAGE.en, error_pt: FRONT_PAGE_MESSAGE.pt, front_page: true }, { status: 422 });
    if (!article.text) return Response.json({ error: article.warnings[0], article }, { status: 422 });
    const truncated = article.text.length > MAX_CHARS;
    if (truncated) article.warnings.push(`The article is longer than ${MAX_CHARS} characters; only the first ${MAX_CHARS} are checked.`);
    return Response.json({
      url,
      final_url: page.final_url,
      fetched_at: new Date().toISOString(),
      ...article,
      text: truncated ? article.text.slice(0, MAX_CHARS) : article.text,
    });
  } catch (e) {
    console.error("article:", e);
    return Response.json({ error: "The page was read but the article could not be extracted. Paste the text instead." }, { status: 500 });
  }
}
