// Search in official sources (15/12/2026, Bianca chose "Buscar em fontes oficiais hoje"):
// investment statements no block checks (a US swap to Argentina, EXIM financing) are searched
// on official sites only (governments, central banks, development and export credit banks,
// regulators, multilaterals). A language model with Groq's browser_search (gpt-oss-120b; the
// search is run by Exa, https://console.groq.com/docs/browser-search) finds the record and quotes
// it. DAMMA does not trust that answer alone:
//   1. the URL must be on the official list below, or the result is dropped;
//   2. DAMMA opens the page itself and the quoted excerpt, with its numbers, must be there.
// Always "indicates", never "concludes". Text found in English stays in English (Bianca, 14/12).
// A failure never blocks the report. At most MAX_SEARCHES per report (cost: see the PR).

import { cacheGet, cacheKey, cacheSet } from "../claims/cache";
import { reasoningFields } from "../claims/groq";
import { fetchPublicPage } from "../provenance/page";
import { tr, type ReportLang } from "../lang";

export const MAX_SEARCHES = 3;
const MODEL = "openai/gpt-oss-120b";
const PROMPT_VERSION = "official-1";

/** Official domains (suffix match). Gov sites of Brazil, the US and Argentina, central banks, multilaterals. */
export const OFFICIAL_DOMAINS = [
  "gov.br", "bcb.gov.br", "bndes.gov.br", "cvm.gov.br",
  "gov", "treasury.gov", "exim.gov", "federalreserve.gov", "sec.gov", "whitehouse.gov", "state.gov", "commerce.gov", "dfc.gov",
  "gob.ar", "argentina.gob.ar", "bcra.gob.ar",
  "imf.org", "worldbank.org", "iadb.org", "bis.org", "oecd.org", "un.org", "caf.com", "ndb.int",
  "europa.eu", "ecb.europa.eu",
];

export function isOfficialUrl(raw: string): boolean {
  let host: string;
  try {
    const u = new URL(raw);
    if (u.protocol !== "https:" && u.protocol !== "http:") return false;
    host = u.hostname.toLowerCase();
  } catch {
    return false;
  }
  return OFFICIAL_DOMAINS.some((d) => host === d || host.endsWith(`.${d}`));
}

export type OfficialVerdict = "matches" | "differs" | "not_found" | "not_checked";

export interface OfficialResult {
  quote: string;
  verdict: OfficialVerdict;
  url: string | null;
  title: string | null;
  /** Excerpt of the official page, as written there (not translated). */
  excerpt: string | null;
  evidence_strength: "indicates";
  detail: string;
}

interface ModelAnswer {
  url?: string | null;
  title?: string | null;
  excerpt?: string | null;
  match?: string | null;
}

export function officialPrompt(quote: string, publishedAt: string | null): string {
  return [
    "You check one statement from a news article against PRIMARY OFFICIAL records.",
    `Statement (published ${publishedAt?.slice(0, 10) ?? "on an unknown date"}): "${quote}"`,
    `Search only official websites: governments, central banks, development or export credit banks, regulators and multilaterals (for example ${OFFICIAL_DOMAINS.filter((d) => d.includes(".")).slice(0, 14).join(", ")}). News outlets, blogs and companies do not count.`,
    "Find the official page that records the act or amount in the statement. Copy one sentence from that page, word for word, that contains the amount.",
    'Answer with JSON only, no other text: {"url": "...", "title": "...", "excerpt": "...", "match": "matches" | "differs" | "not_found"}.',
    '"matches": the official page gives the same act and amount. "differs": same act, another amount or date. "not_found": no official page found (url, title and excerpt null).',
  ].join("\n");
}

/** The first JSON object in the model's answer (browser_search does not allow structured outputs). */
export function parseAnswer(content: string): ModelAnswer | null {
  const start = content.indexOf("{");
  const end = content.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(content.slice(start, end + 1)) as ModelAnswer;
  } catch {
    return null;
  }
}

const squash = (s: string) => s.normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/<[^>]+>/g, " ").replace(/&nbsp;|&#160;/g, " ").replace(/\s+/g, " ").toLowerCase();
const numbersIn = (s: string) => [...s.matchAll(/\d[\d.,]*\d|\d/g)].map((m) => m[0].replace(/[.,]$/, ""));

/** The excerpt is on the page: every number of it appears, and most of its words. */
export function excerptOnPage(excerpt: string, html: string): boolean {
  const page = squash(html);
  const ex = squash(excerpt);
  if (ex.length < 20) return false;
  if (page.includes(ex)) return true;
  if (!numbersIn(ex).every((n) => page.includes(n))) return false;
  const words = ex.split(" ").filter((w) => w.length >= 5);
  const found = words.filter((w) => page.includes(w)).length;
  return words.length > 0 && found / words.length >= 0.8;
}

export async function askGroq(prompt: string): Promise<string> {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (process.env.GROQ_API_KEY) headers.authorization = `Bearer ${process.env.GROQ_API_KEY}`;
  const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers,
    signal: AbortSignal.timeout(60_000),
    body: JSON.stringify({
      model: MODEL,
      temperature: 0,
      ...reasoningFields(MODEL),
      tools: [{ type: "browser_search" }],
      tool_choice: "required",
      messages: [{ role: "user", content: prompt }],
    }),
  });
  if (!res.ok) throw new Error(`Groq returned HTTP ${res.status}`);
  const body = (await res.json()) as { choices?: { message?: { content?: string } }[] };
  return body.choices?.[0]?.message?.content ?? "";
}

interface Deps {
  ask?: (prompt: string) => Promise<string>;
  page?: typeof fetchPublicPage;
  lang?: ReportLang;
}

export async function officialCheck(quote: string, publishedAt: string | null, deps: Deps = {}): Promise<OfficialResult> {
  const { ask = askGroq, page = fetchPublicPage, lang = "en" } = deps;
  const t = (en: string, pt: string) => tr(lang, en, pt);
  const base = { quote, url: null, title: null, excerpt: null, evidence_strength: "indicates" as const };
  const notFound = (why: string): OfficialResult => ({ ...base, verdict: "not_found", detail: why });
  let answer: ModelAnswer | null;
  try {
    const key = cacheKey({ model: MODEL, promptVersion: PROMPT_VERSION, text: `${quote}#${publishedAt ?? ""}` });
    let content = await cacheGet<string>(key);
    if (content === null || content === undefined) {
      content = await ask(officialPrompt(quote, publishedAt));
      await cacheSet(key, content);
    }
    answer = parseAnswer(content);
  } catch (e) {
    return { ...base, verdict: "not_checked", detail: t(`The search could not run now (${(e as Error).message}).`, `A busca não pôde rodar agora (${(e as Error).message}).`) };
  }
  const none = t("No official record found for this statement on the official sites searched.", "Nenhum registro oficial encontrado para esta afirmação nos sites oficiais buscados.");
  if (!answer || !answer.url || !answer.excerpt || answer.match === "not_found") return notFound(none);
  if (!isOfficialUrl(answer.url)) return notFound(none);
  const p = await page(answer.url).catch(() => null);
  if (!p?.ok) return { ...base, verdict: "not_checked", url: answer.url, title: answer.title ?? null, detail: t("An official page was suggested, but DAMMA could not open it to confirm the excerpt.", "Uma página oficial foi indicada, mas a DAMMA não conseguiu abri-la para confirmar o trecho.") };
  if (!excerptOnPage(answer.excerpt, p.html)) return notFound(t("A page was suggested, but the excerpt was not on it, so it is not used.", "Uma página foi indicada, mas o trecho não estava nela, então ela não é usada."));
  const host = new URL(answer.url).hostname;
  const verdict: OfficialVerdict = answer.match === "differs" ? "differs" : "matches";
  return {
    ...base,
    verdict,
    url: answer.url,
    title: answer.title ?? null,
    excerpt: answer.excerpt,
    detail:
      verdict === "matches"
        ? t(`Official record found on ${host}, with the excerpt checked on the page. Indicates, does not conclude.`, `Registro oficial encontrado em ${host}, com o trecho conferido na página. Indica, não conclui.`)
        : t(`Official record on ${host} gives another amount or date. Indicates, does not conclude.`, `O registro oficial em ${host} traz outro valor ou data. Indica, não conclui.`),
  };
}

/** Up to MAX_SEARCHES statements, one at a time (Groq rate limits). */
export async function officialChecks(quotes: string[], publishedAt: string | null, deps: Deps = {}): Promise<OfficialResult[]> {
  const out: OfficialResult[] = [];
  for (const q of quotes.slice(0, MAX_SEARCHES)) out.push(await officialCheck(q, publishedAt, deps));
  return out;
}
