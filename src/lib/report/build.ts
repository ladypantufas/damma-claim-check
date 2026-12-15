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
import { PRICE_LEVEL_TOUCH_TOLERANCE, PRICE_LEVEL_WINDOW_SECONDS, TOLERANCES } from "../check/tolerances";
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
import { officialChecks, type OfficialResult } from "../official/search";
import { isInvestmentQuote } from "../official/investment";
import { cvmConsultants, type ConsultantRecord } from "../cvm/consultants";
import { cvmCompanyLines } from "../cvm/companies";
import { authorsSection, type AuthorsSection } from "../compliance/authors";
import { recommendationsIn } from "../compliance/block";
import { checkBrClaims, findBrClaims, isOfficialBrMetric, type BrCheckedClaim } from "../market-br/check";
import { marketContext, type MarketContextItem } from "../market-br/companies";
import { checkDefiClaims, findDefiClaims, mayHaveDefiNumbers, solanaProtocols, DEFILLAMA_ATTRIBUTION, type DefiCheckedClaim, type DefiProtocol } from "../defillama/check";
import type { PostReport } from "../post/check";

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
  /** Text or post (14/12/2026, Bianca): the post check of the same text, run first and stored apart. */
  post_report_id?: string;
  /** "check_time": the content has no publication time, so data is compared at the time of the check. */
  published_at_source?: "check_time";
}

/** Checks of a post that the article engine does not run (SEC 13F, Tesouro Direto, cashtag tokens), kept in Finews. */
export function postChecks(post: PostReport, articleQuotes: string[]) {
  const dup = (q: string) => articleQuotes.some((a) => a.includes(q) || q.includes(a));
  return {
    post_report_id: post.report_id,
    filing: post.filing,
    stock_claims: post.stock_claims,
    br_bonds: post.br_bonds,
    market_claims: post.market_claims.filter((c) => !dup(c.quote)),
    targets: post.targets,
    risk_signals: post.risk_signals,
    interested_source: post.conflict_of_interest.interested_source,
  };
}
export type PostChecks = ReturnType<typeof postChecks>;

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
  step4: { plan: Record<BlockName, BlockPlan>; journalistic: JournalisticBlock | null; reputational: ReputationalBlock | null; brMarket: BrCheckedClaim[] | null; defi?: DefiCheckedClaim[] | null; context?: MarketContextItem[] | null; compliance?: ComplianceBlock | null; coverage?: Coverage | null; lang?: ReportLang; post?: PostChecks | null; authors?: AuthorsSection | null; official?: OfficialResult[] | null },
) {
  const count = (v: Verdict) => checked.filter((c) => c.verdict === v).length;
  const br = step4.brMarket ?? [];
  // DeFi protocol numbers (DefiLlama, 14/12/2026) count with the other market numbers of Finews.
  const defi = step4.defi ?? [];
  const dfCount = (v: DefiCheckedClaim["verdict"]) => defi.filter((c) => c.verdict === v).length;
  // Post checks (SEC 13F, Tesouro Direto, cashtag tokens) count with the other market numbers.
  const pi = [...(step4.post?.stock_claims ?? []), ...(step4.post?.br_bonds ?? [])];
  const pm = step4.post?.market_claims ?? [];
  const piCount = (v: string) => pi.filter((c) => c.verdict === v).length;
  const pmCount = (v: Verdict) => pm.filter((c) => c.verdict === v).length;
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
      claims_checked: checked.length + br.length - brCount("not_checked") + pi.length - piCount("not_checked") + pm.length + defi.length,
      confirmed: count("confirmed") + brCount("confirmed") + piCount("consistent") + pmCount("confirmed") + dfCount("confirmed"),
      overstated: count("overstated") + pmCount("overstated"),
      inaccurate: count("inaccurate") + brCount("inaccurate") + piCount("inaccurate") + pmCount("inaccurate") + dfCount("inaccurate"),
      differs_from_coingecko: count("differs_from_coingecko") + pmCount("differs_from_coingecko"),
      differs_from_cited_source: brCount("differs_from_cited_source"),
      inconclusive: count("inconclusive") + brCount("inconclusive") + pmCount("inconclusive") + dfCount("inconclusive"),
      imprecise_or_misleading: piCount("imprecise") + piCount("misleading"),
      by_block: {
        news: { checked: checked.length, confirmed: count("confirmed"), overstated: count("overstated"), inaccurate: count("inaccurate"), differs_from_coingecko: count("differs_from_coingecko"), inconclusive: count("inconclusive") },
        br_market: step4.brMarket
          ? { checked: br.length - brCount("not_checked"), confirmed: brCount("confirmed"), inaccurate: brCount("inaccurate"), differs_from_cited_source: brCount("differs_from_cited_source"), inconclusive: brCount("inconclusive"), not_checked_asset_limit: brCount("not_checked") }
          : null,
        ...(step4.defi ? { defi: { checked: defi.length, confirmed: dfCount("confirmed"), inaccurate: dfCount("inaccurate"), inconclusive: dfCount("inconclusive") } } : {}),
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
          defi: step4.defi ? { checked: defi.length, confirmed: dfCount("confirmed"), not_confirmed: defi.length - dfCount("confirmed") } : undefined,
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
      ...(step4.context?.length ? { step4_market_context: { items: step4.context, note: "Context for the reader, not a verdict and not a recommendation." } } : {}),
      ...(step4.defi ? { step4_defi_block: { claims: step4.defi, data_sources: [DEFILLAMA_ATTRIBUTION] } } : {}),
      step4_journalistic_block: step4.journalistic,
      step4_reputational_block: step4.reputational,
      step4_compliance_block: step4.compliance ?? null,
      ...(step4.authors ? { step4_authors: step4.authors } : {}),
      ...(step4.official?.length ? { step4_official_search: { items: step4.official, note: "Searched on official sites only; the excerpt is checked on the page. Indicates, never concludes." } } : {}),
      ...(step4.post ? { step4_post_checks: step4.post } : {}),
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
    // No method text in the report: the method never appears in public, page or JSON (Bianca, 14/12/2026).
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
  defiCheck?: typeof checkDefiClaims;
  companies?: typeof marketContext;
  defiProtocols?: () => Promise<DefiProtocol[]>;
  prediction?: typeof predictionContext;
  /** CVM registry of securities consultants (authors in Compliance, 15/12/2026). */
  consultants?: () => Promise<ConsultantRecord[]>;
  /** Search in official sources for investment statements (15/12/2026). */
  official?: typeof officialChecks;
  /** The stored post check of the same text (input.post_report_id), loaded by the route. */
  post?: PostReport | null;
}

/** Steps 4 and 5 for the reviewed claims, then the report. Steps 1 to 3 come in as results. */
export async function buildReport(
  input: ReportInput,
  extraction: Extraction,
  reviewed: Claim[],
  provenance: ProvenanceResult,
  deps: Deps = {},
): Promise<StoredReport> {
  const { check = checkClaim, level = levelContext, now = () => new Date(), id = randomUUID, history = trackRecord, brCheck = checkBrClaims, defiCheck = checkDefiClaims, companies = marketContext, defiProtocols = solanaProtocols, prediction = predictionContext, post = null, consultants = cvmConsultants, official: searchOfficial = officialChecks } = deps;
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
  // DeFi protocol numbers (DefiLlama): the protocol list is fetched only when the text has a $ amount
  // next to TVL, volume, fees or revenue. A failure never blocks the report: no DeFi claims then.
  const bodyText = provenance.segmentation?.article_text ?? input.text;
  let defiClaims: ReturnType<typeof findDefiClaims> = [];
  if (mayHaveDefiNumbers(bodyText)) {
    try {
      defiClaims = findDefiClaims(bodyText, await defiProtocols());
    } catch {
      defiClaims = [];
    }
  }
  const plan = planBlocks(input.blocks ?? defaultBlocks(), {
    marketClaims: articleClaims.length,
    tokens: provenance.tokens.length,
    outlet,
    author: input.author_handle,
    brClaims: brClaims.length,
    defiClaims: defiClaims.length,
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
  const defi = plan.news.run && defiClaims.length ? await defiCheck(defiClaims, input.published_at, { lang }) : null;
  // Brazilian market block: B3 stocks, Ibovespa and Selic (rule-based, no language model).
  const brMarket = plan.br_market.run ? await brCheck(brClaims, input.published_at, { lang }) : null;
  // Market context (15/12/2026): price of the B3 asset of a listed company the text names. Context only.
  let context: MarketContextItem[] = [];
  if ((input.blocks ?? defaultBlocks()).br_market !== false) {
    try {
      context = await companies(bodyText, input.published_at, { lang, skipTickers: brClaims.map((c) => c.asset) });
    } catch {
      context = [];
    }
  }
  // Journalistic block: general facts that are not already market claims of the News block.
  // Selic and minimum wage stay: they are facts with an official record, the base of CF3 and CF4 (14/12/2026).
  const st = provenance.authorship.statements;
  const official = isOfficialBrMetric;
  const postPart = post ? postChecks(post, plan.news.run ? articleClaims.map((c) => c.quote) : []) : null;
  const postQuotes = postPart ? [...postPart.stock_claims, ...postPart.br_bonds, ...postPart.market_claims].map((c) => c.quote) : [];
  const marketQuotes = [...postQuotes, ...(defi ?? []).map((c) => c.quote), ...(plan.news.run ? articleClaims.map((c) => c.quote) : []), ...(plan.br_market.run ? brClaims.filter((c) => !official(c.metric)).map((c) => c.quote) : [])];
  const facts = (st?.facts ?? []).filter((f) => !marketQuotes.some((q) => f.quote.includes(q) || q.includes(f.quote)));
  const journalistic = plan.journalistic.run ? journalisticBlock(facts, st?.attributed ?? [], provenance.authorship.sources, brMarket ?? [], lang, bodyText) : null;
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
  // CVM registration of the companies the content names, in the journalistic block (15/12/2026).
  if (journalistic) {
    const lines = cvmCompanyLines(bodyText, lang);
    if (lines.length) journalistic.cvm_companies = lines;
  }
  // Authors (15/12/2026): only when the person asked to check content and authors.
  let authors: AuthorsSection | null = null;
  if ((input.blocks ?? defaultBlocks()).reputational !== false) {
    const recs = recommendationsIn(bodyText).length;
    let registry: ConsultantRecord[] | null = null;
    try {
      registry = await consultants();
    } catch {
      registry = null; // the report never waits on the CVM site
    }
    const pm = provenance.page_metadata;
    authors = authorsSection({
      pageAuthors: pm?.authors ?? [],
      structuredAuthor: provenance.authorship.byline.structured_data_author,
      metaAuthor: provenance.authorship.byline.meta_author,
      bylineInText: provenance.segmentation?.byline?.name ?? null,
      handle: input.author_handle,
      siteName: pm?.site_name ?? null,
      outlet,
      history: reputational?.verdict || null,
      recommendations: recs,
    }, registry, lang);
  }
  // Compliance block: the author layer of step 2 read together (rules only, never a verdict).
  const compliance = plan.compliance.run ? complianceBlock(provenance, provenance.segmentation?.article_text ?? input.text, lang) : null;
  // Coverage map: what the blocks that ran resolve, and what is outside every block that exists today.
  const done = (v: string) => v !== "inconclusive" && v !== "not_checked";
  // Investment statements with an amount that no data block checked: searched on official sites
  // (15/12/2026, Bianca). OFFICIAL_SEARCH=off turns it off; a failure never blocks the report.
  const brDone = (q: string) => (brMarket ?? []).some((c) => done(c.verdict) && (q.includes(c.quote) || c.quote.includes(q)));
  const investQuotes = [...new Set(facts.map((f) => f.quote))].filter((q) => isInvestmentQuote(q) && !brDone(q));
  let officialResults: OfficialResult[] | null = null;
  if (investQuotes.length && process.env.OFFICIAL_SEARCH?.trim().toLowerCase() !== "off") {
    try {
      officialResults = await searchOfficial(investQuotes, input.published_at, { lang });
    } catch {
      officialResults = null;
    }
  }
  const coverage = coverageMap({
    resolved: {
      news: checked.filter((c) => done(c.verdict)).map((c) => c.quote),
      post: postPart ? [...postPart.stock_claims, ...postPart.br_bonds].filter((c) => c.verdict !== "not_checked").map((c) => c.quote).concat(postPart.market_claims.filter((c) => done(c.verdict)).map((c) => c.quote)) : [],
      br_market: (brMarket ?? []).filter((c) => done(c.verdict)).map((c) => c.quote),
      defi: (defi ?? []).filter((c) => done(c.verdict)).map((c) => c.quote),
      journalistic: (journalistic?.facts ?? []).filter((f) => f.evidence.length > 0 || f.calculation).map((f) => f.quote),
      official: (officialResults ?? []).filter((o) => o.verdict === "matches" || o.verdict === "differs").map((o) => o.quote),
    },
    unresolvedFacts: facts.map((f) => f.quote).filter((q) => !(brMarket ?? []).some((c) => done(c.verdict) && (q.includes(c.quote) || c.quote.includes(q)))),
    opinions: notCheckable.filter((n) => n.reason === "opinion_or_prediction").map((n) => n.quote),
  }, lang);
  const finished_at = now().toISOString();
  const report = assemble(reportId, finished_at, input, extraction, reviewed, provenance, checked, notCheckable, { started_at, finished_at }, { plan, journalistic, reputational, brMarket, defi, context, compliance, coverage, lang, post: postPart, authors, official: officialResults });
  return { report, sha256: sha256Hex(canonicalJson(report)) };
}
