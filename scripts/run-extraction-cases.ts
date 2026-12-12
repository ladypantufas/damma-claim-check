// Runs the synthetic extraction cases against the real language model and
// compares metric, value, period and contract with the expected output.
// Usage: NODE_USE_ENV_PROXY=1 npx tsx --env-file-if-exists=.env.local scripts/run-extraction-cases.ts

import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { extractClaims } from "../src/lib/claims/gemini";

interface Expected { metric: string; claimed_value: number; period?: string; contract_address?: string }
interface Case { id: string; lang: string; text: string; expected: Expected[] }

/** Map common ways of writing a window to a short form ("24 hours" -> "24h", "week" -> "7d"). */
function normalizePeriod(p: string | null): string | null {
  if (!p) return null;
  const s = p.toLowerCase().trim();
  if (/week|semana/.test(s)) return "7d";
  if (/^(today|hoje|day|dia|1d)$/.test(s)) return "24h";
  const m = s.match(/^(\d+)\s*(h|hours?|horas?|d|days?|dias?)$/);
  if (m) return m[1] + (m[2].startsWith("h") ? "h" : "d");
  return s;
}

const close = (a: number, b: number) => Math.abs(a - b) <= Math.max(1e-12, Math.abs(b) * 1e-6);

async function main() {
  const { cases } = JSON.parse(readFileSync("tests/fixtures/extraction-cases.json", "utf8")) as { cases: Case[] };
  const results = [];
  let passed = 0;
  for (const c of cases) {
    const out = await extractClaims(c.text, { fresh: true });
    const problems: string[] = [];
    // Cross-check: extra claims found by one model only are flagged for review, not errors.
    const extra = out.claims.filter((x) => !c.expected.some((e) => e.metric === x.metric && close(x.claimed_value, e.claimed_value)));
    const unflagged = extra.filter((x) => (x.found_by?.length ?? 2) > 1);
    if (unflagged.length) problems.push(`${unflagged.length} extra claim(s) not flagged for review`);
    if (extra.length) console.log(`  ${c.id}: ${extra.length} extra claim(s) flagged for review (${extra.map((x) => x.claimed_value).join(", ")})`);
    for (const exp of c.expected) {
      const hit = out.claims.find((x) => x.metric === exp.metric && close(x.claimed_value, exp.claimed_value));
      if (!hit) { problems.push(`missing ${exp.metric}=${exp.claimed_value}`); continue; }
      if (exp.period && normalizePeriod(hit.period) !== exp.period)
        problems.push(`period: expected ${exp.period}, got ${hit.period}`);
      if (exp.contract_address && hit.contract_address !== exp.contract_address) problems.push("contract_address mismatch");
    }
    const ok = problems.length === 0;
    if (ok) passed++;
    console.log(`${ok ? "PASS" : "FAIL"} ${c.id}${ok ? "" : ": " + problems.join("; ")}`);
    results.push({ id: c.id, ok, problems, output: out });
  }
  console.log(`\n${passed}/${cases.length} passed`);
  mkdirSync("test-results", { recursive: true });
  writeFileSync("test-results/extraction.json", JSON.stringify({ run_at: new Date().toISOString(), passed, total: cases.length, results }, null, 2));
}

main().catch((e) => { console.error(e); process.exit(1); });
