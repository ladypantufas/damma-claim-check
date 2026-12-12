// Compares extraction models on speed, tokens and quality. Same prompt, schema and
// validation as the app. Usage: NODE_USE_ENV_PROXY=1 npx tsx scripts/bench-models.ts [real-cases-dir]
// Synthetic cases have expected answers; real cases (texts outside the repo) only show agreement.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import path from "node:path";
import { buildExtractionPrompt } from "../src/lib/claims/prompt";
import { CLAIMS_JSON_SCHEMA, validateClaims, type Claim } from "../src/lib/claims/schema";

const MODELS = ["openai/gpt-oss-120b", "qwen/qwen3.8-27b"];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function call(model: string, text: string) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const t0 = Date.now();
    const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: "Bearer dummy" },
      body: JSON.stringify({ model, temperature: 0, messages: [{ role: "user", content: buildExtractionPrompt(text) }],
        response_format: { type: "json_schema", json_schema: { name: "claims", schema: CLAIMS_JSON_SCHEMA } } }),
    });
    const ms = Date.now() - t0;
    if (res.status === 429) { await sleep(Math.min((Number(res.headers.get("retry-after")) || 15) * 1000, 40_000)); continue; }
    const j = (await res.json()) as { usage?: { total_tokens?: number; prompt_tokens?: number; completion_tokens?: number }; choices?: { message?: { content?: string } }[]; error?: { message?: string } };
    if (!res.ok) return { ms, error: `HTTP ${res.status} ${j.error?.message?.slice(0, 120) ?? ""}`, claims: [] as Claim[], usage: j.usage };
    let parsed: unknown = null;
    try { parsed = JSON.parse(j.choices?.[0]?.message?.content ?? ""); } catch { return { ms, error: "invalid JSON", claims: [] as Claim[], usage: j.usage }; }
    const v = validateClaims(parsed, text);
    return { ms, error: null, claims: v.claims, usage: j.usage };
  }
  return { ms: 0, error: "rate limited", claims: [] as Claim[], usage: undefined };
}

const key = (c: { metric: string; claimed_value: number }) => `${c.metric}:${Number(c.claimed_value.toPrecision(6))}`;

(async () => {
  const { cases } = JSON.parse(readFileSync("tests/fixtures/extraction-cases.json", "utf8")) as { cases: { id: string; text: string; expected: { metric: string; claimed_value: number }[] }[] };
  const dir = process.argv[2];
  const real = dir && existsSync(dir) ? ["a.txt", "b.txt", "c.txt"].map((f) => ({ id: `real-${f}`, text: readFileSync(path.join(dir, f), "utf8"), expected: null })) : [];
  const out = [];
  for (const c of [...cases, ...real]) {
    // Both models at the same time (separate rate limits per model).
    const t0 = Date.now();
    const rs = await Promise.all(MODELS.map((m) => call(m, c.text)));
    const parallelMs = Date.now() - t0;
    const sets = rs.map((r) => new Set(r.claims.map(key)));
    const both = [...sets[0]].filter((k) => sets[1].has(k));
    const onlyOne = [...new Set([...sets[0], ...sets[1]])].filter((k) => !both.includes(k));
    const exp = c.expected ? new Set(c.expected.map(key)) : null;
    const score = (s: Set<string>) => (exp ? [...exp].every((k) => s.has(k)) && [...s].every((k) => exp.has(k)) : null);
    const row = {
      id: c.id, parallel_ms: parallelMs, agree: both, only_one: onlyOne,
      results: MODELS.map((m, i) => ({ model: m, ms: rs[i].ms, tokens: rs[i].usage?.total_tokens ?? null, prompt: rs[i].usage?.prompt_tokens ?? null, completion: rs[i].usage?.completion_tokens ?? null, error: rs[i].error, claims: [...sets[i]], correct: score(sets[i]) })),
      intersection_correct: exp ? score(new Set(both)) : null,
    };
    out.push(row);
    console.log(row.id, row.parallel_ms + "ms", row.results.map((r) => `${r.model.split("/")[1]} ${r.ms}ms ${r.tokens}t ${r.error ?? ""} ${r.correct === null ? "" : r.correct ? "OK" : "X"}`).join(" | "), "| only one:", onlyOne.join(","));
    await sleep(8000); // stay under 8,000 tokens per minute per model
  }
  mkdirSync("test-results", { recursive: true });
  writeFileSync("test-results/bench-models.json", JSON.stringify({ run_at: new Date().toISOString(), out }, null, 2));
})();
