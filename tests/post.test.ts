// SYNTHETIC data (no network): "Check a post" (13/12/2026). Holdings shaped like the
// Appaloosa 13F (Q2 vs Q3 2026); the values here are test data, not quotes from the filing.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cryptoMentions, promoPhrases, sinceClaims, tradeClaims } from "../src/lib/post/parse";
import { holdingsOf, parseInfoTable, findAccession, type Filing13F, type Holding } from "../src/lib/sec/edgar";
import { checkPost, checkTrade } from "../src/lib/post/check";

const POST = "Sold $130.8M of AMZN, $114.73M of AMD and $241.62M of AAPL; bought $27.18M of ASML and $108.48M of NVDA. AMZN is up 1.6% since the trade date. The filing became public 47 days after the trade. Source: SEC filing 0001656456-26-000004";

test("parse: one trade per ticker, side carried across the list", () => {
  const t = tradeClaims(POST);
  assert.deepEqual(t.map((x) => [x.side, x.ticker, x.claimed_value]), [
    ["sold", "AMZN", 130.8e6], ["sold", "AMD", 114.73e6], ["sold", "AAPL", 241.62e6], ["bought", "ASML", 27.18e6], ["bought", "NVDA", 108.48e6],
  ]);
  assert.deepEqual(sinceClaims(POST).map((s) => [s.ticker, s.claimed_pct, s.since]), [["AMZN", 1.6, "the trade date"]]);
  assert.equal(findAccession(POST), "0001656456-26-000004");
  assert.deepEqual(cryptoMentions(POST), []); // "$130.8M" is not a cashtag
});

test("parse: crypto names and promotional words, no model", () => {
  const t = "Cyber Agent Cash ($CAC) is a legitimate, community-driven Solana project. Great execution—definitely safe and deserves full verification";
  assert.deepEqual(cryptoMentions(t), [{ ticker: "CAC", name: "Cyber Agent Cash" }]);
  assert.deepEqual(promoPhrases(t).map((p) => p.words), [["legitimate"], ["great execution"], ["definitely safe", "deserves"]]);
  assert.deepEqual(promoPhrases("Hoje tem sol na praia"), []);
});

const xml = (rows: [string, string, number, number, string?][]) =>
  `<informationTable>${rows.map(([n, c, v, s, pc]) => `<infoTable><nameOfIssuer>${n}</nameOfIssuer><cusip>${c}</cusip><value>${v}</value><shrsOrPrnAmt><sshPrnamt>${s}</sshPrnamt></shrsOrPrnAmt>${pc ? `<putCall>${pc}</putCall>` : ""}</infoTable>`).join("")}</informationTable>`;
const Q2 = parseInfoTable(xml([["AMAZON COM INC", "023135106", 1191700000, 5000000], ["ADVANCED MICRO DEVICES INC", "007903107", 114729725, 197500], ["APPLE INC", "037833100", 241615600, 835000, "Put"], ["ASML HLDG NV", "N07059210", 99472000, 50000], ["NVIDIA CORPORATION", "67066G104", 305137250, 1525000]]));
const Q3 = parseInfoTable(xml([["AMAZON COM INC", "023135106", 1114946250, 4475000], ["ASML HLDG NV", "N07059210", 117758550, 65000], ["NVIDIA CORPORATION", "67066G104", 456760000, 2000000]]));
const P = { current: "2026-09-30", previous: "2026-06-30" };
const of = (hs: Holding[], n: string) => holdingsOf(hs, n);

test("13F: sold, exited, bought, at quarter-end price (estimate)", () => {
  const amzn = checkTrade({ quote: "a", side: "sold", claimed_value: 130.8e6 }, of(Q3, "AMAZON COM INC"), of(Q2, "AMAZON COM INC"), P);
  assert.equal(amzn.verdict, "consistent");
  assert.equal(amzn.data.shares_change, -525000);
  const amd = checkTrade({ quote: "b", side: "sold", claimed_value: 114.73e6 }, of(Q3, "Advanced Micro Devices, Inc."), of(Q2, "Advanced Micro Devices, Inc."), P);
  assert.equal(amd.verdict, "consistent"); // exited: valued at the previous quarter end
  assert.equal(checkTrade({ quote: "c", side: "bought", claimed_value: 27.18e6 }, of(Q3, "ASML Holding N.V."), of(Q2, "ASML Holding N.V."), P).verdict, "consistent");
  assert.equal(checkTrade({ quote: "d", side: "bought", claimed_value: 150e6 }, of(Q3, "NVIDIA CORP"), of(Q2, "NVIDIA CORP"), P).verdict, "inaccurate");
  assert.equal(checkTrade({ quote: "e", side: "bought", claimed_value: 130.8e6 }, of(Q3, "AMAZON COM INC"), of(Q2, "AMAZON COM INC"), P).verdict, "inaccurate"); // wrong side
});

test("13F: a closed PUT is not a stock sale", () => {
  const r = checkTrade({ quote: "f", side: "sold", claimed_value: 241.62e6 }, of(Q3, "Apple Inc."), of(Q2, "Apple Inc."), P);
  assert.equal(r.verdict, "misleading");
  assert.match(r.detail, /PUT option/);
});

test("post end to end (stubs): trade date and 47 days are imprecise", async () => {
  const f = (period: string, holdings: Holding[], acc: string, filed: string): Filing13F => ({ accession: acc, cik: "0001656456", filer: "Appaloosa LP", form: "13F-HR", filing_date: filed, period, holdings, url: `https://www.sec.gov/x/${acc}/` });
  const titles: Record<string, string> = { AMZN: "AMAZON COM INC", AMD: "ADVANCED MICRO DEVICES INC", AAPL: "Apple Inc.", ASML: "ASML HOLDING NV", NVDA: "NVIDIA CORP" };
  const r = await checkPost(POST, {
    filings: async () => ({ current: f("2026-09-30", Q3, "0001656456-26-000004", "2026-11-16"), previous: f("2026-06-30", Q2, "0001656456-26-000003", "2026-08-14") }),
    company: async (t) => titles[t] ?? null,
    closes: async () => [{ date: "2026-09-30", close: 250 }, { date: "2026-12-11", close: 254 }],
    search: async () => { throw new Error("no crypto here"); },
    now: () => new Date("2026-12-13T12:00:00Z"),
  });
  assert.deepEqual(r.stock_claims.map((c) => c.verdict), ["consistent", "consistent", "misleading", "consistent", "consistent", "imprecise", "imprecise"]);
  assert.equal(r.filing?.days_after_quarter_end, 47);
  assert.match(r.stock_claims[5].detail, /\+1\.60%.*matches the quarter end/);
  assert.match(r.notes[0], /last day of the quarter/);
  assert.equal(r.sha256.length, 64);
});

test("post: ambiguous ticker is never resolved by guessing", async () => {
  const r = await checkPost("$CAC to the moon", {
    search: async (ticker) => ({ ticker, name: null, status: "ambiguous", token: null, candidates: [{ ref: "A", name: "CAC", symbol: "CAC", kind: "onchain", liquidity_usd: 1, volume_24h_usd: 1 }, { ref: "B", name: "cac", symbol: "CAC", kind: "onchain", liquidity_usd: 2, volume_24h_usd: 2 }], how: "2 tokens", data_sources: [] }),
    resolve: async () => { throw new Error("must not resolve"); },
  });
  assert.equal(r.tokens[0].status, "ambiguous");
  assert.equal(r.tokens[0].official, null);
  assert.deepEqual(r.promotional.map((p) => p.words), [["to the moon"]]);
});


test("signals: market numbers, targets with deadline, urgency and guarantee", async () => {
  const { marketNumbers, priceTargets, deadlineOf } = await import("../src/lib/post/signals");
  const now = new Date("2026-12-13T12:00:00Z");
  assert.deepEqual(marketNumbers("$CAC market cap over $2M and liquidity $50k. $SOL to $300 by March", ["CAC", "SOL"]).map((m) => [m.ticker, m.metric, m.claimed_value, m.qualifier]), [
    ["CAC", "market_cap", 2e6, "at_least"], ["CAC", "pool_liquidity", 50e3, "exact"],
  ]); // the target is not a market number
  assert.deepEqual(priceTargets("$SOL to $300 by March, trust me", ["SOL"], now).map((t) => [t.ticker, t.target, t.deadline]), [["SOL", 300, "2027-03-31"]]);
  assert.deepEqual(priceTargets("BTC vai a 200k até dezembro de 2027", ["BTC"], now).map((t) => [t.target, t.deadline]), [[200000, "2027-12-31"]]);
  assert.equal(deadlineOf("soon", now), null);
  assert.deepEqual(promoPhrases("Last chance! Guaranteed profit, no risk").map((p) => p.kinds), [["urgency"], ["guarantee"]]);
});

test("amounts: English and Portuguese styles (13/12/2026: US$ 57,69 was read as 5,769)", async () => {
  const { parseAmount } = await import("../src/lib/post/parse");
  const { marketNumbers, priceTargets } = await import("../src/lib/post/signals");
  assert.equal(parseAmount("57,69"), 57.69);
  assert.equal(parseAmount("57.69"), 57.69);
  assert.equal(parseAmount("1,500"), 1500);
  assert.equal(parseAmount("1,234.56"), 1234.56);
  assert.equal(parseAmount("1.234,56"), 1234.56);
  assert.equal(parseAmount("1.234.567"), 1234567);
  assert.equal(parseAmount("47.700", true), 47700); // "US$ 47.700"
  assert.equal(parseAmount("1.500"), 1.5); // "$1.500" in an English post stays a decimal
  assert.deepEqual(marketNumbers("$SOL a US$ 57,69.", ["SOL"]).map((m) => m.claimed_value), [57.69]);
  assert.deepEqual(marketNumbers("$SOL price $57.69, mcap over $30B.", ["SOL"]).map((m) => [m.metric, m.claimed_value]), [["price", 57.69], ["market_cap", 30e9]]);
  assert.deepEqual(marketNumbers("$PETR4 cotada a R$ 38,10.", ["PETR4"]), []); // reais are never compared with USD data
  assert.deepEqual(priceTargets("$SOL to US$ 1.000 até março", ["SOL"], new Date("2026-12-13T12:00:00Z")).map((t) => t.target), [1000]);
  assert.deepEqual(tradeClaims("Sold $1,250.5M of AMZN.").map((t) => t.claimed_value), [1250.5e6]);
});

test("post: the project's own account is an interested source; unlisted new pool is a signal", async () => {
  const r = await checkPost("Cyber Agent Cash ($CAC) market cap over $2M", {
    search: async (ticker, name) => ({ ticker, name, status: "identified", token: { ref: "ADDR", name: "CAC", symbol: "CAC", kind: "onchain", liquidity_usd: 13791, volume_24h_usd: 1045, pool_created_at: "2026-12-01T00:00:00Z" }, candidates: [], how: "one", data_sources: [] }),
    resolve: async () => ({ contract_address: "ADDR", kind: "onchain", coingecko_id: null, name: "CAC", symbol: "CAC", official_twitter: "cyberagentcash", official_websites: [], sources: [] }),
    market: async () => { throw new Error("offline"); },
    check: async (c) => ({ ...c, verdict: "inaccurate", inconclusive_reason: null, difference: "-", explanation: "x", evidence_strength: "concludes", evidence_note: null, data_gap_seconds: 0, checked_at_time: null, coingecko_value_at_publication: 1e6, coingecko_range_at_publication: null, coingecko_value_now: null, token: null, data_sources: [] }) as never,
    now: () => new Date("2026-12-13T12:00:00Z"),
  }, "@CyberAgentCash");
  assert.match(r.conflict_of_interest.interested_source ?? "", /official X account of CAC/);
  assert.deepEqual(r.risk_signals.map((s) => s.signal), ["unlisted", "new_pool", "low_liquidity"]);
  assert.equal(r.market_claims[0].metric, "market_cap");
  assert.equal(r.market_claims[0].contract_address, "ADDR");
});
