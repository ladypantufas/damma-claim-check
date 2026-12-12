// Builds and stores a report for a REAL text kept outside the repo (copyright),
// with the same steps as POST /api/report but without its length limit.
// Usage: NODE_USE_ENV_PROXY=1 npx tsx scripts/run-report-real.ts <text file> <published_at> [article_url] [author_handle]
import { readFileSync } from "node:fs";
import { extractClaims } from "../src/lib/claims/gemini";
import { runProvenance } from "../src/lib/provenance";
import { buildReport } from "../src/lib/report/build";
import { inputHash, saveReport } from "../src/lib/report/store";

(async () => {
  const [file, published_at, article_url = null, author_handle = null] = process.argv.slice(2);
  const text = readFileSync(file, "utf8").trim();
  const input = { text, author_handle, published_at, article_url };
  const extraction = await extractClaims(text);
  const provenance = await runProvenance({ ...input, contract_addresses: [] });
  const stored = await buildReport(input, extraction, extraction.claims, provenance);
  await saveReport(stored, inputHash(input, extraction.claims), stored.report.steps.step4_topic_block);
  console.log(stored.report.report_id, stored.sha256, extraction.model, JSON.stringify(stored.report.summary));
})();
