// Builds and stores a report for a REAL text kept outside the repo (copyright),
// with the same steps as POST /api/report but without its length limit.
// Usage: NODE_USE_ENV_PROXY=1 npx tsx scripts/run-report-real.ts <text file> <published_at> [article_url] [author_handle] [addresses JSON, e.g. {"WIF":"EKpQ..."}]
import { readFileSync } from "node:fs";
import { extractClaims } from "../src/lib/claims/gemini";
import { runProvenance } from "../src/lib/provenance";
import { buildReport } from "../src/lib/report/build";
import { inputHash, saveReport } from "../src/lib/report/store";

(async () => {
  const [file, published_at, article_url = null, author_handle = null, addr = "{}"] = process.argv.slice(2);
  const addresses = JSON.parse(addr) as Record<string, string>; // what a person adds in review
  const text = readFileSync(file, "utf8").trim();
  const input = { text, author_handle, published_at, article_url };
  const extraction = await extractClaims(text);
  const reviewed = extraction.claims.map((c) => ({ ...c, contract_address: c.contract_address ?? addresses[(c.token_mention ?? "").toUpperCase().replace(/^\$/, "")] ?? null }));
  const provenance = await runProvenance({ ...input, contract_addresses: [...new Set(Object.values(addresses))] });
  const stored = await buildReport(input, extraction, reviewed, provenance);
  await saveReport(stored, inputHash(input, reviewed), stored.report.steps.step4_blocks.run);
  console.log(stored.report.report_id, stored.sha256, extraction.model, JSON.stringify(stored.report.summary));
})();
