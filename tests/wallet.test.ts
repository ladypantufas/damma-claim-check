// Demo wallet (13/12/2026): @damma detection, link choice and the short reply.
// The post report below is SYNTHETIC (shape only, no network).
import { test } from "node:test";
import assert from "node:assert/strict";
import { FEED, callsDamma, linkOf } from "../src/lib/wallet/feed";
import { postSummary } from "../src/lib/wallet/summary";
import { accountUrl } from "../src/lib/wallet/run";

test("callsDamma: @damma as a word, any case; not inside other handles or emails", () => {
  assert.ok(callsDamma("@damma"));
  assert.ok(callsDamma("is this true? @DAMMA please"));
  assert.ok(!callsDamma("@dammafan said so"));
  assert.ok(!callsDamma("me@damma.ai"));
  assert.ok(!callsDamma("damma check"));
});

test("linkOf: shared link first, else first URL in the text, trailing punctuation removed", () => {
  assert.equal(linkOf({ text: "x", link: "https://a.com/b" }), "https://a.com/b");
  assert.equal(linkOf({ text: "see https://a.com/b.", link: null }), "https://a.com/b");
  assert.equal(linkOf({ text: "no link", link: null }), null);
});

test("feed: every captured post links to its original Farcaster cast", () => {
  assert.ok(FEED.length >= 6);
  for (const p of FEED) assert.match(p.cast_url, /^https:\/\/farcaster\.xyz\/[^/]+\/0x[0-9a-f]{8}$/);
  assert.equal(new Set(FEED.map((p) => p.id)).size, FEED.length);
});

const empty = { stock_claims: [], market_claims: [], tokens: [], targets: [], promotional: [], risk_signals: [], links: [] };

test("postSummary: nothing checkable says so, opinions are not rated", () => {
  assert.deepEqual(postSummary(empty), ["No checkable number, token or promotional language in this content. Opinions are not rated."]);
});

test("postSummary: counts, token, prediction and promotional words", () => {
  const lines = postSummary({
    ...empty,
    market_claims: [{ verdict: "confirmed" }, { verdict: "inaccurate" }, { verdict: "inconclusive" }] as never,
    tokens: [
      { ticker: "SOL", status: "identified", token: { name: "Solana" }, price_now_usd: 57.6 },
      { ticker: "CAC", status: "ambiguous", token: null, price_now_usd: null },
    ] as never,
    targets: [{}] as never,
    promotional: [{ quote: "Guaranteed profit", words: ["guaranteed profit"], kinds: ["guarantee"] }],
  });
  assert.equal(lines[0], "3 numbers checked against public data: 1 match, 1 do not, 1 could not be decided.");
  assert.equal(lines[1], "$SOL identified as Solana, price now $57.6 (CoinGecko).");
  assert.match(lines[2], /^\$CAC: could not tell/);
  assert.equal(lines[3], "1 price prediction recorded with today's price, not rated.");
  assert.equal(lines[4], 'Promotional language: "guaranteed profit".');
});

test("accountUrl: carries only the ids it has", () => {
  assert.equal(accountUrl("p1", "r1"), "/damma?post=p1&report=r1");
  assert.equal(accountUrl(null, "r1"), "/damma?report=r1");
  assert.equal(accountUrl(null, null), "/damma");
});
