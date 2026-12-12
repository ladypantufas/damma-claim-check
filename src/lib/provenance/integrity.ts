// Step 1 of the DAMMA method, simple version: integrity.
// (a) Alteration: when an article link is given, is the pasted text the same
//     as the text on the page? Sentences not found on the page are listed.
// (b) AI generation: not checked in this version (no validated detector is
//     used), and the report says so. Never blocks the next steps.

import type { PageResult } from "./page";

export type AlterationStatus = "matches_source" | "differs_from_source" | "not_checked";
export interface IntegrityResult {
  alteration: { status: AlterationStatus; detail: string; sentences_not_found: string[] };
  ai_generation: { status: "not_checked"; detail: string };
}

const AI_DETAIL = "Not checked in this version: no validated detector for AI-generated or AI-altered content is used.";

const norm = (s: string) =>
  s
    .normalize("NFKC")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, "-")
    .replace(/\s+/g, " ")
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

export function compareWithPage(text: string, html: string): IntegrityResult["alteration"] {
  const page = norm(pageText(html));
  const list = sentences(text);
  if (list.length === 0) {
    return { status: "not_checked", detail: "The text is too short to compare with the page.", sentences_not_found: [] };
  }
  const missing = list.filter((s) => !page.includes(norm(s)));
  if (missing.length === 0) {
    return { status: "matches_source", detail: `All ${list.length} sentences of the text were found on the linked page.`, sentences_not_found: [] };
  }
  return {
    status: "differs_from_source",
    detail: `${missing.length} of ${list.length} sentences were not found on the linked page. The page may have changed, or the text may have been edited.`,
    sentences_not_found: missing,
  };
}

export function checkIntegrity(text: string, page: PageResult): IntegrityResult {
  const alteration = page.ok
    ? compareWithPage(text, page.html)
    : { status: "not_checked" as const, detail: page.detail, sentences_not_found: [] };
  return { alteration, ai_generation: { status: "not_checked", detail: AI_DETAIL } };
}
