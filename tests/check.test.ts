// SYNTHETIC cases (invented numbers) to test the rules only.
// The real test base (guide section 9) comes from the team.
import { test } from "node:test";
import assert from "node:assert/strict";
import { classify, checkClaim } from "../src/lib/check/engine";
import type { Claim } from "../src/lib/claims/schema";
import type { MarketSnapshot } from "../src/lib/coingecko/market";
import { CoinGeckoError } from "../src/lib/coingecko/client";

const ok = (value: number, gap = 600) => ({ value, gap_seconds: gap });

test("price within 2% is confirmed", () => assert.equal(classify("price", 1.01, ok(1)).verdict, "confirmed"));
test("price just outside 2% is inaccurate, never overstated", () => {
  assert.equal(classify("price", 1.03, ok(1)).verdict, "inaccurate");
  assert.equal(classify("price", 0.5, ok(1)).verdict, "inaccurate");
});
test("price change within 3 pp is confirmed", () => assert.equal(classify("price_change_pct", 35, ok(32.5)).verdict, "confirmed"));
test("bigger rise than real is overstated", () => {
  const r = classify("price_change_pct", 300, ok(40));
  assert.equal(r.verdict, "overstated");
  assert.equal(r.difference, "+260.0 pp");
});
test("bigger fall than real is overstated", () => assert.equal(classify("price_change_pct", -50, ok(-20)).verdict, "overstated"));
test("smaller rise than real is inaccurate", () => assert.equal(classify("price_change_pct", 10, ok(40)).verdict, "inaccurate"));
test("said up, went down: inaccurate", () => assert.equal(classify("price_change_pct", 20, ok(-5)).verdict, "inaccurate"));
test("market cap bigger than real is overstated", () => assert.equal(classify("market_cap", 2e9, ok(1e9)).verdict, "overstated"));
test("market cap smaller than real is inaccurate", () => assert.equal(classify("market_cap", 5e8, ok(1e9)).verdict, "inaccurate"));
test("volume within 15% is confirmed", () => assert.equal(classify("volume_24h", 1.14e6, ok(1e6)).verdict, "confirmed"));
test("liquidity inflated is overstated", () => assert.equal(classify("pool_liquidity", 5e6, ok(1e6)).verdict, "overstated"));
test("no data: inconclusive no_data_for_period", () => {
  const r = classify("price", 1, null);
  assert.equal(r.verdict, "inconclusive");
  assert.equal(r.inconclusive_reason, "no_data_for_period");
});
test("data point too far from claim time: low_granularity", () => {
  const r = classify("price", 1, ok(1, 3 * 3600));
  assert.equal(r.inconclusive_reason, "low_granularity");
});

// ---------- checkClaim with a fake market ----------

const ADDR = "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN";
const claim = (over: Partial<Claim>): Claim => ({
  id: "c1", quote: "q", token_mention: "JUP", contract_address: ADDR, metric: "price",
  claimed_value: 1, unit: "USD", period: null, claim_time: null, ...over,
});

function fakeMarket(priceAt: (t: number) => number | null, extra: Partial<MarketSnapshot> = {}) {
  const calls: string[] = [];
  const fn = async (address: string, at: Date): Promise<MarketSnapshot> => {
    calls.push(at.toISOString());
    const p = priceAt(at.getTime());
    return {
      token: { contract_address: address, kind: "coin", coingecko_id: "jupiter", name: "Jupiter", symbol: "jup", official_twitter: null, official_websites: [], sources: [] },
      requested_at: at.toISOString(),
      data_path: "coin_history",
      pool_address: null,
      metrics: {
        price: p === null ? null : { value: p, observed_at: at.toISOString(), gap_seconds: 300 },
        market_cap: null, volume_24h: null, pool_liquidity: null,
      },
      unavailable: p === null ? { price: "no_data_for_period" } : {},
      sources: [{ endpoint: "/fake", queried_at: "2026-12-12T00:00:00Z" }],
      ...extra,
    };
  };
  return { fn, calls };
}

const T = "2026-12-01T14:00:00Z";
const NOW = new Date("2026-12-12T12:00:00Z");

test("no contract address: ambiguous_token, no API call", async () => {
  const m = fakeMarket(() => 1);
  const r = await checkClaim(claim({ contract_address: null }), T, { market: m.fn, now: NOW });
  assert.equal(r.inconclusive_reason, "ambiguous_token");
  assert.equal(m.calls.length, 0);
});
test("no time anywhere: missing_time", async () => {
  const r = await checkClaim(claim({}), null, { market: fakeMarket(() => 1).fn, now: NOW });
  assert.equal(r.inconclusive_reason, "missing_time");
});
test("claim_time wins over published_at", async () => {
  const m = fakeMarket(() => 1);
  await checkClaim(claim({ claim_time: "2026-12-02T10:00:00Z" }), T, { market: m.fn, now: NOW });
  assert.equal(m.calls[0], "2026-12-02T10:00:00.000Z");
});
test("price checked at publication time, now shown for context", async () => {
  const m = fakeMarket((t) => (t === Date.parse(T) ? 0.8 : 1.2));
  const r = await checkClaim(claim({ claimed_value: 0.81 }), T, { market: m.fn, now: NOW });
  assert.equal(r.verdict, "confirmed");
  assert.equal(r.coingecko_value_at_publication, 0.8);
  assert.equal(r.coingecko_value_now, 1.2);
});
test("24h change uses price 24h before", async () => {
  const at = Date.parse(T);
  const m = fakeMarket((t) => (t === at ? 1.4 : t === at - 86400e3 ? 1.0 : null));
  const r = await checkClaim(claim({ metric: "price_change_pct", unit: "percent", claimed_value: 300, period: "24h" }), T, { market: m.fn, now: NOW });
  assert.equal(r.verdict, "overstated");
  assert.ok(Math.abs((r.coingecko_value_at_publication ?? 0) - 40) < 1e-9);
});
test("change without period: inconclusive", async () => {
  const r = await checkClaim(claim({ metric: "price_change_pct", unit: "percent", claimed_value: 30 }), T, { market: fakeMarket(() => 1).fn, now: NOW });
  assert.equal(r.verdict, "inconclusive");
  assert.equal(r.inconclusive_reason, "missing_period");
});
test("market cap of onchain-only token: metric_unavailable", async () => {
  const m = fakeMarket(() => 1, { unavailable: { market_cap: "metric_unavailable" } });
  const r = await checkClaim(claim({ metric: "market_cap", claimed_value: 1e9 }), T, { market: m.fn, now: NOW });
  assert.equal(r.inconclusive_reason, "metric_unavailable");
});
test("unknown contract on CoinGecko: ambiguous_token", async () => {
  const market = async () => { throw new CoinGeckoError("not_found", "/coins", 404, "x"); };
  const r = await checkClaim(claim({}), T, { market, now: NOW });
  assert.equal(r.inconclusive_reason, "ambiguous_token");
});
test("rate limit is not hidden as a verdict", async () => {
  const market = async () => { throw new CoinGeckoError("rate_limited", "/coins", 429, "x"); };
  await assert.rejects(checkClaim(claim({}), T, { market, now: NOW }));
});

// ---------- Qualifiers and price range ----------
// Numbers below come from the first real run (12/12/2026, CoinGecko data for
// real headlines). They guard against the three false accusations found there.

test("'RAY up over 21%' with real +24.8%: confirmed (minimum)", () => {
  assert.equal(classify("price_change_pct", 21, ok(24.78), "at_least").verdict, "confirmed");
  assert.equal(classify("price_change_pct", 21, ok(24.78)).verdict, "inaccurate"); // old reading, kept as exact
});
test("'TRUMP up over 25%' with real +48.6%: confirmed (minimum)", () =>
  assert.equal(classify("price_change_pct", 25, ok(48.58), "at_least").verdict, "confirmed"));
test("'over 40%' with real +20%: overstated", () =>
  assert.equal(classify("price_change_pct", 40, ok(20), "at_least").verdict, "overstated"));
test("'over 20%' but price fell: inaccurate", () =>
  assert.equal(classify("price_change_pct", 20, ok(-25), "at_least").verdict, "inaccurate"));
test("'falls over 20%' with real -45%: confirmed", () =>
  assert.equal(classify("price_change_pct", -20, ok(-45), "at_least").verdict, "confirmed"));
test("'under 5%' with real +12%: inaccurate, never overstated", () =>
  assert.equal(classify("price_change_pct", 5, ok(12), "at_most").verdict, "inaccurate"));
test("'TRUMP clears $1' with hour range 0.86 to 1.097: confirmed", () => {
  const r = classify("price", 1, { value: 0.9417, gap_seconds: 600, range: { low: 0.8587, high: 1.097 } }, "at_least");
  assert.equal(r.verdict, "confirmed");
  assert.match(r.explanation, /range/);
});
test("exact price inside the hour range: confirmed even if far from closest point", () =>
  assert.equal(classify("price", 1, { value: 0.9417, gap_seconds: 600, range: { low: 0.8587, high: 1.097 } }).verdict, "confirmed"));
test("exact price above the whole range: inaccurate, difference vs high", () => {
  const r = classify("price", 1.5, { value: 0.94, gap_seconds: 600, range: { low: 0.86, high: 1.1 } });
  assert.equal(r.verdict, "inaccurate");
  assert.equal(r.difference, "+36.4%");
});
test("'market cap over $2B' with real $1B: overstated", () =>
  assert.equal(classify("market_cap", 2e9, ok(1e9), "at_least").verdict, "overstated"));
test("'volume under $1M' with real $5M: inaccurate", () =>
  assert.equal(classify("volume_24h", 1e6, ok(5e6), "at_most").verdict, "differs_from_coingecko"));
test("volume outside tolerance is never overstated or inaccurate", () => {
  assert.equal(classify("volume_24h", 2e6, ok(1e6)).verdict, "differs_from_coingecko");
  assert.equal(classify("volume_24h", 0.5e6, ok(1e6)).verdict, "differs_from_coingecko");
});
test("approximate behaves like exact", () =>
  assert.equal(classify("price_change_pct", 5, ok(4.2), "approximate").verdict, "confirmed"));

import { evidenceStrength } from "../src/lib/check/engine";
test("evidence: close single point concludes, range or volume only indicates", () => {
  assert.equal(evidenceStrength("confirmed", { value: 1, gap_seconds: 60 }, "price"), "concludes");
  assert.equal(evidenceStrength("confirmed", { value: 1, gap_seconds: 60, range: { low: 1, high: 1 } }, "price"), "indicates");
  assert.equal(evidenceStrength("confirmed", { value: 1, gap_seconds: 3600 }, "market_cap"), "indicates");
  assert.equal(evidenceStrength("inaccurate", { value: 1, gap_seconds: 60 }, "volume_24h"), "indicates");
  assert.equal(evidenceStrength("confirmed", { value: 1, gap_seconds: 60 }, "pool_liquidity"), "indicates");
  assert.equal(evidenceStrength("inconclusive", { value: 1, gap_seconds: 60 }, "price"), null);
});

import { priceRole, classifyPriceEvent, countTouches } from "../src/lib/check/engine";
test("price role: past move, chart level, or price at publication", () => {
  assert.equal(priceRole("pulling back towards $0.2411"), "event");
  assert.equal(priceRole("price reached above the $0.25-price level"), "event");
  assert.equal(priceRole("leaving the $0.2337-level immediately beneath the recent daily move"), "level_analysis");
  assert.equal(priceRole("O preço testa o suporte de US$ 0,23"), "level_analysis");
  assert.equal(priceRole("to $0.2383"), null);
});
test("past move is checked against the period's range, only indicates", () => {
  const w = { low: 0.2, high: 0.26, days: 7 };
  assert.equal(classifyPriceEvent(0.2411, w).verdict, "confirmed");
  assert.equal(classifyPriceEvent(0.3, w).verdict, "inaccurate");
  assert.equal(classifyPriceEvent(0.3, null).verdict, "inconclusive");
});
test("touches count days within tolerance of the level", () => {
  const c = [
    { start: 0, low: 0.229, high: 0.235 }, // touches 0.2337
    { start: 3600, low: 0.2355, high: 0.24 }, // within 1%: 0.2337*1.01 = 0.2360
    { start: 86400, low: 0.25, high: 0.26 }, // no
    { start: 2 * 86400, low: 0.23, high: 0.234 }, // touches
  ];
  assert.deepEqual(countTouches(c, 0.2337), { touch_days: 2, touch_hours: 3 });
});
test("price role reads only the clause around each number", () => {
  const q = "Notably, the token’s price reached above the $0.25-price level before pulling back towards $0.2411, leaving the $0.2337-level immediately beneath the recent daily move.";
  assert.equal(priceRole(q, 0.25), "event");
  assert.equal(priceRole(q, 0.2411), "event");
  assert.equal(priceRole(q, 0.2337), "level_analysis");
  assert.equal(priceRole("Dogwifhat ($WIF) climbed 17.5% in 24 hours to $0.2383, bringing its seven-day gain to 23%.", 0.2383), null);
});
