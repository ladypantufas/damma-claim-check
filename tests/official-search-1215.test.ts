// Busca em fontes oficiais (Bianca, 15/12/2026). Página oficial REAL usada como exemplo: BCRA,
// 20/10/2025, frase copiada em 15/12/2026. A resposta do modelo é SIMULADA (Groq bloqueada nesta
// nuvem): o teste confere as travas da DAMMA, não a busca. A Ev confere ao vivo.
import { test } from "node:test";
import assert from "node:assert/strict";
import { excerptOnPage, isOfficialUrl, officialCheck, parseAnswer } from "../src/lib/official/search";
import { isInvestmentQuote } from "../src/lib/official/investment";

const SWAP = "Os EUA concederam à Argentina, em 2025, um swap cambial de US$ 20 bilhões, enquanto a economia, com o caixa apertado, atravessava um turbulento ciclo de eleições de meio de mandato.";
const BCRA_URL = "https://www.bcra.gob.ar/en/news/el-bcra-y-el-departamento-del-tesoro-de-los-estados-unidos-firman-un-acuerdo-de-estabilizacion-cambiaria-por-usd-20-000-millones/";
const BCRA_EXCERPT = "The BCRA announces the signing of an agreement for exchange rate stabilization, for an amount of up to USD20 billion.";
const BCRA_HTML = `<html><body><p>Monday, October 20, 2025</p><p>${BCRA_EXCERPT}</p></body></html>`;
const answer = (o: object) => async () => `Searched. ${JSON.stringify(o)}`;
const page = (html: string, ok = true) => async () => ({ ok, html, final_url: null, detail: ok ? "" : "blocked" });
let n = 0;
const q = (s: string) => `${s} (${++n})`; // fresh cache key per test

test("investimento: valor e palavra de investimento", () => {
  assert.equal(isInvestmentQuote(SWAP), true);
  assert.equal(isInvestmentQuote("O data center terá 35 megawatts em 2027."), false);
});

test("lista oficial e trecho na página", () => {
  assert.equal(isOfficialUrl(BCRA_URL), true);
  assert.equal(isOfficialUrl("https://home.treasury.gov/news/press-releases/sb0001"), true);
  assert.equal(isOfficialUrl("https://www.reuters.com/x"), false);
  assert.equal(isOfficialUrl("https://gov.br.fake.com/x"), false);
  assert.equal(excerptOnPage(BCRA_EXCERPT, BCRA_HTML), true);
  assert.equal(excerptOnPage(BCRA_EXCERPT.replace("USD20", "USD30"), BCRA_HTML), false);
  assert.deepEqual(parseAnswer('x {"url": null, "match": "not_found"} y'), { url: null, match: "not_found" });
});

test("confere: página oficial aberta pela DAMMA com o trecho, sempre 'indica'", async () => {
  const r = await officialCheck(q(SWAP), "2026-12-14T22:48:00Z", { ask: answer({ url: BCRA_URL, title: "BCRA", excerpt: BCRA_EXCERPT, match: "matches" }), page: page(BCRA_HTML), lang: "pt" });
  assert.equal(r.verdict, "matches");
  assert.equal(r.evidence_strength, "indicates");
  assert.equal(r.excerpt, BCRA_EXCERPT);
  assert.match(r.detail, /bcra\.gob\.ar.*Indica, não conclui/);
});

test("travas: site não oficial, trecho inventado, página fora do ar, busca fora do ar", async () => {
  const notOfficial = await officialCheck(q(SWAP), null, { ask: answer({ url: "https://www.reuters.com/x", excerpt: BCRA_EXCERPT, match: "matches" }), page: page(BCRA_HTML) });
  assert.equal(notOfficial.verdict, "not_found");
  const invented = await officialCheck(q(SWAP), null, { ask: answer({ url: BCRA_URL, excerpt: "The Treasury granted USD 25 billion to Argentina in a currency swap.", match: "matches" }), page: page(BCRA_HTML) });
  assert.equal(invented.verdict, "not_found");
  const down = await officialCheck(q(SWAP), null, { ask: answer({ url: BCRA_URL, excerpt: BCRA_EXCERPT, match: "matches" }), page: page("", false) });
  assert.equal(down.verdict, "not_checked");
  const noSearch = await officialCheck(q(SWAP), null, { ask: async () => { throw new Error("HTTP 503"); }, page: page(BCRA_HTML) });
  assert.equal(noSearch.verdict, "not_checked");
});

import { buildReport } from "../src/lib/report/build";
import { outsideItems, investmentItems } from "../src/lib/report/view";
import type { Extraction } from "../src/lib/claims/gemini";
import type { ProvenanceResult } from "../src/lib/provenance";

test("laudo: a frase do swap é buscada, sai da página 2 e entra na cobertura", async () => {
  const nc = { status: "not_checked" as const, detail: "-" };
  const MW = "O data center poderia começar a operar em 2027 com capacidade inicial de 35 megawatts.";
  const provenance = {
    integrity: { alteration: { ...nc, sentences_not_found: [], numbers_not_found: [] }, earlier_sources: nc, ai_generation: nc, out_of_context: { ...nc, flags: [], model: null } },
    authorship: {
      author: { handle: null, status: "unknown", criterion: "-", official_handles: [] },
      sources: [], conflict_of_interest: { status: "not_declared", criterion: "-", disclosures: [] },
      byline: { status: "not_checked", detail: "-", structured_data_author: null, meta_author: null, url: null },
      statements: { status: "checked", detail: "-", attributed: [], opinions: [], facts: [{ quote: SWAP, kind: "number" }, { quote: MW, kind: "number" }], model: "m" },
    },
    tokens: [], token_errors: [], data_sources: [], started_at: "2026-12-15T00:00:00.000Z", finished_at: "2026-12-15T00:00:01.000Z",
  } as unknown as ProvenanceResult;
  const extraction = { claims: [], rejected: [], warnings: [], model: "m", prompt_version: "p", extracted_at: "2026-12-15T00:00:00.000Z", cache_hit: false, not_checkable: [], context_flags: [] } as unknown as Extraction;
  const { report } = await buildReport({ text: `${SWAP} ${MW}`, author_handle: null, published_at: "2026-12-14T22:48:00Z", article_url: null, blocks: { reputational: false } }, extraction, [], provenance, {
    id: () => "00000000-0000-4000-8000-0000000off01",
    companies: async () => [],
    official: async (qs) => qs.map((quote) => ({ quote, verdict: "matches" as const, url: BCRA_URL, title: "BCRA", excerpt: BCRA_EXCERPT, evidence_strength: "indicates" as const, detail: "ok" })),
  });
  assert.equal(report.steps.step4_blocks?.coverage?.resolved.by_block.official, 1);
  assert.deepEqual(investmentItems(report), [SWAP]);
  assert.equal(outsideItems(report).outsideBlocks.some((i) => i.quote === SWAP), false);
});
