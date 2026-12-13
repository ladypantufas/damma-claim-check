process.env.GROQ_FALLBACK = "off"; // these tests are about Gemini alone
process.env.CROSS_CHECK = "off"; // these tests cover the Gemini path
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { cacheKey, clearMemoryCache, normalizeText } from "../src/lib/claims/cache";
import { extractClaims } from "../src/lib/claims/gemini";

const TEXT = "$JUP pumped 35% in the last 24h.";
const MODEL_JSON = JSON.stringify({
  claims: [{
    id: "c1", quote: "$JUP pumped 35% in the last 24h", token_mention: "$JUP", contract_address: null,
    metric: "price_change_pct", claimed_value: 35, unit: "percent", period: "24h", claim_time: null,
  }],
});

let calls = 0;
let failNext = false;
globalThis.fetch = (async () => {
  calls++;
  await new Promise((r) => setTimeout(r, 10));
  if (failNext) { failNext = false; return new Response("broken", { status: 500 }); }
  return Response.json({ candidates: [{ content: { parts: [{ text: MODEL_JSON }] } }] });
}) as typeof fetch;

beforeEach(() => {
  calls = 0;
  clearMemoryCache();
  process.env.EXTRACTION_CACHE_DIR = mkdtempSync(path.join(tmpdir(), "extract-cache-"));
});

test("same text twice calls the model once", async () => {
  const a = await extractClaims(TEXT);
  const b = await extractClaims(TEXT);
  assert.equal(calls, 1);
  assert.equal(a.cache_hit, false);
  assert.equal(b.cache_hit, true);
  assert.deepEqual(b.claims, a.claims);
});

test("extra spaces and line breaks hit the same entry", async () => {
  await extractClaims(TEXT);
  await extractClaims(`  ${TEXT.replace(" ", "\n  ")} `);
  assert.equal(calls, 1);
});

test("a different number is a different text", () => {
  const k = (t: string) => cacheKey({ model: "m", promptVersion: "p", text: t });
  assert.notEqual(k("JUP up 35%"), k("JUP up 36%"));
  assert.notEqual(k("JUP"), k("jup"));
  assert.equal(normalizeText(" a \n b "), "a b");
});

test("a different model does not reuse the cache", () => {
  assert.notEqual(
    cacheKey({ model: "a", promptVersion: "p", text: TEXT }),
    cacheKey({ model: "b", promptVersion: "p", text: TEXT }),
  );
});

test("disk layer survives a cleared memory (restart)", async () => {
  await extractClaims(TEXT);
  assert.equal(readdirSync(process.env.EXTRACTION_CACHE_DIR!).length, 1);
  clearMemoryCache();
  const again = await extractClaims(TEXT);
  assert.equal(calls, 1);
  assert.equal(again.cache_hit, true);
});

test("simultaneous identical requests share one call", async () => {
  await Promise.all([extractClaims(TEXT), extractClaims(TEXT), extractClaims(TEXT)]);
  assert.equal(calls, 1);
});

test("errors are not cached", async () => {
  failNext = true;
  await assert.rejects(extractClaims(TEXT));
  const ok = await extractClaims(TEXT);
  assert.equal(calls, 2);
  assert.equal(ok.cache_hit, false);
});

test("fresh: true always calls the model", async () => {
  await extractClaims(TEXT);
  await extractClaims(TEXT, { fresh: true });
  assert.equal(calls, 2);
});
