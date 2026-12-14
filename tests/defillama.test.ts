// SIMULATED data (no network): 14/12/2026, DeFi protocol numbers from DefiLlama in FinaNews.
// Protocol list and daily values below are made up for the tests, not real DefiLlama records.
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkDefiClaims, findDefiClaims, mayHaveDefiNumbers, type DailyPoint, type DefiMetric } from "../src/lib/defillama/check";
import { buildReport } from "../src/lib/report/build";
import type { Extraction } from "../src/lib/claims/gemini";
import type { ProvenanceResult } from "../src/lib/provenance";

const PROTOCOLS = [{ name: "pump.fun", slug: "pump.fun" }, { name: "Raydium", slug: "raydium" }, { name: "Raydium CLMM", slug: "raydium-clmm" }, { name: "Jupiter", slug: "jupiter" }];

test("finder: protocol + metric word + $ amount + period, EN and PT; predictions, all-time and periodless flows skipped", () => {
  const c = findDefiClaims(
    [
      "Pump Fun's weekly trading volume fell to $1.2 billion.",
      "A receita da Raydium foi de US$ 3,5 milhões nas últimas 24 horas.",
      "Jupiter has a TVL of $2.4B.",
      "Raydium CLMM fees reached $800K yesterday.",
      "Pump Fun will hit $10 billion in volume this week.",
      "Pump Fun all-time revenue is $800 million.",
      "Raydium revenue was $5 million.",
      "SOL is at $200 on Raydium.",
    ].join(" "),
    PROTOCOLS,
  );
  assert.deepEqual(
    c.map((x) => [x.protocol.slug, x.metric, x.claimed_value, x.period_days]),
    [
      ["pump.fun", "dex_volume", 1.2e9, 7],
      ["raydium", "revenue", 3.5e6, 1],
      ["jupiter", "tvl", 2.4e9, null],
      ["raydium-clmm", "fees", 800e3, 1],
    ],
  );
  assert.equal(mayHaveDefiNumbers("Bitcoin hit $100,000."), false);
});

const days = (from: string, values: number[]): DailyPoint[] => values.map((value, i) => ({ date: new Date(Date.parse(from) + i * 86_400_000).toISOString().slice(0, 10), value }));
const FAKE: Record<string, DailyPoint[]> = {
  "dex_volume:pump.fun": days("2026-12-05", [150e6, 160e6, 170e6, 180e6, 170e6, 175e6, 185e6, 200e6, 90e6]), // last day incomplete
  "revenue:raydium": days("2026-12-12", [3.4e6, 3.6e6, 1e6]),
  "tvl:jupiter": days("2026-12-12", [2.3e9, 2.5e9]),
};
const series = async (m: DefiMetric, slug: string) => {
  const r = FAKE[`${m}:${slug}`];
  if (!r) throw new Error("HTTP 404");
  return r;
};

test("check: windows ending the day before and on the publication day; rounding and tolerance; failures inconclusive", async () => {
  const claims = findDefiClaims(
    "Pump Fun's weekly trading volume was $1.2 billion. A receita da Raydium foi de US$ 3,5 milhões nas últimas 24 horas. Jupiter has a TVL of $4B. Raydium CLMM fees reached $800K yesterday.",
    PROTOCOLS,
  );
  const r = await checkDefiClaims(claims, "2026-12-13T15:00:00Z", { series, lang: "pt" });
  assert.deepEqual(r.map((x) => x.verdict), ["confirmed", "confirmed", "inaccurate", "inconclusive"]);
  assert.equal(r[0].source_date, "2026-12-12"); // 7 full days up to 12/12 = 1,23 bi
  assert.equal(r[0].evidence_strength, "indicates");
  assert.match(r[1].detail, /DefiLlama/);
});

const nc = { status: "not_checked" as const, detail: "-" };
const provenance = {
  integrity: { alteration: { ...nc, sentences_not_found: [], numbers_not_found: [] }, earlier_sources: nc, ai_generation: nc, out_of_context: { ...nc, flags: [], model: null } },
  authorship: {
    author: { handle: null, status: "unknown", criterion: "-", official_handles: [] },
    sources: [], conflict_of_interest: { status: "not_declared", criterion: "-", disclosures: [] },
    byline: { status: "not_checked", detail: "-", structured_data_author: null, meta_author: null, url: null },
    statements: { status: "checked", detail: "-", attributed: [], opinions: [], facts: [{ quote: "Pump Fun's weekly trading volume was $1.2 billion.", kind: "number" }], model: "m" },
  },
  tokens: [], token_errors: [], data_sources: [], started_at: "2026-12-13T00:00:00.000Z", finished_at: "2026-12-13T00:00:01.000Z",
} as unknown as ProvenanceResult;
const extraction = { claims: [], rejected: [], warnings: [], model: "m", prompt_version: "p", extracted_at: "2026-12-13T00:00:00.000Z", cache_hit: false, not_checkable: [], context_flags: [] } as unknown as Extraction;

test("report: DeFi numbers run FinaNews, count in the summary and are not repeated as journalistic facts", async () => {
  const text = "Pump Fun's weekly trading volume was $1.2 billion.";
  const { report } = await buildReport({ text, author_handle: null, published_at: "2026-12-13T15:00:00Z", article_url: null }, extraction, [], provenance, {
    defiProtocols: async () => PROTOCOLS,
    defiCheck: (c, p, o) => checkDefiClaims(c, p, { ...o, series }),
    history: async () => ({ kind: "outlet", value: "-", earlier_reports: 0 }) as never,
    id: () => "00000000-0000-4000-8000-0000000000df",
  });
  assert.equal(report.steps.step4_blocks.plan.news.run, true);
  assert.equal(report.summary.claims_checked, 1);
  assert.equal(report.summary.confirmed, 1);
  assert.equal((report.steps as { step4_defi_block?: { claims: unknown[] } }).step4_defi_block?.claims.length, 1);
  assert.equal(report.steps.step4_journalistic_block?.facts.length ?? 0, 0);
  assert.doesNotMatch(JSON.stringify(report), /ruzament/i);
});

test("report: protocol list down never blocks the report", async () => {
  const { report } = await buildReport({ text: "Pump Fun's weekly trading volume was $1.2 billion.", author_handle: null, published_at: "2026-12-13T15:00:00Z", article_url: null }, extraction, [], provenance, {
    defiProtocols: async () => { throw new Error("down"); },
    history: async () => ({ kind: "outlet", value: "-", earlier_reports: 0 }) as never,
  });
  assert.equal(report.summary.claims_checked, 0);
});
