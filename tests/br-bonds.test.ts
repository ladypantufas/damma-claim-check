// REAL data captured on 14/12/2026 (no network in the test): Tesouro Direto buy rates of the
// Prefixado 01/01/2032 and IPCA+ 15/08/2032 (Tesouro Transparente CSV), Focus IPCA medians of
// 11/12/2026 (BCB Olinda) and IPCA 12 months in December 2016-2025 (BCB SGS 13522).
// Post from Bianca's test of 14/12/2026 (author @ThiagoNigro).
import { test } from "node:test";
import assert from "node:assert/strict";
import { bondRates, breakEvens, checkBonds, comparisons, type TesouroRow } from "../src/lib/post/br-bonds";
import { checkPost } from "../src/lib/post/check";

const POST = "Prefixado 2032 a 14,36% ou IPCA+ 2032 a inflação + 7,53%? A conta diz que eles empatam se a inflação média até 2032 for de 6,35% ao ano, acima da meta, do histórico e do Focus. Você acha que passa disso? Comenta aqui.";

const CSV = `Tesouro Prefixado;01/01/2032;11/12/2026;14,36
Tesouro IPCA+;15/08/2032;11/12/2026;7,53
Tesouro IPCA+ com Juros Semestrais;15/08/2032;11/12/2026;7,48
Tesouro Prefixado;01/01/2032;10/12/2026;14,41
Tesouro IPCA+;15/08/2032;10/12/2026;7,53
Tesouro Prefixado;01/01/2032;09/12/2026;14,45
Tesouro IPCA+;15/08/2032;09/12/2026;7,48`;
const iso = (d: string) => `${d.slice(6, 10)}-${d.slice(3, 5)}-${d.slice(0, 2)}`;
const ROWS: TesouroRow[] = CSV.split("\n").map((l) => {
  const [type, m, b, r] = l.split(";");
  return { type, maturity: iso(m), base_date: iso(b), buy_rate: Number(r.replace(",", ".")) };
});
const HISTORY = [6.29, 2.95, 3.75, 4.31, 4.52, 10.06, 5.79, 4.62, 4.83, 4.26].map((ipca, i) => ({ year: 2016 + i, ipca }));
const FOCUS = { survey_date: "2026-12-11", by_year: { 2026: 5.2, 2027: 5.3188, 2028: 4.02, 2029: 4.0, 2030: 3.925 } };
const deps = { rates: async () => ROWS, history: async () => HISTORY, focus: async () => FOCUS, now: () => new Date("2026-12-14T20:00:00Z") };

test("bonds: parse rates, break-even and comparisons in Portuguese", () => {
  assert.deepEqual(bondRates(POST).map((b) => [b.type, b.year, b.rate, b.semiannual]), [["Tesouro Prefixado", 2032, 14.36, false], ["Tesouro IPCA+", 2032, 7.53, false]]);
  assert.deepEqual(breakEvens(POST).map((b) => b.claimed), [6.35]);
  assert.deepEqual(comparisons(POST).map((c) => [c.direction, c.against]), [["above", ["target", "history", "focus"]]]);
});

test("bonds: the Nigro post matches Tesouro Direto, the math and the three references", async () => {
  const { items } = await checkBonds(POST, deps);
  assert.deepEqual(items.map((i) => i.verdict), ["consistent", "consistent", "consistent", "consistent"]);
  assert.match(items[0].detail, /11\/12\/2026/);
  assert.match(items[2].detail, /6,35%/);
  assert.match(items[3].detail, /5,14%/); // 10-year IPCA average
  assert.match(items[3].detail, /2027 5,32%/);
});

test("bonds: a wrong rate and a wrong break-even are flagged; an old rate is placed on its date", async () => {
  const wrong = await checkBonds("Prefixado 2032 a 15,20% ou IPCA+ 2032 a 7,53%? Empatam com inflação de 7,0%.", deps);
  assert.equal(wrong.items[0].verdict, "inaccurate");
  assert.equal(wrong.items[2].verdict, "inaccurate");
  const old = await checkBonds("Prefixado 2032 a 14,45% hoje.", deps);
  assert.equal(old.items[0].verdict, "consistent");
  assert.match(old.items[0].detail, /09\/12\/2026.*latest \(11\/12\/2026\) is 14,36%/);
});

test("bonds: data source down never blocks the post check", async () => {
  const r = await checkBonds(POST, { ...deps, rates: async () => { throw new Error("HTTP 503"); }, focus: async () => { throw new Error("HTTP 503"); } });
  assert.equal(r.items[0].verdict, "not_checked");
  assert.equal(r.items[2].verdict, "consistent"); // the math needs no data
  assert.equal(r.items[3].verdict, "not_checked");
  assert.ok(r.notes.some((n) => /HTTP 503/.test(n)));
});

test("bonds: checkPost carries the bond items", async () => {
  const r = await checkPost(POST, { bonds: (t) => checkBonds(t, deps), now: deps.now, id: () => "t1" }, "@ThiagoNigro");
  assert.equal(r.br_bonds.length, 4);
  assert.equal(r.version, "damma-postcheck-v3");
});
