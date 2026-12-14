// Browser-side calls the wallet and the DAMMA account page make. They only call the
// existing API routes (/api/post, /api/article, /api/extract, /api/report): the engine is untouched.

import type { PostReport } from "../post/check";

async function call<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
  return data as T;
}

/** Check a post's own text (stocks, tokens, promotional words). Saved with a report id when the database is on. */
export const checkPostText = (text: string, author: string | null) =>
  call<PostReport & { saved?: boolean }>("/api/post", { text, author_handle: author });

/**
 * Text or post (14/12/2026, Bianca): one report with the three blocks, like a link. The post check
 * runs first (SEC 13F, Tesouro Direto, cashtag tokens) and is stored; then the full report reads
 * the same text and keeps the post check inside FinaNews. Returns the report id (/report/{id}).
 */
export async function checkText(text: string, author: string | null = null, withAuthors = true, publishedAt: string | null = null): Promise<{ report_id: string; post: PostReport & { saved?: boolean } }> {
  const post = await checkPostText(text, author);
  if (!post.saved) throw new Error("The post check ran but could not be saved. Try again.");
  const extracted = await call<{ claims: unknown[] }>("/api/extract", { text: post.text });
  const report = await call<{ report_id: string }>("/api/report", {
    text: post.text,
    claims: extracted.claims,
    author_handle: author,
    published_at: publishedAt,
    article_url: null,
    post_report_id: post.report_id,
    ...(withAuthors ? {} : { blocks: { reputational: false } }),
  });
  return { report_id: report.report_id, post };
}

export interface LinkCheck { report_id: string; title: string | null; site: string | null; claims: number }

/** Read a link and build the full report, with the claims exactly as DAMMA extracted them. */
/** withAuthors false = content only: the reputational block (outlet and author record) is switched off. */
export async function checkLink(url: string, author: string | null = null, withAuthors = true): Promise<LinkCheck> {
  const article = await call<{ text: string; title: string | null; site_name: string | null; published_at: string | null; final_url: string | null }>("/api/article", { url });
  const extracted = await call<{ claims: unknown[] }>("/api/extract", { text: article.text });
  const report = await call<{ report_id: string }>("/api/report", {
    text: article.text,
    claims: extracted.claims,
    author_handle: author,
    published_at: article.published_at,
    article_url: url,
    text_source: "link",
    ...(withAuthors ? {} : { blocks: { reputational: false } }),
  });
  return { report_id: report.report_id, title: article.title, site: article.site_name, claims: extracted.claims.length };
}

/** Where the DAMMA account page shows a check: /damma?post=<post report>&report=<link report>. */
export function accountUrl(postReportId: string | null, linkReportId: string | null): string {
  const q = new URLSearchParams();
  if (postReportId) q.set("post", postReportId);
  if (linkReportId) q.set("report", linkReportId);
  const s = q.toString();
  return s ? `/damma?${s}` : "/damma";
}
