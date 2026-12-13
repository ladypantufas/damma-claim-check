// Runs only the Brazilian market block (no LLM) on a REAL text kept outside the repo (copyright).
// Usage: NODE_USE_ENV_PROXY=1 npx tsx scripts/run-br-market-real.ts <text file> <published_at ISO>
import { readFileSync } from "node:fs";
import { checkBrClaims, findBrClaims } from "../src/lib/market-br/check";

(async () => {
  const [file, publishedAt] = process.argv.slice(2);
  const claims = findBrClaims(readFileSync(file, "utf8"));
  const checked = await checkBrClaims(claims, publishedAt);
  console.log(JSON.stringify({ published_at: publishedAt, found: claims.length, checked }, null, 2));
})();
