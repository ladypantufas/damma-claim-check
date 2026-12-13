import { test } from "node:test";
import assert from "node:assert/strict";
import { checkBrClaims, divergenceText, findBrClaims, weeklyChange } from "../src/lib/market-br/check";

const text = `O Ibovespa registrou queda de 3% nesta semana, com 164.174,38 pontos.
Código\tEmpresa\tVariação na semana
NATU3\tNatura\t3,99%
HAPV3\tHapvida\t-19,16%
Fonte: Investing
O Copom manteve a taxa Selic em 13,75% ao ano. A Selic deve cair para 12,00% em 2027.`;

test("finder: Ibovespa change with sign, points, weekly table rows, Selic; no forecast", () => {
  const c = findBrClaims(text);
  assert.deepEqual(c.map((x) => [x.metric, x.asset, x.claimed_value]), [
    ["weekly_change_pct", "^BVSP", -3], ["index_points", "^BVSP", 164174.38],
    ["weekly_change_pct", "NATU3", 3.99], ["weekly_change_pct", "HAPV3", -19.16], ["selic_target", "SELIC", 13.75],
  ]);
  assert.equal(findBrClaims("A reforma muda o aluguel em 2027.").length, 0);
});

test("weekly change = last close of the week vs last close before Monday", () => {
  const closes = [{ date: "2026-12-04", close: 100 }, { date: "2026-12-08", close: 101 }, { date: "2026-12-11", close: 97 }];
  const w = weeklyChange(closes, "2026-12-12")!;
  assert.equal(w.from.date, "2026-12-04");
  assert.equal(Math.round(w.pct * 100) / 100, -3);
});

test("checker: confirmed, wrong sign is inaccurate, Selic from SGS", async () => {
  const closes = async () => [{ date: "2026-12-04", close: 100 }, { date: "2026-12-11", close: 97 }];
  const sgs = async () => [{ date: "2026-12-11", value: 13.75 }];
  const r = await checkBrClaims(
    [{ quote: "q", metric: "weekly_change_pct", asset: "^BVSP", claimed_value: -3 }, { quote: "q", metric: "weekly_change_pct", asset: "X", claimed_value: 3 }, { quote: "q", metric: "selic_target", asset: "SELIC", claimed_value: 13.75 }],
    "2026-12-12T15:09:00Z", { closes, sgs },
  );
  assert.deepEqual(r.map((x) => x.verdict), ["confirmed", "inaccurate", "confirmed"]);
  assert.equal(r[2].evidence_strength, "concludes");
});

test("finder: 'Fonte: X' after a table names the source of its rows; 'segundo X' in a sentence", () => {
  const c = findBrClaims(text);
  assert.equal(c.find((x) => x.asset === "NATU3")?.cited_source, "Investing");
  assert.equal(c.find((x) => x.asset === "HAPV3")?.cited_source, "Investing");
  assert.equal(c.find((x) => x.metric === "index_points")?.cited_source ?? null, null);
  assert.equal(findBrClaims("Segundo a B3, o Ibovespa caiu 2% na semana.")[0].cited_source, "B3");
});

test("checker: outside tolerance with a cited source = differs_from_cited_source, with what diverges", async () => {
  const closes = async () => [{ date: "2026-12-04", close: 34.54 }, { date: "2026-12-11", close: 34.91 }];
  const r = await checkBrClaims(
    [{ quote: "VIVT3 0,90%", metric: "weekly_change_pct", asset: "VIVT3", claimed_value: 0.9, cited_source: "Investing" }, { quote: "q", metric: "weekly_change_pct", asset: "VIVT3", claimed_value: 0.9 }],
    "2026-12-12T15:09:00Z", { closes },
  );
  assert.deepEqual(r.map((x) => x.verdict), ["differs_from_cited_source", "inaccurate"]);
  const d = r[0].divergence!;
  assert.equal(d.text_value, 0.9);
  assert.equal(d.our_value, 1.07);
  assert.equal(d.difference, -0.17);
  assert.equal(d.cited_source, "Investing");
  assert.ok(d.rounding_range![0] < 1.07 && d.rounding_range![1] > 1.07);
  assert.match(divergenceText(d), /cites Investing.*brapi\.dev gives 1\.07%.*hypotheses/);
});
