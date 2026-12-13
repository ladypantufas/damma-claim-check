// Real run of the out-of-context check on SYNTHETIC texts (3 with an inserted sentence, 3 clean).
// Usage: NODE_USE_ENV_PROXY=1 npx tsx scripts/run-context-cases.ts
import { writeFileSync, mkdirSync } from "node:fs";
import { checkOutOfContext } from "../src/lib/provenance/context";
const cases = [
  { text: "O BONK subiu 12% hoje. A alta foi causada pela listagem na Coinbase. Minha receita de bolo leva 3 ovos.", expect: ["Minha receita de bolo leva 3 ovos."] },
  { text: "JUP fell 18% in the last 24 hours. Volume was $300M. The Lakers won by 12 points last night. Traders are watching the $0.80 support.", expect: ["The Lakers won by 12 points last night."] },
  { text: "Solana DEX volume hit a record this week. Raydium led with $2B. I just adopted a puppy named Max! Jupiter came second.", expect: ["I just adopted a puppy named Max!"] },
  { text: "WIF jumped 20% today. Many traders bought the dip. This coin will go 10x, trust me. NFA.", expect: [] },
  { text: "O SOL está cotado a US$ 140. O volume em 24h foi de US$ 3 bilhões. Analistas esperam volatilidade. Faça sua própria pesquisa.", expect: [] },
  { text: "PYTH market cap reached $1.2B. The team announced a new oracle partnership. Follow us for more updates. Good morning, Solana fam!", expect: [] },
];
(async () => {
  const out = [];
  let ok = 0;
  for (const c of cases) {
    const r = await checkOutOfContext(c.text);
    const got = r.flags.map((f) => f.quote);
    const pass = JSON.stringify(got) === JSON.stringify(c.expect);
    if (pass) ok++;
    console.log(pass ? "PASS" : "FAIL", r.status, JSON.stringify(got));
    out.push({ ...c, got, pass, result: r });
  }
  console.log(`${ok}/${cases.length}`);
  mkdirSync("test-results", { recursive: true });
  writeFileSync("test-results/context.json", JSON.stringify({ run_at: new Date().toISOString(), ok, total: cases.length, out }, null, 2));
})();
