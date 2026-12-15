// SYNTHETIC data (no network) for the report (DAMMA step 6).
import { test } from "node:test";
import assert from "node:assert/strict";
import { canonicalJson, sha256Hex } from "../src/lib/report/canonical";
import { buildReport } from "../src/lib/report/build";
import type { Extraction } from "../src/lib/claims/gemini";
import type { ProvenanceResult } from "../src/lib/provenance";
import type { CheckedClaim } from "../src/lib/check/engine";

test("canonical JSON: sorted keys, no spaces, undefined dropped", () => {
  assert.equal(canonicalJson({ b: 1, a: [true, null, "x"], c: undefined, d: { z: 0.1, y: -2 } }), '{"a":[true,null,"x"],"b":1,"d":{"y":-2,"z":0.1}}');
  assert.equal(sha256Hex(""), "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
});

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

test("report: steps in order, edits in review recorded, hash matches canonical JSON", async () => {
  const checked = { ...claim, verdict: "confirmed", inconclusive_reason: null, difference: "+0.5 pp", explanation: "ok", evidence_strength: "concludes", evidence_note: null, data_gap_seconds: 60,
    checked_at_time: null, coingecko_value_at_publication: 11.5, coingecko_range_at_publication: null, coingecko_value_now: null, token: null, data_sources: [] } as CheckedClaim;
  const t = new Date("2026-12-12T01:00:00.000Z");
  const r = await buildReport({ text: "x", author_handle: null, published_at: "2026-12-11T00:00:00Z", article_url: null }, extraction, [claim], provenance,
    { prediction: async () => null, check: async () => checked, now: () => t, id: () => "00000000-0000-4000-8000-000000000000" });
  assert.deepEqual(Object.keys(r.report.steps), ["step1_extraction", "step2_alterations", "step3_sources_and_authors", "step4_blocks", "step4_br_market_block", "step4_journalistic_block", "step4_reputational_block", "step4_compliance_block", "step4_authors", "step4_news_block", "step5_cross_check"]);
  assert.equal(r.report.steps.step1_extraction.claims_edited_in_review, 1); // 15 -> 12
  assert.equal(r.report.summary.confirmed, 1);
  assert.equal(r.report.summary.flags, 1);
  assert.equal(r.report.steps.step4_news_block.not_checkable[0].reason, "opinion_or_prediction");
  assert.deepEqual(r.report.steps.step4_news_block.not_checkable.map((n) => n.quote), ["JUP will 10x", "Best project ever."]); // merged, no duplicate
  assert.equal(r.sha256, sha256Hex(canonicalJson(JSON.parse(JSON.stringify(r.report)))));
  assert.match(r.report.disclaimer, /Not investment advice/);
  assert.equal(r.report.steps.step4_blocks.run, "news+journalistic+compliance"); // no link or author: reputational does not run
  assert.match(r.report.steps.step4_blocks.synthesis.lines[0], /^Coverage: 1 of 1 factual statement\(s\) are resolved/);
  assert.match(r.report.steps.step4_blocks.synthesis.lines[1], /^News block: 1 market claim/);
});

test("report: blocks combine; reputational snapshot; a block switched off does not run", async () => {
  const checked = { ...claim, verdict: "confirmed", evidence_strength: "concludes", data_sources: [] } as unknown as CheckedClaim;
  const history = async (kind: "outlet" | "author", value: string) => ({ kind, value, earlier_reports: 2, claims_checked: 3, verdicts: { confirmed: 3 } });
  const input = { text: "x", author_handle: "@a", published_at: "2026-12-11T00:00:00Z", article_url: "https://news.example.com/p" };
  const all = await buildReport(input, extraction, [claim], provenance, { prediction: async () => null, check: async () => checked, history });
  assert.equal(all.report.steps.step4_blocks.run, "news+journalistic+reputational+compliance");
  assert.equal(all.report.steps.step4_reputational_block?.records.length, 2);
  assert.match(all.report.steps.step4_blocks.synthesis.how_they_complement, /one does not change another/);
  const off = await buildReport({ ...input, blocks: { news: false, reputational: false } }, extraction, [claim], provenance, { prediction: async () => null, check: async () => checked, history });
  assert.equal(off.report.steps.step4_blocks.run, "journalistic+compliance");
  assert.equal(off.report.steps.step5_cross_check.claims.length, 0);
  assert.equal(off.report.steps.step4_reputational_block, null);
});

import { reviewChanges } from "../src/lib/claims/review";
test("review: claims sharing one quote are matched by value; added address is not an edit", () => {
  const a = { ...claim, contract_address: null, claimed_value: 17.5 };
  const b = { ...claim, contract_address: null, claimed_value: 23, period: "7d" };
  assert.deepEqual(reviewChanges({ ...b, contract_address: "X" }, [a, b]), { edited: false, address_added: true, found_by: [] });
  assert.deepEqual(reviewChanges({ ...b, claimed_value: 25 }, [a, b]), { edited: true, address_added: false, found_by: [] });
});

test("summary counts every block that checks numbers (News + Brazilian market)", async () => {
  const checked = { ...claim, verdict: "confirmed", inconclusive_reason: null, difference: "+0.5 pp", explanation: "ok", evidence_strength: "concludes", evidence_note: null, data_gap_seconds: 60,
    checked_at_time: null, coingecko_value_at_publication: 11.5, coingecko_range_at_publication: null, coingecko_value_now: null, token: null, data_sources: [] } as CheckedClaim;
  const br = async () => [
    { quote: "a", metric: "weekly_change_pct", asset: "NATU3", claimed_value: 3.99, verdict: "confirmed", source_value: 3.99, evidence_strength: "indicates", detail: "-", data_source: "brapi.dev" },
    { quote: "b", metric: "weekly_change_pct", asset: "VIVT3", claimed_value: 0.9, verdict: "differs_from_cited_source", source_value: 1.07, evidence_strength: "indicates", detail: "-", data_source: "brapi.dev" },
    { quote: "c", metric: "index_points", asset: "^BVSP", claimed_value: 164174.38, verdict: "inaccurate", source_value: 165174.38, evidence_strength: "concludes", detail: "-", data_source: "brapi.dev" },
  ] as Awaited<ReturnType<typeof import("../src/lib/market-br/check").checkBrClaims>>;
  const r = await buildReport({ text: "O Ibovespa caiu 3% na semana, com 164.174,38 pontos.", author_handle: null, published_at: "2026-12-12T15:00:00Z", article_url: null }, extraction, [claim], provenance,
    { prediction: async () => null, check: async () => checked, brCheck: br, now: () => new Date("2026-12-12T16:00:00Z"), id: () => "00000000-0000-4000-8000-000000000001" });
  const s = r.report.summary;
  assert.equal(s.claims_checked, 4);
  assert.equal(s.confirmed, 2);
  assert.equal(s.inaccurate, 1);
  assert.equal(s.differs_from_cited_source, 1);
  assert.equal(s.by_block.news.checked, 1);
  assert.equal(s.by_block.br_market?.checked, 3);
});
