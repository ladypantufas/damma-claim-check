// Retry on Gemini rate limit (429). fetch is replaced; no network.
process.env.GROQ_FALLBACK = "off"; // these tests are about Gemini alone
process.env.CROSS_CHECK = "off"; // these tests cover the Gemini path
import { test } from "node:test";
import assert from "node:assert/strict";
import { extractClaims, ExtractionError } from "../src/lib/claims/gemini";

const okBody = { candidates: [{ content: { parts: [{ text: JSON.stringify({ claims: [] }) }] } }] };
const r429 = () => new Response("{}", { status: 429, headers: { "retry-after": "0.01" } });
const r200 = () => new Response(JSON.stringify(okBody), { status: 200 });

test("429 then 200: retried and succeeds", async () => {
  let calls = 0;
  const orig = globalThis.fetch;
  globalThis.fetch = (async () => (++calls === 1 ? r429() : r200())) as typeof fetch;
  try {
    const r = await extractClaims(`retry test ${Date.now()}`, { fresh: true });
    assert.equal(calls, 2);
    assert.deepEqual(r.claims, []);
  } finally {
    globalThis.fetch = orig;
  }
});
test("429 three times: rate_limited error reaches the caller", async () => {
  let calls = 0;
  const orig = globalThis.fetch;
  globalThis.fetch = (async () => (calls++, r429())) as typeof fetch;
  try {
    await assert.rejects(extractClaims(`retry fail ${Date.now()}`, { fresh: true }), (e) => e instanceof ExtractionError && e.kind === "rate_limited");
    assert.equal(calls, 3);
  } finally {
    globalThis.fetch = orig;
  }
});

test("503 high demand then 200: retried", async () => {
  let calls = 0;
  const orig = globalThis.fetch;
  globalThis.fetch = (async () => (++calls === 1 ? new Response("{}", { status: 503, headers: { "retry-after": "0.01" } }) : r200())) as typeof fetch;
  try {
    await extractClaims(`retry 503 ${Date.now()}`, { fresh: true });
    assert.equal(calls, 2);
  } finally {
    globalThis.fetch = orig;
  }
});

test("daily quota 429: no retry, clear message", async () => {
  let calls = 0;
  const orig = globalThis.fetch;
  globalThis.fetch = (async () => (calls++, new Response(JSON.stringify({ error: { details: [{ violations: [{ quotaId: "GenerateRequestsPerDayPerProjectPerModel-FreeTier" }] }] } }), { status: 429 }))) as typeof fetch;
  try {
    await assert.rejects(extractClaims(`daily ${Date.now()}`, { fresh: true }), (e) => e instanceof ExtractionError && /daily quota/.test(e.message));
    assert.equal(calls, 1);
  } finally {
    globalThis.fetch = orig;
  }
});

test("Gemini daily quota: Groq answers and the model is recorded", async () => {
  process.env.GROQ_FALLBACK = "on";
  const urls: string[] = [];
  const orig = globalThis.fetch;
  globalThis.fetch = (async (url: string | URL) => {
    urls.push(String(url));
    if (String(url).includes("generativelanguage")) return new Response('{"quotaId":"GenerateRequestsPerDayPerProjectPerModel-FreeTier"}', { status: 429 });
    return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ claims: [] }) } }] }), { status: 200 });
  }) as typeof fetch;
  try {
    const r = await extractClaims(`fallback ${Date.now()}`, { fresh: true });
    assert.equal(urls.length, 2);
    assert.match(urls[1], /api\.groq\.com/);
    assert.match(r.model, /^groq:/);
    assert.match(r.fallback_reason ?? "", /daily quota/);
  } finally {
    globalThis.fetch = orig;
    process.env.GROQ_FALLBACK = "off";
  }
});
