// Brazilian Treasury bonds in a post (14/12/2026, Bianca's test with a Tesouro Direto post):
// "Prefixado 2032 a 14,36% ou IPCA+ 2032 a inflação + 7,53%? ... empatam se a inflação média
// até 2032 for de 6,35% ao ano, acima da meta, do histórico e do Focus."
// Rules and public data only, no language model:
// - Rates: Tesouro Transparente, "Taxas dos Títulos Ofertados pelo Tesouro Direto" (open data).
//   The CSV lists the newest base date first, so only its first lines are read.
// - Break-even inflation: (1 + fixed rate) / (1 + real rate) - 1, from the rates in the post.
// - Inflation target: Decreto 12.079/2024 and Resolução CMN 5.141/2024: 3% IPCA, band 1.5% to 4.5%,
//   continuous target since 2025 (checked in force on 14/12/2026 in the BCB Monetary Policy Report, June 2026).
// - History: IPCA 12-month inflation in December of each of the last 10 full years (BCB SGS 13522).
// - Focus: median IPCA expectation per year, latest survey (BCB Olinda, Expectativas de Mercado).

import type { DataSource } from "../coingecko/market";
import { sgsSeries } from "../market-br/sources";
import type { CheckedItem } from "./check";

export const TESOURO_CSV =
  "https://www.tesourotransparente.gov.br/ckan/dataset/df56aa42-484a-4a59-8184-7676580c81e3/resource/796d2059-14e9-44e3-80c9-2d9e30b405c1/download/PrecoTaxaTesouroDireto.csv";
export const FOCUS_URL =
  "https://olinda.bcb.gov.br/olinda/servico/Expectativas/versao/v1/odata/ExpectativasMercadoAnuais?$top=40&$filter=Indicador%20eq%20'IPCA'%20and%20baseCalculo%20eq%200&$orderby=Data%20desc&$format=json&$select=Data,DataReferencia,Mediana";
export const IPCA_12M_SERIES = 13522;
export const INFLATION_TARGET = { center: 3, low: 1.5, high: 4.5, source: "Decreto 12.079/2024 and Resolução CMN 5.141/2024 (consulted 14/12/2026)" };
/** A rate equal to the official one up to rounding (the CSV has 2 decimals). */
export const RATE_TOLERANCE_PP = 0.005;
/** A rate within 0.10 percentage point of the latest one is "imprecise", farther is "inaccurate" (ESTIMATE, 14/12/2026). */
export const RATE_NEAR_PP = 0.1;
/** Base dates read from the CSV (about two weeks of business days). */
export const DATES_READ = 10;

export type BondType = "Tesouro Prefixado" | "Tesouro IPCA+";
export interface BondRate { quote: string; type: BondType; semiannual: boolean; year: number; rate: number }
export interface BreakEven { quote: string; claimed: number }
export interface Comparison { quote: string; direction: "above" | "below"; against: ("target" | "history" | "focus")[] }
export interface TesouroRow { type: string; maturity: string; base_date: string; buy_rate: number }

const num = (s: string) => Number(s.replace(",", "."));
const sentences = (text: string) => text.split(/(?<=[.!?\n])\s+/);
const fmt = (n: number) => `${n.toFixed(2).replace(".", ",")}%`;
const isoFromBr = (d: string) => `${d.slice(6, 10)}-${d.slice(3, 5)}-${d.slice(0, 2)}`;
const br = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

/** "Prefixado 2032 a 14,36%", "IPCA+ 2032 a inflação + 7,53%", "Tesouro IPCA+ com Juros Semestrais 2035: 7,4%". */
export function bondRates(text: string): BondRate[] {
  const out: BondRate[] = [];
  const re = /(?:tesouro\s+)?(prefixado|ipca\s?\+)(\s+com\s+juros\s+semestrais)?\s+(20\d{2})\b([^%\d]{0,40}?)(\d{1,2}(?:[.,]\d{1,2})?)\s?%/gi;
  for (const m of text.matchAll(re)) {
    out.push({
      quote: m[0].trim(),
      type: /prefixado/i.test(m[1]) ? "Tesouro Prefixado" : "Tesouro IPCA+",
      semiannual: Boolean(m[2]),
      year: Number(m[3]),
      rate: num(m[5]),
    });
  }
  return out;
}

/** "empatam se a inflação média até 2032 for de 6,35% ao ano": the break-even inflation. */
export function breakEvens(text: string): BreakEven[] {
  const out: BreakEven[] = [];
  for (const s of sentences(text)) {
    if (!/empat|break[- ]?even|equivalem|se igualam/i.test(s)) continue;
    const m = s.match(/(\d{1,2}(?:[.,]\d{1,2})?)\s?%/);
    if (m) out.push({ quote: s.trim(), claimed: num(m[1]) });
  }
  return out;
}

/** "acima da meta, do histórico e do Focus". */
export function comparisons(text: string): Comparison[] {
  const out: Comparison[] = [];
  for (const s of sentences(text)) {
    const dir = /\b(acima|maior|mais alt[ao]|above|higher)\b/i.test(s) ? "above" : /\b(abaixo|menor|mais baix[ao]|below|lower)\b/i.test(s) ? "below" : null;
    if (!dir) continue;
    const against: Comparison["against"] = [];
    if (/\bmeta\b|\btarget\b/i.test(s)) against.push("target");
    if (/hist[oó]ric|\bhistory\b|\bhistorical\b/i.test(s)) against.push("history");
    if (/\bfocus\b/i.test(s)) against.push("focus");
    if (against.length) out.push({ quote: s.trim(), direction: dir, against });
  }
  return out;
}

export const hasBondContent = (text: string) => bondRates(text).length > 0;

/** First lines of the Tesouro Direto CSV (newest base dates first): stops after DATES_READ dates. */
export async function tesouroRates(): Promise<TesouroRow[]> {
  const res = await fetch(TESOURO_CSV, { signal: AbortSignal.timeout(20_000) });
  if (!res.ok || !res.body) throw new Error(`Tesouro Transparente returned HTTP ${res.status}`);
  const reader = res.body.getReader();
  const decoder = new TextDecoder("utf-8");
  const rows: TesouroRow[] = [];
  const dates = new Set<string>();
  let buf = "";
  let header = true;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      buf += done ? "" : decoder.decode(value, { stream: true });
      const lines = buf.split(/\r?\n/);
      buf = done ? "" : (lines.pop() ?? "");
      for (const line of lines) {
        if (header) { header = false; continue; }
        const [type, maturity, base, buy] = line.split(";");
        if (!type || !base) continue;
        if (!dates.has(base)) {
          if (dates.size === DATES_READ) return rows;
          dates.add(base);
        }
        rows.push({ type, maturity: isoFromBr(maturity), base_date: isoFromBr(base), buy_rate: num(buy) });
      }
      if (done) return rows;
    }
  } finally {
    reader.cancel().catch(() => {});
  }
}

export async function focusIpca(): Promise<{ survey_date: string; by_year: Record<number, number> }> {
  const res = await fetch(FOCUS_URL, { signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`BCB Focus returned HTTP ${res.status}`);
  const body = (await res.json()) as { value: { Data: string; DataReferencia: string; Mediana: number }[] };
  const latest = body.value[0]?.Data;
  if (!latest) throw new Error("BCB Focus returned no IPCA expectation");
  const by_year: Record<number, number> = {};
  for (const v of body.value.filter((v) => v.Data === latest)) by_year[Number(v.DataReferencia)] = v.Mediana;
  return { survey_date: latest, by_year };
}

/** IPCA in December of each of the last `years` full years, from SGS 13522 (12-month IPCA). */
export async function ipcaHistory(now: Date, years = 10): Promise<{ year: number; ipca: number }[]> {
  const last = now.getUTCFullYear() - 1;
  const rows = await sgsSeries(IPCA_12M_SERIES, `${last - years + 1}-12-01`, `${last}-12-31`);
  return rows.filter((r) => r.date.slice(5, 7) === "12").map((r) => ({ year: Number(r.date.slice(0, 4)), ipca: r.value }));
}

export interface BondDeps {
  rates?: typeof tesouroRates;
  focus?: typeof focusIpca;
  history?: typeof ipcaHistory;
  now?: () => Date;
}

const typeName = (b: BondRate) => `${b.type}${b.semiannual ? " com Juros Semestrais" : ""}`;

/** Checks the bond rates, the break-even and the comparisons of a post. Never rates a prediction. */
export async function checkBonds(text: string, deps: BondDeps = {}): Promise<{ items: CheckedItem[]; notes: string[]; sources: DataSource[] }> {
  const { rates = tesouroRates, focus = focusIpca, history = ipcaHistory, now = () => new Date() } = deps;
  const items: CheckedItem[] = [];
  const notes: string[] = [];
  const sources: DataSource[] = [];
  const bonds = bondRates(text);
  if (!bonds.length) return { items, notes, sources };
  const at = () => now().toISOString();

  // 1. Each rate against the Tesouro Direto buy rate.
  let rows: TesouroRow[] = [];
  try {
    rows = await rates();
    sources.push({ endpoint: TESOURO_CSV, queried_at: at() });
  } catch (e) {
    notes.push(`Tesouro Direto rates not read: ${(e as Error).message}`);
  }
  for (const b of bonds) {
    const series = rows.filter((r) => r.type === typeName(b) && r.maturity.startsWith(String(b.year)));
    const maturities = [...new Set(series.map((r) => r.maturity))];
    if (!rows.length || !series.length || maturities.length > 1) {
      items.push({
        quote: b.quote,
        verdict: "not_checked",
        detail: !rows.length ? "The Tesouro Direto rates could not be read." : maturities.length > 1 ? `More than one ${typeName(b)} matures in ${b.year} (${maturities.map(br).join(", ")}): the content does not say which.` : `No ${typeName(b)} maturing in ${b.year} in the Tesouro Direto offer of the last ${DATES_READ} business days.`,
        data: { claimed_rate: b.rate },
      });
      continue;
    }
    const latest = series[0];
    const match = series.find((r) => Math.abs(r.buy_rate - b.rate) <= RATE_TOLERANCE_PP);
    const name = `${typeName(b)} ${br(latest.maturity)}`;
    const data = { claimed_rate: b.rate, latest_rate: latest.buy_rate, latest_date: latest.base_date, matched_date: match?.base_date ?? null, maturity: latest.maturity };
    if (match) {
      const when = match.base_date === latest.base_date ? `the latest rate (${br(latest.base_date)})` : `the rate of ${br(match.base_date)}; the latest (${br(latest.base_date)}) is ${fmt(latest.buy_rate)}`;
      items.push({ quote: b.quote, verdict: "consistent", detail: `${name}: ${fmt(b.rate)} is the Tesouro Direto buy rate, ${when}. The content gives no date, so it is compared with the last ${DATES_READ} business days.`, data });
    } else {
      const diff = Math.abs(latest.buy_rate - b.rate);
      const range = series.map((r) => r.buy_rate);
      items.push({
        quote: b.quote,
        verdict: diff <= RATE_NEAR_PP ? "imprecise" : "inaccurate",
        detail: `${name}: the Tesouro Direto buy rate was ${fmt(latest.buy_rate)} on ${br(latest.base_date)} (between ${fmt(Math.min(...range))} and ${fmt(Math.max(...range))} in the last ${DATES_READ} business days), not ${fmt(b.rate)}.`,
        data,
      });
    }
  }

  // 2. Break-even inflation, from the rates written in the post.
  const pre = bonds.find((b) => b.type === "Tesouro Prefixado");
  const real = bonds.find((b) => b.type === "Tesouro IPCA+" && (!pre || b.year === pre.year));
  const evens = breakEvens(text);
  let breakEven: number | null = null;
  for (const e of evens) {
    if (!pre || !real) {
      items.push({ quote: e.quote, verdict: "not_checked", detail: "The content does not give both a Prefixado and an IPCA+ rate for the same year, so the break-even cannot be computed.", data: { claimed: e.claimed } });
      continue;
    }
    const computed = ((1 + pre.rate / 100) / (1 + real.rate / 100) - 1) * 100;
    breakEven = e.claimed;
    const ok = Math.abs(computed - e.claimed) <= 0.01;
    items.push({
      quote: e.quote,
      verdict: ok ? "consistent" : Math.abs(computed - e.claimed) <= 0.1 ? "imprecise" : "inaccurate",
      detail: `(1 + ${fmt(pre.rate)}) ÷ (1 + ${fmt(real.rate)}) − 1 = ${fmt(computed)} a year${ok ? ", as the content says" : `, not ${fmt(e.claimed)}`}. Simple comparison: it ignores income tax, fees and the dates of each payment.`,
      data: { claimed: e.claimed, computed, fixed_rate: pre.rate, real_rate: real.rate },
    });
  }

  // 3. "Above the target, the history and Focus": each reference from its official source.
  const level = breakEven ?? (pre && real ? ((1 + pre.rate / 100) / (1 + real.rate / 100) - 1) * 100 : null);
  for (const c of comparisons(text)) {
    if (level === null) continue;
    const parts: string[] = [];
    let wrong = false;
    let missing = false;
    const judge = (ref: number) => (c.direction === "above" ? level > ref : level < ref);
    for (const a of c.against) {
      try {
        if (a === "target") {
          const ok = judge(INFLATION_TARGET.center);
          wrong ||= !ok;
          parts.push(`Target: ${fmt(INFLATION_TARGET.center)} a year (band ${fmt(INFLATION_TARGET.low)} to ${fmt(INFLATION_TARGET.high)}; ${INFLATION_TARGET.source}). ${fmt(level)} is ${c.direction === "above" ? "above" : "below"} it: ${ok ? "yes" : "no"}${level > INFLATION_TARGET.high ? ", and above the top of the band" : ""}.`);
        } else if (a === "history") {
          const h = await history(now());
          sources.push({ endpoint: `https://api.bcb.gov.br/dados/serie/bcdata.sgs.${IPCA_12M_SERIES}/dados`, queried_at: at() });
          if (!h.length) throw new Error("no IPCA data");
          const avg = h.reduce((s, r) => s + r.ipca, 0) / h.length;
          const ok = judge(avg);
          wrong ||= !ok;
          parts.push(`History: IPCA averaged ${fmt(avg)} a year in ${h[0].year} to ${h[h.length - 1].year} (BCB SGS ${IPCA_12M_SERIES}, December of each year). ${c.direction === "above" ? "Above" : "Below"} it: ${ok ? "yes" : "no"}. Any other period gives another average.`);
        } else {
          const f = await focus();
          sources.push({ endpoint: FOCUS_URL, queried_at: at() });
          const years = Object.keys(f.by_year).map(Number).filter((y) => y > now().getUTCFullYear()).sort();
          if (!years.length) throw new Error("no future year in the survey");
          const avg = years.reduce((s, y) => s + f.by_year[y], 0) / years.length;
          const ok = judge(avg);
          wrong ||= !ok;
          parts.push(`Focus survey of ${br(f.survey_date)}: median IPCA ${years.map((y) => `${y} ${fmt(f.by_year[y])}`).join(", ")}, average ${fmt(avg)}. ${c.direction === "above" ? "Above" : "Below"} it: ${ok ? "yes" : "no"}. Focus does not go beyond ${years[years.length - 1]}.`);
        }
      } catch (e) {
        missing = true;
        parts.push(`${a === "history" ? "History" : "Focus"} not read: ${(e as Error).message}.`);
      }
    }
    items.push({ quote: c.quote, verdict: wrong ? "inaccurate" : missing ? "not_checked" : "consistent", detail: parts.join(" "), data: { level, direction: c.direction, against: c.against } });
  }
  notes.push("Treasury bond rates change every business day; content without a date is compared with the last two weeks of Tesouro Direto offers. Future inflation is a prediction: DAMMA checks the numbers used, never whether inflation will pass the break-even.");
  return { items, notes, sources };
}
