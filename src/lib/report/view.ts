// What the public report pages show, in the language of the report (14/12/2026, Bianca).
// Page 1 (/report/{id}) is the result for the final reader; page 2 (/report/{id}/outside) is
// what stays outside the blocks. Presentation only: everything comes from the stored report
// JSON. The method is never shown (rule of the project): no rule codes, model names,
// tolerances or criteria here, only results and the public data source of each one.

import type { StoredReport } from "./build";
import { tr, type ReportLang } from "../lang";
import { isInvestmentQuote } from "../official/investment";

export type Report = StoredReport["report"];

/** Reports made before 14/12/2026 have no language: they were written in English. */
export const langOf = (r: Report): ReportLang => ((r as { language?: ReportLang }).language === "pt" ? "pt" : "en");

export type Tone = "ok" | "warn" | "neutral";

/** Plain label for a market number result (crypto and Brazilian market). */
export function verdictLabel(v: string, lang: ReportLang): { label: string; tone: Tone } {
  const t = (en: string, pt: string) => tr(lang, en, pt);
  switch (v) {
    case "consistent":
    case "confirmed": return { label: t("✓ Matches the data", "✓ Bate com os dados"), tone: "ok" };
    case "overstated": return { label: t("↑ Higher than the data", "↑ Acima dos dados"), tone: "warn" };
    case "inaccurate": return { label: t("✗ Does not match", "✗ Não bate"), tone: "warn" };
    case "differs_from_coingecko": return { label: t("≠ Differs from CoinGecko", "≠ Difere da CoinGecko"), tone: "warn" };
    case "differs_from_cited_source": return { label: t("≠ Differs from the cited source", "≠ Difere da fonte citada"), tone: "warn" };
    case "imprecise": return { label: t("≈ Imprecise", "≈ Impreciso"), tone: "warn" };
    case "misleading": return { label: t("⚠ Misleading", "⚠ Enganoso"), tone: "warn" };
    case "not_checked": return { label: t("· Not checked (data limit)", "· Não checado (limite de dados)"), tone: "neutral" };
    default: return { label: t("? Could not decide", "? Sem conclusão"), tone: "neutral" };
  }
}

/** Result of a factual statement against an official record. */
/** Calculator badge (15/12/2026): the text's own arithmetic, never a verdict on the facts. */
export function calcLabel(consistent: boolean, lang: ReportLang): { label: string; tone: Tone } {
  return consistent
    ? { label: tr(lang, "✓ The math adds up", "✓ A conta fecha"), tone: "ok" }
    : { label: tr(lang, "✗ The math does not add up", "✗ A conta não fecha"), tone: "warn" };
}

export function factLabel(v: string | undefined, lang: ReportLang): { label: string; tone: Tone } {
  const t = (en: string, pt: string) => tr(lang, en, pt);
  switch (v) {
    case "supported": return { label: t("✓ Supported by an official record", "✓ Confirmado por registro oficial"), tone: "ok" };
    case "refuted": return { label: t("✗ Refuted by an official record", "✗ Desmentido por registro oficial"), tone: "warn" };
    case "conflicting_evidence_or_cherry_picking": return { label: t("≠ Conflicting evidence", "≠ Evidências em conflito"), tone: "warn" };
    case "insufficient_evidence": return { label: t("? No official record found", "? Sem registro oficial"), tone: "neutral" };
    default: return { label: t("Listed with its source", "Listado com a fonte"), tone: "neutral" };
  }
}

/** Compliance results are context, never a verdict: only "attention" or "nothing found". */
export function complianceTone(result: string): Tone {
  if (result === "differs" || result === "found") return "warn";
  if (result === "matches" || result === "declared" || result === "none_found") return "ok";
  return "neutral";
}

export function complianceResult(result: string, lang: ReportLang): string {
  const t = (en: string, pt: string) => tr(lang, en, pt);
  const map: Record<string, string> = {
    matches: t("matches", "bate"),
    differs: t("differs", "não bate"),
    not_checked: t("not checked", "não checado"),
    declared: t("declared", "declarado"),
    // Means the text does not say, not that there is no conflict: neutral, never "no conflict" (15/12/2026).
    not_declared: t("nothing declared", "nada declarado"),
    not_applicable: t("not applicable", "não se aplica"),
    found: t("found", "encontrado"),
    none_found: t("none found", "nada encontrado"),
  };
  return map[result] ?? result.replaceAll("_", " ");
}

const imprecise = (r: Report) => (r.summary as { imprecise_or_misleading?: number }).imprecise_or_misleading ?? 0;

export function headline(r: Report): { tag: string; text: string; tone: Tone } {
  const lang = langOf(r);
  const t = (en: string, pt: string) => tr(lang, en, pt);
  const s = r.summary;
  const n = s.claims_checked;
  if (n === 0) return { tag: t("No market numbers to check", "Sem números de mercado para checar"), text: t("This content has no market numbers to compare with market data. The other blocks are below.", "Este conteúdo não tem números de mercado para comparar com dados. Os outros blocos estão abaixo."), tone: "neutral" };
  const text = t(`${s.confirmed} of ${n} market number${n === 1 ? "" : "s"} match the market data`, `${s.confirmed} de ${n} número${n === 1 ? "" : "s"} de mercado batem com os dados`);
  if (s.confirmed === n) return { tag: t("Numbers match", "Os números batem"), text, tone: "ok" };
  if (s.overstated + s.inaccurate + imprecise(r) === 0) return { tag: t("Mostly matches", "Bate na maior parte"), text, tone: "ok" };
  return { tag: t("Some numbers do not match", "Alguns números não batem"), text, tone: "warn" };
}

/** Points of attention, in the order a reader needs them (time warnings first, P3 13/12/2026). */
export function keepInMind(r: Report): string[] {
  const lang = langOf(r);
  const t = (en: string, pt: string) => tr(lang, en, pt);
  const s = r.summary;
  const s2 = r.steps.step2_alterations;
  const s3 = r.steps.step3_sources_and_authors;
  const out: string[] = [];
  for (const w of r.warnings ?? []) {
    if (w.code === "cited_rule_no_longer_in_force") out.push(t(`${w.ref} is no longer in force. ${w.detail} Checked on ${w.checked_at}.`, `${w.ref} não está mais em vigor. ${w.detail} Conferido em ${w.checked_at}.`));
    else out.push(w.detail);
  }
  if ((r.input as { published_at_source?: string }).published_at_source === "check_time")
    out.push(t("The content gives no publication time: its numbers are compared with data at the time of the check.", "O conteúdo não traz data de publicação: os números foram comparados com os dados da hora da checagem."));
  const bad = s.overstated + s.inaccurate;
  if (bad) out.push(t(`${bad} number${bad === 1 ? " does" : "s do"} not match market data at the time of publication.`, `${bad} número${bad === 1 ? " não bate" : "s não batem"} com os dados de mercado na hora da publicação.`));
  const cited = s.differs_from_cited_source ?? 0;
  if (cited) out.push(t(`${cited} number(s) differ from our data source, but the text names its own source. This is not called an error.`, `${cited} número(s) diferem da nossa fonte de dados, mas o texto cita a própria fonte. Isso não é tratado como erro.`));
  if (s.differs_from_coingecko) out.push(t(`${s.differs_from_coingecko} volume number(s) differ from CoinGecko. Sources often report volume differently, so this is not called an error.`, `${s.differs_from_coingecko} número(s) de volume diferem da CoinGecko. Fontes costumam medir volume de formas diferentes, então isso não é tratado como erro.`));
  if (s2.out_of_context.flags.length) out.push(t(`${s2.out_of_context.flags.length} sentence(s) may come from another context, such as an ad.`, `${s2.out_of_context.flags.length} frase(s) podem vir de outro contexto, como um anúncio.`));
  if (s2.unsupported_conclusions.length) out.push(t(`${s2.unsupported_conclusions.length} conclusion(s) are stated as fact without supporting data in the text.`, `${s2.unsupported_conclusions.length} conclusão(ões) aparecem como fato sem dados que as sustentem no texto.`));
  if (s3.author.status === "third_party" && r.input.author_handle) out.push(t(`Posted by ${r.input.author_handle}, which is not the official account of the token(s) mentioned.`, `Publicado por ${r.input.author_handle}, que não é a conta oficial do(s) token(s) citado(s).`));
  if (s3.conflict_of_interest.status === "not_declared") out.push(t("The text does not say whether the author holds, or was paid to promote, these assets.", "O texto não diz se o autor tem, ou foi pago para divulgar, esses ativos."));
  if (s3.conflict_of_interest.status === "declared") out.push(t("The text declares a possible conflict of interest (see Compliance).", "O texto declara um possível conflito de interesse (veja Compliance)."));
  const calc = r.steps.step4_journalistic_block?.calculations?.inconsistent ?? 0;
  if (calc) out.push(t(`${calc} calculation(s) in the text do not add up with the text's own numbers (see Journalistic).`, `${calc} conta(s) do texto não fecham com os próprios números do texto (veja Jornalístico).`));
  const im = imprecise(r);
  if (im) out.push(t(`${im} statement(s) use a real number in a way that is imprecise or misleading (see Finews).`, `${im} afirmação(ões) usam um número real de forma imprecisa ou enganosa (veja Finews).`));
  const own = r.steps.step4_post_checks?.interested_source;
  if (own) out.push(own);
  for (const x of r.steps.step4_post_checks?.risk_signals ?? []) out.push(`$${x.ticker}: ${x.detail}`);
  const interested = (s3.people_and_organizations_quoted?.attributed ?? []).filter((a) => a.interested_source).length;
  if (interested) out.push(t(`${interested} quote(s) come from people or organizations with an interest in the subject.`, `${interested} fala(s) vêm de pessoas ou organizações com interesse no assunto.`));
  return out;
}

/**
 * Investment statements with an amount that no block checked (15/12/2026, Bianca: "todos inferem
 * em investimentos"): shown in Finews as investment, marked as not checked, instead of page 2.
 * No official source for them is connected in this version.
 */
export function investmentItems(r: Report): string[] {
  const onPage1 = new Set((r.steps.step4_journalistic_block?.facts ?? []).filter((f) => f.verdict !== "insufficient_evidence" || f.calculation).map((f) => f.quote));
  const quotes = [
    ...(r.steps.step4_blocks?.coverage?.outside_blocks.items ?? []).map((i) => i.quote),
    ...(r.steps.step4_journalistic_block?.facts ?? []).filter((f) => f.verdict === "insufficient_evidence" && !f.calculation).map((f) => f.quote),
  ];
  const searched = ((r.steps as { step4_official_search?: { items: { quote: string }[] } }).step4_official_search?.items ?? []).map((o) => o.quote);
  return [...new Set([...searched, ...quotes])].filter((q) => !onPage1.has(q) && isInvestmentQuote(q));
}

/** What page 2 lists, without repeating a quote: statements outside every block (by topic),
 * factual statements with no official record, and statements that are not checkable. */
export function outsideItems(r: Report) {
  const seen = new Set<string>();
  // Investment statements are on page 1, in Finews (15/12/2026).
  const invest = new Set(investmentItems(r));
  const fresh = (q: string) => (seen.has(q) || invest.has(q) ? false : (seen.add(q), true));
  // A fact whose own arithmetic was checked (calculator, 15/12/2026) is shown on page 1, not here.
  const onPage1 = new Set((r.steps.step4_journalistic_block?.facts ?? []).filter((f) => f.verdict !== "insufficient_evidence" || f.calculation).map((f) => f.quote));
  const outsideBlocks = (r.steps.step4_blocks?.coverage?.outside_blocks.items ?? []).filter((i) => !onPage1.has(i.quote) && fresh(i.quote));
  const noRecord = (r.steps.step4_journalistic_block?.facts ?? []).filter((f) => f.verdict === "insufficient_evidence" && !f.calculation && fresh(f.quote));
  const notCheckable = r.steps.step4_news_block.not_checkable.filter((n) => fresh(n.quote));
  return { outsideBlocks, noRecord, notCheckable, count: seen.size };
}

export const outsideCount = (r: Report) => outsideItems(r).count;

const NOT_CHECKABLE: Record<string, [string, string]> = {
  opinion_or_prediction: ["Opinion or prediction", "Opinião ou previsão"],
  non_numeric_fact: ["Fact without a market number", "Fato sem número de mercado"],
  derivatives_market: ["Derivatives market", "Mercado de derivativos"],
  price_level_analysis: ["Chart level or target", "Nível de gráfico ou alvo"],
  fund_flows: ["Money in or out of funds", "Entrada ou saída de fundos"],
  order_flow: ["Buyers against sellers", "Compradores contra vendedores"],
};
export const notCheckableLabel = (reason: string, lang: ReportLang) => {
  const p = NOT_CHECKABLE[reason];
  return p ? tr(lang, p[0], p[1]) : reason.replaceAll("_", " ");
};

const TOPIC: Record<string, [string, string]> = {
  politics: ["Politics", "Política"],
  trade: ["Trade", "Comércio"],
  law_and_regulation: ["Law and regulation", "Leis e regulação"],
  technology: ["Technology", "Tecnologia"],
  macroeconomy: ["Macroeconomy", "Macroeconomia"],
  companies: ["Companies", "Empresas"],
  other: ["Other subjects", "Outros assuntos"],
};
export const topicLabel = (topic: string, lang: ReportLang) => {
  const p = TOPIC[topic];
  return p ? tr(lang, p[0], p[1]) : topic.replaceAll("_", " ");
};

export const when = (iso: string | null | undefined, lang: ReportLang) =>
  iso
    ? new Date(iso).toLocaleString(lang === "pt" ? "pt-BR" : "en-US", { timeZone: "UTC", dateStyle: "medium", timeStyle: "short" }) + " UTC"
    : tr(lang, "not given", "não informada");
