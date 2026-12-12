// AU5: does the text declare a conflict of interest? Deterministic phrase
// list (no language model), so the result can be audited. Describes what the
// text says, never the person.

export type DisclosureKind = "position" | "sponsorship" | "paid_partnership" | "not_financial_advice" | "self_promotion";
export type ConflictStatus = "declared" | "not_declared" | "not_applicable";
export interface ConflictResult {
  status: ConflictStatus;
  criterion: string;
  disclosures: { kind: DisclosureKind; quote: string }[];
}

const w = (...xs: string[]) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${xs.join("|")})(?![\\p{L}\\p{N}])`, "iu");
const PHRASES: Record<DisclosureKind, RegExp> = {
  position: w(
    "i hold", "i own", "i am holding", "i'm holding", "i bought", "i'm long", "i am long", "my bag", "my bags",
    "tenho posi[cç][aã]o", "estou posicionad[oa]", "comprei",
  ),
  sponsorship: w("sponsored", "patrocinado", "patroc[ií]nio"),
  paid_partnership: w("#ad", "#publi", "#publicidade", "paid partnership", "paid promotion", "parceria paga", "publipost", "conte[uú]do pago"),
  // The author or publisher offers its own services in the text (any sector; approved 12/12/2026).
  self_promotion: w(
    "fale com um especialista", "entre em contato conosco", "entre em contato atrav[eé]s", "conte com (?:esse|este|nosso|nossa) (?:suporte|apoio|equipe|time)",
    "nossa equipe", "nosso time de especialistas", "solicite (?:uma|um) (?:proposta|or[cç]amento)", "agende (?:uma|sua) (?:consulta|reuni[aã]o)",
    "contact us", "our team", "book a call", "hire us", "get in touch with us",
  ),
  not_financial_advice: w(
    "nfa", "not financial advice", "not investment advice", "dyor", "do your own research",
    "n[aã]o [eé] recomenda[cç][aã]o", "n[aã]o [eé] conselho financeiro", "n[aã]o [eé] indica[cç][aã]o de investimento",
  ),
};

const sentenceAt = (text: string, index: number) => {
  const start = Math.max(text.lastIndexOf(".", index), text.lastIndexOf("\n", index), text.lastIndexOf("!", index), text.lastIndexOf("?", index)) + 1;
  const ends = [".", "\n", "!", "?"].map((c) => text.indexOf(c, index)).filter((i) => i >= 0);
  return text.slice(start, ends.length ? Math.min(...ends) + 1 : text.length).trim();
};

/** `aboutTokens`: does the text talk about tokens at all? If not, AU5 is not applicable. */
/**
 * `outOfContext`: sentences flagged as possibly from another context (for example a
 * site's ad inside an article). They are not the author's statements, so they are skipped.
 */
export function checkConflictOfInterest(text: string, aboutTokens: boolean, outOfContext: string[] = []): ConflictResult {
  const disclosures: ConflictResult["disclosures"] = [];
  let skipped = 0;
  for (const [kind, re] of Object.entries(PHRASES) as [DisclosureKind, RegExp][]) {
    const g = new RegExp(re.source, re.flags.includes("g") ? re.flags : re.flags + "g");
    for (const m of text.matchAll(g)) {
      const quote = sentenceAt(text, m.index ?? 0);
      if (outOfContext.some((o) => o.includes(quote) || quote.includes(o))) {
        skipped++;
        continue;
      }
      if (!disclosures.some((d) => d.kind === kind)) disclosures.push({ kind, quote });
    }
  }
  const criterion =
    "Looked for statements of holding the token, sponsorship, paid partnership, \"not financial advice\", or the author or publisher offering its own services (any sector), in English and Portuguese, using a fixed phrase list." +
    (skipped ? ` ${skipped} match(es) in sentences flagged as possibly out of context (for example ads) were not counted.` : "");
  if (disclosures.length) return { status: "declared", criterion, disclosures };
  return { status: aboutTokens ? "not_declared" : "not_applicable", criterion, disclosures };
}
