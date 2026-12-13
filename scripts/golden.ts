// Golden cases runner (casos-ouro). Runs the full flow (steps 1 to 6) on fixed texts and
// checks the expectations in tests/golden/casos-ouro-v0.json.
//
//   npx tsx scripts/golden.ts <folder with the texts> [--live] [--out result.json] [--case CO-01]
//
// replay (default): language model answers come only from the cache; no model is called,
//   so it costs no tokens. A cache miss shows up as "not_checked" and is counted.
// --live: calls the models (Groq) and fills the cache. Use once a day and before the demo.
// Market data (CoinGecko, brapi.dev, Banco Central) is fetched in both modes.
// Nothing is saved to the reports database; the reputational counter is stubbed to zero.
// Real texts are not in this repository (copyright). Set NODE_USE_ENV_PROXY=1 in the container.

import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { evaluate, type Expectation, type ExpectationResult } from "../src/lib/golden/expect";

interface GoldenCase {
  id: string;
  name: string;
  text_file: string;
  transform?: "tab_to_space";
  published_at: string | null;
  article_url: string | null;
  author_handle: string | null;
  expect: (Expectation & { open?: boolean })[];
}

const args = process.argv.slice(2);
const flag = (n: string) => args.includes(n);
const opt = (n: string) => (args.includes(n) ? args[args.indexOf(n) + 1] : undefined);
const WITH_VALUE = ["--out", "--cases", "--case"];
const base = args.find((a, i) => !a.startsWith("--") && !(i > 0 && WITH_VALUE.includes(args[i - 1])));
const live = flag("--live");
const casesFile = opt("--cases") ?? "tests/golden/casos-ouro-v0.json";
const only = opt("--case");
if (!base) {
  console.error("Usage: npx tsx scripts/golden.ts <folder with the texts> [--live] [--out file.json] [--case CO-01]");
  process.exit(2);
}

const MODEL_HOSTS = ["api.groq.com", "generativelanguage.googleapis.com"];
let blockedCalls = 0;
if (!live) {
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (MODEL_HOSTS.some((h) => url.includes(h))) {
      blockedCalls++;
      throw new Error("replay mode: no cached model answer");
    }
    return realFetch(input, init);
  }) as typeof fetch;
}

(async () => {
  const { extractClaims } = await import("../src/lib/claims/gemini");
  const { runProvenance } = await import("../src/lib/provenance");
  const { buildReport } = await import("../src/lib/report/build");
  const spec = JSON.parse(readFileSync(casesFile, "utf8")) as { version: string; cases: GoldenCase[] };
  const out: { id: string; name: string; seconds: number; error?: string; results: (ExpectationResult & { open: boolean })[] }[] = [];

  for (const c of spec.cases.filter((x) => !only || x.id === only)) {
    const t0 = Date.now();
    let text = readFileSync(path.join(base, c.text_file), "utf8").trim();
    if (c.transform === "tab_to_space") text = text.replace(/\t+/g, " ");
    const input = { text, author_handle: c.author_handle, published_at: c.published_at, article_url: c.article_url };
    try {
      let extraction;
      try {
        extraction = await extractClaims(text);
      } catch (e) {
        // Replay without a cached extraction: go on with no claims so the other steps are still checked.
        extraction = { claims: [], rejected: [], not_checkable: [], context_flags: [], model: `not run (${(e as Error).message.slice(0, 80)})`, extracted_at: new Date().toISOString(), cache_hit: false };
      }
      const provenance = await runProvenance({ ...input, contract_addresses: [] });
      const stored = await buildReport(input, extraction as never, extraction.claims, provenance, {
        history: async (kind, value) => ({ kind, value, earlier_reports: 0, claims_checked: 0, verdicts: {} }),
      });
      const report = JSON.parse(JSON.stringify(stored.report));
      out.push({ id: c.id, name: c.name, seconds: (Date.now() - t0) / 1000, results: c.expect.map((e) => ({ ...evaluate(report, e), open: !!e.open })) });
    } catch (e) {
      out.push({ id: c.id, name: c.name, seconds: (Date.now() - t0) / 1000, error: (e as Error).message, results: [] });
    }
  }

  let pass = 0, regress = 0, open = 0, fixed = 0;
  for (const r of out) {
    console.log(`\n${r.id} ${r.name} (${r.seconds.toFixed(1)}s)${r.error ? `  ERROR: ${r.error}` : ""}`);
    for (const x of r.results) {
      const tag = x.pass ? (x.open ? "FIXED" : "ok   ") : x.open ? "open " : "FAIL ";
      if (x.pass) pass++;
      if (x.pass && x.open) fixed++;
      if (!x.pass && x.open) open++;
      if (!x.pass && !x.open) regress++;
      console.log(`  ${tag} ${x.covers.padEnd(5)} ${x.path}  ${x.detail}`);
    }
  }
  const total = out.reduce((a, r) => a + r.results.length, 0);
  console.log(`\nMode: ${live ? "live" : "replay"}. ${pass}/${total} passed; ${fixed} open item(s) now pass; ${open} known open; ${regress} FAIL (not expected).${blockedCalls ? ` ${blockedCalls} model call(s) blocked by replay (cache miss).` : ""}`);
  const file = opt("--out");
  if (file) writeFileSync(file, JSON.stringify({ cases_version: spec.version, mode: live ? "live" : "replay", ran_at: new Date().toISOString(), model_calls_blocked: blockedCalls, summary: { total, pass, fixed, open, regress }, cases: out }, null, 2));
  process.exit(regress || out.some((r) => r.error) ? 1 : 0);
})();
