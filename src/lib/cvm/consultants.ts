// CVM registry of securities consultants (consultores de valores mobiliários), 15/12/2026
// (Bianca: authors in the Compliance block). Source: CVM open data,
// https://dados.cvm.gov.br/dataset/consultor_vlmob-cad, file cad_consultor_vlmob.zip with
// cad_consultor_vlmob_pf.csv (people: NOME;DT_REG;DT_CANCEL;MOTIVO_CANCEL;SIT;DT_INI_SIT;SITE_ADMIN)
// and cad_consultor_vlmob_pj.csv (companies: CNPJ;DENOM_SOCIAL;DENOM_COMERC;DT_REG;DT_CANCEL;
// MOTIVO_CANCEL;SIT;...). latin1, ";" separated. Read when a report needs it, cached for a day.
// A name match is a match of names only: the report says so, and never judges the person.
// Consulting needs CVM authorization (Resolução CVM 19/2021); analysts are accredited by another
// entity (Resolução CVM 20/2021) and are not in this file; journalists need no registration.

import { inflateRawSync } from "node:zlib";
import { cacheGet, cacheKey, cacheSet } from "../claims/cache";

export const CVM_CONSULTANTS_URL = "https://dados.cvm.gov.br/dados/CONSULTOR_VLMOB/CAD/DADOS/cad_consultor_vlmob.zip";
export const CVM_CONSULTANTS_SOURCE = "CVM, Cadastro de consultores de valores mobiliários (dados abertos)";

export interface ConsultantRecord {
  kind: "person" | "company";
  name: string;
  trade_name: string | null;
  cnpj: string | null;
  status: string;
  registered_on: string;
  cancelled_on: string | null;
}

export const norm = (s: string) =>
  s.normalize("NFKD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/[^A-Z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
/** Company names without the legal form, to compare "Empiricus" with "EMPIRICUS RESEARCH ... S.A.". */
const bare = (s: string) => norm(s).replace(/\b(LTDA|S A|SA|EIRELI|ME|EPP)\b/g, "").replace(/\s+/g, " ").trim();

/** Files of a ZIP archive (stored or deflated entries with sizes in the local header). */
export function unzip(buf: Buffer): Record<string, Buffer> {
  const out: Record<string, Buffer> = {};
  let p = 0;
  while (p + 30 <= buf.length && buf.readUInt32LE(p) === 0x04034b50) {
    const method = buf.readUInt16LE(p + 8);
    const size = buf.readUInt32LE(p + 18);
    const nameLen = buf.readUInt16LE(p + 26);
    const extra = buf.readUInt16LE(p + 28);
    const name = buf.subarray(p + 30, p + 30 + nameLen).toString("utf8");
    const data = buf.subarray(p + 30 + nameLen + extra, p + 30 + nameLen + extra + size);
    out[name] = method === 8 ? inflateRawSync(data) : Buffer.from(data);
    p += 30 + nameLen + extra + size;
  }
  return out;
}

export function parseConsultants(pfCsv: string, pjCsv: string): ConsultantRecord[] {
  const rows = (csv: string) => csv.split(/\r?\n/).slice(1).filter(Boolean).map((l) => l.split(";"));
  const people = rows(pfCsv).map((c) => ({ kind: "person" as const, name: c[0], trade_name: null, cnpj: null, status: c[4] ?? "", registered_on: c[1] ?? "", cancelled_on: c[2] || null }));
  const companies = rows(pjCsv).map((c) => ({ kind: "company" as const, name: c[1], trade_name: c[2] || null, cnpj: c[0], status: c[6] ?? "", registered_on: c[3] ?? "", cancelled_on: c[4] || null }));
  return [...people, ...companies];
}

/** The registry, from the CVM site, cached for a day. Throws when the site cannot be read. */
export async function cvmConsultants(): Promise<ConsultantRecord[]> {
  const key = cacheKey({ model: "http", promptVersion: "cvm-consultants-1", text: `${CVM_CONSULTANTS_URL}#${new Date().toISOString().slice(0, 10)}` });
  const hit = await cacheGet<ConsultantRecord[]>(key);
  if (hit) return hit;
  const res = await fetch(CVM_CONSULTANTS_URL, { signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`dados.cvm.gov.br returned HTTP ${res.status}`);
  const files = unzip(Buffer.from(await res.arrayBuffer()));
  const pf = files["cad_consultor_vlmob_pf.csv"];
  const pj = files["cad_consultor_vlmob_pj.csv"];
  if (!pf || !pj) throw new Error("CVM file without the expected tables");
  const list = parseConsultants(pf.toString("latin1"), pj.toString("latin1"));
  await cacheSet(key, list);
  return list;
}

/**
 * Records with the same name: people by the full name, companies by legal or trade name without
 * the legal form. The newest record first (a company can be cancelled and registered again).
 */
export function findConsultant(list: ConsultantRecord[], name: string, kind: "person" | "company"): ConsultantRecord[] {
  const n = kind === "person" ? norm(name) : bare(name);
  if (n.length < 4) return [];
  return list
    .filter((r) => r.kind === kind && (kind === "person" ? norm(r.name) === n : bare(r.name) === n || (r.trade_name !== null && bare(r.trade_name) === n)))
    .sort((a, b) => b.registered_on.localeCompare(a.registered_on));
}
