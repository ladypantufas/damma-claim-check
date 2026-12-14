// Step 4, combined blocks (approved by the team 12/12/2026). The three thematic blocks run
// together in one analysis and complement each other, instead of a router picking one:
// - journalistic: always (general factual statements and the source the text gives);
// - news: when the text has crypto market numbers or a Solana token (CoinGecko cross-check);
// - br_market: when the text has B3 stock, Ibovespa or Selic numbers (brapi.dev, Banco Central);
// - reputational: when there is an outlet (link domain) or an author handle (plain counter);
// - compliance (14/12/2026): always; the author layer of step 2 read together (AU1, AU4, AU5,
//   interested sources, promotional language). Not switched by REPORT_BLOCKS: step 2 is mandatory.
// Each block can be switched off per analysis (input.blocks) or by default (REPORT_BLOCKS env).
// No extra LLM call: market numbers come from the extraction, general facts from the
// statements call that step 3 already makes.

import type { TrackRecord } from "./track-record";
import { trackRecordText } from "./track-record";
import { tr, type ReportLang } from "../lang";

export const BLOCK_NAMES = ["news", "br_market", "journalistic", "reputational", "compliance"] as const;
/** Blocks REPORT_BLOCKS can switch; compliance is always on unless one analysis turns it off. */
const ENV_BLOCKS = ["news", "br_market", "journalistic", "reputational"] as const;
export type BlockName = (typeof BLOCK_NAMES)[number];
/** false = off; true or missing = on when the text gives what the block needs. */
export type BlockConfig = Partial<Record<BlockName, boolean>>;

export interface BlockPlan {
  run: boolean;
  reason: string;
}

/** Default from REPORT_BLOCKS, e.g. "news,journalistic" (missing names are off). Unset: all on. */
export function defaultBlocks(env = process.env.REPORT_BLOCKS): BlockConfig {
  if (!env) return {};
  const on = new Set(env.split(",").map((s) => s.trim().toLowerCase()));
  return Object.fromEntries(ENV_BLOCKS.map((b) => [b, on.has(b)]));
}

export function planBlocks(
  cfg: BlockConfig,
  facts: { marketClaims: number; tokens: number; outlet: string | null; author: string | null; brClaims?: number; defiClaims?: number },
  lang: ReportLang = "en",
): Record<BlockName, BlockPlan> {
  const t = (en: string, pt: string) => tr(lang, en, pt);
  const off = (b: BlockName) => cfg[b] === false;
  const switched = { run: false, reason: t("switched off for this analysis", "desligado nesta análise") };
  return {
    journalistic: off("journalistic") ? switched : { run: true, reason: t("always runs", "sempre roda") },
    news: off("news")
      ? switched
      : facts.marketClaims > 0 || facts.tokens > 0 || (facts.defiClaims ?? 0) > 0
        ? { run: true, reason: t("the text has crypto market numbers, DeFi protocol numbers or a Solana token", "o texto tem números de mercado cripto, de protocolo DeFi ou token Solana") }
        : { run: false, reason: t("no crypto market numbers, DeFi protocol numbers or Solana token in the text", "o texto não tem números de mercado cripto, de protocolo DeFi nem token Solana") },
    br_market: off("br_market")
      ? switched
      : (facts.brClaims ?? 0) > 0
        ? { run: true, reason: t("the text has B3 stock, Ibovespa, Selic, minimum wage, IPCA or US dollar numbers", "o texto tem números de ações da B3, Ibovespa, Selic, salário mínimo, IPCA ou dólar") }
        : { run: false, reason: t("no B3 stock, Ibovespa, Selic, minimum wage, IPCA or US dollar numbers in the text", "o texto não tem números de ações da B3, Ibovespa, Selic, salário mínimo, IPCA nem dólar") },
    reputational: off("reputational")
      ? switched
      : facts.outlet || facts.author
        ? { run: true, reason: t("the analysis has an outlet or an author handle", "a análise tem veículo ou perfil de autor") }
        : { run: false, reason: t("no link or author handle given", "sem link nem perfil de autor") },
    compliance: off("compliance") ? switched : { run: true, reason: t("always runs (sources and authors, step 2)", "sempre roda (fontes e autores, passo 2)") },
  };
}

/** Label of the blocks that ran, kept in the database (e.g. "news+journalistic"). */
export const blocksLabel = (plan: Record<BlockName, BlockPlan>) => BLOCK_NAMES.filter((b) => plan[b].run).join("+") || "none";

export interface ReputationalBlock {
  as_of: string;
  records: TrackRecord[];
  verdict: string;
  note: string;
}

export function reputationalBlock(records: TrackRecord[], asOf: string, lang: ReportLang = "en"): ReputationalBlock {
  return {
    as_of: asOf,
    records,
    verdict: records.map((r) => trackRecordText(r, lang)).join(" "),
    note: tr(lang, "Counts of earlier reports in this database at the time of this report. It is not a rating of any outlet or person.", "Contagem de laudos anteriores nesta base no momento deste laudo. Não é nota de nenhum veículo nem pessoa."),
  };
}

/** One line per block that ran, then how they fit together. Describes what was checked, never people. */
export function synthesis(
  plan: Record<BlockName, BlockPlan>,
  r: {
    news?: { checked: number; confirmed: number; not_confirmed: number };
    defi?: { checked: number; confirmed: number; not_confirmed: number };
    journalistic?: { facts: number; with_source: number; market_numbers_not_checked?: number; summary?: { supported: number; refuted: number; insufficient_evidence: number; conflicting_evidence_or_cherry_picking: number } };
    br_market?: { checked: number; confirmed: number; inaccurate: number; differs: number; not_checked?: number };
    reputational?: { earlier_reports: number };
    compliance?: { interested: number; promotional: number; recommendations: number; conflict: string };
    coverage?: { sentence: string } | null;
  },
  lang: ReportLang = "en",
): { lines: string[]; how_they_complement: string } {
  const t = (en: string, pt: string) => tr(lang, en, pt);
  const lines: string[] = [];
  if (r.coverage) lines.push(`${t("Coverage", "Cobertura")}: ${r.coverage.sentence}`);
  if (plan.news.run && r.news)
    lines.push(
      t(
        `News block: ${r.news.checked} market claim(s) cross-checked with CoinGecko, ${r.news.confirmed} confirmed, ${r.news.not_confirmed} not confirmed or inconclusive.`,
        `Bloco News: ${r.news.checked} afirmação(ões) de mercado conferida(s) com a CoinGecko, ${r.news.confirmed} confirmada(s), ${r.news.not_confirmed} não confirmada(s) ou inconclusiva(s).`,
      ),
    );
  if (plan.news.run && r.defi && r.defi.checked > 0)
    lines.push(
      t(
        `DeFi protocol numbers: ${r.defi.checked} compared with DefiLlama, ${r.defi.confirmed} match, ${r.defi.not_confirmed} do not match or are inconclusive.`,
        `Números de protocolos DeFi: ${r.defi.checked} comparado(s) com a DefiLlama, ${r.defi.confirmed} batem, ${r.defi.not_confirmed} não batem ou são inconclusivo(s).`,
      ),
    );
  if (plan.br_market?.run && r.br_market) {
    const b = r.br_market;
    lines.push(
      t(
        `Brazilian market block: ${b.checked} number(s) on B3 stocks, Ibovespa, Selic, minimum wage, IPCA or US dollar checked against brapi.dev and Banco Central data, ${b.confirmed} confirmed, ${b.inaccurate} inaccurate, ${b.differs} differ from the source the text cites, the rest inconclusive.${b.not_checked ? ` ${b.not_checked} more number(s) were not checked (limit of assets per report on the free data plan).` : ""}`,
        `Bloco de mercado brasileiro: ${b.checked} número(s) de ações da B3, Ibovespa, Selic, salário mínimo, IPCA ou dólar conferido(s) com dados da brapi.dev e do Banco Central, ${b.confirmed} confirmado(s), ${b.inaccurate} impreciso(s), ${b.differs} diferente(s) da fonte que o texto cita, o resto inconclusivo.${b.not_checked ? ` Mais ${b.not_checked} número(s) não foram checados (limite de ativos por laudo no plano gratuito).` : ""}`,
      ),
    );
  }
  if (plan.journalistic.run && r.journalistic) {
    const j = r.journalistic;
    const v = j.summary;
    const verdicts = v
      ? t(
          ` Verdicts: ${v.supported} supported, ${v.refuted} refuted, ${v.conflicting_evidence_or_cherry_picking} conflicting, ${v.insufficient_evidence} with insufficient evidence (only official records are searched in this version).`,
          ` Vereditos: ${v.supported} sustentada(s), ${v.refuted} refutada(s), ${v.conflicting_evidence_or_cherry_picking} com evidência conflitante, ${v.insufficient_evidence} com evidência insuficiente (nesta versão só registros oficiais são buscados).`,
        )
      : t(" None checked against other sources in this version.", " Nenhuma conferida em outras fontes nesta versão.");
    const mk = j.market_numbers_not_checked
      ? t(` ${j.market_numbers_not_checked} of them have a market number that no data block checked.`, ` ${j.market_numbers_not_checked} delas têm número de mercado que nenhum bloco de dados checou.`)
      : "";
    lines.push(t(`Journalistic block: ${j.facts} factual statement(s), ${j.with_source} with a source given in the text.`, `Bloco jornalístico: ${j.facts} afirmação(ões) factual(is), ${j.with_source} com fonte dada no texto.`) + verdicts + mk);
  }
  if (plan.reputational.run && r.reputational)
    lines.push(t(`Reputational block: ${r.reputational.earlier_reports} earlier report(s) from the same outlet or author in this database.`, `Bloco reputacional: ${r.reputational.earlier_reports} laudo(s) anterior(es) do mesmo veículo ou autor nesta base.`));
  if (plan.compliance?.run && r.compliance) {
    const c = r.compliance;
    const conflict =
      c.conflict === "declared" ? t("declared", "declarado") : c.conflict === "not_declared" ? t("not declared", "não declarado") : t("not applicable", "não se aplica");
    lines.push(
      t(
        `Compliance block: conflict of interest ${conflict}; ${c.interested} quote(s) from interested sources; ${c.promotional} sentence(s) with promotional, urgency or guarantee language; ${c.recommendations} buy or sell recommendation(s) (author registration not checked). Context, not a verdict.`,
        `Bloco de compliance: conflito de interesse ${conflict}; ${c.interested} fala(s) de fontes interessadas; ${c.promotional} frase(s) com linguagem promocional, de urgência ou de garantia; ${c.recommendations} recomendação(ões) de compra ou venda (registro do autor não conferido). Contexto, não veredito.`,
      ),
    );
  }
  const parts: string[] = [];
  if (plan.news.run) parts.push(t("market numbers are checked against data", "números de mercado são conferidos com dados"));
  if (plan.br_market?.run) parts.push(t("Brazilian market numbers are checked against brapi.dev and Banco Central data", "números do mercado brasileiro são conferidos com dados da brapi.dev e do Banco Central"));
  if (plan.journalistic.run) parts.push(t("the other facts show where the text says they come from", "os demais fatos mostram de onde o texto diz que vêm"));
  if (plan.reputational.run) parts.push(t("the history shows how earlier texts from the same outlet or author were checked", "o histórico mostra como textos anteriores do mesmo veículo ou autor foram checados"));
  if (plan.compliance?.run) parts.push(t("compliance shows who has an interest in what is said and how the text tries to persuade", "o compliance mostra quem tem interesse no que é dito e como o texto tenta convencer"));
  const how = parts.length
    ? t(`Read together: ${parts.join("; ")}. Each block has its own result; one does not change another.`, `Lidos juntos: ${parts.join("; ")}. Cada bloco tem seu próprio resultado; um não muda o outro.`)
    : t("No thematic block ran for this analysis.", "Nenhum bloco temático rodou nesta análise.");
  return { lines, how_they_complement: how };
}
