// Real run of DAMMA steps 1 to 5 on REAL texts kept outside the repo (copyright).
// Usage: NODE_USE_ENV_PROXY=1 npx tsx scripts/run-pipeline-real.ts <cases.json>
// cases.json: [{ id, file, url, published_at, author_handle, review_addresses: { "WIF": "<address>" } }]
// review_addresses stands in for the person's review step: it adds the contract
// address to claims whose token_mention matches the key. Recorded in the output.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { extractClaims } from "../src/lib/claims/gemini";
import { runProvenance } from "../src/lib/provenance";
import { checkClaim, levelContext } from "../src/lib/check/engine";

interface Case { id: string; file: string; url: string | null; published_at: string; author_handle: string | null; review_addresses: Record<string, string> }

(async () => {
  const listPath = process.argv[2];
  const cases = JSON.parse(readFileSync(listPath, "utf8")) as Case[];
  const out = [];
  for (const c of cases) {
    const text = readFileSync(path.resolve(path.dirname(listPath), c.file), "utf8");
    const step1 = await extractClaims(text, { fresh: true });
    const steps23 = await runProvenance({ text, author_handle: c.author_handle, article_url: c.url, contract_addresses: Object.values(c.review_addresses) });
    const steps45 = [];
    for (const claim of step1.claims) {
      const key = Object.keys(c.review_addresses).find((k) => (claim.token_mention ?? "").toUpperCase().replace(/^\$/, "").includes(k));
      const reviewed = !claim.contract_address && key ? { ...claim, contract_address: c.review_addresses[key] } : claim;
      const r = await checkClaim(reviewed, c.published_at);
      steps45.push({ address_added_in_review: reviewed !== claim, ...r });
    }
    const levels = [];
    for (const n of step1.not_checkable ?? []) {
      if (n.reason !== "price_level_analysis" || !n.level) continue;
      const key = Object.keys(c.review_addresses).find((k) => (n.level?.token_mention ?? "").toUpperCase().replace(/^\$/, "").includes(k));
      levels.push({ quote: n.quote, context: await levelContext(n, key ? c.review_addresses[key] : null, c.published_at) });
    }
    out.push({ id: c.id, url: c.url, published_at: c.published_at, step1, steps23, steps45, levels });
    console.log(`\n== ${c.id} (${step1.model})`);
    for (const r of steps45) console.log(` ${r.verdict.padEnd(12)} ${r.evidence_strength ?? "-"} | ${r.metric}=${r.claimed_value} ${r.period ?? ""} ${r.qualifier} | CG=${r.coingecko_value_at_publication} | ${r.inconclusive_reason ?? r.difference} | "${r.quote.slice(0, 70)}"`);
    for (const l of levels) console.log(" level:", l.quote.slice(0, 60), "|", l.context?.text ?? "no context (token not identified)");
    console.log(" not_checkable:", step1.not_checkable?.length, JSON.stringify(step1.not_checkable?.map((n) => n.reason)));
    console.log(" context_flags:", JSON.stringify(step1.context_flags));
    console.log(" out_of_context:", JSON.stringify(steps23.integrity.out_of_context.flags.map((f) => f.quote)), steps23.integrity.out_of_context.status);
    console.log(" alteration:", steps23.integrity.alteration.status, "|", steps23.integrity.alteration.detail);
    const a = steps23.authorship;
    console.log(" author:", a.author.status, "| sources:", a.sources.length, "| AU5:", a.conflict_of_interest.status, JSON.stringify(a.conflict_of_interest.disclosures), "| AU1:", a.byline.status);
  }
  mkdirSync("test-results", { recursive: true });
  writeFileSync("test-results/pipeline-real.json", JSON.stringify({ run_at: new Date().toISOString(), out }, null, 2));
})();
