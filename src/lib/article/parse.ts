// Read an article from its page HTML (link as the main input, 13/12/2026).
// Pasting loses data the page has: author and date in structured data, the links
// in the body (sources), images and captions. This keeps them.
// Body: Mozilla Readability (the Firefox reader view), run on linkedom.
// Metadata: JSON-LD first (what the outlet declares), then meta tags, then Readability.

import { Readability } from "@mozilla/readability";
import { parseHTML } from "linkedom";
import { looksLikeFrontPage } from "./front-page";

export interface ArticleLink {
  text: string;
  href: string;
}
export interface ArticleImage {
  src: string;
  alt: string | null;
  caption: string | null;
}
export interface ParsedArticle {
  title: string | null;
  /** Author names as the page declares them (not X handles). */
  authors: string[];
  published_at: string | null;
  modified_at: string | null;
  site_name: string | null;
  lang: string | null;
  /** Body paragraphs, one per line block, ready for the same pipeline as a pasted text. */
  text: string;
  /** Links inside the article body (external and internal), in order. */
  links: ArticleLink[];
  /** Images inside the body, plus the page's main image (og:image) first. */
  images: ArticleImage[];
  /** Where each metadata field came from, for the report's method section. */
  metadata_source: { authors: MetaSource; published_at: MetaSource };
  warnings: string[];
  /** Home or section page with many news items (15/12/2026): see front-page.ts. */
  front_page?: boolean;
}
export type MetaSource = "structured_data" | "meta_tag" | "page_text" | "not_found";

const MIN_BODY_CHARS = 400;
const LIVE_WIDGETS = '[data-submodule-name*="price-chip"], [class*="price-chip"], [class*="ticker-chip"], [data-widget*="ticker"]';
const MAX_LINKS = 60;
const MAX_IMAGES = 20;

type Json = Record<string, unknown>;
const asArray = <T,>(x: T | T[] | undefined | null): T[] => (x == null ? [] : Array.isArray(x) ? x : [x]);
const clean = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim();
const isoOrNull = (s: unknown): string | null => {
  if (typeof s !== "string" || !s.trim()) return null;
  const t = Date.parse(s.trim());
  return Number.isNaN(t) ? null : new Date(t).toISOString();
};

function absolute(href: string | null, base: string): string | null {
  if (!href) return null;
  try {
    const u = new URL(href, base);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null;
  } catch {
    return null;
  }
}

const AD_TOKEN = /(?:^|[-_])ads?(?:[-_]|$)/i;
const isAdLike = (el: Element) => (el.getAttribute("class") ?? "").split(/\s+/).some((c) => AD_TOKEN.test(c)) || AD_TOKEN.test(el.getAttribute("id") ?? "");

/**
 * Some sites wrap the first paragraphs of the article in an ad container (InvestNews,
 * "floating-ad-container", 15/12/2026). Readability drops any "-ad-" block, and the lede was lost.
 * A wrapper that holds article paragraphs is unwrapped: its paragraphs stay, the ad slots go.
 */
function unwrapAdWrappers(doc: Document) {
  for (const el of [...doc.querySelectorAll("div, section, aside")]) {
    if (!el.parentNode || !isAdLike(el)) continue;
    const paras = [...el.querySelectorAll("p")].filter((p) => clean(p.textContent).length >= 60);
    if (!paras.length) continue;
    for (const child of [...el.children]) if (isAdLike(child) && clean(child.textContent).length < 60) child.remove();
    while (el.firstChild) el.parentNode.insertBefore(el.firstChild, el);
    el.remove();
  }
}

/** Reading prompts between paragraphs ("Leia também"), not article text. */
const READ_MORE = /^(?:leia (?:também|mais)|veja (?:também|mais)|saiba mais|read more|see also)\s*:?$/i;

/** NewsArticle-like objects from every JSON-LD block, including @graph lists. */
function jsonLdArticles(doc: Document): Json[] {
  const out: Json[] = [];
  const visit = (node: unknown) => {
    for (const n of asArray(node as Json | Json[])) {
      if (!n || typeof n !== "object") continue;
      if (n["@graph"]) visit(n["@graph"]);
      const types = asArray(n["@type"] as string | string[]).map(String);
      if (types.some((t) => /Article|Posting|Report|BlogPosting/i.test(t))) out.push(n);
    }
  };
  for (const s of doc.querySelectorAll('script[type="application/ld+json"]')) {
    try {
      visit(JSON.parse(s.textContent ?? ""));
    } catch {
      // Broken JSON-LD on the page: ignore that block.
    }
  }
  return out;
}

const meta = (doc: Document, ...names: string[]): string | null => {
  for (const n of names) {
    const el = doc.querySelector(`meta[property="${n}"], meta[name="${n}"], meta[itemprop="${n}"]`);
    const v = clean(el?.getAttribute("content"));
    if (v) return v;
  }
  return null;
};

function authorNames(ld: Json[]): string[] {
  const names = ld.flatMap((a) =>
    asArray(a.author as Json | Json[] | string).map((x) => (typeof x === "string" ? x : typeof x?.name === "string" ? x.name : "")),
  );
  return [...new Set(names.map(clean).filter(Boolean))];
}

export function parseArticle(html: string, url: string): ParsedArticle {
  const warnings: string[] = [];
  const { document: doc } = parseHTML(html);
  const ld = jsonLdArticles(doc as unknown as Document);

  // Metadata from the untouched page (Readability changes the document it reads).
  let authors = authorNames(ld);
  let authorsFrom: MetaSource = authors.length ? "structured_data" : "not_found";
  if (!authors.length) {
    const m = meta(doc as unknown as Document, "author", "article:author", "parsely-author", "sailthru.author");
    if (m && !/^https?:/i.test(m)) {
      authors = [m];
      authorsFrom = "meta_tag";
    }
  }
  let published_at = ld.map((a) => isoOrNull(a.datePublished)).find(Boolean) ?? null;
  let publishedFrom: MetaSource = published_at ? "structured_data" : "not_found";
  if (!published_at) {
    published_at = isoOrNull(meta(doc as unknown as Document, "article:published_time", "datePublished", "pubdate", "date", "parsely-pub-date"));
    if (published_at) publishedFrom = "meta_tag";
  }
  const modified_at = ld.map((a) => isoOrNull(a.dateModified)).find(Boolean) ?? isoOrNull(meta(doc as unknown as Document, "article:modified_time"));
  const ogImage = absolute(meta(doc as unknown as Document, "og:image", "twitter:image"), url);
  const site_name =
    meta(doc as unknown as Document, "og:site_name") ??
    ld.map((a) => (a.publisher as Json | undefined)?.name).find((n): n is string => typeof n === "string") ??
    null;
  const front_page = looksLikeFrontPage({ has_article_data: ld.length > 0, og_type: meta(doc as unknown as Document, "og:type"), published_at });
  const ldTitle = ld.map((a) => a.headline).find((h): h is string => typeof h === "string") ?? null;

  const readerDoc = parseHTML(html).document;
  // Live price widgets inside sentences (CoinDesk "price chip", seen 13/12/2026) show the price at reading
  // time, not at publication: "O bitcoin BTC$48.363,06 recuperou..." would become a false claim. Removed.
  for (const el of readerDoc.querySelectorAll(LIVE_WIDGETS)) el.remove();
  unwrapAdWrappers(readerDoc as unknown as Document);
  const reader = new Readability(readerDoc as unknown as Document, { charThreshold: 300 }).parse();
  if (!reader?.content) {
    return {
      title: clean(ldTitle ?? meta(doc as unknown as Document, "og:title")) || null,
      authors,
      published_at,
      modified_at,
      site_name,
      lang: doc.documentElement?.getAttribute("lang") ?? null,
      text: "",
      links: [],
      images: ogImage ? [{ src: ogImage, alt: null, caption: null }] : [],
      metadata_source: { authors: authorsFrom, published_at: publishedFrom },
      warnings: ["The content could not be found on the page. It may be loaded by JavaScript or behind a paywall: paste the text instead."],
      front_page,
    };
  }

  if (!authors.length && clean(reader.byline)) {
    authors = [clean(reader.byline).replace(/^(por|by)\s+/i, "")];
    authorsFrom = "page_text";
  }
  if (!published_at && reader.publishedTime) {
    published_at = isoOrNull(reader.publishedTime);
    if (published_at) publishedFrom = "meta_tag";
  }

  const { document: body } = parseHTML(`<html><body>${reader.content}</body></html>`);
  const blocks: string[] = [];
  for (const el of body.querySelectorAll("h1, h2, h3, h4, p, li, blockquote, pre, figcaption, tr")) {
    // Table rows: cells joined by TAB, the format the B3 table reader expects (P4, 13/12/2026).
    if (el.tagName === "TR") {
      const row = [...el.querySelectorAll("th, td")].map((c) => clean(c.textContent)).join("\t");
      if (row.trim()) blocks.push(row);
      continue;
    }
    // Skip containers whose text is already taken from an inner block, and blocks inside tables.
    if (el.querySelector("p, li, blockquote, h2, h3, h4") || el.closest("table")) continue;
    const t = clean(el.textContent);
    // Photo credits such as "(Imagem: Canva Pro)" are not article text; captions stay in images[].
    if (/^\(?\s*(imagem|foto|image|photo|cr[ée]dito|credit)s?\s*:/i.test(t) && t.length < 120) continue;
    if (READ_MORE.test(t)) continue;
    if (t && blocks[blocks.length - 1] !== t) blocks.push(t);
  }
  const text = blocks.join("\n\n");

  const links: ArticleLink[] = [];
  const seen = new Set<string>();
  for (const a of body.querySelectorAll("a[href]")) {
    const href = absolute(a.getAttribute("href"), url);
    if (!href || seen.has(href) || href.split("#")[0] === url.split("#")[0]) continue;
    seen.add(href);
    links.push({ text: clean(a.textContent).slice(0, 200), href });
    if (links.length >= MAX_LINKS) break;
  }

  const images: ArticleImage[] = ogImage ? [{ src: ogImage, alt: null, caption: null }] : [];
  for (const img of body.querySelectorAll("img")) {
    const src = absolute(img.getAttribute("src") ?? img.getAttribute("data-src"), url);
    if (!src || src.startsWith("data:") || images.some((i) => i.src === src)) continue;
    const fig = img.closest("figure");
    images.push({ src, alt: clean(img.getAttribute("alt")) || null, caption: clean(fig?.querySelector("figcaption")?.textContent) || null });
    if (images.length >= MAX_IMAGES) break;
  }

  if (text.length < MIN_BODY_CHARS) {
    warnings.push(`Only ${text.length} characters of text were found. The page may be behind a paywall or loaded by JavaScript: compare with the page, or paste the text.`);
  }
  if (!published_at) warnings.push("The page does not declare a publication date: fill it in by hand.");
  if (!authors.length) warnings.push("The page does not declare an author.");

  return {
    title: clean(ldTitle ?? reader.title ?? meta(doc as unknown as Document, "og:title")) || null,
    authors,
    published_at,
    modified_at,
    site_name: site_name ?? (clean(reader.siteName) || null),
    lang: reader.lang ?? doc.documentElement?.getAttribute("lang") ?? null,
    text,
    links,
    images,
    metadata_source: { authors: authorsFrom, published_at: publishedFrom },
    warnings,
    front_page,
  };
}
