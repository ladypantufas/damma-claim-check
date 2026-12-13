// SYNTHETIC cases (invented names, companies and numbers) for the structured extraction
// (state by fixed rules + closed questions), approved 13/12/2026, phase A.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildState, speakerByRule } from "../src/lib/structured/state";
import { readStructured, ruleSpeakers, structuredSchema } from "../src/lib/structured/statements";

const TEXT = [
  "A Fabrix Robotics vendeu 3 mil robôs em 2025, segundo o Instituto Delta.",
  "“O mercado vai dobrar”, disse Ana Ribeiro, diretora comercial da Fabrix.",
  "Para Carlos Mendes, professor da Universidade Norte, o setor ainda é pequeno.",
  "Segundo ele, faltam dados públicos.",
  "Os preços variam de R$ 10 mil a R$ 20 mil, conforme a capacidade.",
  "Apesar disso, Ribeiro avalia que a demanda cresce.",
  "“Vamos abrir duas fábricas. A primeira fica pronta em março”, afirmou a executiva.",
].join(" ");

test("state: sentences, names and roles come from the text by rule", () => {
  const st = buildState(TEXT);
  assert.equal(st.sentences.length, 8); // the quotation of the last sentence splits in two sentences
  const names = st.names.map((p) => p.name);
  for (const n of ["Fabrix Robotics", "Instituto Delta", "Ana Ribeiro", "Carlos Mendes", "Ribeiro"]) assert.ok(names.includes(n), n);
  assert.equal(st.names.find((p) => p.name === "Ana Ribeiro")?.role, "diretora comercial da Fabrix");
  assert.equal(st.names.find((p) => p.name === "Carlos Mendes")?.role, "professor da Universidade Norte");
  for (const s of st.sentences) assert.equal(TEXT.slice(s.start, s.end), s.text); // positions point to the text
});

test("state: candidate statements and speakers found by rule", () => {
  const st = buildState(TEXT);
  const by = (start: string) => st.statements.find((f) => f.text.startsWith(start));
  assert.equal(by("A Fabrix")?.speaker_by_rule, "Instituto Delta");
  assert.equal(by("“O mercado")?.speaker_by_rule, "Ana Ribeiro");
  assert.equal(by("Para Carlos")?.speaker_by_rule, "Carlos Mendes");
  assert.equal(by("Segundo ele")?.speaker_by_rule, null); // pronoun: the model chooses
  assert.equal(by("Os preços"), undefined); // "conforme a capacidade" is not an attribution
  assert.equal(by("Apesar disso")?.speaker_by_rule, "Ribeiro"); // "X avalia que": name before the verb
  const quote = by("“Vamos abrir");
  assert.ok(quote && quote.sentences.length === 2, "a quotation over two sentences is one statement");
  assert.equal(quote?.speaker_by_rule, null); // "afirmou a executiva": a description, the model chooses
});

test("speakerByRule: outlet spoken to and descriptions are not speakers", () => {
  const names = [
    { id: "P1", name: "Folha Diária", role: null, start: 0 },
    { id: "P2", name: "João Prado", role: null, start: 0 },
    { id: "P3", name: "Banco Sul", role: null, start: 0 },
  ];
  assert.equal(speakerByRule("“Está caro”, disse à Folha Diária João Prado, sócio da loja.", names), "João Prado");
  assert.equal(speakerByRule("“Está caro”, afirma o especialista do Banco Sul.", names), null);
});

test("closed answers: ids and options outside the state are dropped; quotes never come from the model", () => {
  const st = buildState(TEXT);
  const pid = (n: string) => st.names.find((p) => p.name === n)!.id;
  const fid = (start: string) => st.statements.find((f) => f.text.startsWith(start))!.id;
  const k = ruleSpeakers(st);
  const kid = (n: string) => k.find((x) => x.name === n || x.also.includes(n))!.id;
  const raw = {
    sentences: [
      ...st.sentences.map((s) => ({ id: s.id, kind: /Para Carlos|avalia/.test(s.text) ? "opinion" : "fact", confidence: 0.9 })),
      { id: "S99", kind: "fact", confidence: 1 }, // unknown id
      { id: "S1", kind: "rumor", confidence: 1 }, // unknown option
    ],
    top_facts: [{ id: "S1", fact_kind: "number" }, { id: "S3", fact_kind: "event" }],
    speakers: k.map((x) => ({ id: x.id, insider: x.id === kid("Ana Ribeiro"), confidence: 0.9 })),
    statements: [
      { id: fid("Segundo ele"), is_statement: true, speaker: pid("Carlos Mendes"), insider: false, confidence: 0.5 },
      { id: fid("“Vamos abrir"), is_statement: true, speaker: kid("Ana Ribeiro"), insider: true, confidence: 0.9 }, // a K id is accepted
      { id: "F99", is_statement: true, speaker: "P1", insider: false, confidence: 1 },
    ],
  };
  const r = readStructured(raw, st);
  assert.equal(r.stats.dropped, 3);
  for (const a of r.attributed) assert.ok(TEXT.includes(a.quote), "quote is text from the input");
  const ana = r.attributed.filter((a) => a.speaker === "Ana Ribeiro");
  assert.equal(ana.length, 2);
  assert.ok(ana.every((a) => a.interested_source), "commercial director of a company in the text: interested");
  const ribeiro = r.attributed.find((a) => a.speaker === "Ribeiro");
  assert.equal(ribeiro?.interested_source, true, "same person, same flag");
  const pronoun = r.attributed.find((a) => a.quote.startsWith("Segundo ele"));
  assert.equal(pronoun?.speaker, "Carlos Mendes");
  assert.equal(pronoun?.needs_review, true); // confidence 0.5 < 0.6
  assert.equal(r.attributed.find((a) => a.speaker === "Instituto Delta")?.interested_source, false);
  assert.ok(r.opinions.some((o) => o.startsWith("Para Carlos")));
  assert.equal(r.facts?.length, 1); // S3 is an opinion, never a fact
});

test("schema: the model can only answer ids of this text", () => {
  const st = buildState(TEXT);
  const sc = structuredSchema(st) as { properties: { sentences: { items: { properties: { id: { enum: string[] } } } } } };
  assert.deepEqual(sc.properties.sentences.items.properties.id.enum, st.sentences.map((s) => s.id));
});
