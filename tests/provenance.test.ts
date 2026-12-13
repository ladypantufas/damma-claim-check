// SYNTHETIC cases (invented texts and pages) for steps 1 and 2. No network.
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkAuthor } from "../src/lib/provenance/author";
import { bylineFromHtml } from "../src/lib/provenance/byline";
import { checkConflictOfInterest } from "../src/lib/provenance/disclosures";
import { compareWithPage, checkIntegrity } from "../src/lib/provenance/integrity";
import { isSafePublicUrl } from "../src/lib/provenance/page";
import { citedSources } from "../src/lib/provenance/sources";
import { addressesIn, runProvenance } from "../src/lib/provenance";
import type { ResolvedToken } from "../src/lib/coingecko/market";
import { CoinGeckoError } from "../src/lib/coingecko/client";

const noCtx = async () => ({ status: "not_checked" as const, detail: "-", flags: [], model: null });
const noStm = async () => ({ status: "not_checked" as const, detail: "-", attributed: [], opinions: [], model: null });
const JUP = "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN";
const tok = (official: string | null): ResolvedToken => ({
  contract_address: JUP, kind: "coin", coingecko_id: "jupiter-exchange-solana", name: "Jupiter", symbol: "jup",
  official_twitter: official, official_websites: ["https://jup.ag/"], sources: [{ endpoint: "/coins/solana/contract/x", queried_at: "2026-12-12T00:00:00Z" }],
});

test("author: official, third party, unknown", () => {
  const t = [{ label: "JUP", official_twitter: "JupiterExchange" }];
  assert.equal(checkAuthor("@jupiterexchange", t).status, "official_project_account");
  assert.equal(checkAuthor("https://x.com/someone", t).status, "third_party");
  assert.equal(checkAuthor(null, t).status, "unknown");
  assert.equal(checkAuthor("@someone", []).status, "unknown");
  assert.equal(checkAuthor("@someone", [{ label: "X", official_twitter: null }]).status, "unknown");
});

test("sources: primary vs secondary", () => {
  const s = citedSources("See https://www.coingecko.com/en/coins/jupiter, https://jup.ag/blog and https://news.example.com/a.", { websites: ["https://jup.ag/"], twitter: ["JupiterExchange"] });
  assert.deepEqual(s.map((x) => x.type), ["primary", "primary", "secondary"]);
  assert.equal(s[2].ref, "https://news.example.com/a");
  assert.equal(citedSources("x.com/JupiterExchange https://x.com/JupiterExchange/status/1", { websites: [], twitter: ["JupiterExchange"] })[0].type, "primary");
});

test("conflict of interest (AU5)", () => {
  const r = checkConflictOfInterest("JUP is up 10%. I hold JUP. NFA.", true);
  assert.equal(r.status, "declared");
  assert.deepEqual(r.disclosures.map((d) => d.kind), ["position", "not_financial_advice"]);
  assert.equal(r.disclosures[0].quote, "I hold JUP.");
  assert.equal(checkConflictOfInterest("O token subiu 10%. Não é recomendação de compra.", true).status, "declared");
  assert.equal(checkConflictOfInterest("JUP is up 10%.", true).status, "not_declared");
  assert.equal(checkConflictOfInterest("Infant formula update.", true).disclosures.length, 0); // "nfa" inside a word is not a match
});

test("byline (AU1)", () => {
  const ld = '<script type="application/ld+json">{"@type":"NewsArticle","author":{"@type":"Person","name":"Ana Souza"}}</script>';
  assert.equal(bylineFromHtml(ld + '<meta name="author" content="Ana Souza">', "u").status, "matches");
  assert.equal(bylineFromHtml(ld + '<meta name="author" content="Bruno Lima">', "u").status, "differs");
  assert.equal(bylineFromHtml(ld, "u").status, "not_checked");
});

test("integrity: pasted text vs page", () => {
  const html = "<html><script>var a = 1;</script><p>JUP rose 12% in the last 24 hours.</p><p>Volume hit $90M on Tuesday.</p></html>";
  assert.equal(compareWithPage("JUP rose 12% in the last 24 hours. Volume hit $90M on Tuesday.", html).status, "matches_source");
  const d = compareWithPage("JUP rose 25% in the last 24 hours. Volume hit $90M on Tuesday.", html);
  assert.equal(d.status, "differs_from_source");
  assert.deepEqual(d.sentences_not_found, ["JUP rose 25% in the last 24 hours."]);
  const none = checkIntegrity("text", { ok: false, html: "", final_url: null, detail: "No article link was given." });
  assert.equal(none.alteration.status, "not_checked");
  assert.equal(none.ai_generation.status, "not_checked");
});

test("only public https links are fetched", () => {
  assert.equal(isSafePublicUrl("https://news.example.com/a"), true);
  for (const u of ["http://news.example.com", "https://localhost/a", "https://127.0.0.1/", "https://[::1]/", "https://a.com:8080/", "file:///etc/passwd"]) {
    assert.equal(isSafePublicUrl(u), false, u);
  }
});

test("runProvenance: steps 1 and 2 without the News block", async () => {
  assert.deepEqual(addressesIn(`Buy ${JUP} now`, [JUP, "bad"]), [JUP]);
  const r = await runProvenance(
    { text: `JUP ${JUP} rose 12% today. I hold JUP.`, author_handle: "@JupiterExchange", article_url: null },
    { resolve: async () => tok("JupiterExchange"), fetchPage: async () => ({ ok: false, html: "", final_url: null, detail: "No article link was given." }), outOfContext: noCtx, statements: noStm },
  );
  assert.equal(r.authorship.author.status, "official_project_account");
  assert.equal(r.authorship.conflict_of_interest.status, "declared");
  assert.equal(r.authorship.byline.status, "not_checked");
  assert.equal(r.integrity.alteration.status, "not_checked");
  assert.equal(r.tokens[0].coingecko_id, "jupiter-exchange-solana");

  const e = await runProvenance(
    { text: `See ${JUP}`, author_handle: "@x", article_url: null },
    { resolve: async () => { throw new CoinGeckoError("not_found", "/coins", 404, "nf"); }, fetchPage: async () => ({ ok: false, html: "", final_url: null, detail: "-" }), outOfContext: noCtx, statements: noStm },
  );
  assert.equal(e.authorship.author.status, "unknown");
  assert.equal(e.token_errors[0].reason, "Not found on CoinGecko.");
});

test("author: invalid handle is reported as such", () => {
  assert.equal(checkAuthor("@this_handle_is_too_long", []).criterion, "The author handle given is not a valid X/Twitter handle.");
});

test("step 2: numbers of the text must be on the page; earlier sources not checked", () => {
  const html = "<p>JUP rose 12% in the last 24 hours.</p>";
  const r = compareWithPage("JUP rose 12% in the last 24 hours. Volume hit $95M.", html);
  assert.equal(r.status, "differs_from_source");
  assert.deepEqual(r.numbers_not_found, ["95M"]);
  assert.equal(checkIntegrity("x", { ok: false, html: "", final_url: null, detail: "-" }).earlier_sources.status, "not_checked");
});

import { readAnswer } from "../src/lib/provenance/context";
test("out of context: only valid sentence numbers, never more than half", () => {
  const s = ["a", "b", "c", "d"];
  assert.deepEqual(readAnswer({ out_of_context: [3, 3, 9, 0, "2"] }, s), [3]);
  assert.deepEqual(readAnswer({ out_of_context: [1, 2, 3] }, s), []);
  assert.deepEqual(readAnswer(null, s), []);
});

test("AU5 skips sentences flagged as out of context (site ads)", () => {
  const t = "WIF rose 17%. Sponsored: Get a VPN now. Traders are watching.";
  assert.equal(checkConflictOfInterest(t, true).status, "declared");
  const r = checkConflictOfInterest(t, true, ["Sponsored: Get a VPN now."]);
  assert.equal(r.status, "not_declared");
  assert.match(r.criterion, /not counted/);
});

import { readStatements } from "../src/lib/provenance/statements";
test("statements: names and roles must be in the sentence; insider needs a supporting role", () => {
  const s = ["“O caso muda o jogo”, disse Rebecca Arcesati, gerente de projetos do Instituto.", "A ASML declarou estar preocupada.", "Segundo João Silva, sócio da empresa, as vendas caíram.", "Invented."];
  const r = readStatements({ attributed: [
    { n: 1, speaker: "Rebecca Arcesati", role: "gerente de projetos do Instituto", speaker_is_company_insider: true },
    { n: 2, speaker: "ASML", role: null, speaker_is_company_insider: true },
    { n: 3, speaker: "João Silva", role: "sócio da empresa", speaker_is_company_insider: true },
    { n: 4, speaker: "Someone", role: null, speaker_is_company_insider: false },
    { n: 9, speaker: "X", role: null },
  ], opinions: [1, 1, 7] }, s);
  assert.deepEqual(r.attributed.map((a) => [a.speaker, a.interested_source]), [["Rebecca Arcesati", false], ["ASML", true], ["João Silva", true]]);
  assert.deepEqual(r.opinions, [s[0]]);
});
