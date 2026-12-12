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
