// SYNTHETIC data (no network): short pasted comments (13/12/2026, "BTC vai a 200k").
import { test } from "node:test";
import assert from "node:assert/strict";
import { citedSource, predictionContext, tokenRefIn } from "../src/lib/check/prediction";
import type { MarketSnapshot } from "../src/lib/coingecko/market";

const snap = (price: number | null): MarketSnapshot => ({
  token: { contract_address: null, kind: "coin", coingecko_id: "bitcoin", name: "Bitcoin", symbol: "btc", official_twitter: null, official_websites: [], sources: [] },
  requested_at: "2026-12-13T12:00:00.000Z", data_path: "coin_history", pool_address: null,
  metrics: { price: price === null ? null : { value: price, gap_seconds: 30, observed_at: "2026-12-13T11:59:30.000Z" }, market_cap: null, volume_24h: null, pool_liquidity: null },
  unavailable: {}, sources: [{ endpoint: "/coins/bitcoin/market_chart/range", queried_at: "2026-12-13T12:00:01.000Z" }],
});
const now = new Date("2026-12-13T12:00:00.000Z");

test("token in a comment: ticker, cashtag or name; ordinary words are not tokens", () => {
  assert.equal(tokenRefIn("BTC vai a 200k"), "coingecko:bitcoin");
  assert.equal(tokenRefIn("$sol to the moon"), "coingecko:solana");
  assert.equal(tokenRefIn("bitcoin vai explodir"), "coingecko:bitcoin");
  assert.equal(tokenRefIn("hoje tem sol e praia"), null); // "sol" = sun
  assert.equal(tokenRefIn("BTC e ETH vão subir"), null); // two tokens: no single price
  assert.equal(tokenRefIn("$JUP will 10x", (m) => (m === "JUP" ? "JUPaddr" : null)), "JUPaddr");
  assert.equal(tokenRefIn("$JUP will 10x"), null); // no known address: not guessed
});

test("source cited: link or phrase, copied from the text", () => {
  assert.equal(citedSource("BTC a 200k, fonte: Bloomberg"), "fonte: Bloomberg");
  assert.match(citedSource("see https://x.com/a/1 BTC 200k") ?? "", /^https:\/\/x\.com/);
  assert.equal(citedSource("BTC vai a 200k, anota aí"), null);
});

test("prediction: marked as such, CoinGecko price now, no source", async () => {
  const ctx = await predictionContext({ quote: "BTC vai a 200k", reason: "opinion_or_prediction" }, "BTC vai a 200k", () => null, { market: async () => snap(91234.5), now });
  assert.equal(ctx?.price_now_usd, 91234.5);
  assert.equal(ctx?.price_at, now.toISOString());
  assert.equal(ctx?.source_cited, false);
  assert.match(ctx?.text ?? "", /cannot be confirmed or denied today.*BTC price on CoinGecko.*\$91,234\.5.*cites no source/);
  assert.equal(ctx?.data_sources.length, 1);
});

test("prediction without a token: no price invented, no CoinGecko call", async () => {
  let called = false;
  const ctx = await predictionContext({ quote: "this coin will 100x", reason: "opinion_or_prediction" }, "this coin will 100x", () => null, { market: async () => { called = true; return snap(1); }, now });
  assert.equal(called, false);
  assert.equal(ctx?.price_now_usd, null);
  assert.match(ctx?.text ?? "", /no price is shown/);
});

test("non-numeric facts get no prediction context", async () => {
  assert.equal(await predictionContext({ quote: "listed on Binance", reason: "non_numeric_fact" }, "x", () => null, { market: async () => snap(1), now }), null);
});

test("source phrase keeps a few words of who is cited", () => {
  assert.equal(citedSource("SOL vai pra 500 dólares, segundo a análise do @fulano"), "segundo a análise do @fulano");
});
