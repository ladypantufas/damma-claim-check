// SIMULATED data (no network): 14/12/2026, IPCA and US dollar PTAX inside the Brazilian market block.
// Values below are made up for the tests, not real SGS records.
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkBrClaims, findBrClaims } from "../src/lib/market-br/check";
import { IPCA_12M_SERIES, IPCA_MONTH_SERIES, PTAX_SELL_SERIES } from "../src/lib/market-br/sources";
import { journalisticBlock } from "../src/lib/journalistic/block";

const PUB = "2026-12-14T15:00:00Z";
const FAKE: Record<number, { date: string; value: number }[]> = {
  [IPCA_12M_SERIES]: [{ date: "2026-10-01", value: 4.71 }, { date: "2026-11-01", value: 4.46 }],
  [IPCA_MONTH_SERIES]: [{ date: "2026-11-01", value: 0.39 }],
  [PTAX_SELL_SERIES]: [{ date: "2026-12-11", value: 5.4321 }, { date: "2026-12-14", value: 5.4012 }],
};
const sgs = async (code: number, from: string, to: string) => FAKE[code].filter((r) => r.date >= from && r.date <= to);
const check = (text: string) => checkBrClaims(findBrClaims(text), PUB, { sgs, lang: "pt" });

test("finder: both IPCA numbers of one sentence, dollar; targets, predictions, IPCA+ and periodless IPCA skipped", () => {
  const c = findBrClaims("A inflação acumulada em 12 meses ficou em 4,5%, e o IPCA de novembro foi de 0,39%. O dólar fechou a R$ 5,45. A meta de inflação é de 3% em 12 meses. O IPCA deve ficar em 4% em 12 meses. Tesouro IPCA+ 2032 a 7,5% em 12 meses. A inflação subiu 0,5%.");
  assert.deepEqual(c.map((x) => [x.metric, x.claimed_value, x.period?.month ?? null]), [["ipca_12m", 4.5, null], ["ipca_month", 0.39, 11], ["usd_brl", 5.45, null]]);
});

test("IPCA 12 months: rounding of the text counts, last two months are candidates, outside is inaccurate", async () => {
  assert.equal((await check("A inflação em 12 meses ficou em 4,5%."))[0].verdict, "confirmed");
  const oct = (await check("A inflação em 12 meses ficou em 4,71%."))[0];
  assert.equal(oct.verdict, "confirmed");
  assert.equal(oct.source_value, 4.71);
  const off = (await check("A inflação em 12 meses ficou em 5,2%."))[0];
  assert.equal(off.verdict, "inaccurate");
  assert.equal(off.divergence?.our_value, 4.46);
});

test("monthly IPCA, month after publication goes to the year before; dollar PTAX at 2%", async () => {
  const r = await check("O IPCA de novembro foi de 0,39%. O dólar fechou a R$ 5,50. O dólar chegou a R$ 6,10.");
  assert.deepEqual(r.map((x) => x.verdict), ["confirmed", "confirmed", "inaccurate"]);
  assert.equal(r[1].evidence_strength, "indicates");
  const dec = await checkBrClaims(findBrClaims("O IPCA de dezembro foi de 0,52%."), "2027-01-20T12:00:00Z", { sgs: async (_c, from) => (from === "2026-12-01" ? [{ date: "2026-12-01", value: 0.52 }] : []), lang: "pt" });
  assert.equal(dec[0].verdict, "confirmed");
});

test("journalistic block: IPCA is an official record (weight 1), the dollar is not", async () => {
  const text = "O IPCA de novembro foi de 0,39%. O dólar fechou a R$ 5,50.";
  const br = await check(text);
  const j = journalisticBlock([{ quote: "O IPCA de novembro foi de 0,39%.", kind: "number" }], [], [], br, "pt");
  assert.equal(j.facts[0].verdict, "supported");
  assert.equal(j.facts[0].evidence[0].weight, 1);
});

test("source down: inconclusive, never blocks the report", async () => {
  const [r] = await checkBrClaims(findBrClaims("O dólar fechou a R$ 5,45."), PUB, { sgs: async () => { throw new Error("down"); }, lang: "pt" });
  assert.equal(r.verdict, "inconclusive");
});

test("journalistic block: two IPCA numbers in one sentence give one fact, and a wrong one is not hidden", async () => {
  const br = await check("A inflação em 12 meses ficou em 4,5%, e o IPCA de novembro foi de 0,80%.");
  const j = journalisticBlock([], [], [], br, "pt");
  assert.equal(j.facts.length, 1);
  assert.equal(j.facts[0].verdict, "refuted");
  assert.equal(j.facts[0].evidence.length, 2);
});
