// SYNTHETIC data (no network): 14/12/2026, the report sums the journalistic, market and compliance blocks.
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkBrClaims, divergenceText, findBrClaims } from "../src/lib/market-br/check";
import { journalisticBlock } from "../src/lib/journalistic/block";
import { complianceBlock, recommendationsIn } from "../src/lib/compliance/block";
import { planBlocks, defaultBlocks } from "../src/lib/report/blocks";
import { blocksPreview } from "../src/lib/report/preview";
import type { ProvenanceResult } from "../src/lib/provenance";

const POST = "O salário mínimo de R$ 1.621 não paga as contas. A Petrobras pagou R$ 3,50 por ação em dividendos. Compre agora, lucro garantido!";

test("minimum wage: found in R$, predictions skipped", () => {
  const c = findBrClaims(POST);
  assert.deepEqual(c.map((x) => [x.metric, x.asset, x.claimed_value]), [["minimum_wage", "MINIMUM_WAGE", 1621]]);
  assert.equal(findBrClaims("R$ 1.518,00 era o salário mínimo em 2025.")[0]?.claimed_value, 1518);
  assert.equal(findBrClaims("O salário mínimo deve ir a R$ 1.700 em 2027.").length, 0);
  assert.equal(findBrClaims("A proposta de salário mínimo é de R$ 1.700.").length, 0);
});

const sgs = async (code: number) => {
  assert.equal(code, 1619);
  return [{ date: "2025-12-01", value: 1518 }, { date: "2026-01-01", value: 1621 }, { date: "2026-12-01", value: 1621 }];
};

test("minimum wage: checked against SGS 1619 on the publication month", async () => {
  const [ok] = await checkBrClaims(findBrClaims(POST), "2026-12-14T15:00:00Z", { sgs });
  assert.equal(ok.verdict, "confirmed");
  assert.equal(ok.source_value, 1621);
  assert.equal(ok.evidence_strength, "concludes");
  const [bad] = await checkBrClaims(findBrClaims("O salário mínimo é de R$ 1.518."), "2026-12-14T15:00:00Z", { sgs });
  assert.equal(bad.verdict, "inaccurate");
  assert.match(divergenceText(bad.divergence!), /R\$ 1,518\.00.*R\$ 1,621\.00/);
});

test("CF4: official record gives supported or refuted; others insufficient evidence; CF6 sums", async () => {
  const br = [
    ...(await checkBrClaims(findBrClaims("O salário mínimo é de R$ 1.621."), "2026-12-14T15:00:00Z", { sgs })),
    ...(await checkBrClaims(findBrClaims("Em 2026 o salário mínimo é de R$ 1.518."), "2026-12-14T15:00:00Z", { sgs })),
  ];
  const facts = [{ quote: "A Petrobras pagou R$ 3,50 por ação em dividendos.", kind: "number" }, { quote: "O salário mínimo é de R$ 1.621.", kind: "number" }] as never[];
  const b = journalisticBlock(facts, [], [], br);
  // Facts with an official record come first; a sentence the statements call missed is added.
  assert.deepEqual(b.facts.map((f) => [f.quote, f.verdict]), [
    ["O salário mínimo é de R$ 1.621.", "supported"],
    ["Em 2026 o salário mínimo é de R$ 1.518.", "refuted"],
    ["A Petrobras pagou R$ 3,50 por ação em dividendos.", "insufficient_evidence"],
  ]);
  assert.equal(b.facts[0].evidence[0].weight, 1);
  assert.deepEqual(b.summary, { supported: 1, refuted: 1, insufficient_evidence: 1, conflicting_evidence_or_cherry_picking: 0 });
});

const prov = (attributed: unknown[] = []) =>
  ({
    authorship: {
      byline: { status: "not_checked", detail: "No link.", structured_data_author: null, meta_author: null, url: null },
      conflict_of_interest: { status: "not_declared", criterion: "-", disclosures: [] },
      statements: { attributed },
    },
  }) as unknown as ProvenanceResult;

test("compliance: interested sources, promotional language, recommendations, conflict; never a verdict", () => {
  const c = complianceBlock(prov([{ quote: "We will triple profits", speaker: "Ana", role: "CEO of X", interested_source: true }]), POST);
  assert.deepEqual(c.rules.map((r) => [r.rule, r.result]), [["AU1", "not_checked"], ["AU5", "not_declared"], ["interested_sources", "found"], ["promotional_language", "found"], ["AU4", "found"]]);
  assert.equal(c.recommendations[0], "Compre agora, lucro garantido!");
  assert.equal(c.signals, 3);
  assert.match(c.rules.find((r) => r.rule === "AU4")!.detail, /not checked in this version/);
  assert.equal(complianceBlock(prov(), "A Selic está em 15%.").signals, 0);
  assert.deepEqual(recommendationsIn("Strong buy. The company sold its unit."), ["Strong buy."]);
});

test("plan: compliance always runs, not switched by REPORT_BLOCKS, off only per analysis", () => {
  const facts = { marketClaims: 0, tokens: 0, outlet: null, author: null };
  assert.equal(planBlocks(defaultBlocks("news"), facts).compliance.run, true);
  assert.equal(planBlocks({ compliance: false }, facts).compliance.run, false);
});

test("preview for the review screen: counts without a model call", () => {
  const p = blocksPreview(POST);
  assert.deepEqual(p.br_numbers.map((b) => b.metric), ["minimum_wage"]);
  assert.deepEqual(p.compliance, { promotional: 1, recommendations: 1, conflict_of_interest: "not_declared" });
});

import { coverage, topicsOf } from "../src/lib/report/coverage";
// Real sentences from the G20 article checked on 14/12/2026 (investidor10), where no thematic block applies.
test("coverage: facts outside every block are counted by topic, not analysed", () => {
  assert.deepEqual(topicsOf("Em julho, os Estados Unidos impuseram tarifas sobre uma série de produtos brasileiros, depois de meses de negociação."), ["trade"]);
  assert.deepEqual(topicsOf('"Uma nova bolha, desta vez associada à inteligência artificial, pode estar se formando", disse Lula.'), ["politics", "technology"]);
  assert.deepEqual(topicsOf("Choveu muito ontem."), ["other"]);
  const c = coverage({
    resolved: { br_market: ["O salário mínimo é de R$ 1.621."], news: [] },
    unresolvedFacts: [
      "O presidente brasileiro foi o sétimo líder a discursar na sessão, a primeira da cúpula.",
      "No fim de novembro, Washington propôs novas sobretaxas, incluindo uma alíquota de 10% sobre aeronaves prontas.",
    ],
    opinions: ['"Apostar na desregulamentação é uma receita para a catástrofe."'],
  });
  assert.equal(c.resolved.count, 1);
  assert.deepEqual(c.resolved.by_block, { br_market: 1 });
  assert.equal(c.outside_blocks.count, 2);
  assert.deepEqual(c.outside_blocks.by_topic, { politics: 2, trade: 1 });
  assert.deepEqual(c.opinions.by_topic, { law_and_regulation: 1 });
  assert.equal(c.resolved_share, 0.33);
  assert.match(c.sentence, /^1 of 3 factual statement\(s\) are resolved.*outside every thematic block DAMMA has today \(politics 2, trade 1\)/);
});

import { detectLang } from "../src/lib/lang";
import { synthesis } from "../src/lib/report/blocks";
test("report language follows the content: Portuguese in, Portuguese out", async () => {
  assert.equal(detectLang("Trump, que preside o G20 neste ano, apresentou Lula apenas como presidente do Brasil e agradeceu a fala ao final."), "pt");
  assert.equal(detectLang("The SEC approved the first spot bitcoin ETFs in January, according to the filing."), "en");
  const [w] = await checkBrClaims(findBrClaims("O salário mínimo é de R$ 1.518."), "2026-12-14T15:00:00Z", { sgs, lang: "pt" });
  assert.match(w.detail, /^Salário mínimo nacional em vigor em 2026-12-14: R\$ 1621,00/);
  assert.match(divergenceText(w.divergence!, "pt"), /^O texto diz R\$ 1\.518,00\. Banco Central.* dá R\$ 1\.621,00/);
  const c = coverage({ resolved: {}, unresolvedFacts: ["O governo propôs novas tarifas."], opinions: [] }, "pt");
  assert.match(c.sentence, /^0 de 1 afirmação\(ões\) factual\(is\).*\(política 1, comércio 1\): contadas, não analisadas\.$/);
  const plan = planBlocks({}, { marketClaims: 0, tokens: 0, outlet: null, author: null }, "pt");
  assert.equal(plan.news.reason, "o texto não tem números de mercado cripto, de protocolo DeFi nem token Solana");
  assert.match(synthesis(plan, { coverage: c, compliance: { interested: 0, promotional: 1, recommendations: 0, conflict: "not_declared" } }, "pt").lines[1], /^Bloco de compliance: conflito de interesse não declarado/);
  const comp = complianceBlock(prov(), POST, "pt");
  assert.equal(comp.rules.find((r) => r.rule === "AU4")!.name, "Recomendação de compra ou venda");
  const j = journalisticBlock([{ quote: "Choveu.", kind: "event" }] as never[], [], [], [], "pt");
  assert.match(j.facts[0].detail, /^O texto não dá fonte para esta afirmação\. Nenhum registro oficial/);
});
