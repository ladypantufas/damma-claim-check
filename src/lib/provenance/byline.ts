// Byline check (AU1), only when an article link is given: does the author in
// the page's structured data (JSON-LD) match the author meta tags? Describes
// the page, never the person. Any failure gives "not_checked" with the reason.

import type { PageResult } from "./page";

export type BylineStatus = "matches" | "differs" | "not_checked";
export interface BylineResult {
  status: BylineStatus;
  detail: string;
  structured_data_author: string | null;
  meta_author: string | null;
  url: string | null;
}

const norm = (s: string) => s.normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim().toLowerCase();

function authorNames(node: unknown, out: string[]) {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) return node.forEach((n) => authorNames(n, out));
  const o = node as Record<string, unknown>;
  const a = o.author;
  const push = (x: unknown) => {
    if (typeof x === "string") out.push(x);
    else if (x && typeof x === "object" && typeof (x as { name?: unknown }).name === "string") out.push((x as { name: string }).name);
  };
  if (Array.isArray(a)) a.forEach(push);
  else if (a) push(a);
  if (o["@graph"]) authorNames(o["@graph"], out);
}

/** Pure parsing, tested without network. */
export function bylineFromHtml(html: string, url: string): BylineResult {
  const ld: string[] = [];
  for (const m of html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      authorNames(JSON.parse(m[1]), ld);
    } catch {
      /* broken JSON-LD block: ignore */
    }
  }
  const meta: string[] = [];
  for (const m of html.matchAll(/<meta\s+[^>]*>/gi)) {
    const tag = m[0];
    const name = /(?:name|property)=["']([^"']+)["']/i.exec(tag)?.[1]?.toLowerCase();
    const content = /content=["']([^"']*)["']/i.exec(tag)?.[1];
    if (content && (name === "author" || name === "article:author") && !/^https?:/i.test(content)) meta.push(content);
  }
  const sd = ld[0] ?? null;
  const mt = meta[0] ?? null;
  const base = { structured_data_author: sd, meta_author: mt, url };
  if (!sd || !mt) {
    return { ...base, status: "not_checked", detail: `The page does not have both an author in structured data and an author meta tag (${sd ? "structured data only" : mt ? "meta tag only" : "neither found"}).` };
  }
  const same = ld.some((a) => meta.some((b) => norm(a) === norm(b)));
  return same
    ? { ...base, status: "matches", detail: "The author in the page's structured data matches its author meta tag." }
    : { ...base, status: "differs", detail: "The author in the page's structured data is different from its author meta tag." };
}

export function checkByline(page: PageResult, url: string | null): BylineResult {
  if (!page.ok) return { status: "not_checked", detail: page.detail, structured_data_author: null, meta_author: null, url };
  return bylineFromHtml(page.html, page.final_url ?? url ?? "");
}
