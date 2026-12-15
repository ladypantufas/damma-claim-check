// Brazilian market data (approved by the team 12/12/2026):
// - Banco Central do Brasil, SGS (open data, ODbL licence, no key): Selic target (series 432).
//   https://dadosabertos.bcb.gov.br/dataset/432-taxa-de-juros---meta-selic-definida-pelo-copom
//   Minimum wage (series 1619, monthly, R$), added 14/12/2026: the legal value in force each month.
//   Checked on 14/12/2026: 1,412.00 (2024), 1,518.00 (2025), 1,621.00 (2026).
// - brapi.dev, free plan (1,000 requests/month, 1 asset per request, 3 months of history):
//   B3 stocks and the Ibovespa. Key sent as "Authorization: Bearer" (proxy-injected in the
//   cloud environment, or BRAPI_API_KEY locally). https://brapi.dev/pricing.md
// The official B3 site forbids automated collection, so it is not used.
// Every result is cached: history does not change, and the free quotas are small.

import { cacheGet, cacheKey, cacheSet } from "../claims/cache";

export const SELIC_TARGET_SERIES = 432;
export const MINIMUM_WAGE_SERIES = 1619;
/** Added 14/12/2026 (Bianca: more official sources in the report). IPCA is IBGE's, published in SGS. */
export const IPCA_12M_SERIES = 13522;
export const IPCA_MONTH_SERIES = 433;
/** US dollar PTAX, selling rate, daily (R$). */
export const PTAX_SELL_SERIES = 1;
export const BCB_ATTRIBUTION = "Banco Central do Brasil, SGS (ODbL)";
export const BRAPI_ATTRIBUTION = "brapi.dev";

export interface DailyClose {
  date: string; // YYYY-MM-DD
  close: number;
  /** Day's high and low (15/12/2026: "mínima" and "máxima" in the text). Missing in old cached bodies. */
  high?: number | null;
  low?: number | null;
}

const ddmmyyyy = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
const isoFromBr = (d: string) => `${d.slice(6, 10)}-${d.slice(3, 5)}-${d.slice(0, 2)}`;

async function cachedJson<T>(url: string, init: RequestInit = {}): Promise<T> {
  const key = cacheKey({ model: "http", promptVersion: "br-1", text: url });
  const hit = await cacheGet<T>(key);
  if (hit) return hit;
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`${new URL(url).hostname} returned HTTP ${res.status}`);
  const body = (await res.json()) as T;
  await cacheSet(key, body);
  return body;
}

/** SGS values from `from` to `to` (YYYY-MM-DD), oldest first. */
export async function sgsSeries(code: number, from: string, to: string): Promise<{ date: string; value: number }[]> {
  const url = `https://api.bcb.gov.br/dados/serie/bcdata.sgs.${code}/dados?formato=json&dataInicial=${ddmmyyyy(from)}&dataFinal=${ddmmyyyy(to)}`;
  const rows = await cachedJson<{ data: string; valor: string }[]>(url);
  return rows.map((r) => ({ date: isoFromBr(r.data), value: Number(r.valor) })).filter((r) => Number.isFinite(r.value));
}

/** Daily closes for one B3 ticker (or ^BVSP for the Ibovespa), oldest first. */
export async function dailyCloses(ticker: string, from: string, to: string): Promise<DailyClose[]> {
  const headers: Record<string, string> = {};
  if (process.env.BRAPI_API_KEY) headers.authorization = `Bearer ${process.env.BRAPI_API_KEY}`;
  const url = `https://brapi.dev/api/quote/${encodeURIComponent(ticker)}?interval=1d&startDate=${from}&endDate=${to}`;
  const body = await cachedJson<{ results?: { historicalDataPrice?: { date: number; close: number | null; high?: number | null; low?: number | null }[] }[] }>(url, { headers });
  return (body.results?.[0]?.historicalDataPrice ?? [])
    .filter((p) => typeof p.close === "number")
    .map((p) => ({ date: new Date(p.date * 1000).toISOString().slice(0, 10), close: p.close as number, high: typeof p.high === "number" ? p.high : null, low: typeof p.low === "number" ? p.low : null }))
    .sort((a, b) => a.date.localeCompare(b.date));
}
