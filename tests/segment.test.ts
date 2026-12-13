// SYNTHETIC page text (invented headlines, names and numbers) shaped like the real
// copies of 13/12/2026: byline, dateline, section labels, ad markers and "read also" blocks.
import { test } from "node:test";
import assert from "node:assert/strict";
import { isDateline, isSectionLabel, segmentText, withoutQuotes } from "../src/lib/provenance/segment";
import { evaluate, select } from "../src/lib/golden/expect";

const PAGE = [
  "MERCADOS",
  "Nova regra muda imposto sobre fundos a partir de 2027",
  "",
  "Por Maria da Silva",
  "3 mar 2026, 10:15",
  "",
  "O governo publicou nesta terça-feira uma regra que muda o imposto sobre fundos.",
  "CONTINUA DEPOIS DA PUBLICIDADE",
  "A alíquota passa de 15% para 17,5%, segundo o Ministério da Fazenda.",
  "",
  "LEIA TAMBÉM",
  "ECONOMIA",
  "Ministro diz que vai rever a meta fiscal",
  "CÂMBIO",
  "Dólar fecha em alta com tensão externa",
  "",
  "Para especialistas, a mudança deve reduzir a procura por fundos.",
  "Leia também: Bolsa sobe 2% com bancos",
  "PUBLICIDADE",
  "Código\tEmpresa\tVariação",
  "ABCD3\tEmpresa A\t1,5%",
].join("\n");

test("step 1a keeps the article and separates byline, date and page elements", () => {
  const s = segmentText(PAGE);
  assert.deepEqual(s.byline, { name: "Maria da Silva", quote: "Por Maria da Silva" });
  assert.deepEqual(s.datelines, ["3 mar 2026, 10:15"]);
  const kinds = Object.fromEntries(s.page_elements.map((p) => [p.quote, p.kind]));
  assert.equal(kinds["MERCADOS"], "section_label");
  assert.equal(kinds["CONTINUA DEPOIS DA PUBLICIDADE"], "ad_marker");
  assert.equal(kinds["LEIA TAMBÉM"], "related_link");
  assert.equal(kinds["Ministro diz que vai rever a meta fiscal"], "related_link");
  assert.equal(kinds["Dólar fecha em alta com tensão externa"], "related_link");
  assert.equal(kinds["Leia também: Bolsa sobe 2% com bancos"], "related_link");
  for (const kept of [
    "Nova regra muda imposto sobre fundos a partir de 2027",
    "O governo publicou nesta terça-feira",
    "segundo o Ministério da Fazenda",
    "Para especialistas, a mudança deve reduzir",
    "ABCD3\tEmpresa A\t1,5%",
  ]) assert.ok(s.body_text.includes(kept), kept);
  assert.ok(!s.body_text.includes("Ministro diz"));
  assert.ok(!s.body_text.includes("Por Maria"));
});

test("a sentence that only starts like a byline, a date or a label stays in the article", () => {
  const s = segmentText("Por isso, o Ibovespa caiu 3% na semana.\nEm 12/12/2026 o Copom manteve a Selic em 13,75% e sinalizou cortes.\nIPCA");
  assert.equal(s.byline, null);
  assert.deepEqual(s.datelines, []);
  assert.ok(s.body_text.includes("Por isso"));
  assert.ok(s.body_text.includes("Copom manteve"));
  assert.ok(isDateline("Atualizado em 12/12/2026 às 10h"));
  assert.ok(!isDateline("NATU3 Natura 3,99%"));
  assert.ok(isSectionLabel("FINANÇAS PESSOAIS"));
  assert.ok(!isSectionLabel("NATU3"));
  assert.ok(!isSectionLabel("O IBOVESPA CAIU."));
});

test("sentences flagged as out of context are removed, lines are kept", () => {
  assert.equal(withoutQuotes("A subiu.\nReceita de bolo aqui.\nB caiu.", ["Receita de bolo aqui."]), "A subiu.\n\nB caiu.");
});

test("golden expectations read report fields by path and filter", () => {
  const r = { a: { list: [{ n: "x", v: 1 }, { n: "y", v: 2 }] }, flags: 3 };
  assert.deepEqual(select(r, "a.list[?n='y'].v"), [2]);
  assert.deepEqual(select(r, "a.list[].n"), ["x", "y"]);
  assert.equal(evaluate(r, { covers: "t", path: "a.list[].n", must_not_contain: "z" }).pass, true);
  assert.equal(evaluate(r, { covers: "t", path: "flags", max: 1 }).pass, false);
  assert.equal(evaluate(r, { covers: "t", path: "a.list", min_count: 2 }).pass, true);
  assert.equal(evaluate(r, { covers: "t", path: "a.list[?n~'^x$'].v", equals: 1 }).pass, true);
  assert.equal(evaluate(r, { covers: "t", path: "missing", must_exist: true }).pass, false);
});

test("in a read-also block with kickers, a line without a kicker is the article's next subheading", () => {
  const s = segmentText("Texto.\nLEIA TAMBÉM\nPOLÍTICA\nManchete um\nECONOMIA\nManchete dois\nSubtítulo do próprio artigo\nO artigo continua aqui.");
  assert.deepEqual(s.page_elements.filter((p) => p.kind === "related_link").map((p) => p.quote), ["LEIA TAMBÉM", "Manchete um", "Manchete dois"]);
  assert.ok(s.body_text.includes("Subtítulo do próprio artigo"));
  const list = segmentText("Fim do texto.\nLeia também\n\nManchete um\n\nManchete dois");
  assert.equal(list.page_elements.length, 3);
});
