// Market context in Finews (15/12/2026, Bianca): when the content names a listed company, the report
// shows the price of its asset on B3 on the publication day, with the source. It is context for the
// reader, never a verdict and never a view on the impact of the news: "quem conclui é a pessoa".
// Fixed list of companies (names as they appear in Brazilian news) and their B3 tickers; foreign
// companies use their BDR. Closes from brapi.dev (same source as the Brazilian market block).
// Not in the summary of numbers checked, because nothing in the text is being checked.

import { BRAPI_ATTRIBUTION, dailyCloses, type DailyClose } from "./sources";
import { tr, type ReportLang } from "../lang";

export interface ListedCompany {
  name: string;
  ticker: string;
  /** "BDR" for a foreign company traded on B3 through a receipt. */
  kind: "stock" | "BDR";
  pattern: RegExp;
}

const w = (...names: string[]) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${names.join("|")})(?![\\p{L}\\p{N}])`, "u");

/** Tickers as listed on B3 (14/12/2026). Names are matched with their usual capitalization only. */
export const LISTED: ListedCompany[] = [
  { name: "Mercado Livre", ticker: "MELI34", kind: "BDR", pattern: w("Mercado Livre", "Mercado Libre", "MercadoLivre", "Meli\\+?") },
  { name: "Petrobras", ticker: "PETR4", kind: "stock", pattern: w("Petrobras", "Petrobrás") },
  { name: "Vale", ticker: "VALE3", kind: "stock", pattern: w("Vale S\\.?A\\.?", "mineradora Vale", "a Vale") },
  { name: "Itaú Unibanco", ticker: "ITUB4", kind: "stock", pattern: w("Itaú", "Itau Unibanco") },
  { name: "Bradesco", ticker: "BBDC4", kind: "stock", pattern: w("Bradesco") },
  { name: "Banco do Brasil", ticker: "BBAS3", kind: "stock", pattern: w("Banco do Brasil") },
  { name: "Ambev", ticker: "ABEV3", kind: "stock", pattern: w("Ambev") },
  { name: "Magazine Luiza", ticker: "MGLU3", kind: "stock", pattern: w("Magazine Luiza", "Magalu") },
  { name: "Natura", ticker: "NATU3", kind: "stock", pattern: w("Natura") },
  { name: "WEG", ticker: "WEGE3", kind: "stock", pattern: w("WEG") },
  { name: "Embraer", ticker: "EMBR3", kind: "stock", pattern: w("Embraer") },
  { name: "B3", ticker: "B3SA3", kind: "stock", pattern: w("B3 S\\.?A\\.?", "a bolsa B3") },
  { name: "Nubank", ticker: "ROXO34", kind: "BDR", pattern: w("Nubank", "Nu Holdings") },
  { name: "Apple", ticker: "AAPL34", kind: "BDR", pattern: w("Apple") },
  { name: "Microsoft", ticker: "MSFT34", kind: "BDR", pattern: w("Microsoft") },
  { name: "Alphabet (Google)", ticker: "GOGL34", kind: "BDR", pattern: w("Google", "Alphabet") },
  { name: "Amazon", ticker: "AMZO34", kind: "BDR", pattern: w("Amazon") },
  { name: "Meta", ticker: "M1TA34", kind: "BDR", pattern: w("Meta Platforms", "Facebook") },
  { name: "Nvidia", ticker: "NVDC34", kind: "BDR", pattern: w("Nvidia", "NVIDIA") },
  { name: "Tesla", ticker: "TSLA34", kind: "BDR", pattern: w("Tesla") },
  { name: "Netflix", ticker: "NFLX34", kind: "BDR", pattern: w("Netflix") },
  { name: "Disney", ticker: "DISB34", kind: "BDR", pattern: w("Disney\\+?", "Walt Disney") },
];

/** At most this many companies per report (free brapi plan: 1 asset per request). */
export const MAX_CONTEXT_COMPANIES = 2;

export interface MarketContextItem {
  company: string;
  ticker: string;
  kind: ListedCompany["kind"];
  /** First sentence of the text that names the company. */
  quote: string;
  close: number | null;
  date: string | null;
  source: string;
  detail: string;
}

/** Companies named in the text, in order of first mention, without tickers the text already gives a number for. */
export function companiesIn(text: string, skipTickers: string[] = []): { company: ListedCompany; quote: string }[] {
  const sentences = text.split(/(?<=[.!?;])\s+|\n+/).map((s) => s.trim()).filter(Boolean);
  const found: { company: ListedCompany; quote: string; at: number }[] = [];
  for (const c of LISTED) {
    if (skipTickers.includes(c.ticker)) continue;
    const i = sentences.findIndex((s) => c.pattern.test(s));
    if (i >= 0) found.push({ company: c, quote: sentences[i], at: i });
  }
  return found.sort((a, b) => a.at - b.at).slice(0, MAX_CONTEXT_COMPANIES);
}

const addDays = (iso: string, n: number) => new Date(Date.parse(iso + "T12:00:00Z") + n * 86_400_000).toISOString().slice(0, 10);

export async function marketContext(
  text: string,
  publishedAt: string | null,
  { closes = dailyCloses, lang = "en" as ReportLang, skipTickers = [] as string[] }: { closes?: (t: string, from: string, to: string) => Promise<DailyClose[]>; lang?: ReportLang; skipTickers?: string[] } = {},
): Promise<MarketContextItem[]> {
  const t = (en: string, pt: string) => tr(lang, en, pt);
  // The day in Brasília time (UTC-3), as in the Brazilian market block.
  const day = new Date((publishedAt ? Date.parse(publishedAt) : Date.now()) - 3 * 3_600_000).toISOString().slice(0, 10);
  const out: MarketContextItem[] = [];
  for (const { company, quote } of companiesIn(text, skipTickers)) {
    let last: DailyClose | undefined;
    try {
      last = (await closes(company.ticker, addDays(day, -10), day)).filter((c) => c.date <= day).at(-1);
    } catch {
      last = undefined; // context only: a failure never blocks the report
    }
    if (!last) continue;
    const brl = `R$ ${last.close.toLocaleString(lang === "pt" ? "pt-BR" : "en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    out.push({
      company: company.name,
      ticker: company.ticker,
      kind: company.kind,
      quote,
      close: last.close,
      date: last.date,
      source: BRAPI_ATTRIBUTION,
      detail: t(
        `${company.name} (${company.ticker} on B3${company.kind === "BDR" ? ", BDR" : ""}): close of ${brl} on ${last.date}, the last trading day up to the publication. Context, not a verdict and not a recommendation.`,
        `${company.name} (${company.ticker} na B3${company.kind === "BDR" ? ", BDR" : ""}): fechamento de ${brl} em ${last.date}, último pregão até a publicação. Contexto, não é veredito nem recomendação.`,
      ),
    });
  }
  return out;
}
