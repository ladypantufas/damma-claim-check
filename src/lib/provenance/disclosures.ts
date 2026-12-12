// AU5: does the text declare a conflict of interest? Deterministic phrase
// list (no language model), so the result can be audited. Describes what the
// text says, never the person.

export type DisclosureKind = "position" | "sponsorship" | "paid_partnership" | "not_financial_advice";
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
export function checkConflictOfInterest(text: string, aboutTokens: boolean): ConflictResult {
  const disclosures: ConflictResult["disclosures"] = [];
  for (const [kind, re] of Object.entries(PHRASES) as [DisclosureKind, RegExp][]) {
    const m = re.exec(text);
    if (m) disclosures.push({ kind, quote: sentenceAt(text, m.index) });
  }
  const criterion = "Looked for statements of holding the token, sponsorship, paid partnership or \"not financial advice\" in English and Portuguese, using a fixed phrase list.";
  if (disclosures.length) return { status: "declared", criterion, disclosures };
  return { status: aboutTokens ? "not_declared" : "not_applicable", criterion, disclosures };
}
