// Compliance block (14/12/2026, Bianca; Helena to validate): the "author layer" of step 2
// (sources and authors, base model) read together, so the report shows it next to the
// journalistic and market blocks. Rules only, no language model. Base: Thurén's "tendency"
// criterion and Silverman's "motivation of the source" (DAMMA journalistic rules v2.2, 2.4b and
// CF3), Finfluencers (Kakhbod et al.) and the CONAR influencer guide for AU5, and the
// pump-and-dump literature (Kamps and Kleinberg, 2018) for promotional language. It describes
// what the text says, as context: never a verdict, never a legal opinion, never about a person.

import type { ProvenanceResult } from "../provenance";
import { promoPhrases, type PromoPhrase } from "../post/parse";

export type ComplianceRuleResult =
  | "matches" | "differs" | "not_checked" // AU1
  | "declared" | "not_declared" | "not_applicable" // AU5
  | "found" | "none_found"; // AU4, interested sources, promotional language

export interface ComplianceRule {
  rule: "AU1" | "AU4" | "AU5" | "interested_sources" | "promotional_language";
  name: string;
  result: ComplianceRuleResult;
  detail: string;
  quotes: string[];
}

export interface ComplianceBlock {
  rules: ComplianceRule[];
  interested_sources: { speaker: string; role: string | null; quote: string }[];
  promotional: PromoPhrase[];
  recommendations: string[];
  /** Points of attention found: interested sources, promotional sentences, recommendations. */
  signals: number;
  basis: string;
  note: string;
}

const w = (...xs: string[]) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${xs.join("|")})(?![\\p{L}\\p{N}])`, "iu");
/** Buy or sell recommendations, English and Portuguese, fixed list (AU4, first part). */
const RECOMMENDATION = w(
  "recomend\\p{L}* (?:a )?(?:compra|venda)", "recomendo (?:comprar|vender|investir)", "(?:compre|venda|invista|aporte) (?:j[aá]|agora|hoje)",
  "hora de (?:comprar|vender|investir)", "vale a pena (?:comprar|investir)", "eu (?:compraria|venderia)", "carteira recomendada", "pre[cç]o-alvo",
  "buy now", "sell now", "you should (?:buy|sell)", "i recommend (?:buying|selling)", "strong (?:buy|sell)", "time to (?:buy|sell)", "(?:buy|sell) (?:rating|recommendation)",
);

const sentences = (text: string) => text.split(/(?<=[.!?\n])\s+/).map((s) => s.trim()).filter(Boolean);

export function recommendationsIn(text: string): string[] {
  return [...new Set(sentences(text).filter((s) => RECOMMENDATION.test(s)))];
}

const BASIS =
  "Author layer of step 2 (sources and authors): Thurén's tendency criterion and Silverman's motivation of the source (DAMMA journalistic rules v2.2), Finfluencers (Kakhbod et al., 2023) and the CONAR influencer guide (May 2026 edition, via Klalaw) for conflict of interest, Kamps and Kleinberg (2018) for promotional language. Recorded as context; never a verdict.";

export function complianceBlock(provenance: ProvenanceResult, text: string): ComplianceBlock {
  const { byline, conflict_of_interest: coi, statements } = provenance.authorship;
  const interested = (statements?.attributed ?? []).filter((a) => a.interested_source).map((a) => ({ speaker: a.speaker, role: a.role, quote: a.quote }));
  const promotional = promoPhrases(text);
  const recommendations = recommendationsIn(text);
  const rules: ComplianceRule[] = [
    {
      rule: "AU1",
      name: "Byline matches the page metadata",
      result: byline.status,
      detail: byline.detail,
      quotes: [],
    },
    {
      rule: "AU5",
      name: "Conflict of interest declared",
      result: coi.status,
      detail:
        coi.status === "declared"
          ? `The text declares: ${coi.disclosures.map((d) => d.kind.replaceAll("_", " ")).join(", ")}.`
          : coi.status === "not_declared"
            ? "The text does not say whether the author holds the asset, was paid, or is promoting its own services."
            : "Not applicable.",
      quotes: coi.disclosures.map((d) => d.quote),
    },
    {
      rule: "interested_sources",
      name: "Interested sources quoted",
      result: interested.length ? "found" : "none_found",
      detail: interested.length
        ? `${interested.length} quote(s) from a partner, founder, executive or spokesperson of a company the text is about, or the company itself. Context, not a judgment of the person.`
        : "No quote from a person or organization with an interest in the subject was found.",
      quotes: interested.map((i) => i.quote),
    },
    {
      rule: "promotional_language",
      name: "Promotional, urgency or guarantee language",
      result: promotional.length ? "found" : "none_found",
      detail: promotional.length
        ? `${promotional.length} sentence(s) with words from a fixed list: ${[...new Set(promotional.flatMap((p) => p.words))].map((x) => `"${x}"`).join(", ")}. Not rated.`
        : "No word from the fixed list of promotional, urgency or guarantee words.",
      quotes: promotional.map((p) => p.quote),
    },
    {
      rule: "AU4",
      name: "Buy or sell recommendation",
      result: recommendations.length ? "found" : "none_found",
      detail: recommendations.length
        ? `${recommendations.length} sentence(s) recommend buying or selling. Whether the author is registered as a securities analyst or consultant (CVM, APIMEC CNPI) is not checked in this version.`
        : "No buy or sell recommendation from the fixed phrase list.",
      quotes: recommendations,
    },
  ];
  return {
    rules,
    interested_sources: interested,
    promotional,
    recommendations,
    signals: interested.length + promotional.length + recommendations.length,
    basis: BASIS,
    note: "Describes what the text says. It is not a legal opinion and never a judgment of a person.",
  };
}
