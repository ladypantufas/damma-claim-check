// Measures how much step 3 (attributed statements) varies on the same text (F31).
// Each run is a fresh call to the model: the cache is switched off.
//
//   NODE_USE_ENV_PROXY=1 npx tsx scripts/measure-statements.ts <text file> [--runs 4] [--old] [--out result.json]
//
// --old runs the previous free-form call (STRUCTURED_STATEMENTS=off) instead of the closed questions.
// Real texts are not in this repository (copyright).

import { readFileSync, writeFileSync } from "node:fs";

const args = process.argv.slice(2);
const opt = (n: string) => (args.includes(n) ? args[args.indexOf(n) + 1] : undefined);
const file = args.find((a, i) => !a.startsWith("--") && !(i > 0 && ["--runs", "--out"].includes(args[i - 1])));
if (!file) {
  console.error("Usage: npx tsx scripts/measure-statements.ts <text file> [--runs 4] [--old] [--out file.json]");
  process.exit(2);
}
const runs = Number(opt("--runs") ?? 4);
process.env.EXTRACTION_CACHE_DIR = "";
if (args.includes("--old")) process.env.STRUCTURED_STATEMENTS = "off";

// Records token usage of each model call.
const usage: unknown[] = [];
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
  const res = await realFetch(input, init);
  try {
    const body = (await res.clone().json()) as { usage?: unknown };
    if (body.usage) usage.push(body.usage);
  } catch {
    /* not JSON */
  }
  return res;
}) as typeof fetch;

(async () => {
  const { segmentText } = await import("../src/lib/provenance/segment");
  const statements = await import("../src/lib/provenance/statements");
  const { cacheClear } = await import("../src/lib/claims/cache");
  const text = segmentText(readFileSync(file, "utf8")).body_text;
  const out: { run: number; seconds: number; status: string; detail: string; attributed: { speaker: string; role: string | null; interested: boolean; confidence?: number; quote: string }[]; opinions: number; facts: number; usage: unknown }[] = [];
  for (let i = 1; i <= runs; i++) {
    cacheClear(); // every run calls the model
    const t0 = Date.now();
    const before = usage.length;
    const r = await statements.checkStatements(text);
    const row = {
      run: i,
      seconds: (Date.now() - t0) / 1000,
      status: r.status,
      detail: r.detail,
      attributed: r.attributed.map((a) => ({ speaker: a.speaker, role: a.role, interested: a.interested_source, confidence: a.confidence, quote: a.quote.slice(0, 80) })),
      opinions: r.opinions.length,
      facts: r.facts?.length ?? 0,
      usage: usage.slice(before),
    };
    out.push(row);
    console.log(`run ${i}: ${r.status}, ${row.attributed.length} attributed (${row.attributed.filter((a) => a.interested).length} interested), ${row.opinions} opinions, ${row.facts} facts, ${row.seconds}s`);
  }
  const counts = out.map((r) => r.attributed.length);
  console.log(`attributed per run: ${counts.join(", ")} (min ${Math.min(...counts)}, max ${Math.max(...counts)})`);
  const outFile = opt("--out");
  if (outFile) writeFileSync(outFile, JSON.stringify({ file: file.split("/").pop(), method: args.includes("--old") ? "previous" : "structured", runs: out }, null, 2));
})();
