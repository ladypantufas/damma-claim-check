// SYNTHETIC cases for P4 of the failure log (13/12/2026): numbers left unchecked (F19, F20, F21).
import { test } from "node:test";
import assert from "node:assert/strict";
import { BR_MAX_ASSETS, checkBrClaims, findBrClaims } from "../src/lib/market-br/check";
import { hasMarketNumber, journalisticBlock } from "../src/lib/journalistic/block";

const TABLE = ["Código\tEmpresa\tVariação na semana", "AAAA3\tEmpresa A\t3,99%", "BBBB4\tEmpresa B S.A.\t-1,25%", "Fonte: Fonte X", "O texto continua."].join("\n");

test("F20: the same weekly table is read with TAB, with spaces or with one cell per line", () => {
  const withTab = findBrClaims(TABLE);
  const spaces = findBrClaims(TABLE.replace(/\t/g, " "));
  const cells = findBrClaims(TABLE.replace(/\t/g, "\n"));
  for (const r of [withTab, spaces, cells]) {
    assert.deepEqual(r.map((c) => [c.asset, c.claimed_value, c.cited_source]), [["AAAA3", 3.99, "Fonte X"], ["BBBB4", -1.25, "Fonte X"]]);
  }
  // A sentence that mentions "variação na semana" is not a table header.
  assert.deepEqual(findBrClaims("A variação na semana foi grande para a CCCC3, que subiu 2,10% na semana."), [{ quote: "A variação na semana foi grande para a CCCC3, que subiu 2,10% na semana.", metric: "weekly_change_pct", asset: "CCCC3", claimed_value: 2.1, cited_source: null }]);
});

test("F21: assets over the limit are 'not_checked', not 'inconclusive'", async () => {
  const claims = Array.from({ length: BR_MAX_ASSETS + 2 }, (_, i) => ({ quote: `T${i}`, metric: "weekly_change_pct" as const, asset: `AA${String.fromCharCode(65 + i)}A3`, claimed_value: 1 }));
  const r = await checkBrClaims(claims, "2026-12-12T15:00:00Z", { closes: async () => [] });
  assert.equal(r.filter((c) => c.verdict === "not_checked").length, 2);
  assert.equal(r.filter((c) => c.verdict === "inconclusive").length, BR_MAX_ASSETS);
});

test("F19: a general fact with a market number is marked as not checked; tax rates are not market numbers", () => {
  assert.equal(hasMarketNumber("O bitcoin superou por um breve período os US$ 55 mil na quarta-feira."), true);
  assert.equal(hasMarketNumber("Na segunda, o papel chegou a subir 6,48%."), true);
  assert.equal(hasMarketNumber("A alíquota sobre criptoativos será de 17,5%."), false);
  assert.equal(hasMarketNumber("Os embarques subiram 84,4% em 2025."), false);
  const j = journalisticBlock([{ quote: "O bitcoin superou por um breve período os US$ 55 mil na quarta-feira.", kind: "number" }], [], []);
  assert.equal(j.facts[0].market_number_not_checked, true);
  assert.match(j.facts[0].detail, /market number that no data block checked/);
});
