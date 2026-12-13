// Step 2 of the DAMMA method, simple version (approved 12/12/2026):
// (c) Alteration: when an article link is given, every sentence and every
//     number of the pasted text must appear on the page. Missing ones are listed.
// (d) Earlier sources and plagiarism: not checked in this version (needs web search).
// AI generation: not checked (no validated detector is used).
// Flags (a) unsupported conclusions and (b) possibly out of context come from the
// extraction call (claims/schema.ts, context_flags). Never blocks the next steps.

import type { PageResult } from "./page";

export type AlterationStatus = "matches_source" | "differs_from_source" | "not_checked";
export interface IntegrityResult {
  alteration: { status: AlterationStatus; detail: string; sentences_not_found: string[]; numbers_not_found: string[] };
  earlier_sources: { status: "not_checked"; detail: string };
  ai_generation: { status: "not_checked"; detail: string };
}

const EARLIER_DETAIL = "Not checked in this version: finding earlier versions of the text or copies (plagiarism) needs a web search.";

const AI_DETAIL = "Not checked in this version: no validated detector for AI-generated or AI-altered content is used.";

const norm = (s: string) =>
  s
    .normalize("NFKC")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, "-")
    .replace(/\s+/g, " ")
    // Inline tags (a link, bold) become spaces in pageText: "plataforma</a>." must still match "plataforma." (13/12/2026).
    .replace(/ ([.,;:!?)])/g, "$1")
    .replace(/([(]) /g, "$1")
    .trim()
    .toLowerCase();

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", "#39": "'" };

/** Visible text of an HTML page (scripts, styles and tags removed). */
export function pageText(html: string): string {
  return html
    .replace(/<(script|style|noscript|template)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&(#?\w+);/g, (m, e: string) =>
      ENTITIES[e.toLowerCase()] ?? (/^#\d+$/.test(e) ? String.fromCodePoint(Number(e.slice(1))) : m),
    );
}

/** Sentences of at least 4 words; shorter pieces are too common to compare. */
const sentences = (t: string) =>
  t
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.split(/\s+/).length >= 4);

/** Numbers as written ("12%", "$90M", "0,45", "1.2B"), without currency signs. */
export const numbersIn = (t: string) => [...new Set(t.match(/\d+(?:[.,]\d+)*\s?(?:%|[kKmMbB]\b|bi\b|mi\b)?/g) ?? [])].map((n) => n.trim());

export function compareWithPage(text: string, html: string): IntegrityResult["alteration"] {
  const page = norm(pageText(html));
  const list = sentences(text);
  const nums = numbersIn(text);
  if (list.length === 0 && nums.length === 0) {
    return { status: "not_checked", detail: "The text is too short to compare with the page.", sentences_not_found: [], numbers_not_found: [] };
  }
  const missing = list.filter((s) => !page.includes(norm(s)));
  const missingNums = nums.filter((n) => !page.includes(norm(n)));
  if (missing.length === 0 && missingNums.length === 0) {
    return {
      status: "matches_source",
      detail: `All ${list.length} sentences and ${nums.length} numbers of the text were found on the linked page.`,
      sentences_not_found: [],
      numbers_not_found: [],
    };
  }
  return {
    status: "differs_from_source",
    detail: `${missing.length} of ${list.length} sentences and ${missingNums.length} of ${nums.length} numbers were not found on the linked page. The page may have changed, or the text may have been edited.`,
    sentences_not_found: missing,
    numbers_not_found: missingNums,
  };
}

export function checkIntegrity(text: string, page: PageResult): IntegrityResult {
  const alteration = page.ok
    ? compareWithPage(text, page.html)
    : { status: "not_checked" as const, detail: page.detail, sentences_not_found: [], numbers_not_found: [] };
  return {
    alteration,
    earlier_sources: { status: "not_checked", detail: EARLIER_DETAIL },
    ai_generation: { status: "not_checked", detail: AI_DETAIL },
  };
}
