// Step 6 of the DAMMA method: the report. It records steps 1 to 5 in order,
// what could not be checked and why, which model and data were used and when.
// The hash is computed over the canonical JSON of `report` (canonical.ts).

import { randomUUID } from "node:crypto";
import type { Extraction } from "../claims/gemini";
import { reviewChanges } from "../claims/review";
import type { Claim, NotCheckable } from "../claims/schema";
import { predictionContext } from "../check/prediction";
import type { DataSource } from "../coingecko/market";
import { checkClaim, levelContext, type CheckedClaim, type Verdict } from "../check/engine";
import { CONCLUDES_MAX_GAP_SECONDS, MAX_GAP_SECONDS, PRICE_LEVEL_TOUCH_TOLERANCE, PRICE_LEVEL_WINDOW_SECONDS, TOLERANCES } from "../check/tolerances";
import type { ProvenanceResult } from "../provenance";
import type { CitedSource } from "../provenance/sources";
import { canonicalJson, sha256Hex } from "./canonical";
import { journalisticBlock, type JournalisticBlock } from "../journalistic/block";
import { complianceBlock, type ComplianceBlock } from "../compliance/block";
import { coverage as coverageMap, type Coverage } from "./coverage";
import { detectLang, type ReportLang } from "../lang";
import { blocksLabel, defaultBlocks, planBlocks, reputationalBlock, synthesis, type BlockConfig, type BlockName, type BlockPlan, type ReputationalBlock } from "./blocks";
import { outletOf } from "./store";
import { trackRecord, type TrackRecord } from "./track-record";
import { checkBrClaims, findBrClaims, type BrCheckedClaim } from "../market-br/check";

export const REPORT_VERSION = "damma-claimcheck-v1";
export const DISCLAIMER = "Not investment advice. This report verifies factual claims against market data only.";
export const DISCLAIMER_PT = "Não é recomendação de investimento. Este laudo confere afirmações factuais com dados de mercado e registros oficiais.";
export const ATTRIBUTION = "Data provided by CoinGecko (https://www.coingecko.com)";

export interface ReportInput {
  text: string;
  author_handle: string | null;
  published_at: string | null;
  article_url: string | null;
  /** "link" when DAMMA read the text from article_url (13/12/2026). Missing = pasted. */
  text_source?: "link";
  /** Optional: switch thematic blocks off for this analysis (see blocks.ts). */
  blocks?: BlockConfig;
}

export interface StoredReport {
  report: ReturnType<typeof assemble>;
  sha256: string;
}

/** Above this age (publication to report), the report warns that facts may have changed. An estimate (P3, 13/12/2026). */
export const TEXT_AGE_WARNING_DAYS = 90;

export interface ReportWarning {
  code: "text_older_than_threshold" | "cited_rule_no_longer_in_force" | "cited_rules_validity_not_checked";
  detail: string;
  ref?: string;
  source_url?: string;
  checked_at?: string;
}

/** Warnings shown at the top of the report: things that changed between the text and today. */
export function reportWarnings(publishedAt: string | null, createdAt: string, sources: CitedSource[]): ReportWarning[] {
  const out: ReportWarning[] = [];
  const days = publishedAt ? Math.floor((Date.parse(createdAt) - Date.parse(publishedAt)) / 86_400_000) : NaN;
  if (days > TEXT_AGE_WARNING_DAYS) {
    out.push({
      code: "text_older_than_threshold",
      detail: `The text was published ${days} days before this report (more than ${TEXT_AGE_WARNING_DAYS}, an estimate). Prices, rules and facts may have changed since; each check uses the publication time.`,
    });
  }
  for (const s of sources) {
    if (s.validity?.status === "no_longer_in_force") {
      out.push({ code: "cited_rule_no_longer_in_force", ref: s.ref, detail: s.validity.detail, source_url: s.validity.source_url, checked_at: s.validity.checked_at });
    }
  }
  const unchecked = sources.filter((s) => s.validity?.status === "not_checked").length;
  if (unchecked) {
    out.push({ code: "cited_rules_validity_not_checked", detail: `${unchecked} law(s) or regulation(s) cited in the text; whether they are still in force was not checked in this version.` });
  }
  return out;
}

const pct = (x: number) => `${Number((x * 100).toPrecision(3))}%`;

function methodText(): string {
  const tol = Object.entries(TOLERANCES)
    .map(([m, t]) => `${m} ${t.kind === "points" ? `${t.value} percentage points` : pct(t.value)}`)
    .join(", ");
  return [
    "Step 1: two language models list the numeric market claims in the text at the same time; a claim found by both is stronger, a claim found by one only is marked for review; every quote must be found in the text, and the person reviews the claims.",
    "Step 2: the pasted text is compared with the linked page (sentences and numbers); a separate model call flags sentences that may come from another context; conclusions stated as fact without supporting data are flagged.",
    "Step 3: statements attributed to people or organizations are listed with the name and role as written; a speaker who is a partner, founder, executive or spokesperson of a company in the text, or the company itself, is marked as an interested source. The author handle is compared with the official X/Twitter account CoinGecko lists for the token; links are classified as primary or secondary; conflict-of-interest statements are found with a fixed phrase list; the article byline is compared with the page metadata.",
    "Step 4: the thematic blocks run together and complement each other. The journalistic block always runs: it lists up to 5 factual statements and the source the text gives for each; CF3 and CF4 run in a minimal version, with official records only (Banco Central SGS for the Selic target and the national minimum wage) and the verdicts supported, refuted, conflicting evidence or insufficient evidence; published fact-checks (CF2) are not run in this version. The compliance block always runs: conflict of interest, interested sources, promotional, urgency or guarantee language and buy or sell recommendations, found with fixed phrase lists and recorded as context, never as a verdict. The News block runs when the text has crypto market numbers or a Solana token. The Brazilian market block runs when the text has B3 stock, Ibovespa or Selic numbers: found by fixed rules (no language model) and checked against brapi.dev daily closes and the Banco Central SGS Selic target and minimum wage; a weekly change is read as the publication week. The reputational block counts earlier reports from the same outlet or author in this database; it is not a rating. Each block can be switched off per analysis. A coverage map counts the factual statements the blocks that ran resolve and those outside every thematic block that exists today, tagged by topic (politics, trade, law and regulation, technology, macroeconomy, companies) with a fixed word list: those are counted and listed, not analysed.",
    `Step 4 (News block rules): tolerances ${tol}. Volume outside tolerance is reported as a difference, not an error. Derivatives, chart levels, opinions and predictions are not checked; a prediction about a token gets the token's CoinGecko price when the report was made, and whether the text cites a source. A past price move is compared with the hourly range of the ${PRICE_LEVEL_WINDOW_SECONDS / 3600} hours before publication.`,
    `Step 5: values are taken from CoinGecko at the publication time. Data more than ${MAX_GAP_SECONDS.price / 3600} hours away is inconclusive. A result "concludes" only with a single data point within ${CONCLUDES_MAX_GAP_SECONDS / 60} minutes; otherwise it "indicates".`,
  ].join(" ");
}

const LIMITATIONS_PT = [
  "Identidade do autor e conteúdo das fontes não foram verificados de forma independente nesta versão.",
  "Falas atribuídas a pessoas são registradas como ditas; se são verdadeiras, e se nomes e cargos estão corretos, não é checado.",
  "Conteúdo gerado ou alterado por IA não é detectado nesta versão.",
  "Versões anteriores do texto e cópias (plágio) não são buscadas nesta versão.",
  "Se uma lei ou norma citada está em vigor só se sabe para uma lista curta conferida à mão em fontes oficiais; as demais saem como não checadas.",
  `As tolerâncias, a janela de ${PRICE_LEVEL_WINDOW_SECONDS / 3600} horas e a tolerância de toque de ${pct(PRICE_LEVEL_TOUCH_TOLERANCE)} são estimativas, a calibrar com uma base de testes real.`,
  "Volume negociado pode incluir wash trading (Cong et al., 2023, Crypto Wash Trading, Management Science).",
  "Só tokens Solana identificados por endereço de contrato e afirmações em dólar são checados no bloco News.",
  "Os temas do mapa de cobertura vêm de uma lista fixa de palavras e podem errar: são hipótese.",
];

const LIMITATIONS = [
  "Author identity and source content were not independently verified in this version.",
  "Statements attributed to people are recorded as said; whether they are true, and whether the names and roles are correct, is not checked.",
  "AI-generated or AI-altered content is not detected in this version.",
  "Earlier versions of the text and copies (plagiarism) are not searched in this version.",
  "Whether a cited law or regulation is still in force is known only for a short list checked by hand in official sources; the others are marked as not checked.",
  `Tolerances, the ${PRICE_LEVEL_WINDOW_SECONDS / 3600}-hour window and the ${pct(PRICE_LEVEL_TOUCH_TOLERANCE)} touch tolerance are estimates, to be calibrated with a real test base.`,
  "Reported trading volume can include wash trading (Cong et al., 2023, Crypto Wash Trading, Management Science).",
  "Only Solana tokens identified by contract address and claims in US dollars are checked.",
  "Coverage topics come from a fixed word list and can be wrong: they are a hypothesis.",
];

function assemble(
  id: string,
  createdAt: string,
  input: ReportInput,
  extraction: Extraction,
  reviewed: Claim[],
  provenance: ProvenanceResult,
  checked: (CheckedClaim & { edited_in_review: boolean; address_added_in_review: boolean; found_by_models: string[] })[],
  notCheckable: (NotCheckable & { level_context: unknown })[],
  check: { started_at: string; finished_at: string },
  step4: { plan: Record<BlockName, BlockPlan>; journalistic: JournalisticBlock | null; reputational: ReputationalBlock | null; brMarket: BrCheckedClaim[] | null; compliance?: ComplianceBlock | null; coverage?: Coverage | null; lang?: ReportLang },
) {
  const count = (v: Verdict) => checked.filter((c) => c.verdict === v).length;
  const br = step4.brMarket ?? [];
  const brCount = (v: BrCheckedClaim["verdict"]) => br.filter((c) => c.verdict === v).length;
  const { integrity, authorship } = provenance;
  const seg = provenance.segmentation;
  return {
    report_version: REPORT_VERSION,
    report_id: id,
    language: step4.lang ?? "en",
    created_at: createdAt,
    input,
    warnings: reportWarnings(input.published_at, createdAt, provenance.authorship.sources),
    // Totals over every block that checks numbers against data (News and Brazilian market), approved 12/12/2026.
    summary: {
      claims_checked: checked.length + br.length - brCount("not_checked"),
      confirmed: count("confirmed") + brCount("confirmed"),
      overstated: count("overstated"),
      inaccurate: count("inaccurate") + brCount("inaccurate"),
      differs_from_coingecko: count("differs_from_coingecko"),
      differs_from_cited_source: brCount("differs_from_cited_source"),
      inconclusive: count("inconclusive") + brCount("inconclusive"),
      by_block: {
        news: { checked: checked.length, confirmed: count("confirmed"), overstated: count("overstated"), inaccurate: count("inaccurate"), differs_from_coingecko: count("differs_from_coingecko"), inconclusive: count("inconclusive") },
        br_market: step4.brMarket
          ? { checked: br.length - brCount("not_checked"), confirmed: brCount("confirmed"), inaccurate: brCount("inaccurate"), differs_from_cited_source: brCount("differs_from_cited_source"), inconclusive: brCount("inconclusive"), not_checked_asset_limit: brCount("not_checked") }
          : null,
      },
      not_checkable: notCheckable.length,
      flags: (extraction.context_flags ?? []).filter((f) => f.reason === "unsupported_conclusion").length + integrity.out_of_context.flags.length,
    },
    steps: {
      step1_extraction: {
        model: extraction.model,
        prompt_version: extraction.prompt_version ?? null,
        extracted_at: extraction.extracted_at,
        fallback_reason: extraction.fallback_reason ?? null,
        claims_found_by_model: extraction.claims.length,
        claims_after_review: reviewed.length,
        claims_edited_in_review: checked.filter((c) => c.edited_in_review).length,
        contract_addresses_added_in_review: checked.filter((c) => c.address_added_in_review).length,
        cross_check: {
          found_by_both_models: checked.filter((c) => c.found_by_models.length >= 2).length,
          found_by_one_model: checked.filter((c) => c.found_by_models.length === 1).length,
        },
        discarded_by_validation: extraction.rejected.length,
        claims_outside_article: reviewed.length - checkedInput(reviewed, provenance).length,
      },
      step2_alterations: {
        // Step 1a: page lines that are not part of the article (ads, related headlines, section labels). Not warnings.
        page_elements_ignored: seg?.page_elements ?? [],
        alteration: integrity.alteration,
        out_of_context: integrity.out_of_context,
        unsupported_conclusions: (extraction.context_flags ?? []).filter((f) => f.reason === "unsupported_conclusion"),
        earlier_sources: integrity.earlier_sources,
        ai_generation: integrity.ai_generation,
      },
      step3_sources_and_authors: {
        author: authorship.author,
        sources: authorship.sources,
        conflict_of_interest: authorship.conflict_of_interest,
        byline: authorship.byline,
        byline_in_text: seg?.byline ?? null,
        datelines_in_text: seg?.datelines ?? [],
        people_and_organizations_quoted: authorship.statements,
        tokens: provenance.tokens,
        token_errors: provenance.token_errors,
        // What the article page declares (link input, 13/12/2026). Missing without a readable link.
        ...(provenance.page_metadata ? { article_page: provenance.page_metadata } : {}),
      },
      step4_blocks: {
        plan: step4.plan,
        run: blocksLabel(step4.plan),
        coverage: step4.coverage ?? null,
        synthesis: synthesis(step4.plan, {
          news: { checked: checked.length, confirmed: count("confirmed"), not_confirmed: checked.length - count("confirmed") },
          br_market: step4.brMarket
            ? { checked: br.length - brCount("not_checked"), confirmed: brCount("confirmed"), inaccurate: brCount("inaccurate"), differs: brCount("differs_from_cited_source"), not_checked: brCount("not_checked") }
            : undefined,
          journalistic: step4.journalistic ? { facts: step4.journalistic.facts.length, with_source: step4.journalistic.facts.filter((f) => f.source_in_text).length, market_numbers_not_checked: step4.journalistic.facts.filter((f) => f.market_number_not_checked).length, summary: step4.journalistic.summary } : undefined,
          reputational: step4.reputational ? { earlier_reports: step4.reputational.records.reduce((a, t) => a + t.earlier_reports, 0) } : undefined,
          coverage: step4.coverage ?? null,
          compliance: step4.compliance
            ? { interested: step4.compliance.interested_sources.length, promotional: step4.compliance.promotional.length, recommendations: step4.compliance.recommendations.length, conflict: provenance.authorship.conflict_of_interest.status }
            : undefined,
        }, step4.lang),
      },
      step4_br_market_block: step4.brMarket ? { claims: step4.brMarket, data_sources: ["brapi.dev", "Banco Central do Brasil, SGS (ODbL)"] } : null,
      step4_journalistic_block: step4.journalistic,
      step4_reputational_block: step4.reputational,
      step4_compliance_block: step4.compliance ?? null,
      step4_news_block: {
        tolerances: TOLERANCES,
        price_level_window_seconds: PRICE_LEVEL_WINDOW_SECONDS,
        price_level_touch_tolerance: PRICE_LEVEL_TOUCH_TOLERANCE,
        not_checkable: notCheckable,
      },
      step5_cross_check: { started_at: check.started_at, finished_at: check.finished_at, claims: checked },
    },
    executor: {
      extraction: { model: extraction.model, prompt_version: extraction.prompt_version ?? null, at: extraction.extracted_at },
      out_of_context: { model: integrity.out_of_context.model, at: provenance.started_at },
      provenance: { started_at: provenance.started_at, finished_at: provenance.finished_at },
      cross_check: check,
    },
    data_sources: [...provenance.data_sources, ...checked.flatMap((c) => c.data_sources), ...notCheckable.flatMap((n) => (n.level_context as { data_sources?: DataSource[] } | null)?.data_sources ?? [])],
    method: methodText(), // kept in the JSON for the record; never shown on the report page (Bianca, 14/12/2026)
    limitations: step4.lang === "pt" ? LIMITATIONS_PT : LIMITATIONS,
    disclaimer: step4.lang === "pt" ? DISCLAIMER_PT : DISCLAIMER,
    attribution: ATTRIBUTION,
  };
}

const squash = (s: string) => s.replace(/\s+/g, " ").trim();
/** Is this quote part of the article body (step 1a)? Results made before step 1a have no segmentation: everything counts. */
export function inArticle(quote: string, provenance: ProvenanceResult): boolean {
  const article = provenance.segmentation?.article_text;
  return article === undefined || squash(article).includes(squash(quote));
}
const checkedInput = (claims: Claim[], provenance: ProvenanceResult) => claims.filter((c) => inArticle(c.quote, provenance));

interface Deps {
  check?: typeof checkClaim;
  level?: typeof levelContext;
  now?: () => Date;
  id?: () => string;
  history?: (kind: "outlet" | "author", value: string, excludeReportId: string) => Promise<TrackRecord>;
  brCheck?: typeof checkBrClaims;
  prediction?: typeof predictionContext;
}

/** Steps 4 and 5 for the reviewed claims, then the report. Steps 1 to 3 come in as results. */
export async function buildReport(
  input: ReportInput,
  extraction: Extraction,
  reviewed: Claim[],
  provenance: ProvenanceResult,
  deps: Deps = {},
): Promise<StoredReport> {
  const { check = checkClaim, level = levelContext, now = () => new Date(), id = randomUUID, history = trackRecord, brCheck = checkBrClaims, prediction = predictionContext } = deps;
  // Only the article body is checked (step 1a): ads and headlines of other articles are not the author's claims.
  const brClaims = findBrClaims(provenance.segmentation?.article_text ?? input.text);
  const articleClaims = checkedInput(reviewed, provenance);
  extraction = {
    ...extraction,
    not_checkable: (extraction.not_checkable ?? []).filter((n) => inArticle(n.quote, provenance)),
    context_flags: (extraction.context_flags ?? []).filter((f) => inArticle(f.quote, provenance)),
  };
  const reportId = id();
  const outlet = outletOf(input.article_url);
  // Report language = language of the analysed text (14/12/2026, Bianca).
  const lang = detectLang(provenance.segmentation?.article_text ?? input.text);
  const plan = planBlocks(input.blocks ?? defaultBlocks(), {
    marketClaims: articleClaims.length,
    tokens: provenance.tokens.length,
    outlet,
    author: input.author_handle,
    brClaims: brClaims.length,
  }, lang);
  const started_at = now().toISOString();
  const checked = [];
  for (const c of plan.news.run ? articleClaims : []) {
    const r = reviewChanges(c, extraction.claims);
    checked.push({ ...(await check(c, input.published_at)), edited_in_review: r.edited, address_added_in_review: r.address_added, found_by_models: r.found_by });
  }

  const addressFor = (mention: string | null) => {
    const m = (mention ?? "").toUpperCase().replace(/^\$/, "");
    if (!m) return null;
    const hit = provenance.tokens.find((t) => t.symbol?.toUpperCase() === m || t.name?.toUpperCase() === m || t.contract_address === mention);
    return hit?.contract_address ?? reviewed.find((c) => (c.token_mention ?? "").toUpperCase().replace(/^\$/, "") === m)?.contract_address ?? null;
  };
  // Opinions from the statements call (any subject) join the extraction's list, without duplicates.
  const merged: NotCheckable[] = [...(extraction.not_checkable ?? [])];
  for (const q of provenance.authorship.statements?.opinions ?? []) {
    // A sentence already checked as a market claim is not also an opinion (short comments, 13/12/2026).
    const isClaim = articleClaims.some((c) => q.includes(c.quote) || c.quote.includes(q));
    if (!isClaim && !merged.some((n) => n.quote === q || n.quote.includes(q) || q.includes(n.quote))) merged.push({ quote: q, reason: "opinion_or_prediction" });
  }
  const notCheckable = [];
  for (const n of merged) {
    let ctx = null;
    if (n.reason === "opinion_or_prediction") {
      try {
        ctx = await prediction(n, input.text, addressFor);
      } catch {
        ctx = null; // context only: a failure never blocks the report
      }
    } else if (n.reason === "price_level_analysis" && n.level) {
      try {
        ctx = await level(n, n.level.contract_address ?? addressFor(n.level.token_mention), input.published_at);
      } catch {
        ctx = null; // context only: a failure never blocks the report
      }
    }
    notCheckable.push({ ...n, level_context: ctx });
  }
  // Brazilian market block: B3 stocks, Ibovespa and Selic (rule-based, no language model).
  const brMarket = plan.br_market.run ? await brCheck(brClaims, input.published_at, { lang }) : null;
  // Journalistic block: general facts that are not already market claims of the News block.
  // Selic and minimum wage stay: they are facts with an official record, the base of CF3 and CF4 (14/12/2026).
  const st = provenance.authorship.statements;
  const official = (m: string) => m === "selic_target" || m === "minimum_wage";
  const marketQuotes = [...(plan.news.run ? articleClaims.map((c) => c.quote) : []), ...(plan.br_market.run ? brClaims.filter((c) => !official(c.metric)).map((c) => c.quote) : [])];
  const facts = (st?.facts ?? []).filter((f) => !marketQuotes.some((q) => f.quote.includes(q) || q.includes(f.quote)));
  const journalistic = plan.journalistic.run ? journalisticBlock(facts, st?.attributed ?? [], provenance.authorship.sources, brMarket ?? [], lang) : null;
  // Reputational block: snapshot of the counters now; a database failure never blocks the report.
  let reputational: ReputationalBlock | null = null;
  if (plan.reputational.run) {
    const records: TrackRecord[] = [];
    try {
      if (outlet) records.push(await history("outlet", outlet, reportId));
      if (input.author_handle) records.push(await history("author", input.author_handle, reportId));
    } catch {
      plan.reputational = { run: false, reason: "the database could not be read" };
    }
    if (plan.reputational.run) reputational = reputationalBlock(records, now().toISOString(), lang);
  }
  // Compliance block: the author layer of step 2 read together (rules only, never a verdict).
  const compliance = plan.compliance.run ? complianceBlock(provenance, provenance.segmentation?.article_text ?? input.text, lang) : null;
  // Coverage map: what the blocks that ran resolve, and what is outside every block that exists today.
  const done = (v: string) => v !== "inconclusive" && v !== "not_checked";
  const coverage = coverageMap({
    resolved: {
      news: checked.filter((c) => done(c.verdict)).map((c) => c.quote),
      br_market: (brMarket ?? []).filter((c) => done(c.verdict)).map((c) => c.quote),
      journalistic: (journalistic?.facts ?? []).filter((f) => f.evidence.length > 0).map((f) => f.quote),
    },
    unresolvedFacts: facts.map((f) => f.quote).filter((q) => !(brMarket ?? []).some((c) => done(c.verdict) && (q.includes(c.quote) || c.quote.includes(q)))),
    opinions: notCheckable.filter((n) => n.reason === "opinion_or_prediction").map((n) => n.quote),
  }, lang);
  const finished_at = now().toISOString();
  const report = assemble(reportId, finished_at, input, extraction, reviewed, provenance, checked, notCheckable, { started_at, finished_at }, { plan, journalistic, reputational, brMarket, compliance, coverage, lang });
  return { report, sha256: sha256Hex(canonicalJson(report)) };
}
