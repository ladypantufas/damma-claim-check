// Real run of steps 1 and 2 (CoinGecko lookup, live page fetch). Usage:
// NODE_USE_ENV_PROXY=1 npx tsx scripts/run-provenance-real.ts
import { writeFileSync, mkdirSync } from "node:fs";
import { runProvenance } from "../src/lib/provenance";
const JUP = "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN";
const cases = [
  { text: `Jupiter (${JUP}) volume is up this week. Read more at https://jup.ag/blog. NFA.`, author_handle: "@JupiterExchange", article_url: null },
  { text: `JUP ${JUP} jumped 20% today, I hold some bags. Source: https://www.coingecko.com/en/coins/jupiter`, author_handle: "@trader_example", article_url: null },
  { text: "Solana memecoins are rallying hard this week according to market watchers.", author_handle: null, article_url: "https://www.coingecko.com/en/news" },
];
(async () => {
  const out = [];
  for (const c of cases) out.push({ input: c, result: await runProvenance(c) });
  mkdirSync("test-results", { recursive: true });
  writeFileSync("test-results/provenance-real.json", JSON.stringify({ run_at: new Date().toISOString(), out }, null, 2));
  for (const o of out) {
    const r = o.result;
    console.log(r.authorship.author.status, "|", r.authorship.author.criterion, "|", r.authorship.sources.map((s) => s.type).join(","), "|", r.authorship.conflict_of_interest.status, r.authorship.conflict_of_interest.disclosures.map((d) => d.kind).join(","), "|", r.integrity.alteration.status, r.integrity.alteration.detail, "|", r.authorship.byline.status, r.token_errors.map((e) => e.reason).join(";"));
  }
})();
