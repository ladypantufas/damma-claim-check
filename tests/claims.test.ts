import { test } from "node:test";
import assert from "node:assert/strict";
import { validateClaims } from "../src/lib/claims/schema";

const text = "$JUP pumped 35% in the last 24h and is now trading at $0.82.";
const good = {
  id: "x",
  quote: "$JUP pumped 35% in the last 24h",
  token_mention: "$JUP",
  contract_address: null,
  metric: "price_change_pct",
  claimed_value: 35,
  unit: "percent",
  period: "24h",
  claim_time: null,
};

test("keeps a valid claim and renumbers ids", () => {
  const r = validateClaims({ claims: [good] }, text);
  assert.equal(r.claims.length, 1);
  assert.equal(r.claims[0].id, "c1");
  assert.equal(r.rejected.length, 0);
});

test("empty list stays empty", () => {
  const r = validateClaims({ claims: [] }, "No numbers here.");
  assert.deepEqual(r.claims, []);
});

test("rejects a quote that is not in the text", () => {
  const r = validateClaims({ claims: [{ ...good, quote: "JUP pumped 50%" }] }, text);
  assert.equal(r.claims.length, 0);
  assert.equal(r.rejected[0].reason, "quote_not_found_in_text");
});

test("quote match ignores case and extra spaces", () => {
  const r = validateClaims({ claims: [{ ...good, quote: "$jup  pumped 35% in the last 24h" }] }, text);
  assert.equal(r.claims.length, 1);
});

test("rejects wrong unit, bad metric and non-numeric value", () => {
  const r = validateClaims(
    {
      claims: [
        { ...good, unit: "USD" },
        { ...good, metric: "tvl" },
        { ...good, claimed_value: "35" },
      ],
    },
    text,
  );
  assert.deepEqual(r.rejected.map((x) => x.reason), ["unit_does_not_match_metric", "invalid_metric", "invalid_claimed_value"]);
});

test("invented contract address and token are set to null with a warning", () => {
  const r = validateClaims(
    { claims: [{ ...good, contract_address: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", token_mention: "Jupiter" }] },
    text,
  );
  assert.equal(r.claims[0].contract_address, null);
  assert.equal(r.claims[0].token_mention, null);
  assert.equal(r.warnings.length, 2);
});

test("bad top-level shape is reported, not thrown", () => {
  const r = validateClaims("nope", text);
  assert.equal(r.claims.length, 0);
  assert.equal(r.rejected[0].reason, "response_not_in_expected_format");
});

// ---------- Qualifier must be backed by a word in the quote ----------
import { qualifierFromQuote } from "../src/lib/claims/schema";
test("qualifier comes from the quote, not from the model alone", () => {
  assert.equal(qualifierFromQuote("at_least", "RAY Up Over 21% in 24 Hours"), "at_least");
  assert.equal(qualifierFromQuote("at_least", "Clears $1"), "at_least");
  assert.equal(qualifierFromQuote("at_least", "subiu mais de 20%"), "at_least");
  assert.equal(qualifierFromQuote("at_most", "caiu até 5%"), "at_most");
  assert.equal(qualifierFromQuote("approximate", "Gains Nearly 5%"), "approximate");
  assert.equal(qualifierFromQuote("at_least", "RAY up 21%"), "exact"); // no word: model is overruled
  assert.equal(qualifierFromQuote("at_least", "overall up 5%"), "exact"); // "overall" is not "over"
  assert.equal(qualifierFromQuote(undefined, "Over 5%"), "exact"); // old claims without the field
});

test("not_checkable keeps the reason and drops quotes not in the text", () => {
  const t = "JUP will go 10x. JUP was listed on Binance.";
  const r = validateClaims({ claims: [], not_checkable: [
    { quote: "JUP will go 10x.", reason: "opinion_or_prediction" },
    { quote: "JUP was listed on Binance.", reason: "non_numeric_fact" },
    { quote: "Invented sentence.", reason: "non_numeric_fact" },
    { quote: "JUP will go 10x.", reason: "something_else" },
  ] }, t);
  assert.deepEqual(r.not_checkable, [
    { quote: "JUP will go 10x.", reason: "opinion_or_prediction" },
    { quote: "JUP was listed on Binance.", reason: "non_numeric_fact" },
  ]);
  assert.equal(r.rejected.length, 2);
});

test("context flags keep only quotes in the text", () => {
  const t = "JUP fell 10%. This proves Jupiter is finished. My cat likes tuna.";
  const r = validateClaims({ claims: [], not_checkable: [], context_flags: [
    { quote: "This proves Jupiter is finished.", reason: "unsupported_conclusion" },
    { quote: "My cat likes tuna.", reason: "possibly_out_of_context" },
    { quote: "Invented.", reason: "unsupported_conclusion" },
  ] }, t);
  assert.deepEqual(r.context_flags?.map((f) => f.reason), ["unsupported_conclusion", "possibly_out_of_context"]);
});

test("derivatives claims go to not_checkable, never compared", () => {
  const t = "WIF’s perpetual market volume has crossed $190 million. Spot volume hit $136 million.";
  const r = validateClaims({ claims: [
    { id: "c1", quote: "WIF’s perpetual market volume has crossed $190 million.", token_mention: "WIF", contract_address: null, metric: "volume_24h", claimed_value: 190000000, qualifier: "at_least", unit: "USD", period: null, claim_time: null },
    { id: "c2", quote: "Spot volume hit $136 million.", token_mention: null, contract_address: null, metric: "volume_24h", claimed_value: 136000000, qualifier: "exact", unit: "USD", period: null, claim_time: null },
  ], not_checkable: [] }, t);
  assert.equal(r.claims.length, 1);
  assert.equal(r.claims[0].id, "c1");
  assert.equal(r.claims[0].claimed_value, 136000000);
  assert.deepEqual(r.not_checkable, [{ quote: "WIF’s perpetual market volume has crossed $190 million.", reason: "derivatives_market" }]);
});

test("chart levels go to not_checkable with the level kept for context", () => {
  const t = "WIF pulled back towards $0.2411, leaving the $0.2337-level beneath.";
  const r = validateClaims({ claims: [
    { id: "c1", quote: "leaving the $0.2337-level beneath", token_mention: "WIF", contract_address: null, metric: "price", claimed_value: 0.2337, qualifier: "exact", unit: "USD", period: null, claim_time: null },
    { id: "c2", quote: "WIF pulled back towards $0.2411", token_mention: "WIF", contract_address: null, metric: "price", claimed_value: 0.2411, qualifier: "exact", unit: "USD", period: null, claim_time: null },
  ], not_checkable: [] }, t);
  assert.equal(r.claims.length, 1);
  assert.equal(r.claims[0].claimed_value, 0.2411);
  assert.deepEqual(r.not_checkable?.[0].level, { value: 0.2337, token_mention: "WIF", contract_address: null });
  assert.equal(r.not_checkable?.[0].reason, "price_level_analysis");
});
