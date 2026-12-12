import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanTwitterHandle } from "../src/lib/coingecko/market";

test("cleanTwitterHandle keeps bare handles and strips URLs, @ and paths", () => {
  assert.equal(cleanTwitterHandle("JupiterExchange"), "JupiterExchange");
  assert.equal(cleanTwitterHandle("@JupiterExchange"), "JupiterExchange");
  assert.equal(cleanTwitterHandle("https://x.com/use_heartbeat/status/2131618583729902004"), "use_heartbeat");
  assert.equal(cleanTwitterHandle("use_heartbeat/status/2131618583729902004"), "use_heartbeat");
});

test("cleanTwitterHandle rejects empty or invalid values", () => {
  assert.equal(cleanTwitterHandle(""), null);
  assert.equal(cleanTwitterHandle(null), null);
  assert.equal(cleanTwitterHandle("not a handle!"), null);
});
