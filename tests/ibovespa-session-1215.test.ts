// Caso real enviado pela Bianca em 15/12/2026: frases de Ibovespa e Selic caíam em "Fora de todo bloco".
// Selic: dado REAL (fixture capturada do SGS 432). Ibovespa: dado SIMULADO (brapi bloqueada nesta
// nuvem), marcado como tal; o teste ao vivo fica com a Ev.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { checkBrClaims, findBrClaims, sessionDate } from "../src/lib/market-br/check";

const TEXT = `O Ibovespa fechou em queda nesta quinta-feira (10), perdendo o patamar dos 165 mil pontos no pior momento, com incertezas sobre o cenário fiscal brasileiro somando-se a perspectivas de novos aumentos de juros nos Estados Unidos e de manutenção da taxa da Selic em nível restritivo ao longo do próximo ano.

O principal indicador do mercado de ações brasileiro cedeu cerca de 1,6%, a 165.566,43 pontos, tendo marcado 164.871,33 na mínima e 168.111,43 na máxima.

Em decisão unânime, o colegiado interrompeu pelo segundo encontro consecutivo o ciclo de cortes da Selic, iniciado em março deste ano, quando a taxa estava em 15% ao ano.`;

const selic = JSON.parse(fs.readFileSync(new URL("./fixtures/bcb-selic-2026-03.json", import.meta.url), "utf8")).rows as { date: string; value: number }[];
// SIMULADO: fechamentos coerentes com o texto, não são cotações reais.
const SIMULATED = [
  { date: "2026-12-09", close: 168260.0, high: 168900.0, low: 167500.0 },
  { date: "2026-12-10", close: 165566.43, high: 168111.43, low: 164871.33 },
];
const deps = { lang: "pt" as const, closes: async () => SIMULATED, sgs: async (_c: number, from: string, to: string) => selic.filter((r) => r.date >= from && r.date <= to) };

test("acha as frases de Ibovespa (com sinônimo e dia citado) e a Selic de março", () => {
  const got = findBrClaims(TEXT).map((c) => `${c.metric}:${c.claimed_value}`);
  assert.deepEqual(got.sort(), ["daily_change_pct:-1", "daily_change_pct:-1.6", "day_high:168111.43", "day_low:164871.33", "day_low:165000", "index_points:165566.43", "selic_target:15"].sort());
  assert.ok(findBrClaims(TEXT).filter((c) => c.asset === "^BVSP").every((c) => c.session_dom === 10));
});

test("confere o pregão do dia 10 mesmo publicado depois", async () => {
  assert.equal(sessionDate(10, "2026-12-11"), "2026-12-10");
  const out = await checkBrClaims(findBrClaims(TEXT), "2026-12-11T12:00:00Z", deps);
  for (const c of out) assert.equal(c.verdict, "confirmed", `${c.metric}: ${c.detail}`);
  assert.match(out.find((c) => c.metric === "selic_target")!.detail, /03\/2026: 15% e 14,75%/);
});

test("número errado vira impreciso, com a divergência", async () => {
  const wrong = TEXT.replace("cedeu cerca de 1,6%", "cedeu cerca de 2,6%").replace("164.871,33 na mínima", "163.871,33 na mínima").replace("em 15% ao ano", "em 13% ao ano");
  const out = await checkBrClaims(findBrClaims(wrong), "2026-12-10T21:00:00Z", deps);
  const v = Object.fromEntries(out.map((c) => [`${c.metric}:${c.claimed_value}`, c.verdict]));
  assert.equal(v["daily_change_pct:-2.6"], "inaccurate");
  assert.equal(v["day_low:163871.33"], "inaccurate");
  assert.equal(v["selic_target:13"], "inaccurate");
  assert.equal(v["day_low:165000"], "confirmed");
});

test("não confunde outros índices nem frases sem Ibovespa", () => {
  assert.equal(findBrClaims("O S&P 500 cedeu 1,2%, a 6.800 pontos, nesta quinta-feira (10).").length, 0);
  assert.equal(findBrClaims("O placar foi de 68 votos a favor e 7 contra no primeiro turno.").length, 0);
  assert.equal(findBrClaims("A Selic deve chegar a 12% ao ano em 2027.").length, 0);
});
