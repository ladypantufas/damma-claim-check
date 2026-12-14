// SIMULATED data (no network): 14/12/2026, extra cross-checks with Banco Central (IPCA and US dollar),
// outside the official report. Values below are made up for the tests, not real SGS records.
import { test } from "node:test";
import assert from "node:assert/strict";
import { crossCheckBcb, findCrossClaims, IPCA_12M_SERIES, IPCA_MONTH_SERIES, PTAX_SELL_SERIES } from "../src/lib/crosscheck/bcb";

const PUB = "2026-12-14";
const FAKE: Record<number, { date: string; value: number }[]> = {
  [IPCA_12M_SERIES]: [{ date: "2026-09-01", value: 4.9 }, { date: "2026-10-01", value: 4.71 }, { date: "2026-11-01", value: 4.46 }],
  [IPCA_MONTH_SERIES]: [{ date: "2026-11-01", value: 0.39 }],
  [PTAX_SELL_SERIES]: [{ date: "2026-12-11", value: 5.4321 }, { date: "2026-12-14", value: 5.4012 }],
};
const series = async (code: number, from: string, to: string) => FAKE[code].filter((r) => r.date >= from && r.date <= to);

test("finder: IPCA 12 months, named month and dollar; skips targets, predictions and periodless IPCA", () => {
  const c = findCrossClaims(
    "A inflação acumulada em 12 meses ficou em 4,5%. O IPCA de novembro foi de 0,39%. O dólar fechou a R$ 5,40. A meta de inflação é de 3% em 12 meses. O IPCA deve ficar em 4% em 12 meses. A inflação subiu 0,5%.",
    PUB,
  );
  assert.deepEqual(c.map((x) => [x.metric, x.claimed_value, x.month]), [["ipca_12m", 4.5, null], ["ipca_month", 0.39, "2026-11"], ["usd_brl", 5.4, null]]);
});

test("month later than publication goes to the year before", () => {
  assert.equal(findCrossClaims("O IPCA de dezembro foi de 0,52%.", "2026-03-10")[0].month, "2025-12");
});

test("IPCA 12 months: rounding of the text counts; last two months are candidates", async () => {
  const [a] = await crossCheckBcb("A inflação em 12 meses ficou em 4,5%.", PUB, { series });
  assert.equal(a.verdict, "consistent");
  assert.equal(a.official_ref, "2026-11");
  const [b] = await crossCheckBcb("A inflação em 12 meses ficou em 4,71%.", PUB, { series });
  assert.equal(b.verdict, "consistent");
  assert.equal(b.official_ref, "2026-10");
  const [c] = await crossCheckBcb("A inflação em 12 meses ficou em 5,2%.", PUB, { series });
  assert.equal(c.verdict, "diverges");
});

test("monthly IPCA and dollar PTAX", async () => {
  const r = await crossCheckBcb("O IPCA de novembro foi de 0,39%. O dólar fechou a R$ 5,42. O dólar fechou a R$ 5,50. O dólar chegou a R$ 6,10.", PUB, { series });
  assert.deepEqual(r.map((x) => x.verdict), ["consistent", "consistent", "consistent", "diverges"]);
  assert.equal(r[1].official_ref, "2026-12-14");
});

test("source down: inconclusive, never blocks", async () => {
  const [r] = await crossCheckBcb("O dólar fechou a R$ 5,42.", PUB, { series: async () => { throw new Error("down"); } });
  assert.equal(r.verdict, "inconclusive");
});
