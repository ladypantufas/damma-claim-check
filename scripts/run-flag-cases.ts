// Real run of the step 2 flags (unsupported conclusion, out of context) on SYNTHETIC texts.
// Usage: NODE_USE_ENV_PROXY=1 npx tsx scripts/run-flag-cases.ts
import { writeFileSync, mkdirSync } from "node:fs";
import { extractClaims } from "../src/lib/claims/gemini";
const texts = [
  "JUP fell 18% in the last 24 hours. This proves Jupiter is finished as a project. Volume was $300M.",
  "O BONK subiu 12% hoje. A alta foi causada pela listagem na Coinbase. Minha receita de bolo leva 3 ovos.",
  "SOL is trading at $140 after a 5% gain in 24h, according to CoinGecko data.",
];
(async () => {
  const out = [];
  for (const t of texts) {
    const r = await extractClaims(t, { fresh: true });
    out.push({ text: t, model: r.model, context_flags: r.context_flags, not_checkable: r.not_checkable, claims: r.claims.length });
    console.log(r.model, JSON.stringify(r.context_flags), "| nc:", JSON.stringify(r.not_checkable));
  }
  mkdirSync("test-results", { recursive: true });
  writeFileSync("test-results/flags.json", JSON.stringify({ run_at: new Date().toISOString(), out }, null, 2));
})();
