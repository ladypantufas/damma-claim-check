// SIMULATED data (no network): 15/12/2026, calculator in the journalistic block and market context in Finews.
// The Meli+ sentences come from a real report (14/12/2026); the B3 closes below are made up.
import { test } from "node:test";
import assert from "node:assert/strict";
import { calculationIn } from "../src/lib/journalistic/calc";
import { journalisticBlock } from "../src/lib/journalistic/block";
import { companiesIn, marketContext } from "../src/lib/market-br/companies";
import { buildReport } from "../src/lib/report/build";
import { outsideItems, keepInMind } from "../src/lib/report/view";
import type { Extraction } from "../src/lib/claims/gemini";
import type { ProvenanceResult } from "../src/lib/provenance";

const MELI = "O maior reajuste ocorre no Meli+ Total com Disney+ com anúncios, cuja mensalidade passa de R$ 19,90 para R$ 27,90, uma alta de 40,2%.";

test("calculator: from X to Y with %, PT and EN, signs, scales; rounding of the text counts", () => {
  assert.equal(calculationIn(MELI)?.consistent, true);
  assert.equal(calculationIn("Meli+ Total com Disney+ com anúncios: de R$ 19,90 para R$ 27,90 (alta de 40,2%);")?.computed_pct, 40.2);
  assert.equal(calculationIn("Preço caiu de R$ 1.200,00 para R$ 900,00, queda de 25%.")?.consistent, true);
  assert.equal(calculationIn("Subiu de US$ 2 bilhões para US$ 3 bilhões, alta de 50%.")?.consistent, true);
  const wrong = calculationIn("The plan went from $10 to $8, a 25% cut.", "en");
  assert.equal(wrong?.consistent, false);
  assert.match(wrong!.detail, /do not add up/);
  assert.equal(calculationIn("A alta foi de R$ 10 em 5%."), null);
  assert.equal(calculationIn("A mensalidade passa de R$ 19,90 para R$ 27,90, uma alta de 45%.")?.consistent, false);
});

test("journalistic block: calculation facts ranked first, including sentences the statements call missed", () => {
  const j = journalisticBlock([{ quote: "O governo anunciou novas regras.", kind: "event" }], [], [], [], "pt", `Texto. ${MELI} Fim.`);
  assert.equal(j.facts[0].quote, MELI);
  assert.equal(j.facts[0].calculation?.consistent, true);
  assert.equal(j.facts[0].verdict, "insufficient_evidence"); // the arithmetic says nothing about whether the price is real
  assert.deepEqual(j.calculations, { checked: 1, consistent: 1, inconsistent: 0 });
});

test("companies: first mentions, at most 2, BDR and stock, tickers already checked are skipped", () => {
  const c = companiesIn("O Mercado Livre reajustou o Meli+. A Disney também. A Petrobras não comentou.");
  assert.deepEqual(c.map((x) => x.company.ticker), ["MELI34", "DISB34"]);
  assert.deepEqual(companiesIn("A Petrobras subiu.", ["PETR4"]), []);
  assert.deepEqual(companiesIn("Vale lembrar que o preço subiu."), []);
});

test("market context: last close up to the publication day (Brasília); a failure leaves it out", async () => {
  const closes = async () => [{ date: "2026-12-11", close: 61.2 }, { date: "2026-12-12", close: 62.05 }];
  const [m] = await marketContext("O Mercado Livre reajustou o Meli+.", "2026-12-13T01:00:00Z", { closes, lang: "pt" });
  assert.equal(m.date, "2026-12-12");
  assert.match(m.detail, /MELI34 na B3, BDR.*R\$ 62,05.*não é veredito nem recomendação/);
  assert.deepEqual(await marketContext("O Mercado Livre reajustou.", null, { closes: async () => { throw new Error("down"); } }), []);
});

const nc = { status: "not_checked" as const, detail: "-" };
const provenance = {
  integrity: { alteration: { ...nc, sentences_not_found: [], numbers_not_found: [] }, earlier_sources: nc, ai_generation: nc, out_of_context: { ...nc, flags: [], model: null } },
  authorship: {
    author: { handle: null, status: "unknown", criterion: "-", official_handles: [] },
    sources: [], conflict_of_interest: { status: "not_declared", criterion: "-", disclosures: [] },
    byline: { status: "not_checked", detail: "-", structured_data_author: null, meta_author: null, url: null },
    statements: { status: "checked", detail: "-", attributed: [], opinions: [], facts: [{ quote: MELI, kind: "number" }, { quote: "O projeto que cria a Cide-Digital foi aprovado pela Câmara dos Deputados e pelo Senado na última semana.", kind: "event" }], model: "m" },
  },
  tokens: [], token_errors: [], data_sources: [], started_at: "2026-12-13T00:00:00.000Z", finished_at: "2026-12-13T00:00:01.000Z",
} as unknown as ProvenanceResult;
const extraction = { claims: [], rejected: [], warnings: [], model: "m", prompt_version: "p", extracted_at: "2026-12-13T00:00:00.000Z", cache_hit: false, not_checkable: [], context_flags: [] } as unknown as Extraction;

test("report: the Meli+ sentence leaves page 2, the Cide-Digital one stays; context in Finews, not in the totals", async () => {
  const text = `O Mercado Livre reajustou o Meli+. ${MELI} O projeto que cria a Cide-Digital foi aprovado pela Câmara dos Deputados e pelo Senado na última semana.`;
  const { report } = await buildReport({ text, author_handle: null, published_at: "2026-12-13T15:00:00Z", article_url: null }, extraction, [], provenance, {
    companies: (t, p, o) => marketContext(t, p, { ...o, closes: async () => [{ date: "2026-12-12", close: 62.05 }] }),
    history: async () => ({ kind: "outlet", value: "-", earlier_reports: 0 }) as never,
    id: () => "00000000-0000-4000-8000-0000000ca1c0",
  });
  const page2 = outsideItems(report);
  const quotes = [...page2.outsideBlocks.map((i) => i.quote), ...page2.noRecord.map((f) => f.quote)];
  assert.equal(quotes.includes(MELI), false);
  assert.equal(quotes.some((q) => q.includes("Cide-Digital")), true);
  assert.equal((report.steps as { step4_market_context?: { items: { ticker: string }[] } }).step4_market_context?.items[0].ticker, "MELI34");
  assert.equal(report.summary.claims_checked, 0);
  assert.equal(keepInMind(report).some((n) => /conta/.test(n)), false);
});
