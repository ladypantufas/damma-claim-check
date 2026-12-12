// Runs real headlines through /api/extract (Gemini) and /api/check (CoinGecko).
// Usage: NODE_USE_ENV_PROXY=1 node scripts/run-real-checks.mjs [fixture] [base_url]
// Each claim is checked twice: as extracted (no address in a headline) and with
// the contract address added, as the person would do in the review step.
import { readFileSync } from "node:fs";

const file = process.argv[2] ?? "tests/fixtures/real-headlines-2026-12-12.json";
const base = process.argv[3] ?? "http://localhost:3000";
const { cases } = JSON.parse(readFileSync(file, "utf8"));

async function post(path, body) {
  const r = await fetch(base + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return { status: r.status, json: await r.json() };
}

const report = [];
for (const c of cases) {
  const ex = await post("/api/extract", { text: c.text });
  const entry = { ...c, extract_status: ex.status, extracted: ex.json.claims ?? [], extract_error: ex.json.error ?? null, without_address: null, with_address: null };
  if (ex.status === 200 && entry.extracted.length) {
    entry.without_address = await post("/api/check", { text: c.text, claims: entry.extracted, published_at: c.published_at });
    // Only claims about this case's token get its address (a claim about WLFI must not get TRUMP's).
    const names = (c.token_names ?? []).map((n) => n.toLowerCase());
    const isThisToken = (cl) => names.some((n) => (cl.token_mention ?? "").toLowerCase().includes(n));
    const withAddr = entry.extracted.map((cl) => (isThisToken(cl) ? { ...cl, contract_address: c.contract_address_added_in_review } : cl));
    entry.with_address = await post("/api/check", { text: c.text, claims: withAddr, published_at: c.published_at });
  }
  report.push(entry);
  const line = (r) => r?.json?.results?.map((x) => `${x.metric}=${x.qualifier && x.qualifier !== "exact" ? x.qualifier + ":" : ""}${x.claimed_value}${x.period ? "/" + x.period : ""} -> ${x.verdict}${x.inconclusive_reason ? " (" + x.inconclusive_reason + ")" : ""}${x.coingecko_value_at_publication != null ? " real=" + Number(x.coingecko_value_at_publication).toPrecision(4) : ""}${x.difference ? " diff=" + x.difference : ""}`).join("; ") ?? r?.json?.error ?? "-";
  console.log(`\n${c.published_at} | ${c.text}\n  extracted: ${entry.extracted.length} (${ex.status})\n  sem endereço: ${line(entry.without_address)}\n  com endereço: ${line(entry.with_address)}`);
}
console.log("\nJSON:" + JSON.stringify(report));
