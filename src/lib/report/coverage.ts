// Coverage map (14/12/2026, Bianca): how many statements of the text the blocks that ran can
// resolve, and how many fall outside every thematic block DAMMA has today (politics, trade,
// law, technology...). The report concentrates on what the blocks resolve and only counts and
// lists the rest, by topic, instead of presenting it as analysed. Topics come from a fixed word
// list (no language model), English and Portuguese; a statement can have more than one topic.

import { tr, type ReportLang } from "../lang";

export const TOPICS = ["politics", "trade", "law_and_regulation", "technology", "macroeconomy", "companies"] as const;
export type Topic = (typeof TOPICS)[number] | "other";

const w = (...xs: string[]) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${xs.join("|")})(?![\\p{L}\\p{N}])`, "iu");
const TOPIC_WORDS: Record<(typeof TOPICS)[number], RegExp> = {
  politics: w("presidente", "governo", "ministr\\p{L}*", "elei[cç]\\p{L}*", "congresso", "senado", "c[aâ]mara", "partido", "parlamento", "G20", "G7", "c[uú]pula", "diplom\\p{L}*", "geopol[ií]tic\\p{L}*", "multilateralismo", "unilateralismo", "Lula", "Trump", "Bolsonaro", "Washington", "Planalto", "president", "government", "election", "minister", "summit", "congress", "senate"),
  trade: w("tarifa\\p{L}*", "tarifa[cç]o", "com[eé]rcio", "comerciais", "exporta\\p{L}*", "importa\\p{L}*", "sobretaxa\\p{L}*", "protecionis\\p{L}*", "tariffs?", "trade", "exports?", "imports?"),
  law_and_regulation: w("lei", "leis", "decreto", "STF", "STJ", "tribunal", "regula\\p{L}*", "desregula\\p{L}*", "norma", "normas", "medida provis[oó]ria", "projeto de lei", "law", "laws", "regulation", "court", "judge", "bill"),
  technology: w("intelig[eê]ncia artificial", "IA", "tecnologia\\p{L}*", "chips?", "semicondutor\\p{L}*", "software", "algoritmo\\p{L}*", "AI", "technology", "tech"),
  macroeconomy: w("juros", "infla[cç][aã]o", "PIB", "d[ií]vidas?", "crescimento econ[oô]mico", "recess[aã]o", "desemprego", "c[aâ]mbio", "globaliza[cç][aã]o", "interest rates?", "inflation", "GDP", "debt", "recession"),
  companies: w("empresas?", "companhias?", "ind[uú]stria", "acion[aá]ri\\p{L}*", "company", "companies", "industry"),
};

export function topicsOf(quote: string): Topic[] {
  const t = TOPICS.filter((k) => TOPIC_WORDS[k].test(quote));
  return t.length ? t : ["other"];
}

export interface CoverageItem {
  quote: string;
  topics: Topic[];
}

export interface Coverage {
  /** Statements a block that ran checked against data or an official record. */
  resolved: { count: number; by_block: Record<string, number> };
  /** Factual statements no block that exists today can check: counted and listed, not analysed. */
  outside_blocks: { count: number; by_topic: Partial<Record<Topic, number>>; items: CoverageItem[] };
  /** Opinions and predictions: never rated by the method, whatever the block. */
  opinions: { count: number; by_topic: Partial<Record<Topic, number>> };
  total: number;
  /** Share of the factual statements that the blocks resolve (0 to 1), or null with no factual statement. */
  resolved_share: number | null;
  sentence: string;
}

const LABEL: Record<Topic, string> = {
  politics: "politics",
  trade: "trade",
  law_and_regulation: "law and regulation",
  technology: "technology",
  macroeconomy: "macroeconomy",
  companies: "companies",
  other: "other subjects",
};
const LABEL_PT: Record<Topic, string> = {
  politics: "política",
  trade: "comércio",
  law_and_regulation: "leis e regulação",
  technology: "tecnologia",
  macroeconomy: "macroeconomia",
  companies: "empresas",
  other: "outros assuntos",
};

const countTopics = (items: CoverageItem[]) => {
  const out: Partial<Record<Topic, number>> = {};
  for (const i of items) for (const t of i.topics) out[t] = (out[t] ?? 0) + 1;
  return out;
};
const topList = (by: Partial<Record<Topic, number>>, lang: ReportLang) =>
  (Object.entries(by) as [Topic, number][])
    .sort((a, b) => b[1] - a[1])
    .map(([t, n]) => `${(lang === "pt" ? LABEL_PT : LABEL)[t]} ${n}`)
    .join(", ");

export function coverage(input: { resolved: Record<string, string[]>; unresolvedFacts: string[]; opinions: string[] }, lang: ReportLang = "en"): Coverage {
  const resolvedQuotes = new Set(Object.values(input.resolved).flat());
  const by_block = Object.fromEntries(Object.entries(input.resolved).map(([b, q]) => [b, q.length]).filter(([, n]) => (n as number) > 0));
  const outside = [...new Set(input.unresolvedFacts)].filter((q) => !resolvedQuotes.has(q)).map((quote) => ({ quote, topics: topicsOf(quote) }));
  const ops = [...new Set(input.opinions)].map((quote) => ({ quote, topics: topicsOf(quote) }));
  const resolved = resolvedQuotes.size;
  const facts = resolved + outside.length;
  const share = facts ? resolved / facts : null;
  const t = (en: string, pt: string) => tr(lang, en, pt);
  const sentence = !facts
    ? t(`No factual statement to check; ${ops.length} opinion(s) or prediction(s), never rated.`, `Nenhuma afirmação factual para checar; ${ops.length} opinião(ões) ou previsão(ões), nunca avaliadas.`)
    : t(`${resolved} of ${facts} factual statement(s) are resolved by the blocks that ran.`, `${resolved} de ${facts} afirmação(ões) factual(is) resolvida(s) pelos blocos que rodaram.`) +
      (outside.length
        ? t(
            ` ${outside.length} are outside every thematic block DAMMA has today (${topList(countTopics(outside), lang)}): counted, not analysed.`,
            ` ${outside.length} fora de todo bloco temático que a DAMMA tem hoje (${topList(countTopics(outside), lang)}): contadas, não analisadas.`,
          )
        : "") +
      (ops.length ? t(` ${ops.length} opinion(s) or prediction(s) are not rated.`, ` ${ops.length} opinião(ões) ou previsão(ões) não recebem nota.`) : "");
  return {
    resolved: { count: resolved, by_block },
    outside_blocks: { count: outside.length, by_topic: countTopics(outside), items: outside },
    opinions: { count: ops.length, by_topic: countTopics(ops) },
    total: facts + ops.length,
    resolved_share: share === null ? null : Math.round(share * 100) / 100,
    sentence,
  };
}
