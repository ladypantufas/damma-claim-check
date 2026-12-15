// Brazilian market block (approved by the team 12/12/2026): finds, with fixed rules and no
// language model, three kinds of numbers in the text and checks them against public data:
// 1. Selic target ("Selic em 13,75%") against Banco Central SGS 432 on the publication date;
// 2. weekly % change of a B3 ticker (sentence or table under a "semana" header) against brapi;
// 3. Ibovespa weekly % change and closing points against brapi (^BVSP);
// 4. minimum wage in R$ ("salário mínimo de R$ 1.621") against Banco Central SGS 1619 in the
//    publication month (added 14/12/2026). An official record of the act itself: weight 1 in CF3.
// 5. IPCA (added 14/12/2026, Bianca: more official sources inside the report): over 12 months
//    against SGS 13522 and in a named month against SGS 433. IBGE's official inflation, published
//    in the Banco Central SGS: weight 1 in CF3. An IPCA number with no period is left out.
// 7. Ibovespa of one session (added 15/12/2026, Bianca): day % change, close, day low and high
//    against brapi (^BVSP), also when the sentence says "o principal indicador da bolsa" right after
//    a sentence that names the Ibovespa, and on the day the text names ("quinta-feira (10)").
// 8. Selic target in a past month the text names ("iniciado em março, quando a taxa estava em 15%").
// 6. US dollar in R$ against the PTAX selling rate of the publication day (SGS 1). PTAX is the
//    day's reference average, not the closing quote: 2% tolerance (Bianca, 14/12/2026), "indicates".
// Weekly change = last close of the publication week vs. last close before that week's Monday.
// A wrong sign or a value outside tolerance is "inaccurate"; missing data is "inconclusive".
// When the text names its own data source for that number ("Fonte: Investing", "segundo a B3"),
// a value outside tolerance is "differs_from_cited_source" instead (approved 12/12/2026): we cannot
// say the text is wrong, only that our source differs. The report explains what diverges.

import { tr, type ReportLang } from "../lang";
import { BCB_ATTRIBUTION, BRAPI_ATTRIBUTION, dailyCloses, IPCA_12M_SERIES, IPCA_MONTH_SERIES, MINIMUM_WAGE_SERIES, PTAX_SELL_SERIES, SELIC_TARGET_SERIES, sgsSeries, type DailyClose } from "./sources";

export type BrMetric = "selic_target" | "weekly_change_pct" | "index_points" | "minimum_wage" | "ipca_12m" | "ipca_month" | "usd_brl" | "daily_change_pct" | "day_low" | "day_high";
/** Metrics read from an official record of the act itself (weight 1 in CF3 of the journalistic block). */
export const OFFICIAL_BR_METRICS: readonly BrMetric[] = ["selic_target", "minimum_wage", "ipca_12m", "ipca_month"];
export const isOfficialBrMetric = (m: string) => (OFFICIAL_BR_METRICS as readonly string[]).includes(m);
/** "not_checked": left out on purpose (limit of assets per report), not a failure of the method (F21, 13/12/2026). */
export type BrVerdict = "confirmed" | "inaccurate" | "differs_from_cited_source" | "inconclusive" | "not_checked";

export interface BrClaim {
  quote: string;
  metric: BrMetric;
  asset: string; // ticker, ^BVSP, SELIC, MINIMUM_WAGE, IPCA or USD_BRL
  claimed_value: number;
  /** IPCA and past Selic: month named in the text (1 to 12) and its year when written. */
  period?: { month: number; year: number | null } | null;
  /** Ibovespa day (15/12/2026): day of the month the text names ("nesta quinta-feira (10)"), or null for the publication day. */
  session_dom?: number | null;
  /** Ibovespa low/high as a level crossed ("perdendo o patamar dos 165 mil pontos no pior momento"), not an exact value. */
  bound?: "below" | "above" | null;
  /** Ibovespa day: only the direction is written ("fechou em queda"); claimed_value is -1 or 1. */
  direction_only?: boolean;
  /** Data source the text itself names for this number, as written, or null. */
  cited_source?: string | null;
}

/** What diverges, shown when the verdict is not "confirmed". Reasons are hypotheses, never findings. */
export interface BrDivergence {
  text_value: number;
  our_value: number;
  difference: number;
  unit: "pp" | "points" | "% a year" | "BRL";
  tolerance: number;
  cited_source: string | null;
  our_source: string;
  /** Range our value could take only from rounding of the published prices (2 decimals). */
  rounding_range: [number, number] | null;
  possible_reasons_hypothesis: string[];
}

export interface BrCheckedClaim extends BrClaim {
  verdict: BrVerdict;
  divergence?: BrDivergence;
  source_value: number | null;
  evidence_strength: "concludes" | "indicates";
  detail: string;
  data_source: string;
}

/** Free brapi plan: 1,000 requests a month. At most this many tickers per report; the rest are listed, not checked. */
export const BR_MAX_ASSETS = 10;

export const BR_TOLERANCE = { selic_pp: 0.005, weekly_change_pp: 0.15, index_points_rel: 0.001, minimum_wage_brl: 0.5, ipca_pp: 0.005, usd_brl_rel: 0.02 };

/** Assets read from the Banco Central SGS (no brapi quota). */
const SGS_ASSETS = ["SELIC", "MINIMUM_WAGE", "IPCA", "USD_BRL"];

const MONTHS = ["janeiro", "fevereiro", "mar[cç]o", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const MONTH_RE = new RegExp(`(?<![\\p{L}])(${MONTHS.join("|")})(?:\\s+(?:de\\s+)?(\\d{4}))?(?![\\p{L}])`, "iu");
const IPCA_WORD = /(?<![\p{L}])(?:IPCA|infla[cç][aã]o)(?![\p{L}])/iu;
const TWELVE = /(?:12|doze)\s+meses|em\s+um\s+ano/iu;
/** Target, ceiling, survey and expectation numbers are not the measured IPCA. */
const NOT_MEASURED = /(?<![\p{L}])(?:meta|teto|piso|centro|banda|Focus|IPCA\+|IPCA \+)(?![\p{L}])/iu;
const IPCA_PCT = /(-?\d{1,2}(?:,\d{1,2})?)\s*%/;
const DOLLAR = /(?<![\p{L}])d[oó]lar(?:es)?(?![\p{L}])/iu;
const DOLLAR_BRL = /R\$\s?(\d{1,2},\d{2,4})(?!\d)/;

/** IPCA and US dollar claims of one sentence; clauses ("..., e o IPCA de novembro foi de 0,39%") are read one by one. */
function ipcaAndDollar(s: string): BrClaim[] {
  const out: BrClaim[] = [];
  if (NOT_IN_FORCE.test(s)) return out;
  for (const clause of s.split(/;\s*|,\s*(?=e\s|enquanto\s)|\s+e\s+(?=(?:o|a)\s+(?:IPCA|infla))/iu)) {
    const pct = IPCA_PCT.exec(clause);
    if (IPCA_WORD.test(clause) && pct && !NOT_MEASURED.test(clause)) {
      const m = MONTH_RE.exec(clause);
      const period = m ? { month: MONTHS.findIndex((p) => new RegExp(`^${p}$`, "iu").test(m[1])) + 1, year: m[2] ? Number(m[2]) : null } : null;
      if (TWELVE.test(clause)) out.push({ quote: s, metric: "ipca_12m", asset: "IPCA", claimed_value: num(pct[1]), period, cited_source: citedSourceIn(s) });
      else if (period) out.push({ quote: s, metric: "ipca_month", asset: "IPCA", claimed_value: num(pct[1]), period, cited_source: citedSourceIn(s) });
    }
  }
  const brl = DOLLAR_BRL.exec(s);
  if (DOLLAR.test(s) && brl && !/turismo/i.test(s)) {
    const v = num(brl[1]);
    if (v >= 1 && v <= 20) out.push({ quote: s, metric: "usd_brl", asset: "USD_BRL", claimed_value: v, cited_source: citedSourceIn(s) });
  }
  return out;
}
/** "salário mínimo ... R$ 1.621" or "R$ 1.621 ... salário mínimo" in one sentence. */
const MIN_WAGE = /sal[aá]rio[- ]m[ií]nimo[^.!?]{0,80}?R\$\s?(\d{1,2}\.\d{3}(?:,\d{2})?)|R\$\s?(\d{1,2}\.\d{3}(?:,\d{2})?)[^.!?]{0,60}?sal[aá]rio[- ]m[ií]nimo/i;
/** Future or proposed values are predictions, not facts about the publication month. */
export const NOT_IN_FORCE = /(?<![\p{L}])(?:deve|dever[aá]|pode|poder[aá]|ser[aá]|vai|ir[aá]|proj\p{L}*|previs\p{L}*|previst\p{L}*|propost\p{L}*|estima\p{L}*|expectativ\p{L}*|pretende|planej\p{L}*|or[cç]amento|PLOA|LDO)(?![\p{L}])/iu;

const num = (s: string) => Number(s.replace(/\./g, "").replace(",", "."));
const TICKER = /\b([A-Z]{4}(?:3|4|5|6|11))\b/g;
const PCT = /(-?\d{1,3}(?:,\d{1,2})?)\s*%/;
const FALL = /\b(queda|caiu|cai|recuo|recuou|recuaram|perdeu|desvaloriz\w*|baixa|cedeu|recua)\b/i;
const RISE = /(?<![\p{L}])(?:alta|subiu|sobe|avan[cç]ou|avan[cç]a|ganhou|valoriz\p{L}*|ganho)(?![\p{L}])/iu;
/** Other names for the Ibovespa in Brazilian market news. */
const IBOV_NAME = /(?<![\p{L}])(?:ibovespa|ibov)(?![\p{L}])|principal (?:indicador|[ií]ndice) d[ao] (?:mercado de a[cç][oõ]es|bolsa)(?: brasileir[ao]| de valores)?|[ií]ndice (?:de refer[eê]ncia )?da (?:bolsa|B3)/iu;
/** Other indices whose points are not the Ibovespa's. */
const OTHER_INDEX = /(?<![\p{L}])(?:S&P|Dow|Nasdaq|IFIX|SMLL|small caps|IDIV|Stoxx|Nikkei|DAX)(?![\p{L}])/iu;
const WEEKDAY_DOM = /(?:segunda|ter[cç]a|quarta|quinta|sexta)(?:-feira)?\s*\((\d{1,2})\)/iu;
const POINTS_NUM = "(\\d{2,3}\\.\\d{3}(?:,\\d{1,2})?)";
const DAY_LOW = new RegExp(`${POINTS_NUM}\\s*(?:pontos\\s*)?na\\s+m[ií]nima|m[ií]nima\\s+(?:do dia\\s+)?(?:de|a|em)\\s+${POINTS_NUM}`, "iu");
const DAY_HIGH = new RegExp(`${POINTS_NUM}\\s*(?:pontos\\s*)?na\\s+m[aá]xima|m[aá]xima\\s+(?:do dia\\s+)?(?:de|a|em)\\s+${POINTS_NUM}`, "iu");
/** A level in thousands of points crossed during the session. */
const LEVEL = /(?:patamar|n[ií]vel|marca|linha)\s+d?[oa]s?\s+(\d{2,3})\s*mil\s*pontos/iu;
const WORST = /pior momento|m[ií]nima/iu;
const BEST = /melhor momento|m[aá]xima/iu;
const MONTHS_PAST = /(?<![\p{L}])(?:estava|era|iniciad\p{L}*|come[cç]ad\p{L}*|come[cç]ou|teve in[ií]cio|chegou)(?![\p{L}])/iu;

/** Table row with TAB or spaces between cells: "NATU3<TAB>Natura<TAB>3,99%" or "NATU3 Natura 3,99%" (F20, 13/12/2026). */
const TABLE_ROW = /^([A-Z]{4}(?:3|4|5|6|11))(?:\t+|\s+)(.+?)(?:\t+|\s+)(-?\d{1,3},\d{1,2})\s*%\s*$/;
const TICKER_ONLY = /^([A-Z]{4}(?:3|4|5|6|11))$/;
const PCT_ONLY = /^(-?\d{1,3},\d{1,2})\s*%$/;
const SOURCE_LINE = /^\s*fonte\s*:\s*(.+?)\s*\.?\s*$/i;
const SOURCE_IN_SENTENCE = /\b(?:[Ff]onte\s*:|[Ss]egundo(?: (?:o|a|os|as|dados d[oa]s?))?|[Dd]e acordo com(?: (?:o|a|os|as|dados d[oa]s?))?|[Cc]onforme(?: (?:o|a|dados d[oa]s?))?)\s+((?:[A-Z][\w&.-]*)(?:\s+[A-Z][\w&.-]*){0,3})/;

/** Source named in one sentence, only when it is an organization-like name (starts with a capital). */
export function citedSourceIn(sentence: string): string | null {
  return SOURCE_IN_SENTENCE.exec(sentence)?.[1]?.trim() ?? null;
}

/** Ibovespa numbers of one session in one sentence: % change, close, low, high, or a level crossed. */
function ibovespaDay(s: string, dom: number | null): BrClaim[] {
  const out: BrClaim[] = [];
  const base = { quote: s, asset: "^BVSP", session_dom: dom, cited_source: citedSourceIn(s) };
  if (/(?<![\p{L}])(?:m[eê]s|ano|acumul\p{L}*|2\d{3})(?![\p{L}])/iu.test(s) && !/(?:nesta|nessa|neste|hoje|\(\d{1,2}\))/iu.test(s)) return out;
  const fall = FALL.test(s);
  const rise = RISE.test(s);
  const p = PCT.exec(s);
  if (p && (fall || rise || num(p[1]) < 0)) out.push({ ...base, metric: "daily_change_pct", claimed_value: Math.abs(num(p[1])) * (fall || num(p[1]) < 0 ? -1 : 1) });
  else if (/fech\p{L}*\s+em\s+(?:queda|baixa|alta)/iu.test(s)) out.push({ ...base, metric: "daily_change_pct", claimed_value: fall ? -1 : 1, direction_only: true });
  const low = DAY_LOW.exec(s);
  const high = DAY_HIGH.exec(s);
  if (low) out.push({ ...base, metric: "day_low", claimed_value: num(low[1] ?? low[2]) });
  if (high) out.push({ ...base, metric: "day_high", claimed_value: num(high[1] ?? high[2]) });
  const cleaned = s.replace(DAY_LOW, "").replace(DAY_HIGH, "");
  const pts = /(\d{2,3}\.\d{3}(?:,\d{1,2})?)\s*(?:pontos)?/.exec(cleaned);
  if (pts && /pontos/i.test(s)) out.push({ ...base, metric: "index_points", claimed_value: num(pts[1]) });
  const level = LEVEL.exec(s);
  if (level && (WORST.test(s) || BEST.test(s))) {
    const below = WORST.test(s) && /(?<![\p{L}])(?:perd\p{L}*|abaixo|romp\p{L}*|furou|cedeu)(?![\p{L}])/iu.test(s);
    out.push({ ...base, metric: below ? "day_low" : "day_high", claimed_value: Number(level[1]) * 1000, bound: below ? "below" : "above" });
  }
  return out;
}

/** Rule-based finder. Each sentence or table row gives at most one claim per metric. */
export function findBrClaims(text: string): BrClaim[] {
  const out: BrClaim[] = [];
  const lines = text.split(/\n+/).map((l) => l.trim()).filter(Boolean);
  let weeklyTable = false;
  let tableStart = -1;
  let ibovBefore = false;
  let sessionDom: number | null = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/varia[cç][aã]o na semana/i.test(line) && line.length <= 60 && !/[.!?]$/.test(line)) {
      weeklyTable = true;
      tableStart = out.length;
      continue;
    }
    if (weeklyTable) {
      // Row on one line, with TAB or spaces between cells.
      const row = TABLE_ROW.exec(line);
      if (row) {
        out.push({ quote: line.replace(/\t+/g, " "), metric: "weekly_change_pct", asset: row[1], claimed_value: num(row[3]) });
        continue;
      }
      // Row with one cell per line: ticker, company, change.
      const t = TICKER_ONLY.exec(line);
      const p = lines[i + 2] ? PCT_ONLY.exec(lines[i + 2]) : null;
      if (t && p) {
        out.push({ quote: `${line} ${lines[i + 1]} ${lines[i + 2]}`, metric: "weekly_change_pct", asset: t[1], claimed_value: num(p[1]) });
        i += 2;
        continue;
      }
      // Header cells on their own lines ("Código", "Empresa") are skipped while no row was read yet.
      if (out.length === tableStart && line.split(/\s+/).length <= 2 && !/[.!?]$/.test(line)) continue;
    }
    {
      // "Fonte: Investing" right after a table names the source of every row in it.
      const src = SOURCE_LINE.exec(line)?.[1];
      if (weeklyTable && src) for (const c of out.slice(tableStart)) if (c.metric === "weekly_change_pct") c.cited_source = src;
      weeklyTable = false;
      if (src) continue;
    }
    for (const s of line.split(/(?<=[.!?])\s+/)) {
      // Selic with decimals ("13,75%"), or a whole number followed by "ao ano" ("15% ao ano", 15/12/2026).
      const selic = /Selic[^.%]{0,80}?(\d{1,2},\d{1,2}|\d{1,2}(?=\s*%\s*(?:ao ano|a\.a\.)))\s*%/i.exec(s);
      if (selic && !/\b(deve|pode|projeç|expectativ|estima)\w*/i.test(s)) {
        // A month named with a past verb is the Selic of that month, not of the publication day.
        const m = MONTHS_PAST.test(s) ? MONTH_RE.exec(s) : null;
        const year = m?.[2] ? Number(m[2]) : null;
        const period = m ? { month: MONTHS.findIndex((p) => new RegExp(`^${p}$`, "iu").test(m[1])) + 1, year: year ?? (/ano passado/i.test(s) ? -1 : null) } : null;
        out.push({ quote: s, metric: "selic_target", asset: "SELIC", claimed_value: num(selic[1]), period, cited_source: citedSourceIn(s) });
      }
      out.push(...ipcaAndDollar(s));
      const wage = MIN_WAGE.exec(s);
      if (wage && !NOT_IN_FORCE.test(s)) out.push({ quote: s, metric: "minimum_wage", asset: "MINIMUM_WAGE", claimed_value: num(wage[1] ?? wage[2]), cited_source: citedSourceIn(s) });
      if (/ibovespa/i.test(s) && /semana/i.test(s)) {
        const p = PCT.exec(s);
        if (p) out.push({ quote: s, metric: "weekly_change_pct", asset: "^BVSP", claimed_value: Math.abs(num(p[1])) * (FALL.test(s) || num(p[1]) < 0 ? -1 : 1), cited_source: citedSourceIn(s) });
      }
      const dom = WEEKDAY_DOM.exec(s);
      if (dom) sessionDom = Number(dom[1]);
      // The Ibovespa named here, or in the sentence right before ("O principal indicador ... cedeu 1,6%").
      const named = IBOV_NAME.test(s);
      const ibov = !OTHER_INDEX.test(s) && (named || ibovBefore);
      ibovBefore = named;
      if (!ibov || /semana/i.test(s)) {
        const pts = /(\d{2,3}\.\d{3}(?:,\d{1,2})?)\s*pontos/.exec(s);
        if (pts && !OTHER_INDEX.test(s) && (/ibovespa/i.test(s) || out.some((c) => c.asset === "^BVSP"))) out.push({ quote: s, metric: "index_points", asset: "^BVSP", claimed_value: num(pts[1]), cited_source: citedSourceIn(s) });
        continue;
      }
      out.push(...ibovespaDay(s, sessionDom));
    }
  }
  // Sentences that name one ticker, a % and "semana" (not table rows, already handled).
  for (const s of text.split(/(?<=[.!?])\s+|\n+/)) {
    const tickers = [...new Set([...s.matchAll(TICKER)].map((m) => m[1]))];
    const p = /(-?\d{1,3},\d{1,2})\s*%/.exec(s);
    if (tickers.length === 1 && p && /na semana/i.test(s) && !/\t/.test(s)) {
      out.push({ quote: s.trim(), metric: "weekly_change_pct", asset: tickers[0], claimed_value: Math.abs(num(p[1])) * (FALL.test(s) || num(p[1]) < 0 ? -1 : 1), cited_source: citedSourceIn(s) });
    }
  }
  return out.filter((c, i) => out.findIndex((d) => d.metric === c.metric && d.asset === c.asset && d.claimed_value === c.claimed_value) === i);
}

const addDays = (iso: string, n: number) => new Date(Date.parse(iso + "T12:00:00Z") + n * 86_400_000).toISOString().slice(0, 10);
/** Monday of the week of `iso` (YYYY-MM-DD). */
const mondayOf = (iso: string) => addDays(iso, -((new Date(iso + "T12:00:00Z").getUTCDay() + 6) % 7));

export function weeklyChange(closes: DailyClose[], publishedDay: string): { pct: number; from: DailyClose; to: DailyClose } | null {
  const upTo = closes.filter((c) => c.date <= publishedDay);
  const last = upTo.at(-1);
  if (!last) return null;
  const before = closes.filter((c) => c.date < mondayOf(last.date)).at(-1);
  if (!before) return null;
  return { pct: (last.close / before.close - 1) * 100, from: before, to: last };
}

const round2 = (x: number) => Math.round(x * 100) / 100;

/** Weekly % range that comes only from prices published with 2 decimals (half a cent each way). */
export function roundingRange(from: number, to: number): [number, number] {
  const a = ((to - 0.005) / (from + 0.005) - 1) * 100;
  const b = ((to + 0.005) / (from - 0.005) - 1) * 100;
  return [round2(a), round2(b)];
}

const REASONS: Record<BrMetric, string[]> = {
  weekly_change_pct: [
    "The cited source may measure the week from another starting price (for example Monday's opening instead of the previous Friday's close).",
    "The cited source may use another closing price (closing auction, last trade or a later adjustment).",
    "Prices adjusted for dividends or interest on equity (JCP) change the % in one source and not the other.",
    "The text may have been written before the final close of the day.",
  ],
  index_points: ["The number may have been typed wrong in the text.", "The text may quote an intraday value instead of the close."],
  selic_target: ["The text may refer to another date or to the Selic effective rate instead of the target."],
  minimum_wage: ["The text may refer to another year's minimum wage.", "The text may quote a regional (state) minimum wage instead of the national one."],
  ipca_12m: ["The text may refer to an earlier or later month.", "The text may quote another index (IPCA-15, IGP-M, INPC)."],
  ipca_month: ["The text may refer to another year.", "The text may quote another index (IPCA-15, IGP-M, INPC)."],
  usd_brl: ["The text may quote the closing or intraday commercial rate, while PTAX is the day's reference average.", "The text may refer to another day."],
  daily_change_pct: ["The text may have been written before the close of the session.", "The text may refer to another session."],
  day_low: ["The text may have been written before the end of the session.", "Sources can record the intraday low a little differently."],
  day_high: ["The text may have been written before the end of the session.", "Sources can record the intraday high a little differently."],
};

const REASONS_PT: Record<BrMetric, string[]> = {
  weekly_change_pct: [
    "A fonte citada pode medir a semana a partir de outro preço (por exemplo a abertura de segunda em vez do fechamento da sexta anterior).",
    "A fonte citada pode usar outro preço de fechamento (leilão de fechamento, último negócio ou ajuste posterior).",
    "Preços ajustados por dividendos ou JCP mudam a % numa fonte e não na outra.",
    "O texto pode ter sido escrito antes do fechamento do dia.",
  ],
  index_points: ["O número pode ter sido digitado errado no texto.", "O texto pode citar um valor intradiário em vez do fechamento."],
  selic_target: ["O texto pode se referir a outra data ou à Selic efetiva em vez da meta."],
  minimum_wage: ["O texto pode se referir ao salário mínimo de outro ano.", "O texto pode citar um piso regional (estadual) em vez do salário mínimo nacional."],
  ipca_12m: ["O texto pode se referir a um mês anterior ou posterior.", "O texto pode citar outro índice (IPCA-15, IGP-M, INPC)."],
  ipca_month: ["O texto pode se referir a outro ano.", "O texto pode citar outro índice (IPCA-15, IGP-M, INPC)."],
  usd_brl: ["O texto pode citar o dólar comercial de fechamento ou do meio do dia, e a PTAX é a média de referência do dia.", "O texto pode se referir a outro dia."],
  daily_change_pct: ["O texto pode ter sido escrito antes do fechamento do pregão.", "O texto pode se referir a outro pregão."],
  day_low: ["O texto pode ter sido escrito antes do fim do pregão.", "As fontes podem registrar a mínima do dia de forma um pouco diferente."],
  day_high: ["O texto pode ter sido escrito antes do fim do pregão.", "As fontes podem registrar a máxima do dia de forma um pouco diferente."],
};

/** Verdict outside tolerance: "differs_from_cited_source" when the text names its source, else "inaccurate". */
function divergent(c: BrClaim, our: number, unit: BrDivergence["unit"], tolerance: number, ourSource: string, rounding: [number, number] | null, lang: ReportLang = "en"): Pick<BrCheckedClaim, "verdict" | "divergence"> {
  const cited = c.cited_source ?? null;
  const reasons = [...(lang === "pt" ? REASONS_PT : REASONS)[c.metric]];
  if (rounding && c.claimed_value >= rounding[0] && c.claimed_value <= rounding[1]) reasons.unshift(tr(lang, "The text's value is inside the range explained by price rounding alone.", "O valor do texto está dentro da faixa explicada só pelo arredondamento dos preços."));
  return {
    verdict: cited ? "differs_from_cited_source" : "inaccurate",
    divergence: { text_value: c.claimed_value, our_value: our, difference: round2(c.claimed_value - our), unit, tolerance, cited_source: cited, our_source: ourSource, rounding_range: rounding, possible_reasons_hypothesis: reasons },
  };
}

/** One plain sentence on what diverges, for the report page. */
export function divergenceText(d: BrDivergence, lang: ReportLang = "en"): string {
  const t = (en: string, pt: string) => tr(lang, en, pt);
  const hyp = t("Possible reasons (hypotheses, not checked):", "Motivos possíveis (hipóteses, não conferidas):");
  if (d.unit === "BRL") {
    const brl = (v: number) => `R$ ${v.toLocaleString(lang === "pt" ? "pt-BR" : "en", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    const who = d.cited_source ? t(`The text cites ${d.cited_source}: ${brl(d.text_value)}.`, `O texto cita ${d.cited_source}: ${brl(d.text_value)}.`) : t(`The text says ${brl(d.text_value)}.`, `O texto diz ${brl(d.text_value)}.`);
    return `${who} ${t(`${d.our_source} gives ${brl(d.our_value)}, a difference of ${brl(Math.abs(d.difference))} (tolerance ${brl(d.tolerance)}).`, `${d.our_source} dá ${brl(d.our_value)}, diferença de ${brl(Math.abs(d.difference))} (tolerância ${brl(d.tolerance)}).`)} ${hyp} ${d.possible_reasons_hypothesis.join(" ")}`;
  }
  const u = d.unit === "pp" ? "%" : d.unit === "points" ? t(" points", " pontos") : t("% a year", "% ao ano");
  // Numbers in the language of the report (14/12/2026: "0,9%" in a Portuguese report, not "0.9%").
  const n = (v: number) => v.toLocaleString(lang === "pt" ? "pt-BR" : "en-US", { maximumFractionDigits: 4 });
  const diff = d.unit === "pp" ? t(`${n(Math.abs(d.difference))} percentage point(s)`, `${n(Math.abs(d.difference))} ponto(s) percentual(is)`) : `${n(Math.abs(d.difference))}${u}`;
  const who = d.cited_source ? t(`The text cites ${d.cited_source}: ${n(d.text_value)}${u}.`, `O texto cita ${d.cited_source}: ${n(d.text_value)}${u}.`) : t(`The text says ${n(d.text_value)}${u}.`, `O texto diz ${n(d.text_value)}${u}.`);
  const rounding = d.rounding_range ? t(` Price rounding alone allows ${n(d.rounding_range[0])}% to ${n(d.rounding_range[1])}%.`, ` Só o arredondamento dos preços permite de ${n(d.rounding_range[0])}% a ${n(d.rounding_range[1])}%.`) : "";
  return `${who} ${t(`${d.our_source} gives ${n(d.our_value)}${u}, a difference of ${diff} (tolerance ${n(d.tolerance)}).`, `${d.our_source} dá ${n(d.our_value)}${u}, diferença de ${diff} (tolerância ${n(d.tolerance)}).`)}${rounding} ${hyp} ${d.possible_reasons_hypothesis.join(" ")}`;
}

interface Deps {
  closes?: typeof dailyCloses;
  sgs?: typeof sgsSeries;
  lang?: ReportLang;
}

/** `publishedAt`: ISO time; the day is taken in Brasília time (UTC-3). */
export async function checkBrClaims(claims: BrClaim[], publishedAt: string | null, deps: Deps = {}): Promise<BrCheckedClaim[]> {
  const { closes = dailyCloses, sgs = sgsSeries, lang = "en" } = deps;
  const t = (en: string, pt: string) => tr(lang, en, pt);
  const day = publishedAt ? new Date(Date.parse(publishedAt) - 3 * 3_600_000).toISOString().slice(0, 10) : null;
  const out: BrCheckedClaim[] = [];
  const series = new Map<string, Promise<DailyClose[]>>();
  const closesOf = (t: string) => {
    if (!series.has(t)) series.set(t, closes(t, addDays(day!, -21), day!));
    return series.get(t)!;
  };
  const assets: string[] = [];
  for (const c of claims) {
    const base = { ...c, source_value: null, evidence_strength: "indicates" as const };
    const sgsAsset = SGS_ASSETS.includes(c.asset);
    if (!sgsAsset && !assets.includes(c.asset)) assets.push(c.asset);
    if (!sgsAsset && assets.indexOf(c.asset) >= BR_MAX_ASSETS) {
      out.push({ ...base, verdict: "not_checked", detail: t(`Not checked: at most ${BR_MAX_ASSETS} assets per report on the free data plan.`, `Não checado: no máximo ${BR_MAX_ASSETS} ativos por laudo no plano gratuito.`), data_source: BRAPI_ATTRIBUTION });
      continue;
    }
    if (!day) {
      out.push({ ...base, verdict: "inconclusive", detail: t("No publication date, so there is no date to compare with.", "Sem data de publicação, não há data para comparar."), data_source: "" });
      continue;
    }
    try {
      if (c.metric === "selic_target" && c.period) {
        out.push(await checkSelicMonth(c, day, sgs, lang));
        continue;
      }
      if (c.metric === "selic_target") {
        const rows = await sgs(SELIC_TARGET_SERIES, addDays(day, -60), day);
        const v = rows.filter((r) => r.date <= day).at(-1)?.value ?? null;
        if (v === null) out.push({ ...base, verdict: "inconclusive", detail: t("No Selic target value found up to the publication date.", "Nenhum valor da meta Selic até a data de publicação."), data_source: BCB_ATTRIBUTION });
        else {
          const ok = Math.abs(v - c.claimed_value) <= BR_TOLERANCE.selic_pp;
          out.push({ ...base, source_value: v, evidence_strength: "concludes", ...(ok ? { verdict: "confirmed" as const } : divergent(c, v, "% a year", BR_TOLERANCE.selic_pp, BCB_ATTRIBUTION, null, lang)), detail: t(`Selic target on ${day}: ${v}% a year (series ${SELIC_TARGET_SERIES}).`, `Meta Selic em ${day}: ${v}% ao ano (série ${SELIC_TARGET_SERIES}).`), data_source: BCB_ATTRIBUTION });
        }
        continue;
      }
      if (c.metric === "minimum_wage") {
        // Monthly series: the value dated the 1st of the publication month is the one in force that day.
        const rows = await sgs(MINIMUM_WAGE_SERIES, addDays(day, -400), day);
        const v = rows.filter((r) => r.date <= day).at(-1)?.value ?? null;
        if (v === null) out.push({ ...base, verdict: "inconclusive", detail: t("No minimum wage value found up to the publication date.", "Nenhum valor de salário mínimo até a data de publicação."), data_source: BCB_ATTRIBUTION });
        else {
          const ok = Math.abs(v - c.claimed_value) <= BR_TOLERANCE.minimum_wage_brl;
          out.push({ ...base, source_value: v, evidence_strength: "concludes", ...(ok ? { verdict: "confirmed" as const } : divergent(c, v, "BRL", BR_TOLERANCE.minimum_wage_brl, BCB_ATTRIBUTION, null, lang)), detail: t(`National minimum wage in force on ${day}: R$ ${v.toFixed(2)} (series ${MINIMUM_WAGE_SERIES}).`, `Salário mínimo nacional em vigor em ${day}: R$ ${v.toFixed(2).replace(".", ",")} (série ${MINIMUM_WAGE_SERIES}).`), data_source: BCB_ATTRIBUTION });
        }
        continue;
      }
      if (c.metric === "ipca_12m" || c.metric === "ipca_month") {
        out.push(await checkIpca(c, day, sgs, lang));
        continue;
      }
      if (c.metric === "usd_brl") {
        const rows = await sgs(PTAX_SELL_SERIES, addDays(day, -7), day);
        const r = rows.filter((x) => x.date <= day).at(-1);
        if (!r) out.push({ ...base, verdict: "inconclusive", detail: t("No PTAX rate in the 7 days before the publication.", "Sem cotação PTAX nos 7 dias antes da publicação."), data_source: BCB_ATTRIBUTION });
        else {
          const tol = round2(r.value * BR_TOLERANCE.usd_brl_rel);
          const ok = Math.abs(c.claimed_value - r.value) <= tol;
          const brl = (v: number) => `R$ ${v.toLocaleString(lang === "pt" ? "pt-BR" : "en", { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;
          out.push({ ...base, source_value: r.value, ...(ok ? { verdict: "confirmed" as const } : divergent(c, r.value, "BRL", tol, BCB_ATTRIBUTION, null, lang)), detail: t(`US dollar PTAX selling rate on ${r.date}: ${brl(r.value)} (series ${PTAX_SELL_SERIES}). PTAX is the day's reference average, so a closing quote can differ a little.`, `Dólar PTAX de venda em ${r.date}: ${brl(r.value)} (série ${PTAX_SELL_SERIES}). A PTAX é a média de referência do dia, então a cotação de fechamento pode diferir um pouco.`), data_source: BCB_ATTRIBUTION });
        }
        continue;
      }
      const cl = await closesOf(c.asset);
      if (c.metric === "daily_change_pct" || c.metric === "day_low" || c.metric === "day_high" || (c.metric === "index_points" && c.session_dom)) {
        out.push(ibovespaSession(c, cl, day, lang));
        continue;
      }
      if (c.metric === "index_points") {
        const last = cl.filter((x) => x.date <= day).at(-1);
        if (!last) out.push({ ...base, verdict: "inconclusive", detail: t("No Ibovespa close found up to the publication date.", "Nenhum fechamento do Ibovespa até a data de publicação."), data_source: BRAPI_ATTRIBUTION });
        else {
          const ok = Math.abs(last.close / c.claimed_value - 1) <= BR_TOLERANCE.index_points_rel;
          out.push({ ...base, source_value: last.close, evidence_strength: "concludes", ...(ok ? { verdict: "confirmed" as const } : divergent(c, last.close, "points", BR_TOLERANCE.index_points_rel, BRAPI_ATTRIBUTION, null, lang)), detail: t(`Ibovespa close on ${last.date}: ${last.close} points.`, `Fechamento do Ibovespa em ${last.date}: ${last.close} pontos.`), data_source: BRAPI_ATTRIBUTION });
        }
        continue;
      }
      const w = weeklyChange(cl, day);
      if (!w) {
        out.push({ ...base, verdict: "inconclusive", detail: t(`Not enough daily closes for ${c.asset} around ${day}.`, `Fechamentos diários insuficientes para ${c.asset} perto de ${day}.`), data_source: BRAPI_ATTRIBUTION });
        continue;
      }
      const pct = Math.round(w.pct * 100) / 100;
      const ok = Math.sign(pct) === Math.sign(c.claimed_value) && Math.abs(pct - c.claimed_value) <= BR_TOLERANCE.weekly_change_pp;
      out.push({
        ...base,
        source_value: pct,
        ...(ok ? { verdict: "confirmed" as const } : divergent(c, pct, "pp", BR_TOLERANCE.weekly_change_pp, BRAPI_ATTRIBUTION, roundingRange(w.from.close, w.to.close), lang)),
        detail: t(`${c.asset}: close ${w.to.close} on ${w.to.date} vs ${w.from.close} on ${w.from.date}, ${pct}%. "Week" read as the publication week; other definitions can differ slightly.`, `${c.asset}: fechamento ${w.to.close} em ${w.to.date} contra ${w.from.close} em ${w.from.date}, ${pct}%. "Semana" lida como a semana da publicação; outras definições podem diferir um pouco.`),
        data_source: BRAPI_ATTRIBUTION,
      });
    } catch (e) {
      out.push({ ...base, verdict: "inconclusive", detail: t(`Data source failed: ${(e as Error).message}.`, `A fonte de dados falhou: ${(e as Error).message}.`), data_source: SGS_ASSETS.includes(c.asset) ? BCB_ATTRIBUTION : BRAPI_ATTRIBUTION });
    }
  }
  return out;
}

const pad2 = (n: number) => String(n).padStart(2, "0");
const decimalsOf = (v: number) => (String(Math.abs(v)).split(".")[1] ?? "").length;
const ptNum = (v: number, lang: ReportLang) => v.toLocaleString(lang === "pt" ? "pt-BR" : "en-US", { maximumFractionDigits: 2 });

/** The session the text names: the latest day up to publication with that day of the month (within 10 days). */
export function sessionDate(dom: number | null | undefined, day: string): string {
  if (!dom) return day;
  for (let i = 0; i <= 10; i++) {
    const d = addDays(day, -i);
    if (Number(d.slice(8, 10)) === dom) return d;
  }
  return day;
}

/** Ibovespa of one session: % change against the previous close, close, low and high (brapi). */
function ibovespaSession(c: BrClaim, cl: DailyClose[], day: string, lang: ReportLang): BrCheckedClaim {
  const t = (en: string, pt: string) => tr(lang, en, pt);
  const base = { ...c, source_value: null, evidence_strength: "concludes" as const, data_source: BRAPI_ATTRIBUTION };
  const target = sessionDate(c.session_dom, day);
  const i = cl.findIndex((x) => x.date === target);
  const when = target.split("-").reverse().join("/");
  if (i < 0) return { ...base, verdict: "inconclusive", detail: t(`No Ibovespa session found on ${when}.`, `Nenhum pregão do Ibovespa encontrado em ${when}.`) };
  const s = cl[i];
  const pts = (v: number) => `${ptNum(v, lang)}${t(" points", " pontos")}`;
  if (c.metric === "daily_change_pct") {
    const prev = cl[i - 1];
    if (!prev) return { ...base, verdict: "inconclusive", detail: t(`No close before ${when} to compare with.`, `Sem fechamento antes de ${when} para comparar.`) };
    const pct = round2((s.close / prev.close - 1) * 100);
    const detail = t(`Ibovespa on ${when}: close ${pts(s.close)} against ${pts(prev.close)} on ${prev.date.split("-").reverse().join("/")}, ${ptNum(pct, lang)}%.`, `Ibovespa em ${when}: fechamento de ${pts(s.close)} contra ${pts(prev.close)} em ${prev.date.split("-").reverse().join("/")}, ${ptNum(pct, lang)}%.`);
    if (c.direction_only) {
      const ok = Math.sign(pct) === Math.sign(c.claimed_value);
      return { ...base, source_value: pct, verdict: ok ? "confirmed" : "inaccurate", detail: `${detail} ${ok ? t("The direction the text gives matches.", "A direção que o texto dá confere.") : t("The text gives the opposite direction.", "O texto dá a direção contrária.")}` };
    }
    const tol = round2(0.5 * 10 ** -decimalsOf(c.claimed_value) + 0.01);
    const ok = Math.sign(pct) === Math.sign(c.claimed_value) && Math.abs(pct - c.claimed_value) <= tol;
    return { ...base, source_value: pct, ...(ok ? { verdict: "confirmed" as const } : divergent(c, pct, "pp", tol, BRAPI_ATTRIBUTION, null, lang)), detail };
  }
  if (c.metric === "index_points") {
    const ok = Math.abs(s.close / c.claimed_value - 1) <= BR_TOLERANCE.index_points_rel;
    return { ...base, source_value: s.close, ...(ok ? { verdict: "confirmed" as const } : divergent(c, s.close, "points", BR_TOLERANCE.index_points_rel, BRAPI_ATTRIBUTION, null, lang)), detail: t(`Ibovespa close on ${when}: ${pts(s.close)}.`, `Fechamento do Ibovespa em ${when}: ${pts(s.close)}.`) };
  }
  const v = c.metric === "day_low" ? s.low : s.high;
  const name = c.metric === "day_low" ? t("low", "mínima") : t("high", "máxima");
  if (typeof v !== "number") return { ...base, verdict: "inconclusive", detail: t(`The data source has no day ${name} for ${when}.`, `A fonte de dados não tem a ${name} do dia ${when}.`) };
  const detail = t(`Ibovespa day ${name} on ${when}: ${pts(v)}.`, `${name === "mínima" ? "Mínima" : "Máxima"} do Ibovespa em ${when}: ${pts(v)}.`);
  if (c.bound) {
    const ok = c.bound === "below" ? v < c.claimed_value : v > c.claimed_value;
    const said = c.bound === "below" ? t(`below ${pts(c.claimed_value)}`, `abaixo de ${pts(c.claimed_value)}`) : t(`above ${pts(c.claimed_value)}`, `acima de ${pts(c.claimed_value)}`);
    return { ...base, source_value: v, verdict: ok ? "confirmed" : "inaccurate", detail: `${detail} ${ok ? t(`The text says it went ${said}: it matches.`, `O texto diz que passou ${said}: confere.`) : t(`The text says it went ${said}: it does not match.`, `O texto diz que passou ${said}: não confere.`)}` };
  }
  const ok = Math.abs(v / c.claimed_value - 1) <= BR_TOLERANCE.index_points_rel;
  return { ...base, source_value: v, ...(ok ? { verdict: "confirmed" as const } : divergent(c, v, "points", BR_TOLERANCE.index_points_rel, BRAPI_ATTRIBUTION, null, lang)), detail };
}

/** Selic target in a past month the text names: confirmed when it was in force on any day of that month. */
async function checkSelicMonth(c: BrClaim, day: string, sgs: typeof sgsSeries, lang: ReportLang): Promise<BrCheckedClaim> {
  const t = (en: string, pt: string) => tr(lang, en, pt);
  const pubY = Number(day.slice(0, 4));
  const p = c.period!;
  const year = p.year === -1 ? pubY - 1 : p.year ?? (p.month > Number(day.slice(5, 7)) ? pubY - 1 : pubY);
  const ym = `${year}-${pad2(p.month)}`;
  const base = { ...c, source_value: null, evidence_strength: "concludes" as const, data_source: BCB_ATTRIBUTION };
  const rows = (await sgs(SELIC_TARGET_SERIES, `${ym}-01`, addDays(`${ym}-28`, 4))).filter((r) => r.date.slice(0, 7) === ym);
  if (rows.length === 0) return { ...base, verdict: "inconclusive", detail: t(`No Selic target value for ${pad2(p.month)}/${year}.`, `Nenhum valor da meta Selic em ${pad2(p.month)}/${year}.`) };
  const values = [...new Set(rows.map((r) => r.value))];
  const hit = values.find((v) => Math.abs(v - c.claimed_value) <= BR_TOLERANCE.selic_pp);
  const list = values.map((v) => `${ptNum(v, lang)}%`).join(t(" and ", " e "));
  return {
    ...base,
    source_value: hit ?? values.at(-1)!,
    ...(hit !== undefined ? { verdict: "confirmed" as const } : divergent(c, values.at(-1)!, "% a year", BR_TOLERANCE.selic_pp, BCB_ATTRIBUTION, null, lang)),
    detail: t(`Selic target in ${pad2(p.month)}/${year}: ${list} a year (series ${SELIC_TARGET_SERIES}).`, `Meta Selic em ${pad2(p.month)}/${year}: ${list} ao ano (série ${SELIC_TARGET_SERIES}).`),
  };
}

/** IPCA: the named month, or the last two months published up to the publication day (we do not know which one the text used). */
async function checkIpca(c: BrClaim, day: string, sgs: typeof sgsSeries, lang: ReportLang): Promise<BrCheckedClaim> {
  const t = (en: string, pt: string) => tr(lang, en, pt);
  const code = c.metric === "ipca_12m" ? IPCA_12M_SERIES : IPCA_MONTH_SERIES;
  const base = { ...c, source_value: null, evidence_strength: "concludes" as const, data_source: BCB_ATTRIBUTION };
  let ym: string | null = null;
  if (c.period) {
    const pubY = Number(day.slice(0, 4));
    const year = c.period.year ?? (c.period.month > Number(day.slice(5, 7)) ? pubY - 1 : pubY);
    ym = `${year}-${pad2(c.period.month)}`;
  }
  const rows = ym ? await sgs(code, `${ym}-01`, `${ym}-01`) : await sgs(code, addDays(day, -75), day);
  const candidates = ym ? rows.filter((r) => r.date.slice(0, 7) === ym) : rows.filter((r) => r.date <= day).slice(-2);
  if (candidates.length === 0) return { ...base, verdict: "inconclusive", detail: t("No IPCA record for this period yet.", "Ainda não há registro do IPCA para este período.") };
  // Rounding of the text counts: "4,5%" covers 4,45 to 4,55.
  const raw = IPCA_PCT.exec(c.quote) ? String(c.claimed_value) : "";
  const decimals = raw.includes(".") ? raw.split(".")[1].length : 0;
  const tol = round2(0.5 * 10 ** -decimals + BR_TOLERANCE.ipca_pp);
  const hit = candidates.find((r) => Math.abs(r.value - c.claimed_value) <= tol);
  const shown = hit ?? candidates.at(-1)!;
  const label = (r: { date: string; value: number }) => `${r.date.slice(5, 7)}/${r.date.slice(0, 4)}: ${r.value.toLocaleString(lang === "pt" ? "pt-BR" : "en")}%`;
  const name = c.metric === "ipca_12m" ? t("IPCA over 12 months", "IPCA em 12 meses") : t("monthly IPCA", "IPCA do mês");
  const list = (hit ? [hit] : candidates).map(label).join(t(" and ", " e "));
  return {
    ...base,
    source_value: shown.value,
    ...(hit ? { verdict: "confirmed" as const } : divergent(c, shown.value, "pp", tol, BCB_ATTRIBUTION, null, lang)),
    detail: t(`${name} in ${list} (IBGE, series ${code}).`, `${name} em ${list} (IBGE, série ${code}).`),
  };
}
