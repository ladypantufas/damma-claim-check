// SYNTHETIC cases (invented names, companies and numbers) for P2 of the failure log
// (13/12/2026): F04 ordinal "segundo", F18 interested source, F25 "na casa dos".
import { test } from "node:test";
import assert from "node:assert/strict";
import { findAttribution, isOrdinalSegundo } from "../src/lib/text/attribution";
import { journalisticBlock } from "../src/lib/journalistic/block";
import { readStatements } from "../src/lib/provenance/statements";
import { qualifierFromQuote } from "../src/lib/claims/schema";

test("F04: ordinal 'segundo' is not an attribution; 'segundo o X' is", () => {
  assert.equal(findAttribution("Os fundos tiveram saídas de US$ 10 milhões, o segundo dia consecutivo de retiradas."), null);
  assert.equal(findAttribution("A empresa ficou em segundo lugar no ranking."), null);
  assert.equal(findAttribution("Foi a segunda vez que o índice caiu."), null);
  assert.equal(findAttribution("A taxa subiu pelo segundo mês seguido."), null);
  assert.equal(findAttribution("O mercado cresceu 5%, segundo o Instituto X."), "segundo o Instituto X");
  assert.equal(findAttribution("Segundo Maria Souza, as vendas caíram."), "Segundo Maria Souza");
  assert.equal(findAttribution("No segundo dia, segundo dados da Empresa Y, o volume caiu."), "segundo dados da Empresa Y");
  assert.equal(isOrdinalSegundo("o segundo trimestre", 2), true);
  const j = journalisticBlock([{ quote: "Os fundos tiveram saídas de US$ 10 milhões, o segundo dia consecutivo de retiradas.", kind: "number" }], [], []);
  assert.equal(j.facts[0].source_in_text, null);
});

test("F18: the same person gets the same interested flag; commercial roles count", () => {
  const s = [
    "A fabricante vende em português, segundo Ana Lima, diretora de parcerias da Robox para as Américas, e Rui Melo, gerente sênior de vendas para a região.",
    "“O mercado cresce rápido”, disse Lima.",
    "“É um bom momento”, afirmou Carla Dias, gerente de projetos do Instituto Z.",
    "Um porta-voz da Robox afirma que a empresa fez acordos.",
    "A Robox informou que vai abrir uma fábrica.",
  ];
  const r = readStatements({ attributed: [
    { n: 1, speaker: "Ana Lima", role: "diretora de parcerias da Robox para as Américas", speaker_is_company_insider: false },
    { n: 1, speaker: "Rui Melo", role: "gerente sênior de vendas para a região", speaker_is_company_insider: true },
    { n: 2, speaker: "Lima", role: null, speaker_is_company_insider: true },
    { n: 3, speaker: "Carla Dias", role: "gerente de projetos do Instituto Z", speaker_is_company_insider: true },
    { n: 4, speaker: "porta-voz da Robox", role: null, speaker_is_company_insider: false },
    { n: 5, speaker: "Robox", role: null, speaker_is_company_insider: true },
  ] }, s);
  const flag = Object.fromEntries(r.attributed.map((a) => [a.speaker, a.interested_source]));
  assert.equal(flag["Ana Lima"], true);
  assert.equal(flag["Lima"], true);
  assert.equal(flag["Rui Melo"], true);
  assert.equal(flag["Carla Dias"], false); // generic role: the model is not enough
  assert.equal(flag["Robox"], true);
  assert.equal(flag["porta-voz da Robox"], true);
});

test("F25: 'na casa dos' and other 'around' words make the number approximate even if the model said exact", () => {
  assert.equal(qualifierFromQuote("exact", "na casa dos US$ 47.000"), "approximate");
  assert.equal(qualifierFromQuote(undefined, "na faixa de US$ 2 bilhões"), "approximate");
  assert.equal(qualifierFromQuote("exact", "para US$ 47.700"), "exact");
  assert.equal(qualifierFromQuote("at_least", "para US$ 47.700"), "exact");
  assert.equal(qualifierFromQuote("exact", "até US$ 50 mil"), "exact"); // "até" is not added without the model
});
