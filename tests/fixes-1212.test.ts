import { test } from "node:test";
import assert from "node:assert/strict";
import { checkConflictOfInterest } from "../src/lib/provenance/disclosures";
import { citedLegalSources } from "../src/lib/provenance/sources";
import { isBareDate, readStatements } from "../src/lib/provenance/statements";

test("self-promotion is a disclosure in any sector", () => {
  const r = checkConflictOfInterest("A reforma muda o aluguel. A X Contadores auxilia empresas. Conte com esse suporte especializado: x@x.com.br.", true);
  assert.equal(r.status, "declared");
  assert.equal(r.disclosures[0].kind, "self_promotion");
  assert.equal(checkConflictOfInterest("O repórter entrou em contato com a empresa.", true).status, "not_declared");
});

test("laws and regulations cited in the text are sources", () => {
  const s = citedLegalSources("desde a Lei Complementar nº 214/2025 e em linha com o Ato Conjunto RFB/CGIBS nº 7/2026.");
  assert.deepEqual(s.map((x) => x.ref), ["Lei Complementar nº 214/2025", "Ato Conjunto RFB/CGIBS nº 7/2026"]);
  assert.ok(s.every((x) => x.type === "primary"));
});

test("a bare date is not a fact; a dated rule is", () => {
  assert.equal(isBareDate("9 novembro 2026"), true);
  assert.equal(isBareDate("24/11/2026"), true);
  assert.equal(isBareDate("Em 2027, a CBS substitui o PIS e a Cofins."), false);
  const r = readStatements({ facts: [{ n: 1, kind: "date" }, { n: 2, kind: "action" }] }, ["24/11/2026", "Em 2027, a CBS substitui o PIS e a Cofins."]);
  assert.deepEqual(r.facts?.map((f) => f.quote), ["Em 2027, a CBS substitui o PIS e a Cofins."]);
});

test("a role written once is reused for the same speaker's other statements", () => {
  const s = ['"A", explica Calli Schroeder, diretora do Programa Y.', '"B", segundo Schroeder.'];
  const r = readStatements({ attributed: [{ n: 1, speaker: "Calli Schroeder", role: "diretora do Programa Y" }, { n: 2, speaker: "Schroeder", role: null }] }, s);
  assert.deepEqual(r.attributed.map((a) => a.role), ["diretora do Programa Y", "diretora do Programa Y"]);
});

test("statements: full name from the model kept when the sentence has only the surname; unnamed spokesperson kept", () => {
  const sentences = [
    "\"X\", explica Calli Schroeder, diretora do Programa Y.",
    "\"A falência é uma exceção\", segundo Schroeder.",
    "Um porta-voz da Character.ai afirma que a empresa celebrou acordos.",
    "Segundo João Galvão, o plano mudou.",
  ];
  const r = readStatements({ attributed: [
    { n: 1, speaker: "Calli Schroeder", role: "diretora do Programa Y" },
    { n: 2, speaker: "Calli Schroeder", role: null },
    { n: 3, speaker: "porta-voz da Character.ai", role: "porta-voz", speaker_is_company_insider: true },
    { n: 4, speaker: "Ana Galvão", role: null },
    { n: 4, speaker: "Ana Silva", role: null },
    { n: 3, speaker: "porta-voz", role: null, speaker_is_company_insider: true },
  ] }, sentences);
  assert.deepEqual(r.attributed.map((a) => [a.speaker, a.role, a.interested_source]), [
    ["Calli Schroeder", "diretora do Programa Y", false],
    ["Schroeder", "diretora do Programa Y", false],
    ["porta-voz da Character.ai", "porta-voz", true],
    ["Galvão", null, false],
    ["porta-voz", null, true], // role written only in the speaker words still counts
  ]);
});

test("groq: daily quota is detected; reasoning effort only for gpt-oss, low by default", async () => {
  const { isDailyQuota, reasoningFields } = await import("../src/lib/claims/groq");
  assert.equal(isDailyQuota("Rate limit reached ... on tokens per day (TPD): Limit 200000"), true);
  assert.equal(isDailyQuota("Rate limit reached ... on tokens per minute (TPM): Limit 8000"), false);
  assert.deepEqual(reasoningFields("openai/gpt-oss-120b"), { reasoning_effort: "low" });
  assert.deepEqual(reasoningFields("qwen/qwen3.8-27b"), {});
});
