// Autores no Compliance e registro CVM no Jornalístico (Bianca, 15/12/2026).
// Linhas da CVM REAIS (fixture copiada em 15/12/2026). O ZIP do teste é montado aqui com essas linhas.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { deflateRawSync } from "node:zlib";
import { findConsultant, parseConsultants, unzip } from "../src/lib/cvm/consultants";
import { cvmCompanyLines } from "../src/lib/cvm/companies";
import { authorsSection } from "../src/lib/compliance/authors";
import { buildReport } from "../src/lib/report/build";
import type { Extraction } from "../src/lib/claims/gemini";
import type { ProvenanceResult } from "../src/lib/provenance";

const fx = JSON.parse(fs.readFileSync(new URL("./fixtures/cvm-consultores-1215.json", import.meta.url), "utf8"));
const registry = parseConsultants(fx.pf, fx.pj);

function zip(files: Record<string, string>): Buffer {
  const parts: Buffer[] = [];
  for (const [name, body] of Object.entries(files)) {
    const data = deflateRawSync(Buffer.from(body, "latin1"));
    const h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(8, 8); h.writeUInt32LE(data.length, 18); h.writeUInt16LE(name.length, 26);
    parts.push(h, Buffer.from(name), data);
  }
  return Buffer.concat(parts);
}

test("lê o ZIP da CVM (latin1) e acha nomes sem acento nem forma jurídica", () => {
  const files = unzip(zip({ "cad_consultor_vlmob_pf.csv": fx.pf, "cad_consultor_vlmob_pj.csv": fx.pj }));
  const list = parseConsultants(files["cad_consultor_vlmob_pf.csv"].toString("latin1"), files["cad_consultor_vlmob_pj.csv"].toString("latin1"));
  assert.equal(list.length, 5);
  assert.equal(findConsultant(list, "Empiricus", "company")[0].status, "EM FUNCIONAMENTO NORMAL");
  assert.equal(findConsultant(list, "Empiricus Research Publicacoes SA", "company").length, 2);
  assert.equal(findConsultant(list, "Achilles de Santana Júnior", "person").length, 1);
  assert.equal(findConsultant(list, "Achilles", "person").length, 0);
});

test("autores: ativo, cancelado, fora do cadastro, conta e cadastro fora do ar", () => {
  const base = { pageAuthors: ["Achilles de Santana Junior"], structuredAuthor: null, metaAuthor: "ACHILLES DE SANTANA JUNIOR", bylineInText: "Adolpho Lemos da Costa", handle: "@perfil", siteName: "Empiricus", outlet: "empiricus.com.br", history: "Nenhum laudo anterior do veículo empiricus.com.br nesta base.", recommendations: 1 };
  const s = authorsSection(base, registry, "pt");
  assert.deepEqual(s.items.map((i) => [i.name, i.cvm.result]), [
    ["Achilles de Santana Junior", "registered_active"],
    ["Adolpho Lemos da Costa", "registered_inactive"],
    ["@perfil", "not_checked"],
    ["Empiricus", "registered_active"],
  ]);
  assert.match(s.items[0].cvm.detail, /Mesmo nome não prova que é a mesma pessoa/);
  assert.match(s.note, /Resolução CVM 19\/2021/);
  const none = authorsSection({ ...base, pageAuthors: ["Maria Repórter"], metaAuthor: null, bylineInText: null, handle: null, siteName: "InfoMoney", recommendations: 0 }, registry, "pt");
  assert.deepEqual(none.items.map((i) => i.cvm.result), ["not_found", "not_found"]);
  assert.match(none.items[0].cvm.detail, /não é irregularidade/);
  assert.ok(authorsSection(base, null, "pt").items.every((i) => i.cvm.result === "not_checked"));
});

test("jornalístico: registro CVM da empresa citada; BDR explica que não está no cadastro", () => {
  const [p] = cvmCompanyLines("A Petrobras anunciou novo plano.", "pt");
  assert.match(p.detail, /PETRÓLEO BRASILEIRO S\.A\. - PETROBRAS \(CNPJ 33\.000\.167\/0001-01, código CVM 9512\), situação ATIVO/);
  const [a] = cvmCompanyLines("A Apple lançou um produto.", "pt");
  assert.equal(a.record, null);
  assert.match(a.detail, /BDR/);
});

const nc = { status: "not_checked" as const, detail: "-" };
const TEXT = "Por Adolpho Lemos da Costa. A Petrobras subiu o preço do diesel. Recomendo a compra agora.";
const provenance = {
  integrity: { alteration: { ...nc, sentences_not_found: [], numbers_not_found: [] }, earlier_sources: nc, ai_generation: nc, out_of_context: { ...nc, flags: [], model: null } },
  authorship: {
    author: { handle: null, status: "unknown", criterion: "-", official_handles: [] },
    sources: [], conflict_of_interest: { status: "not_declared", criterion: "-", disclosures: [] },
    byline: { status: "not_checked", detail: "-", structured_data_author: null, meta_author: null, url: null },
    statements: { status: "checked", detail: "-", attributed: [], opinions: [], facts: [], model: "m" },
  },
  segmentation: { byline: { name: "Adolpho Lemos da Costa", quote: "Por Adolpho Lemos da Costa." }, datelines: [], article_text: TEXT },
  tokens: [], token_errors: [], data_sources: [], started_at: "2026-12-15T00:00:00.000Z", finished_at: "2026-12-15T00:00:01.000Z",
} as unknown as ProvenanceResult;
const extraction = { claims: [], rejected: [], warnings: [], model: "m", prompt_version: "p", extracted_at: "2026-12-15T00:00:00.000Z", cache_hit: false, not_checkable: [], context_flags: [] } as unknown as Extraction;
const deps = {
  consultants: async () => registry,
  companies: async () => [],
  history: async () => ({ kind: "outlet", value: "-", earlier_reports: 0, claims_checked: 0, verdicts: {} }) as never,
};

test("laudo: 'conteúdo e autores' traz a seção de autores; 'só conteúdo' não", async () => {
  const input = { text: TEXT, author_handle: null, published_at: "2026-12-15T12:00:00Z", article_url: null };
  const withAuthors = (await buildReport(input, extraction, [], provenance, { ...deps, id: () => "00000000-0000-4000-8000-00000000a001" })).report;
  const steps = withAuthors.steps as { step4_authors?: { items: { name: string; cvm: { result: string } }[]; recommendations: number } };
  assert.deepEqual(steps.step4_authors?.items.map((i) => [i.name, i.cvm.result]), [["Adolpho Lemos da Costa", "registered_inactive"]]);
  assert.equal(steps.step4_authors?.recommendations, 1);
  assert.equal(withAuthors.steps.step4_journalistic_block?.cvm_companies?.[0].ticker, "PETR4");
  const only = (await buildReport({ ...input, blocks: { reputational: false } }, extraction, [], provenance, { ...deps, id: () => "00000000-0000-4000-8000-00000000a002" })).report;
  assert.equal((only.steps as { step4_authors?: unknown }).step4_authors, undefined);
});
