import { test } from "node:test";
import assert from "node:assert/strict";
import { checkBrClaims, findBrClaims, weeklyChange } from "../src/lib/market-br/check";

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
