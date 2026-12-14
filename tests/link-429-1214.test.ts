// SYNTHETIC cases (14/12/2026): a linked page that answers 429 is retried once, and the reply to
// @damma explains it in plain words instead of the raw HTTP detail. No network: fetch is mocked.
import { test } from "node:test";
import assert from "node:assert/strict";
import { fetchPublicPage, retryWaitMs } from "../src/lib/provenance/page";
import { linkFailNote } from "../src/lib/wallet/summary";

const en = (e: string) => e;
const pt = (_e: string, p: string) => p;

test("retry wait follows Retry-After, capped at 3 s", () => {
  assert.equal(retryWaitMs(null), 1500);
  assert.equal(retryWaitMs("1"), 1000);
  assert.equal(retryWaitMs("120"), 3000);
});

test("a 429 is retried once and the second answer is used", async () => {
  const real = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = (async () => {
    calls++;
    return calls === 1
      ? new Response("busy", { status: 429, headers: { "retry-after": "0.01" } })
      : new Response("<html><body>ok</body></html>", { status: 200, headers: { "content-type": "text/html" } });
  }) as typeof fetch;
  try {
    const page = await fetchPublicPage("https://example-synthetic.com/a");
    assert.equal(calls, 2);
    assert.equal(page.ok, true);
  } finally {
    globalThis.fetch = real;
  }
});

test("a 429 twice gives a clear reason", async () => {
  const real = globalThis.fetch;
  globalThis.fetch = (async () => new Response("busy", { status: 429, headers: { "retry-after": "0.01" } })) as typeof fetch;
  try {
    const page = await fetchPublicPage("https://example-synthetic.com/b");
    assert.equal(page.ok, false);
    assert.match(page.detail, /busy/);
  } finally {
    globalThis.fetch = real;
  }
});

test("reply note hides the raw HTTP code", () => {
  const d = "The page could not be read (HTTP 429). The site is busy";
  assert.doesNotMatch(linkFailNote(d, en), /429/);
  assert.match(linkFailNote(d, pt), /ocupado/);
  assert.match(linkFailNote("HTTP 403", pt), /leitura automática/);
  assert.match(linkFailNote("TimeoutError", en), /could not read/);
});

// Announcements and goals (Bianca, 14/12/2026): classified as such, never as a fact.
import { announcementLine, postSummary } from "../src/lib/wallet/summary";

const empty = { stock_claims: [], market_claims: [], tokens: [], targets: [], promotional: [], risk_signals: [], links: [] };

test("a future goal is an announcement, not a fact (EN)", () => {
  const lines = postSummary(empty, "Solana targets March 31, 2027 to bring post-quantum asset security to mainnet");
  assert.deepEqual(lines, ["This looks like an announcement or a goal, not a fact. There is not enough data to confirm it."]);
});

test("a future goal in Portuguese answers in Portuguese", () => {
  assert.match(announcementLine("A empresa pretende lançar a rede até 2027") ?? "", /^Isso parece um anúncio/);
});

test("a plain statement is not an announcement", () => {
  assert.equal(announcementLine("Bitcoin closed the day at $90,000."), null);
  assert.deepEqual(postSummary(empty, "gm frens"), ["No checkable number, token or promotional language in this content. Opinions are not rated."]);
});
