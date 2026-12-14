// Compliance block (14/12/2026, Bianca; Helena to validate): the "author layer" of step 2
// (sources and authors, base model) read together, so the report shows it next to the
// journalistic and market blocks. Rules only, no language model. Base: Thurén's "tendency"
// criterion and Silverman's "motivation of the source" (DAMMA journalistic rules v2.2, 2.4b and
// CF3), Finfluencers (Kakhbod et al.) and the CONAR influencer guide for AU5, and the
// pump-and-dump literature (Kamps and Kleinberg, 2018) for promotional language. It describes
// what the text says, as context: never a verdict, never a legal opinion, never about a person.

import type { ProvenanceResult } from "../provenance";
import { promoPhrases, type PromoPhrase } from "../post/parse";
import { tr, type ReportLang } from "../lang";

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



const KIND_PT: Record<string, string> = {
  position: "posição no ativo",
  sponsorship: "patrocínio",
  paid_partnership: "parceria paga",
  not_financial_advice: "aviso de que não é recomendação",
  self_promotion: "autopromoção",
};

export function complianceBlock(provenance: ProvenanceResult, text: string, lang: ReportLang = "en"): ComplianceBlock {
  const t = (en: string, pt: string) => tr(lang, en, pt);
  const { byline, conflict_of_interest: coi, statements } = provenance.authorship;
  const interested = (statements?.attributed ?? []).filter((a) => a.interested_source).map((a) => ({ speaker: a.speaker, role: a.role, quote: a.quote }));
  const promotional = promoPhrases(text);
  const recommendations = recommendationsIn(text);
  const kinds = coi.disclosures.map((d) => (lang === "pt" ? (KIND_PT[d.kind] ?? d.kind) : d.kind.replaceAll("_", " "))).join(", ");
  const words = [...new Set(promotional.flatMap((p) => p.words))].map((x) => `"${x}"`).join(", ");
  const rules: ComplianceRule[] = [
    {
      rule: "AU1",
      name: t("Byline matches the page metadata", "Assinatura bate com os metadados da página"),
      result: byline.status,
      detail: byline.detail,
      quotes: [],
    },
    {
      rule: "AU5",
      name: t("Conflict of interest declared", "Conflito de interesse declarado"),
      result: coi.status,
      detail:
        coi.status === "declared"
          ? t(`The text declares: ${kinds}.`, `O texto declara: ${kinds}.`)
          : coi.status === "not_declared"
            ? t("The text does not say whether the author holds the asset, was paid, or is promoting its own services.", "O texto não diz se o autor tem o ativo, se foi pago ou se está promovendo os próprios serviços.")
            : t("Not applicable.", "Não se aplica."),
      quotes: coi.disclosures.map((d) => d.quote),
    },
    {
      rule: "interested_sources",
      name: t("Interested sources quoted", "Fontes interessadas citadas"),
      result: interested.length ? "found" : "none_found",
      detail: interested.length
        ? t(
            `${interested.length} quote(s) from a partner, founder, executive or spokesperson of a company the text is about, or the company itself. Context, not a judgment of the person.`,
            `${interested.length} fala(s) de sócio, fundador, executivo ou porta-voz de empresa de que o texto trata, ou da própria empresa. Contexto, não juízo sobre a pessoa.`,
          )
        : t("No quote from a person or organization with an interest in the subject was found.", "Nenhuma fala de pessoa ou organização com interesse no assunto foi encontrada."),
      quotes: interested.map((i) => i.quote),
    },
    {
      rule: "promotional_language",
      name: t("Promotional, urgency or guarantee language", "Linguagem promocional, de urgência ou de garantia"),
      result: promotional.length ? "found" : "none_found",
      detail: promotional.length
        ? t(`${promotional.length} sentence(s) with words from a fixed list: ${words}. Not rated.`, `${promotional.length} frase(s) com palavras de uma lista fixa: ${words}. Sem nota.`)
        : t("No word from the fixed list of promotional, urgency or guarantee words.", "Nenhuma palavra da lista fixa de linguagem promocional, de urgência ou de garantia."),
      quotes: promotional.map((p) => p.quote),
    },
    {
      rule: "AU4",
      name: t("Buy or sell recommendation", "Recomendação de compra ou venda"),
      result: recommendations.length ? "found" : "none_found",
      detail: recommendations.length
        ? t(
            `${recommendations.length} sentence(s) recommend buying or selling. Whether the author is registered as a securities analyst or consultant (CVM, APIMEC CNPI) is not checked in this version.`,
            `${recommendations.length} frase(s) recomendam comprar ou vender. Se o autor tem registro de analista ou consultor de valores mobiliários (CVM, APIMEC CNPI) não é conferido nesta versão.`,
          )
        : t("No buy or sell recommendation from the fixed phrase list.", "Nenhuma recomendação de compra ou venda da lista fixa de frases."),
      quotes: recommendations,
    },
  ];
  return {
    rules,
    interested_sources: interested,
    promotional,
    recommendations,
    signals: interested.length + promotional.length + recommendations.length,
    note: t("Describes what the text says. It is not a legal opinion and never a judgment of a person.", "Descreve o que o texto diz. Não é parecer jurídico e nunca é juízo sobre pessoa."),
  };
}
