// SYNTHETIC cases for the two-model cross-check (no network).
import { test } from "node:test";
import assert from "node:assert/strict";
import { mergeExtractions } from "../src/lib/claims/gemini";
import type { Claim } from "../src/lib/claims/schema";

const c = (v: number, extra: Partial<Claim> = {}): Claim => ({ id: "c1", quote: "JUP fell 18%", token_mention: "JUP", contract_address: null, metric: "price_change_pct", claimed_value: v, qualifier: "exact", unit: "percent", period: null, claim_time: null, ...extra });

test("cross-check: same claim found by both; sign disagreement kept twice for review", () => {
  const m = mergeExtractions([
    { model: "A", r: { claims: [c(-18, { period: "24h" }), c(0.5, { metric: "price", unit: "USD", quote: "at $0.5" })], rejected: [], warnings: [], not_checkable: [{ quote: "x", reason: "opinion_or_prediction" }] } },
    { model: "B", r: { claims: [c(18), c(0.5, { metric: "price", unit: "USD", quote: "at $0.5", contract_address: "ADDR" })], rejected: [], warnings: ["w"], not_checkable: [{ quote: "x", reason: "opinion_or_prediction" }] } },
  ]);
  assert.deepEqual(m.claims.map((x) => [x.claimed_value, x.found_by]), [[-18, ["A"]], [0.5, ["A", "B"]], [18, ["B"]]]);
  assert.equal(m.claims[1].contract_address, "ADDR");
  assert.deepEqual(m.claims.map((x) => x.id), ["c1", "c2", "c3"]);
  assert.equal(m.not_checkable?.length, 1);
  assert.deepEqual(m.warnings, ["B: w"]);
});
