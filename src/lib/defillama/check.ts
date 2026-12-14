// DeFi protocol numbers in the FinaNews block (14/12/2026, Bianca chose DefiLlama as the next source).
// CoinGecko gives a token's price and trading volume; it does not give what a protocol does
// (Pump Fun, Raydium, Jupiter...). DefiLlama does, from on-chain data, free and with no key:
// - TVL history:              GET https://api.llama.fi/protocol/{slug}
// - DEX volume, daily:        GET https://api.llama.fi/summary/dexs/{slug}
// - fees and revenue, daily:  GET https://api.llama.fi/summary/fees/{slug}?dataType=dailyFees|dailyRevenue
// - protocol names and slugs: GET https://api.llama.fi/protocols
// Docs: https://api-docs.defillama.com (free endpoints). DefiLlama is an aggregator, not an official
// record: a match only "indicates", never "concludes". Rules only, no language model.

import { cacheGet, cacheKey, cacheSet } from "../claims/cache";
import { tr, type ReportLang } from "../lang";

export const DEFILLAMA_ATTRIBUTION = "DefiLlama";
const API = "https://api.llama.fi";

export type DefiMetric = "tvl" | "dex_volume" | "fees" | "revenue";
export type DefiVerdict = "confirmed" | "inaccurate" | "inconclusive";

/** ESTIMATES (14/12/2026), same spirit as CoinGecko volume (15%): sources measure DeFi activity differently. */
export const DEFI_TOLERANCE_REL: Record<DefiMetric, number> = { tvl: 0.1, dex_volume: 0.15, fees: 0.15, revenue: 0.15 };

export interface DefiProtocol {
  name: string;
  slug: string;
}

export interface DefiClaim {
  quote: string;
  metric: DefiMetric;
  protocol: DefiProtocol;
  /** USD. */
  claimed_value: number;
  /** 1, 7 or 30 days for volume, fees and revenue; null for TVL (a level, not a flow). */
  period_days: 1 | 7 | 30 | null;
  /** Relative half-step of the number as written ("$1.2 billion" = 0.05 / 1.2). */
  rounding_rel: number;
}

export interface DefiCheckedClaim extends DefiClaim {
  verdict: DefiVerdict;
  source_value: number | null;
  /** Day (YYYY-MM-DD, UTC) of the last data point used. */
  source_date: string | null;
  evidence_strength: "indicates";
  detail: string;
  data_source: string;
}

// ---------- finder (rules) ----------

const SCALE: [RegExp, number][] = [
  [/^(?:billion|bn|b|bilh(?:[aã]o|[oõ]es)|bi)$/i, 1e9],
  [/^(?:million|mn|m|mi|milh(?:[aã]o|[oõ]es))$/i, 1e6],
  [/^(?:thousand|k|mil)$/i, 1e3],
];
const AMOUNT = /(?:US\$|\$)\s?(\d{1,3}(?:[.,]\d{3})+(?:[.,]\d+)?|\d+(?:[.,]\d+)?)\s*(billion|bn|bilh(?:[aã]o|[oõ]es)|million|mn|milh(?:[aã]o|[oõ]es)|thousand|mil|bi|mi|[bmk])?(?![\p{L}])/giu;
const METRIC_WORDS: [DefiMetric, RegExp][] = [
  ["revenue", /(?<![\p{L}])(?:revenue|receitas?)(?![\p{L}])/giu],
  ["fees", /(?<![\p{L}])(?:fees|taxas|tarifas)(?![\p{L}])/giu],
  ["dex_volume", /(?<![\p{L}])(?:volume|trading volume|volume negociado)(?![\p{L}])/giu],
  ["tvl", /(?<![\p{L}])(?:TVL|total value locked|valor total bloqueado|valor total travado)(?![\p{L}])/giu],
];
const DAY = /(?<![\p{L}])(?:24\s?h(?:ours)?|24 horas|daily|di[aá]ri[oa]s?|in a day|em um dia|yesterday|ontem)(?![\p{L}])/iu;
const WEEK = /(?<![\p{L}])(?:weekly|week|7[- ]days?|7 dias|semanal|semana|na semana)(?![\p{L}])/iu;
const MONTH = /(?<![\p{L}])(?:monthly|month|30[- ]days?|30 dias|mensal|no m[eê]s|[uú]ltimo m[eê]s)(?![\p{L}])/iu;
const SKIP = /(?<![\p{L}])(?:all[- ]time|cumulative|lifetime|annuali[sz]ed|accumulated|acumulad\p{L}*|desde o lan[cç]amento|since launch|will|could|expected|forecast|projected|deve|dever[aá]|pode|vai|proje\p{L}*|estima\p{L}*|meta)(?![\p{L}])/iu;

/** "1.2" or "1,2" or "1,200,000" or "1.200.000" to a number; the last separator followed by 3 digits is a thousands mark. */
function parseNumber(raw: string): { value: number; step: number } {
  const parts = raw.split(/[.,]/);
  const last = parts.at(-1)!;
  const thousands = parts.length > 1 && last.length === 3 && /^\d{1,3}$/.test(parts[0]);
  const s = thousands ? parts.join("") : parts.length > 1 ? `${parts.slice(0, -1).join("")}.${last}` : raw;
  const decimals = thousands || parts.length === 1 ? 0 : last.length;
  return { value: Number(s), step: 10 ** -decimals };
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const nameRe = new Map<string, RegExp>();
const mentions = (s: string, p: DefiProtocol) => {
  if (!nameRe.has(p.name)) nameRe.set(p.name, new RegExp(`(?<![\\p{L}\\p{N}])${escape(p.name).replace(/\\\./g, "[\\s.]?").replace(/\s+/g, "[\\s.-]?")}(?![\\p{L}\\p{N}])`, "iu"));
  return nameRe.get(p.name)!.test(s);
};

/** Cheap test before fetching the protocol list: a $ amount next to a DeFi metric word. */
export const mayHaveDefiNumbers = (text: string) => /(?:US\$|\$)\s?\d/.test(text) && METRIC_WORDS.some(([, re]) => new RegExp(re.source, "iu").test(text));

export function findDefiClaims(text: string, protocols: DefiProtocol[]): DefiClaim[] {
  const out: DefiClaim[] = [];
  for (const s of text.split(/(?<=[.!?])\s+|\n+/).map((x) => x.trim()).filter(Boolean)) {
    if (SKIP.test(s)) continue;
    // Longest name first: "Raydium CLMM" before "Raydium".
    const p = [...protocols].sort((a, b) => b.name.length - a.name.length).find((x) => mentions(s, x));
    if (!p) continue;
    const words = METRIC_WORDS.flatMap(([m, re]) => [...s.matchAll(new RegExp(re.source, "giu"))].map((x) => ({ m, at: x.index ?? 0 })));
    if (words.length === 0) continue;
    for (const a of s.matchAll(new RegExp(AMOUNT.source, "giu"))) {
      const at = a.index ?? 0;
      const metric = words.reduce((best, w) => (Math.abs(w.at - at) < Math.abs(best.at - at) ? w : best)).m;
      const { value, step } = parseNumber(a[1]);
      const scale = a[2] ? (SCALE.find(([re]) => re.test(a[2]))?.[1] ?? 1) : 1;
      const usd = value * scale;
      if (!Number.isFinite(usd) || usd < 1000) continue; // prices and small amounts are not protocol totals
      const period_days = metric === "tvl" ? null : DAY.test(s) ? 1 : WEEK.test(s) ? 7 : MONTH.test(s) ? 30 : undefined;
      if (period_days === undefined) continue; // a flow with no period would make us guess it
      if (out.some((c) => c.quote === s && c.metric === metric)) continue;
      out.push({ quote: s, metric, protocol: p, claimed_value: usd, period_days, rounding_rel: step / 2 / value });
    }
  }
  return out;
}

// ---------- data ----------

async function cachedJson<T>(url: string, maxAgeMs: number | null): Promise<T> {
  const key = cacheKey({ model: "http", promptVersion: "defillama-1", text: url });
  const hit = await cacheGet<{ at: number; body: T }>(key);
  if (hit && (maxAgeMs === null || Date.now() - hit.at < maxAgeMs)) return hit.body;
  const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`DefiLlama returned HTTP ${res.status}`);
  const body = (await res.json()) as T;
  await cacheSet(key, { at: Date.now(), body });
  return body;
}

/** Solana protocols with their slugs (list kept for a day). */
export async function solanaProtocols(): Promise<DefiProtocol[]> {
  const list = await cachedJson<{ name: string; slug?: string; chains?: string[] }[]>(`${API}/protocols`, 86_400_000);
  return list
    .filter((p) => p.chains?.includes("Solana") && p.name && p.name.length >= 4)
    .map((p) => ({ name: p.name, slug: p.slug ?? p.name.toLowerCase().replace(/\s+/g, "-") }));
}

export interface DailyPoint {
  date: string; // YYYY-MM-DD UTC
  value: number;
}

const day = (sec: number) => new Date(sec * 1000).toISOString().slice(0, 10);

/** Daily series (UTC days, oldest first). History changes little: kept for 6 hours. */
export async function defiSeries(metric: DefiMetric, slug: string): Promise<DailyPoint[]> {
  const sixHours = 6 * 3_600_000;
  if (metric === "tvl") {
    const b = await cachedJson<{ tvl?: { date: number; totalLiquidityUSD: number }[]; chainTvls?: Record<string, { tvl?: { date: number; totalLiquidityUSD: number }[] }> }>(`${API}/protocol/${encodeURIComponent(slug)}`, sixHours);
    const rows = b.chainTvls?.Solana?.tvl ?? b.tvl ?? [];
    return rows.map((r) => ({ date: day(r.date), value: r.totalLiquidityUSD }));
  }
  const url =
    metric === "dex_volume"
      ? `${API}/summary/dexs/${encodeURIComponent(slug)}?excludeTotalDataChart=false&excludeTotalDataChartBreakdown=true`
      : `${API}/summary/fees/${encodeURIComponent(slug)}?excludeTotalDataChart=false&excludeTotalDataChartBreakdown=true&dataType=${metric === "fees" ? "dailyFees" : "dailyRevenue"}`;
  const b = await cachedJson<{ totalDataChart?: [number, number][] }>(url, sixHours);
  return (b.totalDataChart ?? []).map(([ts, v]) => ({ date: day(ts), value: v }));
}

// ---------- check ----------

type SeriesFn = (metric: DefiMetric, slug: string) => Promise<DailyPoint[]>;

const usd = (v: number, lang: ReportLang) =>
  v >= 1e9
    ? `US$ ${(v / 1e9).toLocaleString(lang === "pt" ? "pt-BR" : "en-US", { maximumFractionDigits: 2 })} ${tr(lang, "billion", "bi")}`
    : v >= 1e6
      ? `US$ ${(v / 1e6).toLocaleString(lang === "pt" ? "pt-BR" : "en-US", { maximumFractionDigits: 2 })} ${tr(lang, "million", "mi")}`
      : `US$ ${Math.round(v).toLocaleString(lang === "pt" ? "pt-BR" : "en-US")}`;

const NAME: Record<DefiMetric, [string, string]> = {
  tvl: ["TVL (total value locked)", "TVL (valor total depositado)"],
  dex_volume: ["trading volume", "volume negociado"],
  fees: ["fees", "taxas"],
  revenue: ["revenue", "receita"],
};

/**
 * The publication day may not be complete, and a text can use the last full day or a rolling window:
 * the windows ending the day before and on the publication day are both candidates (as with IPCA).
 */
export async function checkDefiClaims(claims: DefiClaim[], publishedAt: string | null, { series = defiSeries, lang = "en" as ReportLang }: { series?: SeriesFn; lang?: ReportLang } = {}): Promise<DefiCheckedClaim[]> {
  const t = (en: string, pt: string) => tr(lang, en, pt);
  const pub = (publishedAt ?? new Date().toISOString()).slice(0, 10);
  const out: DefiCheckedClaim[] = [];
  for (const c of claims) {
    const base = { ...c, source_value: null, source_date: null, evidence_strength: "indicates" as const, data_source: DEFILLAMA_ATTRIBUTION };
    let rows: DailyPoint[];
    try {
      rows = (await series(c.metric, c.protocol.slug)).filter((r) => r.date <= pub);
    } catch (e) {
      out.push({ ...base, verdict: "inconclusive", detail: t(`DefiLlama could not be read now (${(e as Error).message}).`, `Não foi possível ler a DefiLlama agora (${(e as Error).message}).`) });
      continue;
    }
    const n = c.period_days ?? 1;
    const windows = [rows.length - 1, rows.length - 2]
      .filter((end) => end - n + 1 >= 0)
      .map((end) => {
        const slice = rows.slice(end - n + 1, end + 1);
        return { date: rows[end].date, value: c.metric === "tvl" ? rows[end].value : slice.reduce((s, r) => s + r.value, 0) };
      })
      .filter((w) => Date.parse(pub) - Date.parse(w.date) <= 2 * 86_400_000)
      // The last full day (the day before publication) first: the publication day may be incomplete.
      .sort((a, b) => Math.abs(Date.parse(a.date) - (Date.parse(pub) - 86_400_000)) - Math.abs(Date.parse(b.date) - (Date.parse(pub) - 86_400_000)));
    const name = t(NAME[c.metric][0], NAME[c.metric][1]);
    const period = c.period_days === null ? "" : c.period_days === 1 ? t(" in 1 day", " em 1 dia") : t(` in ${c.period_days} days`, ` em ${c.period_days} dias`);
    if (windows.length === 0) {
      out.push({ ...base, verdict: "inconclusive", detail: t(`DefiLlama has no ${name} for ${c.protocol.name} up to ${pub}.`, `A DefiLlama não tem ${name} de ${c.protocol.name} até ${pub}.`) });
      continue;
    }
    const tol = Math.max(DEFI_TOLERANCE_REL[c.metric], c.rounding_rel);
    const hit = windows.find((w) => w.value > 0 && Math.abs(c.claimed_value / w.value - 1) <= tol);
    const shown = hit ?? windows[0];
    const list = (hit ? [hit] : windows).map((w) => `${usd(w.value, lang)} ${t("up to", "até")} ${w.date}`).join(t(" or ", " ou "));
    out.push({
      ...base,
      verdict: hit ? "confirmed" : "inaccurate",
      source_value: shown.value,
      source_date: shown.date,
      detail: t(
        `${c.protocol.name}, ${name}${period} on DefiLlama: ${list}. The text says ${usd(c.claimed_value, lang)}.`,
        `${c.protocol.name}, ${name}${period} na DefiLlama: ${list}. O texto diz ${usd(c.claimed_value, lang)}.`,
      ),
    });
  }
  return out;
}
