// REAL data snapshot (no network in the test): captured on 14/12/2026 around 21h Brasília from
// api.llama.fi and api.bcb.gov.br (browser), saved in tests/fixtures. It checks that the code reads
// the real response shapes and gives the expected verdicts with real values.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { checkBrClaims, findBrClaims } from "../src/lib/market-br/check";
import { checkDefiClaims, findDefiClaims, KNOWN_SOLANA } from "../src/lib/defillama/check";

const fx = (f: string) => JSON.parse(readFileSync(path.join(__dirname, "fixtures", f), "utf8"));
const llama = fx("defillama-1214.json");
const bcb = fx("bcb-sgs-1214.json");
const day = (s: number) => new Date(s * 1000).toISOString().slice(0, 10);
const series = async (m: string, slug: string) => {
  const r = llama[`${m}:${slug}`];
  if (!r) throw new Error("HTTP 404");
  return r.map(([t, v]: [number, number]) => ({ date: day(t), value: v }));
};
const sgs = async (code: number, from: string, to: string) =>
  (bcb[String(code)] ?? [])
    .map((r: { data: string; valor: string }) => ({ date: `${r.data.slice(6)}-${r.data.slice(3, 5)}-${r.data.slice(0, 2)}`, value: Number(r.valor) }))
    .filter((r: { date: string }) => r.date >= from && r.date <= to);
const PUB = "2026-12-14T15:00:00Z";

test("Banco Central, real values: IPCA 12 months and November, PTAX, Selic; a wrong October IPCA", async () => {
  const r = await checkBrClaims(findBrClaims("A inflação acumulada em 12 meses ficou em 4,82%, e o IPCA de novembro foi de 0,36%. O dólar fechou a R$ 5,77. O Banco Central manteve a Selic em 13,75%. O IPCA de outubro foi de 0,90%."), PUB, { sgs, lang: "pt" });
  assert.deepEqual(r.map((c) => [c.metric, c.verdict]), [["ipca_12m", "confirmed"], ["ipca_month", "confirmed"], ["usd_brl", "confirmed"], ["selic_target", "confirmed"], ["ipca_month", "inaccurate"]]);
});

test("DefiLlama, real values: product, parent (all products) and a wrong number", async () => {
  const text = "Raydium's trading volume hit $120 million in the last 24 hours. Pump Fun's weekly trading volume was $1.6 billion. Pump Fun revenue was $750K yesterday. Jupiter has a TVL of $1.4 billion. Jupiter fees reached $5 million yesterday.";
  const r = await checkDefiClaims(findDefiClaims(text, KNOWN_SOLANA), PUB, { series });
  assert.deepEqual(r.map((c) => [c.metric, c.source_slug, c.verdict]), [
    ["dex_volume", "raydium", "confirmed"],
    ["dex_volume", "pump", "confirmed"], // pump.fun alone is ~US$ 0,58 bi in 7 days; the brand (Pump) is ~US$ 1,6 bi
    ["revenue", "pump.fun", "confirmed"],
    ["tvl", "jupiter", "confirmed"],
    ["fees", "jupiter", "inaccurate"],
  ]);
});
