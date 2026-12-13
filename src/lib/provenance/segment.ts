// Step 1a of the DAMMA method: separate the article from the rest of the page.
// A text copied from a news site also brings the byline, the date, section labels, ad markers
// ("PUBLICIDADE") and headlines of other articles ("LEIA TAMBÉM"). Read as article sentences,
// they were flagged as out of context, counted as warnings and listed as quotes (failures F01,
// F02, F03 of the failure log, 13/12/2026). Here each line gets a role, with fixed rules only
// (no language model), so the result can be audited:
//   - metadata: byline ("Por Nome") and dateline ("12 jun 2025, 15:41"), kept for steps 2 and 3;
//   - page element: ad markers, "read also" blocks and the headlines under them, short
//     all-caps section labels; listed in the report as ignored, never as a warning;
//   - body: everything else. Steps 2 to 5 read only the body.
// When in doubt a line stays in the body: hiding an article sentence is worse than keeping a label.

export type PageElementKind = "ad_marker" | "related_link" | "section_label" | "site_notice";
export interface PageElement {
  quote: string;
  kind: PageElementKind;
}
export interface Segmentation {
  /** The article without page elements and metadata lines; line breaks are kept (tables need them). */
  body_text: string;
  page_elements: PageElement[];
  byline: { name: string; quote: string } | null;
  datelines: string[];
}

const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();

// Whole-line labels (accents and case ignored).
const AD_MARKERS = /^(publicidade|continua (depois|apos) (da|a) publicidade|advertisement|anuncio|sponsored content|conteudo patrocinado|patrocinado)$/;
const RELATED_MARKERS = /^(leia tambem|leia mais|veja tambem|veja mais|saiba mais|mais lidas|mais lidos|read more|read also|related( articles| stories)?|recommended|recomendad[oa]s( para voce)?|ultimas noticias)$/;
const SITE_NOTICES = /^(temos um novo app!?|baixe (aqui|o app)|compartilhe|compartilhar|share|assine( ja)?|newsletter|siga-nos.*|follow us.*|comentarios|comments)$/;
// "Leia também: headline" on one line.
const RELATED_INLINE = /^(leia tambem|leia mais|veja tambem|saiba mais|read more|read also)\s*[:\-–]\s*\S/;

const NAME_WORD = "\\p{Lu}[\\p{L}'’.-]*";
const CONNECTOR = "(?:d[aeo]s?|de|e|and|van|von|del|della)";
const BYLINE = new RegExp(`^(?:[Pp]or|POR|[Bb]y|BY)\\s+(${NAME_WORD}(?:\\s+(?:${CONNECTOR}\\s+)?${NAME_WORD}){0,5})(?:\\s*[,|–-].{0,40})?$`, "u");

const MONTH = "(?:jan|fev|feb|mar|abr|apr|mai|may|jun|jul|ago|aug|set|sep|out|oct|nov|dez|dec)[a-zç]*\\.?";
const DATE_PART = new RegExp(`\\b\\d{1,2}[/.-]\\d{1,2}(?:[/.-]\\d{2,4})?\\b|\\b\\d{1,2}\\s+(?:de\\s+)?${MONTH}\\s+(?:de\\s+)?\\d{4}\\b|\\b${MONTH}\\s+\\d{1,2},?\\s+\\d{4}\\b`, "i");
const DATE_WORDS = /^(?:atualizad[oa]|publicad[oa]|updated|published|em|on|at|as|às|h|min|de|of|hoje|today|ha|há|horas?|minutos?)$/i;
const MONTH_WORD = new RegExp(`^${MONTH}$`, "i");

/** A line that is only a date and time, with at most two other words ("Atualizado em 12/12/2026 às 10h"). */
export function isDateline(line: string): boolean {
  if (line.length > 70 || !DATE_PART.test(line)) return false;
  const words = line.replace(/\d+/g, " ").split(/[^\p{L}]+/u).filter((w) => w.length > 1 && !DATE_WORDS.test(w) && !MONTH_WORD.test(w));
  return words.length <= 2 && !/[.!?]$/.test(line.replace(/\d+\.?$/, ""));
}

/** Short all-caps line with no sentence punctuation and no digits ("FINANÇAS PESSOAIS", "POLÍTICA"). */
export function isSectionLabel(line: string): boolean {
  if (line.length > 40 || /\d/.test(line) || /[.!?:;,]$/.test(line)) return false;
  const letters = line.replace(/[^\p{L}]/gu, "");
  if (letters.length < 3 || line.split(/\s+/).length > 5) return false;
  return letters === letters.toUpperCase() && letters !== letters.toLowerCase();
}

const endsSentence = (line: string) => /[.!…"”»)]$/.test(line);

export function segmentText(text: string): Segmentation {
  const lines = text.split(/\r?\n/);
  const keep: string[] = [];
  const page_elements: PageElement[] = [];
  const datelines: string[] = [];
  let byline: Segmentation["byline"] = null;
  // "Read also" block: either a plain list of headlines, or pairs of a section label (kicker) and a headline.
  let inRelated = false;
  let relatedItems = 0;
  let relatedHasKicker = false;
  let prevWasKicker = false;

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) {
      keep.push(raw);
      continue;
    }
    const f = fold(line);
    if (AD_MARKERS.test(f)) {
      page_elements.push({ quote: line, kind: "ad_marker" });
      continue;
    }
    if (RELATED_MARKERS.test(f)) {
      page_elements.push({ quote: line, kind: "related_link" });
      inRelated = true;
      relatedItems = 0;
      relatedHasKicker = false;
      prevWasKicker = false;
      continue;
    }
    if (RELATED_INLINE.test(f)) {
      page_elements.push({ quote: line, kind: "related_link" });
      continue;
    }
    if (SITE_NOTICES.test(f)) {
      page_elements.push({ quote: line, kind: "site_notice" });
      continue;
    }
    if (isSectionLabel(line)) {
      page_elements.push({ quote: line, kind: "section_label" });
      if (inRelated) relatedHasKicker = prevWasKicker = true;
      continue;
    }
    if (inRelated) {
      // Headlines under "LEIA TAMBÉM" have no final period; the first full sentence ends the block.
      // In a block with kickers, a headline must follow a kicker: a line without one is the
      // article's next subheading (Money Times case, 13/12/2026).
      const fits = !endsSentence(line) && (relatedItems === 0 || prevWasKicker || !relatedHasKicker);
      prevWasKicker = false;
      if (fits) {
        page_elements.push({ quote: line, kind: "related_link" });
        relatedItems++;
        continue;
      }
      inRelated = false;
    }
    const by = BYLINE.exec(line);
    if (by && !byline) {
      byline = { name: by[1].trim(), quote: line };
      continue;
    }
    if (isDateline(line)) {
      datelines.push(line);
      continue;
    }
    keep.push(raw);
  }
  const body_text = keep.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  return { body_text, page_elements, byline, datelines };
}

/** Remove sentences (for example the ones flagged as out of context) from a text, keeping its lines. */
export function withoutQuotes(text: string, quotes: string[]): string {
  let out = text;
  for (const q of quotes) if (q.trim()) out = out.split(q).join("");
  return out.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}
