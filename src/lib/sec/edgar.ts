// SEC EDGAR (public, no key). The SEC asks every client to send a contact e-mail in the
// User-Agent (https://www.sec.gov/os/accessing-edgar-data): it comes from SEC_CONTACT_EMAIL,
// never from the code. Without it, the SEC part of a post check is "not checked".

import { cacheGet, cacheKey, cacheSet } from "../claims/cache";

export interface Holding {
  issuer: string;
  cusip: string;
  /** "Put" or "Call" for options; null for shares. */
  put_call: "Put" | "Call" | null;
  /** USD, as reported (since 2023 the 13F reports whole dollars). */
  value: number;
  shares: number;
}

export interface Filing13F {
  accession: string;
  cik: string;
  filer: string;
  form: string;
  filing_date: string; // YYYY-MM-DD
  period: string; // quarter end, YYYY-MM-DD
  holdings: Holding[];
  url: string;
}

export class SecError extends Error {}

const ACCESSION_RE = /\b(\d{10})-(\d{2})-(\d{6})\b/;
export const findAccession = (text: string): string | null => text.match(ACCESSION_RE)?.[0] ?? null;

async function secGet(url: string, kind: "json" | "text"): Promise<unknown> {
  const email = process.env.SEC_CONTACT_EMAIL?.trim();
  if (!email) throw new SecError("SEC_CONTACT_EMAIL is not set: the SEC requires a contact e-mail.");
  const key = cacheKey({ model: "http", promptVersion: "sec-1", text: url });
  const hit = await cacheGet<{ body: unknown }>(key);
  if (hit) return hit.body;
  const res = await fetch(url, { headers: { "user-agent": `DAMMA Claim Check ${email}` }, signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new SecError(`SEC returned HTTP ${res.status} for ${url}`);
  const body = kind === "json" ? await res.json() : await res.text();
  // Archived filings never change; the submissions list does, so it is not cached.
  if (url.includes("/Archives/")) await cacheSet(key, { body });
  return body;
}

/** Parse a 13F information table (XML). Rows of the same issuer, class and option type are summed. */
export function parseInfoTable(xml: string): Holding[] {
  const out = new Map<string, Holding>();
  for (const [, row] of xml.matchAll(/<(?:\w+:)?infoTable>([\s\S]*?)<\/(?:\w+:)?infoTable>/g)) {
    const tag = (t: string) => row.match(new RegExp(`<(?:\\w+:)?${t}>([\\s\\S]*?)</(?:\\w+:)?${t}>`))?.[1].trim() ?? null;
    const pc = tag("putCall");
    const h: Holding = {
      issuer: (tag("nameOfIssuer") ?? "").replace(/&amp;/g, "&"),
      cusip: tag("cusip") ?? "",
      put_call: pc === "Put" || pc === "Call" ? pc : null,
      value: Number(tag("value") ?? 0),
      shares: Number(tag("sshPrnamt") ?? 0),
    };
    const k = `${h.cusip}|${h.put_call ?? ""}`;
    const prev = out.get(k);
    out.set(k, prev ? { ...prev, value: prev.value + h.value, shares: prev.shares + h.shares } : h);
  }
  return [...out.values()];
}

interface Submissions {
  name: string;
  filings: { recent: { accessionNumber: string[]; form: string[]; filingDate: string[]; reportDate: string[] } };
}

async function loadFiling(cik: string, filer: string, accession: string, form: string, filingDate: string, period: string): Promise<Filing13F> {
  const dir = `https://www.sec.gov/Archives/edgar/data/${Number(cik)}/${accession.replace(/-/g, "")}`;
  const index = (await secGet(`${dir}/index.json`, "json")) as { directory: { item: { name: string }[] } };
  const table = index.directory.item.map((i) => i.name).find((n) => n.toLowerCase().endsWith(".xml") && n !== "primary_doc.xml");
  if (!table) throw new SecError(`No information table in filing ${accession}.`);
  const holdings = parseInfoTable((await secGet(`${dir}/${table}`, "text")) as string);
  return { accession, cik, filer, form, filing_date: filingDate, period, holdings, url: `${dir}/` };
}

/**
 * The 13F cited by accession number, and the filer's previous 13F (to see what was bought
 * or sold). The filer's CIK is read from the accession prefix, which is the filer's own
 * CIK when the fund files by itself (the usual case for 13F); otherwise "not found".
 */
export async function filingAndPrevious(accession: string): Promise<{ current: Filing13F; previous: Filing13F | null }> {
  const cik = accession.slice(0, 10);
  let subs: Submissions;
  try {
    subs = (await secGet(`https://data.sec.gov/submissions/CIK${cik}.json`, "json")) as Submissions;
  } catch {
    throw new SecError(`Filing ${accession} not found by its number (the filer may use an agent).`);
  }
  const r = subs.filings.recent;
  const i = r.accessionNumber.indexOf(accession);
  if (i < 0) throw new SecError(`Filing ${accession} is not in the filer's recent filings.`);
  if (!r.form[i].startsWith("13F")) throw new SecError(`Filing ${accession} is a ${r.form[i]}, not a 13F.`);
  const current = await loadFiling(cik, subs.name, accession, r.form[i], r.filingDate[i], r.reportDate[i]);
  // Previous quarter: the latest 13F-HR with an earlier period.
  let j = -1;
  for (let k = 0; k < r.form.length; k++) {
    if (r.form[k] === "13F-HR" && r.reportDate[k] < r.reportDate[i] && (j < 0 || r.reportDate[k] > r.reportDate[j])) j = k;
  }
  const previous = j < 0 ? null : await loadFiling(cik, subs.name, r.accessionNumber[j], r.form[j], r.filingDate[j], r.reportDate[j]);
  return { current, previous };
}

interface TickerRow { ticker: string; title: string }
/** Company name for a US ticker, from the SEC's own list. */
export async function companyForTicker(ticker: string): Promise<string | null> {
  const all = (await secGet("https://www.sec.gov/files/company_tickers.json", "json")) as Record<string, TickerRow>;
  return Object.values(all).find((r) => r.ticker.toUpperCase() === ticker.toUpperCase())?.title ?? null;
}

const ABBR: Record<string, string> = { HOLDING: "HLDG", HOLDINGS: "HLDGS", CORPORATION: "CORP", INCORPORATED: "INC", COMPANY: "CO", GROUP: "GROUP", LIMITED: "LTD" };
const norm = (s: string) =>
  s.toUpperCase().replace(/[.,'()/-]/g, " ").split(/\s+/).filter(Boolean).map((w) => ABBR[w] ?? w);

/** Holdings of the company (shares and options), matched by name: the 13F lists issuers by name and CUSIP, not by ticker. */
export function holdingsOf(holdings: Holding[], company: string): Holding[] {
  const c = norm(company);
  const byFirst = holdings.filter((h) => norm(h.issuer)[0] === c[0]);
  const issuers = new Set(byFirst.map((h) => h.issuer));
  if (issuers.size <= 1) return byFirst;
  return byFirst.filter((h) => norm(h.issuer)[1] === c[1]); // two issuers share the first word
}
