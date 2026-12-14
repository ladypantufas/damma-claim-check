// SYNTHETIC data (no network): public report in two pages, method never in the JSON (14/12/2026).
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildReport } from "../src/lib/report/build";
import { langOf, outsideItems, headline, keepInMind } from "../src/lib/report/view";
import type { Extraction } from "../src/lib/claims/gemini";
import type { ProvenanceResult } from "../src/lib/provenance";
import type { CheckedClaim } from "../src/lib/check/engine";

const claim = { id: "c1", quote: "JUP rose 12% in 24h", token_mention: "JUP", contract_address: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", metric: "price_change_pct" as const, claimed_value: 12, qualifier: "exact" as const, unit: "percent" as const, period: "24h", claim_time: null };
const extraction: Extraction = {
  claims: [{ ...claim, claimed_value: 15 }], rejected: [], warnings: [], model: "test-model", prompt_version: "abc", extracted_at: "2026-12-12T00:00:00.000Z", cache_hit: false,
  not_checkable: [{ quote: "JUP will 10x", reason: "opinion_or_prediction" }],
  context_flags: [{ quote: "This proves it", reason: "unsupported_conclusion" }],
};
const nc = { status: "not_checked" as const, detail: "-" };
const provenance: ProvenanceResult = {
  integrity: { alteration: { ...nc, sentences_not_found: [], numbers_not_found: [] }, earlier_sources: nc, ai_generation: nc, out_of_context: { ...nc, flags: [], model: null } },
  authorship: {
    author: { handle: null, status: "unknown", criterion: "No author handle was given.", official_handles: [] },
    sources: [], conflict_of_interest: { status: "not_declared", criterion: "-", disclosures: [] },
    byline: { status: "not_checked", detail: "-", structured_data_author: null, meta_author: null, url: null },
    statements: { status: "checked", detail: "-", attributed: [], opinions: ["JUP will 10x", "Best project ever."], model: "m" },
  },
  tokens: [], token_errors: [], data_sources: [], started_at: "2026-12-12T00:00:00.000Z", finished_at: "2026-12-12T00:00:01.000Z",
};

const checked = { ...claim, verdict: "confirmed", inconclusive_reason: null, difference: null, explanation: "ok", evidence_strength: "concludes", evidence_note: null, data_gap_seconds: 60,
  checked_at_time: null, coingecko_value_at_publication: 11.5, coingecko_range_at_publication: null, coingecko_value_now: null, token: null, data_sources: [] } as unknown as CheckedClaim;
const build = (text: string) => buildReport({ text, author_handle: null, published_at: "2026-12-11T00:00:00Z", article_url: null }, extraction, [claim], provenance,
  { prediction: async () => null, check: async () => checked, id: () => "00000000-0000-4000-8000-000000000000" });

test("the report JSON carries no method text", async () => {
  const r = await build("x");
  assert.equal("method" in r.report, false);
  assert.doesNotMatch(JSON.stringify(r.report), /Step 1: two language models/);
});

test("page texts follow the language of the content; old reports without language read as English", async () => {
  const pt = await build("O preço do token subiu muito para os investidores que não venderam na semana.");
  assert.equal(langOf(pt.report), "pt");
  assert.match(headline(pt.report).text, /de 1 número de mercado batem/);
  assert.ok(keepInMind(pt.report).some((n) => /O texto não diz/.test(n)));
  const old = { ...pt.report } as Record<string, unknown>;
  delete old.language;
  assert.equal(langOf(old as unknown as typeof pt.report), "en");
});

test("page 2 lists each quote once", async () => {
  const r = (await build("x")).report;
  const quote = r.steps.step4_news_block.not_checkable[0].quote;
  r.steps.step4_blocks.coverage!.outside_blocks.items.push({ quote, topics: ["other"] });
  const items = outsideItems(r);
  assert.equal(items.count, items.outsideBlocks.length + items.noRecord.length + items.notCheckable.length);
  assert.equal(items.notCheckable.some((n) => n.quote === quote), false); // already listed outside the blocks
});

import type { PostReport } from "../src/lib/post/check";
test("text or post: the post check joins FinaNews and the summary, without repeating a number", async () => {
  const post = {
    report_id: "22222222-2222-4222-8222-222222222222", version: "damma-postcheck-v3", author_handle: null, created_at: "2026-12-14T10:00:00.000Z", text: "x",
    filing: null, tokens: [], links: [], promotional: [], targets: [], risk_signals: [], notes: [], data_sources: [], sha256: "0",
    conflict_of_interest: { status: "not_declared", criterion: "-", disclosures: [], interested_source: null },
    stock_claims: [],
    br_bonds: [
      { quote: "Tesouro IPCA+ 2032 a 6,35%", verdict: "inaccurate", detail: "-", data: {} },
      { quote: "break-even de 5%", verdict: "imprecise", detail: "-", data: {} },
    ],
    market_claims: [{ ...checked, id: "m1" }, { ...checked, id: "m2", quote: "SOL at $200", verdict: "confirmed" }],
  } as unknown as PostReport;
  const r = (await buildReport({ text: "x", author_handle: null, published_at: "2026-12-14T10:00:00.000Z", article_url: null, post_report_id: post.report_id, published_at_source: "check_time" }, extraction, [claim], provenance,
    { prediction: async () => null, check: async () => checked, post })).report;
  const pc = r.steps.step4_post_checks!;
  assert.equal(pc.br_bonds.length, 2);
  assert.deepEqual(pc.market_claims.map((c) => c.id), ["m2"]); // m1 repeats the News block's quote
  assert.equal(r.summary.claims_checked, 4); // 1 News + 2 Tesouro + 1 post token
  assert.equal(r.summary.confirmed, 2);
  assert.equal(r.summary.inaccurate, 1);
  assert.equal(r.summary.imprecise_or_misleading, 1);
  assert.equal(headline(r).tone, "warn");
  assert.ok(keepInMind(r).some((n) => /no publication time/.test(n)));
});
