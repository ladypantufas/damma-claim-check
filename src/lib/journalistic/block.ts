// Step 4, journalistic block, lean version (approved by the team 12/12/2026), ported
// from the November 2026 methodology: CF1 lists up to 5 verifiable factual statements;
// for each, the report says which source the text itself gives (a person or organization
// quoted, or a link). CF2 to CF4 (published fact-checks, evidence, verdict) need a web
// search and are "not checked in this version". Never "false": only what was or was not checked.
// 14/12/2026 (Bianca; Helena to validate): CF3 and CF4 run in a minimal version, as the rules v2.2
// (section 10) ask for the hackathon. CF3 uses only official records of the act itself (weight 1):
// Banco Central SGS for the Selic target and the national minimum wage, already read by the
// Brazilian market block. CF4 gives the methodology's verdicts; every other fact is
// "insufficient_evidence". CF6 sums the verdicts (no single score for the text).

import type { AttributedStatement, FactStatement } from "../provenance/statements";
import type { CitedSource } from "../provenance/sources";
import { findAttribution } from "../text/attribution";
import { calculationIn, type Calculation } from "./calc";
import { isOfficialBrMetric, type BrCheckedClaim } from "../market-br/check";
import { tr, type ReportLang } from "../lang";

export interface JournalisticFact {
  id: string;
  quote: string;
  kind: FactStatement["kind"];
  source_in_text: string | null;
  /** @deprecated kept for reports made before 14/12/2026; read `verdict`. */
  check?: "not_checked";
  /** CF4 (methodology v0.3, section 6). */
  verdict: Cf4Verdict;
  /** CF3, minimal version: official records only. Empty when no evidence was searched for this fact. */
  evidence: Cf3Evidence[];
  detail: string;
  /**
   * The sentence has a market number (price, % change, index points) that no data block checked,
   * for example a price on a past weekday the News block cannot place (F19, CoinDesk 13/12/2026).
   * Shown so the reader does not take it as checked.
   */
  market_number_not_checked: boolean;
  /** Calculator (15/12/2026): the text's own "from X to Y, Z%" arithmetic. Says nothing about whether X or Y are true. */
  calculation?: Calculation | null;
}

const NUMBER = /(?:US\$|R\$|\$)\s?\d|\d[\d.,]*\s?%|\d[\d.,]*\s*(?:pontos|points)(?![\p{L}])/iu;
const MARKET_WORD = /(?<![\p{L}])(?:bitcoin|btc|ether|ethereum|solana|cripto\w*|crypto\w*|tokens?|ibovespa|[ií]ndice|index|a[cç][oõ]es|a[cç][aã]o|pap[eé]is|papel|bolsa|d[oó]lar|cota[cç][aã]o|cota[cç][oõ]es|etfs?|pre[cç]o-alvo|shares|stocks?|CD20)(?![\p{L}])/iu;
const TAX_WORD = /(?<![\p{L}])(?:al[ií]quota|impostos?|tributa\w*|tax(?:es)?|IR|IRPF|IRRF)(?![\p{L}])/iu;

/** A market number in a general fact: a price, % or points next to a market word, and not a tax rate. */
export const hasMarketNumber = (q: string) => NUMBER.test(q) && MARKET_WORD.test(q) && !TAX_WORD.test(q);

export type Cf4Verdict = "supported" | "refuted" | "insufficient_evidence" | "conflicting_evidence_or_cherry_picking";

export interface Cf3Evidence {
  source: string;
  record: string;
  value: number | null;
  /** 1 = official record of the act itself (methodology v0.3, section 6). */
  weight: 1;
  /** The record was in force before the statement was published. */
  position: "before";
  detail: string;
}

export interface JournalisticBlock {
  facts: JournalisticFact[];
  /** CF6: count per verdict. There is no single score for the text. */
  summary: Record<Cf4Verdict, number>;
  not_run: { rule: string; name: string; reason: string }[];
  /** CVM registration of the companies the content names (15/12/2026). Context, not a verdict. */
  cvm_companies?: import("../cvm/companies").CvmCompanyLine[];
  /** Calculator totals (15/12/2026). */
  calculations?: { checked: number; consistent: number; inconsistent: number };
}

const NOT_RUN = [
  { rule: "CF2", name: "Published fact-checks", reason: "Needs a search in fact-checking agencies (Google Fact Check Tools); not in this version." },
  { rule: "CF3 (full)", name: "Evidence from other sources", reason: "Only official records of the act itself (Banco Central SGS) are searched in this version; news outlets and other sources are not." },
];

const NOT_RUN_PT = [
  { rule: "CF2", name: "Checagens publicadas", reason: "Precisa de busca em agências de checagem (Google Fact Check Tools); fora desta versão." },
  { rule: "CF3 (full)", name: "Evidências de outras fontes", reason: "Nesta versão só se buscam registros oficiais do próprio ato (SGS do Banco Central); veículos e outras fontes, não." },
];


const brMetricName: Record<string, string> = { selic_target: "Selic target", minimum_wage: "national minimum wage", weekly_change_pct: "weekly change", index_points: "Ibovespa points", ipca_12m: "IPCA over 12 months", ipca_month: "monthly IPCA", usd_brl: "US dollar PTAX" };

/** CF3 + CF4 for one fact from the Brazilian market checks of the same sentence. Only SGS records count (weight 1). */
const brMetricNamePt: Record<string, string> = { selic_target: "meta Selic", minimum_wage: "salário mínimo nacional", weekly_change_pct: "variação semanal", index_points: "pontos do Ibovespa", ipca_12m: "IPCA em 12 meses", ipca_month: "IPCA do mês", usd_brl: "dólar PTAX" };

function verdictFrom(quote: string, br: BrCheckedClaim[], lang: ReportLang = "en"): { verdict: Cf4Verdict; evidence: Cf3Evidence[]; note: string | null } {
  const t = (en: string, pt: string) => tr(lang, en, pt);
  // One sentence can hold two official numbers (IPCA over 12 months and in the month, 14/12/2026):
  // every record is evidence, and the verdict follows the weakest one (a wrong number is never hidden).
  const ORDER = ["inaccurate", "differs_from_cited_source", "inconclusive", "not_checked", "confirmed"];
  const hits = br
    .filter((c) => isOfficialBrMetric(c.metric) && (quote.includes(c.quote) || c.quote.includes(quote)))
    .sort((a, b) => ORDER.indexOf(a.verdict) - ORDER.indexOf(b.verdict));
  const hit = hits[0];
  if (!hit) return { verdict: "insufficient_evidence", evidence: [], note: null };
  const evidence: Cf3Evidence[] = hits
    .filter((h) => h.source_value !== null)
    .map((h) => ({ source: h.data_source, record: (lang === "pt" ? brMetricNamePt : brMetricName)[h.metric], value: h.source_value as number, weight: 1, position: "before", detail: h.detail }));
  const v: Cf4Verdict =
    hit.verdict === "confirmed" ? "supported" : hit.verdict === "inaccurate" ? "refuted" : hit.verdict === "differs_from_cited_source" ? "conflicting_evidence_or_cherry_picking" : "insufficient_evidence";
  const note =
    v === "supported"
      ? t(`Supported by an official record: ${hit.detail}`, `Sustentada por registro oficial: ${hit.detail}`)
      : v === "refuted"
        ? t(`Refuted by an official record: ${hit.detail} The text says ${hit.claimed_value}.`, `Refutada por registro oficial: ${hit.detail} O texto diz ${hit.claimed_value}.`)
        : v === "conflicting_evidence_or_cherry_picking"
          ? t(`The text names its own source (${hit.cited_source}) and the official record differs: ${hit.detail}`, `O texto cita a própria fonte (${hit.cited_source}) e o registro oficial diverge: ${hit.detail}`)
          : t(`Official record not available: ${hit.detail}`, `Registro oficial indisponível: ${hit.detail}`);
  return { verdict: v, evidence, note };
}


export function journalisticBlock(facts: FactStatement[], attributed: AttributedStatement[], links: CitedSource[], br: BrCheckedClaim[] = [], lang: ReportLang = "en", text = ""): JournalisticBlock {
  const t = (en: string, pt: string) => tr(lang, en, pt);
  // Statements with an official record (Selic, minimum wage, IPCA) come first: CF1 ranks facts with a number
  // that can be checked in a source above the others. A sentence the statements call missed is added.
  const official = br.filter((c) => isOfficialBrMetric(c.metric));
  const covers = (q: string, c: BrCheckedClaim) => q.includes(c.quote) || c.quote.includes(q);
  // Then sentences with arithmetic the calculator can check (15/12/2026), including ones the statements call missed.
  const hasOfficial = (q: string) => official.some((c) => covers(q, c));
  const hasCalc = (q: string) => calculationIn(q) !== null;
  const sentences = text.split(/(?<=[.!?;])\s+|\n+/).map((s) => s.trim()).filter(Boolean);
  const missedCalc = sentences.filter((s) => hasCalc(s) && !hasOfficial(s) && !facts.some((f) => f.quote.includes(s) || s.includes(f.quote)));
  const ranked = [
    ...facts.filter((f) => hasOfficial(f.quote)),
    ...[...new Set(official.filter((c) => !facts.some((f) => covers(f.quote, c))).map((c) => c.quote))].map((quote) => ({ quote, kind: "number" }) as FactStatement),
    ...facts.filter((f) => !hasOfficial(f.quote) && hasCalc(f.quote)),
    ...missedCalc.map((quote) => ({ quote, kind: "number" }) as FactStatement),
    ...facts.filter((f) => !hasOfficial(f.quote) && !hasCalc(f.quote)),
  ];
  const list = ranked.slice(0, 5).map((f, i) => {
      const who = attributed.find((a) => a.quote === f.quote);
      const link = links.find((l) => f.quote.includes(l.ref));
      // Attribution words written in the sentence itself; we only point to them, we never name who.
      const inSentence = findAttribution(f.quote);
      const source_in_text = who
        ? `${who.speaker}${who.role ? ` (${who.role})` : ""}${who.interested_source ? t(", interested source", ", fonte interessada") : ""}`
        : link
          ? link.ref
          : inSentence
            ? t(`attributed in the sentence ("${inSentence}")`, `atribuída na própria frase ("${inSentence}")`)
            : null;
      const cf = verdictFrom(f.quote, br, lang);
      const calculation = calculationIn(f.quote, lang);
      const market = hasMarketNumber(f.quote) && cf.evidence.length === 0;
      const said = source_in_text ? t(`The text attributes this to ${source_in_text}.`, `O texto atribui isto a ${source_in_text}.`) : t("The text gives no source for this statement.", "O texto não dá fonte para esta afirmação.");
      const base = cf.note ? `${said} ${cf.note}` : `${said} ${t("No official record was found for it in this version: insufficient evidence.", "Nenhum registro oficial encontrado nesta versão: evidência insuficiente.")}`;
      return {
        id: `A${i + 1}`,
        quote: f.quote,
        kind: f.kind,
        source_in_text,
        verdict: cf.verdict,
        evidence: cf.evidence,
        detail: [base, market ? t("It has a market number that no data block checked in this version.", "Tem número de mercado que nenhum bloco de dados checou nesta versão.") : "", calculation?.detail ?? ""].filter(Boolean).join(" "),
        market_number_not_checked: market,
        ...(calculation ? { calculation } : {}),
      };
    });
  const summary: Record<Cf4Verdict, number> = { supported: 0, refuted: 0, insufficient_evidence: 0, conflicting_evidence_or_cherry_picking: 0 };
  for (const f of list) summary[f.verdict]++;
  const calcs = list.filter((f) => f.calculation);
  const calculations = calcs.length ? { checked: calcs.length, consistent: calcs.filter((f) => f.calculation!.consistent).length, inconsistent: calcs.filter((f) => !f.calculation!.consistent).length } : undefined;
  return { facts: list, summary, not_run: lang === "pt" ? NOT_RUN_PT : NOT_RUN, ...(calculations ? { calculations } : {}) };
}
